"""Reproduce the Stage 01 evidence only. Run with Python 3.12 -I -B."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SOURCES = ROOT / ".research" / "sources"
PINS = json.loads((HERE / "pins.json").read_text())
REGISTRY = json.loads((HERE / "registry.json").read_text())


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def output(*args):
    return subprocess.check_output(args, text=True, encoding="utf-8", errors="replace").strip()


def git(folder, *args):
    return output("git", "-C", str(folder), *args)


def restore(pin, folder, url):
    # Only populate missing directories. Never reset or overwrite an existing tree.
    folder.mkdir(parents=True)
    git(folder, "init", "-q")
    git(folder, "config", "core.autocrlf", "false")
    git(folder, "config", "core.longpaths", "true")
    git(folder, "remote", "add", "origin", url)
    git(folder, "sparse-checkout", "set", "--cone", *pin["folders"])
    refs = [pin["commit"]]
    if pin["tag"]:
        refs.append("+refs/tags/{0}:refs/tags/{0}".format(pin["tag"]))
    git(folder, "fetch", "-q", "--depth=1", "--filter=blob:none", "--no-tags", "origin", *refs)
    git(folder, "checkout", "-q", "--detach", pin["commit"])
    if folder.name == "three.js":
        git(folder, "show", "r187:src/loaders/LoadingManager.js")


def inspect(pin, fetch):
    name = pin["repo"].split("/")[-1]
    folder = SOURCES / name
    url = "https://github.com/" + pin["repo"] + ".git"
    if fetch and not folder.exists():
        restore(pin, folder, url)
    require((folder / ".git").is_dir(), f"Missing {folder}. Use --fetch to restore.")
    require(git(folder, "remote", "get-url", "origin") == url, f"{name} origin changed")
    head = git(folder, "rev-parse", "HEAD")
    require(head == pin["commit"], f"{name} wrong HEAD {head}")
    require(not git(folder, "status", "--porcelain"), f"{name} has changes. Inspect git status.")
    print(f"\n{url}  [{pin['branch']} snapshot]\n  {head}  {git(folder, 'log', '-1', '--format=%cI')}")
    if pin["tag"]:
        tag = git(folder, "rev-parse", pin["tag"] + "^{commit}")
        require(tag == pin["tagCommit"], f"{name} tag changed")
        print(f"  {pin['tag']} -> {tag}")
    license_text = (folder / pin["licenseFile"]).read_text(encoding="utf-8").strip()
    print(f"  {pin['licenseFile']} | {pin['license']} | {license_text.splitlines()[0]}")
    if name == "OpenMontage":
        version = re.search(r'version="([^"]+)"', (folder / "setup.py").read_text()).group(1)
        deps = [line.split("#")[0].strip() for line in (folder / "requirements.txt").read_text(encoding="utf-8").splitlines()]
        print("  setup.py", version, "|", " ".join(filter(None, deps)))
    if name == "FFmpeg":
        print("  RELEASE", (folder / "RELEASE").read_text().strip(), "| optional libraries depend on configure")
    if name == "three.js":
        print(" ", (folder / "src/constants.js").read_text(encoding="utf-8").splitlines()[0])
    for path in [folder / "package.json", folder / "remotion-composer/package.json",
                 *sorted((folder / "packages").glob("*/package.json"))]:
        if not path.is_file():
            continue
        pkg = json.loads(path.read_text(encoding="utf-8"))
        if not pkg.get("version"):
            continue
        print(" ", pkg["name"], pkg["version"], "| Node", pkg.get("engines", {}).get("node", "unspecified"))
        for key in ("dependencies", "peerDependencies", "optionalDependencies"):
            if pkg.get(key):
                print("   ", key, " ".join(k + "@" + v for k, v in pkg[key].items()))


def check_archive(pkg):
    # Compare compressed bytes with the captured registry integrity, never install or extract.
    require(pkg["tarball"].startswith("https://registry.npmjs.org/"), "Unexpected registry")
    with urlopen(pkg["tarball"], timeout=60) as response:
        data = response.read()
    digest = "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()
    require(digest == pkg["integrity"], f"Integrity mismatch {pkg['name']}")
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        meta = json.load(archive.extractfile("package/package.json"))
        for key in ("name", "version", "dependencies", "license"):
            require(meta.get(key) == pkg.get(key), f"Metadata mismatch {pkg['name']} {key}")
        notices = [x for x in archive.getnames() if re.fullmatch(r"package/(licen[cs]e|notice)(\..*)?", x, re.I)]
        titles = [archive.extractfile(x).read().decode("utf-8").strip().splitlines()[0] for x in notices]
    print(f"  PASS SHA512 + manifest {pkg['name']}@{pkg['version']} | {len(data)} bytes | root notices {titles}")


def probes():
    import importlib.metadata
    for key in ("PyYAML", "jsonschema"):
        print(key, importlib.metadata.version(key))
    sys.path.insert(0, str(SOURCES / "OpenMontage"))
    from lib.pipeline_loader import load_pipeline, get_stage_order
    from lib.checkpoint import CheckpointValidationError, write_checkpoint

    pipeline = "animated-explainer"
    stages = get_stage_order(load_pipeline(pipeline))
    require(stages == "research proposal script scene_plan assets edit compose publish".split(), "Stage order changed")
    print("PASS OpenMontage schema + order", " > ".join(stages))
    with tempfile.TemporaryDirectory(dir=SOURCES.parent) as tmp:
        for status, reason in [("completed", "GATE VIOLATION"), ("awaiting_human", "PREREQUISITE VIOLATION")]:
            try:
                write_checkpoint(Path(tmp), "probe", "proposal", status, {}, pipeline_type=pipeline)
            except CheckpointValidationError as e:
                require(reason in str(e), str(e))
                print("PASS OpenMontage rejected proposal", status, "|", reason)
            else:
                raise RuntimeError(f"Unexpected checkpoint acceptance {status}")
    module = subprocess.check_output(["git", "-C", SOURCES / "three.js", "show", "r187:src/loaders/LoadingManager.js"])
    print("Running source-only Node checks", flush=True)
    subprocess.run(["node", "--permission", f"--allow-fs-read={HERE}",
                    f"--allow-fs-read={SOURCES / 'hyperframes'}", f"--allow-fs-read={SOURCES / 'three.js'}",
                    HERE / "probe.mjs"], input=module, check=True)


def check_links():
    content = (ROOT / "docs" / "UPSTREAM_SOURCES.md").read_text(encoding="utf-8")
    links = re.findall(r"https://github.com/([^/]+/[^/]+)/blob/([0-9a-f]{40})/([^#)\s]+)#L(\d+)(?:-L(\d+))?", content)
    counts = {p["repo"]: 0 for p in PINS}
    for repo, commit, path, start, end in links:
        pin = next(p for p in PINS if p["repo"] == repo)
        require(commit == pin["commit"], f"Stale reference to {path}")
        lines = (SOURCES / repo.split("/")[-1] / path).read_text(encoding="utf-8").splitlines()
        require(1 <= int(start) <= int(end or start) <= len(lines), f"Bad line numbers in {path}")
        counts[repo] += 1
    require(all(counts.values()), "Missing code references")
    print("PASS source reference bounds", counts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", action="store_true", help="Restore missing sparse trees from GitHub")
    parser.add_argument("--archives", action="store_true", help="Recheck seven npm archives over HTTPS")
    parser.add_argument("--probes", action="store_true", help="Run targeted Python and Node source probes")
    parser.add_argument("--links", action="store_true", help="Check pinned source reference paths and ranges")
    options = parser.parse_args()
    print("Stage 01 | Python", sys.version.split()[0], "|", output("git", "--version"), "| Node", output("node", "-v"))
    for pin in PINS:
        inspect(pin, options.fetch)
    print("\nRegistry snapshot (local metadata)")
    for pkg in REGISTRY:
        print(" ", pkg["name"], pkg["version"], "| license field", pkg.get("license") or "absent")
        if options.archives:
            check_archive(pkg)
    print("\nLocal binaries")
    for tool in ("ffmpeg", "ffprobe"):
        print(output(tool, "-version").splitlines()[0])
    print("\n".join(output("ffmpeg", "-hide_banner", "-L").splitlines()[:4]))
    print("Build flags", " ".join(x for x in output("ffmpeg", "-version").splitlines()[2].split()
                                  if x in {"--enable-gpl", "--enable-version3", "--enable-libx264", "--enable-nonfree"}))
    for command, names in [("-encoders", ("libx264", "aac")), ("-muxers", ("mp4",))]:
        lines = output("ffmpeg", "-hide_banner", command).splitlines()
        for name in names:
            print(next(line for line in lines if len(line.split()) > 1 and line.split()[1] == name))
    if options.probes:
        probes()
    if options.links:
        check_links()
    print("PASS requested Stage 01 checks. No browser render or application was run.")


if __name__ == "__main__":
    main()
