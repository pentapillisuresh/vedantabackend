'use strict';
const bcrypt=require('bcryptjs');
const env=require('../src/config/env');
const {query,pool}=require('../src/config/database');
(async()=>{if(!env.ADMIN_EMAIL||!env.ADMIN_PASSWORD)throw Error('Set ADMIN_EMAIL and new ADMIN_PASSWORD in environment');const password=await bcrypt.hash(env.ADMIN_PASSWORD,12);const r=await query("UPDATE admins SET password_hash=?,token_version=token_version+1 WHERE email=? AND role='superadmin'",[password,env.ADMIN_EMAIL.toLowerCase()]);if(!r.affectedRows)throw Error('Superadmin not found');console.log('Password rotated; all previous sessions invalidated.');})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());
