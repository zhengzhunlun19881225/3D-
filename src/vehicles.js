import * as THREE from 'three';
const triangleKey=(a,b,c)=>[a,b,c].sort((x,y)=>x-y).join(',');
function named(o,name){for(let p=o;p;p=p.parent)if(p.userData.name===name||p.name===THREE.PropertyBinding.sanitizeNodeName(name))return true;return false;}
export async function loadVehicleAssets(loader,assets){
 const parse=async key=>{let bytes;if(assets[key].startsWith('data:'))bytes=Uint8Array.from(atob(assets[key].split(',')[1]),c=>c.charCodeAt(0));else{const response=await fetch(assets[key]);if(!response.ok)throw new Error('车辆模型加载失败 '+response.status);bytes=new Uint8Array(await response.arrayBuffer());}return loader.parseAsync(bytes.buffer,'');};
 const models=await Promise.all(['vehicleSedan','vehicleSedanLod','vehicleSuv','vehicleSuvLod'].map(parse));return[[models[0],models[1]],[models[2],models[3]]];
}
export function replaceVehicles(root,models,layout){
 // Filter the current index, AFTER landscape paint replacement. Never restore old site indices.
 let removedTriangles=0;const removedCabins=[];
 for(const r of layout.removals){const keys=new Set(r.triangles.map(t=>triangleKey(...t)));root.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||Array.isArray(o.material)||o.material.name!==r.material||!named(o,r.node))return;const index=o.geometry.index,keep=[];for(let i=0;i<index.count;i+=3){const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);if(keys.has(triangleKey(a,b,c)))removedTriangles++;else keep.push(a,b,c);}o.geometry=o.geometry.clone();o.geometry.setIndex(keep);o.geometry.computeBoundingSphere();});}
 root.traverse(o=>{if(layout.removeCabins.some(name=>o.userData.name===name||o.name===THREE.PropertyBinding.sanitizeNodeName(name)))removedCabins.push(o);});removedCabins.forEach(o=>o.removeFromParent());
 if(removedTriangles!==layout.oldTriangles||removedCabins.length!==layout.removeCabins.length)throw new Error('车辆替换校验失败，旧车型数据不匹配');
 const group=new THREE.Group();group.name='Detailed_Campus_Vehicles';root.add(group);const reflective=[],fleets=[],palette={Pearl:0xd9dcd9,Graphite:0x222b35,Silver:0x8c99a2,Blue:0x1a3c61};let batches=0;
 for(let kind=0;kind<2;kind++){
  const placements=layout.placements.filter((p,i)=>(i%3===0?1:0)===kind),mats=new Map(),levels=[];
  for(let level=0;level<2;level++){
   const parts=[];models[kind][level].scene.updateMatrixWorld(true);models[kind][level].scene.traverse(o=>{if(!o.isMesh)return;const role=o.material.name.replace(/\.\d+$/,'');let m=mats.get(role);if(!m){m=o.material.clone();m.name=role;m.side=THREE.FrontSide;if(role==='Vehicle_Paint'){m=new THREE.MeshPhysicalMaterial({name:role,color:0xffffff,metalness:.62,roughness:.24,clearcoat:.82,clearcoatRoughness:.12,envMapIntensity:1.1});reflective.push(m);}if(role==='Vehicle_Glass'){m=new THREE.MeshPhysicalMaterial({name:role,color:0x243842,metalness:.55,roughness:.13,clearcoat:.9,clearcoatRoughness:.06,envMapIntensity:1.2,side:THREE.DoubleSide});reflective.push(m);}mats.set(role,m);}const geo=o.geometry.clone().applyMatrix4(o.matrixWorld),mesh=new THREE.InstancedMesh(geo,m,placements.length);mesh.name=`Vehicles_${kind?'SUV':'Sedan'}_${level?'Far':'Near'}_${role}`;mesh.castShadow=role!=='Vehicle_Glass';mesh.receiveShadow=true;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.count=0;group.add(mesh);parts.push(mesh);batches++;});levels.push(parts);
  }
  const matrices=placements.map(p=>new THREE.Matrix4().compose(new THREE.Vector3(p.position[0],-.205,p.position[2]),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),p.heading),new THREE.Vector3(1,1,1))),colors=placements.map(p=>new THREE.Color(Object.entries(palette).find(([key])=>p.color.includes(key))?.[1]??0x8c99a2));fleets.push({placements,levels,matrices,colors,detail:placements.map(()=>-1)});
 }
 function update(camera,quality='high'){
  let changed=false;root.updateWorldMatrix(true,false);const point=new THREE.Vector3();
  for(const fleet of fleets){let dirty=false;fleet.placements.forEach((p,i)=>{point.fromArray(p.position).applyMatrix4(root.matrixWorld);const distance=camera.position.distanceTo(point),prior=fleet.detail[i],limit=quality==='low'?35:prior===0?115:95,next=distance<limit?0:1;if(next!==prior){fleet.detail[i]=next;dirty=true;}});if(!dirty)continue;changed=true;
   for(let l=0;l<2;l++){const parts=fleet.levels[l];let count=0;fleet.detail.forEach((level,i)=>{if(level!==l)return;for(const part of parts){part.setMatrixAt(count,fleet.matrices[i]);if(part.material.name==='Vehicle_Paint')part.setColorAt(count,fleet.colors[i]);}count++;});for(const part of parts){part.count=count;part.visible=count>0;part.instanceMatrix.needsUpdate=true;if(part.instanceColor)part.instanceColor.needsUpdate=true;part.computeBoundingSphere();}}
  }return changed;
 }
 // Populate valid matrices and bounds before reflection probes capture the scene.
 update({position:new THREE.Vector3(136,300,400)});
 return{group,reflective,update,stats:{detailedVehicles:layout.placements.length,vehicleTypes:2,vehicleBatches:batches,removedVehicleTriangles:removedTriangles,removedVehicleCabins:removedCabins.length}};
}
