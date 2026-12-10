(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const catalog = JSON.parse(byId('index-catalog').textContent);
  const lessons = catalog.modules.flatMap(m => m.lessons);
  const revising = (catalog.revising ?? []).flatMap(m => m.lessons);
  const known = new Set([...lessons, ...revising, ...catalog.exams].map(item => item.id));
  const examIds = new Set(catalog.exams.map(e => e.id));
  const prefix = 'learning-index/v1/' + catalog.id + '/';
  const resultType = 'learning-index/result-v1', backupType = 'learning-index/backup-v1';
  const state = new Map(), sessions = new Map(), ui = new Map();
  let persistent = true;
  function storageFailed() {
    persistent = false;
    byId('storage').textContent = 'Browser storage is unavailable. Export progress before closing and import it next time.';
  }
  function validReceipt(r) {
    return r?.type === resultType && r.course === catalog.id && examIds.has(r.exam)
      && /^[0-9a-f]{32}$/.test(r.attempt) && Number.isSafeInteger(r.finished) && r.finished > 0
      && Number.isFinite(r.score) && r.score >= 0 && r.score <= 100;
  }
  function valid(id, value) {
    if (!known.has(id)) return false;
    if (!examIds.has(id)) return value === true;
    return validReceipt(value) && value.exam === id || value?.reset > 0 && Number.isSafeInteger(value.reset);
  }
  function read(id) {
    if (persistent) {
      try {
        const raw = localStorage.getItem(prefix + id);
        const value = raw === null ? null : JSON.parse(raw);
        if (valid(id,value)) state.set(id,value); else state.delete(id);
      } catch { storageFailed(); }
    }
    return state.get(id);
  }
  function write(id, value) {
    if (value == null) state.delete(id); else state.set(id,value);
    if (!persistent) return;
    try {
      if (value == null) localStorage.removeItem(prefix + id);
      else localStorage.setItem(prefix + id, JSON.stringify(value));
    } catch { storageFailed(); }
  }
  try {
    const probe = prefix + 'probe';
    localStorage.setItem(probe,'1');
    localStorage.removeItem(probe);
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix) && !known.has(key.slice(prefix.length))) localStorage.removeItem(key);
    }
  } catch { storageFailed(); }

  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function icon(parent) {
    const mark = el('span','✔','mark');
    mark.setAttribute('aria-label','Completed');
    mark.hidden = true;
    parent.prepend(mark);
    return mark;
  }
  function link(title, file) {
    const a = el('a',title);
    a.href = './' + file.split('/').map(encodeURIComponent).join('/');
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }
  function note(message) { byId('status').textContent = message; }
  document.title = catalog.title;
  byId('course-title').textContent = catalog.title;
  const courseMark = icon(byId('course-title'));
  for (const m of catalog.modules) {
    const details = el('details',undefined,'module'), summary = el('summary',m.title);
    const count = el('span','','count'), list = el('ul');
    ui.set(m.id,{mark:icon(summary), count});
    summary.append(count);
    for (const lesson of m.lessons) {
      const a = link(lesson.title,lesson.file), li = el('li');
      const complete = () => { write(lesson.id,true); refresh(); };
      a.addEventListener('click',complete);
      a.addEventListener('auxclick',e => { if (e.button === 1) complete(); });
      ui.set(lesson.id,{mark:icon(a)});
      li.append(a); list.append(li);
    }
    details.append(summary,list); byId('modules').append(details);
  }
  byId('exam-section').hidden = catalog.exams.length === 0;
  for (const exam of catalog.exams) {
    const li = el('li',undefined,'exam');
    exam.files.forEach((file,index) => {
      const a = link(index ? file.split('/').pop() : exam.title,file);
      a.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const channel = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8,'0')).join('');
        const tab = window.open(a.href + '#index=' + channel,'_blank');
        if (tab) { event.preventDefault(); sessions.set(channel,{tab,id:exam.id}); }
      });
      li.append(a);
    });
    const score = el('span','','score'), reset = el('button','Reset Individual Exam');
    reset.setAttribute('aria-label','Reset Individual Exam — ' + exam.title);
    reset.onclick = () => {
      if (confirm('Reset the saved result for ' + exam.title + '?')) { write(exam.id,{reset:Date.now()}); refresh(); }
    };
    ui.set(exam.id,{mark:icon(li.firstChild),score});
    li.append(score,reset); byId('exams').append(li);
  }
  function progress(mark,label,done,total) {
    mark.hidden = total === 0 || done !== total;
    const percent = total ? Math.round(100 * done / total) : 0;
    label.textContent = done + '/' + total + ' · ' + percent + '%';
  }
  function refresh() {
    for (const l of revising) read(l.id);
    let totalDone = 0;
    for (const m of catalog.modules) {
      let done = 0;
      for (const l of m.lessons) {
        const complete = read(l.id) === true;
        ui.get(l.id).mark.hidden = !complete;
        if (complete) done++;
      }
      const {mark,count} = ui.get(m.id);
      progress(mark,count,done,m.lessons.length);
      totalDone += done;
    }
    progress(courseMark,byId('total'),totalDone,lessons.length);
    for (const e of catalog.exams) {
      const value = read(e.id), {mark,score} = ui.get(e.id);
      mark.hidden = !validReceipt(value);
      score.textContent = mark.hidden ? 'No completed attempt' : 'Last score · ' + value.score.toLocaleString(undefined,{maximumFractionDigits:2}) + '%';
    }
  }
  byId('reset-course').onclick = () => {
    if (confirm('Reset all lesson completions in this course?')) { [...lessons, ...revising].forEach(l => write(l.id,null)); refresh(); }
  };
  byId('reset-exams').onclick = () => {
    if (confirm('Reset all exam scores and completions?')) { const reset = Date.now(); catalog.exams.forEach(e => write(e.id,{reset})); refresh(); }
  };
  function record(r) {
    if (!validReceipt(r)) throw Error('This result does not match an exam in this course.');
    const previous = read(r.exam);
    if (previous?.attempt === r.attempt) return true;
    if (previous?.reset >= r.finished || previous?.finished > r.finished) return false;
    write(r.exam,r);
    refresh();
    return true;
  }
  addEventListener('message', event => {
    const {channel,receipt} = event.data ?? {};
    const session = sessions.get(channel);
    if (!session || event.source !== session.tab || receipt?.exam !== session.id || !validReceipt(receipt)) return;
    if (record(receipt)) session.tab.postMessage({type:'learning-index/ack',channel,attempt:receipt.attempt},'*');
    sessions.delete(channel);
  });
  byId('backup').onclick = () => {
    refresh();
    const backup = {type:backupType, course:catalog.id, items:Object.fromEntries(state)};
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));
    const a = el('a'); a.href = url; a.download = 'course-progress-' + catalog.id + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url),30000);
  };
  byId('import').onchange = async event => {
    const input = event.target, file = input.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.type === resultType) {
        note(record(data) ? 'Exam result recorded.' : 'A later attempt or reset already exists.');
      } else {
        if (data.type !== backupType || data.course !== catalog.id || !data.items || typeof data.items !== 'object' || Array.isArray(data.items))
          throw Error('Choose a progress backup for this course or an exported exam result.');
        const entries = Object.entries(data.items).filter(([id]) => known.has(id));
        if (!entries.every(([id,v]) => valid(id,v))) throw Error('Invalid progress record in backup.');
        if (confirm('Replace this course’s current progress with the saved backup?')) {
          for (const id of known) write(id,data.items[id] ?? null);
          refresh(); note('Progress restored.');
        }
      }
    } catch (error) { note(error.message); }
    finally { input.value = ''; }
  };
  addEventListener('storage',e => { if (!e.key || e.key.startsWith(prefix)) refresh(); });
  addEventListener('pageshow',refresh);
  refresh();
})();
