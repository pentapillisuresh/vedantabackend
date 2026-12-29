'use strict';
const bcrypt=require('bcryptjs');
const {query,one,tx}=require('../config/database');
const {z,id,mobile,str,page,paramId,json,ok}=require('../utils/validation');
const {assert}=require('../utils/errors');
const base=require('../models/base');
const student=require('../models/student.model');
const {audit}=require('../models/audit.model');
const results=require('../services/result.service');
const env=require('../config/env');
const permissions=['dashboard','students','classes','subjects','topics','stages','questions','exams','monitoring','subscriptions','payments','results','leaderboard','certificates','sms','reports','admins','settings','support','audit'];
async function dashboard(req,res){
 const counts=await one(`SELECT (SELECT COUNT(*) FROM students) AS students,(SELECT COALESCE(SUM(amount_paise),0) FROM payments WHERE status='paid') AS revenue_paise,(SELECT COUNT(*) FROM exams WHERE status='active' AND exam_closes>UTC_TIMESTAMP(3)) AS active_exams,(SELECT COUNT(*) FROM questions WHERE active=1) AS questions,(SELECT COUNT(*) FROM attempts WHERE state='in_progress') AS live_attempts,(SELECT COUNT(*) FROM attempts WHERE state<>'in_progress') AS completed_attempts,(SELECT COUNT(*) FROM results WHERE published_at IS NULL) AS pending_results,(SELECT COUNT(*) FROM awards WHERE certificate_code IS NOT NULL) AS certificates`);
 const byStage=await query('SELECT st.id,st.name,COUNT(s.id) AS subscriptions FROM stages st LEFT JOIN exams e ON e.stage_id=st.id LEFT JOIN subscriptions s ON s.exam_id=e.id AND s.status="active" GROUP BY st.id,st.name,st.sort_order ORDER BY st.sort_order');
 return ok(res,{counts,by_stage:byStage});
}
async function studentList(req,res){const p=page(req.query);const conditions=['(s.name LIKE ? OR s.mobile LIKE ? OR s.student_code LIKE ? OR s.institute_name LIKE ?)'],params=Array(4).fill('%'+p.search+'%');if(req.query.class_id){conditions.push('s.class_id=?');params.push(id.parse(req.query.class_id));}return ok(res,await base.list('students s JOIN classes c ON c.id=s.class_id',{...p,where:conditions.join(' AND '),params,columns:student.profileFields,order:'s.id DESC'}));}
async function studentDetail(req,res){const key=paramId(req),s=await student.profile(key);assert(s,404,'Student not found');return ok(res,{student:s,subscriptions:await query('SELECT * FROM subscriptions WHERE student_id=?',[key]),attempts:await query('SELECT id,exam_id,state,started_at,finished_at,violation_count FROM attempts WHERE student_id=?',[key])});}
async function studentUpdate(req,res){
 const p=z.object({name:str().optional(),class_id:id.optional(),relation_type:z.enum(['Father','Mother','Guardian','Other']).optional(),relation_mobile:mobile.optional(),institute_name:str(200).optional(),active:z.boolean().optional()}).strict().parse(req.body);const key=paramId(req);
 return ok(res,await tx(async db=>{
  const old=await base.byId('students',key,db,true);
  if(p.class_id&&p.class_id!==old.class_id){assert(!await one('SELECT id FROM payments WHERE student_id=? LIMIT 1',[key],db),409,'Cannot change class after a payment order exists');assert(await one('SELECT id FROM classes WHERE id=? AND active=1',[p.class_id],db),400,'Choose active class');}
  if(p.active===false){assert(!await one("SELECT id FROM attempts WHERE student_id=? AND state='in_progress' AND deadline_at>UTC_TIMESTAMP(3)",[key],db),409,'Student has an active exam');p.token_version=old.token_version+1;}
  await base.update('students',key,p,db);await audit(req.user.id,'update','students',key,{changed_fields:Object.keys(p)},db);return student.profile(key,db);
 }));
}
function paged(table,filters,columns='*',order='id DESC'){
 return async(req,res)=>{const p=page(req.query),clauses=['1=1'],params=[];for(const [key,kind] of Object.entries(filters)){if(req.query[key]!==undefined){clauses.push(key+'=?');params.push(kind==='id'?id.parse(req.query[key]):str(100).parse(req.query[key]));}}return ok(res,await base.list(table,{...p,where:clauses.join(' AND '),params,columns,order}));};
}
const payments=paged('payments',{student_id:'id',exam_id:'id',status:'str'});
const subscriptions=paged('subscriptions',{student_id:'id',exam_id:'id',status:'str'});
const monitor=paged('attempts',{student_id:'id',exam_id:'id',state:'str'},'id,student_id,exam_id,state,current_position,started_at,deadline_at,finished_at,violation_count');
async function monitorDetail(req,res){const a=await base.byId('attempts',paramId(req));delete a.session_id;return ok(res,{attempt:a,progress:await query('SELECT position,visited,expired,remaining_ms,locked_at FROM attempt_questions WHERE attempt_id=? ORDER BY position',[a.id]),violations:await query('SELECT id,event_type,detail,created_at FROM violations WHERE attempt_id=? ORDER BY id',[a.id])});}
async function subscriptionUpdate(req,res){
 const p=z.object({status:z.enum(['active','revoked'])}).parse(req.body),key=paramId(req);
 return ok(res,await tx(async db=>{
  const s=await base.byId('subscriptions',key,db,true);
  assert(!await one("SELECT id FROM attempts WHERE subscription_id=? AND state='in_progress' AND deadline_at>UTC_TIMESTAMP(3)",[key],db),409,'Attempt is currently active');
  if(p.status==='active')assert(await one("SELECT id FROM payments WHERE id=? AND status='paid'",[s.payment_id],db),409,'Captured payment is required');
  const out=await base.update('subscriptions',key,p,db);await audit(req.user.id,'update','subscriptions',key,p,db);return out;
 }));
}
const resultList=paged('results',{student_id:'id',exam_id:'id'});
async function resultDetail(req,res){const r=await base.byId('results',paramId(req));const questions=await query('SELECT position,subject_name,question,options,correct_index,selected_index,explanation FROM attempt_questions WHERE attempt_id=? ORDER BY position',[r.attempt_id]);return ok(res,{...r,subject_breakdown:json(r.subject_breakdown),review:questions.map(q=>({...q,options:json(q.options)}))});}
async function publish(req,res){return ok(res,await results.publish(req.user,paramId(req)));}
async function leaderboard(req,res){const p=page(req.query);return ok(res,await results.leaderboard(paramId(req),null,p.limit,(p.page-1)*p.limit));}
const rules=paged('reward_rules',{exam_id:'id'});
const awards=paged('awards',{result_id:'id'});
const ruleSchema=z.object({exam_id:id,title:str(150),max_rank:z.number().int().positive().nullable().default(null),requires_pass:z.boolean().default(false),certificate:z.boolean().default(true),reward_description:z.string().trim().max(500).nullable().default(null)}).refine(p=>p.certificate||p.reward_description,'Configure a certificate or reward description');
async function rewardCreate(req,res){const p=ruleSchema.parse(req.body);return ok(res,await tx(async db=>{const e=await base.byId('exams',p.exam_id,db,true);assert(!e.published_at,409,'Results already published');const key=await base.insert('reward_rules',p,db);await audit(req.user.id,'create','reward_rules',key,{},db);return base.byId('reward_rules',key,db);}),201);}
async function rewardUpdate(req,res){return ok(res,await tx(async db=>{const old=await base.byId('reward_rules',paramId(req),db,true);const e=await base.byId('exams',old.exam_id,db,true);assert(!e.published_at,409,'Results already published');const p=ruleSchema.parse({...old,...req.body,exam_id:old.exam_id});const row=await base.update('reward_rules',old.id,p,db);await audit(req.user.id,'update','reward_rules',old.id,{},db);return row;}));}
const smsLogs=paged('sms_outbox',{event:'str',status:'str'});
async function smsRetry(req,res){const key=paramId(req);return ok(res,await tx(async db=>{const row=await base.byId('sms_outbox',key,db,true);assert(row.status==='failed'||row.status==='queued',409,'Only failed or queued SMS can be retried');const updated=await base.update('sms_outbox',key,{status:'queued',attempts:0,next_attempt_at:new Date(),last_error:null},db);await audit(req.user.id,'retry','sms',key,{},db);return updated;}));}
async function smsTemplates(req,res){return ok(res,await query('SELECT * FROM sms_templates ORDER BY event'));}
async function smsTemplateUpdate(req,res){const event=str(50).parse(req.params.event);const p=z.object({template:str(1000),enabled:z.boolean()}).parse(req.body);return ok(res,await tx(async db=>{assert(await one('SELECT event FROM sms_templates WHERE event=?',[event],db),404,'Unknown SMS event');await query('UPDATE sms_templates SET template=?,enabled=? WHERE event=?',[p.template,p.enabled,event],db);await audit(req.user.id,'update','sms_templates',event,{},db);return {event,...p};}));}
async function reports(req,res){
 const [byClass,byExam,monthly]=await Promise.all([
 query('SELECT c.id,c.name,COUNT(s.id) AS students FROM classes c LEFT JOIN students s ON s.class_id=c.id GROUP BY c.id,c.name ORDER BY c.id'),
 query(`SELECT e.id,e.title,c.name AS class_name,st.name AS stage_name,COALESCE(p.revenue_paise,0) AS revenue_paise,COALESCE(p.paid,0) AS paid,COALESCE(a.started,0) AS attempts,COALESCE(r.finished,0) AS completed,r.avg_percentage,COALESCE(r.passed,0) AS passed FROM exams e JOIN classes c ON c.id=e.class_id JOIN stages st ON st.id=e.stage_id LEFT JOIN (SELECT exam_id,COUNT(*) AS paid,SUM(amount_paise) AS revenue_paise FROM payments WHERE status='paid' GROUP BY exam_id) p ON p.exam_id=e.id LEFT JOIN (SELECT exam_id,COUNT(*) AS started FROM attempts GROUP BY exam_id) a ON a.exam_id=e.id LEFT JOIN (SELECT exam_id,COUNT(*) AS finished,AVG(percentage) AS avg_percentage,SUM(passed) AS passed FROM results GROUP BY exam_id) r ON r.exam_id=e.id ORDER BY e.id DESC`),
 query("SELECT DATE_FORMAT(paid_at,'%Y-%m') AS month,COUNT(*) AS payments,SUM(amount_paise) AS revenue_paise FROM payments WHERE status='paid' GROUP BY month ORDER BY month DESC LIMIT 24")
 ]);return ok(res,{by_class:byClass,by_exam:byExam,monthly_revenue:monthly});
}
async function exportReport(req,res){
 const rows=await query('SELECT r.id,r.exam_id,s.student_code,s.name,c.name AS class_name,e.title,r.score,r.max_score,r.percentage,r.ranking,r.published_at FROM results r JOIN students s ON s.id=r.student_id JOIN exams e ON e.id=r.exam_id JOIN classes c ON c.id=e.class_id WHERE r.exam_id=? ORDER BY r.score DESC LIMIT 10001',[id.parse(req.query.exam_id)]);
 assert(rows.length<=10000,413,'Export exceeds 10,000 rows');
 const esc=v=>{let text=String(v??'');if(/^[=+\-@\t\r]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';};
 const cols=['id','exam_id','student_code','name','class_name','title','score','max_score','percentage','ranking','published_at'];
 res.setHeader('Content-Type','text/csv; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="exammate-results.csv"');res.send([cols.join(','),...rows.map(r=>cols.map(k=>esc(r[k])).join(','))].join('\n'));
}
const publicAdminColumns='id,name,email,role,permissions,active,created_at';
async function adminList(req,res){const p=page(req.query);return ok(res,await base.list('admins',{...p,columns:publicAdminColumns,where:'(name LIKE ? OR email LIKE ?)',params:['%'+p.search+'%','%'+p.search+'%']}));}
const permissionSchema=z.array(z.enum(permissions)).max(permissions.length);
async function adminCreate(req,res){
 assert(req.user.role==='superadmin',403,'Only superadmin can create admins');
 const p=z.object({name:str(),email:z.string().email().toLowerCase(),password:z.string().min(12).max(72),permissions:permissionSchema}).parse(req.body);
 return ok(res,await tx(async db=>{const key=await base.insert('admins',{name:p.name,email:p.email,password_hash:await bcrypt.hash(p.password,12),role:'staff',permissions:JSON.stringify([...new Set(p.permissions)])},db);await audit(req.user.id,'create','admins',key,{},db);return one('SELECT '+publicAdminColumns+' FROM admins WHERE id=?',[key],db);}),201);
}
async function adminUpdate(req,res){
 assert(req.user.role==='superadmin',403,'Only superadmin can manage other admins');
 const p=z.object({name:str().optional(),email:z.string().email().toLowerCase().optional(),password:z.string().min(12).max(72).optional(),permissions:permissionSchema.optional(),active:z.boolean().optional()}).parse(req.body),key=paramId(req);
 return ok(res,await tx(async db=>{
  const old=await base.byId('admins',key,db,true);assert(old.role!=='superadmin',403,'Superadmin is protected; rotate the password using the seed/rotation script');
  const data={...p,token_version:old.token_version+1};if(p.permissions)data.permissions=JSON.stringify([...new Set(p.permissions)]);if(p.password){delete data.password;data.password_hash=await bcrypt.hash(p.password,12);}
  await base.update('admins',key,data,db);await audit(req.user.id,'update','admins',key,{fields:Object.keys(p)},db);return one('SELECT '+publicAdminColumns+' FROM admins WHERE id=?',[key],db);
 }));
}
async function settings(req,res){return ok(res,{items:(await query('SELECT * FROM settings ORDER BY setting_key')).map(x=>({...x,value:json(x.value)})),integration_status:{otp_mode:env.OTP_MODE,payment_mode:env.PAYMENT_MODE,sms_configured:Boolean(env.SMS_ENDPOINT)}});}
const settingSchemas={notify_guardian:z.boolean(),support_email:z.string().email(),support_phone:mobile,platform_name:str(120)};
async function settingUpdate(req,res){const k=req.params.key;assert(Object.hasOwn(settingSchemas,k),400,'Unsupported setting');const value=settingSchemas[k].parse(req.body.value);return ok(res,await tx(async db=>{await query('INSERT INTO settings(setting_key,value) VALUES (?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)',[k,JSON.stringify(value)],db);await audit(req.user.id,'update','settings',k,{},db);return {setting_key:k,value};}));}
const tickets=paged('support_tickets',{student_id:'id',status:'str'});
async function ticketUpdate(req,res){const p=z.object({status:z.enum(['open','resolved']),response:str(5000)}).parse(req.body);return ok(res,await tx(async db=>{await base.byId('support_tickets',paramId(req),db,true);const row=await base.update('support_tickets',paramId(req),p,db);await audit(req.user.id,'update','support_tickets',row.id,{},db);return row;}));}
const auditList=paged('audit_logs',{admin_id:'id',entity:'str'});
module.exports={permissions,dashboard,studentList,studentDetail,studentUpdate,payments,subscriptions,subscriptionUpdate,monitor,monitorDetail,resultList,resultDetail,publish,leaderboard,rules,awards,rewardCreate,rewardUpdate,smsLogs,smsRetry,smsTemplates,smsTemplateUpdate,reports,exportReport,adminList,adminCreate,adminUpdate,settings,settingUpdate,tickets,ticketUpdate,auditList};
