import * as THREE from 'three';
import {OrbitControls} from 'OrbitControls';
import {GLTFLoader} from 'GLTFLoader';
import {buildForest} from 'forest';
import {buildLandscape} from 'landscape';
import {loadVehicleAssets,replaceVehicles} from 'vehicles';
import {createRenderPipeline,loadIndirectMaps,applyIndirectLighting,createSpatialReflections} from 'rendering';
import {applyCircularBoundary} from 'scene-boundary';
import {upgradeMaterials,loadSky,createProbe} from 'materials';
import {createWeather} from 'weather';
import {CameraRig} from 'camera-rig';
import {POISystem,filterPOIs} from 'poi-system';
import {createOffice} from 'office';
import {FloorSystem} from 'floors';
import {shortestPath,RouteView} from 'routing';
import {ENTRANCE_CAMERA,removeEntranceTrees,placeEntrance,entranceVerticalFov} from 'quality-entrance';
const $=s=>document.querySelector(s),config=JSON.parse($('#config-data').textContent),assets=JSON.parse($('#asset-data').textContent),canvas=$('#scene');
const categoryMap=new Map(config.categories.map(c=>[c.id,c])),poiMap=new Map(config.pois.map(p=>[p.id,p]));
const state={vr:false,entrance:false,entranceLocked:true,ready:false,selected:null,category:'all',query:'',quality:'auto',effective:matchMedia('(pointer:coarse)').matches?'low':'high',labels:true,context:true,tour:false,tourIndex:0,tourTime:0,orbit:false,interacting:false,collapsed:innerWidth<=760};
let renderer,model,floorModel,forest,landscape,vehicles,renderPipeline,indirectLighting,reflectionSystem,poiSystem,floorSystem,routeView,captureProbe,captureEntrance,failed=false,pending=false,settle=0,lastTime=0,elapsed=0,slowFrames=0,frameTimes=[],lastProbeWeather=false,lastWet=-1,lastShadowMode=null;
const scene=new THREE.Scene();scene.background=new THREE.Color(0xb8c9c0);scene.fog=new THREE.Fog(0xc6d3d4,800,1600);
const camera=new THREE.PerspectiveCamera(40,innerWidth/innerHeight,2,2200);
try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,logarithmicDepthBuffer:true,powerPreference:'high-performance'});}catch(e){fail('无法启用 WebGL，请在支持硬件加速的浏览器中打开。');throw e;}
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.16;
const controls=new OrbitControls(camera,canvas),rig=new CameraRig(camera,controls,requestFrame,config.camera);
scene.add(new THREE.HemisphereLight(0xc5dcf3,0x554d38,.55));const sun=new THREE.DirectionalLight(0xffe9cd,3.0);sun.position.set(-190,225,58.5);sun.target.position.fromArray(config.camera.home.target);scene.add(sun,sun.target);sun.castShadow=true;sun.shadow.camera.left=-210;sun.shadow.camera.right=210;sun.shadow.camera.top=210;sun.shadow.camera.bottom=-210;sun.shadow.camera.near=1;sun.shadow.camera.far=850;sun.shadow.bias=-.00012;sun.shadow.normalBias=.035;sun.shadow.mapSize.set(4096,4096);sun.shadow.camera.updateProjectionMatrix();
renderPipeline=createRenderPipeline(renderer);
const weather=createWeather(scene,renderer,{camera,sun});focusView(config.camera.home,true);
function requestFrame(frames=1){settle=Math.max(settle,frames);if(!pending&&!document.hidden&&!failed&&!state.vr&&!state.ue&&!state.office){pending=true;requestAnimationFrame(draw);}}
function status(text){$('#status').textContent=text;}
function fail(message){failed=true;document.body.classList.remove('ready');$('#loading').hidden=false;$('#loading').classList.add('failed');$('#load-message').textContent=String(message);$('#retry').hidden=false;window.__explorerError=String(message);}
$('#contact-toggle').onchange=()=>requestFrame(3);
$('#indirect-toggle').onchange=()=>{if(indirectLighting)indirectLighting.enabled.value=$('#indirect-toggle').checked?1:0;if(state.ready)refreshProbe();requestFrame(3);};
$('#retry').onclick=()=>location.reload();
renderer.debug.onShaderError=(gl,program,v,f)=>fail('材质编译失败：'+[gl.getProgramInfoLog(program),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f)].join('\n').slice(0,700));
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail('图形上下文已中断，请重新加载。');});
addEventListener('error',e=>{if(!failed)status('运行错误：'+e.message);window.__explorerError=e.message;});
function focusView(view,immediate=false){const fit=innerWidth<=760?Math.max(1,.85/(innerWidth/innerHeight)):1;rig.focus({...view,distance:view.distance*fit},immediate);}
function size(){const w=innerWidth,h=innerHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.fov=state.entrance?entranceVerticalFov(w/h):w<=760?50:40;camera.setViewOffset(w,h,!state.entrance&&w>760?(state.mode?135:!state.collapsed?(state.selected?-15:-125):0):0,!state.entrance&&w<=760&&(state.selected||state.mode)?h*.19:0,w,h);camera.updateProjectionMatrix();requestFrame(3);}
function quality(){state.effective=state.quality==='auto'?(matchMedia('(pointer:coarse)').matches||slowFrames>55?'low':'high'):state.quality;renderer.setPixelRatio(Math.min(devicePixelRatio,state.effective==='low'?1:1.4));const shadowSize=state.effective==='low'?2048:4096;if(sun.shadow.mapSize.x!==shadowSize){sun.shadow.mapSize.set(shadowSize,shadowSize);sun.shadow.map?.dispose();sun.shadow.map=null;renderer.shadowMap.needsUpdate=true;}size();}
function refreshProbe(){if(!captureProbe)return;const visible=weather.rain.visible;weather.rain.visible=false;try{captureProbe();captureEntrance?.();}finally{weather.rain.visible=visible;}}
function draw(now){pending=false;if(document.hidden||failed||state.vr||state.ue||state.office)return;const raw=lastTime?(now-lastTime)/1000:1/60,dt=Math.min(raw,.05);lastTime=now;elapsed+=dt;
 const animated=state.interacting||state.tour||state.orbit||weather.active||Boolean(rig.flight);if(animated&&raw<.25){frameTimes.push(raw*1000);if(frameTimes.length>60)frameTimes.shift();if(state.quality==='auto'&&raw>.04)slowFrames++;}
 const flying=rig.update(dt);if(!flying)controls.update(dt);
 const changing=weather.update(dt,elapsed);
 const wet=Math.round(weather.wet.value*100);if(wet!==lastWet){$('#wetness').textContent=wet+'%';$('#wet-fill').style.width=wet+'%';lastWet=wet;}
 if(state.mode!=='floors'&&captureProbe&&lastProbeWeather!==weather.rainy&&Math.abs(weather.target-weather.wet.value)<.035){refreshProbe();lastProbeWeather=weather.rainy;}
 if(forest?.update({zoom:485/camera.position.distanceTo(controls.target)},controls.target,state.effective))renderer.shadowMap.needsUpdate=true;landscape?.update(camera,controls.target,state.effective);if(vehicles?.update(camera,state.effective))renderer.shadowMap.needsUpdate=true;
 if(state.tour&&!rig.flight){state.tourTime+=dt;$('#tour-progress').style.width=Math.min(100,state.tourTime/6*100)+'%';if(state.tourTime>=6)tourStep(1);}
 const floorMoving=floorSystem?.update(dt,camera,innerWidth,innerHeight);routeView?.update(dt);updateRoutePlayback();
 if(state.mode==='floors'||lastShadowMode!==state.mode){renderer.shadowMap.needsUpdate=true;lastShadowMode=state.mode;}poiSystem?.update(now);updateCompass();if(indirectLighting)indirectLighting.enabled.value=state.mode==='floors'?0:$('#indirect-toggle').checked?weather.daylight:0;renderPipeline.render(scene,camera,{quality:state.effective,contact:$('#contact-toggle').checked&&state.mode!=='floors'});updatePerformance();settle--;
 if(state.quality==='auto'&&state.effective==='high'&&slowFrames>55)quality();
 if(rig.flight||changing||state.tour||state.orbit||state.interacting||floorMoving||routeView?.playing||settle>0)requestFrame();else lastTime=0;
}
function updatePerformance(){if($('#perf').hidden)return;const r=renderer.info.render,ms=frameTimes.reduce((a,b)=>a+b,0)/(frameTimes.length||1),fps=ms?Math.round(1000/ms):0;$('#perf').textContent=`${state.effective==='low'?'流畅':'清晰'} · ${r.calls} 次绘制 · ${(r.triangles/1e6).toFixed(2)}M 面 · ${fps?fps+' FPS（近期） · ':''}${rig.flight?'镜头过渡':weather.rainy||state.tour||state.orbit||state.interacting?'运行中':'按需渲染'}`;}
function updateCompass(){const dir=camera.position.clone().sub(controls.target),angle=THREE.MathUtils.radToDeg(Math.atan2(dir.x,dir.z));$('#compass-needle').style.transform=`rotate(${-angle}deg)`;const node=$('#map-camera');if(node)node.setAttribute('transform',`translate(${controls.target.x} ${controls.target.z}) rotate(${-angle})`);}
function stopTour(announce=false){state.tour=false;$('#tour-status').hidden=true;$('#start-tour').classList.remove('active');$('#start-tour span').textContent='自动导览';if(announce)status('已暂停导览，可自由探索');}
function stopOrbit(){state.orbit=false;controls.autoRotate=false;$('#orbit-toggle').checked=false;}
controls.addEventListener('start',()=>{rig.cancel();stopTour(state.tour);stopOrbit();if(routeView)routeView.playing=false;state.interacting=true;requestFrame(20);});controls.addEventListener('end',()=>{state.interacting=false;requestFrame(40);});controls.addEventListener('change',()=>requestFrame(3));
addEventListener('resize',size);addEventListener('visibilitychange',()=>{lastTime=0;if(!document.hidden)requestFrame(3);});
function batchGlass(root){root.updateMatrixWorld(true);const groups=new Map();root.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||Array.isArray(o.material)||!/glass|glazing/i.test(o.material.name))return;const key=o.geometry.uuid+o.material.uuid;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(o);});for(const items of groups.values()){if(items.length<2)continue;const mesh=new THREE.InstancedMesh(items[0].geometry,items[0].material,items.length);items.forEach((o,i)=>{mesh.setMatrixAt(i,o.matrixWorld);o.removeFromParent();});mesh.computeBoundingSphere();mesh.name='Glazing_Batch';root.add(mesh);}}
async function init(){
 setLoadButtons(false);
 const readModel=async id=>{const tag=$(id);let bytes;if(tag.dataset.src){const response=await fetch(tag.dataset.src);if(!response.ok)throw new Error('模型加载失败 '+response.status);const body=tag.dataset.src.endsWith('.gz')?new Response(response.body.pipeThrough(new DecompressionStream('gzip'))):response;bytes=new Uint8Array(await body.arrayBuffer());}else bytes=Uint8Array.from(atob(tag.textContent.trim()),c=>c.charCodeAt(0));tag.remove();return bytes;};
 const [bytes,floorBytes,qualityBytes]=await Promise.all(['#model-data','#floor-data','#quality-data'].map(readModel));
 const [g,fg,sky,leaf,normal,qg,barkColor,barkNormal,asphaltColor,asphaltNormal,asphaltOrm,vehicleModels,indirectMaps]=await Promise.all([new GLTFLoader().parseAsync(bytes.buffer,''),new GLTFLoader().parseAsync(floorBytes.buffer,''),loadSky(renderer,assets),new THREE.TextureLoader().loadAsync(assets.leaf),new THREE.TextureLoader().loadAsync(assets.leafNormal),new GLTFLoader().parseAsync(qualityBytes.buffer,''),new THREE.TextureLoader().loadAsync(assets.barkColor),new THREE.TextureLoader().loadAsync(assets.barkNormal),new THREE.TextureLoader().loadAsync(assets.asphaltColor),new THREE.TextureLoader().loadAsync(assets.asphaltNormal),new THREE.TextureLoader().loadAsync(assets.asphaltOrm),loadVehicleAssets(new GLTFLoader(),assets),loadIndirectMaps(assets)]);
 scene.background=null;scene.environment=sky.environment;weather.update(0,elapsed);model=g.scene;const materials=await upgradeMaterials(g,renderer,weather,{asphalt:{color:asphaltColor,normal:asphaltNormal,orm:asphaltOrm}});scene.add(model);const entranceMaterials=await upgradeMaterials(qg,renderer,weather);removeEntranceTrees(model);model.add(placeEntrance(qg));const planting=JSON.parse($('#landscape-data').textContent);$('#landscape-data').remove();forest=buildForest(model,leaf,normal,planting,{color:barkColor,normal:barkNormal});landscape=buildLandscape(model,planting,weather);vehicles=replaceVehicles(model,vehicleModels,assets.vehicleLayout);materials.reflective.push(...vehicles.reflective);vehicles.update(camera,state.effective);indirectLighting=applyIndirectLighting(model,indirectMaps,weather);batchGlass(model);renderer.shadowMap.needsUpdate=true;
 const labelLayer=document.createElement('div');labelLayer.id='floor-labels';labelLayer.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:5;overflow:hidden';document.body.append(labelLayer);
 floorModel=fg.scene;await upgradeMaterials(fg,renderer,weather);floorSystem=new FloorSystem(floorModel,scene);routeView=new RouteView(scene);
 reflectionSystem=createSpatialReflections(renderer,scene,model,sky.environment,createProbe);const boundary=applyCircularBoundary(model,config.sceneBoundary);captureProbe=()=>reflectionSystem.refresh();refreshProbe();weather.bindMaterials(model);
 poiSystem=new POISystem({scene,camera,canvas,layer:$('#poi-layer'),pois:config.pois,categories:config.categories,onSelect:id=>{if(state.mode!=='floors'&&!state.entrance)select(id);},onHover:hover});
 state.ready=true;setLoadButtons(true);if(failed)return;document.body.classList.add('ready');$('#loading').hidden=true;status('园区已就绪 · 选择一个地点开始探索');applyFilter();quality();view('home');
 if(location.hash==='#entrance')enterEntrance(true);
 if(location.hash==='#floors'||location.hash==='#office'){
   openMode('floors');
   if(location.hash==='#office')visitFloor(3);
 }
 window.__explorerReady=true;window.__explorerStats={...forest.stats,...landscape.stats,...vehicles.stats,...materials.stats,...indirectLighting.stats,...reflectionSystem.stats,...boundary.stats,renderPipeline:renderPipeline.stats,pois:config.pois.length,floorBuildings:floorSystem.buildings.size};
}
function setLoadButtons(enabled){for(const el of document.querySelectorAll('.dock button,.right-tools button,#compass,.poi-row'))el.disabled=!enabled;}
function collapse(value){state.collapsed=value;$('#explorer').hidden=value;$('#expand').hidden=!value;size();}
$('#collapse').onclick=()=>collapse(true);$('#expand').onclick=()=>{leaveEntrance();closeModes();if(innerWidth<=760){$('#details').hidden=true;$('#settings').hidden=true;}collapse(false);};
function hover(id){poiSystem?.hover(id);for(const row of document.querySelectorAll('.poi-row'))row.classList.toggle('hovered',row.dataset.id===id);requestFrame(2);}
const rows=new Map();
for(const c of config.categories){const b=document.createElement('button');b.textContent=c.label;b.dataset.category=c.id;b.setAttribute('aria-pressed',String(c.id==='all'));b.classList.toggle('active',c.id==='all');b.onclick=()=>{state.category=c.id;stopTour();applyFilter();};$('#categories').append(b);}
for(const p of config.pois){const c=categoryMap.get(p.category),b=document.createElement('button');b.className='poi-row';b.dataset.id=p.id;b.style.setProperty('--poi-color',c.color);b.setAttribute('aria-label','查看'+p.name);b.setAttribute('aria-pressed','false');const code=document.createElement('span');code.className='row-code';code.textContent=p.code;const title=document.createElement('span'),name=document.createElement('b'),type=document.createElement('small');name.textContent=p.name;type.textContent=c.label+' · '+(p.category==='building'?'建筑空间':'园区节点');title.append(name,type);const arrow=document.createElement('span');arrow.className='row-arrow';arrow.textContent='↗';b.append(code,title,arrow);b.onclick=()=>select(p.id);b.onmouseenter=()=>hover(p.id);b.onmouseleave=()=>hover(null);b.onfocus=()=>hover(p.id);b.onblur=()=>hover(null);$('#poi-list').append(b);rows.set(p.id,b);}
function matches(){return filterPOIs(config.pois,state);}
function applyFilter(){const found=matches(),ids=new Set(found.map(p=>p.id));for(const [id,row]of rows)row.hidden=!ids.has(id);$('#empty').hidden=found.length>0;$('#poi-list').hidden=found.length===0;$('#result-count').textContent=found.length+' 个探索点';poiSystem?.setFilter(ids);
 for(const b of $('#categories').children){b.classList.toggle('active',b.dataset.category===state.category);b.setAttribute('aria-pressed',String(b.dataset.category===state.category));}
 for(const r of $('#minimap').querySelectorAll('[data-id]'))r.style.opacity=ids.has(r.dataset.id)?'1':'.25';
 if(state.selected&&!ids.has(state.selected))clearSelection();requestFrame(3);
}
function resetFilter(){state.category='all';state.query='';$('#search').value='';applyFilter();}
$('#search').oninput=e=>{state.query=e.target.value;stopTour();applyFilter();};$('#reset-filter').onclick=resetFilter;$('#empty-reset').onclick=resetFilter;
function select(id,{tour=false}={}){if(!state.ready)return;leaveEntrance();closeModes();const p=poiMap.get(id);if(!p)return;if(!tour)stopTour();stopOrbit();state.selected=id;poiSystem.select(id);hover(null);$('#settings').hidden=true;$('#settings-button').classList.remove('active');$('#details').hidden=false;if(innerWidth<=760)collapse(true);
 for(const [rid,row]of rows){row.classList.toggle('selected',rid===id);row.setAttribute('aria-pressed',String(rid===id));}
 for(const rect of $('#minimap').querySelectorAll('[data-id]'))rect.classList.toggle('selected',rect.dataset.id===id);
 $('#detail-category').textContent=categoryMap.get(p.category).label+' / 地点详情';$('#detail-name').textContent=p.name;$('#detail-code').textContent=p.code;$('#detail-description').textContent=p.description;$('#detail-image').src=assets[p.image];$('#detail-image').alt=p.imageCaption;
 $('#detail-tags').replaceChildren(...p.tags.map(t=>{const s=document.createElement('span');s.textContent=t;return s;}));$('#detail-fields').replaceChildren(...p.fields.flatMap(([k,v])=>{const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;return[dt,dd];}));const list=matches();$('#detail-index').textContent=`${Math.max(0,list.findIndex(x=>x.id===id))+1} / ${list.length} 个地点`;
 $('#view-home').classList.remove('active');$('#view-top').classList.remove('active');size();focusView(p.focus);status('已选择 '+p.name+' · 拖动可接管镜头');rows.get(id)?.scrollIntoView({block:'nearest'});
}
function clearSelection(){state.selected=null;rig.cancel();status('选择一个地点继续探索');poiSystem?.select(null);hover(null);$('#details').hidden=true;for(const row of rows.values()){row.classList.remove('selected');row.setAttribute('aria-pressed','false');}for(const r of $('#minimap').querySelectorAll('[data-id]'))r.classList.remove('selected');size();}
$('#close-detail').onclick=()=>{stopTour();clearSelection();};$('#refocus').onclick=()=>select(state.selected);
function nextPOI(delta){const list=matches();if(!list.length)return;const index=list.findIndex(p=>p.id===state.selected);select(list[(index+delta+list.length)%list.length].id);}
$('#previous').onclick=()=>nextPOI(-1);$('#next').onclick=()=>nextPOI(1);
function view(which){leaveEntrance();closeModes();stopTour();stopOrbit();clearSelection();$('#settings').hidden=true;$('#settings-button').classList.remove('active');$('#view-home').classList.toggle('active',which==='home');$('#view-top').classList.toggle('active',which==='top');focusView(config.camera[which]);status(which==='home'?'全园鸟瞰 · 点击建筑或标注查看详情':'总平视图 · 北向按模型坐标示意');}
$('#view-home').onclick=()=>view('home');$('#view-top').onclick=()=>view('top');$('#home-tool').onclick=()=>view('home');
// Keep the supplied React application isolated from the campus DOM and styles.
const vrDialog=$('#vr-dialog'),vrFrame=$('#vr-frame');let vrReady=false,vrTimer,vrControlsEnabled=true;
function vrActivity(active){vrFrame.contentWindow?.postMessage({channel:'guangxin-vr',action:'activity',active},'*');}
function loadVR(){vrReady=false;$('#vr-error').hidden=true;$('#vr-loading').hidden=false;clearTimeout(vrTimer);vrFrame.src='vr-platform/VR全景平台.html?embedded=1';vrTimer=setTimeout(()=>{if(!vrReady&&state.vr){$('#vr-loading').hidden=true;$('#vr-error').hidden=false;$('#vr-error-text').textContent='全景平台尚未就绪。请保留同目录下的 vr-platform 文件夹后重试。';}},25000);}
function openVR(){if(!state.ready||state.vr)return;stopTour();stopOrbit();rig.cancel();if(routeView)routeView.playing=false;vrControlsEnabled=controls.enabled;controls.enabled=false;state.interacting=false;state.vr=true;lastTime=0;vrDialog.showModal();$('#vr-button').classList.add('active');if(!vrFrame.hasAttribute('src'))loadVR();else vrActivity(true);status('VR 全景 · 资料包示例');}
function closeVR(){if(vrDialog.open)vrDialog.close();}
$('#vr-button').onclick=openVR;$('#close-vr').onclick=closeVR;$('#vr-retry').onclick=loadVR;
vrDialog.addEventListener('close',()=>{state.vr=false;controls.enabled=vrControlsEnabled;vrActivity(false);$('#vr-button').classList.remove('active');lastTime=0;requestFrame(3);status('已返回园区 · 保留原浏览位置');$('#vr-button').focus();});
vrFrame.addEventListener('load',()=>vrActivity(state.vr));
addEventListener('message',event=>{if(event.source!==vrFrame.contentWindow||event.data?.channel!=='guangxin-vr')return;if(event.data.action==='ready'){vrReady=true;clearTimeout(vrTimer);$('#vr-loading').hidden=true;vrActivity(state.vr);}else if(event.data.action==='close')closeVR();else if(event.data.action==='error'){$('#vr-loading').hidden=true;$('#vr-error').hidden=false;$('#vr-error-text').textContent='全景平台提示：'+String(event.data.message||'启动失败').slice(0,240);}});
function tourStep(delta){state.tourIndex=(state.tourIndex+delta+config.tour.length)%config.tour.length;state.tourTime=0;const id=config.tour[state.tourIndex];select(id,{tour:true});$('#tour-label').textContent=`${state.tourIndex+1} / ${config.tour.length} · ${poiMap.get(id).name}`;$('#tour-progress').style.width='0%';}
$('#start-tour').onclick=()=>{leaveEntrance();closeModes();if(state.tour){stopTour(true);return;}resetFilter();state.tour=true;state.tourIndex=-1;$('#tour-status').hidden=false;$('#start-tour').classList.add('active');$('#start-tour span').textContent='暂停导览';tourStep(1);requestFrame(3);};$('#stop-tour').onclick=()=>stopTour(true);$('#tour-prev').onclick=()=>tourStep(-1);$('#tour-next').onclick=()=>tourStep(1);
$('#zoom-in').onclick=()=>{leaveEntrance();stopTour();stopOrbit();rig.zoom(.8);};$('#zoom-out').onclick=()=>{leaveEntrance();stopTour();stopOrbit();rig.zoom(1.25);};$('#compass').onclick=()=>{leaveEntrance();stopTour();stopOrbit();rig.north();};
$('#settings-button').onclick=()=>{closeModes();const open=$('#settings').hidden;$('#settings').hidden=!open;if(state.entrance)$('#quality-card').hidden=open;$('#settings-button').classList.toggle('active',open);$('#details').hidden=open||!state.selected;if(open){stopTour();if(innerWidth<=760)collapse(true);}};$('#close-settings').onclick=()=>{$('#settings').hidden=true;if(state.entrance)$('#quality-card').hidden=false;$('#details').hidden=!state.selected;$('#settings-button').classList.remove('active');};
$('#weather').value=weather.mode;
$('#weather').onchange=e=>{weather.select(e.target.value);status(e.target.selectedOptions[0].textContent+' · '+weather.format(weather.hour));requestFrame(3);};
$('#time-of-day').oninput=e=>{weather.auto=false;$('#time-cycle').checked=false;weather.setTime(e.target.value);status($('#weather').selectedOptions[0].textContent+' · '+weather.format(weather.hour));requestFrame(3);};
$('#time-cycle').onchange=e=>{weather.auto=e.target.checked;requestFrame(3);};
document.querySelectorAll('[data-time]').forEach(button=>button.onclick=()=>{weather.auto=false;$('#time-cycle').checked=false;weather.setTime(button.dataset.time);status($('#weather').selectedOptions[0].textContent+' · '+weather.format(weather.hour));requestFrame(3);});
window.__campusWeather={snapshot:()=>weather.getSnapshot()};
for(const kind of ['rain','snow']){const slider=$('#'+kind+'-intensity'),output=$('#'+kind+'-intensity-value');slider.value=String(weather[kind+'Intensity']*100);const label=()=>{const v=Number(slider.value);output.value=v===0?'停止':(v<34?'小':v<67?'中':'大')+(kind==='rain'?'雨':'雪')+' '+v+'%';};label();slider.oninput=()=>{weather.setIntensity(kind,Number(slider.value)/100);label();requestFrame(3);};}
$('#snow-cover').oninput=e=>{weather.setSnowCover(Number(e.target.value)/100);requestFrame(3);};
$('#clear-snow').onclick=()=>{weather.setSnowCover(0);requestFrame(3);};
$('#floor-furniture').onchange=e=>{if(floorSystem){floorSystem.showFurniture=e.target.checked;floorSystem.sync();requestFrame(3);}};
window.__officeFurniture={snapshot:()=>floorSystem?{...floorSystem.officeStats,visible:floorSystem.showFurniture,active:floorSystem.active?.object.userData.buildingId,layout:floorSystem.officeStats.layout.map(entry=>{const floor=floorSystem.buildings.get(entry.building)?.floors.find(o=>o.userData.floorId===entry.floor);const furniture=floor?.children.find(o=>o.userData.officeFurniture);return {...entry,floorVisible:floor?.visible,furnitureVisible:furniture?.visible,parentMatches:furniture?.parent===floor,localY:furniture?.position.y,floorY:floor?.position.y};})}:null};

$('#quality').onchange=e=>{state.quality=e.target.value;slowFrames=0;quality();};
$('#labels-toggle').onchange=e=>{state.labels=e.target.checked;if(poiSystem)poiSystem.labelsVisible=state.labels;requestFrame(3);};$('#occlusion-toggle').onchange=e=>{if(poiSystem){poiSystem.occlusion=e.target.checked;poiSystem.lastCheck=-Infinity;}requestFrame(3);};
$('#context-toggle').onchange=e=>{state.context=e.target.checked;model?.traverse(o=>{if(o.name.startsWith('Surrounding_Mass_'))o.visible=state.context;});refreshProbe();requestFrame(3);};
$('#orbit-toggle').onchange=e=>{leaveEntrance();stopTour();rig.cancel();state.orbit=e.target.checked;controls.autoRotate=state.orbit;controls.autoRotateSpeed=.6;requestFrame(3);};$('#perf-toggle').onchange=e=>{$('#perf').hidden=!e.target.checked;requestFrame(3);};
const ns='http://www.w3.org/2000/svg';const map=$('#minimap');
for(const p of config.pois){const a=p.bounds[0],b=p.bounds[1],r=document.createElementNS(ns,'rect');for(const [k,v]of Object.entries({x:a[0],y:a[2],width:b[0]-a[0],height:b[2]-a[2],rx:1,tabindex:0,role:'button','aria-label':'简图定位'+p.name}))r.setAttribute(k,v);r.dataset.id=p.id;r.onclick=()=>{if(!matches().some(x=>x.id===p.id))resetFilter();select(p.id);};r.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();r.onclick();}};map.append(r);const t=document.createElementNS(ns,'text');t.setAttribute('x',(a[0]+b[0])/2);t.setAttribute('y',(a[2]+b[2])/2+3);t.setAttribute('text-anchor','middle');t.textContent=p.code;map.append(t);}
const mapCam=document.createElementNS(ns,'path');mapCam.id='map-camera';mapCam.classList.add('map-camera');mapCam.setAttribute('d','M0 0 L-10 17 L10 17 Z');map.append(mapCam);
$('#gallery-image').src=assets.aerial;$('#open-gallery').onclick=()=>{stopTour();$('#gallery-dialog').showModal();};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>document.getElementById(b.dataset.close).close();
for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
addEventListener('keydown',e=>{if(document.querySelector('dialog[open]')||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.key==='Escape'){if(state.entrance){view('home');return;}if(state.mode){closeModes();return;}stopTour();rig.cancel();if(!$('#settings').hidden)$('#close-settings').click();else clearSelection();requestFrame(3);}if(document.querySelector('dialog[open]'))return;if(e.key==='h'||e.key==='H')view('home');if(e.key==='/'){e.preventDefault();leaveEntrance();collapse(false);$('#search').focus();}});
// Floor and route modes share one panel slot and restore the previous overview.
let savedFloorCamera=null;
function closeModes(){if(state.mode==='floors'){floorSystem?.close();if(model)model.visible=true;$('#poi-layer').hidden=false;if(poiSystem)for(const x of poiSystem.items)x.group.visible=false;if(savedFloorCamera)rig.focus(savedFloorCamera);savedFloorCamera=null;}if(state.mode==='route')routeView?.clear();state.mode=null;$('#floor-panel').hidden=true;$('#route-panel').hidden=true;$('#floor-button').classList.remove('active');$('#route-button').classList.remove('active');$('#map-route')?.remove();size();requestFrame(3);}
function openMode(mode){if(!state.ready)return;leaveEntrance();closeModes();stopTour();stopOrbit();clearSelection();state.mode=mode;$('#settings').hidden=true;$('#settings-button').classList.remove('active');collapse(true);$('#'+(mode==='floors'?'floor':'route')+'-panel').hidden=false;$('#'+(mode==='floors'?'floor':'route')+'-button').classList.add('active');if(mode==='floors'){const snap=rig.snapshot();savedFloorCamera={target:snap.target.toArray(),yaw:THREE.MathUtils.radToDeg(snap.theta),pitch:90-THREE.MathUtils.radToDeg(snap.phi),distance:snap.radius,duration:.7};model.visible=false;$('#poi-layer').hidden=true;loadFloors();}else{invalidateRoute();$('#route-result').textContent='选择起点和终点后生成路线。';rig.focus(config.camera.top);status('选择起点与终点，生成园区步行路线');}}
for(const b of config.floorBuildings){const option=new Option(b.name,b.id);$('#floor-building').add(option);}
for(const p of config.pois){$('#route-start').add(new Option(p.name,p.id));$('#route-end').add(new Option(p.name,p.id));}
$('#route-start').value='e';$('#route-end').value='c3';
$('#floor-button').onclick=()=>{const id=config.floorBuildings.find(b=>b.poi===state.selected)?.id;if(id)$('#floor-building').value=id;openMode('floors');};$('#route-button').onclick=()=>openMode('route');$('#close-floor').onclick=()=>{closeModes();view('home');};$('#close-route').onclick=()=>{closeModes();status('路线已清除');};
$('#floor-expand').onclick=()=>{floorSystem.only=false;$('#floor-only').checked=false;floorSystem.targetGap=6;$('#floor-gap').value=6;floorSystem.sync();floorStatus();floorFocus();requestFrame(3);};$('#floor-reset').onclick=()=>{floorSystem.only=false;$('#floor-only').checked=false;floorSystem.selected=null;floorSystem.showRoof=true;$('#floor-roof').checked=true;floorSystem.showEnvelope=true;$('#floor-envelope').checked=true;floorSystem.targetGap=0;$('#floor-gap').value=0;floorSystem.sync();for(const el of $('#floor-list').children){el.classList.remove('active');el.setAttribute('aria-pressed','false');}floorStatus();floorFocus();requestFrame(3);};
$('#route-swap').onclick=()=>{const a=$('#route-start').value;$('#route-start').value=$('#route-end').value;$('#route-end').value=a;invalidateRoute();};$('#route-clear').onclick=invalidateRoute;
function floorFocus(){if(!floorSystem?.active)return;const box=floorSystem.bounds(),center=box.getCenter(new THREE.Vector3()),extent=box.getSize(new THREE.Vector3()),radius=Math.max(extent.x,extent.y,extent.z)*1.75;focusView({target:center.toArray(),yaw:32,pitch:28,distance:Math.max(95,radius),duration:.85});}
function floorStatus(){if(!floorSystem?.active)return;const floors=floorSystem.active.floors;$('#floor-status').textContent=floorSystem.only&&floorSystem.selected!==null?`仅查看 ${floors[floorSystem.selected].userData.floorId} · ${floors[floorSystem.selected].userData.officeWorkstations||0} 个工位（示意）`:`${floors.length-1} 层 + 屋顶 · ${floorSystem.targetGap===0?'合拢':'展开 '+floorSystem.targetGap+' m / 层'}`;}
const openOffice=createOffice(()=>{
  state.office=false;
  controls.enabled=true;
  lastTime=0;
  requestFrame(3);
  status('已返回楼层拆解 · 可点击其他楼层继续漫游');
});
function visitFloor(index){
  if(state.office || state.mode!=='floors')return;
  const floor=floorSystem.active.floors[index];
  if(!floor)return;
  pickFloor(index);
  if(floor.userData.floorId==='RF')return;
  state.office=true;
  state.interacting=false;
  controls.enabled=false;
  const level=Number(floor.userData.floorId.slice(1));
  openOffice($('#floor-building').value+' · '+level+'F');
}

// Keep drag, pinch and right-click navigation separate from short floor taps.
let floorTap=null;
canvas.addEventListener('pointerdown',e=>{
  floorTap=state.mode==='floors' && e.isPrimary && e.button===0
    ? {id:e.pointerId,x:e.clientX,y:e.clientY} : null;
});
canvas.addEventListener('pointermove',e=>{
  if(floorTap && Math.hypot(e.clientX-floorTap.x,e.clientY-floorTap.y)>5)floorTap=null;
});
canvas.addEventListener('pointercancel',()=>floorTap=null);
canvas.addEventListener('pointerup',e=>{
  const start=floorTap;floorTap=null;
  if(start?.id!==e.pointerId || state.mode!=='floors' || !floorSystem.active)return;
  if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>5)return;
  const rect=canvas.getBoundingClientRect();
  const ray=new THREE.Raycaster();
  ray.setFromCamera({x:(e.clientX-rect.left)/rect.width*2-1,y:1-(e.clientY-rect.top)/rect.height*2},camera);
  const candidates=[];
  floorSystem.active.object.traverseVisible(o=>{if(o.isMesh)candidates.push(o);});
  const hit=ray.intersectObjects(candidates,false)[0];
  if(!hit)return;
  let obj=hit.object;
  while(obj.parent && obj.parent!==floorSystem.active.object)obj=obj.parent;
  const index=floorSystem.active.floors.indexOf(obj);
  if(index>=0)visitFloor(index);
});
function pickFloor(i){if(floorSystem.active.floors[i].userData.floorId==='RF'){floorSystem.showRoof=true;$('#floor-roof').checked=true;}floorSystem.selected=i;floorSystem.sync();for(const [index,el]of [...$('#floor-list').children].entries()){el.classList.toggle('active',index===i);el.setAttribute('aria-pressed',String(index===i));}floorStatus();if(floorSystem.only)floorFocus();requestFrame(3);}
function loadFloors(){if(!floorSystem.open($('#floor-building').value)){status('该建筑缺少楼层数据');return;}$('#floor-gap').value=6;$('#floor-only').checked=false;$('#floor-roof').checked=true;$('#floor-envelope').checked=false;$('#floor-list').replaceChildren(...floorSystem.active.floors.map((o,i)=>{const b=document.createElement('button');b.className='floor-chip';b.textContent=o.userData.floorId==='RF'?'屋顶':o.userData.floorId;b.setAttribute('aria-label','查看楼层'+b.textContent);b.setAttribute('aria-pressed','false');b.onclick=()=>visitFloor(i);return b;}));floorSystem.onSelect=visitFloor;floorStatus();floorFocus();status('楼层拆解 · 拖动旋转，点击楼层进入办公室');requestFrame(3);}
$('#floor-building').onchange=loadFloors;
$('#floor-gap').oninput=e=>{floorSystem.targetGap=Number(e.target.value);floorStatus();requestFrame(3);};$('#floor-gap').onchange=floorFocus;
$('#floor-only').onchange=e=>{floorSystem.only=e.target.checked;if(floorSystem.only&&floorSystem.selected===null)pickFloor(0);floorSystem.sync();floorStatus();floorFocus();requestFrame(3);};
$('#floor-roof').onchange=e=>{floorSystem.showRoof=e.target.checked;if(!e.target.checked&&floorSystem.only&&floorSystem.active.floors[floorSystem.selected]?.userData.floorId==='RF')pickFloor(0);floorSystem.sync();floorStatus();requestFrame(3);};$('#floor-envelope').onchange=e=>{floorSystem.showEnvelope=e.target.checked;floorSystem.sync();requestFrame(3);};
function invalidateRoute(){routeView?.clear();$('#map-route')?.remove();$('#route-play').disabled=true;$('#route-result').textContent='起终点已变化，请重新生成路线。';requestFrame(3);}
$('#route-start').onchange=invalidateRoute;$('#route-end').onchange=invalidateRoute;
$('#route-build').onclick=()=>{const from=$('#route-start').value,to=$('#route-end').value;invalidateRoute();if(from===to){$('#route-result').textContent='起点和终点相同，请选择不同地点。';return;}const result=shortestPath(config.routing,from,to);if(!result){$('#route-result').textContent='两个地点间暂无连通道路，请补充路网。';return;}routeView.show(result);$('#route-play').disabled=false;$('#route-play').textContent='播放路线预览';const walk=Math.ceil(result.distance/config.routing.speed/60),names=[];for(const s of result.segments)if(names.at(-1)!==s.name)names.push(s.name);$('#route-result').textContent=`约 ${Math.round(result.distance)} m · 步行约 ${walk} 分钟（模型估算）\n${poiMap.get(from).name} → ${names.join(' → ')} → ${poiMap.get(to).name}`;const line=document.createElementNS(ns,'polyline');line.id='map-route';line.setAttribute('points',result.points.map(p=>p[0]+','+p[2]).join(' '));line.style.cssText='fill:none;stroke:#18785c;stroke-width:2.6;pointer-events:none';map.append(line);const box=new THREE.Box3().setFromPoints(result.points.map(p=>new THREE.Vector3(...p))),center=box.getCenter(new THREE.Vector3()),extent=box.getSize(new THREE.Vector3());focusView({target:center.toArray(),yaw:0,pitch:68,distance:Math.max(200,Math.max(extent.x,extent.z)*2),duration:1});status('步行路线已生成 · 沿已配置道路节点寻路');requestFrame(3);};
$('#route-play').onclick=()=>{if(!routeView.result)return;if(routeView.travel>=routeView.result.distance)routeView.travel=0;routeView.playing=!routeView.playing;requestFrame(3);};
function updateRoutePlayback(){if(routeView?.result)$('#route-play').textContent=routeView.playing?'暂停预览（8倍速）':routeView.travel>=routeView.result.distance?'重新播放路线预览':'播放路线预览';}

window.__explorer={state,scene,camera,controls,rig,config,requestFrame,select,view,filter:applyFilter,enterEntrance,leaveEntrance,get floorSystem(){return floorSystem;},get routeView(){return routeView;}};collapse(state.collapsed);quality();init().catch(e=>fail(e.message||e));

function leaveEntrance(){if(!state.entrance)return;state.entrance=false;controls.enabled=true;controls.minDistance=config.camera.minDistance;controls.maxPolarAngle=THREE.MathUtils.degToRad(90-config.camera.minPitch);$('#quality-card').hidden=true;$('#poi-layer').hidden=false;$('#sample-button').classList.remove('active');size();}
function enterEntrance(immediate=false){if(!state.ready)return;closeModes();stopTour();stopOrbit();clearSelection();state.entrance=true;state.entranceLocked=true;collapse(true);$('#details').hidden=true;$('#settings').hidden=true;$('#settings-button').classList.remove('active');$('#floor-panel').hidden=true;$('#route-panel').hidden=true;$('#poi-layer').hidden=true;$('#quality-card').hidden=false;$('#quality-unlock').textContent='自由观察';$('#sample-button').classList.add('active');$('#view-home').classList.remove('active');$('#view-top').classList.remove('active');controls.minDistance=14;controls.maxPolarAngle=Math.PI*.5;controls.enabled=false;size();rig.focus(ENTRANCE_CAMERA,immediate);status('B1 品质入口 · 参考镜头已锁定');requestFrame(3);}
$('#sample-button').onclick=()=>state.entrance?view('home'):enterEntrance();$('#quality-return').onclick=()=>view('home');$('#quality-unlock').onclick=()=>{if(state.entranceLocked){state.entranceLocked=false;controls.enabled=true;$('#quality-unlock').textContent='锁定参考镜头';status('B1 品质入口 · 可旋转、平移与缩放');requestFrame(3);}else enterEntrance();};


// UE live view, integrated into the existing campus shell.
const ueDialog=document.createElement('dialog');ueDialog.id='ue-dialog';
ueDialog.innerHTML=`<header><div><h2>UE 写实漫游</h2><p id="ue-status" role="status">准备连接园区</p></div><button id="ue-close" class="secondary-btn">返回园区 ×</button></header><div class="ue-layout"><aside><h3>预设视角</h3><div class="ue-presets"><button data-ue-preset="aerial">全园鸟瞰</button><button data-ue-preset="entrance">建筑近景</button><button data-ue-preset="grass">草地漫游</button></div><label for="ue-poi">楼栋与地点</label><select id="ue-poi"><option value="">选择地点…</option></select><button id="ue-locate">定位到该地点</button><h3 id="ue-name">自由漫游</h3><p id="ue-description">点击画面后，WASD 移动、鼠标转向、Q/E 升降。Esc 释放鼠标。</p><p class="ue-note">当前为单个共享漫游会话。楼层拆解、路线与 VR 请返回园区使用。</p><button id="ue-retry">重新连接</button></aside><div class="ue-video"><iframe id="ue-frame" title="UE 园区实时漫游" allow="autoplay; fullscreen; pointer-lock" allowfullscreen></iframe><div id="ue-wait">正在连接 UE 场景，首次启动需要等待材质加载…</div></div></div>`;
document.body.append(ueDialog);
const ueButton=document.createElement('button');ueButton.id='ue-button';ueButton.className='tool-btn';ueButton.textContent='UE';ueButton.title='UE 写实漫游';ueButton.setAttribute('aria-haspopup','dialog');document.querySelector('.right-tools').prepend(ueButton);
const ueFrame=$('#ue-frame'),ueStatus=$('#ue-status');let ueConnected=false,ueTimer,ueSerial=0,uePending=null;
const ueBase=new URL(location.href);ueBase.port='8792';ueBase.pathname='/player.html';ueBase.search='?AutoPlay=true&AutoConnect=true';ueBase.hash='';if(ueBase.protocol==='file:'){ueBase.href='http://127.0.0.1:8792/player.html?AutoPlay=true&AutoConnect=true';}
for(const p of config.pois)$('#ue-poi').add(new Option(p.name,p.id));
function ueSend(action,target){if(!ueConnected){ueStatus.textContent='尚未连接，请等待画面出现或重新连接';return;}const requestId=String(++ueSerial);uePending=requestId;ueFrame.contentWindow.postMessage({channel:'guangxin-ue',action,target,requestId},ueBase.origin);ueStatus.textContent='正在切换视角…';}
function ueLoad(){ueConnected=false;$('#ue-wait').hidden=false;ueStatus.textContent='正在连接 UE 场景…';ueFrame.src=ueBase.href;clearTimeout(ueTimer);ueTimer=setTimeout(()=>{if(!ueConnected){$('#ue-wait').textContent='连接尚未完成。请确认本机园区串流服务正在运行，再点击“重新连接”。';ueStatus.textContent='等待连接';}},45000);}
function ueOpen(){if(!state.ready)return;stopTour();stopOrbit();rig.cancel();if(routeView)routeView.playing=false;state.ue=true;controls.enabled=false;state.interacting=false;ueDialog.showModal();$('#ue-poi').value=state.selected||'';ueLoad();}
ueButton.onclick=ueOpen;$('#ue-close').onclick=()=>ueDialog.close();$('#ue-retry').onclick=ueLoad;
ueDialog.addEventListener('cancel',event=>event.preventDefault());
for(const b of ueDialog.querySelectorAll('[data-ue-preset]'))b.onclick=()=>ueSend('preset',b.dataset.uePreset);
$('#ue-locate').onclick=()=>{const id=$('#ue-poi').value;if(id)ueSend('poi',id);};
ueDialog.addEventListener('close',()=>{clearTimeout(ueTimer);ueConnected=false;ueFrame.src='about:blank';state.ue=false;controls.enabled=true;lastTime=0;requestFrame(3);ueButton.focus();});
addEventListener('message',event=>{
  if(event.source!==ueFrame.contentWindow||event.origin!==ueBase.origin||event.data?.channel!=='guangxin-ue')return;
  const d=event.data;
  if(d.action==='connected'){ueConnected=true;clearTimeout(ueTimer);$('#ue-wait').hidden=true;ueStatus.textContent='已连接 · 点击画面开始漫游';}
  if(d.action==='disconnected'){ueConnected=false;ueStatus.textContent='连接已断开，请重新连接';$('#ue-wait').textContent='UE 连接已断开';$('#ue-wait').hidden=false;}
  if(d.action==='ready'&&ueConnected&&!uePending)ueStatus.textContent='已连接 · 点击画面开始漫游';
  if(d.action==='selected'&&d.requestId===uePending){uePending=null;window.__ueLastSelection=d;ueStatus.textContent='已定位 · '+(d.name||({aerial:'全园鸟瞰',entrance:'建筑近景',grass:'草地漫游'}[d.target]||d.target));if(d.kind==='poi'){const p=poiMap.get(d.target);if(p){$('#ue-name').textContent=p.name;$('#ue-description').textContent=p.description;select(p.id);}}else{$('#ue-name').textContent={aerial:'全园鸟瞰',entrance:'建筑近景',grass:'草地漫游'}[d.target];$('#ue-description').textContent='点击画面后，WASD 移动、鼠标转向、Q/E 升降。Esc 释放鼠标。';}}
});
