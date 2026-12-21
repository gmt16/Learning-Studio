import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extract, parseInventory, inventoryMarkdown, reconcile, reviewQuestions, fingerprint } from './bank.mjs';
import { selectQuestions, apportion, domainTargets, equivalenceSets } from './select.mjs';
import { engine, renderExam, validateExamHTML, labels } from './render.mjs';
import { renderLesson } from '../../next-lesson/scripts/lesson.mjs';

const exec=promisify(execFile), library=fileURLToPath(new URL('../../../../',import.meta.url)), work=path.join(library,'.work/tests');
export function content(n=1,id='one') {const count=n===1?4:Math.max(n+2,5);return {prompt:`A complete scenario about ${id}. Which action meets the stated requirement?`,options:Array.from({length:count},(_,i)=>`${id}: action ${i+1}`),correct:Array.from({length:n},(_,i)=>String.fromCharCode(65+i)),explanations:Array.from({length:count},(_,i)=>`Action ${i+1} ${i<n?'meets':'does not meet'} the stated ${id} requirement.`)};}
function lessonJSON(id='one'){return {subtitle:'Synthetic test lesson',purpose:'Explain the example.',prerequisites:['Basic terminology.'],objectives:['Select an action.'],version_note:'Synthetic fixture.',sections:[{id:'concept',title:'Concept',html:'<p>A self-contained synthetic lesson.</p>'}],references:[{id:'ref',title:'Synthetic',url:'https://example.com/test',note:'Not consulted; test fixture.'}],questions:[1,1,1,1,1,2,3,4].map((n,i)=>({...content(n,id+i),section:'concept',references:['ref'],scenario:true}))};}
function standaloneBank(count=32){const bank={schema:1,sequence:count,course:'checklist.md',checklistHash:'hash',lessons:[{module:'A'},{module:'B'}],questions:[],exams:[],runs:[]};for(let i=0;i<count;i++){const q=content([1,1,1,1,1,2,3,4][i%8],String(i));bank.questions.push({id:'Q'+i,lesson:'Lesson '+i,source:'A/Lesson.html',lessonId:'L',lessonHash:'h',fingerprint:fingerprint(q),module:i<count/2?'A':'B',active:true,uses:[],history:[],original:q,review:{status:'conforming',domain:i<count/2?'A':'B',language:'en-US',equivalenceGroup:'g'+i,content:q}});}return bank;}
const settings=(count=8)=>({title:'Synthetic exam',count,minutes:30,passingScore:70,language:'en-US',basis:'Synthetic test data',domains:[{id:'A',label:'A',weight:50},{id:'B',label:'B',weight:50}]});
async function fixture(t){
  fs.mkdirSync(work,{recursive:true});const dir=fs.mkdtempSync(path.join(work,'exam-'));
  for(const name of ['next-exam','next-lesson'])fs.cpSync(path.join(library,'.agents/skills',name),path.join(dir,'.agents/skills',name),{recursive:true});
  const nested=path.join(dir,'.agents/skills/next-exam/scripts/workflow.mjs'),mod=await import(pathToFileURL(nested));
  t.after(()=>{const resolved=fs.realpathSync(dir),relative=path.relative(fs.realpathSync(work),resolved);assert(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative));fs.rmSync(resolved,{recursive:true});});
  function course(name='Course',complete=true){const root=path.join(dir,name);fs.mkdirSync(root,{recursive:true});fs.writeFileSync(path.join(root,'checklist.md'),`# ${name}\n\n## A\n- [${complete?'X':' '}] 01.01 - One\n  - Scope: Synthetic.\n## B\n- [X] 02.01 - Two\n`);
    for(const [module,id,title] of [['A','01.01','One'],['B','02.01','Two']]){fs.mkdirSync(path.join(root,module),{recursive:true});fs.writeFileSync(path.join(root,module,`${id} - ${title}.html`),renderLesson({topic:title,module,course:{title:name}},lessonJSON(id), [], 1));}
    const api=mod.createWorkflow(root),write=(file,data)=>{const filename=path.join(root,file);fs.mkdirSync(path.dirname(filename),{recursive:true});fs.writeFileSync(filename,typeof data==='string'?data:JSON.stringify(data));return file;};return {api,root,write};}
  return {dir,course,cli:nested};
}
function prepare(c,chat='chat'){
  const {api}=c,start=api.start(chat),pending=api.pending();
  api.review({checklistHash:pending.checklistHash,questions:pending.questions.map(q=>({id:q.id,lessonHash:q.lessonHash,status:'conforming',reason:'Reviewed synthetic context and keys.',domain:q.module,equivalenceGroup:q.id,language:'en-US',content:q.original,checks:{selfContained:true,keyChecked:true,explanationsChecked:true,scopeChecked:true,duplicatesChecked:true}}))});
  api.configure({checklistHash:pending.checklistHash,settings:settings()});return start.id;
}
function draft(c,id){c.api.plan(id);c.api.render(id);const valid=c.api.validate(id),status=c.api.status(id),report=c.write(`.work/exams/${id}/content-review.md`,'Reviewed synthetic fixture: question content, distribution, shared interface.');c.api.recordReview(id,{htmlHash:valid.sha256,inventoryHash:status.inventoryHash,report,checks:{content:'Synthetic keys checked',distribution:'Requested weights checked',interface:'Shared runtime automated tests'},blockers:[],limitations:['Synthetic content']});}

test('extracts every supported question and per-option explanation, retaining malformed items',()=>{const html=renderLesson({topic:'Test',module:'A',course:{}},lessonJSON(), [], 1);const result=extract(html);assert.equal(result.questions.length,8);assert.equal(result.issues.length,0);assert.deepEqual(result.questions.map(q=>q.original.correct.length),[1,1,1,1,1,2,3,4]);assert(result.questions.every(q=>q.extractionErrors.length===0));const bad=extract(html.replace('id="answer-data"','id="broken"'));assert.equal(bad.questions.length,8);assert(bad.issues.length);assert(bad.questions.every(q=>q.extractionErrors.length));assert(extract('<html>unknown quiz</html>').issues.length);});
test('review flags URLs in conforming option explanations without blocking technical examples', async t => {
  const f = await fixture(t), c = f.course();
  prepare(c);
  const { checklistHash, questions } = c.api.pending();
  const batch = questions.slice(0, 2).map(q => ({
    ...q.review, id:q.id, lessonHash:q.lessonHash, content:structuredClone(q.original), adjustment:'Added a synthetic URL.'
  }));
  batch[0].content.explanations[1] += ' See https://example.test/guide.';
  batch[1].content.prompt += ' Use https://example.test/endpoint.';
  const result = c.api.review({checklistHash, questions:batch});
  assert.equal(result.warnings.length, 1);
  assert(result.warnings[0].includes(batch[0].id + ', option B'));
  assert.equal(c.api.pending().questions[0].review.status, 'conforming');
});

test('inventory is lossless Markdown and refuses foreign formats',()=>{const bank=standaloneBank();assert.deepEqual(parseInventory(inventoryMarkdown(bank)),bank);assert.throws(()=>parseInventory('# Existing inventory\nOther data'),/exactly one/);});
test('reconciliation retains IDs and usage across insertions, reordered items, changes and retirement',()=>{const bank={questions:[],sequence:0},lesson={id:'L',title:'L',path:'A/L.html',module:'A',hash:'h1',extracted:{issues:[],questions:[{locator:'q1',original:content(1,'one'),extractionErrors:[]},{locator:'q2',original:content(1,'two'),extractionErrors:[]}]}};reconcile(bank,[lesson],'c');const [first,second]=bank.questions;first.uses=['exam-001'];first.review={status:'conforming'};lesson.hash='h2';lesson.extracted.questions=[{locator:'q1',original:content(1,'new'),extractionErrors:[]},{locator:'q2',original:content(1,'two'),extractionErrors:[]},{locator:'q3',original:content(1,'one'),extractionErrors:[]}];reconcile(bank,[lesson],'c');assert.equal(bank.questions.find(q=>q.original.prompt.includes('one.')).id,first.id);assert.equal(bank.questions.find(q=>q.original.prompt.includes('two.')).id,second.id);assert.deepEqual(bank.questions.find(q=>q.id===first.id).uses,['exam-001']);assert.equal(bank.questions.find(q=>q.id===first.id).review,undefined);assert.equal(bank.questions.find(q=>q.id===first.id).history.length,1);lesson.extracted.questions=[];reconcile(bank,[lesson],'c');assert(bank.questions.every(q=>!q.active));});
test('review rejects stale evidence, missing explanations and unsupported repairs',()=>{const bank=standaloneBank(8),q=bank.questions[0],r={id:q.id,lessonHash:'wrong',status:'conforming',reason:'Reviewed',domain:'A',equivalenceGroup:'g0',language:'en-US',content:q.original,checks:{selfContained:true,keyChecked:true,explanationsChecked:true,scopeChecked:true,duplicatesChecked:true}};assert.throws(()=>reviewQuestions(bank,{checklistHash:'hash',questions:[r]}),/stale/);r.lessonHash='h';r.content={...q.original,explanations:[]};assert.throws(()=>reviewQuestions(bank,{checklistHash:'hash',questions:[r]}),/Explain every/);r.content={...q.original,prompt:'Changed'};assert.throws(()=>reviewQuestions(bank,{checklistHash:'hash',questions:[r]}),/Explain changes/);});
test('allocation is deterministic with exact domain targets and 5/1/1/1 mix when feasible',()=>{const bank=standaloneBank(32),first=selectQuestions(bank,settings(),'exam-001');assert.deepEqual(first.questionIds,selectQuestions(bank,settings(),'exam-001').questionIds);assert.deepEqual(first.distribution.map(d=>d.actual),[4,4]);assert.deepEqual(first.typeDistribution.actual,[5,1,1,1]);assert.equal(first.reused,0);assert.equal(new Set(first.questionIds).size,8);assert.deepEqual(apportion(10,[5,1,1,1]),[7,1,1,1]);});
test('allocation prefers fresh groups, reuses automatically for coverage and reports deviations/shortage',()=>{const bank=standaloneBank(32);bank.questions.filter(q=>q.module==='A').forEach(q=>q.uses=['exam-001']);bank.exams=[{id:'exam-001'}];let result=selectQuestions(bank,settings(),'exam-002');assert.equal(result.reused,4);assert(result.reuseReason.includes('coverage'));bank.questions.filter(q=>q.module==='A').forEach(q=>q.active=false);result=selectQuestions(bank,settings(),'exam-002');assert.deepEqual(result.distribution.map(d=>d.actual),[0,8]);assert(result.warnings.length);assert.throws(()=>selectQuestions(bank,settings(40),'exam-002'),/Insufficient/);});
test('reuse balances frequency then recency without resetting semantic identity',()=>{const bank=standaloneBank(32);bank.exams=[{id:'old'},{id:'recent'}];bank.questions.forEach((q,i)=>q.uses=i%2?['old','recent']:['old']);const s=settings(8);s.domains=[{id:'A',label:'A',weight:1},{id:'B',label:'B',weight:1}];const result=selectQuestions(bank,s,'next');assert(result.questionIds.some(id=>Number(id.slice(1))%2===0));const q=bank.questions[1];q.review.equivalenceGroup=bank.questions[0].review.equivalenceGroup;q.review.domain='A';q.review.content=structuredClone(bank.questions[0].review.content);assert(equivalenceSets(bank).some(group=>group.length===2));q.equivalenceHistory=[q.review.equivalenceGroup];q.review.equivalenceGroup='renamed';assert(equivalenceSets(bank).some(group=>group.length===2));});
test('ranged weights and rounding respect exact totals and reject impossible integer quotas',()=>{const s={count:40,domains:[{min:20,max:25},{min:15,max:20},{min:20,max:25},{min:15,max:20},{min:10,max:15}]};const n=domainTargets(s);assert.equal(n.reduce((a,b)=>a+b,0),40);n.forEach((v,i)=>assert(v>=Math.ceil(40*s.domains[i].min/100)&&v<=Math.floor(40*s.domains[i].max/100)));assert.throws(()=>domainTargets({count:1,domains:[{min:40,max:60},{min:40,max:60}]}),/No integer/);});
test('HTML safely embeds text, retains palette, requires translation and has no persistence/network runtime',()=>{const selected=selectQuestions(standaloneBank(),settings(),'exam-001'),data={...selected,examId:'exam-001',number:1};data.questions[0].prompt='</script><script>alert(1)</script>';const html=renderExam(data);assert(validateExamHTML(html).status==='passed');assert(html.includes('--blue:#0759a8'));assert(!html.includes('<script>alert(1)</script>'));data.settings.language='pt-BR';assert.throws(()=>renderExam(data),/every UI label/);data.settings.labels={...labels};assert(renderExam(data).includes('lang="pt-BR"'));});
test('runtime exact-set grading covers every subset for one/two/three/four answers',()=>{const context={};vm.runInNewContext(engine,context);for(const n of [1,2,3,4]){const q=content(n),s={settings:{minutes:1,passingScore:70},questions:[q]};for(let mask=0;mask<1<<q.options.length;mask++){const session=new context.NextExamCore.ExamSession(s,()=>0);session.start();const selected=[];for(let j=0;j<q.options.length;j++)if(mask&(1<<j))selected.push(String.fromCharCode(65+j));session.answers[0]=selected;session.finish();const expected=selected.length===n&&selected.every(v=>q.correct.includes(v));assert.equal(session.summary().correct,expected?1:0);}}});
test('runtime has no attempt memory, excludes pause, catches elapsed background time and freezes submission',()=>{const context={};vm.runInNewContext(engine,context);let now=0;const data={settings:{minutes:1,passingScore:100},questions:[content(1)]},session=new context.NextExamCore.ExamSession(data,()=>now);assert.equal(session.summary(),null);session.start();session.choose(0,'A');now=10000;session.pause();now=500000;session.tick();assert.equal(session.elapsed,10000);assert.equal(session.choose(0,'B'),false);session.resume();now+=50001;session.tick();assert.equal(session.phase,'finished');assert.equal(session.summary().elapsed,60000);assert.equal(session.summary().correct,1);assert.equal(session.choose(0,'B'),false);const reopened=new context.NextExamCore.ExamSession(data,()=>now);assert.equal(reopened.phase,'intro');assert.equal(reopened.answers[0].length,0);assert.equal(reopened.elapsed,0);});
test('incomplete/missing courses stop before inventory and bindings, foreign inventories preserved',async t=>{const f=await fixture(t),c=f.course('Incomplete',false);assert.equal(c.api.inspect().status,'blocked');assert.throws(()=>c.api.start('chat'),/incomplete/);assert.throws(()=>c.api.sync(),/incomplete/);assert(!fs.existsSync(path.join(c.root,'inventory.md')));const ready=f.course();fs.unlinkSync(path.join(ready.root,'A/01.01 - One.html'));assert.throws(()=>ready.api.sync(),/missing/);const foreign=f.course('Foreign');foreign.write('inventory.md','# Existing data');assert.throws(()=>foreign.api.sync(),/exactly one/);assert.equal(fs.readFileSync(path.join(foreign.root,'inventory.md'),'utf8'),'# Existing data');});
test('end-to-end publication is idempotent, binds chats, consumes only on success and keeps lessons unchanged',async t=>{const f=await fixture(t),c=f.course(),before=fs.readFileSync(path.join(c.root,'A/01.01 - One.html'),'utf8'),id=prepare(c);assert.equal(c.api.start('chat').id,id);c.api.plan(id);c.api.render(id);assert.throws(()=>c.api.publish(id),/review/);assert(c.api.pending().questions.every(q=>q.uses.length===0));draft(c,id);const published=c.api.publish(id);assert(fs.existsSync(published.htmlPath));assert.equal(c.api.publish(id).stage,'published');let bank=parseInventory(fs.readFileSync(path.join(c.root,'inventory.md'),'utf8'));assert.equal(bank.exams.length,1);assert.equal(bank.questions.filter(q=>q.uses.length).length,8);assert.equal(c.api.start('chat').id,id);const next=c.api.start('chat-two').id;c.api.plan(next);assert.equal(c.api.status(next).reused,0);assert.equal(fs.readFileSync(path.join(c.root,'A/01.01 - One.html'),'utf8'),before);});
test('changed inventories and tampered draft/review evidence block publication',async t=>{const f=await fixture(t),c=f.course(),id=prepare(c);draft(c,id);c.api.configure({checklistHash:c.api.inspect().checklistHash,settings:settings()});assert.throws(()=>c.api.publish(id),/Inventory changed/);draft(c,id);c.write(`.work/exams/${id}/content-review.md`,'Changed after review');assert.throws(()=>c.api.publish(id),/current content review/);draft(c,id);c.write(`.work/exams/${id}/r1/draft.html`,'tampered');assert.throws(()=>c.api.publish(id),/differs/);});
test('published corrections preserve original exam files, identities, order, settings and usage count',async t=>{const f=await fixture(t),c=f.course(),id=prepare(c);draft(c,id);const first=c.api.publish(id),old=fs.readFileSync(first.htmlPath,'utf8'),ids=first.questionIds;c.api.revise(id,'corrections');assert.equal(c.api.start('corrections').id,id);assert.equal(c.api.start('chat').revision,2);draft(c,id);const corrected=c.api.publish(id);assert.equal(corrected.revision,2);assert.deepEqual(corrected.questionIds,ids);assert.notEqual(corrected.htmlPath,first.htmlPath);assert.equal(fs.readFileSync(first.htmlPath,'utf8'),old);const bank=parseInventory(fs.readFileSync(path.join(c.root,'inventory.md'),'utf8'));assert(bank.questions.every(q=>q.uses.length<=1));assert.equal(bank.exams.length,2);});
test('publication journal recovers after artifact creation without double usage',async t=>{const f=await fixture(t),c=f.course(),id=prepare(c);draft(c,id);const original=fs.linkSync;let injected=false;fs.linkSync=(from,to)=>{if(String(to).endsWith('.json')&&!injected){injected=true;throw new Error('injected interrupted publication');}return original(from,to);};try{assert.throws(()=>c.api.publish(id),/injected/);}finally{fs.linkSync=original;}assert(fs.existsSync(path.join(c.root,'.work/exams/publication.json')));assert.equal(c.api.status(id).stage,'published');assert.equal(c.api.publish(id).stage,'published');const bank=parseInventory(fs.readFileSync(path.join(c.root,'inventory.md'),'utf8'));assert.equal(bank.exams.length,1);assert(bank.questions.every(q=>q.uses.length<=1));});
test('selecting an exam in another chat preserves the draft, inventory and prior selections',async t=>{
  const f=await fixture(t), c=f.course(), id=prepare(c);
  draft(c,id);
  const before=c.api.status(id), inventory=()=>fs.readFileSync(path.join(c.root,'inventory.md'),'utf8');
  const saved=inventory();
  const start=async (...args)=>JSON.parse((await exec(process.execPath,[f.cli,c.root,'start',...args])).stdout);
  assert.equal((await start('other',id)).stage,'rendered');
  assert.equal(c.api.start('other').id,id);
  assert.deepEqual(c.api.status(id),before);
  assert.throws(()=>c.api.start('other','exam-999'),/missing/);
  assert.equal(inventory(),saved);
  assert.equal(c.api.publish(id).stage,'published');
  const next=(await start('chat','--next')).id;
  assert.equal(next,'exam-002');
  assert.equal(c.api.start('chat').id,next);
  assert.equal(c.api.start('other').id,id);
  const otherCourse=f.course('Other');
  assert.equal(otherCourse.api.start('chat').id,'exam-001');
  assert.equal(c.api.start('chat',next).id,next);
  assert.equal(c.api.revise(id,'chat').revision,2);
  assert.equal(c.api.start('chat').id,id);
  assert.deepEqual(parseInventory(inventory()).runs.map(r=>r.id),[id,next]);
});

test('concurrent chat reservations remain distinct',async t=>{const f=await fixture(t),c=f.course();c.api.sync();const out=await Promise.all(['a','b','c'].map(chat=>exec(process.execPath,[f.cli,c.root,'start',chat])));const ids=out.map(v=>JSON.parse(v.stdout).id);assert.equal(new Set(ids).size,3);});
test('parallel plans are invalidated by publication and replanning uses fresh questions',async t=>{const f=await fixture(t),c=f.course(),a=prepare(c,'a'),b=c.api.start('b').id;draft(c,a);draft(c,b);c.api.publish(a);assert.throws(()=>c.api.publish(b),/Inventory changed/);draft(c,b);assert.equal(c.api.status(b).reused,0);c.api.publish(b);const bank=parseInventory(fs.readFileSync(path.join(c.root,'inventory.md'),'utf8'));assert.equal(bank.exams.length,2);assert.equal(bank.questions.filter(q=>q.uses.length===1).length,16);});
test('nonconforming items stay inventoried but cannot be selected; source paths remain immutable',async t=>{const f=await fixture(t),c=f.course(),id=prepare(c),pending=c.api.pending(),q=pending.questions[0];c.api.review({checklistHash:pending.checklistHash,questions:[{id:q.id,lessonHash:q.lessonHash,status:'nonconforming',reason:'The lesson cannot resolve this ambiguous key.',domain:q.module,equivalenceGroup:q.id,language:'en-US',source:'https://example.com/not-a-lesson'}]});const after=c.api.pending().questions.find(item=>item.id===q.id);assert.equal(after.source,q.source);assert.equal(after.review.status,'nonconforming');c.api.plan(id);assert(!c.api.status(id).questionIds.includes(q.id));});
test('unchanged synchronization preserves a reviewed draft and an explicitly translated UI must retain placeholders',async t=>{const f=await fixture(t),c=f.course(),id=prepare(c);draft(c,id);const before=c.api.status(id).inventoryHash;c.api.sync();assert.equal(c.api.status(id).inventoryHash,before);assert.equal(c.api.validate(id).status,'passed');const selected=selectQuestions(standaloneBank(),settings(),'exam-001');selected.settings.language='pt-BR';selected.settings.labels={...labels,progress:'Sem placeholders'};assert.throws(()=>renderExam({...selected,examId:'exam-001',number:1}),/placeholders/);});
test('source changes invalidate question reviews; checklist changes invalidate saved settings',async t=>{const f=await fixture(t),c=f.course(),id=prepare(c);c.api.plan(id);fs.appendFileSync(path.join(c.root,'A/01.01 - One.html'),'\n');assert.throws(()=>c.api.render(id),/Lessons changed/);c.api.sync();assert.equal(c.api.pending('01.01').questions.filter(q=>!q.review).length,8);fs.appendFileSync(path.join(c.root,'checklist.md'),'\n');c.api.sync();assert.equal(c.api.inspect().settings,null);});

test('a five-item lesson imports into the exam and wide answer keys survive selection and review', () => {
  const source = lessonJSON();
  source.questions = [1, 1, 2, 3, 4].map((count, i) => {
    const q = { ...content(count, String(i)), section:'concept', references:['ref'], scenario:i > 0,
      difficulty:['Easy', 'Hard', 'Medium', 'Hard', 'Medium'][i] };
    const size = i === 1 ? 27 : Math.max(4, count + 2);
    q.options = Array.from({length:size}, (_, j) => 'Action ' + j);
    q.explanations = q.options.map(option => option + ' has this documented effect.');
    if (i === 1) { q.correct = ['AA']; q.exhibit = 'Node  Status\n  01  Ready'; }
    return q;
  });
  const lesson = renderLesson({topic:'Status',module:'A'}, source);
  const items = extract(lesson).questions;
  assert.equal(items.length, 5);
  assert.deepEqual(items[0].tags,{difficulty:'Easy',scenario:false});
  assert.deepEqual(items[1].tags,{difficulty:'Hard',scenario:true});
  assert(items.every(q => !q.extractionErrors.length));
  const questions = items.map((item, i) => ({...item.original,id:'q'+i,domain:'A',source:'A/Status.html',lesson:'Status'}));
  const data = {number:1, examId:'exam-001', settings:settings(5), questions};
  assert.equal(validateExamHTML(renderExam(data)).questions, 5);
  assert.equal(questions[1].prompt, source.questions[1].prompt + '\n\n' + source.questions[1].exhibit);
  const context = {};
  vm.runInNewContext(engine, context);
  const session = new context.NextExamCore.ExamSession(data);
  session.start();
  assert.equal(context.NextExamCore.optionLetter(26), 'AA');
  assert.equal(session.choose(1, 'AB'), false);
  assert.equal(session.choose(1, 'AA'), true);
  session.finish();
  assert.equal(session.summary().correct, 1);
});

test('course rotation follows publications and preserves quotas and revision identity',()=>{
  const bank=standaloneBank(16), s=settings(8);
  const forms=[[0,1,5,6,8,9,13,14],[2,3,4,7,10,11,12,15]].map(list=>list.map(i=>'Q'+i));
  s.rotation={forms,answerCounts:[4,2,2,0]};
  const first=selectQuestions(bank,s,'exam-001');
  assert.deepEqual(new Set(first.questionIds),new Set(forms[0]));
  assert.deepEqual(first.typeDistribution.actual,s.rotation.answerCounts);
  bank.exams.push({id:'exam-001',revision:1},{id:'exam-001',revision:2});
  assert.deepEqual(selectQuestions(bank,s,'exam-001',first.questionIds).questionIds,first.questionIds);
  assert.throws(()=>selectQuestions(bank,s,'exam-002'),/quotas/);
  s.rotation.forms=[[0,1,5,6,8,9,12,15],[2,3,4,7,10,11,13,14]].map(list=>list.map(i=>'Q'+i));
  s.rotation.answerCounts=[5,1,1,1];
  assert.deepEqual(new Set(selectQuestions(bank,s,'exam-002').questionIds),new Set(s.rotation.forms[1]));
  bank.exams.push({id:'exam-002'});
  assert.deepEqual(new Set(selectQuestions(bank,s,'exam-003').questionIds),new Set(s.rotation.forms[0]));
  bank.questions[0].review.status='nonconforming';
  assert.throws(()=>selectQuestions(bank,s,'exam-003'),/Insufficient/);
});

import { defaults, planSeries, supply } from './series.mjs';

function request(api, settings) {
  const {token,checklistHash}=api.alignment();
  return {token,checklistHash,settings};
}
function reviewAll(api) {
  const {questions,checklistHash}=api.pending();
  api.review({checklistHash,questions:questions.map(q=>({
    id:q.id,lessonHash:q.lessonHash,status:'conforming',domain:q.module,language:'en-US',
    content:q.original,reason:'Checked fixture',equivalenceGroup:q.id,
    checks:{selfContained:true,keyChecked:true,explanationsChecked:true,scopeChecked:true,duplicatesChecked:true}
  }))});
}

test('preview, interrupted interview, optimistic writes, simulation and a second chat',async t=>{
  const f=await fixture(t), c=f.course(), {api}=c;
  assert.equal(api.preview().inventory.pending,16);
  assert(!fs.existsSync(path.join(c.root,'inventory.md')));
  api.sync();
  assert.equal(api.alignment().pending.length,5);
  const initial=request(api,{...settings(),policy:{goal:'course',series:2}});
  const saved=api.align(initial);
  assert.equal(saved.status,'draft');
  assert.equal(saved.pending.length,3);
  assert.throws(()=>api.align(initial),/changed/);
  const resumed=(await import(pathToFileURL(f.cli))).createWorkflow(c.root);
  assert.equal(resumed.alignment().token,saved.token);
  assert.throws(()=>resumed.confirm(request(api)),/Pending decisions/);
  reviewAll(api);
  api.align(request(api,{policy:{...defaults,series:2,reuse:'ask',relax:[]}}));
  const input=request(api);
  const report=api.simulate(input);
  assert.equal(report.minCorrect,6);
  assert.deepEqual(report.summaries.map(s=>s.reused),[0,0]);
  assert.equal(api.alignment().token,input.token);
  assert.equal(api.confirm(input).revision,1);
  assert.equal(api.alignment().pending.length,0);
  assert.equal(api.alignment().inventory.fresh,16);
  assert.throws(()=>api.confirm(input),/changed/);
  const first=api.start('first').id;
  draft(c,first);
  const before=api.publish(first);
  const next=resumed.start('next').id;
  const ids=resumed.plan(next).questionIds;
  assert.equal(new Set([...before.questionIds,...ids]).size,16);
  const html=fs.readFileSync(before.htmlPath,'utf8');
  assert(!html.includes('"policy"')&&!html.includes('"forms"'));
  assert(!ids.some(id=>html.includes('"'+id+'"')));
  const manifest=api.io.readJSON(before.manifestPath);
  assert.equal(manifest.snapshot.alignment.revision,1);
  assert.equal(api.alignment().nextInSeries,2);
  fs.unlinkSync(path.join(c.root,'.work/exams/alignment.json'));
  assert.equal(api.alignment().legacySource,'manifest');
  api.migrate(request(api));
  assert.equal(resumed.plan(next).reused,0);
});

test('invalid profiles are preserved, overrides are local and checklist changes retain choices',async t=>{
  const c=(await fixture(t)).course(), {api}=c, id=prepare(c);
  api.plan(id,request(api,{minutes:65}));
  assert.equal(api.io.readJSON('.work/exams/'+id+'/state.json').snapshot.settings.minutes,65);
  assert.equal(api.alignment().settings.minutes,30);
  api.plan(id);
  api.confirm(request(api,{minutes:40}));
  assert.throws(()=>api.render(id),/alignment changed/);
  fs.appendFileSync(path.join(c.root,'checklist.md'),'\n');
  api.sync();
  assert.equal(api.alignment().status,'checklist-changed');
  assert.equal(api.alignment().settings.minutes,40);
  assert.throws(()=>api.plan(id),/Checklist changed/);
  api.confirm(request(api));
  assert.equal(api.plan(id).stage,'planned');
  c.write('.work/exams/alignment.json','invalid');
  assert.throws(()=>api.alignment(),/preserved/);
  assert.equal(api.io.readText('.work/exams/alignment.json'),'invalid');
});

test('legacy rotation migrates the unused tail without resetting published history',async t=>{
  const c=(await fixture(t)).course(), {api}=c, id=prepare(c);
  draft(c,id);api.publish(id);
  const bank=parseInventory(api.io.readText('inventory.md'));
  const forms=[bank.exams[0].questionIds,bank.questions.filter(q=>!q.uses.length).map(q=>q.id)];
  bank.settings={...settings(),rotation:{forms,answerCounts:[5,1,1,1]}};
  c.write('inventory.md',inventoryMarkdown(bank));
  fs.unlinkSync(path.join(c.root,'.work/exams/alignment.json'));
  assert.equal(api.alignment().legacyForms,2);
  api.migrate(request(api));
  const next=api.start('another').id;
  assert.deepEqual(new Set(api.plan(next).questionIds),new Set(forms[1]));
  c.write('.work/exams/plan.json','bad cache');
  assert.equal(api.plan(next).reused,0);
  assert.equal(api.validate(id).status,'passed');
  assert.equal(api.alignment().published,1);
});

test('classifications retain unknown values and require a reason for manual overrides',()=>{
  const bank=standaloneBank(8);
  assert.equal(supply(bank).eligibleBy.difficulty.unknown,8);
  const q=bank.questions[0];
  const r={...q.review,id:q.id,lessonHash:'h',reason:'Verified',classification:{difficulty:'Hard',scenario:false},
    checks:{selfContained:true,keyChecked:true,explanationsChecked:true,scopeChecked:true,duplicatesChecked:true}};
  const input={checklistHash:'hash',questions:[r]};
  assert.throws(()=>reviewQuestions(bank,input),/classification/);
  r.classification.reason='Direct recall in fixture';
  reviewQuestions(bank,input);
  assert.equal(supply(bank).eligibleBy.scenarios.false,1);
  assert.equal(supply(bank).eligibleBy.difficulty.Hard,1);
  assert.throws(()=>planSeries(bank,{...settings(),policy:{...defaults,difficulty:'bank'}}),/Unknown/);
});

test('joint selection covers lessons, rotates remainders and honors all three mixes',()=>{
  const b=standaloneBank(24);
  b.lessons=[];
  for(const [i,q] of b.questions.entries()){
    q.lessonId=q.module+(i%3);
    if(!b.lessons.some(l=>l.id===q.lessonId))b.lessons.push({id:q.lessonId,module:q.module});
    q.tags={difficulty:['Easy','Medium','Hard'][i%3],scenario:i%2===0};
  }
  const s={...settings(8),policy:{...defaults,series:3,lessons:'balanced',answers:'bank',
    scenarios:{weights:[1,1]},difficulty:'any',relax:[],reuse:'ask'}};
  const result=planSeries(b,s);
  assert.equal(new Set(result.forms.flat()).size,24);
  assert.deepEqual(result.forms,planSeries(b,s).forms);
  for(const report of result.summaries){
    assert.deepEqual(Object.values(report.lessons).sort(),[1,1,1,1,2,2]);
    assert.deepEqual(report.actual.scenarios,[4,4]);
    assert.deepEqual(report.actual.answers,[5,1,1,1]);
  }
  assert.throws(()=>planSeries(b,s,{limit:0}),/Feasibility is unknown/);
  s.policy.difficulty={counts:[2,3,3]};
  s.policy.series=1;
  assert.deepEqual(planSeries(b,s).summaries[0].actual.difficulty,[2,3,3]);
});

test('eleven modules and five ranged exam domains remain independent',()=>{
  const b=standaloneBank(80);
  const s={...settings(40),policy:{...defaults,series:2,answers:'any',lessons:'all',reuse:'ask'},
    domains:[[20,25],[15,20],[20,25],[15,20],[10,15]].map(([min,max],i)=>({id:'D'+i,label:'Domain '+i,min,max}))};
  b.lessons=Array.from({length:11},(_,i)=>({id:'L'+i,module:'M'+i}));
  const targets=domainTargets(s);
  const domains=targets.flatMap((n,i)=>Array(n*2).fill('D'+i));
  b.questions.forEach((q,i)=>{q.module='M'+i%11;q.lessonId='L'+i%11;q.review.domain=domains[i];});
  const result=planSeries(b,s);
  assert.equal(new Set(result.forms.flat()).size,80);
  assert(result.summaries.every(report=>Object.keys(report.lessons).length===11));
});

test('reuse lower bounds respect local supply and ordered flexible rules',()=>{
  const b=standaloneBank(16);
  const s={...settings(),policy:{...defaults,answers:{counts:[8,0,0,0]},relax:['answers']}};
  b.questions.filter(q=>q.module==='A').forEach(q=>q.uses=['old']);
  b.questions.filter(q=>q.module==='B'&&q.review.content.correct.length===1).forEach(q=>q.uses=['old']);
  assert.equal(planSeries(b,s).summaries[0].reused,8);
  s.policy.reuse='fresh';
  const fresh=planSeries(b,s);
  assert.equal(fresh.summaries[0].reused,5);
  assert.deepEqual(fresh.relaxed,['answers']);
  s.policy.reuse='ask';
  assert.throws(()=>planSeries(b,s),/No feasible/);
});


test('equivalent variants can cover different lessons but never appear together',()=>{
  const b=standaloneBank(16);
  b.lessons=[{id:'L',module:'A'},{id:'rare',module:'A'}];
  const alternative=b.questions[1];
  alternative.lessonId='rare';
  alternative.review.equivalenceGroup=b.questions[0].review.equivalenceGroup;
  const s={...settings(),policy:{...defaults,answers:'any',lessons:'all',relax:[]}};
  const ids=planSeries(b,s).forms[0];
  assert(ids.includes(alternative.id));
  assert(!ids.includes(b.questions[0].id));
});

test('a finished series asks only when configured and never counts a revision as a new form',async t=>{
  const c=(await fixture(t)).course(), {api}=c,id=prepare(c);
  api.confirm(request(api,{policy:{continuation:'ask'}}));
  draft(c,id);api.publish(id);
  api.revise(id,'chat');draft(c,id);const revised=api.publish(id);
  assert.match(fs.readFileSync(revised.htmlPath,'utf8'),/"revision":2/);
  const next=api.start('after-series').id;
  assert.equal(api.alignment().published,1);
  assert.throws(()=>api.plan(next),/Series finished/);
  api.confirm(request(api,{policy:{continuation:'replan'}}));
  assert.equal(api.plan(next).reused,0);
});

test('cached series resumes the remaining forms and replans if an item is rejected',async t=>{
  const c=(await fixture(t)).course(), {api}=c,id=prepare(c);
  api.confirm(request(api,{count:4,policy:{series:3,answers:'any',lessons:'all'}}));
  const saved=api.io.readJSON('.work/exams/plan.json');
  draft(c,id);api.publish(id);
  const next=api.start('after-first').id;
  const pending=api.pending();
  assert.deepEqual(new Set(api.plan(next).questionIds),new Set(saved.forms[1]));
  assert.equal(api.simulate(request(api)).summaries.length,2);
  const q=pending.questions.find(q=>q.id===saved.forms[1][0]);
  api.review({checklistHash:pending.checklistHash,questions:[{...q.review,id:q.id,
    lessonHash:q.lessonHash,status:'nonconforming',reason:'Obsolete example'}]});
  const replacement=api.plan(next);
  assert(!replacement.questionIds.includes(q.id));
  assert.equal(replacement.reused,0);
});
