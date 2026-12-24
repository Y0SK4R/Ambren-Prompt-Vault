// real use: the log, name, arranging, day colours, black, battery, daily, scroll guard
module.exports=async({open,A,S})=>{
 const now=Date.now(),mk=(i)=>({id:'p'+i,title:'Prompt '+i,content:'words '+i+'\n\nmore',createdAt:now-40*864e5,updatedAt:now-40*864e5});
 const base={categories:[{id:'a',name:'A',color:'red'}],prompts:Array.from({length:30},(_,i)=>mk(i)),days:{},settings:{intro:false,seasonal:false,startHome:true}};
 const lib=p=>p.evaluate(()=>new Promise(r=>setTimeout(()=>r(JSON.parse(localStorage['prompt-vault-library'])),900)));
 const today=new Date().toLocaleDateString('sv');
 await Promise.all([(async()=>{
  const p=await open({},base);
  console.log(await p.innerText('[data-part=calendar]'));
  await p.click('[data-part=daily] [data-action=home-use]');A.deepEqual((await lib(p)).days[today],[1,0,0,0]);
  console.log(await p.innerText('[data-part=calendar]'));
  await p.click('.home-card .open >> nth=3');await p.click('#content-input');await p.keyboard.type('hello there');await p.keyboard.type(' again');
  A.deepEqual((await lib(p)).days[today],[1,1,0,0]);
  await p.mouse.move(300,300);await p.mouse.move(330,320);await p.click('[data-action=toggle-fav]');A.deepEqual((await lib(p)).days[today],[1,1,0,1]);
  await p.keyboard.press('Control+h');A.match(await p.innerText('[data-part=writing]'),/hello there again/);
  await p.click('[data-action=home-arrange]');await p.waitForTimeout(400);
  await p.click('.set-nav [data-page=you]');await p.fill('[data-name]','<b>Kim');A.match(await p.innerText('.home-body h1'),/, <b>Kim$/);
  const grip=async id=>p.locator(`[data-part-id=${id}] .grip`).boundingBox();
  await p.click('.set-nav [data-page=home]');const g=await grip('categories'),c=await grip('search');await p.mouse.move(g.x+9,g.y+9);await p.mouse.down();await p.mouse.move(g.x+9,g.y-60,{steps:4});await p.mouse.move(g.x+9,c.y+6,{steps:14});await p.waitForTimeout(100);await p.screenshot({path:S+'/k5-drag.png'});await p.mouse.up();
  let h=(await lib(p)).settings.home.map(x=>x.id);console.log(h.join());A.equal(h.indexOf('categories'),1);
  await p.focus('[data-part-id=links] .grip');await p.keyboard.press('ArrowUp');h=(await lib(p)).settings.home.map(x=>x.id);A(h.indexOf('links')<h.indexOf('favorites'));A.equal(await p.evaluate(()=>document.activeElement.closest('[data-part-id]').dataset.partId),'links');
  await p.click('[data-part-id=recent] [data-home-size=large]');await p.click('[data-part-id=calendar] .switch');await p.click('[data-part-id=daily] .switch');await p.click('[data-settings-back]');await p.waitForTimeout(400);
  A.deepEqual(await p.$$eval('.home-body>section',x=>x.map(e=>e.dataset.part)),['top','categories','search','writing','recent','favorites']);
  A.equal(await p.locator('[data-part=recent] .home-card').count()>6,true);
 })(),(async()=>{
  // scrolling the page under the mouse must not unfold it
  const p=await open({viewport:{width:820,height:520}},base);await p.mouse.move(400,400);await p.mouse.move(410,420);await p.mouse.wheel(0,400);await p.waitForTimeout(300);
  await p.mouse.wheel(0,-150);await p.waitForTimeout(200);await p.mouse.wheel(0,-150);await p.waitForTimeout(200);await p.mouse.wheel(0,-400);await p.waitForTimeout(300);await p.mouse.wheel(0,60);await p.waitForTimeout(300);A(!await p.locator('.cal-full.open').count());
  await p.evaluate(()=>document.querySelector('.home-scroll').scrollTop=0);await p.waitForTimeout(100);
  await p.mouse.move(420,200);await p.mouse.move(430,205);await p.mouse.wheel(0,-100);await p.waitForTimeout(600);A(await p.locator('.cal-full.open').count());A(!await p.evaluate(()=>document.querySelector('.home-scroll').scrollTop));await p.screenshot({path:S+'/k5-small.png'});
  await p.mouse.move(430,260);
  await p.click('.cal-more');await p.waitForTimeout(400);A(!await p.locator('.cal-full.open').count());
 })(),(async()=>{
  const p=await open({colorScheme:'dark',deviceScaleFactor:1},{...base,days:{[today]:[9,0,0,0]},settings:{...base.settings,black:true}});await p.waitForTimeout(400);await p.screenshot({path:S+'/k5-black.png'});await p.click('[data-place=all]');await p.waitForTimeout(400);await p.screenshot({path:S+'/k5-black2.png'});
 })(),(async()=>{
  const p=await open({},base);await p.addInitScript(()=>{const b=new EventTarget();b.charging=false;window.BAT=b;navigator.getBattery=async()=>b});await p.reload();await p.waitForTimeout(700);
  const see=()=>p.evaluate(()=>getComputedStyle(document.querySelector('#dock')).backdropFilter);A.equal(await see(),'none');await p.evaluate(()=>{BAT.charging=true;BAT.dispatchEvent(new Event('chargingchange'))});A.match(await see(),/blur/);
 })()]);
};
