import * as THREE from 'three';

// Snow follows existing surfaces; no second coplanar mesh and no changes to source UVs.
export function installSnowCover(root,coverage,illumination){
 const patched=new Set(),names=[];root.updateMatrixWorld(true);
 root.traverse(object=>{
  if(!object.isMesh)return;
  const materials=Array.isArray(object.material)?object.material:[object.material];
  const box=new THREE.Box3().setFromObject(object);
  for(const material of materials){
   const ground=material.userData.landscapeSurface||material.userData.qualityBakedPlaza||/grass|lawn|asphalt|stone|plaza|road.*paint|paving|ground|terrain/i.test(material.name+' '+object.name);
   if(!ground||box.max.y>5||patched.has(material)||(!material.isMeshStandardMaterial&&!material.isMeshBasicMaterial))continue;
   patched.add(material);names.push(object.name);
   const prior=material.onBeforeCompile,key=material.customProgramCacheKey();
   material.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer);
    shader.uniforms.uSnowCover=coverage;shader.uniforms.uSnowLight=illumination;
    shader.vertexShader='varying vec3 vSnowWorld;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
vec4 snowWorld=vec4(transformed,1.);
#ifdef USE_INSTANCING
snowWorld=instanceMatrix*snowWorld;
#endif
vSnowWorld=(modelMatrix*snowWorld).xyz;`);
    shader.fragmentShader=`uniform float uSnowCover;uniform float uSnowLight;varying vec3 vSnowWorld;
float snowHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float snowNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(snowHash(i),snowHash(i+vec2(1,0)),f.x),mix(snowHash(i+vec2(0,1)),snowHash(i+vec2(1,1)),f.x),f.y);}
`+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
float snowPatch=.65*snowNoise(vSnowWorld.xz*.38)+.35*snowNoise(vSnowWorld.xz*1.9);
vec3 snowSurfaceNormal=normalize(cross(dFdx(vSnowWorld),dFdy(vSnowWorld)));
float snowFacing=smoothstep(.35,.85,abs(snowSurfaceNormal.y));
float snowAmount=smoothstep(snowPatch*.72,snowPatch*.72+.25,uSnowCover)*snowFacing;
float snowShade=clamp(.6*uSnowLight+dot(outgoingLight,vec3(.2126,.7152,.0722))*.45,.6*uSnowLight,1.15*uSnowLight);
float snowGrain=mix(snowNoise(vSnowWorld.xz*12.),.5,smoothstep(.3,1.,max(length(dFdx(vSnowWorld)),length(dFdy(vSnowWorld)))*12.));
vec3 snowColor=vec3(.91,.96,1.)*(.96+.04*snowGrain)*snowShade;
outgoingLight=mix(outgoingLight,snowColor,snowAmount);
#include <opaque_fragment>`);
   };
   material.customProgramCacheKey=()=>key+'-snow-ground-1';material.needsUpdate=true;
  }
 });
 return {materials:patched.size,surfaces:names};
}
