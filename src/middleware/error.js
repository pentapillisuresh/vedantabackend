'use strict';
const {ZodError}=require('zod');
const {HttpError}=require('../utils/errors');
const env=require('../config/env');
function notFound(req,res){res.status(404).json({success:false,error:{code:'NOT_FOUND',message:'Endpoint not found'}});}
function errorHandler(error,req,res,next){
 if(res.headersSent)return next(error);
 if(error instanceof ZodError)return res.status(400).json({success:false,error:{code:'VALIDATION',message:'Invalid request',details:error.issues.map(x=>({field:x.path.join('.'),message:x.message}))}});
 if(error instanceof HttpError)return res.status(error.status).json({success:false,error:{code:error.code,message:error.message,details:error.details}});
 if(error.code==='ER_DUP_ENTRY')return res.status(409).json({success:false,error:{code:'DUPLICATE',message:'A record with these values already exists'}});
 if(error.code==='ER_ROW_IS_REFERENCED_2'||error.code==='ER_NO_REFERENCED_ROW_2')return res.status(409).json({success:false,error:{code:'REFERENCE_CONFLICT',message:'Record has invalid or existing dependencies'}});
 if(error.code==='LIMIT_FILE_SIZE')return res.status(413).json({success:false,error:{code:'UPLOAD_TOO_LARGE',message:'Upload exceeds the file size limit'}});
 if(error.name==='MulterError')return res.status(400).json({success:false,error:{code:'INVALID_UPLOAD',message:'Invalid multipart upload'}});
 if(error.type==='entity.parse.failed')return res.status(400).json({success:false,error:{code:'INVALID_JSON',message:'Malformed JSON'}});
 console.error('API error',req.method,req.path,error.code||error.name,env.NODE_ENV==='production'?'':error.stack);
 return res.status(500).json({success:false,error:{code:'INTERNAL_ERROR',message:'Unexpected server error'}});
}
module.exports={notFound,errorHandler};
