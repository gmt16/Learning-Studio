import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { serializeAnki, inspectAnki, clozeCount } from './anki.mjs';

const exec = promisify(execFile);
const skill = fileURLToPath(new URL('../', import.meta.url));
const library = fileURLToPath(new URL('../../../../', import.meta.url));
const workspace = path.join(library, '.work/tests');
const parse = file => JSON.parse(fs.readFileSync(file, 'utf8'));
async function fixture(t) {
  fs.mkdirSync(workspace, { recursive: true });
  const dir = fs.mkdtempSync(path.join(workspace, 'case-'));
  const nested = path.join(dir, '.agents/skills/next-lesson');
  fs.cpSync(skill, nested, { recursive: true });
  const load = name => import(pathToFileURL(path.join(nested, 'scripts', name + '.mjs')));
  const w = await load('workflow'), io = await load('io'), c = await load('checklist'), context = await load('context');
  t.after(() => {
    const resolved = fs.realpathSync(dir), rel = path.relative(fs.realpathSync(workspace), resolved);
    assert(rel && !rel.startsWith('..') && !path.isAbsolute(rel)); fs.rmSync(resolved, { recursive: true });
  });
  function course(name, text = '# ' + name + '\n\nAudience: Beginners\nVersion: 2026\n\n## Foundations\n- [ ] 1.1 - Explain a concept\n  - Scope: definitions and application.\n- [ ] 1.2 - Compare examples\n') {
    const root = path.join(dir, name); fs.mkdirSync(root, { recursive: true });
    const checklist = path.join(root, 'checklist.md'); fs.writeFileSync(checklist, text);
    const api = w.createWorkflow(checklist);
    const input = (name, value, id = '1.1') => { const file = path.join(root, '.work', id, name + '.json'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)); return file; };
    return { root, checklist, api, input };
  }
  return { dir, nested, load, w, io, c, context, course, cli: path.join(nested, 'scripts/workflow.mjs') };
}
function lesson() {
  return { subtitle: 'A generic teaching fixture', purpose: 'Interpret the available evidence.', prerequisites: ['Read a table.'], objectives: ['Choose an example.'], version_note: 'Synthetic fixture.',
    sections: [{ id: 'scope', title: 'Scope and examples', html: '<p>Concept &amp; application.</p><table><tr><td>Data</td></tr></table><svg><title>Concept map</title><desc>Relationship</desc><text>Node</text></svg>' }],
    references: [{ id: 'source', title: 'Synthetic source', url: 'https://example.com/fixture', note: 'Fixture only.' }],
    questions: [1, 2, 3, 4, 1].map((n, index) => { const length = n === 1 ? 4 : Math.max(5, n + 2); return {
      prompt: 'Scenario ' + index, options: Array.from({ length }, (_, i) => 'Option ' + i), correct: Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i)),
      explanations: Array.from({ length }, (_, i) => 'Reason ' + i), section: 'scope', references: ['source'], difficulty: ['Easy','Medium','Hard','Medium','Hard'][index], scenario: index < 3 }; }) };
}
function build(course, chat = 'chat-one', id = '1.1') {
  const { api, input } = course;
  const selected = api.start(chat); assert.equal(selected.id, id);
  const html = api.renderHTML(id, input('lesson', lesson(), id));
  api.writeAnki(id, input('notes', { html_sha256: html.html_sha256, session_name: id + '_Concept', basic: [{ front: 'What is the concept?', back: 'The central idea.' }], cloze: ['A concept is a {{c1::central idea}}.'] }, id));
  return html;
}
function review(course, id = '1.1') {
  const validation = course.api.validate(id); assert.equal(validation.status, 'passed', JSON.stringify(validation));
  const file = '.work/' + id + '/content-review.md'; fs.writeFileSync(path.join(course.root, file), 'Synthetic technical, HTML, quiz and Anki review evidence.\n' + [1,2,3,4,5].map(n => '| Q' + n + ' | Scope and examples | Fixture [1] | Distinguish the stated conditions. |').join('\n'));
  course.api.recordReview(id, course.input('review', { sha256: validation.sha256, checks: Object.fromEntries(['technical','html_code','quiz','anki_content'].map(area => [area, { status: 'passed', report: file }])), blockers: [], limitations: ['Fixture'], omissions: [], corrections: [] }, id));
  return course.api.prepareDelivery(id);
}

test('generic Markdown preserves BOM/CRLF, supports plain titles and ignores fenced examples', async t => {
  const f = await fixture(t), a = f.course('Statistics', '\ufeff# Statistics\r\n\r\nVersion: First edition\r\n\r\n```md\r\n- [ ] example\r\n```\r\n## Descriptive measures\r\n* [ ] Mean and median\r\n  - Scope: include outliers.\r\n+ [x] Dispersion\r\n');
  const before = fs.readFileSync(a.checklist), state = f.c.inspectChecklist(a.checklist);
  assert.equal(state.items.length, 2); assert.equal(state.course.version, 'First edition');
  assert.equal(state.selected.topic, 'Mean and median'); assert.match(state.selected.metadata, /outliers/);
  const selected = a.api.start('plain-chat');
  const after = fs.readFileSync(a.checklist), diffs = [...before.keys()].filter(i => before[i] !== after[i]);
  assert.equal(diffs.length, 1); assert.equal(after[diffs[0]], 79);
  assert.equal(selected.id, state.selected.id); assert(!fs.readFileSync(a.checklist, 'utf8').includes('[O] example'));
});

test('duplicate IDs, invalid states, unsafe module names and filename collisions are rejected', async t => {
  const f = await fixture(t);
  for (const [name, data] of Object.entries({ duplicate: '- [ ] 1 - One\n- [ ] 1 - Two', invalid: '- [!] Bad', traversal: '## ..\n- [ ] Topic', collision: '- [ ] a/b\n- [ ] a:b' })) {
    const a = f.course(name, '# Fixture\n' + data); assert.throws(() => f.c.inspectChecklist(a.checklist));
  }
});

test('chat selection follows explicit lessons across courses without changing completion', async t => {
  const f = await fixture(t), a = f.course('Statistics'), b = f.course('Physics');
  build(a); review(a); assert.equal(a.api.finish('1.1').status, 'marked_complete');
  assert.equal(a.api.start('chat-one').id, '1.1');
  const start = async (...args) => JSON.parse((await exec(process.execPath, [f.cli, a.checklist, 'start', ...args])).stdout);
  assert.equal((await start('chat-one', '--next')).id, '1.2');
  assert.equal(a.api.start('chat-one').id, '1.2');
  assert.equal((await start('other', '1.2')).status, 'resumed');
  assert.equal(a.api.start('other').id, '1.2');
  assert.equal(a.api.start('other', '1.1').current_stage, 'completed');
  assert.throws(() => a.api.start('other', 'missing'), /missing/);
  assert.equal(a.api.start('other').id, '1.1');
  assert.equal(b.api.start('chat-one').status, 'reserved');
  assert.equal(a.api.start('chat-one', '1.2').id, '1.2');
  assert.equal(a.api.start('chat-one', '--next').status, 'all_reserved_or_complete');
  assert.equal(a.api.start('chat-one').id, '1.2');
  assert.match(fs.readFileSync(a.checklist, 'utf8'), /\[X\] 1\.1/);
});

test('courses with identical IDs isolate HTML, TXT, state and log', async t => {
  const f = await fixture(t), a = f.course('Statistics'), b = f.course('Physics');
  build(a, 'a'); build(b, 'b');
  for (const course of [a, b]) {
    const status = course.api.status('1.1');
    for (const filename of Object.values(status.files)) assert(fs.existsSync(path.join(course.root, filename)));
    assert(fs.existsSync(path.join(course.root, status.log_path)));
    const html = fs.readFileSync(path.join(course.root, status.files.html), 'utf8');
    assert.match(html, /lang="en-US"/); assert(!/VMware|VVF|2V0-16/.test(html));
    assert(html.includes(path.basename(course.root)));
  }
});

test('completion needs actual validation and technical evidence, without user confirmation', async t => {
  const f = await fixture(t), a = f.course('Statistics'); build(a);
  assert.equal(a.api.approve, undefined);
  assert.throws(() => a.api.finish('1.1'), /review|validation/i);
  const delivery = review(a); assert.equal(delivery.status, 'ready_for_delivery'); assert.equal(delivery.question, undefined);
  const before = fs.readFileSync(a.checklist); a.api.finish('1.1'); a.api.finish('1.1');
  const after = fs.readFileSync(a.checklist); assert.equal([...before.keys()].filter(i => before[i] !== after[i]).length, 1);
  assert.equal(a.api.status('1.1').current_stage, 'completed');
});

test('changed deliverables, source HTML and review evidence block completion', async t => {
  for (const kind of ['html','basic','cloze','report']) {
    const f = await fixture(t), a = f.course('Statistics'); build(a); review(a);
    const filename = kind === 'report' ? '.work/1.1/content-review.md' : a.api.status('1.1').files[kind];
    fs.appendFileSync(path.join(a.root, filename), '\nchanged');
    assert.throws(() => a.api.finish('1.1'), /stale|evidence changed/);
    assert(fs.readFileSync(a.checklist, 'utf8').includes('[O] 1.1'));
  }
});

test('4xx minor impact stays in the lesson log; severe unresolved impact blocks completion', async t => {
  for (const impact of ['minor','severe']) {
    const f = await fixture(t), a = f.course('Statistics'); build(a);
    const event = { kind: 'research', summary: 'Source unavailable.', incident: { url: 'https://example.com/source', error: 'Forbidden', http_status: 403, status: 'open', impact, impact_reason: impact === 'minor' ? 'Alternative supports essentials.' : 'Core objective lacks evidence.' } };
    a.api.record('1.1', a.input('incident', event));
    const log = fs.readFileSync(path.join(a.root, a.api.status('1.1').log_path), 'utf8');
    assert.match(log, /403/); assert(log.includes(event.incident.impact_reason));
    if (impact === 'severe') assert.throws(() => review(a), /Severe unresolved/);
    else { const delivery = review(a); assert.equal(delivery.research_incidents, undefined); a.api.finish('1.1'); }
  }
});

test('new research findings invalidate stale review; malformed incidents are rejected', async t => {
  const f = await fixture(t), a = f.course('Statistics'); build(a); review(a);
  assert.throws(() => a.api.record('1.1', a.input('invalid', { kind: 'research', summary: 'Error', incident: { url: 'source', error: '403', status: 'open' } })), /impact/);
  a.api.record('1.1', a.input('new', { kind: 'research', summary: 'HTTP issue', incident: { url: 'source', error: '403', http_status: 403, status: 'open', impact: 'minor', impact_reason: 'Optional example omitted.' } }));
  assert.throws(() => a.api.finish('1.1'), /review|validation/);
});

test('revision reopens the same lesson and needs current validation before completing', async t => {
  const f = await fixture(t), a = f.course('Statistics'); build(a); review(a); a.api.finish('1.1');
  assert.equal(a.api.start('other').id, '1.2');
  a.api.revise('1.1', 'other'); assert(fs.readFileSync(a.checklist, 'utf8').includes('[O] 1.1'));
  assert.equal(a.api.start('other').id, '1.1');
  assert.equal(a.api.start('chat-one').current_stage, 'revising');
  assert.throws(() => a.api.finish('1.1'), /review|validation/);
  review(a); a.api.finish('1.1');
  assert.equal(a.api.start('chat-one').id, '1.1');
});

test('revision resets title status and adopts a changed checklist title while preserving the lesson path', async t => {
  const f = await fixture(t), a = f.course('Statistics'); build(a);
  a.api.record('1.1', a.input('title-before', { kind: 'title', summary: 'Chat title synchronized.', status: 'succeeded' }));
  review(a); a.api.finish('1.1');
  const before = a.api.status('1.1').files.html;
  fs.writeFileSync(a.checklist, fs.readFileSync(a.checklist, 'utf8').replace('1.1 - Explain a concept', '1.1 - Explain the revised concept'));
  const revised = a.api.revise('1.1', 'chat-one');
  assert.equal(revised.topic, '1.1 - Explain the revised concept');
  assert.deepEqual(revised.title, { intended: '1.1 - Explain the revised concept', status: 'pending' });
  assert.equal(revised.files.html, before);
  assert(fs.readFileSync(a.checklist, 'utf8').includes('[O] 1.1 - Explain the revised concept'));
  a.api.record('1.1', a.input('title-after', { kind: 'title', summary: 'Chat title synchronized after revision.', status: 'succeeded' }));
  assert.equal(a.api.status('1.1').title.status, 'succeeded');
});

test('parallel chats reserve different topics; retrying a chat does not advance', async t => {
  const f = await fixture(t), a = f.course('Statistics');
  const results = await Promise.all(['parallel-a','parallel-b'].map(chat => exec(process.execPath, [f.cli, a.checklist, 'start', chat])));
  assert.deepEqual(results.map(r => JSON.parse(r.stdout).id).sort(), ['1.1','1.2']);
  assert.equal(a.api.start('parallel-a').id, JSON.parse(results[0].stdout).id);
  assert.equal(a.api.start('third').status, 'all_reserved_or_complete');
});

test('course path boundaries reject cross-course paths and escaping junctions', async t => {
  const f = await fixture(t), a = f.course('Statistics'), b = f.course('Physics');
  const io = f.io.courseIO(a.checklist);
  assert.throws(() => io.local('../Physics/checklist.md'), /inside/);
  assert.throws(() => io.local(b.checklist), /inside/);
  assert.throws(() => f.io.courseIO(path.join(f.dir, 'checklist.md')), /own course folder/);
  const link = path.join(a.root, 'linked'); fs.symlinkSync(b.root, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => io.local('linked/missing/file.txt'), /escapes/);
});

test('reader preserves authored markup and hidden answers and never executes custom code', async t => {
  const f = await fixture(t), a = f.course('Statistics'); const html = build(a);
  const filename = path.join(a.root, html.html_path), original = fs.readFileSync(filename, 'utf8');
  const result = f.context.lesson(filename), assets = await f.load('lesson');
  assert.equal(result.content.replace('<!-- omitted known shared style; content unchanged -->', '<style>' + assets.css + '</style>').replace('<!-- omitted known shared script; content unchanged -->', '<script>' + assets.quizCode + '</script>'), original);
  assert.equal(result.html_sha256, html.html_sha256); assert.match(result.content, /answer-data/);
  const custom = '<script>throw new Error("never execute");</script>';
  fs.writeFileSync(filename, original.replace('</body>', custom + '</body>')); assert(f.context.lesson(filename).content.includes(custom));
  fs.writeFileSync(filename, '<p>truncated'); assert.throws(() => f.context.lesson(filename), /complete/);
});

test('CLI guide/full modes, compact validation and all quiz selection tests remain available', async t => {
  const f = await fixture(t), a = f.course('Statistics'); build(a);
  const compact = JSON.parse((await exec(process.execPath, [f.cli, a.checklist, 'validate', '1.1'])).stdout);
  assert.equal(compact.quiz, 'passed'); assert.equal(compact.card_counts.total, 2);
  const full = JSON.parse((await exec(process.execPath, [f.cli, a.checklist, 'validate', '1.1', '--full'])).stdout);
  assert(full.quiz.tested_selection_combinations > 100);
  const contextCLI = path.join(f.nested, 'scripts/context.mjs');
  const guide = (await exec(process.execPath, [contextCLI, 'guide', 'anki'])).stdout;
  const fullGuide = JSON.parse((await exec(process.execPath, [contextCLI, 'guide', 'anki', '--full'])).stdout);
  assert.equal(guide.slice(guide.indexOf('\n') + 1).trim(), fullGuide.content);
});

test('Anki filenames use one underscore after the lesson number and preserve existing decks on revision', async t => {
  const f = await fixture(t), course = f.course('Kubernetes');
  const selection = course.api.start('kubernetes-test');
  const html = course.api.renderHTML(selection.id, course.input('lesson', lesson()));
  const title = 'Place a container inside a Kubernetes workload';
  const expected = '01.01_Place_a_container_inside_a_Kubernetes_workload';
  const notes = { html_sha256: html.html_sha256, session_name: '01.01 - ' + title,
    basic: [{ front: 'Question', back: 'Answer' }], cloze: ['Here is an {{c1::answer}}.'] };
  const result = course.api.writeAnki(selection.id, course.input('notes', notes));
  for (const kind of ['Basic', 'Cloze']) {
    const file = result.paths[kind.toLowerCase()];
    assert.equal(path.basename(file), kind + '_' + expected + '.txt');
    assert(fs.readFileSync(path.join(course.root, file), 'utf8').includes('#deck:' + expected + '\n'));
  }
  const legacy = expected.replace('01.01_', '01.01_-_');
  assert.equal(serializeAnki({ ...notes, session_name: legacy }).session, expected);
  assert.equal(serializeAnki({ ...notes, session_name: expected }, legacy).session, legacy);
  assert.equal(serializeAnki({ ...notes, session_name: '2.3 - Site-to-site routing' }).session, '2.3_Site-to-site_routing');
});

test('Cloze indices count generated cards and invalid/duplicate/overbudget notes are rejected', () => {
  const base = { session_name: 'Concepts', basic: [{ front: 'Question', back: 'Answer' }], cloze: ['The {{c1::first}} and {{c1::related}} blanks.', 'A {{c1::value}} and {{c2::other}}.'] };
  const output = serializeAnki(base); assert.deepEqual(output.card_counts, { basic: 1, cloze: 3, total: 4 });
  for (const value of ['{{c0::bad}} context','{{c1:: }} context','{{c1::{{c2::nested}}}} context','{{c1::no context}}','No deletion']) assert.throws(() => clozeCount(value));
  assert.throws(() => serializeAnki({ ...base, basic: [...base.basic,...base.basic] }), /Duplicate/);
  assert.throws(() => serializeAnki({ ...base, basic: Array.from({ length: 30 }, (_, i) => ({ front: 'Q' + i, back: 'A' })) }), /budget/);
  assert.throws(() => inspectAnki(output.basic + '\n', output.cloze, output.session), /Blank/);
});

test('a resolved research incident retains its history and no longer blocks delivery', async t => {
  const f = await fixture(t), a = f.course('Statistics'); build(a);
  const incident = { id: 'source-403', url: 'https://example.com/blocked', http_status: 403, error: 'Forbidden', status: 'open', impact: 'severe', impact_reason: 'Missing core reference.' };
  a.api.record('1.1', a.input('failure', { kind: 'research', summary: 'Source failed.', incident }));
  a.api.record('1.1', a.input('resolved', { kind: 'research', summary: 'Alternative reference found through search.', incident: { ...incident, status: 'resolved', impact: 'minor', impact_reason: 'Alternative evidence covers all essential claims.' } }));
  const delivery = review(a); assert.equal(delivery.research_blocked, false);
  assert.match(fs.readFileSync(path.join(a.root,delivery.log_path),'utf8'), /impact=severe[\s\S]*impact=minor/); a.api.finish('1.1');
});

test('changing checklist content blocks the existing selection but another marker does not', async t => {
  const f = await fixture(t), a = f.course('Statistics'); a.api.start('a');
  a.api.start('b'); assert.equal(a.api.status('1.1').selection_valid, true);
  fs.appendFileSync(a.checklist, '\nChanged scope.'); assert.equal(a.api.status('1.1').selection_valid, false);
  assert.throws(() => a.api.renderHTML('1.1', a.input('lesson', lesson())), /selection hash/);
});

test('legacy adoption preserves history without creating current review evidence', async t => {
  const f = await fixture(t), a = f.course('Statistics'); build(a);
  const filename = path.join(a.root, '.work/1.1/state.json'), state = parse(filename);
  state.automation.version = 1; fs.writeFileSync(filename, JSON.stringify(state));
  assert.equal(a.api.status('1.1').legacy, true);
  const adopted = a.api.adopt(filename); assert.equal(adopted.legacy, false);
  assert(fs.existsSync(path.join(a.root, adopted.backup)));
  assert.equal(parse(filename).legacy_workflow.version, 1);
  assert.throws(() => a.api.finish('1.1'), /review|validation/);
});

test('non-English checklist labels can be translated without changing output destinations', async t => {
  const f = await fixture(t), a = f.course('Estatistica', '# Estatística\n## Fundamentos\n- [ ] 1.1 - Explicar média\n');
  const selected = a.api.start('pt-checklist');
  const result = a.api.renderHTML('1.1', a.input('translated', { ...lesson(), title: '1.1 - Explain the mean', module_title: 'Foundations', course_title: 'Statistics' }));
  assert.equal(result.html_path, selected.files.html);
  const html = fs.readFileSync(path.join(a.root, result.html_path), 'utf8');
  assert.match(html, /<h1>1.1 - Explain the mean<\/h1>/); assert(!html.includes('Fundamentos'));
});

test('existing unowned artifacts and invalid UTF-8 do not advance a reservation silently', async t => {
  const f = await fixture(t), a = f.course('Statistics');
  fs.mkdirSync(path.join(a.root, '.work/1.1'), { recursive: true }); fs.writeFileSync(path.join(a.root, '.work/1.1/unowned.txt'), 'existing');
  assert.throws(() => a.api.start('blocked'), /Existing topic work/);
  assert(fs.readFileSync(a.checklist, 'utf8').includes('[ ] 1.1'));
  fs.writeFileSync(a.checklist, Buffer.from([0xff])); assert.throws(() => f.c.inspectChecklist(a.checklist));
});

test('parallel renders merge course entries, keep separate topic logs and preserve published lessons', async t => {
  const f = await fixture(t), a = f.course('Glossary');
  const first = a.api.start('queue-a'), second = a.api.start('queue-b');
  function inputWithTerm(id, word) {
    const source = lesson();
    source.glossarySourceTitles = { ['https://example.com/'+word]: 'Measuring ' + word };
    source.purpose = 'Explain ' + word + ' in this exercise.';
    source.glossary = [{ id:word, term:word, definition:'Synthetic definition of the subject.', source:'https://example.com/'+word }];
    return a.input('lesson',source,id);
  }
  const inputs = [inputWithTerm(first.id,'latency'), inputWithTerm(second.id,'throughput')];
  await Promise.all([first,second].map((selected,i)=>exec(process.execPath,[f.cli,a.checklist,'render-html',selected.id,inputs[i]])));
  const glossaryFile = path.join(a.root,'Technical Glossary.md');
  const markdown = fs.readFileSync(glossaryFile,'utf8');
  assert.match(markdown,/## latency[\s\S]*## throughput/);
  for (const selected of [first,second]) {
    assert.equal(selected.files.html, 'Foundations/' + selected.topic + '.html');
    assert.equal(selected.log_path, '.work/' + selected.id + '/log.md');
    assert(fs.readFileSync(path.join(a.root, selected.log_path), 'utf8').includes('[' + selected.id + ']'));
  }
  assert.deepEqual(fs.readdirSync(path.join(a.root, 'Foundations')).sort(), [first, second].map(s => s.topic + '.html').sort());
  const original = fs.readFileSync(path.join(a.root,first.files.html));
  const same = a.api.renderHTML(second.id,inputs[1]);
  assert(same.html_sha256);
  assert.equal(fs.readFileSync(glossaryFile,'utf8'),markdown);
  assert.deepEqual(fs.readFileSync(path.join(a.root,first.files.html)),original);
});

test('resume a nested reservation before rendering and preserve its history on retry', async t => {
  const f = await fixture(t), a = f.course('Legacy');
  const selected = a.api.start('original-chat');
  const file = path.join(a.root, selected.state_path), state = parse(file);
  const central = path.join(a.root, selected.log_path);
  const history = fs.readFileSync(central, 'utf8');
  state.html_path = 'Foundations/1.1/' + selected.topic + '.html';
  state.log_path = 'Foundations/1.1/.work/log.md';
  const oldLog = path.join(a.root, state.log_path);
  fs.mkdirSync(path.dirname(oldLog), { recursive: true });
  fs.renameSync(central, oldLog);
  fs.writeFileSync(file, JSON.stringify(state));
  const resumed = a.api.start('original-chat');
  assert.equal(resumed.files.html, state.html_path);
  assert.equal(resumed.log_path, selected.log_path);
  assert.equal(a.api.renderHTML(state.id, a.input('lesson', lesson())).html_path, state.html_path);
  a.api.start('original-chat');
  assert.equal(fs.readFileSync(central, 'utf8').split(history).length, 2);
  assert.equal(a.api.status(state.id).selection_valid, true);
});

test('a central correction leaves a completed HTML intact; only a named revision picks it up',async t=>{
  const f=await fixture(t), a=f.course('Glossary');
  const selection=a.api.start('published');
  const source=lesson();
  source.glossarySourceTitles = { 'https://example.com/measurement': 'Measuring latency' };
  source.purpose='Interpret latency.';
  const glossary=[{id:'latency',term:'latency',definition:'Time until a response arrives.',source:'https://example.com/measurement'}];
  const input=a.input('lesson',{...source,glossary});
  const result=a.api.renderHTML('1.1',input);
  a.api.writeAnki('1.1',a.input('notes',{html_sha256:result.html_sha256,session_name:'1.1_Latency',basic:[{front:'When does the wait end?',back:'When a response arrives.'}],cloze:['The wait ends when a {{c1::response}} arrives.']}));
  review(a); a.api.finish('1.1');
  const central=path.join(a.root,'Technical Glossary.md'), html=path.join(a.root,selection.files.html);
  const original=fs.readFileSync(html,'utf8');
  fs.writeFileSync(central,fs.readFileSync(central,'utf8').replace('Time until a response arrives.','Elapsed time between two defined events.'));
  a.api.start('separate-chat');
  assert.equal(fs.readFileSync(html,'utf8'),original);
  assert(fs.readFileSync(a.checklist,'utf8').includes('[X] 1.1'));
  a.api.revise('1.1','published');
  a.api.renderHTML('1.1',a.input('lesson',source));
  assert.match(fs.readFileSync(html,'utf8'),/Elapsed time between two defined events/);
  assert.equal(a.api.validate('1.1').status,'failed');
});

test('legacy state validates its original rendering and a requested revision adopts the five-item contract', async t => {
  const f = await fixture(t), c = f.course('Legacy quiz');
  const saved = build(c);
  const stateFile = path.join(c.root, '.work/1.1/state.json'), state = parse(stateFile);
  const input = lesson();
  input.questions.push(structuredClone(input.questions[0]));
  input.questions.forEach(q => { delete q.difficulty; });
  const { renderLesson } = await f.load('lesson');
  const html = renderLesson(state, input, [], 1);
  const dest = path.join(c.root, saved.html_path);
  fs.writeFileSync(dest, html);
  c.input('lesson', input);
  delete state.quiz_contract;
  state.html_sha256 = state.anki_source_html_sha256 = f.io.sha256(html);
  fs.writeFileSync(stateFile, JSON.stringify(state));
  assert.equal(c.api.validate('1.1').status, 'passed');
  assert.equal(fs.readFileSync(dest, 'utf8'), html);
  assert.equal(c.api.renderHTML('1.1', c.input('lesson', input)).html_sha256, state.html_sha256);
  c.api.revise('1.1', 'chat-one');
  assert.equal(c.api.validate('1.1').status, 'failed');
  assert.throws(() => c.api.renderHTML('1.1', c.input('lesson', input)));
  c.api.renderHTML('1.1', c.input('lesson', lesson()));
  assert.equal(parse(stateFile).quiz_contract, 2);
});

test('the current quiz review requires evidence for each of the five items', async t => {
  const f = await fixture(t), c = f.course('Quiz evidence');
  build(c);
  const validation = c.api.validate('1.1'), report = '.work/1.1/content-review.md';
  const review = { sha256:validation.sha256, blockers:[], limitations:[], omissions:[], corrections:[],
    checks:Object.fromEntries(['technical','html_code','quiz','anki_content'].map(area => [area,{status:'passed',report}])) };
  fs.writeFileSync(path.join(c.root, report), 'Reviewed the quiz.');
  assert.throws(() => c.api.recordReview('1.1', c.input('review',review)), /Q1 through Q5/);
  assert.throws(() => c.api.prepareDelivery('1.1'), /review/i);
});
