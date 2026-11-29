/* =========================================================================
   Mechanism: CropGuard AI power distribution and the e-stop drill.
   Scale: 1 unit = 40 mm. The wiring tree is the one the build follows:
   SLA -> XT60 -> 20 A time-delay fuse -> rocker -> star distribution,
   then five fused branches (10 A motor L, 10 A motor R, 5 A UBEC servo
   rail, 5 A pump relay, 2 A logic buck). The e-stop is LOGIC-RATED: it
   pulls both BTS7960 EN/R_EN lines low and fires an ESP32 interrupt; it
   never breaks motor current. Physical battery disconnect is the
   rocker's job. Returns join only at the star bar (star ground).

   Driver variable theta = drill progress, 360 degrees = one full drill:
   power up, logic on, drive, e-stop, twist-release and re-arm.
   Current is drawn as flowing dots along the actual wire paths, advanced
   by how far theta moved — never wall time. Geometry is simplified; the
   topology, fuse ratings and currents are the real build values.
   ========================================================================= */
import { HUES, mod, clamp01, smooth } from '../kit.js';

// ---------- currents and voltages (from compute_power_budget.py outputs) ----------
const BUS = [[0, 0.0], [18, 0.0], [40, 12.6], [128, 12.6], [148, 11.4], [228, 11.5], [252, 12.4], [360, 12.4]];
const MOT = [[0, 0], [130, 0], [138, 5.6], [160, 0.9], [228, 0.9], [240, 0], [360, 0]];
const SRV = [[0, 0.0], [95, 0.02], [130, 0.02], [232, 0.02], [242, 1.8], [262, 0.35], [298, 0.05], [305, 0.02], [360, 0.02]];
const fOf = (t) => mod(t, 360);
function kf(f, pts) {
  if (f <= pts[0][0]) return pts[0][1];
  for (let k = 1; k < pts.length; k++) {
    if (f <= pts[k][0]) {
      const t = smooth(pts[k - 1][0], pts[k][0], f);
      return pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t;
    }
  }
  return pts[pts.length - 1][1];
}
const busV = (f) => kf(f, BUS);
const motA = (f) => kf(f, MOT);
const srvA = (f) => kf(f, SRV);

const C = { up: HUES.blue, logic: HUES.ochre, drive: HUES.grey, stop: HUES.red, arm: HUES.ochre };

// wire paths (x, y, z), reused by the tube and its flow stream
const V = (x, y, z) => [x, y, z];
const MAIN_RED = [V(-4.6, 2.5, -1.55), V(-2.9, 0.8, -1.55), V(-1.9, 0.8, -0.45), V(-0.9, 0.85, -1.3), V(0.1, 0.8, -0.5), V(0.3, 0.78, 0.1)];
const MAIN_BLK = [V(-4.6, 2.1, -1.2), V(-2.4, 0.55, -0.7), V(-0.2, 0.5, -0.3), V(0.3, 0.46, 0.1)];
const BR_L = [V(0.3, 0.78, -2.3), V(1.5, 0.75, -2.3), V(2.9, 0.75, -2.3), V(4.7, 0.65, -2.3), V(6.0, 0.5, -2.3)];
const BR_R = [V(0.3, 0.78, -1.1), V(1.5, 0.75, -1.1), V(2.9, 0.75, -1.1), V(4.7, 0.65, -1.1), V(6.0, 0.5, -1.1)];
const BR_UB = [V(0.3, 0.78, 0.1), V(1.5, 0.75, 0.1), V(2.9, 0.75, 0.1), V(3.9, 0.75, 0.1)];
const SRV_R = [V(3.9, 0.7, 0.1), V(4.7, 0.7, 0.1), V(5.4, 0.6, 0.1)];
const BR_P = [V(0.3, 0.78, 1.2), V(1.5, 0.75, 1.2), V(2.6, 0.8, 2.6), V(3.4, 0.8, 3.3)];
const PMP = [V(4.0, 0.8, 3.5), V(5.0, 0.75, 3.5), V(6.0, 0.6, 3.5)];
const BR_LG = [V(0.3, 0.78, 2.3), V(1.5, 0.75, 2.3), V(2.9, 0.75, 2.3), V(4.3, 0.75, 2.3), V(5.2, 0.75, 2.3)];
const GND_M1 = [V(6.0, 0.42, -2.3), V(3.0, 0.42, -2.3), V(0.3, 0.44, -2.3)];
const GND_M2 = [V(6.0, 0.42, -1.1), V(3.0, 0.42, -1.1), V(0.3, 0.44, -1.1)];
const GND_LG = [V(5.2, 0.44, 2.3), V(2.6, 0.44, 2.3), V(0.3, 0.44, 2.3)];
const GND_U = [V(5.2, 0.42, 0.1), V(2.6, 0.42, 0.1), V(0.3, 0.42, 0.1)];
const EN1 = [V(6.15, 0.95, 2.6), V(4.8, 1.2, 3.0), V(-1.0, 1.3, 3.3), V(-4.3, 1.15, 3.25), V(-2.0, 1.45, 1.4), V(2.6, 1.35, -1.0), V(3.3, 1.2, -1.95)];
const EN2 = [V(3.3, 1.2, -1.95), V(3.3, 1.2, -0.75)];

export default {
  id: 'power',
  meta: {
    pageTitle: 'CropGuard AI: the e-stop and the power rails',
    fig: 'Fig. 07',
    caption: 'CropGuard AI · power board · one e-stop drill',
    title: 'One press of the <em>e-stop</em>, end to end',
    lede: 'The wiring tree the build follows, from the SLA to the last sensor: one 20 A main fuse, five fused branches, a star ground, and an e-stop that pulls the driver enable lines low instead of breaking motor current. Watch the dots: every coloured stream is real current on a real wire.',
    titleBlock: { title: 'Power + e-stop', dwg: 'CG-PW-001' },
    alt: 'Interactive 3D sheet of the CropGuard AI power distribution board running one e-stop drill',
    layout: 'sheet',
  },
  cycle: 360,
  start: 60,
  phases: [
    { name: 'Power up', nick: 'close', list: 'Power up', short: 'POWER UP', key: 'Rocker closes', color: C.up,
      text: 'The rocker closes — the only part in the path rated to break battery current. Through the XT60 and the 20 A time-delay fuse the bus comes up to a resting 12.6 V.' },
    { name: 'Logic on', nick: 'boot', list: 'Logic on', short: 'LOGIC ON', key: '5 V rails rise', color: C.logic,
      text: 'The LM2596 brings up the 5 V logic rail and the ESP32 boots; the 5 A UBEC arms the servo rail. Servos never share a buck with logic — five MG996Rs would brown-out a 3 A LM2596 mid-demo.' },
    { name: 'Drive', nick: 'roll', list: 'Drive', short: 'DRIVE', key: 'PWM to the wheels', color: C.drive,
      text: 'Both BTS7960s are enabled and PWM drives the wheels. The bus sags about a volt under cruise current; firmware cuts PWM if any motor holds more than 10–12 A for a second (stall cutoff).' },
    { name: 'E-stop', nick: 'cut', list: 'E-stop', short: 'E-STOP', key: 'Enable lines drop', color: C.stop,
      text: 'The mushroom presses its logic-rated contact block: both EN/R_EN lines go low, the drivers cut, the wheels coast, and the ESP32 interrupt runs the safe-stow. Motor current was never in this path.' },
    { name: 'Re-arm', nick: 'reset', list: 'Re-arm', short: 'RE-ARM', key: 'Twist, release', color: C.arm,
      text: 'Twist-release pops the mushroom, the contacts close, the interrupt clears and the bus is armed again. The fault path and the power path stayed separate the whole drill.' },
  ],
  bounds: () => [0, 70, 130, 230, 300],
  instances: { count: 1, label: 'Board', short: 'Board', offset: [0] },
  driver: {
    inputLabel: 'Drill pace',
    inputHint: 'Drills per minute. One drill: power up, boot, drive, e-stop, re-arm.',
    input: 0.3,
    target: (x) => 2 + 8 * x,
    inputFormat: (x) => `${(2 + 8 * x).toFixed(1)} drills/min`,
    inertia: 2,
    degPerSec: (cpm) => cpm * 6,
  },
  speeds: [8, 4, 1],
  speed: 4,
  gauge: { max: 15, red: 13.2, minor: 0.5, major: 3, label: 'Bus volts', unit: 'V',
    value: (s) => busV(fOf(s.theta)),
    readout: (v) => v.toFixed(1), tick: (v) => v.toFixed(0) },
  plot: { label: 'Bus voltage vs drill', x: (phi) => phi / 360, y: (phi) => 0.25 + busV(phi) / 21,
    yUnit: 'volts', xTicks: ['0°', 'one drill', '360°'], yMin: 1.15 },
  chart: { label: 'E-stop drill', note: 'Red tick: logic up (70°), the press (230°), twist-release (300°). The sag during drive is real: 2 × 0.9 A cruise.',
    markers: [{ at: 70, kind: 'tick' }, { at: 230, kind: 'tick' }, { at: 300, kind: 'tick' }] },
  layers: [
    { key: 'flow', label: 'Current flow', on: true },
    { key: 'signal', label: 'Enable lines', on: true },
  ],
  view: { target: [0.2, 1.4, 0.3], dir: [3.4, 2.6, 3.4], radius: 13.2, radiusFigure: 13.8, radiusCompact: 16.5,
    minDist: 6, maxDist: 44, box: [[-8.2, -1.2, -5.1], [8.2, 4.8, 5.1]] },
  compactCallouts: [1, 4, 7, 11, 12],

  actions: [
    { label: 'Run the e-stop drill',
      run(state) {
        const f = mod(state.theta, 360);
        let to = state.theta + ((230 - f) + 360) % 360;
        if (to - state.theta < 2) to += 360;
        state.playing = false;
        state.tween = { from: state.theta, to, t: 0, dur: 1.2 };
      } },
  ],

  build(kit, { state }) {
    const { THREE, part, toon, M, markLine, stream, scene } = kit;
    const root = new THREE.Group();
    scene.add(root);
    const vCyl = (r, len, seg = 24) => new THREE.CylinderGeometry(r, r, len, seg);
    const zCyl = (r, len, seg = 24) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
    const xCyl = (r, len, seg = 24) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2);
    const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
    const tube = (pl, r, mat) => part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
      pl.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), 24, r, 5), mat, { edges: false, outline: false });

    // extra palette
    const red = toon('#cf6a55');
    const blk = toon('#8a93a3');
    const amber = toon('#d9a441', { transparent: true, opacity: 0.8 });
    const yellow = toon('#e0b968');
    const sig = toon('#b9c2cc');

    /* ---------- mounting board + standoffs ---------- */
    const board = part(box(13, 0.5, 8.6), M.alloy);
    board.position.set(0, -0.25, 0);
    root.add(board);
    [[-6.1, -4.0], [6.1, -4.0], [-6.1, 4.0], [6.1, 4.0]].forEach(([sx, sz]) => {
      const st = part(vCyl(0.22, 0.7, 12), M.steel);
      st.position.set(sx, -0.85, sz);
      root.add(st);
    });

    /* ---------- battery ---------- */
    const sla = part(box(3.8, 2.3, 1.7), M.dark);
    sla.position.set(-5.0, 1.15, -1.4);
    root.add(sla);
    [-1.55, 2.05].forEach((dx) => {
      const term = part(vCyl(0.14, 0.28, 10), M.copper);
      term.position.set(-5.0 - 1.4 + dx, 2.42, -1.75);
      root.add(term);
    });
    const carry = part(box(2.6, 0.12, 0.3), M.steel);
    carry.position.set(-5.0, 2.4, -1.05);
    root.add(carry);
    const label = part(box(2.2, 1.1, 0.02), M.alloy, { edges: 0 });
    label.position.set(-5.0, 1.2, -0.54);
    root.add(label);

    /* ---------- XT60, main fuse, rocker ---------- */
    const xt = part(box(0.6, 0.5, 0.9), yellow);
    xt.position.set(-2.9, 0.4, -1.55);
    root.add(xt);
    const fuseMainBody = part(box(1.3, 0.55, 0.7), M.valve);
    fuseMainBody.position.set(-1.9, 0.5, -0.45);
    root.add(fuseMainBody);
    const fuseMain = part(box(0.7, 0.28, 0.42), amber, { edges: 0 });
    fuseMain.position.set(-1.9, 0.62, -0.45);
    root.add(fuseMain);
    const rockerBody = part(box(1.0, 0.7, 0.7), M.dark);
    rockerBody.position.set(-0.9, 0.5, -1.3);
    root.add(rockerBody);
    const rocker = part(box(0.55, 0.2, 0.45), red);
    rocker.position.set(-0.9, 0.92, -1.3);
    root.add(rocker);

    /* ---------- star distribution bars ---------- */
    const barRed = part(box(0.24, 0.24, 5.0), M.copper);
    barRed.position.set(0.3, 0.78, 0.1);
    root.add(barRed);
    const barBlk = part(box(0.24, 0.24, 5.0), blk);
    barBlk.position.set(0.3, 0.44, 0.1);
    root.add(barBlk);
    [-2.3, -1.1, 0.1, 1.2, 2.3].forEach((bz) => {
      const screw = part(vCyl(0.08, 0.16, 8), M.copper, { edges: 0, outline: false });
      screw.position.set(0.3, 0.98, bz);
      root.add(screw);
      const scr2 = part(vCyl(0.08, 0.16, 8), M.steel, { edges: 0, outline: false });
      scr2.position.set(0.3, 0.64, bz);
      root.add(scr2);
    });

    /* ---------- branch fuses (10 / 10 / 5 / 5 / 2 A) ---------- */
    const FUSE_Z = [-2.3, -1.1, 0.1, 1.2, 2.3];
    FUSE_Z.forEach((bz, k) => {
      const body = part(box(1.0, 0.5, 0.6), M.valve);
      body.position.set(1.5, 0.5, bz);
      root.add(body);
      const win = part(box(0.55, 0.24, 0.4), amber, { edges: 0 });
      win.position.set(1.5, 0.6, bz);
      root.add(win);
      void k;
    });

    /* ---------- BTS7960 drivers + motors ---------- */
    [[-2.3], [-1.1]].forEach(([bz]) => {
      const b = part(box(1.6, 0.14, 1.5), M.valve);
      b.position.set(3.6, 0.3, bz);
      root.add(b);
      for (let k = 0; k < 4; k++) {
        const fin = part(box(1.3, 0.55, 0.08), M.steel, { edges: 0, outline: false });
        fin.position.set(3.6, 0.62, bz - 0.5 + k * 0.3);
        root.add(fin);
      }
      [[-0.45], [0.45]].forEach(([dx]) => {
        const t = part(box(0.3, 0.4, 0.3), M.dark, { edges: 0 });
        t.position.set(3.6 + dx, 0.55, bz + 0.72);
        root.add(t);
      });
      for (let k = 0; k < 3; k++) {
        const pin = part(vCyl(0.035, 0.16, 6), M.copper, { edges: 0, outline: false });
        pin.position.set(3.0 + k * 0.14, 0.72, bz - 0.82);
        root.add(pin);
      }
      // motor: terminal block + spinning shaft stub
      const mTerm = part(box(0.5, 0.5, 0.6), M.dark);
      mTerm.position.set(6.0, 0.4, bz);
      root.add(mTerm);
      const shaft = part(xCyl(0.09, 0.9, 10), M.steel);
      shaft.position.set(6.85, 0.55, bz);
      root.add(shaft);
    });
    const shaftMarkL = markLine(0.28, 0.09);
    shaftMarkL.position.set(6.85, 0.55, -2.3);
    root.add(shaftMarkL);
    const shaftMarkR = markLine(0.28, 0.09);
    shaftMarkR.position.set(6.85, 0.55, -1.1);
    root.add(shaftMarkR);

    /* ---------- UBEC + 4700 uF + servo rail ---------- */
    const ubec = part(box(1.3, 0.55, 0.9), M.dark);
    ubec.position.set(3.5, 0.45, 0.1);
    root.add(ubec);
    const capU = part(vCyl(0.38, 0.95, 14), blk);
    capU.position.set(4.7, 0.62, 0.1);
    root.add(capU);
    const stripe = part(box(0.06, 0.8, 0.1), M.alloy, { edges: 0, outline: false });
    stripe.position.set(4.7 - 0.38, 0.62, 0.1);
    root.add(stripe);
    const srvBar = part(box(0.2, 0.2, 1.6), M.copper);
    srvBar.position.set(5.4, 0.5, 0.1);
    root.add(srvBar);
    const servo = part(box(0.5, 1.1, 0.95), M.valve);
    servo.position.set(6.5, 0.62, 0.1);
    root.add(servo);
    const horn = part(zCyl(0.16, 0.06, 12), M.dark, { outline: false });
    horn.position.set(6.5, 1.2, 0.4);
    root.add(horn);

    /* ---------- relay + dosing pump branch ---------- */
    const relay = part(box(1.2, 0.8, 1.0), M.dark);
    relay.position.set(3.5, 0.55, 3.5);
    root.add(relay);
    const rLed = part(vCyl(0.05, 0.1, 8), red, { edges: 0, outline: false });
    rLed.position.set(3.1, 1.0, 3.5);
    root.add(rLed);
    const pump = part(box(0.9, 0.8, 1.1), M.valve);
    pump.position.set(6.2, 0.55, 3.5);
    root.add(pump);
    const pTube = part(new THREE.TorusGeometry(0.3, 0.07, 8, 20), M.glass, { outline: false });
    pTube.rotation.y = Math.PI / 2;
    pTube.position.set(6.2, 1.3, 3.5);
    root.add(pTube);

    /* ---------- buck + logic rail + ESP32 ---------- */
    const buck = part(box(1.4, 0.14, 1.0), M.valve);
    buck.position.set(3.5, 0.3, 2.3);
    root.add(buck);
    const toroid = part(new THREE.TorusGeometry(0.3, 0.11, 8, 18), M.dark, { outline: false });
    toroid.rotation.x = Math.PI / 2;
    toroid.position.set(3.3, 0.45, 2.3);
    root.add(toroid);
    const trim = part(box(0.22, 0.22, 0.22), M.steel, { outline: false });
    trim.position.set(3.9, 0.45, 2.1);
    root.add(trim);
    const lgBar = part(box(0.2, 0.2, 1.4), M.copper);
    lgBar.position.set(5.2, 0.55, 2.3);
    root.add(lgBar);
    const capL = part(vCyl(0.22, 0.6, 12), blk, { outline: false });
    capL.position.set(5.9, 0.45, 1.75);
    root.add(capL);
    const esp = part(box(0.8, 0.1, 0.5), M.valve);
    esp.position.set(6.5, 0.35, 2.55);
    root.add(esp);
    const canE = part(box(0.3, 0.09, 0.3), M.steel, { outline: false });
    canE.position.set(6.4, 0.42, 2.6);
    root.add(canE);
    const usbE = part(box(0.12, 0.08, 0.16), M.dark, { outline: false });
    usbE.position.set(6.95, 0.36, 2.55);
    root.add(usbE);
    const ledBoot = part(vCyl(0.045, 0.09, 8), toon(HUES.blue), { edges: 0, outline: false });
    ledBoot.position.set(6.3, 0.44, 2.4);
    root.add(ledBoot);
    const ledInt = part(vCyl(0.045, 0.09, 8), red, { edges: 0, outline: false });
    ledInt.position.set(6.62, 0.44, 2.4);
    root.add(ledInt);

    /* ---------- e-stop station (logic-rated) ---------- */
    const esBase = part(box(1.3, 0.3, 1.1), M.dark);
    esBase.position.set(-4.6, 0.15, 3.3);
    root.add(esBase);
    const esPost = part(vCyl(0.16, 0.6, 12), M.steel);
    esPost.position.set(-4.6, 0.6, 3.3);
    root.add(esPost);
    const esBox = part(box(0.85, 0.5, 0.5), M.valve);
    esBox.position.set(-4.6, 1.25, 3.3);
    root.add(esBox);
    const mushroom = new THREE.Group();
    mushroom.position.set(-4.6, 1.62, 3.3);
    root.add(mushroom);
    mushroom.add(part(new THREE.SphereGeometry(0.32, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), red));
    const guard = part(new THREE.TorusGeometry(0.42, 0.045, 8, 22), yellow, { outline: false });
    guard.rotation.x = Math.PI / 2;
    guard.position.set(-4.6, 1.58, 3.3);
    root.add(guard);
    // contact block behind: two blades that separate when pressed
    const bladeL = part(box(0.07, 0.6, 0.16), M.copper);
    bladeL.position.set(-4.25, 1.15, 3.05);
    root.add(bladeL);
    const bladeR = part(box(0.07, 0.6, 0.16), M.copper);
    bladeR.position.set(-4.25, 1.15, 3.55);
    root.add(bladeR);

    /* ---------- wires ---------- */
    root.add(tube(MAIN_RED, 0.05, red));
    root.add(tube(MAIN_BLK, 0.05, blk));
    root.add(tube(BR_L, 0.045, red));
    root.add(tube(BR_R, 0.045, red));
    root.add(tube(BR_UB, 0.04, red));
    root.add(tube(SRV_R, 0.04, red));
    root.add(tube(BR_P, 0.04, red));
    root.add(tube(PMP, 0.04, red));
    root.add(tube(BR_LG, 0.04, red));
    root.add(tube(GND_M1, 0.04, blk));
    root.add(tube(GND_M2, 0.04, blk));
    root.add(tube(GND_LG, 0.032, blk));
    root.add(tube(GND_U, 0.032, blk));
    const enWires = new THREE.Group();
    root.add(enWires);
    enWires.add(tube(EN1, 0.028, sig));
    enWires.add(tube(EN2, 0.028, sig));

    /* ---------- flow streams (one per live path) ---------- */
    const mk = (pl, color, parent, size = 5.5) => stream(pl.map((p) => new THREE.Vector3(p[0], p[1], p[2])), color, { count: 22, size, parent });
    const flowG = new THREE.Group();
    root.add(flowG);
    const sMain = mk(MAIN_RED, 0xe5482f, flowG);
    const sL = mk(BR_L, 0xe5482f, flowG, 5);
    const sR = mk(BR_R, 0xe5482f, flowG, 5);
    const sU = mk(BR_UB.concat(SRV_R), 0xe5482f, flowG, 5);
    const sP = mk(BR_P.concat(PMP), 0xe5482f, flowG, 5);
    const sG = mk(BR_LG, 0xe5482f, flowG, 5);
    const sEn = mk(EN1.concat(EN2), 0xd98e04, flowG, 5);
    [sMain, sL, sR, sU, sP, sG, sEn].forEach((s) => { s.mat.opacity = 0; });

    // live values for callouts
    const live = { busV: 0, pressK: 0 };

    /* ================= pose: everything from theta ================= */
    let spinAcc = 0;
    function pose(theta, dt, s) {
      void s;
      const f = fOf(theta);
      const pressK = smooth(230, 236, f) * (1 - smooth(300, 306, f));
      live.pressK = pressK;
      live.busV = busV(f);

      // rocker + mushroom + contact blades
      rocker.rotation.x = 0.55 * (1 - smooth(18, 26, f));
      mushroom.position.y = 1.62 - 0.24 * pressK;
      bladeL.rotation.z = 0.45 * pressK;
      bladeR.rotation.z = -0.45 * pressK;
      void dt;

      // EN line group visibility is continuous via stream opacity; wires stay drawn
      enWires.visible = true;

      // motor shafts spin while driving
      const driveGate = smooth(130, 136, f) * (1 - smooth(236, 246, f));
      spinAcc += driveGate * 1.0;
      shaftMarkL.rotation.x = -spinAcc * 0.35;
      shaftMarkR.rotation.x = -spinAcc * 0.35;

      // LEDs
      const bootOn = f >= 90 && f < 135 && (mod(f, 26) < 13);
      ledBoot.scale.setScalar(bootOn ? 1.8 : 0.7);
      const intOn = f >= 236 && f < 310;
      ledInt.scale.setScalar(intOn ? 1.8 : 0.7);
      rLed.scale.setScalar(f >= 170 && f < 214 ? 1.8 : 0.7);

      // flow gating by phase
      const mainOn = smooth(20, 30, f);
      const logicOn = smooth(95, 105, f);
      const stow = smooth(240, 248, f) * (1 - smooth(290, 300, f));
      const pulse = smooth(170, 176, f) * (1 - smooth(206, 214, f));
      const enOn = smooth(126, 134, f) * (1 - smooth(234, 242, f)) + smooth(315, 322, f) * 0.55;
      sMain.mat.opacity = 0.9 * mainOn;
      sL.mat.opacity = 0.85 * mainOn * driveGate;
      sR.mat.opacity = 0.85 * mainOn * driveGate;
      sU.mat.opacity = 0.8 * mainOn * (logicOn * (1 - smooth(232, 240, f)) + stow);
      sP.mat.opacity = 0.8 * mainOn * pulse;
      sG.mat.opacity = 0.8 * mainOn * logicOn;
      sEn.mat.opacity = 0.85 * clamp01(enOn);

      // advance streams by theta fraction (never wall time)
      const dTh = Math.min(Math.abs(theta - (pose.last ?? theta)), 30) * (theta >= (pose.last ?? theta) ? 1 : -1);
      pose.last = theta;
      const adv = dTh / 900;
      [sMain, sL, sR, sU, sP, sG, sEn].forEach((st) => { if (st.mat.opacity > 0.01) st.advance(adv); });
    }

    return {
      root,
      pose,
      setLayer(key, on) {
        if (key === 'flow') [sMain, sL, sR, sU, sP, sG, sEn].forEach((st) => { st.points.visible = on; });
        if (key === 'signal') enWires.visible = on;
      },
      callouts: [
        { n: 1, name: '12 V 7 Ah SLA', at: (v) => v.set(-5.0, 1.6, -1.4) },
        { n: 2, name: 'XT60 main connector', at: (v) => v.set(-2.9, 0.55, -1.55) },
        { n: 3, name: '20 A main fuse, time-delay', at: (v) => v.set(-1.9, 0.65, -0.45) },
        { n: 4, name: 'Rocker — battery disconnect', at: (v) => v.set(-0.9, 1.0, -1.3) },
        { n: 5, name: 'Star distribution + ground bar', at: (v) => v.set(0.3, 1.0, -0.6) },
        { n: 6, name: '10 A branch fuses (motors)', at: (v) => v.set(1.5, 0.62, -1.7) },
        { n: 7, name: 'BTS7960 + EN pin header', at: (v) => v.set(3.6, 0.75, -2.3) },
        { n: 8, name: '5 A UBEC + 4700 µF', at: (v) => v.set(4.7, 1.1, 0.1) },
        { n: 9, name: 'Servo rail, 5× MG996R', at: (v) => v.set(6.5, 0.9, 0.1) },
        { n: 10, name: 'LM2596 → 5 V logic rail', at: (v) => v.set(3.5, 0.5, 2.3) },
        { n: 11, name: 'ESP32 + boot/INT LEDs', at: (v) => v.set(6.5, 0.55, 2.55) },
        { n: 12, name: 'E-stop — logic-rated block', at: (v) => v.set(-4.6, 1.75, 3.3) },
        { n: 13, name: 'Relay + dosing pump branch', at: (v) => v.set(4.9, 0.85, 3.5) },
      ],
      readouts: [
        { label: 'Bus voltage', value: ({ s }) => `${busV(fOf(s.theta)).toFixed(1)} V` },
        { label: 'Motors L · R', value: ({ s }) => {
            const a = motA(fOf(s.theta));
            return a < 0.05 ? '0.0 · 0.0 A' : `${(a * 0.97).toFixed(1)} · ${a.toFixed(1)} A`;
          } },
        { label: 'Logic rail', value: ({ s }) => fOf(s.theta) >= 100 ? '5.0 V' : '0.0 V' },
        { label: 'Servo rail', value: ({ s }) => `${srvA(fOf(s.theta)).toFixed(2)} A` },
        { label: 'E-stop', value: ({ s }) => {
            const f = fOf(s.theta);
            return pressNow(f) ? 'OPEN — latched' : f >= 306 ? 'CLOSED — armed' : 'CLOSED';
          } },
        { label: 'ESP32 INT', value: ({ s }) => (fOf(s.theta) >= 236 && fOf(s.theta) < 310) ? 'FIRED → safe-stow' : '—' },
      ],
    };
    function pressNow(f) { return f >= 236 && f < 300; }
  },
};
