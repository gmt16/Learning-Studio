import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderExam } from '../../next-exam/scripts/render.mjs';
import { inspectBridge } from '../../next-exam/scripts/index-bridge.mjs';

test('publication preserves exam bytes, IDs and repeatability and rejects incomplete input', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'next-index-test-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  for (const name of ['next-index','next-exam','next-lesson']) {
    const source = fileURLToPath(new URL('../../' + name + '/',import.meta.url));
    fs.cpSync(source,path.join(root,'.agents/skills',name),{recursive:true});
  }
  const course = path.join(root,'Demo'), exams = path.join(course,'Exams');
  fs.mkdirSync(exams,{recursive:true}); fs.mkdirSync(path.join(course,'Module'));
  const checklist = path.join(course,'checklist.md');
  const text = '# Demo\n## Module\n- [X] A - Intro\n';
  fs.writeFileSync(checklist,text);
  const lesson = '<!doctype html><html><title>Intro</title></html>';
  fs.writeFileSync(path.join(course,'Module/A - Intro.html'),lesson);
  const q = {id:'q1',prompt:'Which option satisfies the stated requirement?',options:['One','Two','Three','Four'],
    correct:['B'],explanations:['One misses it.','Two satisfies it.','Three misses it.','Four misses it.'],source:'Module/A - Intro.html',domain:'a'};
  const exam = renderExam({examId:'exam-001',number:1,revision:1,settings:{language:'en-US',count:1,title:'Exam',minutes:1,passingScore:60,domains:[{id:'a',label:'A'}]},questions:[q]});
  const file = path.join(exams,'exam.html'); fs.writeFileSync(file,exam);
  const run = command => execFileSync(process.execPath,[path.join(root,'.agents/skills/next-index/scripts/workflow.mjs'),course,command],{stdio:'pipe'});
  run('plan'); run('publish');
  const index = path.join(course,'index.html'), first = fs.readFileSync(index,'utf8');
  const integrated = fs.readFileSync(file,'utf8'), bridge = inspectBridge(integrated);
  assert.equal(bridge.original,exam);
  assert.throws(()=>inspectBridge(integrated.replace("const proto =","const other =")),/adapter changed/);
  run('plan'); run('publish');
  assert.equal(fs.readFileSync(index,'utf8'),first); assert.equal(fs.readFileSync(file,'utf8'),integrated);
  fs.mkdirSync(path.join(course,'Renamed'));
  fs.renameSync(path.join(course,'Module/A - Intro.html'),path.join(course,'Renamed/A - New title.html'));
  fs.renameSync(file,path.join(exams,'renamed.html'));
  fs.writeFileSync(checklist,text.replace('## Module','## Renamed').replace('A - Intro','A - New title'));
  run('plan'); run('publish');
  const catalog = html => JSON.parse(html.match(/id="index-catalog" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  const a = catalog(first), b = catalog(fs.readFileSync(index,'utf8'));
  assert.equal(a.id,b.id); assert.equal(a.modules[0].id,b.modules[0].id); assert.equal(a.modules[0].lessons[0].id,b.modules[0].lessons[0].id);
  assert.equal(b.exams[0].id,bridge.exam); assert.deepEqual(b.exams[0].files,['Exams/renamed.html']);
  const before = fs.readFileSync(index,'utf8');
  fs.writeFileSync(checklist,text.replace('[X]','[O]'));
  assert.throws(()=>run('publish'),/Complete all checklist lessons/);
  assert.equal(fs.readFileSync(index,'utf8'),before);
});
