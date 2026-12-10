import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { mergeEntries, createLinker, glossaryMarkdown, readGlossary } from './glossary.mjs';
import { renderLesson, english } from './lesson.mjs';
import { inspectQuiz } from './validate.mjs';
import { inspectLessonQuality, inspectCustomCoverage } from './lesson-quality.mjs';
import { extract } from '../../next-exam/scripts/bank.mjs';

const term = (id, name, definition, fields = {}) => ({
  id, term:name, definition, source:'https://example.test/reference', ...fields
});
const entries = mergeEntries([], [
  term('queue','queue','A collection read in arrival order.',{aliases:['queues']}),
  term('buffer','buffer','Temporary storage used by a queue.'),
  term('ring-buffer','ring buffer','A buffer whose last position leads to its first.'),
  term('unused','unused concept','A concept from an earlier lesson.')
]);
function specimen() {
  return {
    subtitle:'Trace a queue.', purpose:'Predict which item will leave a queue first.',
    prerequisites:['Read a sequence from left to right.'], objectives:['Predict the next item removed from a queue.'],
    version_note:'A synthetic teaching example.', glossary:[],
    sections:[{id:'trace',title:'Trace the queue',html:'<p>A ring buffer stores items. Observe a queue, then compare two queues.</p><pre><code>A &rarr; B refers to multiple queues.</code></pre><svg><text>queue</text></svg>'}],
    references:[{id:'source',title:'A queue example',url:'https://example.test/reference',note:'Queue behavior.'}],
    questions:[1,2,3,4,1].map((n,i)=>{
      const count=n===1?4:Math.max(5,n+2);
      return {prompt:'Which queue fits case '+i+'?',options:Array.from({length:count},(_,j)=>'Select queue '+j),
        correct:Array.from({length:n},(_,j)=>String.fromCharCode(65+j)),
        explanations:Array.from({length:count},(_,j)=>'The queue in case '+j+' has that order.'),
        section:'trace',references:['source'],difficulty:['Easy','Medium','Hard','Medium','Hard'][i],scenario:true};
    })
  };
}
const selection={topic:'Queue order',module:'Data structures',course:{title:'Algorithms'}};
test('central glossary round trip preserves previous senses, extends aliases and rejects conflicting edits',()=>{
  const markdown=glossaryMarkdown(entries);
  const io={local:()=>new URL(import.meta.url),readText:()=>markdown};
  assert.deepEqual(readGlossary(io),entries);
  const updated=mergeEntries(entries,[{...entries.find(e=>e.id==='queue'),aliases:['FIFO queue']}]);
  assert.deepEqual(updated.find(e=>e.id==='queue').aliases,['queues','FIFO queue']);
  assert.throws(()=>mergeEntries(entries,[term('queue','queue','A different definition.')]),/Conflicting central/);
  assert.throws(()=>mergeEntries(entries,[term('queue-two','queue','Something else.')]),/Duplicate glossary/);
  assert.throws(()=>readGlossary({...io,readText:()=>markdown+'\nforeign text\n'}),/Unrecognized/);
});
test('longest compounds, separate senses, ordinary uses and case-sensitive abbreviations',()=>{
  const senses=mergeEntries(entries,[term('port-network','port','Network endpoint.',{scope:'Networking'}),term('port-hardware','port','A connector.',{scope:'Hardware'}),term('it','IT','Information technology.',{caseSensitive:true})]);
  const linker=createLinker(senses,'en-US');
  assert.throws(()=>linker.fragment('port'),/Ambiguous/);
  const html=linker.fragment('[[port-hardware|port]], [[ordinary|port]], IT, it and Ring Buffer. A &rarr; B &amp;rarr; &#xA0; queue');
  assert.equal((html.match(/class="term-link"/g)??[]).length,4);
  assert.match(html,/href="#term-ring-buffer">Ring Buffer/);
  assert.match(html,/A &rarr; B &amp;rarr;/);
  assert.throws(()=>linker.fragment('[[missing|word]]'),/Unknown glossary/);
});
test('saved definitions, dynamic feedback, exam extraction and numbering agree',()=>{
  const source=specimen(), html=renderLesson(selection,source,entries);
  assert.deepEqual(inspectLessonQuality(html,entries),['buffer','queue','ring-buffer']);
  assert(!html.includes('term-unused'));
  inspectCustomCoverage(html, entries, 'en-US');
  const missingLink=html.replace(/<a class="term-link"[^>]*>queue<\/a>/i,'queue');
  assert.throws(()=>inspectCustomCoverage(missingLink, entries, 'en-US'),/missing or extra/);
  assert.match(html,/id="glossary"><h2>4\. Technical Glossary/);
  const extracted=extract(html);
  assert.deepEqual(extracted.issues,[]);
  extracted.questions.forEach((question,i)=>{
    const original=source.questions[i];
    for(const key of ['prompt','options','correct','explanations']) assert.deepEqual(question.original[key],original[key]);
  });
  assert.throws(()=>inspectLessonQuality(html.replace('A collection read in arrival order.','Unreviewed definition.'),entries),/differs/);
  assert.throws(()=>inspectLessonQuality(html.replace('id="term-queue"','id="wrong"'),entries));
  assert.throws(()=>inspectLessonQuality(html.replace('occ-queue-2"','occ-queue-1"'),entries));
  assert.match(html,/<\/label><a class="term-link"/);
});
test('each definition links to its page title and glossary-only pages stay out of lesson references', () => {
  const source = specimen();
  const url = 'https://example.test/buffers';
  const withBufferSource = entries.map(item => item.id === 'buffer' ? { ...item, source: url } : item);
  assert.throws(() => renderLesson(selection, source, withBufferSource), /glossary source page title/);
  source.glossarySourceTitles = { [url]: 'Buffers & storage' };
  const html = renderLesson(selection, source, withBufferSource);
  inspectLessonQuality(html, withBufferSource);
  assert.ok(html.includes('<br><small class="definition-source"><a href="' + url + '">Buffers &amp; storage</a></small>'));
  const references = html.split('<section id="references">')[1].split('</section>')[0];
  assert.ok(references.includes('Lesson references') && !references.includes(url));
  const legacy = renderLesson(selection, source, withBufferSource, 2, 1);
  inspectLessonQuality(legacy, withBufferSource, 'en-US', 1);
});

test('numbered citations identify the listed URL in teaching text and revealed feedback', () => {
  const source = specimen();
  source.sections[0].html += '<p>Source <a href="https://example.test/reference">[1]</a>.</p>';
  const html = renderLesson(selection, source, entries);
  inspectLessonQuality(html, entries);
  const citation = '<a href="https://example.test/reference">[1]</a>';
  for (const changed of [citation.replace('[1]', '[9]'), citation.replace('/reference', '/other'), '<A HREF = "https://example.test/other">[1]</A>']) {
    assert.throws(() => inspectLessonQuality(html.replace(citation, changed), entries), /Citation/);
  }
  const feedback = html.replace(/(<script id="answer-data" type="application\/json">)([\s\S]*?)(<\/script>)/,
    (_, open, json, close) => {
      const answers = JSON.parse(json);
      answers[0].explanation = answers[0].explanation.replace(citation, citation.replace('[1]', '[2]'));
      return open + JSON.stringify(answers).replace(/</g, '\\u003c') + close;
    });
  assert.throws(() => inspectLessonQuality(feedback, entries), /Citation/);
  const custom = feedback.replace('id="answer-data"', "id = 'answer-data'");
  assert.throws(() => inspectLessonQuality(custom, entries), /Citation/);
});

test('explicit language overrides require complete UI labels and retain placeholders',()=>{
  const source={...specimen(),language:'pt-BR',labels:{...english,two:'Escolha duas.',correct:'Correta',check:'Conferir',score:'{total} de {count}, {answered} respondidas ({percent}%)'}};
  const html=renderLesson(selection,source,[]);
  assert.match(html,/<html lang="pt-BR">/); assert.match(html,/>Conferir<\/button>/);
  assert.equal(inspectQuiz(html).status,'passed');
  assert(html.includes('(Choose two.)') && !html.includes('>Escolha duas.</p>'));
  assert(html.includes('lang="en-US" data-difficulty') && html.includes('A — Correct:'));
  assert.throws(()=>renderLesson(selection,{...source,labels:{}}),/translated UI/);
});

// Maintenance only. CDP drives keyboard events in an isolated file:// document without network access.
const browser=process.env.NEXT_LESSON_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
test('isolated browser returns keyboard focus to repeated and revealed occurrences and preserves quiz state',
  {skip:process.env.NEXT_LESSON_BROWSER_TEST!=='1' || !fs.existsSync(browser),timeout:60000},async t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'next-lesson-browser-'));
  const file=path.join(folder,'lesson.html'), profile=path.join(folder,'profile');
  fs.writeFileSync(file,renderLesson(selection,specimen(),entries));
  const child=spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--remote-debugging-port=0','about:blank'],{windowsHide:true,stdio:'ignore'});
  let ws,launchError;
  child.on('error',error=>{launchError=error;});
  t.after(async()=>{
    ws?.close(); child.kill();
    for(let i=0;i<40&&child.exitCode===null;i++) await delay(100);
    const resolved=fs.realpathSync(folder);
    assert.equal(path.dirname(resolved),fs.realpathSync(os.tmpdir()));
    fs.rmSync(resolved,{recursive:true,force:true,maxRetries:20,retryDelay:100});
  });
  const portFile=path.join(profile,'DevToolsActivePort');
  for(let i=0;i<120&&!fs.existsSync(portFile);i++){if(launchError)throw launchError;await delay(100);}
  const port=fs.readFileSync(portFile,'utf8').split('\n')[0];
  const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(tabs.find(tab=>tab.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  const requests=new Map();let sequence=0;
  ws.addEventListener('message',event=>{
    const msg=JSON.parse(event.data), pending=requests.get(msg.id);
    if(pending){requests.delete(msg.id);msg.error?pending.reject(new Error(msg.error.message)):pending.resolve(msg.result);}
  });
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++sequence;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));
  });
  const evaluate=async expression=>{
    const result=await send('Runtime.evaluate',{expression,returnByValue:true});
    assert(!result.exceptionDetails,JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const enter=async()=>{
    for(const type of ['rawKeyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  };
  await send('Network.enable');
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await send('Page.navigate',{url:pathToFileURL(file).href});
  for(let i=0;i<100 && !(await evaluate('!!document.getElementById("check")'));i++)await delay(50);
  const checkReturn=async selector=>{
    const id=await evaluate('(()=>{const a=document.querySelector('+JSON.stringify(selector)+');a.focus();return a.id})()');
    await enter();
    assert.equal(await evaluate('document.activeElement.id'),'term-queue');
    await evaluate('document.getElementById("glossary-return").focus()');await enter();
    assert.equal(await evaluate('document.activeElement.id'),id);
  };
  const codeArrow = '#trace pre + a.term-link';
  const coords = await evaluate('(()=>{const a=document.querySelector('+JSON.stringify(codeArrow)+');a.scrollIntoView({behavior:"instant",block:"center"});const r=a.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
  const tooltipText = () => evaluate('(()=>{const tip=document.getElementById("term-tooltip");return tip.getBoundingClientRect().width ? tip.textContent : null})()');
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...coords});
  assert.equal(await tooltipText(),'queue');
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
  assert.equal(await tooltipText(),null);
  await evaluate('document.querySelector('+JSON.stringify(codeArrow)+').focus()');
  assert.equal(await tooltipText(),'queue');
  await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  assert.equal(await tooltipText(),null);
  assert.equal(await evaluate('document.activeElement.matches('+JSON.stringify(codeArrow)+')'),true);
  await checkReturn('#trace p a[href="#term-queue"]:last-child');
  await checkReturn('fieldset label + a[href="#term-queue"]');
  assert.equal(await evaluate('document.querySelectorAll("input:checked").length'),0);
  await evaluate('document.querySelector("input").click();document.getElementById("check").click()');
  const score=await evaluate('document.getElementById("score").textContent');
  await checkReturn('.feedback a[href="#term-queue"]');
  assert.equal(await evaluate('document.querySelectorAll("input:checked").length'),1);
  assert.equal(await evaluate('document.getElementById("score").textContent'),score);
});

test('accepts the five-item matrix, preserves exhibit spacing and rejects invalid author input', () => {
  const source = specimen();
  const [single, two] = source.questions;
  single.options.push('Another queue');
  single.explanations.push('Its order differs.');
  two.options.pop();
  two.explanations.pop();
  two.exhibit = 'queue   observed\n  A       <empty>\n  B       &ready';
  source.questions.reverse();
  const html = renderLesson(selection, source, entries);
  assert.equal(inspectQuiz(html).questions, 5);
  const imported = extract(html);
  for (const [i, item] of imported.questions.entries()) {
    const q = source.questions[i];
    assert.deepEqual(item.extractionErrors, []);
    assert.deepEqual(item.original, {
      prompt:q.prompt + (q.exhibit ? '\n\n' + q.exhibit : ''), correct:q.correct, options:q.options, explanations:q.explanations
    });
  }
  const invalid = [
    q => q.pop(), q => q.push(q[0]), q => { q[0].correct = ['A','B']; },
    q => { delete q[0].difficulty; }, q => { q[0].difficulty = 'Medium'; },
    q => { q[2].correct[1] = q[2].correct[0]; }, q => { q[1].correct[0] = 'Z'; },
    q => { q[1].options.pop(); q[1].explanations.pop(); }, q => { q[0].explanations.pop(); },
    q => { q[0].options[2] = q[0].options[1]; }, q => { q[0].options[1] = 'None of the above'; },
    q => { q[0].references = ['missing']; }, q => { q[0].section = 'missing'; },
    q => { q.forEach(item => { item.scenario = false; }); }
  ];
  for (const change of invalid) {
    const copy = structuredClone(source);
    change(copy.questions);
    assert.throws(() => renderLesson(selection, copy, entries));
  }
});

test('applies structural checks to a saved quiz even with an unrecognized engine', () => {
  const html = renderLesson(selection, specimen(), entries).replace("function grade(", "/* custom */ function grade(");
  assert.equal(inspectQuiz(html).status, 'manual_review_required');
  for (const [before, after] of [
    ['data-difficulty="Hard"', 'data-difficulty="Medium"'],
    ['(Choose two.)', '(Choose three.)'], ['type="radio"', 'type="checkbox"'],
    ['aria-live="polite" hidden', 'aria-live="polite"'], ['A — Correct:', 'B — Correct:'],
    ['data-required="4"', 'data-required="3"'], ['name="q2"', 'name="q1"']
  ]) assert.throws(() => inspectQuiz(html.replace(before, after)), undefined, before);
});
