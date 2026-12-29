'use strict';
const {z,id,paramId,ok}=require('../utils/validation');
const service=require('../services/exam.service');
const {query}=require('../config/database');
async function start(req,res){const p=z.object({exam_id:id,accept_rules:z.literal(true)}).parse(req.body);return ok(res,await service.start(req.user,p.exam_id,req.sessionId),201);}
async function state(req,res){return ok(res,await service.action(req.user,paramId(req),req.sessionId));}
async function act(req,res){
 const s=z.discriminatedUnion('type',[
 z.object({type:z.literal('answer'),position:z.number().int().min(1).max(30),option:z.enum(['A','B','C','D'])}),
 z.object({type:z.literal('navigate'),position:z.number().int().min(1).max(30)}),
 z.object({type:z.literal('skip'),position:z.number().int().min(1).max(30)}),
 z.object({type:z.literal('submit'),confirm:z.literal(true)}),
 z.object({type:z.literal('violation'),event_type:z.enum(['tab_hidden','fullscreen_exit','keyboard_shortcut','copy','paste','context_menu','external_window','connection_lost']),detail:z.string().max(500).optional()})]);
 return ok(res,await service.action(req.user,paramId(req),req.sessionId,s.parse(req.body)));
}
async function attempts(req,res){return ok(res,await query('SELECT a.id,a.exam_id,a.state,a.started_at,a.deadline_at,a.finished_at,a.violation_count,e.title FROM attempts a JOIN exams e ON e.id=a.exam_id WHERE a.student_id=? ORDER BY a.id DESC',[req.user.id]));}
module.exports={start,state,act,attempts};
