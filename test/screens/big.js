module.exports=async({open})=>{
 const now=Date.now(),W='lorem ipsum dolor sit amet write review code email marketing plan summary table'.split(' ');
 const prompts=Array.from({length:5000},(_,i)=>({id:'p'+i,title:'Prompt '+i+' '+W[i%14],content:Array.from({length:110},(_,j)=>W[(i*7+j*3)%14]).join(' '),tags:[W[i%9]],createdAt:now-i*6e4,updatedAt:now-i*6e4}));
 const p=await open({},{categories:[],prompts,settings:{intro:false,seasonal:false}});await p.waitForTimeout(800);
 const cdp=await p.context().newCDPSession(p);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 const time=(n,f)=>p.evaluate(async([n,f])=>{const t=[];for(let i=0;i<n;i++){const a=performance.now();new Function('i',f)(i);document.body.offsetHeight;await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));t.push(performance.now()-a)}t.sort((a,b)=>a-b);return t[t.length>>1].toFixed(0)+' worst '+t.at(-1).toFixed(0)},[n,f]);
 const typeIt="const t=document.querySelector('#content-input');t.value+='a';t.dispatchEvent(new Event('input',{bubbles:true}))";
 console.log('type',await time(8,typeIt));
 const sc=await p.evaluate(async()=>{const l=document.querySelector('#list');let worst=0,last=performance.now(),n=0,slow=0;for(let i=0;i<400&&l.scrollTop<150000;i++){l.scrollTop+=450;await new Promise(r=>requestAnimationFrame(r));const t=performance.now();worst=Math.max(worst,t-last);if(t-last>34)slow++;last=t;n++}return {n,worst:worst|0,slow,rows:document.querySelectorAll('.row').length}});
 console.log('scroll',JSON.stringify(sc));
 console.log('type after scrolling',await time(8,typeIt));
 console.log('arrow',await time(8,"document.querySelector('#list').focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))"));
 console.log('search',await time(6,"const s=document.querySelector('#search');s.value='review co'.slice(0,3+i);s.dispatchEvent(new Event('input',{bubbles:true}))"));
};
