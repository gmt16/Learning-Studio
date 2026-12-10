import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { renderExam } from './render.mjs';

const library=fileURLToPath(new URL('../../../../',import.meta.url)),work=path.join(library,'.work/tests');
const browser=process.env.NEXT_EXAM_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
function specimen(){
  const questions=[1,2,3,4,1,1,1,1].map((n,i)=>{
    const size=n===1?4:Math.max(5,n+2);
    return {id:'Q'+i,prompt:i===0?'A team needs to keep a service available during planned maintenance. Which action satisfies the stated recovery requirement?':`An administrator reviews scenario ${i+1}. Which ${n===1?'action meets':'actions meet'} the stated operational requirements?`,options:Array.from({length:size},(_,j)=>['Validate the recovery procedure before starting maintenance.','Remove all recovery copies before making the change.','Confirm the required dependencies and access permissions.','Ignore the documented maintenance constraints.','Check the expected results after completing the operation.','Schedule the work within the approved maintenance window.'][j]),correct:Array.from({length:n},(_,j)=>String.fromCharCode(65+j)),explanations:Array.from({length:size},(_,j)=>`Synthetic fixture explanation for option ${String.fromCharCode(65+j)}. This text exercises review layout; it is not course instruction.`),domain:i<4?'operations':'planning',module:i<4?'Operations':'Planning',lesson:'01.01 — Service maintenance',source:'Lessons/01.01 - Service maintenance.html'};
  });
  return {examId:'exam-001',number:1,questions,settings:{title:'Infrastructure Administration — Mock Exam',language:'en-US',count:8,minutes:60,passingScore:70,domains:[{id:'operations',label:'Operations',weight:50},{id:'planning',label:'Planning',weight:50}]}};
}
async function connect(url){
  const ws=new WebSocket(url),pending=new Map(),events=[];let id=0;
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result);}else events.push(m);});
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>{pending.delete(key);reject(new Error('CDP timeout: '+method));},12000);pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params}));});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.text+': '+JSON.stringify(r.exceptionDetails.exception));return r.result.value;};
  return {send,evaluate,events,close:()=>ws.close()};
}
test('real browser: introduction, answers, opaque pause, timeout, scoring, review, mobile and reset',{skip:!fs.existsSync(browser),timeout:90000},async t=>{
  fs.mkdirSync(work,{recursive:true});const dir=fs.mkdtempSync(path.join(work,'exam-browser-')),profile=path.join(dir,'profile'),file=path.join(dir,'preview.html');
  fs.writeFileSync(file,renderExam(specimen()));fs.mkdirSync(profile);
  const child=spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--remote-debugging-port=0','--remote-allow-origins=*','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
  let launchError;child.on('error',e=>launchError=e);let cdp;
  t.after(async()=>{try{if(cdp)await cdp.send('Browser.close');}catch{}cdp?.close();if(child.exitCode===null)child.kill();for(let i=0;i<40&&child.exitCode===null;i++)await delay(100);const resolved=fs.realpathSync(dir),relative=path.relative(fs.realpathSync(work),resolved);assert(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative));fs.rmSync(resolved,{recursive:true,maxRetries:20,retryDelay:100});});
  const portfile=path.join(profile,'DevToolsActivePort');for(let i=0;i<150&&!fs.existsSync(portfile);i++){if(launchError)throw launchError;await delay(100);}
  assert(fs.existsSync(portfile),'Headless browser did not start.');const port=Number(fs.readFileSync(portfile,'utf8').split('\n')[0]);
  const tabs=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(),tab=tabs.find(t=>t.type==='page');cdp=await connect(tab.webSocketDebuggerUrl);
  await cdp.send('Page.enable');await cdp.send('Runtime.enable');await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:'window.__examNow=1000000; Date.now=()=>window.__examNow;'});
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await cdp.send('Page.navigate',{url:pathToFileURL(file).href});
  for(let i=0;i<100;i++){if(await cdp.evaluate('!!document.querySelector("[data-action=start]")'))break;await delay(50);}
  const click=selector=>cdp.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const body=()=>cdp.evaluate('document.body.innerText');
  const screenshots=path.join(library,'.work/next-exam-preview');fs.mkdirSync(screenshots,{recursive:true});
  const capture=async name=>{const r=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(screenshots,name+'.png'),Buffer.from(r.data,'base64'));};
  assert.match(await body(),/Start exam/);assert(!/Practice mode|Settings|Share feedback/.test(await body()));await capture('01-introduction');
  await click('[data-action=start]');assert.match(await body(),/Question 1 of 8/);assert(!/Source:|Explanation|Your answer is correct/.test(await body()));
  await click('input[value=A]');assert.match(await body(),/1 of 8 answered/);await click('[data-action=mark]');assert.equal(await cdp.evaluate('document.querySelector("[data-action=mark]").getAttribute("aria-pressed")'),'true');
  await cdp.evaluate('window.__examNow+=15000');await delay(300);await capture('02-exam');await click('[data-action=pause]');assert.equal(await cdp.evaluate('document.getElementById("app").hidden && document.getElementById("app").inert'),true);assert(!/A team needs|Question 1 of/.test(await body()));await capture('03-paused');
  await cdp.evaluate('window.__examNow+=120000');await click('#resume');await delay(300);assert.equal(await cdp.evaluate('document.getElementById("timer").textContent'),'00:59:45');
  await click('[data-action=next]');await click('input[value=A]');await click('input[value=B]');await click('[data-action=next]');await click('input[value=A]');
  await click('[data-action=finish]');assert.match(await cdp.evaluate('document.getElementById("finish-note").textContent'),/5 unanswered.*1 marked/);await click('#continue');assert.equal(await cdp.evaluate('document.getElementById("finish-dialog").open'),false);
  await click('[data-action=finish]');await click('#confirm-finish');assert.match(await body(),/25%/);assert.match(await body(),/2\/8 correct/);assert.match(await body(),/00:00:15/);assert(!/Attempt 1|2026/.test(await body()));await capture('04-results');
  await click('[data-action=review]');assert.equal(await cdp.evaluate('document.querySelectorAll(".review-item").length'),8);assert.match(await body(),/Source:/);assert.equal(await cdp.evaluate('document.querySelectorAll("input[name=answer]").length'),0);await capture('05-review');
  await click('[data-filter=incorrect]');assert.equal(await cdp.evaluate('document.querySelectorAll(".review-item").length'),1);await click('[data-filter=marked]');assert.equal(await cdp.evaluate('document.querySelectorAll(".review-item").length'),1);
  await click('[data-filter=all]');await cdp.evaluate('document.getElementById("domain-filter").value="planning"; document.getElementById("domain-filter").dispatchEvent(new Event("change",{bubbles:true}));');assert.equal(await cdp.evaluate('document.querySelectorAll(".review-item").length'),4);await click('[data-action=expand]');assert.equal(await cdp.evaluate('document.querySelectorAll(".review-item[open]").length'),0);
  await cdp.send('Page.reload');for(let i=0;i<100;i++){if(await cdp.evaluate('!!document.querySelector("[data-action=start]")'))break;await delay(50);}await click('[data-action=start]');assert.match(await body(),/0 of 8 answered/);assert.equal(await cdp.evaluate('document.getElementById("timer").textContent'),'01:00:00');
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert(await cdp.evaluate('document.documentElement.scrollWidth<=window.innerWidth'));await click('[data-action=show-list]');assert.equal(await cdp.evaluate('document.getElementById("sidebar").classList.contains("open")'),true);await click('[data-action=jump][data-index="4"]');assert.match(await body(),/Question 5 of 8/);await capture('06-mobile');
  await cdp.evaluate('window.__examNow+=3600001');await delay(400);assert.match(await body(),/submitted automatically/);assert.match(await body(),/0\/8 correct/);
  const errors=cdp.events.filter(e=>e.method==='Runtime.exceptionThrown');assert.equal(errors.length,0,JSON.stringify(errors));
  assert.equal(fs.readFileSync(file,'utf8'),renderExam(specimen()),'Taking the exam changed its HTML file.');
});
