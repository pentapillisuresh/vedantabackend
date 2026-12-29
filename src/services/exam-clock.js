'use strict';
// Pure deterministic clock; timestamps and remaining_ms are authoritative server values.
const canAnswer=q=>q.selected_index===null&&!q.expired&&q.remaining_ms>0;
function nextPosition(questions,after){
 const n=questions.length;
 for(let i=1;i<=n;i++){const p=(after+i)%n;if(canAnswer(questions[p]))return p;}
 return null;
}
function advance(attempt,questions,now){
 const cursor=+new Date(attempt.cursor_at),deadline=+new Date(attempt.deadline_at);
 const until=Math.max(cursor,Math.min(now,deadline));let elapsed=until-cursor;
 let pos=attempt.current_position;
 while(pos!==null){
  let q=questions[pos];
  if(!canAnswer(q)){pos=nextPosition(questions,pos);continue;}
  q.visited=true;
  if(elapsed<q.remaining_ms){q.remaining_ms-=elapsed;elapsed=0;break;}
  elapsed-=q.remaining_ms;q.remaining_ms=0;q.expired=true;
  pos=nextPosition(questions,pos);
 }
 attempt.cursor_at=new Date(until);attempt.current_position=pos;
 if(now>=deadline)return {finish:'timed_out',finishedAt:new Date(deadline)};
 if(pos===null)return {finish:'submitted',finishedAt:new Date(until-elapsed)};
 return {finish:null};
}
module.exports={canAnswer,nextPosition,advance};
