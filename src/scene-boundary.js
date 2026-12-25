import * as THREE from 'three';

// A world-space boundary also works in reflection captures and after instancing.
// Keep the original geometry, UVs, material details and baked lighting intact.
export function applyCircularBoundary(root,{center=[136,44],radius=320}={}){
 const circle={value:new THREE.Vector3(center[0],center[1],radius)},patched=new Set(),shadows=new Map();
 function patch(material){
  if(patched.has(material))return;
  const prior=material.onBeforeCompile,priorKey=material.customProgramCacheKey.bind(material),key=priorKey();
  material.onBeforeCompile=function(shader,renderer){
   prior.call(this,shader,renderer);
   shader.uniforms.uCampusBoundary=circle;
   shader.vertexShader='varying vec2 vCampusBoundaryXZ;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
vec4 campusBoundaryPosition=vec4(transformed,1.);
#ifdef USE_BATCHING
campusBoundaryPosition=batchingMatrix*campusBoundaryPosition;
#endif
#ifdef USE_INSTANCING
campusBoundaryPosition=instanceMatrix*campusBoundaryPosition;
#endif
vCampusBoundaryXZ=(modelMatrix*campusBoundaryPosition).xz;`);
   shader.fragmentShader='uniform vec3 uCampusBoundary;varying vec2 vCampusBoundaryXZ;\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
vec2 campusBoundaryDelta=vCampusBoundaryXZ-uCampusBoundary.xy;
if(dot(campusBoundaryDelta,campusBoundaryDelta)>uCampusBoundary.z*uCampusBoundary.z)discard;`);
  };
  material.customProgramCacheKey=()=>key+'-circular-boundary-1';
  material.needsUpdate=true;patched.add(material);
 }
 root.updateMatrixWorld(true);let meshes=0;
 root.traverse(o=>{
  if(!o.isMesh)return;
  const box=new THREE.Box3().setFromObject(o);
  // Fully enclosed buildings and planting need no shader changes.
  if(box.isEmpty()||[box.min.x,box.max.x].every(x=>[box.min.z,box.max.z]
   .every(z=>Math.hypot(x-center[0],z-center[1])<=radius)))return;
  const materials=Array.isArray(o.material)?o.material:[o.material];materials.forEach(patch);meshes++;
  if(o.castShadow){
   const key=materials.map(m=>m.uuid).join(':');
   if(!shadows.has(key))shadows.set(key,{
    depth:new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}),
    distance:new THREE.MeshDistanceMaterial()
   });
   const pair=shadows.get(key);
   o.customDepthMaterial=o.customDepthMaterial||pair.depth;
   o.customDistanceMaterial=o.customDistanceMaterial||pair.distance;
   patch(o.customDepthMaterial);patch(o.customDistanceMaterial);
  }
 });
 // Close the exposed edge of the existing 0.9 m ground slab.
 const rim=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,.9,192,1,true),
  new THREE.MeshStandardMaterial({name:'Circular_Terrain_Edge',color:0x566044,roughness:1}));
 rim.name='Circular_Terrain_Edge';rim.position.set(center[0],-.85,center[1]);rim.receiveShadow=true;root.add(rim);
 return{stats:{sceneBoundary:'circle',boundaryCenter:center,boundaryRadius:radius,boundaryMeshes:meshes},rim};
}
