// The language: two flags as the first question, and no English left where the app speaks.
const fs=require('fs');const now=Date.now();
const lib={version:1,categories:[{id:'w',name:'Copy',color:'blue'}],days:{},prompts:[
 {id:'a',title:'Settings',content:'Plan a trip to {{place}} for {{people: 1-9}}. {{like = food, art: several}} It is really good.\n\nEres un guía muy bueno.',tags:['fun','home'],categoryId:'w',createdAt:now-9e6,updatedAt:now-9e6,saved:[{id:'s1',name:'First',at:now-8e6,title:'Trip',text:'Old text'}]},
 {id:'b',title:'Archive',content:'Just a text.',tags:[],categoryId:null,createdAt:now-9e6,updatedAt:now-8e6,useCount:4,favorite:true},
 {id:'l',kind:'link',url:'https://github.com/a/b',title:'Repo',content:'',tags:[],createdAt:now-9e6,updatedAt:now-8e6}],
 settings:{tour:'9.9.9',language:'es',welcomed:true,intro:false,startHome:true,name:'Sam'}};
const phoneAgent='Mozilla/5.0 (Linux; Android 16; SM-S928B Build/X; wv) AppleWebKit/537.36 Chrome/143 Mobile Safari/537.36';
module.exports=async({A,S})=>{
 const seen=new Set(),wide=new Set();
 const make=async(o,l)=>{const c=await B.newContext({viewport:{width:1180,height:760},...o}),p=await c.newPage();p.setDefaultTimeout(5000);p.on('pageerror',e=>{throw e});if(l)await p.addInitScript(x=>{if(!localStorage['prompt-vault-library']){localStorage['prompt-vault-library']=JSON.stringify(x);localStorage.language='es'}},l);return p};
 // English that's left: a text that has a Spanish one, or with words only English has.
 const look=async(p,n)=>{await p.waitForTimeout(450);await p.screenshot({path:`${S}/es-${n}.png`});
  const r=await p.evaluate(()=>{const mine=/^(Copy|Settings|Archive|Repo|Just a text\.|English|Español|fun|home|First|Trip|really, muy|Old text)$|Plan a trip/;const same=new Set(Object.values(PVSpanish));const left=[],cut=[];
   const own='Plan a trip to {{place}} for {{people: 1-9}}. {{like = food, art: several}} It is really good.\n\nEres un guía muy bueno.';
   const bad=s=>{s=s.replace(/\u200b/g,'').trim();return s&&!mine.test(s)&&!own.includes(s)&&((Object.hasOwn(PVSpanish,s)&&!same.has(s))||/\b(the|your|you|and|of|with|this|it|is|are|what|on|to|for|when|really|good)\b/i.test(s))};
   const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(w.nextNode()){const e=w.currentNode.parentElement;if(/SCRIPT|STYLE/.test(e.tagName)||e.closest('[lang=en]'))continue;if(bad(w.currentNode.data))left.push(w.currentNode.data.trim().slice(0,90))}
   document.querySelectorAll('[title],[aria-label],[placeholder]').forEach(e=>['title','aria-label','placeholder'].forEach(a=>{const v=e.getAttribute(a);if(v&&bad(v)&&!/“?(Copy|Settings|Archive|Repo)”?/.test(v))left.push(a+': '+v.slice(0,90))}));
   document.querySelectorAll('button:not(.icon-btn,.cat-picker,.color-btn),.segmented,.menu-item .label,h1,h2,h3').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&(e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).textOverflow!=='ellipsis'&&getComputedStyle(e).display!=='inline'||(r.right>innerWidth+1&&!e.closest('[class*=strip],[class*=scroll],.tour,.dock,#dock'))))cut.push(e.className+' '+e.textContent.trim().slice(0,50))});return{left,cut}});
  r.left.forEach(x=>seen.add(x));r.cut.forEach(x=>wide.add(n+': '+x))};
 // The first start, computer and phone.
 const first=[false,true].map(async phone=>{const p=await make(phone?{viewport:{width:384,height:824},hasTouch:true,isMobile:true,userAgent:phoneAgent}:{});const t=phone?'first-phone':'first-pc';
  await p.goto(U);await p.waitForSelector('#intro',{state:'detached'});await p.waitForSelector('[data-language=es]');await p.waitForTimeout(600);await p.screenshot({path:`${S}/es-${t}-0.png`});
  await p.click('[data-language=es]');await p.waitForSelector(phone?'[data-way]':'#welcome[data-step=hello]');A.equal(await p.locator('#intro').count(),0,'no opening again');await look(p,t+'-1');
  await p.waitForFunction(()=>/Escritura/.test(localStorage['prompt-vault-library']));
  if(phone)await p.click('[data-way=alone]');
  for(let i=2;i<12;i++){if(!phone&&i===2)await p.click('.w-next');await look(p,`${t}-${i}`);const step=await p.getAttribute('#welcome','data-step');if(step==='uses')await p.click('[data-use=school]');if(step==='done'){await p.click('.w-next');break}await p.click(await p.locator('.w-skip').isVisible()&&step!=='uses'?'.w-skip':'.w-next')}
  await p.waitForSelector('#welcome',{state:'detached'});await p.waitForTimeout(1200);await look(p,t+'-home');await p.context().close()});
 // Everything else.
 const rest=[['pc',{colorScheme:'light'}],['dark',{colorScheme:'dark',viewport:{width:900,height:640}}],['phone',{viewport:{width:384,height:824},hasTouch:true,isMobile:true,userAgent:phoneAgent}]].map(async([kind,o])=>{
  const p=await make(o,lib);await p.goto(U);await p.waitForSelector('html[data-ready]');await p.waitForTimeout(500);A.equal(await p.getAttribute('html','lang'),'es');await look(p,kind+'-home');const phone=kind==='phone';const esc=async()=>{for(let i=0;i<3;i++){await p.keyboard.press('Escape');await p.waitForTimeout(150)}};
  await p.evaluate(()=>document.querySelector('[data-place=all]').click());await look(p,kind+'-list');
  await p.click('.row:has-text("Settings")');await look(p,kind+'-prompt');
  A.equal(await p.inputValue('#title-input'),'Settings');
  await p.click('[data-action=more]');await look(p,kind+'-more');
  await p.click('.menu-item:has-text("Insertar")');await look(p,kind+'-insert');for(let i=1;i<4;i++){const b=p.locator('.menu-tabs button').nth(i);if(await b.count()){await b.click();await look(p,kind+'-insert'+i)}}await esc();
  if(!phone){await p.click('.row:has-text("Settings")');await p.click('[data-action=check]');await look(p,kind+'-check');await p.click('[data-action=check]');await p.click('#content-input');await p.keyboard.press('Control+Enter');for(let i=0;i<3;i++){await look(p,kind+'-fill'+i);await p.keyboard.press('Enter')}await esc();
   await p.keyboard.press('Shift+?').catch(()=>{});
   await p.click('[data-action=new], [data-item=new]').catch(()=>{});await look(p,kind+'-new');await esc();
   await p.keyboard.press('Control+l');await look(p,kind+'-link');await esc();await p.keyboard.press('Control+,')}
  else{await p.evaluate(()=>window.PVBack&&PVBack());await p.waitForTimeout(400);await p.tap('#dock [data-item=settings]')}
  await p.waitForSelector('.set-nav');
  const pages=await p.$$eval('.set-nav [data-page]',a=>a.map(x=>x.dataset.page));
  for(const id of pages){const b=p.locator(`.set-nav [data-page=${id}]`);if(!(await b.isVisible()))continue;await b.click();await look(p,`${kind}-set-${id}`);if(phone){await p.evaluate(()=>PVBack());await p.waitForTimeout(350)}}
  if(!phone){await p.fill('[data-find]','copia de seguridad');await look(p,kind+'-find');A(await p.locator('[data-page=library]:visible').count());await p.fill('[data-find]','onda español');await p.fill('[data-find]','spanish');await p.waitForTimeout(200);A(await p.locator('[data-set-language=en]').isVisible(),'the language is found');
   if(kind==='pc'){await p.click('[data-set-language=en]');await p.waitForSelector('html[data-ready] [data-set-language=en].on');A.equal(await p.getAttribute('html','lang'),'en');A.equal(await p.evaluate(()=>JSON.parse(localStorage['prompt-vault-library']).settings.language),'en');await p.screenshot({path:`${S}/es-english.png`})}}
  await p.context().close()});
 await Promise.all([...first,...rest]);
 console.log([...seen].map(x=>'ENGLISH '+x).join('\n'));console.log([...wide].map(x=>'WIDE '+x).join('\n'));A.equal(seen.size,0,'no English is left');
};
