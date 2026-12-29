'use strict';
const PDFDocument=require('pdfkit');
const QRCode=require('qrcode');
const env=require('../config/env');
const fmt=d=>new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(d))+' IST';
const money=n=>'INR '+(Number(n)/100).toFixed(2);
function begin(res,filename,download=false,options={}){
 res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition',(download?'attachment':'inline')+'; filename="'+filename+'"');res.setHeader('Cache-Control','private, no-store');
 const doc=new PDFDocument({size:'A4',margin:48,...options});doc.pipe(res);return doc;
}
function head(doc,title,subtitle){doc.rect(0,0,doc.page.width,118).fill('#0B2F63');doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(25).text('ExamMate',48,28);doc.fontSize(18).text(title,48,63);doc.font('Helvetica').fontSize(10).text(subtitle,48,91);doc.y=142;doc.fillColor('#172B4D');}
function pairs(doc,rows){for(const [label,value] of rows){doc.font('Helvetica-Bold').fontSize(10).fillColor('#52647D').text(label);doc.font('Helvetica').fontSize(13).fillColor('#172B4D').text(String(value??'—'));doc.moveDown(.65);}}
function receipt(res,p,dl){
 const doc=begin(res,'payment-'+p.receipt_code+'.pdf',dl);head(doc,'Payment Receipt',p.receipt_code);
 pairs(doc,[['Student',p.name],['Student ID',p.student_code],['Class',p.class_name],['Examination',p.title],['Amount',money(p.amount_paise)],['Status',p.status.toUpperCase()],['Payment Reference',p.provider_payment_id],['Payment date',fmt(p.paid_at)],['Examination opens',fmt(p.exam_opens)],['Examination closes',fmt(p.exam_closes)]]);
 doc.moveDown().fontSize(10).fillColor('#54657A').text(p.provider==='demo'?'DEMO PAYMENT — no real funds were collected.':'Computer-generated acknowledgement. Keep this receipt for your records.');doc.end();
}
function result(res,r,dl){
 const doc=begin(res,'result-'+r.id+'.pdf',dl);head(doc,'Examination Result',r.title);
 pairs(doc,[['Student',r.name+' | '+r.student_code],['Class / stage',r.class_name+' / '+r.stage_name],['Score',r.score+' / '+r.max_score],['Percentage',r.percentage+'%'],['Rank',r.ranking],['Status',r.passed?'Qualified':'Not qualified'],['Correct / Wrong / Skipped',r.correct_count+' / '+r.wrong_count+' / '+r.skipped_count]]);
 doc.font('Helvetica-Bold').fontSize(14).text('Subject performance');doc.moveDown(.5);
 for(const s of r.subject_breakdown){doc.font('Helvetica').fontSize(12).text(s.subject_name+': '+s.correct+'/'+s.total+' correct | '+s.score+' marks');}
 for(const q of r.review){doc.addPage();head(doc,'Answer Review','Question '+q.position+' of '+r.review.length);doc.font('Helvetica-Bold').fontSize(15).text(q.question);doc.moveDown();for(const [i,o] of q.options.entries()){const k='ABCD'[i];doc.font('Helvetica').fontSize(12).text(k+'. '+o+(k===q.correct_option?' [Correct]':'')+(k===q.selected_option?' [Your answer]':''));doc.moveDown(.3);}doc.moveDown().font('Helvetica-Bold').text('Explanation');doc.font('Helvetica').text(q.explanation);}
 doc.end();
}
async function certificate(res,c,dl){
 const qr=await QRCode.toBuffer(env.APP_PUBLIC_URL.replace(/\/$/,'')+'/certificates/verify/'+encodeURIComponent(c.certificate_code),{width:140,margin:1});
 const doc=begin(res,c.certificate_code+'.pdf',dl,{layout:'landscape'});const w=doc.page.width,h=doc.page.height;
 doc.rect(18,18,w-36,h-36).lineWidth(3).stroke('#0B2F63');doc.rect(28,28,w-56,h-56).lineWidth(1).stroke('#C49B45');
 doc.fillColor('#0B2F63').font('Helvetica-Bold').fontSize(24).text('ExamMate',48,70,{align:'center'});
 doc.fillColor('#A4782E').fontSize(30).text(c.title,48,118,{align:'center'});
 doc.fillColor('#334155').font('Helvetica').fontSize(14).text('This certificate is awarded to',48,178,{align:'center'});
 doc.fillColor('#0B2F63').font('Helvetica-Bold').fontSize(29).text(c.name,48,208,{align:'center'});
 doc.font('Helvetica').fontSize(16).fillColor('#334155').text(c.title_exam+' | '+c.class_name+' | Rank '+c.ranking,48,265,{align:'center'});
 doc.fontSize(14).text('Score: '+c.score+' / '+c.max_score,48,295,{align:'center'});
 if(c.reward_description)doc.fontSize(12).text(c.reward_description,70,325,{align:'center',width:w-140});
 doc.image(qr,w-168,h-168,{width:95});doc.fontSize(10).text('Certificate: '+c.certificate_code,55,h-110);doc.text('Issued: '+fmt(c.issued_at),55,h-90);
 doc.end();
}
module.exports={receipt,result,certificate};
