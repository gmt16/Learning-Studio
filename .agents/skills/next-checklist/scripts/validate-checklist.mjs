import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectChecklist } from '../../next-lesson/scripts/checklist.mjs';
import { ensure, libraryIO, libraryRoot, safeName } from '../../next-lesson/scripts/io.mjs';

export const reviewRequired = [
  'Verify every source requirement against the lesson mapping and coverage summary.',
  'Check source access, locators, version boundaries and teaching references.',
  'Review English, lesson size, scope overlap and supplementary rationale.'
];

const lessonSkill = fileURLToPath(new URL('../../next-lesson/SKILL.md', import.meta.url));

export function createChecklist(destination, draft) {
  const folder = libraryIO.local(destination);
  // Walk from the library so existing junctions are checked before creating descendants.
  const parts = libraryIO.relative(folder).split('/');
  for (const name of parts) {
    ensure(!name.startsWith('.') && safeName(name) === name, 'Use a visible, filename-safe course directory.');
  }
  const bytes = fs.readFileSync(draft);
  new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  let current = libraryRoot;
  for (const part of parts) {
    current = libraryIO.local(path.join(current, part));
    fs.mkdirSync(current, { recursive: true });
    const resolved = fs.realpathSync(libraryIO.local(current));
    ensure(!libraryIO.relative(resolved).split('/').some(name => name.startsWith('.')), 'Course resolves inside a hidden directory.');
  }
  ensure(fs.readdirSync(folder).length === 0, 'Choose an empty or new course directory: ' + folder);
  const checklist = libraryIO.local(path.join(folder, 'checklist.md'));
  fs.writeFileSync(checklist, bytes, { flag: 'wx' });
  return validateChecklist(checklist);
}

// Read-only creation-profile checks. The consumer parser owns Markdown semantics.
export function validateChecklist(input) {
  const errors = [], warnings = [];
  let state;
  try { state = inspectChecklist(input); }
  catch (error) {
    return { status: 'failed', errors: [error.message], warnings, review_required: reviewRequired };
  }
  const require = (condition, message) => { if (!condition) errors.push(message); };
  const field = (text, name) => {
    const matches = [...text.matchAll(new RegExp('^[ \\t]*(?:- )?' + name + ':[ \\t]*([^\\r\\n]*)\\r?$', 'gm'))];
    require(matches.length <= 1, 'Duplicate ' + name + ' field.');
    return matches[0]?.[1]?.trim();
  };
  const filenameSafe = (name, label) => {
    try { require(safeName(name) === name, label + ' needs filename-safe text: ' + name); }
    catch (error) { errors.push(label + ': ' + error.message); }
  };
  require(path.basename(state.checklist) === 'checklist.md', 'Name the output checklist.md.');
  for (const part of path.relative(libraryRoot, path.dirname(state.checklist)).split(path.sep)) {
    filenameSafe(part, 'Course directory');
  }

  const lines = state.text.split(/\r\n|\n|\r/);
  require(lines.filter(line => /^#\s/.test(line)).length === 1 && /^# \S.*$/m.test(state.general_guidance),
    'Put one nonempty # course title before the modules.');
  for (const name of ['Audience', 'Prerequisites', 'Sources', 'Coverage']) {
    require(Boolean(field(state.general_guidance, name)), 'Missing nonempty header field: ' + name + '.');
  }
  require(field(state.general_guidance, 'Language') === 'en-US', 'Set Language: en-US before the modules.');

  const folder = path.dirname(state.checklist);
  const header = state.general_guidance.replace(/<!--[\s\S]*?(?:-->|$)|(`+)[\s\S]*?\1/g, ' ');
  const links = header.matchAll(/(?<![!\\])\[[^\]\n]+\]\(\s*(?:<([^>\n]+)>|([^\s)]+))(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?[ \t]*\)/g);
  const linksToLesson = [...links].some(match => {
    const href = match[1] ?? match[2];
    return !path.isAbsolute(href) && path.relative(path.resolve(folder, href), lessonSkill) === '';
  });
  require(linksToLesson, 'Include a relative link to next-lesson in the header: ' + path.relative(folder, lessonSkill).split(path.sep).join('/'));

  const headings = lines.filter(line => /^##\s/.test(line));
  const moduleNumbers = new Set();
  for (const line of headings) {
    const heading = line.match(/^## (\d{2,}) - (\S.*)$/);
    require(Boolean(heading) && Number(heading?.[1]) > 0, 'Use numbered modules: ## 01 - Module title.');
    if (!heading) continue;
    require(!moduleNumbers.has(heading[1]), 'Duplicate module number: ' + heading[1]);
    moduleNumbers.add(heading[1]);
    const section = line.slice(3);
    filenameSafe(section, 'Module');
    require(state.items.some(item => item.section === section), 'Empty or unrecognized module: ' + section);
  }
  require(headings.length > 0, 'Group every lesson in a numbered module.');
  for (const line of lines) {
    require(!/^\s*(?:`{3,}|~{3,})/.test(line), 'Generated checklists must not contain fenced examples.');
    require(!/^#{3,}\s/.test(line), 'Use only the course title and ## module headings.');
    if (/^\s*[-*+]\s+\[[^\]]\]/.test(line)) {
      require(/^- \[ \] \d{2,}\.\d{2,} - \S/.test(line),
        'Use top-level pending lessons: - [ ] 01.01 - Title; no nested task checkboxes.');
    }
  }

  const positions = new Map(state.items.map((item, index) => [item.id, index]));
  let supplementary = 0;
  state.items.forEach((item, index) => {
    const label = item.id + ': ';
    require(!item.checked && !item.reserved, label + 'new lessons must be pending.');
    const topic = item.topic.match(/^(\d{2,})\.(\d{2,}) - (\S.*)$/);
    require(Boolean(topic) && Number(topic?.[2]) > 0, label + 'use an explicit NN.NN - Title.');
    const module = item.section.match(/^(\d{2,}) - /);
    require(Boolean(module) && topic?.[1] === module?.[1], label + 'ID must match its module number.');
    filenameSafe(item.topic, 'Topic');
    require(Boolean(field(item.metadata, 'Scope')), label + 'missing nonempty Scope.');
    const source = field(item.metadata, 'Source'), exam = field(item.metadata, 'Exam');
    require(Boolean(source || exam), label + 'missing Source or Exam mapping.');
    if (exam) require(Boolean(field(state.general_guidance, 'Exam')), label + 'Exam mapping needs a header Exam baseline.');
    const type = field(item.metadata, 'Type');
    require(type === undefined || type === 'Core' || type === 'Supplementary', label + 'Type must be Core or Supplementary.');
    if (type === 'Supplementary') {
      supplementary++;
      require(Boolean(source), label + 'supplementary lesson needs a Source relationship.');
      require(Boolean(field(item.metadata, 'Rationale')), label + 'supplementary lesson needs a Rationale.');
    }
    const dependencies = field(item.metadata, 'Dependencies');
    if (dependencies !== undefined) {
      const ids = dependencies.split(',').map(id => id.trim());
      require(new Set(ids).size === ids.length, label + 'duplicate dependency.');
      for (const id of ids) {
        require(/^\d{2,}\.\d{2,}$/.test(id) && positions.has(id), label + 'unknown or invalid dependency: ' + id);
        if (positions.has(id)) require(positions.get(id) < index, label + 'dependency must precede the lesson: ' + id);
      }
    }
    if (item.html_path.length >= 240) warnings.push(label + 'generated HTML path is long; consider shorter names.');
  });

  return {
    status: errors.length ? 'failed' : 'passed', checklist: state.checklist,
    course: state.course, modules: headings.length, lessons: state.total,
    core: state.total - supplementary, supplementary,
    errors: [...new Set(errors)], warnings, review_required: reviewRequired
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length === 1 && ['--help', 'help'].includes(args[0])) {
    console.log('Usage: node validate-checklist.mjs <course-folder/checklist.md>\n       node validate-checklist.mjs create <course-folder> <draft.md>\nCourse paths resolve from the library. The draft path resolves from the working directory.');
  } else {
    try {
      const create = args[0] === 'create' && args.length === 3;
      ensure(create || args.length === 1, 'Provide one checklist path or use create <course-folder> <draft.md>. Use --help for usage.');
      const result = create ? createChecklist(args[1], args[2]) : validateChecklist(args[0]);
      console.log(JSON.stringify(result, null, 2));
      if (result.status !== 'passed') process.exitCode = 1;
    } catch (error) {
      console.error(JSON.stringify({ status: 'failed', errors: [error.message] }));
      process.exitCode = 1;
    }
  }
}
