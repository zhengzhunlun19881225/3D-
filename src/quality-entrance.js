import * as THREE from 'three';
export const ENTRANCE_ORIGIN=[106.05,0,89.3];
export const ENTRANCE_CAMERA={target:[125.25,6.8,89.3],yaw:Math.atan2(2.8,48)*180/Math.PI,pitch:0,distance:Math.hypot(2.8,48),duration:1.35,minDistance:14,horizontalFov:42.74124453868637};
export function removeEntranceTrees(root){
 root.updateMatrixWorld(true);const remove=new Set();root.traverse(o=>{if(!o.isMesh)return;let p=o,tree;while(p&&p!==root){if(p.name.startsWith('Tree_'))tree=p;p=p.parent;}if(!tree)return;const v=new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);if(v.x>99&&v.x<150&&v.z>88.3&&v.z<140)remove.add(tree);});for(const o of remove)o.removeFromParent();return remove.size;
}
export function placeEntrance(gltf){
 const group=new THREE.Group();group.name='B1_Quality_Entrance';group.position.fromArray(ENTRANCE_ORIGIN);group.userData={buildingId:'B1',qualityEntrance:true};group.add(gltf.scene);gltf.scene.traverse(o=>{if(!o.isMesh)return;for(const m of Array.isArray(o.material)?o.material:[o.material]){if(/Photo_Leaf/.test(m.name)){m.alphaTest=.32;m.alphaToCoverage=true;m.side=THREE.DoubleSide;m.transparent=false;m.needsUpdate=true;}if(/Glass_Physical/.test(m.name)){m.roughness=.12;m.envMapIntensity=.85;}}});return group;
}
export function entranceVerticalFov(aspect){return THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(ENTRANCE_CAMERA.horizontalFov)/2)/aspect));}
