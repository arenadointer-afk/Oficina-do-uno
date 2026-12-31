// Procedural CanvasTexture PBR Factory (Dark calibrated albedos for San Andreas sunset — never blown out!)
(function () {
  'use strict';

  function hash2(x, y, s) {
    let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) >>> 0;
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  // Value noise interpolado que repete sem emendas: u, v em [0,1), cells = células por lado
  function tileNoise(u, v, cells, seed) {
    const x = u * cells, y = v * cells;
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const x0 = xi % cells, y0 = yi % cells;
    const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
    const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
    const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
    const top = a + (b - a) * fx;
    return top + (c + (d - c) * fx - top) * fy;
  }

  function tileFbm(u, v, cells, seed) {
    return tileNoise(u, v, cells, seed) * 0.57
      + tileNoise(u, v, cells * 2, seed + 1) * 0.29
      + tileNoise(u, v, cells * 4, seed + 2) * 0.14;
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function setColorSpace(tex) {
    if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    else if ('encoding' in tex && THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeTex(canvas, rx, ry, isColor, aniso) {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx || 1, ry || 1);
    t.anisotropy = aniso || 4;
    if (isColor) setColorSpace(t);
    return t;
  }

  function makeNormalFromHeight(hArr, s, strength) {
    const nc = makeCanvas(s, s);
    const nctx = nc.getContext('2d');
    const nimg = nctx.createImageData(s, s);
    const st = strength || 2.2;
    for (let y = 0; y < s; y++) {
      const ym = (y - 1 + s) % s;
      const yp = (y + 1) % s;
      for (let x = 0; x < s; x++) {
        const xm = (x - 1 + s) % s;
        const xp = (x + 1) % s;
        const tl = hArr[ym * s + xm], tc = hArr[ym * s + x], tr = hArr[ym * s + xp];
        const ml = hArr[y * s + xm],                         mr = hArr[y * s + xp];
        const bl = hArr[yp * s + xm], bc = hArr[yp * s + x], br = hArr[yp * s + xp];
        const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * st;
        const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * st;
        const dz = 1.0;
        const inv = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        const i = (y * s + x) * 4;
        nimg.data[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        nimg.data[i + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
        nimg.data[i + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        nimg.data[i + 3] = 255;
      }
    }
    nctx.putImageData(nimg, 0, 0);
    return nc;
  }

  function makeAsphalt(aniso, isFastMode) {
    const s = isFastMode ? 256 : 512;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const b = makeCanvas(s, s);
    const bctx = b.getContext('2d');
    const img = ctx.createImageData(s, s);
    const rimg = rctx.createImageData(s, s);
    const bimg = bctx.createImageData(s, s);
    const hArr = new Float32Array(s * s);

    for (let y = 0; y < s; y++) {
      // Longitudinal tire-polished wheel tracks
      const u = xBand(y, s);
      for (let x = 0; x < s; x++) {
        // Multi-scale granite mineral aggregate speckles + subtle bitumen mottling
        const g4 = hash2(x >> 2, y >> 2, 11);
        const g2 = hash2(x >> 1, y >> 1, 17);
        const g1 = hash2(x, y, 29);
        const speck = hash2(x, y, 131);
        const mineral = speck > 0.965 ? 28 : (speck > 0.91 ? 14 : (speck < 0.06 ? -10 : 0));
        const warmChip = speck > 0.975 ? 1 : 0;

        // Seamless periodic macro weathering (zero tiling seams!)
        const tx = (x / s) * Math.PI * 2;
        const ty = (y / s) * Math.PI * 2;
        const macro = (tileFbm(x / s, y / s, 4, 301) - 0.5) * 1.8 + 0.5;
        const puddleNoise = (tileFbm(x / s, y / s, 3, 401) - 0.5) * 1.8 + 0.5;
        const dampSpot = puddleNoise > 0.70 ? Math.min(1, (puddleNoise - 0.70) / 0.16) : 0;
        const wear = u * (0.55 + 0.45 * Math.sin(tx * 2));

        // Realistic mid-dark grey asphalt (calibrated for ACESFilmic + HDR sky reflections)
        const baseLum = 44 + macro * 15 + g4 * 12 + g2 * 10 + g1 * 12 + mineral - wear * 11 - dampSpot * 14;
        const lum = Math.max(22, Math.min(126, Math.round(baseLum)));
        const i = (y * s + x) * 4;
        img.data[i] = Math.min(140, lum + (warmChip ? 7 : 1));
        img.data[i + 1] = lum + (warmChip ? 3 : 1);
        img.data[i + 2] = Math.min(142, lum + (warmChip ? -1 : 4) + Math.round(dampSpot * 4));
        img.data[i + 3] = 255;

        // Roughness: crisp dry crushed stone (195..245) vs polished tire ruts / damp spots (68..140)
        const rv = Math.max(58, Math.min(250, Math.round(210 + g1 * 32 - macro * 14 - wear * 46 - dampSpot * 125 - (mineral > 12 ? 22 : 0))));
        rimg.data[i] = rv;
        rimg.data[i + 1] = rv;
        rimg.data[i + 2] = rv;
        rimg.data[i + 3] = 255;

        // Normalized heightfield for both bump & tangent-space normalMap
        const hVal = Math.max(0, Math.min(1, 0.48 + (g4 - 0.5) * 0.18 + (g2 - 0.5) * 0.24 + (g1 - 0.5) * 0.34 * (1 - dampSpot * 0.78) + (mineral * 0.008)));
        hArr[y * s + x] = hVal;
        const bv = Math.round(hVal * 255);
        bimg.data[i] = bv;
        bimg.data[i + 1] = bv;
        bimg.data[i + 2] = bv;
        bimg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    rctx.putImageData(rimg, 0, 0);
    bctx.putImageData(bimg, 0, 0);

    // Realistic repaired rectangular dark tar patch (subtle road realism!)
    for (let pi = 0; pi < 2; pi++) {
      const px = Math.round(hash2(pi, 7, 199) * (s * 0.6) + s * 0.12);
      const py = Math.round(hash2(pi, 9, 199) * (s * 0.6) + s * 0.12);
      const pw = Math.round(s * (0.14 + hash2(pi, 3, 199) * 0.12));
      const ph = Math.round(s * (0.09 + hash2(pi, 5, 199) * 0.08));
      ctx.fillStyle = 'rgba(26, 28, 33, 0.38)';
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = 'rgba(14, 15, 18, 0.52)';
      ctx.lineWidth = 2.0;
      ctx.strokeRect(px, py, pw, ph);
      rctx.fillStyle = 'rgba(115, 115, 115, 0.45)';
      rctx.fillRect(px, py, pw, ph);
    }

    // Tar-sealed cracks carved into albedo, roughness, bump & heightfield
    ctx.strokeStyle = 'rgba(14, 15, 18, 0.66)';
    ctx.lineWidth = 1.8;
    rctx.strokeStyle = 'rgba(78, 78, 78, 0.65)';
    rctx.lineWidth = 2.6;
    bctx.strokeStyle = 'rgba(22, 22, 22, 0.85)';
    bctx.lineWidth = 2.2;
    for (let k = 0; k < 10; k++) {
      let cx = hash2(k, 1, 88) * s;
      let cy = hash2(k, 2, 88) * s;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      rctx.beginPath(); rctx.moveTo(cx, cy);
      bctx.beginPath(); bctx.moveTo(cx, cy);
      for (let p = 0; p < 12; p++) {
        cx += (hash2(k * 20 + p, 3, 88) - 0.5) * 32;
        cy += (hash2(k * 20 + p, 4, 88) - 0.42) * 30;
        ctx.lineTo(cx, cy);
        rctx.lineTo(cx, cy);
        bctx.lineTo(cx, cy);
        const ix = ((Math.round(cx) % s) + s) % s;
        const iy = ((Math.round(cy) % s) + s) % s;
        hArr[iy * s + ix] *= 0.25;
      }
      ctx.stroke();
      rctx.stroke();
      bctx.stroke();
    }

    const nc = makeNormalFromHeight(hArr, s, 2.4);
    return {
      map: makeTex(c, 1, 1, true, aniso),
      roughnessMap: makeTex(r, 1, 1, false, aniso),
      bumpMap: makeTex(b, 1, 1, false, aniso),
      normalMap: makeTex(nc, 1, 1, false, aniso),
    };
  }

  function xBand(y, s) {
    const ny = (y / s);
    const d1 = Math.exp(-Math.pow((ny - 0.28) / 0.08, 2));
    const d2 = Math.exp(-Math.pow((ny - 0.72) / 0.08, 2));
    return Math.min(1, d1 + d2);
  }

  function makeConcrete(aniso, darker, isFastMode) {
    const s = isFastMode ? 256 : 512;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const b = makeCanvas(s, s);
    const bctx = b.getContext('2d');
    const img = ctx.createImageData(s, s);
    const rimg = rctx.createImageData(s, s);
    const bimg = bctx.createImageData(s, s);
    const baseVal = darker ? 72 : 110;
    const tiles = 4;

    const hArr = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      const tv = ((y / s) * tiles) % 1;
      const row = Math.floor((y / s) * tiles);
      for (let x = 0; x < s; x++) {
        const tu = ((x / s) * tiles) % 1;
        const col = Math.floor((x / s) * tiles);
        const edge = Math.min(tu, 1 - tu, tv, 1 - tv);
        // Strong joint AO darkening along recessed slab seams
        const joint = edge < 0.020 ? 0.50 : 0.80 + Math.min(1, edge / 0.14) * 0.20;
        const tileShade = (hash2(col, row, 71) - 0.5) * 18;
        const noise = (hash2(x >> 1, y >> 1, 53) - 0.5) * 18 + (hash2(x, y, 67) - 0.5) * 9;
        const lum = Math.max(22, Math.min(182, Math.round((baseVal + tileShade + noise) * joint)));
        const i = (y * s + x) * 4;
        img.data[i] = lum + 3;
        img.data[i + 1] = lum;
        img.data[i + 2] = lum - 4;
        img.data[i + 3] = 255;

        const rv = edge < 0.020 ? 248 : Math.round(182 + (hash2(x, y, 91) - 0.5) * 40);
        rimg.data[i] = rv;
        rimg.data[i + 1] = rv;
        rimg.data[i + 2] = rv;
        rimg.data[i + 3] = 255;

        const hVal = edge < 0.020 ? 0.10 : Math.max(0.24, Math.min(1.0, 0.66 + noise * 0.0085));
        hArr[y * s + x] = hVal;
        const bv = Math.round(hVal * 255);
        bimg.data[i] = bv;
        bimg.data[i + 1] = bv;
        bimg.data[i + 2] = bv;
        bimg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    rctx.putImageData(rimg, 0, 0);
    bctx.putImageData(bimg, 0, 0);

    const nc = makeNormalFromHeight(hArr, s, 2.3);
    return {
      map: makeTex(c, 1, 1, true, aniso),
      roughnessMap: makeTex(r, 1, 1, false, aniso),
      bumpMap: makeTex(b, 1, 1, false, aniso),
      normalMap: makeTex(nc, 1, 1, false, aniso),
    };
  }

  function makeBrickWall(colorHex, aniso) {
    const s = 256;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    ctx.fillStyle = colorHex || '#8d6e58';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) {
      for (let x = 0; x < s; x += 2) {
        const v = (hash2(x, y, 303) - 0.5) * 20;
        ctx.fillStyle = v > 0 ? `rgba(255,240,220,${(v / 255).toFixed(3)})` : `rgba(20,12,8,${(-v / 255).toFixed(3)})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    // Subtle plaster bands / weathering
    ctx.fillStyle = 'rgba(20,14,10,0.16)';
    ctx.fillRect(0, s - 26, s, 26);
    return makeTex(c, 1, 1, true, aniso);
  }

  function makeTileRoof(aniso) {
    const s = 256;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(s, s);
    const hArr = new Float32Array(s * s);
    const cols = 12, rows = 8;
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const rimg = rctx.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      const rv = ((y / s) * rows) % 1;
      const ri = Math.floor((y / s) * rows);
      for (let x = 0; x < s; x++) {
        const cu = ((x / s) * cols) % 1;
        const ci = Math.floor((x / s) * cols);
        // Curved barrel clay tile ridge profile (Brazilian telha colonial)
        const arch = Math.sin(cu * Math.PI);
        const lip = rv > 0.88 ? 0.35 : (0.65 + rv * 0.35);
        const tileVar = (hash2(ci, ri, 501) - 0.5) * 24;
        const grit = (hash2(x, y, 509) - 0.5) * 10;
        const hVal = Math.max(0, Math.min(1, arch * 0.72 * lip + (rv < 0.08 ? -0.18 : 0.10)));
        hArr[y * s + x] = hVal;
        const shade = 0.62 + arch * 0.44 - (rv > 0.86 ? 0.32 : 0) + (ri % 2) * 0.03;
        const i = (y * s + x) * 4;
        img.data[i] = Math.max(40, Math.min(210, Math.round((138 + tileVar + grit) * shade)));
        img.data[i + 1] = Math.max(20, Math.min(130, Math.round((64 + tileVar * 0.55 + grit * 0.6) * shade)));
        img.data[i + 2] = Math.max(14, Math.min(95, Math.round((42 + tileVar * 0.35 + grit * 0.4) * shade)));
        img.data[i + 3] = 255;

        // Glazed clay crests catch subtle sunset specular while mortar crevices stay matte
        const rough = Math.max(145, Math.min(250, Math.round(230 - arch * 48 + (rv > 0.86 ? 22 : 0) + grit * 1.4)));
        rimg.data[i] = rough;
        rimg.data[i + 1] = rough;
        rimg.data[i + 2] = rough;
        rimg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    rctx.putImageData(rimg, 0, 0);
    const nc = makeNormalFromHeight(hArr, s, 2.8);
    return {
      map: makeTex(c, 3, 2, true, aniso),
      normalMap: makeTex(nc, 3, 2, false, aniso),
      roughnessMap: makeTex(r, 3, 2, false, aniso),
    };
  }

  function makeGrass(aniso) {
    const s = 256;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const b = makeCanvas(s, s);
    const bctx = b.getContext('2d');
    const img = ctx.createImageData(s, s);
    const bimg = bctx.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const m = Math.sin(x * 0.05) * Math.cos(y * 0.045) * 0.5 + 0.5;
        const m2 = Math.sin(x * 0.13 + 0.8) * Math.cos(y * 0.11 - 0.4) * 0.5 + 0.5;
        const n = hash2(x, y, 707);
        const dirt = (m * 0.65 + m2 * 0.35) < 0.24 ? 1 : 0;
        const i = (y * s + x) * 4;
        const g = 54 + m * 24 + n * 20;
        img.data[i] = dirt ? Math.round(g * 0.92) : Math.round(g * 0.66);
        img.data[i + 1] = dirt ? Math.round(g * 0.72) : Math.round(g * 1.02);
        img.data[i + 2] = dirt ? Math.round(g * 0.44) : Math.round(g * 0.38);
        img.data[i + 3] = 255;

        const bv = Math.round(90 + n * 125 + (dirt ? -28 : 20));
        bimg.data[i] = bv; bimg.data[i + 1] = bv; bimg.data[i + 2] = bv; bimg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    bctx.putImageData(bimg, 0, 0);
    return {
      map: makeTex(c, 1, 1, true, aniso),
      bumpMap: makeTex(b, 1, 1, false, aniso),
    };
  }

  function makeWallPBR(aniso) {
    const s = 256;
    const hArr = new Float32Array(s * s);
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const rimg = rctx.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      const mortarY = (y % 24) < 3;
      const offX = (Math.floor(y / 24) % 2) * 24;
      for (let x = 0; x < s; x++) {
        const mortarX = ((x + offX) % 48) < 3;
        const isMortar = mortarX || mortarY;
        const n = hash2(x, y, 419);
        const macro = tileFbm(x / s, y / s, 6, 421);
        const hVal = isMortar ? (0.14 + n * 0.12) : (0.64 + macro * 0.18 + n * 0.16);
        hArr[y * s + x] = hVal;
        const i = (y * s + x) * 4;
        const rv = isMortar ? 248 : Math.round(196 + (1 - macro) * 34 + (n - 0.5) * 18);
        rimg.data[i] = rv;
        rimg.data[i + 1] = rv;
        rimg.data[i + 2] = rv;
        rimg.data[i + 3] = 255;
      }
    }
    rctx.putImageData(rimg, 0, 0);
    const nc = makeNormalFromHeight(hArr, s, 2.5);
    return {
      normalMap: makeTex(nc, 1, 1, false, aniso),
      roughnessMap: makeTex(r, 1, 1, false, aniso),
    };
  }

  function makeWoodPBR(aniso) {
    const s = 256;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const img = ctx.createImageData(s, s);
    const rimg = rctx.createImageData(s, s);
    const hArr = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const warp = tileFbm(u, v, 3, 611) * 0.18;
        const ring = Math.sin((u * 14 + warp * 8) * Math.PI * 2) * 0.5 + 0.5;
        const fiber = tileNoise(u, v, 48, 617);
        const plankEdge = ((v * 4) % 1) < 0.03 ? 0.55 : 1.0;
        const lum = Math.max(0.32, Math.min(1.0, (0.58 + ring * 0.24 + (fiber - 0.5) * 0.18) * plankEdge));
        const i = (y * s + x) * 4;
        img.data[i] = Math.round(146 * lum);
        img.data[i + 1] = Math.round(98 * lum);
        img.data[i + 2] = Math.round(62 * lum);
        img.data[i + 3] = 255;

        const hVal = plankEdge < 1 ? 0.12 : (0.52 + ring * 0.22 + (fiber - 0.5) * 0.22);
        hArr[y * s + x] = hVal;
        const rv = Math.max(120, Math.min(248, Math.round(212 - ring * 38 + (plankEdge < 1 ? 30 : 0))));
        rimg.data[i] = rv;
        rimg.data[i + 1] = rv;
        rimg.data[i + 2] = rv;
        rimg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    rctx.putImageData(rimg, 0, 0);
    const nc = makeNormalFromHeight(hArr, s, 2.0);
    return {
      map: makeTex(c, 2, 2, true, aniso),
      normalMap: makeTex(nc, 2, 2, false, aniso),
      roughnessMap: makeTex(r, 2, 2, false, aniso),
    };
  }

  function makeBrushedMetalPBR(aniso) {
    const s = 256;
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const rimg = rctx.createImageData(s, s);
    const hArr = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      const streak = (hash2(0, y, 731) - 0.5) * 0.45 + (hash2(0, y >> 1, 733) - 0.5) * 0.25;
      for (let x = 0; x < s; x++) {
        const fine = (hash2(x >> 3, y, 739) - 0.5) * 0.30;
        const hVal = Math.max(0, Math.min(1, 0.5 + streak * 0.5 + fine * 0.5));
        hArr[y * s + x] = hVal;
        const rv = Math.max(36, Math.min(118, Math.round(64 + (streak + fine) * 44)));
        const i = (y * s + x) * 4;
        rimg.data[i] = rv;
        rimg.data[i + 1] = rv;
        rimg.data[i + 2] = rv;
        rimg.data[i + 3] = 255;
      }
    }
    rctx.putImageData(rimg, 0, 0);
    const nc = makeNormalFromHeight(hArr, s, 1.35);
    return {
      normalMap: makeTex(nc, 2, 2, false, aniso),
      roughnessMap: makeTex(r, 2, 2, false, aniso),
    };
  }

  function makePaintFlakeNormal(aniso) {
    const s = 256;
    const hArr = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        // Ultra-subtle metallic pearl flake + orange-peel micro-variation
        const flake = hash2(x, y, 911);
        const peel = tileFbm(x / s, y / s, 16, 919);
        hArr[y * s + x] = 0.5 + (flake - 0.5) * 0.24 + (peel - 0.5) * 0.14;
      }
    }
    const nc = makeNormalFromHeight(hArr, s, 0.42);
    return makeTex(nc, 8, 8, false, aniso);
  }

  function makePlasticGrainPBR(aniso) {
    const s = 256;
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const rimg = rctx.createImageData(s, s);
    const hArr = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const g = tileNoise(x / s, y / s, 42, 821) * 0.55 + hash2(x >> 1, y >> 1, 823) * 0.45;
        hArr[y * s + x] = g;
        const rv = Math.max(125, Math.min(238, Math.round(166 + (1 - g) * 62)));
        const i = (y * s + x) * 4;
        rimg.data[i] = rv;
        rimg.data[i + 1] = rv;
        rimg.data[i + 2] = rv;
        rimg.data[i + 3] = 255;
      }
    }
    rctx.putImageData(rimg, 0, 0);
    const nc = makeNormalFromHeight(hArr, s, 1.55);
    return {
      normalMap: makeTex(nc, 4, 4, false, aniso),
      roughnessMap: makeTex(r, 4, 4, false, aniso),
    };
  }

  function makeRubberTreadPBR(aniso) {
    const s = 256;
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const rimg = rctx.createImageData(s, s);
    const hArr = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      const band = (y / s) * 10;
      const rib = (band % 1) < 0.24 ? 0.12 : 0.80;
      for (let x = 0; x < s; x++) {
        const chev = (((x / s) * 8 + ((y / s) * 4)) % 1) < 0.22 ? 0.18 : 0.85;
        const hVal = Math.min(rib, chev) * (0.85 + hash2(x, y, 881) * 0.15);
        hArr[y * s + x] = hVal;
        const rv = Math.round(238 - hVal * 32);
        const i = (y * s + x) * 4;
        rimg.data[i] = rv;
        rimg.data[i + 1] = rv;
        rimg.data[i + 2] = rv;
        rimg.data[i + 3] = 255;
      }
    }
    rctx.putImageData(rimg, 0, 0);
    const nc = makeNormalFromHeight(hArr, s, 2.2);
    return {
      normalMap: makeTex(nc, 3, 2, false, aniso),
      roughnessMap: makeTex(r, 3, 2, false, aniso),
    };
  }

  function makeBarkPBR(aniso) {
    const s = 256;
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const rimg = rctx.createImageData(s, s);
    const hArr = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const furrow = tileNoise(x / s, y / s, 12, 953) * 0.6 + tileNoise((x * 2) / s, y / s, 12, 967) * 0.4;
        const ridge = Math.pow(furrow, 1.3);
        hArr[y * s + x] = ridge;
        const rv = Math.round(220 + (1 - ridge) * 32);
        const i = (y * s + x) * 4;
        rimg.data[i] = rv;
        rimg.data[i + 1] = rv;
        rimg.data[i + 2] = rv;
        rimg.data[i + 3] = 255;
      }
    }
    rctx.putImageData(rimg, 0, 0);
    const nc = makeNormalFromHeight(hArr, s, 2.8);
    return {
      normalMap: makeTex(nc, 2, 3, false, aniso),
      roughnessMap: makeTex(r, 2, 3, false, aniso),
    };
  }

  function makeFabricNormal(aniso) {
    const s = 128;
    const hArr = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const warp = Math.sin(x * Math.PI * 0.5) * 0.5 + 0.5;
        const weft = Math.sin(y * Math.PI * 0.5) * 0.5 + 0.5;
        hArr[y * s + x] = ((x + y) & 2) ? warp * 0.72 + weft * 0.28 : weft * 0.72 + warp * 0.28;
      }
    }
    const nc = makeNormalFromHeight(hArr, s, 1.4);
    return makeTex(nc, 6, 6, false, aniso);
  }

  function makeWallBump(aniso) {
    const s = 256;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      const mortarY = (y % 24) < 3;
      const offX = (Math.floor(y / 24) % 2) * 24;
      for (let x = 0; x < s; x++) {
        const mortarX = ((x + offX) % 48) < 3;
        const n = hash2(x, y, 419);
        const bv = (mortarX || mortarY) ? Math.round(45 + n * 28) : Math.round(165 + n * 65);
        const i = (y * s + x) * 4;
        img.data[i] = bv; img.data[i + 1] = bv; img.data[i + 2] = bv; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return makeTex(c, 1, 1, false, aniso);
  }

  function makeLicensePlate(aniso) {
    const c = makeCanvas(512, 160);
    const ctx = c.getContext('2d');
    // Aged grey/white metallic plate background
    ctx.fillStyle = '#c8ccd0';
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = '#202428';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 496, 144);
    // Top city bar
    ctx.fillStyle = '#9ea4aa';
    ctx.fillRect(14, 14, 484, 34);
    ctx.fillStyle = '#1d2125';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RS - GUAÍBA', 256, 32);
    // Crisp iconic plate number ICZ-7607
    ctx.fillStyle = '#15181c';
    ctx.font = 'bold 88px monospace';
    ctx.fillText('ICZ-7607', 256, 102);

    const t = new THREE.CanvasTexture(c);
    t.anisotropy = aniso || 4;
    return setColorSpace(t);
  }

  function makeUnoBadge(text, bg, fg, aniso) {
    const c = makeCanvas(256, 64);
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg || '#16181c';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#8b9298';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 250, 58);
    ctx.fillStyle = fg || '#e6eaee';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 34);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = aniso || 4;
    return setColorSpace(t);
  }

  function makeSign(line1, line2, bg, accent, fg, aniso) {
    const c = makeCanvas(512, 160);
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 160);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 512, 16);
    ctx.fillRect(0, 144, 512, 16);
    ctx.fillStyle = fg || '#fff4d6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(line1, 256, line2 ? 68 : 82);
    if (line2) {
      ctx.font = 'bold 28px sans-serif';
      ctx.fillStyle = accent;
      ctx.fillText(line2, 256, 118);
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = aniso || 4;
    return setColorSpace(t);
  }

  function makePegboard(aniso) {
    const c = makeCanvas(256, 192);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#333840';
    ctx.fillRect(0, 0, 256, 192);
    ctx.fillStyle = '#1b1f24';
    for (let y = 10; y < 186; y += 14) {
      for (let x = 10; x < 248; x += 14) {
        ctx.fillRect(x, y, 3, 3);
      }
    }
    // Painted silhouettes of wrenches, screwdrivers, hammer
    ctx.fillStyle = '#c8ced6';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(26 + i * 24, 30, 8, 52 + (i % 3) * 14);
      ctx.beginPath();
      ctx.arc(30 + i * 24, 28, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#dc362e';
    for (let i = 0; i < 4; i++) ctx.fillRect(180 + i * 16, 40, 9, 28);
    ctx.fillStyle = '#b4bcc4';
    for (let i = 0; i < 4; i++) ctx.fillRect(183 + i * 16, 68, 3, 36);
    ctx.fillStyle = '#e6a814';
    ctx.fillRect(42, 128, 42, 18);
    ctx.fillStyle = '#7c4e28';
    ctx.fillRect(60, 146, 8, 36);
    return makeTex(c, 1, 1, true, aniso);
  }

  function makeContactShadow() {
    const s = 128;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s / 2, s / 2, 10, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.82)');
    g.addColorStop(0.58, 'rgba(0,0,0,0.48)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return setColorSpace(new THREE.CanvasTexture(c));
  }

  function makeSmokePuff() {
    const s = 64;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(240,235,225,0.85)');
    g.addColorStop(0.5, 'rgba(210,205,198,0.4)');
    g.addColorStop(1, 'rgba(200,200,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return setColorSpace(new THREE.CanvasTexture(c));
  }

  function makeLeafSpray() {
    const s = 128;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 36; i++) {
      const a = hash2(i, 1, 909) * Math.PI * 2;
      const d = Math.sqrt(hash2(i, 2, 909)) * 42;
      const x = s / 2 + Math.cos(a) * d;
      const y = s / 2 + Math.sin(a) * d;
      const g = 68 + Math.round(hash2(i, 3, 909) * 44);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.fillStyle = `rgb(${Math.round(g * 0.56)}, ${g}, ${Math.round(g * 0.30)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 12 + hash2(i, 4, 909) * 6, 6 + hash2(i, 5, 909) * 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    return setColorSpace(new THREE.CanvasTexture(c));
  }

  function makeHazardStripe(aniso) {
    const s = 128;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d49a16';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#1d1f22';
    for (let i = -s; i < s * 2; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i + 16, 0);
      ctx.lineTo(i + 16 - 48, s); ctx.lineTo(i - 48, s);
      ctx.closePath(); ctx.fill();
    }
    return makeTex(c, 3, 1, true, aniso);
  }

  function makeTallFacade(baseHex, aniso) {
    const s = 256;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    ctx.fillStyle = baseHex || '#4e5660';
    ctx.fillRect(0, 0, s, s);
    // Floor slab divider bands
    for (let y = 0; y < s; y += 32) {
      ctx.fillStyle = 'rgba(20, 16, 14, 0.28)';
      ctx.fillRect(0, y, s, 4);
      for (let x = 10; x < s - 10; x += 30) {
        const lit = hash2(x, y, 811);
        ctx.fillStyle = lit > 0.62 ? '#f5b855' : lit > 0.35 ? '#203244' : '#141d26';
        ctx.fillRect(x, y + 8, 20, 18);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(x, y + 8, 20, 3);
      }
    }
    return makeTex(c, 1, 1, true, aniso);
  }

  function makeTallFacadePBR(aniso) {
    const s = 256;
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const m = makeCanvas(s, s);
    const mctx = m.getContext('2d');
    const hArr = new Float32Array(s * s);
    // Concrete structural spandrels: matte & non-metallic, raised relative to recessed glass
    rctx.fillStyle = '#d4d4d4';
    rctx.fillRect(0, 0, s, s);
    mctx.fillStyle = '#0f0f0f';
    mctx.fillRect(0, 0, s, s);
    hArr.fill(0.84);
    for (let y = 0; y < s; y += 32) {
      for (let x = 10; x < s - 10; x += 30) {
        // Glass window panes: mirror-smooth & semi-metallic sky reflectors!
        rctx.fillStyle = '#181818';
        rctx.fillRect(x, y + 8, 20, 18);
        mctx.fillStyle = '#a8a8a8';
        mctx.fillRect(x, y + 8, 20, 18);
        for (let py = y + 8; py < Math.min(s, y + 26); py++) {
          for (let px = x; px < Math.min(s, x + 20); px++) {
            hArr[py * s + px] = 0.22;
          }
        }
      }
    }
    const nc = makeNormalFromHeight(hArr, s, 2.2);
    return {
      roughnessMap: makeTex(r, 1, 1, false, aniso),
      metalnessMap: makeTex(m, 1, 1, false, aniso),
      normalMap: makeTex(nc, 1, 1, false, aniso),
    };
  }

  window.UnoTex = {
    createAll: function (aniso, fastMode) {
      const a = Math.min(8, aniso || 4);
      const isFast = !!fastMode;
      const grassPack = makeGrass(a);
      const roofPack = makeTileRoof(a);
      const wallPbr = makeWallPBR(a);
      const tallPbr = makeTallFacadePBR(a);
      const woodPbr = makeWoodPBR(a);
      const metalPbr = makeBrushedMetalPBR(a);
      const plasticPbr = makePlasticGrainPBR(a);
      const rubberPbr = makeRubberTreadPBR(a);
      const barkPbr = makeBarkPBR(a);
      return {
        asphalt: makeAsphalt(a, isFast),
        concrete: makeConcrete(a, false, isFast),
        shopFloor: makeConcrete(a, true, isFast),
        roof: roofPack.map,
        roofNormal: roofPack.normalMap,
        roofRoughness: roofPack.roughnessMap,
        grass: grassPack.map,
        grassBump: grassPack.bumpMap,
        wallBump: makeWallBump(a),
        wallNormal: wallPbr.normalMap,
        wallRoughness: wallPbr.roughnessMap,
        tallNormal: tallPbr.normalMap,
        tallRoughness: tallPbr.roughnessMap,
        tallMetalness: tallPbr.metalnessMap,
        wood: woodPbr,
        metal: metalPbr,
        plastic: plasticPbr,
        rubber: rubberPbr,
        bark: barkPbr,
        paintFlakeNormal: makePaintFlakeNormal(a),
        fabricNormal: makeFabricNormal(a),
        wallBeige: makeBrickWall('#8d7863', a),
        wallWarm: makeBrickWall('#8b5f4c', a),
        wallBlueGrey: makeBrickWall('#5c6770', a),
        wallYellow: makeBrickWall('#a8873c', a),
        wallGreen: makeBrickWall('#4e7861', a),
        wallBlue: makeBrickWall('#446482', a),
        wallCoral: makeBrickWall('#9c564a', a),
        wallCream: makeBrickWall('#a69682', a),
        tallSlate: makeTallFacade('#4b5563', a),
        tallSand: makeTallFacade('#7a6b5a', a),
        tallTerra: makeTallFacade('#734d42', a),
        plate: makeLicensePlate(a),
        badgeFiat: makeUnoBadge('FIAT', '#1b3e78', '#f0f4f8', a),
        badgeUnoS: makeUnoBadge('UNO S', '#16181c', '#e8edf2', a),
        shopSign: makeSign('OFICINA DO UNO', 'MECÂNICA & MANUTENÇÃO', '#1e2024', '#f2b705', '#fff4d6', a),
        postoSign: makeSign('POSTO SOL', 'GASOLINA · AR · ÓLEO', '#16283d', '#f59e0b', '#fff6dc', a),
        mercadoSign: makeSign('MERCADO', 'LANCHES · PEÇAS · KIT', '#14532d', '#facc15', '#ffffff', a),
        bancoSign: makeSign('BANCO SOL', 'SAQUE · DEPÓSITO', '#1e293b', '#38bdf8', '#f8fafc', a),
        roupasSign: makeSign('LOJA ROUPAS', 'ESTILO & BONÉS', '#701a75', '#f472b6', '#fdf4ff', a),
        armasSign: makeSign('LOJA ARMAS', 'PISTOLA · DOZE · SMG', '#271212', '#ef4444', '#fef2f2', a),
        garagemSign: makeSign('GARAGEM', 'ESTACIONE & REPARE', '#27272a', '#fb923c', '#ffedd5', a),
        pegboard: makePegboard(a),
        contactShadow: makeContactShadow(),
        smokePuff: makeSmokePuff(),
        leafSpray: makeLeafSpray(),
        hazard: makeHazardStripe(a),
      };
    },
  };
})();
