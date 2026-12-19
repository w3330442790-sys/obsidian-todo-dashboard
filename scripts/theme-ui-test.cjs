'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'artifacts', 'day-night');
const credits = require('../assets/scenery/credits.json');
const origin = 'https://congrong-preview.invalid';
const browserPath = process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

async function open(browser, viewport, tablet = false) {
  const page = await browser.newPage({viewport, hasTouch: tablet});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(origin + '/**', async route => {
    const url = new URL(route.request().url());
    const local = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!local.startsWith(root + path.sep)) return route.abort();
    const data = await fs.readFile(local).catch(() => null);
    if (!data) return route.fulfill({status: 404});
    const type = {'.html':'text/html', '.css':'text/css', '.js':'application/javascript'}[path.extname(local)] || 'text/plain';
    await route.fulfill({contentType: type + '; charset=utf-8', body: data});
  });
  await page.goto(origin + '/tests/preview.html?congrong' + (tablet ? '&tablet' : ''));
  await page.waitForFunction(() => window.ready === true);
  page.setDefaultTimeout(8000);
  return {page, errors};
}

async function checkLayout(page) {
  const cards=page.locator('.td-home-preset-grid > .td-widget');
  const hero=page.locator('.td-scenery');
  const today=await page.evaluate(()=>p.lastDay);
  const activeDay=page.locator('.td-theme-week-day[aria-pressed=true]');
  assert.equal(await activeDay.getAttribute('aria-label'),today);
  const otherDay=page.locator('.td-theme-week-day:not([aria-current=date])').first();
  const other=await otherDay.getAttribute('aria-label');
  await otherDay.click();
  await page.evaluate(()=>p.refresh());
  assert.equal(await activeDay.getAttribute('aria-label'),other);
  await page.locator('.td-theme-week-day[aria-current=date]').click();
  assert.equal(await activeDay.getAttribute('aria-label'),today);
  assert.ok((await hero.boundingBox()).height<=136);
  assert.equal(await hero.locator('.td-scenery-image').evaluate(image=>getComputedStyle(image).maskImage),'none');
  assert.ok(await page.locator('.td-clock').evaluate(clock=>parseFloat(getComputedStyle(clock).fontSize)>=24));
  assert.deepEqual(await cards.evaluateAll(nodes=>nodes.map(node=>node.dataset.widget)),['today','week','focus']);
  assert.ok((await cards.first().boundingBox()).y<page.viewportSize().height);
  if(page.viewportSize().width>=900){
    const focus=await cards.last().boundingBox();
    assert.ok(focus.y+focus.height<=600, 'primary cards fit in the top 600 CSS pixels');
  }
  if(page.viewportSize().width>=900){
    const [todayCard,weekCard,focusCard]=await Promise.all([0,1,2].map(index=>cards.nth(index).boundingBox()));
    assert.equal(todayCard.y,weekCard.y);
    assert.equal(weekCard.x,focusCard.x);
    assert.ok(focusCard.y>weekCard.y);
    assert.ok(focusCard.y+focusCard.height<=page.viewportSize().height);
  }
  assert.equal(await page.getByRole('group',{name:'首页快捷入口'}).getByRole('button',{name:'快速记任务',exact:true}).count(),1);
  assert.equal(await cards.first().getByRole('button',{name:/逾期/}).count(),1);

}

async function checkIcons(page) {
  const icon = '[aria-hidden=true].td-label-icon';
  const check = async (role, name, expected) => {
    const label = page.getByRole(role,{name,exact:true});
    assert.equal(await label.locator(icon).textContent({timeout:1500}),expected);
  };
  await check('button','首页','🏡');
  await check('heading','专注计时','⏱️');
  await page.getByRole('button',{name:'待办与日程',exact:true}).click();
  await check('button','月历','📅');
  await page.getByRole('button',{name:'计划',exact:true}).click();
  await check('button','进行中','🚀');
  await check('button','已完成','🏆');
  assert.equal(await page.locator('.td-clock').evaluate(e=>getComputedStyle(e).color),'rgb(31, 99, 168)');
  await page.getByRole('button',{name:'灵感与复盘',exact:true}).click();
  await check('heading','灵感速记','💡');
  await page.getByRole('button',{name:'课程整理',exact:true}).click();
  await check('heading','分享链接导入','🔗');
  await page.getByRole('button',{name:'Codex 助手',exact:true}).click();
  await check('heading','Codex 笔记助手','🤖');
  await page.getByRole('button',{name:'首页',exact:true}).click();
}

async function checkUpgrade(page) {
  await page.locator('.td-theme-home-more > summary').click();
  for (const id of ['plans','stats','custom','trend']) {
    await page.locator(`[data-widget=${id}]`).waitFor();
  }
  await page.getByRole('button',{name:'风景设置',exact:true}).click();
  const source=page.getByLabel('风景来源',{exact:true});
  assert.equal(await source.inputValue(),'photos');
  await source.selectOption('illustrations');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  await page.evaluate(async () => {
    const today = p.lastDay;
    const goal = {id:'goal',title:'完成十个小目标',kind:'count',value:4,target:10};
    await p.store.savePlan({id:'test-plan',title:'考试复习计划',status:'open',
      startDate:today,endDate:today,goals:[goal]});
    const source = p.store.tasks.get('demo-0');
    await p.saveTask({...source,id:'completed-for-trend',repeat:'none',status:'done',completedAt:today});
    p.refresh();
  });
  assert.equal(await page.getByRole('progressbar',{name:'考试复习计划 完成进度'}).getAttribute('aria-valuenow'),'40');
  assert.equal(await page.locator('.td-plan-countdown').textContent(),'今天到期');
  await page.waitForFunction(() => document.querySelector('.td-plan-hero-image')?.naturalWidth > 0);
  const trend = page.getByRole('table',{name:'任务完成趋势'});
  assert.equal(await trend.getByRole('columnheader').count(),14);
  assert.equal(await trend.locator('.td-trend-count').last().textContent(),'1');
  assert.match(await page.locator('.td-trend-total').textContent(),/共完成 1 项/);

  const host = page.locator('.td-host');
  const appColors = () => page.evaluate(() => {
    const css = getComputedStyle(document.body);
    return ['--background-primary', '--background-secondary', '--interactive-accent'].map(name=>css.getPropertyValue(name).trim());
  });
  const previousColors = await appColors();
  await page.getByRole('button',{name:'工作台主题'}).click();
  const palette=page.getByLabel('日夜配色',{exact:true});
  assert.equal(await palette.locator('option').count(),7);
  await palette.selectOption('ocean');
  assert.equal(await page.locator('.td-palette-sample').count(),2);
  assert.deepEqual(await appColors(),previousColors,'preview leaves the application palette alone');
  await page.getByRole('button',{name:'保存主题'}).click();
  assert.equal(await host.getAttribute('data-td-color'),'ocean');
  assert.equal(await host.evaluate(e=>getComputedStyle(e).getPropertyValue('--td-accent').trim()),'#1f63a8');
  const dayColors = await appColors();
  assert.equal(dayColors[2],'#1f63a8','the palette applies outside the dashboard');
  assert.notEqual(dayColors[0],previousColors[0]);
  assert.notEqual(dayColors[1],previousColors[1]);
  assert.equal(await page.locator('.td-theme-week-day[aria-pressed=true]').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(31, 99, 168)');
  assert.equal(await page.locator('.td-clock').evaluate(e=>getComputedStyle(e).color),'rgb(31, 99, 168)');
  const scene=page.locator('.td-scenery');
  assert.ok((await scene.getAttribute('data-illustration'))?.endsWith('.webp'));
  await page.getByRole('button',{name:'夜晚',exact:true}).click();
  assert.equal(await host.getAttribute('data-td-color'),'moon');
  assert.equal(await host.evaluate(e=>getComputedStyle(e).getPropertyValue('--td-accent').trim()),'#a5c3ff');
  const nightColors = await appColors();
  assert.equal(nightColors[2],'#a5c3ff');
  assert.notEqual(nightColors[0],dayColors[0]);
  assert.ok((await scene.getAttribute('data-illustration'))?.endsWith('.webp'));
  await page.getByRole('button',{name:'风景设置',exact:true}).click();
  await page.getByLabel('风景来源',{exact:true}).selectOption('photos');
  await page.getByLabel(/图库文件夹/).fill('测试用空图库');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  assert.equal(await scene.getAttribute('data-illustration'),null);
  const photo=scene.locator('img');
  await page.waitForFunction(() => document.querySelector('.td-scenery-image')?.naturalWidth > 0);
  const nightPhotos=credits.filter(entry=>entry.photoMode==='night').map(entry=>entry.label);
  assert.ok(nightPhotos.includes(await photo.getAttribute('alt')));
  await page.getByRole('button',{name:'白天',exact:true}).click();
  assert.equal(await host.getAttribute('data-td-color'),'ocean');
  assert.ok(!nightPhotos.includes(await photo.getAttribute('alt')));
  await page.getByRole('button',{name:'风景设置',exact:true}).click();
  await page.getByLabel('风景来源',{exact:true}).selectOption('illustrations');
  await page.getByLabel(/固定图片/).fill('Todo工作台/风景图库/01-moraine-lake.jpg');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  assert.equal(await scene.getAttribute('data-illustration'),null);
  assert.match(await photo.getAttribute('src'),/01-moraine-lake.jpg$/);
  await page.getByRole('button',{name:'风景设置',exact:true}).click();
  await page.getByLabel(/固定图片/).fill('');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  assert.ok((await scene.getAttribute('data-illustration'))?.endsWith('.webp'));

  const panel = page.locator('[data-widget=plans] .td-panel');
  assert.equal(await panel.evaluate(e=>getComputedStyle(e).borderTopLeftRadius),'20px');
  const surface = page.locator('.td-plan-hero-surface');
  const oldSurface = await surface.evaluate(e=>getComputedStyle(e).backgroundColor);
  await page.evaluate(() => {
    document.body.classList.add('td-style-accent-enabled','td-style-no-motion');
    document.body.style.setProperty('--td-style-accent','#ae246a');
    document.body.style.setProperty('--td-style-card-radius','26px');
    document.body.style.setProperty('--td-style-scenery-opacity','76%');
  });
  assert.equal(await panel.evaluate(e=>getComputedStyle(e).borderTopLeftRadius),'26px');
  assert.equal(await panel.evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
  assert.notEqual(await surface.evaluate(e=>getComputedStyle(e).backgroundColor),oldSurface);
  assert.match(await host.evaluate(e=>getComputedStyle(e).getPropertyValue('--td-accent')),/#ae246a/);
  await page.evaluate(() => {
    document.body.classList.remove('td-style-accent-enabled','td-style-no-motion');
    for(const name of ['accent','card-radius','scenery-opacity'])document.body.style.removeProperty('--td-style-'+name);
  });
  await page.locator('.td-layout-tools > summary').click();
  await page.getByRole('button',{name:'隐藏计划模块',exact:true}).click();
  await page.locator('[data-widget=plans]').waitFor({state:'detached'});
  await page.locator('[data-widget=stats]').waitFor();
  await page.locator('.td-layout-tools > summary').click();
  await page.getByRole('button',{name:'显示计划模块',exact:true}).click();
  await page.locator('[data-widget=plans]').waitFor();
}

async function checkHomeWorkflow(page){
  const old=await page.evaluate(()=>JSON.stringify(p.store.settings.dashboard));
  const choose=async value=>{
    await page.locator('.td-layout-tools > summary').click();
    await page.getByLabel('首页布局预设').selectOption(value);
    await page.waitForFunction(value=>p.store.settings.homePreset===value,value);
  };
  await choose('study');
  assert.equal(await page.locator('.td-home-preset-grid .td-widget').first().getAttribute('data-widget'),'plans');
  await page.getByRole('button',{name:'编辑入口',exact:true}).click();
  await page.getByRole('button',{name:'＋ 添加入口',exact:true}).click();
  await page.getByLabel('显示名称',{exact:true}).fill('综述笔记');
  await page.getByLabel('库内路径',{exact:true}).fill('科研/肝损伤综述.md');
  await page.getByRole('button',{name:'保存入口',exact:true}).click();
  await page.getByRole('button',{name:'综述笔记',exact:true}).click();
  await page.waitForFunction(()=>window.openedNote==='科研/肝损伤综述.md');
  await page.evaluate(async()=>{
    const source=p.store.tasks.get('demo-0');
    await p.saveTask({...source,id:'plan-next-ui',title:'阅读下一篇文献',date:null,startTime:'',repeat:'none',planGoal:{planId:'test-plan',goalId:'goal'}});
  });
  await page.getByRole('button',{name:'下一步：阅读下一篇文献',exact:true}).waitFor();
  await page.getByRole('button',{name:'开始专注',exact:true}).click();
  assert.equal(await page.locator('.td-clock').textContent(),'00:25:00');
  await page.getByRole('button',{name:'暂停',exact:true}).click();
  await page.getByRole('button',{name:'继续',exact:true}).click();
  await page.evaluate(()=>{p.timer.runningSince-=26*60000;p.tick();});
  await page.getByRole('status').getByText('番茄已到时').waitFor();
  assert.equal(await page.locator('.td-clock').textContent(),'00:00:00');
  await page.getByRole('button',{name:'结束并保存',exact:true}).click();
  await page.waitForFunction(()=>[...p.store.sessions.values()].some(s=>s.taskId==='plan-next-ui'&&s.duration===25*60000));
  await choose('custom');
  await page.locator('.td-widget-grid').waitFor();
  assert.equal(await page.evaluate(()=>JSON.stringify(p.store.settings.dashboard)),old);
  await choose('daily');
  await page.locator('.td-home-preset-grid[data-preset=daily]').waitFor();
  console.log('PASS home presets, note shortcuts, next-task focus, timer recovery and shared session storage');
}

async function main() {
  await fs.mkdir(out, {recursive:true});
  const browser = await chromium.launch({headless:true, executablePath:browserPath});
  try {
    for(const width of [1280,820,390]){
      const {page,errors}=await open(browser,{width,height:900},width<1000);
      await page.getByRole('button',{name:'工作台主题'}).click();
      await page.getByLabel('日夜配色',{exact:true}).selectOption('rose');
      await page.getByLabel('卡片款式',{exact:true}).selectOption('composer');
      await page.getByRole('button',{name:'保存主题'}).click();
      await page.locator('.td-host[data-td-style=composer][data-td-color=rose]').waitFor();
      await page.evaluate(async()=>{
        await p.saveTask({...p.store.tasks.get('demo-0'),id:'backlog',title:'稍后安排',repeat:'none',date:'',startTime:''});
        const date=p.lastDay;
        const end=new Date(date+'T00:00Z');end.setUTCDate(end.getUTCDate()+8);
        const endDate=end.toISOString().slice(0,10);
        await p.store.savePlan({id:'sample',title:'期末复习',startDate:date,endDate,status:'open',
          goals:[{id:'unit',kind:'count',title:'章节',value:3,target:5}]});
        await p.saveTask({...p.store.tasks.get('demo-0'),id:'span',title:'汇总笔记',repeat:'none',endDate});
        p.refresh();
      });
      await page.locator('.td-layout-tools > summary').click();
      await page.getByLabel('首页布局预设').selectOption('apex');
      await page.locator('[data-preset=apex]').waitFor();
      await page.screenshot({path:path.join(out,'apex-'+width+'.png')});
      await page.getByRole('button',{name:'工作台主题'}).click();
      await page.getByLabel('日夜配色',{exact:true}).selectOption('mist');
      const gradient=width===1280?'aurora':width===820?'tide':'bloom';
      await page.getByLabel('渐变色彩').selectOption(gradient);
      await page.getByLabel('光效速度').selectOption('slow');
      await page.emulateMedia({reducedMotion:'no-preference'});
      const animation=loc=>loc.evaluate(e=>getComputedStyle(e).animationName);
      assert.equal(await animation(page.locator('.td-palette-sample').first()),'td-light-drift');
      await page.getByRole('button',{name:'保存主题'}).click();
      await page.locator('.td-host[data-td-gradient='+gradient+']').waitFor();
      const bar=page.locator('.td-topbar');
      assert.equal(await animation(bar),'td-light-drift');
      assert.match(await bar.evaluate(e=>getComputedStyle(e).backgroundImage),/radial-gradient/);
      assert.equal(await page.locator('[data-widget=today] .td-panel').first().evaluate(e=>getComputedStyle(e).backgroundImage),'none');
      assert.equal(await page.locator('.td-nav svg').count(),6);
      await page.screenshot({path:path.join(out,gradient+'-day.png')});
      await page.getByRole('button',{name:'夜晚',exact:true}).click();
      await page.locator('.td-host[data-td-color=mist-night]').waitFor();
      await page.screenshot({path:path.join(out,gradient+'-night.png')});
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await animation(bar),'none');
      const overflow=()=>page.locator('.td-main').evaluate(e=>e.scrollWidth-e.clientWidth);
      assert.ok(await overflow()<=1,'Apex overflow '+width);
      await page.locator('.td-apex-summary button').last().click();
      await page.locator('.td-g-bar[data-kind=plan]').waitFor();
      await page.getByLabel('甘特图跨度').selectOption('30');
      assert.equal(await page.locator('.td-g-header span').count(),30);
      assert.ok(await overflow()<=1,'Gantt overflow '+width);
      await page.screenshot({path:path.join(out,'gantt-'+width+'.png')});
      assert.equal(await page.locator('.td-g-backlog button').filter({hasText:'稍后安排'}).count(),1);
      const pinned=await page.locator('.td-g-scroll').evaluate(e=>{
        const name=e.querySelector('.td-g-name');
        const left=name.getBoundingClientRect().left;
        e.scrollLeft=200;
        return Math.abs(name.getBoundingClientRect().left-left)<1;
      });
      assert.ok(pinned);
      await page.locator('.td-g-scroll').evaluate(e=>e.scrollLeft=0);
      await page.locator('.td-g-bar[data-kind=plan]').click();
      await page.getByText('编辑计划',{exact:true}).waitFor();
      assert.deepEqual(errors,[]);
      await page.close();
    }
    console.log('PASS Composer, Apex and Gantt');
    const desktop = await open(browser, {width:1280, height:800});
    const {page} = desktop;
    await checkLayout(page);
    await checkUpgrade(page);
    await checkHomeWorkflow(page);
    await checkIcons(page);
    await page.screenshot({path:path.join(out,'day-desktop.png'),fullPage:true});
    const draft = page.getByRole('textbox', {name:'灵感内容'});
    await draft.fill('主题切换保留这条草稿');
    await page.getByRole('button', {name:'夜晚', exact:true}).click();
    assert.equal(await page.getByRole('button', {name:'夜晚', exact:true}).getAttribute('aria-pressed'), 'true');
    assert.equal(await draft.inputValue(), '主题切换保留这条草稿');
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--interactive-accent').trim()), '#a5c3ff');
    await draft.fill('');
    await page.screenshot({path:path.join(out,'night-desktop.png'),fullPage:true});
    await page.locator('.td-layout-tools > summary').click();
    await page.getByLabel('首页布局预设').selectOption('custom');
    await page.locator('.td-widget-grid').waitFor();
    assert.equal(await page.locator('.td-illustrated-scenery').evaluate(e=>e.getBoundingClientRect().height),120);
    await page.locator('.td-layout-tools > summary').click();
    await page.getByLabel('首页布局预设').selectOption('daily');
    await page.locator('.td-home-preset-grid').waitFor();
    await page.evaluate(async () => {
      const source = p.store.tasks.get('demo-0');
      for (let i=0;i<8;i++) await p.saveTask({...source,id:'scroll-'+i,repeat:'none',title:'滚动任务 '+i});
    });
    const scroll = page.locator('[data-widget=today] .td-task-scroll');
    assert.equal(await scroll.locator('.td-task').count(), 11);
    assert.ok(await scroll.evaluate(element=>{
      element.scrollTop=element.scrollHeight;
      return element.scrollTop>0;
    }));

    const tablet = await open(browser, {width:1040, height:720}, true);
    await checkLayout(tablet.page);
    await tablet.page.evaluate(async () => {
      const source = p.store.tasks.get('demo-0');
      for (const id of ['tablet-1','tablet-2']) {
        await p.saveTask({...source, id, repeat:'none', title:'额外任务 ' + id});
      }
    });
    assert.equal(await tablet.page.locator('[data-widget=today] .td-task').count(), 3);
    await tablet.page.screenshot({path:path.join(out,'warm-tablet.png')});
    await tablet.page.getByRole('button', {name:'查看全部', exact:true}).click();
    const today = tablet.page.locator('.td-main .td-panel').filter({has:tablet.page.getByRole('heading',{name:'今天',exact:true})});
    assert.equal(await today.locator('.td-task').count(), 4);
    const mobile = await open(browser,{width:390,height:844},true);
    await checkUpgrade(mobile.page);
    await checkIcons(mobile.page);
    assert.equal(await mobile.page.locator('.td-host').evaluate(e=>e.scrollWidth>e.clientWidth),false);
    assert.equal(await mobile.page.locator('.td-navigation').evaluate(e=>e.scrollWidth>e.clientWidth),false);
    const chartWidths = await mobile.page.locator('.td-trend-scroll').evaluate(e=>({
      client:e.clientWidth, scroll:e.scrollWidth,
      table:e.firstElementChild.getBoundingClientRect().width,
      date:e.querySelector('th:last-child time').getBoundingClientRect().toJSON()
    }));
    assert.ok(chartWidths.scroll<=chartWidths.client,JSON.stringify(chartWidths));
    const width = selector=>mobile.page.locator(selector).evaluate(e=>e.getBoundingClientRect().width);
    assert.ok(Math.abs(await width('[data-widget=stats]')-await width('[data-widget=plans]'))<=2);
    await mobile.page.screenshot({path:path.join(out,'day-mobile.png'),fullPage:true});
    assert.deepEqual([...desktop.errors, ...tablet.errors, ...mobile.errors], []);
    console.log('PASS desktop, tablet and phone theme layout, day/night palette, scenery and Style Settings');
  } finally {
    await browser.close();
  }
}

main().catch(error => {console.error(error); process.exitCode = 1;});
