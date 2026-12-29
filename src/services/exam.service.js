'use strict';
const {one,query,tx}=require('../config/database');
const {assert}=require('../utils/errors');
const {shuffle}=require('../utils/crypto');
const {json}=require('../utils/validation');
const examModel=require('../models/exam.model');
const attempts=require('../models/attempt.model');
const clock=require('./exam-clock');
const {scoreQuestions}=require('./scoring');
const sms=require('./sms.service');
function makeSnapshot(row){
 const opts=json(row.options).map((text,index)=>({text,index}));const shuffled=shuffle(opts);
 return {...row,options:shuffled.map(x=>x.text),correct_index:shuffled.findIndex(x=>x.index===row.correct_index)};
}
function safeView(a,qs,now=Date.now()){
 const done=a.state!=='in_progress';
 const response={attempt_id:a.id,exam_id:a.exam_id,state:a.state,server_time:new Date(now),started_at:a.started_at,deadline_at:a.deadline_at,overall_remaining_ms:done?0:Math.max(0,+new Date(a.deadline_at)-now),violation_count:a.violation_count,
  palette:qs.map(q=>({position:q.position+1,status:q.selected_index!==null?'answered':q.expired?'expired':q.position===a.current_position&&!done?'current':q.visited?'skipped':'unvisited',remaining_ms:q.remaining_ms})),
  answered_count:qs.filter(q=>q.selected_index!==null).length,total_questions:qs.length,result_status:done?'awaiting_publication':null};
 if(!done&&a.current_position!==null){
  const q=qs[a.current_position];response.question={position:q.position+1,subject:q.subject_name,text:q.question,options:q.options.map((text,i)=>({key:'ABCD'[i],text})),remaining_ms:q.remaining_ms};
 }
 return response;
}
async function finish(a,qs,exam,state,when,db){
 if(a.state!=='in_progress')return;
 a.state=state;a.finished_at=when;a.current_position=null;
 const s=scoreQuestions(qs,exam),elapsed=Math.max(0,Math.min(900,Math.ceil((+when-+new Date(a.started_at))/1000)));
 await query('INSERT INTO results(attempt_id,student_id,exam_id,correct_count,wrong_count,skipped_count,score,max_score,percentage,passed,elapsed_seconds,subject_breakdown) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',[a.id,a.student_id,a.exam_id,s.correct,s.wrong,s.skipped,s.score,s.maxScore,s.percentage,s.passed,elapsed,JSON.stringify(s.subjects)],db);
 const student=await one('SELECT * FROM students WHERE id=?',[a.student_id],db);
 await sms.notifyStudent(student,'exam_submitted',{name:student.name,exam:exam.title},'submitted:'+a.id,db);
}
async function start(student,examId,sessionId){
 return tx(async db=>{
  await one('SELECT id FROM students WHERE id=? FOR UPDATE',[student.id],db);
  const exam=await examModel.get(examId,db,true);
  assert(exam.class_id===student.class_id&&exam.status==='active'&&!exam.published_at,403,'Examination not available');
  const old=await one('SELECT * FROM attempts WHERE student_id=? AND exam_id=? FOR UPDATE',[student.id,examId],db);
  if(old){assert(old.session_id===sessionId||old.state!=='in_progress',409,'Examination is bound to another login session','EXAM_SESSION_ACTIVE');return actLoaded(await attempts.load(old.id,db),exam,{},db);}
  const now=Date.now();
  assert(now>=+new Date(exam.exam_opens)&&now<+new Date(exam.exam_closes),409,'Examination is outside the date window','EXAM_NOT_OPEN');
  assert(!await one("SELECT id FROM attempts WHERE student_id=? AND state='in_progress' AND deadline_at>UTC_TIMESTAMP(3)",[student.id],db),409,'Another exam is already running','EXAM_SESSION_ACTIVE');
  const sub=await one("SELECT id FROM subscriptions WHERE student_id=? AND exam_id=? AND status='active'",[student.id,examId],db);assert(sub,402,'Active subscription required','PAYMENT_REQUIRED');
  await examModel.prerequisite(student,exam,db);
  const dist=await examModel.distribution(examId,db);await examModel.checkBank(exam,dist,db);
  const selected=[];
  // Random pick per subject then global shuffle, preserving exactly the configured distribution.
  for(const d of dist){
   const ids=await query('SELECT id FROM questions WHERE class_id=? AND stage_id=? AND subject_id=? AND active=1',[exam.class_id,exam.stage_id,d.subject_id],db);
   const picked=shuffle(ids).slice(0,d.question_count).map(x=>x.id);
   assert(picked.length===d.question_count,409,'Question bank changed. Try again.');
   const rows=await query('SELECT q.*,s.name AS subject_name FROM questions q JOIN subjects s ON s.id=q.subject_id WHERE q.id IN ('+picked.map(()=>'?').join(',')+') AND q.active=1',picked,db);
   assert(rows.length===d.question_count,409,'Question bank changed. Try again.');
   selected.push(...rows.map(makeSnapshot));
  }
  const startTime=new Date(),deadline=new Date(Math.min(+startTime+900000,+new Date(exam.exam_closes)));
  assert(+startTime<+deadline,409,'Examination closed');
  const r=await query('INSERT INTO attempts(student_id,exam_id,subscription_id,session_id,current_position,started_at,deadline_at,cursor_at) VALUES (?,?,?,?,0,?,?,?)',[student.id,examId,sub.id,sessionId,startTime,deadline,startTime],db);
  const questions=shuffle(selected);
  for(let i=0;i<questions.length;i++){const q=questions[i];await query('INSERT INTO attempt_questions(attempt_id,position,question_id,subject_id,subject_name,question,options,correct_index,explanation,visited) VALUES (?,?,?,?,?,?,?,?,?,?)',[r.insertId,i,q.id,q.subject_id,q.subject_name,q.question,JSON.stringify(q.options),q.correct_index,q.explanation,i===0],db);}
  const loaded=await attempts.load(r.insertId,db);return safeView(loaded.attempt,loaded.questions);
 });
}
async function actLoaded(loaded,exam,action,db){
 const {attempt:a,questions:qs}=loaded;
 if(a.state!=='in_progress'){const published=await one('SELECT id FROM results WHERE attempt_id=? AND published_at IS NOT NULL',[a.id],db);return {...safeView(a,qs),result_status:published?'published':'awaiting_publication',...(published?{result_id:published.id}:{})};}
 const now=Date.now();const tick=clock.advance(a,qs,now);
 if(tick.finish){await finish(a,qs,exam,tick.finish,tick.finishedAt,db);await attempts.persist(a,qs,db);return safeView(a,qs,now);}
 let action_error=null;
 const pos=a.current_position,q=qs[pos];
 if(action.type==='answer'){
  if(action.position!==pos+1||!clock.canAnswer(q))action_error='Question changed or expired. Answer was not accepted.';
  else{q.selected_index='ABCD'.indexOf(action.option);q.locked_at=new Date(now);a.current_position=clock.nextPosition(qs,pos);}
 }else if(action.type==='navigate'){
  const target=action.position-1;
  if(target<0||target>=qs.length||!clock.canAnswer(qs[target]))action_error='Question is locked or expired.';
  else a.current_position=target;
 }else if(action.type==='skip'){
  if(action.position!==pos+1)action_error='Question changed or expired.';
  else a.current_position=clock.nextPosition(qs,pos);
 }else if(action.type==='submit'){
  await finish(a,qs,exam,'submitted',new Date(now),db);
 }else if(action.type==='violation'){
  await query('INSERT INTO violations(attempt_id,event_type,detail) VALUES (?,?,?)',[a.id,action.event_type,action.detail||null],db);
  a.violation_count++;
  if(exam.violation_limit>0&&a.violation_count>=exam.violation_limit)await finish(a,qs,exam,'violation',new Date(now),db);
 }
 if(a.state==='in_progress'&&a.current_position===null)await finish(a,qs,exam,'submitted',new Date(now),db);
 if(a.current_position!==null)qs[a.current_position].visited=true;
 await attempts.persist(a,qs,db);
 return {...safeView(a,qs,now),...(action_error?{action_error}:{})};
}
async function action(student,attemptId,sessionId,input={}){
 return tx(async db=>{
  const loaded=await attempts.load(attemptId,db,true);assert(loaded&&loaded.attempt.student_id===student.id,404,'Attempt not found');
  const a=loaded.attempt;assert(a.session_id===sessionId||a.state!=='in_progress',409,'Examination is bound to another session','EXAM_SESSION_ACTIVE');
  const exam=await examModel.get(a.exam_id,db);
  return actLoaded(loaded,exam,input,db);
 });
}
async function processDue(){
 const due=await query("SELECT a.id FROM attempts a LEFT JOIN attempt_questions q ON q.attempt_id=a.id AND q.position=a.current_position WHERE a.state='in_progress' AND (a.deadline_at<=UTC_TIMESTAMP(3) OR q.id IS NULL OR TIMESTAMPDIFF(MICROSECOND,a.cursor_at,UTC_TIMESTAMP(3))>=q.remaining_ms*1000) ORDER BY a.deadline_at LIMIT 200");
 for(const {id} of due){try{await tx(async db=>{const loaded=await attempts.load(id,db,true);if(!loaded||loaded.attempt.state!=='in_progress')return;const exam=await examModel.get(loaded.attempt.exam_id,db);await actLoaded(loaded,exam,{},db);});}catch(e){console.error('Attempt worker error',id,e.code||e.message);}}
}
module.exports={start,action,processDue,safeView,makeSnapshot,actLoaded};
