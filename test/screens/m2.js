// The first steps, from start to end.
module.exports=async({open,A,S})=>{
 const c=await B.newContext({viewport:{width:1180,height:760}}),p=await c.newPage();await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='.set-page[hidden]{display:block!important}';document.head.append(s)}));p.on('pageerror',e=>{throw e});p.setDefaultTimeout(4000);
 await p.goto(U);await p.waitForSelector('#welcome');await p.waitForSelector('#intro',{state:'detached'});await p.waitForTimeout(300);
 const shot=n=>p.waitForTimeout(650).then(()=>p.screenshot({path:S+'/w-'+n+'.png'}));const next=()=>p.click('.w-next');
 await shot(1);await p.click('[data-language=en]');await next();A.match(await p.textContent('.w-page h1'),/Good to know/);await next();await p.keyboard.type('Sam');await shot(2);await p.keyboard.press('Enter');
 A.match(await p.textContent('.w-page h1'),/, Sam\?/);await p.click('[data-use=school]');await p.click('[data-use=images]');await shot(3);await next();
 await shot(4);
 await p.evaluate(()=>window.__texts={files:[{name:'my prompts.md',text:'# Fix a bug\nLook at this Python code and find the bug in the function: {code}\n\n# Study plan\nMake a study plan for my biology exam next week with homework per day.\n\n# Logo\nDraw a logo of a fox, flat style, orange colors, high detail photo'},{name:'links.txt',text:'https://github.com/a/b\nhttps://example.com\n'}],unreadable:1});
 await p.click('.w-drop');await p.waitForSelector('.bring-row');await shot('4b');A.equal(await p.locator('.bring-row').count(),5);
 await p.locator('[data-where]').first().click();await p.waitForTimeout(200);await shot('4c');await p.keyboard.press('Escape');
 await p.locator('.sheet .btn-primary').click();await p.waitForTimeout(500);A.match(await p.textContent('.w-drop'),/5 items added/);await next();
 await p.click('[data-palette=ocean]').catch(()=>p.locator('[data-palette]').nth(2).click());await p.click('[data-key=theme][data-value=dark]');await shot(5);await next();
 await p.click('[data-switch=typeSounds]');await shot(6);await next();
 await p.click('[data-key=dock][data-value=left]');await p.click('[data-w=goal]');await p.waitForTimeout(200);await p.locator('.menu >> text=5 days').click();A.match(await p.textContent('[data-w=goal]'),/5 days/);await shot(7);await next();
 await p.click('[data-w=example]');await shot(8);await p.keyboard.press('Enter');await p.waitForTimeout(100);await p.click('[data-w=copy]');await p.waitForTimeout(200);await p.keyboard.type('volcanoes');await shot('8b');await p.keyboard.press('Enter');await p.waitForTimeout(200);
 A.match(await p.evaluate(()=>window.__lastCopied),/volcanoes/);await p.click('[data-w=site]');await p.keyboard.press('Enter');await p.waitForTimeout(200);A.equal(await p.locator('.w-tasks .done').count(),4);await next();
 await shot(9);await next();await p.waitForTimeout(500);await p.screenshot({path:S+'/w-fly.png'});await shot('home');
 A.equal(await p.locator('#welcome').count(),0);
 const l=await p.evaluate(()=>JSON.parse(localStorage['prompt-vault-library']));
 A(l.settings.welcomed);A.equal(l.settings.name,'Sam');console.log(l.categories.map(c=>c.name).join(),l.prompts.map(p=>p.title||p.url).join(' | '));
 await p.reload();await p.waitForTimeout(3500);A.equal(await p.locator('#welcome').count(),0);A.equal(await p.locator('.tour').count(),0);
 await p.setViewportSize({width:820,height:560});await p.keyboard.press('Control+,');await p.waitForTimeout(300);await p.click('[data-set=welcome]');await p.waitForTimeout(400);await p.click('[data-language=en]');await p.waitForTimeout(400);
 for(let i=0;i<7;i++){await next();await p.waitForTimeout(500);await p.screenshot({path:S+'/ws-'+i+'.png'})}
};
