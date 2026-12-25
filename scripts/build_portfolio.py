"""Generate indexable UAG sections and the public allow-list from the server catalogue."""
import json
from html import escape as esc
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'
data = json.loads((ROOT/'functions/uag_catalogue.json').read_text(encoding='utf8'))
projects = data['projects']
sections = {
    'gaming': ('Gaming apps','Find your next session.','Discover our three companion and community apps, plus the proposed tools for family gaming, matching, privacy and making better use of your time. Beta availability and launch dates are not yet confirmed.'),
    'education': ('Education & books','Bring games into the classroom.','Careers Through Gaming connects school subjects to the people who make games. Discover our draft classroom programme, family learning and safety projects, and help shape an educator-led pilot.'),
    'publishing': ('Publishing','Read. Practise. Play.','Browse the working catalogue. Join a release list, request an advance copy or offer an independent review. Publication dates and review copies are unconfirmed.'),
    'careers': ('Careers & opportunities','From player to portfolio.','Explore skills, portfolio development and the proposed journey from education to employment in games and related creative roles. No vacancies or guaranteed placements are advertised.'),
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
'education':'''<section class="feature"><img src="/public-assets/studio/rituals.webp" width="258" alt="Pre-game routine screen from the Unite A Gamer app"><div><h2>Careers Through Gaming</h2><p>Our draft curriculum for Years 7–11 in England connects games to writing, science, design and computing. A proposed 12-lesson core includes <em>Who Actually Makes a Video Game?</em> and <em>Build a Game Studio</em>.</p><p>The draft 12-lesson pilot includes teacher materials, student activities, assessment and SEND adaptations. A school could assess staff workload, accessibility, learning and careers awareness. We’re seeking feedback. No accreditation, adoption or endorsement is claimed.</p><a href="/publishing/">Explore Young Gamer and Play Like a Pro →</a></div></section>
<section class="shelf"><h2>What would learners practise?</h2><div class="listings">
<article><h3>Plan a balanced session</h3><p>Explore hydration, nutrition, sleep, rest and physical activity. Plan breaks and an agreed finish time with a parent or guardian.</p><a href="/tools/session-budget/">Try the session planner →</a></article>
<article><h3>Play responsibly</h3><p>Recognise unsafe messages, practise speaking up and compare what good teamwork sounds like. Families can agree boundaries and talk through difficult moments together.</p></article>
<article><h3>Turn a brief into a portfolio</h3><p>Explore an industry role, distribute tasks, then present a studio challenge. Reflect on communication, problem solving and transferable skills.</p><a href="/careers/">Explore the education-to-careers pathway →</a></article></div></section>
<section class="shelf"><h2>How would you take part?</h2><p>Choose your role to discuss staff-led participation. Adults only. Parents and guardians manage family involvement. Never enter a pupil’s details.</p>'''+pathways(data['roles'],'education','education')+'</section>',
'publishing':'''<section class="feature"><img src="/public-assets/studio/recipes.webp" alt="The recipe browser in the Unite A Gamer app" width="258"><div><h2>Independent review</h2><p>After verifying your email, tell us your experience and availability. Approved adults receive access only to a specific revision during an assigned review round. Access is never automatic.</p><p>We welcome critical feedback. Any separately agreed compensation is independent of your opinion or endorsement.</p><a href="/involved/?manage=1#choose">Open review desk →</a></div></section>''',
'careers':'''<section class="shelf"><h2>A proposed learning pathway</h2><div class="listings"><article><h3>01 · Explore</h3><p>The proposed Jobs in Gaming education strand introduces areas such as game art, audio, writing and quality assurance through teacher-led activities.</p></article><article><h3>02 · Make</h3><p>Respond to a studio challenge in a supervised group. Keep a brief, a first draft and a revision to show how you used feedback.</p></article><article><h3>03 · Present</h3><p>Age-eligible candidates could later use their portfolio in Gaming Industry Gateway, with Talent Across Gaming designed for participating employers. A teacher or college would coordinate any group mentoring for learners under 18.</p></article></div></section>''',
'clothing':'''<section class="shelf"><h2>Six cities. Two editions.</h2><p>Explore Regional and Neon Signature concepts. Artwork is held back for rights review. No preorders, club partnerships or product availability are implied.</p></section>''',
'partnerships':'''<section class="shelf"><h2>Choose an enquiry</h2><p>After email verification, submit your organisation and proposal privately. No payments, rates or earnings are promised. Any future paid promotion must be clearly identified as advertising before the link.</p>'''+pathways(data['partners'],'partner','industry')+'</section>',
'involved':'''<section class="shelf" id="choose"><h2>Interests &amp; private access</h2>
<p>For adults aged 18 and over. Parents or guardians take part for their family. Keep children’s names and personal information out of every response.</p>
<div class="choice-links"><a href="/#beta-signup">App beta signup →</a><a href="/involved/?manage=1#choose">Manage preferences &amp; reviews →</a><a href="/involved/#choose">Register interests →</a></div>
<div id="portal"></div><p id="notice" role="status" tabindex="-1"></p>
<noscript>Enable JavaScript for verified access. For assistance contact contact@mobcorp.co.uk.</noscript>
<p><a href="/privacy#participation">How MobCorp Ltd handles your information</a></p></section>'''
}

def editorial(title, introduction, entries):
    """Publish explanatory content without creating new consent project identifiers."""
    blocks = []
    for heading, copy, link, label in entries:
        cta = f'<p><a href="{esc(link, quote=True)}">{esc(label)} →</a></p>' if link else ''
        blocks.append(f'<article><h3>{esc(heading)}</h3><p>{esc(copy)}</p>{cta}</article>')
    return f'<section class="shelf"><h2>{esc(title)}</h2><p>{esc(introduction)}</p><div class="listings">{"".join(blocks)}</div></section>'

extra['gaming'] += editorial(
    'Make gaming fit your life',
    'The wider Unite A Gamer design brings together several different purposes. The following are planned or in development, not access links to released apps.',
    [
    ('My Hub and weekly planning', 'The proposed personal hub would show selected games and useful features, with the option to pin, hide or restore them. A weekly plan could account for shifts, family commitments and gaming availability. A player with a spare 45 minutes could reserve five minutes to finish and choose an activity suited to the remaining 40.', '/tools/session-budget/', 'Plan a session with our public tool'),
    ('Quick Picks', 'Rather than spending the first part of a short session deciding what to do, the proposed planner would narrow activities by a player’s available time, priorities and progress. An estimate is a planning aid, not a promise that every activity will finish on time.', '/involved/?project=gta&type=news#choose', 'Follow GTA Hub and planning updates'),
    ('PAC-G — Parent And Child Gaming', 'A concept for two parent-and-child pairs to arrange shared gaming. Both parents would choose the game, time and communication rules and participate throughout. Children would not have public discovery or unrestricted messaging. Formal safeguarding and privacy review is required before launch.', '/involved/?project=game-time&type=news#choose', 'Follow family gaming updates'),
    ('PlayBank / Game Time', 'A family could agree gaming minutes in advance, approve a completed chore once and set aside earned time for a weekend session. The proposed tool includes time limits, parent-approved requests and countdowns, while leaving console access and the final decision with parents.', '/involved/?project=game-time&type=news#choose', 'Follow family gaming updates'),
    ('Love A Gamer', 'A separate adult-only relationship concept with its own opt-in profile and visibility. A gaming invitation would never activate dating discovery. The concept is not accepting matches, and no dating service has launched.', '/involved/?project=uag&type=news#choose', 'Follow wider UAG development'),
    ('Community and gaming for good', 'The roadmap explores creator-led events, friendly competitions, community participation, veteran-led gaming and charity sessions. Hosts, conduct, accessibility and any fundraising arrangements would need to be clear before participation opens.', '/involved/?project=uag&type=news#choose', 'Follow community development'),
    ('Life Balance', 'A proposed planning space for adults who want to protect gaming time without forgetting other commitments. Shared time slots would only be visible to people invited to see them, and sharing could be revoked.', '/involved/?project=uag&type=news#choose', 'Follow Unite A Gamer')
    ])
extra['education'] += editorial(
    'Where classroom subjects meet a games studio',
    'You do not need to be a gamer to understand how a studio works. The draft programme starts with an existing curriculum or careers objective and uses original design challenges as the context.',
    [
    ('English and narrative', 'Writers use dialogue to give characters personality and help a player understand a decision. A classroom activity can compare two original dialogue choices, ask how each changes a character’s motivation and have learners justify a revision.', None, None),
    ('Maths and studio business', 'Games teams use percentages, probability and budgets to make decisions. Learners could allocate a fictional project budget across art, sound, development and testing, explain the trade-offs and recalculate if resources change.', None, None),
    ('Science and computing', 'An original game-design scenario can introduce friction, forces, motion, algorithms, data or collision behaviour. Learners can describe what should happen, test a simple prediction and explain how a programmer and tester would collaborate.', None, None),
    ('Art, music and performance', 'Games combine visual design, environmental storytelling, sound, voice and performance. A classroom group could create an original character brief, sketch a setting or describe a soundscape, then explain the role each contributor would play.', None, None),
    ('Business, marketing and accessibility', 'A studio needs people in finance, recruitment, marketing, production and player support as well as development. Groups could present a launch plan and check whether their design includes different access needs.', None, None),
    ('Game Safe and family learning', 'The draft programme explores privacy, misleading giveaways, account security, online conduct, reporting and shared family boundaries. A useful first conversation is to agree who a child can ask for help and what information must stay private during an online session.', '/involved/?project=safe&type=review#choose', 'Offer Game Safe feedback'),
    ('Jobs in Gaming (JIG) and enrichment', 'The wider design proposes a teacher-led lesson library, original studio projects and an optional Game Makers Club. The planned pilot materials include lesson guidance, student workbooks and assessment. Later school events could recognise writing, art, audio, accessibility, teamwork and safe participation as well as play.', '/involved/?project=education&type=review#choose', 'Apply to review the education programme'),
    ('Review and accessibility', 'We are seeking feedback on clarity, teacher workload, curriculum relevance, SEND adaptations, age suitability and safety. Suggested participation includes reviewing materials, discussing a supervised school pilot or contributing an industry role example. No pupil details should be submitted.', '/involved/?project=education&type=education#choose', 'Register educator interest')
    ])
extra['publishing'] += editorial(
    'How to build a useful practice habit',
    'The publishing projects are intended to help readers turn ideas into small practical activities. These are original public tips, not extracts from unpublished manuscripts.',
    [
    ('Learn together', 'Before a family session, agree one thing to practise: explaining a decision, listening to a teammate or taking turns. Afterwards, ask each person what helped. Measure the quality of the conversation rather than who won.', '/involved/?project=young&type=books#choose', 'Follow Young Gamer'),
    ('Practise one thing at a time', 'Pick a skill, define what a successful attempt looks like and set a short session. Review a few attempts, make one change and try again. A consistent process is easier to learn from than changing several things at once.', '/involved/?project=rookie&type=books#choose', 'Follow the Rookie volume'),
    ('Review decisions, not just results', 'After a match, identify one choice you would repeat and one you would change. If playing as a team, compare what each person understood at that moment. This gives you a specific communication or practice goal next time.', '/involved/?project=pro&type=books#choose', 'Follow Play Like a Pro'),
    ('Recipes and routines', 'A practical recipe should identify ingredients, equipment, preparation time, allergens where relevant and storage instructions. We welcome review from adults who can comment on whether our draft recipes are clear, usable and suitable for their intended audience.', '/involved/?project=essential&type=review#choose', 'Offer recipe review feedback')
    ])
extra['careers'] += editorial(
    'Explore careers beyond playing games',
    'A game is made by a team of people with different skills. Our proposed education, candidate and employer routes are intended to make those roles easier to understand. The latest design separates Jobs in Gaming (education), Gaming Industry Gateway (candidates) and Talent Across Gaming (employers).',
    [
    ('Creative and production careers', 'Art, animation, writing, voice, sound, editing and production all contribute to the way an experience feels. Many of the underlying skills also appear in film, television, theatre and music. We are interested in exploring that crossover with contributors; no separate creative-industry service is announced.', '/involved/?project=creator&type=creator#choose', 'Register creative interest'),
    ('Technology, quality and accessibility', 'Programming, quality assurance, data, research and accessibility help teams understand and improve products. A starter portfolio can include an original brief, a prototype, a test record and an explanation of changes made after feedback.', '/involved/?project=gig&type=education#choose', 'Explore the proposed learning pathway'),
    ('Business and community', 'Games studios also need operations, finance, talent, publishing, customer support, marketing and community specialists. Relevant experience outside games can become useful evidence when described in terms of the problem solved and the result.', '/involved/?project=industry&type=partner#choose', 'Discuss an industry partnership'),
    ('Career progression and fair discovery', 'The candidate-facing Gateway concept would let eligible adults present relevant experience and skills. Talent Across Gaming would allow employers to review suitable evidence, with identity release controlled by the candidate. Classroom records would not become recruitment profiles.', '/involved/?project=tag&type=partner#choose', 'Follow employer-side development')
    ])
extra['clothing'] += editorial(
    'Help shape the design direction',
    'The clothing catalogue brings gaming culture, family themes and regional identity together. All items remain concepts or in development, with no public sales or licensed-club claims.',
    [
    ('Local identity', 'The Regional collection considers individual city character, while Neon Signature explores a shared direction across the range. Feedback on which cities and styles interest you can help prioritise future design development.', '/involved/?project=regional&type=clothing#choose', 'Follow regional clothing'),
    ('Family and gaming culture', 'Family clothing and gamer-parent ideas are separate from the adult humour range. Interested parents and designers can follow the development of these projects without placing an order.', '/involved/?project=family&type=clothing#choose', 'Follow family clothing')
    ])
extra['mobcorp'] = editorial(
    'A portfolio of practical problems',
    'These are early-stage MobCorp concepts outside the core Unite A Gamer offer. They are not live services. Individual project interests are available below, so you can follow only the ideas that matter to you.',
    [
    ('Grassroots football', 'The football concepts cover team administration, tactics, player progression, reports, local participation and finding a match. They explore related problems faced by coaches, volunteers and players, with each product’s scope still to be agreed.', '/involved/?project=rooty&type=portfolio#choose', 'Follow Rooty'),
    ('Occasions, collection and holidays', 'The wider pipeline also explores event coordination, photo-led collection enquiries and holiday accommodation discovery. These are research and design ideas rather than booking or collection services.', '/involved/?project=oso&type=portfolio#choose', 'Follow Our Special Occasion'),
    ('Responsible early development', 'Social concepts such as adult introductions and anonymous sharing would require dedicated privacy, moderation and safety designs. MOVE and Planet remain in the pipeline, but we are not publishing unconfirmed features or dates.', None, None)
    ])
extra['partnerships'] += editorial(
    'Ways to contribute',
    'We are interested in practical collaborations across gaming, learning, publishing and creative work. A proposal is an enquiry, not a commercial agreement.',
    [
    ('Educators and schools', 'Review draft learning activities, give accessibility feedback or discuss a supervised pilot. We particularly welcome classroom teachers, careers leads, SEND professionals and safeguarding specialists.', '/involved/?project=education&type=review#choose', 'Offer education feedback'),
    ('Studios and creative practitioners', 'Share how your role works, discuss an original studio challenge suitable for supervised learning or explore adult portfolio feedback. We welcome perspectives across technology, performance, sound, art and production.', '/involved/?project=industry&type=partner#choose', 'Propose an industry partnership'),
    ('Publishing, design and distribution', 'Discuss the usability of draft books, original illustration or clothing design, or future distribution. No private manuscript access, royalty arrangement or commission is automatic.', '/involved/?project=pro&type=distribution#choose', 'Discuss publishing distribution')
    ])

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
