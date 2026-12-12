import fs from 'node:fs';
import { ensure, sha256, libraryIO } from '../../next-lesson/scripts/io.mjs';
import { text } from './bank.mjs';
import { capacity, defaults, planSeries, published, supply, validateProfile } from './series.mjs';

const profileFile='.work/exams/alignment.json';
const draftFile='.work/exams/alignment.draft.json';
const cacheFile='.work/exams/plan.json';
const digest=value=>sha256(JSON.stringify(value));
const rounds=[
  ['objective','goal','series'],
  ['format','count','minutes','passingScore','language'],
  ['coverage','domains','lessons'],
  ['composition','answers','difficulty','scenarios'],
  ['reuse','reuse','relax','continuation']
];
const paths=rounds.flatMap(([, ...fields])=>fields);
const decision=(settings,key)=>Object.hasOwn(defaults,key)?settings.policy?.[key]:settings[key];
const merge=(base={},patch={})=>({...base,...patch,policy:{...base.policy,...patch.policy}});
const completed=bank=>bank.lessons.every(l=>!l.extractionIssues.length) && bank.questions.every(q=>!q.active||q.review);
const firstPublications=bank=>bank.exams.filter(e=>e.revision===1);
const activePlanKey=bank=>digest([bank.checklistHash,bank.lessons,
  bank.questions.map(({uses,history,...q})=>q)]);
// Compare the historical prefix even when a later publication extends the plan.
const historyKey=(bank,ids)=>digest([ids,bank.questions.map(q=>
  [q.id,(q.uses??[]).filter(id=>ids.includes(id))])]);
const sameSet=(a,b)=>a.length===b.length && a.every(id=>b.includes(id));

function pending(settings) {
  return rounds.map(([round,...keys])=>({round,fields:keys.filter(k=>decision(settings,k)==null)}))
    .filter(r=>r.fields.length);
}
function safeRead(io,path) {
  if(!fs.existsSync(io.local(path)))return null;
  try {
    const obj=io.readJSON(path);
    ensure(obj?.schema===1 && obj.course===libraryIO.relative(io.checklist),'Unknown version or course.');
    return obj;
  } catch(e) {
    throw new Error('Invalid '+path+' preserved. Inspect or restore a backup. '+e.message);
  }
}
function profileVersion(file,bank){
  if(!file)return null;
  ensure(Number.isInteger(file.revision)&&file.revision>0 && file.settings && file.origins &&
    Number.isInteger(file.startAt)&&file.startAt>=0 && text(file.checklistHash),'Invalid alignment profile. Restore the saved version.');
  validateProfile(file.settings,bank);
  return file;
}

export function alignmentStore(io) {
  const course=libraryIO.relative(io.checklist);
  const profile=bank=>profileVersion(safeRead(io,profileFile),bank);
  const version=()=>fs.existsSync(io.local(profileFile))?io.digest(profileFile):null;
  const fingerprint=()=>digest([version(),fs.existsSync(io.local(draftFile))?io.digest(draftFile):null,io.digest('inventory.md')]);
  const entry=(bank,fields)=>({schema:1,course,checklistHash:bank.checklistHash,...fields});

  function legacy(bank) {
    if(bank.settings)return {source:'inventory',settings:bank.settings};
    const latest=firstPublications(bank).at(-1);
    if(latest && fs.existsSync(io.local(latest.manifestPath))){
      const manifest=io.readJSON(latest.manifestPath);
      ensure(manifest.id===latest.id && manifest.htmlHash===latest.htmlHash,'Manifest and publication differ.');
      const snapshot=manifest.snapshot;
      return {source:'manifest',settings:snapshot.alignment?.settings??snapshot.settings,
        saved:snapshot.alignment};
    }
    if(bank.previousSettings)return {source:'previous checklist',settings:bank.previousSettings};
    return null;
  }
  function inspect(bank) {
    const current=profile(bank), draft=safeRead(io,draftFile);
    const old=current?null:legacy(bank);
    if(draft)ensure(Number.isInteger(draft.baseRevision)&&draft.settings&&draft.origins&&text(draft.checklistHash),
      'Invalid draft preserved. Restore or inspect alignment.draft.json.');
    const active=draft && draft.baseRevision===(current?.revision??0);
    const settings=structuredClone((active && draft.settings) || current?.settings || old?.settings || {});
    const legacyForms=settings.rotation?.forms?.length;
    delete settings.rotation;
    const stale=!!current && current.checklistHash!==bank.checklistHash;
    let availability;
    if(settings.count && settings.domains?.length && settings.policy?.series){
      try{availability=capacity(bank,settings,settings.policy.series);}
      catch(e){availability={issue:e.message};}
    }
    const status=stale?'checklist-changed':active?'draft':current?'confirmed':old?'migration':'new';
    return {status,token:fingerprint(),revision:current?.revision??0,checklistHash:bank.checklistHash,
      savedChecklist:current?.checklist,legacySource:old?.source,legacyForms,
      staleDraft:!!draft&&(!active||draft.checklistHash!==bank.checklistHash),
      settings,origins:(active && draft.origins)||current?.origins||{},pending:pending(settings),
      nextInSeries:current?(published(bank).length-current.startAt)%current.settings.policy.series+1:undefined,
      seriesComplete:current?published(bank).length-current.startAt>=current.settings.policy.series:undefined,
      defaults,availability,inventory:supply(bank,settings.language),published:published(bank).length,
      active:current?.settings};
  }
  function check(bank,input){
    ensure(input?.token===fingerprint(),'Alignment or inventory changed. Reload alignment before saving.');
    ensure(input.checklistHash===bank.checklistHash,'Checklist changed. Reconcile the alignment.');
  }
  function proposal(bank,input) {
    check(bank,input);
    const view=inspect(bank);
    const settings=merge(view.settings,input.settings);
    const origins={...view.origins,...input.origins};
    for(const k of paths){
      if(decision(input.settings??{},k)!=null && !input.origins?.[k])origins[k]='user';
    }
    for(const value of Object.values(origins))ensure(['user','checklist','accepted','legacy','manifest'].includes(value),'Invalid decision origin.');
    return {settings,origins};
  }
  function saveDraft(bank,input){
    const {settings,origins}=proposal(bank,input);
    io.writeJSON(draftFile,entry(bank,{baseRevision:profile(bank)?.revision??0,settings,origins,pending:pending(settings)}));
    return inspect(bank);
  }
  function complete(bank,settings) {
    const missing=pending(settings);
    ensure(!missing.length,'Pending decisions: '+JSON.stringify(missing));
    return validateProfile(settings,bank);
  }
  function simulate(bank,input){
    const settings=complete(bank,proposal(bank,input).settings);
    const current=profile(bank);
    const useRemaining=current && !input.settings && !safeRead(io,draftFile)
      && current.checklistHash===bank.checklistHash && input.restart!==true;
    const {forms,...summary}=useRemaining?next(bank,null,false).plan:
      planSeries(bank,settings,{seed:digest(settings)});
    return {settings,...summary};
  }
  function writePlan(bank,current,plan){
    const record=entry(bank,{profile:digest(current),pool:activePlanKey(bank),
      published:published(bank),history:historyKey(bank,published(bank)),forms:plan.forms,relaxed:plan.relaxed});
    io.writeJSON(cacheFile,{...record,checksum:digest(record)});
  }
  function activate(bank,settings,origins,checklist,startAt,plan,source) {
    const last=profile(bank);
    ensure(Object.values(origins).every(v=>['user','checklist','accepted','legacy','manifest'].includes(v)),
      'Unknown decision origin.');
    const confirmed=entry(bank,{revision:(last?.revision??0)+1,checklist,settings,
      origins:Object.fromEntries(paths.map(k=>[k,origins[k]??source])),startAt,source});
    io.writeJSON(profileFile,confirmed);
    if(plan)writePlan(bank,confirmed,plan);
    const draft=io.local(draftFile);
    if(fs.existsSync(draft))fs.unlinkSync(draft);
    return confirmed;
  }
  function confirm(bank,input,checklist){
    const next=proposal(bank,input);
    const settings=complete(bank,next.settings);
    const previous=profile(bank);
    const resume=previous && previous.checklistHash!==bank.checklistHash && digest(previous.settings)===digest(settings);
    const startAt=resume?previous.startAt:published(bank).length;
    const pos=(published(bank).length-startAt)%settings.policy.series;
    const previousIds=pos?firstPublications(bank).slice(-pos).flatMap(e=>e.questionIds):[];
    const plan=planSeries(bank,settings,{seed:digest(settings),length:settings.policy.series-pos,previousIds});
    return activate(bank,settings,next.origins,checklist,startAt,plan,'accepted');
  }
  function configure(bank,input,checklist){
    // Compatibility with the original fixed-settings API. A changed profile
    // requires a versioned proposal rather than an unguarded replacement.
    const current=profile(bank);
    const settings=validateProfile(merge({policy:{...defaults,reuse:'fresh'}},input.settings),bank);
    ensure(!input.settings.rotation,'Use migrate for saved legacy forms.');
    if((current && digest(settings)!==digest(current.settings))||bank.settings)check(bank,input);
    ensure(!safeRead(io,draftFile),'Resume the saved alignment draft.');
    const plan=planSeries(bank,settings,{seed:digest(settings)});
    return activate(bank,settings,{},checklist,published(bank).length,plan,'legacy').settings;
  }
  function migrate(bank,input,checklist){
    check(bank,input);
    ensure(!profile(bank)&&!safeRead(io,draftFile),'An alignment or draft already exists.');
    const old=legacy(bank);
    ensure(old && old.source!=='previous checklist','Reconcile checklist changes with the user.');
    ensure(!old.saved || old.saved.checklistHash===bank.checklistHash,'Reconcile the recovered checklist first.');
    const rotation=old.settings.rotation;
    const base={...defaults,reuse:'fresh'};
    if(rotation)Object.assign(base,{series:rotation.forms.length,answers:{counts:rotation.answerCounts},reuse:'preserve',relax:[]});
    const settings=complete(bank,merge(merge({policy:base},old.settings),input.settings));
    const count=published(bank).length;
    const startAt=old.saved?.startAt??(rotation?count-count%settings.policy.series:count);
    const pos=(count-startAt)%settings.policy.series;
    const length=settings.policy.series-pos;
    const previousIds=pos?firstPublications(bank).slice(-pos).flatMap(e=>e.questionIds):[];
    const pinned=rotation && count<rotation.forms.length ? rotation.forms.slice(count):undefined;
    ensure(!pinned||completed(bank),'Review changed questions before preserving legacy forms.');
    const plan=completed(bank)?planSeries(bank,settings,{length,previousIds,pinned,seed:digest(settings)}):null;
    return activate(bank,settings,{...old.saved?.origins,...input.origins},checklist,startAt,plan,
      old.source==='manifest'?'manifest':'legacy');
  }

  function next(bank,override,persist=true) {
    const current=profile(bank);
    ensure(current,'No confirmed alignment. Run alignment, then confirm or migrate.');
    ensure(current.checklistHash===bank.checklistHash,'Checklist changed. Revalidate the saved profile.');
    if(override){
      check(bank,override);
      const settings=complete(bank,merge(current.settings,override.settings));
      const plan=planSeries(bank,settings,{length:1,seed:digest(settings)});
      return {current,settings,plan,exception:true};
    }
    const settings=current.settings, p=settings.policy, ids=published(bank);
    const offset=ids.length-current.startAt;
    ensure(offset>=0,'Published history is shorter than the profile baseline.');
    ensure(p.continuation!=='ask'||offset<p.series,'Series finished. Confirm the next series.');
    const pos=offset%p.series;
    const length=p.series-pos;
    const previousIds=pos?firstPublications(bank).slice(-pos).flatMap(e=>e.questionIds):[];
    let cached;
    try {cached=io.readJSON(cacheFile);} catch { /* disposable */ }
    if(cached){
      const {checksum,...record}=cached;
      if(checksum===digest(record)&&record.profile===digest(current)&&record.pool===activePlanKey(bank)
        && record.history===historyKey(bank,record.published) && record.published.every((id,i)=>id===ids[i])){
        const delta=ids.length-record.published.length;
        const actual=firstPublications(bank).slice(record.published.length);
        if(record.forms.length-delta===length && actual.every((e,i)=>sameSet(e.questionIds,record.forms[i]))){
          const pinned=record.forms.slice(delta);
          const plan=planSeries(bank,settings,{length,pinned,previousIds,authorized:record.relaxed});
          return {current,settings,plan};
        }
      }
    }
    const plan=planSeries(bank,settings,{length,previousIds,seed:digest([settings,ids])});
    if(persist)writePlan(bank,current,plan);
    return {current,settings,plan};
  }
  return {profile,version,inspect,saveDraft,simulate,confirm,configure,migrate,next};
}
