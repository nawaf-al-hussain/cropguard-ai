/* =========================================================================
   Mechanism: CropGuard AI resistive-coded quick-swap tool dock.
   One chassis, four tools. Each tool carries its own resistor; when the
   latch closes, a pogo-pin strip presses onto the module plate and one
   voltage-divider node lands on the ESP32 ADC (GPIO34). The voltage names
   the tool: 0x01 gripper, 0x02 sprayer, 0x03 weeder, 0x04 seeder.

   Driver variable theta = swap progress, 360 degrees = one full swap.
   The tool turret carries all four modules; a slide raises the docked
   module, the turret turns a quarter, the next module lowers onto its
   alignment cones and the clamp closes. Geometry is simplified, the
   coding scheme is the one the project actually uses.
   ========================================================================= */
import { HUES, mod, clamp01, smooth, D2R } from '../kit.js';

// ---------- electrical code: divider = 3V3 - R1(1k) - node(GPIO34) - Rm - GND ----------
const V3 = 3.3, R1 = 1.0;                                  // kOhm
const MODULES = [
  { name: 'Gripper',  short: 'GRIP',    rm: 1.0, id: 0x01 },
  { name: 'Sprayer',  short: 'SPRAY',   rm: 2.2, id: 0x02 },
  { name: 'Weeder',   short: 'WEED',    rm: 3.3, id: 0x03 },
  { name: 'Seeder',   short: 'SEED',    rm: 4.7, id: 0x04 },
];
const voltsFor = (m) => V3 * R1 / (R1 + m.rm);
const countsFor = (m) => Math.round(voltsFor(m) / V3 * 4095);

// ---------- closed-form kinematics: everything from theta ----------
const LIFT = 0.85;
const seatBottom = 0.322;                                  // plate underside when seated
const plateC = seatBottom + 0.035;                         // plate centre height, seated

/** slide height S: 0 seated, LIFT carried across the turret turn */
const slide = (f) => LIFT * smooth(90, 150, f) * (1 - smooth(205, 280, f));
/** clamp opening 0..1: cam opens early, closes at the end of the cycle */
const clampOpen = (f) => smooth(0, 55, f) * (1 - smooth(285, 345, f));
/** pins touching = plate seated on the cones (divider live) */
const contact = (f) => slide(f) < 0.04;
/** turret angle: quarter turn between 150 and 200, holds otherwise */
function turretDeg(theta) {
  const f = mod(theta, 360);
  const done = theta >= 210 ? Math.floor((theta - 210) / 360) + 1 : 0;
  const rot = smooth(150, 200, f) * (f < 210 ? 1 : 0);
  return -90 * done - 90 * rot;
}
/** which module is docked right now: switches when the pins land on it (f = 270) */
const dockedIdx = (theta) => mod(Math.floor((theta + 90) / 360), 4);
/** swaps completed: counted once the new module is on the pins */
const swapsDone = (theta) => Math.floor((theta + 90) / 360);

const C = { rel: HUES.blue, swp: HUES.grey, dck: HUES.ochre, red: HUES.red };

export default {
  id: 'dock',
  meta: {
    pageTitle: 'How the CropGuard Tool Dock Works',
    fig: 'Fig. 03',
    caption: 'CropGuard AI · resistive-coded quick-swap tool dock',
    title: 'How the <em>tool dock</em> knows which tool it holds',
    lede: 'One chassis carries four tools. Each tool hides one resistor, and when the latch closes, a single ADC pin reads the code and the ESP32 knows what it is holding. The geometry is simplified; the coding scheme is the real one.',
    titleBlock: { title: 'Quick-swap dock', dwg: 'CG-DK-001' },
    alt: 'Interactive 3D cutaway of the CropGuard AI resistive-coded tool dock',
    layout: 'sheet',
  },
  cycle: 360,
  start: 20,
  phases: [
    { name: 'Release', nick: 'let go', list: 'Release', short: 'RELEASE', key: 'Clamp opens', color: C.rel,
      text: 'The latch cam turns and the clamp arm lifts off the interface plate. The module stays seated on its cones for now, so the code circuit is still live. Only the cones and rails hold it until the slide comes for it.' },
    { name: 'Swap over', nick: 'switch', list: 'Swap', short: 'SWAP', key: 'Turret turning', color: C.swp,
      text: 'The slide lifts the module straight up off its alignment cones. A quarter turn of the turret swings the next tool across while the old one rides clear above the dock.' },
    { name: 'Dock', nick: 'land', list: 'Dock', short: 'DOCK', key: 'Coming down', color: C.dck,
      text: 'The slide brings the new module down between the guide rails. The cones pull the plate into the same spot every time, and the gold pins meet the contact pads the moment it seats, so the divider goes live.' },
    { name: 'Read the code', nick: 'handshake', list: 'Read', short: 'READ', key: 'Code live', color: C.red,
      text: 'The clamp comes down and locks the plate against the cones, then the ESP32 latches the code byte from GPIO34. Each tool carries a different resistor, so one wire is enough to name the tool.' },
  ],
  bounds: () => [0, 90, 200, 290],
  instances: { count: 1, label: 'Dock', short: 'Dock', offset: [0] },
  driver: {
    inputLabel: 'Swap speed',
    inputHint: 'How fast the dock cycles through its tools, in swaps per minute.',
    input: 0.45,
    target: (x) => 4 + 26 * x,
    inputFormat: (x) => `${Math.round(4 + 26 * x)} swaps/min`,
    inertia: 2.5,
    degPerSec: (spm) => spm * 6,
  },
  speeds: [8, 4, 1],
  speed: 4,
  gauge: { max: 3.3, minor: 0.1, major: 0.5, label: 'GPIO34 · V', unit: 'V',
    value: (s) => contact(mod(s.theta, 360)) ? voltsFor(MODULES[dockedIdx(s.theta)]) : 0,
    readout: (v) => v.toFixed(2), tick: (v) => v.toFixed(1) },
  plot: { label: 'Dock height vs swap progress', x: (phi) => phi / 360, y: (phi) => slide(mod(phi, 360)) / LIFT,
    yUnit: 'lift', xTicks: ['0°', 'swap progress', '360°'], yMin: 1.1 },
  chart: { label: 'Swap cycle', note: 'Red tick: the clamp is fully home and the code byte is latched. Each turn swaps in the next tool.',
    markers: [{ at: 345, kind: 'tick' }] },
  layers: [{ key: 'mag', label: 'Magazine ring', on: true }, { key: 'wiring', label: 'Wiring', on: true }],
  view: { target: [0.15, 0.72, -0.35], dir: [1.8, 1.15, 2.7], radius: 2.55, radiusFigure: 2.75, radiusCompact: 3.2,
    minDist: 4, maxDist: 30, box: [[-1.45, 0, -2.8], [1.8, 1.7, 1.2]] },
  compactCallouts: [1, 4, 6, 8, 10],

  build(kit, { state }) {
    const { THREE, part, ghost, toon, M, lineMat, inkRing, markLine, stream, flash, scene, INK } = kit;
    const root = new THREE.Group();
    scene.add(root);
    const zCyl = (r, len, seg = 32) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
    const vCyl = (r, len, seg = 32) => new THREE.CylinderGeometry(r, r, len, seg);
    const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

    /* ---------- bench line + dock base ---------- */
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(
      [new THREE.Vector3(-1.45, 0, 0.15), new THREE.Vector3(1.9, 0, 0.15)]), lineMat));
    const base = part(box(1.9, 0.14, 1.5), M.steel);
    base.position.set(0, 0.19, 0.15);
    root.add(base);
    [-0.55, 0.55].forEach((z) => {
      const rail = part(box(1.7, 0.09, 0.07), M.dark);
      rail.position.set(0, 0.345, 0.15 + z);
      root.add(rail);
    });

    /* ---------- alignment cones ---------- */
    [-0.28, 0.28].forEach((x) => {
      const cone = part(new THREE.ConeGeometry(0.07, 0.05, 20), M.valve);
      cone.position.set(x, 0.295, 0.15);
      root.add(cone);
    });

    /* ---------- pogo pin strip: 4 gold pins on a dark block ---------- */
    const strip = part(box(0.5, 0.06, 0.26), M.dark);
    strip.position.set(0, 0.29, 0.15);
    root.add(strip);
    const pinMat = M.copper;
    const pins = [];
    [-0.18, -0.06, 0.06, 0.18].forEach((x) => {
      const pin = part(vCyl(0.017, 0.08, 10), pinMat, { outline: false });
      pin.position.set(x, 0.34, 0.15);
      root.add(pin);
      pins.push(pin);
    });

    /* ---------- reference resistor R1 + terminal ---------- */
    const r1 = part(box(0.13, 0.05, 0.08), M.copper);
    r1.position.set(0.62, 0.305, 0.42);
    root.add(r1);
    const term = part(box(0.1, 0.06, 0.1), M.dark);
    term.position.set(0.86, 0.31, 0.42);
    root.add(term);

    /* ---------- ESP32 board (ghost, it is the brain of the whole robot) ---------- */
    const wiring = new THREE.Group();
    root.add(wiring);
    const esp = ghost(box(0.42, 0.1, 0.26));
    esp.position.set(1.42, 0.17, 0.62);
    wiring.add(esp);
    const espChip = part(box(0.1, 0.03, 0.1), M.dark, { outline: false });
    espChip.position.set(1.42, 0.23, 0.62);
    wiring.add(espChip);
    const wirePts = [
      new THREE.Vector3(0.66, 0.34, 0.42), new THREE.Vector3(0.78, 0.40, 0.46),
      new THREE.Vector3(1.02, 0.36, 0.52), new THREE.Vector3(1.24, 0.24, 0.58), new THREE.Vector3(1.36, 0.23, 0.62)];
    const wireCurve = new THREE.CatmullRomCurve3(wirePts);
    wiring.add(part(new THREE.TubeGeometry(wireCurve, 24, 0.016, 8), M.dark, { outline: false, edges: false }));
    const sig = stream([
      new THREE.Vector3(0.66, 0.34, 0.42), new THREE.Vector3(0.9, 0.39, 0.5),
      new THREE.Vector3(1.15, 0.3, 0.56), new THREE.Vector3(1.38, 0.24, 0.62)], C.red, { parent: wiring, count: 16, size: 5 });

    /* ---------- latch cam + clamp arm ---------- */
    const pivot = new THREE.Vector3(-0.95, 0.44, 0.15);
    const post = part(vCyl(0.045, 0.24, 16), M.dark);
    post.position.set(pivot.x, 0.32, pivot.z);
    root.add(post);
    const cam = new THREE.Group();
    cam.position.set(pivot.x, 0.30, pivot.z + 0.26);
    root.add(cam);
    cam.add(part(zCyl(0.14, 0.05, 28), M.steel));
    const mark = markLine(0.13, 0.02);
    mark.rotation.x = Math.PI / 2;
    mark.position.z = 0.03;
    cam.add(mark);
    const camPin = part(zCyl(0.025, 0.1, 10), M.copper, { outline: false });
    camPin.position.set(0, 0, 0.06);
    cam.add(camPin);

    const arm = new THREE.Group();
    arm.position.set(pivot.x, pivot.y, pivot.z);
    root.add(arm);
    const bar = part(box(0.85, 0.055, 0.11).translate(0.425, 0, 0), M.steel);
    arm.add(bar);
    const pad = part(box(0.12, 0.045, 0.14), M.rubber, { outline: false });
    pad.position.set(0.78, -0.045, 0);
    arm.add(pad);
    arm.rotation.z = 0.12;

    /* ---------- turret: static post + rotating spider with four slides ---------- */
    const POST = new THREE.Vector3(0, 0, -1.35);
    const hubY = 1.35, ARM_R = 1.35, RAIL_Z = 1.03;
    const mast = part(vCyl(0.09, hubY, 24), M.dark);
    mast.position.set(POST.x, hubY / 2, POST.z);
    root.add(mast);
    const cap = part(new THREE.SphereGeometry(0.11, 20, 14), M.steel);
    cap.position.set(POST.x, hubY + 0.06, POST.z);
    root.add(cap);

    const spider = new THREE.Group();
    spider.position.set(POST.x, 0, POST.z);
    root.add(spider);
    const markSpin = markLine(0.16, 0.1);
    markSpin.rotation.x = Math.PI / 2;
    markSpin.position.y = 0.115;
    spider.add(markSpin);

    const carriages = [];
    for (let i = 0; i < 4; i++) {
      const armG = new THREE.Group();
      armG.rotation.y = i * Math.PI / 2;
      spider.add(armG);
      const beam = part(box(0.09, 0.06, ARM_R).translate(0, 0, ARM_R / 2), M.steel);
      beam.position.y = hubY;
      armG.add(beam);
      const railBar = part(box(0.055, 1.2, 0.055), M.dark);
      railBar.position.set(0, 0.78, RAIL_Z);
      armG.add(railBar);

      const car = new THREE.Group();
      car.position.set(0, plateC, ARM_R);
      armG.add(car);
      car.add(part(box(0.72, 0.07, 0.5), M.alloy));                       // interface plate
      const block = part(box(0.15, 0.11, 0.13), M.dark);                  // slider riding the rail
      block.position.set(0, 0.075, RAIL_Z - ARM_R);
      car.add(block);
      const bracket = part(box(0.07, 0.045, 0.34), M.dark);
      bracket.position.set(0, 0.05, (RAIL_Z - ARM_R) / 2);
      car.add(bracket);
      const rm = part(box(0.1, 0.045, 0.07), M.copper);                   // the module's code resistor
      rm.position.set(0.26, 0.058, 0.16);
      car.add(rm);
      car.add(toolStub(i));
      carriages.push(car);
    }

    function toolStub(i) {
      const g = new THREE.Group();
      if (i === 0) {                                                      // gripper: two fingers
        [-0.13, 0.13].forEach((x) => {
          const f = part(box(0.04, 0.22, 0.09), M.steel);
          f.position.set(x, 0.18, 0);
          f.rotation.z = x < 0 ? -0.12 : 0.12;
          g.add(f);
        });
      } else if (i === 1) {                                               // sprayer: tank + nozzle
        const tank = part(box(0.2, 0.16, 0.16), M.glass, { edges: false });
        tank.position.set(-0.12, 0.17, 0.06);
        g.add(tank);
        const noz = part(new THREE.ConeGeometry(0.045, 0.13, 16).rotateX(-Math.PI / 2), M.copper);
        noz.position.set(0.16, 0.1, -0.05);
        g.add(noz);
      } else if (i === 2) {                                               // weeder: shaft + blade
        const shaft = part(vCyl(0.028, 0.24, 12), M.steel);
        shaft.position.set(0, 0.2, 0);
        g.add(shaft);
        const blade = part(box(0.34, 0.016, 0.09), M.steel);
        blade.position.set(0.1, 0.075, 0.1);
        blade.rotation.y = 0.55;
        g.add(blade);
      } else {                                                            // seeder: tube + plunger
        const tube = part(vCyl(0.045, 0.3, 14), M.valve, { edges: false });
        tube.position.set(0, 0.22, 0);
        g.add(tube);
        const rod = part(vCyl(0.014, 0.16, 8), M.steel, { outline: false });
        rod.position.set(0, 0.44, 0);
        g.add(rod);
        const knob = part(vCyl(0.05, 0.03, 14), M.rubber);
        knob.position.set(0, 0.53, 0);
        g.add(knob);
      }
      return g;
    }

    /* ---------- magazine ring (layer toggle) ---------- */
    const ringPts = Array.from({ length: 72 }, (_, k) => {
      const a = k / 72 * Math.PI * 2;
      return new THREE.Vector3(POST.x + Math.cos(a) * ARM_R, 0.02, POST.z + Math.sin(a) * ARM_R);
    });
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ringPts), kit.ghostLine);
    ring.computeLineDistances();
    root.add(ring);

    /* ---------- contact flash at the pin strip ---------- */
    const hit = flash(0.001);
    hit.position.set(0, 0.42, 0.15);
    root.add(hit);

    /* ---------- pose: every part from theta ---------- */
    let lastTheta = state.theta;
    function pose(theta, dt) {
      const dTheta = theta - lastTheta;
      lastTheta = theta;
      const f = mod(theta, 360);
      const S = slide(f), open = clampOpen(f), tur = turretDeg(theta) * D2R;

      spider.rotation.y = tur;
      arm.rotation.z = 0.12 + open * 0.5;
      cam.rotation.z = open * 2.1;

      // per-arm carriage height: w_i = 1 when arm i points at the dock
      for (let i = 0; i < 4; i++) {
        const w = Math.max(0, Math.cos(tur + i * Math.PI / 2)) ** 8;
        carriages[i].position.y = plateC + (1 - w) * LIFT + w * S;
      }

      // pogo pins ride with the seat: compressed as the plate lands on them
      const comp = 1 - 0.4 * clamp01(1 - S / 0.09);
      pins.forEach((p) => { p.scale.y = comp; p.position.y = 0.345 - 0.012 * (1 - comp); });

      // code voltage: live only while the plate is seated on the pins
      const live = contact(f);
      sig.mat.opacity = live ? 0.95 : 0;
      if (live && Math.abs(dTheta) > 0) sig.advance(Math.max(0, dTheta) * 0.006);

      // flash when the clamp closes and the byte is latched
      const k = smooth(338, 346, f) * (1 - smooth(348, 356, f));
      hit.scale.setScalar(0.001 + 0.34 * k);
    }

    return {
      root,
      pose,
      setLayer(key, on) {
        if (key === 'mag') ring.visible = on;
        if (key === 'wiring') wiring.visible = on;
      },
      callouts: [
        { n: 1, name: 'Interface plate', at: (v) => carriages[dockedIdx(state.theta)].localToWorld(v.set(-0.2, 0.02, 0.2)) }, // docked arm
        { n: 2, name: 'Guide rails', at: (v) => v.set(-0.78, 0.36, 0.7) },
        { n: 3, name: 'Alignment cones', at: (v) => v.set(-0.28, 0.32, 0.15) },
        { n: 4, name: 'Clamp arm', at: (v) => arm.localToWorld(v.set(0.6, 0.03, 0)) },
        { n: 5, name: 'Latch cam', at: (v) => v.set(-0.95, 0.32, 0.41) },
        { n: 6, name: 'Pogo pin strip', at: (v) => v.set(0.16, 0.36, 0.15) },
        { n: 7, name: 'Reference resistor · 1 kΩ', at: (v) => v.set(0.62, 0.33, 0.42) },
        { n: 8, name: 'Code resistor · one per tool', at: (v) => carriages[dockedIdx(state.theta)].localToWorld(v.set(0.26, 0.05, 0.16)) }, // docked arm
        { n: 9, name: 'Signal wire', at: (v) => v.set(1.02, 0.37, 0.52) },
        { n: 10, name: 'ESP32 · GPIO34', at: (v) => v.set(1.42, 0.24, 0.62) },
        { n: 11, name: 'Tool turret and slide', at: (v) => v.set(0, 1.48, -1.35) },
      ],
      readouts: [
        { label: 'Docked module', value: ({ s }) => contact(mod(s.theta, 360))
          ? { text: `${MODULES[dockedIdx(s.theta)].name} · 0x0${MODULES[dockedIdx(s.theta)].id}`, cls: 'on' }
          : 'open circuit' },
        { label: 'Code voltage', value: ({ s }) => {
            const f = mod(s.theta, 360);
            return contact(f) ? `${voltsFor(MODULES[dockedIdx(s.theta)]).toFixed(2)} V` : '0.00 V';
          } },
        { label: 'ADC counts', value: ({ s }) => contact(mod(s.theta, 360))
          ? `${countsFor(MODULES[dockedIdx(s.theta)])} / 4095` : '--' },
        { label: 'Clamp', value: ({ s }) => {
            const o = clampOpen(mod(s.theta, 360));
            return o < 0.05 ? { text: 'closed', cls: 'on' } : o > 0.9 ? 'open' : 'moving';
          } },
        { label: 'Swaps done', value: ({ s }) => `${swapsDone(s.theta)}` },
      ],
    };
  },
};
