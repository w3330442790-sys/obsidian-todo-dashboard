'use strict';
const C=require('./core.cjs');
const P=require('./plans-view.cjs');

// Calendar days in UTC avoid local daylight-saving offsets.
const day=date=>Date.parse(date+'T00:00:00Z')/86400000;
function interval(start,end,first,count){
 const a=day(start)-day(first),b=day(end||start)-day(first);
 if(!Number.isFinite(a+b)||a>b||b<0||a>=count)return null;
 return {left:Math.max(0,a),right:Math.min(count,b+1),before:a<0,after:b>=count};
}
function progress(item,plan){
 if(item.status==='done')return 100;
 if(plan)return C.planProgress(item).actual;
 const subs=item.subtasks||[];
 return subs.length?Math.round(100*subs.filter(x=>x.done).length/subs.length):0;
}
function render(view,parent,tasks,ui){
 const {el,button,select}=ui,{state:s,plugin:p}=view;
 const today=C.localDate(),count=s.ganttDays||14,first=s.ganttFirst||C.addDays(today,-2);
 const dates=Array.from({length:count},(_,i)=>C.addDays(first,i));
 const box=el(parent,'section','td-gantt');
 const nav=el(box,'div','td-toolbar');
 const move=date=>{s.ganttFirst=date;view.render();};
 button(nav,'‹ 上一段',()=>move(C.addDays(first,-count)));
 button(nav,'今天',()=>move(C.addDays(today,-2)));
 button(nav,'下一段 ›',()=>move(C.addDays(first,count)));
 const input=el(nav,'input','td-input');
 input.type='date';input.value=first;input.setAttribute('aria-label','甘特图起始日');
 input.addEventListener('change',()=>{if(input.value)move(input.value);});
 select(nav,[7,14,30].map(n=>[String(n),n+' 天']),String(count),v=>{
  s.ganttDays=Number(v);view.render();
 }).setAttribute('aria-label','甘特图跨度');
 button(nav,'＋ 新建计划',()=>P.editor(view,null,ui),'td-link');
 const scroll=el(box,'div','td-g-scroll');
 scroll.tabIndex=0;scroll.setAttribute('aria-label','计划与任务排期');
 const grid=el(scroll,'div','td-g-grid');
 grid.style.setProperty('--days',count);
 grid.style.setProperty('--min-track',count*34+'px');
 el(grid,'strong','td-g-name td-g-corner',first.slice(5)+' — '+dates.at(-1).slice(5));
 const header=el(grid,'div','td-g-track td-g-header');
 for(const date of dates){
  const weekday=C.parseDate(date).getDay();
  const cell=el(header,'span',date===today?'is-now':weekday%6===0?'is-rest':'');
  el(cell,'small','',date===today?'今':'日一二三四五六'[weekday]);
  el(cell,'b','',date.slice(8));
  cell.title=date;
 }
 const now=dates.indexOf(today);
 let rows=0;
 function row(item,plan=false){
  const start=plan?item.startDate:item.date,end=item.endDate||start;
  const span=interval(start,end,first,count);
  if(!span)return;
  rows++;
  const value=progress(item,plan);
  const open=()=>plan?P.editor(view,item,ui):p.editTask(item);
  const label=button(grid,item.title,open,'td-g-name');
  const hint=item.title+' · '+start+' 至 '+end+' · '+value+'%';
  label.title=hint;
  el(label,'small','',(plan?'计划':item.status==='done'?'已完成':end<today?'逾期':'任务')+' · '+value+'%');
  const track=el(grid,'div','td-g-track');
  if(now>=0)el(track,'span','is-now').style.gridColumn=String(now+1);
  const bar=button(track,'',open,'td-g-bar');
  bar.setAttribute('aria-label',hint);bar.title=hint;
  bar.style.gridColumn=(span.left+1)+' / '+(span.right+1);
  bar.dataset.kind=item.status==='done'?'done':end<today?'late':plan?'plan':'task';
  bar.classList.toggle('before',span.before);bar.classList.toggle('after',span.after);
  const fill=el(bar,'span','');
  // Clip the actual progress boundary when a plan extends past the window.
  const boundary=day(start)-day(first)+(day(end)-day(start)+1)*value/100;
  fill.style.width=Math.min(100,Math.max(0,100*(boundary-span.left)/(span.right-span.left)))+'%';
  if(span.right-span.left>=3)el(bar,'b','',item.title);
 }
 const plans=[...(p.store.plans?.values()||[])].filter(x=>!x.deleted&&(s.showDone||x.status!=='done'));
 const linked=new Set(tasks.map(t=>t.planGoal?.planId));
 for(const plan of plans){
  if(s.list&&!linked.has(plan.id))continue;
  if(s.query&&!plan.title.toLowerCase().includes(s.query.toLowerCase())&&!linked.has(plan.id))continue;
  row(plan,true);
 }
 const backlog=[];
 for(const task of tasks)if(task.date)row(task);else backlog.push(task);
 if(!rows)el(box,'p','td-empty','这段时间没有排期，可切换日期或新建任务。');
 if(backlog.length){
  const details=el(box,'details','td-g-backlog');
  el(details,'summary','','未排期 · '+backlog.length+' 项');
  for(const task of backlog)button(details,task.title,()=>p.editTask(task),'td-link');
 }
}
module.exports={interval,progress,render};
