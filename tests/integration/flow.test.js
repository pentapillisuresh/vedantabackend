'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomInt}=require('node:crypto');
const envAllowed=process.env.RUN_DB_INTEGRATION==='1';
test('full registration, Excel import, payment, examination, publication and PDF flow', {skip:!envAllowed,timeout:120000},async()=>{
 require('dotenv').config();assert(process.env.DB_NAME.endsWith('_test'),'Use a disposable database with name ending _test');assert.equal(process.env.OTP_MODE,'demo');assert.equal(process.env.PAYMENT_MODE,'demo');
 const app=require('../../src/app'),{query,pool}=require('../../src/config/database');const ExcelJS=require('exceljs');
 const server=app.listen(0);await new Promise(r=>server.once('listening',r));const root='http://127.0.0.1:'+server.address().port+'/api/v1';
 let adminToken,token;const nonce=Date.now().toString(36);
 const call=async(method,path,body,bearer,expected=200)=>{const r=await fetch(root+path,{method,headers:{...(body&&!(body instanceof FormData)?{'Content-Type':'application/json'}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{})},...(body?{body:body instanceof FormData?body:JSON.stringify(body)}:{})});const type=r.headers.get('content-type')||'';const data=type.includes('json')?await r.json():Buffer.from(await r.arrayBuffer());assert.equal(r.status,expected,JSON.stringify(data).slice(0,1000));return data.data??data;};
 try{
  adminToken=(await call('POST','/auth/admin/login',{email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD})).token;
  const c=await call('POST','/admin/classes',{name:'Integration Class '+nonce,sort_order:100},adminToken,201);
  const stage=(await call('GET','/public/stages'))[0];
  const s1=await call('POST','/admin/subjects',{name:'English',class_id:c.id},adminToken,201);
  const s2=await call('POST','/admin/subjects',{name:'Maths',class_id:c.id},adminToken,201);
  for(const subject of [s1,s2]){
   const wb=new ExcelJS.Workbook();const ws=wb.addWorksheet('Questions');ws.addRow(['Question','Option A','Option B','Option C','Option D','Correct Option','Answer Explanation','Topic','Difficulty']);
   for(let i=0;i<20;i++)ws.addRow([subject.name+' question '+i,'Correct','Other A','Other B','Other C','A','The correct choice is Correct.','','Easy']);
   const file=await wb.xlsx.writeBuffer();
   const form=()=>{const f=new FormData();f.set('class_id',String(c.id));f.set('stage_id',String(stage.id));f.set('subject_id',String(subject.id));f.set('file',new Blob([file]),'questions.xlsx');return f;};
   let f=form();f.set('commit','false');const preview=await call('POST','/admin/questions/import',f,adminToken);assert.equal(preview.valid,20);
   f=form();f.set('commit','true');const imported=await call('POST','/admin/questions/import',f,adminToken);assert.equal(imported.inserted,20);
  }
  const n=Date.now(), e=await call('POST','/admin/exams',{class_id:c.id,stage_id:stage.id,title:'Integration Exam',fee_paise:29900,subscription_opens:new Date(n-60000).toISOString(),subscription_closes:new Date(n+1200000).toISOString(),exam_opens:new Date(n-60000).toISOString(),exam_closes:new Date(n+1200000).toISOString(),status:'active',distribution:[{subject_id:s1.id,question_count:15},{subject_id:s2.id,question_count:15}]},adminToken,201);
  await call('POST','/admin/reward-rules',{exam_id:e.id,title:'Participation',certificate:true},adminToken,201);
  const mobile='9'+String(randomInt(100000000,1000000000));
  const otp=await call('POST','/auth/otp/send',{mobile,purpose:'register'});
  const registration=await call('POST','/auth/register',{mobile,challenge_id:otp.challenge_id,otp:otp.demo_otp,name:'Integration Student',class_id:c.id,relation_type:'Father',relation_mobile:mobile,institute_name:'Test Institute',consent:true},null,201);token=registration.token;
  assert(!Object.hasOwn(registration.student,'branch'));
  await call('POST','/student/attempts/start',{exam_id:e.id,accept_rules:true},token,402);
  const p=await call('POST','/student/payments/orders',{exam_id:e.id},token,201);
  await call('POST','/student/payments/demo-confirm',{payment_id:p.id},token);
  await call('POST','/student/payments/demo-confirm',{payment_id:p.id},token);
  const receipt=await call('GET','/student/payments/'+p.id+'/receipt',null,token);assert.equal(receipt.subarray(0,4).toString(),'%PDF');
  const a=await call('POST','/student/attempts/start',{exam_id:e.id,accept_rules:true},token,201);assert.equal(a.total_questions,30);assert(!JSON.stringify(a).includes('explanation'));
  const first=a.question.position;
  let v=await call('POST','/student/attempts/'+a.attempt_id+'/actions',{type:'skip',position:first},token);
  v=await call('POST','/student/attempts/'+a.attempt_id+'/actions',{type:'navigate',position:first},token);assert.equal(v.question.position,first);
  const opt=v.question.options.find(o=>o.text==='Correct').key;
  v=await call('POST','/student/attempts/'+a.attempt_id+'/actions',{type:'answer',position:first,option:opt},token);assert.equal(v.answered_count,1);
  v=await call('POST','/student/attempts/'+a.attempt_id+'/actions',{type:'navigate',position:first},token);assert(v.action_error);
  v=await call('POST','/student/attempts/'+a.attempt_id+'/actions',{type:'submit',confirm:true},token);assert.equal(v.state,'submitted');assert.equal(v.result_status,'awaiting_publication');
  const hidden=(await call('GET','/student/results',null,token))[0];assert.equal(hidden.score,null);assert.equal(hidden.result_id,null);
  await call('POST','/admin/results/'+e.id+'/publish',{},adminToken,409);
  // Test-only direct clock adjustment after submission, avoiding a lengthy wall-clock wait.
  await query('UPDATE exams SET subscription_closes=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 1 SECOND),exam_closes=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 1 SECOND) WHERE id=?',[e.id]);
  await call('POST','/admin/results/'+e.id+'/publish',{},adminToken);
  const list=await call('GET','/student/results',null,token),result=list[0];assert.equal(result.score,1);assert.equal(result.ranking,1);
  const detail=await call('GET','/student/results/'+result.result_id,null,token);assert.equal(detail.review.length,30);assert.equal(detail.correct_count,1);assert.equal(detail.skipped_count,29);
  const report=await call('GET','/student/results/'+result.result_id+'/pdf',null,token);assert.equal(report.subarray(0,4).toString(),'%PDF');
  const lb=await call('GET','/student/leaderboard/'+e.id,null,token);assert.equal(lb[0].ranking,1);
  const awards=await call('GET','/student/awards',null,token);assert.equal(awards.length,1);
  const cert=await call('GET','/student/awards/'+awards[0].id+'/certificate',null,token);assert.equal(cert.subarray(0,4).toString(),'%PDF');
  const verification=await call('GET','/public/certificates/verify/'+awards[0].certificate_code);assert.equal(verification.valid,true);
 }finally{await new Promise(r=>server.close(r));await pool.end();}
});
