#!/usr/bin/env python3
"""Release only the approved public-site overlay. Preserve the live app and config."""
from __future__ import annotations
import gzip
import hashlib
import json
import os
import subprocess
import time
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

SITE = "sites/unite-a-gamer"
API = "https://firebasehosting.googleapis.com/v1beta1/"
DOMAIN = "https://uniteagamer.com"
BASE = "a70821ce42daa856d8e5b0a86302cac2114c0e70"
REPLACEMENTS = ("index.html", "guides/index.html", "public-assets/site.css")
ART = (
    "arc-blueprints.webp", "arc-icon.webp", "arc-journey.webp",
    "arc-landscape.webp", "arc-loadout.webp", "arc-planning.webp",
    "arc-trading.webp", "cinematic-poster.webp", "gta-icon.webp",
    "gta-panorama.webp", "gta-sunset.webp", "uag-cinematic.mp4",
)
FILES = REPLACEMENTS + tuple("public-assets/showcase/" + name for name in ART)


def canonical_bytes(data):
    return data.replace(b"\r\n", b"\n")


def pack():
    blobs, paths = {}, {}
    for name in FILES:
        source = Path("web") / name
        data = source.read_bytes()
        if not data:
            raise RuntimeError(f"Missing or empty asset: {name}")
        compressed = gzip.compress(data, compresslevel=9, mtime=0)
        digest = hashlib.sha256(compressed).hexdigest()
        blobs[digest] = compressed
        paths["/" + name] = digest
    return paths, blobs


def api_json(client, method, path, **kwargs):
    response = client.request(method, API + path, timeout=90, **kwargs)
    response.raise_for_status()
    return response.json()


def live_version(client):
    channel = api_json(client, "GET", SITE + "/channels/live")
    return channel["release"]["version"]["name"]


def manifest(client, version):
    files, seen = {}, set()
    params = {"pageSize": 1000, "status": "ACTIVE"}
    while True:
        page = api_json(client, "GET", version + "/files", params=params)
        for row in page.get("files", []):
            path = row["path"]
            if not path.startswith("/"):
                path = "/" + path
            if path in files or len(row["hash"]) != 64:
                raise RuntimeError(f"Unexpected manifest entry: {path}")
            files[path] = row["hash"]
        token = page.get("nextPageToken")
        if not token:
            return files
        if token in seen:
            raise RuntimeError("Repeated manifest pagination token")
        seen.add(token)
        params["pageToken"] = token


def live_bytes(name):
    route = "/" + name
    if name == "index.html":
        route = "/"
    elif name.endswith("/index.html"):
        route = route[:-len("index.html")]
    with urlopen(Request(DOMAIN + route, headers={"Cache-Control": "no-cache"}), timeout=45) as response:
        return response.read()


def publish(client):
    overlay, compressed = pack()
    current = live_version(client)
    if not current.startswith(SITE + "/versions/"):
        raise RuntimeError("Unexpected live site")
    source = api_json(client, "GET", current)
    previous = manifest(client, current)
    if not all(path in previous for path in ("/index.html", "/app.html", "/main.dart.js", "/version.json", "/guides/index.html", "/public-assets/site.css")):
        raise RuntimeError("Live manifest missing required app/public files; refusing to release")
    if int(source.get("fileCount", len(previous))) != len(previous):
        raise RuntimeError("Incomplete live manifest")
    for name in REPLACEMENTS:
        base = subprocess.check_output(["git", "show", BASE + ":web/" + name])
        actual = live_bytes(name)
        approved = (Path("web") / name).read_bytes()
        if canonical_bytes(actual) not in (canonical_bytes(base), canonical_bytes(approved)):
            raise RuntimeError("Live content changed since approval: " + name)
    expected = dict(previous)
    expected.update(overlay)
    if expected == previous:
        print("Approved redesign already present; no new release necessary.")
        return
    print(f"Original deployment: {current}; preserving {len(previous)} original manifest paths.")
    created = api_json(client, "POST", SITE + "/versions", json={"config": source["config"]})
    version = created["name"]
    ordered = sorted(expected.items())
    for start in range(0, len(ordered), 1000):
        chunk = dict(ordered[start:start + 1000])
        result = api_json(client, "POST", version + ":populateFiles", json={"files": chunk})
        required = result.get("uploadRequiredHashes", [])
        if required:
            upload = result["uploadUrl"].rstrip("/")
            parsed = urlparse(upload)
            if parsed.scheme != "https" or parsed.hostname != "upload-firebasehosting.googleapis.com":
                raise RuntimeError("Unexpected Firebase upload destination")
            for digest in required:
                if digest not in compressed:
                    raise RuntimeError("Existing hosted blob unexpectedly unavailable; refusing to release")
                response = client.post(upload + "/" + digest, data=compressed[digest],
                                       headers={"Content-Type": "application/octet-stream"}, timeout=90)
                response.raise_for_status()
    assert manifest(client, version) == expected, "New manifest differs from approved overlay"
    if live_version(client) != current:
        raise RuntimeError("Live deployment changed during preparation; refusing to overwrite")
    finalized = api_json(client, "PATCH", version, params={"updateMask": "status"}, json={"status": "FINALIZED"})
    if finalized["status"] != "FINALIZED" or finalized.get("config") != source["config"]:
        raise RuntimeError("Version was not finalized with original Hosting configuration")
    if int(finalized.get("fileCount", len(expected))) != len(expected):
        raise RuntimeError("Finalized version files differ from expected count")
    if live_version(client) != current:
        raise RuntimeError("Live deployment changed before release")
    released = api_json(client, "POST", SITE + "/releases",
                        params={"versionName": version}, json={"message": "Approved UAG cinematic public website redesign (hosting only)"})
    if released["version"]["name"] != version:
        raise RuntimeError("Unexpected release version")
    print(f"Released {version}; previous live version: {current}")
    for attempt in range(12):
        try:
            if all(canonical_bytes(live_bytes(name)) == canonical_bytes((Path("web") / name).read_bytes()) for name in REPLACEMENTS):
                print("Verified live homepage, guide index and stylesheet.")
                return
        except OSError:
            pass
        time.sleep(5)
    raise RuntimeError("Release created, but custom domain verification did not yet match")


if __name__ == "__main__":
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2 import service_account

    credentials = service_account.Credentials.from_service_account_info(
        json.loads(os.environ["FIREBASE_CREDENTIALS_JSON"]),
        scopes=["https://www.googleapis.com/auth/firebase.hosting"],
    )
    with AuthorizedSession(credentials) as session:
        publish(session)
