'use strict';
const {query,one,tx}=require('../config/database');
const {z,id,str,paramId,page,ok}=require('../utils/validation');
const base=require('../models/base');
const {audit}=require('../models/audit.model');
const {assert}=require('../utils/errors');
const resource={
 classes:{schema:z.object({name:str(100),sort_order:z.number().int().min(0).default(0),active:z.boolean().default(true)}),permission:'classes'},
 stages:{schema:z.object({name:str(100),sort_order:z.number().int().min(1).max(4),active:z.boolean().default(true)}),permission:'stages'},
 subjects:{schema:z.object({class_id:id,name:str(100),active:z.boolean().default(true)}),permission:'subjects',filter:'class_id'},
 topics:{schema:z.object({subject_id:id,name:str(150),active:z.boolean().default(true)}),permission:'topics',filter:'subject_id'}
};
function handlers(table){
 const def=resource[table];
 return {
 list:async(req,res)=>{const p=page(req.query);const clauses=['name LIKE ?'],params=['%'+p.search+'%'];if(def.filter&&req.query[def.filter]){clauses.push(def.filter+'=?');params.push(id.parse(req.query[def.filter]));}return ok(res,await base.list(table,{...p,where:clauses.join(' AND '),params,order:table==='classes'||table==='stages'?'sort_order,id':'name,id'}));},
 create:async(req,res)=>{const data=def.schema.parse(req.body);const r=await tx(async db=>{
  if(table==='stages'){assert((await one('SELECT COUNT(*) AS n FROM stages',[],db)).n<4,409,'Four stages are already configured');}
  const nid=await base.insert(table,data,db);await audit(req.user.id,'create',table,nid,{},db);return base.byId(table,nid,db);
 });return ok(res,r,201);},
 update:async(req,res)=>{const key=paramId(req),data=def.schema.partial().parse(req.body);const row=await tx(async db=>{
  const old=await base.byId(table,key,db,true);
  if(table==='subjects'&&data.class_id&&data.class_id!==old.class_id)assert(!await one('SELECT id FROM questions WHERE subject_id=? LIMIT 1',[key],db)&&!await one('SELECT exam_id FROM exam_distribution WHERE subject_id=? LIMIT 1',[key],db),409,'Subject already in use');
  if(table==='topics'&&data.subject_id&&data.subject_id!==old.subject_id)assert(!await one('SELECT id FROM questions WHERE topic_id=? LIMIT 1',[key],db),409,'Topic already in use');
  const result=await base.update(table,key,data,db);await audit(req.user.id,'update',table,key,data,db);return result;
 });return ok(res,row);}
 };
}
async function publicClasses(req,res){return ok(res,await query('SELECT id,name,sort_order FROM classes WHERE active=1 ORDER BY sort_order,id'));}
async function publicStages(req,res){return ok(res,await query('SELECT id,name,sort_order FROM stages WHERE active=1 ORDER BY sort_order,id'));}
module.exports={handlers,resource,publicClasses,publicStages};
