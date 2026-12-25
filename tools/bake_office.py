"""Bake irradiance on an atlas of virtual receiver planes, with the full source scene as occluders."""
import bpy, math, json, sys
import numpy as np
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parents[1]
scene=next(s for s in bpy.data.scenes if s.name.startswith('02 '))
bpy.context.window.scene=scene
scene.frame_set(1)
pref=bpy.context.preferences.addons['cycles'].preferences
pref.compute_device_type='OPTIX'
pref.refresh_devices()
gpu=False
for dev in pref.devices:
    dev.use=dev.type=='OPTIX'
    gpu |= dev.use
scene.cycles.device='GPU' if gpu else 'CPU'
scene.cycles.samples=32 if '--probe' in sys.argv else 128
scene.cycles.use_adaptive_sampling=False
scene.cycles.max_bounces=5
scene.cycles.diffuse_bounces=3
scene.cycles.glossy_bounces=2
scene.cycles.use_denoising=True
scene.render.engine='CYCLES'
scene.cycles.sample_clamp_indirect=3
print('device',scene.cycles.device,flush=True)
if '--probe' in sys.argv:
    cam=scene.camera
    cam.data.type='PANO'
    cam.data.panorama_type='EQUIRECTANGULAR'
    cam.rotation_euler=(math.pi/2,0,0)
    cam.location=(12.02,35.62,1.32)
    scene.render.resolution_x=1536
    scene.render.resolution_y=768
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='JPEG'
    scene.render.image_settings.quality=93
    for zone,loc in [('reflection',(12.02,35.62,1.32)),('east',(25.37,31.02,1.32)),('west',(6.9,21.82,1.32)),('reception',(25.18,12.,1.5)),('meeting',(12.9,32.,1.42))]:
        cam.location=loc
        scene.render.filepath=str(root/'assets'/('office-'+zone+'.jpg'))
        bpy.ops.render.render(write_still=True)
    sys.exit()
# Each island stores its planar world projection and pixel density.
faces=[]
def receiver(key,lo,hi,axis,sign,density):
    i,j=(axis+1)%3,(axis+2)%3
    if hi[i]-lo[i]<.045 or hi[j]-lo[j]<.045:return
    a=lo.copy()
    a[axis]=(hi if sign>0 else lo)[axis]+sign*.0014
    b=a.copy();b[i]=hi[i]
    c=b.copy();c[j]=hi[j]
    d=a.copy();d[j]=hi[j]
    faces.append((key,axis,sign,i,j,[a,b,c,d],density))

receiver('floor',[0,0,.008],[33,42.5,.008],2,1,48)
dg=bpy.context.evaluated_depsgraph_get()
for it in dg.object_instances:
    o=it.object
    if o.original.type!='MESH' or o.hide_render or len(o.original.data.vertices)!=8: continue
    name=o.name.split('.')[0]
    if name in ('窗外漫射光','楼板','前厅石材','地面','展示厅地面','楼宇核心区 · 内部未拍摄','核心区封面','双玻隔断','内置百叶','未入镜空间 · 外轮廓','平开门'):continue
    m=it.matrix_world
    points=[m@Vector(p) for p in o.bound_box]
    lo=list(map(min,zip(*points)));hi=list(map(max,zip(*points)))
    if hi[2]<.03 or lo[2]>3.44:continue
    key=o.name+'@'+','.join(str(round(q*1000)) for q in m.translation)
    dims=[hi[i]-lo[i] for i in range(3)]
    vertical=max(dims[0:2])>.31 and dims[2]>.23
    for axis in range(3):
        if axis==2:
            if dims[0]*dims[1]<.048:continue
            if lo[2]>2.5:
                receiver(key,lo,hi,2,-1,16)
            elif hi[2]<2.4:
                receiver(key,lo,hi,2,1,96 if '台面' in name else 46)
                if lo[2]>.35: receiver(key,lo,hi,2,-1,14)
        elif vertical and dims[1-axis]>.115:
            for sign in [-1,1]:
                if name=='卷帘遮阳' and ((sign==1 and lo[axis]>5) or (sign==-1 and hi[axis]<5)):continue
                receiver(key,lo,hi,axis,sign,23 if dims[2]>1.5 else 32)

def pack(factor):
    items=[]
    for key,axis,sign,i,j,P,ppm in faces:
        w,h=[max(3,math.ceil((P[2][k]-P[0][k])*ppm*factor)) for k in (i,j)]
        items.append((w,h,key,axis,sign,i,j,P))
    x=y=row=0
    islands=[]
    for w,h,*args in sorted(items,key=lambda a:-a[1]):
        if x+w+8>size:y+=row;x=row=0
        if y+h+8>size:return
        islands.append((x+4,y+4,w,h,*args))
        row=max(row,h+8);x+=w+8
    return islands

size=3072
factor=1.
while not (islands:=pack(factor)):factor*=.955
print('Islands',len(islands),'density',factor,flush=True)
verts=[];polys=[];uvs=[];layout={}
for x,y,w,h,key,axis,sign,i,j,P in islands:
    idx=len(verts)
    order=[0,1,2,3] if sign==1 else [0,3,2,1]
    verts.extend(P)
    polys.append([idx+k for k in order])
    uv=[((x+u*w)/size,(y+v*h)/size) for u,v in [(0,0),(1,0),(1,1),(0,1)]]
    uvs.extend([uv[k] for k in order])
    layout.setdefault(key,[]).append([axis,sign,i,j,x,y,w,h,P[0][i],P[0][j],P[2][i],P[2][j]])
mesh=bpy.data.meshes.new('Office light receivers')
mesh.from_pydata(verts,[],polys)
mesh.update()
uv=mesh.uv_layers.new(name='Lightmap')
uv.data.foreach_set('uv',np.array(uvs,dtype=np.float32).ravel())
obj=bpy.data.objects.new('Irradiance',mesh)
scene.collection.objects.link(obj)
for k in ('shadow','diffuse','glossy','transmission','volume_scatter'):
    setattr(obj,'visible_'+k,False)
mat=bpy.data.materials.new('Lightmap')
mat.use_nodes=True
img=bpy.data.images.new('Office Irradiance',width=size,height=size,float_buffer=True,alpha=False)
img.colorspace_settings.name='Non-Color'
node=mat.node_tree.nodes.new('ShaderNodeTexImage')
node.image=img
mat.node_tree.nodes.active=node
mesh.materials.append(mat)
bpy.ops.object.select_all(action='DESELECT')
obj.select_set(True)
bpy.context.view_layer.objects.active=obj
scene.render.bake.use_selected_to_active=False
scene.render.bake.margin_type='EXTEND'
scene.render.bake.margin=4
(root/'checks/office-layout.json').write_text(json.dumps(dict(size=size,layout=layout)),encoding='utf8')
bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=4,margin_type='EXTEND')
p=np.empty(size*size*4,np.float32)
img.pixels.foreach_get(p)
p=p.reshape(size,size,4)[:,:,:3]
np.save(root/'checks/irradiance.npy',p)
print('stats',np.percentile(p,[10,25,50,75,90,99,100]),flush=True)

