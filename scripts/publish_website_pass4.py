"""Hosting-only release. Default is read-only planning; explicit version approval required."""
import argparse, copy, gzip, hashlib, json, os, subprocess, shutil
from pathlib import Path
from urllib.parse import urlparse
import publish_cinematic_website as h
import publish_beta_website as beta

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'web'
DIRS = ('about','guides','tools','maps','community','arc-raiders','gta-hub','development','public-assets','gaming','education','publishing','careers','clothing','mobcorp','partnerships','involved')
TOP = ('index.html','privacy.html','terms.html','support.html','subscriptions-refunds.html','beta-preferences.html','404.html','sitemap.xml')

def collect():
    paths = [PUBLIC / n for n in TOP if (PUBLIC/n).is_file()]
    for d in DIRS:
        paths.extend(p for p in (PUBLIC/d).rglob('*') if p.is_file() and p.suffix.lower() in {'.html','.css','.js','.png','.webp','.svg','.jpg','.jpeg','.gif','.woff','.woff2','.ico','.mp4','.webm','.json'})
    result = {}
    for p in paths:
        if p.is_symlink() or any(x.startswith('.') for x in p.relative_to(PUBLIC).parts): raise RuntimeError('Unsafe path: '+str(p))
        result['/'+p.relative_to(PUBLIC).as_posix()] = p.read_bytes()
    # Leave all existing logos, video files, app content and shared bundles untouched.
    for key in list(result):
        if key.startswith('/public-assets/') and not key.startswith('/public-assets/studio/') and key.split('/')[-1] not in {
            'entry.js','beta.js','catalogue.json','participate.js','portfolio.css','gta-session-planner.css','gta-session-planner.js',
            'session-budget.js','pass2.css','pass2-tools.js'}:
            del result[key]
    return result

# Keep the built artefacts available for a reviewed future release/rollback,
# but prevent the unfinished Flutter client from being served by this public
# site. Firebase Hosting evaluates redirects before static files and rewrites.
CLOSED_APP_SOURCES = ["/app","/app/","/app.html","/main.dart.*","/flutter_bootstrap.js","/flutter.js","/manifest.json","/manifest-uag-v2.json"]
CLOSED_APP_DESTINATION = '/arc-raiders/'

def close_public_app(live, local):
    config = copy.deepcopy(live)
    desired = [{'glob': pattern, 'location': CLOSED_APP_DESTINATION, 'statusCode': 302}
               for pattern in CLOSED_APP_SOURCES]
    local_expected = [{'source': item['glob'], 'destination': item['location'], 'type': item['statusCode']}
                      for item in desired]
    if any(item not in local.get('redirects', []) for item in local_expected):
        raise RuntimeError('Public app closure is not present in firebase.json')
    if any(rule.get('destination') == '/app.html' for rule in local.get('rewrites', [])):
        raise RuntimeError('Local Hosting configuration still exposes the app fallback')
    existing = config.get('redirects', [])
    for rule in existing:
        if rule.get('glob') in CLOSED_APP_SOURCES and rule not in desired:
            raise RuntimeError('Conflicting app closure redirect')
    config['redirects'] = desired + [rule for rule in existing if rule.get('glob') not in CLOSED_APP_SOURCES]
    # Remove only rewrites serving the Flutter entry point. Leave beta API,
    # legal/support pages and all other routes and headers unchanged.
    config['rewrites'] = [rule for rule in config.get('rewrites', [])
                          if rule.get('path') != '/app.html']
    return config

def reviewed_config(live):
    config=beta.config_with_beta(live,'uagbetaregistration')
    if config!=live:
        raise RuntimeError('Expected existing beta route and privacy header')
    local=json.loads((ROOT/'firebase.json').read_text(encoding='utf8'))['hosting']
    for rule in local['headers']:
        if rule['source'] not in ('/involved{,/**}','/public-assets/catalogue.json'):
            continue
        item={'glob':rule['source'],'headers':{pair['key']:pair['value'] for pair in rule['headers']}}
        other=[r for r in config['headers'] if r['glob']==item['glob']]
        if other and other!=[item]:
            raise RuntimeError('Conflicting privacy header')
        if not other:
            config['headers'].append(item)
    return close_public_app(config, local)

def session(use_cli):
    if use_cli:
        import requests
        client=requests.Session()
        token=subprocess.check_output([shutil.which('gcloud.cmd') or 'gcloud','auth','print-access-token'],text=True).strip()
        client.headers.update({'Authorization':'Bearer '+token,'x-goog-user-project':'unite-a-gamer'})
        return client
    from google.auth import default
    from google.auth.transport.requests import AuthorizedSession
    credentials,_=default(scopes=['https://www.googleapis.com/auth/cloud-platform','https://www.googleapis.com/auth/firebase.hosting'])
    return AuthorizedSession(credentials)

def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--gcloud',action='store_true'); parser.add_argument('--release-from'); parser.add_argument('--approve-digest'); args=parser.parse_args()
    os.chdir(ROOT)
    with session(args.gcloud) as client:
        current=h.live_version(client); source=h.api_json(client,'GET',current); previous=h.manifest(client,current)
        if not current.startswith(h.SITE+'/versions/') or not {'/app.html','/main.dart.js','/index.html'} <= previous.keys(): raise RuntimeError('Unexpected live site')
        if int(source.get('fileCount',len(previous))) != len(previous): raise RuntimeError('Incomplete live manifest')
        overlay={}; blobs={}
        for path,data in collect().items():
            if not data: raise RuntimeError('Empty asset '+path)
            blob=gzip.compress(data,compresslevel=9,mtime=0); digest=hashlib.sha256(blob).hexdigest(); overlay[path]=digest; blobs[digest]=blob
        expected=dict(previous); expected.update(overlay)
        config=reviewed_config(source['config'])
        digest=hashlib.sha256(json.dumps([current,overlay,config],sort_keys=True).encode()).hexdigest()
        print(json.dumps({'live_version':current,'approval_digest':digest,'changed_paths':[p for p in sorted(overlay) if previous.get(p)!=overlay[p]],'preserved_paths':len(set(previous)-set(overlay))},indent=2))
        if not args.release_from and not args.approve_digest: return
        if args.release_from!=current or args.approve_digest!=digest: raise RuntimeError('Release approval does not match current plan')
        beta.verify_deployed_beta(client)
        if expected==previous and config==source['config']: print('Already published'); return
        tracked=set(subprocess.check_output(['git','ls-files','--','web'],text=True).splitlines())
        if not all('web'+p in tracked for p in overlay) or subprocess.call(['git','diff','--quiet','HEAD','--','web','scripts','firebase.json','functions','deployment/website-beta']):
            raise RuntimeError('Only a clean committed public overlay can ship')
        version=h.api_json(client,'POST',h.SITE+'/versions',json={'config':config})['name']
        ordered=sorted(expected.items())
        for start in range(0,len(ordered),1000):
            response=h.api_json(client,'POST',version+':populateFiles',json={'files':dict(ordered[start:start+1000])})
            for key in response.get('uploadRequiredHashes',[]):
                url=response['uploadUrl'].rstrip('/'); parsed=urlparse(url)
                if parsed.scheme!='https' or parsed.netloc!='upload-firebasehosting.googleapis.com' or key not in blobs: raise RuntimeError('Unexpected upload request')
                client.post(url+'/'+key,data=blobs[key],headers={'Content-Type':'application/octet-stream'},timeout=90).raise_for_status()
        if h.manifest(client,version)!=expected: raise RuntimeError('Manifest mismatch')
        final=h.api_json(client,'PATCH',version,params={'updateMask':'status'},json={'status':'FINALIZED'})
        if final['status']!='FINALIZED' or final.get('config')!=config or h.live_version(client)!=current: raise RuntimeError('Release precondition failed')
        result=h.api_json(client,'POST',h.SITE+'/releases',params={'versionName':version},json={'message':'UAG public website: close unfinished web application access'})
        if result['version']['name']!=version: raise RuntimeError('Unexpected release result')
        print('Released',version,'Previous version:',current,'Live domain acceptance testing still required.')
if __name__=='__main__': main()
