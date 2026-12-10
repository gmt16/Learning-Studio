import fs from 'node:fs';
import { ensure } from './io.mjs';
import { createLinker, escapeHTML } from './glossary.mjs';

import { checkChoices, checkComposition, instructions, optionLetter } from './quiz-contract.mjs';

export { escapeHTML };
export const css = fs.readFileSync(new URL('../assets/lesson.css', import.meta.url), 'utf8').trim();
export const quizCode = fs.readFileSync(new URL('../assets/quiz.js', import.meta.url), 'utf8').trim();
const requiredText = value => typeof value === 'string' && value.trim();
const encode = data => JSON.stringify(data).replace(/</g, '\\u003c');
export const english = {
  contents: 'In this lesson', skip: 'Skip to lesson', original: 'Original learning material',
  practice: 'Original practice questions. Your study score is not an exam scaled score or a pass prediction.',
  check: 'Check answers', reset: 'Reset', review: 'Review the lesson explanation', disabled: 'Enable JavaScript to use the knowledge check.',
  one: 'Choose one.', two: 'Choose two.', three: 'Choose three.', four: 'Choose four.',
  correct: 'Correct', incorrect: 'Incorrect', unanswered: 'Unanswered', answer: 'Correct answer', answers: 'Correct answers',
  wrongCount: 'Select exactly {required} options; you selected {selected}.', score: 'Score: {total} / {count} ({answered} answered) — {percent}%',
  definition: 'Definition', back: 'Return to reading'
};
export function languageSettings(input) {
  const language = input.language ?? 'en-US';
  ensure(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(language), 'Invalid lesson language tag.');
  const labels = language === 'en-US' ? english : input.labels;
  ensure(labels && Object.keys(english).every(key => requiredText(labels[key])), 'An explicit language override needs all translated UI labels (workflow help labels).');
  for (const key of ['score','wrongCount']) for (const [placeholder] of english[key].matchAll(/\{\w+\}/g))
    ensure(labels[key].includes(placeholder), 'Missing UI placeholder ' + placeholder);
  return { language, labels };
}
export function renderLesson(selection, input, entries = [], contract = 2, referenceFormat = 2) {
  const legacy = contract === 1;
  const { language, labels } = languageSettings(input);
  const linker = createLinker(entries, language, labels);
  const e = escapeHTML, txt = value => linker.fragment(e(value));
  for (const key of ['title', 'module_title', 'course_title']) ensure(input[key] === undefined || requiredText(input[key]), 'Optional display labels must contain text.');
  const title = input.title ?? selection.topic, course = selection.course ?? {};
  ensure(requiredText(input.subtitle) && requiredText(input.version_note), 'Provide a subtitle and a learner-facing version_note.');
  ensure(requiredText(input.purpose) && [input.prerequisites, input.objectives].every(list => Array.isArray(list) && list.length && list.every(requiredText)), 'Provide purpose, prerequisites and observable objectives.');
  ensure(Array.isArray(input.sections) && input.sections.length && Array.isArray(input.references) && input.references.length, 'Provide teaching sections and sources actually used.');
  ensure(Array.isArray(input.questions) && (legacy ? input.questions.length >= 5 && input.questions.length <= 10 : input.questions.length === 5), 'Invalid number of Knowledge check questions.');
  const sections = [{ id: 'purpose', title: 'Purpose and learning objectives', html: '<h3>Purpose</h3><p>' + e(input.purpose) + '</p><h3>Prerequisites</h3><ul>' + input.prerequisites.map(x => '<li>'+e(x)+'</li>').join('') + '</ul><h3>Learning objectives</h3><ul>' + input.objectives.map(x => '<li>'+e(x)+'</li>').join('') + '</ul>' }, ...input.sections];
  const ids = new Set(['quiz','glossary','references','main','score','quiz-form','check','reset','answer-data','lesson-labels','glossary-return','term-tooltip']);
  function reserve(id) {
    ensure(/^[A-Za-z][\w-]*$/.test(id) && !/^(?:term-|occ-|glossary-source-)/.test(id) && !ids.has(id), 'Invalid or duplicate ID: ' + id);
    ids.add(id);
  }
  for (const section of sections) {
    reserve(section.id);
    ensure(requiredText(section.title) && requiredText(section.html) && !/<script\b/i.test(section.html), 'Provide a section title and teaching HTML.');
  }
  const references = [...input.references], refs = new Map();
  for (const [i,ref] of references.entries()) {
    reserve(ref.id);
    ensure(/^https?:\/\//.test(ref.url) && requiredText(ref.title) && requiredText(ref.note), 'Provide source URL, title and applicability.');
    refs.set(ref.id, { ...ref, number: i + 1 });
  }
  const headings = [...sections, {id:'quiz',title:'Knowledge check'}, {id:'glossary',title:'Technical Glossary'}, {id:'references',title:referenceFormat === 1 ? 'References and version notes' : 'Lesson references'}];
  const heading = i => (i+1) + '. ' + e(headings[i].title);
  const h2 = i => '<h2>' + heading(i) + '</h2>';
  const link = (url, label) => '<a href="' + e(url) + '">' + label + '</a>';
  const toc = linker.fragment(headings.map((s,i) => '<li>'+link('#'+s.id,heading(i))+'</li>').join(''));
  const body = sections.map((s,i) => '<section id="'+s.id+'">'+linker.fragment(h2(i)+s.html)+'</section>').join('');
  const questionSections = new Set(input.sections.map(s => s.id));
  const answers = [], answerCounts = new Set();
  const questions = input.questions.map((q,i) => {
    ensure(requiredText(q.prompt) && Array.isArray(q.options) && q.options.every(requiredText), 'Invalid question prompt/options.');
    ensure(Array.isArray(q.correct) && new Set(q.correct).size === q.correct.length, 'Invalid or repeated answer keys.');
    const n=q.correct.length, size=q.options.length;
    if (legacy) {
      ensure(n>=1 && n<=4 && (n===1 ? size===4 : size>=5 && size<=7 && size-n>=2), 'Invalid option/answer counts.');
      ensure(q.correct.every(letter => /^[A-G]$/.test(letter) && letter.charCodeAt(0)-65<size), 'Key does not identify an option.');
    } else {
      checkChoices(q.options, q.correct);
      ensure(!q.options.some(value => /^(?:all|none) of the above[.!]?$/i.test(value.trim())), 'Use individual alternatives.');
      ensure(!/\(Choose (?:two|three|four)\.\)/i.test(q.prompt), 'The renderer supplies the selection instruction.');
      ensure(q.exhibit === undefined || requiredText(q.exhibit), 'Provide plain text for the exhibit.');
    }
    ensure(Array.isArray(q.explanations) && q.explanations.length===size && q.explanations.every(requiredText), 'Explain every option.');
    ensure(questionSections.has(q.section) && Array.isArray(q.references) && q.references.length && q.references.every(id=>refs.has(id)), 'Question needs a teaching-section link and supporting references.');
    answerCounts.add(n);
    const feedbackLabels = legacy ? labels : english;
    const explanation = '<ul>' + q.explanations.map((text,j) => {
      const letter=optionLetter(j);
      return '<li><strong>'+letter+' — '+e(q.correct.includes(letter)?feedbackLabels.correct:feedbackLabels.incorrect)+':</strong> '+txt(text)+'</li>';
    }).join('')+'</ul><p>'+link('#'+q.section,e(feedbackLabels.review))+'. '+q.references.map(id=>link(refs.get(id).url,'['+refs.get(id).number+']')).join(' ')+'</p>';
    answers.push({correct:q.correct,explanation});
    const options=q.options.map((text,j)=>{
      const letter=optionLetter(j), id='q'+(i+1)+'-'+letter;
      return linker.fragment('<label for="'+id+'"><input id="'+id+'" type="'+(n===1?'radio':'checkbox')+'" name="q'+(i+1)+'" value="'+letter+'"><span><strong>'+letter+'.</strong> '+e(text)+'</span></label>');
    }).join('');
    const metadata = legacy ? '' : ' lang="en-US" data-difficulty="'+q.difficulty+'" data-scenario="'+(q.scenario === true)+'"';
    const instruction = legacy ? labels[['','one','two','three','four'][n]] : instructions[n];
    const exhibit = !legacy && q.exhibit ? linker.fragment('<pre class="quiz-exhibit"><code>'+e(q.exhibit)+'</code></pre>') : '';
    return '<fieldset class="question" data-required="'+n+'"'+metadata+'><legend>'+(i+1)+'. '+txt(q.prompt)+'</legend>'+exhibit+'<p class="instruction">'+e(instruction)+'</p>'+options+'<div class="feedback" aria-live="polite" hidden></div></fieldset>';
  }).join('');
  if (!legacy) checkComposition(input.questions);
  else ensure([1,2,3,4].every(n=>answerCounts.has(n)), 'Include one-, two-, three- and four-answer questions.');
  if (legacy) ensure(input.questions.filter(q=>q.scenario===true).length/input.questions.length>=0.6, 'At least 60% of questions must require scenario reasoning.');
  const runtimeLabels = legacy ? labels : { ...labels, correct: english.correct, incorrect: english.incorrect, unanswered: english.unanswered, answer: english.answer, answers: english.answers, wrongCount: english.wrongCount };
  const quiz='<section id="quiz">'+h2(sections.length)+'<p>'+e(labels.practice)+'</p><form id="quiz-form">'+questions+'<div class="actions"><button type="button" id="check">'+e(labels.check)+'</button><button type="button" id="reset" class="reset">'+e(labels.reset)+'</button></div><p id="score" aria-live="polite"></p></form><noscript>'+e(labels.disabled)+'</noscript></section>';
  const header=linker.fragment('<header><div class="eyebrow">'+e(input.module_title ?? selection.module)+'</div><h1>'+e(title)+'</h1><p>'+e(input.subtitle)+'</p>'+[input.course_title ?? course.title,course.version,course.exam].filter(Boolean).map(x=>'<span class="badge">'+e(x)+'</span>').join('')+'</header>');
  const note=txt(input.version_note);
  const refHTML=ref=>'<li id="'+ref.id+'">'+link(ref.url,e(ref.title))+'<small>'+e(ref.note)+'</small></li>';
  const referenceList=references.map(ref=>linker.fragment(refHTML(ref))).join('');
  const glossary=linker.glossary(references, referenceFormat === 1 ? null : (input.glossarySourceTitles ?? {}));
  const tail='<section id="glossary">'+h2(sections.length+1)+glossary+'<a id="glossary-return" hidden>'+e(labels.back)+'</a></section><section id="references">'+h2(sections.length+2)+'<p>'+note+'</p><ol class="references">'+referenceList+references.slice(input.references.length).map(refHTML).join('')+'</ol></section>';
  return '<!DOCTYPE html><html lang="'+language+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+e(title)+(course.version ? ' | '+e(course.version) : '')+'</title><style>'+css+'</style></head><body><a class="skip" href="#main">'+e(labels.skip)+'</a>'+header+'<div class="layout"><nav aria-label="'+e(labels.contents)+'"><h2>'+e(labels.contents)+'</h2><ol>'+toc+'</ol></nav><main id="main">'+body+quiz+tail+'</main></div><footer>'+e(labels.original)+' · '+language+'</footer><div id="term-tooltip" aria-hidden="true" hidden></div><script id="answer-data" type="application/json">'+encode(answers)+'</script><script id="lesson-labels" type="application/json">'+encode(runtimeLabels)+'</script><script>'+quizCode+'</script></body></html>\n';
}
