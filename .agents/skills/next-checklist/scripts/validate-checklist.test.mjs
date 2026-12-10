import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const library = fileURLToPath(new URL('../../../../', import.meta.url));
const workspace = path.join(library, '.work/tests');

const outline = `# Introductory Statistics

Language: en-US
Audience: Beginners.
Prerequisites: Basic arithmetic.
Sources: S1 — supplied outline, sections A and B (synthetic test source).
Coverage: Two source sections mapped to two core lessons; no exclusions or supplements.
Create lessons with [next-lesson](../.agents/skills/next-lesson/SKILL.md).

## 01 - Describing Data

- [ ] 01.01 - Compare measures of central tendency
  - Source: S1, section A.
  - Scope: Compare mean and median with outliers.
- [ ] 01.02 - Interpret dispersion
  - Source: S1, section B.
  - Scope: Interpret range and standard deviation.
  - Dependencies: 01.01
`;

async function fixture(t) {
  fs.mkdirSync(workspace, { recursive: true });
  const root = fs.mkdtempSync(path.join(workspace, 'checklist-'));
  t.after(() => {
    const resolved = fs.realpathSync(root);
    const relative = path.relative(fs.realpathSync(workspace), resolved);
    assert(relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
    fs.rmSync(resolved, { recursive: true });
  });
  // Copy both skills into a private library so production courses and state stay untouched.
  for (const skill of ['next-checklist', 'next-lesson']) {
    fs.cpSync(path.join(library, '.agents/skills', skill), path.join(root, '.agents/skills', skill), { recursive: true });
  }
  const scripts = path.join(root, '.agents/skills/next-checklist/scripts');
  const { validateChecklist } = await import(pathToFileURL(path.join(scripts, 'validate-checklist.mjs')));
  const consumer = await import(pathToFileURL(path.join(root, '.agents/skills/next-lesson/scripts/context.mjs')));
  const write = (text = outline, name = 'Statistics') => {
    const folder = path.join(root, name);
    fs.mkdirSync(folder, { recursive: true });
    const file = path.join(folder, 'checklist.md');
    fs.writeFileSync(file, text);
    return file;
  };
  return { root, write, validate: validateChecklist, consumer, cli: path.join(scripts, 'validate-checklist.mjs') };
}

test('new text-source course reaches the actual consumer unchanged, including dependencies', async t => {
  const f = await fixture(t), file = f.write();
  const before = fs.readFileSync(file);
  const result = f.validate(file);
  assert.equal(result.status, 'passed', JSON.stringify(result));
  assert.deepEqual([result.modules, result.lessons, result.core, result.supplementary], [1, 2, 2, 0]);
  const topic = f.consumer.topic(file, '01.02');
  assert.equal(topic.selected.status, 'pending');
  assert.equal(topic.referenced_topics[0].id, '01.01');
  assert.match(topic.general_guidance, /S1/);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['checklist.md']);
  assert(!fs.existsSync(path.join(f.root, '.work')));
});

test('PDF exam provenance preserves duplicates and labels supplementary reinforcement', async t => {
  const f = await fixture(t);
  const text = outline.replace('Language:', 'Exam: EX-101\nVersion: 1.0\nLanguage:')
    .replace('S1 — supplied outline, sections A and B (synthetic test source).', 'S1 — fixture.pdf, printed page 3 / PDF page 5; synthetic exam guide.')
    .replace('Two source sections mapped to two core lessons; no exclusions or supplements.', 'Two repeated bullet occurrences in objective 2.1 map to one core lesson; one supplementary lesson.')
    .replace('Source: S1, section A.', 'Exam: S1, objective 2.1, positional bullets 1 and 3 (duplicate).')
    .replace('Source: S1, section B.', 'Source: Reinforces 01.01; adds no official requirement.\n  - Type: Supplementary\n  - Rationale: Practice the interpretation established in 01.01.');
  const file = f.write(text);
  const result = f.validate(file);
  assert.equal(result.status, 'passed', JSON.stringify(result));
  assert.deepEqual([result.core, result.supplementary], [1, 1]);
  const first = f.consumer.topic(file, '01.01');
  assert.match(first.selected.metadata, /bullets 1 and 3/);
  assert.equal(first.course.exam, 'EX-101');
});

test('URL provenance and nested destinations survive BOM/CRLF and CLI use outside the library', async t => {
  const f = await fixture(t);
  const text = '\ufeff' + outline.replace('../.agents/', '../../.agents/').replace('SKILL.md)', 'SKILL.md "Create lessons")').replace('S1 — supplied outline, sections A and B (synthetic test source).',
    'S1 — https://example.org/syllabus (synthetic link; not consulted).').replaceAll('\n', '\r\n');
  const file = f.write(text, 'Courses/Statistics');
  const result = spawnSync(process.execPath, [f.cli, 'Courses/Statistics/checklist.md'], { cwd: workspace, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.equal(JSON.parse(result.stdout).lessons, 2);
  assert.equal(fs.readFileSync(file, 'utf8'), text);
});

test('rejects progress, lost metadata, hidden lessons, malformed modules and ambiguous dependencies', async t => {
  const f = await fixture(t);
  const cases = [
    [outline.replace('](../.agents/', '](../../.agents/'), /relative link/],
    [outline.replace('[next-lesson]', 'next-lesson'), /relative link/],
    [outline.replace(/\[next-lesson\]\([^)]+\)/, '<!-- $& -->'), /relative link/],
    [outline.replace(/\[next-lesson\]\([^)]+\)/, '`$&`'), /relative link/],
    [outline.replace('[ ]', '[O]'), /pending/],
    [outline.replace('[ ]', '[X]'), /pending/],
    [outline.replace('01.02 -', '01.01 -'), /Duplicate topic ID/],
    [outline.replace('Scope: Compare mean and median with outliers.', 'Scope: '), /Scope/],
    [outline.replace('Source: S1, section A.', 'Note: First section.'), /Source or Exam/],
    [outline.replace('- [ ] 01.02', '  - [ ] 01.02'), /nested task/],
    [outline + '\n```markdown\n- [ ] 02.01 - Hidden lesson\n```\n', /fenced/],
    [outline.replace('01.02 -', '02.01 -'), /module number/],
    [outline + '\n## 02 - Empty\n', /Empty/],
    [outline.replace('- [ ] 01.02', '## 01 - Another module\n- [ ] 01.02'), /Duplicate module/],
    [outline.replace('Dependencies: 01.01', 'Dependencies: 09.01'), /unknown/],
    [outline.replace('Dependencies: 01.01', 'Dependencies: 01.02'), /precede/],
    [outline.replace('Scope: Compare', 'Dependencies: 01.02\n  - Scope: Compare'), /precede/],
    [outline.replace('Dependencies: 01.01', 'Dependencies: 01.01, 01.01'), /duplicate dependency/],
    [outline.replace('Language: en-US', 'Language: pt-BR'), /en-US/],
    [outline.replace('Source: S1, section B.', 'Source: Reinforces 01.01.\n  - Type: Supplementary'), /Rationale/],
    [outline.replace('Source: S1, section B.', 'Exam: 2.1'), /Exam baseline/],
    [outline.replace('Interpret dispersion', 'Interpret dispersion?'), /filename-safe/]
  ];
  for (const [text, expected] of cases) {
    const file = f.write(text);
    const result = f.validate(file);
    assert.equal(result.status, 'failed', text);
    assert.match(result.errors.join('\n'), expected);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
  }
});

test('refuses paths outside the library, hidden courses, root-level files and missing input', async t => {
  const f = await fixture(t);
  for (const file of [path.join(f.root, '..', 'outside.md'), f.write(outline, '.hidden'), path.join(f.root, 'checklist.md')]) {
    const result = f.validate(file);
    assert.equal(result.status, 'failed');
    assert.match(result.errors.join(), /inside|own course folder/);
  }
  const missing = spawnSync(process.execPath, [f.cli], { encoding: 'utf8' });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /one checklist path/);
});

test('create writes a draft exclusively in a new or empty course and guards its destination', async t => {
  const f = await fixture(t);
  const draft = path.join(f.root, 'draft.md');
  const run = dest => spawnSync(process.execPath, [f.cli, 'create', dest, draft], { cwd: workspace, encoding: 'utf8' });
  fs.writeFileSync(draft, outline);
  for (const dest of ['New', 'Empty']) {
    if (dest === 'Empty') fs.mkdirSync(path.join(f.root, dest));
    assert.equal(run(dest).status, 0);
    const file = path.join(f.root, dest, 'checklist.md');
    assert.equal(fs.readFileSync(file, 'utf8'), outline);
    assert.equal(run(dest).status, 1);
    assert.equal(fs.readFileSync(file, 'utf8'), outline);
  }
  fs.mkdirSync(path.join(f.root, 'Occupied'));
  fs.writeFileSync(path.join(f.root, 'Occupied', 'lesson.html'), 'existing lesson');
  for (const dest of ['Occupied', '.', '.hidden', '../outside']) {
    assert.equal(run(dest).status, 1);
  }
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'Occupied')), ['lesson.html']);
  fs.symlinkSync(workspace, path.join(f.root, 'Link'), 'junction');
  assert.equal(run('Link/Should-not-exist').status, 1);
  assert(!fs.existsSync(path.join(workspace, 'Should-not-exist')));
  fs.writeFileSync(draft, outline.replace('../.agents/', '../../.agents/'));
  assert.equal(run('Courses/Nested').status, 0);
});

test('failed CLI validation is nonzero and preserves existing progress', async t => {
  const f = await fixture(t), file = f.write(outline.replace('[ ]', '[X]'));
  const before = fs.readFileSync(file);
  const result = spawnSync(process.execPath, [f.cli, file], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).status, 'failed');
  assert.deepEqual(fs.readFileSync(file), before);
});
