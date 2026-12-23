#!/usr/bin/env python3
"""Make an icon for the icons/ folder from a logo.

    python3 tools/logo-to-icon.py <name> <logo>

<name>  the icon's name, in lowercase with dashes, e.g. github
<logo>  the logo's SVG file, or its web address (https://...). Given an
        address, the tool downloads the logo itself, so nothing is saved
        outside the project.

It writes icons/<name>.json and prints the icon so you can see it.
One-colour logos work best: simpleicons.org has most brands, at
https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/<brand>.svg

    --fill 0.45   how much of a pixel the logo must cover to light it.
                  Lower it if thin lines vanish, raise it if shapes blur.
    --replace     overwrite an icon that already exists.

Needs rsvg-convert. Mac: brew install librsvg. Linux: sudo apt install librsvg2-bin.
"""
import json, os, re, shutil, struct, subprocess, sys, urllib.request, zlib

ICON_SIZE = 11          # icons are 11 x 11 pixels, like every file in icons/
SAMPLES_PER_PIXEL = 8   # the logo is drawn 8 x 8 times finer, then averaged
ICONS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'icons')
ICON_NAME = re.compile(r'^[a-z0-9]+(-[a-z0-9]+)*$')


def read_logo(where):
    """The logo's SVG, from a web address or a file."""
    if where.startswith(('https://', 'http://')):
        request = urllib.request.Request(where, headers={'User-Agent': 'tictac-buddy-logo-to-icon'})
        with urllib.request.urlopen(request, timeout=30) as answer:
            return answer.read()
    with open(where, 'rb') as file:
        return file.read()


def draw_logo(svg, size):
    """Draw the SVG into a PNG that fits a size x size square, keeping its shape."""
    if not shutil.which('rsvg-convert'):
        sys.exit('Needs rsvg-convert. Mac: brew install librsvg. Linux: sudo apt install librsvg2-bin.')
    drawn = subprocess.run(['rsvg-convert', '--keep-aspect-ratio', '-w', str(size), '-h', str(size)], input=svg, capture_output=True)
    if drawn.returncode != 0:
        sys.exit(f'That does not look like an SVG logo ({drawn.stderr.decode(errors="replace").strip()}).')
    return drawn.stdout


def read_png(data):
    """Width, height and rows of RGBA values from the PNG rsvg-convert makes."""
    position, packed = 8, b''
    while position < len(data):
        length, kind = struct.unpack('>I4s', data[position:position + 8])
        body = data[position + 8:position + 8 + length]
        position += 12 + length
        if kind == b'IHDR':
            width, height, _, colour_type = struct.unpack('>IIBB', body[:10])
        if kind == b'IDAT':
            packed += body
    if colour_type != 6:
        sys.exit('Unexpected PNG from rsvg-convert (not RGBA).')
    raw, stride, rows, previous, at = zlib.decompress(packed), width * 4, [], bytearray(width * 4), 0
    for _ in range(height):
        kind, line = raw[at], bytearray(raw[at + 1:at + 1 + stride])
        at += 1 + stride
        for x in range(stride):
            left = line[x - 4] if x >= 4 else 0
            up, up_left = previous[x], previous[x - 4] if x >= 4 else 0
            if kind == 1: line[x] = (line[x] + left) & 255
            elif kind == 2: line[x] = (line[x] + up) & 255
            elif kind == 3: line[x] = (line[x] + ((left + up) >> 1)) & 255
            elif kind == 4:
                guess = left + up - up_left
                nearest = min((abs(guess - left), 0, left), (abs(guess - up), 1, up), (abs(guess - up_left), 2, up_left))[2]
                line[x] = (line[x] + nearest) & 255
        rows.append(line)
        previous = line
    return width, height, rows


def logo_to_rows(svg, fill):
    """The icon's rows of # (on) and . (off), with the logo centred."""
    box = ICON_SIZE * SAMPLES_PER_PIXEL
    width, height, rows = read_png(draw_logo(svg, box))
    left, top = (box - width) // 2, (box - height) // 2

    def cover(x, y):  # how see-through the logo is not, 0 to 1, at one sample
        x, y = x - left, y - top
        return rows[y][x * 4 + 3] / 255 if 0 <= x < width and 0 <= y < height else 0

    icon = []
    for row in range(ICON_SIZE):
        line = ''
        for column in range(ICON_SIZE):
            total = sum(cover(column * SAMPLES_PER_PIXEL + i, row * SAMPLES_PER_PIXEL + j)
                        for j in range(SAMPLES_PER_PIXEL) for i in range(SAMPLES_PER_PIXEL))
            line += '#' if total / SAMPLES_PER_PIXEL ** 2 >= fill else '.'
        icon.append(line)
    return icon


def main(args):
    fill = float(args[args.index('--fill') + 1]) if '--fill' in args else 0.45
    words = [word for index, word in enumerate(args) if not word.startswith('--') and (index == 0 or args[index - 1] != '--fill')]
    if len(words) != 2:
        sys.exit(__doc__)
    name, where = words
    if not ICON_NAME.match(name):
        sys.exit(f'"{name}" is not a good icon name: use lowercase letters, numbers and dashes, like github or twitch-live.')
    path = os.path.join(ICONS, f'{name}.json')
    if os.path.exists(path) and '--replace' not in args:
        sys.exit(f'icons/{name}.json already exists. Add --replace to overwrite it.')
    try:
        rows = logo_to_rows(read_logo(where), fill)
    except OSError as problem:
        sys.exit(f'Could not get the logo from {where}: {problem}')
    if not any('#' in row for row in rows):
        sys.exit('The icon came out empty. Try a lower --fill, or a one-colour version of the logo.')
    source = where if where.startswith(('https://', 'http://')) else 'the official logo'
    icon = {'description': f'The {name} logo.', 'source': f'Made from {source} with tools/logo-to-icon.py. The logo belongs to its owner.', 'rows': rows}
    with open(path, 'w') as file:
        file.write(json.dumps(icon, indent=1) + '\n')
    print(f'Wrote icons/{name}.json:\n')
    print('\n'.join(rows))
    print('\nIf it looks wrong, run it again with --replace and a different --fill.')


if __name__ == '__main__':
    main(sys.argv[1:])
