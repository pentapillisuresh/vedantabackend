'use strict';
const {query,one,tx}=require('../config/database');
const {z,id,mobile,str,paramId,ok,page,json}=require('../utils/validation');
const {assert}=require('../utils/errors');
const student=require('../models/student.model');
const results=require('../services/result.service');
const pdf=require('../services/pdf.service');
async function me(req,res){return ok(res,await student.profile(req.user.id));}
async function update(req,res){
 const p=z.object({name:str().optional(),relation_type:z.enum(['Father','Mother','Guardian','Other']).optional(),relation_mobile:mobile.optional(),institute_name:str(200).optional()}).strict().parse(req.body);
 const keys=Object.keys(p);if(keys.length)await query('UPDATE students SET '+keys.map(k=>k+'=?').join(',')+' WHERE id=?',[...keys.map(k=>p[k]),req.user.id]);return me(req,res);
}
async function examinations(req,res){
 const rows=await query(`SELECT e.id,e.title,e.class_id,e.stage_id,st.name AS stage_name,st.sort_order,e.fee_paise,e.subscription_opens,e.subscription_closes,e.exam_opens,e.exam_closes,e.total_questions,e.duration_seconds,e.question_seconds,e.prerequisite,e.published_at,
 su.id AS subscription_id,su.status AS subscription_status,p.status AS payment_status,a.id AS attempt_id,a.state AS attempt_state
 FROM exams e JOIN stages st ON st.id=e.stage_id LEFT JOIN subscriptions su ON su.exam_id=e.id AND su.student_id=? LEFT JOIN payments p ON p.exam_id=e.id AND p.student_id=? LEFT JOIN attempts a ON a.exam_id=e.id AND a.student_id=?
 WHERE e.class_id=? AND (e.status='active' OR su.id IS NOT NULL) ORDER BY st.sort_order`,[req.user.id,req.user.id,req.user.id,req.user.class_id]);
 const now=Date.now();
 return ok(res,rows.map(e=>({...e,can_subscribe:e.payment_status!=='paid'&&!e.published_at&&now>=+new Date(e.subscription_opens)&&now<+new Date(e.subscription_closes),can_start:e.subscription_status==='active'&&!e.attempt_id&&!e.published_at&&now>=+new Date(e.exam_opens)&&now<+new Date(e.exam_closes),can_resume:e.attempt_state==='in_progress',status:e.attempt_state&&e.attempt_state!=='in_progress'?'completed':now>=+new Date(e.exam_closes)?'closed':now<+new Date(e.exam_opens)?'upcoming':'open'})));
}
async function subscriptions(req,res){return ok(res,await query('SELECT s.*,e.title,e.exam_opens,e.exam_closes,st.name AS stage_name FROM subscriptions s JOIN exams e ON e.id=s.exam_id JOIN stages st ON st.id=e.stage_id WHERE s.student_id=? ORDER BY st.sort_order',[req.user.id]));}
async function dashboard(req,res){
 const sid=req.user.id;
 const stats=await one(`SELECT (SELECT COUNT(*) FROM stages WHERE active=1) AS total_stages,(SELECT COUNT(*) FROM subscriptions WHERE student_id=? AND status='active') AS subscriptions,(SELECT COUNT(*) FROM attempts WHERE student_id=? AND state<>'in_progress') AS completed,(SELECT COUNT(*) FROM awards aw JOIN results r ON r.id=aw.result_id WHERE r.student_id=? AND aw.certificate_code IS NOT NULL) AS certificates,(SELECT COUNT(*) FROM results WHERE student_id=? AND published_at IS NOT NULL) AS published_results`,[sid,sid,sid,sid]);
 return ok(res,{student:await student.profile(sid),stats,upcoming:await query("SELECT e.id,e.title,e.exam_opens,e.exam_closes FROM subscriptions s JOIN exams e ON e.id=s.exam_id LEFT JOIN attempts a ON a.exam_id=e.id AND a.student_id=s.student_id WHERE s.student_id=? AND s.status='active' AND e.exam_closes>UTC_TIMESTAMP(3) AND a.id IS NULL ORDER BY e.exam_opens LIMIT 4",[sid])});
}
async function resultList(req,res){
 // Deliberately omit marks and ranking for unpublished results.
 return ok(res,await query(`SELECT a.id AS attempt_id,a.exam_id,a.state,a.finished_at,e.title,st.name AS stage_name,r.id AS result_id,r.published_at,
 CASE WHEN r.published_at IS NOT NULL THEN r.score END AS score,CASE WHEN r.published_at IS NOT NULL THEN r.max_score END AS max_score,CASE WHEN r.published_at IS NOT NULL THEN r.percentage END AS percentage,CASE WHEN r.published_at IS NOT NULL THEN r.ranking END AS ranking,CASE WHEN r.published_at IS NOT NULL THEN r.passed END AS passed
 FROM attempts a JOIN exams e ON e.id=a.exam_id JOIN stages st ON st.id=e.stage_id LEFT JOIN results r ON r.attempt_id=a.id AND r.published_at IS NOT NULL WHERE a.student_id=? AND a.state<>'in_progress' ORDER BY a.finished_at DESC`,[req.user.id]));
}
async function resultDetail(req,res){return ok(res,await results.detail(req.user.id,paramId(req)));}
async function resultPdf(req,res){return pdf.result(res,await results.detail(req.user.id,paramId(req)),req.query.download==='1');}
async function leaderboard(req,res){const p=page(req.query);return ok(res,await results.leaderboard(paramId(req),req.user,p.limit,(p.page-1)*p.limit));}
async function overall(req,res){
 return ok(res,await query(`SELECT CONCAT(SUBSTRING_INDEX(s.name,' ',1),' ',LEFT(SUBSTRING_INDEX(s.name,' ',-1),1),'.') AS display_name,COUNT(*) AS stages_completed,SUM(r.score) AS total_score,SUM(r.max_score) AS max_score,ROUND(SUM(r.score)/SUM(r.max_score)*100,2) AS percentage,(s.id=?) AS is_me FROM results r JOIN students s ON s.id=r.student_id JOIN exams e ON e.id=r.exam_id WHERE r.published_at IS NOT NULL AND e.class_id=? GROUP BY s.id,s.name HAVING COUNT(DISTINCT e.stage_id)=4 ORDER BY total_score DESC,SUM(r.elapsed_seconds) ASC LIMIT 100`,[req.user.id,req.user.class_id]));
}
async function awards(req,res){return ok(res,await query('SELECT a.*,r.score,r.ranking,e.title AS exam_title FROM awards a JOIN results r ON r.id=a.result_id JOIN exams e ON e.id=r.exam_id WHERE r.student_id=? AND r.published_at IS NOT NULL ORDER BY a.issued_at DESC',[req.user.id]));}
async function certificate(req,res){
 const c=await one('SELECT a.*,r.score,r.max_score,r.ranking,e.title AS title_exam,s.name,c.name AS class_name FROM awards a JOIN results r ON r.id=a.result_id JOIN exams e ON e.id=r.exam_id JOIN students s ON s.id=r.student_id JOIN classes c ON c.id=e.class_id WHERE a.id=? AND r.student_id=? AND a.certificate_code IS NOT NULL AND r.published_at IS NOT NULL',[paramId(req),req.user.id]);assert(c,404,'Certificate not found');return pdf.certificate(res,c,req.query.download==='1');
}
async function verifyCertificate(req,res){
 const c=await one("SELECT a.certificate_code,a.title,a.issued_at,e.title AS exam_title,c.name AS class_name FROM awards a JOIN results r ON r.id=a.result_id JOIN exams e ON e.id=r.exam_id JOIN classes c ON c.id=e.class_id WHERE a.certificate_code=? AND r.published_at IS NOT NULL",[str(64).parse(req.params.code)]);assert(c,404,'Certificate not found');return ok(res,{valid:true,...c});
}
async function newTicket(req,res){const p=z.object({subject:str(200),message:str(5000)}).parse(req.body);const r=await query('INSERT INTO support_tickets(student_id,subject,message) VALUES (?,?,?)',[req.user.id,p.subject,p.message]);return ok(res,{id:r.insertId,status:'open'},201);}
async function tickets(req,res){return ok(res,await query('SELECT * FROM support_tickets WHERE student_id=? ORDER BY id DESC',[req.user.id]));}
module.exports={me,update,examinations,subscriptions,dashboard,resultList,resultDetail,resultPdf,leaderboard,overall,awards,certificate,verifyCertificate,newTicket,tickets};
