module.exports=async({open,A,S})=>{
 const D=864e5,now=Date.now(),days={};const k=t=>{const d=new Date(t);return d.toLocaleDateString('sv')};
 for(let i=0;i<150;i++)if(i<4||(i*7)%10<6)days[k(now-i*D)]=[(i*5)%9,i%3,i%2,1];
 const cats=[{id:'a',name:'Writing',color:'orange'},{id:'b',name:'Coding',color:'green'}];
 const prompts=Array.from({length:14},(_,i)=>({id:'p'+i,title:'Prompt number '+i,content:'Please write something nice about topic '+i+'\n\nThen a second line with more words that go on for a while.',categoryId:i%2?'a':'b',favorite:i%5==0,createdAt:now-i*D,updatedAt:now-i*D,lastUsedAt:i<5?now-i*D:null}));
 for(let i=0;i<5;i++)prompts.push({id:'l'+i,kind:'link',url:'https://example'+i+'.com/',title:'Link '+i,rating:i,createdAt:now,updatedAt:now});
 const lib={categories:cats,prompts,days,settings:{startHome:true,intro:false,name:'Sam',dockRest:-1,seasonal:false,lastWrite:{id:'p3',at:44,when:now-7e6,words:'Please write something nice about topic 3\n\nThen a second line with more words that'}}};
 const p=await open({deviceScaleFactor:1},lib);await p.waitForTimeout(500);await p.screenshot({path:S+'/k-home.png'});
 await p.mouse.move(500,200);await p.mouse.move(520,190);await p.mouse.wheel(0,100);await p.waitForTimeout(600);await p.screenshot({path:S+'/k-full.png'});
 A(await p.locator('.cal-full.open').count());
 await p.locator('.cal-full [data-day="'+k(now)+'"]').click();await p.waitForTimeout(450);await p.screenshot({path:S+'/k-day.png'});
 await p.keyboard.press('Escape');await p.waitForTimeout(400);A(!await p.locator('.cal-full.open').count());
 await p.click('[data-action=home-continue]');await p.waitForTimeout(300);
 A.equal(await p.evaluate(()=>document.activeElement.selectionStart),44);
 await p.mouse.move(400,300);await p.mouse.move(420,320);await p.click('[data-action=settings]');await p.waitForTimeout(300);
 await p.locator('#dock-group').scrollIntoViewIfNeeded();await p.locator('#home-group').evaluate(e=>e.scrollIntoView());await p.waitForTimeout(200);await p.screenshot({path:S+'/k-set.png'});
};
