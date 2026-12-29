'use strict';
const bcrypt=require('bcryptjs');
const crypto=require('node:crypto');
const env=require('../config/env');
const {one,query,tx}=require('../config/database');
const {sign}=require('../middleware/auth');
const {assert,HttpError}=require('../utils/errors');
const {z,id,mobile,str,ok}=require('../utils/validation');
const {mac,equal,uuid,code}=require('../utils/crypto');
const studentModel=require('../models/student.model');
const sms=require('../services/sms.service');
const otpSchema=z.object({mobile,purpose:z.enum(['register','login'])});
const verify=z.object({mobile,challenge_id:z.string().uuid(),otp:z.string().regex(/^\d{6}$/)});
const registration=verify.extend({name:str(),class_id:id,relation_type:z.enum(['Father','Mother','Guardian','Other']),relation_mobile:mobile,institute_name:str(200),consent:z.literal(true)});
async function sendOtp(req,res){
 const p=otpSchema.parse(req.body);
 // Generic send response for both account states; existence checked at verification.
 const recent=await one("SELECT COUNT(*) AS n FROM otp_challenges WHERE mobile=? AND created_at>DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 10 MINUTE)",[p.mobile]);assert(recent.n<5,429,'Too many OTP requests. Try again later.','OTP_RATE_LIMIT');
 const cid=uuid(),otp=env.OTP_MODE==='demo'?env.DEMO_OTP:String(crypto.randomInt(100000,1000000));
 await tx(async db=>{
  await query('UPDATE otp_challenges SET consumed_at=UTC_TIMESTAMP(3) WHERE mobile=? AND purpose=? AND consumed_at IS NULL',[p.mobile,p.purpose],db);
  await query('INSERT INTO otp_challenges(id,mobile,purpose,code_hash,expires_at) VALUES (?,?,?,?,?)',[cid,p.mobile,p.purpose,mac(env.OTP_SECRET,cid+':'+otp),new Date(Date.now()+env.OTP_TTL_SECONDS*1000)],db);
 });
 if(env.OTP_MODE==='live'){try{await sms.send(p.mobile,'Your ExamMate verification code is '+otp+'. It expires in '+Math.ceil(env.OTP_TTL_SECONDS/60)+' minutes. Do not share it.','otp');}catch{await query('UPDATE otp_challenges SET consumed_at=UTC_TIMESTAMP(3) WHERE id=?',[cid]);throw new HttpError(503,'Unable to send verification SMS. Try again.','SMS_UNAVAILABLE');}}
 return ok(res,{challenge_id:cid,expires_in:env.OTP_TTL_SECONDS,...(env.OTP_MODE==='demo'?{demo_otp:otp}:{}),message:'Verification code requested'});
}
async function verifyChallenge(p,purpose,db){
 const c=await one('SELECT * FROM otp_challenges WHERE id=? AND mobile=? AND purpose=? FOR UPDATE',[p.challenge_id,p.mobile,purpose],db);
 if(!c||c.consumed_at||new Date(c.expires_at)<=new Date()||c.attempts>=5)return false;
 if(!equal(c.code_hash,mac(env.OTP_SECRET,c.id+':'+p.otp))){
  await query('UPDATE otp_challenges SET attempts=attempts+1 WHERE id=?',[c.id],db);return false;
 }
 await query('UPDATE otp_challenges SET consumed_at=UTC_TIMESTAMP(3) WHERE id=?',[c.id],db);return true;
}
async function register(req,res){
 const p=registration.parse(req.body);
 const out=await tx(async db=>{
  if(!await verifyChallenge(p,'register',db))return null;
  assert(!await studentModel.byMobile(p.mobile,db,true),409,'Mobile number is already registered','ALREADY_REGISTERED');
  assert(await one('SELECT id FROM classes WHERE id=? AND active=1',[p.class_id],db),400,'Choose an active class');
  const r=await query('INSERT INTO students(student_code,name,mobile,class_id,relation_type,relation_mobile,institute_name,verified_at,consent_at) VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',[code('EXM'),p.name,p.mobile,p.class_id,p.relation_type,p.relation_mobile,p.institute_name],db);
  const student=await one('SELECT * FROM students WHERE id=?',[r.insertId],db);
  // Profile is created only after a verified OTP; no branch is stored.
  await sms.notifyStudent(student,'welcome',{name:student.name,student_code:student.student_code},'welcome:'+student.id,db);
  return {token:sign(student,'student'),student:await studentModel.profile(student.id,db)};
 });
 assert(out,400,'Invalid, expired or already used OTP','INVALID_OTP');return ok(res,out,201);
}
async function login(req,res){
 const p=verify.parse(req.body);
 const out=await tx(async db=>{
  if(!await verifyChallenge(p,'login',db))return null;
  const s=await studentModel.byMobile(p.mobile,db,true);assert(s&&s.active,401,'Account not available','UNAUTHORIZED');
  assert(!await one("SELECT id FROM attempts WHERE student_id=? AND state='in_progress' AND deadline_at>UTC_TIMESTAMP(3)",[s.id],db),409,'An examination is already open on another session. Resume it in the original tab.','EXAM_SESSION_ACTIVE');
  await query('UPDATE students SET token_version=token_version+1 WHERE id=?',[s.id],db);s.token_version++;
  return {token:sign(s,'student'),student:await studentModel.profile(s.id,db)};
 });assert(out,400,'Invalid, expired or already used OTP','INVALID_OTP');return ok(res,out);
}
async function adminLogin(req,res){
 const p=z.object({email:z.string().email().toLowerCase(),password:z.string().min(1).max(200)}).parse(req.body);
 const admin=await one('SELECT * FROM admins WHERE email=?',[p.email]);
 const valid=await bcrypt.compare(p.password,admin?.password_hash||'$2b$12$C6UzMDM.H6dfI/f/IKcEe.3x9IpXxBYZT5nEfyguV5bL.6Ms6ULuS');
 assert(admin&&admin.active&&valid,401,'Invalid credentials','UNAUTHORIZED');
 return ok(res,{token:sign(admin,'admin'),admin:{id:admin.id,name:admin.name,email:admin.email,role:admin.role,permissions:admin.permissions}});
}
async function logout(req,res){
 if(req.user.student_code)assert(!await one("SELECT id FROM attempts WHERE student_id=? AND state='in_progress' AND deadline_at>UTC_TIMESTAMP(3)",[req.user.id]),409,'Submit the active exam before logging out');
 await query('UPDATE '+(req.user.student_code?'students':'admins')+' SET token_version=token_version+1 WHERE id=?',[req.user.id]);return ok(res,{logged_out:true});
}
module.exports={sendOtp,register,login,adminLogin,logout};
