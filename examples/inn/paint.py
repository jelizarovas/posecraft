from math import cos, sin, tau, sqrt, atan2, hypot
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw, ImageColor


random = Random(841)
atlas = Image.new('RGBA', (512, 480))
scale = 5
skin = '813f26 df8951 ffd698'
linen = '634534 d6af7b fff3cd'
boots = '211421 4b2a26 986043'
oak = '321a1a 86502a e6a856'
brass = '552315 d48027 ffec98'
red = '351626 9b2922 f66c38'
blue = '15182d 23576a 62b5b6'
green = '192222 446339 a1b860'
wine = '240d22 71203b e4585a'


def rgb(code):
    return ImageColor.getrgb('#' + code)


def start(width, height, origin, floor):
    global canvas, brush, center, baseline
    canvas = Image.new('RGBA', (width*2, height*2))
    brush = ImageDraw.Draw(canvas)
    center, baseline = origin, floor


def point(across, up):
    return ((across+center)*scale, (baseline-up)*scale)


def finish(left, top):
    pixels = canvas.load()
    for row in range(canvas.height):
        for col in range(canvas.width):
            *color, alpha = pixels[col, row]
            if alpha == 255:
                grain = int(random.gauss(0, 13)+4*sin(col*.42+row*.13))
                pixels[col, row] = tuple(max(0, min(255, channel+grain)) for channel in color)
    atlas.paste(canvas.resize((canvas.width//2, canvas.height//2), Image.Resampling.LANCZOS), (left, top))


def line(first, last, width, color):
    brush.line([point(*first), point(*last)], rgb(color), max(1, round(width*scale)))


def volume(across, up, width, height, colors, angle=0):
    dark, mid, light = map(rgb, colors.split())
    along, rise = cos(angle), sin(angle)
    horizontal, vertical = point(across, up)
    radius = int(max(width, height)*scale)+2
    pixels = canvas.load()
    for row in range(max(0, int(vertical)-radius), min(canvas.height, int(vertical)+radius)):
        for col in range(max(0, int(horizontal)-radius), min(canvas.width, int(horizontal)+radius)):
            side, top = (col-horizontal)/scale, (vertical-row)/scale
            local = (side*along+top*rise)/width
            high = (top*along-side*rise)/height
            depth = 1-local*local-high*high
            if depth <= 0:
                continue
            value = min(2, max(0, .33+1.33*(.58*sqrt(depth)+high*(.68*along+.48*rise)+local*(.68*rise-.48*along))))
            first, last = (dark, mid) if value < 1 else (mid, light)
            weight = value if value < 1 else value-1
            pixels[col, row] = tuple(int(low+(high-low)*weight) for low, high in zip(first, last))


def limb(first, last, radius, color):
    left, bottom = first
    across, up = last[0]-left, last[1]-bottom
    volume(left+across/2, bottom+up/2, hypot(across, up)/2+radius*.65, radius, color, atan2(up, across))


def shadow(across, up, width, height):
    for amount, opacity in [(1, 42), (.86, 78), (.57, 128)]:
        brush.ellipse([point(across-width*amount, up+height*amount), point(across+width*amount, up-height*amount)], (30, 13, 21, opacity))


def head(across, up, hair, hat, beard=False):
    volume(across, up+.7, 4.5, 4.7, hair)
    volume(across+.85, up, 3.5, 3.8, skin)
    volume(across-2.7, up-.3, .94, 1.25, skin)
    if beard:
        volume(across+1, up-2.6, 3.35, 2.75, hair)
    for offset in [-.48, 2.8]:
        volume(across+offset, up-.15, .48, .67, boots)
        volume(across+offset, up+1, 1, .38, hair, -.12)
    volume(across+1.55, up-1.1, .95, .88, skin)
    volume(across-.6, up+3.15, 4.9, 2.5, hat, .2)
    volume(across, up+2, 4.8, 1, hat, -.1)


def performer(role, phase):
    beat, swing = sin(phase), cos(phase)
    dancer = role >= 2
    coat = [blue, red, wine, green][role]
    lean = beat*(2 if dancer else .75)
    lift = abs(beat)*(1.4 if dancer else .58)
    shoulder = 17+lift
    shadow(0, 0, 7, 1.8)
    for sign in [-1, 1]:
        kick = max(0, sign*beat) if dancer else 0
        toe = sign*(2.6+kick*3.2)
        knee = sign*(2.5+kick*1.4)+lean*.4
        limb((sign*2, 11), (knee, 6+kick*2), 2, boots)
        limb((knee, 6+kick*2), (toe, 1+kick*4), 1.5, boots)
        volume(toe+.6, 1+kick*4, 2.35, 1.25, boots, -.25*kick)
    if role == 2:
        for level in range(8):
            volume(-lean*.5+level*.17*lean, 5+level+lift, 8-level*.55, 2.3, linen if level==0 else coat, beat*.17)
    volume(lean*.6, 14+lift, 4.8, 6.8, coat, -lean*.08)
    volume(lean*.48, 12+lift, 4.9, 1.35, boots)
    volume(lean*.48+1, 12+lift, .95, 1, brass)
    volume(lean, shoulder+1, 5, 2.15, linen)
    if role == 2:
        volume(lean-4, shoulder+6, 3, 3.4, oak)
        for index in range(5):
            volume(lean-4.5-index*.6, shoulder+4-index*1.7, 1.52, 1.55, oak)
    head(lean, shoulder+5, [boots, oak, oak, boots][role], [red, green, linen, brass][role], role in (0, 3))
    if role==0:
        limb((lean+3, shoulder), (6, 16+lift), 1.9, coat)
        volume(-2, 13+lift, 5.1, 4.65, oak, .36)
        volume(-1.5, 13.6+lift, 4.7, 4, brass, .36)
        limb((0, 14+lift), (10, 20+lift), 1.18, oak)
        volume(10, 20+lift, 1.45, 1.85, oak, .38)
        volume(.3, 14+lift, 1.42, 1.44, boots)
        for delta in [-.35, .35]:
            line((-4, 12+lift+delta), (10, 20+lift+delta), .2, 'ffdd92')
        volume(6+swing*.65, 17.3+lift, 1.45, 1.6, skin)
        limb((lean-3.8, shoulder), (-6, 14+lift), 2, coat)
        limb((-6, 14+lift), (-2, 13+lift+beat*2.9), 1.4, linen)
        volume(-2, 13+lift+beat*2.9, 1.6, 1.37, skin)
    elif role==1:
        for column in range(-4, 7):
            line((column, 8+lift), (column, 13+lift), 1.1, '832c21' if column%3 else 'da8533')
        for level in [8, 13]:
            volume(1, level+lift, 5.6, 2, brass)
        volume(1, 13.6+lift, 5.3, 1.88, linen)
        for sign in [-1, 1]:
            height = 16+lift+sign*beat*2
            limb((lean+sign*3, shoulder), (sign*6, height), 1.77, coat)
            limb((sign*6, height), (sign*2, height+1+sign*beat*3), .45, brass)
            volume(sign*6, height, 1.47, 1.6, skin)
    else:
        for sign in [-1, 1]:
            elbow = (lean*.6+sign*7, shoulder+sign*swing*2)
            hand = (sign*10+lean*.4, shoulder+sign*swing*3+sign*3)
            limb((lean+sign*3, shoulder), elbow, 1.9, linen)
            limb(elbow, hand, 1.32, coat)
            volume(*hand, 1.35, 1.42, skin)


def board(left, up, right, end, width):
    line((left, up-.6), (right, end-.6), width+1, '31191a')
    for index in range(int(width*scale)):
        offset = index/scale-width/2
        color = random.choice(['754022', '92572e', 'ab6c39', '88522c']) if index>width*1.8 else '57301f'
        line((left, up+offset), (right, end+offset), .31, color)
    line((left, up+width*.5), (right, end+width*.5), .44, 'e3a359')


def bench():
    shadow(0, 0, 19, 5)
    for side in [-14, 14]:
        limb((side, side*.34-1), (side, side*.34+8), 2, oak)
    for row in range(3):
        board(-17+row*2, 4-row*.8, 14+row*2, 14.6-row*.8, 2.6)
    for offset, coat, hair, cap in [(-7, green, linen, oak), (7, red, boots, blue)]:
        level = offset*.34
        for side in [-1, 1]:
            foot = offset+side*2+3
            limb((offset+side*2, level+8), (foot, level+5), 1.8, coat)
            limb((foot, level+5), (foot, level), 1.45, boots)
            volume(foot+1, level-.3, 2.2, 1.15, boots)
        volume(offset, level+12, 4.6, 6.15, coat)
        volume(offset, level+16, 4.5, 1.6, linen)
        head(offset, level+20, hair, cap, offset<0)
        limb((offset-3, level+15), (offset-5, level+10), 1.72, coat)
        limb((offset-5, level+10), (offset, level+10), 1.25, linen)
        volume(offset+.3, level+10, 1.45, 1.32, skin)
        volume(offset+5, level+12, 1.62, 1.53, skin)
        if offset<0:
            volume(offset+6, level+13, 2.16, 2.65, brass)
            volume(offset+6, level+15, 2.35, 1, linen)
        else:
            limb((offset+5, level+11), (offset+5, level+15), .49, brass)
            volume(offset+5, level+15, 1.95, 1.87, wine)
            volume(offset+5, level+16, 2, .49, brass)


for role in range(4):
    for frame in range(8):
        start(64, 88, 12.8, 32)
        performer(role, frame*tau/8)
        finish(frame*64, role*88)

start(112, 104, 22, 32)
bench()
finish(0, 352)
start(168, 128, 33, 36)
shadow(0, 0, 32, 13)
brush.polygon([point(*corner) for corner in [(-30, 1), (9, 19), (30, 9), (30, 4), (-9, -14), (-30, -4)]], rgb('4f2a1e'))
for row in range(9):
    board(-30+row*2.6, 1-row*1.24, 9+row*2.6, 19-row*1.24, 3.8)
board(-30, 0, -9, -10, 3.3)
board(-9, -10, 30, 8, 3.3)
board(9, 19, 30, 9, 1.35)
for side in [-28, 9]:
    bottom = 3+(side+28)*.46
    limb((side, bottom), (side, bottom+11), 1.15, oak)
    volume(side, bottom+11, 2.35, 3.5, brass)
    volume(side, bottom+11, 1.48, 2.84, 'aa3913 ffbe35 fffcc4')
    volume(side, bottom+14, 2.45, 1.1, boots)
finish(112, 352)
start(132, 128, 26, 44)
for row in range(12):
    board(-23, row*2.14, 23, 18+row*2.14, 2.5)
for side in [-22, 22]:
    bottom = (side+22)*.39
    limb((side, bottom), (side, bottom+24), 1.8, oak)
for shelf in [11, 17]:
    board(-20, shelf, 20, shelf+15.6, 1.7)
    for offset in [-16, -12, -8, 8, 12, 16]:
        level = shelf+(offset+20)*.39
        shade = random.choice([green, wine, brass])
        volume(offset, level+2.3, 1.32, 1.95, shade)
        volume(offset, level+4, .62, 1.45, shade)
volume(0, 30, 2.6, 3.8, brass)
volume(0, 30, 1.65, 2.9, 'bc5219 ffbc37 ffffcb')
volume(0, 33, 2.7, 1, boots)
volume(0, 27, 2.3, .9, boots)
board(-23, 23, 23, 41, 3.5)
board(-18, 5, 18, 19, 2.7)
volume(4, 19, 4.7, 5.6, blue)
volume(4, 23, 4.8, 1.8, linen)
volume(8, 30, 3.1, 3.5, oak)
head(4, 28, oak, red)
limb((1, 22), (-3, 17), 1.9, blue)
limb((-3, 17), (-6, 20), 1.32, linen)
volume(-6, 20, 1.58, 1.48, skin)
volume(-7, 22, 2.3, 2.8, brass)
volume(-7, 24, 2.4, 1.2, linen)
limb((7, 22), (11, 18), 1.9, blue)
volume(10, 17, 1.6, 1.4, skin)
board(-18, 5, 18, 19, 3.7)
board(-18, 2.4, 18, 16.4, 3.7)
volume(-12, 11, 2.1, 3.3, wine)
volume(-12, 14, 1.1, 2.6, wine)
volume(-12, 16, 1.16, .56, brass)
board(-23, -2, 23, 16, 5)
finish(280, 352)
start(100, 112, 20, 34)
shadow(0, 0, 18, 6)
for side in [-13, 13]:
    limb((side, side*.35-1), (side, side*.35+7), 1.7, oak)
for row in range(3):
    board(-17+row*2, 3-row*.9, 13+row*2, 13.5-row*.9, 2.8)
volume(-6, 9, 2.2, 3.3, green)
volume(-6, 12, .94, 2.6, green)
volume(-6, 14, 1.07, .55, brass)
volume(1, 10, 2.23, 2.98, brass)
volume(1, 12.4, 2.35, 1.25, linen)
volume(8, 11.6, 3.5, 1.38, linen)
volume(8, 12.6, 2.7, 1.6, brass)
finish(412, 352)
atlas.save(Path(__file__).with_name('revel.webp'), quality=79, method=6)
