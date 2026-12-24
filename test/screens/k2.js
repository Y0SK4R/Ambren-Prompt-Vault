module.exports=async({open,A,S})=>{
 const now=Date.now(),mk=(i,o={})=>({id:'p'+i,title:'P'+i,content:'x '+i,createdAt:now-i*6e4,updatedAt:now-i*6e4,...o});
 const prompts=Array.from({length:900},(_,i)=>i%5==0?mk(i,{kind:'link',url:'https://e'+i+'.com/',rating:i%3}):mk(i,{tags:i%3?['t']:[],categoryId:i%4?'a':null}));
 const p=await open({},{categories:[{id:'a',name:'A',color:'red'}],prompts,settings:{intro:false}});
 const check=async w=>{await p.waitForTimeout(900);const r=await p.evaluate(()=>{const l=[...document.querySelectorAll('#list .row')].map(e=>({y:e.getBoundingClientRect().top,h:e.offsetHeight,id:e.dataset.id}));let bad=0;for(let i=1;i<l.length;i++)if(Math.abs(l[i].y-l[i-1].y-l[i-1].h-2)>.6)bad++;const s=document.querySelector('.row.selected'),h=document.querySelector('#highlight').getBoundingClientRect();return {n:l.length,bad,first:l[0]&&l[0].id,sel:s?Math.abs(s.getBoundingClientRect().top-h.top)+Math.abs(s.offsetHeight-h.height):'none',top:document.querySelector('#list').scrollTop,full:document.querySelector('#list').scrollHeight}});console.log(w,JSON.stringify(r));A.equal(r.bad,0,w);A(r.n<60);if(r.sel!=='none')A(r.sel<1,w)};
 await check('start');await p.click('#list .row >> nth=2');for(let i=0;i<14;i++)await p.keyboard.press('ArrowDown');await check('arrows');
 const vis=()=>p.evaluate(()=>{const s=document.querySelector('.row.selected').getBoundingClientRect(),l=document.querySelector('#list').getBoundingClientRect();return s.top>=l.top&&s.bottom<=l.bottom-90});A(await vis());
 await p.evaluate(()=>document.querySelector('#list').scrollTop=1e6);await check('end');
 await p.keyboard.press('ArrowUp');await check('up');A(await vis());
 await p.click('[data-place=links]');await check('links');await p.click('[data-place=all]');await check('all');
 await p.keyboard.press('Control+f');await p.keyboard.type('p77');await check('search');await p.keyboard.press('Escape');await p.keyboard.press('Escape');await check('after search');A(await vis());
 await p.setViewportSize({width:820,height:520});await check('small');
 await p.click('#sort-btn');await p.click('.menu >> text=Title');await check('sorted');
};
