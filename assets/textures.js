// Procedural CanvasTexture PBR Factory (Dark calibrated albedos for San Andreas sunset — never blown out!)
(function () {
  'use strict';

  function hash2(x, y, s) {
    let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) >>> 0;
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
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

  function makeAsphalt(aniso) {
    const s = 512;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const img = ctx.createImageData(s, s);
    const rimg = rctx.createImageData(s, s);

    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const g1 = hash2(x >> 2, y >> 2, 11);
        const g2 = hash2(x, y, 29);
        const macro = Math.sin(x * 0.025) * Math.cos(y * 0.021) * 0.5 + 0.5;
        // Dark weathered asphalt (value ~30..58) so sunset light never washes it out!
        const lum = Math.round(28 + macro * 13 + g1 * 12 + g2 * 10);
        const i = (y * s + x) * 4;
        img.data[i] = lum;
        img.data[i + 1] = lum + 1;
        img.data[i + 2] = lum + 3;
        img.data[i + 3] = 255;

        const rv = Math.round(192 + g2 * 45 - macro * 20);
        rimg.data[i] = rv;
        rimg.data[i + 1] = rv;
        rimg.data[i + 2] = rv;
        rimg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    rctx.putImageData(rimg, 0, 0);

    // Subtle worn dark tar cracks
    ctx.strokeStyle = 'rgba(12, 13, 16, 0.55)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 5; k++) {
      let cx = hash2(k, 1, 88) * s;
      let cy = hash2(k, 2, 88) * s;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let p = 0; p < 10; p++) {
        cx += (hash2(k * 20 + p, 3, 88) - 0.5) * 32;
        cy += (hash2(k * 20 + p, 4, 88) - 0.4) * 30;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    return {
      map: makeTex(c, 1, 1, true, aniso),
      roughnessMap: makeTex(r, 1, 1, false, aniso),
    };
  }

  function makeConcrete(aniso, darker) {
    const s = 512;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const r = makeCanvas(s, s);
    const rctx = r.getContext('2d');
    const img = ctx.createImageData(s, s);
    const rimg = rctx.createImageData(s, s);
    const baseVal = darker ? 74 : 112;
    const tiles = 4;

    for (let y = 0; y < s; y++) {
      const tv = ((y / s) * tiles) % 1;
      const row = Math.floor((y / s) * tiles);
      for (let x = 0; x < s; x++) {
        const tu = ((x / s) * tiles) % 1;
        const col = Math.floor((x / s) * tiles);
        const edge = Math.min(tu, 1 - tu, tv, 1 - tv);
        const joint = edge < 0.022 ? 0.58 : 0.85 + Math.min(1, edge / 0.14) * 0.15;
        const tileShade = (hash2(col, row, 71) - 0.5) * 16;
        const noise = (hash2(x >> 1, y >> 1, 53) - 0.5) * 18 + (hash2(x, y, 67) - 0.5) * 8;
        const lum = Math.max(24, Math.min(180, Math.round((baseVal + tileShade + noise) * joint)));
        const i = (y * s + x) * 4;
        img.data[i] = lum + 3;
        img.data[i + 1] = lum;
        img.data[i + 2] = lum - 4;
        img.data[i + 3] = 255;

        const rv = edge < 0.022 ? 245 : Math.round(188 + (hash2(x, y, 91) - 0.5) * 36);
        rimg.data[i] = rv;
        rimg.data[i + 1] = rv;
        rimg.data[i + 2] = rv;
        rimg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    rctx.putImageData(rimg, 0, 0);

    return {
      map: makeTex(c, 1, 1, true, aniso),
      roughnessMap: makeTex(r, 1, 1, false, aniso),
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
    ctx.fillStyle = '#6f3220';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 24) {
      ctx.fillStyle = 'rgba(20,8,4,0.34)';
      ctx.fillRect(0, y, s, 4);
      for (let x = 0; x < s; x += 18) {
        const t = hash2(x, y, 501);
        ctx.fillStyle = t > 0.5 ? 'rgba(180,95,55,0.28)' : 'rgba(60,22,12,0.25)';
        ctx.fillRect(x + 2, y + 4, 14, 18);
      }
    }
    return makeTex(c, 3, 2, true, aniso);
  }

  function makeGrass(aniso) {
    const s = 256;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const m = Math.sin(x * 0.05) * Math.cos(y * 0.045) * 0.5 + 0.5;
        const n = hash2(x, y, 707);
        const i = (y * s + x) * 4;
        const g = 58 + m * 24 + n * 18;
        img.data[i] = Math.round(g * 0.72);
        img.data[i + 1] = Math.round(g);
        img.data[i + 2] = Math.round(g * 0.42);
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return makeTex(c, 1, 1, true, aniso);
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

  window.UnoTex = {
    createAll: function (aniso) {
      const a = Math.min(4, aniso || 2);
      return {
        asphalt: makeAsphalt(a),
        concrete: makeConcrete(a, false),
        shopFloor: makeConcrete(a, true),
        roof: makeTileRoof(a),
        grass: makeGrass(a),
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
