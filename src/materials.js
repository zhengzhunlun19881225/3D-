import * as THREE from 'three';
import {makeFacadeMaterial,makeCampusGlass} from 'facade-style';
import {enhanceGroundMaterial} from 'landscape';
export async function upgradeMaterials(gltf,renderer,weather,groundMaps={}){
 gltf.scene.updateMatrixWorld(true);
 const cache=new Map(),reflective=[],surfaces=[];const aniso=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 // Resolve the baked atlas before traversal: it supplies only fixed shadow modulation.
 const baked=new Map();
 for(const m of gltf.parser.json.materials||[])if(m.extras?.surfaceType)baked.set(m.name,await gltf.parser.getDependency('texture',m.extras.bakedLightTexture));
 gltf.scene.traverse(o=>{if(!o.isMesh)return;o.castShadow=false;o.receiveShadow=false;o.matrixAutoUpdate=false;
  if(o.geometry.attributes.uv1)o.geometry.setAttribute('campusBakeUv',o.geometry.attributes.uv1);
  const convert=old=>{
   if(old.userData.facadeRole){o.castShadow=true;o.receiveShadow=true;}if(cache.has(old.uuid)){const cached=cache.get(old.uuid);if(cached.userData.landscapeSurface)o.receiveShadow=true;return cached;}let m=old;
   const meta=old.userData;
   if(meta.surfaceType){
    const type=meta.surfaceType;m=new THREE.MeshPhysicalMaterial({name:old.name,map:old.map,normalMap:old.normalMap,normalScale:new THREE.Vector2(type==='asphalt'?.32:.5,type==='asphalt'?.32:.5),roughnessMap:old.roughnessMap,metalness:0,roughness:1,clearcoat:type==='grass'?0:1,clearcoatRoughness:.08,envMapIntensity:type==='grass'?.3:.8});if(type==='stone')m.color.setRGB(.95,.935,.91);if(type==='grass')m.color.setRGB(.90,.96,.81);
    o.geometry.setAttribute('campusBakeUv',o.geometry.attributes.uv1);
    const shadow=baked.get(old.name),baseline=meta.bakedLightBaseline;
    m.onBeforeCompile=s=>{
     s.uniforms.uDaylight=weather.illumination;s.uniforms.uWet=weather.wet;s.uniforms.uBake={value:shadow};s.uniforms.uBaseline={value:baseline};
     s.vertexShader='attribute vec2 campusBakeUv; varying vec2 vCampusBake; varying vec3 vCampusWorld;\n'+s.vertexShader;
     s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCampusBake=campusBakeUv;vCampusWorld=(modelMatrix*vec4(position,1.)).xyz;');
     s.fragmentShader='uniform float uDaylight;uniform float uWet;uniform sampler2D uBake;uniform float uBaseline;varying vec2 vCampusBake;varying vec3 vCampusWorld;\n'+s.fragmentShader;
     s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>\nfloat campusWet=uWet*mix(.72,1.,smoothstep(.3,.68,sin(vCampusWorld.x*.14)*sin(vCampusWorld.z*.21)*.24+.5));\ndiffuseColor.rgb*=mix(1.,${type==='grass'?'.88':type==='stone'?'.72':'.52'},campusWet);`);
     s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,${type==='grass'?'.52':type==='stone'?'.14':'.075'},campusWet);`);
     s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_begin>','#ifdef USE_CLEARCOAT\nmaterial.clearcoat*=campusWet;\n#endif\n#include <lights_fragment_begin>');
     s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',(type==='grass'?'':`#ifdef USE_ENVMAP\nfloat campusGrazing=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),4.);outgoingLight+=getIBLRadiance(normalize(vViewPosition),normal,.07)*campusWet*(.06+.32*campusGrazing);\n#endif\n`)+'vec3 campusBaked=texture2D(uBake,vCampusBake).rgb;float campusShade=clamp(dot(campusBaked,vec3(.2126,.7152,.0722))/max(uBaseline,.001),.25,1.);\noutgoingLight*=mix(campusShade,mix(campusShade,1.,.54),uWet);\n#include <opaque_fragment>');
    };m.customProgramCacheKey=()=>`campus-pbr-5-${type}`;surfaces.push(m);reflective.push(m);
    const surfaceBox=new THREE.Box3().setFromObject(o);if(surfaceBox.max.y<1){if(type==='asphalt'&&groundMaps.asphalt){const maps=groundMaps.asphalt;m.map=maps.color;m.normalMap=maps.normal;m.roughnessMap=maps.orm;m.normalScale.set(.55,.55);m.map.colorSpace=THREE.SRGBColorSpace;for(const t of [m.map,m.normalMap,m.roughnessMap]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.flipY=false;t.needsUpdate=true;}}enhanceGroundMaterial(m,type,o);}
   }else if(meta.wallStyle==='B1'&&meta.facadeRole){
    m=makeFacadeMaterial(old,weather);o.castShadow=true;o.receiveShadow=true;reflective.push(m);
   }else if(old.isMeshBasicMaterial&&/HQ_Baked_Sample_Plaza/.test(old.name)){
    m=new THREE.MeshPhysicalMaterial({name:old.name,map:old.map,roughness:.82,metalness:0,envMapIntensity:.85});m.userData={...old.userData,qualityBakedPlaza:true};
    // The dry base is already lit by Cycles; add wet reflections without relighting that base.
    m.onBeforeCompile=s=>{s.uniforms.uDaylight=weather.illumination;s.uniforms.uWet=weather.wet;s.fragmentShader='uniform float uDaylight;uniform float uWet;\n'+s.fragmentShader;s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`outgoingLight=diffuseColor.rgb*mix(1.,.66,uWet)*uDaylight;\n#ifdef USE_ENVMAP\nfloat plazaFresnel=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),4.);\noutgoingLight+=getIBLRadiance(normalize(vViewPosition),normal,mix(.82,.08,uWet))*uWet*(.04+.32*plazaFresnel);\n#endif\n#include <opaque_fragment>`);};m.customProgramCacheKey=()=> 'quality-plaza-baked-wet-1';surfaces.push(m);reflective.push(m);
   }else if(/Glass_Physical/.test(old.name)){
    m=old;m.roughness=.12;m.envMapIntensity=.85;reflective.push(m);
   }else if(/glass|glazing/i.test(old.name)){
    m=old.userData.windowInterior?makeCampusGlass(old,weather):new THREE.MeshPhysicalMaterial({name:old.name,color:0x747d7c,roughness:.16,metalness:0,ior:1.46,envMapIntensity:.85});reflective.push(m);
   }else if(old.isMeshBasicMaterial&&old.map){
    m.onBeforeCompile=s=>{s.uniforms.uDaylight=weather.illumination;s.uniforms.uWet=weather.wet;s.fragmentShader='uniform float uDaylight;uniform float uWet;\n'+s.fragmentShader;s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>','outgoingLight*=mix(vec3(1.),vec3(.79,.85,.92),uWet)*uDaylight;\n#include <opaque_fragment>');};m.customProgramCacheKey=()=> 'campus-bake-weather-1';m.needsUpdate=true;
   }
   for(const t of [m.map,m.normalMap,m.roughnessMap])if(t)t.anisotropy=aniso;
   cache.set(old.uuid,m);return m;
  };
  o.material=Array.isArray(o.material)?o.material.map(convert):convert(o.material);
 });
 return {reflective,surfaces,stats:{physicalFacadeMaterials:[...cache.values()].filter(m=>m.userData.facadeRole).length,pbrSurfaces:surfaces.length,glassMaterials:[...cache.values()].filter(m=>/glass|glazing/i.test(m.name)).length}};
}
export async function loadSky(renderer,assets){
 const faces=['px','nx','py','ny','pz','nz'];
 const sky=await new THREE.CubeTextureLoader().loadAsync(faces.map(f=>assets['sky_'+f]));
 sky.colorSpace=THREE.SRGBColorSpace;
 const gen=new THREE.PMREMGenerator(renderer),target=gen.fromCubemap(sky);gen.dispose();
 return {sky,environment:target.texture};
}
export function createProbe(renderer,scene,materials,skyEnvironment,position=[150,16,56]){
 const target=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType});const camera=new THREE.CubeCamera(.7,1400,target);camera.position.fromArray(position);scene.add(camera);
 let old;const gen=new THREE.PMREMGenerator(renderer);
 return ()=>{
  const hidden=[];scene.traverse(o=>{if(o.isMesh&&/glass|glazing/i.test(o.material?.name)){hidden.push([o,o.visible]);o.visible=false;}});
  materials.forEach(m=>m.envMap=skyEnvironment);const previous=renderer.toneMapping;renderer.toneMapping=THREE.NoToneMapping;
  try{camera.update(renderer,scene);const capture=gen.fromCubemap(target.texture);materials.forEach(m=>{m.envMap=capture.texture;m.needsUpdate=true;});old?.dispose();old=capture;}
  finally{renderer.toneMapping=previous;hidden.forEach(([o,visible])=>o.visible=visible);}
 };
}
