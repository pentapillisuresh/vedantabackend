'use strict';
const env=require('./config/env');
const app=require('./app');
const {pool,one}=require('./config/database');
const worker=require('./services/worker.service');
(async()=>{
 await one('SELECT 1 AS alive');
 await one('SELECT COUNT(*) AS n FROM classes'); // fail early if migration was not run
 const server=app.listen(env.PORT,()=>console.log('ExamMate API listening on port '+env.PORT+' | OTP '+env.OTP_MODE+' | payment '+env.PAYMENT_MODE));
 worker.start();
 let stopping=false;function stop(){if(stopping)return;stopping=true;worker.stop();server.close(async()=>{await pool.end();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();}
 process.on('SIGINT',stop);process.on('SIGTERM',stop);
})().catch(e=>{console.error('Startup failed:',e.code||e.message);process.exit(1);});
