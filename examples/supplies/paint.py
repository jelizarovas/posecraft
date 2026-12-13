from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps

root = Path(__file__).resolve().parent
assets = root / '../../public/assets/map'
smooth = Image.Resampling.LANCZOS


def material(name):
    return Image.open(assets / f'{name}.webp').convert('RGBA')


def blank():
    return Image.new('RGBA', (256, 256))


def cut(image, points):
    mask = Image.new('L', image.size)
    ImageDraw.Draw(mask).polygon(points, 255)
    image.putalpha(mask)
    return image.crop(mask.getbbox())


def shadow(surface, box, blur, opacity):
    layer = blank()
    ImageDraw.Draw(layer).ellipse(box, (35, 23, 14, opacity))
    surface.alpha_composite(layer.filter(ImageFilter.GaussianBlur(blur)))


def gold(icon):
    surface = blank()
    coin = material('town/chest-open').crop((157, 277, 192, 301))
    mask = Image.new('L', coin.size)
    ImageDraw.Draw(mask).ellipse((1, 1, 33, 23), 255)
    coin.putalpha(mask)
    coin = ImageEnhance.Brightness(coin).enhance(1.22)
    if icon:
        stacks = [(8, 125, 139, 4), (108, 159, 134, 2)]
    else:
        sack = cut(material('town/wagon').crop((500, 235, 895, 540)), [
            (116, 198), (130, 149), (153, 116), (178, 98), (207, 88), (200, 69),
            (218, 52), (245, 57), (262, 68), (251, 86), (273, 85), (300, 103),
            (319, 141), (289, 150), (253, 171), (229, 196), (210, 240), (174, 232)])
        shadow(surface, (32, 157, 229, 223), 10, 140)
        shadow(surface, (51, 165, 206, 213), 5, 195)
        surface.alpha_composite(sack.resize((142, 154), smooth), (41, 48))
        stacks = [(110, 180, 56, 4), (159, 192, 51, 3), (79, 194, 46, 1), (136, 201, 44, 1)]
    for left, base, width, count in stacks:
        face = coin.resize((width, round(width * .55)), smooth)
        edge = ImageEnhance.Brightness(face).enhance(.49)
        for level in range(count):
            top = base - round(level * width * .16)
            surface.alpha_composite(edge, (left, top))
            surface.alpha_composite(face, (left, top - round(width * .12)))
    return surface


grain = ImageOps.grayscale(material('farm/fence-timber'))


def wood(icon):
    surface = blank()
    if not icon:
        shadow(surface, (15, 137, 242, 225), 10, 135)
        shadow(surface, (37, 148, 213, 214), 5, 187)
    logs = [(42, 140), (98, 171), (70, 96)] if icon else [(31, 151), (70, 172), (109, 193), (50, 121), (90, 142)]
    radius = 34 if icon else 23
    for index, (left, top) in enumerate(logs):
        length = 133
        panel = Image.new('RGBA', (length + 2 * radius, 2 * radius + 2))
        bark = grain.crop((0, index * 85, panel.width, index * 85 + panel.height))
        bark = ImageOps.colorize(ImageOps.autocontrast(bark), '#2a170d', '#cb9960')
        mask = Image.new('L', panel.size)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, panel.width - 1, 2 * radius), radius * .75, 255)
        for row in range(panel.height):
            light = .36 + .86 * (1 - row / panel.height) ** .9
            strip = bark.crop((0, row, panel.width, row + 1))
            panel.paste(ImageEnhance.Brightness(strip).enhance(light), (0, row))
        panel.putalpha(mask)
        brush = ImageDraw.Draw(panel)
        for fraction, color in [(1, '#392417'), (.84, '#d6aa70'), (.7, '#a87142'), (.62, '#c89355'), (.39, '#a47144'), (.31, '#cb985e'), (.13, '#925831')]:
            size = radius * fraction
            brush.ellipse((radius - .75 * size, radius - size, radius + .75 * size, radius + size), color)
        panel = panel.rotate(29, Image.Resampling.BICUBIC, expand=True)
        surface.alpha_composite(panel, (left + 58 - panel.width // 2, top - 32 - panel.height // 2))
    return surface


def stone(icon):
    surface = blank()
    rock = material('rocks/granite-cluster')
    rock = rock.crop(rock.getchannel('A').point(lambda value: 255 if value > 65 else 0).getbbox())
    if icon:
        surface.alpha_composite(rock.resize((244, 169), smooth), (6, 43))
    else:
        shadow(surface, (13, 141, 243, 223), 10, 142)
        shadow(surface, (36, 157, 213, 216), 4, 173)
        surface.alpha_composite(rock.resize((194, 111), smooth), (23, 85))
        surface.alpha_composite(ImageOps.mirror(rock).resize((121, 69), smooth), (109, 149))
    return surface


def shield():
    surface = blank()
    outline = [(128, 6), (178, 26), (234, 35), (228, 125), (211, 174), (181, 211),
               (128, 249), (75, 211), (45, 174), (28, 125), (22, 35), (78, 26)]
    for fraction, dark, light in [(1, '#211914', '#795336'), (.94, '#664525', '#f1ce8a'),
                                  (.81, '#241f17', '#8d7146'), (.75, '#122b2c', '#709089')]:
        shape = [(128 + (across - 128) * fraction, 117 + (down - 117) * fraction) for across, down in outline]
        panel = ImageOps.colorize(grain.resize(surface.size).rotate(90), dark, light).convert('RGBA')
        panel.paste(ImageEnhance.Brightness(panel.crop((128, 0, 256, 256))).enhance(.68), (128, 0))
        mask = Image.new('L', surface.size)
        ImageDraw.Draw(mask).polygon(shape, 255)
        surface.paste(panel, mask=mask)
    brush = ImageDraw.Draw(surface)
    brush.polygon([(128, 48), (144, 96), (181, 111), (144, 126), (128, 185), (112, 126), (75, 111), (112, 96)], '#dfbd7b')
    brush.polygon([(128, 48), (144, 96), (181, 111), (128, 111)], '#ac7841')
    brush.polygon([(128, 111), (128, 185), (112, 126), (75, 111)], '#976335')
    return surface


atlas = Image.new('RGBA', (288, 168))
for index, paint in enumerate([gold, wood, stone]):
    atlas.paste(paint(False).resize((96, 96), smooth), (96 * index, 0))
    atlas.paste(paint(True).resize((72, 72), smooth), (72 * index, 96))
atlas.paste(shield().resize((72, 72), smooth), (216, 96))
atlas.save(root / 'piles.webp', quality=94, method=6)
