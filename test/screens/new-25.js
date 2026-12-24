// 2.5: the short menu, Insert with tabs, the calm page, Undo in more places, tips and a code for a friend.
const now=Date.now();
const mk=(o={})=>({version:1,categories:[{id:'w',name:'Work',color:'blue'}],days:{},prompts:[
 {id:'a',title:'Trip',content:'Plan a trip to {{place}}.\n\n%% only mine %%\n\nBe kind.',tags:['fun','home'],categoryId:'w',createdAt:now-9e6,updatedAt:now-9e6,saved:[{id:'s1',name:'First',at:now-8e6,title:'Trip',text:'Old text'}]},
 {id:'b',title:'Plain',content:'Just a text.',tags:[],categoryId:null,createdAt:now-9e6,updatedAt:now-8e6,useCount:4},
],settings:{tour:'9.9.9',insertTab:0,...o}});
module.exports=async({open,A,S})=>{
 for(const colorScheme of ['light','dark']){
  const p=await open({colorScheme},mk());const W=n=>p.waitForTimeout(n),shot=n=>p.screenshot({path:`${S}/25-${colorScheme}-${n}.png`});
  const lib=()=>p.evaluate(()=>new Promise(r=>setTimeout(()=>r(JSON.parse(localStorage['prompt-vault-library'])),500)));
  const items=()=>p.$$eval('.menu:not(.closing) .menu-item .label',a=>a.map(x=>x.textContent));
  await p.click('.row:has-text("Trip")');await W(300);
  // calm: nothing about dates, until you ask
  A(!await p.isVisible('#meta'));A(!await p.isVisible('#stats'));await shot('calm');await p.click('.facts');A(await p.isVisible('#meta'));A(await p.isVisible('#stats'));await shot('about');A.equal((await lib()).settings.showAbout,true);await p.click('.facts');A(!await p.isVisible('#meta'));
  // the menu
  await p.click('[data-action=more]');await W(200);A.deepEqual(await items(),['Insert…','Copy As…','Move to Category…','Pin to the Top','More…','Delete']);await shot('menu');
  await p.click('.menu-item:has-text("More…")');await W(200);await shot('more');const m=await items();for(const x of ['Add a Page…','Give to a Friend…','Duplicate','Save This Version…','Earlier Versions…','Works Best With…','Archive','Quick Look','Open in Its Own Window','Export as Markdown…'])A(m.includes(x),x);await p.keyboard.press('Escape');
  await p.click('.row:has-text("Plain")',{button:'right'});await W(200);A.deepEqual(await items(),['Copy Prompt','Copy As…','Move to Category…','Pin to the Top','More…','Delete']);await p.click('.menu-item:has-text("More…")');A((await items()).includes('Add to Favorites'));await p.keyboard.press('Escape');
  // insert
  await p.click('#content-input');await p.keyboard.press('Control+End');const ins=async()=>{await p.click('[data-action=more]');await p.click('.menu-item:has-text("Insert…")');await W(250)};
  await ins();const h=()=>p.evaluate(()=>document.querySelector('.menu.panel').offsetHeight);const h0=await h();for(const [i,t] of ['Blanks','Ready-Made','Text','Symbols'].entries()){await p.click(`.menu-tabs button >> nth=${i}`);await W(80);A.equal(await h(),h0);A.equal(await p.evaluate(()=>{const b=document.querySelector('.menu-body');return b.scrollHeight>b.clientHeight+1}),false,t+' fits');await shot('insert-'+t)}
  await p.keyboard.press('ArrowRight');A.equal(await p.textContent('.menu-tabs .on'),'Blanks');await p.keyboard.press('ArrowLeft');A.equal(await p.textContent('.menu-tabs .on'),'Symbols');
  await p.click('.menu-signs button >> nth=0');A.match(await p.inputValue('#content-input'),/→/);await ins();A.equal(await p.textContent('.menu-tabs .on'),'Symbols');await p.keyboard.press('ArrowRight');await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');A.match(await p.inputValue('#content-input'),/{{name}}/);
  // undo
  await p.click('.row:has-text("Trip")');await W(200);await p.click('.tags-editor button >> nth=0');await W(300);A.match(await p.textContent('[data-pane=note]'),/Removed #fun/);await p.click('[data-pane=note] button');A.deepEqual((await lib()).prompts.find(x=>x.id==='a').tags,['fun','home']);
  await p.click('[data-ctx-id=w]',{button:'right'});await p.click('.menu-item:has-text("Delete Category")');await p.click('.sheet .btn-danger');await W(400);A.equal((await lib()).categories.length,0);await p.click('[data-pane=note] button');const l=await lib();A.equal(l.categories.length,1);A.equal(l.prompts.find(x=>x.id==='a').categoryId,'w');
  await p.click('.row:has-text("Trip")');await p.click('[data-action=more]');await p.click('.menu-item:has-text("More…")');await p.click('.menu-item:has-text("Earlier Versions")');await W(300);await p.click('[data-named-gone]');await W(200);A.equal(await p.locator('[data-named]').count(),0);await shot('version-undo');await p.click('.hud button');await W(200);A.equal(await p.locator('[data-named]').count(),1);A.equal((await lib()).prompts.find(x=>x.id==='a').saved.length,1);await p.click('.sheet .btn >> nth=0');await W(300);
  // a rule
  await p.keyboard.press('Control+,');await W(900);await p.click('.set-nav [data-page=sorting]');await p.click('[data-set=addRule]');await p.fill('.rule input','code');await p.click('[data-set=ruleGone]');A.equal(await p.locator('.rule').count(),0);await p.click('.hud button');A.equal(await p.locator('.rule').count(),1);A.equal((await lib()).settings.rules[0].value,'code');await p.keyboard.press('Escape');await W(400);
  // the code, without the private comment
  await p.click('.row:has-text("Trip")');await p.click('[data-action=more]');await p.click('.menu-item:has-text("More…")');await p.evaluate(()=>{const f=PVQr.svg;PVQr.svg=t=>(window.gave=t,f(t))});await p.click('.menu-item:has-text("Give to")');await W(300);await shot('give');const gave=await p.evaluate(()=>window.gave);A.match(gave,/^Trip\n\nPlan a trip to {{place}}\./);A(!/only mine/.test(gave));await p.keyboard.press('Escape');await W(300);
  // a tip: the fifth copy, once
  await p.click('.row:has-text("Plain")');await p.evaluate(()=>navigator.clipboard&&(navigator.clipboard.writeText=async()=>{}));await p.keyboard.press('Control+Enter');await W(300);await p.fill('#fill-value','x');await p.keyboard.press('Enter');await p.waitForSelector('.tip');await W(1600);await shot('tip');A.match(await p.textContent('.tip'),/copy this one often/);await p.click('.tip [data-tip=away]');await p.keyboard.press('Control+Enter');await W(300);await p.keyboard.press('Enter');await W(500);A.equal(await p.locator('.tip:not(.closing)').count(),0);A.deepEqual((await lib()).settings.tipsSeen,['star']);
 }
};
