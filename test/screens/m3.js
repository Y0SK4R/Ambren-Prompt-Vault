// The quick bar, the desktop dock, own windows, QR, trail, shortcuts, tour, settings search, updates, reminder.
const {spawn}=require('child_process');
module.exports=async({open,A,S})=>{
 const now=Date.now(),D=864e5,k=t=>new Date(t).toLocaleDateString('sv');
 const cats=[{id:'a',name:'Writing',color:'orange'},{id:'b',name:'Coding',color:'green'}];
 const P=(id,title,content,o={})=>({id,title,content,categoryId:'a',createdAt:now-20*D,updatedAt:now-20*D,...o});
 const lib={categories:cats,prompts:[P('p1','Summarize an article','Summarize this article in five points.',{lastUsedAt:now-1e6,useCount:9}),P('p2','Fix a bug','Find the bug in {{language}} code for {{app}}',{categoryId:'b',lastUsedAt:now-2e6,useCount:3}),P('p3','Email to a client','Write an email',{favorite:true}),P('p4','Never used','Nothing'),{id:'l1',kind:'link',url:'https://github.com/a/b',title:'A repo',createdAt:now,updatedAt:now}],days:{[k(now-4*D)]:[1,0,0,1]},settings:{intro:false,tour:'',startHome:true,desktopDock:'top',seasonal:false,ownLooks:{p1:{see:30,top:true}}}};
 const o=B.newContext.bind(B);B.newContext=async x=>{const c=await o(x);await c.addInitScript(()=>{window.__version='2.0.0'});return c};const p=await open({deviceScaleFactor:1},lib);B.newContext=o;
 await p.evaluate(()=>{window.__said=[]});
 await p.waitForTimeout(900);await p.waitForSelector('.tour');await p.screenshot({path:S+'/x-tour.png'});
 for(let i=0;i<4;i++){await p.locator('.sheet .btn-primary').click();await p.waitForTimeout(500);await p.screenshot({path:S+`/x-tour${i}.png`})}
 A.equal(await p.textContent('.sheet .btn-primary'),'Done');await p.locator('.sheet .btn-primary').click();await p.waitForTimeout(400);A.equal(await p.locator('.tour').count(),0);
 const base=U.replace('index.html','');const ctx=p.context();
 // bar
 const bar=await ctx.newPage();bar.on('pageerror',e=>{console.log('BAR',e.stack);process.exitCode=1});await bar.setViewportSize({width:640,height:520});await bar.goto(base+'bar.html');await bar.waitForSelector('.bar-row');
 A.equal(await bar.locator('.bar-row').count(),4);await bar.evaluate(()=>document.body.style.background='#7a9');await bar.waitForTimeout(200);await bar.screenshot({path:S+'/x-bar.png'});
 await bar.keyboard.type('bug');await bar.waitForTimeout(100);A.equal(await bar.locator('.bar-row').count(),1);await bar.keyboard.press('Enter');await bar.waitForSelector('#fill:not([hidden])');
 await bar.keyboard.type('Rust');await bar.keyboard.press('Enter');await bar.keyboard.type('Vault');await bar.screenshot({path:S+'/x-bar2.png'});await bar.keyboard.press('Enter');await bar.waitForTimeout(700);
 A.equal(await bar.evaluate(()=>window.__lastCopied),'Find the bug in Rust code for Vault');A.equal(await bar.evaluate(()=>window.__shown),false);
 A.equal(await p.evaluate(()=>window.__pv?0:JSON.parse(localStorage['prompt-vault-library']).prompts.find(x=>x.id=='p2').useCount),4);
 await bar.evaluate(()=>window.__bar({prompt:'p2'}));await bar.waitForSelector('#fill:not([hidden])');await bar.keyboard.press('Escape');A(await bar.locator('#fill').isHidden());A(await bar.evaluate(()=>window.__shown));await bar.keyboard.press('Escape');await bar.waitForTimeout(150);A.equal(await bar.evaluate(()=>window.__shown),false);
 await bar.evaluate(()=>window.__bar({}));await bar.waitForTimeout(150);await bar.keyboard.type('github');await bar.keyboard.press('Enter');A.equal(await bar.evaluate(()=>window.__lastOpened),'https://github.com/a/b');
 // desk
 const desk=await ctx.newPage();desk.on('pageerror',e=>{console.log('DESK',e.stack);process.exitCode=1});await desk.setViewportSize({width:600,height:110});await desk.goto(base+'desk.html');await desk.waitForSelector('.mine');await desk.evaluate(()=>document.body.style.background='#79a');await desk.waitForTimeout(200);await desk.screenshot({path:S+'/x-desk.png'});
 A.equal(await desk.locator('.mine').count(),3);await desk.locator('.mine').nth(1).click();console.log('fit',await desk.evaluate(()=>window.__fit),await desk.evaluate(()=>[window.__lastCopied,window.__bar]));
 // own
 const own=await ctx.newPage();own.on('pageerror',e=>{console.log('OWN',e.stack);process.exitCode=1});await own.setViewportSize({width:460,height:560});await own.goto(base+'own.html?p1');await own.waitForSelector('html[data-ready]');A(await own.evaluate(()=>window.__onTop));
 await own.evaluate(()=>document.documentElement.style.background='linear-gradient(45deg,#f80,#08f)');await own.click('[data-own=look]');await own.waitForTimeout(200);await own.screenshot({path:S+'/x-own.png'});
 await own.fill('#see','60');await own.dispatchEvent('#see','change');await own.click('[data-own=left]');A.equal(await own.evaluate(()=>window.__side),'left');await own.click('[data-own=pin]');await p.waitForTimeout(500);
 A.deepEqual(await p.evaluate(()=>JSON.parse(localStorage['prompt-vault-library']).settings.ownLooks.p1),{see:60,top:false});
 // trail
 await p.bringToFront();
 A(await p.locator('#home [data-action=back], #list-pane [data-action=back]').first().isDisabled());
 const cur=()=>p.locator('#dock [aria-current=true]').getAttribute('data-place');
 await p.click('[data-place=all]');await p.click('[data-place=links]');await p.keyboard.press('Alt+ArrowLeft');A.equal(await cur(),'all');await p.locator('[data-action=back]:visible').click();A.equal(await cur(),'home');await p.locator('[data-action=forward]:visible').click();await p.keyboard.press('Alt+ArrowRight');A.equal(await cur(),'links');
 await p.waitForTimeout(300);await p.screenshot({path:S+'/x-links.png'});
 // QR
 await p.locator('#list .row').first().click({button:'right'});await p.locator('.menu >> text=QR Code').click();await p.waitForTimeout(350);await p.screenshot({path:S+'/x-qr.png'});await p.keyboard.press('Escape');await p.waitForTimeout(300);
 // shortcuts
 await p.keyboard.press('?');await p.waitForSelector('.keys');await p.waitForTimeout(300);await p.screenshot({path:S+'/x-keys.png'});await p.keyboard.press('Escape');await p.waitForTimeout(300);
 // settings
 await p.keyboard.press('Control+,');await p.waitForTimeout(300);await p.screenshot({path:S+'/x-set.png'});
 const vis=()=>p.locator('.settings-row:visible .lbl').evaluateAll(l=>l.map(x=>x.firstChild.textContent));
 for(const w of['dark','goal','startup','theme','usb','sound','zzz']){await p.fill('[data-find]',w);console.log(w,JSON.stringify(await vis()))}
 await p.fill('[data-find]','update');await p.screenshot({path:S+'/x-find.png'});
 await p.evaluate(()=>window.__update={version:'2.0.1',page:'https://x',tried:false,ready:false,canInstall:true});await p.click('[data-set=update]');await p.waitForTimeout(150);A.equal(await p.textContent('[data-set=update]'),'Restart and Update');
 await p.fill('[data-find]','');await p.locator('#calendar-group').scrollIntoViewIfNeeded();await p.locator('[data-rest]').nth(5).click();await p.locator('#updates-group').scrollIntoViewIfNeeded();await p.waitForTimeout(200);await p.screenshot({path:S+'/x-set2.png'});
 await p.keyboard.press('Escape');await p.waitForTimeout(350);await p.keyboard.press('Control+h');await p.waitForTimeout(300);await p.screenshot({path:S+'/x-home.png'});await p.click('[data-action=update]');await p.waitForTimeout(200);A.deepEqual(await p.evaluate(()=>window.__installed),{hidden:false});
 console.log('taskbar',JSON.stringify(await p.evaluate(()=>window.__taskbar)));
};
const inner=module.exports;module.exports=async(x)=>{await inner(x);const {open,A,S}=x;
 // the reminder, and an update that installs while nobody looks
 const now=Date.now(),D=864e5,k=t=>new Date(t).toLocaleDateString('sv');
 const c=await B.newContext(),p=await c.newPage();await p.clock.install({time:new Date(2026,11,22,14,0)});
 await p.addInitScript(l=>{if(!localStorage['prompt-vault-library'])localStorage['prompt-vault-library']=JSON.stringify(l);window.__update={version:'2.0.1',page:'x',tried:false,ready:false,canInstall:true}},{prompts:[{id:'p',title:'Hi',content:'x',createdAt:1,updatedAt:1}],categories:[],days:{'2026-12-18':[1,0,0,0]},settings:{intro:false}});
 await p.goto(U);await p.clock.runFor(1500);
 await p.evaluate(()=>{Object.defineProperty(document,'hidden',{get:()=>true});document.hasFocus=()=>false});
 await p.clock.runFor(61000);console.log('said',await p.evaluate(()=>window.__notified));await p.evaluate(()=>window.__notified=null);
 A.equal(await p.evaluate(()=>window.__installed),undefined);await p.clock.runFor(12*60e3);A.deepEqual(await p.evaluate(()=>window.__installed),{hidden:true});A.equal(await p.evaluate(()=>window.__notified),null);
};
