import * as T from 'three';
import {createRenderPipeline} from 'rendering';
import {loadOffice} from 'office-model';
import {createWalker} from 'office-avatar';

const clamp=T.MathUtils.clamp;
const places={C:'D 区主通道',H:'E 区工位',F:'F 区开放办公',G:'会议室',E:'茶水区',D:'前台',I:'展示厅',J:'前台红掌'};
const referenceFiles={C:'D',H:'E',F:'F',D:'Reception',G:'Meeting'};
export function createOffice(onClose) {
  const dialog=document.createElement('dialog');
  dialog.id='office';
  dialog.setAttribute('aria-label','办公室漫游');
  dialog.innerHTML=`
    <canvas id="walk-view" tabindex="0" aria-label="办公室三维场景，按住拖动转向"></canvas>
    <div class="walk-bar">
      <div class="walk-pane walk-location">
        <button id="walk-back" title="返回楼层拆解 (Esc)"><svg viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7"/></svg>返回楼层</button>
        <div><b id="walk-floor"></b><small>办公室漫游</small></div>
      </div>
      <div class="walk-pane walk-views" role="group" aria-label="漫游视角">
        <button id="walk-first" title="第一人称 (V)"><svg viewBox="0 0 24 24"><path d="M2 12Q12-2 22 12Q12 26 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>第一人称</button>
        <button id="walk-third" title="第三人称 (V)"><svg viewBox="0 0 24 24"><circle cx="12" cy="6" r="3.5"/><path d="M5 21v-4a7 6 0 0 1 14 0v4Z"/></svg>第三人称</button>
        <button id="walk-clean" title="隐藏界面 (H)，点击画面恢复" aria-label="隐藏界面"><svg viewBox="0 0 24 24"><path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/></svg></button>
      </div>
    </div>
    <div class="walk-pane walk-atlas">
      <canvas id="walk-map" width="330" height="425" aria-label="楼层平面及当前位置"></canvas>
      <div><select id="walk-place" aria-label="快速前往"></select>
        <button id="walk-reset" title="回到所选地点 (R)" aria-label="回到所选地点"><svg viewBox="0 0 24 24"><path d="M4 10a8 8 0 1 1 2 8M4 4v6h6"/></svg></button>
      </div>
      <button id="walk-photo" title="查看所选机位的原始渲染图"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m4 18 6-5 3 3 4-5 4 5"/></svg>查看效果图</button>
    </div>
    <dialog id="walk-reference" aria-label="原始渲染效果图">
      <img alt="" id="walk-render">
      <div class="walk-pane"><b></b><button id="walk-resume">返回漫游 ×</button></div>
    </dialog>
    <div class="walk-help"><span><kbd>WASD</kbd> 移动</span><span>拖动转向</span><span><kbd>Shift</kbd> 快走</span><span><kbd>V</kbd> 切换视角</span></div>
    <div id="walk-pad" aria-label="移动摇杆"><i></i></div>
    <div id="walk-loading" role="status"></div>`;
  document.body.append(dialog);
  const $=s=>dialog.querySelector(s), canvas=$('#walk-view'), pad=$('#walk-pad'), select=$('#walk-place');
  for(const [id,label] of Object.entries(places)) select.add(new Option(label,id));
  const reference=$('#walk-reference'),picture=$('#walk-render');
  $('#walk-photo').onclick=()=>{
    const file=referenceFiles[select.value];
    if(!file)return;
    resetInput();
    picture.alt=places[select.value]+' · 原始效果图';
    picture.src='assets/references/'+file+'.png';
    reference.querySelector('b').textContent=picture.alt;
    reference.showModal();
  };
  $('#walk-resume').onclick=()=>reference.close();
  reference.addEventListener('close',()=>canvas.focus({preventScroll:true}));
  const camera=new T.PerspectiveCamera(67,1,.028,74);
  const scene=new T.Scene(), keys=new Set();
  scene.background=new T.Color(0xe3e8e4);
  scene.add(new T.HemisphereLight(0xfffaf3,0xd5d6d5,3.1));
  const sun=new T.DirectionalLight(0xfff6eb,2.1);
  sun.position.set(3,7,-4);scene.add(sun);
  const rim=new T.DirectionalLight(0xfff2da,1.8);
  rim.position.set(-3,2,4);scene.add(rim);
  const {walker,step}=createWalker(scene);
  let renderer,pipeline,info,loading,third=false,frame=0,last=0,session=0;
  let x,y,yaw,pitch,eyeHeight=1.53,drag,stick,dx=0,dy=0,dirty=true;
  const map=$('#walk-map'), ctx=map.getContext('2d'), base=map.cloneNode();
  function drawPlan() {
    const c=base.getContext('2d');
    c.fillStyle='#e6ece5'; c.fillRect(0,0,330,425);
    for(const [l,b,r,t,,h] of info.boxes) {
      c.fillStyle=h>1.8?'#8ba198':'#c0cec3';
      c.fillRect(l*10,425-t*10,Math.max(2,(r-l)*10),Math.max(2,(t-b)*10));
    }
    c.fillStyle='#f6faf6';c.textAlign='center';c.font='bold 24px sans-serif';
    c.fillText('核心区',165,240);
  }
  function drawPosition() {
    ctx.drawImage(base,0,0);
    ctx.save();ctx.translate(x*10,425-y*10);ctx.rotate(yaw);
    ctx.fillStyle='#116551';ctx.strokeStyle='white';ctx.lineWidth=4;ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(0,-20);ctx.lineTo(13,14);ctx.lineTo(0,9);ctx.lineTo(-13,14);ctx.closePath();
    ctx.stroke();ctx.fill();ctx.restore();
  }
  function resetInput() {
    keys.clear();drag=stick=null;dx=dy=0;
    pad.firstElementChild.style.transform='';
    canvas.classList.remove('held');
  }
  function jump(){
    if(!info)return;
    const [a,b,height,vx,vy,vz]=info.cameras[select.value];
    x=a;y=b;
    $('#walk-photo').hidden=!referenceFiles[select.value];
    yaw=Math.atan2(vx,vy);pitch=Math.asin(vz);eyeHeight=height;resize();
    resetInput();dirty=true;canvas.focus({preventScroll:true});
  }
  select.onchange=jump;$('#walk-reset').onclick=jump;
  function mode(value){
    third=value; dirty=true;resize();
    $('#walk-first').setAttribute('aria-pressed',String(!third));
    $('#walk-third').setAttribute('aria-pressed',String(third));
    canvas.focus({preventScroll:true});
  }
  function clean(value){
    dialog.classList.toggle('clean',value);
    canvas.focus({preventScroll:true});
  }
  $('#walk-clean').onclick=()=>clean(true);
  $('#walk-first').onclick=()=>mode(false);
  $('#walk-third').onclick=()=>mode(true);
  $('#walk-back').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    dialog.classList.remove('clean');cancelAnimationFrame(frame);resetInput();last=0;onClose();
  });
  function resize() {
    if(!dialog.open || !renderer)return;
    camera.aspect=innerWidth/innerHeight;
    const lens=info?.lenses?.[select.value]||22;
    camera.fov=camera.aspect<1?78:third?65:T.MathUtils.radToDeg(2*Math.atan(18/(lens*clamp(camera.aspect,1.18,1.92))));
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(1.75,Math.max(matchMedia('(pointer:coarse)').matches?1:innerWidth<=1100?1.5:1.3,devicePixelRatio),Math.max(1,2140/innerWidth)));
    renderer.setSize(innerWidth,innerHeight,false);dirty=true;
  }
  addEventListener('resize',resize);
  addEventListener('blur',resetInput);
  document.addEventListener('visibilitychange',resetInput);
  dialog.addEventListener('keydown',e=>{
    if(reference.open||e.target===select||e.altKey||e.ctrlKey||e.metaKey)return;
    if(!/^(Key[WASDVRH]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(e.code))return;
    e.preventDefault();
    if(e.code==='KeyH'&&!e.repeat)clean(!dialog.classList.contains('clean'));
    if(e.code==='KeyV'&&!e.repeat) mode(!third);
    if(e.code==='KeyR'&&!e.repeat) jump();
    keys.add(e.code);
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  canvas.onpointerdown=e=>{
    if(drag || e.button!==0)return;
    canvas.focus();canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,travel:0};canvas.classList.add('held');
  };
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    drag.travel+=Math.hypot(e.clientX-drag.x,e.clientY-drag.y);
    yaw+=(e.clientX-drag.x)*.005;
    pitch=clamp(pitch-(e.clientY-drag.y)*.004,-1.25,1.15);
    drag.x=e.clientX;drag.y=e.clientY;dirty=true;
  };
  canvas.onpointerup=e=>{
    if(drag?.id===e.pointerId&&drag.travel<5&&dialog.classList.contains('clean'))clean(false);
  };
  canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null;canvas.classList.remove('held');};
  pad.onpointerdown=e=>{
    if(stick!=null)return;
    stick=e.pointerId;pad.setPointerCapture(stick);pad.onpointermove(e);
  };
  pad.onpointermove=e=>{
    if(stick!==e.pointerId)return;
    const r=pad.getBoundingClientRect(),a=e.clientX-r.left-r.width/2,b=e.clientY-r.top-r.height/2;
    const length=Math.max(36,Math.hypot(a,b));
    dx=a/length;dy=-b/length;
    pad.firstElementChild.style.transform='translate('+dx*36+'px,'+(-dy*36)+'px)';
  };
  pad.onpointercancel=pad.onlostpointercapture=()=>{stick=null;dx=dy=0;pad.firstElementChild.style.transform='';};

  function blocked(a,b,radius,height=0){
    if(a<radius+.15 || a>32.85-radius || b<radius+.15 || b>42.35-radius)return true;
    return info.boxes.some(([l,s,r,t,,top])=>{
      if(top<height || a<l-radius || a>r+radius || b<s-radius || b>t+radius)return false;
      return (a-clamp(a,l,r))**2+(b-clamp(b,s,t))**2<radius**2;
    });
  }
  const held=(...codes)=>Number(codes.some(k=>keys.has(k)));
  function render(now) {
    if(!dialog.open)return;
    frame=requestAnimationFrame(render);
    const dt=last?Math.min(.09,(now-last)/1000):0;last=now;
    const forward=dy+held('KeyW','ArrowUp')-held('KeyS','ArrowDown');
    const side=dx+held('KeyD')-held('KeyA');
    const turn=held('ArrowRight')-held('ArrowLeft');
    if(!dirty&&!forward&&!side&&!turn)return;
    yaw+=turn*dt*1.8;
    const sx=Math.sin(yaw),sy=Math.cos(yaw),startX=x,startY=y;
    const speed=held('ShiftLeft','ShiftRight')?3.7:1.82;
    const steps=Math.max(1,Math.ceil(speed*dt/.05)), delta=dt*speed/(steps*Math.max(1,Math.hypot(forward,side)));
    const a=(forward*sx+side*sy)*delta,b=(forward*sy-side*sx)*delta;
    for(let i=0;i<steps;i++){
      if(a&&!blocked(x+a,y,.205))x+=a;
      if(b&&!blocked(x,y+b,.205))y+=b;
    }
    const moved=Math.hypot(x-startX,y-startY);
    dirty=moved>0;
    walker.position.set(x,.014,-y);
    walker.rotation.y=-yaw-(moved?Math.atan2(side,Math.abs(forward))*.68:0);
    step(moved,Math.min(1,moved/Math.max(.001,dt)),forward<0);
    let distance=0;
    if(third) {
      // Sweep backwards from the shoulders so the boom shortens before walls.
      for(let t=.06;t<2.48;t+=.06) {
        if(blocked(x-sx*t,y-sy*t,.14,1.19))break;
        distance=t;
      }
    }
    walker.visible=third&&distance>.18;
    if(walker.visible) {
      const tilt=clamp(pitch-.06,-.45,.32);
      const tight=1-T.MathUtils.smoothstep(distance,.16,1.65);
      const height=T.MathUtils.lerp(clamp(1.57+distance*(.16-tilt*.45),1.48,2.39),2.29,tight);
      camera.position.set(x-sx*distance,height,-y+sy*distance);
      camera.rotation.set(tilt-.15-.085*tight,-yaw,0,'YXZ');
    }else{
      camera.position.set(x,eyeHeight,-y);
      camera.rotation.set(pitch,-yaw,0,'YXZ');
    }
    info.moveDoors(x,y,camera.position);
    drawPosition();
    if(pipeline)pipeline.render(scene,camera);else renderer.render(scene,camera);
  }
  return async function open(label) {
    const current=++session;
    $('#walk-floor').textContent=label;
    $('#walk-loading').hidden=false;$('#walk-loading').textContent='正在载入办公室…';
    dialog.showModal();select.value='C';mode(false);
    try {
      if(!renderer)renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
      renderer.toneMapping=T.AgXToneMapping;
      renderer.toneMappingExposure=.57;
      if(!pipeline&&renderer.extensions.has('EXT_color_buffer_float')&&!matchMedia('(pointer:coarse)').matches)
        pipeline=createRenderPipeline(renderer,{office:true});
      resize();
      if(!loading) loading=loadOffice(scene).then(data=>{info=data;drawPlan();});
      await loading;
      if(!dialog.open||current!==session)return;
      jump();cancelAnimationFrame(frame);render(performance.now());
      $('#walk-loading').hidden=true;
    }catch(error){
      loading=null;console.error(error);
      $('#walk-loading').textContent='办公室载入失败，请返回楼层后重试。';
    }
  };
}

