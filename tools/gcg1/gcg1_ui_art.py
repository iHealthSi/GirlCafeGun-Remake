"""English art for GCG-1 button and label pictures (Chinese words drawn into sprites).

Every entry of LABELS names one sprite and its English text. The sprite lives either in a sprite-packer atlas
(Texture2D objects of assets/bin/Data/00000000000000000000000000000000, the sprite rectangle from the Sprite object
that points at it) or in its own texture (a Sprite and its Texture2D in one assets/bin/Data file). All textures here
are RGBA32 (format 4).

How one label is redrawn (sprite pixels, top row first):
  1. the box: the given box, or the whole sprite.
  2. the glyph mask: "all" = every visible pixel of the box (the sprite is only text); "glyphs" = the dark outline
     pixels of the box and everything they enclose (the face of each glyph), widened by one pixel.
  3. colours: outline = median of the dark pixels; face = median of the enclosed light pixels in the top and in the
     bottom third of the glyphs (a vertical gradient, as the old glyphs had). "flat" labels (dark text with no outline,
     few enclosed pixels) keep their dark colour and get no outline. An entry may set face/stroke/glow itself.
  4. erase: "all" clears the mask; "glyphs" paints it over with OpenCV inpainting (colour and alpha apart).
  5. draw: the English text (Bahnschrift, the widest style that fits) centred on the old glyphs, as tall as their
     box allows, outline width scaled to the height.
Only the pixels of each sprite box change; patch() checks that after the save.

Needs numpy, OpenCV (cv2), Pillow and UnityPy: the system Python has them (the 3.10 venvs have no numpy).
"""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SHARED = "assets/bin/Data/00000000000000000000000000000000"
FONT = r"C:\Windows\Fonts\bahnschrift.ttf"
STYLES = ("Bold", "Bold SemiCondensed", "Bold Condensed")
SS = 4
# the flat grey tile labels (dark text, no outline) and the gold labels of the home icons
TILE = {"face": (72, 74, 80), "stroke": (246, 246, 246)}
GOLD = {"face": (255, 244, 196), "face_bottom": (246, 186, 84), "stroke": (92, 64, 44)}
# tabs with a Chinese word and a small English word right of the icon: both cleared, the English drawn large
TAB = {"clear": "all", "after_icon": True, "stroke": None, "max_h": 0.6}
CAPTION = dict(TILE, bottom=0.3)

# (where, sprite name, English, options). where: atlas name (texture in SHARED) or "self" (own texture).
# box = (left, top, right, bottom) in sprite pixels, top row first; no box = whole sprite.
LABELS = [
    # title screen
    ("Login", "", "ENTER GAME", {"rect": (0, 148, 183, 211), "clear": "all", "face": (255, 255, 255),
                                 "stroke": (222, 128, 86), "glow": (255, 170, 60), "stroke_px": 3}),
    # home screen icons (Main atlas)
    ("Main", "win1215", "Events", {"box": (8, 50, 84, 88)}),
    ("Main", "win1306", "Limited", {"box": (17, 72, 92, 114)}),
    ("Main", "win_05", "Mail", dict(TILE, box=(3, 41, 63, 69))),
    ("Main", "win_14", "Storage", {"box": (22, 74, 84, 111)}),
    ("Main", "win_16", "Gear", {"box": (20, 76, 82, 112)}),
    ("Main", "win_17", "Quests", {"box": (12, 47, 80, 90)}),
    ("Main", "win_210", "Tech Lab", {"box": (13, 78, 104, 111)}),
    ("Main", "win_211", "Friends", {"box": (28, 76, 94, 112)}),
    ("Main", "win_212", "Check-in", {"box": (12, 48, 80, 88)}),
    ("Main", "win_299", "Club", {"box": (25, 75, 87, 111)}),
    ("Main", "win_327", "Team", dict(TILE, box=(3, 46, 63, 72))),
    ("Main", "win_377", "Ranking", dict(GOLD, box=(1, 42, 91, 86), clear_from=52)),
    ("Main", "win_456", "Settings", dict(TILE, box=(2, 47, 64, 73))),
    ("Main", "win_470", "Move", {"box": (4, 75, 68, 115)}),
    ("Main", "win_471", "Cafe", {"box": (17, 86, 102, 121)}),
    ("Main", "win_472", "Base", {"box": (29, 86, 90, 121)}),
    ("Main", "win_473", "Home", {"box": (25, 86, 88, 122)}),
    ("Main", "win_90", "Chat", dict(TILE, box=(3, 42, 63, 71))),
    # gacha order buttons (own textures)
    ("self", "win_414", "Order x1", {"clear": "all"}),
    ("self", "win_414L", "Order x10", {"clear": "all"}),
    ("self", "win_415", "Order x1", {"clear": "all"}),
    ("self", "win_415L", "Order x10", {"clear": "all"}),
    ("self", "win_513", "Order x1", {"clear": "all"}),
    ("self", "win_513L", "Order x10", {"clear": "all"}),
    # battle result (FightingComplete atlas)
    ("FightingComplete", "win_544", "Victory", {"clear": "all", "face": (255, 236, 130), "face_bottom": (244, 84, 28), "stroke": (84, 18, 8), "stroke_px": 3}),
    ("FightingComplete", "win_545", "Defeat", {"clear": "all", "face": (240, 240, 240), "face_bottom": (140, 140, 146), "stroke": (44, 44, 50), "stroke_px": 3}),
    ("FightingComplete", "win_546", "Draw", {"clear": "all", "face": (190, 244, 255), "face_bottom": (40, 140, 240), "stroke": (18, 36, 86), "stroke_px": 3}),
    # Common2: tabs (icon, Chinese word, small English word) -> the English word, large
] + [("Common2", n, t, dict(TAB)) for n, t in (
    ("win1074", "Gifts"), ("win1074L", "Gifts"), ("win1079L", "Shards"), ("win1079LL", "Shards"),
    ("win1084", "Consumables"), ("win1084L", "Consumables"), ("win1086", "Gear"), ("win1086L", "Gear"),
    ("win1087", "Materials"), ("win1087L", "Materials"), ("win1289", "Gear"), ("win1289L", "Gear"),
    ("win1290", "Modules"), ("win1290L", "Modules"), ("win1291", "Album"), ("win1291L", "Album"),
    ("win1292", "Memories"), ("win1292L", "Memories"), ("win1293", "Melody"), ("win1293L", "Melody"),
    ("win1375", "Weapons"), ("win1375L", "Weapons"), ("win1376", "Clothes"), ("win1376L", "Clothes"),
    ("win_286", "Info"), ("win_286L", "Info"), ("win_287", "Sync Rate"), ("win_287L", "Sync Rate"),
    ("win_288", "Tech"), ("win_288L", "Tech"), ("win_289", "Members"), ("win_289L", "Members"),
    ("win_457", "Friends"), ("win_457L", "Friends"), ("win_458", "Requests"), ("win_458L", "Requests"),
    ("win_468", "Create"), ("win_468L", "Create"), ("win_469", "Search"), ("win_469L", "Search"),
    ("win_510", "Rally Place"), ("win_510L", "Rally Place"), ("win_511", "Blacklist"), ("win_511L", "Blacklist"))
] + [
    # Common2: captions under small icons
    ("Common2", "win1289LL", "Atlas", {"clear": "all", "bottom": 0.4}),
    ("Common2", "win1348", "Rules", {"clear": "all", "bottom": 0.4}),
    ("Common2", "win1350", "Shop", {"clear": "all", "bottom": 0.4}),
    ("Common2", "win1351", "Ranking", {"clear": "all", "bottom": 0.4}),
    ("Common2", "win1365", "Rate", {"clear": "all", "bottom": 0.38}),
    ("Common2", "win1379", "Gift", {"clear": "all", "bottom": 0.4}),
    # Common2: club buttons (tile, icon, outlined caption)
    ("Common2", "win_292", "Approvals", dict(CAPTION)),
    ("Common2", "win_293", "Edit Notice", dict(CAPTION)),
    ("Common2", "win_294", "Join Rules", dict(CAPTION)),
    ("Common2", "win_295", "Members", dict(CAPTION)),
    ("Common2", "win_297", "Hand Over", dict(CAPTION)),
    ("Common2", "win_297L", "Leave Club", dict(CAPTION)),
    # Common2: words on a plate, and word-only pictures
    ("Common2", "win1055L", "Go >>", {"clear": "light"}),
    ("Common2", "win1055N", "Done", {"clear": "light", "light_min": 170}),
    ("Common2", "win1303", "Not owned", {"clear": "light", "light_min": 130}),
    ("Common2", "win1303L", "Achieved", {"clear": "light", "light_min": 130}),
    ("Common2", "win_490", "In Progress", {"clear": "all"}),
    ("Common2", "win_500", "Success!", {"clear": "all"}),
    ("Common2", "win_500L", "Great Success!", {"clear": "all"}),
]


# ------------------------------------------------------------------ drawing
def _font(size, style):
    f = ImageFont.truetype(FONT, size)
    try:
        f.set_variation_by_name(style)
    except Exception:
        pass
    return f


def _text_layer(text, max_w, max_h, stroke_px):
    """-> (face mask, stroke mask) as mode L images, the text as large as fits max_w x max_h (with its outline)."""
    best = None
    for style in STYLES:
        f = _font(100 * SS, style)
        sw = stroke_px * SS
        l, t, r, b = f.getbbox(text)
        w, h = r - l + 2 * sw, b - t + 2 * sw
        s = min(max_w * SS / w, max_h * SS / h)
        if best is None or s > best[0] * 1.08:      # a narrower style only when it gives a clearly larger text
            best = (s, style)
    s, style = best
    size = max(4, int(100 * SS * s))
    f = _font(size, style)
    sw = max(1, round(stroke_px * SS)) if stroke_px else 0
    l, t, r, b = f.getbbox(text, stroke_width=sw)
    W, H = r - l, b - t
    face = Image.new("L", (W, H), 0)
    stroke = Image.new("L", (W, H), 0)
    ImageDraw.Draw(face).text((-l, -t), text, font=f, fill=255)
    if sw:
        ImageDraw.Draw(stroke).text((-l, -t), text, font=f, fill=255, stroke_width=sw, stroke_fill=255)
    w, h = max(1, round(W / SS)), max(1, round(H / SS))
    return face.resize((w, h), Image.LANCZOS), stroke.resize((w, h), Image.LANCZOS) if sw else None


def _gradient(size, top, bottom):
    w, h = size
    col = np.linspace(0, 1, max(h, 1))[:, None, None]
    arr = np.array(top, float)[None, None, :] * (1 - col) + np.array(bottom, float)[None, None, :] * col
    return Image.fromarray(np.repeat(arr, w, axis=1).astype(np.uint8), "RGB")


def render(text, max_w, max_h, face_top, face_bottom, stroke, stroke_px, glow=None):
    fm, sm = _text_layer(text, max_w, max_h, stroke_px if stroke is not None else 0)
    size = fm.size
    out = Image.new("RGBA", size, (0, 0, 0, 0))
    if glow is not None:
        g = (sm or fm).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(2))
        layer = Image.new("RGBA", size, tuple(glow) + (0,))
        layer.putalpha(g.point(lambda v: v * 150 // 255))
        out.alpha_composite(layer)
    if sm is not None:
        out.alpha_composite(Image.merge("RGBA", (*Image.new("RGB", size, tuple(stroke)).split(), sm)))
    grad = _gradient(size, face_top, face_bottom)
    out.alpha_composite(Image.merge("RGBA", (*grad.split(), fm)))
    return out


# ------------------------------------------------------------------ one sprite
def _lum(a):
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def redraw(img, text, opt):
    """img: RGBA PIL image of the sprite (top row first) -> new image."""
    import cv2
    from scipy import ndimage
    a = np.array(img.convert("RGBA"))
    H, W = a.shape[:2]
    if "bottom" in opt:                             # a caption under an icon: the lowest share of the sprite
        opt = dict(opt, box=(0, int(H * (1 - opt["bottom"])), W, H))
    elif opt.get("after_icon"):                     # a tab: square icon on the left, the words right of it
        opt = dict(opt, box=(int(round(H * opt.get("icon_w", 0.92))), 0, W, H))
    x0, y0, x1, y1 = opt.get("box") or (0, 0, W, H)
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    reg = a[y0:y1, x0:x1].astype(float)
    alpha = reg[..., 3]
    vis = alpha > 40
    dark = vis & (_lum(reg) < 100)
    if opt.get("clear") == "all":
        mask = alpha > 0
        glyph = vis
    elif opt.get("clear") == "light":               # light words on a plate: the light pixels, painted over
        glyph = vis & (_lum(reg) > opt.get("light_min", 190))
        mask = ndimage.binary_dilation(glyph, iterations=1)
    else:
        glyph = ndimage.binary_fill_holes(dark)
        if "clear_from" in opt:                     # rows above this (sprite rows) belong to the icon
            glyph[:max(0, opt["clear_from"] - y0)] = False
        mask = ndimage.binary_dilation(glyph, iterations=1)
    ys, xs = np.nonzero(glyph)
    if len(ys) == 0:
        raise ValueError("no glyph pixels in the box")
    gy0, gy1, gx0, gx1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    face_px = glyph & ~dark & (alpha > 200)
    flat = face_px.sum() < 0.3 * max(1, dark.sum())
    # colours
    if "face" in opt:
        ft = opt["face"]
        fb = opt.get("face_bottom", ft)
    elif flat:
        ft = fb = tuple(int(v) for v in np.median(reg[dark][:, :3], axis=0))
    else:
        rows = np.arange(reg.shape[0])[:, None] * np.ones(reg.shape[1])[None, :]
        third = (gy1 - gy0) / 3
        top = face_px & (rows < gy0 + third)
        bot = face_px & (rows >= gy1 - third)
        ft = tuple(int(v) for v in np.median(reg[top if top.any() else face_px][:, :3], axis=0))
        fb = tuple(int(v) for v in np.median(reg[bot if bot.any() else face_px][:, :3], axis=0))
    if "stroke" in opt:
        st = opt["stroke"]
    elif flat or not dark.any():
        st = None
    else:
        st = tuple(int(v) for v in np.median(reg[dark][:, :3], axis=0))
    gh = gy1 - gy0
    stroke_px = opt.get("stroke_px", max(1.0, gh * (0.12 if opt.get("clear") == "all" else 0.08))) if st is not None else 0
    # erase
    region = a[y0:y1, x0:x1].copy()
    if opt.get("clear") == "all":
        region[mask] = 0
    else:
        m8 = mask.astype(np.uint8) * 255
        rgb = cv2.inpaint(np.ascontiguousarray(region[..., :3]), m8, 3, cv2.INPAINT_TELEA)
        al = cv2.inpaint(np.ascontiguousarray(region[..., 3]), m8, 3, cv2.INPAINT_TELEA)
        region[..., :3] = np.where(mask[..., None], rgb, region[..., :3])
        region[..., 3] = np.where(mask, al, region[..., 3])
    a[y0:y1, x0:x1] = region
    out = Image.fromarray(a, "RGBA")
    # draw: width up to the box, height of the old glyphs
    max_w = (x1 - x0) - 2
    max_h = min(y1 - y0, gh + 2, H * opt.get("max_h", 1.0))
    art = render(text, max_w, max_h, ft, fb, st, stroke_px, opt.get("glow"))
    cx = x0 + (gx0 + gx1) / 2 if opt.get("clear") != "all" else x0 + (x1 - x0) / 2
    cy = y0 + (gy0 + gy1) / 2
    px = int(round(cx - art.width / 2))
    py = int(round(cy - art.height / 2))
    px = min(max(px, x0), x1 - art.width)
    py = min(max(py, y0), y1 - art.height)
    layer = Image.new("RGBA", out.size, (0, 0, 0, 0))
    layer.paste(art, (px, py))
    clip = Image.new("L", out.size, 0)
    clip.paste(255, (x0, y0, x1, y1))
    layer.putalpha(Image.composite(layer.getchannel("A"), Image.new("L", out.size, 0), clip))
    out.alpha_composite(layer)
    return out


# ------------------------------------------------------------------ Unity files
def _serialized(env, name):
    sf = [x for x in env.files.values() if isinstance(getattr(x, "objects", None), dict)]
    if len(sf) != 1:
        raise ValueError("%s: %d serialized files" % (name, len(sf)))
    return sf[0]


def _sprite_index(z, names):
    """-> {sprite name: [(member, sprite path id, texture file ('self' or shared name), texture path id, rect)]}"""
    import UnityPy
    want = set(names)
    found = {}
    for m in z.namelist():
        if not m.startswith("assets/bin/Data/") or "/Managed/" in m:
            continue
        b = z.read(m)
        if not any(n.encode() in b for n in want):
            continue
        env = UnityPy.load(b)
        for f in env.files.values():
            ext = [e.path for e in getattr(f, "externals", [])]
            for obj in getattr(f, "objects", {}).values():
                if obj.type.name != "Sprite":
                    continue
                s = obj.read()
                if s.m_Name not in want:
                    continue
                t = s.m_RD.texture
                r = s.m_RD.textureRect
                tex = "self" if t.m_FileID == 0 else ext[t.m_FileID - 1]
                found.setdefault(s.m_Name, []).append((m, obj.path_id, tex, t.m_PathID, (r.x, r.y, r.width, r.height)))
    return found


def _rect_box(rect, tex_h):
    x, y, w, h = [int(round(v)) for v in rect]
    return x, tex_h - y - h, x + w, tex_h - y


def patch(z, new, st, preview_dir=None):
    """z: the source APK (ZipFile); new: {member: bytes} already patched (read on top of them). -> {member: bytes}"""
    import UnityPy
    if not os.path.isfile(FONT):
        raise FileNotFoundError("no font " + FONT)
    index = _sprite_index(z, [n for w, n, _, _ in LABELS if n])
    jobs = {}                                       # member -> {texture path id: [(box, text, opt, name)]}
    shared_file = SHARED.rsplit("/", 1)[1]
    for where, name, text, opt in LABELS:
        if "rect" in opt:                           # a box of an atlas itself (no sprite of its own)
            atlas = "SpriteAtlasTexture-%s-" % where
            jobs.setdefault(SHARED, {}).setdefault(atlas, []).append((None, text, opt, name or where))
            continue
        # every copy of the sprite: its own texture and the atlas copies (the game may show any of them)
        seen = set()
        for m, _, tex, tpid, rect in index.get(name, []):
            if tex == "self":
                key = (m, tpid)
            elif tex.endswith(shared_file):
                key = (SHARED, tpid)
            else:
                raise ValueError("sprite %s: texture in %s" % (name, tex))
            if key in seen:
                continue
            seen.add(key)
            jobs.setdefault(key[0], {}).setdefault(key[1], []).append((rect, text, opt, name))
        if not seen:
            raise ValueError("sprite %s: not found" % name)
        if where == "self" and not any(k[0] != SHARED for k in seen):
            raise ValueError("sprite %s: no own texture" % name)
    out = {}
    for member, per_tex in jobs.items():
        data = new.get(member) or z.read(member)
        env = UnityPy.load(data)
        sf = _serialized(env, member)
        by_name = {}
        for pid, o in sf.objects.items():
            if o.type.name == "Texture2D":
                by_name[pid] = o
        changed = {}
        for key, todo in per_tex.items():
            if isinstance(key, str):                # atlas name prefix
                cands = [p for p, o in by_name.items() if o.peek_name().startswith(key)]
                if len(cands) != 1:
                    raise ValueError("atlas %s: %d textures" % (key, len(cands)))
                pid = cands[0]
            else:
                pid = key
            tex = by_name[pid].read()
            if tex.m_TextureFormat not in (4, "RGBA32") and getattr(tex.m_TextureFormat, "value", None) != 4:
                raise ValueError("%s: texture format %s, not RGBA32" % (tex.m_Name, tex.m_TextureFormat))
            img = tex.image.convert("RGBA")
            before = img.copy()
            boxes = []
            for rects, text, opt, name in todo:
                if rects is None:
                    box = opt["rect"]
                elif isinstance(rects, dict):
                    box = _rect_box(rects[pid], img.height)
                else:
                    box = _rect_box(rects, img.height)
                sprite = img.crop(box)
                drawn = redraw(sprite, text, {k: v for k, v in opt.items() if k != "rect"})
                img.paste(drawn, box[:2])
                boxes.append(box)
                st["art: labels"] += 1
                if preview_dir:
                    os.makedirs(preview_dir, exist_ok=True)
                    pv = Image.new("RGBA", (sprite.width * 2 + 4, sprite.height), (40, 40, 60, 255))
                    pv.alpha_composite(sprite, (0, 0))
                    pv.alpha_composite(drawn, (sprite.width + 4, 0))
                    pv.resize((pv.width * 2, pv.height * 2), Image.NEAREST).save(
                        os.path.join(preview_dir, "%s_%s_%s.png" % (where_of(name), name or "label", pid)))
            tex.image = img
            tex.save()
            changed[pid] = (before, img, boxes)
        b = sf.save()
        # read back: same objects, only the textures changed, only inside their boxes
        sf2 = _serialized(UnityPy.load(b), member)
        orig = _serialized(UnityPy.load(data), member)
        if sorted(sf2.objects) != sorted(orig.objects):
            raise ValueError("%s: object list changed" % member)
        for pid, o in orig.objects.items():
            if pid not in changed and o.get_raw_data() != sf2.objects[pid].get_raw_data():
                raise ValueError("%s object %s changed" % (member, pid))
        for pid, (before, after, boxes) in changed.items():
            back = sf2.objects[pid].read().image.convert("RGBA")
            if back.tobytes() != after.tobytes():
                raise ValueError("%s texture %s did not read back" % (member, pid))
            keep = Image.new("L", before.size, 255)
            for bx in boxes:
                keep.paste(0, bx)
            if Image.composite(before, back, keep).tobytes() != back.tobytes():
                raise ValueError("%s texture %s changed outside its sprites" % (member, pid))
        out[member] = b
    st["art: files"] = len(out)
    return out


def where_of(name):
    for w, n, _, _ in LABELS:
        if n == name:
            return w
    return "x"
