'use strict';
const {query,one}=require('../config/database');
const {json}=require('../utils/validation');
async function load(id,db,lock=false){
 const attempt=await one('SELECT * FROM attempts WHERE id=?'+(lock?' FOR UPDATE':''),[id],db);
 if(!attempt)return null;
 const questions=await query('SELECT * FROM attempt_questions WHERE attempt_id=? ORDER BY position',[id],db);
 return {attempt,questions:questions.map(q=>({...q,options:json(q.options)}))};
}
async function persist(a,qs,db){
 await query('UPDATE attempts SET current_position=?,cursor_at=?,state=?,finished_at=?,violation_count=? WHERE id=?',[a.current_position,a.cursor_at,a.state,a.finished_at??null,a.violation_count,a.id],db);
 for(const q of qs)await query('UPDATE attempt_questions SET remaining_ms=?,selected_index=?,visited=?,locked_at=?,expired=? WHERE id=?',[q.remaining_ms,q.selected_index,q.visited,q.locked_at??null,q.expired,q.id],db);
}
module.exports={load,persist};
