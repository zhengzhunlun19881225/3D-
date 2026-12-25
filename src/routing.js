import * as THREE from 'three';
export function shortestPath(graph,start,end){
 const nodes=new Map(graph.nodes.map(n=>[n.id,n])),adj=new Map(graph.nodes.map(n=>[n.id,[]]));
 if(!nodes.has(start)||!nodes.has(end))return null;
 for(const e of graph.edges){if(e.disabled)continue;const a=nodes.get(e.a),b=nodes.get(e.b);if(!a||!b)throw new Error('路网边引用了不存在的节点');const length=Math.hypot(...a.position.map((v,i)=>v-b.position[i]));adj.get(e.a).push({to:e.b,length,e});if(!e.oneWay)adj.get(e.b).push({to:e.a,length,e});}
 const dist=new Map([[start,0]]),prev=new Map(),open=new Set(nodes.keys());
 while(open.size){let current=null,best=Infinity;for(const id of open)if((dist.get(id)??Infinity)<best){best=dist.get(id);current=id;}if(current===null)break;open.delete(current);if(current===end)break;for(const edge of adj.get(current)){const d=best+edge.length;if(d<(dist.get(edge.to)??Infinity)){dist.set(edge.to,d);prev.set(edge.to,{from:current,...edge});}}}
 if(!dist.has(end))return null;const ids=[end],segments=[];let p=end;while(p!==start){const edge=prev.get(p);segments.unshift({from:edge.from,to:p,length:edge.length,name:edge.e.name});p=edge.from;ids.unshift(p);}return{ids,segments,distance:dist.get(end),points:ids.map(id=>nodes.get(id).position)};
}
export function sampleRoute(points,distance){if(!points.length)return null;let remaining=Math.max(0,distance);for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],length=Math.hypot(...a.map((v,k)=>v-b[k]));if(length>0&&remaining<=length)return a.map((v,k)=>v+(b[k]-v)*remaining/length);remaining-=length;}return [...points.at(-1)];}
export class RouteView{
 constructor(scene){this.group=new THREE.Group();scene.add(this.group);this.result=null;this.playing=false;this.travel=0;this.marker=null;}
 clear(){this.playing=false;this.result=null;this.marker=null;for(const o of [...this.group.children]){o.traverse(n=>{n.geometry?.dispose();if(n.material)(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>m.dispose());});o.removeFromParent();}}
 show(result){this.clear();this.result=result;this.travel=0;const pts=result.points.map(p=>new THREE.Vector3(...p));
 for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];if(a.distanceTo(b)<.001)continue;const curve=new THREE.LineCurve3(a,b);for(const [radius,color]of [[.72,0xffffff],[.46,0x18785c]]){const line=new THREE.Mesh(new THREE.TubeGeometry(curve,1,radius,5,false),new THREE.MeshBasicMaterial({color}));line.position.y=radius===.46?.18:0;this.group.add(line);}const dir=b.clone().sub(a),len=dir.length();dir.normalize();for(let d=5;d<len-1;d+=10){const arrow=new THREE.ArrowHelper(dir,a.clone().addScaledVector(dir,d).add(new THREE.Vector3(0,.85,0)),2.3,0xe9ffe5,1.4,1.4);this.group.add(arrow);}}
 pts.filter((_,i)=>i===0||i===pts.length-1).forEach((p,i)=>{const ring=new THREE.Mesh(new THREE.TorusGeometry(2,.4,6,24),new THREE.MeshBasicMaterial({color:i?0xc18447:0x247457}));ring.rotation.x=Math.PI/2;ring.position.copy(p);ring.position.y+=.5;this.group.add(ring);});
 this.marker=new THREE.Mesh(new THREE.SphereGeometry(1.25,12,8),new THREE.MeshBasicMaterial({color:0xf4bc58}));this.marker.position.copy(pts[0]);this.marker.position.y+=1.6;this.group.add(this.marker);
 }
 update(dt){if(!this.playing||!this.result)return false;this.travel=Math.min(this.result.distance,this.travel+dt*1.4*8);this.marker.position.fromArray(sampleRoute(this.result.points,this.travel));this.marker.position.y+=1.6;if(this.travel>=this.result.distance)this.playing=false;return true;}
}
