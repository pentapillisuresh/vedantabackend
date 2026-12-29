'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {PassThrough}=require('node:stream');
Object.assign(process.env,{NODE_ENV:'test',JWT_SECRET:'test-secret-at-least-32-characters-long',OTP_SECRET:'test-otp-secret-at-least-32-characters',DB_PASSWORD:'test',OTP_MODE:'demo',PAYMENT_MODE:'demo'});
const ExcelJS=require('exceljs');
const excel=require('../src/services/excel.service');
const pdf=require('../src/services/pdf.service');
test('Excel validates 1,000 questions, duplicate rows and invalid option keys',async()=>{
 const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Questions');ws.addRow(excel.headers);
 for(let i=0;i<1000;i++)ws.addRow(['Question '+i,'First','Second','Third','Fourth','B','Explanation','','Medium']);
 ws.addRow(['Question 1','First','Second','Third','Fourth','B','Duplicate explanation','','Medium']);
 ws.addRow(['Invalid option','First','Second','Third','Fourth','E','Invalid','','Medium']);
 const fakeDB={execute:async()=>[[],[]]};const parsed=await excel.parseUpload({originalname:'questions.xlsx',buffer:await wb.xlsx.writeBuffer()},{class_id:1,subject_id:1,stage_id:1},fakeDB);
 assert.equal(parsed.valid.length,1000);assert.equal(parsed.errors.length,1);assert.equal(parsed.duplicates.length,1);
});
test('Payment receipt creates a valid PDF response and attachment headers',async()=>{
 const res=new PassThrough(),chunks=[],headers={};res.setHeader=(k,v)=>{headers[k]=v};res.on('data',c=>chunks.push(c));
 const done=new Promise((resolve,reject)=>{res.once('end',resolve);res.once('error',reject)});
 pdf.receipt(res,{receipt_code:'RCPT-TEST',name:'Test Student',student_code:'EXM-TEST',class_name:'Class 6',title:'Stage 1',amount_paise:29900,status:'paid',provider_payment_id:'demo_pay_1',paid_at:new Date(),exam_opens:new Date(),exam_closes:new Date(),provider:'demo'},true);
 await done;assert.equal(Buffer.concat(chunks).subarray(0,4).toString(),'%PDF');assert.equal(headers['Content-Type'],'application/pdf');assert(headers['Content-Disposition'].includes('attachment'));
});
