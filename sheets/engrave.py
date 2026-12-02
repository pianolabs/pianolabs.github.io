"""Engrave simple one-staff piano melodies as SVG, optionally with letter names under the notes."""
import json, math

S = 12            # staff line spacing
LETTER = {'C': 'C', 'D': 'D', 'E': 'E', 'F': 'F', 'G': 'G', 'A': 'A', 'B': 'B'}
DIA = {'C': 0, 'D': 1, 'E': 2, 'F': 3, 'G': 4, 'A': 5, 'B': 6}
SHARP_NL = {'C': 'Cis', 'D': 'Dis', 'F': 'Fis', 'G': 'Gis', 'A': 'Ais'}
INK = '#141414'
FINGER_COL = None


def parse(n):
    if n == 'r':
        return None
    letter, sharp, octv = n[0], '#' in n, int(n[-1])
    return letter, sharp, octv


def dia(letter, octv):
    return octv * 7 + DIA[letter]


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;')


def engrave(piece, path):
    title, composer = piece['title'], piece['composer']
    beats, unit = piece['time']           # e.g. (3, 4)
    keysig = piece.get('key', [])          # e.g. ['F']
    letters = piece.get('letters', False)
    per_line = piece.get('per_line', 4)
    beam_len = piece.get('beam', 1)        # in quarter notes
    measures = piece['measures']           # list of [ (note, dur) ... ], dur in quarters
    pickup = piece.get('pickup')

    W = 1000
    left, right = 40, 40
    sys_h = 8 * S + (5 * S if letters else 0) + 40
    top_pad = 110
    bars = ([pickup] if pickup else []) + measures
    lines = []
    i = 0
    first = True
    while i < len(bars):
        n = per_line + (1 if (first and pickup) else 0)
        lines.append(bars[i:i + n])
        i += n
        first = False
    H = top_pad + len(lines) * sys_h + 30
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="Georgia, \'Times New Roman\', serif">',
           f'<rect width="{W}" height="{H}" fill="#ffffff"/>',
           f'<text x="{W/2}" y="52" text-anchor="middle" font-size="34" font-weight="700" fill="{INK}">{esc(title)}</text>',
           f'<text x="{W-right}" y="86" text-anchor="end" font-size="16" fill="{INK}">{esc(composer)}</text>']
    if letters:
        out.append(f'<text x="{left}" y="86" font-size="14" fill="#555">Onder elke noot staat de letter van de toets.</text>')

    for li, line in enumerate(lines):
        y0 = top_pad + li * sys_h + 2 * S        # top staff line
        bottom = y0 + 4 * S                      # E4 line
        for k in range(5):
            y = y0 + k * S
            out.append(f'<line x1="{left}" y1="{y}" x2="{W-right}" y2="{y}" stroke="{INK}" stroke-width="1.2"/>')
        # clef
        out.append(f'<text x="{left+2}" y="{bottom+S*0.9}" font-size="{S*6.2}" fill="{INK}" font-family="\'Noto Music\',\'Bravura\',\'Segoe UI Symbol\',\'Apple Symbols\',serif">&#x1D11E;</text>')
        x = left + 52
        for kk, kl in enumerate(keysig):
            ky = bottom - (dia(kl, 5) - dia('E', 4)) * S / 2
            out.append(f'<text x="{x}" y="{ky+5}" font-size="22" fill="{INK}">&#x266F;</text>')
            x += 12
        if li == 0:
            x += 6
            out.append(f'<text x="{x+8}" y="{y0+S*1.9}" text-anchor="middle" font-size="26" font-weight="700" fill="{INK}">{beats}</text>')
            out.append(f'<text x="{x+8}" y="{y0+S*3.9}" text-anchor="middle" font-size="26" font-weight="700" fill="{INK}">{unit}</text>')
            x += 26
        x += 14
        start_x = x
        avail = W - right - start_x
        total = sum(sum(d for _, d in m) for m in line)
        unit_w = (avail - 24 * len(line)) / total

        for m in line:
            seen_acc = set()
            # beam groups
            pos = 0.0
            notes = []
            for (n, d) in m:
                p = parse(n)
                w = unit_w * d
                notes.append({'n': n, 'p': p, 'd': d, 'x': x + 12 + min(w, 60) * 0.25, 'pos': pos})
                x += w
                pos += d
            x += 24
            # draw notes
            groups = []
            cur = []
            for nt in notes:
                if nt['p'] and nt['d'] < 1:
                    if cur and math.floor(nt['pos'] / beam_len + 1e-6) == math.floor(cur[0]['pos'] / beam_len + 1e-6):
                        cur.append(nt)
                    else:
                        if cur:
                            groups.append(cur)
                        cur = [nt]
                else:
                    if cur:
                        groups.append(cur)
                    cur = []
            if cur:
                groups.append(cur)
            in_group = {id(nt): g for g in groups if len(g) > 1 for nt in g}

            for nt in notes:
                p, d, nx = nt['p'], nt['d'], nt['x']
                if p is None:
                    # rest
                    if d >= 1:
                        out.append(f'<path d="M{nx-3} {y0+S} l6 7 l-5 5 l6 8 c-6 -3 -8 1 -4 6 c-8 -4 -6 -11 2 -8 l-6 -8 l5 -5 z" fill="{INK}"/>')
                    else:
                        cy = y0 + 2 * S
                        out.append(f'<circle cx="{nx-2}" cy="{cy-2}" r="3" fill="{INK}"/><path d="M{nx-2} {cy+1} q6 0 8 -6 l-6 20" stroke="{INK}" stroke-width="1.6" fill="none"/>')
                        if d <= 0.25:
                            out.append(f'<circle cx="{nx-4}" cy="{cy+6}" r="3" fill="{INK}"/>')
                    continue
                letter, sharp, octv = p
                st = dia(letter, octv) - dia('E', 4)
                ny = bottom - st * S / 2
                # ledger lines
                if st <= -2:
                    for ls in range(-2, st - 1, -2):
                        ly = bottom - ls * S / 2
                        out.append(f'<line x1="{nx-11}" y1="{ly}" x2="{nx+11}" y2="{ly}" stroke="{INK}" stroke-width="1.2"/>')
                if st >= 10:
                    for ls in range(10, st + 1, 2):
                        ly = bottom - ls * S / 2
                        out.append(f'<line x1="{nx-11}" y1="{ly}" x2="{nx+11}" y2="{ly}" stroke="{INK}" stroke-width="1.2"/>')
                # accidental
                key = letter + str(octv)
                if sharp and letter not in keysig and key not in seen_acc:
                    out.append(f'<text x="{nx-22}" y="{ny+6}" font-size="20" fill="{INK}">&#x266F;</text>')
                    seen_acc.add(key)
                hollow = d >= 2
                out.append(f'<ellipse cx="{nx}" cy="{ny}" rx="7" ry="5" transform="rotate(-20 {nx} {ny})" fill="{"#fff" if hollow else INK}" stroke="{INK}" stroke-width="{2 if hollow else 1}"/>')
                if d in (1.5, 3, 0.75):
                    out.append(f'<circle cx="{nx+12}" cy="{ny - (S/4 if st % 2 == 0 else 0)}" r="2.4" fill="{INK}"/>')
                nt['y'] = ny
                nt['st'] = st
                if letters:
                    name = SHARP_NL[letter] if sharp else letter
                    out.append(f'<text x="{nx}" y="{bottom + 4.6*S}" text-anchor="middle" font-size="15" font-weight="700" font-family="Arial, sans-serif" fill="#d30f0f">{name}</text>')

            # stems, flags, beams
            for g in groups:
                if len(g) > 1:
                    avg = sum(nt['st'] for nt in g) / len(g)
                    up = avg < 4
                    if up:
                        sy = min(nt['y'] for nt in g) - 3.4 * S
                    else:
                        sy = max(nt['y'] for nt in g) + 3.4 * S
                    for nt in g:
                        sx = nt['x'] + (6.5 if up else -6.5)
                        out.append(f'<line x1="{sx}" y1="{nt["y"]}" x2="{sx}" y2="{sy}" stroke="{INK}" stroke-width="1.4"/>')
                        nt['sx'] = sx
                    x1, x2 = g[0]['sx'], g[-1]['sx']
                    bh = 5
                    out.append(f'<rect x="{x1-0.7}" y="{sy - (0 if up else bh)}" width="{x2-x1+1.4}" height="{bh}" fill="{INK}"/>')
                    if all(nt['d'] <= 0.25 for nt in g):
                        off = 8
                        out.append(f'<rect x="{x1-0.7}" y="{(sy + off) if up else (sy - bh - off)}" width="{x2-x1+1.4}" height="{bh}" fill="{INK}"/>')
            for nt in notes:
                if nt['p'] is None or nt['d'] >= 4 or id(nt) in in_group:
                    continue
                up = nt['st'] < 4
                sx = nt['x'] + (6.5 if up else -6.5)
                ey = nt['y'] - 3.4 * S if up else nt['y'] + 3.4 * S
                out.append(f'<line x1="{sx}" y1="{nt["y"]}" x2="{sx}" y2="{ey}" stroke="{INK}" stroke-width="1.4"/>')
                if nt['d'] < 1:
                    if up:
                        out.append(f'<path d="M{sx} {ey} c2 10 12 12 8 24 c0 -8 -4 -12 -8 -14" fill="{INK}"/>')
                    else:
                        out.append(f'<path d="M{sx} {ey} c2 -10 12 -12 8 -24 c0 8 -4 12 -8 14" fill="{INK}"/>')
            # bar line
            out.append(f'<line x1="{x-12}" y1="{y0}" x2="{x-12}" y2="{bottom}" stroke="{INK}" stroke-width="1.4"/>')
        if li == len(lines) - 1:
            out.append(f'<rect x="{x-8}" y="{y0}" width="5" height="{4*S}" fill="{INK}"/>')
    out.append('</svg>')
    open(path, 'w').write('\n'.join(out))


def q(n, d=1):
    return (n, d)


PIECES = [
    {
        'slug': 'au-clair-de-la-lune', 'title': 'Au clair de la lune', 'composer': 'Frans volksliedje',
        'level': 'beginner', 'youtube': '4N41q39m2pA', 'letters': True, 'time': (4, 4), 'per_line': 4,
        'description': 'Een oud Frans slaapliedje met maar vijf noten. Je rechterhand blijft de hele tijd op dezelfde plek.',
        'measures': [
            [q('C4'), q('C4'), q('C4'), q('D4')], [q('E4', 2), q('D4', 2)], [q('C4'), q('E4'), q('D4'), q('D4')], [q('C4', 4)],
            [q('C4'), q('C4'), q('C4'), q('D4')], [q('E4', 2), q('D4', 2)], [q('C4'), q('E4'), q('D4'), q('D4')], [q('C4', 4)],
        ],
        'steps': [
            {'say': 'Leg je duim op de C. Je wijsvinger ligt op de D en je middelvinger op de E. Meer heb je niet nodig.', 'notes': []},
            {'say': 'Het begin: drie keer de C, dan omhoog.', 'notes': ['C4', 'C4', 'C4', 'D4', 'E4', 'D4'], 'tempo': 90, 'beats': [1, 1, 1, 1, 2, 2]},
            {'say': 'En nu terug naar huis, naar de C.', 'notes': ['C4', 'E4', 'D4', 'D4', 'C4'], 'tempo': 90, 'beats': [1, 1, 1, 1, 4]},
            {'say': 'Speel het hele liedje achter elkaar.', 'notes': ['C4', 'C4', 'C4', 'D4', 'E4', 'D4', 'C4', 'E4', 'D4', 'D4', 'C4'], 'tempo': 95, 'beats': [1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 4]},
        ],
    },
    {
        'slug': 'jingle-bells', 'title': 'Jingle Bells', 'composer': 'James Lord Pierpont (1857)',
        'level': 'makkelijk', 'youtube': 'Ym6VuQw6kwY', 'letters': True, 'time': (4, 4), 'per_line': 4,
        'description': 'Het refrein van het bekende winterliedje. Veel herhaling, en je hand verschuift maar een klein stukje.',
        'measures': [
            [q('E4'), q('E4'), q('E4', 2)], [q('E4'), q('E4'), q('E4', 2)], [q('E4'), q('G4'), q('C4', 1.5), q('D4', .5)], [q('E4', 4)],
            [q('F4'), q('F4'), q('F4', 1.5), q('F4', .5)], [q('F4'), q('E4'), q('E4'), q('E4', .5), q('E4', .5)], [q('E4'), q('D4'), q('D4'), q('E4')], [q('D4', 2), q('G4', 2)],
            [q('E4'), q('E4'), q('E4', 2)], [q('E4'), q('E4'), q('E4', 2)], [q('E4'), q('G4'), q('C4', 1.5), q('D4', .5)], [q('E4', 4)],
            [q('F4'), q('F4'), q('F4', 1.5), q('F4', .5)], [q('F4'), q('E4'), q('E4'), q('E4', .5), q('E4', .5)], [q('G4'), q('G4'), q('F4'), q('D4')], [q('C4', 4)],
        ],
        'steps': [
            {'say': 'Jingle Bells begint met heel veel E. Leg je middelvinger op de E en je duim op de C.', 'notes': []},
            {'say': 'Jingle bells, jingle bells, jingle all the way.', 'notes': ['E4', 'E4', 'E4', 'E4', 'E4', 'E4', 'E4', 'G4', 'C4', 'D4', 'E4'], 'tempo': 110, 'beats': [1, 1, 2, 1, 1, 2, 1, 1, 1.5, .5, 4]},
            {'say': 'Nu het stuk met de F.', 'notes': ['F4', 'F4', 'F4', 'F4', 'F4', 'E4', 'E4', 'E4', 'E4'], 'tempo': 110, 'beats': [1, 1, 1.5, .5, 1, 1, 1, .5, .5]},
            {'say': 'Eerste einde: een sprong naar de G.', 'notes': ['E4', 'D4', 'D4', 'E4', 'D4', 'G4'], 'tempo': 110, 'beats': [1, 1, 1, 1, 2, 2]},
            {'say': 'Tweede einde: terug naar de C.', 'notes': ['G4', 'G4', 'F4', 'D4', 'C4'], 'tempo': 110, 'beats': [1, 1, 1, 1, 4]},
        ],
    },
    {
        'slug': 'menuet-in-g', 'title': 'Menuet in G', 'composer': 'Christian Petzold (vroeger toegeschreven aan J. S. Bach)',
        'level': 'gemiddeld', 'youtube': 'cmTFDuN_MBc', 'letters': True, 'time': (3, 4), 'key': ['F'], 'per_line': 4,
        'description': 'Een sierlijke dans in driekwartsmaat. Let op de F: die is in dit stuk altijd een Fis, de zwarte toets.',
        'measures': [
            [q('D5'), q('G4', .5), q('A4', .5), q('B4', .5), q('C5', .5)], [q('D5'), q('G4'), q('G4')],
            [q('E5'), q('C5', .5), q('D5', .5), q('E5', .5), q('F#5', .5)], [q('G5'), q('G4'), q('G4')],
            [q('C5'), q('D5', .5), q('C5', .5), q('B4', .5), q('A4', .5)], [q('B4'), q('C5', .5), q('B4', .5), q('A4', .5), q('G4', .5)],
            [q('F#4'), q('G4', .5), q('A4', .5), q('B4', .5), q('G4', .5)], [q('A4', 3)],
        ],
        'steps': [
            {'say': 'Dit stuk staat in G. Daarom is elke F een Fis: de zwarte toets rechts van de F. Tel steeds tot drie.', 'notes': []},
            {'say': 'Maat 1 en 2: een sprong omlaag en dan omhoog lopen.', 'notes': ['D5', 'G4', 'A4', 'B4', 'C5', 'D5', 'G4', 'G4'], 'tempo': 100, 'beats': [1, .5, .5, .5, .5, 1, 1, 1]},
            {'say': 'Maat 3 en 4: hetzelfde idee, maar hoger. Daar is je eerste Fis.', 'notes': ['E5', 'C5', 'D5', 'E5', 'F#5', 'G5', 'G4', 'G4'], 'tempo': 100, 'beats': [1, .5, .5, .5, .5, 1, 1, 1]},
            {'say': 'Maat 5 en 6: nu loop je stap voor stap naar beneden.', 'notes': ['C5', 'D5', 'C5', 'B4', 'A4', 'B4', 'C5', 'B4', 'A4', 'G4'], 'tempo': 100, 'beats': [1, .5, .5, .5, .5, 1, .5, .5, .5, .5]},
            {'say': 'Maat 7 en 8: met de lage Fis eindig je op de A.', 'notes': ['F#4', 'G4', 'A4', 'B4', 'G4', 'A4'], 'tempo': 100, 'beats': [1, .5, .5, .5, .5, 3]},
        ],
    },
    {
        'slug': 'fur-elise', 'title': 'Für Elise', 'composer': 'Ludwig van Beethoven',
        'level': 'gemiddeld', 'youtube': 'wKvKiN1wYHw', 'letters': False, 'time': (3, 8), 'per_line': 4, 'beam': 1.5,
        'description': 'Het bekendste begin uit de pianomuziek, met de rechterhand. Het wisselen tussen E en Dis is het lastigste stukje.',
        'pickup': [q('E5', .25), q('D#5', .25)],
        'measures': [
            [q('E5', .25), q('D#5', .25), q('E5', .25), q('B4', .25), q('D5', .25), q('C5', .25)],
            [q('A4', .5), q('r', .25), q('C4', .25), q('E4', .25), q('A4', .25)],
            [q('B4', .5), q('r', .25), q('E4', .25), q('G#4', .25), q('B4', .25)],
            [q('C5', .5), q('r', .25), q('E4', .25), q('E5', .25), q('D#5', .25)],
            [q('E5', .25), q('D#5', .25), q('E5', .25), q('B4', .25), q('D5', .25), q('C5', .25)],
            [q('A4', .5), q('r', .25), q('C4', .25), q('E4', .25), q('A4', .25)],
            [q('B4', .5), q('r', .25), q('E4', .25), q('C5', .25), q('B4', .25)],
            [q('A4', 1.5)],
        ],
        'steps': [
            {'say': 'Für Elise begint met wiebelen tussen de E en de Dis, de zwarte toets ernaast. Gebruik je ring- en middelvinger.', 'notes': []},
            {'say': 'Het beroemde begin.', 'notes': ['E5', 'D#5', 'E5', 'D#5', 'E5', 'B4', 'D5', 'C5', 'A4'], 'tempo': 70, 'beats': [.5, .5, .5, .5, .5, .5, .5, .5, 1.5]},
            {'say': 'Nu omhoog lopen: C, E, A en dan de B.', 'notes': ['C4', 'E4', 'A4', 'B4'], 'tempo': 70, 'beats': [.5, .5, .5, 1.5]},
            {'say': 'Daarna E, Gis, B en de C.', 'notes': ['E4', 'G#4', 'B4', 'C5'], 'tempo': 70, 'beats': [.5, .5, .5, 1.5]},
            {'say': 'Nog een keer het begin, met een ander einde.', 'notes': ['E4', 'E5', 'D#5', 'E5', 'D#5', 'E5', 'B4', 'D5', 'C5', 'A4', 'C4', 'E4', 'A4', 'B4', 'E4', 'C5', 'B4', 'A4'], 'tempo': 70, 'beats': [.5, .5, .5, .5, .5, .5, .5, .5, .5, 1.5, .5, .5, .5, 1.5, .5, .5, .5, 2]},
        ],
    },
    {
        'slug': 'prelude-in-c', 'title': 'Prelude in C', 'composer': 'Johann Sebastian Bach, BWV 846',
        'level': 'gevorderd', 'youtube': 'CT2t2riF5C8', 'letters': False, 'time': (4, 4), 'per_line': 2, 'beam': 1,
        'description': 'Gebroken akkoorden die rustig doorlopen. Het lastige is het gelijk houden van elke noot, maat na maat.',
        'measures': [m for chord in [['C4', 'E4', 'G4', 'C5', 'E5'], ['C4', 'D4', 'A4', 'D5', 'F5'], ['B3', 'D4', 'G4', 'D5', 'F5'], ['C4', 'E4', 'G4', 'C5', 'E5']]
                     for m in [[q(n, .25) for n in (chord + chord[2:]) * 2]]],
        'steps': [
            {'say': 'Elke maat is een akkoord dat je één toets tegelijk speelt. Het patroon is steeds hetzelfde: vijf omhoog, dan de bovenste drie nog een keer.', 'notes': []},
            {'say': 'Maat 1: C-akkoord.', 'notes': ['C4', 'E4', 'G4', 'C5', 'E5', 'G4', 'C5', 'E5'] * 2, 'tempo': 140, 'beats': [.5] * 16},
            {'say': 'Maat 2: alleen de onderste twee blijven, de rest verschuift.', 'notes': ['C4', 'D4', 'A4', 'D5', 'F5', 'A4', 'D5', 'F5'] * 2, 'tempo': 140, 'beats': [.5] * 16},
            {'say': 'Maat 3: je begint nu op de B, net onder de C.', 'notes': ['B3', 'D4', 'G4', 'D5', 'F5', 'G4', 'D5', 'F5'] * 2, 'tempo': 140, 'beats': [.5] * 16},
            {'say': 'Maat 4: terug naar het begin. Zo klinkt het rustig en rond.', 'notes': ['C4', 'E4', 'G4', 'C5', 'E5', 'G4', 'C5', 'E5'] * 2, 'tempo': 140, 'beats': [.5] * 16},
        ],
    },
]

if __name__ == '__main__':
    import os
    os.makedirs('out', exist_ok=True)
    for p in PIECES:
        engrave(p, f"out/{p['slug']}.svg")
    print('ok')
