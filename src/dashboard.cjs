'use strict';
const {addDays}=require('./core.cjs');
const WIDGETS=['stats','focus','inspiration','today','recent','custom','reflection','assistant','plans','week','trend'];
const NAMES={plans:'我的计划',week:'本周任务',stats:'概览统计',focus:'专注计时',today:'今日待办',recent:'最近笔记',custom:'笔记统计',assistant:'Codex 助手',inspiration:'灵感速记',reflection:'回顾复盘',trend:'任务完成趋势'};
const object=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
const clamp=(n,a,b,f)=>n==null||n===''?f:Number.isFinite(Number(n))?Math.min(b,Math.max(a,Number(n))):f;
const COMPACT_ORDER=['stats','today','inspiration','focus','recent','reflection','custom','plans','week','trend','assistant'];
const COMPACT_SPANS={plans:6,week:6,stats:12,today:5,inspiration:4,focus:3,recent:5,reflection:4,custom:3,assistant:12,trend:12};
const COMPACT_HEIGHTS={plans:280,week:280,stats:62,today:208,inspiration:208,focus:208,recent:220,reflection:220,custom:220,assistant:64,trend:210};
const minHeight=id=>id==='stats'?50:id==='assistant'?56:180;
const copy=value=>JSON.parse(JSON.stringify(value));
const PALETTES={
 classic:{label:'从容青',nightColor:'firefly'},
 ocean:{label:'海屿蓝',nightColor:'moon'},
 cedar:{label:'松林绿',nightColor:'cedar-night'},
 mist:{label:'雾霭蓝',nightColor:'mist-night'},
 rose:{label:'山茶红',nightColor:'rose-night'},
 slate:{label:'石墨灰',nightColor:'slate-night'},
 lavender:{label:'暮山紫',nightColor:'violet-night'}
};
const GRADIENTS={none:'纯色',aurora:'极光 · 薄荷与蓝紫',tide:'潮汐 · 海蓝与青绿',bloom:'花雾 · 丁香与蔷薇'};
const MOTIONS={off:'静止',slow:'缓慢流动',flow:'轻快流动'};
const LEGACY_PALETTES={amber:'mist',forest:'classic',mint:'classic',terracotta:'classic',honey:'ocean',strawberry:'lavender',grape:'lavender'};
function normalizeTheme(input){
 const raw=object(input);
 const color=Object.hasOwn(PALETTES,raw.color)?raw.color:
  Object.hasOwn(LEGACY_PALETTES,raw.color)?LEGACY_PALETTES[raw.color]:'classic';
 const gradient=Object.hasOwn(GRADIENTS,raw.gradient)?raw.gradient:raw.color==='amber'?'aurora':'none';
 const motion=Object.hasOwn(MOTIONS,raw.motion)?raw.motion:'off';
 return {...(gradient==='none'?{}:{gradient}),...(motion==='off'?{}:{motion}),color,nightColor:PALETTES[color].nightColor,style:['composer','paper','glass'].includes(raw.style)?raw.style:'soft'};
}

const HOME_PRESETS={daily:'日常工作',study:'学习研究',apex:'Apex · 全景看板',custom:'自定义布局'};
function homePreset(settings,themed){
 if(Object.hasOwn(HOME_PRESETS,settings.homePreset))return settings.homePreset;
 return themed&&settings.congrongHome!==false?'daily':'custom';
}

function homeShortcuts(input){
 const seen=new Set(),result=[];
 if(!Array.isArray(input))return result;
 for(const entry of input){
  if(!['file','folder','command'].includes(entry?.type))continue;
  const label=typeof entry.label==='string'?entry.label.trim():'';
  const target=typeof entry.target==='string'?entry.target.trim():'';
  const key=entry.type+':'+target;
  if(!label||!target||seen.has(key))continue;
  seen.add(key);
  result.push({type:entry.type,target,label});
 }
 return result;
}
function themeMode(element){
 return element.ownerDocument?.body?.classList.contains('theme-dark')?'night':'day';
}
function applyTheme(element,input){
 const {color,nightColor,style,gradient,motion}=normalizeTheme(input);
 const mode=themeMode(element);
 element.dataset.tdMode=mode;
 element.dataset.tdColor=mode==='night'?nightColor:color;
 element.dataset.tdStyle=style;
 if(gradient)element.dataset.tdGradient=gradient;else delete element.dataset.tdGradient;
 if(motion)element.dataset.tdMotion=motion;else delete element.dataset.tdMotion;
}
function showPlanning(settings){return settings.planningWidgets!==false;}
function completionTrend(tasks,today){
 const counts=new Map(Array.from({length:14},(_,index)=>[addDays(today,index-13),0]));
 for(const task of tasks){
  if(task.status==='done'&&!task.deleted&&counts.has(task.completedAt)){
   counts.set(task.completedAt,counts.get(task.completedAt)+1);
  }
 }
 return Array.from(counts,([date,count])=>({date,count}));
}
function normalizeLayout(input){const raw=object(input),order=[...new Set((Array.isArray(raw.order)?raw.order:COMPACT_ORDER).filter(id=>WIDGETS.includes(id)))];for(const id of WIDGETS)if(!order.includes(id))order.push(id);const result={version:4,order};for(const device of ['desktop','tablet']){result[device]={};for(const id of WIDGETS){const s=object(object(raw[device])[id]),fallback=device==='tablet'&&!['stats','assistant','trend'].includes(id)?6:COMPACT_SPANS[id];result[device][id]={span:Math.round(clamp(s.span,1,12,fallback)),height:Object.hasOwn(s,'height')?(s.height==null?null:clamp(s.height,minHeight(id),900,null)):COMPACT_HEIGHTS[id]};}}return result;}
function compactLayout(){return normalizeLayout({});}
function legacyLayout(){const result={version:3,order:[...WIDGETS]};for(const device of ['desktop','tablet']){result[device]={};for(const id of WIDGETS)result[device][id]={span:({stats:12,focus:4,inspiration:8,assistant:12})[id]||6,height:id==='focus'?240:null};}return result;}
function applyCompactSettings(input){const s=object(input),previous=(object(s.compactHome).active!==false&&object(s.compactHome).previous)||{dashboard:copy(s.dashboard||legacyLayout()),gallery:copy(object(s.gallery))};return{...s,dashboard:compactLayout(),gallery:{...object(s.gallery),height:120},compactHome:{version:1,active:true,previous:copy(previous)}};}
function migrateCompactSettings(input){return object(input.compactHome).version===1?input:applyCompactSettings(input);}
function restoreCompactSettings(input){const previous=object(input.compactHome).previous;if(!previous||!previous.dashboard||!previous.gallery)throw Error('没有可恢复的旧布局备份');return{...input,dashboard:copy(previous.dashboard),gallery:copy(previous.gallery),compactHome:{...input.compactHome,active:false}};}

function moveWidget(input,id,before){const x=normalizeLayout(input);if(!WIDGETS.includes(id)||id===before||before!=null&&!WIDGETS.includes(before))return x;x.order=x.order.filter(k=>k!==id);if(before==null)x.order.push(id);else x.order.splice(x.order.indexOf(before),0,id);return x;}
function moveWidgetAfter(input,id,after){const x=normalizeLayout(input);if(id===after||!WIDGETS.includes(after))return x;const rest=x.order.filter(k=>k!==id),next=rest[rest.indexOf(after)+1];return moveWidget(x,id,next||null);}
function dailyImage(paths,date,fixed){const sorted=[...new Set(paths)].sort();if(fixed&&sorted.includes(fixed))return fixed;if(!sorted.length)return null;const parts=String(date).split('-').map(Number),day=Math.floor(Date.UTC(parts[0],parts[1]-1,parts[2])/86400000);return sorted[(Math.abs(day)||0)%sorted.length];}
function themeIllustration(images,date,mode,color){
 const matchingMode=images.filter(image=>image.mode===mode);
 const matchingColor=matchingMode.filter(image=>image.palettes.includes(color));
 const choices=matchingColor.length?matchingColor:matchingMode;
 const file=dailyImage(choices.map(image=>image.file),date);
 return choices.find(image=>image.file===file);
}
function dropTarget(items,x,y){if(!items.length)return null;const last=items[items.length-1];if(y>Math.max(...items.map(i=>i.bottom))+5)return{id:last.id,after:true,edge:'bottom'};let hit=items.reduce((best,i)=>{const dx=Math.max(i.left-x,0,x-i.right),dy=Math.max(i.top-y,0,y-i.bottom),distance=dx*dx+dy*dy;return !best||distance<best.distance?{...i,distance}:best;},null);if(y<hit.top+Math.min(22,(hit.bottom-hit.top)*.2))return{id:hit.id,after:false,edge:'top'};if(y>hit.bottom-Math.min(22,(hit.bottom-hit.top)*.2))return{id:hit.id,after:true,edge:'bottom'};return{id:hit.id,after:x>(hit.left+hit.right)/2,edge:x>(hit.left+hit.right)/2?'right':'left'};}
function resizeSize(initial,dx,dy,gridWidth,gap,narrow,min=180){const unit=(gridWidth+gap)/12;return{span:narrow?initial.span:Math.round(clamp(initial.span+dx/unit,1,12,initial.span)),height:Math.round(clamp(initial.height+dy,min,900,initial.height))};}
function placeWidgets(view,parent,blocks,ui){
 view.layoutCleanup?.();const{el,button,select}=ui,p=view.plugin,layout=normalizeLayout(p.store.settings.dashboard),device=p.layoutDevice==='tablet'||view.contentEl.clientWidth<1100?'tablet':'desktop';const grid=el(parent,'div','td-widget-grid'+(view.state.editLayout?' is-editing':''));grid.dataset.device=device;const revision=p.store.token('settings','settings');const save=x=>p.run(()=>p.updateSettings({dashboard:normalizeLayout(x)},revision));
 let currentCleanup=null;view.layoutCleanup=()=>{currentCleanup?.();currentCleanup=null;};
 for(const id of layout.order){if(['plans','week'].includes(id)&&!showPlanning(p.store.settings)&&!view.state.editLayout)continue;const box=el(grid,'section','td-widget');box.dataset.widget=id;box.setAttribute('aria-label',NAMES[id]+'模块');const size=layout[device][id];box.style.gridColumn=`span ${size.span}`;if(size.height){box.style.height=size.height+'px';box.classList.add('has-custom-height');}
  if(view.state.editLayout){const controls=el(box,'div','td-widget-controls');const grip=button(controls,'⠿ '+NAMES[id],()=>{},'td-widget-grip');grip.setAttribute('aria-label','拖动 '+NAMES[id]);grip.title='拖动换位，方向键移动，Esc 取消';button(controls,'↑',()=>{const at=layout.order.indexOf(id);if(at>0)save(moveWidget(layout,id,layout.order[at-1]));},'td-small').setAttribute('aria-label','上移 '+NAMES[id]);button(controls,'↓',()=>{const at=layout.order.indexOf(id);if(at<layout.order.length-1)save(moveWidgetAfter(layout,id,layout.order[at+1]));},'td-small').setAttribute('aria-label','下移 '+NAMES[id]);select(controls,Array.from({length:12},(_,i)=>[String(i+1),(i+1)+' / 12']),String(size.span),value=>{const x=normalizeLayout(layout);x[device][id].span=Number(value);save(x);}).setAttribute('aria-label',NAMES[id]+'宽度');button(controls,'自适应',()=>{const x=normalizeLayout(layout);x[device][id].height=null;save(x);},'td-small');
   grip.addEventListener('keydown',event=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();const at=layout.order.indexOf(id);if(['ArrowUp','ArrowLeft'].includes(event.key)&&at>0)save(moveWidget(layout,id,layout.order[at-1]));else if(at<layout.order.length-1)save(moveWidgetAfter(layout,id,layout.order[at+1]));});
   grip.addEventListener('pointerdown',event=>begin(event,box,grip,'move',id,size));
  }
  const body=el(box,'div','td-widget-body');blocks[id]?.(body);
  if(view.state.editLayout){const handle=button(box,'↘',()=>{},'td-resize-handle');handle.setAttribute('aria-label','调整 '+NAMES[id]+'大小');handle.addEventListener('pointerdown',event=>begin(event,box,handle,'resize',id,size));handle.addEventListener('keydown',event=>{if(!event.key.startsWith('Arrow'))return;event.preventDefault();const x=normalizeLayout(layout),s=x[device][id];if(event.key==='ArrowLeft')s.span=Math.max(1,s.span-1);if(event.key==='ArrowRight')s.span=Math.min(12,s.span+1);if(event.key==='ArrowUp')s.height=Math.max(minHeight(id),(s.height||box.offsetHeight)-20);if(event.key==='ArrowDown')s.height=Math.min(900,(s.height||box.offsetHeight)+20);save(x);});}
 }
 function begin(event,box,handle,kind,id,size){if(event.button!==0)return;event.preventDefault();currentCleanup?.();const doc=box.ownerDocument,win=doc.defaultView,r=box.getBoundingClientRect(),startX=event.clientX,startY=event.clientY;let x=startX,y=startY,target=null,moved=false,ended=false,frame,ghost,badge,marker,newSize={...size,height:r.height};p.interacting=true;
  const cleanup=()=>{if(ended)return;ended=true;win.cancelAnimationFrame(frame);doc.removeEventListener('pointermove',move);doc.removeEventListener('pointerup',up);doc.removeEventListener('pointercancel',cancel);doc.removeEventListener('keydown',key);handle.removeEventListener('lostpointercapture',cancel);ghost?.remove();marker?.remove();badge?.remove();box.classList.remove('is-dragging');p.interacting=false;currentCleanup=null;};currentCleanup=cleanup;
  function show(){if(kind==='resize'){const gap=parseFloat(win.getComputedStyle(grid).columnGap)||0;newSize=resizeSize({span:size.span,height:r.height,width:r.width},x-startX,y-startY,grid.clientWidth,gap,view.contentEl.clientWidth<=650,minHeight(id));box.style.gridColumn=`span ${newSize.span}`;box.style.height=newSize.height+'px';box.classList.add('has-custom-height');if(!badge)badge=el(box,'div','td-size-badge');badge.textContent=newSize.span+' / 12 · '+newSize.height+'px';return;}
   if(!ghost){ghost=box.cloneNode(true);ghost.classList.add('td-drag-ghost');ghost.setAttribute('aria-hidden','true');ghost.style.width=r.width+'px';ghost.style.height=Math.min(r.height,180)+'px';doc.body.appendChild(ghost);box.classList.add('is-dragging');marker=el(doc.body,'div','td-drop-marker');}
   ghost.style.left=(x-(startX-r.left))+'px';ghost.style.top=(y-(startY-r.top))+'px';const rects=[...grid.children].filter(e=>e!==box).map(e=>({id:e.dataset.widget,...Object.fromEntries(['left','right','top','bottom'].map(k=>[k,e.getBoundingClientRect()[k]]))}));target=dropTarget(rects,x,y);if(target){const rect=rects.find(i=>i.id===target.id),vertical=['left','right'].includes(target.edge);marker.style.left=(target.edge==='right'?rect.right:rect.left)+'px';marker.style.top=(target.edge==='bottom'?rect.bottom:rect.top)+'px';marker.style.width=(vertical?3:rect.right-rect.left)+'px';marker.style.height=(vertical?rect.bottom-rect.top:3)+'px';}}
  function move(e){if(e.pointerId!==event.pointerId)return;x=e.clientX;y=e.clientY;if(!moved&&Math.hypot(x-startX,y-startY)<5)return;moved=true;show();}
  function scroll(){if(ended)return;const rect=view.contentEl.getBoundingClientRect();if(moved&&kind==='move'){const amount=y<rect.top+55?-14:y>rect.bottom-55?14:0;if(amount){view.contentEl.scrollTop+=amount;show();}}frame=win.requestAnimationFrame(scroll);}
  function up(e){if(e.pointerId!==event.pointerId)return;const success=moved;cleanup();if(success){if(kind==='resize'){const next=normalizeLayout(layout);next[device][id]=newSize;save(next);}else if(target)save(target.after?moveWidgetAfter(layout,id,target.id):moveWidget(layout,id,target.id));else if(p.pendingRefresh)p.refresh();}else if(p.pendingRefresh)p.refresh();}
  function cancel(){cleanup();if(kind==='resize'&&box.isConnected){box.style.gridColumn=`span ${size.span}`;box.style.height=size.height?size.height+'px':'';box.classList.toggle('has-custom-height',!!size.height);}if(p.pendingRefresh)p.refresh();}
  function key(e){if(e.key==='Escape'){e.preventDefault();cancel();}}
  doc.addEventListener('pointermove',move);doc.addEventListener('pointerup',up);doc.addEventListener('pointercancel',cancel);doc.addEventListener('keydown',key);handle.addEventListener('lostpointercapture',cancel);handle.setPointerCapture?.(event.pointerId);scroll();
 }
 return grid;
}
module.exports={WIDGETS,NAMES,normalizeLayout,moveWidget,moveWidgetAfter,dailyImage,themeIllustration,clamp,placeWidgets,dropTarget,resizeSize,compactLayout,applyCompactSettings,migrateCompactSettings,restoreCompactSettings,GRADIENTS,MOTIONS,PALETTES,HOME_PRESETS,homePreset,homeShortcuts,normalizeTheme,themeMode,applyTheme,showPlanning,completionTrend};
