(function (global) {
  'use strict';

  const PARTS = {
    bateria: ['Bateria', 80, 0x222222],
    vela: ['Velas', 60, 0xeeeeee],
    filtro: ['Filtro de ar', 40, 0xd9a441],
    correia: ['Correia dentada', 90, 0x111111],
    combustivel: ['Filtro de combustível', 35, 0xf1dfbd],
    radiador: ['Radiador', 150, 0x8899aa],
    pneu: ['Pneu dianteiro', 120, 0x151515]
  };

  const CARS = [
    { name: 'Fiat Uno 89 1.3 bordô, 2 portas', color: 0x641b24, scaleZ: 1, uno: true },
    { name: 'Gol 1.6 prata, 2 portas', color: 0xa6acb2, scaleZ: 1.07, uno: false },
    { name: 'Chevette 1.6 azul, 2 portas', color: 0x1e4c8a, scaleZ: 1.12, uno: false }
  ];

  function buildCar(scene, renderer, tex, specIdx, isMobile) {
    const spec = CARS[specIdx] || CARS[0];
    const uno = spec.uno;
    const bodyHex = spec.color;

    const root = new THREE.Group();
    scene.add(root);
    const carBody = new THREE.Group();
    carBody.scale.z = spec.scaleZ;
    root.add(carBody);

    // Reusable PBR Materials
    const paintBump = tex.makePaintBump(renderer);
    const plasticBump = tex.makePlasticBump(renderer);
    const leather = tex.makeLeatherTextures(renderer);
    const treadBump = tex.makeTireTreadBump(renderer);
    const rubberMatTex = tex.makeRubberMatTexture(renderer);

    const paintMat = new THREE.MeshPhysicalMaterial({
      color: bodyHex,
      roughness: uno ? 0.34 : 0.28,
      metalness: uno ? 0.24 : 0.44,
      clearcoat: uno ? 0.68 : 0.78,
      clearcoatRoughness: uno ? 0.22 : 0.18,
      bumpMap: paintBump,
      bumpScale: 0.002
    });

    const bayHex = uno ? 0x7e2a33 : bodyHex;
    const bayMat = new THREE.MeshStandardMaterial({ color: bayHex, roughness: 0.52, metalness: 0.18 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x1c1d20,
      roughness: 0.82,
      metalness: 0.06,
      bumpMap: plasticBump,
      bumpScale: 0.004
    });
    const dashMat = new THREE.MeshStandardMaterial({
      color: 0x25272b,
      roughness: 0.78,
      metalness: 0.05,
      bumpMap: plasticBump,
      bumpScale: 0.0035
    });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x151618, roughness: 0.92, metalness: 0.02 });
    const glossBlack = new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.18, metalness: 0.35 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e6ea, roughness: 0.18, metalness: 0.92 });
    const aluMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.38, metalness: 0.76 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x35383d, roughness: 0.48, metalness: 0.72 });
    const vinylMat = new THREE.MeshStandardMaterial({ color: 0x222327, roughness: 0.72, metalness: 0.04, bumpMap: plasticBump, bumpScale: 0.002 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9bc0d6,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const clusterGlass = new THREE.MeshPhysicalMaterial({
      color: 0xd8eaf2,
      roughness: 0.12,
      metalness: 0.0,
      transparent: true,
      opacity: 0.14,
      depthWrite: false
    });

    const addBox = (w, h, d, m, x, y, z, p, n, rx, ry, rz) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      o.position.set(x, y, z);
      if (rx) o.rotation.x = rx;
      if (ry) o.rotation.y = ry;
      if (rz) o.rotation.z = rz;
      const isMajor = Math.max(w, h, d) > 0.35;
      o.castShadow = !isMobile && isMajor;
      o.receiveShadow = !isMobile;
      if (n) o.userData.n = n;
      (p || carBody).add(o);
      return o;
    };

    const addCyl = (r, len, m, x, y, z, p, rz, rx, ry, segs) => {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, segs || (isMobile ? 12 : 18)), m);
      o.position.set(x, y, z);
      o.rotation.set(rx || 0, ry || 0, rz || 0);
      o.castShadow = false;
      o.receiveShadow = !isMobile;
      (p || carBody).add(o);
      return o;
    };

    const addBar = (a, b, m, t, p, n) => {
      const A = new THREE.Vector3(...a);
      const B = new THREE.Vector3(...b);
      const len = A.distanceTo(B);
      const o = new THREE.Mesh(new THREE.BoxGeometry(t, t, len), m);
      o.position.copy(A).add(B).multiplyScalar(0.5);
      o.lookAt((p || carBody).localToWorld(B.clone()));
      o.castShadow = true;
      if (n) o.userData.n = n;
      (p || carBody).add(o);
      return o;
    };

    const addPoly = (pts, x, m, p, n, depth) => {
      const s = new THREE.Shape();
      pts.forEach(([z, y], i) => (i ? s.lineTo(-z, y) : s.moveTo(-z, y)));
      const d = depth || 0.055;
      const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2 });
      const o = new THREE.Mesh(g, m);
      o.rotation.y = Math.PI / 2;
      o.position.x = x - d * 0.5;
      o.castShadow = true;
      o.receiveShadow = true;
      if (n) o.userData.n = n;
      (p || carBody).add(o);
      return o;
    };

    const addHose = (pts, r, col, p, rings) => {
      const cv = new THREE.CatmullRomCurve3(pts.map(a => new THREE.Vector3(...a)));
      const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.72, metalness: 0.05 });
      const o = new THREE.Mesh(new THREE.TubeGeometry(cv, isMobile ? 16 : 24, r, isMobile ? 6 : 8), m);
      o.castShadow = false;
      (p || carBody).add(o);
      for (let j = 1; j <= (rings || 0); j++) {
        const u = 0.16 + j * 0.085;
        if (u >= 0.96) continue;
        const t = new THREE.Mesh(new THREE.TorusGeometry(r * 1.06, 0.009, 5, 10), m);
        t.position.copy(cv.getPointAt(u));
        t.lookAt((p || carBody).localToWorld(cv.getPointAt(u).add(cv.getTangentAt(u))));
        (p || carBody).add(t);
      }
      return o;
    };

    const txMat = (key, fallback, rough, metal) => {
      const map = uno ? tex.makeTxTexture(key, renderer) : null;
      return new THREE.MeshStandardMaterial({
        color: map ? 0xffffff : fallback,
        map: map || null,
        roughness: rough !== undefined ? rough : 0.65,
        metalness: metal !== undefined ? metal : 0.1
      });
    };

    // Soft contact shadow directly under the car
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.55, 4.7),
      new THREE.MeshBasicMaterial({
        map: tex.makeContactShadow(renderer),
        transparent: true,
        opacity: 0.78,
        depthWrite: false
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.015;
    carBody.add(shadowPlane);

    // === 1. CHASSIS & LOWER FLOOR PAN ===
    addBox(1.48, 0.1, 3.35, rubberMat, 0, 0.34, 0);
    // Floor carpet & ribbed rubber mat inside cabin
    addBox(1.38, 0.02, 1.45, new THREE.MeshStandardMaterial({ color: 0x35373b, roughness: 0.95 }), 0, 0.4, 0.18);
    addBox(0.54, 0.012, 0.58, new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.88, bumpMap: rubberMatTex, bumpScale: 0.012 }), -0.37, 0.415, -0.2);
    addBox(0.52, 0.012, 0.58, new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.88, bumpMap: rubberMatTex, bumpScale: 0.012 }), 0.37, 0.415, -0.2);

    // === 2. SIDE BODY, WHEEL ARCHES, PILLARS & DOORS ===
    const doors = [];
    const wheelSpins = [];
    const wheelSteers = [];
    const mesh = {};
    const sideBlinkers = [];

    const makeWheel = (isFrontLeft) => {
      const steer = new THREE.Group();
      const spin = new THREE.Group();
      steer.add(spin);

      // Thick rubber tire with tread bump
      const tireMat = new THREE.MeshStandardMaterial({
        color: 0x16171a,
        roughness: 0.9,
        metalness: 0.03,
        bumpMap: treadBump,
        bumpScale: 0.012
      });
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.088, isMobile ? 10 : 12, isMobile ? 22 : 28), tireMat);
      tire.rotation.y = Math.PI / 2;
      tire.castShadow = !isMobile;
      tire.receiveShadow = !isMobile;
      spin.add(tire);

      // Rim outer barrel & lip (matte black alloy matching photo 1!)
      const rimMat = new THREE.MeshStandardMaterial({
        color: uno ? 0x191a1d : 0xa5acb2,
        roughness: uno ? 0.42 : 0.25,
        metalness: uno ? 0.55 : 0.82
      });
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 28, 1, true), rimMat);
      barrel.rotation.z = Math.PI / 2;
      spin.add(barrel);

      // Rim lip ring
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.016, 8, 32), rimMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.x = isFrontLeft ? -0.075 : 0; // positioned by caller below via outerSign
      // We'll build outer face using a passed sign in caller — instead keep symmetric on both sides!
      const lipL = lip.clone(); lipL.position.x = -0.076; spin.add(lipL);
      const lipR = lip.clone(); lipR.position.x = 0.076; spin.add(lipR);

      // Brake disc rotor (dark steel visible behind spokes!)
      const discMat = new THREE.MeshStandardMaterial({ color: 0x52565c, roughness: 0.48, metalness: 0.78 });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.025, 24), discMat);
      disc.rotation.z = Math.PI / 2;
      spin.add(disc);

      // Brake caliper (fixed to steering knuckle so it doesn't spin!)
      const cal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.07), new THREE.MeshStandardMaterial({ color: 0x62666c, roughness: 0.55, metalness: 0.5 }));
      cal.position.set(0, 0.05, 0.11);
      steer.add(cal);

      // Center hub + recessed dark bore
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.068, 0.15, 18), rimMat);
      hub.rotation.z = Math.PI / 2;
      spin.add(hub);
      const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.165, 14), rubberMat);
      bore.rotation.z = Math.PI / 2;
      spin.add(bore);

      // 4-bolt lug nuts on both outer planes
      for (let b = 0; b < 4; b++) {
        const a = b * Math.PI * 0.5 + 0.4;
        const lugL = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.022, 6), chromeMat);
        lugL.rotation.z = Math.PI / 2;
        lugL.position.set(-0.075, Math.sin(a) * 0.044, Math.cos(a) * 0.044);
        spin.add(lugL);
        const lugR = lugL.clone(); lugR.position.x = 0.075; spin.add(lugR);
      }

      // 7 pairs = 14 thin split alloy spokes (photo 1 exact!)
      for (let p = 0; p < 7; p++) {
        const baseA = (p / 7) * Math.PI * 2;
        for (const off of [-0.11, 0.11]) {
          const a = baseA + off;
          const sp = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.015, 0.15), rimMat);
          const midR = 0.125;
          sp.position.set(-0.062, Math.sin(a) * midR, Math.cos(a) * midR);
          sp.rotation.x = -a;
          sp.rotation.y = 0.06;
          spin.add(sp);
          const spR = sp.clone();
          spR.position.x = 0.062;
          spin.add(spR);
        }
      }

      return { steer, spin, tire, rimMat };
    };

    const cornerBlinkerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.makeAmberLens(renderer, false),
      roughness: 0.25,
      metalness: 0.05,
      emissive: 0xff7700,
      emissiveIntensity: 0
    });
    const sideBlinkerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.makeAmberLens(renderer, true),
      roughness: 0.24,
      metalness: 0.05,
      emissive: 0xff7700,
      emissiveIntensity: 0
    });

    for (const s of [-1, 1]) {
      const x = s * 0.76;

      // Front fender with wheel arch cutout
      addPoly([[-1.82, 0.44], [-1.52, 0.44], [-1.44, 0.67], [-1.18, 0.78], [-0.92, 0.67], [-0.84, 0.42], [-0.7, 0.42], [-0.7, 0.96], [-1.8, 0.85]], x, paintMat);
      // Rear quarter panel with wheel arch cutout
      addPoly([[0.5, 0.42], [0.85, 0.42], [0.92, 0.67], [1.18, 0.78], [1.44, 0.67], [1.52, 0.44], [1.82, 0.44], [1.82, 1.0], [0.5, 0.97]], x, paintMat);
      // Lower rocker panel
      addBox(0.06, 0.11, 1.24, paintMat, x, 0.39, -0.1);
      // Subtle lower body crease + silver accent pinstripe (seen in photo 12!)
      addBox(0.015, 0.014, 1.12, aluMat, x + s * 0.032, 0.56, -1.26);
      addBox(0.015, 0.014, 1.32, aluMat, x + s * 0.032, 0.56, 1.16);

      // Dark inner wheel well arches & coil spring struts visible above tires
      for (const wz of [-1.18, 1.18]) {
        const well = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.24, 18, 1, true, 0, Math.PI), rubberMat);
        well.rotation.z = Math.PI / 2;
        well.rotation.x = Math.PI / 2;
        well.position.set(s * 0.66, 0.45, wz);
        well.material = rubberMat.clone();
        well.material.side = THREE.DoubleSide;
        carBody.add(well);
        // Subtle coil spring detail
        addCyl(0.032, 0.22, darkMetal, s * 0.59, 0.62, wz, carBody);
      }

      // Rear side quarter glass
      const rg = addPoly([[0.55, 0.99], [1.55, 1.02], [1.44, 1.4], [0.55, 1.42]], x, glassMat, carBody, null, 0.012);
      rg.userData.g = 1;

      // Pillars (A, B, C) & rain gutter
      addBar([x, 0.96, -0.7], [s * 0.68, 1.44, -0.22], trimMat, 0.058);
      addBar([x, 0.97, 0.52], [s * 0.7, 1.44, 0.52], trimMat, 0.062);
      addBar([x, 1.0, 1.72], [s * 0.7, 1.44, 1.42], paintMat, 0.145);
      addBar([s * 0.7, 1.47, -0.22], [s * 0.7, 1.47, 1.42], trimMat, 0.036);

      // 3D Wedge Amber Side Repeater Blinker (photo 4: IMG_20261227_170254_23b15e98.jpg)
      const sbGroup = new THREE.Group();
      sbGroup.position.set(s * 0.798, 0.805, -0.89);
      addBox(0.018, 0.048, 0.088, rubberMat, 0, 0, 0, sbGroup);
      const lens = addBox(0.022, 0.036, 0.072, sideBlinkerMat, s * 0.01, 0, 0, sbGroup);
      sideBlinkers.push(lens);
      carBody.add(sbGroup);

      // Hinged door with handle, lock, rub strip, mirror & window
      const d = new THREE.Group();
      d.position.set(x, 0, -0.7);
      carBody.add(d);
      doors.push(d);
      addPoly([[0, 0.42], [1.2, 0.42], [1.2, 0.97], [0, 0.96]], 0, paintMat, d, 'porta');
      const dg = addPoly([[0.06, 0.99], [1.18, 1.0], [1.18, 1.41], [0.5, 1.41]], 0, glassMat, d, null, 0.012);
      dg.userData.g = 1;
      // Door rub strip & pinstripe
      addBox(0.022, 0.045, 1.18, trimMat, s * 0.035, 0.65, 0.6, d);
      addBox(0.015, 0.014, 1.16, aluMat, s * 0.034, 0.56, 0.6, d);
      // Black door handle + silver lock cylinder
      addBox(0.035, 0.048, 0.16, trimMat, s * 0.042, 0.86, 1.01, d, 'porta');
      const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.016, 12), chromeMat);
      lock.rotation.z = Math.PI / 2;
      lock.position.set(s * 0.039, 0.79, 1.05);
      d.add(lock);
      // Angular black side mirror (photo 5)
      addBox(0.07, 0.06, 0.14, trimMat, s * 0.05, 1.02, 0.12, d);
      addBox(0.16, 0.115, 0.09, trimMat, s * 0.15, 1.03, 0.08, d);
      addBox(0.14, 0.095, 0.01, chromeMat, s * 0.15, 1.03, 0.127, d);

      // Recessed Circular Black Locking Fuel Cap on LEFT rear quarter (photos 3 & 6!)
      if (s < 0) {
        const capGrp = new THREE.Group();
        capGrp.position.set(s * 0.794, 0.81, 1.38);
        // Dark square/round stamped recess bezel
        addBox(0.016, 0.165, 0.165, new THREE.MeshStandardMaterial({ color: 0x3b1218, roughness: 0.5 }), 0, 0, 0, capGrp);
        const outerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.07, 0.025, 22), trimMat);
        outerCap.rotation.z = Math.PI / 2;
        outerCap.position.x = -0.008;
        capGrp.add(outerCap);
        const keyCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 14), chromeMat);
        keyCyl.rotation.z = Math.PI / 2;
        keyCyl.position.x = -0.012;
        capGrp.add(keyCyl);
        addBox(0.034, 0.005, 0.022, rubberMat, -0.013, 0, 0, capGrp, null, 0.55);
        carBody.add(capGrp);
      }

      // Mount Front & Rear 3D Wheels
      for (const wz of [-1.18, 1.18]) {
        const isFL = s < 0 && wz < 0;
        const w = makeWheel(isFL);
        w.steer.position.set(s * 0.72, 0.33, wz);
        carBody.add(w.steer);
        wheelSpins.push(w.spin);
        if (wz < 0) wheelSteers.push(w.steer);
        if (isFL) {
          mesh.pneu = w.steer;
          w.steer.traverse(o => {
            if (o.isMesh) {
              o.userData.n = 'pneu';
              if (o.material && o.material.color) o.material.userData.c = o.material.color.getHex();
            }
          });
        }
      }
    }

    // Roof & windshield frame
    addBar([-0.68, 1.44, -0.22], [0.68, 1.44, -0.22], trimMat, 0.058);
    addBox(1.44, 0.07, 1.69, paintMat, 0, 1.465, 0.6);
    // Windshield
    const ws = addBox(1.4, 0.67, 0.014, glassMat, 0, 1.2, -0.46, carBody, null, 0.8);
    ws.castShadow = false;
    ws.userData.g = 1;
    // Cowl panel beneath windshield
    addBox(1.5, 0.05, 0.18, paintMat, 0, 0.96, -0.66);

    // Single articulated black windshield wiper arm & blade (photo 8 exact!)
    const wiperPivot = new THREE.Group();
    wiperPivot.position.set(0.18, 0.995, -0.68);
    wiperPivot.rotation.set(-0.75, 0, 0);
    const wiperArm = addBox(0.44, 0.018, 0.016, rubberMat, -0.22, 0.02, 0.01, wiperPivot);
    addBox(0.52, 0.024, 0.012, rubberMat, -0.36, 0.035, 0.02, wiperPivot);
    wiperArm.castShadow = false;
    carBody.add(wiperPivot);

    // === 3. FRONT FACE: GRILLE + 5 FIAT SLASHES + HEADLIGHTS + BLINKERS + BUMPER + PLATE (photo 9!) ===
    // Core support dark backing behind grille
    addBox(1.5, 0.36, 0.06, rubberMat, 0, 0.64, -1.8);
    // Matte black slatted grille frame
    addBox(0.76, 0.19, 0.05, trimMat, 0, 0.725, -1.835);
    for (let s = 0; s < 3; s++) {
      addBox(0.72, 0.016, 0.065, darkMetal, 0, 0.67 + s * 0.052, -1.848);
    }
    // Iconic 5 diagonal chrome/silver FIAT slashes in the center! (photo 9!)
    for (let i = -2; i <= 2; i++) {
      addBox(0.018, 0.14, 0.022, chromeMat, i * 0.056, 0.725, -1.878, carBody, null, 0, 0, -0.32);
    }
    // Blue rectangular FIAT badge lower right (driver side = -X!)
    const blueFiat = new THREE.Mesh(
      new THREE.PlaneGeometry(0.12, 0.044),
      new THREE.MeshStandardMaterial({ map: tex.makeBlueFiatBadge(renderer), roughness: 0.3, metalness: 0.35 })
    );
    blueFiat.position.set(-0.29, 0.655, -1.875);
    blueFiat.rotation.y = Math.PI;
    carBody.add(blueFiat);

    // Rectangular fluted glass headlights + glowing bulbs + SpotLight beams
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.makeHeadlightLens(renderer),
      roughness: 0.12,
      metalness: 0.1,
      emissive: 0xfff0c8,
      emissiveIntensity: 0
    });
    const headlightBeams = [];
    for (const s of [-1, 1]) {
      // Chrome housing
      addBox(0.28, 0.175, 0.06, darkMetal, s * 0.52, 0.73, -1.825);
      // Fluted lens
      const hl = new THREE.Mesh(new THREE.PlaneGeometry(0.255, 0.155), headlightMat);
      hl.position.set(s * 0.52, 0.73, -1.859);
      hl.rotation.y = Math.PI;
      carBody.add(hl);
      // Wrap-around amber corner blinker flanking headlight
      const cb = addBox(0.115, 0.165, 0.13, cornerBlinkerMat, s * 0.715, 0.73, -1.795);
      cb.castShadow = false;
      // Actual headlight beam SpotLight
      const spot = new THREE.SpotLight(0xfff1c9, 0, 26, 0.42, 0.55, 1.3);
      spot.position.set(s * 0.52, 0.73, -1.9);
      spot.target.position.set(s * 0.5, 0.2, -12);
      carBody.add(spot);
      carBody.add(spot.target);
      headlightBeams.push(spot);
    }

    // Wrap-around matte black plastic front bumper + lower cooling intake
    addBox(1.64, 0.23, 0.18, trimMat, 0, 0.48, -1.85);
    addBox(0.86, 0.07, 0.04, rubberMat, 0, 0.4, -1.935);
    for (const s of [-1, 1]) {
      addBox(0.08, 0.22, 0.28, trimMat, s * 0.79, 0.48, -1.74);
    }

    // Front Brazilian License Plate RS-GUAÍBA ICZ-7607
    const plateMat = new THREE.MeshStandardMaterial({
      map: tex.makePlateTexture(renderer, 'RS - GUAÍBA', 'ICZ-7607'),
      roughness: 0.46,
      metalness: 0.35
    });
    const plateF = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.135), plateMat);
    plateF.position.set(0, 0.49, -1.946);
    plateF.rotation.y = Math.PI;
    carBody.add(plateF);

    // === 4. REAR END: HATCH, TRI-COLOR TAILLIGHTS, BUMPER, PLATE, EXHAUST, YELLOW TOOL CASE (photo 3!) ===
    const tampa = new THREE.Group();
    tampa.position.set(0, 1.45, 1.44);
    carBody.add(tampa);
    addBox(1.48, 0.44, 0.055, paintMat, 0, -0.66, 0.36, tampa, 'tampa');
    const vg = addBox(1.28, 0.5, 0.014, glassMat, 0, -0.23, 0.19, tampa, null, -0.69);
    vg.userData.g = 1;
    vg.castShadow = false;
    for (const s of [-1, 1]) {
      addBar([s * 0.69, 0, 0], [s * 0.72, -0.46, 0.37], paintMat, 0.09, tampa);
    }
    // Rear plate & key lock on hatch
    const plateR = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.135), plateMat);
    plateR.position.set(0, -0.67, 0.392);
    tampa.add(plateR);
    addCyl(0.016, 0.025, chromeMat, 0, -0.53, 0.395, tampa, 0, Math.PI / 2);
    // Chrome "Uno" script badge on right side of hatch
    if (uno) {
      const ub = new THREE.Mesh(
        new THREE.PlaneGeometry(0.22, 0.068),
        new THREE.MeshStandardMaterial({ map: tex.makeUnoRearBadge(renderer), transparent: true, roughness: 0.25, metalness: 0.85 })
      );
      ub.position.set(0.46, -0.52, 0.392);
      tampa.add(ub);
    }

    // 3D Tri-color Ribbed Rear Taillights (left & right) with independent emissive overlays!
    const tailBrakeOverlays = [];
    const tailBlinkOverlays = [];
    const tailRevOverlays = [];
    for (const s of [-1, 1]) {
      addBox(0.29, 0.29, 0.06, trimMat, s * 0.61, 0.77, 1.815);
      const tlMat = new THREE.MeshStandardMaterial({
        map: tex.makeTaillightTexture(renderer, s),
        roughness: 0.26,
        metalness: 0.08
      });
      const tl = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.27), tlMat);
      tl.position.set(s * 0.61, 0.77, 1.848);
      carBody.add(tl);

      // Glow overlays for brake/tail, amber turn signal, and white reverse light
      const brakeOv = new THREE.Mesh(
        new THREE.PlaneGeometry(0.25, 0.145),
        new THREE.MeshBasicMaterial({ color: 0xff2211, transparent: true, opacity: 0 })
      );
      brakeOv.position.set(s * 0.61, 0.715, 1.851);
      carBody.add(brakeOv);
      tailBrakeOverlays.push(brakeOv);

      const blinkOv = new THREE.Mesh(
        new THREE.PlaneGeometry(0.12, 0.105),
        new THREE.MeshBasicMaterial({ color: 0xff9900, transparent: true, opacity: 0 })
      );
      blinkOv.position.set(s * 0.675, 0.845, 1.851);
      carBody.add(blinkOv);
      tailBlinkOverlays.push(blinkOv);

      const revOv = new THREE.Mesh(
        new THREE.PlaneGeometry(0.12, 0.105),
        new THREE.MeshBasicMaterial({ color: 0xfff8dc, transparent: true, opacity: 0 })
      );
      revOv.position.set(s * 0.545, 0.845, 1.851);
      carBody.add(revOv);
      tailRevOverlays.push(revOv);
    }

    // Wrap-around rear bumper & exhaust tailpipe
    addBox(1.64, 0.23, 0.18, trimMat, 0, 0.48, 1.85);
    for (const s of [-1, 1]) {
      addBox(0.08, 0.22, 0.28, trimMat, s * 0.79, 0.48, 1.74);
    }
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.28, 14), darkMetal);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(-0.48, 0.34, 1.86);
    carBody.add(exhaust);
    const exhaustHole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 12), rubberMat);
    exhaustHole.rotation.x = Math.PI / 2;
    exhaustHole.position.set(-0.48, 0.34, 1.99);
    carBody.add(exhaustHole);

    // Parcel shelf + Easter egg yellow plastic tool case inside rear window (photo 3!)
    addBox(1.38, 0.045, 0.56, trimMat, 0, 0.89, 1.44);
    addBox(0.42, 0.14, 0.28, new THREE.MeshStandardMaterial({ color: 0xe6b81c, roughness: 0.45, metalness: 0.05 }), 0.26, 0.985, 1.44);

    // === 5. SEATS & INTERIOR ===
    for (const x of [-0.37, 0.37]) {
      // Cushion + side bolsters
      addBox(0.46, 0.15, 0.5, vinylMat, x, 0.54, 0.24, carBody, 'banco');
      addBox(0.07, 0.19, 0.48, vinylMat, x - 0.24, 0.57, 0.24, carBody, 'banco');
      addBox(0.07, 0.19, 0.48, vinylMat, x + 0.24, 0.57, 0.24, carBody, 'banco');
      // Backrest + headrest
      addBox(0.5, 0.62, 0.13, vinylMat, x, 0.89, 0.54, carBody, 'banco', -0.09);
      addBox(0.24, 0.18, 0.1, vinylMat, x, 1.29, 0.57, carBody, 'banco');
      addCyl(0.012, 0.12, chromeMat, x - 0.06, 1.2, 0.56, carBody);
      addCyl(0.012, 0.12, chromeMat, x + 0.06, 1.2, 0.56, carBody);
    }
    // Red seatbelt buckle receivers between seats (photo 11!)
    const buckleMat = new THREE.MeshStandardMaterial({ color: 0xd12626, roughness: 0.45 });
    addBox(0.04, 0.08, 0.06, buckleMat, -0.09, 0.58, 0.32, carBody);
    addBox(0.04, 0.08, 0.06, buckleMat, 0.09, 0.58, 0.32, carBody);
    // Rear bench
    addBox(1.36, 0.18, 0.44, vinylMat, 0, 0.55, 0.96);
    addBox(1.36, 0.56, 0.14, vinylMat, 0, 0.86, 1.15);

    // === 6. ICONIC FIAT UNO "SATÉLITE" DASHBOARD & INTERACTIVE COCKPIT (photos 2, 7, 10, 11!) ===
    // Main molded top dash + wide full-width lower parcel shelf
    addBox(1.44, 0.16, 0.36, dashMat, 0, 0.94, -0.5);
    addBox(1.44, 0.04, 0.24, dashMat, 0, 0.77, -0.44);
    addBox(1.44, 0.18, 0.05, dashMat, 0, 0.85, -0.58);
    // Left air vent louver + tiny yellow figurine Easter egg (photo 7!)
    addBox(0.11, 0.09, 0.04, rubberMat, -0.66, 0.94, -0.32);
    addBox(0.025, 0.045, 0.025, new THREE.MeshStandardMaterial({ color: 0xf2c81b, roughness: 0.4 }), -0.66, 0.99, -0.31);
    // Center heater/radio console below parcel shelf
    addBox(0.32, 0.22, 0.08, dashMat, 0.02, 0.78, -0.34);
    addBox(0.24, 0.07, 0.02, glossBlack, 0.02, 0.82, -0.298);
    for (let k = -1; k <= 1; k++) {
      addBox(0.05, 0.025, 0.025, aluMat, 0.02 + k * 0.075, 0.73, -0.295);
    }

    // Hooded instrument cluster bezel (photo 2!)
    const clusterGrp = new THREE.Group();
    clusterGrp.position.set(-0.37, 1.055, -0.4);
    carBody.add(clusterGrp);
    addBox(0.49, 0.22, 0.14, dashMat, 0, 0, 0, clusterGrp);
    addBox(0.51, 0.03, 0.2, dashMat, 0, 0.115, 0.03, clusterGrp); // top hood overhang
    addBox(0.03, 0.22, 0.19, dashMat, -0.24, 0, 0.025, clusterGrp);
    addBox(0.03, 0.22, 0.19, dashMat, 0.24, 0, 0.025, clusterGrp);

    // Dynamic Cluster CanvasTexture
    const cluster = tex.createClusterCanvas(renderer);
    const dialPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.44, 0.19),
      new THREE.MeshBasicMaterial({ map: cluster.tex })
    );
    dialPlane.position.set(0, -0.002, 0.072);
    clusterGrp.add(dialPlane);

    // Physical 3D Speedometer Needle (left side center mapped from 1024x440 canvas: cx=248/1024, cy=236/440)
    const spdPivot = new THREE.Group();
    spdPivot.position.set(-0.113, -0.009, 0.077);
    clusterGrp.add(spdPivot);
    const needleMat = new THREE.MeshBasicMaterial({ color: 0xf4f0dc });
    const spdNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.068, 0.003), needleMat);
    spdNeedle.position.y = 0.029;
    spdPivot.add(spdNeedle);
    const spdCap = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.005, 14), rubberMat);
    spdCap.rotation.x = Math.PI / 2;
    spdPivot.add(spdCap);

    // Physical 3D Fuel Gauge Needle (bottom-right: fx=815/1024, fy=368/440)
    const fuelPivot = new THREE.Group();
    fuelPivot.position.set(0.13, -0.066, 0.077);
    clusterGrp.add(fuelPivot);
    const fuelNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.032, 0.0025), needleMat);
    fuelNeedle.position.y = 0.015;
    fuelPivot.add(fuelNeedle);

    // Glossy clear cluster cover glass
    const cg = new THREE.Mesh(new THREE.PlaneGeometry(0.445, 0.195), clusterGlass);
    cg.position.set(0, 0, 0.085);
    cg.userData.g = 1;
    clusterGrp.add(cg);

    // Left Satellite Switch Pod (photo 10: hazard red triangle + headlight rocker!)
    const leftPod = new THREE.Group();
    leftPod.position.set(-0.65, 1.035, -0.32);
    leftPod.rotation.y = 0.18;
    carBody.add(leftPod);
    addBox(0.095, 0.175, 0.085, dashMat, 0, 0, 0, leftPod);
    const hazardBtn = addBox(0.046, 0.036, 0.028, new THREE.MeshStandardMaterial({ color: 0xb82424, roughness: 0.4 }), -0.012, 0.056, 0.046, leftPod, 'pisca_alerta');
    const lightSwitch = addBox(0.046, 0.042, 0.028, new THREE.MeshStandardMaterial({ color: 0x383c42, roughness: 0.45 }), 0.012, 0.0, 0.046, leftPod, 'farol');
    addBox(0.038, 0.046, 0.024, new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.5 }), 0.0, -0.054, 0.044, leftPod, 'farol');

    // Right Satellite Switch Pod (wiper + rear defroster!)
    const rightPod = new THREE.Group();
    rightPod.position.set(-0.09, 1.035, -0.32);
    rightPod.rotation.y = -0.18;
    carBody.add(rightPod);
    addBox(0.095, 0.175, 0.085, dashMat, 0, 0, 0, rightPod);
    const wiperSwitch = addBox(0.046, 0.042, 0.028, new THREE.MeshStandardMaterial({ color: 0x383c42, roughness: 0.45 }), 0, 0.042, 0.046, rightPod, 'limpador');
    const defSwitch = addBox(0.046, 0.038, 0.028, new THREE.MeshStandardMaterial({ color: 0x3a352c, roughness: 0.45 }), 0, -0.025, 0.046, rightPod, 'desemb');

    // Steering Column + Turn Signal Stalk + 3D Turning Ignition Key!
    const colGrp = new THREE.Group();
    colGrp.position.set(-0.37, 0.91, -0.27);
    colGrp.rotation.x = -0.32;
    carBody.add(colGrp);
    addBox(0.11, 0.1, 0.22, dashMat, 0, 0, -0.02, colGrp);

    // Left Turn Signal Stalk
    const stalk = new THREE.Group();
    stalk.position.set(-0.06, 0.0, 0.03);
    colGrp.add(stalk);
    addCyl(0.011, 0.14, rubberMat, -0.07, 0, 0, stalk, Math.PI / 2);
    const stalkTip = addCyl(0.016, 0.04, rubberMat, -0.14, 0, 0, stalk, Math.PI / 2);
    stalkTip.userData.n = 'seta';

    // 3D Ignition Key Cylinder & Turning Key (right side of steering column!)
    const keyCyl = new THREE.Group();
    keyCyl.position.set(0.072, -0.01, 0.02);
    keyCyl.rotation.y = Math.PI / 2;
    colGrp.add(keyCyl);
    addCyl(0.022, 0.03, chromeMat, 0, 0, 0, keyCyl, 0, Math.PI / 2);
    const keyPivot = new THREE.Group();
    keyPivot.position.set(0, 0, 0.018);
    keyCyl.add(keyPivot);
    const keyBlade = addBox(0.006, 0.018, 0.032, aluMat, 0, 0, 0.014, keyPivot, 'chave');
    const keyHead = addBox(0.014, 0.036, 0.034, rubberMat, 0, 0, 0.042, keyPivot, 'chave');
    const keyTag = addBox(0.016, 0.012, 0.012, new THREE.MeshStandardMaterial({ color: 0x183f8f, roughness: 0.4 }), 0, 0.008, 0.056, keyPivot, 'chave');
    keyBlade.castShadow = false; keyHead.castShadow = false; keyTag.castShadow = false;

    // 3D Aftermarket Sporty Fiat Steering Wheel (perforated grips + gloss black trim + Italian flag + chrome FIAT emblem!)
    const wheelPivot = new THREE.Group();
    wheelPivot.position.set(-0.37, 0.94, -0.13);
    wheelPivot.rotation.x = -0.32;
    carBody.add(wheelPivot);

    const rimLeatherMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: leather.map,
      bumpMap: leather.bumpMap,
      bumpScale: 0.005,
      roughness: 0.65,
      metalness: 0.08
    });
    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.023, 14, 36), rimLeatherMat);
    wheelRim.userData.n = 'volante';
    wheelPivot.add(wheelRim);

    // Sculpted 3 gloss-black spokes
    const spL = addBox(0.11, 0.038, 0.024, glossBlack, -0.1, -0.015, 0.006, wheelPivot, 'volante', 0, 0, 0.14);
    const spR = addBox(0.11, 0.038, 0.024, glossBlack, 0.1, -0.015, 0.006, wheelPivot, 'volante', 0, 0, -0.14);
    const spB = addBox(0.046, 0.11, 0.024, glossBlack, 0, -0.108, 0.006, wheelPivot, 'volante');
    spL.castShadow = false; spR.castShadow = false; spB.castShadow = false;

    // Italian tri-color strip at bottom spoke (photo 7 & 10 exact!)
    addBox(0.014, 0.012, 0.027, new THREE.MeshBasicMaterial({ color: 0x1e8f3e }), -0.014, -0.145, 0.007, wheelPivot);
    addBox(0.014, 0.012, 0.027, new THREE.MeshBasicMaterial({ color: 0xf4f4f4 }), 0.0, -0.145, 0.007, wheelPivot);
    addBox(0.014, 0.012, 0.027, new THREE.MeshBasicMaterial({ color: 0xd92626 }), 0.014, -0.145, 0.007, wheelPivot);

    // Central raised airbag pad + round chrome/red FIAT horn emblem!
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.082, 0.048, 22), dashMat);
    pad.rotation.x = Math.PI / 2;
    pad.position.z = 0.014;
    pad.userData.n = 'buzina';
    wheelPivot.add(pad);
    const fiatDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.033, 24),
      new THREE.MeshStandardMaterial({ map: tex.makeFiatBadge(renderer), roughness: 0.22, metalness: 0.65 })
    );
    fiatDisc.position.z = 0.04;
    fiatDisc.userData.n = 'buzina';
    wheelPivot.add(fiatDisc);

    // 3D Gear Shifter with Accordion Boot + Red/Black Knob + H-pattern Cap (photo 11!)
    const shifterBase = new THREE.Group();
    shifterBase.position.set(0.0, 0.42, -0.05);
    carBody.add(shifterBase);
    // Rubber accordion boot rings
    for (let r = 0; r < 4; r++) {
      const boot = new THREE.Mesh(new THREE.TorusGeometry(0.055 - r * 0.008, 0.012, 8, 16), rubberMat);
      boot.rotation.x = Math.PI / 2;
      boot.position.y = 0.02 + r * 0.022;
      shifterBase.add(boot);
    }
    const shifterPivot = new THREE.Group();
    shifterPivot.position.set(0, 0.03, 0);
    shifterBase.add(shifterPivot);
    addCyl(0.011, 0.25, chromeMat, 0, 0.13, 0, shifterPivot);
    // Chunky black & red aftermarket knob
    const knobLower = new THREE.Mesh(new THREE.SphereGeometry(0.034, 16, 12), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.35, metalness: 0.1 }));
    knobLower.scale.set(0.95, 1.15, 1.0);
    knobLower.position.y = 0.27;
    knobLower.userData.n = 'marcha';
    shifterPivot.add(knobLower);
    const knobBand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.026, 16), rubberMat);
    knobBand.position.y = 0.285;
    knobBand.userData.n = 'marcha';
    shifterPivot.add(knobBand);
    const hCap = new THREE.Mesh(
      new THREE.CircleGeometry(0.022, 18),
      new THREE.MeshStandardMaterial({ map: tex.makeShiftCapTexture(renderer), roughness: 0.35, metalness: 0.3 })
    );
    hCap.rotation.x = -Math.PI / 2;
    hCap.position.y = 0.312;
    hCap.userData.n = 'marcha';
    shifterPivot.add(hCap);

    // 3D Handbrake Lever with chrome button (photo 11!)
    const hbPivot = new THREE.Group();
    hbPivot.position.set(0.0, 0.43, 0.34);
    carBody.add(hbPivot);
    addBox(0.034, 0.045, 0.28, trimMat, 0, 0.02, -0.14, hbPivot, 'freio_mao');
    addCyl(0.01, 0.028, chromeMat, 0, 0.02, -0.288, hbPivot, 0, Math.PI / 2);

    // 3D Pedals (Clutch, Brake, Gas)
    const pedalClutch = addBox(0.055, 0.075, 0.014, rubberMat, -0.5, 0.54, -0.5, carBody, null, -0.35);
    const pedalBrake = addBox(0.055, 0.075, 0.014, rubberMat, -0.38, 0.54, -0.5, carBody, null, -0.35);
    const pedalGas = addBox(0.045, 0.11, 0.014, rubberMat, -0.27, 0.53, -0.51, carBody, null, -0.35);

    // === 7. HINGED HOOD WITH 18 RECESSED LOUVER VENTS (photo 8!) ===
    const hood = new THREE.Group();
    hood.position.set(0, 0.98, -0.75);
    carBody.add(hood);
    const hoodSlab = addBox(1.52, 0.045, 1.1, paintMat, 0, -0.07, -0.54, hood, 'capo', -0.115);
    for (let j = -8; j <= 9; j++) {
      const slot = addBox(0.018, 0.008, 0.125, rubberMat, j * 0.031 - 0.015, 0.024, 0.34, hoodSlab, 'capo');
      slot.castShadow = false;
    }
    // Tiny black windshield washer nozzle
    addBox(0.026, 0.014, 0.02, rubberMat, 0.02, 0.026, 0.45, hoodSlab, 'capo');

    // === 8. DETAILED 3D WORKING ENGINE BAY (preserving TX.* photos + real spinning pulleys & fan!) ===
    const engineGroup = new THREE.Group();
    carBody.add(engineGroup);

    const mkPart = n => {
      const o = new THREE.Group();
      engineGroup.add(o);
      mesh[n] = o;
      return o;
    };

    // Inner fenders, strut towers, firewall, front radiator support
    for (const s of [-1, 1]) {
      addBox(0.08, 0.34, 1.05, bayMat, s * 0.7, 0.64, -1.22, engineGroup);
      addCyl(0.13, 0.2, bayMat, s * 0.58, 0.73, -0.95, engineGroup);
      addCyl(0.09, 0.03, darkMetal, s * 0.58, 0.845, -0.95, engineGroup);
      addCyl(0.025, 0.08, chromeMat, s * 0.58, 0.88, -0.95, engineGroup);
    }
    addBox(1.45, 0.45, 0.05, new THREE.MeshStandardMaterial({ color: 0x3b2a28, roughness: 0.78 }), 0, 0.7, -0.68, engineGroup);
    addBox(1.45, 0.07, 0.09, bayMat, 0, 0.78, -1.76, engineGroup);
    addBox(0.46, 0.3, 0.14, bayMat, -0.02, 0.83, -0.77, engineGroup);
    addCyl(0.06, 0.32, new THREE.MeshStandardMaterial({ color: 0x1f9a55, roughness: 0.3, transparent: true, opacity: 0.75 }), 0, 1.0, -0.8, engineGroup, 1.4);

    // Engine block & Fiat Fiasa cam cover (vibrates gently when engine running!)
    const blockGroup = new THREE.Group();
    engineGroup.add(blockGroup);
    addBox(0.62, 0.24, 0.34, new THREE.MeshStandardMaterial({ color: 0x56524d, roughness: 0.72, metalness: 0.55 }), -0.05, 0.54, -1.22, blockGroup);
    addBox(0.54, 0.1, 0.22, new THREE.MeshStandardMaterial({ color: 0x6b4a35, roughness: 0.62, metalness: 0.35 }), -0.14, 0.71, -1.18, blockGroup);
    if (uno) {
      const cb = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.2), txMat('cabecote', 0x6b4a35, 0.55, 0.3));
      cb.position.set(-0.14, 0.763, -1.18);
      cb.rotation.x = -Math.PI / 2;
      blockGroup.add(cb);
    }
    addCyl(0.035, 0.05, trimMat, -0.32, 0.79, -1.18, blockGroup);
    addCyl(0.055, 0.025, chromeMat, -0.32, 0.825, -1.18, blockGroup);

    // Air cleaner round housing lid (TX.tampaFiltro)
    const lidMat = uno ? txMat('tampaFiltro', 0x202022, 0.55, 0.1) : trimMat;
    addCyl(0.17, 0.12, [trimMat, lidMat, trimMat], 0.07, 0.83, -1.3, blockGroup);
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI / 4;
      addBox(0.014, 0.125, 0.048, rubberMat, 0.07 + Math.sin(a) * 0.165, 0.83, -1.3 + Math.cos(a) * 0.165, blockGroup, null, 0, a);
    }
    addHose([[0.07, 0.86, -1.15], [0.12, 0.91, -0.99], [0.3, 0.92, -1], [0.55, 0.9, -1.08], [0.57, 0.82, -1.28]], 0.052, 0x202022, blockGroup, 7);

    // PART 1: filtro (FRAM air filter canister)
    const f = mkPart('filtro');
    addCyl(0.14, 0.27, trimMat, 0.53, 0.76, -1.38, f);
    addCyl(0.146, 0.042, darkMetal, 0.53, 0.83, -1.38, f);
    if (uno) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.143, 0.143, 0.13, 24, 1, true, Math.PI - 0.9, 1.8), txMat('fram', 0xd9a441, 0.5, 0.05));
      l.position.set(0.53, 0.73, -1.38);
      f.add(l);
    }
    addHose([[0.53, 0.9, -1.38], [0.42, 0.9, -1.42], [0.39, 0.8, -1.55], [0.45, 0.68, -1.66]], 0.036, 0x222224, engineGroup);

    // PART 2: bateria
    const b = mkPart('bateria');
    addBox(0.22, 0.18, 0.31, rubberMat, 0.34, 0.77, -0.9, b);
    if (uno) {
      const bt = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.3), txMat('bateria', 0x222222, 0.5, 0.1));
      bt.position.set(0.34, 0.862, -0.9);
      bt.rotation.x = -Math.PI / 2;
      b.add(bt);
    }
    addCyl(0.018, 0.045, chromeMat, 0.4, 0.875, -0.77, b);
    addCyl(0.018, 0.045, chromeMat, 0.28, 0.875, -0.77, b);
    addHose([[0.4, 0.89, -0.77], [0.5, 0.86, -0.85], [0.55, 0.7, -1.0]], 0.012, 0xc01515, engineGroup);

    // PART 3: vela (distributor + 4 spark plug wires)
    const v = mkPart('vela');
    addCyl(0.06, 0.09, trimMat, -0.02, 0.77, -1.01, v);
    for (let j = 0; j < 4; j++) {
      addHose([[-0.05 + j * 0.025, 0.82, -1.01], [-0.3 + j * 0.11, 0.9, -1.05], [-0.3 + j * 0.11, 0.74, -1.12]], 0.011, 0x28282c, v);
      addCyl(0.014, 0.05, new THREE.MeshStandardMaterial({ color: 0xefefef, roughness: 0.3 }), -0.3 + j * 0.11, 0.73, -1.12, v);
    }

    // PART 4: combustivel (inline translucent fuel filter)
    const c = mkPart('combustivel');
    addCyl(0.042, 0.13, new THREE.MeshStandardMaterial({ color: 0xf1dfbd, roughness: 0.3, transparent: true, opacity: 0.88 }), 0.27, 0.86, -1.26, c, 0, 1.2);
    addHose([[0.27, 0.87, -1.2], [0.24, 0.9, -1.08], [0.1, 0.85, -1.05]], 0.011, 0xd8c23a, engineGroup);
    addHose([[0.27, 0.84, -1.33], [0.24, 0.79, -1.46], [0.1, 0.74, -1.45]], 0.011, 0xd8c23a, engineGroup);

    // PART 5: correia (animated spinning pulleys + toothed belt!)
    const k = mkPart('correia');
    const pulleys = [];
    [[0.56, -1.22, 0.11], [0.74, -1.2, 0.072]].forEach(([py, pz, pr]) => {
      const pGrp = new THREE.Group();
      pGrp.position.set(0.32, py, pz);
      k.add(pGrp);
      const disc = addCyl(pr, 0.05, aluMat, 0, 0, 0, pGrp, Math.PI / 2);
      disc.castShadow = false;
      // Spoke bar so rotation is visibly unmistakable!
      addBox(0.058, pr * 1.4, 0.018, darkMetal, 0, 0, 0, pGrp);
      addBox(0.058, 0.018, pr * 1.4, darkMetal, 0, 0, 0, pGrp);
      const t = new THREE.Mesh(new THREE.TorusGeometry(pr, 0.018, 8, 24), rubberMat);
      t.rotation.y = Math.PI / 2;
      pGrp.add(t);
      pulleys.push(pGrp);
    });

    // PART 6: radiador (core + spinning electric cooling fan!)
    const r = mkPart('radiador');
    addBox(0.62, 0.3, 0.06, darkMetal, -0.24, 0.63, -1.68, r);
    addBox(0.64, 0.045, 0.1, trimMat, -0.24, 0.8, -1.67, r);
    const fanPivot = new THREE.Group();
    fanPivot.position.set(-0.24, 0.63, -1.61);
    r.add(fanPivot);
    addCyl(0.04, 0.03, rubberMat, 0, 0, 0, fanPivot, 0, Math.PI / 2);
    for (let bl = 0; bl < 4; bl++) {
      const a = bl * Math.PI * 0.5;
      const blade = addBox(0.035, 0.12, 0.01, rubberMat, Math.sin(a) * 0.075, Math.cos(a) * 0.075, 0, fanPivot, null, 0.25, 0, -a);
      blade.castShadow = false;
    }

    // Extra engine bay details (brake booster, expansion tank, washer bottle, hoses)
    addHose([[-0.43, 0.72, -1.2], [-0.55, 0.82, -1.28], [-0.58, 0.8, -1.55], [-0.5, 0.77, -1.66]], 0.033, 0x1a1a1a, engineGroup);
    addBox(0.16, 0.09, 0.1, new THREE.MeshStandardMaterial({ color: 0x9b9488, roughness: 0.6, metalness: 0.5 }), -0.42, 0.71, -1.2, engineGroup);
    addBox(0.2, 0.24, 0.16, new THREE.MeshStandardMaterial({ color: 0xe8eef0, roughness: 0.35, transparent: true, opacity: 0.85 }), -0.43, 0.88, -0.84, engineGroup);
    addCyl(0.11, 0.09, trimMat, -0.42, 0.8, -1.02, engineGroup, 0, Math.PI / 2);
    addCyl(0.06, 0.09, new THREE.MeshStandardMaterial({ color: 0xe8e4cc, roughness: 0.4 }), -0.62, 0.76, -1.6, engineGroup);
    addCyl(0.045, 0.04, new THREE.MeshStandardMaterial({ color: 0xf2c400, roughness: 0.45 }), -0.62, 0.825, -1.6, engineGroup);
    addHose([[0.38, 0.86, -0.77], [0.1, 0.82, -0.86], [-0.3, 0.85, -0.9], [-0.6, 0.82, -1.1]], 0.007, 0xc01515, engineGroup);
    addHose([[0.6, 0.8, -0.8], [0.64, 0.82, -1.2], [0.6, 0.75, -1.6]], 0.007, 0x1f9a55, engineGroup);

    // Tag all engine bay repairable parts & cache base material colors
    for (const n in PARTS) {
      if (n === 'pneu') continue;
      mesh[n].traverse(o => {
        if (o.isMesh) {
          o.userData.n = n;
          if (o.material) {
            [].concat(o.material).forEach(m => {
              if (m.color && m.userData.c === undefined) m.userData.c = m.color.getHex();
            });
          }
        }
      });
    }

    // === 9. VISUAL EXHAUST / STEAM PARTICLES ===
    const puffs = [];
    const puffGeo = new THREE.SphereGeometry(0.08, 8, 6);
    for (let i = 0; i < 28; i++) {
      const pm = new THREE.MeshBasicMaterial({ color: 0xd8dce0, transparent: true, opacity: 0, depthWrite: false });
      const puff = new THREE.Mesh(puffGeo, pm);
      puff.visible = false;
      scene.add(puff);
      puffs.push({ mesh: puff, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, steam: false });
    }
    let puffIdx = 0;
    const _spawnPos = new THREE.Vector3();

    function spawnPuff(localX, localY, localZ, color, isSteam, speedScale) {
      const p = puffs[puffIdx++ % puffs.length];
      _spawnPos.set(localX, localY, localZ);
      carBody.localToWorld(_spawnPos);
      p.mesh.position.copy(_spawnPos);
      p.mesh.scale.setScalar(isSteam ? 1.1 : 0.7);
      p.mesh.material.color.setHex(color);
      p.mesh.material.opacity = isSteam ? 0.42 : 0.28;
      p.mesh.visible = true;
      p.life = 0;
      p.maxLife = isSteam ? 1.5 : 0.9;
      p.vx = (Math.random() - 0.5) * 0.35;
      p.vy = (isSteam ? 0.85 : 0.25) + Math.random() * 0.2;
      p.vz = (isSteam ? 0 : 0.55) * (speedScale || 1);
      p.steam = isSteam;
    }

    function updateParticles(dt) {
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        if (!p.mesh.visible) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.mesh.visible = false;
          continue;
        }
        const t = p.life / p.maxLife;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const s = (p.steam ? 1.1 : 0.7) + t * (p.steam ? 2.4 : 1.6);
        p.mesh.scale.setScalar(s);
        p.mesh.material.opacity = (1 - t) * (p.steam ? 0.38 : 0.26);
      }
    }

    function partMats(n) {
      const a = [];
      if (!mesh[n]) return a;
      mesh[n].traverse(o => {
        if (o.material) a.push(...[].concat(o.material));
      });
      return a;
    }

    // Classic 1989 Fiat Uno black rubber windshield base & rear hatch lip trim + mudflap accents
    addBox(1.48, 0.028, 0.03, rubberMat, 0, 0.99, -0.68, carBody);
    addBox(1.48, 0.028, 0.03, rubberMat, 0, 1.445, -0.22, carBody);
    addBox(1.66, 0.022, 0.028, rubberMat, 0, 0.56, -1.94, carBody);
    addBox(1.66, 0.022, 0.028, rubberMat, 0, 0.56, 1.94, carBody);
    for (const s of [-1, 1]) {
      addBox(0.18, 0.14, 0.02, rubberMat, s * 0.7, 0.24, 1.48, carBody);
    }

    const fuelCapLocal = new THREE.Vector3(-0.82, 0.81, 1.38);
    const hoodServiceLocal = new THREE.Vector3(0, 0, -2.25);

    const interactive = [];
    root.traverse(o => {
      if (o.isMesh && o.userData && o.userData.n && !o.userData.g) interactive.push(o);
    });

    return {
      root,
      carBody,
      interactive,
      fuelCapLocal,
      hoodServiceLocal,
      hood,
      doors,
      tampa,
      mesh,
      partMats,
      wheelSpins,
      wheelSteers,
      wheelPivot: wheelPivot,
      keyPivot,
      shifterPivot,
      hbPivot,
      stalk,
      wiperPivot,
      spdPivot,
      fuelPivot,
      pedalClutch,
      pedalBrake,
      pedalGas,
      cluster,
      blockGroup,
      pulleys,
      fanPivot,
      headlightMat,
      headlightBeams,
      cornerBlinkerMat,
      sideBlinkerMat,
      tailBrakeOverlays,
      tailBlinkOverlays,
      tailRevOverlays,
      hazardBtn,
      lightSwitch,
      wiperSwitch,
      defSwitch,
      spawnPuff,
      updateParticles,
      dispose: () => {
        scene.remove(root);
        puffs.forEach(p => scene.remove(p.mesh));
      }
    };
  }

  global.UNO_PARTS = PARTS;
  global.UNO_CARS = CARS;
  global.buildCar = buildCar;
})(window);
