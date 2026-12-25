const {chromium}=require('playwright');
const fs=require('fs');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--no-first-run']});
 try{
 const page=await browser.newPage({viewport:{width:880,height:550}});
 page.on('pageerror',e=>console.log('error',e.message.slice(0,1000)));
 page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,1500));});
 const maps=['light.jpg','reflection.jpg','surfaces.png','east.jpg','west.jpg','reception.jpg','meeting.jpg'].map(name=>'data:image/'+(name.endsWith('png')?'png':'jpeg')+';base64,'+fs.readFileSync('assets/office-'+name).toString('base64'));
 const imports={rendering:'/src/rendering.js',three:'/src/vendor/build/three.module.js','office-model':'/src/office-model.js','office-avatar':'/src/office-avatar.js'};
 const html='<style>'+fs.readFileSync('src/office.css')+'body{margin:0}#office>div{display:none!important}</style><script type="importmap">'+JSON.stringify({imports})+'</script><script id="office-maps" type="application/json">'+JSON.stringify(maps)+'</script><script id="office-data" type="application/octet-stream">'+fs.readFileSync('assets/office.bin.gz').toString('base64')+'</script><script type="module">import {createOffice} from "/src/office.js";await createOffice(()=>{})("4F");window.ready=true;</script>';
 await page.route('**/src/**/*.js',r=>r.fulfill({contentType:'application/javascript',body:fs.readFileSync('.'+new URL(r.request().url()).pathname)}));
 await page.route('**/preview-light',r=>r.fulfill({contentType:'text/html',body:html}));
 await page.goto('http://127.0.0.1:8791/preview-light');await page.waitForFunction(()=>window.ready);
 const capture=async name=>{await page.waitForTimeout(180);await page.screenshot({path:'checks/light-'+name+'.jpg',quality:96});};
 await capture('D');
 await page.keyboard.press('v');await capture('walker');await page.keyboard.press('v');
 for(const id of ['J','G','D','H','F','E','I']) {
   await page.locator('#walk-place').evaluate((s,v)=>{s.value=v;s.onchange()},id); await capture('zone'+id);
 }
 }finally{await browser.close();}
})();
