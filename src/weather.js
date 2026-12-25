// SPDX-License-Identifier: GPL-3.0-only
// Campus integration of OpenThree/3dgs-weather. Source and notices: licenses/3dgs-weather.
import * as THREE from 'three';
import {ThunderSky} from 'weather-sky';
import {SnowEffect} from 'weather-snow';
import {createDropMaterial} from 'weather-rain';
import {installSnowCover} from 'snow-cover';

export function createWeather(scene,renderer,{camera,sun}){
 const presets={sun:{cloud:.22,density:.22,light:1,fog:1600},cloudy:{cloud:.75,density:.8,light:.4,fog:1150},rain:{cloud:.9,density:.95,light:.24,fog:850},snow:{cloud:.8,density:.75,light:.38,fog:1050},storm:{cloud:1,density:1,light:.13,fog:700},fog:{cloud:.65,density:.7,light:.35,fog:420}};
 const state={wet:{value:0},illumination:{value:1},snowCover:{value:0},rainIntensity:.5,snowIntensity:.5,target:0,rainy:false,mode:'sun',hour:12,auto:false,daylight:1,active:false,snowSurfaces:null};
 const sky=new ThunderSky();sky.name='Weather_DynamicSky';sky.scale.setScalar(10000);sky.frustumCulled=false;sky.renderOrder=-100;sky.material.depthTest=false;scene.add(sky);
 sky.material.fragmentShader='uniform vec3 campusGroundColor;\n'+sky.material.fragmentShader;
 const u=sky.material.uniforms;u.campusGroundColor={value:new THREE.Color(0xc6d3d4)};u.nightSkyIntensity.value=.6;u.starIntensity.value=.9;u.moonIntensity.value=.6;
 const particles=new THREE.Group();particles.name='Weather_Precipitation';scene.add(particles);
 const snow=new SnowEffect();snow.points.name='Weather_Snow';snow.setBounds(new THREE.Vector3(133,110,40),new THREE.Vector3(560,220,440),14000);particles.add(snow.points);
 const progress={value:0},fallDir={value:new THREE.Vector3(.12,-1,.03).normalize()},rainMaterial=createDropMaterial(progress,fallDir);
 const count=4200,drops=new THREE.InstancedMesh(new THREE.PlaneGeometry(7,13),rainMaterial,count),dummy=new THREE.Object3D(),positions=new Float32Array(count*3);
 drops.name='Weather_Rain';drops.frustumCulled=false;drops.visible=false;drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);particles.add(drops);
 for(let i=0;i<count;i++){positions[i*3]=(Math.random()-.5)*560+133;positions[i*3+1]=Math.random()*220;positions[i*3+2]=(Math.random()-.5)*440+40;}
 const hemisphere=scene.children.find(o=>o.isHemisphereLight),direction=new THREE.Vector3(),night=new THREE.Color(0x172638),day=new THREE.Color(0xc6d3d4),sunDay=new THREE.Color(0xffebd4),sunSet=new THREE.Color(0xff9452);
 const reflectionMaterials=new Map();
 function bindMaterials(root){root.traverse(o=>{for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m&&m.envMap&&!reflectionMaterials.has(m))reflectionMaterials.set(m,m.envMapIntensity);});state.snowSurfaces=installSnowCover(root,state.snowCover,state.illumination);}
 let previousHour=-1,previousMode='',shadowDirty=true,lastShadow=-1,lastClock='',flashUntil=0,nextFlash=7;
 const format=hour=>{const mins=Math.floor(hour*60)%1440;return String(Math.floor(mins/60)).padStart(2,'0')+':'+String(mins%60).padStart(2,'0');};
 function save(){try{localStorage.setItem('campus-weather-v1',JSON.stringify({mode:state.mode,hour:state.hour,rainIntensity:state.rainIntensity,snowIntensity:state.snowIntensity}));}catch{}}
 function setIntensity(kind,value,persist=true){const amount=Number(value);if(!Number.isFinite(amount)||!['rain','snow'].includes(kind))return;state[kind+'Intensity']=THREE.MathUtils.clamp(amount,0,1);state.target=state.rainy?state.rainIntensity:0;if(persist)save();}
 function setSnowCover(value){const n=Number(value);if(Number.isFinite(n))state.snowCover.value=THREE.MathUtils.clamp(n,0,1);}
 function setTime(value,persist=true){const h=Number(value);if(!Number.isFinite(h))return;state.hour=((h%24)+24)%24;if(persist)save();}
 function select(value,persist=true){state.mode=Object.hasOwn(presets,value)?value:'sun';state.rainy=state.mode==='rain'||state.mode==='storm';state.target=state.rainy?state.rainIntensity:0;drops.visible=state.rainy;snow.setEnabled(state.mode==='snow');progress.value=0;if(persist)save();}
 function update(dt,elapsed){
  if(state.auto)setTime(state.hour+dt*.08,false);
  const p=presets[state.mode],angle=(state.hour-6)*Math.PI/12,elevation=Math.sin(angle),light=THREE.MathUtils.smoothstep(elevation,-.12,.28);
  state.daylight=light;state.illumination.value=.1+light*.9;state.active=state.rainy||state.mode==='snow'||state.mode==='cloudy'||state.auto;
  direction.set(-Math.cos(angle)*.85,elevation,.3).normalize();u.sunPosition.value.copy(direction).multiplyScalar(10000);u.moonDirection.value.copy(direction).negate();
  u.cloudCoverage.value=p.cloud;u.cloudDensity.value=p.density;u.time.value=elapsed;u.cloudTime.value=elapsed;sky.position.copy(camera.position);
  u.turbidity.value=state.rainy?9:3;u.rayleigh.value=1.5;
  const changed=state.hour!==previousHour||state.mode!==previousMode;
  if(changed){sun.position.copy(sun.target.position).addScaledVector(direction,360);sun.color.copy(sunSet).lerp(sunDay,THREE.MathUtils.smoothstep(elevation,0,.6));previousHour=state.hour;previousMode=state.mode;shadowDirty=true;}
  if(shadowDirty&&elapsed-lastShadow>.15){renderer.shadowMap.needsUpdate=true;lastShadow=elapsed;shadowDirty=false;}
  sun.intensity=3*light*p.light;
  if(state.mode==='storm'&&elapsed>nextFlash){flashUntil=elapsed+.17;nextFlash=elapsed+6+Math.random()*8;u.lightningSeed0.value=Math.random()*99;u.lightningDirection0.value.set(-.5,.4,-.7).normalize();}
  const flash=state.mode==='storm'&&elapsed<flashUntil?1:0;u.lightningStrength0.value=flash;u.cloudFlashStrength0.value=flash*.7;sun.intensity+=flash*1.6;
  if(hemisphere){hemisphere.intensity=(.12+light*.43)*(state.rainy?.65:1);hemisphere.color.setHex(light>.25?0xc5dcf3:0x657da9);}
  renderer.toneMappingExposure=1.04;scene.environmentIntensity=(.07+light*.93)*(state.rainy?.55:1);
  for(const [material,base]of reflectionMaterials)material.envMapIntensity=base*scene.environmentIntensity;
  if(scene.fog){scene.fog.color.copy(night).lerp(day,light);scene.fog.near=state.mode==='fog'?60:Math.min(600,p.fog*.45);scene.fog.far=p.fog;}
  u.campusGroundColor.value.copy(scene.fog.color);
  const diff=state.target-state.wet.value;state.wet.value=Math.abs(diff)<.002?state.target:state.wet.value+diff*(1-Math.exp(-dt*(state.rainy?.8:.38)));
  const accumulation=state.mode==='snow'?state.snowIntensity*.035:-(state.rainy?.035:.009);
  state.snowCover.value=THREE.MathUtils.clamp(state.snowCover.value+dt*accumulation,0,1);
  const coverInput=document.querySelector('#snow-cover'),coverOutput=document.querySelector('#snow-cover-value');if(coverInput&&document.activeElement!==coverInput)coverInput.value=String(Math.round(state.snowCover.value*100));if(coverOutput)coverOutput.value=Math.round(state.snowCover.value*100)+'%';
  drops.count=state.rainy?Math.round(count*state.rainIntensity):0;
  if(state.rainy){progress.value=Math.min(1,progress.value+dt/3);const speed=(state.mode==='storm'?55:30)+state.rainIntensity*25;for(let i=0;i<drops.count;i++){const j=i*3;positions[j+1]-=dt*speed;if(positions[j+1]<0)positions[j+1]=220;dummy.position.fromArray(positions,j);dummy.scale.setScalar(.65+state.rainIntensity*.7);dummy.rotation.set(0,Math.atan2(camera.position.x-dummy.position.x,camera.position.z-dummy.position.z),-.12);dummy.updateMatrix();drops.setMatrixAt(i,dummy.matrix);}drops.instanceMatrix.needsUpdate=true;}
  if(snow.points.visible){snow.setLighting({ambientEnabled:true,ambientIntensity:.3+.6*light,ambientColor:hemisphere?.color||day,sunEnabled:true,sunIntensity:sun.intensity*.25,sunColor:sun.color,sunDirection:direction});snow.material.uniforms.size.value=.4+state.snowIntensity*.8;snow.update(camera,dt);snow.points.geometry.setDrawRange(0,Math.round(snow.intro*14000*state.snowIntensity));}
  const clock=format(state.hour);if(clock!==lastClock){const output=document.querySelector('#time-value'),slider=document.querySelector('#time-of-day');if(output)output.value=clock;if(slider)slider.value=String(state.hour);lastClock=clock;}
  return state.active||shadowDirty||state.wet.value!==state.target||state.snowCover.value>0;
 }
 try{const saved=JSON.parse(localStorage.getItem('campus-weather-v1')||'null');if(saved){setTime(saved.hour,false);setIntensity('rain',saved.rainIntensity??.5,false);setIntensity('snow',saved.snowIntensity??.5,false);select(saved.mode,false);}}catch{}
 return Object.assign(state,{rain:particles,sky,select,setTime,setIntensity,setSnowCover,update,format,bindMaterials,getSnapshot:()=>({mode:state.mode,hour:state.hour,auto:state.auto,wet:state.wet.value,daylight:state.daylight,rainIntensity:state.rainIntensity,snowIntensity:state.snowIntensity,snowCover:state.snowCover.value,snowSurfaces:state.snowSurfaces,rainCount:drops.count,rainVisible:drops.visible,snowVisible:snow.points.visible,snowCount:snow.points.geometry.drawRange.count,sunIntensity:sun.intensity})});
}
