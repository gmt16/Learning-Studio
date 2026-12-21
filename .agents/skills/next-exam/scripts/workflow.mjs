import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { courseIO, libraryIO, libraryRoot, ensure, sha256 } from '../../next-lesson/scripts/io.mjs';
import { optionLetter } from '../../next-lesson/scripts/quiz-contract.mjs';
import { inspectChecklist } from '../../next-lesson/scripts/checklist.mjs';
import { extract, text, parseInventory, inventoryMarkdown, reconcile, reviewQuestions } from './bank.mjs';
import { alignmentStore } from './alignment.mjs';
import { selectForm, supply } from './series.mjs';
import { selectQuestions } from './select.mjs';
import { renderExam, validateExamHTML, labels } from './render.mjs';

import { inspectBridge } from './index-bridge.mjs';

export function createWorkflow(course) {
  const root=path.resolve(libraryRoot,course), io=courseIO(path.join(root,'checklist.md'));
  const profiles=alignmentStore(io);
  const inventory='inventory.md', journal='.work/exams/publication.json';
  const exists=file=>fs.existsSync(io.local(file));
  function inspect(includeSettings=true) {
    const c=inspectChecklist(io.checklist), pending=c.items.filter(i=>!i.checked).map(i=>({id:i.id,title:i.topic,status:i.reserved?'reserved':'pending'}));
    const missing=c.items.filter(i=>!exists(i.html_path)).map(i=>({id:i.id,path:io.relative(i.html_path)}));
    const bank=includeSettings&&exists(inventory)?readBank():null;
    const current=bank&&profiles.profile(bank);
    return {status:pending.length||missing.length?'blocked':'ready',course:c.course,checklistHash:c.hash,guidance:c.general_guidance,pending,missing,
      lessons:c.items.map(i=>({id:i.id,title:i.topic,module:i.section,metadata:i.metadata,path:io.relative(i.html_path)})),settings:current?(current.checklistHash===c.hash?current.settings:null):bank?.settings??null};
  }
  function ready(){const status=inspect(false);ensure(status.status==='ready','Course incomplete or lesson HTML missing. Run inspect and complete the course before generating exams.');return inspectChecklist(io.checklist);}
  function readBank(){const bank=parseInventory(io.readText(inventory));ensure(bank.course===io.relative(io.checklist),'Inventory belongs to another course.');return bank;}
  function saveBank(bank){bank.revision=(bank.revision??0)+1;io.writeText(inventory,inventoryMarkdown(bank));}
  function emptyBank(){return {schema:1,course:io.relative(io.checklist),revision:0,sequence:0,checklistHash:null,lessons:[],settings:null,questions:[],runs:[],exams:[]};}
  function statePath(id){ensure(/^exam-\d{3,}$/.test(id),'Use the reserved exam ID.');return `.work/exams/${id}/state.json`;}
  function state(id){
    const saved=io.readJSON(statePath(id));
    ensure(saved.id===id,'Saved exam ID does not match the requested exam.');
    return saved;
  }
  function saveState(s){io.writeJSON(statePath(s.id),s);return s;}
  const short=s=>({id:s.id,revision:s.revision,stage:s.stage,htmlPath:s.htmlPath,manifestPath:s.manifestPath,sha256:s.htmlHash,reused:s.snapshot?.reused,reuseReason:s.snapshot?.reuseReason,warnings:s.snapshot?.warnings,composition:s.snapshot?.composition,distribution:s.snapshot?.distribution,typeDistribution:s.snapshot?.typeDistribution,questionIds:s.snapshot?.questionIds});
  function writeOnce(file,content){
    if(exists(file)){ensure(io.readText(file)===content,'Existing published artifact differs; preserve it and inspect: '+file);return;}
    const dest=io.local(file);fs.mkdirSync(path.dirname(dest),{recursive:true});io.local(file);
    const temp=io.local(file+'.'+randomUUID()+'.tmp');
    try {fs.writeFileSync(temp,content,{encoding:'utf8',flag:'wx'});fs.linkSync(temp,dest);} finally {if(fs.existsSync(temp))fs.unlinkSync(temp);}
  }
  function recover(){
    if(!exists(journal))return;
    const j=io.readJSON(journal), current=io.digest(inventory);
    ensure(current===j.beforeHash || current===sha256(j.afterMarkdown),'Inventory changed during interrupted publication; inspect journal before proceeding.');
    j.artifacts.forEach(a=>{ensure(sha256(a.content)===a.sha256,'Corrupt publication journal.');writeOnce(a.path,a.content);});
    if(current!==sha256(j.afterMarkdown))io.writeText(inventory,j.afterMarkdown);
    saveState(j.state);fs.unlinkSync(io.local(journal));
  }
  const locked=fn=>io.locked('.work/exams/workflow.lock',()=>{recover();return fn();});
  function scan(c){return c.items.map(i=>{
    const file=io.local(i.html_path),hash=io.digest(file),html=io.readText(file);ensure(io.digest(file)===hash,'Lesson changed during read; retry.');
    ensure(/^\s*<!doctype html>/i.test(html) && /<\/html>\s*$/i.test(html),'Incomplete lesson HTML: '+i.topic);
    const override=`.work/exams/extractions/${sha256(i.id+hash)}.json`;
    const extracted=exists(override)?io.readJSON(override):extract(html);
    return {id:i.id,title:i.topic,module:i.section,metadata:i.metadata,path:io.relative(file),hash,extracted};
  });}
  function assertFresh(bank){
    const c=ready();ensure(c.hash===bank.checklistHash,'Checklist changed. Run sync and review affected content/settings.');
    ensure(c.items.length===bank.lessons.length && bank.lessons.every(l=>exists(l.path)&&io.digest(l.path)===l.hash),'Lessons changed. Run sync and review affected questions.');
  }
  function preview(){
    const c=ready(),bank=exists(inventory)?readBank():emptyBank();
    ensure(!exists(journal),'Finish interrupted publication before preview.');
    reconcile(bank,scan(c),c.hash);
    return {checklistHash:c.hash,inventory:supply(bank),settings:profiles.profile(bank)?.settings??bank.settings};
  }
  function sync(){ready();return locked(()=>{
    const c=ready(),bank=exists(inventory)?readBank():emptyBank();
    const before=JSON.stringify(bank);
    if(bank.checklistHash && bank.checklistHash!==c.hash){if(bank.settings)bank.previousSettings=bank.settings;bank.settings=null;}
    reconcile(bank,scan(c),c.hash);if(!exists(inventory)||JSON.stringify(bank)!==before)saveBank(bank);return bankSummary(bank);
  });}
  function bankSummary(bank){return {checklistHash:bank.checklistHash,inventoryPath:io.local(inventory),total:bank.questions.length,active:bank.questions.filter(q=>q.active).length,pending:bank.questions.filter(q=>q.active&&!q.review).length,conforming:bank.questions.filter(q=>q.active&&q.review?.status==='conforming').length,nonconforming:bank.questions.filter(q=>q.active&&q.review?.status==='nonconforming').length,extractionIssues:bank.lessons.filter(l=>l.extractionIssues.length).map(l=>({id:l.id,issues:l.extractionIssues})),settings:profiles.profile(bank)?.settings??bank.settings};}
  function pending(lessonId){const bank=readBank();assertFresh(bank);return {checklistHash:bank.checklistHash,lessons:bank.lessons.filter(l=>!lessonId||l.id===lessonId),questions:bank.questions.filter(q=>q.active&&(!lessonId||q.lessonId===lessonId))};}
  function manual(input){return locked(()=>{
    const c=ready(),entry=c.items.find(i=>i.id===input.lessonId);ensure(entry && io.digest(entry.html_path)===input.lessonHash,'Manual extraction needs a current lesson ID and hash.');
    ensure(text(input.evidence) && Array.isArray(input.questions)&&input.questions.length>0,'Document a complete manual extraction and its evidence.');
    ensure(new Set(input.questions.map(q=>q.locator)).size===input.questions.length,'Duplicate extraction locators.');
    for(const q of input.questions)ensure(text(q.locator)&&q.original&&text(q.original.prompt)&&Array.isArray(q.original.options),'Manual extraction needs locator, original prompt/options/key/explanations. Preserve defects for review.');
    io.writeJSON(`.work/exams/extractions/${sha256(entry.id+input.lessonHash)}.json`,{questions:input.questions.map(q=>({...q,extractionErrors:q.extractionErrors??[],rawExplanation:q.rawExplanation??''})),issues:[],evidence:input.evidence});
    return {status:'imported',next:'Run sync, then review the extracted questions.'};
  });}
  function review(input) {
    return locked(() => {
      const bank = readBank();
      assertFresh(bank);
      reviewQuestions(bank, input);
      const warnings = [];
      for (const question of input.questions.filter(q => q.status === 'conforming')) {
        question.content.explanations.forEach((explanation, index) => {
          if (/\bhttps?:\/\/\S+/i.test(explanation)) {
            warnings.push(question.id + ', option ' + optionLetter(index) + ': check whether the URL is scenario data or an external source.');
          }
        });
      }
      saveBank(bank);
      return { ...bankSummary(bank), warnings };
    });
  }
  function alignmentAction(method,input){
    return locked(()=>{
      const bank=readBank();
      assertFresh(bank);
      if(method==='configure')ensure(input.checklistHash===bank.checklistHash,'Configure against the current checklistHash.');
      const checklist=ready().course;
      const result=profiles[method](bank,input,checklist);
      if(['confirm','migrate','configure'].includes(method)&&bank.settings){
        // Only the profile is editable after cutover. Keep the legacy record
        // as recovery evidence until the first new publication.
        bank.previousSettings=bank.settings;
        bank.settings=null;
        saveBank(bank);
      }
      return result;
    });
  }
  const alignment=()=>alignmentAction('inspect');
  const align=input=>alignmentAction('saveDraft',input);
  const simulate=input=>alignmentAction('simulate',input);
  const confirm=input=>alignmentAction('confirm',input);
  const configure=input=>alignmentAction('configure',input);
  const migrate=input=>alignmentAction('migrate',input);
  function withSelection(chat,action){
    ensure(text(chat),'Provide the current stable chat key.');
    return libraryIO.locked('.work/exam-bindings.lock',()=>locked(()=>{
      const file='.work/exam-bindings.json',index=fs.existsSync(libraryIO.local(file))?libraryIO.readJSON(file):{};
      const key=sha256(chat),course=libraryIO.relative(io.checklist);
      const remembered=index[key]?.course===course?index[key].id:undefined;
      function remember(id){
        if(id===remembered)return;
        index[key]={course,id};
        libraryIO.writeJSON(file,index);
      }
      return action({key,course,index,remembered,remember});
    }));
  }
  function start(chat,target){
    ready();ensure(text(chat),'Provide the current stable chat key.');
    if(!exists(inventory))sync();
    return withSelection(chat,({key,course,index,remembered,remember})=>{
      const bank=readBank();assertFresh(bank);
      let id=target??remembered;
      if(id===undefined||id==='--next'){
        const number=1+Math.max(0,...Object.values(index).filter(b=>b.course===course).map(b=>Number(b.id.slice(5))),...bank.runs.map(r=>Number(r.id.slice(5))));
        id='exam-'+String(number).padStart(3,'0');
        ensure(!exists(statePath(id)),'Existing exam state requires recovery before reserving another exam.');
      }
      const run=bank.runs.find(r=>r.id===id);
      if(exists(statePath(id))){
        const existing=state(id);
        if(!run){bank.runs.push({id,chat:existing.chat});saveBank(bank);}
        remember(id);
        return short(existing);
      }
      ensure(!run && (target===undefined || target==='--next'),'Exam state missing. Check the exam ID or recover its records.');
      // Remember the reservation first so an interrupted start can retry the same ID.
      remember(id);
      const s={id,revision:1,chat:key,stage:'reserved'};
      saveState(s);bank.runs.push({id,chat:key});saveBank(bank);return short(s);
    });
  }
  function plan(id,override){return locked(()=>{
    const s=state(id);if(s.stage==='published')return short(s);
    const bank=readBank();assertFresh(bank);
    ensure(bank.lessons.every(l=>l.extractionIssues.length===0),'Resolve unsupported/incomplete lesson extraction before selection.');
    ensure(bank.questions.filter(q=>q.active).every(q=>q.review),'Review every active question, including rejected ones, before selection.');
    let chosen;
    if(s.previous){
      ensure(!override,'A correction must preserve the original settings.');
      chosen=selectQuestions(bank,s.previous.settings,s.id,s.previous.questionIds);
      ensure(chosen.questionIds.length===s.previous.questionIds.length,'A correction must preserve the original question identities.');
      const order=new Map(s.previous.questionIds.map((id,i)=>[id,i]));
      chosen.questions.sort((a,b)=>order.get(a.id)-order.get(b.id));
      chosen.questionIds=chosen.questions.map(q=>q.id);
    }else{
      const {current,settings,plan,exception}=profiles.next(bank,override);
      chosen=selectForm(bank,settings,s.id,plan);
      chosen.alignment=current;
      chosen.exception=!!exception;
    }
    s.profileHash=s.previous?null:profiles.version();
    s.snapshot={...chosen,examId:s.id,number:Number(s.id.slice(5)),revision:s.revision};s.inventoryHash=io.digest(inventory);s.stage='planned';delete s.contentReview;delete s.htmlHash;
    saveState(s);return short(s);
  });}
  function currentPlan(s){const bank=readBank();assertFresh(bank);ensure(s.previous||profiles.version()===s.profileHash,'Inventory changed or alignment changed. Run plan again.');ensure(io.digest(inventory)===s.inventoryHash,'Inventory changed since selection. Run plan again before rendering/reviewing.');}
  function render(id){return locked(()=>{
    const s=state(id);if(s.stage==='published')return short(s);ensure(s.snapshot,'Run plan first.');currentPlan(s);
    const html=renderExam(s.snapshot);s.draftPath=`.work/exams/${id}/r${s.revision}/draft.html`;io.writeText(s.draftPath,html);s.htmlHash=sha256(html);s.stage='rendered';delete s.contentReview;saveState(s);
    return {...short(s),draftPath:io.local(s.draftPath)};
  });}
  function validate(id){const s=state(id),file=s.stage==='published'?s.htmlPath:s.draftPath;ensure(file,'Render first.');if(s.stage!=='published')currentPlan(s);const saved=io.readText(file);const html=s.stage==='published'?inspectBridge(saved).original:saved;ensure(sha256(html)===s.htmlHash,'HTML differs from its rendered snapshot. Rerender from reviewed inputs.');return {...validateExamHTML(html),path:io.local(file)};}
  function recordReview(id,input){return locked(()=>{
    const s=state(id);ensure(s.stage==='rendered','Render before recording content review.');const v=validate(id);
    ensure(input.htmlHash===v.sha256 && input.inventoryHash===s.inventoryHash,'Review must name current HTML and inventory hashes.');
    ensure(['content','distribution','interface'].every(k=>text(input.checks?.[k])) && Array.isArray(input.limitations),'Record evidenced content, distribution and interface checks, plus limitations.');
    ensure(text(input.report)&&io.readText(input.report).trim(),'Save a concise content-review report within this course.');
    ensure(Array.isArray(input.blockers)&&input.blockers.length===0,'Resolve review blockers before publishing.');
    s.contentReview={...input,reportHash:io.digest(input.report)};saveState(s);return short(s);
  });}
  function publish(id){return locked(()=>{
    const s=state(id);if(s.stage==='published'){validate(id);return short(s);}
    const bank=readBank();currentPlan(s);validate(id);ensure(s.contentReview && io.digest(s.contentReview.report)===s.contentReview.reportHash,'Record a current content review before publishing.');
    const suffix=s.revision===1?'':`-r${String(s.revision).padStart(2,'0')}`,stem=`Exams/${s.id}${suffix}`;
    s.htmlPath=stem+'.html';s.manifestPath=stem+'.json';s.stage='published';
    const record={id,revision:s.revision,questionIds:s.snapshot.questionIds,htmlPath:s.htmlPath,htmlHash:s.htmlHash,manifestPath:s.manifestPath,reused:s.snapshot.reused,reuseReason:s.snapshot.reuseReason,distribution:s.snapshot.distribution,typeDistribution:s.snapshot.typeDistribution,warnings:s.snapshot.warnings};
    ensure(!bank.exams.some(e=>e.id===id&&e.revision===s.revision),'Revision already recorded. Recover its state instead of counting it twice.');
    bank.exams.push(record);
    for(const qid of s.snapshot.groupIds.flat()){const q=bank.questions.find(q=>q.id===qid);q.uses=[...new Set([...(q.uses??[]),id])];}
    bank.revision++;
    const manifest=JSON.stringify({schema:1,...record,snapshot:s.snapshot,contentReview:s.contentReview},null,2)+'\n';
    const artifacts=[{path:s.htmlPath,content:io.readText(s.draftPath)},{path:s.manifestPath,content:manifest}].map(a=>({...a,sha256:sha256(a.content)}));
    io.writeJSON(journal,{beforeHash:io.digest(inventory),afterMarkdown:inventoryMarkdown(bank),artifacts,state:s});recover();return {...short(s),htmlPath:io.local(s.htmlPath),inventoryPath:io.local(inventory)};
  });}
  function revise(id,chat){
    return withSelection(chat,({remember})=>{
      const s=state(id);
      if(s.stage==='published'){
        ready();
        s.previous={settings:s.snapshot.settings,questionIds:s.snapshot.questionIds};
        s.revision++;s.stage='reserved';
        delete s.snapshot;delete s.contentReview;delete s.htmlHash;delete s.draftPath;
        saveState(s);
      }
      remember(id);
      return short(s);
    });
  }
  function status(id){return locked(()=>{const s=state(id);return {...short(s),inventoryHash:s.inventoryHash,draftPath:s.draftPath,contentReview:s.contentReview};});}
  return {inspect,preview,sync,pending,manual,review,alignment,align,simulate,confirm,migrate,configure,start,plan,render,validate,recordReview,publish,revise,status,io};
}

export function main(args){
  if(!args.length || ['help','--help'].includes(args[0]))return {usage:'node workflow.mjs "<course-directory>" <command> [arguments]',commands:{preview:'Read-only coverage, including unreviewed items',inspect:'Read-only course readiness and checklist context',sync:'Create/reconcile inventory after checking course completion',start:'<current-chat-key> [<exam-id>|--next] Resume an exam in any chat. Use --next once for a new exam.',pending:'[lesson-id] Export questions, original text and current reviews',import:'<json> Complete manual extraction for an unsupported lesson',review:'<json> Apply question content reviews',alignment:'Show saved decisions, missing rounds, supply and token',align:'<json> Save partial decisions',simulate:'<json> Forecast without usage',confirm:'<json> Activate validated profile',migrate:'<json> Import existing settings',configure:'<json> Legacy fixed settings',plan:'<exam-id> [override-json] Deterministic selection; no usage counted',render:'<exam-id> Render a draft',validate:'<exam-id> Validate exact HTML and input freshness','record-review':'<exam-id> <json> Record content/distribution/interface evidence',publish:'<exam-id> Commit HTML, manifest and usage atomically with recovery',status:'<exam-id> Resume context',revise:'<exam-id> <current-chat-key> Create a preserved revision of the same exam',labels:'Print all en-US UI labels for explicit translation'},schema:'Read ../references/workflow.md for JSON contracts.'};
  const [course,command,a,b,...extra]=args;ensure(!extra.length,'Too many arguments.');if(command==='labels')return labels;
  const api=createWorkflow(course),json=file=>api.io.readJSON(file);
  const methods={preview:()=>api.preview(),inspect:()=>api.inspect(),sync:()=>api.sync(),start:()=>api.start(a,b),pending:()=>api.pending(a),import:()=>api.manual(json(a)),review:()=>api.review(json(a)),alignment:()=>api.alignment(),align:()=>api.align(json(a)),simulate:()=>api.simulate(json(a)),confirm:()=>api.confirm(json(a)),migrate:()=>api.migrate(json(a)),configure:()=>api.configure(json(a)),plan:()=>api.plan(a,b?json(b):undefined),render:()=>api.render(a),validate:()=>api.validate(a),'record-review':()=>api.recordReview(a,json(b)),publish:()=>api.publish(a),status:()=>api.status(a),revise:()=>api.revise(a,b)};
  ensure(methods[command],'Unknown command. Use help.');return methods[command]();
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(main(process.argv.slice(2)),null,2));}catch(error){console.error(JSON.stringify({status:'error',message:error.message}));process.exitCode=1;}
}
