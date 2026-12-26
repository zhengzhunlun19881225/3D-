const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader','--disable-gpu-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:1280,height:780}});
  const started=Date.now(),pending=new Set();
  page.on('request',r=>pending.add(r.url()));
  page.on('requestfinished',r=>{pending.delete(r.url());console.log(Math.round((Date.now()-started)/1000),'loaded',r.url().split('/').pop().slice(0,90));});
  page.on('requestfailed',r=>{pending.delete(r.url());console.log('FAILED',r.url(),r.failure());});
  page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
  await page.goto('https://zhengzhunlun19881225.github.io/3D-/'+encodeURIComponent('园区交互导览.html')+'#office',{waitUntil:'domcontentloaded',timeout:90000});
  try {
   await page.waitForFunction(()=>window.__explorerReady||window.__explorerError,null,{timeout:300000});
   const error=await page.evaluate(()=>window.__explorerError);
   if(error)throw new Error(error);
   await page.locator('#walk-loading[hidden]').waitFor({state:'attached',timeout:180000});
   await page.keyboard.press('v');
   if(await page.locator('#walk-third').getAttribute('aria-pressed')!=='true')throw new Error('Third person switch failed');
   await page.keyboard.press('h');
   await page.screenshot({path:'checks/online.jpg'});
   console.log('ONLINE PASS',Math.round((Date.now()-started)/1000));
  } catch(e) {
   console.log('PENDING',Array.from(pending));
   console.log('STATUS',await page.locator('#load-message').innerText());
   throw e;
  }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
