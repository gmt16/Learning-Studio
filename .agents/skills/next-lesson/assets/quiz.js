'use strict';
const labels=JSON.parse(document.getElementById('lesson-labels').textContent);
const format=(template,values)=>template.replace(/\{(\w+)\}/g,(_,key)=>values[key]);
const escapeLabel=text=>text.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const answerData=JSON.parse(document.getElementById('answer-data').textContent);
const fields=Array.from(document.querySelectorAll('.question'));
const score=document.getElementById('score');
function grade(selected,correct){
 const chosen=new Set(selected),expected=new Set(correct);
 return {answered:chosen.size>0,correct:chosen.size===expected.size&&[...chosen].every(v=>expected.has(v)),wrongCount:chosen.size>0&&chosen.size!==expected.size};
}
function clearFeedback(){
 fields.forEach(field=>{const feedback=field.querySelector('.feedback');feedback.hidden=true;feedback.innerHTML='';field.removeAttribute('data-status');});
 score.textContent='';
}
function checkAnswers(){
 let total=0,answered=0;
 fields.forEach((field,index)=>{
  const key=answerData[index];
  const selected=Array.from(field.querySelectorAll('input:checked'),input=>input.value);
  const result=grade(selected,key.correct);
  total+=Number(result.correct);answered+=Number(result.answered);
  const status=!result.answered?'unanswered':result.correct?'correct':'incorrect';
  field.setAttribute('data-status',status.toLowerCase());
  const feedback=field.querySelector('.feedback');
  feedback.innerHTML='<p class="status '+status.toLowerCase()+'">'+escapeLabel(labels[status])+'. '+escapeLabel(key.correct.length>1?labels.answers:labels.answer)+': '+key.correct.join(', ')+'.</p>'+(result.wrongCount?'<p>'+escapeLabel(format(labels.wrongCount,{required:key.correct.length,selected:selected.length}))+ '</p>':'')+key.explanation;
  feedback.hidden=false;
 });
 score.textContent=format(labels.score,{total,count:fields.length,answered,percent:Math.round(total/fields.length*100)});
}
document.getElementById('check').addEventListener('click',checkAnswers);
document.getElementById('quiz-form').addEventListener('change',clearFeedback);
document.getElementById('quiz-form').addEventListener('submit',event=>event.preventDefault());
document.getElementById('reset').addEventListener('click',()=>{document.getElementById('quiz-form').reset();clearFeedback();});

const returnLink=document.getElementById('glossary-return');
document.addEventListener('click',event=>{
 const source=event.target.closest('a.term-link');
 if(source){
  returnLink.href='#'+source.id;
  returnLink.hidden=false;
 }else if(event.target===returnLink){
  const origin=document.getElementById(returnLink.hash.slice(1));
  if(origin)origin.focus();
 }
});

const tooltip = document.getElementById('term-tooltip');
if (tooltip) {
  const arrow = target => target?.closest?.('a.term-link[aria-label]');
  let hovered, focused, shown;

  function position() {
    if (!shown) return;
    const bounds = shown.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    if (!shown.isConnected || bounds.bottom <= 0 || bounds.top >= height) {
      tooltip.hidden = true;
      return;
    }
    tooltip.hidden = false;
    const box = tooltip.getBoundingClientRect();
    const left = bounds.left + (bounds.width - box.width) / 2;
    tooltip.style.left = Math.max(8, Math.min(left, width - box.width - 8)) + 'px';
    tooltip.style.top = (bounds.top >= box.height ? bounds.top - box.height : bounds.bottom) + 'px';
  }

  function show(link) {
    shown = link;
    const name = link && document.getElementById(link.hash.slice(1))?.querySelector('dfn');
    tooltip.hidden = !name;
    if (name) {
      tooltip.textContent = name.textContent;
      position();
    }
  }

  document.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch' || tooltip.contains(event.target)) return;
    hovered = arrow(event.target);
    show(hovered || focused);
  });
  document.addEventListener('pointerout', event => {
    if (event.pointerType === 'touch' || tooltip.contains(event.relatedTarget)) return;
    hovered = arrow(event.relatedTarget);
    show(hovered || focused);
  });
  document.addEventListener('focusin', event => {
    focused = arrow(event.target);
    show(focused || hovered);
  });
  document.addEventListener('focusout', event => {
    focused = arrow(event.relatedTarget);
    show(focused || hovered);
  });
  function dismiss() {
    hovered = focused = null;
    show(null);
  }
  document.addEventListener('keydown', event => { if (event.key === 'Escape') dismiss(); });
  document.addEventListener('click', dismiss);
  document.addEventListener('scroll', position, true);
  window.addEventListener('resize', position);
}
