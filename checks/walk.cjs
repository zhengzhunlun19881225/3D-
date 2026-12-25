const {chromium}=require('playwright');
const {pathToFileURL}=require('url');
const path=require('path');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader','--disable-gpu-sandbox','--no-first-run']});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:780},reducedMotion:'no-preference'});
    page.setDefaultTimeout(60000);
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.log('error',e.message.slice(0,240));});
    page.on('console',m=>{if(m.type()==='error')console.log('console',m.text().slice(0,500));});
    const capture=async(name)=>{await page.screenshot({path:'checks/'+name+'.jpg',quality:87});console.log('captured',name);};
    await page.goto(process.argv[2]||pathToFileURL(path.resolve('园区交互导览.html')).href,{timeout:90000,waitUntil:'domcontentloaded'});
    console.log('DOM ready');
    await page.waitForFunction(()=>window.__explorerReady||window.__explorerError,null,{timeout:120000});
    console.log(await page.evaluate(()=>[window.__explorerReady,window.__explorerError]));
    if(page.url().endsWith('#office')){
      await page.waitForSelector('#walk-loading[hidden]',{state:'attached'});
      await page.keyboard.press('h');
      await capture('direct');
      await page.keyboard.press('h');
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>!window.__explorer.state.office);
    }
    if(!page.url().endsWith('#floors')&&!page.url().endsWith('#office'))await page.locator('#floor-button').click();
    await page.waitForFunction(()=>!window.__explorer.rig.flight && window.__explorer.floorSystem.gap>5.9);
    await page.locator('#floor-list button').nth(3).click();
    await page.waitForSelector('#walk-loading[hidden]',{state:'attached'});
    assert.equal(await page.locator('#walk-floor').innerText(),'A · 4F');
    await capture('first');
    async function checkReference(){
      await page.locator('#walk-photo').click();
      await page.waitForFunction(()=>document.querySelector('#walk-render').naturalWidth===1920);
      assert.equal(await page.locator('#walk-render').evaluate(i=>i.naturalHeight),1200);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#office').evaluate(d=>d.open),true);
    }
    await checkReference();
    await page.locator('#walk-clean').click();
    await page.waitForSelector('#office.clean');
    await capture('clean');
    await page.keyboard.press('h');
    assert.equal(await page.locator('#walk-back').isVisible(),true);
    assert.equal(await page.evaluate(()=>window.__explorer.state.mode),'floors');
    await page.keyboard.press('v');
    assert.equal(await page.locator('#walk-third').getAttribute('aria-pressed'),'true');
    await capture('third');
    let previous=await page.locator('#walk-map').evaluate(c=>c.toDataURL());
    await page.keyboard.down('w');await page.waitForTimeout(1100);await page.keyboard.up('w');
    await capture('walking');
    assert.notEqual(await page.locator('#walk-map').evaluate(c=>c.toDataURL()),previous);
    await page.mouse.move(550,440);await page.mouse.down();await page.mouse.move(880,445,{steps:4});await page.mouse.up();
    await page.locator('#walk-first').click();
    assert.equal(await page.locator('#walk-first').getAttribute('aria-pressed'),'true');
    for(const id of ['G','D','J','E','I','F','H']){
      await page.selectOption('#walk-place',id);
      await capture('area-'+id);
      if(['D','G','H','F'].includes(id))await checkReference();
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!window.__explorer.state.office);
    await page.waitForFunction(()=>window.__explorer.floorSystem.gap>=5.9,null,{timeout:120000});
    await capture('floors');
    await page.locator('.floor-label').nth(2).click();
    await page.waitForSelector('#office[open]');
    assert.equal(await page.locator('#walk-floor').innerText(),'A · 3F');
    await page.locator('#walk-back').click();
    await page.waitForFunction(()=>!window.__explorer.state.office);
    await page.locator('#floor-list button').last().click();
    assert.equal(await page.locator('#office').evaluate(d=>d.open),false);
    const point=await page.evaluate(()=>{
      const {floorSystem:s,camera}=window.__explorer;
      const point=s.active.floors[4].position.clone().set(0,0,0);
      const meshes=[];
      s.active.floors[4].traverseVisible(m=>{if(m.isMesh)meshes.push(m);});
      const mesh=meshes.sort((a,b)=>b.geometry.boundingSphere.radius-a.geometry.boundingSphere.radius)[0];
      point.copy(mesh.geometry.boundingSphere.center).applyMatrix4(mesh.matrixWorld).project(camera);
      return [(point.x+1)*innerWidth/2,(1-point.y)*innerHeight/2];
    });
    console.log('clicking floor model',point);
    await page.mouse.move(...point);
    await page.mouse.down();await page.mouse.move(point[0]+25,point[1]+10,{steps:3});await page.mouse.up();
    assert.equal(await page.locator('#office').evaluate(d=>d.open),false);
    await page.mouse.click(...point);
    await page.waitForSelector('#office[open]',{timeout:15000});
    console.log('model hit',await page.locator('#walk-floor').innerText());
    await page.setViewportSize({width:390,height:844});
    await page.locator('#walk-third').click();
    await page.selectOption('#walk-place','G');
    await capture('mobile');
    await page.selectOption('#walk-place','C');
    const pad=await page.locator('#walk-pad').boundingBox();
    const before=await page.locator('#walk-map').evaluate(c=>c.toDataURL());
    await page.mouse.move(pad.x+58,pad.y+58);
    await page.mouse.down();await page.mouse.move(pad.x+58,pad.y+14);await page.waitForTimeout(700);await page.mouse.up();
    assert.notEqual(await page.locator('#walk-map').evaluate(c=>c.toDataURL()),before);
    await page.locator('#walk-back').click();
    await page.waitForFunction(()=>!window.__explorer.state.office);
    await page.selectOption('#floor-building','B2');
    await page.locator('#floor-list button').first().click();
    assert.equal(await page.locator('#walk-floor').innerText(),'B2 · 1F');
    assert.deepEqual(errors,[]);
    console.log('PASS');
  } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

