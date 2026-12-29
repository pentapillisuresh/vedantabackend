'use strict';
const crypto=require('node:crypto');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const mac=(secret,value)=>crypto.createHmac('sha256',secret).update(value).digest('hex');
function equal(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function shuffle(input,random=crypto.randomInt){const out=[...input];for(let i=out.length-1;i>0;i--){const j=random(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;}
const code=(prefix)=>prefix+'-'+crypto.randomBytes(10).toString('hex').toUpperCase();
module.exports={sha,mac,equal,shuffle,code,uuid:crypto.randomUUID};
