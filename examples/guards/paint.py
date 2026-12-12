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


def slime():
    shadow(15)
    jelly = '063643 0bb28a c6fc5a'
    form(0, 10, 13.6, 11.9, jelly, shine=1.12, taper=.24)
    form(-6*direction, 17.6, 2.45, .91, '91db66 ffffc2 ffffff', 36*direction, .85)
    form(-9*direction, 15, .71, .79, cream, shine=1)
    for offset, lift, size in [(-10, 3, 5), (8, 2, 6), (-2, 1.4, 6.2)]:
        form(offset, lift, size, 3.4, '07434b 1bb584 a1ea50', shine=.51)
    for offset, lift, size in [(8,13,1.3), (6,16,.74), (-11,8,.75), (10,9,.55), (2,19,.7), (6,6,.91)]:
        form(offset, lift, size, size, jelly, shine=1)
    for offset, tilt in [(-8.4,-23), (1.4,23)]:
        form(offset, 11.2, 3.36, 1.91, '06413a 31bb72 a8ec53', tilt)
        form(offset, 11.6, 2.86, 1.76, black, tilt, .31)
    form(-3.7, 7, 2.4, 1.26, black)
    form(-2.7, 6.8, .61, 1, cream, taper=-.8)
    form(-2, 21.8, 2.45, 5.4, '15452e 498c24 d2ee5b', 51, .38, taper=.54)
    form(2.4, 22.1, 1.95, 4.4, '164534 408e37 cceb63', -56, .48, taper=.66)


def beetle():
    shadow(18)
    shell = '3a122c c22c20 ffb340'
    for sign in [-1, 1]:
        for index in range(3):
            joint = sign*(13+index*1.6)
            level = 6+index*4
            form(joint-sign*3, level+1, 5, 1.52, iron, -sign*14, .52)
            form(joint+sign, level-2.6, 1.45, 4.1, iron, sign*28, .5, taper=-.68)
            form(joint, level, 1.62, 1.66, '381b2f 8a3b30 e8a148', shine=.65)
    form(2, 12, 14, 11.1, iron, 12, .45)
    form(.4, 16, 12.4, 9.65, shell, 12, .76)
    form(3, 15.9, 1.9, 10.4, black, -32)
    form(9.1, 14.9, 6.7, 10.35, shell, -32, .88)
    for offset, lift, size in [(9,15,2.31),(12,19,1.43),(12.5,11,1.31),(-3,19,2.36),(2,22,1.43)]:
        form(offset, lift, size, size*.9, iron, shine=.37)
    form(-4, 11, 10.7, 7.26, '2a162d 652331 e39951', 9, .55)
    form(-5, 9, 9.95, 7.2, iron, 9, .52)
    for offset, tilt in [(-12,-22),(-2,23)]:
        form(offset, 8.45, 2.8, 1.66, black, tilt)
        form(offset, 8.4, 2.09, .96, gold, tilt, .67)
        form(offset+1, 3, 1.41, 3.9, cream, -tilt*1.6, .45, taper=-.72)
    form(-9, 14, 2.21, 8.53, iron, 22, .51, taper=.28)
    form(-13.35, 22.35, 1.16, 4.4, iron, 28, .53, taper=.76)
    form(-10.24, 22.11, 1.22, 3.99, iron, -31, .53, taper=.74)


for index, (paint, poses) in enumerate([
    (wolf, [(-7, 18, -.7), (0, 0, .98)]),
    (slime, [(-2, 18, .87), (-10, 3, -.91), (10, 0, .69)]),
    (beetle, [(-7, 18, -.74), (3, 0, .96)]),
]):
    canvas = Image.new('RGBA', (48*scale, 50*scale))
    for horizontal, vertical, size in poses:
        origin, floor = (24+horizontal)*scale, (44-vertical)*scale
        zoom, direction = abs(size)*scale, 1 if size > 0 else -1
        paint()
    atlas.paste(canvas.resize((144, 150), Image.Resampling.LANCZOS), (index*144, 0))
atlas.save(Path(__file__).with_name('guards.webp'), lossless=True, method=6)
