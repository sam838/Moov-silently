// Tiny Blockbench builder: cube/group specs + per-face pixel painters -> .bbmodel + .glb + texture .png.
// Coordinates are Blockbench units (16 = one tile), Y up. The .glb matches Blockbench's own export:
// one node per group (placed at its pivot), units divided by 16.
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

export const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const mul = (c, k) => c.map((v) => Math.max(0, Math.min(255, Math.round(v * k))));

const FACES = ['north', 'east', 'south', 'west', 'up', 'down'];
function faceSize(f, [w, h, d]) {
  if (f === 'north' || f === 'south') return [w, h];
  if (f === 'east' || f === 'west') return [d, h];
  return [w, d];
}

/** g(name, origin, children) and c(name, from, size, paint, opts) */
export const g = (name, origin, children) => ({ kind: 'group', name, origin, children });
export const c = (name, from, size, paint, opts = {}) => ({ kind: 'cube', name, from, size, paint, ...opts });

export function build(model, { bbOut, glbOut, pngOut }) {
  const PX = model.px ?? 2;
  let seed = model.seed ?? 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // flatten
  const cubes = [];
  const walk = (node, parent) => {
    node.parent = parent;
    if (node.kind === 'cube') cubes.push(node);
    else node.children.forEach((ch) => walk(ch, node));
  };
  model.root.forEach((n) => walk(n, null));

  // pack faces
  const rects = [];
  for (const cu of cubes) for (const f of FACES) {
    const [u, v] = faceSize(f, cu.size);
    rects.push({ cu, f, w: Math.max(1, Math.round(u * PX)), h: Math.max(1, Math.round(v * PX)) });
  }
  let TEX = 32;
  for (;;) {
    const order = [...rects].sort((a, b) => b.h - a.h || b.w - a.w);
    let x = 0, y = 0, rowH = 0, ok = true;
    for (const r of order) {
      if (r.w > TEX) { ok = false; break; }
      if (x + r.w > TEX) { x = 0; y += rowH; rowH = 0; }
      r.x = x; r.y = y; x += r.w; rowH = Math.max(rowH, r.h);
    }
    if (ok && y + rowH <= TEX) break;
    TEX *= 2;
    if (TEX > 1024) throw new Error('texture too big');
  }

  // paint
  const img = new Uint8Array(TEX * TEX * 4);
  for (const r of rects) {
    const set = (x, y, col) => {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= r.w || y >= r.h || !col) return;
      const i = ((r.y + y) * TEX + r.x + x) * 4;
      img[i] = col[0]; img[i + 1] = col[1]; img[i + 2] = col[2]; img[i + 3] = 255;
    };
    const p = {
      f: r.f, w: r.w, h: r.h, rnd, set, px: PX,
      side: r.f !== 'up' && r.f !== 'down',
      fill(col) { for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) set(x, y, col); },
      noise(cols, prob) { for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (rnd() < prob) set(x, y, cols[Math.floor(rnd() * cols.length)]); },
      rect(x, y, w, h, col) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, col); },
      row(y, col, prob = 1) { for (let x = 0; x < r.w; x++) if (rnd() < prob) set(x, y, col); },
      col(x, col, prob = 1) { for (let y = 0; y < r.h; y++) if (rnd() < prob) set(x, y, col); },
      bottom(n, col, prob = 1) { for (let k = 0; k < n; k++) p.row(r.h - 1 - k, col, prob); },
      top(n, col, prob = 1) { for (let k = 0; k < n; k++) p.row(k, col, prob); },
      blob(cx, cy, rx, ry, col) {
        for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
          const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
          if (d <= 1 - rnd() * 0.35) set(x, y, col);
        }
      },
      streaks(cols, prob = 0.75, minL = 2, maxL = 6) {
        for (let y = 0; y < r.h; y++) {
          let x = Math.floor(rnd() * 3);
          while (x < r.w) {
            const len = minL + Math.floor(rnd() * (maxL - minL + 1));
            const col = cols[Math.floor(rnd() * cols.length)];
            if (rnd() < prob) for (let k = 0; k < len; k++) set(x + k, y, col);
            x += len + Math.floor(rnd() * 3);
          }
        }
      },
      grain(base, dark, light) { // wood: deliberate grain lines along the longer side, a lit top edge, one knot
        p.fill(base);
        const alongU = r.w >= r.h;
        const n = alongU ? r.h : r.w, len = alongU ? r.w : r.h;
        const put = (k, t, col) => (alongU ? set(t, k, col) : set(k, t, col));
        for (let k = 1; k < n; k += 3) {
          let t = Math.floor(rnd() * 3);
          while (t < len) {
            const run = 3 + Math.floor(rnd() * 6);
            for (let i = 0; i < run && t + i < len; i++) put(k, t + i, dark);
            t += run + 2 + Math.floor(rnd() * 4);
          }
        }
        if (n >= 4) for (let t = 0; t < len; t++) put(0, t, light);
        if (len >= 10 && n >= 4) {
          const kt = 3 + Math.floor(rnd() * (len - 6)), kk = 1 + Math.floor(rnd() * (n - 2));
          put(kk, kt, dark); put(kk, kt + 1, dark); put(kk - 1, kt, light);
        }
      },
      /** Block shading with the light from above: lit top row, shaded bottom row (sides only). */
      bevel(light, dark) {
        if (!p.side) return;
        if (light) p.row(0, light);
        if (dark) p.row(r.h - 1, dark);
      },
      /** A woven pattern (straw hats, burlap): every few pixels on a diagonal. */
      weave(col, step = 3) {
        for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if ((x + y) % step === 0) set(x, y, col);
      },
    };
    r.cu.paint?.(p);
  }

  // png
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, cr]); };
  const raw = Buffer.alloc(TEX * (TEX * 4 + 1));
  for (let y = 0; y < TEX; y++) Buffer.from(img.buffer, y * TEX * 4, TEX * 4).copy(raw, y * (TEX * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(TEX, 0); ihdr.writeUInt32BE(TEX, 4); ihdr[8] = 8; ihdr[9] = 6;
  const pngBuf = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  if (pngOut) fs.writeFileSync(pngOut, pngBuf);

  // .bbmodel
  const uuid = () => crypto.randomUUID();
  const center = (cu) => cu.from.map((v, i) => v + cu.size[i] / 2);
  const elements = cubes.map((cu) => {
    cu.uuid = uuid();
    const faces = {};
    for (const r of rects.filter((r) => r.cu === cu)) faces[r.f] = { uv: [r.x, r.y, r.x + r.w, r.y + r.h], texture: 0 };
    return {
      name: cu.name, box_uv: false, rescale: false, locked: false, render_order: 'default', allow_mirror_modeling: true,
      from: cu.from, to: cu.from.map((v, i) => v + cu.size[i]), autouv: 0, color: 0, inflate: cu.inflate ?? 0,
      ...(cu.rot ? { rotation: cu.rot } : {}), origin: cu.origin ?? center(cu),
      faces, type: 'cube', uuid: cu.uuid,
    };
  });
  const outlinerOf = (n) => n.kind === 'cube' ? n.uuid : {
    name: n.name, origin: n.origin, color: 0, uuid: uuid(), export: true, mirror_uv: false, isOpen: true, locked: false,
    visibility: true, autouv: 0, children: n.children.map(outlinerOf),
  };
  const bb = {
    meta: { format_version: '4.10', model_format: 'free', box_uv: false },
    name: model.name, model_identifier: model.name, visible_box: [1, 1, 0],
    variable_placeholders: '', variable_placeholder_buttons: [], timeline_setups: [], unhandled_root_fields: {},
    resolution: { width: TEX, height: TEX },
    elements, outliner: model.root.map(outlinerOf),
    textures: [{
      path: '', name: `${model.name}.png`, folder: '', namespace: '', id: '0', width: TEX, height: TEX, uv_width: TEX, uv_height: TEX,
      particle: false, use_as_default: false, layers_enabled: false, sync_to_project: '', render_mode: 'default', render_sides: 'auto',
      frame_time: 1, frame_order_type: 'loop', frame_order: '', frame_interpolate: false, visible: true, internal: true, saved: false,
      uuid: uuid(), source: 'data:image/png;base64,' + pngBuf.toString('base64'),
    }],
  };
  fs.writeFileSync(bbOut, JSON.stringify(bb, null, 1));

  // .glb: one node per group at its pivot, the group's own cubes merged into one mesh under it
  const deg = Math.PI / 180;
  const rotate = (pt, cu) => {
    if (!cu.rot) return pt;
    const o = cu.origin ?? center(cu);
    let [x, y, z] = [pt[0] - o[0], pt[1] - o[1], pt[2] - o[2]];
    const [rx, ry, rz] = cu.rot.map((a) => a * deg);
    [x, y] = [x * Math.cos(rz) - y * Math.sin(rz), x * Math.sin(rz) + y * Math.cos(rz)];
    [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
    [y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];
    return [x + o[0], y + o[1], z + o[2]];
  };
  const bins = [];
  let binLen = 0;
  const addView = (buf, target) => {
    const padded = buf.length % 4 ? Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4))]) : buf;
    bins.push(padded);
    const v = { buffer: 0, byteOffset: binLen, byteLength: buf.length, ...(target ? { target } : {}) };
    binLen += padded.length;
    gl.bufferViews.push(v);
    return gl.bufferViews.length - 1;
  };
  const gl = {
    asset: { version: '2.0', generator: 'moove-quietly bb.mjs' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [],
    materials: [{ name: model.name, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }],
    textures: [{ sampler: 0, source: 0 }], samplers: [{ magFilter: 9728, minFilter: 9986, wrapS: 33071, wrapT: 33071 }],
    images: [], buffers: [], bufferViews: [], accessors: [],
  };
  const meshFor = (cubeList, originAbs, name) => {
    const pos = [], nrm = [], uv = [], idx = [];
    for (const cu of cubeList) for (const r of rects.filter((r) => r.cu === cu)) {
      const i = cu.inflate ?? 0;
      const [x0, y0, z0] = cu.from.map((v) => v - i);
      const [x1, y1, z1] = cu.from.map((v, k) => v + cu.size[k] + i);
      const q = {
        north: [[x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0]],
        south: [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]],
        east: [[x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1]],
        west: [[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]],
        up: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
        down: [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]],
      }[r.f].map((pt) => rotate(pt, cu));
      const [a, b, , d] = q;
      const e1 = d.map((v, k) => v - a[k]), e2 = b.map((v, k) => v - a[k]);
      let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const l = Math.hypot(...n); n = n.map((v) => v / l);
      const u0 = r.x / TEX, v0 = r.y / TEX, u1 = (r.x + r.w) / TEX, v1 = (r.y + r.h) / TEX;
      const uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      const base = pos.length / 3;
      q.forEach((pt, k) => { pos.push(...pt.map((v, j) => (v - originAbs[j]) / 16)); nrm.push(...n); uv.push(...uvs[k]); });
      idx.push(base, base + 3, base + 2, base, base + 2, base + 1);
    }
    const vc = pos.length / 3;
    const mins = [0, 1, 2].map((k) => Math.min(...pos.filter((_, i) => i % 3 === k)));
    const maxs = [0, 1, 2].map((k) => Math.max(...pos.filter((_, i) => i % 3 === k)));
    const acc = (view, type, count, ct, extra = {}) => { gl.accessors.push({ bufferView: view, componentType: ct, count, type, ...extra }); return gl.accessors.length - 1; };
    const P = acc(addView(Buffer.from(new Float32Array(pos).buffer), 34962), 'VEC3', vc, 5126, { min: mins, max: maxs });
    const N = acc(addView(Buffer.from(new Float32Array(nrm).buffer), 34962), 'VEC3', vc, 5126);
    const T = acc(addView(Buffer.from(new Float32Array(uv).buffer), 34962), 'VEC2', vc, 5126);
    const I = acc(addView(Buffer.from(new Uint16Array(idx).buffer), 34963), 'SCALAR', idx.length, 5123);
    gl.meshes.push({ name, primitives: [{ attributes: { POSITION: P, NORMAL: N, TEXCOORD_0: T }, indices: I, material: 0 }] });
    return gl.meshes.length - 1;
  };
  const nodeFor = (grp, parentOrigin) => {
    const node = { name: grp.name, translation: grp.origin.map((v, i) => (v - parentOrigin[i]) / 16), children: [] };
    gl.nodes.push(node);
    const id = gl.nodes.length - 1;
    const own = grp.children.filter((ch) => ch.kind === 'cube');
    if (own.length) {
      gl.nodes.push({ name: `${grp.name}_mesh`, mesh: meshFor(own, grp.origin, `${grp.name}_mesh`) });
      node.children.push(gl.nodes.length - 1);
    }
    for (const ch of grp.children) if (ch.kind === 'group') node.children.push(nodeFor(ch, grp.origin));
    if (!node.children.length) delete node.children;
    return id;
  };
  const top = { kind: 'group', name: model.name, origin: [0, 0, 0], children: model.root };
  gl.scenes[0].nodes.push(nodeFor(top, [0, 0, 0]));
  gl.images.push({ bufferView: addView(pngBuf), mimeType: 'image/png' });
  const bin = Buffer.concat(bins);
  gl.buffers.push({ byteLength: bin.length });
  const json = Buffer.from(JSON.stringify(gl));
  const jpad = json.length % 4 ? Buffer.concat([json, Buffer.alloc(4 - (json.length % 4), 0x20)]) : json;
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jpad.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jpad.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  const glb = Buffer.concat([header, jh, jpad, bh, bin]);
  fs.writeFileSync(glbOut, glb);
  return { cubes: cubes.length, tex: TEX, kb: (glb.length / 1024).toFixed(1) };
}
