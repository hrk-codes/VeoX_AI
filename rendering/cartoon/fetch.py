"""fetch.py target · gets RIFE, the program that draws in-between frames, for Windows with any Vulkan graphics chip.

The release holds every model ever made (827 MB). Only the needed 17 MB are read from it, and each file is checked.
RIFE ncnn Vulkan is MIT licensed: https://github.com/TNTwise/rife-ncnn-vulkan
"""

import hashlib, io, sys, urllib.request, zipfile
from pathlib import Path

URL = "https://github.com/TNTwise/rife-ncnn-vulkan/releases/download/20250112/windows.zip"
ROOT = "rife-ncnn-vulkan-refs/heads/master-windows/"
FILES = {
    "LICENSE": "de18cbedb0c3b0d1eeb9ccac3988cdf69c21fa89039cd97dd8846cb68f661f81",
    "rife-ncnn-vulkan.exe": "ddee627a5342e6ac4456625921b8d5ff52c2b459102c1c220106623ae358725a",
    "rife-v4.22-lite/flownet.bin": "792da5d62937199886bf8bb781ab8e0eddf663854d57e4a43cd7b32e4e81b29b",
    "rife-v4.22-lite/flownet.param": "f52fd053ed743123831a611c80900cafdce55680a7953d3de52ac2d9d8be8ca2",
    "vcomp140.dll": "036b9b3f7ece8dfd48aeccd77113721c5305043aaa9c64d1e72812252727aa7c",
}


class Remote(io.RawIOBase):
    """A file on a server, read in pieces."""

    def __init__(self, url):
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60) as r:
            self.url, self.size, self.at = r.url, int(r.headers["Content-Length"]), 0

    def seekable(self):
        return True

    def readable(self):
        return True

    def seek(self, offset, whence=0):
        self.at = offset + (0, self.at, self.size)[whence]
        return self.at

    def tell(self):
        return self.at

    def readinto(self, buffer):
        end = min(self.size, self.at + len(buffer))
        if end <= self.at:
            return 0
        request = urllib.request.Request(self.url, headers={"Range": f"bytes={self.at}-{end - 1}"})
        with urllib.request.urlopen(request, timeout=120) as r:
            if r.status != 206:
                raise OSError("the server sends only whole files")
            data = r.read()
        buffer[: len(data)] = data
        self.at += len(data)
        return len(data)


target = Path(sys.argv[1])
with zipfile.ZipFile(io.BufferedReader(Remote(URL), 1 << 20)) as archive:
    found = {name: archive.read(ROOT + name) for name in FILES}
for name, data in found.items():
    if hashlib.sha256(data).hexdigest() != FILES[name]:
        sys.exit(f"{name} is not the checked file")
for name, data in found.items():
    (target / name).parent.mkdir(parents=True, exist_ok=True)
    (target / name).write_bytes(data)
print("In-between frames: ready")
