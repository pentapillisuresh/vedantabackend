'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
let errors=0,count=0;
function walk(dir){for(const n of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,n.name);if(n.isDirectory())walk(p);else if(n.name.endsWith('.js')){count++;const r=spawnSync(process.execPath,['--check',p],{encoding:'utf8'});if(r.status!==0){errors++;process.stderr.write(r.stderr);}}}}
for(const dir of ['src','scripts','tests'])walk(dir);console.log('Checked '+count+' JavaScript files; '+errors+' syntax errors.');process.exitCode=errors?1:0;
