import * as THREE from 'three';
import {mergeGeometries} from 'BufferGeometryUtils';

// Original procedural furniture, in metres. Layout is illustrative, not a fit-out plan.
function prototypes(){
 const parts={wood:[],metal:[],fabric:[],screen:[],keyboard:[],cabinet:[]};
 function box(kind,x,y,z,w,h,d,angle=0){const g=new THREE.BoxGeometry(w,h,d);g.rotateY(angle);g.translate(x,y,z);parts[kind].push(g);}
 box('wood',0,.75,0,1.6,.07,.8);
 for(const x of [-.68,.68])for(const z of [-.28,.28])box('metal',x,.36,z,.045,.72,.045);
 box('metal',0,.57,-.28,1.4,.055,.035);
 box('metal',0,.82,-.19,.28,.035,.2);box('metal',0,.94,-.24,.04,.24,.04);
 box('metal',0,1.12,-.24,.58,.36,.055);box('screen',0,1.12,-.207,.52,.29,.012);
 box('keyboard',0,.801,.15,.45,.025,.15);box('keyboard',.4,.802,.16,.07,.035,.11);
 box('metal',.58,.3,-.08,.21,.53,.4);
 // Padded swivel chair, arm rests, five-spoke base and casters.
 box('fabric',0,.47,.99,.53,.11,.51);box('fabric',0,.79,1.22,.52,.55,.075);
 box('metal',0,.24,.99,.065,.4,.065);
 for(const x of [-.31,.31]){box('metal',x,.61,1.06,.03,.27,.04);box('fabric',x,.75,.99,.08,.045,.32);}
 for(let i=0;i<5;i++){const a=i*Math.PI*2/5,x=Math.cos(a),z=Math.sin(a);box('metal',x*.16,.08,.99+z*.16,.36,.045,.045,-a);box('keyboard',x*.31,.045,.99+z*.31,.09,.085,.08);}
 box('cabinet',0,.6,0,1.15,1.2,.43);box('cabinet',0,1.22,0,1.18,.04,.46);
 for(const x of [-.28,.28])box('cabinet',x,.65,.225,.12,.025,.025);
 const colors={wood:0xbfa17a,metal:0x424b50,fabric:0x386f75,screen:0x78bdd0,keyboard:0x242a2e,cabinet:0xd7ded8};
 const result={};for(const [key,geometries]of Object.entries(parts)){result[key]={geometry:mergeGeometries(geometries),material:new THREE.MeshStandardMaterial({name:'Office_'+key,color:colors[key],roughness:key==='screen'?.3:.72,metalness:key==='metal'?.3:0,emissive:key==='screen'?0x15313a:0,emissiveIntensity:.22})};geometries.forEach(g=>g.dispose());}return result;
}
export function furnishFloors(root){
 root.updateMatrixWorld(true);const proto=prototypes(),ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0),floors=[];
 root.traverse(o=>{if(o.userData.category==='floor'&&o.userData.floorId!=='RF')floors.push(o);});
 const report=[];
 for(const floor of floors){
  const structure=[];floor.traverse(o=>{if(o.isMesh&&/structure|cores/i.test(o.userData.category||o.name))structure.push(o);});
  const bounds=new THREE.Box3();structure.forEach(o=>bounds.union(new THREE.Box3().setFromObject(o)));if(bounds.isEmpty())continue;
  const localBounds=bounds.clone().applyMatrix4(new THREE.Matrix4().copy(floor.matrixWorld).invert());
  const low=localBounds.min,high=localBounds.max,positions=[],cabinets=[],height=floor.userData.heightM||4;
  function supported(x,z){const start=floor.localToWorld(new THREE.Vector3(x,height+.5,z));ray.set(start,down);const hit=ray.intersectObjects(structure,false)[0];if(!hit)return false;const p=floor.worldToLocal(hit.point.clone());return p.y>=-.1&&p.y<.45;}
  const center=(low.x+high.x)/2;
  // Leave a continuous central aisle and margins around walls. Test the complete desk/chair footprint against slabs and cores.
  for(let z=low.z+2;z<=high.z-2&&positions.length<96;z+=4.5){for(let x=low.x+2;x<=high.x-2&&positions.length<96;x+=3.4){
   if(high.x-low.x>14&&Math.abs(x-center)<2)continue;
   if(![[0,0],[-1,-.7],[1,-.7],[-1,1.6],[1,1.6]].every(([dx,dz])=>supported(x+dx,z+dz)))continue;
   positions.push(new THREE.Vector3(x,.025,z));
  }}
  // Compact security/service floors still receive a workstation if space permits.
  if(!positions.length){for(let z=low.z+1;z<high.z-1.2&&!positions.length;z+=1){for(let x=low.x+1;x<high.x-1&&!positions.length;x+=1)if([[0,0],[-.9,-.5],[.9,1.5]].every(([dx,dz])=>supported(x+dx,z+dz)))positions.push(new THREE.Vector3(x,.025,z));}}
  for(let i=0;i<positions.length;i+=12){const p=positions[i].clone().add(new THREE.Vector3(0,0,-1.25));if(supported(p.x-.6,p.z)&&supported(p.x+.6,p.z))cabinets.push(p);}
  const group=new THREE.Group();group.name='Office_Furniture_'+floor.userData.floorId;group.userData.officeFurniture=true;
  for(const [key,{geometry,material}]of Object.entries(proto)){
   const items=key==='cabinet'?cabinets:positions;if(!items.length)continue;
   const mesh=new THREE.InstancedMesh(geometry,material,items.length);mesh.name='Office_'+key;const matrix=new THREE.Matrix4();items.forEach((p,i)=>mesh.setMatrixAt(i,matrix.makeTranslation(p.x,p.y,p.z)));mesh.castShadow=true;mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh);
  }
  floor.add(group);floor.userData.officeWorkstations=positions.length;
  report.push({building:floor.userData.buildingId,floor:floor.userData.floorId,workstations:positions.length,cabinets:cabinets.length});
 }
 return {floors:report.length,workstations:report.reduce((n,f)=>n+f.workstations,0),layout:report};
}
