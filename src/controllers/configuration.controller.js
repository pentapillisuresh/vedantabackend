'use strict';
const {z,id,str,iso,page,paramId,ok}=require('../utils/validation');
const {query,one,tx}=require('../config/database');
const base=require('../models/base');
const examModel=require('../models/exam.model');
const {assert}=require('../utils/errors');
const {audit}=require('../models/audit.model');
const distribution=z.array(z.object({subject_id:id,question_count:z.number().int().min(1).max(30)})).min(1).max(30).refine(a=>new Set(a.map(d=>d.subject_id)).size===a.length&&a.reduce((s,d)=>s+d.question_count,0)===30,'Unique subject quotas must total 30');
const date=z.union([iso,z.date()]);
const schema=z.object({class_id:id,stage_id:id,title:str(200),fee_paise:z.number().int().min(100).max(10000000),subscription_opens:date,subscription_closes:date,exam_opens:date,exam_closes:date,total_questions:z.literal(30).default(30),duration_seconds:z.literal(900).default(900),question_seconds:z.literal(30).default(30),marks_per_question:z.number().positive().max(100).default(1),negative_marks:z.number().min(0).max(100).default(0),pass_percentage:z.number().min(0).max(100).default(40),violation_limit:z.number().int().min(0).max(100).default(0),prerequisite:z.enum(['none','completed','qualified']).default('none'),status:z.enum(['draft','active','archived']).default('draft'),distribution});
function checkDates(p){assert(p.subscription_opens<p.subscription_closes&&p.exam_opens<p.exam_closes&&p.subscription_closes<=p.exam_closes,400,'Invalid subscription or examination date windows');assert(p.negative_marks<=p.marks_per_question,400,'Negative marks cannot exceed positive marks');}
async function validate(p,db){
 checkDates(p);
 assert(await one('SELECT id FROM classes WHERE id=? AND active=1',[p.class_id],db),400,'Choose active class');
 assert(await one('SELECT id FROM stages WHERE id=? AND active=1',[p.stage_id],db),400,'Choose active stage');
 for(const d of p.distribution)assert(await one('SELECT id FROM subjects WHERE id=? AND class_id=? AND active=1',[d.subject_id,p.class_id],db),400,'Invalid subject for class');
 if(p.status==='active')await examModel.checkBank(p,p.distribution,db);
}
async function writeDist(eid,dist,db){await query('DELETE FROM exam_distribution WHERE exam_id=?',[eid],db);for(const d of dist)await query('INSERT INTO exam_distribution(exam_id,subject_id,question_count) VALUES (?,?,?)',[eid,d.subject_id,d.question_count],db);}
async function list(req,res){const p=page(req.query),where=['title LIKE ?'],params=['%'+p.search+'%'];for(const k of ['class_id','stage_id'])if(req.query[k]){where.push(k+'=?');params.push(id.parse(req.query[k]));}return ok(res,await base.list('exams',{...p,where:where.join(' AND '),params}));}
async function get(req,res){const e=await examModel.get(paramId(req));return ok(res,{...e,distribution:await examModel.distribution(e.id)});}
async function create(req,res){const p=schema.parse(req.body);return ok(res,await tx(async db=>{await validate(p,db);const {distribution:dist,...data}=p;const eid=await base.insert('exams',data,db);await writeDist(eid,dist,db);await audit(req.user.id,'create','exams',eid,{},db);return {...await examModel.get(eid,db),distribution:dist};}),201);}
async function update(req,res){
 const key=paramId(req);return ok(res,await tx(async db=>{
  const old=await examModel.get(key,db,true);assert(!old.published_at,409,'Published examinations are immutable');
  const used=await one('SELECT id FROM payments WHERE exam_id=? LIMIT 1',[key],db);
  if(used){
   // Only date extensions permitted, preserving fees, question quotas and scoring.
   const p=z.object({subscription_closes:iso.optional(),exam_closes:iso.optional()}).strict().parse(req.body);
   assert(!p.subscription_closes||p.subscription_closes>=old.subscription_closes,400,'Subscription close date can only be extended');
   assert(!p.exam_closes||p.exam_closes>=old.exam_closes,400,'Exam close date can only be extended');
   checkDates({...old,...p});const exam=await base.update('exams',key,p,db);await audit(req.user.id,'extend','exams',key,p,db);return {...exam,distribution:await examModel.distribution(key,db)};
  }
  const current=await examModel.distribution(key,db);const p=schema.parse({...old,distribution:current,...req.body});await validate(p,db);
  const {distribution:dist,...data}=p;await base.update('exams',key,data,db);await writeDist(key,dist,db);await audit(req.user.id,'update','exams',key,{},db);return {...await examModel.get(key,db),distribution:dist};
 }));
}
module.exports={list,get,create,update};
