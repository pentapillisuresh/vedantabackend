'use strict';
const {one,query,tx}=require('../config/database');
const {assert}=require('../utils/errors');
const {code}=require('../utils/crypto');
const {json}=require('../utils/validation');
const {assignRanks}=require('./scoring');
const {audit}=require('../models/audit.model');
const sms=require('./sms.service');
async function publish(admin,examId){
 return tx(async db=>{
  const exam=await one('SELECT * FROM exams WHERE id=? FOR UPDATE',[examId],db);assert(exam,404,'Exam not found');
  if(exam.published_at)return {exam_id:examId,published_at:exam.published_at,already_published:true};
  assert(Date.now()>=+new Date(exam.exam_closes),409,'Results can only be published after the exam closes');
  assert(!await one("SELECT id FROM attempts WHERE exam_id=? AND state='in_progress' LIMIT 1",[examId],db),409,'Exam attempts are still being finalized. Retry shortly.');
  const rows=await query('SELECT * FROM results WHERE exam_id=? ORDER BY score DESC,elapsed_seconds ASC,id ASC',[examId],db);
  const rules=await query('SELECT * FROM reward_rules WHERE exam_id=?',[examId],db);
  const publishedAt=new Date();const ranked=assignRanks(rows);
  for(const r of ranked){
   await query('UPDATE results SET ranking=?,published_at=? WHERE id=?',[r.ranking,publishedAt,r.id],db);
   const student=await one('SELECT * FROM students WHERE id=?',[r.student_id],db);
   await sms.notifyStudent(student,'result_published',{name:student.name,exam:exam.title},'result:'+r.id,db);
   for(const rule of rules){
    if((rule.max_rank!==null&&r.ranking>rule.max_rank)||(rule.requires_pass&&!r.passed))continue;
    const cert=rule.certificate?code('CERT'):null;
    await query('INSERT INTO awards(result_id,rule_id,certificate_code,title,reward_description) VALUES (?,?,?,?,?)',[r.id,rule.id,cert,rule.title,rule.reward_description],db);
    await sms.notifyStudent(student,'reward',{name:student.name,award:rule.title,exam:exam.title},'reward:'+r.id+':'+rule.id,db);
   }
  }
  await query('UPDATE exams SET published_at=? WHERE id=?',[publishedAt,examId],db);
  await audit(admin.id,'publish','exams',examId,{results:rows.length},db);
  return {exam_id:examId,published_at:publishedAt,results_published:rows.length};
 });
}
async function detail(studentId,resultId){
 const r=await one('SELECT r.*,e.title,c.name AS class_name,st.name AS stage_name,s.name,s.student_code FROM results r JOIN exams e ON e.id=r.exam_id JOIN students s ON s.id=r.student_id JOIN classes c ON c.id=e.class_id JOIN stages st ON st.id=e.stage_id WHERE r.id=? AND r.student_id=? AND r.published_at IS NOT NULL',[resultId,studentId]);
 assert(r,404,'Published result not found');
 const qs=await query('SELECT position,subject_name,question,options,correct_index,selected_index,explanation FROM attempt_questions WHERE attempt_id=? ORDER BY position',[r.attempt_id]);
 return {...r,subject_breakdown:json(r.subject_breakdown),review:qs.map(q=>({position:q.position+1,subject:q.subject_name,question:q.question,options:json(q.options),correct_option:'ABCD'[q.correct_index],selected_option:q.selected_index===null?null:'ABCD'[q.selected_index],status:q.selected_index===null?'skipped':q.selected_index===q.correct_index?'correct':'wrong',explanation:q.explanation}))};
}
async function leaderboard(examId,student,limit=50,offset=0){
 const e=await one('SELECT class_id,published_at FROM exams WHERE id=?',[examId]);assert(e&&e.published_at,404,'Leaderboard has not been published');
 if(student)assert(e.class_id===student.class_id,403,'Leaderboard is for another class');
 return query('SELECT r.ranking,CONCAT(SUBSTRING_INDEX(s.name," ",1), " ", LEFT(SUBSTRING_INDEX(s.name," ",-1),1), ".") AS display_name,r.score,r.max_score,r.percentage,r.elapsed_seconds,(r.student_id=?) AS is_me FROM results r JOIN students s ON s.id=r.student_id WHERE r.exam_id=? AND r.published_at IS NOT NULL ORDER BY r.ranking,r.id LIMIT '+Number(limit)+' OFFSET '+Number(offset),[student?.id||0,examId]);
}
module.exports={publish,detail,leaderboard};
