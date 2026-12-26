"""Prepare the static GitHub Pages site from the current sources."""
from pathlib import Path
import shutil
import subprocess
import sys
import base64
import hashlib
import re
import gzip

root = Path(__file__).resolve().parents[1]
subprocess.run([sys.executable, 'build.py'], cwd=root, check=True)
site = root / '_site'
site.mkdir(exist_ok=True)
for name in ['index.html', '园区交互导览.html']:
    shutil.copy2(root / name, site / name)
data_dir = site / 'data'
data_dir.mkdir(exist_ok=True)
html = (site / '园区交互导览.html').read_text(encoding='utf-8')
for identifier, asset in [('model', 'campus.glb'), ('floor', 'floors.glb'), ('quality', 'b1-quality-entrance.glb'), ('office', 'office.bin.gz')]:
    source = root / 'assets' / asset
    if asset.endswith('.glb'):
        asset += '.gz'
        (data_dir / asset).write_bytes(gzip.compress(source.read_bytes(), compresslevel=6, mtime=0))
    else:
        shutil.copy2(source, data_dir / asset)
    html, count = re.subn(r'(<script id="' + identifier + r'-data" type="application/octet-stream")[^>]*>[^<]*</script>', r'\1 data-src="./data/' + asset + '"></script>', html)
    assert count == 1, identifier

extensions = {'text/javascript': 'js', 'image/jpeg': 'jpg', 'image/png': 'png', 'model/gltf-binary': 'glb'}
def externalize(match):
    mime, encoded = match.groups()
    data = base64.b64decode(encoded, validate=True)
    filename = hashlib.sha256(data).hexdigest()[:24] + '.' + extensions[mime]
    (data_dir / filename).write_bytes(data)
    return './data/' + filename
html = re.sub(r'data:([^;,]+);base64,([A-Za-z0-9+/=]+)', externalize, html)
(site / '园区交互导览.html').write_text(html, encoding='utf-8')
for name in ['assets/references', 'vr-platform', 'licenses']:
    shutil.copytree(root / name, site / name, dirs_exist_ok=True)
(site / '.nojekyll').touch()
print('Pages site prepared', sum(p.stat().st_size for p in site.rglob('*') if p.is_file()), 'bytes')
