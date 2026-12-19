'use strict';
const {Plugin,ItemView,Modal,Notice,PluginSettingTab,getAllTags,Platform,requestUrl,setIcon}=require('obsidian');
const C=require('./core.cjs');const {Store}=require('./store.cjs');const V=require('./views.cjs');
const D=require('./dashboard.cjs');const A=require('./assistant.cjs');const R=require('./reflection.cjs');const {JournalStore}=require('./journal.cjs');const {LocalCourse}=require('./local-course.cjs');const {CourseService}=require('./course.cjs');const {XftjBridge}=require('./xftj-bridge.cjs');const {ShareReader}=require('./share-reader.cjs');const {GenerationRunner}=require('./generation.cjs');const {DocumentReader}=require('./documents.cjs');
const VIEW='todo-dashboard-view';
const G=require('./global-theme.cjs');
const {ExplorerOrder}=require('./explorer-order.cjs');
const Literature=require('./literature-view.cjs');
const LiteratureData=require('./literature.cjs');
const LiteraturePdf=require('./literature-pdf.cjs');
const {EasyScholar}=require('./easyscholar.cjs');
const {PublicationLookup}=require('./publication-lookup.cjs');
const {ZoteroLocal}=require('./zotero-local.cjs');
const {renderReaderTools}=require('./literature-reader.cjs');
const {extensionEnabled,renderExtensions}=require('./literature-extensions.cjs');
const EASY_SCHOLAR_SECRET='todo-dashboard-easyscholar';
const DEFAULTS={lists:[{id:'study',name:'学习',color:'#149e9a'},{id:'work',name:'工作',color:'#6488d8'},{id:'life',name:'生活',color:'#d58c48'}],stats:[],recentSort:'modified',excludedFolders:[]};
function clone(o){return JSON.parse(JSON.stringify(o));}
function taskDraft(seed){
 return {id:C.uid(),title:'',description:'',status:'open',date:'',startTime:'',endTime:'',quadrant:'today',listId:'',repeat:'none',subtasks:[],createdAt:new Date().toISOString(),...seed};
}
function formField(parent,label,type,value){const wrap=V.el(parent,'label','td-field');V.el(wrap,'span','',label);const input=V.el(wrap,type==='textarea'?'textarea':'input','td-input');if(type!=='textarea')input.type=type;input.value=value??'';return input;}
function formSelect(parent,label,options,value){const wrap=V.el(parent,'label','td-field');V.el(wrap,'span','',label);const input=V.select(wrap,options,value,()=>{});input.setAttribute('aria-label',label);return input;}
const literatureUI={...V,formField,formSelect};
function validRoot(root){return !!root&&root===root.trim()&&!root.startsWith('.')&&!root.startsWith('/')&&!root.includes('\\')&&!root.split('/').some(s=>!s||s==='.'||s==='..'||/[<>:"|?*]/.test(s));}
class TaskModal extends Modal{
 constructor(p,task,seed={}){super(p.app);this.p=p;this.original=task;this.token=task?p.store.token('task',task.id):undefined;this.task=task?clone({...task,subtasks:task.subtasks||[]}):taskDraft(seed);}
 onOpen(){
  const t=this.task,root=this.contentEl;root.classList.add('td-modal');D.applyTheme(root,this.p.store.settings.theme);V.heading(root,'TASK / 任务',this.original?'编辑任务':'写下一个安排');
  const form=V.el(root,'form','td-form');this.form=form;const title=formField(form,'任务名称','text',t.title);title.required=true;title.placeholder='下一件想做的事…';
  if(t.planGoal){
   const plan=this.p.store.plans.get(t.planGoal.planId),goal=plan?.goals.find(g=>g.id===t.planGoal.goalId);
   if(plan&&!plan.deleted&&goal)V.button(form,`查看计划 ↗ ${plan.title} / ${goal.title}`,()=>{this.close();this.p.run(()=>this.p.openPlan(t.planGoal));},'td-link td-task-plan-link');
   else V.el(form,'p','td-muted','关联的计划或子目标已移除。');
  }
  const grid=V.el(form,'div','td-form-grid');const date=formField(grid,'计划日期（可留空）','date',t.date),start=formField(grid,'开始时间（可选）','time',t.startTime),end=formField(grid,'结束时间（可选）','time',t.endTime);
  const endDate=formField(grid,'结束日期（范围任务，可选）','date',t.endDate||'');
  const difficulty=formSelect(grid,'任务难度',Object.entries(C.DIFFICULTIES).map(([k,v])=>[k,v.label]),t.difficulty||'normal');
  const list=formSelect(grid,'分类清单',[['','未分类'],...(this.p.store.settings.lists||[]).map(l=>[l.id,l.name])],t.listId||'');
  const q=formSelect(grid,'所属象限',Object.entries(C.QUADRANTS),t.quadrant||'today');
  const repeat=formSelect(grid,'重复规则',[['none','不重复'],['daily','每天'],['weekly','每周'],['monthly','每月']],t.repeat||'none');
  V.el(form,'p','td-muted td-small','重复任务未完成时不生成下一次；完成后安排下一个周期。');
  const desc=formField(form,'备注','textarea',t.description),note=formField(form,'关联笔记路径（可选）','text',t.note||'');note.placeholder='例如：科研/综述.md';
  if(t.note)V.button(form,'打开关联笔记 ↗',()=>this.p.app.workspace.openLinkText(t.note,'',false),'td-link');
  const subSection=V.el(form,'div','td-subtasks');V.el(subSection,'h3','','步骤 / 子任务');const rows=V.el(subSection,'div','');
  const renderSubs=()=>{rows.replaceChildren();t.subtasks.forEach((s,i)=>{const row=V.el(rows,'div','td-subtask-edit');const check=V.el(row,'input','td-check');check.type='checkbox';check.checked=s.done;check.setAttribute('aria-label','完成子任务');check.onchange=()=>{s.done=check.checked;};const text=V.el(row,'input','td-input');text.value=s.title;text.setAttribute('aria-label','子任务名称');text.oninput=()=>{s.title=text.value;};V.button(row,'移除',()=>{t.subtasks.splice(i,1);renderSubs();},'td-small');});};renderSubs();V.button(subSection,'＋ 添加步骤',()=>{t.subtasks.push({id:C.uid(),title:'',done:false});renderSubs();},'td-link');
  const error=V.el(form,'p','td-error');error.setAttribute('role','alert');const actions=V.el(form,'div','td-modal-actions');
  if(this.original){V.button(actions,'删除任务',()=>this.commit(async()=>{await this.p.saveTask({...this.original,deleted:true},this.token);this.close();},error),'td-danger');V.button(actions,t.status==='done'?'取消完成':'标记完成',()=>this.commit(async()=>{const edited=this.read();await this.p.saveTask(edited,this.token);await this.p.toggleTask(edited);this.close();},error));}
  V.button(actions,'取消',()=>this.close());const save=V.button(actions,'保存任务',()=>{} ,'mod-cta');save.type='submit';
  this.read=()=>{
   if(!title.value.trim())throw Error('请输入任务名称');if(repeat.value!=='none'&&!date.value)throw Error('重复任务需要计划日期');
   if(start.value&&end.value&&end.value<=start.value)throw Error('结束时间需晚于开始时间；跨日安排请拆为两天');
   C.validateTaskSchedule({date:date.value,endDate:endDate.value,startTime:start.value,endTime:end.value,repeat:repeat.value,difficulty:difficulty.value});
   const dateChanged=date.value!==t.date;
   return {...t,title:title.value.trim(),date:date.value,endDate:endDate.value,difficulty:difficulty.value,startTime:start.value,endTime:end.value,listId:list.value,quadrant:q.value,repeat:repeat.value,repeatAnchor:date.value?(dateChanged?Number(date.value.slice(8)):t.repeatAnchor||Number(date.value.slice(8))):null,description:desc.value,note:note.value.trim(),subtasks:t.subtasks.filter(s=>s.title.trim()).map(s=>({...s,title:s.title.trim()})),updatedAt:new Date().toISOString()};
  };
  form.onsubmit=e=>{e.preventDefault();if(form.reportValidity())this.commit(async()=>{await this.p.saveTask(this.read(),this.token);this.close();},error);};
  setTimeout(()=>title.focus(),50);
 }
 async commit(action,error){if(this.busy)return;this.busy=true;try{await action();}catch(e){error.textContent=e.message;}finally{this.busy=false;}}
 onClose(){this.contentEl.replaceChildren();}
}
class SimpleModal extends Modal{
 constructor(p,title,build){super(p.app);this.p=p;this.titleText=title;this.build=build;}
 onOpen(){this.contentEl.classList.add('td-modal');D.applyTheme(this.contentEl,this.p.store.settings.theme);V.heading(this.contentEl,'TODO WORKSPACE',this.titleText);this.cleanup=this.build(this.contentEl,this);}
 onClose(){if(typeof this.cleanup==='function')this.cleanup();this.contentEl.replaceChildren();}
}
class DashboardView extends ItemView{
 constructor(leaf,p){super(leaf);this.plugin=p;this.state={page:'home',month:C.localDate().slice(0,7),selectedDate:C.localDate(),timelineDate:C.localDate(),list:'',showDone:true,query:''};}
 getViewType(){return VIEW;}getDisplayText(){return '从容 · Todo 工作台';}getIcon(){return 'layout-dashboard';}
 getLayoutTier(){const width=this.contentEl.clientWidth;return width<=650?'narrow':width<1100?'middle':'wide';}
 async onOpen(){this.plugin.views.add(this);this.layoutTier=this.getLayoutTier();const Observer=this.contentEl.ownerDocument?.defaultView?.ResizeObserver;if(Observer){this.resizeObserver=new Observer(()=>{const tier=this.getLayoutTier();if(tier!==this.layoutTier){this.layoutTier=tier;if(this.plugin.interacting)this.plugin.pendingRefresh=true;else this.render();}});this.resizeObserver.observe(this.contentEl);}this.render();}
 async onClose(){this.resizeObserver?.disconnect();this.layoutCleanup?.();this.plugin.interacting=false;this.plugin.assistant?.unsubscribe(this);this.plugin.views.delete(this);if(this.plugin.pendingRefresh)this.plugin.refresh();}
 go(page){if(page==='courses'&&!this.state.course?.busy&&this.state.course)this.state.course.courses=null;this.state.page=page;this.render();}
 showOverdue(){Object.assign(this.state,{taskRange:'overdue',list:'',query:'',overdueSelection:new Set()});this.go('today');}
 render(){
  this.layoutCleanup?.();this.plugin.interacting=false;
  this.plugin.assistant?.unsubscribe(this);
  if(this.plugin.ready===false){const host=this.contentEl;host.replaceChildren();host.classList.add('td-host');const box=V.el(host,'div','td-main');V.heading(box,'TODO WORKSPACE',this.plugin.initError?'工作台暂未加载完成':'正在加载工作台…',this.plugin.initError||'等待笔记库就绪');if(this.plugin.initError)V.button(box,'重试加载',()=>this.plugin.run(()=>this.plugin.initializeData()),'mod-cta');return;}
  V.render(this);
 }
}
class SettingsTab extends PluginSettingTab{
 constructor(app,p){super(app,p);this.p=p;}
 display(){this.containerEl.replaceChildren();V.heading(this.containerEl,'TODO WORKSPACE','Todo 工作台');V.el(this.containerEl,'p','','任务和专注记录保存在普通笔记库文件中。请将 Todo工作台 与 课程笔记 两个目录纳入 EasySync，两端均需安装插件。');V.button(this.containerEl,'打开偏好设置',()=>this.p.preferences(),'mod-cta');V.el(this.containerEl,'p','td-muted','当前数据目录：'+this.p.store.root);}
}
class TodoPlugin extends Plugin{
 async onload(){
  this.views=new Set();this.lastDay=C.localDate();this.ready=false;this.local=(await this.loadData())||{};
  this.local.root=validRoot(this.local.root)?this.local.root:'Todo工作台';
  this.store=new Store(this.app.vault,this.local.root);this.registerView(VIEW,leaf=>new DashboardView(leaf,this));
  this.timer=null;this.localKey=`todo-dashboard:timer:${this.app.vault.getName()}:${this.local.root}`;
  this.assistant=new A.AssistantController(this,{desktop:!!Platform?.isDesktopApp});this.layoutDevice=Platform?.isDesktopApp?'desktop':'tablet';this.galleryCredits=new Map();
  this.journal=new JournalStore(this.app.vault,this.store.root,path=>this.store.ensureFolder(path));
  let xftj={};try{xftj=JSON.parse(localStorage.getItem(this.localKey+':xftj')||'{}');}catch{}this.xftjSettings=xftj;
  this.courseBridge=Platform?.isDesktopApp?new XftjBridge({script:xftj.script,python:xftj.python||'python'}):null;
  this.shareReader=new ShareReader({request:options=>requestUrl(options)});
  this.easyScholar=new EasyScholar(options=>requestUrl(options),()=>this.easyScholarKey());
  this.publicationLookup=new PublicationLookup(options=>requestUrl(options));
  this.zoteroLocal=Platform?.isDesktopApp?new ZoteroLocal(options=>requestUrl(options)):null;
  this.courses=new CourseService({vault:this.app.vault,ensureFolder:path=>this.store.ensureFolder(path),generate:(prompt,options)=>this.generateJob(prompt,options),bridge:this.courseBridge,shareReader:this.shareReader,localGenerate:Platform?.isDesktopApp?(text,options)=>new LocalCourse({request:args=>requestUrl(args)}).run(text,options):null,reader:Platform?.isDesktopApp?new DocumentReader():null});
  try{this.timer=JSON.parse(localStorage.getItem(this.localKey)||'null');}catch{new Notice('计时恢复数据损坏，请检查本机存储');}
  if(this.timer&&(!Array.isArray(this.timer.segments)||typeof this.timer.accumulated!=='number'))this.timer=null;
  this.addRibbonIcon('layout-dashboard','打开 Todo 首页',()=>this.open());
  this.addCommand({id:'open-dashboard',name:'打开首页仪表盘',callback:()=>this.open()});
  this.addCommand({id:'open-calendar',name:'打开日程概览',callback:()=>this.open('calendar')});
  this.addCommand({id:'open-courses',name:'打开课程录音与习题整理',callback:()=>this.open('courses')});
  this.addCommand({id:'open-literature',name:'打开文献专区',callback:()=>this.open('literature')});
  this.addCommand({id:'open-journal',name:'打开灵感与复盘',callback:()=>this.open('journal')});
  this.addCommand({id:'open-codex',name:'打开 Codex 笔记助手',callback:()=>this.open('assistant')});
  this.addCommand({id:'new-task',name:'新建任务',callback:()=>this.editTask(null,{date:C.localDate()})});
  this.addCommand({id:'quick-task',name:'快速记任务',callback:()=>this.quickTask()});
  this.explorerOrder=new ExplorerOrder(this,{icon:setIcon,storage:localStorage,
   onConflicts:conflicts=>{
    if(conflicts.length>(this.sortConflictCount||0))new Notice('文件树顺序有同步冲突，请在 Todo 工作台选择要保留的版本。');
    this.sortConflictCount=conflicts.length;
    this.refresh();
   },
   onErrors:errors=>{this.orderErrors=errors;this.refresh();}
  });
  this.explorerOrder.start();
  this.themeDocuments=new Set([document]);
  if(typeof this.app.workspace.on==='function'){
   this.registerEvent(this.app.workspace.on('css-change',()=>this.updateAppearance()));
   this.registerEvent(this.app.workspace.on('active-leaf-change',leaf=>this.attachLiteraturePdfAction(leaf?.view)));
   this.registerEvent(this.app.workspace.on('file-open',()=>this.attachLiteraturePdfAction(this.app.workspace.getMostRecentLeaf?.()?.view)));
   this.registerEvent(this.app.workspace.on('window-open',(_,win)=>{
    this.themeDocuments.add(win.document);
    if(this.ready)G.applyAppPalette(win.document,this.store.settings);
   }));
   this.registerEvent(this.app.workspace.on('window-close',(_,win)=>this.themeDocuments.delete(win.document)));
  }
  this.app.workspace.trigger?.('parse-style-settings');
  this.addCommand({id:'toggle-focus',name:'开始 / 暂停 / 继续专注',callback:()=>this.run(()=>this.timer?this.toggleTimer():this.startTimer(null))});
  this.addSettingTab(new SettingsTab(this.app,this));
  for(const event of ['create','modify','delete','rename'])this.registerEvent(this.app.vault.on(event,(file,oldPath)=>{if(file.path.startsWith(this.store.root+'/')||oldPath?.startsWith(this.store.root+'/')||file.path.startsWith(this.courses.root+'/')||oldPath?.startsWith(this.courses.root+'/'))this.scheduleReload(file);else if(file.extension==='md')this.scheduleRender();}));
  this.registerEvent(this.app.metadataCache.on('changed',file=>{if(!file?.path?.startsWith(this.store.root+'/'))this.scheduleRender();}));
  this.registerInterval(globalThis.setInterval(()=>this.tick(),1000));
  this.registerDomEvent(document,'visibilitychange',()=>{if(document.hidden){this.hiddenAt=Date.now();this.persistTimer();}else{const gap=this.hiddenAt?Date.now()-this.hiddenAt:0;if(gap>60000&&this.timer?.runningSince!=null)this.reviewTimer(this.hiddenAt);else this.refresh();this.hiddenAt=null;}});
  this.app.workspace.onLayoutReady(()=>this.run(async()=>{
   this.explorerOrder.attach();
   this.app.workspace.iterateAllLeaves?.(leaf=>this.themeDocuments.add(leaf.view.containerEl.ownerDocument));
   await this.initializeData();
   if(this.local.autoOpen!==false)await this.open();
   if(this.timer)this.reviewTimer(this.timer.savedAt||Date.now());
  }));
 }
 async initializeData(){
  if(this.initializing)return this.initializing;
  this.initError=null;
  this.initializing=(async()=>{
   await this.store.load();await this.journal.load();
   const settingsPath=this.store.root+'/设置.md';
   if(!this.store.paths.has('settings:settings')&&!this.app.vault.getAbstractFileByPath(settingsPath)&&!await this.app.vault.adapter?.exists?.(settingsPath))await this.store.saveSettings(clone(DEFAULTS));
   if(!this.store.errors.some(e=>e.path===settingsPath)){const compact=D.migrateCompactSettings(this.store.settings);if(compact!==this.store.settings)await this.store.saveSettings(compact,this.store.token('settings','settings'));}
   await this.run(()=>this.explorerOrder.initialize());
   await this.repairRepeats();await this.loadGalleryCredits();this.ready=true;this.applyAppPalette();this.refresh();
   this.attachLiteraturePdfAction(this.app.workspace.getMostRecentLeaf?.()?.view);
  })().catch(error=>{this.initError=error.message;this.refresh();throw error;}).finally(()=>{this.initializing=null;});
  return this.initializing;
 }
 onunload(){this.jobAbort?.abort();this.literaturePdfAction?.remove();this.explorerOrder?.stop();for(const view of this.views)view.layoutCleanup?.();this.themeDocuments?.forEach(doc=>G.applyAppPalette(doc));this.themeDocuments?.clear();clearTimeout(this.reloadHandle);clearTimeout(this.renderHandle);this.assistant?.close();this.persistTimer();}
 async run(fn){try{return await fn();}catch(e){console.error('[Todo 工作台]',e);new Notice('操作未完成：'+e.message,8000);}}
 refresh(){if(this.interacting){this.pendingRefresh=true;return;}this.pendingRefresh=false;for(const v of this.views)v.render();}
 tick(today=C.localDate()){this.expireTimer();if(this.lastDay!==today){this.lastDay=today;this.refresh();}for(const view of this.views){const now=new Date();for(const e of view.contentEl.querySelectorAll('[data-now-line]'))e.style.top=(now.getHours()+now.getMinutes()/60)*Number(e.dataset.hourHeight||48)+'px';for(const e of view.contentEl.querySelectorAll('[data-timer]'))e.textContent=this.timerDisplay();const totals=R.focusTotals([...(this.store.sessions?.values()||[])],this.timer);for(const e of view.contentEl.querySelectorAll('[data-focus-total]'))e.textContent=C.duration(totals[e.dataset.focusTotal]||0);}}
 scheduleRender(){clearTimeout(this.renderHandle);this.renderHandle=setTimeout(()=>this.refresh(),400);}
 scheduleReload(file){if(this.ready===false)return;if(file&&file.extension!=='md')this.assetDirty=true;clearTimeout(this.reloadHandle);this.reloadHandle=setTimeout(()=>this.run(()=>this.reload()),350);}
 async reload(){const fingerprint=()=>JSON.stringify([...(this.store.snapshots||[])].sort((a,b)=>a[0].localeCompare(b[0])))+JSON.stringify(this.store.errors)+JSON.stringify([...(this.journal?.snapshots||[])])+JSON.stringify(this.journal?.errors);const before=fingerprint();await this.store.load();await this.journal?.load();await this.repairRepeats();await this.loadGalleryCredits();if(before!==fingerprint()||this.assetDirty){this.assetDirty=false;this.applyAppPalette();this.refresh();}}
 async repairRepeats(){
  for(const task of [...this.store.tasks.values()]){
   if(task.deleted||task.status!=='done'||!task.completedAt||task.repeatIssued)continue;
   try{
    const revision=this.store.token?.('task',task.id);
    const next=C.nextOccurrence(task,task.completedAt);if(!next)continue;
    const series=task.seriesId||task.id;
    const successorExists=[...this.store.tasks.values()].some(t=>t.id!==task.id&&(t.seriesId||t.id)===series&&(t.status==='open'||t.date>task.date));
    if(!successorExists&&!this.store.tasks.has(next.id))await this.store.ensureTask(next);
    await this.store.saveTask({...task,repeatIssued:true},revision);
   }catch(e){this.store.errors.push({path:this.store.paths?.get('task:'+task.id)||`任务 ${task.id}`,message:'重复任务修复失败：'+e.message});}
  }
 }
 async open(page='home',state={}){
  let leaf=this.app.workspace.getLeavesOfType(VIEW)[0];if(!leaf){leaf=this.app.workspace.getLeaf('tab');await leaf.setViewState({type:VIEW,active:true});}await this.app.workspace.revealLeaf(leaf);Object.assign(leaf.view.state,state);leaf.view.go(page);return leaf.view;
 }
 async openPlan({planId,goalId}){
  const plan=this.store.plans.get(planId);
  if(!plan||plan.deleted)throw Error('关联的计划已移除');
  const view=await this.open('plans',{planStatus:plan.status});
  const card=[...view.contentEl.querySelectorAll('[data-plan-id]')].find(el=>el.dataset.planId===planId);
  const goal=[...(card?.querySelectorAll('[data-goal-id]')||[])].find(el=>el.dataset.goalId===goalId);
  const target=goal||card;
  if(target){target.tabIndex=-1;target.focus();}
 }
 list(id){return (this.store.settings.lists||[]).find(l=>l.id===id);}
 notes(){return this.app.vault.getMarkdownFiles().filter(f=>!f.path.startsWith(this.store.root+'/'));}
 noteTags(file){const cache=this.app.metadataCache.getFileCache(file);return cache?(getAllTags(cache)||[]):[];}
 editTask(task,seed={}){if(this.ready===false){new Notice('工作台正在等待笔记库加载，请稍后重试');return;}new TaskModal(this,task,seed).open();}
 quickTask(planGoal){
  if(this.ready===false){new Notice('工作台正在等待笔记库加载，请稍后重试');return;}
  const plan=planGoal&&this.store.plans.get(planGoal.planId),goal=plan?.goals.find(g=>g.id===planGoal.goalId);
  if(planGoal&&(!plan||plan.deleted||!goal)){new Notice('关联的计划或子目标已移除');return;}
  const task=taskDraft(planGoal?{planGoal}:{});
  new SimpleModal(this,planGoal?'创建下一步':'快速记任务',(root,m)=>{
   if(goal)V.el(root,'p','td-muted',`${plan.title} / ${goal.title}`);
   const form=V.el(root,'form','td-form');
   const title=formField(form,'任务名称','text','');title.required=true;title.placeholder=goal?'下一步准备做什么？':'想记下什么？';title.focus();
   const when=formSelect(form,'安排到',[['today','今天'],['tomorrow','明天'],['inbox','待办箱']], 'today');
   const error=V.el(form,'p','td-error');error.setAttribute('role','alert');
   const actions=V.el(form,'div','td-modal-actions');
   const cancel=V.button(actions,'取消',()=>m.close());
   const save=V.button(actions,'保存任务',()=>{},'mod-cta');save.type='submit';
   form.onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled)return;
    const name=title.value.trim();
    if(!name){error.textContent='请输入任务名称';title.focus();return;}
    const today=C.localDate(),date=when.value==='inbox'?'':C.addDays(today,when.value==='tomorrow'?1:0);
    save.disabled=cancel.disabled=true;
    try{await this.saveTask({...task,title:name,date});m.close();}
    catch(e){error.textContent=e.message;}
    finally{save.disabled=cancel.disabled=false;}
   };
  }).open();
 }
 async rescheduleTasks(entries,date){
  if(this.ready===false)throw Error('笔记库尚未加载完成');
  const changes=entries.map(({task,token})=>({task:C.rescheduleTask(task,date),token}));
  const failed=[];let saved=0;
  for(const {task,token} of changes){
   try{
    await this.store.saveTask({...task,updatedAt:new Date().toISOString()},token);
    saved++;
   }catch(e){failed.push(`${task.title}：${e.message}`);}
  }
  this.refresh();
  if(failed.length)throw Error(`已改期 ${saved} 项，失败 ${failed.length} 项。\n${failed.join('\n')}`);
 }
 chooseTaskDate(entries){
  new SimpleModal(this,entries.length===1?'任务改期':`批量改期 · ${entries.length} 项`,(root,m)=>{
   const form=V.el(root,'form','td-form'),date=formField(form,'新计划日期','date',C.localDate());
   date.required=true;
   if(entries.length===1)V.el(root,'p','td-muted',entries[0].task.title);
   const error=V.el(form,'p','td-error');error.setAttribute('role','alert');
   const actions=V.el(form,'div','td-modal-actions');
   const cancel=V.button(actions,'关闭',()=>m.close());
   const save=V.button(actions,'应用改期',()=>{},'mod-cta');save.type='submit';
   form.onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled)return;
    if(!C.dateOK(date.value)){error.textContent='请选择有效的改期日期';return;}
    save.disabled=cancel.disabled=true;
    try{await this.rescheduleTasks(entries,date.value);m.close();}
    catch(e){error.textContent=e.message;}
    finally{cancel.disabled=false;}
   };
  }).open();
 }
 async saveTask(task,token){if(this.ready===false)throw Error('笔记库尚未加载完成');await this.store.saveTask({...task,updatedAt:new Date().toISOString()},token);this.refresh();}
 async toggleTask(task){
  const current=this.store.tasks.get(task.id);if(!current)return;
  if(current.status==='done'){
   if([...this.store.tasks.values()].some(t=>!t.deleted&&t.id!==current.id&&t.status==='open'&&(t.seriesId||t.id)===(current.seriesId||current.id))){new Notice('该系列已有下一次任务，请先处理下一次，再取消本次完成。',7000);return;}
   await this.saveTask({...current,status:'open',completedAt:null,repeatIssued:false});
  }else{const result=C.completeTask(current);await this.saveTask(result.task);const revision=this.store.token?.('task',current.id);if(result.next){await this.store.ensureTask(result.next);await this.saveTask({...result.task,repeatIssued:true},revision);}}
  this.refresh();
 }
 async generateJob(prompt,{images=[],signal,workingDirectory,webSearch=true}={}){if(!this.assistant?.desktop)throw Error('Codex 自动整理请在 Windows 电脑使用');if(this.jobBusy||this.assistant.state.busy)throw Error('Codex 正在处理其他请求，请先等待或停止');this.jobBusy=true;const controller=new AbortController(),abort=()=>controller.abort();this.jobAbort=controller;signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();try{const executable=this.assistant.state.executable||A.findExecutable(),cwd=workingDirectory||this.app.vault.adapter.getBasePath?.();if(!executable||!cwd)throw Error('请先在 Codex 连接设置检查本机 CLI 和笔记库目录');return await new GenerationRunner({executable,cwd,model:this.assistant.state.model}).run(prompt,{images,signal:controller.signal,webSearch});}finally{signal?.removeEventListener('abort',abort);this.jobBusy=false;this.jobAbort=null;}}
 coursePreferences(){new SimpleModal(this,'讯飞听见本机连接',(root,m)=>{V.el(root,'p','td-muted','使用本机 xftj-transcribe 工具和官方授权。凭据不写入笔记库；仅列出录音并读取已有稿，不发起付费转写。');const script=formField(root,'xftj.py 完整路径（留空自动查找）','text',this.xftjSettings.script||'');const python=formField(root,'Python 可执行文件或完整路径','text',this.xftjSettings.python||'python');V.button(root,'保存讯飞连接设置',()=>{if(this.views.size&&[...this.views].some(v=>v.state.course?.busy)){new Notice('请先停止课程操作');return;}this.xftjSettings={script:script.value.trim(),python:python.value.trim()||'python'};localStorage.setItem(this.localKey+':xftj',JSON.stringify(this.xftjSettings));this.courseBridge=new XftjBridge(this.xftjSettings);this.courses.bridge=this.courseBridge;m.close();this.refresh();},'mod-cta');}).open();}
 async applyCompactLayout(){const token=this.store.token('settings','settings');await this.updateSettings(D.applyCompactSettings(this.store.settings),token);}
 async restoreHomeLayout(){const token=this.store.token('settings','settings');await this.updateSettings(D.restoreCompactSettings(this.store.settings),token);}
 async updateSettings(patch,token){await this.store.saveSettings({...this.store.settings,...patch},token);if(patch.theme)this.applyAppPalette();if(patch.gallery)await this.loadGalleryCredits();this.refresh();}
 saveLocal(patch){
  const write=(this.localWrite||Promise.resolve()).then(async()=>{
   const next={...this.local,...patch};
   await this.saveData(next);
   this.local=next;
  });
  this.localWrite=write.catch(()=>{});
  return write;
 }
 applyAppPalette(){
  this.themeDocuments?.forEach(doc=>G.applyAppPalette(doc,this.store.settings));
 }
 changeScheme(scheme){
  if(!G.selectScheme(this.app,scheme))new Notice('请在 Obsidian 设置 → 外观中切换浅色或深色。');
 }
 updateAppearance(){
  for(const view of this.views){
   const host=view.contentEl,doc=host.ownerDocument;
   if(host.dataset.tdMode!==D.themeMode(host)||host.classList.contains('td-congrong')!==G.themeIsActive(doc))view.render();
  }
 }
 galleryFolder(){return this.store.settings.gallery?.folder||this.store.root+'/风景图库';}
 galleryFiles(){const folder=this.galleryFolder();const fixed=this.store.settings.gallery?.fixedFile;return this.app.vault.getFiles().filter(f=>(f.path.startsWith(folder+'/')||f.path===fixed)&&/\.(jpe?g|png|webp)$/i.test(f.path));}
 async loadGalleryCredits(){this.galleryCredits=new Map();const f=this.app.vault.getAbstractFileByPath(this.galleryFolder()+'/SOURCE_LICENSES.json');if(!f)return;try{const list=JSON.parse(await this.app.vault.read(f));if(Array.isArray(list))for(const entry of list)if(entry&&typeof entry.file==='string')this.galleryCredits.set(entry.file,entry);}catch{}}
 sceneryCredit(photo){new SimpleModal(this,'风景照片来源与许可',(root,m)=>{
  V.el(root,'h3','',photo.label||photo.title);
  if(photo.mode)V.el(root,'p','td-muted','由 OpenAI ImageGen 为工作台生成的主题插画。');
  else{
   V.el(root,'p','',`${photo.attribution||photo.author} · ${photo.license}`);
   const links=V.el(root,'p','td-credit-links');
   for(const [label,url] of [['原图与作者',photo.source_url],['查看许可证',photo.license_url]]){
    const link=V.el(links,'a','',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';
   }
   V.el(root,'p','td-muted','照片已缩放并转换为 WebP，横幅显示时按版面裁切。');
  }
  V.button(root,'关闭',()=>m.close());
 }).open();}
 themePreferences(){
  const token=this.store.token('settings','settings'),theme=D.normalizeTheme(this.store.settings.theme);
  new SimpleModal(this,'从容主题',(root,m)=>{
   const palette=formSelect(root,'日夜配色',Object.entries(D.PALETTES).map(([id,value])=>[id,value.label]),theme.color);
   const style=formSelect(root,'卡片款式',[['soft','从容 · 柔和'],['composer','Composer · 编辑室'],['paper','纸笺 · 留白'],['glass','琉璃 · 渐变']],theme.style);
   const gradient=formSelect(root,'渐变色彩',Object.entries(D.GRADIENTS),theme.gradient||'none');
   const motion=formSelect(root,'光效速度',Object.entries(D.MOTIONS),theme.motion||'off');
   const preview=V.el(root,'div','td-theme-modes');
   for(const [mode,label] of [['day','白天'],['night','夜晚']]){
    const card=V.el(preview,'section','td-theme-mode-card td-palette-sample');
    card.dataset.tdMode=mode;
    V.el(card,'strong','',label);
    V.el(card,'span','td-palette-swatch');
    V.el(card,'small','td-muted','正文与强调色');
   }
   const current=()=>D.normalizeTheme({color:palette.value,style:style.value,gradient:gradient.value,motion:motion.value});
   const render=()=>{
    const settings=current();
    D.applyTheme(root,settings);
    preview.children[0].dataset.sampleColor=settings.color;
    preview.children[1].dataset.sampleColor=settings.nightColor;
   };
   palette.addEventListener('change',render);
   style.addEventListener('change',render);
   gradient.addEventListener('change',render);
   motion.addEventListener('change',render);
   render();
   V.el(root,'p','td-muted','日夜配色跟随 Obsidian。光效仅用于工作台，系统开启“减少动态效果”时自动静止。');
   const error=V.el(root,'p','td-error');
   error.setAttribute('role','alert');
   const actions=V.el(root,'div','td-modal-actions');
   V.button(actions,'取消',()=>m.close());
   const save=V.button(actions,'保存主题',async()=>{
    save.disabled=true;
    try{await this.updateSettings({theme:current()},token);m.close();}
    catch(e){error.textContent=e.message;}
    finally{save.disabled=false;}
   },'mod-cta');
  }).open();
 }

 async openHomeShortcut({type,target}){
  if(type==='command'){
   if(!this.app.commands?.executeCommandById(target))throw Error('这条 Obsidian 命令当前不可用');
   return;
  }
  const file=this.app.vault.getAbstractFileByPath(target);
  if(!file||(type==='folder')!==Array.isArray(file.children))throw Error('找不到入口对应的文件或文件夹');
  if(type==='file')return this.app.workspace.openLinkText(file.path,'',false);
  const leaf=this.app.workspace.getLeavesOfType('file-explorer')[0];
  if(!leaf||typeof leaf.view?.revealInFolder!=='function')throw Error('请先在 Obsidian 启用文件列表');
  await this.app.workspace.revealLeaf(leaf);
  await leaf.view.revealInFolder(file);
 }

 editHomeShortcuts(){
  const token=this.store.token('settings','settings');
  new SimpleModal(this,'编辑快捷入口',(root,m)=>{
   const entries=D.homeShortcuts(this.store.settings.homeShortcuts);
   const list=V.el(root,'div','td-shortcut-editor');
   const types=[['file','文件'],['folder','文件夹'],['command','Obsidian 命令']];
   const commands=(this.app.commands?.listCommands?.()||[]).map(command=>[command.id,command.name]);
   const draw=()=>{
    list.replaceChildren();
    entries.forEach((entry,index)=>{
     const row=V.el(list,'section','td-shortcut-edit-row');
     const label=formField(row,'显示名称','text',entry.label);
     label.oninput=()=>{entry.label=label.value;};
     const type=formSelect(row,'入口类型',types,entry.type);
     type.onchange=()=>{entry.type=type.value;entry.target='';draw();};
     const target=entry.type==='command'&&commands.length
      ?formSelect(row,'Obsidian 命令',[['','选择命令'],...commands,...(entry.target&&!commands.some(([id])=>id===entry.target)?[[entry.target,entry.target]]:[])],entry.target)
      :formField(row,entry.type==='command'?'命令 ID':'库内路径','text',entry.target);
     target.oninput=()=>{entry.target=target.value;};
     V.button(row,'移除',()=>{entries.splice(index,1);draw();},'td-link');
    });
   };
   draw();
   V.button(root,'＋ 添加入口',()=>{entries.push({label:'',type:'file',target:''});draw();});
   const error=V.el(root,'p','td-error');
   error.setAttribute('role','alert');
   const actions=V.el(root,'div','td-modal-actions');
   V.button(actions,'取消',()=>m.close());
   const save=V.button(actions,'保存入口',async()=>{
    const shortcuts=D.homeShortcuts(entries);
    if(shortcuts.length!==entries.length){error.textContent='请补全每条入口，并移除重复目标。';return;}
    save.disabled=true;
    try{await this.updateSettings({homeShortcuts:shortcuts},token);m.close();}
    catch(e){error.textContent=e.message;}
    finally{save.disabled=false;}
   },'mod-cta');
  }).open();
 }
 dashboardPreferences(){const token=this.store.token('settings','settings'),g=this.store.settings.gallery||{};new SimpleModal(this,'风景与布局设置',(root,m)=>{
  const enabled=formSelect(root,'首页风景栏',[['yes','显示'],['no','隐藏']],g.enabled===false?'no':'yes');
  const source=formSelect(root,'风景来源',[['illustrations','跟随主题插画'],['photos','每日风景照片']],V.scenerySource(g,this.galleryFiles().length>0));
  const folder=formField(root,'图库文件夹（库内路径）','text',this.galleryFolder());const fixed=formField(root,'固定图片（可选，留空每日轮换）','text',g.fixedFile||'');
  const height=formField(root,'风景栏高度（120–420）','number',g.height||120);height.min='120';height.max='420';
  V.el(root,'p','td-muted','主题插画随配色与模式变化。照片模式会离线轮换，固定图片优先于两种来源。');
  const error=V.el(root,'p','td-error');
  const pick=V.el(root,'input','td-input');pick.type='file';pick.accept='image/jpeg,image/png,image/webp';pick.multiple=true;pick.setAttribute('aria-label','导入自己的风景照片');pick.addEventListener('change',()=>this.run(()=>this.importScenery([...pick.files])));
  V.button(root,'恢复默认模块布局',()=>this.run(async()=>{await this.applyCompactLayout();m.close();}),'td-link');
  V.button(root,'保存',async()=>{try{const value=folder.value.trim();if(!validRoot(value))throw Error('请输入普通库内文件夹路径');const file=fixed.value.trim();if(file&&(!this.app.vault.getAbstractFileByPath(file)||!this.app.vault.getAbstractFileByPath(file).extension?.match(/^(jpe?g|png|webp)$/i)))throw Error('固定图片需要有效的库内照片路径');await this.updateSettings({gallery:{...g,enabled:enabled.value==='yes',source:source.value,folder:value,fixedFile:file,height:D.clamp(Number(height.value),120,420,210)}},token);m.close();}catch(e){error.textContent=e.message;}},'mod-cta');
 }).open();}
 async importScenery(files){const folder=this.galleryFolder();await this.store.folders();await this.store.ensureFolder(folder);for(const file of files){if(!/\.(jpe?g|png|webp)$/i.test(file.name)||file.size>10000000)throw Error('仅支持小于 10 MB 的 JPG、PNG、WebP 照片');const name=file.name.replace(/[\\/:*?"<>|]/g,'_');const path=folder+'/'+name;if(this.app.vault.getAbstractFileByPath(path))continue;await this.app.vault.createBinary(path,await file.arrayBuffer());}this.refresh();}
 async backupMarkdown(checkActive=()=>{}){
  const base=this.store.root+'/整理备份',files=this.app.vault.getMarkdownFiles().filter(f=>!f.path.startsWith(base+'/'));
  if(files.reduce((n,f)=>n+(f.stat?.size||0),0)>30*1024*1024)throw Error('笔记快照超过 30 MB，请先缩小整理范围或手动备份');
  const snapshot=base+'/'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+C.uid().slice(0,8),prepared=[];let bytes=0;
  for(const file of files){checkActive();const text=await this.app.vault.read(file);bytes+=text.length*2;if(bytes>60*1024*1024)throw Error('笔记快照过大，请先手动备份');prepared.push({file,text});}
  const dirs=new Set();const ensure=async path=>{let current='';for(const part of path.split('/')){current=current?current+'/'+part:part;if(!dirs.has(current)){await this.store.ensureFolder(current);dirs.add(current);}}};await ensure(snapshot);
  const manifest={createdAt:new Date().toISOString(),scope:'Markdown notes only; attachments are not included',files:[]};
  for(const{file,text}of prepared){checkActive();const target=snapshot+'/'+file.path;await ensure(target.slice(0,target.lastIndexOf('/')));await this.app.vault.create(target,text);manifest.files.push({source:file.path,backup:target});}
  await this.app.vault.create(snapshot+'/manifest.json',JSON.stringify(manifest,null,2));return snapshot;
 }
 assistantPreferences(){const c=this.assistant;new SimpleModal(this,'Codex 本机连接设置',(root,m)=>{V.el(root,'p','td-muted','Windows 使用本机 Codex CLI 官方登录。账号凭据不写入笔记库。安卓不能运行本机 Windows CLI。');const path=formField(root,'codex.exe 的完整路径（留空自动查找）','text',c.state.executable);const error=V.el(root,'p','td-error');V.button(root,'保存连接设置',()=>{if(c.state.busy){error.textContent='请先停止当前回复';return;}c.close();c.state.executable=path.value.trim();c.persist();this.refresh();m.close();},'mod-cta');}).open();}
 editList(list){
  const token=this.store.token('settings','settings');new SimpleModal(this,list?'编辑清单':'创建清单',(root,m)=>{
   const name=formField(root,'清单名称','text',list?.name||'');const color=formField(root,'颜色','color',list?.color||C.PALETTE[(this.store.settings.lists||[]).length%C.PALETTE.length]);
   const palette=V.el(root,'div','td-palette');for(const shade of C.PALETTE){const b=V.button(palette,'',()=>{color.value=shade;},'td-swatch');b.style.background=shade;b.setAttribute('aria-label',shade);}
   const error=V.el(root,'p','td-error');V.button(root,'保存清单',async()=>{try{if(!name.value.trim())throw Error('请输入名称');const lists=clone(this.store.settings.lists||[]),value={id:list?.id||C.uid(),name:name.value.trim(),color:color.value};const i=lists.findIndex(x=>x.id===value.id);if(i<0)lists.push(value);else lists[i]=value;await this.updateSettings({lists},token);m.close();}catch(e){error.textContent=e.message;}},'mod-cta');
  }).open();
 }
 editStat(){const token=this.store.token('settings','settings');new SimpleModal(this,'添加笔记统计',(root,m)=>{
  const kind=formSelect(root,'统计类型',[['folder','文件夹（包括子文件夹）'],['tag','标签（精确匹配）']],'folder'),value=formField(root,'文件夹路径或标签','text','');value.placeholder='例如：科研 或 #学习';const error=V.el(root,'p','td-error');
  V.button(root,'添加统计',async()=>{try{const v=value.value.trim().replace(/^\/+|\/+$/g,'');if(!v)throw Error('请输入文件夹或标签');await this.updateSettings({stats:[...(this.store.settings.stats||[]),{id:C.uid(),kind:kind.value,value:v}]},token);m.close();}catch(e){error.textContent=e.message;}},'mod-cta');
 }).open();}
 showNotes(title,notes){new SimpleModal(this,title,(root)=>{if(!notes.length)V.empty(root,'没有匹配的笔记');for(const f of notes)V.button(root,f.path,()=>this.app.workspace.openLinkText(f.path,'',false),'td-note');}).open();}
 showErrors(){new SimpleModal(this,'需要检查的数据文件',root=>{for(const e of [...this.store.errors,...(this.journal?.errors||[]),...(this.courses?.errors||[]),...(this.orderErrors||[])]){V.el(root,'p','td-error',e.path+'：'+e.message);V.button(root,'打开文件',()=>this.app.workspace.openLinkText(e.path,'',false),'td-link');}}).open();}
 editLiterature(paper){new SimpleModal(this,paper?'编辑文献':'添加文献',(root,modal)=>Literature.editLiterature(this,root,modal,paper,literatureUI)).open();}
 readingProgress(paper){new SimpleModal(this,'记录阅读进度',(root,modal)=>Literature.editProgress(this,root,modal,paper,literatureUI)).open();}
 importLiterature(){new SimpleModal(this,'导入 Zotero',(root,modal)=>Literature.importLiterature(this,root,modal,literatureUI)).open();}
 refreshLocalZotero(){
  if(this.zoteroLocal&&extensionEnabled(this.store.settings,'zoteroLocal'))return this.run(()=>Literature.refreshLocalZotero(this,text=>new Notice(text,8000)));
 }
 showZoteroPdf(paper){
  if(this.zoteroLocal&&extensionEnabled(this.store.settings,'zoteroLocal')){
   new SimpleModal(this,'从 Zotero 取 PDF',(root,modal)=>LiteraturePdf.renderZoteroPdfDialog(this,root,modal,paper,literatureUI)).open();
  }
 }
 showLiteratureExtensions(){
  new SimpleModal(this,'文献扩展',(root,modal)=>renderExtensions(this,root,modal,literatureUI)).open();
 }
 easyScholarKey(){return this.app.secretStorage?.getSecret(EASY_SCHOLAR_SECRET)??this.sessionEasyScholarKey??'';}
 setEasyScholarKey(value){
  if(this.app.secretStorage)this.app.secretStorage.setSecret(EASY_SCHOLAR_SECRET,value);
  else this.sessionEasyScholarKey=value;
 }
 showEasyScholar(paperId,scope){
  if(extensionEnabled(this.store.settings,'greenFrog')){
   new SimpleModal(this,'EasyScholar 分区查询',(root,modal)=>Literature.showEasyScholar(this,root,modal,paperId,literatureUI,scope)).open();
  }
 }
 literatureForPdf(file){
  if(file?.extension?.toLowerCase()!=='pdf')return;
  return [...this.store.literature.values()].find(paper=>!paper.deleted&&paper.pdfPath===file.path);
 }
 attachLiteraturePdfAction(view){
  const paper=this.literatureForPdf(view?.file);
  if(paper&&this.literaturePdfView===view&&this.literaturePdfAction?.isConnected)return;
  this.literaturePdfAction?.remove();
  this.literaturePdfView=null;
  this.literaturePdfAction=null;
  if(!paper||typeof view.addAction!=='function')return;
  const label='PDF 阅读与翻译';
  const action=view.addAction('languages',label,()=>{
   const current=this.literatureForPdf(view.file);
   if(!current)return;
   const doc=view.containerEl.ownerDocument;
   const selection=doc.getSelection();
   const node=selection?.anchorNode;
   const element=node?.nodeType===1?node:node?.parentElement;
   const selectedPage=element?.closest?.('[data-page-number]');
   const isPdfText=selectedPage&&view.containerEl.contains(selectedPage);
   const number=Number(isPdfText?selectedPage.dataset.pageNumber:
    view.containerEl.querySelector('.pdf-toolbar input[type=number], input[type=number]')?.value);
   this.showLiteratureReader(current,{
    text:isPdfText?selection.toString().trim():'',
    page:Number.isSafeInteger(number)&&number>0?number:undefined
   });
  });
  action.setAttribute('aria-label',label);
  action.addEventListener('mousedown',event=>event.preventDefault());
  this.literaturePdfView=view;
  this.literaturePdfAction=action;
 }
 openLiteraturePdf(paper,page=paper.currentPage){
  const file=this.app.vault.getAbstractFileByPath(paper.pdfPath);
  if(file?.extension?.toLowerCase()!=='pdf')throw Error('库内 PDF 未找到，请先同步或关联附件');
  if(file.path.includes('#'))return this.app.workspace.getLeaf('tab').openFile(file);
  return this.app.workspace.openLinkText(file.path+(page>0?'#page='+page:''),'',true);
 }
 saveLiteraturePage(id,page,totalPages){
  const paper=this.store.literature.get(id);
  if(!paper||paper.deleted)throw Error('文献记录已移出专区');
  const token=this.store.token('literature',id);
  return this.store.saveLiterature({...paper,currentPage:page,totalPages:totalPages??paper.totalPages,
   status:paper.status==='unread'?'reading':paper.status,updatedAt:new Date().toISOString()},token).then(()=>this.refresh());
 }
 readLiteraturePage(paper,page,options){return LiteraturePdf.readLiteraturePdfPage(this,paper,page,options);}
 showLiteratureReader(paper,seed){
  new SimpleModal(this,'阅读与翻译',(root,modal)=>renderReaderTools(this,root,modal,paper,literatureUI,seed)).open();
 }
 async generateLiteratureTranslation(prompt,{image,signal}={}){
  if(!this.assistant?.desktop)throw Error('自动翻译请在 Windows 使用本机 Codex');
  const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
  const cwd=await fs.mkdtemp(path.join(os.tmpdir(),'todo-literature-'));
  const imagePath=path.join(cwd,'page.png');
  try{
   if(image)await fs.writeFile(imagePath,new Uint8Array(image));
   return await this.generateJob(prompt,{images:image?[imagePath]:[],signal,workingDirectory:cwd,webSearch:false});
  }finally{
   if(image)await fs.unlink(imagePath).catch(()=>{});
   await fs.rmdir(cwd).catch(()=>{});
  }
 }
 showLiteraturePdfImport(paper){new SimpleModal(this,paper?'添加 PDF 附件':'导入 PDF',(root,modal)=>{
  V.el(root,'p','td-muted',paper?'关联到文献：'+paper.title:'可批量选择 PDF。文件名用作初始标题，可稍后编辑书目信息。');
  const input=formField(root,'PDF 文件','file');input.accept='.pdf,application/pdf';input.multiple=!paper;
  const status=V.el(root,'p','td-muted');status.setAttribute('role','status');
  const error=V.el(root,'p','td-error');error.setAttribute('role','alert');
  const actions=V.el(root,'div','td-modal-actions');
  const token=paper&&this.store.token('literature',paper.id);
  V.button(actions,'关闭',()=>modal.close());
  const submit=V.button(actions,'确认导入 PDF',async()=>{
   const files=[...input.files];
   if(!files.length||files.length>12){error.textContent='请选择 1–12 个 PDF 文件';return;}
   submit.disabled=input.disabled=true;error.textContent='';
   let imported=0,duplicates=0;
   const errors=[];
   for(const file of files){
    try{
     const result=await LiteraturePdf.importLiteraturePdf(this,file,{paper,token});
     if(result.duplicate)duplicates++;else imported++;
    }catch(failure){errors.push(file.name+'：'+failure.message);}
   }
   this.refresh();
   status.textContent=`已导入 ${imported} 个 PDF · 已存在 ${duplicates} 个`;
   error.textContent=errors.join('\n');
   submit.disabled=input.disabled=false;
   if(!errors.length)input.value='';
  },'mod-cta');
 }).open();}
 showLiteratureCitation(paper){new SimpleModal(this,'复制引用',(root,modal)=>{
  const bib=formField(root,'BibTeX','textarea',LiteratureData.literatureBibTeX(paper));bib.readOnly=true;bib.rows=8;
  const status=V.el(root,'p','td-muted');status.setAttribute('role','status');
  V.button(root,'复制 BibTeX',async()=>{
   try{await root.ownerDocument.defaultView.navigator.clipboard.writeText(bib.value);status.textContent='已复制 BibTeX。';}
   catch{bib.select();status.textContent='已选中 BibTeX，可以手动复制。';}
  },'mod-cta');
  V.button(root,'关闭',()=>modal.close(),'td-link');
 }).open();}
 showOrderConflicts(){new SimpleModal(this,'处理文件树排序冲突',(root,modal)=>{
  const conflicts=this.explorerOrder.conflicts;
  if(!conflicts.length){V.empty(root,'当前没有文件树排序冲突。');return;}
  const label=path=>path==='/'?'笔记库根目录':path;
  const picker=formSelect(root,'冲突目录',conflicts.map(c=>[c.folder,label(c.folder)]),conflicts[0].folder);
  const options=V.el(root,'div','td-form');
  const error=V.el(root,'p','td-error');error.setAttribute('role','alert');
  const render=()=>{
   options.replaceChildren();error.textContent='';
   const conflict=conflicts.find(c=>c.folder===picker.value);
   if(!conflict)return;
   let remote=0;
   for(const option of conflict.options){
    const card=V.panel(options,option.local?'本机顺序':`其他设备顺序 ${++remote}`);
    const details=V.el(card,'details','td-review-sources');
    V.el(details,'summary','',`查看完整顺序（${option.paths.length} 项）`);
    const list=V.el(details,'ol');
    for(const path of option.paths)V.el(list,'li','',path.split('/').pop());
    V.button(card,'保留此顺序',async()=>{
     const buttons=[...options.querySelectorAll('button')];for(const button of buttons)button.disabled=true;
     try{await this.explorerOrder.resolve(conflict.folder,option.id,conflict.token);modal.close();}
     catch(failure){error.textContent=failure.message;for(const button of buttons)button.disabled=false;}
    },'mod-cta');
   }
  };
  picker.addEventListener('change',render);render();
 }).open();}
 preferences(){const token=this.store.token('settings','settings');new SimpleModal(this,'偏好设置',(root,m)=>{
  const auto=V.el(root,'label','td-toggle'),check=V.el(auto,'input','');check.type='checkbox';check.checked=this.local.autoOpen!==false;V.el(auto,'span','','启动时自动进入首页');
  const excludes=formField(root,'最近笔记排除文件夹（每行一个）','textarea',(this.store.settings.excludedFolders||[]).join('\n'));
  V.el(root,'p','td-muted','数据目录：'+this.store.root+'。此目录中的数据笔记自动排除于笔记统计和最近笔记。');
  V.el(root,'p','td-muted','EasySync：请同步整个数据目录及课程笔记/。运行中计时器保留在本机，结束后专注记录参与同步。');
  const error=V.el(root,'p','td-error');V.button(root,'保存设置',async()=>{try{await this.updateSettings({excludedFolders:excludes.value.split('\n').map(s=>s.trim().replace(/\/$/,'')).filter(Boolean)},token);await this.saveLocal({autoOpen:check.checked});m.close();}catch(e){error.textContent=e.message;}},'mod-cta');
 }).open();}
 persistTimer(){try{if(this.timer){this.timer.savedAt=Date.now();localStorage.setItem(this.localKey,JSON.stringify(this.timer));}else localStorage.removeItem(this.localKey);}catch{new Notice('无法保存本机计时状态，请检查存储空间');}}
 timerDisplay(){
  const t=this.timer;
  if(!t)return '00:00:00';
  return C.duration(t.limitMs?Math.ceil(C.remainingFocus(t)/1000)*1000:C.elapsed(t));
 }

 async startTimer(task,minutes){
  if(this.timer){new Notice('请先结束当前计时，再开始另一个任务');return;}
  const now=Date.now(),limitMs=Number.isInteger(minutes)&&minutes>0?minutes*60000:null;
  this.timer={id:C.uid(),taskId:task?.id||null,title:task?.title||'自由专注',accumulated:0,runningSince:now,segments:[],startedAt:now,limitMs};
  this.persistTimer();
  this.refresh();
 }

 pauseTimer(now=Date.now()){
  const t=this.timer;
  if(t?.runningSince==null)return;
  const end=C.timerEnd(t,now);
  t.accumulated=C.elapsed(t,end);
  if(end>t.runningSince)t.segments.push({start:t.runningSince,end});
  t.runningSince=null;
  this.persistTimer();
 }

 expireTimer(){
  const t=this.timer;
  if(t?.runningSince==null||!t.limitMs||C.remainingFocus(t)>0)return;
  this.pauseTimer();
  this.refresh();
  new Notice('番茄专注已到时，可以保存到时间轴');
 }

 async toggleTimer(){
  const t=this.timer;
  if(!t||this.finishing||(t.limitMs&&!C.remainingFocus(t)))return;
  if(t.runningSince!=null)this.pauseTimer();
  else{t.runningSince=Date.now();this.persistTimer();}
  this.refresh();
 }

 async finishTimer(){
  if(!this.timer||this.finishing)return;
  this.finishing=true;
  try{
   this.pauseTimer();
   this.refresh();
   const {id,title,taskId,segments,accumulated}=this.timer;
   await this.store.saveSession({id,title,taskId,segments:clone(segments),duration:accumulated,endedAt:Date.now()});
   this.timer=null;
   this.persistTimer();
   new Notice('专注记录已保存到时间轴');
  }finally{this.finishing=false;this.refresh();}
 }
 reviewTimer(cutoff){
  if(!this.timer||this.recovering)return;this.recovering=true;const t=this.timer,wasRunning=t.runningSince!=null,now=Date.now();
  const lastStart=t.runningSince;
  if(wasRunning)this.pauseTimer(Math.min(cutoff,now));
  const modal=new SimpleModal(this,'恢复上次专注',(root,m)=>{V.el(root,'p','',`任务：${t.title}，已记录 ${C.duration(t.accumulated)}。当前已暂停。`);
   if(wasRunning&&(!t.limitMs||C.remainingFocus(t,now)>0)){
    V.el(root,'p','td-muted','是否计入离开应用期间的时间？');
    V.button(root,'计入并继续',()=>{
     if(this.timer!==t)return m.close();
     t.runningSince=Math.max(lastStart,Math.min(cutoff,now));
     this.pauseTimer(now);
     if(!t.limitMs||C.remainingFocus(t,now)>0){t.runningSince=Date.now();this.persistTimer();}
     this.refresh();
     m.close();
    },'mod-cta');
   }
   V.button(root,'保持暂停',()=>{this.refresh();m.close();});V.button(root,'结束并保存',()=>this.run(async()=>{await this.finishTimer();m.close();}));
  });const baseClose=modal.onClose.bind(modal);modal.onClose=()=>{this.recovering=false;baseClose();this.refresh();};modal.open();
 }
}
module.exports=TodoPlugin;
