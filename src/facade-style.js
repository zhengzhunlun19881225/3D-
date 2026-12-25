import * as THREE from 'three';
// Linear RGB, roughness and metalness match the approved editable B1 materials.
export const B1_PALETTE={ivory:{color:[.71,.73,.72],roughness:.62,metalness:0},panel:{color:[.19,.18,.19],roughness:.46,metalness:.15},graphite:{color:[.032,.038,.043],roughness:.29,metalness:.7},concrete:{color:[.46,.47,.45],roughness:.83,metalness:0},roof:{color:[.59,.60,.57],roughness:.82,metalness:0}};
export const B1_JOINT={panelWidth:1.6,width:.012,depth:.004};
const noise=`
float facadeHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float facadeNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(facadeHash(i),facadeHash(i+vec3(1,0,0)),f.x),mix(facadeHash(i+vec3(0,1,0)),facadeHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(facadeHash(i+vec3(0,0,1)),facadeHash(i+vec3(1,0,1)),f.x),mix(facadeHash(i+vec3(0,1,1)),facadeHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 facadeBump(vec3 p,vec3 n,float h){vec3 q0=dFdx(p),q1=dFdy(p),r1=cross(q1,n),r2=cross(n,q0);float det=dot(q0,r1);vec3 grad=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(max(abs(det),1e-10)*n-grad);}
`;
export function makeFacadeMaterial(old,weather){
 const role=old.userData.facadeRole,p=B1_PALETTE[role];if(!p)return old;
 const m=new THREE.MeshPhysicalMaterial({name:old.name,color:new THREE.Color(...p.color),roughness:p.roughness,metalness:p.metalness,envMapIntensity:role==='graphite'?.85:role==='panel'?.55:.35});m.userData={...old.userData,detailVersion:2};
 m.onBeforeCompile=s=>{
  s.uniforms.uWet=weather.wet;
  s.vertexShader='varying vec3 vFacadeWorld;varying vec3 vFacadeLocal;varying vec3 vFacadeWorldNormal;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFacadeLocal=position;vFacadeWorld=(modelMatrix*vec4(transformed,1.)).xyz;vFacadeWorldNormal=normalize(mat3(modelMatrix)*normal);');
  s.fragmentShader='uniform float uWet;varying vec3 vFacadeWorld;varying vec3 vFacadeLocal;varying vec3 vFacadeWorldNormal;\n'+noise+s.fragmentShader;
  const grain=role==='ivory'?65:role==='panel'?42:role==='concrete'?24:30;
  s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
float grainFootprint=max(length(dFdx(vFacadeLocal)),length(dFdy(vFacadeLocal)))*${grain}.;float grainVisibility=1.-smoothstep(.35,1.,grainFootprint);float facadeGrain=mix(.5,facadeNoise(vFacadeLocal*${grain}.),grainVisibility);float facadeHeight=(facadeGrain-.5)*${role==='graphite'?'0.':'.00144'};float facadeJoint=0.;
${role==='ivory'?`float panelCoord=mix(vFacadeWorld.z,vFacadeWorld.x,step(abs(vFacadeWorldNormal.x),abs(vFacadeWorldNormal.z)));float panelEdge=abs(mod(panelCoord+.8,1.6)-.8);float panelAA=max(fwidth(panelCoord),.0001);facadeJoint=(1.-smoothstep(.006-panelAA,.006+panelAA,panelEdge))*(1.-smoothstep(.2,.4,abs(vFacadeWorldNormal.y)));facadeHeight-=facadeJoint*.004;`:''}
diffuseColor.rgb*=mix(.985,1.015,facadeGrain)*mix(1.,.58,facadeJoint)*mix(1.,.96,uWet);`);
  s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=facadeBump(-vViewPosition,normal,facadeHeight);');
  s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+(facadeGrain-.5)*.035,.08,1.);');
 };m.customProgramCacheKey=()=>`b1-detail-physical-${role}-2`;return m;
}
export function makeCampusGlass(old,weather){
 const m=new THREE.MeshPhysicalMaterial({name:old.name,color:new THREE.Color(.77,.76,.70),roughness:.12,metalness:0,ior:1.46,envMapIntensity:.85});m.userData={...old.userData,glassStudy:'reflection-and-parallax-interior',realInterior:false};
 m.onBeforeCompile=s=>{
  s.uniforms.uWet=weather.wet;s.uniforms.uGlassF0={value:((m.ior-1)/(m.ior+1))**2};
  s.vertexShader='attribute vec2 _window_size;attribute float _window_seed;varying vec2 vRoomUv;varying vec2 vRoomSize;varying float vRoomSeed;varying vec3 vGlassWorld;varying vec3 vGlassWorldNormal;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vec4 campusGlassPosition=vec4(transformed,1.);vec3 campusGlassNormal=normal;
#ifdef USE_INSTANCING
campusGlassPosition=instanceMatrix*campusGlassPosition;campusGlassNormal=mat3(instanceMatrix)*campusGlassNormal;
#endif
vGlassWorld=(modelMatrix*campusGlassPosition).xyz;vGlassWorldNormal=normalize(mat3(modelMatrix)*campusGlassNormal);vRoomUv=uv;vRoomSize=max(_window_size,vec2(.7,1.));vRoomSeed=_window_seed;`);
  s.fragmentShader='uniform float uWet;uniform float uGlassF0;varying vec2 vRoomUv;varying vec2 vRoomSize;varying float vRoomSeed;varying vec3 vGlassWorld;varying vec3 vGlassWorldNormal;\n'+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
vec3 windowView=normalize(cameraPosition-vGlassWorld);vec3 windowN=normalize(vGlassWorldNormal);vec3 roomTangent=normalize(vec3(windowN.z,0.,-windowN.x)+vec3(.00001,0.,0.));
vec2 roomSize=clamp(vRoomSize,vec2(.7,1.),vec2(6.,9.));vec3 roomHalf=vec3(roomSize*.5,.9);vec3 roomOrigin=vec3((clamp(vRoomUv,vec2(.001),vec2(.999))-.5)*roomSize,.899);
vec3 roomRay=normalize(vec3(-dot(windowView,roomTangent),-windowView.y,-max(abs(dot(windowView,windowN)),.08)));vec3 raySafe=mix(vec3(.00001),roomRay,step(vec3(.00001),abs(roomRay)));vec3 distances=(sign(raySafe)*roomHalf-roomOrigin)/raySafe;float roomT=min(distances.x,min(distances.y,distances.z));vec3 hit=roomOrigin+roomRay*max(roomT,0.);
float roomWarm=step(.56,fract(vRoomSeed+floor(vGlassWorld.y/5.6)*.381966));vec3 roomColor=mix(vec3(.10,.115,.11),vec3(.25,.19,.12),roomWarm);vec2 backUv=hit.xy/roomSize+.5;
float backFace=step(distances.z,min(distances.x,distances.y)+.001);float ceilingFace=(1.-backFace)*step(distances.y,distances.x)*step(0.,hit.y);float floorFace=(1.-backFace)*step(distances.y,distances.x)*(1.-step(0.,hit.y));roomColor*=mix(1.,.66,floorFace);roomColor+=ceilingFace*vec3(.04,.037,.028);
float desk=step(.19,backUv.x)*step(backUv.x,.8)*step(.21,backUv.y)*step(backUv.y,.27)*backFace;float monitor=step(.43,backUv.x)*step(backUv.x,.64)*step(.28,backUv.y)*step(backUv.y,.39)*backFace;roomColor=mix(roomColor,vec3(.09,.055,.027),desk);roomColor=mix(roomColor,vec3(.025,.035,.04),monitor);
float lamp=exp(-length((backUv-vec2(.5,.84))*vec2(16.,35.)))*backFace;roomColor+=lamp*mix(vec3(.22,.24,.21),vec3(.65,.39,.13),roomWarm);
float campusF=uGlassF0+(1.-uGlassF0)*pow(1.-max(dot(normal,normalize(vViewPosition)),0.),5.);vec3 glassReflection=vec3(0.);
#ifdef USE_ENVMAP
glassReflection=getIBLRadiance(normalize(vViewPosition),normal,.12);
#endif
outgoingLight=roomColor*vec3(.77,.76,.70)*(1.-campusF)*mix(1.,.88,uWet)+glassReflection*campusF+reflectedLight.directSpecular;
#include <opaque_fragment>`);
 };m.customProgramCacheKey=()=> 'campus-fresnel-parallax-4';return m;
}
