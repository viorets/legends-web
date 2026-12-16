"""Fetch the latest LEGENDS party image the way the guild bot does: two or more plain HTTPS GETs, no login.

Usage: python tools/fetch_party.py <bot_key> <woe|woc> [out.png]
The bot key and API key are in the app under Admin > Bot access. Stdlib only.
"""
import base64, json, os, sys, urllib.error, urllib.request

PROJECT = os.environ.get('LEGENDS_PROJECT', 'legends-guild-party')
API_KEY = os.environ.get('LEGENDS_API_KEY', 'AIzaSyBQNSZwUo-yJ0G_f3LdWWLejAsLFUX5VAs')
BASE = os.environ.get('LEGENDS_FIRESTORE', 'https://firestore.googleapis.com')  # emulator: http://127.0.0.1:8080


def get(doc_id):
    url = f'{BASE}/v1/projects/{PROJECT}/databases/(default)/documents/botExports/{doc_id}?key={API_KEY}'
    with urllib.request.urlopen(url, timeout=30) as r:
        return json.load(r)['fields']


def fetch(key, war):
    meta = get(f'{key}_{war}')
    parts = int(meta['parts']['integerValue'])
    png = base64.b64decode(''.join(get(f'{key}_{war}_{i}')['data']['stringValue'] for i in range(parts)))
    assert png[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG'
    assert len(png) == int(meta['bytes']['integerValue']), 'size mismatch'
    return meta['fileName']['stringValue'], int(meta['at']['integerValue']), png


if __name__ == '__main__':
    key, war = sys.argv[1], sys.argv[2]
    try:
        name, at, png = fetch(key, war)
    except urllib.error.HTTPError as e:
        sys.exit(f'No shared {war} image for this key (HTTP {e.code}): wrong key, or nobody has exported since the key was made.')
    out = sys.argv[3] if len(sys.argv) > 3 else name
    open(out, 'wb').write(png)
    print(f'{out}: {len(png)} bytes, exported at {at} (ms since epoch)')
