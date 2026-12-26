import * as T from 'three';

// The exported vertices use Blender coordinates in millimetres. Convert once,
// while unpacking, so the camera, minimap and physics all use metres.
export async function loadOffice(scene) {
  const tag = document.getElementById('office-data');
  let bytes;
  if (tag.dataset.src) {
    const response = await fetch(tag.dataset.src);
    if (!response.ok) throw new Error('办公室模型加载失败 ' + response.status);
    bytes = new Uint8Array(await response.arrayBuffer());
  } else bytes = Uint8Array.from(atob(tag.textContent.trim()), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  const data = new DataView(buffer);
  let offset = data.getUint32(0,true) + 4;
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,offset-4)));
  const palette = info.palette.map(([name,r,g,b])=>{
    let kind = 0;
    if(name.includes('地毯')) kind=1;
    if(name.includes('橡木')) kind=2;
    if(/石材|大理石/.test(name)) kind=3;
    if(/卷帘/.test(name)) kind=4;
    if(/灯|发光|窗外/.test(name)) kind=5;
    if(/玻璃|磨砂/.test(name) && !name.includes('息屏')) kind=6;
    if(/拉丝银|镀铬|金饰面/.test(name)) kind=7;
    if(/息屏|面板 ·/.test(name))kind=8;
    if(name==='磨砂膜')kind=9;
    if(name.includes('百叶'))kind=10;
    if(name.includes('隔断玻璃'))kind=11;
    if(name.includes('网布'))kind=12;
    if(name.includes('叶片'))kind=13;
    if(name.includes('尼龙'))kind=14;
    if(name.includes('喷灰'))kind=15;
    if(name.includes('纺织'))kind=16;
    if(name.includes('屏幕蓝'))kind=17;
    if(name.includes('暖白'))kind=18;
    if(name.includes('铝框'))kind=19;
    if(name.includes('金饰面'))kind=20;
    if(name.includes('阳极氧化铝'))kind=24;
    if(name.includes('红掌 ·'))kind=21;
    if(name==='白釉'||name.includes('花盆'))kind=22;
    if(name==='镀铬')kind=23;
    if(name.includes('镁铝合金')||name==='喷砂黑')kind=25;
    return [Math.sqrt(r),Math.sqrt(g),Math.sqrt(b),kind/255].map(v=>Math.round(v*255));
  });
  const maps=document.getElementById('office-maps');
  const loader=new T.TextureLoader();
  const [lighting,probe,surfaces,east,west,reception,meeting]=await Promise.all(JSON.parse(maps.textContent).map(src=>loader.loadAsync(src)));
  lighting.flipY=false;
  lighting.generateMipmaps=false;
  lighting.minFilter=T.LinearFilter;
  for(const t of [probe,east,west,reception,meeting])t.wrapS=T.RepeatWrapping;
  surfaces.wrapS=surfaces.wrapT=T.RepeatWrapping;
  surfaces.anisotropy=8;
  const doors=[];
  info.moveDoors=(x,y,cam)=>{
    for(const {mesh,params:[,cx,cy,dx,dy]} of doors){
      // Use signed distance to the doorway. Keep the passage open when
      // the follow camera and walker are on opposite sides of the threshold.
      const near=(a,b)=>Math.abs((a-cx)*dx+(b-cy)*dy);
      const depth=(a,b)=>(a-cx)*dy-(b-cy)*dx;
      const body=depth(x,y),eye=depth(cam.x,-cam.z);
      const dist=body*eye<=0?0:Math.min(Math.abs(body),Math.abs(eye));
      const open=(1-T.MathUtils.smoothstep(dist,.25,.49))*
                 (1-T.MathUtils.smoothstep(Math.min(near(x,y),near(cam.x,-cam.z)),.56,.89));
      mesh.position.set(-open*dx,0,open*dy);
    }
  };
  const mats = [false,true].map(transparent=>new T.ShaderMaterial({
    uniforms:{lighting:{value:lighting},probe:{value:probe},east:{value:east},west:{value:west},reception:{value:reception},meeting:{value:meeting},surfaces:{value:surfaces}},vertexShader,fragmentShader,
    transparent,depthWrite:!transparent,side:T.DoubleSide,forceSinglePass:true
  }));
  for(const [glass,count,door] of info.chunks) {
    const geometry = new T.BufferGeometry();
    const lightUV=new Uint16Array(count*2),pos = new Float32Array(count*3), norm = new Int8Array(count*3), color = new Uint8Array(count*4);
    for(let i=0;i<count;i++,offset+=14) {
      pos[3*i]=16+data.getInt16(offset,true)*.001;
      pos[3*i+1]=data.getInt16(offset+4,true)*.001;
      pos[3*i+2]=-21-data.getInt16(offset+2,true)*.001;
      norm[3*i]=data.getInt8(offset+6);
      norm[3*i+1]=data.getInt8(offset+8);
      norm[3*i+2]=-data.getInt8(offset+7);
      lightUV[2*i]=data.getUint16(offset+10,true);
      lightUV[2*i+1]=data.getUint16(offset+12,true);
      color.set(palette[data.getUint8(offset+9)],4*i);
    }
    geometry.setAttribute('position',new T.BufferAttribute(pos,3));
    geometry.setAttribute('normal',new T.BufferAttribute(norm,3,true));
    geometry.setAttribute('finish',new T.BufferAttribute(color,4,true));
    geometry.setAttribute('lightUV',new T.BufferAttribute(lightUV,2,true));
    geometry.computeBoundingSphere();
    // Write the frosted film to depth so the contact pass does not
    // project the keyboard or monitor stand behind it onto the partition.
    const mesh=new T.Mesh(geometry,mats[Number(glass && glass!==2)]);
    scene.add(mesh);
    if(door) doors.push({mesh,params:info.doors[door-1]});
  }
  tag.remove();maps.remove();
  return info;
}
const vertexShader = `
attribute vec4 finish;
attribute vec2 lightUV;
varying vec3 p,n;
varying vec4 paint;
varying vec2 atlas;
void main(){
  p=(modelMatrix*vec4(position,1.)).xyz;
  n=normal; paint=finish; atlas=lightUV;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const fragmentShader = `
varying vec3 p,n;
varying vec4 paint;
varying vec2 atlas;
uniform sampler2D lighting, probe, surfaces, east, west, reception, meeting;

vec3 reflection(vec3 r,float blur) {
  vec2 dir=vec2(.5+atan(r.x,-r.z)*.15915494,.5+asin(clamp(r.y,-1.,1.))*.31830989);
  vec3 s;
  if(p.x>23.4 && -p.z<19.)s=textureLod(reception,dir,blur).rgb;
  else if(p.x>=9.5 && p.x<23.5 && -p.z>29.9 && -p.z<34.)s=textureLod(meeting,dir,blur).rgb;
  else if(p.x>24.2)s=textureLod(east,dir,blur).rgb;
  else if(p.x<8.1)s=textureLod(west,dir,blur).rgb;
  else s=textureLod(probe,dir,blur).rgb;
  return pow(s,vec3(2.55))*(1.15+1.65*s);
}
float hash(vec2 point){return fract(sin(dot(point,vec2(41.85,73.12)))*4517.2);}
void main(){
  vec3 view=normalize(cameraPosition-p);
  vec3 N=normalize(dot(n,view)<0.?-n:n);
  vec3 c=paint.rgb*paint.rgb;
  float id=floor(paint.a*255.+.5), alpha=1.;
  vec2 uv=vec2(p.x,-p.z);
  float d=length(cameraPosition-p);
  vec3 R=reflect(-view,N);
  float fres=pow(1.-max(0.,dot(N,view)),4.);
  float edge=min(min(uv.x,33.-uv.x),min(uv.y,42.5-uv.y));
  float day=exp(-.36*max(0.,edge));
  vec3 radiance=texture2D(lighting,atlas).rgb;
  bool baked=atlas.x>.00001&&id!=13.&&id!=21.;
  vec3 room=vec3(1.28,1.21,1.13)+vec3(.84,1.,1.18)*day;
  room*=.94+.09*cos(p.x*1.86)+.05*sin(p.z*1.8);
  room*=.68+.32*smoothstep(.08,.83,p.y);
  room*=1.+.65*N.y+.19*dot(N,normalize(vec3(.3,.7,-1.)));
  vec3 light=baked?9.*radiance*radiance:room;
  vec3 gloss=vec3(0.);
  if(id==1.){
    // The carpet strips follow the long axis of each 1 m x 25 cm tile.
    vec2 tile=floor(vec2(uv.x-.5*mod(floor(uv.y*4.),2.),uv.y*4.));
    vec2 st=uv+vec2(hash(tile),hash(tile.yx));
    float grain=texture2D(surfaces,st*vec2(.42,1.42)).r-.5;
    float filaments=texture2D(surfaces,st*vec2(2.,2.3)).r-.5;
    c=mix(c,vec3(.094,.089,.085),.10)*(1.+1.47*grain+.42*filaments);
    gloss=vec3(.012+.047*fres);
  }else if(id==2.){
    vec2 st=abs(N.y)>.8?(uv.y>35.9&&uv.x>8.3&&uv.x<24.?uv.yx:uv):vec2(p.x-p.z,p.y);
    if(abs(N.y)>.8&&p.y>2.4)st=uv.yx;
    st.y+=.006*sin(st.x*5.+st.y)+.003*sin(st.x*12.+st.y*4.);
    float grain=texture2D(surfaces,st).g-.5;
    float silk=texture2D(surfaces,st*vec2(2.,1.9)).g-.5;
    c=vec3(.398,.21,.093)*(1.+1.24*grain+.44*silk);
    gloss=reflection(R,5.2)*(.28+.40*fres)*(.95-grain);
    if(uv.x>9.5&&uv.x<23.5&&uv.y<34.&&uv.y>30.){gloss*=.49;c*=vec3(1.,.94,.88);}
    if(abs(N.y)<.1&&p.y>1.19)gloss+=.135;
  }else if(id==3.){
    vec2 st=abs(N.y)>.65?uv*.45:vec2((p.x-p.z)*.59,p.y*1.52);
    float band=texture2D(surfaces,st*.58).b;
    vec2 warped=st+vec2(band,.35*band)+.063*texture2D(surfaces,st*2.5).br;
    float vein=texture2D(surfaces,warped).b;
    float veins=1.-smoothstep(.008,.044,abs(vein-.52));
    float clusters=smoothstep(.39,.74,band+.09*texture2D(surfaces,st*3.).r);
    if(c.r>.75)c=mix(vec3(.66,.62,.59),vec3(.15,.108,.073),clusters*(veins*.49+.08));
    else if(c.r<.3)c=mix(c,vec3(.71,.59,.46),veins*clusters);
    c*=.91+.14*band;
    gloss=reflection(R,4.)*(.09+.34*fres);
  }else if(id==4.){
    c*=.85;
    gloss=vec3(.27,.285,.32);
  }else if(id==5.){
    light=vec3(4.3);
  }else if(id==6.){
    c=vec3(.172,.162,.146);light=vec3(.93);
    alpha=.21+.29*fres;
    gloss=reflection(R,2.25)*.58;
  }else if(id==7.){
    c*=.23;
    gloss=reflection(R,2.4)*.8;
  }else if(id==8.){
    c=mix(c,vec3(.013,.016,.019),.38);
    gloss=vec3(.012,.014,.015)+reflection(R,3.8)*(.044+.14*fres);
  }else if(id==9.){
    alpha=1.;c=vec3(.46,.475,.428);
    gloss=reflection(R,5.)*.055;
  }else if(id==10.){
    c=vec3(.51,.50,.48);
    light=vec3(1.55,1.56,1.54)*(.83+.34*N.y);
    gloss=reflection(R,4.)*.21;
  }else if(id==11.){
    c=vec3(.54,.54,.52);alpha=.145+.16*fres;
    light=vec3(1.18,1.28,1.29);
    gloss=reflection(R,3.2)*.24;
  }else if(id==12.){
    alpha=.56+.18*fres;
    gloss=vec3(.028)*fres+.012;
  }else if(id==13.||id==21.){
    float offset=abs(atlas.y-.5);
    float core=1.-smoothstep(.003,.018,offset);
    float veins=pow(.5+.5*cos((atlas.x-.42*offset)*52.),18.);
    float fleck=texture2D(surfaces,atlas*.63).b;
    float detail=texture2D(surfaces,atlas*vec2(.5,.2)).r;
    if(id==13.){
      c*=.47+.46*fleck+.35*detail;
      c=mix(c,vec3(.34,.408,.066),.3*core+.074*veins+.29*smoothstep(.66,.88,fleck));
    }else c=mix(c,vec3(.96,.198,.18),.28+.24*core+.18*veins);
    light*=.42+.76*abs(N.y);
    gloss=reflection(R,3.1)*(.025+.052*fres)+.15*pow(max(dot(R,normalize(vec3(.18,.9,-.09))),0.),16.);

  }else if(id==14.||id==16.||id==19.){
    gloss=reflection(R,4.5)*(.031+.16*fres);
    if(id==14.||id==16.)gloss+=.018+vec3(.037)*max(0.,N.y);
    if(id==16.)c*=.8+.4*texture2D(surfaces,p.xy*2.).r;
    if(id==19.)c*=.8;
  }else if(id==15.){
    light=light*.88+vec3(.084,.106,.13);
    gloss=reflection(R,5.9)*.023;
  }else if(id==17.){light+=.82;}
  else if(id==18.){gloss=reflection(R,4.8)*(.055+.13*fres);}
  else if(id==20.){gloss=reflection(R,6.)*.14;}
  else if(id==22.){light=light*.65+vec3(.98,.925,.82)*(.82+.23*N.y-.15*N.x);gloss=reflection(R,4.)*.08;}
  else if(id==23.){c*=.08;gloss=reflection(R,1.7)*1.35;}
  else if(id==24.){c*=.86;gloss=reflection(R,4.65)*.26;}
  else if(id==25.){gloss=reflection(R,4.8)*.07+.014;}
  vec3 col=c*light+gloss;
  col=mix(col,vec3(.84,.88,.92),.05*smoothstep(4.,32.,d));
  gl_FragColor=vec4(col,alpha);
  #ifdef TONE_MAPPING
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb=clamp((gl_FragColor.rgb-.42)*1.105+.42,0.,1.);
  #endif
}`;


