"""Prepare the static GitHub Pages site from the current sources."""
from pathlib import Path
import shutil
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
subprocess.run([sys.executable, 'build.py'], cwd=root, check=True)
site = root / '_site'
site.mkdir(exist_ok=True)
for name in ['index.html', '园区交互导览.html']:
    shutil.copy2(root / name, site / name)
for name in ['assets/references', 'vr-platform', 'licenses']:
    shutil.copytree(root / name, site / name, dirs_exist_ok=True)
(site / '.nojekyll').touch()
print('Pages site prepared', sum(p.stat().st_size for p in site.rglob('*') if p.is_file()), 'bytes')
