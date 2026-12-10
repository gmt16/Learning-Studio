import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { randomUUID } from 'node:crypto';
import { courseIO, ensure, sha256 } from '../../next-lesson/scripts/io.mjs';
import { inspectChecklist } from '../../next-lesson/scripts/checklist.mjs';
import { parseInventory } from '../../next-exam/scripts/bank.mjs';
import { palette, validateExamHTML } from '../../next-exam/scripts/render.mjs';
import { inspectBridge, integrateExam, uuid } from '../../next-exam/scripts/index-bridge.mjs';

const asset = name => fs.readFileSync(new URL('../assets/' + name, import.meta.url), 'utf8');
function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true, options: { checklist: { type: 'string', default: 'checklist.md' } }
  });
  const [dir, command, planFile = '.work/next-index/plan.json'] = positionals;
  ensure(dir && ['plan','publish'].includes(command), 'Usage: node workflow.mjs COURSE plan|publish [course-relative plan.json] [--checklist filename.md]');
  ensure(path.basename(values.checklist) === values.checklist, 'Pass the checklist filename in the course directory.');
  const io = courseIO(path.join(dir,values.checklist));
  ensure(!path.isAbsolute(planFile) && planFile.startsWith('.work/next-index/') && planFile.endsWith('.json')
    && io.relative(io.local(planFile)) === planFile, 'Keep the plan in .work/next-index/.');
  const exists = f => fs.existsSync(io.local(f));
  function scan() {
    const c = inspectChecklist(io.checklist);
    const completed = c.items.filter(i => i.checked);
    const pendingFiles = new Set(c.items.filter(i => !i.checked).map(i => io.relative(i.html_path)));
    ensure(!exists('.work/exams/publication.json'), 'Finish the pending exam publication first.');
    const history = exists('inventory.md') ? parseInventory(io.readText('inventory.md')) : null;
    const htmls = [];
    function walk(folder) {
      for (const entry of fs.readdirSync(folder,{withFileTypes:true})) {
        if (entry.name.startsWith('.')) continue;
        const file = io.local(path.join(folder,entry.name));
        if (entry.isDirectory()) walk(file);
        else if (/\.html?$/i.test(entry.name) && io.relative(file) !== 'index.html') htmls.push(io.relative(file));
      }
    }
    walk(io.root);
    const exams = [], other = new Map();
    for (const file of htmls.sort()) {
      if (pendingFiles.has(file)) continue;
      const html = io.readText(file);
      const payload = /<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
      if (!payload) {
        ensure(!file.split('/').some(s => /^exams?$/i.test(s)), 'Adapt unrecognized exam before publishing: ' + file);
        if (/^\s*<!doctype html>/i.test(html) && /<\/html>\s*$/i.test(html)) other.set(file, sha256(html));
        continue;
      }
      const data = JSON.parse(payload[1]);
      const published = history?.exams.find(row => row.id === data.examId && row.revision === (data.revision ?? 1));
      if (!published && history?.runs.some(run => run.id === data.examId)) continue;
      const {original, ...bridge} = inspectBridge(html);
      const checked = validateExamHTML(original);
      ensure(!published || published.htmlHash === checked.sha256, 'Published exam differs from reviewed content: ' + file);
      exams.push({file, key:data.examId, revision:data.revision ?? 1, title:data.settings.title, number:data.number, bridge, original, html});
    }
    const missingRevisions = (history?.exams ?? []).filter(row =>
      !exams.some(exam => exam.key === row.id && exam.revision === row.revision)
    ).map(row => ({ id: row.id, revision: row.revision, file: row.htmlPath }));
    return {c, completed, exams, other, missingRevisions};
  }
  return io.locked('.work/exams/workflow.lock', () => io.locked('.work/next-index/workflow.lock', () => {
    let prior;
    if (exists('index.html')) {
      const tag = /<script id="index-catalog" type="application\/json">([\s\S]*?)<\/script>/.exec(io.readText('index.html'));
      ensure(tag, 'Migrate the existing index and its progress schema before replacing it.');
      prior = JSON.parse(tag[1]);
      ensure(prior.version === 1, 'Unknown index catalog version.');
    }
    const {c, completed, exams, other, missingRevisions} = scan();
    const examByFile = new Map(exams.map(exam => [exam.file, exam]));
    const newestFirst = (a, b) => examByFile.get(b).revision - examByFile.get(a).revision;
    const revisionKey = row => row.id + '@' + row.revision;
    const missing = missingRevisions.map(revisionKey);
    ensure(completed.length || exams.length || prior, 'No completed lessons or published exams found.');
    const oldModules = [...(prior?.modules ?? []), ...(prior?.revising ?? [])];
    const oldLessons = oldModules.flatMap(m => m.lessons);
    const hits = (list, predicate) => { const matches = list.filter(predicate); return matches.length === 1 ? matches[0] : undefined; };
    const byModule = new Map();
    for (const item of completed) {
      if (!byModule.has(item.section)) byModule.set(item.section, []);
      byModule.get(item.section).push(item);
    }
    if (command === 'plan') {
      const modules = [];
      for (const [title, items] of byModule) {
        const lessons = items.map(item => {
          const expected = io.relative(item.html_path);
          const previous = oldLessons.find(l => l.key === item.id);
          const file = other.has(expected) ? expected : previous && other.has(previous.file) ? previous.file
            : [...other].filter(([,hash]) => previous && hash === previous.hash).map(([p]) => p).at(0);
          const hash = other.get(file);
          const same = hash && hits(oldLessons, l => l.hash === hash);
          return {id:same?.id ?? previous?.id ?? randomUUID(), key:item.id, title:item.topic, file:file ?? expected, hash:hash ?? null};
        });
        const match = oldModules.find(p => p.title === title) ?? hits(oldModules,p => p.lessons.some(l => lessons.some(n => n.id === l.id)));
        modules.push({title, lessons, id:match?.id ?? randomUUID()});
      }
      const groups = new Map();
      for (const e of exams) {
        let group = groups.get(e.key);
        if (!group) {
          const old = prior?.exams.find(p => p.key === e.key);
          const sourceTitle = e.title + ' · ' + e.number;
          group = {id:e.bridge.exam ?? old?.id ?? randomUUID(), key:e.key, title:old?.sourceTitle === sourceTitle ? old.title : sourceTitle, sourceTitle, files:[]};
          groups.set(e.key,group);
        }
        group.files.push(e.file);
      }
      for (const group of groups.values()) group.files.sort(newestFirst);
      const catalog = {version:1, id:prior?.id ?? exams.find(e=>e.bridge.course)?.bridge.course ?? randomUUID(),
        title:c.course.title.replace(/\s*[—–-]\s*Checklist\s*$/i,''), modules, exams:[...groups.values()].sort((a,b) => {
          const order = id => { const i = prior?.exams.findIndex(p => p.id === id) ?? -1; return i < 0 ? Infinity : i; };
          return order(a.id) - order(b.id);
        })};
      if (missing.length) catalog.omittedRevisions = missing.filter(key => prior?.omittedRevisions?.includes(key));
      io.writeJSON(planFile,catalog);
      const unconfirmed = missingRevisions.filter(row => !catalog.omittedRevisions.includes(revisionKey(row)));
      return {plan:io.local(planFile), lessons:completed.length, examFiles:exams.length, missingRevisions:unconfirmed};
    }
    const catalog = io.readJSON(planFile);
    ensure(catalog.version === 1 && (!prior || prior.id === catalog.id), 'Course identity changed.');
    const omitted = catalog.omittedRevisions ?? [];
    ensure(Array.isArray(omitted) && omitted.every(key => missing.includes(key)), 'The missing revisions changed. Run plan again.');
    for (const row of missingRevisions) {
      ensure(omitted.includes(revisionKey(row)), 'Missing published revision ' + revisionKey(row) + ' (' + row.file + '). Locate the file or confirm its removal in the plan.');
    }
    const ids = new Set(), files = new Set(), keys = new Set();
    function identity(row) {
      ensure(typeof row.title === 'string' && row.title.trim() && uuid.test(row.id) && !ids.has(row.id), 'Invalid or duplicate title/identity: ' + row.title);
      ids.add(row.id);
    }
    function uniqueFile(file) {
      ensure(!files.has(file), 'Repeated HTML file: ' + file);
      files.add(file);
    }
    identity(catalog);
    const moduleOrder = [...byModule.keys()];
    for (const [moduleIndex, m] of catalog.modules.entries()) {
      identity(m);
      ensure(m.lessons.length, 'Empty module: ' + m.title);
      ensure(moduleOrder[moduleIndex] === m.title, 'Invalid checklist mapping or module order: ' + m.title);
      const expectedLessons = byModule.get(m.title);
      for (const [lessonIndex, l] of m.lessons.entries()) {
        identity(l);
        ensure(expectedLessons[lessonIndex]?.id === l.key && !keys.has(l.key), 'Invalid checklist mapping or lesson order: ' + l.key);
        keys.add(l.key);
        ensure(other.has(l.file), 'Missing lesson HTML: ' + l.file);
        uniqueFile(l.file);
        l.hash = other.get(l.file);
      }
    }
    ensure(keys.size === completed.length, 'Plan does not cover the current completed lessons. Run plan again.');
    // A reopened lesson is temporarily hidden. Keep its identity and saved progress for republication.
    const reserved = new Set(c.items.filter(i => i.reserved).map(i => i.id));
    const revising = oldModules.map(m => ({...m, lessons:m.lessons.filter(l => reserved.has(l.key))}))
      .filter(m => m.lessons.length);
    if (revising.length) catalog.revising = revising;
    else delete catalog.revising;
    const updates = [];
    const examKeys = new Set();
    for (const group of catalog.exams) {
      identity(group);
      ensure(group.files.length && !examKeys.has(group.key), 'Duplicate or empty exam group.');
      examKeys.add(group.key);
      for (const file of group.files) {
        uniqueFile(file);
        const e = examByFile.get(file);
        ensure(e && e.key === group.key, 'Invalid exam mapping: ' + file);
        updates.push({file, before:e.html, after:integrateExam(e.html,catalog.id,group.id)});
      }
      group.files.sort(newestFirst);
    }
    ensure(exams.length === updates.length, 'Plan must cover all published exam files.');
    const json = JSON.stringify(catalog).replace(/</g,'\\u003c');
    const html = asset('index.html').replace('/* PALETTE */', () => palette)
      .replace('/* CATALOG */', () => json).replace('/* RUNTIME */', () => asset('index.js'));
    for (const u of updates) if (u.before !== u.after) io.writeText(u.file,u.after);
    if (!exists('index.html') || io.readText('index.html') !== html) io.writeText('index.html',html);
    return {index:io.local('index.html'), modules:catalog.modules.length, lessons:keys.size, exams:examKeys.size, examFiles:updates.length};
  }));
}
try { console.log(JSON.stringify(main(),null,2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
