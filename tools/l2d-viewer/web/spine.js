// Spine 3.8 player for the viewer: JSON skeleton + libGDX atlas + page PNGs (unity_spine.py writes them).
// Written for this tool from the published Spine 3.8 JSON format and the maths of the Spine editor's documented
// features (bone inheritance, IK, transform and path constraints, meshes, deform, draw order, clipping, blend modes).
// No Esoteric Software runtime code is used (the Spine runtimes need a Spine Editor licence); same rule as the PC
// version's own player (pc-remake PORT-RUNBOOK 4.2).
// What the game's 120 Spine skeletons use (inventory 2026-12-11): every inherit mode; IK with 1 and 2 bones,
// softness, stretch and compress; transform constraints (world and local); path constraints (tangent, chain,
// chainScale; percent and fixed positions; length spacing); region, mesh (all weighted), path and clipping
// attachments; bone, slot (colour, attachment), IK, transform, path, deform and draw-order timelines; stepped and
// bezier curves; normal, additive, multiply and screen blend; one slot with a dark colour (two-colour tint).

const DEG = Math.PI / 180, RAD = 180 / Math.PI;
const wrapDeg = (r) => r - Math.round(r / 360) * 360;            // -> [-180, 180]
const wrapRad = (r) => r - Math.round(r / (2 * Math.PI)) * 2 * Math.PI;
const num = (v, d) => (v === undefined || v === null ? d : Number(v));
const MODES = { normal: 0, onlyTranslation: 1, noRotationOrReflection: 2, noScale: 3, noScaleOrReflection: 4 };

function color(hex, def = [1, 1, 1, 1]) {
  if (!hex) return def.slice();
  const c = [0, 2, 4, 6].map((i) => parseInt(hex.substr(i, 2), 16) / 255);
  if (hex.length < 8) c[3] = 1;
  return c;
}

// ------------------------------------------------------------------------------------------------ atlas
export function parseAtlas(text) {
  const pages = [], regions = {};
  let page = null, reg = null, blank = true;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) { blank = true; page = blank && page ? page : page; reg = null; continue; }
    const kv = line.indexOf(":") >= 0 ? [line.slice(0, line.indexOf(":")).trim(), line.slice(line.indexOf(":") + 1).trim()] : null;
    if (blank && !kv) { page = { name: line, w: 0, h: 0 }; pages.push(page); reg = null; blank = false; continue; }
    blank = false;
    if (!kv) { reg = { name: line, page, rotate: 0, x: 0, y: 0, w: 0, h: 0, ow: 0, oh: 0, ox: 0, oy: 0 }; regions[line] = reg; continue; }
    const [k, v] = kv, n = v.split(",").map((s) => s.trim());
    if (!reg) { if (k === "size") { page.w = +n[0]; page.h = +n[1]; } continue; }
    if (k === "rotate") reg.rotate = v === "true" ? 90 : v === "false" ? 0 : +v;
    else if (k === "xy") { reg.x = +n[0]; reg.y = +n[1]; }
    else if (k === "size") { reg.w = +n[0]; reg.h = +n[1]; }
    else if (k === "orig") { reg.ow = +n[0]; reg.oh = +n[1]; }
    else if (k === "offset") { reg.ox = +n[0]; reg.oy = +n[1]; }
  }
  for (const r of Object.values(regions)) {
    if (!r.ow) { r.ow = r.w; r.oh = r.h; }
    const pw = r.page.w, ph = r.page.h, rot = r.rotate === 90 || r.rotate === 270;
    r.u = r.x / pw; r.v = r.y / ph;
    r.u2 = (r.x + (rot ? r.h : r.w)) / pw; r.v2 = (r.y + (rot ? r.w : r.h)) / ph;
  }
  return { pages, regions };
}

// ------------------------------------------------------------------------------------------------ skeleton data
function readVertices(map, vertexCount) {
  const v = map.vertices;
  if (v.length === vertexCount * 2) return { bones: null, vertices: Float32Array.from(v), worldLength: vertexCount * 2 };
  const bones = [], weights = [];
  for (let i = 0; i < v.length;) {
    const n = v[i++];
    bones.push(n);
    for (let e = i + n * 4; i < e; i += 4) { bones.push(v[i]); weights.push(v[i + 1], v[i + 2], v[i + 3]); }
  }
  return { bones, vertices: Float32Array.from(weights), worldLength: vertexCount * 2 };
}

function curveOf(k) {
  const c = k.curve;
  if (c === "stepped") return "stepped";
  if (Array.isArray(c)) return c.map(Number);
  if (typeof c === "number") return [c, num(k.c2, 0), num(k.c3, 1), num(k.c4, 1)];
  return null;                                                    // linear
}

export class SkeletonData {
  constructor(json, atlas) {
    this.version = (json.skeleton || {}).spine || "";
    this.bones = (json.bones || []).map((b, i) => ({
      index: i, name: b.name, parent: null, parentName: b.parent, length: num(b.length, 0),
      x: num(b.x, 0), y: num(b.y, 0), rotation: num(b.rotation, 0), scaleX: num(b.scaleX, 1), scaleY: num(b.scaleY, 1),
      shearX: num(b.shearX, 0), shearY: num(b.shearY, 0), mode: MODES[b.transform || "normal"] ?? 0,
    }));
    const boneIx = Object.fromEntries(this.bones.map((b) => [b.name, b.index]));
    for (const b of this.bones) b.parent = b.parentName ? boneIx[b.parentName] : -1;
    this.boneIx = boneIx;
    this.slots = (json.slots || []).map((s, i) => ({
      index: i, name: s.name, bone: boneIx[s.bone], color: color(s.color), dark: s.dark ? color(s.dark, [0, 0, 0, 1]) : null,
      attachment: s.attachment ?? null, blend: { normal: 0, additive: 1, multiply: 2, screen: 3 }[s.blend || "normal"] ?? 0,
    }));
    const slotIx = Object.fromEntries(this.slots.map((s) => [s.name, s.index]));
    this.slotIx = slotIx;
    this.ik = (json.ik || []).map((c) => ({
      type: "ik", name: c.name, order: num(c.order, 0), bones: c.bones.map((n) => boneIx[n]), target: boneIx[c.target],
      mix: num(c.mix, 1), softness: num(c.softness, 0), bend: c.bendPositive === false ? -1 : 1,
      compress: !!c.compress, stretch: !!c.stretch, uniform: !!c.uniform,
    }));
    this.transform = (json.transform || []).map((c) => ({
      type: "transform", name: c.name, order: num(c.order, 0), bones: c.bones.map((n) => boneIx[n]), target: boneIx[c.target],
      local: !!c.local, relative: !!c.relative, offsetRotation: num(c.rotation, 0), offsetX: num(c.x, 0), offsetY: num(c.y, 0),
      offsetScaleX: num(c.scaleX, 0), offsetScaleY: num(c.scaleY, 0), offsetShearY: num(c.shearY, 0),
      rotateMix: num(c.rotateMix, 1), translateMix: num(c.translateMix, 1), scaleMix: num(c.scaleMix, 1), shearMix: num(c.shearMix, 1),
    }));
    this.path = (json.path || []).map((c) => ({
      type: "path", name: c.name, order: num(c.order, 0), bones: c.bones.map((n) => boneIx[n]), target: slotIx[c.target],
      positionMode: c.positionMode || "percent", spacingMode: c.spacingMode || "length", rotateMode: c.rotateMode || "tangent",
      offsetRotation: num(c.rotation, 0), position: num(c.position, 0), spacing: num(c.spacing, 0),
      rotateMix: num(c.rotateMix, 1), translateMix: num(c.translateMix, 1),
    }));
    // skins: 3.8 = [{name, attachments}], older = {name: attachments}
    let skins = json.skins || [];
    if (!Array.isArray(skins)) skins = Object.entries(skins).map(([name, attachments]) => ({ name, attachments }));
    this.missingRegions = new Set();
    this.skins = {};
    const linked = [];
    for (const s of skins) {
      const sk = {};
      for (const [slotName, atts] of Object.entries(s.attachments || {})) {
        const si = slotIx[slotName];
        if (si === undefined) continue;
        for (const [key, a] of Object.entries(atts)) {
          const att = this.attachment(a, key, atlas, linked, s.name, si);
          if (att) sk[si + ":" + key] = att;
        }
      }
      this.skins[s.name] = sk;
    }
    for (const l of linked) {                                     // linked meshes share the parent's geometry
      const parent = (this.skins[l.skin || "default"] || {})[l.slot + ":" + l.parent] || (this.skins.default || {})[l.slot + ":" + l.parent];
      if (!parent) continue;
      Object.assign(l.att, { bones: parent.bones, vertices: parent.vertices, worldLength: parent.worldLength,
        regionUVs: parent.regionUVs, triangles: parent.triangles, deformParent: l.deform ? parent : l.att });
      l.att.uvs = meshUVs(l.att.region, l.att.regionUVs);
    }
    this.animations = json.animations || {};
    this.events = json.events || {};
  }

  attachment(a, key, atlas, linked, skin, slot) {
    const type = a.type || "region", name = a.name || key, path = a.path || name;
    const region = type === "region" || type === "mesh" || type === "linkedmesh" ? atlas.regions[path] : null;
    if ((type === "region" || type === "mesh" || type === "linkedmesh") && !region) { this.missingRegions.add(path); return null; }
    const col = color(a.color);
    if (type === "region") {
      const att = { type, name, region, color: col, x: num(a.x, 0), y: num(a.y, 0), scaleX: num(a.scaleX, 1), scaleY: num(a.scaleY, 1),
        rotation: num(a.rotation, 0), width: num(a.width, region.ow), height: num(a.height, region.oh) };
      regionOffsets(att);
      return att;
    }
    if (type === "mesh" || type === "linkedmesh") {
      const att = { type: "mesh", name, region, color: col, deformParent: null };
      att.deformParent = att;
      if (type === "linkedmesh") { linked.push({ att, skin: a.skin, slot, parent: a.parent, deform: a.deform !== false }); return att; }
      const uvs = Float32Array.from(a.uvs);
      Object.assign(att, readVertices(a, uvs.length / 2));
      att.regionUVs = uvs;
      att.triangles = Uint16Array.from(a.triangles);
      att.uvs = meshUVs(region, uvs);
      return att;
    }
    if (type === "clipping") {
      return Object.assign({ type, name, end: this.slotIx[a.end], color: col, deformParent: null }, readVertices(a, a.vertexCount));
    }
    if (type === "path") {
      const att = Object.assign({ type, name, closed: !!a.closed, constantSpeed: a.constantSpeed !== false,
        lengths: (a.lengths || []).map(Number), color: col }, readVertices(a, a.vertexCount));
      att.deformParent = att;
      return att;
    }
    if (type === "boundingbox") return Object.assign({ type, name, deformParent: null }, readVertices(a, a.vertexCount));
    if (type === "point") return { type, name, x: num(a.x, 0), y: num(a.y, 0), rotation: num(a.rotation, 0) };
    return null;
  }
}

// region quad corners (BL, UL, UR, BR) in bone space, trimmed by the atlas offsets
function regionOffsets(att) {
  const r = att.region;
  const rsx = (att.width / r.ow) * att.scaleX, rsy = (att.height / r.oh) * att.scaleY;
  const lx = (-att.width / 2) * att.scaleX + r.ox * rsx, ly = (-att.height / 2) * att.scaleY + r.oy * rsy;
  const lx2 = lx + r.w * rsx, ly2 = ly + r.h * rsy;              // size is the unrotated, trimmed size
  const c = Math.cos(att.rotation * DEG), s = Math.sin(att.rotation * DEG);
  const pts = [[lx, ly], [lx, ly2], [lx2, ly2], [lx2, ly]];
  att.offset = new Float32Array(8);
  pts.forEach(([x, y], i) => { att.offset[i * 2] = x * c - y * s + att.x; att.offset[i * 2 + 1] = x * s + y * c + att.y; });
  // page UVs of the same corners (trimmed image: bottom-left, top-left, top-right, bottom-right; y down)
  att.uvs = Float32Array.from([...pageUV(r, 0, r.h), ...pageUV(r, 0, 0), ...pageUV(r, r.w, 0), ...pageUV(r, r.w, r.h)]);
}

// Page UV of a point of the trimmed image (tx, ty in pixels, y down). The packer turns a region's image by 0, 90,
// 180 or 270 degrees ("rotate: true" = 90): at 90 the image's x runs up the page and its y to the right; at 270 the
// image's x runs down and its y to the left; at 180 both are reversed. The packed rect is w x h (h x w turned).
function pageUV(r, tx, ty) {
  let px, py;
  switch (r.rotate) {
    case 90: px = ty; py = r.w - tx; break;
    case 180: px = r.w - tx; py = r.h - ty; break;
    case 270: px = r.h - ty; py = tx; break;
    default: px = tx; py = ty;
  }
  return [(r.x + px) / r.page.w, (r.y + py) / r.page.h];
}

// mesh UVs: the JSON's are 0..1 over the original (untrimmed) image; map them onto the page
// (the trimmed image sits in the original at offset ox from the left and oy from the bottom)
function meshUVs(r, ruv) {
  const out = new Float32Array(ruv.length), top = r.oh - r.oy - r.h;
  for (let i = 0; i < ruv.length; i += 2) {
    const [u, v] = pageUV(r, ruv[i] * r.ow - r.ox, ruv[i + 1] * r.oh - top);
    out[i] = u; out[i + 1] = v;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ skeleton
class Bone {
  constructor(data, skel) {
    this.data = data; this.skel = skel; this.parent = null; this.children = [];
    this.setup();
    this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.worldX = 0; this.worldY = 0;
  }
  setup() { const d = this.data; this.x = d.x; this.y = d.y; this.rotation = d.rotation; this.scaleX = d.scaleX; this.scaleY = d.scaleY; this.shearX = d.shearX; this.shearY = d.shearY; }
  update() { this.updateWith(this.x, this.y, this.rotation, this.scaleX, this.scaleY, this.shearX, this.shearY); }
  updateWith(x, y, rotation, scaleX, scaleY, shearX, shearY) {
    this.ax = x; this.ay = y; this.arotation = rotation; this.ascaleX = scaleX; this.ascaleY = scaleY;
    this.ashearX = shearX; this.ashearY = shearY; this.appliedValid = true;
    const p = this.parent, sx = this.skel.scaleX, sy = this.skel.scaleY;
    if (!p) {
      const ry = rotation + 90 + shearY;
      this.a = Math.cos((rotation + shearX) * DEG) * scaleX * sx; this.b = Math.cos(ry * DEG) * scaleY * sx;
      this.c = Math.sin((rotation + shearX) * DEG) * scaleX * sy; this.d = Math.sin(ry * DEG) * scaleY * sy;
      this.worldX = x * sx + this.skel.x; this.worldY = y * sy + this.skel.y;
      return;
    }
    let pa = p.a, pb = p.b, pc = p.c, pd = p.d;
    this.worldX = pa * x + pb * y + p.worldX; this.worldY = pc * x + pd * y + p.worldY;
    switch (this.data.mode) {
      case 0: {
        const ry = rotation + 90 + shearY;
        const la = Math.cos((rotation + shearX) * DEG) * scaleX, lb = Math.cos(ry * DEG) * scaleY;
        const lc = Math.sin((rotation + shearX) * DEG) * scaleX, ld = Math.sin(ry * DEG) * scaleY;
        this.a = pa * la + pb * lc; this.b = pa * lb + pb * ld; this.c = pc * la + pd * lc; this.d = pc * lb + pd * ld;
        return;
      }
      case 1: {
        const ry = rotation + 90 + shearY;
        this.a = Math.cos((rotation + shearX) * DEG) * scaleX; this.b = Math.cos(ry * DEG) * scaleY;
        this.c = Math.sin((rotation + shearX) * DEG) * scaleX; this.d = Math.sin(ry * DEG) * scaleY;
        break;
      }
      case 2: {
        let s = pa * pa + pc * pc, prx;
        if (s > 0.0001) {
          s = Math.abs(pa * pd - pb * pc) / s;
          pa /= sx; pc /= sy; pb = pc * s; pd = pa * s;
          prx = Math.atan2(pc, pa) * RAD;
        } else { pa = 0; pc = 0; prx = 90 - Math.atan2(pd, pb) * RAD; }
        const rx = (rotation + shearX - prx) * DEG, ry = (rotation + shearY - prx + 90) * DEG;
        const la = Math.cos(rx) * scaleX, lb = Math.cos(ry) * scaleY, lc = Math.sin(rx) * scaleX, ld = Math.sin(ry) * scaleY;
        this.a = pa * la - pb * lc; this.b = pa * lb - pb * ld; this.c = pc * la + pd * lc; this.d = pc * lb + pd * ld;
        break;
      }
      default: {
        const cos = Math.cos(rotation * DEG), sin = Math.sin(rotation * DEG);
        let za = (pa * cos + pb * sin) / sx, zc = (pc * cos + pd * sin) / sy;
        let s = Math.sqrt(za * za + zc * zc);
        if (s > 0.00001) s = 1 / s;
        za *= s; zc *= s;
        s = Math.sqrt(za * za + zc * zc);
        if (this.data.mode === 3 && (pa * pd - pb * pc < 0) !== ((sx < 0) !== (sy < 0))) s = -s;
        const r = Math.PI / 2 + Math.atan2(zc, za);
        const zb = Math.cos(r) * s, zd = Math.sin(r) * s;
        const la = Math.cos(shearX * DEG) * scaleX, lb = Math.cos((90 + shearY) * DEG) * scaleY;
        const lc = Math.sin(shearX * DEG) * scaleX, ld = Math.sin((90 + shearY) * DEG) * scaleY;
        this.a = za * la + zb * lc; this.b = za * lb + zb * ld; this.c = zc * la + zd * lc; this.d = zc * lb + zd * ld;
      }
    }
    this.a *= sx; this.b *= sx; this.c *= sy; this.d *= sy;
  }
  // local (applied) transform from the world transform, after a constraint changed the world transform
  updateApplied() {
    this.appliedValid = true;
    const p = this.parent;
    if (!p) {
      this.ax = this.worldX; this.ay = this.worldY;
      this.arotation = Math.atan2(this.c, this.a) * RAD;
      this.ascaleX = Math.hypot(this.a, this.c); this.ascaleY = Math.hypot(this.b, this.d);
      this.ashearX = 0; this.ashearY = Math.atan2(this.a * this.b + this.c * this.d, this.a * this.d - this.b * this.c) * RAD;
      return;
    }
    const pa = p.a, pb = p.b, pc = p.c, pd = p.d, pid = 1 / (pa * pd - pb * pc);
    const dx = this.worldX - p.worldX, dy = this.worldY - p.worldY;
    this.ax = dx * pd * pid - dy * pb * pid; this.ay = dy * pa * pid - dx * pc * pid;
    const ia = pid * pd, id = pid * pa, ib = pid * pb, ic = pid * pc;
    const ra = ia * this.a - ib * this.c, rb = ia * this.b - ib * this.d, rc = id * this.c - ic * this.a, rd = id * this.d - ic * this.b;
    this.ashearX = 0;
    this.ascaleX = Math.hypot(ra, rc);
    if (this.ascaleX > 0.0001) {
      const det = ra * rd - rb * rc;
      this.ascaleY = det / this.ascaleX;
      this.ashearY = Math.atan2(ra * rb + rc * rd, det) * RAD;
      this.arotation = Math.atan2(rc, ra) * RAD;
    } else {
      this.ascaleX = 0; this.ascaleY = Math.hypot(rb, rd); this.ashearY = 0;
      this.arotation = 90 - Math.atan2(rd, rb) * RAD;
    }
  }
  localToWorld(x, y) { return [x * this.a + y * this.b + this.worldX, x * this.c + y * this.d + this.worldY]; }
}

class Slot {
  constructor(data, bone) { this.data = data; this.bone = bone; this.deform = []; this.setup(null); }
  setup(skel) {
    this.color = this.data.color.slice();
    this.dark = this.data.dark ? this.data.dark.slice() : null;
    if (skel) this.setAttachment(this.data.attachment ? skel.getAttachment(this.data.index, this.data.attachment) : null);
  }
  setAttachment(a) { if (this.attachment !== a) { this.attachment = a; this.deform = []; } }
}

export class Skeleton {
  constructor(data) {
    this.data = data;
    this.x = 0; this.y = 0; this.scaleX = 1; this.scaleY = 1;
    this.bones = data.bones.map((b) => new Bone(b, this));
    for (const b of this.bones) if (b.data.parent >= 0) { b.parent = this.bones[b.data.parent]; b.parent.children.push(b); }
    this.slots = data.slots.map((s) => new Slot(s, this.bones[s.bone]));
    this.ik = data.ik.map((d) => ({ data: d, mix: d.mix, softness: d.softness, bend: d.bend, compress: d.compress, stretch: d.stretch }));
    this.transform = data.transform.map((d) => ({ data: d, rotateMix: d.rotateMix, translateMix: d.translateMix, scaleMix: d.scaleMix, shearMix: d.shearMix }));
    this.path = data.path.map((d) => ({ data: d, position: d.position, spacing: d.spacing, rotateMix: d.rotateMix, translateMix: d.translateMix }));
    this.skin = null;
    this.drawOrder = this.slots.slice();
    this.setupPose();
    this.buildCache();
  }
  getAttachment(slotIndex, name) {
    const k = slotIndex + ":" + name;
    return (this.skin && this.data.skins[this.skin] && this.data.skins[this.skin][k]) || (this.data.skins.default || {})[k] || null;
  }
  setupPose() {
    for (const b of this.bones) b.setup();
    for (const c of this.ik) { c.mix = c.data.mix; c.softness = c.data.softness; c.bend = c.data.bend; c.compress = c.data.compress; c.stretch = c.data.stretch; }
    for (const c of this.transform) Object.assign(c, { rotateMix: c.data.rotateMix, translateMix: c.data.translateMix, scaleMix: c.data.scaleMix, shearMix: c.data.shearMix });
    for (const c of this.path) Object.assign(c, { position: c.data.position, spacing: c.data.spacing, rotateMix: c.data.rotateMix, translateMix: c.data.translateMix });
    this.drawOrder = this.slots.slice();
    for (const s of this.slots) s.setup(this);
  }
  buildCache() {
    const cache = [], sorted = new Set();
    const sortBone = (b) => { if (sorted.has(b)) return; if (b.parent) sortBone(b.parent); sorted.add(b); cache.push(b); };
    const sortReset = (bones) => { for (const b of bones) { if (sorted.has(b)) sortReset(b.children); sorted.delete(b); } };
    const all = [...this.ik, ...this.transform, ...this.path].sort((p, q) => p.data.order - q.data.order);
    for (const c of all) {
      const bones = c.data.bones.map((i) => this.bones[i]);
      if (c.data.type === "ik") {
        sortBone(this.bones[c.data.target]);
        sortBone(bones[0]);
        cache.push(c);
        sortReset(bones[0].children);
        sorted.add(bones[bones.length - 1]);
      } else if (c.data.type === "transform") {
        sortBone(this.bones[c.data.target]);
        if (c.data.local) for (const b of bones) { if (b.parent) sortBone(b.parent); } else for (const b of bones) sortBone(b);
        cache.push(c);
        for (const b of bones) sortReset(b.children);
        for (const b of bones) sorted.add(b);
      } else {
        const slot = this.slots[c.data.target];
        // the path's own bones: the slot bone, or the bones of a weighted path attachment in any skin
        const atts = Object.entries(this.data.skins).flatMap(([, sk]) => Object.entries(sk)
          .filter(([k, a]) => k.startsWith(c.data.target + ":") && a.type === "path").map(([, a]) => a));
        for (const a of atts) {
          if (!a.bones) sortBone(slot.bone);
          else for (let i = 0; i < a.bones.length;) { let n = a.bones[i++]; while (n-- > 0) sortBone(this.bones[a.bones[i++]]); }
        }
        if (!atts.length) sortBone(slot.bone);
        for (const b of bones) sortBone(b);
        cache.push(c);
        for (const b of bones) sortReset(b.children);
        for (const b of bones) sorted.add(b);
      }
    }
    for (const b of this.bones) sortBone(b);
    this.cache = cache;
  }
  updateWorld() {
    for (const b of this.bones) { b.ax = b.x; b.ay = b.y; b.arotation = b.rotation; b.ascaleX = b.scaleX; b.ascaleY = b.scaleY; b.ashearX = b.shearX; b.ashearY = b.shearY; b.appliedValid = true; }
    for (const it of this.cache) {
      if (it instanceof Bone) it.update();
      else if (it.data.type === "ik") this.applyIk(it);
      else if (it.data.type === "transform") this.applyTransform(it);
      else this.applyPath(it);
    }
  }

  // ---------------------------------------------------------------- IK
  applyIk(c) {
    const target = this.bones[c.data.target], bones = c.data.bones.map((i) => this.bones[i]);
    if (c.mix === 0) { for (const b of bones) b.update(); return; }
    if (bones.length === 1) ik1(bones[0], target.worldX, target.worldY, c.compress, c.stretch, c.data.uniform, c.mix);
    else ik2(bones[0], bones[1], target.worldX, target.worldY, c.bend, c.stretch, c.softness, c.mix);
  }

  // ---------------------------------------------------------------- transform constraint
  applyTransform(c) {
    const d = c.data, target = this.bones[d.target], bones = d.bones.map((i) => this.bones[i]);
    const rm = c.rotateMix, tm = c.translateMix, sm = c.scaleMix, hm = c.shearMix;
    if (!d.local) {
      const ta = target.a, tb = target.b, tc = target.c, td = target.d;
      const refl = ta * td - tb * tc > 0 ? DEG : -DEG;
      const offR = d.offsetRotation * refl, offSY = d.offsetShearY * refl;
      for (const b of bones) {
        if (rm !== 0) {
          const a = b.a, bb = b.b, cc = b.c, dd = b.d;
          let r = d.relative ? Math.atan2(tc, ta) + offR : Math.atan2(tc, ta) - Math.atan2(cc, a) + offR;
          r = wrapRad(r) * rm;
          const cos = Math.cos(r), sin = Math.sin(r);
          b.a = cos * a - sin * cc; b.b = cos * bb - sin * dd; b.c = sin * a + cos * cc; b.d = sin * bb + cos * dd;
        }
        if (tm !== 0) {
          const [x, y] = target.localToWorld(d.offsetX, d.offsetY);
          if (d.relative) { b.worldX += x * tm; b.worldY += y * tm; }
          else { b.worldX += (x - b.worldX) * tm; b.worldY += (y - b.worldY) * tm; }
        }
        if (sm > 0) {
          if (d.relative) {
            let s = (Math.hypot(ta, tc) - 1 + d.offsetScaleX) * sm + 1; b.a *= s; b.c *= s;
            s = (Math.hypot(tb, td) - 1 + d.offsetScaleY) * sm + 1; b.b *= s; b.d *= s;
          } else {
            let s = Math.hypot(b.a, b.c);
            if (s > 0.00001) s = (s + (Math.hypot(ta, tc) - s + d.offsetScaleX) * sm) / s;
            b.a *= s; b.c *= s;
            s = Math.hypot(b.b, b.d);
            if (s > 0.00001) s = (s + (Math.hypot(tb, td) - s + d.offsetScaleY) * sm) / s;
            b.b *= s; b.d *= s;
          }
        }
        if (hm > 0) {
          const bb = b.b, dd = b.d, by = Math.atan2(dd, bb);
          let r = d.relative ? Math.atan2(td, tb) - Math.atan2(tc, ta) : Math.atan2(td, tb) - Math.atan2(tc, ta) - (by - Math.atan2(b.c, b.a));
          r = wrapRad(r);
          r = by + (r + offSY) * hm;
          const s = Math.hypot(bb, dd);
          b.b = Math.cos(r) * s; b.d = Math.sin(r) * s;
        }
        b.appliedValid = false;
      }
      return;
    }
    if (!target.appliedValid) target.updateApplied();
    for (const b of bones) {
      if (!b.appliedValid) b.updateApplied();
      let rotation = b.arotation, x = b.ax, y = b.ay, scaleX = b.ascaleX, scaleY = b.ascaleY, shearY = b.ashearY;
      if (d.relative) {
        if (rm !== 0) rotation += (target.arotation + d.offsetRotation) * rm;
        if (tm !== 0) { x += (target.ax + d.offsetX) * tm; y += (target.ay + d.offsetY) * tm; }
        if (sm !== 0) { scaleX *= (target.ascaleX - 1 + d.offsetScaleX) * sm + 1; scaleY *= (target.ascaleY - 1 + d.offsetScaleY) * sm + 1; }
        if (hm !== 0) shearY += (target.ashearY + d.offsetShearY) * hm;
      } else {
        if (rm !== 0) rotation += wrapDeg(target.arotation - rotation + d.offsetRotation) * rm;
        if (tm !== 0) { x += (target.ax - x + d.offsetX) * tm; y += (target.ay - y + d.offsetY) * tm; }
        if (sm !== 0) {
          if (scaleX > 0.00001) scaleX += (target.ascaleX - scaleX + d.offsetScaleX) * sm;
          if (scaleY > 0.00001) scaleY += (target.ascaleY - scaleY + d.offsetScaleY) * sm;
        }
        if (hm !== 0) shearY += wrapDeg(target.ashearY - shearY + d.offsetShearY) * hm;
      }
      b.updateWith(x, y, rotation, scaleX, scaleY, b.ashearX, shearY);
    }
  }

  // ---------------------------------------------------------------- path constraint
  applyPath(c) {
    const d = c.data, slot = this.slots[d.target], att = slot.attachment;
    if (!att || att.type !== "path") return;
    const rm = c.rotateMix, tm = c.translateMix;
    if (rm === 0 && tm === 0) return;
    const bones = d.bones.map((i) => this.bones[i]);
    const percentSpacing = d.spacingMode === "percent", tangents = d.rotateMode === "tangent", scale = d.rotateMode === "chainScale";
    const n = bones.length, spacesCount = tangents ? n : n + 1;
    const spaces = new Float32Array(spacesCount), lengths = scale ? new Float32Array(n) : null;
    if (scale || !percentSpacing) {
      const lengthSpacing = d.spacingMode === "length";
      for (let i = 0; i < spacesCount - 1;) {
        const b = bones[i], setup = b.data.length;
        if (setup < 0.00001) { if (scale) lengths[i] = 0; spaces[++i] = 0; }
        else if (percentSpacing) {
          if (scale) lengths[i] = Math.hypot(setup * b.a, setup * b.c);
          spaces[++i] = c.spacing;
        } else {
          const len = Math.hypot(setup * b.a, setup * b.c);
          if (scale) lengths[i] = len;
          spaces[++i] = ((lengthSpacing ? setup + c.spacing : c.spacing) * len) / setup;
        }
      }
    } else for (let i = 1; i < spacesCount; i++) spaces[i] = c.spacing;
    const pos = pathPositions(this, slot, att, c.position, spaces, spacesCount, tangents, d.positionMode === "percent", percentSpacing);
    let bx = pos[0], by = pos[1], offR = d.offsetRotation, tip;
    if (offR === 0) tip = d.rotateMode === "chain";
    else { tip = false; const p = slot.bone; offR *= p.a * p.d - p.b * p.c > 0 ? DEG : -DEG; }
    for (let i = 0, p = 3; i < n; i++, p += 3) {
      const b = bones[i];
      b.worldX += (bx - b.worldX) * tm; b.worldY += (by - b.worldY) * tm;
      const x = pos[p], y = pos[p + 1], dx = x - bx, dy = y - by;
      if (scale && lengths[i] !== 0) { const s = (Math.hypot(dx, dy) / lengths[i] - 1) * rm + 1; b.a *= s; b.c *= s; }
      bx = x; by = y;
      if (rm > 0) {
        const a = b.a, bb = b.b, cc = b.c, dd = b.d;
        let r = tangents ? pos[p - 1] : spaces[i + 1] === 0 ? pos[p + 2] : Math.atan2(dy, dx);
        r -= Math.atan2(cc, a);
        if (tip) {
          const cos = Math.cos(r), sin = Math.sin(r), len = b.data.length;
          bx += (len * (cos * a - sin * cc) - dx) * rm; by += (len * (sin * a + cos * cc) - dy) * rm;
        } else r += offR;
        r = wrapRad(r) * rm;
        const cos = Math.cos(r), sin = Math.sin(r);
        b.a = cos * a - sin * cc; b.b = cos * bb - sin * dd; b.c = sin * a + cos * cc; b.d = sin * bb + cos * dd;
      }
      b.appliedValid = false;
    }
  }
}

function ik1(bone, tx, ty, compress, stretch, uniform, alpha) {
  if (!bone.appliedValid) bone.updateApplied();
  const p = bone.parent;
  let pa = p.a, pb = p.b, pc = p.c, pd = p.d, rot = -bone.ashearX - bone.arotation, x, y;
  const sk = bone.skel;
  switch (bone.data.mode) {
    case 1: x = tx - bone.worldX; y = ty - bone.worldY; break;
    case 2: {
      const s = Math.abs(pa * pd - pb * pc) / (pa * pa + pc * pc), sa = pa / sk.scaleX, sc = pc / sk.scaleY;
      pb = -sc * s * sk.scaleX; pd = sa * s * sk.scaleY; rot += Math.atan2(sc, sa) * RAD;
    }
    // falls through
    default: {
      const xx = tx - p.worldX, yy = ty - p.worldY, det = pa * pd - pb * pc;
      x = (xx * pd - yy * pb) / det - bone.ax; y = (yy * pa - xx * pc) / det - bone.ay;
    }
  }
  rot += Math.atan2(y, x) * RAD;
  if (bone.ascaleX < 0) rot += 180;
  rot = wrapDeg(rot);
  let sx = bone.ascaleX, sy = bone.ascaleY;
  if (compress || stretch) {
    if (bone.data.mode === 3 || bone.data.mode === 4) { x = tx - bone.worldX; y = ty - bone.worldY; }
    const b = bone.data.length * sx, dd = Math.hypot(x, y);
    if (((compress && dd < b) || (stretch && dd > b)) && b > 0.0001) { const s = (dd / b - 1) * alpha + 1; sx *= s; if (uniform) sy *= s; }
  }
  bone.updateWith(bone.ax, bone.ay, bone.arotation + rot * alpha, sx, sy, bone.ashearX, bone.ashearY);
}

function ik2(parent, child, tx, ty, bend, stretch, softness, alpha) {
  if (alpha === 0) { child.update(); return; }
  if (!parent.appliedValid) parent.updateApplied();
  if (!child.appliedValid) child.updateApplied();
  const px = parent.ax, py = parent.ay;
  let psx = parent.ascaleX, sx = psx, psy = parent.ascaleY, csx = child.ascaleX, os1, os2, s2;
  if (psx < 0) { psx = -psx; os1 = 180; s2 = -1; } else { os1 = 0; s2 = 1; }
  if (psy < 0) { psy = -psy; s2 = -s2; }
  if (csx < 0) { csx = -csx; os2 = 180; } else os2 = 0;
  const cx = child.ax;
  let cy, cwx, cwy, a = parent.a, b = parent.b, c = parent.c, d = parent.d;
  const u = Math.abs(psx - psy) <= 0.0001;
  if (!u) { cy = 0; cwx = a * cx + parent.worldX; cwy = c * cx + parent.worldY; }
  else { cy = child.ay; cwx = a * cx + b * cy + parent.worldX; cwy = c * cx + d * cy + parent.worldY; }
  const pp = parent.parent;
  a = pp.a; b = pp.b; c = pp.c; d = pp.d;
  const id = 1 / (a * d - b * c);
  let x = cwx - pp.worldX, y = cwy - pp.worldY;
  const dx = (x * d - y * b) * id - px, dy = (y * a - x * c) * id - py;
  const l1 = Math.hypot(dx, dy);
  let l2 = child.data.length * csx, a1, a2;
  if (l1 < 0.0001) {
    ik1(parent, tx, ty, false, stretch, false, alpha);
    child.updateWith(cx, cy, 0, child.ascaleX, child.ascaleY, child.ashearX, child.ashearY);
    return;
  }
  x = tx - pp.worldX; y = ty - pp.worldY;
  let tX = (x * d - y * b) * id - px, tY = (y * a - x * c) * id - py, dd = tX * tX + tY * tY;
  if (softness !== 0) {
    softness *= (psx * (csx + 1)) / 2;
    const td = Math.sqrt(dd), sd = td - l1 - l2 * psx + softness;
    if (sd > 0) {
      let p = Math.min(1, sd / (softness * 2)) - 1;
      p = (sd - softness * (1 - p * p)) / td;
      tX -= p * tX; tY -= p * tY; dd = tX * tX + tY * tY;
    }
  }
  outer: if (u) {
    l2 *= psx;
    let cos = (dd - l1 * l1 - l2 * l2) / (2 * l1 * l2);
    if (cos < -1) cos = -1;
    else if (cos > 1) { cos = 1; if (stretch) sx *= (Math.sqrt(dd) / (l1 + l2) - 1) * alpha + 1; }
    a2 = Math.acos(cos) * bend;
    a = l1 + l2 * cos; b = l2 * Math.sin(a2);
    a1 = Math.atan2(tY * a - tX * b, tX * a + tY * b);
  } else {
    a = psx * l2; b = psy * l2;
    const aa = a * a, bb = b * b, ta = Math.atan2(tY, tX);
    c = bb * l1 * l1 + aa * dd - aa * bb;
    const c1 = -2 * bb * l1, c2 = bb - aa;
    d = c1 * c1 - 4 * c2 * c;
    if (d >= 0) {
      let q = Math.sqrt(d);
      if (c1 < 0) q = -q;
      q = -(c1 + q) / 2;
      const r0 = q / c2, r1 = c / q, r = Math.abs(r0) < Math.abs(r1) ? r0 : r1;
      if (r * r <= dd) {
        y = Math.sqrt(dd - r * r) * bend;
        a1 = ta - Math.atan2(y, r);
        a2 = Math.atan2(y / psy, (r - l1) / psx);
        break outer;
      }
    }
    let minAngle = Math.PI, minX = l1 - a, minDist = minX * minX, minY = 0;
    let maxAngle = 0, maxX = l1 + a, maxDist = maxX * maxX, maxY = 0;
    c = (-a * l1) / (aa - bb);
    if (c >= -1 && c <= 1) {
      c = Math.acos(c);
      x = a * Math.cos(c) + l1; y = b * Math.sin(c); d = x * x + y * y;
      if (d < minDist) { minAngle = c; minDist = d; minX = x; minY = y; }
      if (d > maxDist) { maxAngle = c; maxDist = d; maxX = x; maxY = y; }
    }
    if (dd <= (minDist + maxDist) / 2) { a1 = ta - Math.atan2(minY * bend, minX); a2 = minAngle * bend; }
    else { a1 = ta - Math.atan2(maxY * bend, maxX); a2 = maxAngle * bend; }
  }
  const os = Math.atan2(cy, cx) * s2;
  let rotation = parent.arotation;
  a1 = wrapDeg((a1 - os) * RAD + os1 - rotation);
  parent.updateWith(px, py, rotation + a1 * alpha, sx, parent.ascaleY, 0, 0);
  rotation = child.arotation;
  a2 = wrapDeg(((a2 + os) * RAD - child.ashearX) * s2 + os2 - rotation);
  child.updateWith(cx, cy, rotation + a2 * alpha, child.ascaleX, child.ascaleY, child.ashearX, child.ashearY);
}

// world positions of a vertex attachment (region-less): start/count in floats of the world vertex list
export function computeWorldVertices(skel, slot, att, start, count, out, offset, stride) {
  const deformSrc = slot.deform.length && slot.deformFor === att.deformParent ? slot.deform : null;
  const v = att.vertices;
  const end = offset + (count >> 1) * stride;
  if (!att.bones) {
    const vs = deformSrc || v, bone = slot.bone, x = bone.worldX, y = bone.worldY, a = bone.a, b = bone.b, c = bone.c, d = bone.d;
    for (let i = start, w = offset; w < end; i += 2, w += stride) {
      const vx = vs[i], vy = vs[i + 1];
      out[w] = vx * a + vy * b + x; out[w + 1] = vx * c + vy * d + y;
    }
    return;
  }
  const bones = att.bones;
  let vi = 0, skip = 0;
  for (let i = 0; i < start; i += 2) { const n = bones[vi]; vi += n + 1; skip += n; }
  const B = skel.bones;
  if (!deformSrc) {
    for (let w = offset, b = skip * 3; w < end; w += stride) {
      let wx = 0, wy = 0, n = bones[vi++];
      n += vi;
      for (; vi < n; vi++, b += 3) {
        const bone = B[bones[vi]], vx = v[b], vy = v[b + 1], wt = v[b + 2];
        wx += (vx * bone.a + vy * bone.b + bone.worldX) * wt; wy += (vx * bone.c + vy * bone.d + bone.worldY) * wt;
      }
      out[w] = wx; out[w + 1] = wy;
    }
  } else {
    for (let w = offset, b = skip * 3, f = skip << 1; w < end; w += stride) {
      let wx = 0, wy = 0, n = bones[vi++];
      n += vi;
      for (; vi < n; vi++, b += 3, f += 2) {
        const bone = B[bones[vi]], vx = v[b] + deformSrc[f], vy = v[b + 1] + deformSrc[f + 1], wt = v[b + 2];
        wx += (vx * bone.a + vy * bone.b + bone.worldX) * wt; wy += (vx * bone.c + vy * bone.d + bone.worldY) * wt;
      }
      out[w] = wx; out[w + 1] = wy;
    }
  }
}

function pathPositions(skel, slot, path, position, spaces, spacesCount, tangents, percentPosition, percentSpacing) {
  const out = new Float32Array(spacesCount * 3 + 2), closed = path.closed;
  let verticesLength = path.worldLength, curveCount = verticesLength / 6, prevCurve = -1, world;
  const before = (p, t, i, o) => { const x1 = t[i], y1 = t[i + 1], r = Math.atan2(t[i + 3] - y1, t[i + 2] - x1); out[o] = x1 + p * Math.cos(r); out[o + 1] = y1 + p * Math.sin(r); out[o + 2] = r; };
  const after = (p, t, i, o) => { const x1 = t[i + 2], y1 = t[i + 3], r = Math.atan2(y1 - t[i + 1], x1 - t[i]); out[o] = x1 + p * Math.cos(r); out[o + 1] = y1 + p * Math.sin(r); out[o + 2] = r; };
  const curvePos = (p, x1, y1, cx1, cy1, cx2, cy2, x2, y2, o, tan) => {
    if (p === 0 || Number.isNaN(p)) { out[o] = x1; out[o + 1] = y1; out[o + 2] = Math.atan2(cy1 - y1, cx1 - x1); return; }
    const tt = p * p, ttt = tt * p, u = 1 - p, uu = u * u, uuu = uu * u, ut = u * p, ut3 = ut * 3, uut3 = u * ut3, utt3 = ut3 * p;
    const x = x1 * uuu + cx1 * uut3 + cx2 * utt3 + x2 * ttt, y = y1 * uuu + cy1 * uut3 + cy2 * utt3 + y2 * ttt;
    out[o] = x; out[o + 1] = y;
    if (tan) out[o + 2] = p < 0.001 ? Math.atan2(cy1 - y1, cx1 - x1) : Math.atan2(y - (y1 * uu + cy1 * ut * 2 + cy2 * tt), x - (x1 * uu + cx1 * ut * 2 + cx2 * tt));
  };
  if (!path.constantSpeed) {
    const lengths = path.lengths;
    curveCount -= closed ? 1 : 2;
    const pathLength = lengths[curveCount];
    if (percentPosition) position *= pathLength;
    if (percentSpacing) for (let i = 1; i < spacesCount; i++) spaces[i] *= pathLength;
    world = new Float32Array(8);
    for (let i = 0, o = 0, curve = 0; i < spacesCount; i++, o += 3) {
      const space = spaces[i];
      position += space;
      let p = position;
      if (closed) { p %= pathLength; if (p < 0) p += pathLength; curve = 0; }
      else if (p < 0) { if (prevCurve !== -2) { prevCurve = -2; computeWorldVertices(skel, slot, path, 2, 4, world, 0, 2); } before(p, world, 0, o); continue; }
      else if (p > pathLength) { if (prevCurve !== -3) { prevCurve = -3; computeWorldVertices(skel, slot, path, verticesLength - 6, 4, world, 0, 2); } after(p - pathLength, world, 0, o); continue; }
      for (;; curve++) {
        const length = lengths[curve];
        if (p > length) continue;
        if (curve === 0) p /= length; else { const prev = lengths[curve - 1]; p = (p - prev) / (length - prev); }
        break;
      }
      if (curve !== prevCurve) {
        prevCurve = curve;
        if (closed && curve === curveCount) {
          computeWorldVertices(skel, slot, path, verticesLength - 4, 4, world, 0, 2);
          computeWorldVertices(skel, slot, path, 0, 4, world, 4, 2);
        } else computeWorldVertices(skel, slot, path, curve * 6 + 2, 8, world, 0, 2);
      }
      curvePos(p, world[0], world[1], world[2], world[3], world[4], world[5], world[6], world[7], o, tangents || (i > 0 && space === 0));
    }
    return out;
  }
  if (closed) {
    verticesLength += 2;
    world = new Float32Array(verticesLength);
    computeWorldVertices(skel, slot, path, 2, verticesLength - 4, world, 0, 2);
    computeWorldVertices(skel, slot, path, 0, 2, world, verticesLength - 4, 2);
    world[verticesLength - 2] = world[0]; world[verticesLength - 1] = world[1];
  } else {
    curveCount--;
    verticesLength -= 4;
    world = new Float32Array(verticesLength);
    computeWorldVertices(skel, slot, path, 2, verticesLength, world, 0, 2);
  }
  const curves = new Float32Array(curveCount);
  let pathLength = 0, x1 = world[0], y1 = world[1], cx1, cy1, cx2, cy2, x2, y2;
  for (let i = 0, w = 2; i < curveCount; i++, w += 6) {
    cx1 = world[w]; cy1 = world[w + 1]; cx2 = world[w + 2]; cy2 = world[w + 3]; x2 = world[w + 4]; y2 = world[w + 5];
    const tmpx = (x1 - cx1 * 2 + cx2) * 0.1875, tmpy = (y1 - cy1 * 2 + cy2) * 0.1875;
    const dddfx = ((cx1 - cx2) * 3 - x1 + x2) * 0.09375, dddfy = ((cy1 - cy2) * 3 - y1 + y2) * 0.09375;
    let ddfx = tmpx * 2 + dddfx, ddfy = tmpy * 2 + dddfy;
    let dfx = (cx1 - x1) * 0.75 + tmpx + dddfx * 0.16666667, dfy = (cy1 - y1) * 0.75 + tmpy + dddfy * 0.16666667;
    pathLength += Math.hypot(dfx, dfy);
    dfx += ddfx; dfy += ddfy; ddfx += dddfx; ddfy += dddfy;
    pathLength += Math.hypot(dfx, dfy);
    dfx += ddfx; dfy += ddfy;
    pathLength += Math.hypot(dfx, dfy);
    dfx += ddfx + dddfx; dfy += ddfy + dddfy;
    pathLength += Math.hypot(dfx, dfy);
    curves[i] = pathLength;
    x1 = x2; y1 = y2;
  }
  if (percentPosition) position *= pathLength;
  else position *= pathLength / path.lengths[curveCount - 1];
  if (percentSpacing) for (let i = 1; i < spacesCount; i++) spaces[i] *= pathLength;
  const segments = new Float32Array(10);
  let curveLength = 0;
  for (let i = 0, o = 0, curve = 0, segment = 0; i < spacesCount; i++, o += 3) {
    const space = spaces[i];
    position += space;
    let p = position;
    if (closed) { p %= pathLength; if (p < 0) p += pathLength; curve = 0; }
    else if (p < 0) { before(p, world, 0, o); continue; }
    else if (p > pathLength) { after(p - pathLength, world, verticesLength - 4, o); continue; }
    for (;; curve++) {
      const length = curves[curve];
      if (p > length) continue;
      if (curve === 0) p /= length; else { const prev = curves[curve - 1]; p = (p - prev) / (length - prev); }
      break;
    }
    if (curve !== prevCurve) {
      prevCurve = curve;
      let ii = curve * 6;
      x1 = world[ii]; y1 = world[ii + 1]; cx1 = world[ii + 2]; cy1 = world[ii + 3]; cx2 = world[ii + 4]; cy2 = world[ii + 5]; x2 = world[ii + 6]; y2 = world[ii + 7];
      const tmpx = (x1 - cx1 * 2 + cx2) * 0.03, tmpy = (y1 - cy1 * 2 + cy2) * 0.03;
      const dddfx = ((cx1 - cx2) * 3 - x1 + x2) * 0.006, dddfy = ((cy1 - cy2) * 3 - y1 + y2) * 0.006;
      let ddfx = tmpx * 2 + dddfx, ddfy = tmpy * 2 + dddfy;
      let dfx = (cx1 - x1) * 0.3 + tmpx + dddfx * 0.16666667, dfy = (cy1 - y1) * 0.3 + tmpy + dddfy * 0.16666667;
      curveLength = Math.hypot(dfx, dfy);
      segments[0] = curveLength;
      for (ii = 1; ii < 8; ii++) {
        dfx += ddfx; dfy += ddfy; ddfx += dddfx; ddfy += dddfy;
        curveLength += Math.hypot(dfx, dfy); segments[ii] = curveLength;
      }
      dfx += ddfx; dfy += ddfy;
      curveLength += Math.hypot(dfx, dfy); segments[8] = curveLength;
      dfx += ddfx + dddfx; dfy += ddfy + dddfy;
      curveLength += Math.hypot(dfx, dfy); segments[9] = curveLength;
      segment = 0;
    }
    p *= curveLength;
    for (;; segment++) {
      const length = segments[segment];
      if (p > length) continue;
      if (segment === 0) p /= length; else { const prev = segments[segment - 1]; p = segment + (p - prev) / (length - prev); }
      break;
    }
    curvePos(p * 0.1, x1, y1, cx1, cy1, cx2, cy2, x2, y2, o, tangents || (i > 0 && space === 0));
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ animation
// A key's curve shapes the step from that key to the next: linear, stepped, or a cubic bezier through (0,0),
// (cx1,cy1), (cx2,cy2), (1,1) where x is time and y the value fraction.
function ease(curve, x) {
  if (!curve) return x;
  if (curve === "stepped") return 0;
  const [cx1, cy1, cx2, cy2] = curve;
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 24; i++) {
    const u = 1 - t, bx = 3 * u * u * t * cx1 + 3 * u * t * t * cx2 + t * t * t;
    if (Math.abs(bx - x) < 1e-6) break;
    if (bx < x) lo = t; else hi = t;
    t = (lo + hi) / 2;
  }
  const u = 1 - t;
  return 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t;
}

// the key pair around time t: [index of the key before, fraction] or [last, 0] / [-1] before the first key
function seek(keys, t) {
  if (!keys.length || t < num(keys[0].time, 0)) return [-1, 0];
  const last = keys.length - 1;
  if (t >= num(keys[last].time, 0)) return [last, 0];
  let i = 0;
  while (i < last && num(keys[i + 1].time, 0) <= t) i++;
  const t0 = num(keys[i].time, 0), t1 = num(keys[i + 1].time, 0);
  return [i, ease(curveOf(keys[i]), (t - t0) / (t1 - t0))];
}

function lerpKeys(keys, t, fields, defs) {
  const [i, f] = seek(keys, t);
  if (i < 0) return null;
  const k0 = keys[i], k1 = keys[i + 1];
  return fields.map((n, j) => { const a = num(k0[n], defs[j]); return k1 && f ? a + (num(k1[n], defs[j]) - a) * f : a; });
}

export class Animation {
  constructor(name, json, data) {
    this.name = name; this.json = json; this.data = data;
    let d = 0;
    const scan = (v) => { if (Array.isArray(v)) for (const k of v) d = Math.max(d, num(k && k.time, 0)); else if (v && typeof v === "object") for (const x of Object.values(v)) scan(x); };
    scan(json);
    this.duration = d;
  }
  // set the pose at time t; alpha < 1 blends from the current pose toward this one (a cross-fade)
  apply(skel, t, alpha) {
    const j = this.json, D = this.data;
    const mixV = (cur, v) => cur + (v - cur) * alpha;
    for (const [bn, tl] of Object.entries(j.bones || {})) {
      const bi = D.boneIx[bn];
      if (bi === undefined) continue;
      const b = skel.bones[bi], s = b.data;
      if (tl.rotate) {
        const [i, f] = seek(tl.rotate, t);
        if (i >= 0) {
          const k0 = tl.rotate[i], k1 = tl.rotate[i + 1];
          let r = num(k0.angle, 0);
          if (k1 && f) r += wrapDeg(num(k1.angle, 0) - r) * f;
          const target = s.rotation + r;
          b.rotation += wrapDeg(target - b.rotation) * alpha;
        }
      }
      if (tl.translate) { const v = lerpKeys(tl.translate, t, ["x", "y"], [0, 0]); if (v) { b.x = mixV(b.x, s.x + v[0]); b.y = mixV(b.y, s.y + v[1]); } }
      if (tl.scale) { const v = lerpKeys(tl.scale, t, ["x", "y"], [1, 1]); if (v) { b.scaleX = mixV(b.scaleX, s.scaleX * v[0]); b.scaleY = mixV(b.scaleY, s.scaleY * v[1]); } }
      if (tl.shear) { const v = lerpKeys(tl.shear, t, ["x", "y"], [0, 0]); if (v) { b.shearX = mixV(b.shearX, s.shearX + v[0]); b.shearY = mixV(b.shearY, s.shearY + v[1]); } }
    }
    for (const [sn, tl] of Object.entries(j.slots || {})) {
      const si = D.slotIx[sn];
      if (si === undefined) continue;
      const slot = skel.slots[si];
      if (tl.attachment && alpha >= 0.5) {
        const [i] = seek(tl.attachment, t);
        if (i >= 0) { const n = tl.attachment[i].name; slot.setAttachment(n ? skel.getAttachment(si, n) : null); }
      }
      if (tl.color) {
        const [i, f] = seek(tl.color, t);
        if (i >= 0) {
          const c0 = color(tl.color[i].color), c1 = tl.color[i + 1] ? color(tl.color[i + 1].color) : c0;
          for (let k = 0; k < 4; k++) slot.color[k] = mixV(slot.color[k], c0[k] + (c1[k] - c0[k]) * f);
        }
      }
      if (tl.twoColor) {
        const [i, f] = seek(tl.twoColor, t);
        if (i >= 0) {
          const k0 = tl.twoColor[i], k1 = tl.twoColor[i + 1] || k0;
          const l0 = color(k0.light), l1 = color(k1.light), d0 = color(k0.dark, [0, 0, 0, 1]), d1 = color(k1.dark, [0, 0, 0, 1]);
          for (let k = 0; k < 4; k++) slot.color[k] = mixV(slot.color[k], l0[k] + (l1[k] - l0[k]) * f);
          if (slot.dark) for (let k = 0; k < 3; k++) slot.dark[k] = mixV(slot.dark[k], d0[k] + (d1[k] - d0[k]) * f);
        }
      }
    }
    for (const [cn, keys] of Object.entries(j.ik || {})) {
      const c = skel.ik.find((x) => x.data.name === cn);
      if (!c) continue;
      const [i, f] = seek(keys, t);
      if (i < 0) continue;
      const k0 = keys[i], k1 = keys[i + 1];
      const m0 = num(k0.mix, 1), s0 = num(k0.softness, 0);
      const mix = k1 && f ? m0 + (num(k1.mix, 1) - m0) * f : m0, soft = k1 && f ? s0 + (num(k1.softness, 0) - s0) * f : s0;
      c.mix = mixV(c.mix, mix); c.softness = mixV(c.softness, soft);
      if (alpha >= 0.5) { c.bend = k0.bendPositive === false ? -1 : 1; c.compress = !!k0.compress; c.stretch = !!k0.stretch; }
    }
    for (const [cn, keys] of Object.entries(j.transform || {})) {
      const c = skel.transform.find((x) => x.data.name === cn);
      if (!c) continue;
      const v = lerpKeys(keys, t, ["rotateMix", "translateMix", "scaleMix", "shearMix"], [1, 1, 1, 1]);
      if (!v) continue;
      c.rotateMix = mixV(c.rotateMix, v[0]); c.translateMix = mixV(c.translateMix, v[1]); c.scaleMix = mixV(c.scaleMix, v[2]); c.shearMix = mixV(c.shearMix, v[3]);
    }
    for (const [cn, tl] of Object.entries(j.path || {})) {
      const c = skel.path.find((x) => x.data.name === cn);
      if (!c) continue;
      if (tl.position) { const v = lerpKeys(tl.position, t, ["position"], [0]); if (v) c.position = mixV(c.position, v[0]); }
      if (tl.spacing) { const v = lerpKeys(tl.spacing, t, ["spacing"], [0]); if (v) c.spacing = mixV(c.spacing, v[0]); }
      if (tl.mix) { const v = lerpKeys(tl.mix, t, ["rotateMix", "translateMix"], [1, 1]); if (v) { c.rotateMix = mixV(c.rotateMix, v[0]); c.translateMix = mixV(c.translateMix, v[1]); } }
    }
    const deform = j.deform || j.ffd || {};
    for (const [skinName, slotsMap] of Object.entries(deform)) {
      if (skinName !== "default" && skinName !== skel.skin) continue;
      for (const [sn, atts] of Object.entries(slotsMap)) {
        const si = D.slotIx[sn];
        if (si === undefined) continue;
        const slot = skel.slots[si];
        for (const [an, keys] of Object.entries(atts)) {
          const att = (D.skins[skinName] || {})[si + ":" + an];
          if (!att || !slot.attachment || slot.attachment.deformParent !== att) continue;
          const [i, f] = seek(keys, t);
          if (i < 0) continue;
          const n = att.bones ? (att.vertices.length / 3) * 2 : att.vertices.length;
          const frame = (k) => {
            const out = new Float32Array(n), v = k.vertices || [], off = num(k.offset, 0);
            for (let q = 0; q < v.length; q++) out[off + q] = v[q];
            if (!att.bones) for (let q = 0; q < n; q++) out[q] += att.vertices[q];
            return out;
          };
          const v0 = frame(keys[i]), v1 = keys[i + 1] && f ? frame(keys[i + 1]) : null;
          const base = slot.deformFor === att && slot.deform.length === n ? slot.deform
            : att.bones ? new Float32Array(n) : Float32Array.from(att.vertices);
          const out = new Float32Array(n);
          for (let q = 0; q < n; q++) { const v = v1 ? v0[q] + (v1[q] - v0[q]) * f : v0[q]; out[q] = base[q] + (v - base[q]) * alpha; }
          slot.deform = out; slot.deformFor = att;
        }
      }
    }
    if (j.drawOrder && alpha >= 0.5) {
      const [i] = seek(j.drawOrder, t);
      if (i >= 0) {
        const offs = j.drawOrder[i].offsets;
        if (!offs) skel.drawOrder = skel.slots.slice();
        else {
          const n = skel.slots.length, order = new Array(n).fill(-1), unchanged = [];
          let orig = 0;
          for (const o of offs) {
            const si = D.slotIx[o.slot];
            while (orig !== si) unchanged.push(orig++);
            order[orig + o.offset] = orig++;
          }
          while (orig < n) unchanged.push(orig++);
          for (let q = n - 1; q >= 0; q--) if (order[q] === -1) order[q] = unchanged.pop();
          skel.drawOrder = order.map((q) => skel.slots[q]);
        }
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ rendering
const VS = `#version 300 es
in vec2 aPos; in vec2 aUV;
uniform mat3 uM;
out vec2 vUV;
void main() { vUV = aUV; vec3 p = uM * vec3(aPos, 1.0); gl_Position = vec4(p.xy, 0.0, 1.0); }`;
// straight-alpha pages (the game's spine materials set _StraightAlphaInput); output premultiplied for the canvas
const FS = `#version 300 es
precision mediump float;
in vec2 vUV; uniform sampler2D uTex; uniform vec4 uLight; uniform vec4 uDark; uniform int uTwo; uniform int uPma;
out vec4 o;
void main() {
  vec4 t = texture(uTex, vUV);
  if (uPma == 0) t.rgb *= t.a;
  if (uTwo == 1) { o.a = t.a * uLight.a; o.rgb = ((t.a - 1.0) * uDark.a + 1.0 - t.rgb) * uDark.rgb + t.rgb * uLight.rgb; o.rgb *= uLight.a; }
  else o = t * vec4(uLight.rgb * uLight.a, uLight.a);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

export class Renderer {
  constructor(gl) {
    this.gl = gl;
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.prog = p;
    this.loc = { pos: gl.getAttribLocation(p, "aPos"), uv: gl.getAttribLocation(p, "aUV"), m: gl.getUniformLocation(p, "uM"),
      tex: gl.getUniformLocation(p, "uTex"), light: gl.getUniformLocation(p, "uLight"), dark: gl.getUniformLocation(p, "uDark"),
      two: gl.getUniformLocation(p, "uTwo"), pma: gl.getUniformLocation(p, "uPma") };
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer(); this.tbo = gl.createBuffer(); this.ibo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(this.loc.pos);
    gl.vertexAttribPointer(this.loc.pos, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tbo);
    gl.enableVertexAttribArray(this.loc.uv);
    gl.vertexAttribPointer(this.loc.uv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bindVertexArray(null);
    this.white = null;
  }
  begin(view, w, h) {
    const gl = this.gl, sx = 2 / (view.x1 - view.x0), sy = 2 / (view.y1 - view.y0);
    gl.useProgram(this.prog);
    gl.uniformMatrix3fv(this.loc.m, false, [sx, 0, 0, 0, sy, 0, -1 - view.x0 * sx, -1 - view.y0 * sy, 1]);
    gl.uniform1i(this.loc.tex, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
  }
  blend(mode) {
    const gl = this.gl;
    if (mode === 1) gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);                       // additive
    else if (mode === 2) gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);   // multiply
    else if (mode === 3) gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE);         // screen
    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);                                                    // normal
  }
  draw(tex, verts, uvs, idx, light, dark, blend, pma = false) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tbo); gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STREAM_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STREAM_DRAW);
    gl.uniform4fv(this.loc.light, light);
    gl.uniform4fv(this.loc.dark, dark || [0, 0, 0, 1]);
    gl.uniform1i(this.loc.two, dark ? 1 : 0);
    gl.uniform1i(this.loc.pma, pma ? 1 : 0);
    this.blend(blend);
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
  }
  // clipping: the polygon goes into stencil bit 0 (a fan with INVERT counts crossings, so concave polygons work)
  clipBegin(verts) {
    const gl = this.gl, n = verts.length / 2;
    if (n < 3) return;
    const idx = new Uint16Array((n - 2) * 3);
    for (let i = 0; i < n - 2; i++) { idx[i * 3] = 0; idx[i * 3 + 1] = i + 1; idx[i * 3 + 2] = i + 2; }
    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(1);
    gl.clearStencil(0);
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    gl.stencilFunc(gl.ALWAYS, 0, 1);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts.length), gl.STREAM_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    gl.colorMask(true, true, true, true);
    gl.stencilFunc(gl.EQUAL, 1, 1);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
  }
  clipEnd() { this.gl.disable(this.gl.STENCIL_TEST); }
}

export function loadTexture(gl, url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      resolve({ tex: t, w: img.width, h: img.height });
    };
    img.onerror = () => reject(new Error("texture " + url));
    img.src = url;
  });
}
