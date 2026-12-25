"""Verify public editorial expansion and the stable catalogue consent contract."""
import json
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, parse_qs
import unittest

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'
CATALOGUE = json.loads((ROOT/'functions/uag_catalogue.json').read_text(encoding='utf8'))
SECTIONS = ('gaming', 'education', 'publishing', 'careers', 'clothing', 'mobcorp', 'partnerships')

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.ids = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            self.ids.append(attrs['id'])
        if tag == 'a' and 'href' in attrs:
            self.links.append(attrs['href'])

class PortfolioContentTest(unittest.TestCase):
    def test_public_registry_matches_server(self):
        self.assertEqual(CATALOGUE, json.loads((WEB/'public-assets/catalogue.json').read_text(encoding='utf8')))
        self.assertEqual(len(CATALOGUE['projects']), 52)

    def test_editorial_actions_use_existing_consent_keys(self):
        for section in SECTIONS:
            page = Page()
            html = (WEB/section/'index.html').read_text(encoding='utf8')
            page.feed(html)
            self.assertEqual(len(page.ids), len(set(page.ids)), section)
            self.assertNotIn('adsbygoogle.js', html)
            for href in page.links:
                u = urlsplit(href)
                if u.path == '/involved/' and 'project=' in u.query:
                    q = parse_qs(u.query)
                    project = CATALOGUE['projects'][q['project'][0]]
                    self.assertIn(q['type'][0], project['interests'], href)
                self.assertNotIn('web.app', href)
                self.assertNotIn('firebaseapp.com', href)
                self.assertNotIn(u.path, ('/app', '/app/', '/app.html'))

    def test_every_project_is_rendered(self):
        for code, project in CATALOGUE['projects'].items():
            page = Page()
            page.feed((WEB/project['group']/'index.html').read_text(encoding='utf8'))
            self.assertIn(code, page.ids)

    def test_key_discovered_projects_have_public_context(self):
        expected = {
            'gaming': ('Quick Picks', 'PAC-G', 'PlayBank', 'Love A Gamer', 'Life Balance'),
            'education': ('Jobs in Gaming', 'English and narrative', 'Game Makers Club', 'SEND'),
            'careers': ('Gaming Industry Gateway', 'Talent Across Gaming', 'film, television, theatre and music'),
            'mobcorp': ('Rooty', 'Our Special Occasion', 'Grassroots football', 'MOVE and Planet'),
        }
        for section, headings in expected.items():
            html = (WEB/section/'index.html').read_text(encoding='utf8')
            for heading in headings:
                self.assertIn(heading, html)

if __name__ == '__main__':
    unittest.main()
