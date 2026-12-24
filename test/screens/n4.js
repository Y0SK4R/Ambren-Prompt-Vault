module.exports=async({open,A})=>{const p=await open({},{version:1,categories:[],settings:{intro:false,clickSounds:true},prompts:[{id:'a',title:'A',content:'x'},{id:'b',title:'B',content:'y'}]});
await p.evaluate(()=>{window.n=[];const o=PVSound.click;PVSound.click=k=>{n.push(k);return o(k)};window.e=[];console.warn=(...a)=>e.push(a.join(' '))});
await p.click('.row >> nth=1');await p.keyboard.press('Control+Enter');await p.waitForTimeout(400);await p.keyboard.press('Delete');await p.waitForTimeout(400);await p.keyboard.press('Control+z');await p.waitForTimeout(500);
A.deepEqual(await p.evaluate(()=>[n,e]),[['tap','release','copy','trash','undo'],[]]);await p.keyboard.press('Control+,');await p.click('[data-set=clickSounds]');await p.evaluate(()=>n.length=0);await p.click('[data-settings-back]');A.equal(await p.evaluate(()=>n.filter(k=>k!=='release').length),0);console.log('ok click sounds');
await p.evaluate(()=>{window.AudioContext=function(){throw Error('none')}});};
