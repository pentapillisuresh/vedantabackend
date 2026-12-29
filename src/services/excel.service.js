'use strict';
const ExcelJS=require('exceljs');
const {Readable}=require('node:stream');
const {assert}=require('../utils/errors');
const {query}=require('../config/database');
const qs=require('./question.service');
const headers=['Question','Option A','Option B','Option C','Option D','Correct Option','Answer Explanation','Topic','Difficulty'];
const normalize=s=>String(s??'').trim().toLowerCase().replace(/[ _-]+/g,' ');
function text(cell){const v=cell.value;if(v==null)return '';if(typeof v==='string'||typeof v==='number'||typeof v==='boolean')return String(v).trim();if(v.richText)return v.richText.map(t=>t.text).join('').trim();throw Error('Use plain text values, not formulas, dates, hyperlinks or error cells');}
async function template(res){
 const wb=new ExcelJS.Workbook();const ws=wb.addWorksheet('Questions');ws.addRow(headers);ws.addRow(['Choose the plural of Child.','Childs','Children','Childes','Childrens','B','Children is the irregular plural of Child.','','Easy']);
 ws.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF174EA6'}};
 ws.columns.forEach((c,i)=>{c.width=i===0||i===6?55:23;});res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition','attachment; filename="exammate-question-template.xlsx"');await wb.xlsx.write(res);res.end();
}
async function parseUpload(file,scope,db){
 assert(file,400,'Excel file required');const ext=file.originalname.toLowerCase().split('.').at(-1);
 assert(['xlsx','csv'].includes(ext),400,'Only .xlsx and .csv supported');
 let sheet;const wb=new ExcelJS.Workbook();
 try{if(ext==='xlsx'){await wb.xlsx.load(file.buffer);sheet=wb.worksheets[0];}else sheet=await wb.csv.read(Readable.from(file.buffer),{map:v=>v});}catch{assert(false,400,'Invalid or unreadable spreadsheet','INVALID_SPREADSHEET');}
 assert(sheet&&sheet.rowCount>=2&&sheet.rowCount<=10001&&sheet.columnCount<=30,400,'Spreadsheet must have 1–10,000 data rows and at most 30 columns');
 const map=new Map();sheet.getRow(1).eachCell((cell,col)=>map.set(normalize(text(cell)),col));
 for(const h of headers.slice(0,7))assert(map.has(normalize(h)),400,'Missing column: '+h);
 const topics=await query('SELECT id,name FROM topics WHERE subject_id=? AND active=1',[scope.subject_id],db);
 const topicMap=new Map(topics.map(t=>[normalize(t.name),t.id]));const existing=await query('SELECT content_hash FROM questions WHERE class_id=? AND subject_id=? AND stage_id=?',[scope.class_id,scope.subject_id,scope.stage_id],db);
 const seen=new Set(existing.map(q=>q.content_hash));const valid=[],errors=[],duplicates=[];
 for(let i=2;i<=sheet.rowCount;i++){
  const row=sheet.getRow(i);if(!row.hasValues)continue;
  try{
   const read=h=>map.has(normalize(h))?text(row.getCell(map.get(normalize(h)))):'';
   const topic=read('Topic');if(topic&&!topicMap.has(normalize(topic)))throw Error('Unknown topic: '+topic);
   const d=read('Difficulty');const p=qs.schema.parse({...scope,question:read('Question'),options:['A','B','C','D'].map(k=>read('Option '+k)),correct_option:read('Correct Option').toUpperCase(),explanation:read('Answer Explanation'),topic_id:topic?topicMap.get(normalize(topic)):null,difficulty:d?d[0].toUpperCase()+d.slice(1).toLowerCase():'Medium'});
   const hash=qs.normalizedHash(p);
   if(seen.has(hash)){duplicates.push({row:i,question:p.question.slice(0,200)});continue;}seen.add(hash);valid.push({row:i,data:p});
  }catch(e){errors.push({row:i,message:e.issues?.map(x=>x.path.join('.')+': '+x.message).join('; ')||e.message});}
 }
 return {valid,errors,duplicates,total:valid.length+errors.length+duplicates.length};
}
async function exportBank(res,rows){
 const wb=new ExcelJS.stream.xlsx.WorkbookWriter({stream:res,useStyles:false});const ws=wb.addWorksheet('Questions');ws.addRow(headers).commit();
 for(const row of rows){const q=qs.adminView(row);ws.addRow([q.question,...q.options,q.correct_option,q.explanation,row.topic_name||'',q.difficulty]).commit();}
 ws.commit();await wb.commit();
}
module.exports={template,parseUpload,exportBank,headers};
