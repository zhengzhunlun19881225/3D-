import * as THREE from 'three';
const vertex=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const depthFunctions=`
uniform sampler2D tDepth;uniform mat4 uProjectionInverse;uniform float uFar;uniform vec2 uPixel;
uniform float uNear;
float viewDepth(float d){
#ifdef OFFICE
 return uNear*uFar/(uFar-d*(uFar-uNear));
#else
 return exp2(d*log2(uFar+1.))-1.;
#endif
}
vec3 viewPoint(vec2 uv){float d=viewDepth(texture2D(tDepth,uv).x);vec4 q=uProjectionInverse*vec4(uv*2.-1.,1.,1.);vec3 ray=q.xyz/q.w;return ray*(-d/ray.z);}
`;
export const CONTACT_AO_FRAGMENT=`varying vec2 vUv;${depthFunctions}
uniform float uProjectionY;uniform vec2 uAoPixel;
void main(){float raw=texture2D(tDepth,vUv).x;if(raw>=.999999){gl_FragColor=vec4(1.);return;}vec3 p=viewPoint(vUv);vec3 n=normalize(cross(dFdx(p),dFdy(p)));if(dot(n,-p)<0.)n=-n;
#ifdef OFFICE
float radius=.34;
#else
float radius=1.35;
#endif
float screenRadius=clamp(uProjectionY*.5*radius/max(-p.z,.1),uPixel.y*2.,uPixel.y*38.);float angle=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)*6.2831853;float occ=0.,weight=0.;
for(int i=0;i<8;i++){float a=angle+float(i)*.78539816;vec2 dir=vec2(cos(a)*uPixel.x/uPixel.y,sin(a));for(int j=1;j<=3;j++){vec2 uv=vUv+dir*screenRadius*(float(j)/3.);if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)continue;if(texture2D(tDepth,uv).x>=.999999)continue;vec3 delta=viewPoint(uv)-p;float dist=length(delta);float w=1.-smoothstep(radius*.13333,radius,dist);float horizon=max(dot(n,delta/max(dist,.0001))-.12,0.);occ+=horizon*w;weight+=1.;}}
float ao=1.-clamp(occ/max(weight,1.)*2.0,0.,.52);gl_FragColor=vec4(vec3(ao),1.);}`;
export const FINISH_FRAGMENT=`varying vec2 vUv;uniform sampler2D tColor;uniform sampler2D tAo;uniform vec2 uAoPixel;uniform float uAoEnabled;${depthFunctions}
// luminance(vec3) is supplied by Three.js's ShaderMaterial prefix.
void main(){vec3 rgb=texture2D(tColor,vUv).rgb;vec3 nw=texture2D(tColor,vUv+vec2(-1.,1.)*uPixel).rgb,ne=texture2D(tColor,vUv+uPixel).rgb,sw=texture2D(tColor,vUv-uPixel).rgb,se=texture2D(tColor,vUv+vec2(1.,-1.)*uPixel).rgb;
float lo=min(luminance(rgb),min(min(luminance(nw),luminance(ne)),min(luminance(sw),luminance(se)))),hi=max(luminance(rgb),max(max(luminance(nw),luminance(ne)),max(luminance(sw),luminance(se))));
vec2 dir=vec2(-((luminance(nw)+luminance(ne))-(luminance(sw)+luminance(se))),((luminance(nw)+luminance(sw))-(luminance(ne)+luminance(se))));float reduce=max((luminance(nw)+luminance(ne)+luminance(sw)+luminance(se))*.03125,.0078125);dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+reduce),vec2(-6.),vec2(6.))*uPixel;
vec3 aa=.5*(texture2D(tColor,vUv+dir*(-1./6.)).rgb+texture2D(tColor,vUv+dir*(1./6.)).rgb);float aaLuma=luminance(aa);if(aaLuma<lo||aaLuma>hi)aa=rgb;if(hi-lo>max(.04,hi*.10))rgb=mix(rgb,aa,.75);
float ao=1.;if(uAoEnabled>.5){float centerDepth=viewDepth(texture2D(tDepth,vUv).x),sum=0.,weights=0.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec2 uv=vUv+vec2(float(x),float(y))*uAoPixel;float dz=abs(viewDepth(texture2D(tDepth,uv).x)-centerDepth);float w=exp(-float(x*x+y*y)*.65)*exp(-dz/max(.10,centerDepth*.001));sum+=texture2D(tAo,uv).r*w;weights+=w;}ao=sum/max(weights,.0001);}
#ifdef OFFICE
rgb*=mix(1.,ao,.9);
#else
rgb*=mix(1.,ao,.65);
#endif
rgb*=vec3(1.008,1.,.988);float gray=luminance(rgb);rgb=mix(vec3(gray),rgb,.98);gl_FragColor=vec4(max(rgb,vec3(0.)),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#ifdef OFFICE
gl_FragColor.rgb=clamp((gl_FragColor.rgb-.42)*1.105+.42,0.,1.);
#endif
}`;
export function viewDepthFromLog(depth,far){return 2**(depth*Math.log2(far+1))-1;}
export function createRenderPipeline(renderer,{office=false}={}){
 const defines=office?{OFFICE:1}:{};
 const floatColor=renderer.extensions.has('EXT_color_buffer_float'),target=new THREE.WebGLRenderTarget(1,1,{type:floatColor?THREE.HalfFloatType:THREE.UnsignedByteType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});target.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);let samples=Math.min(4,renderer.capabilities.maxSamples||0);if(renderer.getContext){try{const gl=renderer.getContext(),colorSamples=Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,floatColor?gl.RGBA16F:gl.RGBA8,gl.SAMPLES)||[]),depthSamples=Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,gl.SAMPLES)||[]);samples=Math.max(0,...colorSamples.filter(n=>n<=samples&&depthSamples.includes(n)));}catch{samples=0;}}target.samples=samples;const aoTarget=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
 const camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1),scene=new THREE.Scene(),quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2));quad.frustumCulled=false;scene.add(quad);
 const shared={uNear:{value:.028},tDepth:{value:target.depthTexture},uProjectionInverse:{value:new THREE.Matrix4()},uFar:{value:2200},uPixel:{value:new THREE.Vector2(1,1)},uAoPixel:{value:new THREE.Vector2(1,1)}};
 const ao=new THREE.ShaderMaterial({defines,vertexShader:vertex,fragmentShader:CONTACT_AO_FRAGMENT,uniforms:{...shared,uProjectionY:{value:1}},depthTest:false,depthWrite:false,toneMapped:false});
 const finish=new THREE.ShaderMaterial({defines,vertexShader:vertex,fragmentShader:FINISH_FRAGMENT,uniforms:{...shared,tColor:{value:target.texture},tAo:{value:aoTarget.texture},uAoEnabled:{value:0}},depthTest:false,depthWrite:false,toneMapped:true});let width=0,height=0;
 return{stats:{hdr:floatColor,multisample:target.samples,contactShadowSamples:24},render(world,view,{quality='high',contact=true}={}){
  const sampleCount=quality==='low'?0:samples;if(target.samples!==sampleCount){target.samples=sampleCount;target.dispose();}const size=renderer.getDrawingBufferSize(new THREE.Vector2());if(size.x!==width||size.y!==height){width=size.x;height=size.y;target.setSize(width,height);aoTarget.setSize(Math.max(1,Math.ceil(width/2)),Math.max(1,Math.ceil(height/2)));shared.uPixel.value.set(1/width,1/height);shared.uAoPixel.value.set(1/aoTarget.width,1/aoTarget.height);}
  shared.uProjectionInverse.value.copy(view.projectionMatrixInverse);shared.uFar.value=view.far;shared.uNear.value=view.near;ao.uniforms.uProjectionY.value=view.projectionMatrix.elements[5];const previous=renderer.getRenderTarget(),reset=renderer.info.autoReset;renderer.info.autoReset=false;renderer.info.reset();
  try{renderer.setRenderTarget(target);renderer.render(world,view);const enabled=contact&&quality!=='low';if(enabled){quad.material=ao;renderer.setRenderTarget(aoTarget);renderer.render(scene,camera);}finish.uniforms.uAoEnabled.value=enabled?1:0;quad.material=finish;renderer.setRenderTarget(previous);renderer.render(scene,camera);}finally{renderer.setRenderTarget(previous);renderer.info.autoReset=reset;}
 },dispose(){target.dispose();target.depthTexture.dispose();aoTarget.dispose();ao.dispose();finish.dispose();quad.geometry.dispose();}};
}
export async function loadIndirectMaps(assets){const entries=assets.indirectLighting||[];return Promise.all(entries.map(async e=>{let texture;if(typeof createImageBitmap==='function'){const bitmap=await new THREE.ImageBitmapLoader().setOptions({imageOrientation:'none',premultiplyAlpha:'none',colorSpaceConversion:'none'}).loadAsync(e.uri);texture=new THREE.Texture(bitmap);texture.needsUpdate=true;}else texture=await new THREE.TextureLoader().loadAsync(e.uri);return{...e,texture};}));}
export function applyIndirectLighting(root,entries,weather){
 const enabled={value:1},materials=[],cache=new Map();let meshes=0;
 root.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||Array.isArray(o.material))return;const old=o.material;if(!old.isMeshStandardMaterial&&!old.isMeshPhysicalMaterial)return;let entry;for(let p=o;p&&!entry;p=p.parent)entry=entries.find(e=>p.userData.name===e.node||p.name===THREE.PropertyBinding.sanitizeNodeName(e.node));if(!entry)return;
 const channel=old.userData.landscapeSurface||old.name.startsWith('PBR_')?'uv1':'uv',uv=o.geometry.getAttribute(channel);if(!uv||/glass|glazing/i.test(old.name))return;
 // Add an attribute to a shallow geometry clone; base geometry and UVs remain unchanged.
 o.geometry=o.geometry.clone();o.geometry.setAttribute('indirectBakeUv',uv);const key=old.uuid+entry.node;let m=cache.get(key);if(!m){m=old.clone();const prior=old.onBeforeCompile,priorKey=old.customProgramCacheKey.bind(old);m.userData={...old.userData,indirectBake:true};entry.texture.flipY=false;entry.texture.colorSpace=THREE.NoColorSpace;entry.texture.minFilter=THREE.LinearMipmapLinearFilter;entry.texture.needsUpdate=true;
  m.onBeforeCompile=s=>{prior.call(old,s);s.uniforms.uIndirectEnabled=enabled;s.uniforms.uIndirectAtlas={value:entry.texture};s.uniforms.uIndirectWet=weather.wet;s.vertexShader='attribute vec2 indirectBakeUv;varying vec2 vIndirectBakeUv;\n'+s.vertexShader;s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvIndirectBakeUv=indirectBakeUv;');s.fragmentShader='uniform float uIndirectEnabled;uniform sampler2D uIndirectAtlas;uniform float uIndirectWet;varying vec2 vIndirectBakeUv;\n'+s.fragmentShader;s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_maps>',`#include <lights_fragment_maps>
#if defined(RE_IndirectDiffuse)
vec4 campusIndirect=texture2D(uIndirectAtlas,vIndirectBakeUv);float skyVisibility=mix(1.,mix(.28,1.,campusIndirect.a),uIndirectEnabled*.78);irradiance*=skyVisibility;iblIrradiance*=skyVisibility;vec3 bouncedIrradiance=(exp2(campusIndirect.rgb*3.169925)-1.)*3.14159265;irradiance+=bouncedIrradiance*uIndirectEnabled*.85*mix(1.,.32,uIndirectWet);
#endif`);};m.customProgramCacheKey=()=>priorKey()+'-cycles-indirect-1';cache.set(key,m);materials.push(m);}o.material=m;meshes++;
 });return{enabled,materials,stats:{indirectAtlases:entries.length,indirectMeshes:meshes,indirectMaterials:materials.length}};
}
export function createSpatialReflections(renderer,scene,root,skyEnvironment,probeFactory){
 const points=[[42,10,30],[158,12,25],[265,10,50],[126.05,4,93.3]],groups=points.map(()=>[]),cache=new Map();root.updateMatrixWorld(true);
 root.traverse(o=>{if(!o.isMesh||Array.isArray(o.material))return;const old=o.material;if(!old.isMeshStandardMaterial&&!old.isMeshPhysicalMaterial)return;const glass=/glass|glazing/i.test(old.name),wet=/asphalt|stone|plaza/i.test(old.name);if(!glass&&!wet&&old.metalness<.3)return;let isEntrance=false;for(let p=o;p;p=p.parent)if(p.userData.qualityEntrance)isEntrance=true;const center=new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()),region=isEntrance?3:center.x<95?0:center.x>220?2:1,key=old.uuid+':'+region;let m=cache.get(key);if(!m){m=old.clone();m.onBeforeCompile=old.onBeforeCompile;m.customProgramCacheKey=old.customProgramCacheKey.bind(old);m.userData={...old.userData,reflectionRegion:region};cache.set(key,m);groups[region].push(m);}o.material=m;
 });
 const captures=groups.map((m,i)=>m.length?probeFactory(renderer,scene,m,skyEnvironment,points[i]):null);return{refresh(){const captured=[];for(let i=0;i<captures.length;i++){for(const group of groups)for(const m of group)m.envMap=skyEnvironment;captures[i]?.();for(const m of groups[i])captured.push([m,m.envMap]);}for(const [m,texture]of captured)m.envMap=texture;},stats:{reflectionRegions:groups.filter(g=>g.length).length,localReflectionMaterials:cache.size}};
}
