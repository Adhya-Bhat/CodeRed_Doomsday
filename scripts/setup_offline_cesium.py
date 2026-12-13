"""Download CesiumJS once into web/vendor/cesium so the dashboard runs with no internet.
(The project zip already includes it; use this only if that folder is missing.)

    python scripts/setup_offline_cesium.py
"""
import io
import os
import shutil
import tarfile
import urllib.request

VERSION = "1.148.1"
URL = f"https://registry.npmjs.org/cesium/-/cesium-{VERSION}.tgz"
DEST = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web", "vendor", "cesium")

print(f"Downloading CesiumJS {VERSION} ...")
data = urllib.request.urlopen(URL).read()
prefix = "package/Build/Cesium/"
if os.path.exists(DEST):
    shutil.rmtree(DEST)
with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
    for m in tar.getmembers():
        if m.name.startswith(prefix) and m.isfile():
            rel = m.name[len(prefix):]
            out = os.path.normpath(os.path.join(DEST, rel))
            if not out.startswith(DEST):
                continue
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with tar.extractfile(m) as src, open(out, "wb") as dst:
                dst.write(src.read())
print(f"Done: {DEST}")
