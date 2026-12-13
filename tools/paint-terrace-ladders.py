from pathlib import Path
from random import Random
from PIL import Image, ImageDraw, ImageFilter

output = Path(__file__).resolve().parents[1] / 'public/assets/map/terrain'
scale = 4
for drop in (3, 5, 7):
    rand = Random(401 + drop)
    height = drop * 32 + 48
    timber = Image.new('RGBA', (64 * scale, height * scale))
    pen = ImageDraw.Draw(timber)

    def point(across, down):
        return (round(scale * (32 + across + 4 - down * 8 / (height - 16))),
                round(scale * (down + across * .5)))

    def stroke(start, finish, width, color):
        pen.line([point(*start), point(*finish)], fill=color, width=round(width * scale))

    for rail in (-15, 15):
        for shift, width, color in [(0, 7, '#301e18'), (0, 5.8, '#654127'), (-1, 3.6, '#a27142'), (-2.3, 1, '#dfb875')]:
            stroke((rail + shift, 13), (rail + shift, height - 16), width, color)
        for grain in range(height):
            offset = rail + rand.uniform(-2.5, 2.5)
            start = rand.uniform(14, height - 19)
            stroke((offset, start), (offset + rand.uniform(-.4, .4), min(height - 16, start + rand.uniform(1, 15))),
                   rand.choice([.25, .5, .75]), rand.choice(['#704827', '#b58351', '#523421', '#936036']))
        stroke((rail - 3, 13), (rail + 3, 13), 2.5, '#e3ba7b')
        stroke((rail - 2, 13), (rail + 1, 13), .75, '#966841')

    for rung in range(drop * 2 + 1):
        level = 30 + rung * (drop * 32 - 5) / (drop * 2)
        left, right = -20 + rand.random(), 20 + rand.random()
        for shift, width, color in [(1, 6, '#38231b'), (0, 5, '#704322'), (-.8, 3, '#ab7544'), (-2, 1.4, '#edc587')]:
            stroke((left, level + shift), (right, level + shift), width, color)
        for grain in range(24):
            start = rand.uniform(left, right - 2)
            offset = level + rand.uniform(-1.6, 1.6)
            stroke((start, offset), (min(right, start + rand.uniform(1, 9)), offset + .2), .5, rand.choice(['#684428', '#dba76c']))
        for rail in (-15, 15):
            for wrap in (-1.6, 0, 1.6):
                start, end = (rail + wrap - 2, level + 3), (rail + wrap + 2, level - 3)
                stroke(start, end, 1.8, '#4e3924')
                stroke(start, end, .9, '#cbad76')

    shadow = Image.new('RGBA', timber.size, (32, 20, 14))
    shadow.putalpha(timber.getchannel('A').filter(ImageFilter.GaussianBlur(1.8 * scale)).point(lambda value: value * .7))
    result = Image.new('RGBA', timber.size)
    result.alpha_composite(shadow, (4 * scale, 3 * scale))
    result.alpha_composite(timber)
    result.resize((80, height * 5 // 4), Image.Resampling.LANCZOS).save(output / f'timber-ladder-{drop}.webp', quality=86, method=6)
