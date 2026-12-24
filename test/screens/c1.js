module.exports=async({open,A,S})=>{const p=await open(),T=s=>p.textContent(s),w=ms=>p.waitForTimeout(ms),shot=n=>p.screenshot({path:`${S}/${n}.png`}),box=s=>p.locator(s).first().boundingBox();
const lib=()=>p.evaluate(()=>JSON.parse(localStorage['prompt-vault-library']));
await w(300);await shot('1');
await p.click('.row >> nth=2');await w(500);let h=await box('#highlight'),r=await box('.row.selected');A(Math.abs(h.y-r.y)<1.5&&Math.abs(h.height-r.height)<1.5,'highlight');
// blanks
const v=await p.evaluate(()=>[...document.querySelectorAll('.row')].findIndex(r=>r.textContent.includes('review')));console.log(await p.$$eval('.row .t',a=>a.map(x=>x.textContent)));
for(let i=0;i<5;i++){await p.click(`.row >> nth=${i}`);if(await p.locator('.mirror mark').count())break}
await p.click('#dock [data-pane=places] [data-action=main]');await p.waitForSelector('#fill-value');await p.keyboard.type('Rust');await p.keyboard.press('Shift+Enter');await p.keyboard.type('two');await w(500);await shot('2');
const n=await p.locator('[data-pane=fill] small').count()?+(await T('[data-pane=fill] small')).split(' ')[2]:1;for(let i=0;i<n;i++)await p.keyboard.press('Enter');
await w(400);A.match(await T('[data-pane=note]'),/Copied/);A.match(await p.evaluate(()=>window.__lastCopied),/Rust\ntwo/);await w(1700);
// search
await p.keyboard.press('Control+f');await p.keyboard.type('brain');await w(500);await shot('3');A.match(await T('#search-count'),/1 found/);await p.keyboard.press('Escape');await p.keyboard.press('Escape');await w(400);A.equal(await T('h1'),'Prompts');
// drag
const drag=async(row,to,name)=>{const a=await box(row);await p.mouse.move(a.x+80,a.y+30);await p.mouse.down();await p.mouse.move(a.x+140,a.y+90,{steps:4});await w(450);const t=await box(`#dock [data-drop="${to}"]`);await p.mouse.move(t.x+t.width/2,t.y+20,{steps:12});await w(250);if(name)await shot(name);await p.mouse.up();await w(600)};
const L=await lib(),wr=L.categories.find(c=>c.name==='Writing')||L.categories[0];const id=await p.getAttribute('.row >> nth=0','data-id');const row=`.row[data-id="${id}"]`;const was=L.prompts.find(x=>x.id===id).categoryId;const target=L.categories.find(c=>c.id!==was);
await drag(row,`cat:${target.id}`,'4');A.match(await T('[data-pane=note]'),/Moved to/);await w(400);A.equal((await lib()).prompts.find(x=>x.id===id).categoryId,target.id);await p.keyboard.press('Control+z');await w(500);A.equal((await lib()).prompts.find(x=>x.id===id).categoryId,was);
await drag(row,'trash');A.equal(await p.locator(row).count(),0);await p.click('[data-action=undo]');await w(400);A.equal(await p.locator(row).count(),1);A.equal(await p.locator('.ghost').count(),0);
// slide
await w(2700);
const t=await box('.dock-thumb'),g=await box('[data-place=recent]');await p.mouse.move(t.x+30,t.y+20);await p.mouse.down();await p.mouse.move(g.x+30,g.y+20,{steps:10});await w(120);await p.mouse.up();A.equal(await T('h1'),'Recently Used');await w(500);
// links
await p.keyboard.press('Control+l');await p.fill('#link-address','https://lucide.dev');await p.keyboard.press('Enter');await w(1700);A.equal(await T('h1'),'Links');await shot('5');await p.click('[data-place=all]');
// delete from menu + trash + restore
await p.click('#library-btn');await w(300);await shot('6');await p.click('.menu-item:has-text("Recently Deleted")');await w(400);A.equal(await T('h1'),'Recently Deleted');await p.keyboard.press('Control+1');
await p.click('.row >> nth=1');await p.keyboard.press('Delete');await w(300);await p.click('#library-btn');await p.click('.menu-item:has-text("Recently Deleted")');await w(300);A.equal(await p.locator('.row').count(),1);await p.click('[data-pane=places] [data-action=main]',{timeout:7000});await w(300);A.equal(await p.locator('.row').count(),0);await p.keyboard.press('Control+1');
// typing hides
await p.keyboard.press('Control+n');await p.keyboard.type('Hell');await w(5600);await p.keyboard.type('o');await w(1000);A(!(await p.locator('#dock').isVisible()),'dock hides');await p.keyboard.press('Enter');await p.keyboard.type('Text {{x}} here');await w(100);await p.mouse.move(700,300);await p.mouse.move(720,320);await w(500);A(await p.locator('#dock').isVisible());
// settings
await p.keyboard.press('Control+,');await w(400);await shot('7');await p.click('[data-palette=sunset]');await w(600);await shot('8');await p.click('[data-palette=custom]');await w(500);await p.click('[data-color-for=accent] [data-hex="#ffcc00"]');await w(500);await shot('9');await p.keyboard.press('Escape');await w(400);await shot('10');A.equal((await lib()).settings.palette,'custom');await p.reload();await p.waitForSelector('#intro',{state:'detached'});A.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()),'#ffcc00');
};
