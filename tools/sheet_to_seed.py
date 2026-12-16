"""One-time seed: [ROM] LEGENDS Party xlsx (+ class form xlsx) -> tools/out/seed.json and public/icons/*.png.

Usage: python -I tools/sheet_to_seed.py <party.xlsx> <form.xlsx>
Export both Google Sheets as .xlsx first (File > Download > Microsoft Excel). Stdlib only.
The seed.json is then loaded from the app's Admin page (Import seed).
"""
import json, re, sys, zipfile, xml.etree.ElementTree as ET
from pathlib import Path

M = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
ROOT = Path(__file__).resolve().parent.parent

CODES = {  # Members!Avaliable_job short codes -> class names
    'Jor': 'Jörmungandr', 'LMX': 'Liu Mao Xing', 'Ellinia': 'Ellinia', 'Elf': 'Ancient Artifact User',
    'Dancer': 'Luna Danseuse', 'Bard': 'Solar Trouvere', 'SA': 'Saint', 'PD': 'Phantom Dancer',
    'Ais': 'Ais Wallenstein', 'Himmel': 'Himmelmez', 'Oscar': 'Oscar', 'Morroc': 'Morroc',
    'CM': 'Chronomancer', 'Hela': 'Hela', 'Rath': 'Rathgricy', 'BG': 'Begetter', 'SB': 'Soul binder',
    'Fenrir': 'Fenrir', 'Kafra': 'Kafra', 'Nameless': 'The Nameless', 'SBX': 'Blade soul',  # SBX = Soul Blade
}
CLASSES = ['Jörmungandr', 'Rathgricy', 'Ellinia', 'Liu Mao Xing', 'The Nameless', 'Luna Danseuse',
           'Solar Trouvere', 'Blade soul', 'Chronomancer', 'Ancient Artifact User', 'Morroc', 'Kafra',
           'Wataru', 'Fenrir', 'Hela', 'Begetter', 'Phantom Dancer', 'Saint', 'Ais Wallenstein',
           'Bell Cranel', 'Oscar', 'Himmelmez', 'Soul binder', 'Monokuma', 'Junko Enosima']
assert len(CLASSES) == 25 and all(v in CLASSES for v in CODES.values())


_js = (ROOT / 'public' / 'js' / 'skills.js').read_text(encoding='utf8')
SKILLS = [s['name'] for s in json.loads(_js[_js.index('['):_js.rindex(']') + 1])]
_norm = lambda s: re.sub(r'[^a-z]', '', s.lower())
# How guild members actually typed skills in the form (letters only) -> catalogue name.
ALIASES = {'dispel': 'Remove Buff', 'wb': 'White Barrier', 'ampmagic': 'Amplify Magic Power', 'amplifymagic': 'Amplify Magic Power',
           'humanheartlight': "Human's Heart Light", 'humanheartslight': "Human's Heart Light", 'trancedence': 'Transcendence',
           'edenblessing': 'Eden Team Blessing'}
_known = sorted([(_norm(s), s) for s in SKILLS] + list(ALIASES.items()), key=lambda x: -len(x[0]))  # longest first


def parse_inherit(text):
    """Free-text 'Inherit Skills' answer -> (['White Barrier II', ...], 'parts that matched no skill')."""
    found, rest = [], []
    for part in re.split(r'[,/](?![^(]*\))', text or ''):  # not inside brackets
        p = re.sub(r'\(.*?\)|-?\s*lv\.?\s*\d+', '', part, flags=re.I).strip(' -')
        tier = re.search(r'(?:\s|(?<=[a-z]))(ii|ll|2|i|1)$', p, re.I)
        n = _norm(p[:tier.start()] if tier else p)
        name = next((s for k, s in _known if n.startswith(k)), None) if len(n) > 1 else None
        if name:
            t = {'ii': ' II', 'll': ' II', '2': ' II', 'i': ' I', '1': ' I'}[tier.group(1).lower()] if tier else ''
            if name + t not in found:
                found.append(name + t)
        elif part.strip(' -'):
            rest.append(part.strip())
    return found, ', '.join(rest)


assert parse_inherit('White Barrier II, Remove Buff (Dispel), Dolan Trick') == (['White Barrier II', 'Remove Buff', 'Dolan Trick'], '')
assert parse_inherit("Oceanic Power II / Trancedence / Human Heart�s Light") == (['Oceanic Power II', 'Transcendence', "Human's Heart Light"], '')
assert parse_inherit('WB1, Amp Magic II - Lv.10, Amplify Magic Power ll, amplify magic 2') == (['White Barrier I', 'Amplify Magic Power II'], '')
assert parse_inherit('Resu, -, M.pen.') == ([], 'Resu, M.pen.')


def slug(name):
    return re.sub(r'[^a-z0-9]+', '-', name.lower().replace('ö', 'o')).strip('-')


def key(name):  # loose match: sheet boards use normalised IGNs ("PENTOR" for "PENŦOR")
    return re.sub(r'[^0-9a-z\u0E00-\u0E7F\u3040-\u9fff\uac00-\ud7af]', '', (name or '').lower())


class Book:
    def __init__(self, path):
        z = self.z = zipfile.ZipFile(path)
        ss = ET.fromstring(z.read('xl/sharedStrings.xml')).findall(M + 'si')
        self.ss = [''.join(t.text or '' for t in si.iter(M + 't')) for si in ss]
        rel = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
        sheets = ET.fromstring(z.read('xl/workbook.xml')).find(M + 'sheets')
        self.paths = {s.get('name'): 'xl/' + rel[s.get(R + 'id')].lstrip('/').replace('xl/', '') for s in sheets}

    def grid(self, name):
        out = {}
        for c in ET.fromstring(self.z.read(self.paths[name])).iter(M + 'c'):
            v = c.find(M + 'v')
            if v is None:
                continue
            m = re.match(r'([A-Z]+)(\d+)', c.get('r'))
            col = 0
            for ch in m.group(1):
                col = col * 26 + ord(ch) - 64
            val = self.ss[int(v.text)] if c.get('t') == 's' else (v.text or '')
            out[(int(m.group(2)), col)] = val.strip()
        return out


def uid_str(v):
    try:
        return str(int(float(v)))
    except (TypeError, ValueError):
        return ''


def no_str(v):
    try:
        return str(int(float(v)))
    except ValueError:
        return v  # "M2"


def extract_icons(book):
    """Icons are images anchored in IMAGEROLE LOOKUP column B, row = class row in column A."""
    path = book.paths['IMAGEROLE LOOKUP']
    rels = ET.fromstring(book.z.read(path.replace('worksheets/', 'worksheets/_rels/') + '.rels'))
    drawing = 'xl/drawings/' + Path(rels[0].get('Target')).name
    drels = {r.get('Id'): 'xl/media/' + Path(r.get('Target')).name for r in
             ET.fromstring(book.z.read(drawing.replace('drawings/', 'drawings/_rels/') + '.rels'))}
    g = book.grid('IMAGEROLE LOOKUP')
    xml = book.z.read(drawing).decode()
    out = ROOT / 'public' / 'icons'
    out.mkdir(parents=True, exist_ok=True)
    found = set()
    for a in re.findall(r'<xdr:oneCellAnchor>.*?</xdr:oneCellAnchor>|<xdr:twoCellAnchor.*?</xdr:twoCellAnchor>', xml, re.S):
        col = int(re.search(r'<xdr:col>(\d+)</xdr:col>', a).group(1))
        row = int(re.search(r'<xdr:row>(\d+)</xdr:row>', a).group(1)) + 1
        emb = re.search(r'r:embed="([^"]+)"', a)
        if not emb:
            continue
        if col == 1 and g.get((row, 1)) in CLASSES and g[(row, 1)] not in found:
            name = g[(row, 1)]
        elif col == 6 and row == 1:
            name = 'attention'
        else:
            continue
        found.add(name)
        (out / (slug(name) + '.png')).write_bytes(book.z.read(drels[emb.group(1)]))
    return found


def main(party_xlsx, form_xlsx):
    book = Book(party_xlsx)
    icons = extract_icons(book)
    missing_icons = [c for c in CLASSES + ['attention'] if c not in icons]

    form = {}
    fb = Book(form_xlsx)
    fg = fb.grid(list(fb.paths)[0])
    split = lambda s: [x.strip() for x in (s or '').split(',') if x.strip() in CLASSES]
    for r in range(2, 1000):
        uid = uid_str(fg.get((r, 3)))
        if uid:  # later answers overwrite earlier ones
            inherit, note = parse_inherit(fg.get((r, 5)))
            form[uid] = {'jobs': split(fg.get((r, 7))), 'woe': split(fg.get((r, 8))), 'woc': split(fg.get((r, 9))),
                         'inherit': inherit, 'inheritNote': note}

    g = book.grid('Members')
    members, unknown_codes = {}, set()
    for r in range(2, 200):
        ign = g.get((r, 4))
        if not ign:
            continue
        no = no_str(g[(r, 2)])
        jobs = []
        for code in (g.get((r, 5)) or '').split(','):
            code = code.strip()
            if code in CODES:
                jobs.append(CODES[code])
            elif code:
                unknown_codes.add(code)
        woe, woc = g.get((r, 6)), g.get((r, 8))
        uid = uid_str(g.get((r, 13)))
        f = form.get(uid, {})
        jobs += f.get('jobs', []) + [c for c in (woe, woc) if c in CLASSES]
        jobs = [c for c in CLASSES if c in jobs]  # dedupe, stable class order
        members[no] = {
            'ign': ign, 'norm': g.get((r, 3)) or '', 'key': key(g.get((r, 3)) or ign), 'uid': uid,
            'type': {'SUP': 'SUP', 'DPS': 'DPS'}.get(g.get((r, 10)), 'Both' if g.get((r, 10)) else ''),
            'line': g.get((r, 11), ''), 'notes': g.get((r, 14), ''), 'jobs': jobs,
            'prefWoe': f.get('woe') or ([woe] if woe in CLASSES else []),
            'prefWoc': f.get('woc') or ([woc] if woc in CLASSES else []),
            'inherit': f.get('inherit', []), 'inheritNote': f.get('inheritNote', ''),
            'excludeFromReports': False, 'active': True,
        }
    by_key = {}
    for no, m in members.items():
        by_key.setdefault(m['key'], no)
        by_key.setdefault(key(m['ign']), no)

    unmatched = []

    def slot(name, job):
        if not name or name.startswith('#'):
            return None
        no = by_key.get(key(name))
        if not no:
            unmatched.append(name)
            return None
        return {'no': no, 'job': job if job in CLASSES else (members[no]['jobs'] or [''])[0]}

    def read_parties(sheet, starts):
        """starts: list of (header_row, name_col, has_label). Party blocks are 4 columns wide."""
        sg, slots = book.grid(sheet), {}
        for header_row, cols, label_rows in starts:
            for col in cols:
                head = sg.get((header_row, col), '')
                n = int(re.sub(r'\D', '', head))
                first = header_row + 1 + label_rows
                for i in range(6):
                    s = slot(sg.get((first + i, col)), sg.get((first + i, col + 1)))
                    if s:
                        slots[f'{n}_{i + 1}'] = s
        return slots

    five = [7, 11, 15, 19, 23]
    woe_slots = read_parties('WOE 3 ZONE', [(6, five, 0), (14, [7, 11], 0), (25, five, 0), (33, [7, 11], 0),
                                            (44, five, 0), (52, [7], 0)])
    woc_slots = read_parties('WOC', [(5, [11, 15, 19], 1), (15, [11, 15, 19], 1), (26, [11, 15, 19], 1),
                                     (37, five, 1), (48, [11, 15, 19], 1), (59, five, 1)])

    zone = lambda name, bg, border, count, per_row=5: {'name': name, 'bg': bg, 'border': border,
                                                         'count': count, 'perRow': per_row}
    boards = {
        'woe': {'title': 'WOE', 'zones': [
            zone('ZONE A', '#C5EFFF', '#8FE0FF', 7), zone('ZONE B', '#FFF2CC', '#FFE599', 7),
            zone('ZONE C', '#F7E9FF', '#E8C3FD', 6)], 'labels': {}, 'slots': woe_slots, 'absent': []},
        'woc': {'title': 'WOC', 'zones': [
            zone('ZONE A', '#C5EFFF', '#8FE0FF', 6, 3), zone('ZONE B', '#FFF2CC', '#FFE599', 3, 3),
            zone('ZONE C', '#E1FFD2', '#B6D7A8', 5), zone('ZONE FREE', '#FFCFC9', '#DD7E6B', 3, 3),
            zone('ZONE D', '#F7E9FF', '#E6C0FF', 5)],
            # labels as on the latest WoC image (C:\Download\WoC_2026-12-16_16.29.png)
            'labels': {'1': 'A1', '2': 'A1', '3': 'Free+A1', '4': 'A2', '5': 'A2', '6': 'A2',
                       '7': 'เคลียร์บ้าน+B', '8': 'Free+B', '9': 'B', '10': 'C', '11': 'Free+C', '12': 'C',
                       '13': 'C', '14': 'C', '15': 'FREE', '16': 'FREE', '17': 'FREE',
                       '18': 'MVP-ตีบอสในโซน', '19': 'MVP-ขโมยบอส', '20': 'กันหินสามแยกหน้าบ้าน', '21': 'กันหิน'},
            'noMark': {'18': True, '19': True},  # no blue ! on these in the reference image
            'slots': woc_slots, 'absent': []},
    }
    for m in members.values():
        del m['key']

    assert len(members) > 50, 'Members sheet layout changed?'
    assert all(s['no'] in members for b in boards.values() for s in b['slots'].values())
    assert sum(z['count'] for z in boards['woe']['zones']) == 20 and sum(z['count'] for z in boards['woc']['zones']) == 22

    out = ROOT / 'tools' / 'out'
    out.mkdir(exist_ok=True)
    (out / 'seed.json').write_text(json.dumps({'members': members, 'boards': boards}, ensure_ascii=False, indent=1),
                                   encoding='utf-8')
    print(f'members: {len(members)} (form matches by UID: {sum(1 for m in members.values() if m["uid"] in form)})')
    print(f'woe slots: {len(woe_slots)}  woc slots: {len(woc_slots)}')
    print('icons written:', len(icons), ' missing:', missing_icons or 'none')
    print('unknown job codes:', sorted(unknown_codes) or 'none')
    print('board names not matched to a member:', unmatched or 'none')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main(*sys.argv[1:3])
