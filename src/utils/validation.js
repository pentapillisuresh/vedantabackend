'use strict';
const {z}=require('zod');
const {HttpError}=require('./errors');
const id=z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const mobile=z.string().trim().transform(s=>s.replace(/[\s-]/g,'').replace(/^\+91/,'')).pipe(z.string().regex(/^[6-9]\d{9}$/,'Enter a valid 10-digit Indian mobile number'));
const str=(max=150)=>z.string().trim().min(1).max(max);
const iso=z.string().datetime({offset:true}).transform(s=>new Date(s));
const parse=(schema,data)=>schema.parse(data);
const paramId=req=>id.parse(req.params.id);
function page(q){return z.object({page:z.coerce.number().int().min(1).default(1),limit:z.coerce.number().int().min(1).max(100).default(25),search:z.string().trim().max(200).default('')}).parse(q);}
const json=v=>{if(typeof v!=='string')return v;try{return JSON.parse(v);}catch{return v;}};
const ok=(res,data,status=200)=>res.status(status).json({success:true,data});
module.exports={z,id,mobile,str,iso,parse,paramId,page,json,ok};
