'use strict';
function scoreQuestions(questions,exam){
 let correct=0,wrong=0,skipped=0;const subjects={};
 for(const q of questions){
  const subject=subjects[q.subject_id]??={subject_id:q.subject_id,subject_name:q.subject_name,total:0,correct:0,wrong:0,skipped:0,score:0};
  subject.total++;
  if(q.selected_index===null){skipped++;subject.skipped++;}
  else if(q.selected_index===q.correct_index){correct++;subject.correct++;subject.score+=exam.marks_per_question;}
  else{wrong++;subject.wrong++;subject.score-=exam.negative_marks;}
 }
 const round=n=>Math.round((n+Number.EPSILON)*100)/100;
 const maxScore=round(questions.length*Number(exam.marks_per_question));
 const score=round(correct*Number(exam.marks_per_question)-wrong*Number(exam.negative_marks));
 const percentage=round(score/maxScore*100);
 for(const s of Object.values(subjects))s.score=round(s.score);
 return {correct,wrong,skipped,score,maxScore,percentage,passed:percentage>=Number(exam.pass_percentage),subjects:Object.values(subjects)};
}
function assignRanks(rows){
 // Competition ranking: equal score AND elapsed time share rank.
 let prev=null,rank=0;
 return rows.map((row,i)=>{if(!prev||row.score!==prev.score||row.elapsed_seconds!==prev.elapsed_seconds)rank=i+1;prev=row;return {...row,ranking:rank};});
}
module.exports={scoreQuestions,assignRanks};
