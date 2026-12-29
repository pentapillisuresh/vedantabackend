'use strict';
const jwt=require('jsonwebtoken');
const env=require('../config/env');
const {one}=require('../config/database');
const {assert}=require('../utils/errors');
const {uuid}=require('../utils/crypto');
const {json}=require('../utils/validation');
function sign(user,kind){return jwt.sign({kind,v:user.token_version,sid:uuid()},env.JWT_SECRET,{subject:String(user.id),expiresIn:kind==='student'?env.JWT_STUDENT_TTL:env.JWT_ADMIN_TTL,issuer:'exammate',audience:'exammate-api',algorithm:'HS256'});}
function authenticate(kind){return async(req,res,next)=>{
 const header=req.get('authorization')||'';assert(header.startsWith('Bearer '),401,'Login required','UNAUTHORIZED');
 let claims;try{claims=jwt.verify(header.slice(7),env.JWT_SECRET,{issuer:'exammate',audience:'exammate-api',algorithms:['HS256']});}catch{assert(false,401,'Invalid or expired token','UNAUTHORIZED');}
 assert(claims.kind===kind,403,'Access denied','FORBIDDEN');
 const table=kind==='student'?'students':'admins';
 const user=await one('SELECT * FROM '+table+' WHERE id=?',[claims.sub]);
 assert(user&&user.active&&user.token_version===claims.v,401,'Session expired','UNAUTHORIZED');
 req.user=user;req.sessionId=claims.sid;next();
};}
function permission(name){return (req,res,next)=>{assert(req.user.role==='superadmin'||json(req.user.permissions).includes(name),403,'Permission required: '+name,'FORBIDDEN');next();};}
module.exports={sign,authenticate,permission};
