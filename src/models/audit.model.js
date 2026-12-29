'use strict';
const {query}=require('../config/database');
async function audit(adminId,action,entity,entityId,details={},db){await query('INSERT INTO audit_logs(admin_id,action,entity,entity_id,details) VALUES (?,?,?,?,?)',[adminId,action,entity,String(entityId??''),JSON.stringify(details)],db);}
module.exports={audit};
