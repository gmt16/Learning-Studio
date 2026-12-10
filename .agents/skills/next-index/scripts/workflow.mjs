import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { courseIO, ensure, sha256 } from '../../next-lesson/scripts/io.mjs';
import { inspectChecklist } from '../../next-lesson/scripts/checklist.mjs';
import { parseInventory } from '../../next-exam/scripts/bank.mjs';
import { palette, validateExamHTML } from '../../next-exam/scripts/render.mjs';
import { inspectBridge, integrateExam, uuid } from '../../next-exam/scripts/index-bridge.mjs';

const [dir, command, planFile = '.work/next-index/plan.json'] = process.argv.slice(2);
const asset = name => fs.readFileSync(new URL('../assets/' + name, import.meta.url), 'utf8');
function main() {
  ensure(dir && ['plan','publish'].includes(command), 'Usage: node workflow.mjs COURSE plan|publish [course-relative plan.json]');
  const io = courseIO(path.join(dir,'checklist.md'));
  ensure(!path.isAbsolute(planFile) && planFile.startsWith('.work/next-index/') && planFile.endsWith('.json')
    && io.relative(io.local(planFile)) === planFile, 'Keep the plan in .work/next-index/.');
  const exists = f => fs.existsSync(io.local(f));
  function scan() {
    const c = inspectChecklist(io.checklist);
    ensure(c.items.every(i => i.checked), 'Complete all checklist lessons before indexing.');
    ensure(!exists('.work/exams/publication.json'), 'Finish the pending exam publication first.');
    const history = exists('inventory.md') ? parseInventory(io.readText('inventory.md')) : null;
    if (history) {
      const bank = history;
      for (const run of bank.runs) {
        const state = '.work/exams/' + run.id + '/state.json';
        ensure(bank.exams.some(e => e.id === run.id) && (!exists(state) || io.readJSON(state).stage === 'published'), 'Pending exam: ' + run.id);
      }
    }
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
      const html = io.readText(file);
      const payload = /<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
      if (!payload) {
        ensure(!file.split('/').some(s => /^exams?$/i.test(s)), 'Adapt unrecognized exam before publishing: ' + file);
        if (/^\s*<!doctype html>/i.test(html) && /<\/html>\s*$/i.test(html)) other.set(file, sha256(html));
        continue;
      }
      const data = JSON.parse(payload[1]);
      const {original, ...bridge} = inspectBridge(html);
      const checked = validateExamHTML(original);
      const published = history?.exams.find(row => row.id === data.examId && row.revision === (data.revision ?? 1));
      ensure(!published || published.htmlHash === checked.sha256, 'Published exam differs from reviewed content: ' + file);
      exams.push({file, key:data.examId, revision:data.revision ?? 1, title:data.settings.title, number:data.number, bridge, original, html});
    }
    if (!exists('index.html') && history) {
      for (const published of history.exams) {
        ensure(exams.some(e => e.key === published.id && e.revision === published.revision), 'Missing published exam: ' + published.htmlPath);
      }
    }
    return {c, exams, other};
  }
  return io.locked('.work/next-index/workflow.lock', () => {
    const {c, exams, other} = scan();
    let prior;
    if (exists('index.html')) {
      const tag = /<script id="index-catalog" type="application\/json">([\s\S]*?)<\/script>/.exec(io.readText('index.html'));
      ensure(tag, 'Migrate the existing index and its progress schema before replacing it.');
      prior = JSON.parse(tag[1]);
      ensure(prior.version === 1, 'Unknown index catalog version.');
    }
    ensure(exams.length || prior, 'No published exams found.');
    const oldLessons = prior?.modules.flatMap(m => m.lessons) ?? [];
    const hits = (list, predicate) => { const matches = list.filter(predicate); return matches.length === 1 ? matches[0] : undefined; };
    if (command === 'plan') {
      const modules = [];
      for (const item of c.items) {
        const expected = io.relative(item.html_path);
        const previous = oldLessons.find(l => l.key === item.id);
        const file = other.has(expected) ? expected : previous && other.has(previous.file) ? previous.file
          : [...other].filter(([,hash]) => previous && hash === previous.hash).map(([p]) => p).at(0);
        const hash = other.get(file);
        const same = hash && hits(oldLessons, l => l.hash === hash);
        const lesson = {id:same?.id ?? previous?.id ?? randomUUID(), key:item.id, title:item.topic, file:file ?? expected, hash:hash ?? null};
        let module = modules.find(m => m.title === item.section);
        if (!module) { module = {title:item.section, lessons:[]}; modules.push(module); }
        module.lessons.push(lesson);
      }
      for (const m of modules) {
        const old = prior?.modules ?? [];
        const match = old.find(p => p.title === m.title) ?? hits(old,p => p.lessons.some(l => m.lessons.some(n => n.id === l.id)));
        m.id = match?.id ?? randomUUID();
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
      for (const group of groups.values()) group.files.sort((a,b) => exams.find(e=>e.file===b).revision - exams.find(e=>e.file===a).revision);
      const catalog = {version:1, id:prior?.id ?? exams.find(e=>e.bridge.course)?.bridge.course ?? randomUUID(),
        title:c.course.title.replace(/\s*[—–-]\s*Checklist\s*$/i,''), modules, exams:[...groups.values()].sort((a,b) => {
          const order = id => { const i = prior?.exams.findIndex(p => p.id === id) ?? -1; return i < 0 ? Infinity : i; };
          return order(a.id) - order(b.id);
        })};
      io.writeJSON(planFile,catalog);
      return {plan:io.local(planFile), lessons:c.total, examFiles:exams.length};
    }
    const catalog = io.readJSON(planFile);
    ensure(catalog.version === 1 && (!prior || prior.id === catalog.id), 'Course identity changed.');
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
    for (const m of catalog.modules) {
      identity(m);
      ensure(m.lessons.length, 'Empty module: ' + m.title);
      for (const l of m.lessons) {
        identity(l);
        ensure(c.items.some(i => i.id === l.key && i.section === m.title) && !keys.has(l.key), 'Invalid checklist mapping: ' + l.key);
        keys.add(l.key);
        ensure(other.has(l.file), 'Missing lesson HTML: ' + l.file);
        uniqueFile(l.file);
        l.hash = other.get(l.file);
      }
    }
    ensure(keys.size === c.total, 'Plan does not cover the current checklist.');
    const updates = [];
    const examKeys = new Set();
    for (const group of catalog.exams) {
      identity(group);
      ensure(group.files.length && !examKeys.has(group.key), 'Duplicate or empty exam group.');
      examKeys.add(group.key);
      for (const file of group.files) {
        uniqueFile(file);
        const e = exams.find(e => e.file === file && e.key === group.key);
        ensure(e, 'Invalid exam mapping: ' + file);
        updates.push({file, before:e.html, after:integrateExam(e.html,catalog.id,group.id)});
      }
    }
    ensure(exams.length === updates.length, 'Plan must cover all published exam files.');
    const json = JSON.stringify(catalog).replace(/</g,'\\u003c');
    const html = asset('index.html').replace('/* PALETTE */', () => palette)
      .replace('/* CATALOG */', () => json).replace('/* RUNTIME */', () => asset('index.js'));
    for (const u of updates) if (u.before !== u.after) io.writeText(u.file,u.after);
    if (!exists('index.html') || io.readText('index.html') !== html) io.writeText('index.html',html);
    return {index:io.local('index.html'), modules:catalog.modules.length, lessons:keys.size, exams:examKeys.size, examFiles:updates.length};
  });
}
try { console.log(JSON.stringify(main(),null,2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
