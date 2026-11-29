/* =========================================================================
   CropGuard AI: product-parts library.
   Real-component geometry the mechanism sheets share: every part is modelled
   in millimetres from the datasheets in the build documents, then scaled by
   the sheet (caller sets g.scale.setScalar(units-per-mm)).

   MG996R          40.7 x 19.9 x 42.8 mm body, 54.2 mm flange   (TowerPro)
   JGB37-550       37 mm gearbox, 46 mm flange, 8 mm shaft      (Handsontec)
   Drive wheel     100 mm dia x 35 mm, 20-slot encoder disc     (BOM S4)
   Caster          50 mm dia wheel, 60 x 60 mm top plate        (BOM)
   SLA 12 V 7 Ah   151 x 93.5 x 65 mm, 2.2 kg                   (RS PRO)
   ESP32 DevKit V1 55.2 x 27.9 mm PCB                           (DOIT)
   BTS7960 module  50 x 50 mm PCB, finned heatsink, 43 A        (BOM A2)
   LM2596 module   43 x 21 mm PCB, 3 A                          (BOM A5)
   E-stop          22 mm mount, 40 mm red mushroom, logic-rated (BOM, research)
   XT60            yellow nylon, 15 x 7.5 x 26 mm housing
   ATC fuse block  5-way blade holder

   Look: same ink rules as kit.js - toon fill + ink feature edges + silhouette
   outline, no shadows, no environment maps. Chamfers and fillets come from
   ExtrudeGeometry bevels, so EdgesGeometry draws one clean line where the
   chamfer meets the flat.
   ========================================================================= */
import * as THREE from 'three';

export { THREE };

export const D2R = Math.PI / 180;
export const mod = (a, n) => ((a % n) + n) % n;

const INK_HEX = '#161b26';

/* ---------- materials (module-level: shared by every sheet) ---------- */
const ramp = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 205, 205, 205, 255, 255, 255, 255, 255]), 3, 1);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

const toon = (hex, extra = {}) => new THREE.MeshToonMaterial({
  color: hex, gradientMap: ramp, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...extra,
});

/** Product palette. Same grey family as kit.M plus the exact hardware colours. */
export const PM = {
  ply:    toon('#cdbd9d'),                    // birch plywood deck
  plyIn:  toon('#b9a985'),                    // ply cut edge (darker laminations)
  alu:    toon('#c3ccd8'),                    // aluminium rail / plate
  steel:  toon('#aeb9c6'),                    // brackets, heatsink, shield
  dark:   toon('#5f6d7e'),                    // servo / battery body
  darker: toon('#49555f'),                    // plugs, boots
  rubber: toon('#8f98a7'),
  copper: toon('#d39a63'),
  ceramic:'#ffffff',
  pcb:    toon('#45586e'),                    // solder-mask blue-grey
  pcbG:   toon('#4a6b58'),                    // solder-mask green (ESP32)
  yellow: toon('#e0b968'),                    // XT60 nylon
  amber:  toon('#d9a441', { transparent: true, opacity: 0.85 }),  // fuse body
  red:    toon('#cf6a55'),                    // e-stop mushroom, rocker, loom
  termR:  toon('#c25444'),                    // battery + ring
  termK:  toon('#4a545f'),                    // battery - ring
};

export const inkLine = new THREE.LineBasicMaterial({ color: INK_HEX, transparent: true, opacity: 0.85 });

const outlineMat = new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(INK_HEX) }, uPx: { value: 0.002 } },
  vertexShader: /* glsl */`
    uniform float uPx;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vec3 n = normalize(normalMatrix * normal);
      mv.xyz += n * uPx * max(-mv.z, 0.1);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uColor;
    void main() { gl_FragColor = vec4(uColor, 1.0); }`,
  side: THREE.BackSide,
});

/** A solid part in kit.js style: toon mesh + ink feature edges + silhouette. */
export function part(geo, mat, { edges = 30, outline = true } = {}) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, mat));
  if (edges) g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, edges), inkLine));
  if (outline) g.add(new THREE.Mesh(geo, outlineMat));
  return g;
}

/* ---------- primitives ---------- */

/** Rounded-rect shape centred on the origin (XY plane). */
function rshape(w, h, r) {
  r = Math.min(r, w / 2 - 0.01, h / 2 - 0.01);
  const s = new THREE.Shape();
  const x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);   s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/**
 * Rounded box, centred: w x h in XY, d deep along Z, corner radius r,
 * a 1 mm x 1 segment chamfer on both faces (one clean ink line each).
 */
export function rbox(w, h, d, r = 2) {
  const bev = Math.min(1, r * 0.5, d / 3);
  const g = new THREE.ExtrudeGeometry(rshape(w, h, r), {
    depth: d - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 1, curveSegments: 5,
  });
  g.translate(0, 0, -d / 2 + bev);
  return g;
}

/** Rounded block part, centred (rbox passed through part()). */
export function rpart(w, h, d, mat, r = 2, opts = {}) { return part(rbox(w, h, d, r), mat, opts); }

/**
 * Flat panel lying in the XZ plane, thickness up (Y): w along X, d along Z,
 * t thick, corners rounded r. Plywood deck panels, cover plates.
 */
export function panel(w, t, d, mat, r = 4, opts = {}) {
  const g = new THREE.ExtrudeGeometry(rshape(w, d, r), {
    depth: t - 1.6, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.8, bevelSegments: 1, curveSegments: 5,
  });
  g.translate(0, 0, -(t - 1.6) / 2);
  g.rotateX(-Math.PI / 2);
  return part(g, mat, opts);
}

/** L-angle rail: legs legA (up) x legB, wall t, length len along X, centred. */
export function aluAngle(len, legA, legB, t, mat = PM.alu) {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(legB, 0); s.lineTo(legB, t); s.lineTo(t, t); s.lineTo(t, legA); s.lineTo(0, legA); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 3 });
  g.translate(0, -legA / 2, -len / 2);
  g.rotateY(Math.PI / 2);
  return part(g, mat);
}

/** Pan-head screw with a slot. r = head radius (M3: 2.75, M4: 3.5, M5: 4.2). */
export function screw(r = 2.75, mat = PM.steel) {
  const g = new THREE.Group();
  const head = part(new THREE.CylinderGeometry(r, r * 0.88, r * 0.7, 12), mat, { edges: 0, outline: false });
  g.add(head);
  const slot = part(new THREE.BoxGeometry(r * 1.55, 0.5, r * 0.4), PM.darker, { edges: 0, outline: false });
  slot.position.y = r * 0.32;
  g.add(slot);
  return g;
}

/** Four pan heads in the corners of a w x d plate, inset i. Lies in XZ. */
export function screws4(w, d, i, r = 2.75, mat = PM.steel) {
  const g = new THREE.Group();
  [[-w / 2 + i, -d / 2 + i], [w / 2 - i, -d / 2 + i], [-w / 2 + i, d / 2 - i], [w / 2 - i, d / 2 - i]]
    .forEach(([x, z]) => { const s = screw(r, mat); s.position.set(x, 0, z); g.add(s); });
  return g;
}

/** Cable loom: sagged tube through mm points, no edges (a smooth hose). */
export function loom(pts, r, mat, seg = 24) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  return part(new THREE.TubeGeometry(curve, seg, r, 6), mat, { edges: false, outline: false });
}

/* ---------- real components ---------- */

/**
 * MG996R servo: 40.7 x 19.9 x 38 body, 54.2 mm flange near the top, 12 mm
 * boss, 20.5 mm round horn on a 7 mm spline hub, 3-wire lead to a JST plug.
 * Shaft up (+Y); horn is a named child (g.horn) so pose() can rotate it.
 */
export function mg996() {
  const g = new THREE.Group();
  g.add(rpart(40.7, 26, 19.9, PM.dark, 2));            // lower body
  const upper = rpart(40.7, 12, 19.9, PM.dark, 2);     // mid section
  upper.position.y = 19;
  g.add(upper);
  const flange = rpart(54.2, 2.6, 19.9, PM.dark, 1.2); // mounting flange through the tabs
  flange.position.y = 22;
  g.add(flange);
  [-24, -16.6, 16.6, 24].forEach((tx) => {             // tab holes + boss screws
    const hole = part(new THREE.CylinderGeometry(1.1, 1.1, 3, 8), PM.darker, { edges: 0, outline: false });
    hole.position.set(tx, 22, 0);
    g.add(hole);
  });
  const boss = part(new THREE.CylinderGeometry(6, 6, 3, 14), PM.steel, { edges: 12 });
  boss.position.y = 25.5;
  g.add(boss);
  const hub = new THREE.Group();
  hub.position.y = 26.8;
  g.add(hub);
  const spline = part(new THREE.CylinderGeometry(3.5, 3.5, 3.4, 10), PM.alu, { edges: 0, outline: false });
  hub.add(spline);
  const horn = part(new THREE.CylinderGeometry(10.2, 10.2, 2.6, 18), PM.alu);
  horn.position.y = 3;
  hub.add(horn);
  [0, 2.1, -2.1].forEach((a) => {                      // three horn arms + rim screws
    const arm = part(new THREE.BoxGeometry(9, 1.4, 2.4), PM.alu, { edges: 0 });
    arm.position.set(Math.cos(a) * 5.5, 4.4, Math.sin(a) * 5.5);
    arm.rotation.y = -a;
    hub.add(arm);
  });
  g.horn = hub;
  const wire = loom([[0, -10, 0], [-4, -18, 2], [-6, -26, 5]], 1.6, PM.darker, 12);
  g.add(wire);
  const plug = rpart(10, 5.5, 5.5, PM.ceramic, 0.8);   // 3-pin housing
  plug.position.set(-6, -29, 5);
  g.add(plug);
  return g;
}

/**
 * JGB37-550 gearmotor ("37GB" in the BOM): 37 mm gearbox front, 46 mm square
 * mount flange with four M3 heads, 36 mm motor can, rear cap + encoder boss,
 * 8 mm shaft out the front. Axis along Z, front face toward +Z.
 */
export function motor37gb({ encoder = true } = {}) {
  const g = new THREE.Group();
  const flange = rpart(46, 46, 3, PM.alu, 3);          // square mount flange
  flange.position.z = 1.5;
  g.add(flange);
  [[-18, -18], [18, -18], [-18, 18], [18, 18]].forEach(([x, y]) => {
    const s = screw(2.75, PM.steel);
    s.rotation.x = Math.PI / 2;
    s.position.set(x, y, 3.4);
    g.add(s);
  });
  const gb = part(new THREE.CylinderGeometry(18.5, 18.5, 40, 24), PM.steel, { edges: 24 });
  gb.rotation.x = Math.PI / 2;
  gb.position.z = -18;
  g.add(gb);
  const can = part(new THREE.CylinderGeometry(17.9, 17.9, 52, 24), PM.dark, { edges: 0 });
  can.rotation.x = Math.PI / 2;
  can.position.z = -62;
  g.add(can);
  const cap = part(new THREE.CylinderGeometry(18, 18, 6, 24), PM.darker, { edges: 0 });
  cap.rotation.x = Math.PI / 2;
  cap.position.z = -90;
  g.add(cap);
  if (encoder) {
    const boss = part(new THREE.CylinderGeometry(7.5, 7.5, 8, 12), PM.ceramic, { edges: 12 });
    boss.rotation.x = Math.PI / 2;
    boss.position.z = -96;
    g.add(boss);
    g.add(loom([[0, -14, -92], [-6, -22, -86], [-10, -26, -74]], 1.6, PM.darker, 10));
  }
  const shaft = part(new THREE.CylinderGeometry(4, 4, 24, 12), PM.alu, { edges: 0 });
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = 12;
  g.add(shaft);
  const flat = part(new THREE.BoxGeometry(2.4, 7, 12), PM.steel, { edges: 0, outline: false }); // shaft flat
  flat.position.set(0, 0.4, 16);
  g.add(flat);
  return g;
}

/**
 * 100 x 35 mm drive wheel with tread lugs, 5-bolt hub and a 20-slot encoder
 * disc (pi x 100 / 20 = 15.7 mm per tick). Axis along Z; the rotating group
 * is named (w.spin), the disc rim carries a red index mark.
 */
export function wheel100() {
  const w = new THREE.Group();
  const spin = new THREE.Group();
  w.add(spin);
  // tire: lathe profile, crown radius 50, width 35
  const prof = [
    new THREE.Vector2(13, -17.5), new THREE.Vector2(43, -17.5), new THREE.Vector2(48.5, -14),
    new THREE.Vector2(50, -9), new THREE.Vector2(50, 9), new THREE.Vector2(48.5, 14),
    new THREE.Vector2(43, 17.5), new THREE.Vector2(13, 17.5), new THREE.Vector2(13, -17.5),
  ];
  const tireGeo = new THREE.LatheGeometry(prof, 28).rotateX(Math.PI / 2);
  spin.add(part(tireGeo, PM.rubber, { edges: 0 }));
  for (let k = 0; k < 16; k++) {                        // tread lugs
    const a = k / 16 * Math.PI * 2;
    const lug = part(new THREE.BoxGeometry(6, 4.6, 15), PM.rubber, { edges: 0, outline: false });
    lug.position.set(Math.cos(a) * 48.6, Math.sin(a) * 48.6, 0);
    lug.rotation.z = a;
    spin.add(lug);
  }
  const hub = part(new THREE.CylinderGeometry(27, 27, 27, 20), PM.alu, { edges: 20 });
  hub.rotation.x = Math.PI / 2;
  spin.add(hub);
  for (let k = 0; k < 5; k++) {                         // bolt circle
    const a = k / 5 * Math.PI * 2;
    const bolt = screw(3.4, PM.steel);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(Math.cos(a) * 19, Math.sin(a) * 19, 14.2);
    spin.add(bolt);
  }
  // encoder disc, outboard face: 20 slots + red index
  const disc = new THREE.Group();
  disc.position.z = 14.8;
  spin.add(disc);
  disc.add(part(new THREE.CylinderGeometry(30, 30, 1, 24), PM.ceramic, { edges: 0 }));
  for (let k = 0; k < 20; k++) {
    const a = k / 20 * Math.PI * 2;
    const tick = part(new THREE.BoxGeometry(2.6, 5, 0.8), k % 2 ? PM.darker : PM.steel, { edges: 0, outline: false });
    tick.position.set(Math.cos(a) * 25, Math.sin(a) * 25, 0.4);
    tick.rotation.z = a;
    disc.add(tick);
  }
  const idx = new THREE.Mesh(new THREE.BoxGeometry(1.6, 20, 0.9), new THREE.MeshBasicMaterial({ color: 0xe5482f }));
  idx.position.set(0, 17, 0.5);
  disc.add(idx);
  w.spin = spin;
  return w;
}

/**
 * 50 mm swivel caster on drop brackets (the deck rides 240 mm up, so the
 * fork legs are the real length). Rolls along X, swivels about Y. The swivel
 * group is named (c.swivel); offset fork trails 22 mm behind the plate.
 */
export function caster50({ drop = 190 } = {}) {
  const c = new THREE.Group();
  const plate = rpart(60, 3, 60, PM.steel, 3);
  plate.position.y = -1.5;
  c.add(plate);
  const bolts = screws4(60, 60, 9, 2.75, PM.steel);
  bolts.position.y = 0.6;
  c.add(bolts);
  const race = part(new THREE.CylinderGeometry(15, 17, 9, 18), PM.alu, { edges: 18 });
  race.position.y = -8;
  c.add(race);
  const swivel = new THREE.Group();
  swivel.position.y = -11;
  c.add(swivel);
  const yoke = rpart(26, 8, 40, PM.dark, 2);
  swivel.add(yoke);
  [-16, 16].forEach((z) => {                            // drop legs down to the axle
    const leg = rpart(5, drop, 14, PM.dark, 1.5);
    leg.position.set(0, -drop / 2 - 4, z);
    swivel.add(leg);
  });
  const axle = part(new THREE.CylinderGeometry(3.5, 3.5, 44, 10), PM.alu, { edges: 0 });
  axle.rotation.x = Math.PI / 2;
  axle.position.y = -drop - 4;
  swivel.add(axle);
  [[22], [-22]].forEach(([x]) => {                      // axle nuts, wheel trails 22 mm
    const nut = part(new THREE.CylinderGeometry(4.6, 4.6, 3.4, 6), PM.steel, { edges: 6 });
    nut.rotation.x = Math.PI / 2;
    nut.position.set(-x * 0.5, -drop - 4, 24);
    swivel.add(nut);
    void x;
  });
  const prof = [
    new THREE.Vector2(9, -11), new THREE.Vector2(21, -11), new THREE.Vector2(25, -7),
    new THREE.Vector2(25, 7), new THREE.Vector2(21, 11), new THREE.Vector2(9, 11), new THREE.Vector2(9, -11),
  ];
  const tire = new THREE.LatheGeometry(prof, 22).rotateX(Math.PI / 2);
  const cw = part(tire, PM.rubber, { edges: 0 });
  cw.position.y = -drop - 4 - 0;                        // wheel centre at the axle
  cw.position.x = -22;
  swivel.add(cw);
  const hubc = part(new THREE.CylinderGeometry(10, 10, 23, 14), PM.alu, { edges: 14 });
  hubc.rotation.x = Math.PI / 2;
  hubc.position.set(-22, -drop - 4, 0);
  swivel.add(hubc);
  c.swivel = swivel;
  return c;
}

/**
 * 12 V 7 Ah SLA: 151 x 93.5 x 65 mm block, lid seam, + and - spade terminals
 * with coloured rings near one end, label plate with a red rule.
 */
export function sla7() {
  const g = new THREE.Group();
  g.add(rpart(151, 93.5, 65, PM.dark, 4));
  const seam = part(new THREE.BoxGeometry(147, 1.2, 61), PM.darker, { edges: 0, outline: false });
  seam.position.y = 12;
  g.add(seam);
  [[30, PM.termR, '+'], [48, PM.termK, '-']].forEach(([x, mat]) => {
    const ring = part(new THREE.CylinderGeometry(7.5, 7.5, 3, 12), mat, { edges: 12 });
    ring.position.set(x, 47.7, 0);
    g.add(ring);
    const post = part(new THREE.CylinderGeometry(3.6, 3.6, 6, 10), PM.copper, { edges: 0 });
    post.position.set(x, 51, 0);
    g.add(post);
    const blade = part(new THREE.BoxGeometry(3, 6, 1.4), PM.copper, { edges: 0 });
    blade.position.set(x, 55, 0);
    g.add(blade);
  });
  const label = rpart(104, 52, 1.2, PM.ceramic, 1.5);
  label.position.set(-10, -6, 33.4);
  g.add(label);
  const rule = part(new THREE.BoxGeometry(88, 2.4, 0.5), PM.red, { edges: 0, outline: false });
  rule.position.set(-10, 12, 34.2);
  g.add(rule);
  const rule2 = part(new THREE.BoxGeometry(60, 1, 0.5), PM.darker, { edges: 0, outline: false });
  rule2.position.set(-10, -18, 34.2);
  g.add(rule2);
  return g;
}

/** ESP32 DevKit V1: 55.2 x 27.9 mm PCB, metal shield, micro-USB, 15+15 pins. */
export function esp32devkit() {
  const g = new THREE.Group();
  const pcb = rpart(55.2, 1.6, 27.9, PM.pcbG, 1.5);
  g.add(pcb);
  const ant = rpart(8, 0.9, 27.9, PM.alu, 1);           // antenna keep-out
  ant.position.set(23.4, 0.4, 0);
  g.add(ant);
  const shield = rpart(15.5, 2.6, 20, PM.steel, 1);
  shield.position.set(-3, 2, 0);
  g.add(shield);
  const usb = rpart(8, 3.4, 7.5, PM.darker, 1);
  usb.position.set(-24.5, 1.6, 0);
  g.add(usb);
  [[-14, 11], [-14, -11]].forEach(([x, z]) => {         // boot / reset buttons
    const b = part(new THREE.CylinderGeometry(2, 2, 2.2, 10), PM.darker, { edges: 0 });
    b.position.set(x, 1.8, z);
    g.add(b);
  });
  [-11.4, 11.4].forEach((z) => {                        // two 15-pin rows, 2.54 pitch
    const base = rpart(36.5, 2.6, 2.6, PM.darker, 0.8);
    base.position.set(-3.5, 1.9, z);
    g.add(base);
    for (let k = 0; k < 15; k++) {
      const pin = part(new THREE.CylinderGeometry(0.45, 0.45, 6, 6), PM.copper, { edges: 0, outline: false });
      pin.position.set(-20 + k * 2.54, 5, z);
      g.add(pin);
    }
  });
  return g;
}

/** BTS7960 43 A driver: 50 x 50 PCB, finned heatsink, 2 x 3 screw terminals. */
export function bts7960() {
  const g = new THREE.Group();
  g.add(rpart(50, 1.6, 50, PM.pcb, 1.5));
  const sink = rpart(26, 12, 24, PM.steel, 1.5);
  sink.position.set(0, 7, 0);
  g.add(sink);
  for (let k = 0; k < 5; k++) {                         // fins across the sink
    const fin = rpart(26, 9, 2.2, PM.steel, 0.8, { edges: 0 });
    fin.position.set(0, 12.6, -8 + k * 4.2);
    g.add(fin);
  }
  [[-20.5, -1], [20.5, 1]].forEach(([x, rot]) => {      // terminal blocks
    const tb = rpart(9, 10, 22, PM.darker, 1);
    tb.position.set(x, 5.8, 0);
    g.add(tb);
    for (let k = 0; k < 3; k++) {
      const s = screw(2.2, PM.steel);
      s.position.set(x, 11.6, -7 + k * 7);
      g.add(s);
    }
    void rot;
  });
  for (let k = 0; k < 6; k++) {                         // control header
    const pin = part(new THREE.CylinderGeometry(0.45, 0.45, 6, 6), PM.copper, { edges: 0, outline: false });
    pin.position.set(-6 + k * 2.54, 4, -22.5);
    g.add(pin);
  }
  const cap = part(new THREE.CylinderGeometry(4, 4, 8, 10), PM.darker, { edges: 0 }); // electrolytic
  cap.position.set(-9, 5.5, 14);
  g.add(cap);
  [[-21.5, -21.5], [21.5, -21.5], [-21.5, 21.5], [21.5, 21.5]].forEach(([x, z]) => {  // mount holes
    const hole = part(new THREE.CylinderGeometry(1.8, 1.8, 2, 8), PM.darker, { edges: 0, outline: false });
    hole.position.set(x, 0.8, z);
    g.add(hole);
  });
  return g;
}

/** LM2596 3 A buck: 43 x 21 PCB, toroidal inductor, caps, blue trimpot. */
export function lm2596() {
  const g = new THREE.Group();
  g.add(rpart(43, 1.6, 21, PM.pcb, 1.2));
  const torus = part(new THREE.TorusGeometry(7, 3.2, 8, 20), PM.copper, { edges: 0 });
  torus.rotation.x = Math.PI / 2;
  torus.position.set(-6, 3.4, 0);
  g.add(torus);
  const hub = part(new THREE.CylinderGeometry(3.6, 3.6, 6.4, 10), PM.ceramic, { edges: 0 });
  hub.position.set(-6, 3.2, 0);
  g.add(hub);
  [[8, -5], [14, 5]].forEach(([x, z]) => {
    const c = part(new THREE.CylinderGeometry(3.8, 3.8, 10, 10), PM.darker, { edges: 0 });
    c.position.set(x, 5.6, z);
    g.add(c);
  });
  const pot = rpart(7, 7, 7, toon('#4a6b9e'), 1);
  pot.position.set(0, 4.4, -6);
  g.add(pot);
  const ic = rpart(10.5, 4.6, 9, PM.darker, 1);
  ic.position.set(13, 3.4, -3);
  g.add(ic);
  [[-19.5, 0], [-19.5, 8]].forEach(([x, z]) => {
    const t = rpart(3.5, 6, 5, PM.darker, 0.6);
    t.position.set(x, 3.6, z);
    g.add(t);
  });
  return g;
}

/** 5 A UBEC: potted box with a fin and a lead out each end. */
export function ubec5a() {
  const g = new THREE.Group();
  g.add(rpart(45, 11, 24, PM.dark, 2));
  const fin = rpart(38, 5, 2.2, PM.steel, 0.8, { edges: 0 });
  fin.position.set(0, 7.6, -6);
  g.add(fin);
  g.add(loom([[-23, 0, 0], [-30, -2, 0], [-37, -1, 0]], 1.5, PM.darker, 8));
  g.add(loom([[23, 0, 0], [30, -2, 0], [37, -1, 0]], 1.5, PM.darker, 8));
  return g;
}

/**
 * Logic-rated e-stop: 22 mm panel mount, 40 mm red mushroom with twist-
 * release arrows, contact block behind. Dome up (+Y). The dome is named
 * (e.dome) so pose() can twist it during the drill.
 */
export function estop() {
  const g = new THREE.Group();
  const bezel = part(new THREE.CylinderGeometry(15, 15, 2.4, 20), PM.alu, { edges: 20 });
  g.add(bezel);
  const neck = part(new THREE.CylinderGeometry(11, 11, 8, 16), PM.darker, { edges: 0 });
  neck.position.y = -5;
  g.add(neck);
  const prof = [
    new THREE.Vector2(11, 0), new THREE.Vector2(19.5, 1.5), new THREE.Vector2(20, 5.5),
    new THREE.Vector2(18, 9), new THREE.Vector2(13, 11), new THREE.Vector2(0, 11.5),
  ];
  const dome = new THREE.Group();
  g.add(dome);
  const shell = part(new THREE.LatheGeometry(prof, 24), PM.red, { edges: 24 });
  dome.add(shell);
  const arrow = new THREE.Mesh(new THREE.TorusGeometry(16.5, 0.8, 6, 24), new THREE.MeshBasicMaterial({ color: 0xf3f4f6 }));
  arrow.rotation.x = Math.PI / 2;
  arrow.position.y = 6.5;
  dome.add(arrow);
  const mark = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 6.4), new THREE.MeshBasicMaterial({ color: 0xf3f4f6 }));
  mark.position.set(0, 6.5, 16.5);
  dome.add(mark);
  g.dome = dome;
  const block = rpart(30, 22, 18, PM.darker, 2);
  block.position.y = -18;
  g.add(block);
  [[-8, -8], [8, 8]].forEach(([x, z]) => {
    const t = part(new THREE.CylinderGeometry(1.6, 1.6, 5, 8), PM.copper, { edges: 0, outline: false });
    t.rotation.x = Math.PI / 2;
    t.position.set(x, -18, z + 10.4);
    g.add(t);
  });
  return g;
}

/** KCD1 rocker: 20 x 15 bezel, red rocker plate tilted I or O. */
export function rocker(on = true) {
  const g = new THREE.Group();
  g.add(rpart(20, 13, 15, PM.darker, 1));
  const plate = rpart(13, 4.5, 9.5, PM.red, 1);
  plate.position.y = 7;
  plate.rotation.x = on ? 0.12 : -0.12;
  g.add(plate);
  return g;
}

/** XT60 pair, mated: 15 x 7.5 housings, yellow nylon, keying ribs. */
export function xt60() {
  const g = new THREE.Group();
  g.add(rpart(26, 7.5, 15, PM.yellow, 2));
  for (let k = 0; k < 4; k++) {
    const rib = rpart(1.2, 1.6, 13, PM.yellow, 0.4, { edges: 0 });
    rib.position.set(-10 + k * 6.5, 0, 0);
    g.add(rib);
  }
  const ins = part(new THREE.CylinderGeometry(4, 4, 8, 12), PM.darker, { edges: 0 });
  ins.rotation.z = Math.PI / 2;
  ins.position.x = 15.5;
  g.add(ins);
  [[-2.4], [2.4]].forEach(([z]) => {
    const pin = part(new THREE.CylinderGeometry(1.9, 1.9, 10, 8), PM.copper, { edges: 0 });
    pin.rotation.z = Math.PI / 2;
    pin.position.set(18, 0, z);
    g.add(pin);
  });
  return g;
}

/** 5-way ATC blade-fuse block with amber fuses and a legend strip. */
export function fuseBlock5(ratings = ['10', '10', '5', '5', '2']) {
  const g = new THREE.Group();
  const w = ratings.length * 13 + 8;
  g.add(rpart(w, 14, 14, PM.alu, 2));
  ratings.forEach((_, k) => {
    const fuse = rpart(10.9, 7.5, 9, PM.amber, 1);
    fuse.position.set(-w / 2 + 8.5 + k * 13, 3.5, 0);
    g.add(fuse);
    [[-3.4], [3.4]].forEach(([x]) => {
      const blade = part(new THREE.BoxGeometry(1.2, 4, 2.8), PM.copper, { edges: 0, outline: false });
      blade.position.set(-w / 2 + 8.5 + k * 13 + x, 0, 0);
      g.add(blade);
    });
  });
  return g;
}

/** Two-pin JST-XH style plug, white, n wires out the back. */
export function jst3() {
  const g = new THREE.Group();
  g.add(rpart(12, 6.5, 5.5, PM.ceramic, 0.8));
  for (let k = 0; k < 3; k++) {
    const pin = part(new THREE.BoxGeometry(0.8, 0.8, 4), PM.copper, { edges: 0, outline: false });
    pin.position.set(-4 + k * 4, 0, 4.5);
    g.add(pin);
  }
  return g;
}
