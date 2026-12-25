import * as THREE from 'three';
export function filterPOIs(pois,{category='all',query=''}={}){const q=query.trim().toLocaleLowerCase();return pois.filter(p=>(category==='all'||p.category===category)&&(!q||[p.name,p.code,...(p.tags||[])].join(' ').toLocaleLowerCase().includes(q)));}
export class POISystem{
 constructor({scene,camera,canvas,layer,pois,categories,onSelect,onHover}){
  Object.assign(this,{scene,camera,canvas,layer,pois,onSelect,onHover});this.items=[];this.selected=null;this.hovered=null;this.visibleIDs=new Set(pois.map(p=>p.id));this.labelsVisible=true;this.occlusion=true;this.lastCheck=-Infinity;this.raycaster=new THREE.Raycaster();this.proxies=[];
  const palette=Object.fromEntries(categories.map(c=>[c.id,c.color]));
  for(const p of pois){const color=palette[p.category],box=new THREE.Box3(new THREE.Vector3().fromArray(p.bounds[0]),new THREE.Vector3().fromArray(p.bounds[1])),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
   const geometry=new THREE.BoxGeometry(size.x,size.y,size.z),proxy=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({visible:false}));proxy.position.copy(center);proxy.userData.poi=p;scene.add(proxy);this.proxies.push(proxy);
   const group=new THREE.Group(),volume=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,transparent:true,opacity:.09,depthWrite:false})),outline=new THREE.LineSegments(new THREE.EdgesGeometry(geometry),new THREE.LineBasicMaterial({color,transparent:true,opacity:.85}));group.add(volume,outline);group.position.copy(center);group.visible=false;scene.add(group);
   const button=document.createElement('button');button.className='poi-marker';button.dataset.poi=p.id;button.style.setProperty('--poi-color',color);button.setAttribute('aria-label','查看'+p.name);button.setAttribute('aria-pressed','false');const pin=document.createElement('span');pin.className='pin';pin.textContent=p.code;const label=document.createElement('span');label.className='marker-name';label.textContent=p.name;button.append(pin,label);layer.append(button);
   button.onclick=()=>onSelect(p.id);button.onmouseenter=()=>onHover(p.id);button.onmouseleave=()=>onHover(null);button.onfocus=()=>onHover(p.id);button.onblur=()=>onHover(null);
   this.items.push({data:p,anchor:new THREE.Vector3().fromArray(p.position),button,group,volume,outline,occluded:false,screen:new THREE.Vector3()});
  }
  this.proxyByID=new Map(this.proxies.map(p=>[p.userData.poi.id,p]));scene.updateMatrixWorld(true);
  let pointer=null;canvas.addEventListener('pointerdown',e=>{pointer={x:e.clientX,y:e.clientY,id:e.pointerId,time:performance.now()};});canvas.addEventListener('pointercancel',()=>pointer=null);
  canvas.addEventListener('pointerup',e=>{if(pointer&&pointer.id===e.pointerId&&Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)<5&&performance.now()-pointer.time<500){const rect=canvas.getBoundingClientRect();this.raycaster.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);const hit=this.raycaster.intersectObjects(this.proxies,false)[0];if(hit&&this.visibleIDs.has(hit.object.userData.poi.id))onSelect(hit.object.userData.poi.id);}pointer=null;});
 }
 setFilter(ids){this.visibleIDs=new Set(ids);for(const x of this.items)x.button.hidden=!this.visibleIDs.has(x.data.id);}
 select(id){this.selected=id;this.lastCheck=-Infinity;this.sync();}
 hover(id){this.hovered=id;this.sync();}
 sync(){for(const x of this.items){const selected=x.data.id===this.selected,hover=x.data.id===this.hovered;x.button.classList.toggle('selected',selected);x.button.classList.toggle('hovered',hover);x.button.setAttribute('aria-pressed',String(selected));x.group.visible=selected||hover;x.volume.material.opacity=selected?.11:.055;x.outline.material.opacity=selected?.9:.45;}}
 update(now){
  this.camera.updateMatrixWorld();const check=now-this.lastCheck>180;if(check)this.lastCheck=now;const w=this.canvas.clientWidth,h=this.canvas.clientHeight,placed=[];
  // Selected labels have priority when projected labels overlap.
  const sorted=[...this.items].sort((a,b)=>Number(b.data.id===this.selected)-Number(a.data.id===this.selected)||this.camera.position.distanceToSquared(a.anchor)-this.camera.position.distanceToSquared(b.anchor));
  for(const x of sorted){const p=x.screen.copy(x.anchor).project(this.camera);let show=this.labelsVisible&&this.visibleIDs.has(x.data.id)&&p.z>=-1&&p.z<=1&&Math.abs(p.x)<1.05&&Math.abs(p.y)<1.05;
   if(show&&this.occlusion&&check){const direction=x.anchor.clone().sub(this.camera.position),distance=direction.length();this.raycaster.set(this.camera.position,direction.normalize());this.raycaster.far=distance-1;const hit=this.raycaster.intersectObjects(this.proxies,false).find(h=>h.object.userData.poi.id!==x.data.id&&h.object.userData.poi.category!=='landscape');x.occluded=Boolean(hit);this.raycaster.far=Infinity;}
   const sx=(p.x*.5+.5)*w,sy=(-p.y*.5+.5)*h,selected=x.data.id===this.selected;
   if(show&&this.occlusion&&x.occluded&&!selected)show=false;
   if(show&&!selected&&placed.some(q=>Math.abs(q.x-sx)<70&&Math.abs(q.y-sy)<42))show=false;
   x.button.hidden=!show;if(show){x.button.style.transform=`translate(${sx}px,${sy}px) translate(-50%,-100%)`;placed.push({x:sx,y:sy});}
  }
 }
}
