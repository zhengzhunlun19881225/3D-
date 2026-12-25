"""Rebuild standalone offline HTML. Uses only Python's standard library."""
from pathlib import Path
import json,base64
D=Path(__file__).resolve().parent;S=D/'src';A=D/'assets'
def uri(b,mime='text/javascript'):return 'data:'+mime+';base64,'+base64.b64encode(b).decode()
mods={}
for name,file in [('three-core','build/three.core.js'),('three','build/three.module.js'),('OrbitControls','examples/jsm/controls/OrbitControls.js'),('BufferGeometryUtils','examples/jsm/utils/BufferGeometryUtils.js'),('GLTFLoader','examples/jsm/loaders/GLTFLoader.js')]:
 text=(S/'vendor'/file).read_text(encoding='utf-8').replace("'./three.core.js'","'three-core'").replace("'../utils/BufferGeometryUtils.js'","'BufferGeometryUtils'");mods[name]=uri(text.encode())
for name in ['office-model','office-avatar','office','camera-rig','poi-system','forest','weather','weather-sky','weather-snow','weather-rain','snow-cover','office-furniture','materials','facade-style','landscape','floors','routing','quality-entrance','vehicles','rendering','scene-boundary']:mods[name]=uri((S/(name+'.js')).read_bytes())
assets={p.stem:uri(p.read_bytes(),'image/jpeg') for p in (A/'pbr').glob('sky_*.jpg')}
assets.update(leaf=uri((A/'landscape/foliage-color.png').read_bytes(),'image/png'),leafNormal=uri((A/'landscape/foliage-normal.png').read_bytes(),'image/png'),aerial=uri((A/'aerial-reference.jpg').read_bytes(),'image/jpeg'))
assets.update(barkColor=uri((A/'landscape/bark-color.jpg').read_bytes(),'image/jpeg'),barkNormal=uri((A/'landscape/bark-normal.jpg').read_bytes(),'image/jpeg'))
assets.update({key:uri((A/('landscape/asphalt-clean-'+channel+'.jpg')).read_bytes(),'image/jpeg') for key,channel in [('asphaltColor','color'),('asphaltNormal','normal'),('asphaltOrm','orm')]})
assets.update({key:uri((A/('vehicles/'+name+'.glb')).read_bytes(),'model/gltf-binary') for key,name in [('vehicleSedan','sedan'),('vehicleSedanLod','sedan-lod'),('vehicleSuv','suv'),('vehicleSuvLod','suv-lod')]})
assets['indirectLighting']=[{**e,'uri':uri((A/('lighting/'+e['file'])).read_bytes(),'image/png')}for e in json.loads((A/'lighting/manifest.json').read_text(encoding='utf-8'))['entries']]
assets['vehicleLayout']=json.loads((A/'vehicles/layout.json').read_text(encoding='utf-8'))
config=json.loads((S/'pois.json').read_text(encoding='utf-8'));ids=[p['id'] for p in config['pois']];assert len(ids)==len(set(ids));assert set(config['tour'])<=set(ids)
html=(S/'shell.html').read_text(encoding='utf-8').replace('<head>', '<head>\n<!--\n'+(S/'vendor/LICENSE').read_text(encoding='utf-8')+'\n-->')
for key,value in {'STYLE':(S/'style.css').read_text(encoding='utf-8')+'\n'+(S/'office.css').read_text(encoding='utf-8'),'OFFICE_MAPS':json.dumps([uri((A/('office-'+n)).read_bytes(),'image/png' if n.endswith('png') else 'image/jpeg') for n in ('light.jpg','reflection.jpg','surfaces.png','east.jpg','west.jpg','reception.jpg','meeting.jpg')]),'OFFICE':base64.b64encode((A/'office.bin.gz').read_bytes()).decode(),'IMPORTS':json.dumps({'imports':mods}),'CONFIG':json.dumps(config,ensure_ascii=False).replace('<','\\u003c'),'ASSETS':json.dumps(assets),'LANDSCAPE':(A/'landscape-layout.json').read_text(encoding='utf-8').replace('<','\\u003c'),'MODEL':base64.b64encode((A/'campus.glb').read_bytes()).decode(),'QUALITY':base64.b64encode((A/'b1-quality-entrance.glb').read_bytes()).decode(),'FLOORS':base64.b64encode((A/'floors.glb').read_bytes()).decode(),'APP':(S/'app.js').read_text(encoding='utf-8')}.items():html=html.replace('/*'+key+'*/',value)
html=html.replace('<head>', '<head><!-- Weather source: https://github.com/OpenThree/3dgs-weather ; GPL-3.0. See licenses/3dgs-weather and src/weather*.js. -->')
out=D/'园区交互导览.html';out.write_text(html,encoding='utf-8');print(out,'bytes:',out.stat().st_size)
