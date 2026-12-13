from math import cos, sin, sqrt, exp, radians
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw, ImageColor, ImageFilter


scale = 6
atlas = Image.new('RGBA', (144 * 3, 150))
random = Random(271)


def pigment(code):
    return ImageColor.getrgb('#' + code)


def mix(first, second, amount):
    return tuple(left + (right - left) * amount for left, right in zip(first, second))


def point(horizontal, vertical):
    return (origin + direction * horizontal * zoom, floor - vertical * zoom)


def shadow(width):
    layer = Image.new('RGBA', canvas.size)
    brush = ImageDraw.Draw(layer)
    for radius, opacity in [(width, 95), (width * .72, 145)]:
        brush.ellipse((origin-radius*zoom, floor-3*zoom, origin+radius*zoom, floor+3*zoom), (37, 22, 34, opacity))
    canvas.alpha_composite(layer.filter(ImageFilter.GaussianBlur(1.45*zoom)))


def form(left, up, width, height, palette, tilt=0, shine=0, fur=0, taper=0):
    dark, middle, light = map(pigment, palette.split())
    center, level = point(left, up)
    angle = radians(tilt)
    along, across = cos(angle), sin(angle)
    bound = int((width + height)*zoom)+2
    pixels = canvas.load()
    strands = []
    for row in range(max(0, int(level)-bound), min(canvas.height, int(level)+bound)):
        for column in range(max(0, int(center)-bound), min(canvas.width, int(center)+bound)):
            local = (column-center)*direction/zoom
            rise = (level-row)/zoom
            vertical = (rise*along-local*across)/height
            if abs(vertical) >= 1:
                continue
            horizontal = (local*along+rise*across)/(width*(1-taper*vertical))
            depth = 1-horizontal**2-vertical**2
            if depth <= 0:
                continue
            normal = sqrt(depth)
            side = (horizontal*along-vertical*across)*direction
            top = vertical*along+horizontal*across
            sun = -.48*side+.74*top+.46*normal
            grain = random.gauss(0, .044) + .025*sin(3*local+2*rise)*sin(4*rise)
            value = min(1, max(0, .26+.66*sun+grain-.22*(1-normal)**3))
            color = mix(dark, middle, value*2) if value < .5 else mix(middle, light, value*2-1)
            glint = shine*(exp(-38*((side+.38)**2+(top-.54)**2))+.26*exp(-130*(normal-.31)**2))
            if glint:
                color = mix(color, (255, 254, 220), min(1, glint))
            pixels[column, row] = tuple(map(int, color))
            if fur and random.random() < .11:
                length = random.uniform(.45, 1.2)*zoom*fur
                stroke = mix(color, random.choice([dark,light]), random.uniform(.1,.48))
                strands.append((column, row, length*(side*.85+random.uniform(-.19,.19)), length*(.76-top*.55), tuple(map(int, stroke))))
    brush = ImageDraw.Draw(canvas)
    for column, row, delta, drop, color in strands:
        brush.line((column, row, column+delta, row+drop), color, max(1, round(.22*zoom)))


iron = '161425 393849 878492'
silver = '28283a 62677b caced1'
cream = '58464b c4b799 fff4d5'
black = '080815 1b1725 494355'
gold = '9f3510 ffa318 fff384'


def wolf():
    shadow(16)
    form(15, 14, 4, 9, silver, -38, fur=1.3)
    form(19, 20, 2.7, 5, cream, -19, fur=.95, taper=.75)
    for offset, lift in [(-10, 2), (6, 3), (11, .5), (-3, 0)]:
        form(offset, 6+lift, 2.25, 6, iron if lift>1 else silver, 5, fur=.55)
        form(offset-1, 1+lift, 2.85, 1.65, iron if lift>1 else cream, fur=.25)
    form(4, 13, 11, 8, silver, 8, fur=1.4)
    form(10, 10, 4.5, 6.2, silver, -22, fur=.85)
    form(-3, 13, 8.6, 9.6, iron, 15, fur=1.85)
    form(-5, 10, 6, 6, cream, fur=1.55)
    for offset, tilt in [(-13, 22), (0, -27)]:
        form(offset, 25, 3.9, 7, iron, tilt, fur=.6, taper=.89)
        form(offset-.5, 25, 2.2, 4.55, '391f32 9f6662 f4b28c', tilt, taper=.82)
    form(-7, 19, 10.7, 7.7, silver, fur=1.35)
    for offset, tilt in [(-14, 28), (.3, -28)]:
        form(offset, 16, 3.6, 5.5, cream, tilt, fur=1.3)
    form(-8, 18, 8.7, 6.7, iron, fur=.62, taper=-.39)
    form(-8.7, 19.7, 1.83, 4.8, silver, -8, fur=.55, taper=.61)
    for offset, tilt in [(-13, -26), (-4.6, 25)]:
        form(offset, 17.6, 3.05, 1.95, black, tilt)
        form(offset, 17.45, 1.78, 1, gold, tilt, .38)
        form(offset-.18, 17.48, .46, .92, black)
        form(offset+.15, 19.76, 3.9, 1.24, silver, tilt, fur=.37)
    form(-9, 12, 5.1, 2.8, black)
    for offset in [-12.4, -6.2]:
        form(offset, 11.25, .78, 1.57, cream, taper=-.77)
    form(-9.4, 14, 5, 3.1, cream, fur=.4)
    form(-9.9, 14.33, 2.86, 1.81, black, shine=.58, taper=-.45)


leather = '201519 643723 b67943'
cloth = '171825 38313a 70605b'
russet = '451722 9d3122 ed7640'
moss = '172429 435341 8f9658'
skin = '542723 b65d38 f3b873'
brass = '492415 b87530 ffdb7e'


def fold(palette, *vertices):
    shades = list(map(pigment, palette.split()))
    bounds = [point(*vertex) for vertex in vertices]
    mask = Image.new('1', canvas.size)
    ImageDraw.Draw(mask).polygon(bounds, 1)
    left, top, right, bottom = mask.getbbox()
    pixels = canvas.load()
    for row in range(top, bottom):
        for column in range(left, right):
            if mask.getpixel((column, row)):
                side = (column-left)/(right-left)
                rise = (bottom-row)/(bottom-top)
                weave = .08*sin(23*side+3*rise)+random.gauss(0, .06)
                value = max(0, min(1, .25+.64*rise-.22*side+weave))
                pair = 0 if value < .5 else 1
                pixels[column, row] = tuple(map(int, mix(*shades[pair:pair+2], 2*value-pair)))


def outlaw(chief=False):
    shadow(11)
    coat = leather if chief else moss
    breadth = 9 if chief else 7
    fold(cloth, (-6, 26), (7, 27), (12, 9), (7, 11), (4, 7), (-8, 10))
    for sign in [-1, 1]:
        foot = sign*(6 if chief else 5)
        form(foot*.7, 10, 3, 6, cloth, sign*17)
        form(foot, 5, 2.5, 4.6, leather, sign*7)
        form(foot, 7, 2.9, 1.45, leather)
        form(foot-1, 1.5, 3.45, 1.95, leather)
    form(0, 21, breadth, 9, coat, taper=-.15)
    fold(coat, (-6, 21), (6, 21), (breadth, 11), (0, 12), (-2, 15), (-3, 11), (-breadth, 12))
    fold(leather, (4, 29), (7, 27), (-5, 17), (-7, 19))
    form(0, 17, breadth, 1.9, black, -5)
    form(-2, 17, 1.5, 1.35, brass, shine=.4)
    form(4, 15, 2.7, 3, leather)
    form(4, 16, 2.8, 1.3, leather, shine=.12)
    for sign in [-1, 1]:
        elbow = sign*breadth
        form(elbow, 22, 3.1, 5.7, coat, sign*19)
        if not chief and sign == -1 and direction == 1:
            form(-11, 19, 5, 2.4, leather, -11)
            form(-16, 20, 3, 1.6, skin, -9)
            form(-14.8, 21, .9, 1.6, skin, 32)
            continue
        form(elbow, 18, 2.7, 3.6, leather, -sign*21)
        form(elbow-sign, 15, 2.1, 2.55, skin)
    if chief:
        form(0, 27, 11.5, 4.5, cream, -8, fur=1.25)
        form(1, 29, 9.5, 4.5, iron, -8, fur=1.1)
        form(6, 24, 1.7, 1.7, brass, shine=.6)
        form(0, 33, 7, 7.4, leather, fur=.6)
    else:
        fold(moss, (-10, 25), (-5, 32), (5, 32), (11, 22), (3, 24), (-2, 21))
        fold(moss, (-6, 37), (3, 42), (10, 34), (7, 30), (5, 26))
        form(0, 33, 8, 8.9, moss, 9, taper=.18)
        form(-1.3, 32, 6.5, 6.9, black)
    form(-1.6, 32, 5.4, 5.8, skin)
    for offset, tilt in [(-4.6, -21), (.6, 21)]:
        form(offset, 32.6, 1.2, .93, black)
        form(offset, 34, 2, .72, leather, tilt)
    if chief:
        form(-1, 27, 5.7, 5.2, leather, -9, fur=.95, taper=-.35)
        form(-2, 28, 2, .7, black)
        form(1, 38, 7, 4, russet, -15)
        form(0, 36, 7.6, 2.1, russet, -6)
    else:
        fold(russet, (-7, 30), (5, 31), (7, 26), (-2, 22), (-7, 27))
        form(-1, 29, 6.5, 1.9, russet, 6)
        fold(russet, (4, 28), (8, 27), (12, 19), (8, 21))
    form(-2.5, 30.8, 1.5, 1.45, skin)


def captain():
    outlaw(chief=True)


for index, poses in enumerate([
    [(wolf, -7, 18, -.7), (wolf, 0, 0, .98)],
    [(outlaw, 0, 0, .73)],
    [(outlaw, -12, 8, -.71), (captain, 3, 0, .78)],
]):
    canvas = Image.new('RGBA', (48*scale, 50*scale))
    for paint, horizontal, vertical, size in poses:
        origin, floor = (24+horizontal)*scale, (44-vertical)*scale
        zoom, direction = abs(size)*scale, 1 if size > 0 else -1
        paint()
    atlas.paste(canvas.resize((144, 150), Image.Resampling.LANCZOS), (index*144, 0))
atlas.save(Path(__file__).with_name('guards.webp'), lossless=True, method=6)
