import fs from 'node:fs';
import vm from 'node:vm';
import { ensure, sha256 } from '../../next-lesson/scripts/io.mjs';
import { escapeHTML, text, validateContent } from './bank.mjs';

export const labels = {
  examMode:'Exam mode', examNumber:'Mock Exam {n}', start:'Start exam', questions:'Questions', duration:'Time limit', passing:'Passing score', minutes:'{n} minutes', percent:'{n}% correct',
  instructions:'Before you begin', instruction1:'Select the indicated number of answers. Each question is worth one point; only the exact correct set earns the point.',
  instruction2:'Move freely between questions and mark any question for review. Answers and explanations appear only after you finish.',
  instruction3:'Pause stops the timer and hides all questions. Switching tabs does not pause the exam.',
  instruction4:'When time expires, the exam finishes automatically. Unanswered questions earn no points.',
  instruction5:'Nothing is saved. Closing or reloading this page starts over, including after a pause.',
  instruction6:'The displayed passing score is the target for this practice exam, not a prediction of an official exam result.',
  offline:'Works offline. Your answers stay only in this open page.', allQuestions:'All questions', answered:'Answered', unanswered:'Unanswered', marked:'Marked',
  question:'Question {n}', position:'Question {n} of {total}', progress:'{n} of {total} answered', pause:'Pause', resume:'Resume exam', paused:'Your exam is paused',
  pauseNote:'The timer is stopped and the questions are hidden. Resume in this open page; closing or reloading starts over.', finish:'Finish exam',
  mark:'Mark for review', unmark:'Marked for review', selectOne:'Select one answer.', select:'Select {n} answers.', selected:'{n} selected', clear:'Clear answer', previous:'Previous', next:'Next',
  confirmTitle:'Finish this exam?', confirmNote:'You have {unanswered} unanswered question(s) and {marked} marked for review. Finishing locks your answers and reveals the results.',
  continue:'Continue exam', results:'Results', passed:'Passed', failed:'Not passed', required:'{n}% required to pass', correct:'Correct', incorrect:'Incorrect',
  scoreCount:'{n}/{total} correct', timeUsed:'Time used', review:'Review questions', back:'Back to result overview', allDomains:'All domains', all:'All',
  expand:'Expand all questions', collapse:'Collapse all questions', yourAnswer:'Your answer', correctAnswer:'Correct answer', yourCorrect:'Your answer is correct',
  yourIncorrect:'Your answer is incorrect', missedCorrect:'Correct answer — not selected', explanation:'Explanation', source:'Source', noMatches:'No questions match these filters.',
  domainResults:'Results by domain', showQuestions:'Questions', closeList:'Close question list', skipMain:'Skip to main content', timeRemaining:'Time remaining',
  noScript:'Enable JavaScript to take this offline exam.', automatic:'Time expired. Your exam was submitted automatically.'
};
export const engine = fs.readFileSync(new URL('../assets/engine.js',import.meta.url),'utf8');
export const ui = fs.readFileSync(new URL('../assets/ui.js',import.meta.url),'utf8');
const css = fs.readFileSync(new URL('../assets/exam.css',import.meta.url),'utf8');
const lessonCSS = fs.readFileSync(new URL('../../next-lesson/assets/lesson.css',import.meta.url),'utf8');
export const palette = lessonCSS.match(/:root\s*\{[^}]+\}/)?.[0];
ensure(palette,'Lesson palette missing.');
export function renderExam(data) {
  ensure(data.questions.length === data.settings.count, 'Exam count mismatch.');
  data.questions.forEach(q=>{validateContent(q);ensure(text(q.source) && !q.source.startsWith('/') && !q.source.split(/[\\/]/).some(v=>v==='..') && !/[:\u0000-\u001f]/.test(q.source) && /\.html?$/i.test(q.source),'Source must be one relative lesson HTML path.');});
  const translated = data.settings.labels;
  if(data.settings.language!=='en-US')ensure(translated && Object.keys(labels).every(k=>text(translated[k])), 'Non-English exams need every UI label translated in settings.labels.');
  if(translated)for(const [key,value] of Object.entries(translated)){
    ensure(key in labels && text(value), 'Unknown or empty UI label: '+key);
    const tokens=s=>[...s.matchAll(/\{\w+\}/g)].map(m=>m[0]).sort();
    ensure(JSON.stringify(tokens(value))===JSON.stringify(tokens(labels[key])), 'Preserve UI placeholders in '+key);
  }
  const strings={...labels,...translated};
  // Keep planning, provenance and other forms out of the offline exam.
  const {title,language,count,minutes,passingScore,domains}=data.settings;
  const payload={examId:data.examId,revision:data.revision,number:data.number,questions:data.questions,
    settings:{title,language,count,minutes,passingScore,domains},labels:strings};
  const json=JSON.stringify(payload).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  const html=`<!DOCTYPE html><html lang="${escapeHTML(data.settings.language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><title>${escapeHTML(data.settings.title)} — ${escapeHTML(data.examId)}</title><style>${palette}\n${css}</style></head><body><a class="skip-link" href="#main">${escapeHTML(strings.skipMain)}</a><div id="app"></div><div id="pause-screen" class="pause-screen" role="dialog" aria-modal="true" aria-labelledby="pause-title" hidden><div class="pause-card"><div class="pause-symbol" aria-hidden="true">Ⅱ</div><h1 id="pause-title">${escapeHTML(strings.paused)}</h1><p>${escapeHTML(strings.pauseNote)}</p><button id="resume" class="primary">${escapeHTML(strings.resume)}</button></div></div><dialog id="finish-dialog" aria-labelledby="finish-title"><h2 id="finish-title">${escapeHTML(strings.confirmTitle)}</h2><p id="finish-note"></p><div class="actions"><button id="continue">${escapeHTML(strings.continue)}</button><button id="confirm-finish" class="primary">${escapeHTML(strings.finish)}</button></div></dialog><noscript>${escapeHTML(strings.noScript)}</noscript><script id="exam-data" type="application/json">${json}</script><script>${engine}</script><script>${ui}</script></body></html>\n`;
  validateExamHTML(html);
  return html;
}
export function validateExamHTML(html) {
  ensure(/^<!DOCTYPE html>/i.test(html) && /<\/html>\s*$/.test(html),'Incomplete HTML.');
  const payload=html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  const data=JSON.parse(payload);ensure(data.questions.length===data.settings.count,'Question count mismatch.');
  ensure(new Set(data.questions.map(q=>q.id)).size===data.questions.length,'Repeated question in exam.');
  data.questions.forEach(validateContent);
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  ensure(scripts.length===2,'Unexpected runtime scripts.');scripts.forEach(script=>new vm.Script(script));
  // Published exams are immutable. next-index also validates their original, pre-bridge HTML.
  const normalized = scripts.map(code => code.replace(/\r\n?/g, '\n'));
  const current = normalized[0] === engine.replace(/\r\n?/g, '\n') && normalized[1] === ui.replace(/\r\n?/g, '\n');
  const previous = sha256(normalized[0]) === '75da548a0d70bea8b11ae3f4f583ec822726fec3b64bb65fa676d0df684e64f4' &&
    sha256(normalized[1]) === 'd7387197d764a55ce17f40e40417d539d6d78bc0631643017d00f0341619a59f';
  ensure(current || previous, 'Runtime differs from the tested shared assets.');
  ensure(!/\b(?:localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|WebSocket|serviceWorker)\b|document\.cookie/.test(scripts.join('\n')),'Runtime must be ephemeral and offline.');
  return {status:'passed',sha256:sha256(html),questions:data.questions.length,limitations:['Structural and runtime checks do not establish question accuracy or visual rendering.']};
}
