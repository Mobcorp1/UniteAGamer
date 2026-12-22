from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, urljoin, unquote
import subprocess, sys, xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[1]; WEB=ROOT/'web'
class Page(HTMLParser):
 def __init__(self): super().__init__(); self.links=[]; self.ids=set()
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if a.get('id'): self.ids.add(a['id'])
  for k in ('href','src','poster'):
   if a.get(k): self.links.append(a[k])
def resolve(path):
 p=WEB/unquote(path).lstrip('/')
 return next((x for x in (p,p/'index.html',p.with_suffix('.html') if p.name else p) if x.is_file()),None)
def main():
 errors=[]; pages=[WEB/'index.html',WEB/'privacy.html',WEB/'beta-preferences.html']
 for d in ('about','guides','tools','maps','community','arc-raiders','gta-hub','development','gaming','education','publishing','careers','clothing','involved','partnerships','mobcorp'): pages.extend((WEB/d).rglob('*.html'))
 for p in pages:
  s=p.read_text(encoding='utf-8-sig'); parser=Page(); parser.feed(s)
  if 'adsbygoogle.js' in s: errors.append(f'{p}: advertising code present before consent acceptance')
  base='https://uniteagamer.com/'+p.relative_to(WEB).as_posix()
  for link in parser.links:
   u=urlsplit(urljoin(base,link))
   if u.netloc!='uniteagamer.com' or u.scheme not in ('http','https'): continue
   if not resolve(u.path): errors.append(f'{p.relative_to(WEB)}: unresolved {link}')
 for item in ET.parse(WEB/'sitemap.xml').getroot().iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc'):
  u=urlsplit(item.text or '')
  if u.netloc!='uniteagamer.com' or not resolve(u.path): errors.append(f'Sitemap: {item.text}')
 for p in (WEB/'public-assets').rglob('*.js'):
  if subprocess.run(['node','--check',str(p)]).returncode: errors.append(f'JavaScript: {p}')
 home=(WEB/'index.html').read_text(encoding='utf-8-sig')
 for app in ('uag','arc','gta'):
  if f'data-beta-app="{app}"' not in home: errors.append('Missing beta app '+app)
 if 'pub-2994575443987525' not in (WEB/'ads.txt').read_text(): errors.append('Publisher mismatch')
 print(f'Checked {len(pages)} pages; {len(errors)} issues')
 for e in errors: print(e)
 return bool(errors)
if __name__=='__main__': sys.exit(main())
