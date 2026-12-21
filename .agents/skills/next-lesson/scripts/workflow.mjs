import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { next, complete, reopen, inspectChecklist, selectionHash } from './checklist.mjs';
import { courseIO, libraryIO, sha256, ensure, sameHashes } from './io.mjs';
import { serializeAnki, validateAnki } from './anki.mjs';
import { glossaryFile, readGlossary, mergeEntries, glossaryMarkdown } from './glossary.mjs';
import { inspectLessonQuality, inspectCustomCoverage } from './lesson-quality.mjs';
import { renderLesson, english } from './lesson.mjs';
import { validateHTMLFile } from './validate.mjs';

export function createWorkflow(checklistInput) {
const io = courseIO(checklistInput);
const { root, local, relative, readText, readJSON, writeText, writeJSON, digest, locked } = io;
const canonicalChecklist = relative(io.checklist);
const stamp = () => new Date().toISOString();
const requiredAreas = ['technical', 'html_code', 'quiz', 'anki_content'];
const topicDir = id => { ensure(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}$/.test(id) && !/\.\.$/.test(id), 'Use the selected topic ID, e.g. 03.01.'); return local('.work/' + id); };

function locate(id) {
  const dir = topicDir(id);
  const candidates = ['state.json', 'review-state.json', id + '-state.json'].map(name => local(path.join(dir, name))).filter(file => fs.existsSync(file));
  ensure(candidates.length === 1, candidates.length ? 'Ambiguous continuity records; inspect callers before migration.' : 'Continuity record missing; recover the original selection, never reserve another topic.');
  return candidates[0];
}

function active(state, allowComplete = false) {
  ensure(state.automation?.version === 2, 'Legacy state: inspect records and use adopt before revising.');
  ensure(state.checklist === canonicalChecklist, 'Unexpected checklist.');
  const inspected = inspectChecklist(local(state.checklist));
  ensure(selectionHash(inspected, state.id) === state.selection_sha256, 'Checklist content or selection hash changed; stop.');
  const selected = inspected.items.find(item => item.id === state.id);
  ensure(selected && (selected.reserved || (allowComplete && selected.checked)), 'Topic is not reserved. Inspect interrupted or reassigned work.');
  ensure(local(state.html_path) === local(selected.html_path), 'State destination does not match selected lesson.');
  ensure(state.topic === selected.topic && state.module === selected.section, 'State topic/module does not match checklist.');
  return selected;
}

function revisionSelection(state) {
  ensure(state.automation?.version === 2, 'Legacy state: inspect records and use adopt before revising.');
  ensure(state.checklist === canonicalChecklist, 'Unexpected checklist.');
  const inspected = inspectChecklist(local(state.checklist));
  const selected = inspected.items.find(item => item.id === state.id);
  ensure(selected && (selected.reserved || selected.checked), 'Topic is not reserved or complete. Inspect interrupted or reassigned work.');
  ensure(local(state.html_path) === local(selected.html_path), 'State destination does not match selected lesson.');
  return { selected, selection_sha256: selectionHash(inspected, state.id) };
}

function files(state) {
  return { html: state.html_path, basic: state.anki_paths?.basic, cloze: state.anki_paths?.cloze };
}
function hashes(state) { return Object.fromEntries(Object.entries(files(state)).map(([key, file]) => [key, digest(file)])); }
function lessonLog(id) { return relative(path.join(topicDir(id), 'log.md')); }
function log(state, summary) {
  ensure(typeof summary === 'string' && summary.trim(), 'Provide an evidenced event summary.');
  const file = lessonLog(state.id);
  locked(file + '.lock', () => {
    const before = fs.existsSync(local(file)) ? readText(file) : '# Lesson activity\n';
    writeText(file, before + '\n- ' + stamp() + ' [' + state.id + '] ' + summary.replace(/[\r\n]+/g, ' ') + '\n');
  });
}
function migrateLog(state) {
  const dest = lessonLog(state.id);
  if (state.log_path !== dest) {
    const htmlDir = path.dirname(local(state.html_path));
    const adjacent = path.join(htmlDir, '.work', 'log.md');
    const old = state.log_path && local(state.log_path);
    if (old) local(old, old === adjacent ? path.dirname(adjacent) : topicDir(state.id));
    if (old && fs.existsSync(old)) {
      const marker = 'Imported legacy log ' + state.id + ' [' + digest(old) + ']';
      locked(dest + '.lock', () => {
        const existing = fs.existsSync(local(dest)) ? readText(dest) : '# Lesson activity\n';
        if (existing.includes(marker)) return;
        // A flat lesson's old module log may also contain other lessons' history.
        const shared = old === adjacent && path.dirname(htmlDir) === root;
        const history = shared ? 'Historical module log: ' + relative(old) : readText(old);
        writeText(dest, existing + '\n' + marker + '\n\n' + history + '\n');
      });
    }
    state.log_path = dest;
  }
  if (state.research_incidents?.length) {
    state.research_blocks ??= [];
    for (const event of state.research_incidents) {
      if (event.impact === 'severe' && event.status !== 'resolved') state.research_blocks.push(event.id);
    }
  }
  delete state.research_incidents;
}
function withGlossary(additions, action) {
  return locked(glossaryFile + '.lock', () => {
    const current = readGlossary(io), entries = mergeEntries(current, additions);
    const result = action(entries);
    if (!fs.existsSync(local(glossaryFile)) || JSON.stringify(entries) !== JSON.stringify(current)) writeText(glossaryFile, glossaryMarkdown(entries));
    return result;
  });
}
function verifyGlossary(state) {
  const html = readText(state.html_path), entries = readGlossary(io);
  inspectLessonQuality(html, entries, state.language ?? 'en-US', state.reference_format ?? 1);
  if (state.author_input) {
    const source = readJSON(local(state.author_input, topicDir(state.id)));
    ensure(renderLesson(state, source, entries, state.quiz_contract ?? 1, state.reference_format ?? 1) === html, 'Saved HTML differs from its current author input or course glossary. Render again and reconcile cards.');
  } else inspectCustomCoverage(html, entries, state.language ?? 'en-US');
}
function save(filename, state) { state.updated_at = stamp(); writeJSON(filename, state); }
function invalidate(state, reason, keepValidation = false) {
  const a = state.automation;
  if (a.validation || a.review || a.content_review) {
    state.workflow_history ??= [];
    state.workflow_history.push({ at: stamp(), reason, validation: a.validation, content_review: a.content_review, review: a.review });
  }
  for (const key of ['validation', 'review', 'content_review']) {
    if (key !== 'validation' || !keepValidation) delete a[key];
  }
  state.review_status = 'pending_validation';
}
function summary(state, filename) {
  const current = {}, missing = [];
  for (const [key, file] of Object.entries(files(state))) {
    try { current[key] = digest(file); } catch (error) { missing.push({ file: key, reason: error.message }); }
  }
  return {
    id: state.id, topic: state.topic, module: state.module, metadata: state.metadata ?? { exam: state.exam, scope: state.scope },
    state_path: relative(filename), current_stage: state.current_stage, files: files(state), sha256: current,
    missing, card_counts: state.card_counts, title: state.automation?.title,
    review: state.automation?.review, review_matches_files: sameHashes(state.automation?.content_review?.sha256, current),
    research_blocked: !!state.research_blocks?.length,
    legacy: state.automation?.version !== 2,
    limitations: state.automation?.content_review?.limitations ?? [],
    log_path: state.log_path
  };
}

function withSelection(chat, action) {
  ensure(typeof chat === 'string' && chat.trim(), 'Provide the current stable chat ID.');
  const pointer = libraryIO.local('.work/chat-bindings/' + sha256(chat) + '.json');
  return libraryIO.locked(pointer + '.lock', () => {
    const checklist = libraryIO.relative(io.checklist);
    const prior = fs.existsSync(pointer) ? libraryIO.readJSON(pointer) : undefined;
    const remembered = prior?.checklist === checklist ? prior.id : undefined;
    function remember(id, filename) {
      if (id !== remembered) libraryIO.writeJSON(pointer, { id, checklist, state_path: libraryIO.relative(filename) });
    }
    return action(remembered, remember);
  });
}

function start(invocation, target) {
  return withSelection(invocation, (remembered, remember) => {
    const id = target ?? remembered;
    if (id !== undefined && id !== '--next') {
      const filename = locate(id), state = readJSON(filename);
      ensure(state.id === id, 'Saved lesson ID does not match the selected topic.');
      active(state, true);
      remember(id, filename);
      if (state.log_path !== lessonLog(state.id)) {
        return mutate(state.id, (current, file) => {
          save(file, current);
          return { status: 'resumed', ...summary(current, file) };
        }, true);
      }
      return { status: 'resumed', ...summary(state, filename) };
    }
    let filename, state;
    const result = next(io.checklist, selected => {
      const dir = topicDir(selected.id);
      local(selected.html_path);
      ensure(!fs.existsSync(dir) || fs.readdirSync(dir).length === 0, 'Existing topic work requires inspection before reuse; nothing was reserved.');
      filename = local(path.join(dir, 'state.json'));
      state = {
        id: selected.id, topic: selected.topic, module: selected.module, metadata: selected.metadata, course: selected.course,
        checklist: relative(selected.checklist), html_path: relative(selected.html_path), selection_sha256: selected.selection_sha256,
        quiz_contract: 2, current_stage: 'reservation_prepared', research_blocks: [], log_path: lessonLog(selected.id),
        automation: { version: 2, invocation, title: { intended: selected.topic, status: 'pending' } }
      };
      // Journal first: a crash can leave a visible prepared record, never a second selection on retry.
      remember(selected.id, filename);
      save(filename, state);
    });
    if (result.status !== 'reserved') return result;
    state.current_stage = 'reserved'; save(filename, state);
    log(state, 'Reserved. Research and authoring pending.');
    return { ...result, ...summary(state, filename) };
  });
}

function status(id) {
  const filename = locate(id), state = readJSON(filename);
  const result = summary(state, filename);
  try { active(state, true); result.selection_valid = true; }
  catch (error) { result.selection_valid = false; result.blocker = error.message; }
  return result;
}

function mutate(id, action, allowComplete = false, skipActive = false) {
  return locked(path.join(topicDir(id), '.workflow.lock'), () => {
    const filename = locate(id), state = readJSON(filename);
    if (!skipActive) active(state, allowComplete);
    migrateLog(state);
    try { return action(state, filename); }
    catch (error) { log(state, 'Workflow step failed. ' + error.message); throw error; }
  });
}

function adopt(input) {
  const filename = local(input), original = readJSON(filename);
  ensure(filename === locate(original.id), 'Adopt the existing topic continuity record in place.');
  return locked(path.join(topicDir(original.id), '.workflow.lock'), () => {
    const state = readJSON(filename);
    ensure(state.automation?.version !== 2, 'State already uses this workflow.');
    const canonical = local(state.checklist);
    ensure(canonical === local(canonicalChecklist), 'Legacy checklist does not belong to this project.');
    state.checklist = relative(canonical); state.html_path = relative(local(state.html_path));
    state.module ??= inspectChecklist(canonical).items.find(item => item.id === state.id)?.section;
    state.log_path ??= lessonLog(state.id);
    if (state.anki_paths) for (const key of ['basic', 'cloze']) state.anki_paths[key] = relative(local(state.anki_paths[key]));
    state.legacy_workflow = state.automation;
    state.automation = { version: 2, title: { intended: state.topic, status: 'unverified' } };
    state.course = inspectChecklist(canonical).course;
    active(state, true); // Preserve original selection; checklist edits require explicit migration.
    migrateLog(state);
    const backup = local(path.join(topicDir(state.id), 'state-before-workflow-' + randomUUID() + '.json'));
    writeText(backup, readText(filename));
    state.current_stage = 'resumed_pending_validation';
    save(filename, state);
    log(state, 'Legacy record preserved. Revalidate all three files.');
    return { status: 'adopted', backup: relative(backup), ...summary(state, filename) };
  });
}

function record(id, input) {
  return mutate(id, (state, filename) => {
    const event = input === '-' ? JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '')) : readJSON(input);
    ensure(typeof event.summary === 'string' && event.summary.trim(), 'Event needs summary.');
    if (event.kind === 'title') {
      ensure(['succeeded', 'failed', 'unavailable'].includes(event.status), 'Record the observed title-tool result.');
      state.automation.title = { intended: state.topic, status: event.status, at: stamp() };
    } else if (event.kind === 'research') {
      ensure(event.incident && typeof event.incident === 'object' && event.incident.url && event.incident.error && event.incident.status, 'Research incident needs url/query, observed error and resolution status.');
      ensure(['none', 'minor', 'severe'].includes(event.incident.impact) && typeof event.incident.impact_reason === 'string' && event.incident.impact_reason.trim(), 'Research incidents need impact (none/minor/severe) and impact_reason.');
      ensure(Object.keys(event.incident).every(key => ['id', 'url', 'error', 'status', 'http_status', 'impact', 'impact_reason'].includes(key)), 'Unsupported research incident field.');
      event.summary += ' | ' + event.incident.url + ' | ' + (event.incident.http_status ?? event.incident.error) + ' | impact=' + event.incident.impact + ': ' + event.incident.impact_reason;
      invalidate(state, 'Research evidence/impact updated');
      const key = event.incident.id ?? sha256(event.incident.url + '\0' + (event.incident.http_status ?? event.incident.error)).slice(0, 16);
      const blocks = new Set(state.research_blocks ?? []);
      if (event.incident.impact === 'severe' && event.incident.status !== 'resolved') blocks.add(key);
      else blocks.delete(key);
      state.research_blocks = [...blocks];
      event.summary += ' | ' + event.incident.status + ' | ' + key + ' | ' + event.incident.error;
    } else if (event.kind === 'html') {
      const html = readText(state.html_path);
      ensure(/<!doctype\s+html\s*>/i.test(html) && /<\/html\s*>\s*$/i.test(html), 'Save a complete HTML before proceeding to Anki.');
      const language = event.language ?? 'en-US';
      withGlossary(event.glossary ?? [], entries => {
        inspectLessonQuality(html, entries, language);
        inspectCustomCoverage(html, entries, language);
      });
      state.reference_format = 2;
      state.quiz_contract = 2;
      state.language = language;
      delete state.author_input;
      invalidate(state, 'HTML saved/revised');
      state.html_sha256 = digest(state.html_path); state.current_stage = 'html_saved'; state.anki_status = 'pending_generation_or_reconciliation';
    } else if (event.kind === 'reconciliation') {
      const report = local(event.report, topicDir(id)); ensure(readText(report).trim(), 'Reconciliation needs a substantive report.');
      invalidate(state, 'Card impact reviewed after HTML revision');
      state.anki_source_html_sha256 = digest(state.html_path);
      state.anki_reconciliation = { report: relative(report), report_sha256: digest(report), html_sha256: state.anki_source_html_sha256, summary: event.summary };
      state.current_stage = 'anki_saved';
    } else {
      ensure(['milestone', 'interruption'].includes(event.kind), 'Unknown event kind.');
      if (event.kind === 'interruption') state.interruption = { at: stamp() };
    }
    save(filename, state); log(state, event.summary);
    return { status: 'recorded', ...summary(state, filename) };
  });
}

function renderHTML(id, input) {
  return mutate(id, (state, filename) => {
    const source = readJSON(input);
    // A retry may replay a saved, pre-contract lesson. Explicit revision selects the new contract.
    const contract = state.quiz_contract ?? (state.author_input && state.html_sha256 ? 1 : 2);
    const referenceFormat = state.reference_format ?? (state.html_sha256 ? 1 : 2);
    const html = withGlossary(source.glossary ?? [], entries => {
      const output = renderLesson(state, source, entries, contract, referenceFormat);
      inspectLessonQuality(output, entries, source.language, referenceFormat);
      return output;
    });
    state.reference_format = referenceFormat;
    state.quiz_contract = contract;
    state.author_input = relative(path.join(topicDir(id), 'lesson.json'));
    if (local(input) !== local(state.author_input)) writeJSON(state.author_input, source);
    state.language = source.language ?? 'en-US';
    invalidate(state, 'HTML generated/revised'); save(filename, state);
    writeText(state.html_path, html);
    state.html_sha256 = digest(state.html_path); state.current_stage = 'html_saved'; state.anki_status = 'pending_generation_or_reconciliation';
    save(filename, state); log(state, 'Lesson HTML saved. Generate both Anki files.');
    return { status: 'html_saved', html_path: state.html_path, html_sha256: state.html_sha256 };
  });
}

function writeAnki(id, input) {
  return mutate(id, (state, filename) => {
    const notes = readJSON(input), sourceHash = digest(state.html_path);
    ensure(notes.html_sha256 === sourceHash, 'Notes must identify the exact saved HTML whose complete lesson content was read.');
    const output = serializeAnki(notes, state.session_name);
    const destinations = { basic: `Anki Flashcards/Basic_${output.session}.txt`, cloze: `Anki Flashcards/Cloze_${output.session}.txt` };
    for (const kind of ['basic', 'cloze']) {
      local(destinations[kind]);
      if (fs.existsSync(local(destinations[kind]))) ensure(state.anki_paths?.[kind] && local(state.anki_paths[kind]) === local(destinations[kind]), 'Output already exists without ownership in this topic state; inspect before reuse.');
    }
    invalidate(state, 'Anki generated/revised'); state.current_stage = 'anki_writing'; save(filename, state);
    state.session_name = output.session; state.anki_paths = destinations;
    // Save ownership before file writes, so an interrupted pair can be retried safely.
    save(filename, state);
    writeText(destinations.basic, output.basic); writeText(destinations.cloze, output.cloze);
    ensure(digest(state.html_path) === sourceHash, 'HTML changed while saving Anki; validate and reconcile before review.');
    state.anki_source_html_sha256 = sourceHash; state.card_counts = output.card_counts;
    state.current_stage = 'anki_saved'; state.anki_status = 'pending_validation';
    save(filename, state); log(state, 'Basic and Cloze files saved. Validation pending.');
    return { status: 'anki_saved', paths: destinations, card_counts: output.card_counts, warnings: output.warnings };
  });
}

function validateState(state, filename) {
  const report = { status: 'failed', at: stamp(), errors: [], limitations: [] };
  try {
    report.sha256 = hashes(state);
    report.anki = validateAnki(state, io);
    verifyGlossary(state);
    Object.assign(report, validateHTMLFile(local(state.html_path), state.language, state.quiz_contract ?? 1));
    ensure(sameHashes(report.sha256, hashes(state)), 'Files changed during validation.');
    report.status = 'passed';
    report.limitations = [...report.html.limitations, ...report.quiz.limitations];
  } catch (error) { report.errors.push(error.message); }
  const reportPath = local(path.join(topicDir(state.id), 'workflow-validation.json'));
  writeJSON(reportPath, report.status === 'failed' ? { status: 'failed', at: report.at, log_path: state.log_path } : report);
  state.automation.validation = { status: report.status, sha256: report.sha256, report: relative(reportPath), report_sha256: digest(reportPath) };
  if (report.status === 'passed') {
    state.card_counts = report.anki.card_counts; state.deliverable_sha256 = report.sha256;
    state.anki_status = 'structurally_validated'; state.current_stage = 'pending_content_review';
  } else { state.current_stage = 'validation_failed'; }
  save(filename, state);
  log(state, report.status === 'passed' ? 'Automated checks passed. Content review pending.' : 'Validation failed. ' + report.errors.join('; '));
  return { ...report, report_path: relative(reportPath) };
}
const validate = id => mutate(id, validateState);

function recordReview(id, input) {
  return mutate(id, (state, filename) => {
    const review = readJSON(input), current = hashes(state);
    ensure(!state.research_blocks?.length, 'Severe unresolved research gaps block completion.');
    ensure(sameHashes(review.sha256, current), 'Content review must identify the current three file hashes.');
    ensure(Array.isArray(review.blockers) && review.blockers.length === 0, 'Resolve all required verification gaps before marking the content review passed.');
    for (const key of ['limitations', 'omissions', 'corrections']) ensure(Array.isArray(review[key]), 'Provide ' + key + ' (possibly empty).');
    const evidence = {};
    for (const area of requiredAreas) {
      const entry = review.checks?.[area];
      ensure(entry?.status === 'passed', 'Missing completed review: ' + area);
      const report = local(entry.report, topicDir(id));
      const reportText = readText(report);
      ensure(reportText.trim(), 'Empty review report: ' + area);
      if (area === 'quiz' && state.quiz_contract === 2) {
        const rows = [...reportText.matchAll(/^\|\s*Q([1-5])\s*\|\s*([^|\r\n]+?)\s*\|\s*([^|\r\n]+?)\s*\|\s*([^|\r\n]+?)\s*\|\s*$/gm)];
        ensure(rows.length === 5 && new Set(rows.map(row => row[1])).size === 5 &&
          rows.every(row => row.slice(2).every(cell => cell.trim() && !/^(?:…|\.\.\.|TBD|TODO)$/i.test(cell.trim()))),
          'Document Q1 through Q5 with an objective/passage, official source/version and reasoning/distractor evidence in the quiz review table.');
      }
      evidence[area] = { status: 'passed', report: relative(report), report_sha256: digest(report) };
    }
    invalidate(state, 'Content review registered', true);
    state.automation.content_review = { at: stamp(), sha256: current, checks: evidence, blockers: [], limitations: review.limitations, omissions: review.omissions, corrections: review.corrections, provenance: 'Agent-recorded review; scripts verify evidence binding, not technical truth.' };
    save(filename, state); log(state, 'Content review recorded for all three files.');
    return { status: 'content_review_recorded', sha256: current };
  });
}

function reviewEvidence(state, current) {
  const review = state.automation.content_review;
  ensure(sameHashes(review?.sha256, current), 'Technical/content review is missing or stale.');
  for (const area of requiredAreas) {
    const entry = review.checks[area];
    ensure(entry.status === 'passed' && digest(local(entry.report, topicDir(state.id))) === entry.report_sha256, 'Review evidence changed: ' + area);
  }
  return review;
}
function validationEvidence(state, current) {
  verifyGlossary(state);
  const validation = state.automation.validation;
  ensure(validation?.status === 'passed' && sameHashes(validation.sha256, current), 'Automated validation is missing or stale.');
  ensure(digest(validation.report) === validation.report_sha256, 'Validation report changed.');
}

function prepareDelivery(id) {
  return mutate(id, (state, filename) => {
    let report;
    try { validationEvidence(state, hashes(state)); report = readJSON(state.automation.validation.report); }
    catch { report = validateState(state, filename); }
    ensure(report.status === 'passed', 'Automated checks failed; inspect the validation report.');
    const current = hashes(state), content = reviewEvidence(state, current);
    state.automation.review = { prepared_at: stamp(), sha256: current };
    state.current_stage = 'ready_for_delivery';
    save(filename, state);
    return { status: 'ready_for_delivery', ...summary(state, filename), total_label: 'Total flashcards: ' + state.card_counts.total + ' (Basic + Cloze)', omissions: content.omissions, corrections: content.corrections, limitations: [...content.limitations, ...report.limitations] };
  });
}

function finish(id) {
  return mutate(id, (state, filename) => {
    const verify = () => {
      const current = hashes(state);
      reviewEvidence(state, current); validationEvidence(state, current);
      ensure(sameHashes(state.automation.review?.sha256, current), 'Prepare delivery for the current files first.');
      ensure(!state.research_blocks?.length, 'Severe unresolved research gaps block completion.');
    };
    verify();
    const selected = active(state, true);
    if (!selected.checked) complete(local(state.checklist), state.selection_sha256, id, verify);
    if (state.current_stage !== 'completed') {
      state.current_stage = 'completed'; state.review_status = 'validated'; state.completed_at = stamp();
      save(filename, state); log(state, 'Validated and marked [X].');
    }
    return { status: 'marked_complete', ...summary(state, filename) };
  }, true);
}

function revise(id, chatId) {
  return withSelection(chatId, (_, remember) => mutate(id, (state, filename) => {
    ensure(state.id === id, 'Saved lesson ID does not match the selected topic.');
    const { selected, selection_sha256 } = revisionSelection(state);
    remember(id, filename);
    if (selected.checked) reopen(local(state.checklist), selection_sha256, id);
    state.selection_sha256 = selection_sha256;
    state.topic = selected.topic;
    state.module = selected.section;
    state.metadata = selected.metadata;
    state.reference_format = 2;
    state.quiz_contract = 2;
    invalidate(state, 'Requested revision');
    state.automation.title = { intended: selected.topic, status: 'pending' };
    state.current_stage = 'revising'; save(filename, state);
    log(state, 'Requested revision. Reserved until revalidated.');
    return { status: 'revising', ...summary(state, filename) };
  }, true, true));
}

return { start, status, adopt, record, renderHTML, writeAnki, validate, recordReview, prepareDelivery, finish, revise };
}

const help = {
  labels: english,
  start: 'start <current-chat-id> [<topic-id>|--next]: resume an existing ID in any chat, or reserve the next available topic with --next. Omit the selector on retry to resume the last selection for this checklist.',
  status: 'status <topic-id>: read-only reconciliation of records and actual files. Legacy state requires inspection/adopt.',
  adopt: 'adopt <existing-state-json>: preserves a backup and the original selection hash; reserved topics only; renew full-set validation/review.',
  record: { usage: 'record <topic-id> <event-json>', fields: { kind: 'title | research | html | reconciliation | milestone | interruption', summary: 'English by default; pipe operational events via stdin using -', status: 'title only: succeeded | failed | unavailable', incident: 'research only: {url, error, status, http_status?, impact:none|minor|severe, impact_reason}; preserve resolved incidents', report: 'reconciliation only: project-relative report under .work/<id>; explain why HTML changes do not change cards' } },
  'render-html': { usage: 'render-html <topic-id> <lesson-json>', fields: { purpose: 'Purpose text', prerequisites: '[knowledge needed]', objectives: '[observable actions]', glossary: 'New sourced entries only; see references/glossary.md', glossarySourceTitles: 'Map glossary source URLs to verified page titles, including reused definitions', language: 'en-US by default; only override on explicit request with translated labels', subtitle: 'Plain text', version_note: 'Learner-facing applicability only', sections: '[{id, title (without number), html}]; include selected Exam/Scope and all required teaching content', references: '[{id, title, url, note}]; sources actually used, with version boundaries', questions: '[{prompt, options:[text], correct:[A,...], explanations:[one per option], section:section-id, references:[ref-id], scenario:boolean, difficulty:Easy|Medium|Hard, exhibit?:plain multiline text}]; five en-US items with correct counts 1/1/2/3/4 and difficulty counts 1/2/2' }, note: 'Optional shared renderer; content and explanations require research/review. Existing/custom HTML can instead be saved directly and recorded with kind:html.' },
  'write-anki': { usage: 'write-anki <topic-id> <notes-json>', fields: { html_sha256: 'Original saved HTML hash from context.mjs lesson', session_name: 'Short title with topic ID; preserve on retries', basic: '[{front,back}]', cloze: '[text containing {{c1::answer}}]' }, note: 'Both useful types required; hard budget 30 generated cards; never pad. Rephrased quotes required; tabs/newlines in fields become spaces.' },
  validate: 'validate <topic-id>: reopen saved HTML/TXT, write workflow-validation.json. Custom quiz engines require documented non-browser tests. Automatic pass never implies technical or visual review.',
  'record-review': { usage: 'record-review <topic-id> <review-json>', fields: { sha256: '{html,basic,cloze} from current files', checks: '{technical,html_code,quiz,anki_content}: each {status:passed, report:project-relative evidence path under .work/<id>}', blockers: '[] only after required gaps are resolved', limitations: '[] or actual limitations', omissions: '[] or material omissions', corrections: '[] or verified corrections' }, note: 'Technical: sources/scope/version/quiz keys. HTML/code: structure, palette, SVG, accessibility, responsive CSS, anchors, self-containment. Quiz: document objective, teaching passage, official source/version and reasoning per question. Review the five-item mix, independence, distractors, English, keys, exhibits and all interaction cases. Anki: the card that exercises the central lesson objective (see references/anki.md), accuracy, context, semantic duplicates, budget prioritization and HTML reconciliation. Record only performed checks.' },
  'prepare-delivery': 'prepare-delivery <id>: verify evidence and return exact files, counts and technical limitations.',
  complete: 'complete <id>: verify current files and technical review; mark only this topic X before running next-index.',
  revise: 'revise <id> <stable-chat-id>: only for a user-requested revision; adopt the current checklist title, reopen X as O, reset title status to pending and invalidate prior evidence.'
};

// Display only actionable results; full state and evidence remain on disk/API.
export function compactResult(command, result) {
  if (command === 'record') return {
    status: result.status, id: result.id, current_stage: result.current_stage,
    state_path: result.state_path, log_path: result.log_path
  };
  if (command === 'validate') return {
    status: result.status, sha256: result.sha256, report_path: result.report_path,
    errors: result.errors, warnings: result.anki?.warnings ?? [],
    card_counts: result.anki?.card_counts,
    html: result.html?.status, quiz: result.quiz?.status,
    limitations: [...new Set([...(result.limitations ?? []), ...(result.html?.limitations ?? []), ...(result.quiz?.limitations ?? [])])]
  };
  return result;
}

export function main(args) {
  const [checklist, command, first, second, ...extra] = args;
  if (!checklist || checklist === 'help' || checklist === '--help') return command ? help[command] ?? { error: 'Unknown command' } : { usage: 'node workflow.mjs <checklist.md> <command> <arguments> [--full]', commands: Object.keys(help) };
  ensure(!extra.length, 'Too many arguments. Use help <command>.');
  const w = createWorkflow(checklist);
  const commands = { start: w.start, status: w.status, adopt: w.adopt, record: w.record, 'render-html': w.renderHTML, 'write-anki': w.writeAnki, validate: w.validate, 'record-review': w.recordReview, 'prepare-delivery': w.prepareDelivery, complete: w.finish, revise: w.revise };
  const two = ['record', 'render-html', 'write-anki', 'record-review', 'revise'].includes(command);
  ensure(commands[command] && first && (command === 'start' || (two ? !!second : !second)), 'Invalid arguments. Use help <command>.');
  return commands[command](first, second);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2), full = args.at(-1) === '--full';
    if (full) args.pop();
    const result = main(args);
    console.log(JSON.stringify(full ? result : compactResult(args[1], result), null, 2));
    if (result.status === 'failed') process.exitCode = 1;
  } catch (error) { console.error(JSON.stringify({ status: 'error', message: error.message })); process.exitCode = 1; }
}
