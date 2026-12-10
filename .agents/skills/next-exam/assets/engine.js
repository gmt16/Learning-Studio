(function(root) {
  'use strict';
  function optionLetter(index) {
    let letter = '';
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
      letter = String.fromCharCode(65 + (n - 1) % 26) + letter;
    }
    return letter;
  }
  class ExamSession {
    constructor(data, clock = () => Date.now()) {
      this.data=data; this.clock=clock; this.phase='intro'; this.answers=data.questions.map(()=>[]); this.marked=data.questions.map(()=>false);
      this.index=0; this.elapsed=0; this.accumulated=0; this.startedAt=0;
    }
    start() { if(this.phase!=='intro')return false;this.phase='running';this.startedAt=this.clock();return true; }
    tick() {
      if(this.phase==='running') {
        this.elapsed=Math.min(this.data.settings.minutes*60000,Math.max(this.elapsed,this.accumulated+Math.max(0,this.clock()-this.startedAt)));
        if(this.elapsed>=this.data.settings.minutes*60000)this.phase='finished';
      }
      return this.phase;
    }
    pause() {this.tick();if(this.phase!=='running')return false;this.accumulated=this.elapsed;this.phase='paused';return true;}
    resume() {if(this.phase!=='paused')return false;this.startedAt=this.clock();this.phase='running';return true;}
    finish() {this.tick();if(this.phase!=='running')return false;this.phase='finished';return true;}
    choose(index, letter, checked=true) {
      this.tick();if(this.phase!=='running')return false;
      const q=this.data.questions[index];if(!q || !q.options.some((_, i) => optionLetter(i) === letter))return false;
      if(q.correct.length===1)this.answers[index]=checked?[letter]:[];
      else this.answers[index]=checked?[...new Set([...this.answers[index],letter])]:this.answers[index].filter(v=>v!==letter);
      return true;
    }
    clear(index) {this.tick();if(this.phase!=='running')return false;this.answers[index]=[];return true;}
    mark(index) {this.tick();if(this.phase!=='running')return false;this.marked[index]=!this.marked[index];return true;}
    move(index) {this.tick();if(this.phase!=='running' || index<0 || index>=this.answers.length)return false;this.index=index;return true;}
    summary() {
      if(this.phase!=='finished')return null;
      const statuses=this.answers.map((a,i)=>!a.length?'unanswered':a.length===this.data.questions[i].correct.length && a.every(v=>this.data.questions[i].correct.includes(v))?'correct':'incorrect');
      const correct=statuses.filter(s=>s==='correct').length, percentage=100*correct/statuses.length;
      return {statuses,correct,incorrect:statuses.filter(s=>s==='incorrect').length,unanswered:statuses.filter(s=>s==='unanswered').length,percentage,passed:percentage>=this.data.settings.passingScore,elapsed:this.elapsed};
    }
  }
  root.NextExamCore={ExamSession,optionLetter};
})(globalThis);
