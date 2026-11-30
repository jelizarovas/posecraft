#!/usr/bin/env python3
"""Crop unused transparent margins and tightly pack a Posecraft sprite-puppet atlas.

Usage:
  python tools/pack-sprite-atlas.py input.puppet.json output.puppet.json [--scale 1.0] [--width 0] [--quality 92] [--alpha-threshold 1]
"""
import argparse
import base64
import io
import json
import math
import sys
from pathlib import Path
from PIL import Image


def decode_atlas(src: str) -> Image.Image:
    if not src.startswith('data:image/'):
        raise ValueError('Only data URI atlases are supported by pack-sprite-atlas.py')
    raw = base64.b64decode(src.split(',', 1)[1])
    return Image.open(io.BytesIO(raw)).convert('RGBA')


def crop_box(img: Image.Image, alpha_threshold: int, pad: int = 1):
    if alpha_threshold <= 0:
        bb = img.getbbox()
    else:
        mask = img.split()[3].point(lambda p: 255 if p > alpha_threshold else 0)
        bb = mask.getbbox()
    if bb is None:
        return None
    x0, y0, x1, y1 = bb
    if pad > 0:
        x0 = max(0, x0 - pad)
        y0 = max(0, y0 - pad)
        x1 = min(img.width, x1 + pad)
        y1 = min(img.height, y1 + pad)
    return (x0, y0, x1, y1)


def resize_premultiplied(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    if img.size == (target_w, target_h):
        return img
    # Premultiply alpha before Lanczos resampling so transparent margins never darken cutout edges.
    return img.convert('RGBa').resize((target_w, target_h), Image.Resampling.LANCZOS).convert('RGBA')


def extract_tile(img: Image.Image, atlas: dict, index: int) -> tuple[Image.Image, int, int, float, float]:
    tile = atlas['tile']
    rects = atlas.get('rects')
    if rects is not None:
        rect = rects[index]
        if rect is None or rect[2] <= 0 or rect[3] <= 0:
            return Image.new('RGBA', (1, 1), (0, 0, 0, 0)), 0, 0, 0, 0
        sx, sy, sw, sh, ox, oy = rect[:6]
        lw = rect[6] if len(rect) == 8 else sw
        lh = rect[7] if len(rect) == 8 else sh
        return img.crop((sx, sy, sx + sw, sy + sh)), ox, oy, lw, lh
    cols = atlas['columns']
    sx = (index % cols) * tile
    sy = (index // cols) * tile
    return img.crop((sx, sy, sx + tile, sy + tile)), 0, 0, tile, tile


def align2(n: int) -> int:
    return n + (n % 2)


def pack_shelves(items: list[dict], max_width: int, gutter: int) -> tuple[int, int, dict[int, tuple[int, int]]]:
    # Best-fit shelf packing on even coordinates so 2x2 mipmap blocks never straddle sprites.
    step = align2(gutter)
    ordered = sorted(range(len(items)), key=lambda i: (-items[i]['h'], -items[i]['w'], i))
    shelves: list[dict] = []
    positions: dict[int, tuple[int, int]] = {}
    used_w = step
    next_y = step
    for idx in ordered:
        w, h = items[idx]['w'], items[idx]['h']
        best = None
        for shelf in shelves:
            if shelf['h'] >= h and shelf['x'] + w + step <= max_width:
                waste = shelf['h'] - h
                if best is None or waste < best[0]:
                    best = (waste, shelf)
        if best is not None:
            shelf = best[1]
            positions[idx] = (shelf['x'], shelf['y'])
            shelf['x'] = align2(shelf['x'] + w + gutter)
            used_w = max(used_w, shelf['x'])
        else:
            shelf = {'x': align2(step + w + gutter), 'y': next_y, 'h': h}
            positions[idx] = (step, next_y)
            shelves.append(shelf)
            used_w = max(used_w, shelf['x'])
            next_y = align2(next_y + h + gutter)
    return used_w, next_y, positions


def choose_packing(items: list[dict], requested_width: int, gutter: int):
    min_item_w = max((it['w'] + 2 * gutter for it in items), default=gutter * 2)
    if requested_width > 0:
        widths = [max(requested_width, min_item_w)]
    else:
        total_area = sum((it['w'] + gutter) * (it['h'] + gutter) for it in items)
        ideal = max(min_item_w, int(math.sqrt(total_area)))
        candidates = {min_item_w, 512, 768, 1024, 1280, 1536, 1792, 2048}
        for factor in (0.75, 0.85, 0.95, 1.0, 1.1, 1.25, 1.4):
            w = max(min_item_w, int(math.ceil(ideal * factor / 16) * 16))
            if w <= 2048:
                candidates.add(w)
        widths = sorted(w for w in candidates if w >= min_item_w)

    best = None
    for candidate_w in widths:
        w, h, pos = pack_shelves(items, candidate_w, gutter)
        # Round atlas dimensions to multiples of 2 for WebP chroma alignment.
        aw = w + (w % 2)
        ah = h + (h % 2)
        score = (aw * ah, max(aw, ah))
        if best is None or score < best[0]:
            best = (score, aw, ah, pos)
    return best[1], best[2], best[3]


def pack_puppet(doc: dict, *, scale: float = 1.0, width: int = 0, quality: int = 92,
                alpha_quality: int = 100, alpha_threshold: int = 1, gutter: int = 2, pad: int = 1) -> tuple[dict, dict]:
    if scale <= 0 or scale > 1.0:
        raise ValueError('scale must be in (0, 1.0]')
    src_img = decode_atlas(doc['atlas']['src'])
    old_w, old_h = src_img.size
    old_webp_bytes = len(base64.b64decode(doc['atlas']['src'].split(',', 1)[1]))
    old_json_bytes = len(json.dumps(doc, separators=(',', ':')).encode('utf-8'))

    out = json.loads(json.dumps(doc))
    atlas = out['atlas']
    tile = atlas['tile']
    images = atlas['images']

    pack_items: list[dict] = []
    tile_entries: list[dict | None] = []

    # 1. Extract and tightly crop every tile.
    for idx in range(len(images)):
        patch, ox, oy, lw, lh = extract_tile(src_img, doc['atlas'], idx)
        bb = crop_box(patch, alpha_threshold, pad) if lw > 0 and lh > 0 else None
        if bb is None:
            tile_entries.append(None)
            continue
        x0, y0, x1, y1 = bb
        cropped = patch.crop(bb)
        # Map crop box back into logical tile coordinates.
        sx_ratio = lw / patch.width
        sy_ratio = lh / patch.height
        lox = ox + x0 * sx_ratio
        loy = oy + y0 * sy_ratio
        llw = (x1 - x0) * sx_ratio
        llh = (y1 - y0) * sy_ratio

        if scale < 1.0:
            tw = max(1, round(llw * scale))
            th = max(1, round(llh * scale))
            cropped = resize_premultiplied(cropped, tw, th)
            lox = round(lox, 4)
            loy = round(loy, 4)
            llw = round(llw, 4)
            llh = round(llh, 4)
        else:
            lox = round(lox) if abs(lox - round(lox)) < 1e-6 else round(lox, 4)
            loy = round(loy) if abs(loy - round(loy)) < 1e-6 else round(loy, 4)
            llw = cropped.width
            llh = cropped.height

        item_idx = len(pack_items)
        pack_items.append({'kind': 'tile', 'img': cropped, 'w': cropped.width, 'h': cropped.height})
        tile_entries.append({
            'item': item_idx,
            'ox': lox,
            'oy': loy,
            'lw': llw,
            'lh': llh,
            'sw': cropped.width,
            'sh': cropped.height,
        })

    # 2. Extract and tightly crop every layer view, grouping each view's non-empty cells on one row.
    # Keeping all options for a view in a single horizontal strip improves WebP compression and
    # keeps every cell's x coordinate strictly increasing within the view.
    layer_records: list[dict] = []
    for p_idx, part in enumerate(out['parts']):
        for l_idx, layer in enumerate(part.get('layers') or []):
            lw_orig, lh_orig = layer['width'], layer['height']
            n_opts = len(out['channels'][layer['channel']])
            empty_value = layer.get('emptyValue')
            src_layer = doc['parts'][p_idx]['layers'][l_idx]
            for v_idx, src_view in enumerate(src_layer['views']):
                row_cells = []
                row_x = 0
                row_h = 0
                for opt in range(n_opts):
                    if opt == empty_value:
                        row_cells.append(None)
                        continue
                    if 'cells' in src_view:
                        c = src_view['cells'][opt]
                        if c is None or c[2] <= 0 or c[3] <= 0:
                            row_cells.append(None)
                            continue
                        csx, csy, csw, csh, cleft, ctop = c[:6]
                        clw = c[6] if len(c) == 8 else csw
                        clh = c[7] if len(c) == 8 else csh
                        patch = src_img.crop((csx, csy, csx + csw, csy + csh))
                    else:
                        csx = src_view['x'] + opt * lw_orig
                        csy = src_view['y']
                        cleft, ctop = src_view['left'], src_view['top']
                        clw, clh = lw_orig, lh_orig
                        patch = src_img.crop((csx, csy, csx + lw_orig, csy + lh_orig))

                    bb = crop_box(patch, alpha_threshold, pad)
                    if bb is None:
                        row_cells.append(None)
                        continue
                    x0, y0, x1, y1 = bb
                    cropped = patch.crop(bb)
                    sx_ratio = clw / patch.width
                    sy_ratio = clh / patch.height
                    lox = cleft + x0 * sx_ratio
                    loy = ctop + y0 * sy_ratio
                    llw = (x1 - x0) * sx_ratio
                    llh = (y1 - y0) * sy_ratio

                    if scale < 1.0:
                        tw = max(1, round(llw * scale))
                        th = max(1, round(llh * scale))
                        cropped = resize_premultiplied(cropped, tw, th)
                        lox = round(lox, 4)
                        loy = round(loy, 4)
                        llw = round(llw, 4)
                        llh = round(llh, 4)
                    else:
                        lox = round(lox) if abs(lox - round(lox)) < 1e-6 else round(lox, 4)
                        loy = round(loy) if abs(loy - round(loy)) < 1e-6 else round(loy, 4)
                        llw = cropped.width
                        llh = cropped.height

                    if row_x > 0:
                        row_x = align2(row_x + gutter)
                    row_cells.append({
                        'dx': row_x,
                        'img': cropped,
                        'sw': cropped.width,
                        'sh': cropped.height,
                        'left': lox,
                        'top': loy,
                        'lw': llw,
                        'lh': llh,
                    })
                    row_x += cropped.width
                    row_h = max(row_h, cropped.height)

                if row_x > 0 and row_h > 0:
                    strip = Image.new('RGBA', (row_x, row_h), (0, 0, 0, 0))
                    for cell in row_cells:
                        if cell is not None:
                            strip.paste(cell['img'], (cell['dx'], 0))
                    item_idx = len(pack_items)
                    pack_items.append({'kind': 'layer_row', 'img': strip, 'w': strip.width, 'h': strip.height})
                else:
                    item_idx = None
                layer_records.append({
                    'p_idx': p_idx,
                    'l_idx': l_idx,
                    'v_idx': v_idx,
                    'item': item_idx,
                    'cells': row_cells,
                })

    atlas_w, atlas_h, positions = choose_packing(pack_items, width, gutter)
    sheet = Image.new('RGBA', (atlas_w, atlas_h), (0, 0, 0, 0))
    for idx, item in enumerate(pack_items):
        px, py = positions[idx]
        sheet.paste(item['img'], (px, py))

    # Build tile rects
    rects = []
    for entry in tile_entries:
        if entry is None:
            rects.append(None)
            continue
        px, py = positions[entry['item']]
        if entry['lw'] == entry['sw'] and entry['lh'] == entry['sh']:
            rects.append([px, py, entry['sw'], entry['sh'], entry['ox'], entry['oy']])
        else:
            rects.append([px, py, entry['sw'], entry['sh'], entry['ox'], entry['oy'], entry['lw'], entry['lh']])

    # Build layer view cells
    for rec in layer_records:
        view_obj = out['parts'][rec['p_idx']]['layers'][rec['l_idx']]['views']
        if rec['item'] is None:
            view_obj[rec['v_idx']] = {'cells': [None] * len(rec['cells'])}
            continue
        px, py = positions[rec['item']]
        cells = []
        for cell in rec['cells']:
            if cell is None:
                cells.append(None)
            elif cell['lw'] == cell['sw'] and cell['lh'] == cell['sh']:
                cells.append([px + cell['dx'], py, cell['sw'], cell['sh'], cell['left'], cell['top']])
            else:
                cells.append([px + cell['dx'], py, cell['sw'], cell['sh'], cell['left'], cell['top'], cell['lw'], cell['lh']])
        view_obj[rec['v_idx']] = {'cells': cells}

    buf = io.BytesIO()
    sheet.save(buf, format='WEBP', quality=quality, method=6, alpha_quality=alpha_quality)
    new_webp_bytes = buf.getvalue()

    new_atlas = {
        'tile': tile,
        'width': atlas_w,
        'height': atlas_h,
        'images': images,
        'rects': rects,
        'src': 'data:image/webp;base64,' + base64.b64encode(new_webp_bytes).decode('ascii'),
    }
    out['atlas'] = new_atlas
    new_json_bytes = len(json.dumps(out, separators=(',', ':')).encode('utf-8'))

    stats = {
        'scale': scale,
        'quality': quality,
        'alphaThreshold': alpha_threshold,
        'gutter': gutter,
        'before': {
            'width': old_w,
            'height': old_h,
            'decodedBytes': old_w * old_h * 4,
            'decodedMiB': round(old_w * old_h * 4 / (1024 * 1024), 2),
            'webpBytes': old_webp_bytes,
            'jsonBytes': old_json_bytes,
        },
        'after': {
            'width': atlas_w,
            'height': atlas_h,
            'decodedBytes': atlas_w * atlas_h * 4,
            'decodedMiB': round(atlas_w * atlas_h * 4 / (1024 * 1024), 2),
            'webpBytes': len(new_webp_bytes),
            'jsonBytes': new_json_bytes,
        },
        'decodedReductionPct': round((1 - (atlas_w * atlas_h) / (old_w * old_h)) * 100, 1),
        'webpReductionPct': round((1 - len(new_webp_bytes) / old_webp_bytes) * 100, 1),
    }
    return out, stats


def main():
    parser = argparse.ArgumentParser(description='Tightly crop and pack a Posecraft sprite-puppet atlas.')
    parser.add_argument('input', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--scale', type=float, default=1.0)
    parser.add_argument('--width', type=int, default=0)
    parser.add_argument('--quality', type=int, default=92)
    parser.add_argument('--alpha-quality', type=int, default=100)
    parser.add_argument('--alpha-threshold', type=int, default=1)
    parser.add_argument('--gutter', type=int, default=2)
    parser.add_argument('--pad', type=int, default=1)
    args = parser.parse_args()

    doc = json.loads(args.input.read_text(encoding='utf-8'))
    packed, stats = pack_puppet(
        doc,
        scale=args.scale,
        width=args.width,
        quality=args.quality,
        alpha_quality=args.alpha_quality,
        alpha_threshold=args.alpha_threshold,
        gutter=args.gutter,
        pad=args.pad,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(packed, separators=(',', ':')) + '\n', encoding='utf-8')
    print(json.dumps(stats, indent=2))


if __name__ == '__main__':
    main()
