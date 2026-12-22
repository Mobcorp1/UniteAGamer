#!/usr/bin/env python3
"""Guarded beta website overlay: preserve the exact live Flutter and public assets."""
from __future__ import annotations

import copy
import gzip
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlparse

import publish_cinematic_website as hosting

PROJECT = "unite-a-gamer"
BASE = "f0986948361a9bbb87e18527bebdb7e84fc783d3"
MAIN_WITH_GTA_GUIDES = "ad43198f4d9e2f260bd45e416a60195995a1e5ac"
BETA_BEFORE_GTA_GUIDES = "2f9501739b188f8174fdd9641581e44adbf416c3"
GTA_GUIDE_PATHS = (
    "/tools/gta-session-planner/index.html",
    "/guides/gta-collectible-planning/index.html",
    "/guides/gta-location-verification/index.html",
    "/guides/gta-performance-rankings/index.html",
)
FILES = ("index.html", "privacy.html", "beta-preferences.html",
         "public-assets/beta.css", "public-assets/beta.js")
REPLACE = ("index.html", "privacy.html")
STATUS_FILES = ("index.html", "public-assets/beta.css")
ROUTE = "/api/beta/**"
PREFERENCES = "/beta-preferences.html"


def canonical(data: bytes) -> bytes:
    return data.replace(b"\r\n", b"\n")


def config_with_beta(config: dict, service_id: str) -> dict:
    config = copy.deepcopy(config)
    rewrite = {"glob": ROUTE, "run": {"serviceId": service_id, "region": "us-central1"}}
    routes = config.setdefault("rewrites", [])
    existing = [r for r in routes if r.get("glob") == ROUTE]
    if existing and existing != [rewrite]:
        raise RuntimeError("An unexpected beta API rewrite is already live")
    if not existing:
        routes.insert(0, rewrite)
    elif routes[0] != rewrite:
        raise RuntimeError("The beta API rewrite is not before existing routes")
    header = {"glob": PREFERENCES, "headers": {"Cache-Control": "no-store",
              "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow"}}
    headers = config.setdefault("headers", [])
    existing = [h for h in headers if h.get("glob") == PREFERENCES]
    if existing and existing != [header]:
        raise RuntimeError("An unexpected beta preference header is already live")
    if not existing:
        headers.append(header)
    return config


def status_index(index: bytes, legacy=False) -> bytes:
    """Derive the reviewed public status page; no collection or beta API calls."""
    page = canonical(index).decode("utf-8")
    if "/studio/show.js" in page:
        page = page.replace("Register your interest</a>", "Beta registration</a>")
    page, count = re.subn(
        r'<section class="container section beta-section" id="beta-signup".*?</section>',
        '''<section class="container section beta-section" id="beta-signup" aria-labelledby="beta-heading">
    <div class="beta-intro">
      <p class="eyebrow">EARLY ACCESS</p>
      <h2 id="beta-heading">Beta registrations opening soon.</h2>
      <p>Testing is planned for all three UAG apps. Follow Unite A Gamer for development news and announcements.</p>
    </div>
    <div class="beta-preferences">
      <p>Choose the apps you would like to test when registrations open.</p>
      <a class="button" href="https://www.youtube.com/@uniteagamer">Follow development</a>
    </div>
  </section>''', page, flags=re.S)
    if count != 1:
        raise RuntimeError("Cannot identify the beta signup section")
    page, count = re.subn(r'  <script defer src="/public-assets/beta\.js[^"]*"></script>\n', '', page)
    if count != 1:
        raise RuntimeError("Cannot identify the beta signup script")
    for before, after in (
        ("Register for beta testing and email updates for the apps you choose.", "Beta registrations opening soon."),
        ("Join the Unite A Gamer beta testing list.", "Beta registrations opening soon."),
        (("Register to test Unite A Gamer, the UAG ARC Raiders Hub and UAG GTA Hub." if "/studio/show.js" in page else "Register to test Unite A Gamer, the UAG ARC Raiders Hub and UAG GTA 6 Hub."), "Explore three UAG apps in development. Beta registrations opening soon."),
        ("Choose the ones you want to help shape.", "Beta registrations opening soon."),
        ("Join the beta", "Beta news"),
    ):
        if before not in page:
            raise RuntimeError("Unrecognised beta status copy: " + before)
        page = page.replace(before, after)
    page = re.sub(r' data-beta-app="(?:uag|arc|gta)"', '', page)
    if not legacy:
        # An unavailable registration must never redirect visitors to a social
        # channel, or imply that a mailing list subscription was completed.
        page = page.replace("Beta news", "Beta registration")
        page = page.replace(
            "Testing is planned for all three UAG apps. Follow Unite A Gamer for development news and announcements.",
            "Testing is planned for all three UAG apps. Registration is not open yet.")
        page = page.replace(
            '      <a class="button" href="https://www.youtube.com/@uniteagamer">Follow development</a>\n',
            '      <p>Registration is temporarily unavailable while we finish the email verification service.</p>\n', 1)
        section = page.split('id="beta-signup"', 1)[1].split('</section>', 1)[0]
        if 'href=' in section or '<form' in section:
            raise RuntimeError("Unavailable registration must not redirect or collect data")
    if any(marker in page for marker in ('<form', '/api/beta/', '/public-assets/beta.js', 'data-beta-app=', 'Register my interest')):
        raise RuntimeError("Status-only page unexpectedly collects data")
    if page.count("IN DEVELOPMENT") != 3:
        raise RuntimeError("Expected three development status cards")
    return page.encode("utf-8")


class AssetReferences(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        for attr, value in attrs:
            if value and attr in ("src", "poster", "href") and value.startswith("/public-assets/"):
                self.paths.add(urlparse(value).path)


def selected_index(previous, live, original, newer, beta_original, beta_newer,
                   status_original=None, status_newer=None,
                   legacy_status_original=None, legacy_status_newer=None):
    """Never introduce links to unpublished resources or remove existing links."""
    known = tuple(v for v in (original, newer, beta_original, beta_newer, status_original, status_newer,
                              legacy_status_original, legacy_status_newer) if v is not None)
    if canonical(live) not in tuple(canonical(value) for value in known):
        raise RuntimeError("Live homepage differs from both approved baselines")
    has_guides = all(path in previous for path in GTA_GUIDE_PATHS)
    newer_variants = tuple(canonical(v) for v in (newer, beta_newer, status_newer, legacy_status_newer) if v is not None)
    if not has_guides and canonical(live) in newer_variants:
        raise RuntimeError("Live GTA guide links have missing Hosting assets; review before publication")
    return beta_newer if has_guides else beta_original


def candidate_files(index=None):
    result = {name: Path("web", name).read_bytes() for name in FILES}
    if index is not None:
        result["index.html"] = index
    return result


def bundle(contents=None, files=FILES):
    manifest, compressed = {}, {}
    contents = candidate_files() if contents is None else contents
    if set(contents) != set(files):
        raise RuntimeError("Unexpected release file set")
    for name in files:
        data = contents[name]
        if not data:
            raise RuntimeError(f"Empty release asset: {name}")
        archive = gzip.compress(data, compresslevel=9, mtime=0)
        digest = hashlib.sha256(archive).hexdigest()
        manifest["/" + name] = digest
        compressed[digest] = archive
    return manifest, compressed


def cloud_json(client, url):
    response = client.get(url, timeout=45)
    response.raise_for_status()
    return response.json()


# The live rules were independently compared with the approved baseline.
# The only difference was the absence of this unrelated trading-watch stanza.
# Never add or remove it as a side effect of publishing the beta feature.
WATCH_RULE = b"""    match /trading_watch_preferences/{uid} {
      allow read, create, update, delete: if isOwner(uid) || isAdminOrDev();
    }

"""
BETA_RULES = b"""    // Beta mailing records are exclusively handled by the server and authorised
    // operational tooling. No website or signed-in client can query addresses.
    match /uag_website_beta_subscriptions/{id} {
      allow read, write: if false;
    }
    match /uag_website_beta_pending/{id} {
      allow read, write: if false;
    }
    match /uag_website_beta_rate_limits/{id} {
      allow read, write: if false;
    }
    match /uag_website_beta_delivery_receipts/{id} {
      allow read, write: if false;
    }
    match /uag_website_beta_campaigns/{id} {
      allow read, write: if false;
    }

"""
BETA_ANCHOR = b"    match /wall_of_legends/{docId} {"
RULES_WITHOUT_WATCH = Path(".uag-beta-test-without-watch.rules")
DEPLOY_RULES = Path(".uag-beta-deploy.rules")
DEPLOY_CONFIG = Path(".uag-beta-deploy.json")


def without_trading_watch(rules: bytes) -> bytes:
    rules = canonical(rules).strip()
    if rules.count(WATCH_RULE) != 1:
        raise RuntimeError("Reviewed trading-watch stanza has changed; stop and reconcile.")
    return rules.replace(WATCH_RULE, b"", 1)


def rules_candidate(actual: bytes, original: bytes, approved: bytes) -> bytes:
    actual, original, approved = (canonical(data).strip() for data in (actual, original, approved))
    if original.count(BETA_ANCHOR) != 1 or approved != original.replace(
            BETA_ANCHOR, BETA_RULES + BETA_ANCHOR, 1):
        raise RuntimeError("Approved beta rules change more than the five private collections.")
    original_without_watch = without_trading_watch(original)
    approved_without_watch = without_trading_watch(approved)
    if actual in (original, approved):
        return approved
    if actual in (original_without_watch, approved_without_watch):
        return approved_without_watch
    raise RuntimeError("Live shared Firestore rules differ from both reviewed variants. Stop and reconcile.")


def rules_preflight(client, prepare=False, require_active=False):
    release = cloud_json(client, f"https://firebaserules.googleapis.com/v1/projects/{PROJECT}/releases/cloud.firestore")
    ruleset = cloud_json(client, "https://firebaserules.googleapis.com/v1/" + release["rulesetName"])
    files = ruleset["source"]["files"]
    if len(files) != 1:
        raise RuntimeError("Live rules contain multiple source files; review before deployment")
    actual = canonical(files[0]["content"].encode()).strip()
    original = subprocess.check_output(["git", "show", BASE + ":firestore.rules"])
    approved = Path("firestore.rules").read_bytes()
    candidate = rules_candidate(actual, original, approved)
    if require_active and actual != candidate:
        raise RuntimeError("Approved private beta rules are not active; refusing website release.")
    print("Shared Firestore rules match a reviewed variant; unrelated live permissions preserved.")
    if require_active:
        print("The five private beta collection restrictions are active.")
    if prepare:
        DEPLOY_RULES.write_bytes(candidate + b"\n")
        DEPLOY_CONFIG.write_text(json.dumps({"firestore": {"rules": str(DEPLOY_RULES)}}))
        print("Prepared scoped rules release with five private beta collection restrictions.")
    return candidate


def require_deployed_function(client):
    url = (f"https://cloudfunctions.googleapis.com/v2/projects/{PROJECT}/locations/"
           "us-central1/functions/uagBetaRegistration")
    function = cloud_json(client, url)
    if function.get("state") != "ACTIVE":
        raise RuntimeError("Beta registration function is not active")
    service_config = function["serviceConfig"]
    secret_keys = [value.get("key") for value in service_config.get("secretEnvironmentVariables", [])]
    if "UAG_BETA_RESEND_API_KEY" not in secret_keys:
        raise RuntimeError("The beta registration function has no email-delivery secret")
    service = service_config["service"]
    prefix = f"projects/{PROJECT}/locations/us-central1/services/"
    # Cloud Functions can return either the project ID or the numeric project
    # number in the service resource. Validate the region and exact service ID.
    if not service.startswith(prefix) and "/locations/us-central1/services/" not in service:
        raise RuntimeError("Unexpected Cloud Run service resource")
    service_id = service.split("/")[-1]
    if service_id != "uagbetaregistration":
        raise RuntimeError("Unexpected beta registration service")
    return service_id


def verify_deployed_beta(client):
    rules_preflight(client, require_active=True)
    require_deployed_function(client)
    cleanup = cloud_json(client, f"https://cloudfunctions.googleapis.com/v2/projects/{PROJECT}/locations/"
                         "us-central1/functions/uagBetaRegistrationCleanup")
    if cleanup.get("state") != "ACTIVE":
        raise RuntimeError("Beta registration cleanup function is not active")
    if cleanup.get("serviceConfig", {}).get("secretEnvironmentVariables"):
        raise RuntimeError("Unexpected secret on beta cleanup function")
    print("Both beta functions are active and reviewed privacy rules are deployed.")


def publish(client, status_only=False):
    service_id = None if status_only else require_deployed_function(client)
    current = hosting.live_version(client)
    if not current.startswith(hosting.SITE + "/versions/"):
        raise RuntimeError("Unexpected live Hosting site")
    source = hosting.api_json(client, "GET", current)
    previous = hosting.manifest(client, current)
    required = ("/index.html", "/privacy.html", "/app.html", "/main.dart.js",
                "/version.json", "/guides/index.html", "/public-assets/site.css")
    if not all(path in previous for path in required):
        raise RuntimeError("The live manifest is missing required app/public files")
    if int(source.get("fileCount", len(previous))) != len(previous):
        raise RuntimeError("Incomplete live manifest")
    original_index = subprocess.check_output(["git", "show", BASE + ":web/index.html"])
    updated_index = subprocess.check_output(["git", "show", MAIN_WITH_GTA_GUIDES + ":web/index.html"])
    original_beta_index = subprocess.check_output(["git", "show", BETA_BEFORE_GTA_GUIDES + ":web/index.html"])
    beta_index = Path("web/index.html").read_bytes()
    live_index = hosting.live_bytes("index.html")
    status_original, status_newer = status_index(original_beta_index), status_index(beta_index)
    index = selected_index(previous, live_index, original_index,
                           updated_index, original_beta_index, beta_index, status_original, status_newer,
                           status_index(original_beta_index, legacy=True), status_index(beta_index, legacy=True))
    if status_only:
        # Refuse to disable an already-published beta. Preserve the exact live config.
        if canonical(live_index) in (canonical(original_beta_index), canonical(beta_index)):
            raise RuntimeError("Full beta homepage already live; refusing status-only downgrade")
        if any(r.get("glob") == ROUTE for r in source["config"].get("rewrites", [])) or PREFERENCES in previous:
            raise RuntimeError("Beta registration assets or routing already live; refusing downgrade")
        contents = {"index.html": status_index(index),
                    "public-assets/beta.css": Path("web/public-assets/beta.css").read_bytes()}
        files = STATUS_FILES
        config = source["config"]
        assets = AssetReferences()
        assets.feed(contents["index.html"].decode("utf-8"))
        if assets.paths - set(previous) - {"/" + name for name in files}:
            raise RuntimeError("Status page references unavailable public assets")
        if "/public-assets/beta.css" in previous and canonical(hosting.live_bytes("public-assets/beta.css")) != canonical(contents["public-assets/beta.css"]):
            raise RuntimeError("Live beta stylesheet differs from reviewed asset")
        message = "UAG three-app development status; no registration or API changes"
    else:
        contents = candidate_files(index)
        files = FILES
        original_privacy = subprocess.check_output(["git", "show", BASE + ":web/privacy.html"])
        if canonical(hosting.live_bytes("privacy.html")) not in (canonical(original_privacy), canonical(contents["privacy.html"])):
            raise RuntimeError("Live privacy content has changed since the approved base")
        config = config_with_beta(source["config"], service_id)
        message = "UAG three-app beta registration, website only"
    overlay, compressed = bundle(contents, files)
    expected = {**previous, **overlay}
    if expected == previous and config == source["config"]:
        if all(canonical(hosting.live_bytes(name)) == canonical(contents[name]) for name in files):
            print("Requested website overlay is already live and verified.")
            return
        raise RuntimeError("Live content does not match the current manifest")
    print(f"Preserving {len(previous)} existing live files and unrelated rewrite/header configuration.")
    version = hosting.api_json(client, "POST", hosting.SITE + "/versions", json={"config": config})["name"]
    items = sorted(expected.items())
    for start in range(0, len(items), 1000):
        result = hosting.api_json(client, "POST", version + ":populateFiles",
                                  json={"files": dict(items[start:start + 1000])})
        missing = result.get("uploadRequiredHashes", [])
        if not missing:
            continue
        upload = result["uploadUrl"].rstrip("/")
        parsed = urlparse(upload)
        if parsed.scheme != "https" or parsed.hostname != "upload-firebasehosting.googleapis.com":
            raise RuntimeError("Unexpected Hosting upload destination")
        for digest in missing:
            if digest not in compressed:
                raise RuntimeError("An existing live blob is missing; refusing to replace app")
            response = client.post(upload + "/" + digest, data=compressed[digest],
                                   headers={"Content-Type": "application/octet-stream"}, timeout=90)
            response.raise_for_status()
    if hosting.manifest(client, version) != expected or hosting.live_version(client) != current:
        raise RuntimeError("Manifest mismatch or concurrent live change")
    finalized = hosting.api_json(client, "PATCH", version, params={"updateMask": "status"},
                                 json={"status": "FINALIZED"})
    if finalized["status"] != "FINALIZED" or finalized.get("config") != config:
        raise RuntimeError("Finalized version configuration differs from the reviewed overlay")
    if hosting.live_version(client) != current:
        raise RuntimeError("Concurrent live change before release")
    release = hosting.api_json(client, "POST", hosting.SITE + "/releases",
                               params={"versionName": version},
                               json={"message": message})
    if release["version"]["name"] != version:
        raise RuntimeError("Unexpected release response")
    print(f"Released {version}; rollback version: {current}")
    for _ in range(12):
        try:
            verified = all(canonical(hosting.live_bytes(name)) == canonical(contents[name]) for name in files)
            if verified:
                if status_only:
                    print("Verified live three-app status homepage and stylesheet. No signup form or API exposed.")
                    return
                # Non-mutating validation: incorrect email must be rejected as JSON.
                import requests
                response = requests.post(hosting.DOMAIN + "/api/beta/signup",
                    headers={"Origin": hosting.DOMAIN}, json={"email": "invalid", "apps": [], "platforms": [], "consent": False}, timeout=30)
                if response.status_code == 400 and response.json().get("ok") is False:
                    print("Verified live beta content and registration route.")
                    return
        except (OSError, ValueError):
            pass
        time.sleep(5)
    # Never leave a broken signup route exposed after a failed verification.
    # Preserve a concurrent operator release rather than undoing their work.
    if hosting.live_version(client) == version:
        restored = hosting.api_json(client, "POST", hosting.SITE + "/releases",
                                    params={"versionName": current},
                                    json={"message": "Rollback unverified UAG beta website overlay"})
        if restored["version"]["name"] != current:
            raise RuntimeError("Rollback response did not match the previous live version")
        raise RuntimeError("Live beta content/API verification failed; previous Hosting release restored.")
    raise RuntimeError("Live beta content/API verification failed and another release appeared; manual review required.")


def main():
    if sys.argv[1:] == ["--prepare-emulator-rules"]:
        RULES_WITHOUT_WATCH.write_bytes(without_trading_watch(Path("firestore.rules").read_bytes()) + b"\n")
        return
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2 import service_account
    credentials = service_account.Credentials.from_service_account_info(
        json.loads(os.environ["FIREBASE_CREDENTIALS_JSON"]),
        scopes=["https://www.googleapis.com/auth/firebase.hosting"] if sys.argv[1:] == ["--publish-status-only"] else
        ["https://www.googleapis.com/auth/cloud-platform", "https://www.googleapis.com/auth/firebase.hosting"])
    if credentials.project_id != PROJECT:
        raise RuntimeError("Wrong service account project")
    with AuthorizedSession(credentials) as session:
        if sys.argv[1:] == ["--check-rules"]:
            rules_preflight(session)
        elif sys.argv[1:] == ["--prepare-rules"]:
            rules_preflight(session, prepare=True)
        elif sys.argv[1:] == ["--verify-deployed-beta"]:
            verify_deployed_beta(session)
        elif sys.argv[1:] == ["--publish-status-only"]:
            publish(session, status_only=True)
        elif not sys.argv[1:]:
            verify_deployed_beta(session)
            if hosting.live_version(session) is None:
                raise RuntimeError("Live website not found")
            publish(session)
        else:
            raise RuntimeError("Unknown option")


if __name__ == "__main__":
    main()
