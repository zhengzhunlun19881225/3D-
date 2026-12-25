import * as THREE from 'three';
const randomSeed=seed=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
export function crownGeometry(count,variant=0){
 const p=[],uv=[],ix=[],colors=[],normals=[],rand=randomSeed(731+variant*193),w0=1.2*Math.sqrt(512/count);
 const lobes=[[0,7.25,0],[1.8,6.6,.5],[-1.6,6.7,.6],[.1,6.5,-1.7],[.2,8.1,.3]];
 for(let i=0;i<count;i++){
  const l=lobes[i%lobes.length],a=i*2.39996+variant*.7,r=Math.sqrt(rand())*1.9,y=l[1]+(rand()-.5)*2.15;
  const c=new THREE.Vector3(l[0]+Math.cos(a)*r,y,l[2]+Math.sin(a)*r),angle=rand()*Math.PI*2,tilt=i%4===0?1.1:rand()*.85;
  const right=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle)),up=new THREE.Vector3(-Math.sin(angle)*Math.sin(tilt),Math.cos(tilt),Math.cos(angle)*Math.sin(tilt));
  const w=w0*(.85+rand()*.35),h=w*(.9+rand()*.2),q=(i+variant)%4,u=(q%2)*.5,v=Math.floor(q/2)*.5;
  const tint=.61+THREE.MathUtils.clamp((y-5.1)/4,0,1)*.39,nn=new THREE.Vector3(c.x*.6,(y-5.6)*.75,c.z*.6).normalize();
  for(const [x,z]of [[-1,-1],[1,-1],[1,1],[-1,1]]){const pt=c.clone().addScaledVector(right,x*w*.5).addScaledVector(up,z*h*.5);p.push(...pt);normals.push(...nn);colors.push(tint*(.9+rand()*.1),tint,tint*.82);}
  uv.push(u+.006,v+.006,u+.494,v+.006,u+.494,v+.494,u+.006,v+.494);const b=i*4;ix.push(b,b+1,b+2,b,b+2,b+3);
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(ix);g.computeBoundingSphere();return g;
}
export function branchGeometry(level=0){
 const pos=[],nor=[],uv=[],ix=[];
 const segment=(a,b,r0,r1,sides)=>{a=new THREE.Vector3(...a);b=new THREE.Vector3(...b);const d=b.clone().sub(a),g=new THREE.CylinderGeometry(r1,r0,d.length(),sides,1,true),q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize());g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(.5),q,new THREE.Vector3(1,1,1)));const off=pos.length/3;pos.push(...g.attributes.position.array);nor.push(...g.attributes.normal.array);uv.push(...g.attributes.uv.array);for(const i of g.index.array)ix.push(i+off);g.dispose();};
 segment([0,0,0],[.06,5.2,.04],.25,.10,level===2?5:8);
 if(level<2)for(let j=0;j<7;j++){const a=j*2.39996,tip=[Math.cos(a)*2.2,6.5+(j%3)*.45,Math.sin(a)*2.2];segment([.03,3.2+j*.19,.02],tip,.10,.022,5);if(level===0)segment(tip,[tip[0]*1.2,tip[1]+1,tip[2]*1.2],.024,.005,4);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeBoundingSphere();return g;
}
export function buildForest(root,texture,normal,layout=null,barkMaps={}){
 root.updateMatrixWorld(true);const bins=new Map(),remove=new Set();let originalTriangles=0;const entries=[];
 root.traverse(o=>{if(!o.isMesh)return;let p=o,tree;while(p&&p!==root){if(p.name.startsWith('Tree_'))tree=p;p=p.parent;}if(!tree)return;remove.add(tree);originalTriangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;if(!layout)entries.push({matrix:o.matrixWorld.toArray(),zone:'context',variant:0});});
 for(const o of remove)o.removeFromParent();
 for(const e of layout?.trees||entries){let m;if(e.matrix)m=new THREE.Matrix4().fromArray(e.matrix);else m=new THREE.Matrix4().compose(new THREE.Vector3(...e.position),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),e.yaw),new THREE.Vector3(...e.scale));const v=new THREE.Vector3().setFromMatrixPosition(m),key=[Math.floor(v.x/90),Math.floor(v.z/90)].join(':');if(!bins.has(key))bins.set(key,{matrices:[],center:new THREE.Vector3(),variant:e.variant||0});const b=bins.get(key);b.matrices.push(m);b.center.add(v);}
 texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;
 const mat=new THREE.MeshStandardMaterial({map:texture,normalMap:normal,normalScale:new THREE.Vector2(.16,.16),vertexColors:true,roughness:.89,side:THREE.DoubleSide,alphaTest:.36,alphaToCoverage:true,envMapIntensity:.48});
 mat.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>','outgoingLight+=diffuseColor.rgb*.13+diffuseColor.rgb*.12*pow(max(dot(normalize(vViewPosition),normalize(vec3(.8,-1.,.2))),0.),3.);\n#include <opaque_fragment>');};mat.customProgramCacheKey=()=> 'landscape-leaf-bent-normal-1';
 if(barkMaps.color){barkMaps.color.colorSpace=THREE.SRGBColorSpace;barkMaps.color.wrapS=barkMaps.color.wrapT=THREE.RepeatWrapping;barkMaps.color.repeat.set(1,3);}
 if(barkMaps.normal){barkMaps.normal.wrapS=barkMaps.normal.wrapT=THREE.RepeatWrapping;barkMaps.normal.repeat.set(1,3);}
 const bark=new THREE.MeshStandardMaterial({map:barkMaps.color||null,normalMap:barkMaps.normal||null,normalScale:new THREE.Vector2(.45,.45),color:barkMaps.color?0xb1a99c:0x615442,roughness:.94});
 const counts=[512,256,80],geometries=[0,1,2].map(v=>counts.map(c=>crownGeometry(c,v))),branches=[0,1,2].map(branchGeometry),groups=[];
 for(const b of bins.values()){
  const mesh=new THREE.InstancedMesh(geometries[b.variant][1],mat,b.matrices.length),stem=new THREE.InstancedMesh(branches[1],bark,b.matrices.length);
  b.matrices.forEach((m,i)=>{mesh.setMatrixAt(i,m);stem.setMatrixAt(i,m);mesh.setColorAt(i,new THREE.Color().setRGB(.78+(i%5)*.035,.84+(i%4)*.025,.67+(i%7)*.025));});
  for(const o of [mesh,stem]){o.instanceMatrix.needsUpdate=true;o.computeBoundingSphere();o.matrixAutoUpdate=false;o.castShadow=true;o.receiveShadow=true;root.add(o);}
  mesh.name='Forest_Cards';stem.name='Forest_Trunks';groups.push({mesh,stem,variant:b.variant,center:b.center.multiplyScalar(1/b.matrices.length),current:1});
 }
 const total=layout?.trees.length||entries.length,stats={trees:total,batches:groups.length*2,originalTriangles,midTriangles:total*512,lowTriangles:total*160,newTreeZones:layout?.newTreeZones||{}};
 return {groups,stats,update(camera,target,quality){let changed=false;const viewDistance=485/Math.max(camera.zoom,.01);for(const g of groups){const distance=Math.hypot(g.center.x-target.x,g.center.z-target.z),level=quality==='low'||distance>270?2:viewDistance<265&&distance<155?0:1;if(level!==g.current){g.current=level;g.mesh.geometry=geometries[g.variant][level];g.stem.geometry=branches[level];g.mesh.computeBoundingSphere();g.stem.computeBoundingSphere();changed=true;}}return changed;}};
}
