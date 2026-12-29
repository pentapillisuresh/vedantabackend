'use strict';
const bcrypt=require('bcryptjs');
const env=require('../src/config/env');
const {pool,query,one,tx}=require('../src/config/database');
const {assert}=require('../src/utils/errors');
const templates={
 welcome:'Dear {name}, welcome to ExamMate. Your student ID is {student_code}.',
 payment_success:'Dear {name}, your payment of Rs.{amount} for {exam} is successful. Receipt: {receipt}. Exam: {opens} to {closes}.',
 exam_open:'Dear {name}, {exam} is now available. Complete your exam by {closes}.',
 exam_reminder:'Dear {name}, {exam} closes on {closes}. Please complete your examination.',
 exam_submitted:'Dear {name}, your {exam} has been submitted. Results will be available after publication.',
 result_published:'Dear {name}, results for {exam} are published. Log in to view your marks and answer review.',
 reward:'Dear {name}, you earned {award} for {exam}. Log in to view your reward.',
 next_stage:'Dear {name}, subscription is now open for {exam}. Log in to view the schedule and subscribe.'
};
(async()=>{
 await tx(async db=>{
  for(const [i,name] of ['Class 6','Class 7','Class 8','Class 9','Class 10','Intermediate 1st Year','Intermediate 2nd Year'].entries())await query('INSERT IGNORE INTO classes(name,sort_order) VALUES (?,?)',[name,i+1],db);
  for(let i=1;i<=4;i++)await query('INSERT IGNORE INTO stages(name,sort_order) VALUES (?,?)',['Stage '+i,i],db);
  for(const c of await query("SELECT id FROM classes WHERE name IN ('Class 6','Class 7','Class 8','Class 9','Class 10')",[],db)){
   for(const name of ['English','Telugu','Hindi','Mathematics','Science','Social Studies'])await query('INSERT IGNORE INTO subjects(class_id,name) VALUES (?,?)',[c.id,name],db);
  }
  for(const [event,t] of Object.entries(templates))await query('INSERT IGNORE INTO sms_templates(event,template) VALUES (?,?)',[event,t],db);
  for(const [k,v] of Object.entries({notify_guardian:false,platform_name:'ExamMate'}))await query('INSERT IGNORE INTO settings(setting_key,value) VALUES (?,?)',[k,JSON.stringify(v)],db);
  const existing=await one("SELECT id FROM admins WHERE role='superadmin' LIMIT 1",[],db);
  if(!existing){
   assert(env.ADMIN_EMAIL&&env.ADMIN_PASSWORD,400,'Set ADMIN_EMAIL and ADMIN_PASSWORD before seeding the first admin');
   if(env.NODE_ENV==='production')assert(!env.ADMIN_PASSWORD.includes('ChangeThisLocal'),400,'Use unique production admin password');
   await query('INSERT INTO admins(name,email,password_hash,role,permissions) VALUES (?,?,?,\'superadmin\',JSON_ARRAY())',[env.ADMIN_NAME,env.ADMIN_EMAIL.toLowerCase(),await bcrypt.hash(env.ADMIN_PASSWORD,12)],db);
  }
 });
 console.log('Seeded classes, four stages, school subjects, SMS templates, and first superadmin. Configure real question banks and examination schedules in admin.');
})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());
