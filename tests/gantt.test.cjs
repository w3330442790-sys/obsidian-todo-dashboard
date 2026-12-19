'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interval,progress}=require('../src/gantt.cjs');
const D=require('../src/dashboard.cjs');

test('inclusive intervals cross leap day and year boundaries',()=>{
 assert.deepEqual(interval('2028-02-28','2028-03-01','2028-02-27',7),
  {left:1,right:4,before:false,after:false});
 assert.deepEqual(interval('2026-12-31','2027-01-02','2027-01-01',7),
  {left:0,right:2,before:true,after:false});
});
test('clip long spans, keep single days, exclude backlog and unrelated dates',()=>{
 assert.deepEqual(interval('2026-01-01','2026-02-01','2026-01-05',7),
  {left:0,right:7,before:true,after:true});
 assert.equal(interval('2026-01-11',null,'2026-01-05',7).right,7);
 for(const date of [undefined,'','2026-01-12','2026-01-04']){
  assert.equal(interval(date,null,'2026-01-05',7),null);
 }
});
test('progress reflects goals, subtasks and explicit completion',()=>{
 assert.equal(progress({goals:[{value:3,target:5}],startDate:'2026-01-02',endDate:'2026-01-03'},true),60);
 assert.equal(progress({subtasks:[{done:true},{done:false}]}),50);
 assert.equal(progress({status:'done'},true),100);
 assert.equal(progress({}),0);
});
test('styles compose with day and night palettes and preserve old defaults',()=>{
 for(const style of ['soft','composer','paper','glass']){
  for(const color of Object.keys(D.PALETTES))assert.equal(D.normalizeTheme({color,style}).style,style);
 }
 assert.equal(D.homePreset({homePreset:'apex'},false),'apex');
 assert.equal(D.normalizeTheme({style:'unknown'}).style,'soft');
});
