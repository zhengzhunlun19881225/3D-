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
