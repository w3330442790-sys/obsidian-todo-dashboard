'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/dashboard.cjs');
const C=require('../src/core.cjs');

test('home presets leave custom layouts available and put the relevant work first',()=>{
 assert.equal(D.homePreset({},true),'daily');
 assert.equal(D.homePreset({},false),'custom');
 assert.equal(D.homePreset({homePreset:'study'},false),'study');
 assert.equal(D.homePreset({homePreset:'custom'},true),'custom');
});
test('shortcut normalization trims entries, rejects invalid types and drops duplicates',()=>{
 const entry={type:'file',target:'课程.md',label:'课程'};
 assert.deepEqual(D.homeShortcuts([{...entry,label:' 课程 '},entry,{type:'url',target:'x',label:'x'}]),[entry]);
});
test('legacy theme values are paired with the closest supported palette',()=>{
 assert.deepEqual(D.normalizeTheme({color:'lavender',nightColor:'violet-night',style:'soft'}),{color:'lavender',nightColor:'violet-night',style:'soft'});
 assert.deepEqual(D.normalizeTheme({color:'grape',nightColor:'rose-night',style:'minimal'}),{color:'lavender',nightColor:'violet-night',style:'soft'});
 assert.equal(D.normalizeTheme({color:'honey'}).nightColor,'moon');
 assert.equal(D.normalizeTheme({color:'mint'}).color,'classic');
});
test('plan next action uses the earliest open linked task in an existing goal',()=>{
 const plan={id:'p',goals:[{id:'g'}]};
 const task=(id,date,more={})=>({id,date,status:'open',planGoal:{planId:'p',goalId:'g'},...more});
 assert.equal(C.nextPlanTask(plan,[task('later','2026-12-04'),task('first','2026-12-03'),task('done','2026-12-01',{status:'done'}),task('deleted','2026-12-01',{deleted:true}),task('orphan','2026-12-01',{planGoal:{planId:'p',goalId:'lost'}})]).id,'first');
});
test('countdown clamps recorded time and the current segment to the deadline',()=>{
 const timer={accumulated:10,runningSince:100,limitMs:30};
 assert.equal(C.elapsed(timer,200),30);
 assert.equal(C.timerEnd(timer,200),120);
 assert.equal(C.timerEnd({...timer,limitMs:null},200),200);
 assert.equal(C.remainingFocus(timer,115),5);
});
