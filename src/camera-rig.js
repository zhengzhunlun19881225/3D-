import * as THREE from 'three';
export const easeInOutCubic=t=>t<.5?4*t*t*t:1-((-2*t+2)**3)/2;
export function shortestAngle(from,to){return from+Math.atan2(Math.sin(to-from),Math.cos(to-from));}
export class CameraRig{
 constructor(camera,controls,requestFrame,config){this.camera=camera;this.controls=controls;this.requestFrame=requestFrame;this.config=config;this.flight=null;this.reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches||false;
  controls.enableDamping=true;controls.dampingFactor=.09;controls.rotateSpeed=.55;controls.zoomSpeed=.7;controls.panSpeed=.65;controls.screenSpacePanning=false;controls.zoomToCursor=true;controls.minDistance=config.minDistance;controls.maxDistance=config.maxDistance;controls.minPolarAngle=THREE.MathUtils.degToRad(90-config.maxPitch);controls.maxPolarAngle=THREE.MathUtils.degToRad(90-config.minPitch);controls.cursor.fromArray(config.home.target);controls.maxTargetRadius=config.targetRadius;
 }
 snapshot(){const s=new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));return{target:this.controls.target.clone(),theta:s.theta,phi:s.phi,radius:s.radius};}
 focus(view,immediate=false){
  this.controls.autoRotate=false;this.controls.enableDamping=false;this.controls.update();this.controls.enableDamping=true;
  const a=this.snapshot(),b={target:new THREE.Vector3().fromArray(view.target),theta:view.changeYaw===false?a.theta:shortestAngle(a.theta,THREE.MathUtils.degToRad(view.yaw)),phi:view.changePitch===false?a.phi:THREE.MathUtils.degToRad(90-view.pitch),radius:view.changeDistance===false?a.radius:view.distance};
  b.radius=THREE.MathUtils.clamp(b.radius,view.minDistance??this.config.minDistance,this.config.maxDistance);b.phi=THREE.MathUtils.clamp(b.phi,this.controls.minPolarAngle,this.controls.maxPolarAngle);
  this.flight={a,b,elapsed:0,duration:immediate||this.reduced?0:(view.duration??1.3)};if(this.flight.duration===0)this.update(0);this.requestFrame(3);
 }
 cancel(){this.flight=null;}
 update(dt){if(!this.flight)return false;const f=this.flight;f.elapsed+=dt;const t=f.duration===0?1:Math.min(1,f.elapsed/f.duration),e=easeInOutCubic(t);this.controls.target.lerpVectors(f.a.target,f.b.target,e);
  const s=new THREE.Spherical(THREE.MathUtils.lerp(f.a.radius,f.b.radius,e),THREE.MathUtils.lerp(f.a.phi,f.b.phi,e),THREE.MathUtils.lerp(f.a.theta,f.b.theta,e));this.camera.position.setFromSpherical(s).add(this.controls.target);this.camera.lookAt(this.controls.target);if(t===1)this.flight=null;return true;
 }
 zoom(factor){const s=this.snapshot();this.focus({target:s.target.toArray(),yaw:THREE.MathUtils.radToDeg(s.theta),pitch:90-THREE.MathUtils.radToDeg(s.phi),distance:s.radius*factor,duration:.35});}
 north(){const s=this.snapshot();this.focus({target:s.target.toArray(),yaw:0,pitch:90-THREE.MathUtils.radToDeg(s.phi),distance:s.radius,duration:.8});}
}
