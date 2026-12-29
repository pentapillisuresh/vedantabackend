'use strict';
const {z,id,str}=require('../utils/validation');
const {assert}=require('../utils/errors');
const {sha}=require('../utils/crypto');
const {one,query}=require('../config/database');
const base=require('../models/base');
const schema=z.object({class_id:id,subject_id:id,stage_id:id,topic_id:id.nullable().optional().default(null),question:str(10000),options:z.array(str(2000)).length(4).refine(v=>new Set(v.map(s=>s.toLowerCase())).size===4,'Options must be distinct'),correct_option:z.enum(['A','B','C','D']),explanation:str(10000),difficulty:z.enum(['Easy','Medium','Hard']).default('Medium'),active:z.boolean().default(true)});
function normalizedHash(p){return sha(p.question.trim().toLowerCase().replace(/\s+/g,' '));}
async function validateScope(scope,db){
 assert(await one('SELECT id FROM subjects WHERE id=? AND class_id=?',[scope.subject_id,scope.class_id],db),400,'Subject does not belong to class');
 assert(await one('SELECT id FROM stages WHERE id=?',[scope.stage_id],db),400,'Stage not found');
 if(scope.topic_id)assert(await one('SELECT id FROM topics WHERE id=? AND subject_id=?',[scope.topic_id,scope.subject_id],db),400,'Topic does not belong to subject');
}
function toRow(p){const {correct_option,options,...rest}=p;return {...rest,options:JSON.stringify(options),correct_index:'ABCD'.indexOf(correct_option),content_hash:normalizedHash(p)};}
function adminView(row){const {correct_index,content_hash,...rest}=row;return {...rest,options:typeof row.options==='string'?JSON.parse(row.options):row.options,correct_option:'ABCD'[correct_index]};}
async function create(p,db){await validateScope(p,db);const rid=await base.insert('questions',toRow(p),db);return adminView(await base.byId('questions',rid,db));}
module.exports={schema,normalizedHash,validateScope,toRow,adminView,create};
