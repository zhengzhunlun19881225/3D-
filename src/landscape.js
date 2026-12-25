import * as THREE from 'three';
const noise=`
float landHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float landNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(landHash(i),landHash(i+vec3(1,0,0)),f.x),mix(landHash(i+vec3(0,1,0)),landHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(landHash(i+vec3(0,0,1)),landHash(i+vec3(1,0,1)),f.x),mix(landHash(i+vec3(0,1,1)),landHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 landBump(vec3 p,vec3 n,float h){vec3 q0=dFdx(p),q1=dFdy(p),r1=cross(q1,n),r2=cross(n,q0);float d=dot(q0,r1);return normalize(max(abs(d),1e-10)*n-sign(d)*(dFdx(h)*r1+dFdy(h)*r2));}
`;
export function enhanceGroundMaterial(material,type,mesh){
 const prior=material.onBeforeCompile;
 material.userData={...material.userData,landscapeSurface:type};mesh.receiveShadow=true;
 material.onBeforeCompile=s=>{
  prior(s);s.fragmentShader=noise+s.fragmentShader;
  // The old bake contained tree shadows at previous positions. New ground uses the live shadow map.
  s.fragmentShader=s.fragmentShader.replace('outgoingLight*=mix(campusShade,mix(campusShade,1.,.54),uWet);','outgoingLight*=1.;');
  const frequency=type==='asphalt'?105:type==='grass'?65:45;
  s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
float landFootprint=max(length(dFdx(vCampusWorld)),length(dFdy(vCampusWorld)))*${frequency}.;float landVisibility=1.-smoothstep(.38,1.2,landFootprint);float landGrain=mix(.5,landNoise(vCampusWorld*${frequency}.),landVisibility);float landMacro=landNoise(vCampusWorld*.24);float landHeight=(landGrain-.5)*${type==='asphalt'?'.0012':type==='grass'?'.003':'.0005'};
${type==='asphalt'?'diffuseColor.rgb*=mix(.91,1.09,landMacro)*mix(.88,1.12,landGrain);':type==='grass'?'diffuseColor.rgb*=mix(vec3(.76,.82,.60),vec3(1.02,1.06,.90),landMacro)*mix(.92,1.08,landGrain);':'diffuseColor.rgb*=mix(.97,1.03,landGrain);'}
`);
  s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=landBump(-vViewPosition,normal,landHeight);');
  if(type==='asphalt')s.fragmentShader=s.fragmentShader.replace('roughnessFactor=mix(roughnessFactor,.075,campusWet);','roughnessFactor=mix(clamp(.86+(landGrain-.5)*.12,.77,.98),.075,campusWet);');
 };
 material.customProgramCacheKey=()=>`landscape-ground-detail-1-${type}`;material.needsUpdate=true;
}
export function paintMaterial(kind,weather){
 const m=new THREE.MeshStandardMaterial({name:'Landscape_RoadPaint_'+kind,color:kind==='yellow'?0xc4a348:0xe2e1d5,roughness:.83,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 m.onBeforeCompile=s=>{s.uniforms.uRoadWet=weather.wet;s.vertexShader='varying vec3 vPaintWorld;\n'+s.vertexShader;s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPaintWorld=(modelMatrix*vec4(position,1.)).xyz;');s.fragmentShader='uniform float uRoadWet;varying vec3 vPaintWorld;\n'+noise+s.fragmentShader;s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nfloat paintPixel=max(length(dFdx(vPaintWorld)),length(dFdy(vPaintWorld)))*26.;float paintChip=mix(.55,landNoise(vPaintWorld*26.),1.-smoothstep(.4,1.2,paintPixel));diffuseColor.rgb*=mix(.53,1.,smoothstep(.20,.47,paintChip));');s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.83,.24,uRoadWet);');};m.customProgramCacheKey=()=>`landscape-road-paint-1-${kind}`;return m;
}
function inPolygon(x,z,p){let yes=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
export function buildLandscape(root,layout,weather){
 const group=new THREE.Group();group.name='Landscape_Reference_Planting';root.add(group);const replaced=[];
 for(const r of layout.paintReplacements){root.traverse(o=>{if(!o.isMesh||Array.isArray(o.material)||o.material.name!==r.material)return;let p=o,found=false;while(p){if(p.userData.name===r.node||p.name===THREE.PropertyBinding.sanitizeNodeName(r.node))found=true;p=p.parent;}if(!found)return;const before=o.geometry.index.count/3;o.geometry=o.geometry.clone();o.geometry.setIndex(r.keepIndices);o.geometry.computeBoundingSphere();replaced.push(before-r.keepIndices.length/3);});}
 for(const [kind,positions]of Object.entries(layout.paint)){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.computeVertexNormals();g.computeBoundingSphere();const mesh=new THREE.Mesh(g,paintMaterial(kind,weather));mesh.name='Road_Markings_'+kind;mesh.receiveShadow=true;group.add(mesh);}
 const ground=[];root.traverse(o=>{if(o.isMesh&&o.material.userData?.landscapeSurface==='grass')ground.push(o.material);});const base=ground[0];
 const grassMaterial=new THREE.MeshStandardMaterial({name:'Landscape_Lawn_Verge',color:0x9eac83,map:base?.map,normalMap:base?.normalMap,normalScale:new THREE.Vector2(.45,.45),roughness:.94});
 for(const bed of layout.beds){const shape=new THREE.Shape();bed.polygon.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();const geometry=new THREE.ShapeGeometry(shape);geometry.rotateX(-Math.PI/2);geometry.translate(0,bed.y,0);const p=geometry.attributes.position,uv=geometry.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/5,p.getZ(i)/5);const mesh=new THREE.Mesh(geometry,grassMaterial);mesh.receiveShadow=true;mesh.name='Lawn_'+bed.name;group.add(mesh);}
 // Only close-up grass uses blade geometry; the aerial lawn remains a filtered PBR surface.
 const bp=[],bi=[];for(let j=0;j<3;j++){const a=j*Math.PI/3,c=Math.cos(a),s=Math.sin(a),off=bp.length/3;for(const[x,y,z]of [[-.018,0,0],[.018,0,0],[.008,.07,.008],[0,.12,.025]])bp.push(c*x-s*z,y,s*x+c*z);bi.push(off,off+1,off+2,off,off+2,off+3);}
 const bladeGeo=new THREE.BufferGeometry();bladeGeo.setAttribute('position',new THREE.Float32BufferAttribute(bp,3));bladeGeo.setIndex(bi);bladeGeo.computeVertexNormals();const blades=new THREE.InstancedMesh(bladeGeo,new THREE.MeshStandardMaterial({color:0x526f27,roughness:1,side:THREE.DoubleSide}),12000);let seed=6197;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};let count=0;
 for(const bed of layout.beds){const xs=bed.polygon.map(p=>p[0]),zs=bed.polygon.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);for(let j=0;j<30000&&count<12000;j++){const x=THREE.MathUtils.lerp(minX,maxX,rand()),z=THREE.MathUtils.lerp(minZ,maxZ,rand());if(!inPolygon(x,z,bed.polygon))continue;const scale=.55+rand()*.6;blades.setMatrixAt(count,new THREE.Matrix4().compose(new THREE.Vector3(x,bed.y+.004,z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),rand()*Math.PI*2),new THREE.Vector3(scale,scale,scale)));blades.setColorAt(count,new THREE.Color().setRGB(.73+rand()*.23,.83+rand()*.17,.6+rand()*.2));count++;if(j>2000&&count>=(layout.beds.indexOf(bed)+1)*3000)break;}}
 blades.count=count;blades.instanceMatrix.needsUpdate=true;blades.computeBoundingSphere();blades.name='Close_Grass_Blades';blades.receiveShadow=true;group.add(blades);
 return{group,stats:{paintTriangles:Object.values(layout.paint).reduce((n,p)=>n+p.length/9,0),replacedPaintTriangles:replaced.reduce((a,b)=>a+b,0),plantingStrips:layout.beds.length,grassTufts:count},update(camera,target,quality){blades.visible=quality!=='low'&&camera.position.distanceTo(target)<235;}};
}
