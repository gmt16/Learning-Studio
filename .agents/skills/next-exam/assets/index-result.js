(() => {
  'use strict';
  const {course, exam} = document.currentScript.dataset;
  const channel = new URLSearchParams(location.hash.slice(1)).get('index');
  const proto = NextExamCore.ExamSession.prototype;
  const summary = proto.summary;
  let receipt, acknowledged = false;

  const intro = document.querySelector('.intro .instructions');
  if (intro) {
    const notice = document.createElement('p');
    notice.textContent = 'The course index can record your final score. Your answers and timer stay in this tab.';
    intro.append(notice);
  }

  function controls() {
    const actions = document.querySelector('.result-actions');
    if (!actions || actions.querySelector('[data-export-result]')) return;
    const save = document.createElement('button');
    save.type = 'button';
    save.dataset.exportResult = '';
    save.textContent = 'Export exam result';
    save.onclick = () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(receipt)], {type:'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'exam-result-' + exam + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    };
    const status = document.createElement('p');
    status.dataset.indexStatus = '';
    status.setAttribute('role', 'status');
    status.textContent = acknowledged ? 'Result received by the course index.' : 'To record this score manually, export the result and import it in the course index.';
    actions.append(document.createTextNode(' '), save, status);
  }
  addEventListener('message', event => {
    const ack = event.data;
    if (!receipt || !channel || event.source !== opener || ack?.type !== 'learning-index/ack'
        || ack.channel !== channel || ack.attempt !== receipt.attempt) return;
    acknowledged = true;
    const status = document.querySelector('[data-index-status]');
    if (status) status.textContent = 'Result received by the course index.';
  });
  proto.summary = function (...args) {
    const result = summary.apply(this, args);
    if (result && this.phase === 'finished') {
      if (!receipt) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        receipt = {type:'learning-index/result-v1', course, exam, attempt:Array.from(bytes, n => n.toString(16).padStart(2,'0')).join(''),
          finished:Date.now(), score:result.percentage};
        if (channel && opener && !opener.closed) {
          try { opener.postMessage({channel, receipt}, '*'); }
          catch { /* The result remains available for export. */ }
        }
      }
      queueMicrotask(controls);
    }
    return result;
  };
})();
