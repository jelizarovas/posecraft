from math import atan2, cos, hypot, pi, sin, sqrt
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

root = Path(__file__).resolve().parent
random = Random(41)
scale = 8


def shadow(surface, box, blur, opacity):
    layer = Image.new('RGBA', surface.size)
    ImageDraw.Draw(layer).ellipse(tuple(round(value * scale) for value in box), (27, 16, 24, opacity))
    surface.alpha_composite(layer.filter(ImageFilter.GaussianBlur(blur * scale)))


def tint(color, light):
    return tuple(max(0, min(255, round(channel * light))) for channel in color)


def log(surface, left, top, radius, length, angle):
    seed = random.random() * 18
    unit = radius * scale
    panel = Image.new('RGBA', (round(length * scale + 2 * unit), round(2.2 * unit)))
    pixels = panel.load()
    for row in range(panel.height):
        depth = row / unit - 1.1
        for col in range(panel.width):
            along = col / unit - 1
            theta = atan2(depth, along / .72)
            edge = 1 + .028 * sin(7 * theta + seed) + .019 * sin(14 * theta)
            distance = hypot(along / .72, depth) / edge
            noise = random.gauss(0, .067)
            if distance < .87:
                ring = hypot((along + .08) / .72, depth - .03) / edge + .018 * sin(3 * theta)
                light = .99 + noise - .14 * depth + .09 * sin(24 * ring)
                if ring % .235 < .045 or ring < .09:
                    light -= .32
                if distance > .79:
                    light = 1.21 + noise
                if abs(theta - seed % 2 - .2 + .035 * sin(ring * 16)) < .047 and distance > .43:
                    light *= .33
                pixels[col, row] = tint((231, 158, 85), light)
            elif distance < 1:
                pixels[col, row] = tint((86, 42, 26), .86 - .35 * depth + noise)
            elif 0 < along < length / radius + .55 * sqrt(max(0, 1 - depth ** 2)):
                grain = depth + .034 * sin(along * 3 + depth * 7 + seed) + .015 * sin(along * 8 + depth * 16)
                if abs(depth) > .988 + .02 * sin(along * 13 + seed):
                    continue
                light = .91 - .54 * depth + .29 * cos(3.5 * depth + 2) + noise
                light += .13 * sin(grain * 41) + .09 * sin(grain * 81 + seed)
                if (grain * 6 + seed) % 1 < .19:
                    light *= .56
                if depth < -.91:
                    light *= .69
                pixels[col, row] = tint((150, 78, 40), light)
    rotated = panel.rotate(angle, Image.Resampling.BICUBIC, expand=True)
    middle = length * scale / 2
    offset = (round(left * scale + middle * cos(angle * pi / 180) - rotated.width / 2),
              round(top * scale - middle * sin(angle * pi / 180) - rotated.height / 2))
    mask = rotated.getchannel('A').filter(ImageFilter.GaussianBlur(5))
    surface.paste((39, 16, 12, 255), (offset[0], offset[1] + 4), mask)
    surface.alpha_composite(rotated, offset)


def coin(surface, left, top, radius, ratio=.51, lean=0):
    unit = radius * scale
    panel = Image.new('RGBA', (round(unit * 2.1), round(unit * 2.4)))
    pixels = panel.load()
    seed = random.random()
    for row in range(panel.height):
        depth = (row / unit - 1.2) / ratio
        for col in range(panel.width):
            across = col / unit - 1.05
            distance = hypot(across, depth)
            theta = atan2(depth, across)
            light = random.gauss(0, .035)
            if distance <= 1:
                light += .93 - .21 * depth - .1 * across + .14 * cos(5 * (depth + across + seed))
                if distance > .94:
                    light = 1.62 - .84 * depth
                elif distance > .79:
                    light += .38 * sin(theta * 3) + .2
                elif distance > .69:
                    light += .43 * depth
                elif abs(across) * 1.4 + abs(depth) < .59:
                    light = 1.65 if across < 0 else .67
                pixels[col, row] = tint((255, 183, 43), light)
            elif depth > 0 and abs(across) < 1:
                height = (depth - sqrt(1 - across ** 2)) * ratio
                if height < .32:
                    light += .75 + .21 * sin(11 * across + seed) + .14 * cos(across * 52)
                    if height > .235 or abs(across) > .97:
                        light *= .48
                    pixels[col, row] = tint((246, 133, 24), light)
    panel = panel.rotate(lean, Image.Resampling.BICUBIC, expand=True)
    surface.alpha_composite(panel, (round(left * scale - panel.width / 2), round(top * scale - panel.height / 2)))


def paint(kind, icon):
    surface = Image.new('RGBA', (48 * scale, 50 * scale))
    if not icon:
        shadow(surface, (3, 29, 46, 47), 1.7, 135)
        shadow(surface, (7, 31, 41, 45), 1, 162)
    if kind == 'wood':
        for params in ([(9, 29, 8, 29, 30), (19, 36, 8, 24, 29), (15, 22, 8, 25, 28)] if icon else
                       [(6, 29, 6.1, 24, 29), (14, 34, 6.6, 25, 28), (24, 39, 6.5, 21, 31),
                        (11, 21, 6.5, 24, 30), (20, 27, 6, 25, 29), (17, 15.5, 5.7, 19, 27)]):
            log(surface, *params)
    elif kind == 'gold':
        stacks = [(15, 33, 5, 12)] if icon else [(20, 29, 8, 8.4), (33, 32, 5, 8), (10, 37, 4, 7.9), (25, 40, 2, 8)]
        for left, top, count, radius in stacks:
            for level in range(count):
                coin(surface, left + random.uniform(-.8, .8), top - level * radius * .313, radius)
        if not icon:
            coin(surface, 38, 41, 7)
            coin(surface, 12, 42, 6.7)
        coin(surface, 33 if icon else 31, 32 if icon else 33, 13 if icon else 8.5, .89, -24)
    else:
        rock = Image.open(root / '../../public/assets/map/rocks/granite-cluster.png').convert('RGBA')
        rock = rock.crop(rock.getchannel('A').point(lambda value: 255 if value > 65 else 0).getbbox())
        rock = ImageEnhance.Brightness(rock).enhance(1.21 if icon else 1.05)
        surface.alpha_composite(rock.resize((46 * scale, 37 * scale), Image.Resampling.LANCZOS), (scale, (6 if icon else 9) * scale))
    return surface.resize((72, 72) if icon else (144, 150), Image.Resampling.LANCZOS)


atlas = Image.new('RGBA', (432, 222))
for index, kind in enumerate(['gold', 'wood', 'stone']):
    atlas.paste(paint(kind, False), (144 * index, 0))
    atlas.paste(paint(kind, True), (72 * index, 150))
atlas.save(root / 'piles.webp', quality=95, method=6)
