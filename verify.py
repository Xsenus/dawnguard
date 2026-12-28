"""Read-only release checks. No portal sessions, authentication or writes."""
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.request import Request, urlopen
import zipfile

ROOT = Path(__file__).resolve().parent
SITE = 'https://dawn.xsenplay.ru'
ARCHIVE = 'dawn-xsenplay-1.32.10.zip'
DIGEST = 'e3234fa8299ae00fe64db17ebd399f2d52629b506917703e5631e5ae61ad0ce8'
JS = 'assets/dawn-83e6a683.js'
CSS = 'assets/style-14b84a56.css'
EXTRA = 'assets/xsen-7c1bec44.js'
CONFIG = json.loads((ROOT / 'portal/dawn.json').read_text(encoding='utf-8'))


def require(condition, label):
    if not condition:
        raise ValueError(label)


def digest(content):
    return hashlib.sha256(content).hexdigest()


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = []

    def handle_starttag(self, name, attrs):
        self.tags.append((name, dict(attrs)))

    def has(self, name, attrs):
        return any(tag == name and all(props.get(k) == v for k, v in attrs.items())
                   for tag, props in self.tags)


def page_check(html, live):
    page = Page()
    page.feed(html.decode('utf-8'))
    require(page.has('meta', {'name': 'application-version', 'content': '1.32.10'}), 'version in HTML')
    require(page.has('link', {'rel': 'stylesheet', 'href': './' + CSS}), 'CSS in HTML')
    require(page.has('button', {'id': 'air'}), 'airship button')
    require('12 600 битв' in html.decode('utf-8'), 'campaign length')
    original = page.has('script', {'src': './' + JS})
    if live:
        require(page.has('script', {'src': '/xplay/sync.js', 'data-entry': './' + JS}), 'sync loader entry')
        require(not original, 'duplicate game bootstrap')
    else:
        require(original, 'ZIP game entry')


def loader_check(content):
    text = content.decode('utf-8')
    match = re.search(r'\bconst\s+appearanceMap\s*=\s*', text)
    require(match, 'appearanceMap missing, inspect new loader format')
    settings, _ = json.JSONDecoder().raw_decode(text[match.end():])
    require(settings.get('dawn') == CONFIG, 'appearanceMap.dawn differs from portal/dawn.json')


def get(path, limit):
    target = SITE + '/' + path
    req = Request(target, headers={'Cache-Control': 'no-cache', 'Accept-Encoding': 'identity'})
    with urlopen(req, timeout=25) as response:
        require(response.status == 200 and response.geturl() == target, 'unexpected status or redirect ' + path)
        content = response.read(limit + 1)
        require(len(content) <= limit, 'unexpected size ' + path)
        return content


def main():
    if sys.argv[1:] not in ([], ['--live'], ['--live', '--all']):
        raise SystemExit('python3 verify.py [--live [--all]]')
    live = '--live' in sys.argv
    archive = ROOT / ARCHIVE
    require(digest(archive.read_bytes()) == DIGEST, 'XsenPlay ZIP SHA-256')
    with zipfile.ZipFile(archive) as z:
        require(len(z.namelist()) == len(set(z.namelist())) == 87, 'ZIP file count')
        require(z.testzip() is None, 'ZIP CRC')
        page_check(z.read('index.html'), False)
        extras = (ROOT / 'portal' / Path(EXTRA).name).read_bytes()
        files = {JS: z.read(JS), CSS: z.read(CSS), EXTRA: extras}
        for name, body in files.items():
            require(digest(body)[:8] == Path(name).stem.split('-')[-1], 'hash mismatch ' + name)
        require(CONFIG == {'sku':'banners','original':'./'+JS,'target':'./'+EXTRA}, 'banner mapping')
        print('OK 1.32.10 ZIP, 87 files, CSS, JS and banner module', flush=True)
        if live:
            page_check(get('', 200000), True)
            loader_check(get('xplay/sync.js', 500000))
            if '--all' in sys.argv:
                files.update({p: z.read(p) for p in z.namelist() if p != 'index.html'})
            for name, expected in files.items():
                require(get(name, len(expected)) == expected, 'deployed bytes differ ' + name)
            print('OK public HTML, sync mapping and', len(files), 'files. Test real login separately.')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        sys.exit('FAIL ' + str(exc))
