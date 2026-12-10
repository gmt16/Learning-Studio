import vm from 'node:vm';
import assert from 'node:assert/strict';
import { ensure, readText } from './io.mjs';
import { css, quizCode } from './lesson.mjs';

import { checkChoices, checkComposition, instructions, optionLetter } from './quiz-contract.mjs';
import { attribute, questionFields, readQuestion, plain } from './quiz-markup.mjs';

export function inspectHTML(html, language = 'en-US') {
  ensure(/^\s*<!doctype\s+html\s*>/i.test(html) && /<html\b/i.test(html) && /<\/html\s*>\s*$/i.test(html), 'Destination is not a complete HTML5 document.');
  ensure(html.match(/<html\b[^>]*\blang=["']([^"']+)["']/i)?.[1] === language, 'Document language differs from the selected language.');
  ensure(/<meta\b[^>]*name\s*=\s*["']viewport["']/i.test(html), 'Viewport metadata is missing.');
  const markup = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const ids = [...markup.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map(match => match[1]);
  ensure(ids.length === new Set(ids).size, 'Duplicate HTML IDs.');
  for (const match of markup.matchAll(/\bhref\s*=\s*["']#([^"']+)["']/gi)) ensure(ids.includes(match[1]), 'Broken internal anchor: ' + match[1]);
  ensure(ids.includes('quiz'), 'Missing section#quiz.');
  ensure(!/<(?:script|link)\b[^>]*(?:src|href)\s*=/i.test(html), 'External script/stylesheet dependency.');
  ensure(!/\b(?:src|poster)\s*=\s*["'](?!data:|#)[^"']+["']/i.test(markup) && !/\bsrcset\s*=/i.test(markup), 'Nonembedded media dependency.');
  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map(match => match[1]).join('\n');
  ensure(styles && !/@import\b|url\(\s*["']?(?!#|data:)/i.test(styles), 'External or missing CSS.');
  const block = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1];
  ensure(block, 'Canonical palette is missing from the shared CSS asset.');
  const tokens = text => Object.fromEntries([...text.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)].map(match => [match[1], match[2].trim()]));
  const expected = tokens(block), actual = tokens(styles);
  ensure(Object.entries(expected).every(([key, value]) => actual[key] === value), 'CSS palette differs from the canonical asset.');
  return {
    status: 'passed',
    checks: ['HTML5 envelope, English language and viewport', 'Unique quoted IDs and internal anchors', 'No detected external runtime resources', 'Canonical CSS palette declarations'],
    limitations: ['Static checks are not a full HTML/CSS parser, visual rendering, keyboard testing, or a content review. Inspect inline/SVG styles, accessibility, responsiveness and document structure separately.']
  };
}

// Exhaust small sets. Bound larger cases while covering every option and each grading outcome.
function selectionCases(inputs, key) {
  const letters = inputs.map(input => input.value);
  if (key.length === 1) return [[], ...letters.map(letter => [letter])];
  if (letters.length <= 8) {
    return Array.from({ length: 2 ** letters.length }, (_, mask) => letters.filter((_, bit) => mask & (1 << bit)));
  }
  const distractors = letters.filter(letter => !key.includes(letter));
  return [[], key, key.slice(1), [...key, distractors[0]], [...key.slice(1), distractors[0]], ...letters.map(letter => [letter])];
}

export function inspectQuiz(html, contract = 2) {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
  const runtime = scripts.filter(match => !/\btype\s*=\s*["']application\/json["']/i.test(match[1]));
  // Execute only the bundled known engine. Arbitrary saved lesson scripts are never evaluated here.
  const normalizedCode = text => text.replace(/\r\n?/g, '\n').trim();
  const custom = runtime.length !== 1 || normalizedCode(runtime[0][2]) !== normalizedCode(quizCode);
  const customReport = { status: 'manual_review_required', checks: [],
    limitations: ['Custom quiz engine: supply evidenced non-browser tests for all required cases in the quiz review report.'] };
  if (custom && contract === 1) return customReport;
  const dataTag = scripts.find(match => attribute(match[1], 'id') === 'answer-data');
  ensure(dataTag, 'Missing answer-data JSON.');
  const data = JSON.parse(dataTag[2]);
  const quizBody = html.match(/<section\b[^>]*\bid=["']quiz["'][^>]*>([\s\S]*?)<\/section>/i)?.[1] ?? '';
  const markup = questionFields(quizBody);
  const n = markup.length;
  ensure(Array.isArray(data) && data.length === n, 'Mismatched answer-data.');
  const groups = new Set();
  const fields = markup.map(([, attrs, body], i) => {
    const inputs = [...body.matchAll(/<input\b([^>]*)>/gi)].map(([, tag]) => ({
      type: attribute(tag, 'type'), value: attribute(tag, 'value'), name: attribute(tag, 'name'), checked: false
    }));
    const required = Number(attribute(attrs, 'data-required'));
    const { content, explanationItems, labels } = readQuestion(body, data[i]);
    const key = content.correct;
    ensure(Array.isArray(key) && key.length === required && new Set(key).size === required, 'Invalid correct answer set.');
    ensure(inputs.every(input => input.type === (required === 1 ? 'radio' : 'checkbox')), 'Question input type mismatch.');
    ensure(key.every(letter => inputs.some(input => input.value === letter)), 'Invalid option values.');
    ensure(new Set(inputs.map(input => input.value)).size === inputs.length, 'Repeated option values.');
    if (contract === 2) {
      const group = inputs[0]?.name;
      ensure(group && !groups.has(group) && inputs.every(input => input.name === group), 'Use one distinct input group per question.');
      groups.add(group);
      checkChoices(content.options, key);
      ensure(!content.options.some(text => /^(?:all|none) of the above[.!]?$/i.test(text)), 'Use individual alternatives.');
      const feedback = body.match(/<div\b([^>]*\bclass=["']feedback["'][^>]*)>\s*<\/div>/i);
      ensure(feedback && /\shidden(?:\s|=|$)/i.test(feedback[1]) && attribute(feedback[1], 'aria-live') === 'polite',
        'Provide initially hidden live feedback.');
      ensure(/href=["']#[^"']+["']/.test(data[i].explanation) && /<a\s+href=["']https?:\/\/[^"']+["']>\[\d+\]<\/a>/.test(data[i].explanation),
        'Feedback needs the teaching passage and a numbered source.');
      ensure(content.prompt && inputs.length === labels.length && labels.every((label, j) => {
        const tag = label[1].match(/<input\b([^>]*)>/i);
        return tag && attribute(tag[1], 'value') === optionLetter(j) && inputs[j].value === optionLetter(j);
      }), 'Invalid prompt or labeled option values.');
      ensure(attribute(attrs, 'lang') === 'en-US', 'Specify English for question content.');
      const instruction = [...body.matchAll(/<p\b[^>]*class=["']instruction["'][^>]*>([\s\S]*?)<\/p>/gi)];
      ensure(instruction.length === 1 && plain(instruction[0][1]) === instructions[required] &&
        !/\(Choose (?:two|three|four)\.\)/i.test(content.prompt), 'Invalid or duplicate selection instruction.');
      ensure(content.explanations.length === inputs.length && content.explanations.every(Boolean) &&
        explanationItems.every((item, j) => {
          const letter = optionLetter(j), status = key.includes(letter) ? 'Correct' : 'Incorrect';
          return plain(item[1]).startsWith(letter + ' — ' + status + ':');
        }), 'Explain every option with its letter and correct status.');
    } else {
      ensure(required === 1 ? inputs.length === 4 : inputs.length >= 5 && inputs.length <= 7 && inputs.length - required >= 2, 'Invalid legacy option count.');
    }
    const feedback = { hidden: true, innerHTML: '' }, attributes = {};
    return { required, correct:key, difficulty:attribute(attrs, 'data-difficulty'), scenario:attribute(attrs, 'data-scenario') === 'true',
      inputs, feedback, attrs:attributes, querySelector: () => feedback, querySelectorAll: () => inputs.filter(input => input.checked),
      setAttribute: (key, value) => attributes[key] = value, removeAttribute: key => delete attributes[key] };
  });
  if (contract === 2) checkComposition(fields);
  else ensure(n >= 5 && n <= 10 && [1,2,3,4].every(count => fields.some(field => field.required === count)), 'Invalid legacy quiz composition.');
  if (custom) return { ...customReport, questions:n, checks:['Question structure, answer counts, difficulty and option explanations'] };
  const listeners = {}, element = id => ({ addEventListener: (event, handler) => listeners[id + ':' + event] = handler });
  const form = { ...element('quiz-form'), reset: () => fields.forEach(field => field.inputs.forEach(input => input.checked = false)) }, score = { textContent: '' };
  const labels = JSON.parse(html.match(/<script id="lesson-labels" type="application\/json">([\s\S]*?)<\/script>/)?.[1] ?? 'null');
  ensure(labels, 'Missing lesson UI labels.');
  const format = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => values[key]);
  const elements = { 'lesson-labels': { textContent: JSON.stringify(labels) }, 'glossary-return': {}, 'answer-data': { textContent: JSON.stringify(data) }, 'quiz-form': form, score, check: element('check'), reset: element('reset') };
  const context = vm.createContext({ document: { addEventListener: () => {}, getElementById: id => elements[id], querySelectorAll: () => fields } });
  vm.runInContext(quizCode, context, { timeout: 1000 });
  const check = () => listeners['check:click'](), reset = () => listeners['reset:click'](), edit = () => listeners['quiz-form:change']();
  const select = (index, letters) => fields[index].inputs.forEach(input => input.checked = letters.includes(input.value));
  const expectedScore = (total, answered) => format(labels.score, {total, count:n, answered, percent:Math.round(total/n*100)});
  assert(fields.every(field => field.feedback.hidden)); assert.equal(score.textContent, '');
  check(); assert.equal(score.textContent, expectedScore(0, 0));
  let combinations = 0;
  for (let i = 0; i < n; i++) {
    const field = fields[i], key = data[i].correct;
    ensure(typeof data[i].explanation === 'string' && data[i].explanation.trim(), 'Missing explanation.');
    const candidates = selectionCases(field.inputs, key);
    for (const letters of candidates) {
      reset(); select(i, letters); check();
      const correct = letters.length === key.length && key.every(letter => letters.includes(letter));
      assert.equal(field.attrs['data-status'], !letters.length ? 'unanswered' : correct ? 'correct' : 'incorrect');
      assert.equal(field.feedback.hidden, false);
      assert(field.feedback.innerHTML.includes(key.join(', ')));
      assert(field.feedback.innerHTML.includes(data[i].explanation));
      assert.equal(field.feedback.innerHTML.includes(format(labels.wrongCount,{required:key.length,selected:letters.length}).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))), letters.length > 0 && letters.length !== key.length);
      assert.equal(score.textContent, expectedScore(Number(correct), Number(letters.length > 0)));
      combinations++;
    }
    assert.equal(vm.runInContext(`grade(${JSON.stringify([...key].reverse())},${JSON.stringify(key)}).correct`, context, { timeout: 1000 }), true);
  }
  reset(); data.forEach((entry, index) => select(index, entry.correct)); check(); assert.equal(score.textContent, expectedScore(n, n));
  select(0, []); edit(); assert.equal(score.textContent, '');
  assert(fields.every(field => field.feedback.hidden && !field.feedback.innerHTML && !field.attrs['data-status']));
  check(); assert.equal(score.textContent, expectedScore(n - 1, n - 1));
  select(0, data[0].correct); edit(); check(); assert.equal(score.textContent, expectedScore(n, n));
  reset(); assert.equal(score.textContent, ''); assert(fields.every(field => field.inputs.every(input => !input.checked) && field.feedback.hidden && !field.feedback.innerHTML && !field.attrs['data-status']));
  let prevented = false; listeners['quiz-form:submit']({ preventDefault: () => prevented = true }); assert(prevented);
  return { status: 'passed', questions: n, tested_selection_combinations: combinations, checks: ['Unanswered, correct/incorrect single answers', 'Exact sets, missing/extra/same-count wrong selections and individual options', 'Order-independent exact-set grading and answer counts', 'Score, edits, rechecks, reset, submit prevention'], limitations: ['Known saved engine executed with a minimal DOM test double; no browser, visual, or semantic validation.'] };
}

export function validateHTMLFile(filename, language, contract = 2) {
  const html = readText(filename);
  return { html: inspectHTML(html, language), quiz: inspectQuiz(html, contract) };
}
