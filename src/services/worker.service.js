'use strict';
const env=require('../config/env');
const {query}=require('../config/database');
const exam=require('./exam.service');
const sms=require('./sms.service');
let running=false,timer=null,lastReminder=0;
async function reminders(){
 // A deduplication key makes each reminder event idempotent.
 const open=await query("SELECT s.*,e.id AS exam_id,e.title,e.exam_closes FROM subscriptions su JOIN students s ON s.id=su.student_id JOIN exams e ON e.id=su.exam_id LEFT JOIN attempts a ON a.exam_id=e.id AND a.student_id=s.id WHERE su.status='active' AND s.active=1 AND e.status='active' AND e.exam_opens<=UTC_TIMESTAMP(3) AND e.exam_closes>UTC_TIMESTAMP(3) AND a.id IS NULL AND NOT EXISTS (SELECT 1 FROM sms_outbox o WHERE o.dedupe_key=CONCAT('open:',s.id,':',e.id,':student')) LIMIT 500");
 const day=v=>new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'}).format(new Date(v));
 for(const s of open)await sms.notifyStudent(s,'exam_open',{name:s.name,exam:s.title,closes:day(s.exam_closes)},'open:'+s.id+':'+s.exam_id);
 const closing=await query("SELECT s.*,e.id AS exam_id,e.title,e.exam_closes FROM subscriptions su JOIN students s ON s.id=su.student_id JOIN exams e ON e.id=su.exam_id LEFT JOIN attempts a ON a.exam_id=e.id AND a.student_id=s.id WHERE su.status='active' AND s.active=1 AND e.exam_closes BETWEEN UTC_TIMESTAMP(3) AND DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 24 HOUR) AND e.exam_opens<=UTC_TIMESTAMP(3) AND a.id IS NULL AND NOT EXISTS (SELECT 1 FROM sms_outbox o WHERE o.dedupe_key=CONCAT('closing:',s.id,':',e.id,':student')) LIMIT 500");
 for(const s of closing)await sms.notifyStudent(s,'exam_reminder',{name:s.name,exam:s.title,closes:day(s.exam_closes)},'closing:'+s.id+':'+s.exam_id);
 const next=await query(`SELECT DISTINCT s.*,e.id AS exam_id,e.title FROM students s JOIN exams e ON e.class_id=s.class_id JOIN stages st ON st.id=e.stage_id
 WHERE s.active=1 AND e.status='active' AND st.sort_order>1 AND e.subscription_opens<=UTC_TIMESTAMP(3) AND e.subscription_closes>UTC_TIMESTAMP(3)
 AND EXISTS (SELECT 1 FROM results r JOIN exams p ON p.id=r.exam_id JOIN stages ps ON ps.id=p.stage_id WHERE r.student_id=s.id AND ps.sort_order=st.sort_order-1 AND (e.prerequisite<>'qualified' OR (r.passed=1 AND r.published_at IS NOT NULL)))
 AND NOT EXISTS (SELECT 1 FROM subscriptions su WHERE su.student_id=s.id AND su.exam_id=e.id)
 AND NOT EXISTS (SELECT 1 FROM sms_outbox o WHERE o.dedupe_key=CONCAT('next-stage:',s.id,':',e.id,':student')) LIMIT 500`);
 for(const s of next)await sms.notifyStudent(s,'next_stage',{name:s.name,exam:s.title},'next-stage:'+s.id+':'+s.exam_id);

}
async function tick(){
 if(running)return;running=true;
 try{
  await exam.processDue();
  if(env.SMS_WORKER_ENABLED){if(Date.now()-lastReminder>60000){await reminders();lastReminder=Date.now();}await sms.processQueue();}
 }catch(e){console.error('Worker error',e.code||e.message);}finally{running=false;}
}
function start(){if(timer)return;timer=setInterval(tick,env.WORKER_INTERVAL_MS);timer.unref();void tick();}
function stop(){if(timer)clearInterval(timer);timer=null;}
module.exports={start,stop,tick};
