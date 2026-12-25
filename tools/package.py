"""Build and verify the self-contained campus release archive."""
import gzip
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys
from zipfile import ZipFile, ZIP_DEFLATED

root=Path(__file__).resolve().parents[1]
out=root/'dist'
out.mkdir(exist_ok=True)
zip_path=out/'Guangxin-Campus-v1.0.0.zip'
def digest(data):
    return hashlib.sha256(data).hexdigest()

with gzip.open(root/'assets/office.bin.gz') as model:
    info=json.loads(model.read(struct.unpack('<I',model.read(4))[0]))
assert info['sourceHash']==digest((root/'Office.blend').read_bytes()),'Export the updated Office.blend first'
assert set(info['cameras'])==set('CDEFGHIJ')
subprocess.run([sys.executable,'build.py'],cwd=root,check=True)
entries=['.gitattributes','.gitignore','README.md','Office.blend','build.py','index.html','园区交互导览.html','vr-platform/VR全景平台.html']
for folder in ['assets','src','licenses','checks','tools']:
    for path in sorted((root/folder).rglob('*')):
        if not path.is_file():continue
        name=path.relative_to(root).as_posix()
        if name.startswith('src/vendor/cesium/') or name=='src/cesium-mode.js':continue
        if name.startswith('assets/vehicles/') and path.suffix in ('.png','.blend'):continue
        if folder in ('checks','tools') and path.suffix not in ('.py','.cjs'):continue
        entries.append(name)
manifest={}
with ZipFile(zip_path,'w',compression=ZIP_DEFLATED,compresslevel=5) as archive:
    for name in entries:
        manifest[name]=digest((root/name).read_bytes())
        archive.write(root/name,name)
    archive.writestr('SHA256SUMS.txt',''.join(f'{sha}  {name}\n' for name,sha in manifest.items()))
with ZipFile(zip_path) as archive:
    assert len(archive.namelist())==len(manifest)+1
    for name,sha in manifest.items():
        assert digest(archive.read(name))==sha,name
checksum=digest(zip_path.read_bytes())
zip_path.with_suffix('.zip.sha256').write_text(checksum+'  '+zip_path.name+'\n',encoding='ascii')
print(zip_path,len(manifest),'verified',zip_path.stat().st_size,checksum)

