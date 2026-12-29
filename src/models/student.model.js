'use strict';
const {one,query}=require('../config/database');
const profileFields='s.id,s.student_code,s.name,s.mobile,s.class_id,c.name AS class_name,s.relation_type,s.relation_mobile,s.institute_name,s.active,s.verified_at,s.created_at';
const profile=(id,db)=>one('SELECT '+profileFields+' FROM students s JOIN classes c ON c.id=s.class_id WHERE s.id=?',[id],db);
const byMobile=(mobile,db,lock=false)=>one('SELECT * FROM students WHERE mobile=?'+(lock?' FOR UPDATE':''),[mobile],db);
module.exports={profile,profileFields,byMobile};
