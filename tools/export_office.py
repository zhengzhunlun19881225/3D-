"""Blender 4.1: blender -b Office.blend --python-exit-code 1 -P tools/export_office.py"""
import bpy, gzip, json, struct, hashlib
from collections import defaultdict, Counter
from pathlib import Path
import numpy as np

root = Path(__file__).resolve().parents[1]
scene = next(s for s in bpy.data.scenes if s.name.startswith('02 '))
bpy.context.window.scene = scene
# Reduce sweep tessellation, keep the original paths.
for curve in bpy.data.curves:
    if curve.bevel_depth:
        curve.bevel_resolution = 0
        curve.resolution_u = 2
dg = bpy.context.evaluated_depsgraph_get()
materials = list(bpy.data.materials)
palette = [[m.name, *[round(v,4) for v in m.diffuse_color[:3]]] for m in materials]
ids = {m.name:i for i,m in enumerate(materials)}
cache = {}
groups = defaultdict(list)
boxes = set()
cost = Counter()
cameras = {}
lenses = {}
atlas=json.loads((root/'checks/office-layout.json').read_text(encoding='utf8'))
doors={}
def project_light(key,normals,v,buf):
    for axis,sign,i,j,x,y,w,h,l,b,r,t in atlas['layout'].get(key,[]):
        mask=np.repeat(normals[:,axis]*sign>.99,3)
        if not mask.any():continue
        uv=np.column_stack((x+np.clip((v[mask,i]-l)/(r-l),0,1)*w,y+np.clip((v[mask,j]-b)/(t-b),0,1)*h))
        buf[mask,10:14]=np.rint(uv*65535/atlas['size']).astype('<u2').view('u1')

def geometry(obj, name):
    mesh = obj.original.data if obj.original.type == 'MESH' else obj.to_mesh()
    mats = [ids[m.name] if m else 0 for m in mesh.materials] or [0]
    pos = np.empty((len(mesh.vertices),3),np.float32)
    mesh.vertices.foreach_get('co',pos.ravel())
    mesh.calc_loop_triangles()
    n = len(mesh.loop_triangles)
    idx = np.empty((n,3),np.int32)
    mesh.loop_triangles.foreach_get('vertices',idx.ravel())
    mid = np.empty(n,np.int32)
    mesh.loop_triangles.foreach_get('material_index',mid)
    def grid(rows,cols,s,t):
        a = np.array([i*cols+j for i in range(0,rows-1,s) for j in range(0,cols-1,t)])[:,None]
        return np.concatenate((a+[0,t,s*cols+t],a+[0,s*cols+t,s*cols]))
    if name=='心形叶片' and len(pos)==91:
        idx = grid(13,7,3,2)
    elif name in ('曲面叶片','佛焰苞') and len(pos)==561:
        idx = grid(33,17,2 if name=='佛焰苞' else 4,2 if name=='佛焰苞' else 4)[:,::-1]
    elif name=='独立键帽' and len(pos)%44==0:
        # Maintain individual keys without tessellating the tiny fillets.
        keys=pos.reshape(-1,44,3)
        corners=np.array([[0,0,1],[1,0,1],[1,1,1],[0,1,1],[0,0,0],[1,0,0],[1,1,0],[0,1,0]])
        pos=(keys.min(1)[:,None,:]+np.ptp(keys,axis=1)[:,None,:]*corners).reshape(-1,3)
        faces=[[0,1,2],[0,2,3],[0,4,5],[0,5,1],[1,5,6],[1,6,2],[2,6,7],[2,7,3],[3,7,4],[3,4,0]]
        idx=(np.arange(len(keys))[:,None,None]*8+faces).reshape(-1,3)
    elif name=='透气网背' and len(pos)==693:
        idx = grid(21,33,5,8)
    elif len(mats)==1 and len(pos)%2==0 and len(pos)!=88 and len(pos)>=32 and len(mesh.polygons)==len(pos)//2+2:
        # Resample cylinder rings.
        k = len(pos)//2
        a = np.arange(0,k,max(1,k//(25 if name in ('筒形花盆','明装射灯','高盆','花盆','白色圆桌') else 10)))
        b = np.roll(a,-1)
        idx = np.concatenate([np.stack(v,axis=1) for v in [(a,b,b+k),(a,b+k,a+k),(a*0,b,a),(a*0+k,a+k,b+k)]])
    elif len(idx)>110 and len(mats)==1 and name in ('软包坐垫','鼠标','无线鼠标','红掌花','扶手架','背框立柱','背框包边','腰托支架','五星支撑','万向轮','脚轮支架'):
        cell = np.maximum(np.ptp(pos,axis=0)/[7,7,6],.009)
        _,keep,remap = np.unique(np.rint(pos/cell),axis=0,return_index=True,return_inverse=True)
        idx = keep[remap[idx]]
        idx = idx[(idx[:,0]!=idx[:,1]) & (idx[:,1]!=idx[:,2]) & (idx[:,0]!=idx[:,2])]
    v = pos[idx]
    cross = np.cross(v[:,1]-v[:,0], v[:,2]-v[:,0])
    normal = cross/np.maximum(np.linalg.norm(cross,axis=1,keepdims=True),1e-12)
    leaf_uv=None
    if name in ('曲面叶片','佛焰苞'):
        indices=idx.ravel()
        leaf_uv=np.column_stack(((indices//17)/32.,(indices%17)/16.))
    if name in ('曲面叶片','佛焰苞','盆体凸纹','盆沿','五星支撑','背框包边','腰托支架','扶手架','背框立柱','透气网背','弧面座椅','软包靠背'):
        smooth=np.empty_like(pos)
        mesh.vertices.foreach_get('normal',smooth.ravel())
        normal=smooth[idx].reshape(-1,3)
    if obj.original.type=='CURVE': obj.to_mesh_clear()
    labels = np.array(mats)[mid] if len(mats)>1 else np.full(len(v),mats[0])
    return v.reshape(-1,3), normal, labels, palette[mats[0]][0], leaf_uv

for item in dg.object_instances:
    obj = item.object
    mat = item.matrix_world
    if obj.type == 'CAMERA':
        forward = -mat.col[2].xyz
        lenses[obj.name[0]]=round(obj.data.lens,2)
        cameras[obj.name[0]] = [round(v,4) for v in (*mat.translation,*forward)]
        continue
    if obj.type not in ('MESH','CURVE') or obj.hide_render: continue
    name = obj.name.split('.')[0]
    if name in ('走线盖边圈','螺丝槽','地线孔','键帽'): continue
    # Put each accessible door and its hardware in a separate movable batch.
    door=0
    if name in ('平开门','智能门牌','门禁屏','把手') and (mat.translation.y>29 or 7.42<mat.translation.x<7.8 or 9.3<mat.translation.y<10):
        parent=obj.original.parent
        if parent.name not in doors:
            center=next(o for o in parent.children if o.name.startswith('平开门'))
            loc=center.matrix_world.translation
            tangent=parent.matrix_world.col[0]
            direction=-1 if center.location.x<1 else 1
            doors[parent.name]=[len(doors)+1,loc.x,loc.y,tangent.x*direction,tangent.y*direction]
        door=doors[parent.name][0]
    if obj.name not in cache: cache[obj.name] = geometry(obj,name)
    p,n,m,material,leaf_uv = cache[obj.name]
    if not len(p): continue
    transform = np.asarray(mat)[:3,:]
    v = p@transform[:,:3].T + transform[:,3]
    lo,hi = v.min(axis=0),v.max(axis=0)
    dx,dy,dz = hi-lo
    if max(dx,dy,dz)<.036 and name not in ('穿线口','下边框标记','圆锁','夹座螺丝','轮毂','扶手铆钉'): continue
    if not door and lo[2]<1.8 and hi[2]>.115 and name not in ('内置百叶','心形叶片','竖框','卷帘遮阳','卷帘下杆','门禁屏','智能门牌','观察窗','暗踢脚','踢脚线','把手','键盘','透气网背','扶手架','扶手软垫','脚轮支架','万向轮','五星支撑','轮轴','背框立柱','背框包边','腰托横杠','腰托支架'):
        if (min(dx,dy)>.19 and lo[2]<.77 or max(dx,dy)>.39 and dz>.65 or name in ('双玻隔断','隔墙','结构柱','竖向金属框','高盆','软包坐垫')) and name!='窗外漫射光':
            boxes.add(tuple(round(float(q),3) for q in (*lo[:2],*hi[:2],lo[2],hi[2])))
    center = (hi+lo)*.5
    tile = (int(center[0]//5), int(center[1]//5)) if max(dx,dy)<8 else (-1,-1)
    transparent = 3 if name=='透气网背' else 2 if material=='磨砂膜' else int(material in ('隔断玻璃','钢化玻璃 · 清透边缘'))
    normals = n@np.linalg.inv(transform[:,:3])
    normals /= np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-10)
    # Interleaved millimetre XYZ, signed normal, palette index.
    buf = np.zeros((len(v),14),dtype=np.uint8)
    buf[:,:6] = np.clip(np.rint((v-[16,21,0])*1000),-32767,32767).astype('<i2').view('u1')
    buf[:,6:9] = np.round((normals if len(normals)==len(v) else np.repeat(normals,3,axis=0))*127).astype('i1')
    buf[:,9] = np.repeat(m,3)
    key=obj.name+'@'+','.join(str(round(q*1000)) for q in mat.translation)
    if name in ('灰蓝条形地毯','前厅石材','地面','展示厅地面'):key='floor'
    if leaf_uv is not None:
        buf[:,10:14]=np.rint(leaf_uv*65535).astype('<u2').view('u1')
    elif len(normals)*3==len(v):
        project_light(key,normals,v,buf)
    groups[transparent,door,*tile].append(buf.tobytes())
    cost[name] += len(v)//3

chunks = [(k[0],k[1],b''.join(parts)) for k,parts in sorted(groups.items())]
header = json.dumps(dict(palette=palette,boxes=sorted(boxes),cameras=cameras,lenses=lenses,
    sourceHash=hashlib.sha256(Path(bpy.data.filepath).read_bytes()).hexdigest(),
    doors=list(doors.values()),chunks=[[t,len(data)//14,d] for t,d,data in chunks]),ensure_ascii=False,separators=(',',':')).encode()
path = root/'assets/office.bin.gz'
with gzip.open(path,'wb',compresslevel=5) as f:
    f.write(struct.pack('<I',len(header)))
    f.write(header)
    for _,_,data in chunks: f.write(data)
print('Triangles',sum(cost.values()),cost.most_common(15),'bytes',path.stat().st_size,'boxes',len(boxes))
print(cameras)

