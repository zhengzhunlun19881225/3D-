import * as T from 'three';

export function createWalker(scene) {
  const walker=new T.Group();
  scene.add(walker);
  const navy=0x354052, jacket=0x387667, trim=0x205246, hair=0x342b2a;
  const skin=0xd49a75, shoe=0xf2efe6;
  const group=(parent,x,y,z)=>{
    const g=new T.Group(); parent.add(g); g.position.set(x,y,z); return g;
  };
  const material=new Map();
  function part(parent,geometry,color,x,y,z){
    if(!material.has(color)) material.set(color,new T.MeshStandardMaterial({color,roughness:.78}));
    const m=new T.Mesh(geometry,material.get(color));
    m.position.set(x,y,z); parent.add(m); return m;
  }
  function oval(parent,color,x,y,z,w,h,d) {
    const m=part(parent,new T.SphereGeometry(1,20,14),color,x,y,z);
    m.scale.set(w,h,d); return m;
  }
  function bone(parent,color,x,y,z,r,h,bottom=r){
    return part(parent,new T.CylinderGeometry(r,bottom,h,18),color,x,y,z);
  }
  // Vary the cross-section at shoulders, elbows and cuffs, retaining soft
  // normals so the fabric follows the movement of the character's joints.
  function garment(parent,color,rings,folds=.003) {
    const pos=[],tris=[],tones=[],count=48;
    rings.forEach(([y,w,depth,z=0],i)=>{
      for(let j=0;j<count;j++){
        const a=j*Math.PI*2/count;
        const wrinkle=folds*(.45*Math.sin(a*6+i*.6)+.35*Math.sin(a*13-i*.4)+.2*Math.sin(a*22+i));
        const r=(i===0||i===rings.length-1)?0:wrinkle;
        pos.push((w+r)*Math.sin(a),y,z+(depth+r)*Math.cos(a));
        const t=.87+.11*Math.cos(a*3.5)+r*12;
        tones.push(t,t,t);
        const k=i*count+j,l=i*count+(j+1)%count;
        if(i)tris.push(k-count,l-count,l,k-count,l,k);
      }
    });
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(tones,3));
    geo.setIndex(tris);geo.computeVertexNormals();
    const m=new T.Mesh(geo,new T.MeshStandardMaterial({color,vertexColors:true,roughness:.86,side:T.DoubleSide}));
    parent.add(m);return m;
  }
  const hips=group(walker,0,.895,0), upper=group(hips,0,.03,0);
  oval(hips,navy,0,.01,.01,.181,.116,.128);
  // Tailored jacket with a fitted hem and a raised collar.
  garment(upper,jacket,[[-.059,.194,.151],[-.048,.203,.16],[.019,.194,.141],[.034,.185,.133],[.064,.192,.135],[.09,.182,.126],[.148,.177,.126],[.23,.185,.129],[.32,.206,.141],[.374,.224,.146],[.398,.233,.143],[.429,.23,.134],[.458,.218,.115],[.48,.181,.103],[.508,.108,.09],[.519,.079,.082]],.007);
  garment(upper,trim,[[-.067,.202,.156],[-.059,.208,.162],[-.044,.208,.162]],.001);
  garment(upper,0x3c776b,[[.375,.225,.148],[.381,.23,.149],[.39,.231,.145]],.001);
  garment(upper,0xe0e4de,[[.52,.082,.078],[.545,.086,.08],[.55,.084,.079]],.001);
  bone(upper,skin,0,.535,0,.07,.16);
  bone(upper,trim,0,.511,0,.091,.047,.119);
  const head=group(upper,0,.66,-.017);
  oval(head,skin,0,0,0,.107,.141,.116);
  oval(head,hair,0,.052,.014,.115,.12,.121);
  garment(head,hair,[[-.055,.064,.031,.071],[-.023,.097,.057,.058],[.036,.113,.095,.033],[.082,.112,.099,.016],[.118,.096,.103,.005],[.152,.06,.058,.005],[.168,.005,.003]],.002);
  oval(head,hair,-.021,.105,-.026,.111,.064,.112).rotation.z=.27;
  oval(head,skin,0,-.012,-.111,.022,.027,.018);
  const limbs=[];
  for(const side of [-1,1]){
    oval(head,skin,side*.105,-.01,0,.018,.031,.022);
    oval(head,hair,side*.041,.009,-.105,.008,.008,.005);
    const arm=group(upper,side*.203,.407,0);
    arm.rotation.z=side*.086;
    garment(arm,jacket,[[-.294,.06,.062],[-.26,.062,.069],[-.243,.066,.071],[-.211,.065,.07],[-.16,.073,.078],[-.067,.079,.086],[.003,.08,.089],[.04,.067,.081],[.061,.049,.058],[.071,.022,.026],[.072,.002,.002]],.004);
    const fore=group(arm,0,-.277,0);
    oval(fore,jacket,0,0,0,.06,.06,.06);
    garment(fore,jacket,[[-.252,.047,.047],[-.233,.056,.057],[-.21,.052,.053],[-.18,.058,.059],[-.11,.063,.061],[-.04,.062,.067],[0,.059,.066]],.004);
    bone(fore,trim,0,-.246,0,.047,.038);
    oval(fore,skin,0,-.315,0,.041,.078,.049);
    const leg=group(hips,side*.099,0,0);
    garment(leg,navy,[[-.41,.076,.08],[-.37,.079,.083],[-.33,.075,.083],[-.29,.079,.086],[-.12,.086,.115],[0,.093,.123]],.005);
    const knee=group(leg,0,-.391,0);
    oval(knee,navy,0,0,0,.075,.076,.078);
    garment(knee,navy,[[-.412,.062,.069],[-.388,.069,.078],[-.363,.063,.066],[-.342,.068,.071],[-.287,.066,.071],[-.13,.074,.087,.012],[-.075,.079,.083],[-.036,.075,.079],[.025,.074,.078]],.005);
    const foot=group(knee,0,-.404,0);
    oval(foot,shoe,0,-.028,-.04,.066,.064,.138);
    oval(foot,trim,0,-.021,.056,.052,.032,.043);
    oval(foot,0xb0b5ae,0,-.067,-.04,.068,.026,.14);
    limbs.push({side,arm,fore,leg,knee,foot});
  }
  const shadow=part(walker,new T.PlaneGeometry(1.1,.83),0x000000,0,.022,0);
  shadow.rotation.x=-Math.PI/2;
  shadow.material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v;void main(){gl_FragColor=vec4(0.,0.,0.,.48*(1.-smoothstep(.04,.5,length(v-.5))));}'
  });
  let phase=0;
  return {walker,step(distance,moving,backwards) {
    phase+=distance*4.45*(backwards?-1:1);
    hips.position.y=.895-(1-Math.cos(2*phase))*.014*moving;
    upper.rotation.y=.095*Math.sin(phase)*moving;
    for(const {side,arm,fore,leg,knee,foot} of limbs) {
      const swing=side*Math.sin(phase)*moving;
      leg.rotation.x=.46*swing+.09*moving;
      knee.rotation.x=-moving*(.12+.56*Math.max(0,-side*Math.cos(phase)));
      foot.rotation.x=-.72*(leg.rotation.x+knee.rotation.x);
      arm.rotation.x=-.32*swing-.08;
      fore.rotation.x=.25+.12*swing;
    }
  }};
}

