'use strict';
const {query,tx}=require('../config/database');
const {z,id,page,paramId,ok}=require('../utils/validation');
const base=require('../models/base');
const svc=require('../services/question.service');
const excel=require('../services/excel.service');
const {audit}=require('../models/audit.model');
const {assert}=require('../utils/errors');
const scopeSchema=z.object({class_id:id,subject_id:id,stage_id:id});
function filter(q){const clauses=['q.question LIKE ?'],params=['%'+(q.search||'')+'%'];for(const k of ['class_id','subject_id','stage_id','topic_id'])if(q[k]){clauses.push('q.'+k+'=?');params.push(id.parse(q[k]));}if(q.active!==undefined){clauses.push('q.active=?');params.push(z.enum(['true','false']).parse(q.active)==='true');}return {where:clauses.join(' AND '),params};}
async function list(req,res){const p=page(req.query),f=filter(req.query);const r=await base.list('questions q',{...p,...f,order:'q.id DESC'});return ok(res,{...r,items:r.items.map(svc.adminView)});}
async function get(req,res){return ok(res,svc.adminView(await base.byId('questions',paramId(req))));}
async function create(req,res){const p=svc.schema.parse(req.body);return ok(res,await tx(async db=>{const q=await svc.create(p,db);await audit(req.user.id,'create','questions',q.id,{},db);return q;}),201);}
async function update(req,res){const key=paramId(req);return ok(res,await tx(async db=>{const old=svc.adminView(await base.byId('questions',key,db,true));const p=svc.schema.parse({...old,...req.body});await svc.validateScope(p,db);const q=await base.update('questions',key,svc.toRow(p),db);await audit(req.user.id,'update','questions',key,{},db);return svc.adminView(q);}));}
async function deactivate(req,res){const key=paramId(req);return ok(res,await tx(async db=>{await base.byId('questions',key,db,true);const row=await base.update('questions',key,{active:false},db);await audit(req.user.id,'deactivate','questions',key,{},db);return svc.adminView(row);}));}
async function upload(req,res){
 const scope=scopeSchema.parse(req.body);const commit=z.enum(['true','false']).default('false').parse(req.body.commit);
 const r=await tx(async db=>{
  await svc.validateScope(scope,db);const parsed=await excel.parseUpload(req.file,scope,db);
  let inserted=0;
  if(commit==='true'){
   // Valid rows only; invalid/duplicate rows are reported explicitly.
   for(let i=0;i<parsed.valid.length;i+=250){
    const records=parsed.valid.slice(i,i+250).map(x=>svc.toRow(x.data));const cols=Object.keys(records[0]);const sql='INSERT INTO questions ('+cols.join(',')+') VALUES '+records.map(()=> '('+cols.map(()=>'?').join(',')+')').join(',')+' ON DUPLICATE KEY UPDATE id=id';
    // Prevalidated duplicates are excluded. A concurrent duplicate produces no change.
    const result=await query(sql,records.flatMap(r=>cols.map(k=>r[k])),db);
    inserted+=result.affectedRows; // FOUND_ROWS is disabled; no-op duplicates count zero.
   }
   await audit(req.user.id,'import','questions',scope.subject_id,{...scope,valid:parsed.valid.length,errors:parsed.errors.length,duplicates:parsed.duplicates.length},db);
  }
  return {mode:commit==='true'?'committed':'preview',total:parsed.total,valid:parsed.valid.length,inserted:commit==='true'?inserted:0,invalid:parsed.errors.length,duplicates:parsed.duplicates.length,errors:parsed.errors,duplicate_rows:parsed.duplicates,sample:parsed.valid.slice(0,10)};
 });return ok(res,r);
}
async function exportBank(req,res){
 const scope=scopeSchema.parse(req.query);
 const rows=await query('SELECT q.*,t.name AS topic_name FROM questions q LEFT JOIN topics t ON t.id=q.topic_id WHERE q.class_id=? AND q.subject_id=? AND q.stage_id=? ORDER BY q.id LIMIT 10001',[scope.class_id,scope.subject_id,scope.stage_id]);
 assert(rows.length<=10000,413,'Scope exceeds 10,000 questions; narrow the export.');
 res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition','attachment; filename="question-bank.xlsx"');await excel.exportBank(res,rows);
}
module.exports={list,get,create,update,deactivate,upload,template:(req,res)=>excel.template(res),exportBank};
