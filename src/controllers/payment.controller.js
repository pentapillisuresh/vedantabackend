'use strict';
const {z,id,ok,paramId,str}=require('../utils/validation');
const service=require('../services/payment.service');
const {query,one}=require('../config/database');
const {assert}=require('../utils/errors');
const pdf=require('../services/pdf.service');
async function order(req,res){return ok(res,await service.createOrder(req.user,id.parse(req.body.exam_id)),201);}
async function demo(req,res){return ok(res,await service.demoConfirm(req.user,id.parse(req.body.payment_id)));}
async function verify(req,res){const p=z.object({razorpay_order_id:str(100),razorpay_payment_id:str(100),razorpay_signature:z.string().regex(/^[a-f0-9]{64}$/)}).parse(req.body);return ok(res,await service.verify(req.user,p));}
async function webhook(req,res){return ok(res,await service.webhook(req.body,req.get('x-razorpay-signature'),req.get('x-razorpay-event-id')));}
async function history(req,res){return ok(res,await query('SELECT p.*,e.title,s.name AS stage_name FROM payments p JOIN exams e ON e.id=p.exam_id JOIN stages s ON s.id=e.stage_id WHERE p.student_id=? ORDER BY p.id DESC',[req.user.id]));}
async function receipt(req,res){
 const p=await one("SELECT p.*,e.title,e.exam_opens,e.exam_closes,c.name AS class_name,s.name,s.student_code FROM payments p JOIN exams e ON e.id=p.exam_id JOIN students s ON s.id=p.student_id JOIN classes c ON c.id=s.class_id WHERE p.id=? AND p.student_id=? AND p.status IN ('paid','refunded')",[paramId(req),req.user.id]);assert(p,404,'Receipt not found');
 return pdf.receipt(res,p,req.query.download==='1');
}
module.exports={order,demo,verify,webhook,history,receipt};
