'use strict';
const env=require('../config/env');
const {query,one,tx}=require('../config/database');
const {assert}=require('../utils/errors');
async function send(mobile,message,event){
 if(!env.SMS_ENDPOINT)throw Error('SMS provider not configured');
 const response=await fetch(env.SMS_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json',...(env.SMS_API_KEY?{Authorization:'Bearer '+env.SMS_API_KEY}:{})},body:JSON.stringify({to:'+91'+mobile,message,event,senderId:env.SMS_SENDER_ID,templateId:env.smsTemplateIds[event]||null}),signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('SMS provider HTTP '+response.status);
 const result=await response.json();if(result.success!==true)throw Error('SMS provider did not accept message');
 return String(result.messageId||'accepted').slice(0,255);
}
function render(template,values){return template.replace(/\{([a-zA-Z0-9_]+)\}/g,(_,k)=>String(values[k]??''));}
async function enqueue(event,mobile,values,dedupeKey,db){
 const t=await one('SELECT template,enabled FROM sms_templates WHERE event=?',[event],db);
 if(!t||!t.enabled)return;
 await query('INSERT IGNORE INTO sms_outbox(event,mobile,message,dedupe_key) VALUES (?,?,?,?)',[event,mobile,render(t.template,values),dedupeKey],db);
}
async function notifyStudent(student,event,values,key,db){
 await enqueue(event,student.mobile,values,key+':student',db);
 const setting=await one("SELECT value FROM settings WHERE setting_key='notify_guardian'",[],db);
 const on=setting&&(typeof setting.value==='string'?JSON.parse(setting.value):setting.value);
 if(on===true&&student.relation_mobile!==student.mobile)await enqueue(event,student.relation_mobile,values,key+':guardian',db);
}
async function processQueue(){
 if(!env.SMS_ENDPOINT)return; // queued visibly until real credentials are available
 await query("UPDATE sms_outbox SET status='queued',next_attempt_at=UTC_TIMESTAMP(3) WHERE status='sending' AND next_attempt_at<UTC_TIMESTAMP(3)");
 const batch=await tx(async db=>{
  const rows=await query("SELECT * FROM sms_outbox WHERE status='queued' AND next_attempt_at<=UTC_TIMESTAMP(3) ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED",[],db);
  for(const r of rows)await query("UPDATE sms_outbox SET status='sending',attempts=attempts+1,next_attempt_at=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 5 MINUTE) WHERE id=?",[r.id],db);
  return rows;
 });
 for(const r of batch){try{const providerId=await send(r.mobile,r.message,r.event);await query("UPDATE sms_outbox SET status='sent',provider_id=?,sent_at=UTC_TIMESTAMP(3),last_error=NULL WHERE id=?",[providerId,r.id]);}catch(e){await query("UPDATE sms_outbox SET status=?,next_attempt_at=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 5 MINUTE),last_error=? WHERE id=?",[r.attempts+1>=5?'failed':'queued',String(e.message).slice(0,500),r.id]);}}
}
module.exports={send,render,enqueue,notifyStudent,processQueue};
