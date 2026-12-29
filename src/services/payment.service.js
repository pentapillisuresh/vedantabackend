'use strict';
const env=require('../config/env');
const {one,query,tx}=require('../config/database');
const {assert,HttpError}=require('../utils/errors');
const {code,mac,equal}=require('../utils/crypto');
const examModel=require('../models/exam.model');
const sms=require('./sms.service');
async function razor(method,path,body){
 const res=await fetch('https://api.razorpay.com/v1'+path,{method,headers:{Authorization:'Basic '+Buffer.from(env.RAZORPAY_KEY_ID+':'+env.RAZORPAY_KEY_SECRET).toString('base64'),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw new HttpError(502,'Payment provider unavailable or rejected request','PAYMENT_PROVIDER_ERROR');
 return res.json();
}
async function createOrder(student,examId){
 return tx(async db=>{
  const exam=await examModel.get(examId,db,true);const now=Date.now();
  assert(exam.class_id===student.class_id&&exam.status==='active'&&!exam.published_at,403,'Examination is not available');
  const existing=await one('SELECT * FROM payments WHERE student_id=? AND exam_id=? FOR UPDATE',[student.id,examId],db);
  if(existing?.status==='paid')return checkout(existing);
  assert(now>=+new Date(exam.subscription_opens)&&now<+new Date(exam.subscription_closes),409,'Subscription is not open','SUBSCRIPTION_CLOSED');
  await examModel.prerequisite(student,exam,db);
  assert(!existing||existing.status!=='refunded',409,'Payment was refunded. Contact support.');
  let p=existing;
  if(!p){const r=await query('INSERT INTO payments(student_id,exam_id,receipt_code,provider,amount_paise) VALUES (?,?,?,?,?)',[student.id,examId,code('RCPT'),env.PAYMENT_MODE,exam.fee_paise],db);p=await one('SELECT * FROM payments WHERE id=?',[r.insertId],db);}
  assert(p.provider===env.PAYMENT_MODE,409,'Previous order uses a different checkout provider. Contact support.');
  if(p.status==='failed'&&p.provider_order_id){await query("UPDATE payments SET status='pending' WHERE id=?",[p.id],db);p.status='pending';}
  if(!p.provider_order_id){
   const order=p.provider==='demo'?{id:code('demo_order')} : await razor('POST','/orders',{amount:p.amount_paise,currency:'INR',receipt:p.receipt_code});
   await query("UPDATE payments SET provider_order_id=?,status='pending' WHERE id=?",[order.id,p.id],db);p.provider_order_id=order.id;
  }
  return checkout(p);
 });
}
function checkout(p){return {id:p.id,exam_id:p.exam_id,provider:p.provider,order_id:p.provider_order_id,amount:p.amount_paise,currency:p.currency,status:p.status,receipt_code:p.receipt_code,key_id:p.provider==='razorpay'?env.RAZORPAY_KEY_ID:undefined};}
async function markPaid(orderId,providerPayment,provider,studentId=null,eventId=null){
 return tx(async db=>{
  if(eventId){const r=await query('INSERT IGNORE INTO webhook_events(event_id) VALUES (?)',[eventId],db);if(!r.affectedRows)return {duplicate:true};}
  const p=await one('SELECT * FROM payments WHERE provider_order_id=? FOR UPDATE',[orderId],db);
  assert(p&&p.provider===provider&&(!studentId||p.student_id===studentId),404,'Payment order not found');
  if(p.status==='paid'){assert(p.provider_payment_id===providerPayment.id,409,'Payment order already settled');return checkout(p);}
  assert(p.status!=='refunded',409,'Payment was refunded');
  assert(providerPayment.order_id===orderId&&providerPayment.amount===p.amount_paise&&providerPayment.currency==='INR'&&providerPayment.status==='captured',400,'Captured amount, currency or order does not match');
  await query("UPDATE payments SET status='paid',provider_payment_id=?,paid_at=UTC_TIMESTAMP(3) WHERE id=?",[providerPayment.id,p.id],db);
  await query("INSERT INTO subscriptions(student_id,exam_id,payment_id,status) VALUES (?,?,?,'active')",[p.student_id,p.exam_id,p.id],db);
  const student=await one('SELECT * FROM students WHERE id=?',[p.student_id],db);
  const exam=await one('SELECT title,exam_opens,exam_closes FROM exams WHERE id=?',[p.exam_id],db);
  const date=v=>new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(v));
  await sms.notifyStudent(student,'payment_success',{name:student.name,exam:exam.title,amount:(p.amount_paise/100).toFixed(2),receipt:p.receipt_code,opens:date(exam.exam_opens),closes:date(exam.exam_closes)},'payment:'+p.id,db);
  return checkout({...p,status:'paid'});
 });
}
async function demoConfirm(student,paymentId){
 assert(env.PAYMENT_MODE==='demo'&&env.NODE_ENV!=='production',403,'Demo payment is disabled');
 const p=await one('SELECT * FROM payments WHERE id=? AND student_id=? AND provider=?',[paymentId,student.id,'demo']);assert(p&&p.provider_order_id,404,'Order not found');
 return markPaid(p.provider_order_id,{id:'demo_pay_'+p.id,order_id:p.provider_order_id,amount:p.amount_paise,currency:'INR',status:'captured'},'demo',student.id);
}
async function verify(student,{razorpay_order_id,razorpay_payment_id,razorpay_signature}){
 assert(env.PAYMENT_MODE==='razorpay',409,'Live checkout is not configured');
 const order=await one("SELECT id,provider_order_id FROM payments WHERE provider_order_id=? AND student_id=? AND provider='razorpay'",[razorpay_order_id,student.id]);assert(order,404,'Payment order not found');
 assert(equal(mac(env.RAZORPAY_KEY_SECRET,order.provider_order_id+'|'+razorpay_payment_id),razorpay_signature),400,'Invalid payment signature','INVALID_SIGNATURE');
 const payment=await razor('GET','/payments/'+encodeURIComponent(razorpay_payment_id));
 return markPaid(order.provider_order_id,payment,'razorpay',student.id);
}
async function webhook(raw,signature,eventId){
 assert(env.PAYMENT_MODE==='razorpay'&&Buffer.isBuffer(raw),400,'Live payment webhook unavailable');
 assert(equal(mac(env.RAZORPAY_WEBHOOK_SECRET,raw),signature),400,'Invalid webhook signature');
 const data=JSON.parse(raw.toString('utf8'));
 if(data.event==='payment.captured'){
  const p=data.payload?.payment?.entity;assert(p?.order_id&&p.id,400,'Invalid webhook payload');
  // Only process orders owned by this application (shared merchant account possible).
  if(!await one("SELECT id FROM payments WHERE provider_order_id=? AND provider='razorpay'",[p.order_id]))return {ignored:true};
  return markPaid(p.order_id,p,'razorpay',null,eventId||'capture:'+p.id);
 }
 if(data.event==='payment.failed'){const p=data.payload?.payment?.entity;if(p?.order_id)await query("UPDATE payments SET status='failed' WHERE provider_order_id=? AND provider='razorpay' AND status='pending'",[p.order_id]);}
 if(data.event==='refund.processed'){
  const refund=data.payload?.refund?.entity;
  if(refund?.payment_id){await tx(async db=>{
   const p=await one("SELECT * FROM payments WHERE provider_payment_id=? AND provider='razorpay' FOR UPDATE",[refund.payment_id],db);
   if(p&&p.status==='paid'){
    const payment=await razor('GET','/payments/'+encodeURIComponent(refund.payment_id));
    if(payment.amount_refunded>=p.amount_paise){await query("UPDATE payments SET status='refunded' WHERE id=?",[p.id],db);await query("UPDATE subscriptions SET status='revoked' WHERE payment_id=?",[p.id],db);}
   }
  });}
 }
 return {accepted:true};
}
module.exports={createOrder,demoConfirm,verify,webhook,markPaid};
