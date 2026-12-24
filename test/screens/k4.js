// the dock: frames of the bubble, waiting, typing, sides, sizes
module.exports=async({open,A,S})=>{
 const prompts=Array.from({length:12},(_,i)=>({id:'p'+i,title:'Prompt '+i,content:'words '+i,createdAt:1e12+i,updatedAt:1e12+i}));
 const lib=s=>({categories:[],prompts,settings:{intro:false,seasonal:false,dockRest:3,...s}});
 // room around the icons, everywhere
 const room=async(o,s,name)=>{const p=await open(o,lib({dockRest:-1,...s}));
  for(const [place] of [['home'],['favorites'],['x']]){const sel=place==='x'?'[data-action=settings].dock-btn':`[data-place=${place}]`;const b=await p.locator(sel).boundingBox();await p.mouse.move(b.x+b.width/2-3,b.y+b.height/2);await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.waitForTimeout(500);
   const r=await p.evaluate(sel=>{const b=document.querySelector(sel),k=b.getBoundingClientRect(),d=document.querySelector('#dock').getBoundingClientRect(),i=b.querySelector('.icon').getBoundingClientRect(),t=b.querySelector('span').getBoundingClientRect();const low=t.height?t.bottom:i.bottom;return {top:+(i.top-k.top).toFixed(1),bottom:+(k.bottom-low).toFixed(1),side:t.width?+(t.left-k.left).toFixed(1):+(i.left-k.left).toFixed(1),dock:[d.width|0,d.height|0,d.left|0,d.top|0,innerWidth-d.right|0,innerHeight-d.bottom|0]}},sel);
   console.log(name,place,JSON.stringify(r));A(r.top>=4.4&&r.bottom>=4.4,name);A(r.side>=6,name);A(r.dock.slice(2).every(x=>x>=10),name);
   if(place==='home')await p.screenshot({path:S+'/k3-'+name+'.png'})}
  await p.context().close()};
 const small={viewport:{width:820,height:520}};
 await Promise.all([room({},{},'normal'),room({},{dockSize:130},'large'),room({},{dockSize:75,dockLabels:false},'bare'),room({},{dock:'left'},'left'),room(small,{},'small'),room(small,{dockSize:130},'smalllarge'),room(small,{dock:'right',dockSize:130},'smallright'),room({},{dock:'right',dockSize:130},'rightlarge')]);
};
