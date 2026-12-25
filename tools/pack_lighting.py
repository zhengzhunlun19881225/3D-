"""Encode Cycles float irradiance and tileable material fields for WebGL."""
from pathlib import Path
import json
import numpy as np
from PIL import Image
root=Path(__file__).resolve().parents[1]
flux=np.load(root/'checks/irradiance.npy')
# Filter Monte Carlo variance, keeping the hard contact shadows.
for i in range(2):
    for axis in (0,1):
        near,far=np.roll(flux,1,axis),np.roll(flux,-1,axis)
        flux=(near+2*flux+far)*.25
# Broad, low-frequency illumination on ceiling and walls. Clamp the
# filter to each face so that separate UV islands never contaminate one another.
atlas=json.loads((root/'checks/office-layout.json').read_text(encoding='utf8'))
for key,faces in atlas['layout'].items():
    if not key.startswith(('顶面','平顶','隔墙','核心筒','结构柱','卷帘','背景墙分格')):continue
    for _,_,_,_,x,y,w,h,*_ in faces:
        a=flux[y:y+h,x:x+w]
        for axis in (0,1):
            for radius in (2,3):
                pad=[(0,0)]*3
                pad[axis]=(radius+1,radius)
                sums=np.cumsum(np.pad(a,pad,mode='edge'),axis=axis)
                a[:]=np.diff(np.stack([sums.take(np.arange(a.shape[axis])+i,axis=axis)
                    for i in (0,radius*2+1)]),axis=0)[0]/(2*radius+1)
Image.fromarray(np.uint8(np.sqrt(np.clip(flux/9,0,1))*255)).save(root/'assets/office-light.jpg',quality=96,subsampling=0)
rng=np.random.default_rng(231)
n=768
def field(x,y):
    src=rng.normal(size=(y,x))
    def interpolate(a,count,axis):
        s=np.arange(n)*count/n
        j=s.astype(int)
        weight=s-j
        weight=weight*weight*(3-2*weight)
        if axis==0:weight=weight[:,None]
        return np.take(a,j,axis=axis)*(1-weight)+np.take(a,(j+1)%count,axis=axis)*weight
    return interpolate(interpolate(src,x,1),y,0)
# Each channel represents a separate one-metre procedural material.
rug=.25*field(5,54)+.25*field(17,127)+.25*field(60,350)+.26*field(266,700)+.36*field(n,n)
grain=.37*field(2,54)+.23*field(5,155)+.18*field(11,411)+.17*field(110,693)+.13*field(n,n)
marble=.51*field(4,4)+.24*field(8,7)+.13*field(24,26)+.06*field(70,68)
tex=np.stack([rug,grain,marble],axis=-1)
Image.fromarray(np.uint8(np.clip(tex*.32+.5,0,1)*255)).save(root/'assets/office-surfaces.png')

