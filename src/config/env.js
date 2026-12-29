'use strict';
require('dotenv').config();
const z=require('zod');
const bool=z.enum(['true','false']).transform(v=>v==='true');
const schema=z.object({
 NODE_ENV:z.enum(['development','test','production']).default('development'), PORT:z.coerce.number().int().positive().default(5000),
 API_PREFIX:z.string().default('/api/v1'), CORS_ORIGINS:z.string().default('http://localhost:3000,http://localhost:5173'),
 APP_PUBLIC_URL:z.string().url().default('http://localhost:3000'), DB_HOST:z.string().default('127.0.0.1'), DB_PORT:z.coerce.number().int().default(3306),
 DB_NAME:z.string().default('exammate'), DB_USER:z.string().default('exammate'), DB_PASSWORD:z.string(), DB_POOL_SIZE:z.coerce.number().int().min(1).max(100).default(10),
 JWT_SECRET:z.string().min(32), OTP_SECRET:z.string().min(32), JWT_STUDENT_TTL:z.string().default('12h'), JWT_ADMIN_TTL:z.string().default('8h'),
 OTP_MODE:z.enum(['demo','live']).default('demo'), DEMO_OTP:z.string().regex(/^\d{6}$/).default('123456'), OTP_TTL_SECONDS:z.coerce.number().int().min(60).max(600).default(300),
 PAYMENT_MODE:z.enum(['demo','razorpay']).default('demo'), RAZORPAY_KEY_ID:z.string().default(''), RAZORPAY_KEY_SECRET:z.string().default(''), RAZORPAY_WEBHOOK_SECRET:z.string().default(''),
 SMS_ENDPOINT:z.string().default(''), SMS_API_KEY:z.string().default(''), SMS_SENDER_ID:z.string().default(''), SMS_TEMPLATE_IDS:z.string().default('{}'),
 SMS_WORKER_ENABLED:bool.default('true'), WORKER_INTERVAL_MS:z.coerce.number().int().min(1000).default(5000),
 ADMIN_EMAIL:z.string().email().optional(), ADMIN_PASSWORD:z.string().min(12).optional(), ADMIN_NAME:z.string().default('ExamMate Administrator'),
 TRUST_PROXY:z.coerce.number().int().min(0).default(0)
});
const env=schema.parse(process.env);
if(env.NODE_ENV==='production'){
 if(env.OTP_MODE==='demo'||env.PAYMENT_MODE==='demo')throw Error('Demo OTP/payment are forbidden in production.');
 if([env.JWT_SECRET,env.OTP_SECRET].some(s=>s.includes('replace-local')))throw Error('Use unique generated production secrets.');
 if(env.JWT_SECRET===env.OTP_SECRET)throw Error('JWT and OTP secrets must differ.');
 if(!env.SMS_ENDPOINT.startsWith('https://'))throw Error('Production SMS endpoint must use HTTPS.');
}
if(env.OTP_MODE==='live'&&!env.SMS_ENDPOINT)throw Error('Live OTP requires SMS_ENDPOINT.');
if(env.PAYMENT_MODE==='razorpay'&&(!env.RAZORPAY_KEY_ID||!env.RAZORPAY_KEY_SECRET||!env.RAZORPAY_WEBHOOK_SECRET))throw Error('Razorpay mode requires key ID, key secret and webhook secret.');
env.smsTemplateIds=JSON.parse(env.SMS_TEMPLATE_IDS);
module.exports=env;
