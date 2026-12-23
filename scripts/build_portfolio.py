"""Generate indexable UAG sections and the public allow-list from the server catalogue."""
import json
from html import escape as esc
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'
data = json.loads((ROOT/'functions/uag_catalogue.json').read_text(encoding='utf8'))
projects = data['projects']
sections = {
    'gaming': ('Gaming apps','Find your next session.','Explore the tools behind the three apps in development. Beta places and launch dates have yet to be announced.'),
    'education': ('Education & books','Bring games into the classroom.','A proposed programme for schools, colleges and families. Explore draft resources, suggest changes or discuss a staff-led pilot.'),
    'publishing': ('Publishing','Read. Practise. Play.','Browse the working catalogue. Join a release list, request an advance copy or offer an independent review. Publication dates and review copies are unconfirmed.'),
    'careers': ('Careers & opportunities','From player to portfolio.','Explore possible routes into games. These are proposals for collaboration, with no vacancies or guaranteed placements.'),
    'clothing': ('Clothing & merchandise','Grand Theft Audacity: Brum','No cars stolen. Just liberties.'),
    'involved': ('Get involved','Choose your part.','Choose what matters to you. Each interest has its own permission. Existing app beta choices stay separate.'),
    'partnerships': ('Partnerships','Work with Unite A Gamer.','Tell us what you want to explore. These are enquiries only. Referral programmes and commissions are inactive.'),
    'mobcorp': ('Wider MobCorp portfolio','Beyond gaming.','MobCorp Ltd is the company behind Unite A Gamer. UAG is its gaming brand and first commercial platform. This separate project list records early ideas without promising a launch.'),
}
links = [('gaming','Gaming apps'),('education','Education & books'),('publishing','Publishing'),('careers','Careers & opportunities'),('clothing','Clothing & merchandise'),('involved','Get involved'),('partnerships','Partnerships'),('development','About & development'),('mobcorp','Wider MobCorp portfolio')]
brand = '<a class="brand" href="/" aria-label="Unite A Gamer home"><img src="/public-assets/studio/lockup.webp" width="180" height="60" alt="Unite A Gamer"></a>'
def navigation(active):
    return '<nav class="paths" aria-label="Explore Unite A Gamer">'+''.join('<a href="/'+key+'/"'+(' aria-current="page"' if key==active else '')+'>'+esc(label)+'</a>' for key,label in links)+'</nav>'
def cards(key):
    out=''
    for code,p in projects.items():
        if p['group']!=key:continue
        assert p['status'] in data['statuses']
        detail = {'arc':'arc-raiders','gta':'gta-hub','uag':'community'}.get(code)
        ctas=[]
        if detail:
            ctas.append(f'<a href="/{detail}/">Explore app →</a><a href="/?app={code}#beta-signup">Join the beta →</a>')
        for kind in p['interests']:
            label={'review':'Apply to review','advance':'Request advance copy','distribution':'Discuss distribution','partner':'Propose a partnership','education':'Take part','news':'Follow development','portfolio':'Follow project'}.get(kind,data['scopes'][kind])
            ctas.append(f'<a href="/involved/?project={code}&amp;type={kind}#choose">{esc(label)} →</a>')
        out+=f'''<article class="project" id="{code}"><span class="phase">{esc(p['status'])}</span>
<h3>{esc(p['title'])}</h3><p>{esc(p['description'])}</p><p class="who">For {esc(p['audience'][:1].lower()+p['audience'][1:])}</p>
<div class="project-links">{''.join(ctas)}</div></article>\n'''
    return f'<section class="shelf"><h2>Projects</h2><div class="listings">{out}</div></section>' if out else ''
def pathways(items,kind,project):
    return '<div class="pathways">'+''.join(f'<a href="/involved/?project={project}&amp;type={kind}&amp;route={n}#choose">{esc(v)} <span aria-hidden="true">↗</span></a>' for n,v in enumerate(items))+'</div>'

extra = {
'gaming':'''<div class="feature"><img src="/public-assets/studio/blueprints.webp" alt="Blueprint tracker in the ARC Raiders Hub" width="258"><div><h2>Start with your game</h2><p>Watch the app showcase, browse real screens or try a free session planner in your browser.</p><a href="/#cinematic">See the showcase →</a> · <a href="/tools/">Gaming tools →</a> · <a href="/maps/">Maps →</a> · <a href="/guides/">Guides →</a></div></div>''',
'education':'''<section class="feature"><img src="/public-assets/studio/rituals.webp" width="258" alt="Pre-game routine screen from the Unite A Gamer app"><div><h2>Careers Through Gaming</h2><p>Our draft curriculum for Years 7–11 in England connects games to writing, science, design and computing. A proposed 12-lesson core includes <em>Who Actually Makes a Video Game?</em> and <em>Build a Game Studio</em>.</p><p>A school could try a six to eight week pilot and assess staff workload, accessibility, learning and careers awareness. We’re seeking feedback. No accreditation, adoption or endorsement is claimed.</p><a href="/publishing/">Explore Young Gamer and Play Like a Pro →</a></div></section>
<section class="shelf"><h2>What would learners practise?</h2><div class="listings">
<article><h3>Plan a balanced session</h3><p>Explore hydration, nutrition, sleep, rest and physical activity. Plan breaks and an agreed finish time with a parent or guardian.</p><a href="/tools/session-budget/">Try the session planner →</a></article>
<article><h3>Play responsibly</h3><p>Recognise unsafe messages, practise speaking up and compare what good teamwork sounds like. Families can agree boundaries and talk through difficult moments together.</p></article>
<article><h3>Turn a brief into a portfolio</h3><p>Explore an industry role, distribute tasks, then present a studio challenge. Reflect on communication, problem solving and transferable skills.</p><a href="/careers/">Follow the GIG to TAG pathway →</a></article></div></section>
<section class="shelf"><h2>How would you take part?</h2><p>Choose your role to discuss staff-led participation. Adults only. Parents and guardians manage family involvement. Never enter a pupil’s details.</p>'''+pathways(data['roles'],'education','education')+'</section>',
'publishing':'''<section class="feature"><img src="/public-assets/studio/recipes.webp" alt="The recipe browser in the Unite A Gamer app" width="258"><div><h2>Independent review</h2><p>After verifying your email, tell us your experience and availability. Approved adults receive access only to a specific revision during an assigned review round. Access is never automatic.</p><p>We welcome critical feedback. Any separately agreed compensation is independent of your opinion or endorsement.</p><a href="/involved/?manage=1#choose">Open review desk →</a></div></section>''',
'careers':'''<section class="shelf"><h2>A proposed learning pathway</h2><div class="listings"><article><h3>01 · Explore</h3><p>Gaming Industry Gateway learning tracks would introduce areas such as game art, audio, writing and quality assurance.</p></article><article><h3>02 · Make</h3><p>Respond to a studio challenge in a supervised group. Keep a brief, a first draft and a revision to show how you used feedback.</p></article><article><h3>03 · Present</h3><p>Use that portfolio to explore Talent Across Gaming. A teacher or college would coordinate any group mentoring for learners under 18.</p></article></div></section>''',
'clothing':'''<section class="shelf"><h2>Six cities. Two editions.</h2><p>Explore Regional and Neon Signature concepts. Artwork is held back for rights review. No preorders, club partnerships or product availability are implied.</p></section>''',
'partnerships':'''<section class="shelf"><h2>Choose an enquiry</h2><p>After email verification, submit your organisation and proposal privately. No payments, rates or earnings are promised. Any future paid promotion must be clearly identified as advertising before the link.</p>'''+pathways(data['partners'],'partner','industry')+'</section>',
'involved':'''<section class="shelf" id="choose"><h2>Interests &amp; private access</h2>
<p>For adults aged 18 and over. Parents or guardians take part for their family. Keep children’s names and personal information out of every response.</p>
<div class="choice-links"><a href="/#beta-signup">App beta signup →</a><a href="/involved/?manage=1#choose">Manage preferences &amp; reviews →</a><a href="/involved/#choose">Register interests →</a></div>
<div id="portal"></div><p id="notice" role="status" tabindex="-1"></p>
<noscript>Enable JavaScript for verified access. For assistance contact contact@mobcorp.co.uk.</noscript>
<p><a href="/privacy#participation">How MobCorp Ltd handles your information</a></p></section>'''
}
for key,(title,headline,description) in sections.items():
    path=WEB/key/'index.html'
    path.parent.mkdir(exist_ok=True)
    script='<script defer src="/public-assets/participate.js"></script>' if key=='involved' else ''
    privacy='<meta name="robots" content="noindex,nofollow">' if key=='involved' else ''
    structured = json.dumps({'@context':'https://schema.org','@type':'CollectionPage','name':title,
                             'url':f'https://uniteagamer.com/{key}/','description':description,
                             'inLanguage':'en-GB','publisher':{'@type':'Organization','name':'MobCorp Ltd'}})
    path.write_bytes(f'''<!doctype html><html lang="en-GB"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">{privacy}
<title>{esc(title)} | Unite A Gamer</title><meta name="description" content="{esc(description)}"><link rel="canonical" href="https://uniteagamer.com/{key}/">
<meta property="og:image" content="https://uniteagamer.com/public-assets/studio/social.png"><meta property="og:title" content="{esc(title)} | Unite A Gamer">
<link rel="icon" href="/public-assets/studio/favicon-64.png"><link rel="apple-touch-icon" href="/public-assets/studio/apple-touch-icon-180.png">
<link rel="stylesheet" href="/public-assets/site.css"><link rel="stylesheet" href="/public-assets/studio/identity.css">
<link rel="stylesheet" href="/public-assets/portfolio.css">{script}<script type="application/ld+json">{structured}</script></head>
<body class="portfolio {key}"><a class="skip-link" href="#main">Skip to content</a>
<header class="site-header"><div class="container header-inner">{brand}<nav aria-label="Shortcuts"><a href="/#apps">Apps</a><a href="/tools/">Tools</a><a href="/about/">About</a><a href="/involved/#choose">Get involved</a></nav></div></header>
<main class="container" id="main">
<div class="intro"><p class="label">{esc(title)}</p><h1>{esc(headline)}</h1><p>{esc(description)}</p></div>
{navigation(key) if key!='involved' else ''}
{extra.get(key,'')}{cards(key)}
{navigation(key) if key=='involved' else ''}
</main><footer class="site-footer"><div class="container">{brand}<p>Unite A Gamer is the gaming brand of MobCorp Ltd.</p>
<a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/support">Support</a> · <a href="/about/">About us</a></div></footer></body></html>
'''.encode())
(WEB/'public-assets/catalogue.json').write_bytes((json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n').encode())
