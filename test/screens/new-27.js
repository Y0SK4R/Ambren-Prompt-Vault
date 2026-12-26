// 2.7: the small bar pastes, Ctrl+C twice saves, and the short message on top of other programs.
const now=Date.now(),TEXT='You are a senior Python developer. Refactor this function and explain every bug you find.';
const mk=(o={})=>({version:1,categories:[{id:'w',name:'Writing',color:'orange'},{id:'c',name:'Coding',color:'green'}],days:{},prompts:[
 {id:'a',title:'Trip',content:'Plan a trip to {{place}}.',categoryId:'w',createdAt:now-9e6,updatedAt:now-9e6},{id:'b',title:'Plain',content:'Just a text.',createdAt:now-9e6,updatedAt:now-8e6}],settings:{tour:'9.9.9',...o}});
module.exports=async({open,A,S})=>{for(const colorScheme of ['light','dark']){
  const p=await open({colorScheme},mk()),W=n=>p.waitForTimeout(n),cx=p.context(),base=p.url().replace('index.html','');
  const lib=()=>p.evaluate(()=>new Promise(r=>setTimeout(()=>r(JSON.parse(localStorage['prompt-vault-library'])),500)));
  const small=async(name,w,h)=>{const q=await cx.newPage();q.setDefaultTimeout(4000);q.on('pageerror',e=>{console.log('PAGE ERROR',e.stack);process.exitCode=1});await q.setViewportSize({width:w,height:h});await q.goto(base+name+'.html');await q.evaluate(()=>document.body.style.background='#7a9');return q};
  // the bar pastes, once, also when Enter is held down
  const bar=await small('bar',640,520);await bar.waitForSelector('.bar-row');A.match(await bar.textContent('.bar-foot'),/Paste/);
  await bar.evaluate(()=>window.__target=true);await bar.keyboard.type('plain');await bar.waitForTimeout(100);await bar.keyboard.down('Enter');await bar.keyboard.down('Enter');await bar.keyboard.up('Enter');await bar.waitForTimeout(150);
  A.deepEqual(await bar.evaluate(()=>[window.__pasted,window.__shown]),['Just a text.',false]);A.equal((await lib()).prompts.find(x=>x.id==='b').useCount,1);
  await bar.evaluate(()=>window.__bar({prompt:'a'}));await bar.waitForSelector('#fill:not([hidden])');A.match(await bar.textContent('.bar-foot'),/Paste/);await bar.screenshot({path:`${S}/27-${colorScheme}-bar.png`});await bar.keyboard.type('Rome');await bar.keyboard.down('Enter');await bar.keyboard.down('Enter');await bar.keyboard.up('Enter');await bar.waitForTimeout(150);
  A.equal(await bar.evaluate(()=>window.__pasted),'Plan a trip to Rome.');A.equal((await lib()).prompts.find(x=>x.id==='a').useCount,1);
  // nothing to paste into: it's copied, and says so
  await bar.evaluate(()=>{window.__target=false;window.__pasted='';window.__bar({})});await bar.waitForTimeout(150);await bar.keyboard.type('plain');await bar.waitForTimeout(80);await bar.keyboard.press('Enter');await bar.waitForTimeout(100);A.match(await bar.textContent('.bar-foot'),/Copied/);await bar.waitForTimeout(500);A.deepEqual(await bar.evaluate(()=>[window.__pasted,window.__lastCopied,window.__shown]),['','Just a text.',false]);
  // another program holds the clipboard: it says so, isn't stuck, and nothing counts as used
  await bar.evaluate(()=>{Object.defineProperty(window,'__lastCopied',{configurable:true,set(){throw Error('busy')}});window.__bar({})});await bar.waitForTimeout(150);await bar.keyboard.type('plain');await bar.waitForTimeout(80);await bar.keyboard.press('Enter');await bar.waitForTimeout(100);A.match(await bar.textContent('.bar-foot'),/Couldn’t copy/);await bar.waitForTimeout(500);A.equal(await bar.evaluate(()=>{delete window.__lastCopied;return window.__shown}),false);A.equal((await lib()).prompts.find(x=>x.id==='b').useCount,2);
  const note=await small('note',440,100),shown=()=>note.evaluate(()=>window.__shown),says=()=>note.textContent('#note');
  // Windows doesn't allow it there: that's said, and it's copied
  for(const [how,said] of [['admin',/not pasted.*administrator.*Ctrl\+V/],['failed',/not pasted.*Ctrl\+V/]]){await bar.evaluate(h=>{window.__target=h;window.__lastCopied='';window.__bar({})},how);await bar.waitForTimeout(150);await bar.keyboard.type('plain');await bar.waitForTimeout(80);await bar.keyboard.press('Enter');await bar.waitForTimeout(200);
   A.match(await says(),said);A.deepEqual(await bar.evaluate(()=>[window.__lastCopied,window.__shown]),['Just a text.',false]);if(how==='admin'){await note.screenshot({path:`${S}/27-${colorScheme}-admin.png`});A(await note.evaluate(()=>[...document.querySelectorAll('#note small')].every(x=>x.scrollWidth<=x.clientWidth)),'cut off')}}
  // Ctrl+C twice
  const save=async t=>{await p.evaluate(t=>window.__events['save-copied'](t),t);await note.waitForTimeout(150)};
  await save('\r\n'+TEXT+'\r\n');A(await shown());A.match(await says(),/Saved to Coding.*Undo.*Edit/);await note.screenshot({path:`${S}/27-${colorScheme}-note.png`});
  let l=await lib(),x=l.prompts[0];A.equal(x.content,TEXT);A.equal(x.categoryId,'c');A(x.title);A.equal(l.prompts.length,3);
  await save(TEXT);A.match(await says(),/already have this.*Open/);A.equal((await lib()).prompts.length,3);await note.click('[data-note=open]');A.deepEqual(await note.evaluate(()=>[window.__main,window.__shown]),[{do:'open',id:x.id},false]);
  await save('A text about zebras '+'and more '.repeat(20));A.match(await says(),/^Saved/);const box=await note.locator('#note').boundingBox();A(box.x>=0&&box.x+box.width<=440&&box.height<=72,JSON.stringify(box));await note.click('[data-note=undo]');A(!await shown());l=await lib();A(l.prompts.find(q=>q.content.startsWith('A text about')).deletedAt);
  await save('https://github.com/a/b');A.match(await says(),/Link Saved/);A.equal((await lib()).prompts.find(q=>q.kind==='link').url,'https://github.com/a/b');
  await save('  ');A.match(await says(),/Nothing to save/);await save('x'.repeat(200001));A.match(await says(),/too long/);
  // settings
  await p.click('[data-place=settings], #dock [data-item=settings]');await W(400);await p.click('.set-nav [data-page=general]');await W(300);A.match(await p.textContent('#save-hint'),/press C once more/);await p.locator('[data-set=saveKeys]').scrollIntoViewIfNeeded();await p.screenshot({path:`${S}/27-${colorScheme}-settings.png`});
  await p.click('[data-set=saveKeys]');await p.click('.menu-item:has-text("Ctrl + Alt + C")');await p.click('[data-set=pasteFor]');l=await lib();A.equal(l.settings.saveKeys,'CommandOrControl+Alt+C');A.equal(l.settings.pasteFor,false);A.match(await p.textContent('#save-hint'),/then press the shortcut/);
  await bar.evaluate(()=>{window.__target=true;window.__bar({})});await bar.waitForTimeout(200);A.match(await bar.textContent('.bar-foot'),/Copy/);await bar.keyboard.type('plain');await bar.waitForTimeout(80);await bar.keyboard.press('Enter');await bar.waitForTimeout(100);A.equal(await bar.evaluate(()=>window.__pasted),'');
  await cx.close();
}
 // what's new
 const p=await open({},mk({tour:'2.6.0'}));await p.evaluate(()=>window.PVTour.newsFor('2.7.0','2.6.0').length).then(n=>A.equal(n,2));
 A.deepEqual(await p.evaluate(()=>{window.PVMobile.on=true;const r=[window.PVTour.newsFor('2.7.0','2.6.0'),window.PVTour.newsFor('2.7.0').length,window.PVTour.newsFor('2.7.0','2.5.0').length,window.PVTour.newsFor('2.7.5','2.7.0').length];window.PVMobile.on=false;return r}),[null,1,1,1]);
 // a small version without news of its own doesn't repeat any
 A.deepEqual(await p.evaluate(()=>[['2.7.6','2.7.5'],['2.7.7','2.7.6'],['2.7.6','2.7.0'],['2.7.6',undefined]].map(([v,seen])=>(window.PVTour.newsFor(v,seen)||[]).length)),[0,0,1,1]);
};
