'use strict';
const mysql=require('mysql2/promise');
const env=require('./env');
const pool=mysql.createPool({host:env.DB_HOST,port:env.DB_PORT,user:env.DB_USER,password:env.DB_PASSWORD,database:env.DB_NAME,connectionLimit:env.DB_POOL_SIZE,timezone:'Z',decimalNumbers:true,charset:'utf8mb4',supportBigNumbers:true,bigNumberStrings:false,multipleStatements:false,flags:'-FOUND_ROWS'});
pool.on('connection',c=>c.query("SET time_zone = '+00:00'"));
async function query(sql,params=[],db=pool){const [rows]=await db.execute(sql,params);return rows;}
async function one(sql,params=[],db=pool){return (await query(sql,params,db))[0]||null;}
async function tx(work){const c=await pool.getConnection();try{await c.beginTransaction();const v=await work(c);await c.commit();return v;}catch(e){await c.rollback();throw e;}finally{c.release();}}
module.exports={pool,query,one,tx};
