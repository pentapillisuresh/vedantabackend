'use strict';
const {one,query}=require('../config/database');
const {assert}=require('../utils/errors');
const base=require('./base');
async function get(id,db,lock=false){return base.byId('exams',id,db,lock);}
async function distribution(examId,db){return query('SELECT d.subject_id,s.name AS subject_name,d.question_count FROM exam_distribution d JOIN subjects s ON s.id=d.subject_id WHERE d.exam_id=? ORDER BY d.subject_id',[examId],db);}
async function checkBank(exam,dist,db){
 assert(dist.reduce((a,d)=>a+d.question_count,0)===30,400,'Subject distribution must total 30 questions');
 for(const d of dist){
 const subject=await one('SELECT id FROM subjects WHERE id=? AND class_id=? AND active=1',[d.subject_id,exam.class_id],db);assert(subject,400,'Subject does not belong to the selected active class');
 const row=await one('SELECT COUNT(*) AS n FROM questions WHERE class_id=? AND stage_id=? AND subject_id=? AND active=1',[exam.class_id,exam.stage_id,d.subject_id],db);
 assert(row.n>=d.question_count,409,'Insufficient active questions for subject '+d.subject_id,'INSUFFICIENT_QUESTIONS',{subject_id:d.subject_id,required:d.question_count,available:row.n});
 }
}
async function prerequisite(student,exam,db){
 if(exam.prerequisite==='none')return;
 const previous=await one('SELECT e.id FROM exams e JOIN stages s ON s.id=e.stage_id WHERE e.class_id=? AND s.sort_order<(SELECT sort_order FROM stages WHERE id=?) ORDER BY s.sort_order DESC LIMIT 1',[exam.class_id,exam.stage_id],db);
 if(previous){const result=await one('SELECT passed,published_at FROM results WHERE student_id=? AND exam_id=?',[student.id,previous.id],db);assert(result&&(exam.prerequisite==='completed'||(result.passed&&result.published_at)),403,'Previous stage requirement not met','STAGE_LOCKED');}
}
module.exports={get,distribution,checkBank,prerequisite};
