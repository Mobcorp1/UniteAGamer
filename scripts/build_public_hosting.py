#!/usr/bin/env python3
"""Stage the approved public website without a Flutter application bundle."""

import json
import shutil
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_FILES = {
    "404.html", "ads.txt", "app-ads.txt", "beta-preferences.html",
    "favicon.png", "favicon-uag-v2.png", "firebase-messaging-sw.js",
    "index.html", "privacy.html", "robots.txt", "sitemap.xml",
    "subscriptions-refunds.html", "support.html", "terms.html",
}
PUBLIC_DIRS = {
    "about", "arc-raiders", "careers", "clothing", "community", "development",
    "education", "gaming", "gta-hub", "guides", "icons", "involved",
    "legal_assets", "maps", "mobcorp", "partnerships", "public-assets",
    "publishing", "splash", "tools",
}
BLOCKED = {
    "app.html", "manifest.json", "manifest-uag-v2.json",
    "uag_update_manager.js", "main.dart.js", "main.dart.wasm",
    "flutter_bootstrap.js", "flutter.js", "flutter_service_worker.js",
}
RETIRED_WORKER = """self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => ['flutter-app-cache','flutter-temp-cache','flutter-app-manifest'].includes(k)).map(k => caches.delete(k)));
  await self.clients.claim();
  await self.registration.unregister();
})()));
"""


def stage(root: Path = ROOT) -> tuple[Path, Path]:
    root = root.resolve()
    source = root / "web"
    output = root / "build" / "uag-public-site"
    config_path = root / "firebase.public-hosting.json"
    hosting = json.loads((root / "firebase.json").read_text(encoding="utf-8"))["hosting"]
    expected = PUBLIC_FILES | PUBLIC_DIRS
    missing = expected - {path.name for path in source.iterdir()}
    unknown = {
        path.name for path in source.iterdir()
        if not path.name.startswith(".") and path.name not in expected | BLOCKED
    }
    if missing or unknown:
        raise ValueError(f"Public hosting allowlist needs review: missing={sorted(missing)}, unknown={sorted(unknown)}")
    if not any(
        item.get("source") == "/api/beta/**"
        and item.get("function", {}).get("functionId") == "uagBetaRegistration"
        for item in hosting.get("rewrites", [])
    ):
        raise ValueError("Beta registration rewrite is missing.")
    if not all(
        any(item.get("source") == route and item.get("type") == 302
            for item in hosting.get("redirects", []))
        for route in ("/app", "/app/", "/app.html", "/main.dart.*", "/flutter_bootstrap.js",
                      "/flutter.js", "/manifest.json", "/manifest-uag-v2.json")
    ):
        raise ValueError("App closure redirects are missing.")
    hosting["public"] = "build/uag-public-site"
    hosting.pop("predeploy", None)
    if not any(r.get("source") == "/app/**" for r in hosting["redirects"]):
        hosting["redirects"].insert(2, {"source": "/app/**", "destination": "/arc-raiders/", "type": 302})
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="uag-public-stage-", dir=output.parent) as temp:
        staged = Path(temp)
        for name in sorted(expected):
            item = source / name
            if item.is_symlink() or (item.is_dir() and any(p.is_symlink() for p in item.rglob("*"))):
                raise ValueError(f"Unexpected symbolic link in public source: {item}")
            if name in PUBLIC_DIRS:
                shutil.copytree(item, staged / name, ignore=shutil.ignore_patterns(".*"))
            else:
                shutil.copyfile(item, staged / name)
        (staged / "flutter_service_worker.js").write_text(RETIRED_WORKER, encoding="utf-8")
        if output.exists():
            shutil.rmtree(output)
        shutil.copytree(staged, output)
    config_path.write_text(json.dumps({"hosting": hosting}, indent=2) + "\n", encoding="utf-8")
    return output, config_path


if __name__ == "__main__":
    output, config_path = stage()
    print(f"Public-only website: {sum(p.is_file() for p in output.rglob('*'))} files; {config_path.name}")
