'use strict';
const {query,one}=require('../config/database');
const {assert}=require('../utils/errors');
async function list(table,{where='1=1',params=[],order='id DESC',page=1,limit=25,columns='*'}={},db){const rows=await query('SELECT '+columns+' FROM '+table+' WHERE '+where+' ORDER BY '+order+' LIMIT '+Number(limit)+' OFFSET '+Number((page-1)*limit),params,db);const total=await one('SELECT COUNT(*) AS count FROM '+table+' WHERE '+where,params,db);return {items:rows,page,limit,total:total.count};}
async function byId(table,id,db,lock=false){const row=await one('SELECT * FROM '+table+' WHERE id=?'+(lock?' FOR UPDATE':''),[id],db);assert(row,404,'Record not found','NOT_FOUND');return row;}
async function insert(table,data,db){const cols=Object.keys(data);const r=await query('INSERT INTO '+table+' ('+cols.join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')',Object.values(data),db);return r.insertId;}
async function update(table,id,data,db){const cols=Object.keys(data);if(cols.length)await query('UPDATE '+table+' SET '+cols.map(k=>k+'=?').join(',')+' WHERE id=?',[...Object.values(data),id],db);return byId(table,id,db);}
module.exports={list,byId,insert,update};
