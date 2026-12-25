"""Verify that all office views can be reached on foot from the main aisle."""
import gzip,json,struct
from collections import deque
from pathlib import Path
import numpy as np
with gzip.open(Path(__file__).resolve().parents[1]/'assets/office.bin.gz') as f:
    info=json.loads(f.read(struct.unpack('<I',f.read(4))[0]))
scale=20
grid=np.ones((33*scale,int(42.5*scale)),bool)
for l,b,r,t,*_ in info['boxes']:
    i,j=max(0,int((l-.24)*scale)),max(0,int((b-.24)*scale))
    sub=grid[i:int((r+.24)*scale)+1,j:int((t+.24)*scale)+1]
    x,y=np.ogrid[i:i+sub.shape[0],j:j+sub.shape[1]]
    x=x/scale;y=y/scale
    sub[(x-x.clip(l,r))**2+(y-y.clip(b,t))**2<.205**2]=False
grid[:8]=grid[-8:]=False
grid[:,:8]=grid[:,-8:]=False
spots={k:(round(p[0]*scale),round(p[1]*scale)) for k,p in info['cameras'].items()}
queue=deque([spots['C']])
seen=set(queue)
while queue:
    x,y=queue.popleft()
    for q in [(x-1,y),(x,y+1),(x+1,y),(x,y-1)]:
        if q not in seen and grid[q]:
            seen.add(q)
            queue.append(q)
print('Connected area',len(seen)/scale**2,'m2')
print('Reachable', {k:p in seen for k,p in spots.items()})
assert all(p in seen for p in spots.values())

