'use strict';
const fs=require('node:fs'),path=require('node:path');
const {pool,query}=require('../src/config/database');
(async()=>{await query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(255) PRIMARY KEY, applied_at DATETIME DEFAULT CURRENT_TIMESTAMP)');
for(const name of fs.readdirSync(path.join(__dirname,'../sql')).filter(n=>n.endsWith('.sql')).sort()){
 const existing=await query('SELECT name FROM schema_migrations WHERE name=?',[name]);if(existing.length)continue;
 const sql=fs.readFileSync(path.join(__dirname,'../sql',name),'utf8');
 for(const stmt of sql.split(';').map(s=>s.trim()).filter(Boolean))await query(stmt);
 await query('INSERT INTO schema_migrations(name) VALUES (?)',[name]);console.log('Applied',name);
}})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
