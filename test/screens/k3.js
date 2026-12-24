// the dock: frames of the bubble, waiting, typing, sides, sizes
module.exports=async({open,A,S})=>{
 const prompts=Array.from({length:12},(_,i)=>({id:'p'+i,title:'Prompt '+i,content:'words '+i,createdAt:1e12+i,updatedAt:1e12+i}));
 const lib=s=>({categories:[],prompts,settings:{intro:false,seasonal:false,dockRest:3,...s}});
 const act=p=>p.evaluate(()=>document.querySelector('#dock').dataset.act||'');
 const film=async(p,go)=>{await p.evaluate(()=>{window.F=[];const d=document.querySelector('#dock'),t0=performance.now();(function f(){const r=d.getBoundingClientRect();F.push([Math.round(performance.now()-t0),d.dataset.act||'-',r.width|0,r.height|0,Math.round(r.left+r.width/2),Math.round(r.bottom)]);if(performance.now()-t0<2600)requestAnimationFrame(f)})()});await go();await p.waitForTimeout(2700);const F=await p.evaluate(()=>F);let last='';return F.filter((x,i)=>{const k=x[1]!==last;last=x[1];return k||i%9==0}).map(x=>x.join(' ')).join(' | ')};
 const jobs=['bottom','left','right'].map(async side=>{
  const p=await open({},lib({dock:side}));await p.mouse.move(600,300);await p.mouse.move(610,320);
  const t=await film(p,async()=>{await p.click('#content-input');await p.keyboard.type('hello')});
  if(side!=='right')console.log(side,'TYPE',t);A.equal(await act(p),'gone',side);
  const back=await film(p,async()=>{await p.mouse.move(500,300);await p.mouse.move(520,330)});if(side!=='right')console.log(side,'BACK',back);A.equal(await act(p),'',side);
  await p.mouse.move(520,335);await p.waitForTimeout(4300);A.equal(await act(p),'gone','idle '+side);
  await p.mouse.move(530,300);await p.mouse.move(540,310);await p.waitForTimeout(1200);A.equal(await act(p),'');
  // resting on the dock keeps it
  const b=await p.locator('[data-place=links]').boundingBox();await p.mouse.move(b.x+20,b.y+20);await p.waitForTimeout(3600);A.equal(await act(p),'','hover '+side);
 });
 jobs.push((async()=>{ // after a pause in typing it returns, then goes again
  const p=await open({},lib({dockRest:0}));await p.click('#content-input');await p.keyboard.type('abc');await p.waitForTimeout(1500);A.equal(await act(p),'gone');await p.waitForTimeout(4000);A.equal(await act(p),'');await p.waitForTimeout(3500);A.equal(await act(p),'','only while typing');
  await p.keyboard.type('x');await p.waitForTimeout(1300);await p.keyboard.press('Control+Enter');await p.waitForTimeout(400);A.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('#dock')).visibility),'visible');A.equal(await act(p),'');
 })());
 jobs.push((async()=>{const p=await open({},lib({dockRest:-1}));await p.click('#content-input');await p.keyboard.type('abc');await p.waitForTimeout(1500);A.equal(await act(p),'')})());
 jobs.push((async()=>{const p=await open({reducedMotion:'reduce'},lib({}));await p.click('#content-input');await p.keyboard.type('abc');await p.waitForTimeout(500);A.equal(await act(p),'gone');await p.mouse.move(3,300);await p.mouse.move(33,300);await p.waitForTimeout(300);A.equal(await act(p),'')})());
 await Promise.all(jobs);
};
