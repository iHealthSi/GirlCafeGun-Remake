"""Base bodies: the l2d00 model of each girl (girl01-girl16).

No game table names them and no screen shows them; the outfits are built on them [INFER: same parameter names,
and an outfit's rig holds every base parameter for 15 of 16 girls]. Their only clip, Mgirl<NN>_stand, is a short
clip that jerks the hand between poses (girl04: 1.0 s; the outfits' stand clips run 2.0 s), and they have no
reaction clips, so the viewer had nothing to play for the idle sequence or a touch.

A Live2D clip drives parameters and parts by name, so the clips of another model of the same girl play on the
base body where the names match. `give_clips` copies the clips of the girl's best-matching outfit model into an
extracted base model:

  * donor: among the models of the same girl with at least MIN_CLIPS screen clips (controller *_ui_full), those
    whose prefab parameters cover the base parameters within COVER_TIE of the best; of these, the one with the
    fewest parameters the base lacks (the rig closest to the base), then the fewest extra parts, then the most
    clips, then the lowest model id. (girl09: l2d04 covers 0.89 with 1 extra parameter, l2d12 0.90 with 10, and
    l2d12's stand clip holds a notebook, PARAM_HAND_L_BOOK1 = 1);
  * a curve for a parameter or part the base body lacks is dropped;
  * a parameter or part a borrowed clip leaves alone keeps the value of the base body's own stand clip at time 0
    where that differs from the prefab start value (girl09: her own clip shows her bra through parameters her
    donor's clips never set; with the prefab start values it is gone);
  * the base body's own clip of the same name is kept as <name>_own.

Skin tone: girl11 (Lida)'s base texture is painted with light skin, her outfits with tan skin (Lab mean of the
skin-hue pixels: base 89.6/7.8/13.3; swimsuit l2d08 78.1/13.4/18.6, casual l2d01 78.6/12.4/17.0, cheongsam l2d12
75.3/14.0/18.6; girl04 for comparison: base 91.3/6.2/13.0, swimsuit 91.1/6.3/13.0). The girl's outfit skin is the
median over her models with MIN_CLIPS clips (outfit_skin). When it differs from the base skin by more than SKIN_DE,
`skin_variant` writes a recoloured copy of each texture (texture_NN.skin.png) and a second model file
(<name>.skin.model3.json) that uses them; the original texture and model file stay as they are. The recolour maps
the Lab mean and spread of the base's skin-hue pixels onto the outfit skin, blended by a soft mask.
"""
import glob
import json
import os
import re

import unity_l2d

MIN_CLIPS = 10
COVER_TIE = 0.01   # about one parameter of a base rig (80-146 parameters)
OWN_SUFFIX = "_own"


def is_base(suit):
    return suit == "l2d00"


def rig(bundle):
    """Prefab parameter and part ids, and the clip count of the *_ui_full controller."""
    sv = bundle.start_values()
    ui = set()
    for o in bundle.objs:
        if o.type.name == "AnimatorController":
            tt = o.read_typetree()
            if tt["m_Name"].lower().endswith("_ui_full"):
                ui.update(p["m_PathID"] for p in tt["m_AnimationClips"])
    return set(sv["Parameters"]), set(sv["Parts"]), len(ui)


def model_num(name):
    m = re.match(r"l2d(\d+)$", name)
    return int(m.group(1)) if m else 10 ** 9


def choose_donor(girl_dir, base_params, base_parts, skin=False):
    """(donor bundle name, score rows of every candidate). None when no model of the girl has MIN_CLIPS clips.
    skin: also the skin stats of the textures of each candidate with MIN_CLIPS clips (row "skin")."""
    rows = []
    for f in sorted(glob.glob(os.path.join(girl_dir, "l2d*.u"))):
        name = os.path.basename(f)[:-2]
        if is_base(name):
            continue
        b = unity_l2d.Bundle(f)
        P, Q, n = rig(b)
        rows.append({"model": name, "paramCover": round(len(base_params & P) / max(1, len(base_params)), 4),
                     "paramExtra": len(P - base_params), "partExtra": len(Q - base_parts), "uiClips": n})
        if skin and n >= MIN_CLIPS:
            rows[-1]["skin"] = skin_stats([d.image for _, d in b.textures()])
    rows.sort(key=lambda r: (-r["paramCover"], r["paramExtra"], r["partExtra"], -r["uiClips"], model_num(r["model"])))
    return pick(rows), rows


def pick(rows):
    """The donor from candidate rows {model, paramCover, paramExtra, partExtra, uiClips} (rule: module doc)."""
    ok = [r for r in rows if r["uiClips"] >= MIN_CLIPS]
    if not ok:
        return None
    top = max(r["paramCover"] for r in ok)
    near = [r for r in ok if r["paramCover"] >= top - COVER_TIE - 1e-9]
    return min(near, key=lambda r: (r["paramExtra"], r["partExtra"], -r["uiClips"], model_num(r["model"])))["model"]


# ---------------------------------------------------------------------------------------------- skin tone
# CIE76 difference of the skin means that makes a recoloured variant. Measured 2026-11-29 against the outfit
# median: girl11 13.8; the other 15 girls 0.2-5.1 (outfit textures read 1-4 L darker, clothes in the hue range)
SKIN_DE = 8.0
SKIN_HUE = (8, 40)        # degrees
SKIN_SAT = (0.08, 0.65)
SKIN_VAL = 0.35


def _lab_transform(to_lab):
    from PIL import ImageCms
    srgb, lab = ImageCms.createProfile("sRGB"), ImageCms.createProfile("LAB")
    if to_lab:
        return ImageCms.buildTransformFromOpenProfiles(srgb, lab, "RGB", "LAB")
    return ImageCms.buildTransformFromOpenProfiles(lab, srgb, "LAB", "RGB")


# The recolour weighs each texel by its Lab distance to the base skin mean, in units of the base skin spread
# (floored): full weight within one spread, none from three. Skin edges and highlights, also semi-transparent
# ones, take the new tone (a hue-and-alpha mask left them light: pale rings around eyes, nose and mouth), while
# colours far from skin keep theirs (a loose hue mask had tinted the silver hair, the blush and brown pieces,
# review 2026-11-29). The spread scale is limited to SKIN_K so far texels are not pushed hard.
SKIN_SD_FLOOR = (12.0, 4.0, 4.0)   # L, a, b
SKIN_K = (0.85, 1.2)


def skin_mask(img):
    """255 where an opaque texel has a skin hue (SKIN_HUE, SKIN_SAT, SKIN_VAL), else 0: the texels measured."""
    from PIL import ImageChops
    h, s, v = img.convert("RGB").convert("HSV").split()

    def band(b, lo, hi):
        return b.point(lambda x: 255 if lo <= x <= hi else 0)

    m = band(h, int(SKIN_HUE[0] / 360 * 255), int(SKIN_HUE[1] / 360 * 255))
    for b, lo, hi in ((s, int(SKIN_SAT[0] * 255), int(SKIN_SAT[1] * 255)), (v, int(SKIN_VAL * 255), 255),
                      (img.getchannel("A"), 251, 255)):
        m = ImageChops.multiply(m, band(b, lo, hi))
    return m


def skin_weight(img, src):
    """0..255 per texel: how far the recolour applies (see SKIN_SD_FLOOR)."""
    from PIL import ImageChops, ImageCms
    lab = ImageCms.applyTransform(img.convert("RGB"), _lab_transform(True))
    terms = []
    for i, band in enumerate(lab.split()):
        s, mu = max(src["spread"][i], SKIN_SD_FLOOR[i]), src["mean"][i]
        lut = []
        for x in range(256):
            v = x * 100 / 255 if i == 0 else _signed(x)
            lut.append(round(min(((v - mu) / s) ** 2, 9.0) / 9 * 85))     # each term 0..85 = 0..9 spreads^2
        terms.append(band.point(lut))
    total = ImageChops.add(ImageChops.add(terms[0], terms[1]), terms[2])  # 0..255 = d^2 0..27
    w = []
    for x in range(256):
        d2 = x / 85 * 9
        w.append(round(255 * (1.0 if d2 <= 1 else max(0.0, 1 - (d2 - 1) / 8))))
    return total.point(w)


def _signed(x):        # PIL "LAB" (ImageCms): a and b stored as 0..255 with 128 = 0 (skin, a > 0, reads 130-145)
    return x - 128


def skin_stats(images):
    """(L, a, b) mean and spread of the skin-hue texels of the images, in CIE units, and the texel count."""
    from PIL import ImageCms
    to_lab = _lab_transform(True)
    acc = [[0.0, 0.0] for _ in range(3)]
    n = 0
    for img in images:
        img = img.convert("RGBA")
        m = skin_mask(img)
        lab = ImageCms.applyTransform(img.convert("RGB"), to_lab)
        hist_m = m.histogram()
        cnt = hist_m[255]
        if not cnt:
            continue
        for i, band in enumerate(lab.split()):
            h = band.histogram(m)
            for x, c in enumerate(h):
                v = x * 100 / 255 if i == 0 else _signed(x)
                acc[i][0] += v * c
                acc[i][1] += v * v * c
        n += cnt
    if not n:
        return None
    mean = [s / n for s, _ in acc]
    sd = [max(1e-3, (q / n - mu * mu) ** 0.5) for (_, q), mu in zip(acc, mean)]
    return {"mean": [round(v, 2) for v in mean], "spread": [round(v, 2) for v in sd], "texels": n}


def recolour(img, src, dst):
    """img with its skin texels moved from the src skin stats to the dst ones (Lab mean, spread scaled within
    SKIN_K), blended by skin_weight; alpha unchanged."""
    from PIL import Image, ImageCms
    img = img.convert("RGBA")
    lab = ImageCms.applyTransform(img.convert("RGB"), _lab_transform(True))
    luts = []
    for i in range(3):
        k = min(SKIN_K[1], max(SKIN_K[0], dst["spread"][i] / src["spread"][i]))
        lut = []
        for x in range(256):
            v = x * 100 / 255 if i == 0 else _signed(x)
            w = (v - src["mean"][i]) * k + dst["mean"][i]
            if i == 0:
                lut.append(max(0, min(255, round(w * 255 / 100))))
            else:
                lut.append(max(0, min(255, round(w) + 128)))
        luts.append(lut)
    moved = Image.merge("LAB", [b.point(t) for b, t in zip(lab.split(), luts)])
    rgb = ImageCms.applyTransform(moved, _lab_transform(False))
    out = Image.composite(rgb, img.convert("RGB"), skin_weight(img, src))
    out.putalpha(img.getchannel("A"))
    return out


def outfit_skin(rows):
    """The girl's outfit skin: per channel the median of the skin means and spreads of the candidate rows that
    carry skin stats. One outfit can hold skin-coloured clothes (girl10 l2d01: L 85.5, spread 13.8, against
    91.3 / 8.1 and 90.7 / 9.6 of l2d02 and l2d12); the median leaves it out."""
    st = [r["skin"] for r in rows if r.get("skin")]
    if not st:
        return None

    def med(vals):
        v = sorted(vals)
        return v[len(v) // 2] if len(v) % 2 else (v[len(v) // 2 - 1] + v[len(v) // 2]) / 2

    return {"mean": [round(med([s["mean"][i] for s in st]), 2) for i in range(3)],
            "spread": [round(med([s["spread"][i] for s in st]), 2) for i in range(3)],
            "outfits": {r["model"]: r["skin"]["mean"] for r in rows if r.get("skin")}}


def skin_variant(out_dir, rep, rows, girl):
    """Write the recoloured textures and <name>.skin.model3.json when the base skin differs from the girl's outfit
    skin (outfit_skin) by more than SKIN_DE. Returns the variant record for extract.json ("applied": False when
    the skin matches)."""
    from PIL import Image
    tex = rep["textures"]
    base_imgs = [Image.open(os.path.join(out_dir, t)) for t in tex]
    src, dst = skin_stats(base_imgs), outfit_skin(rows)
    if not src or not dst:
        return {"applied": False, "reason": "no skin-hue texels"}
    de = sum((a - b) ** 2 for a, b in zip(src["mean"], dst["mean"])) ** 0.5
    rec = {"applied": de > SKIN_DE, "deltaE": round(de, 2), "base": src, "outfits": dst,
           "from": "%s (median of %d outfits)" % (girl, len(dst["outfits"]))}
    if not rec["applied"]:
        return rec
    files = []
    for t, img in zip(tex, base_imgs):
        rel = t[:-4] + ".skin.png"
        recolour(img, src, dst).save(os.path.join(out_dir, rel))
        files.append(rel)
    with open(os.path.join(out_dir, rep["model3"]), encoding="utf-8") as f:
        m3 = json.load(f)
    m3["FileReferences"]["Textures"] = files
    name = rep["model3"][:-len(".model3.json")] + ".skin.model3.json"
    with open(os.path.join(out_dir, name), "w", encoding="utf-8") as f:
        json.dump(m3, f, ensure_ascii=False, indent=1)
    rec.update({"model3": name, "textures": files})
    return rec


def first_values(motion):
    """{(Target, Id): value at time 0} of a motion3 dict."""
    return {(c["Target"], c["Id"]): c["Segments"][1] for c in motion["Curves"]}


def _write_model3(out_dir, rep):
    base = rep["model3"]
    p = os.path.join(out_dir, base)
    with open(p, encoding="utf-8") as f:
        m3 = json.load(f)
    names = sorted(rep["motions"])
    m3["FileReferences"]["Motions"] = {
        "Idle": [{"File": rep["motions"][n]["file"]} for n in names if n.lower().endswith("_stand")],
        "All": [{"File": rep["motions"][n]["file"]} for n in names],
    }
    with open(p, "w", encoding="utf-8") as f:
        json.dump(m3, f, ensure_ascii=False, indent=1)


def give_clips(out_dir, girl_dir, girl):
    """Copy the donor's clips into the extracted base model in out_dir; update its model3.json and extract.json.
    Returns the 'borrowed' summary (also stored in extract.json), or None when there is no donor."""
    with open(os.path.join(out_dir, "extract.json"), encoding="utf-8") as f:
        rep = json.load(f)
    with open(os.path.join(out_dir, "start.json"), encoding="utf-8") as f:
        start = json.load(f)
    params, parts = set(start["Parameters"]), set(start["Parts"])
    donor, rows = choose_donor(girl_dir, params, parts, skin=True)
    if not donor:
        rep["borrowed"] = None
        rep.setdefault("warnings", []).append("base body: no donor model with %d clips" % MIN_CLIPS)
    else:
        # the base look: the base body's own stand clip at time 0, where it differs from the prefab start value
        rest = {}
        for name, mo in rep["motions"].items():
            if name.lower().endswith("_stand"):
                with open(os.path.join(out_dir, mo["file"]), encoding="utf-8") as f:
                    for (target, cid), v in first_values(json.load(f)).items():
                        sv = (start["Parameters"] if target == "Parameter" else start["Parts"]).get(cid)
                        if sv is not None and abs(v - sv) > 1e-4:
                            rest[(target, cid)] = v
        b = unity_l2d.Bundle(os.path.join(girl_dir, donor + ".u"))
        clips = b.clips(b.paths())
        kept_total = dropped_total = rest_total = 0
        renamed = []
        for name, (_, m) in sorted(clips.items()):
            m.pop("_unknownBindings", None)
            curves = [c for c in m["Curves"] if (c["Target"] == "Parameter" and c["Id"] in params)
                      or (c["Target"] == "PartOpacity" and c["Id"] in parts)]
            dropped_total += len(m["Curves"]) - len(curves)
            if not curves:
                continue
            kept_total += len(curves)
            driven = {(c["Target"], c["Id"]) for c in curves}
            dur = m["Meta"]["Duration"]
            for (target, cid), v in sorted(rest.items()):
                if (target, cid) not in driven:
                    curves.append({"Target": target, "Id": cid, "Segments": [0.0, v, 0, dur, v]})
                    rest_total += 1
            m["Curves"] = unity_l2d.sort_curves(curves)   # the framework stops at the first curve out of order
            m["Meta"]["CurveCount"] = len(curves)
            m["Meta"]["TotalSegmentCount"] = sum(unity_l2d.Bundle.count_segments(c["Segments"]) for c in curves)
            m["Meta"]["TotalPointCount"] = sum(unity_l2d.Bundle.count_points(c["Segments"]) for c in curves)
            if name in rep["motions"] and not rep["motions"][name].get("borrowedFrom"):
                own = rep["motions"].pop(name)
                new_rel = "motions/%s.motion3.json" % unity_l2d.safe(name + OWN_SUFFIX)
                os.replace(os.path.join(out_dir, own["file"]), os.path.join(out_dir, new_rel))
                own["file"] = new_rel
                rep["motions"][name + OWN_SUFFIX] = own
                renamed.append(name)
            rel = "motions/%s.motion3.json" % unity_l2d.safe(name)
            with open(os.path.join(out_dir, rel), "w", encoding="utf-8") as f:
                json.dump(m, f, ensure_ascii=False, separators=(",", ":"))
            rep["motions"][name] = {"file": rel, "duration": m["Meta"]["Duration"], "loop": m["Meta"]["Loop"],
                                    "curves": len(curves), "borrowedFrom": girl + "/" + donor}
        rep["borrowed"] = {"from": girl + "/" + donor,
                           "clips": sum(1 for v in rep["motions"].values() if v.get("borrowedFrom")),
                           "curvesKept": kept_total, "curvesDropped": dropped_total, "restCurvesAdded": rest_total,
                           "restValues": {"%s:%s" % k: v for k, v in sorted(rest.items())}, "ownClipsRenamed": renamed,
                           "donorRig": next(r for r in rows if r["model"] == donor),
                           "rule": "base parameters covered within %g of the best, then fewest extra parameters and "
                                   "parts, >= %d clips" % (COVER_TIE, MIN_CLIPS)}
        _write_model3(out_dir, rep)
        # after the model file is final: the skin variant copies it with other textures
        rep["variants"] = {"skin": skin_variant(out_dir, rep, rows, girl)}
        for r in rows:
            r.pop("skin", None)
    rep["baseBody"] = True
    with open(os.path.join(out_dir, "extract.json"), "w", encoding="utf-8") as f:
        json.dump(rep, f, ensure_ascii=False, indent=1)
    return rep["borrowed"]
