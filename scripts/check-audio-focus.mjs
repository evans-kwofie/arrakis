import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const source = await fs.readFile(new URL('../src/reader/audioFocus.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { watchExternalAudio } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture(check) {
  const queue = []; let interrupts = 0;
  const stop = watchExternalAudio(check, () => interrupts++, fn => { const task = {fn, cancelled:false};queue.push(task); return () => {task.cancelled=true;}; });
  return { stop, get interrupts(){return interrupts;}, async tick(){await settle();const task=queue.shift();if(task&&!task.cancelled)task.fn();await settle();}, get pending(){return queue.filter(t=>!t.cancelled).length;} };
}
test('sustained external audio pauses once and never auto resumes', async()=>{
  const f=fixture(async()=>({supported:true,active:true})); await f.tick(); assert.equal(f.interrupts,1);assert.equal(f.pending,0);await f.tick();assert.equal(f.interrupts,1);f.stop();
});
test('brief audio and quiet intervals do not pause radio',async()=>{
  const states=[true,false,true,false,false];const f=fixture(async()=>({supported:true,active:states.shift()??false}));for(let i=0;i<5;i++)await f.tick();assert.equal(f.interrupts,0);f.stop();assert.equal(f.pending,0);
});
test('unsupported platform stops polling without interrupting',async()=>{
  const f=fixture(async()=>({supported:false,active:false}));await settle();assert.equal(f.pending,0);assert.equal(f.interrupts,0);f.stop();
});
test('transient native errors reset debounce and recover',async()=>{
  let calls=0;const f=fixture(async()=>{if(++calls===2)throw Error('unavailable');return {supported:true,active:true};});await f.tick();assert.equal(f.interrupts,0);await f.tick();assert.equal(f.interrupts,0);await f.tick();assert.equal(f.interrupts,1);f.stop();
});
test('late native result cannot pause a closed or replaced player',async()=>{
  let resolve;const f=fixture(()=>new Promise(r=>{resolve=r;}));f.stop();resolve({supported:true,active:true});await settle();assert.equal(f.pending,0);assert.equal(f.interrupts,0);
});
