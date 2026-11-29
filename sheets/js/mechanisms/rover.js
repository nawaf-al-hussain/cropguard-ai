/* =========================================================================
   Mechanism: CropGuard AI base + transplanter module, one full cycle.
   Scale: 1 unit = 200 mm. The base carries each plug: the winch lowers the
   gripper into the next magazine cell, the fingers close on the plug, the
   base drives one hole pitch forward, the plug is set into the marked hole,
   and the trial is logged. Wheel encoders do all the aiming.

   Driver variable theta = cycle progress, 360 degrees = one plug placed.
   The ground scrolls left so the robot stays in frame; the hole pattern,
   the berms and the seedling row all repeat with the hole pitch, so the
   scroll is seamless. Every position is a closed-form function of theta.
   Geometry is simplified, the choreography is the one the module runs:
   descend, grip, lift, carry, place, log (matches the firmware flowchart).
   ========================================================================= */
import { HUES, mod, clamp01, smooth, D2R } from '../kit.js';

// ---------- dimensions (1 unit = 200 mm) ----------
const U_MM = 200;                       // mm per unit
const P = 3.0;                          // hole pitch = magazine cell pitch = 600 mm
const WHEEL_R = 0.5;                    // 100 mm dia wheels
const MM_PER_TICK = Math.PI * 100 / 20; // 20-slot encoder disc: 15.7 mm per tick
const PULLEY_Y = 4.0;                   // boom height, 0.8 m
const BED_TOP = 1.0;                    // 0.2 m raised bed
const GRIPPER_X = 0.9, GRIPPER_Z = 3.95;// boom tip, over the bed centreline
const CELLS = [0.9, -2.1, -5.1, -8.1];  // magazine cell x, pitch = hole pitch
const HOLE_PERIOD = 24, HOLE_MIN = -12; // 8 holes x 3.0 pitch: seamless window

// ---------- closed-form kinematics ----------
const nOf = (theta) => Math.floor(theta / 360);
const fOf = (theta) => mod(theta, 360);

/** keyframe interpolation: pts = [[deg, value], ...] ascending, smoothstep between */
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

/** winch rope length (units): rest 0.16, cell grip 0.78, carry 0.56, hole 2.74 */
const ropePts = [[0, 0.16], [20, 0.16], [60, 0.78], [100, 0.78], [130, 0.56], [240, 0.56], [290, 2.74], [310, 2.74], [345, 0.16], [360, 0.16]];
const ropeLen = (f) => kf(f, ropePts);

/** finger opening 1 = open, 0 = closed on plug */
const openPts = [[0, 1], [60, 1], [100, 0], [290, 0], [310, 1], [360, 1]];
const fingerOpen = (f) => kf(f, openPts);

/** forward travel (units): the base drives one pitch during CARRY */
const travelOf = (theta) => (nOf(theta) + smooth(110, 240, fOf(theta))) * P;

/** plugs placed: one per completed cycle (release at f = 300) */
const placedOf = (theta) => nOf(theta) + (fOf(theta) >= 300 ? 1 : 0);

/** winch servo current (A): close and lift cost the most */
const ampPts = [[0, 0.12], [20, 0.35], [55, 0.5], [75, 1.35], [100, 1.5], [130, 1.6], [160, 0.9], [200, 0.35], [240, 0.3], [265, 0.5], [290, 0.55], [300, 0.3], [330, 1.2], [345, 0.5], [360, 0.12]];
const servoAmps = (f) => kf(f, ampPts);

const C = { grip: HUES.blue, carry: HUES.grey, set: HUES.ochre, log: HUES.red };

export default {
  id: 'rover',
  meta: {
    pageTitle: 'CropGuard AI: how the base transplants',
    fig: 'Fig. 04',
    caption: 'CropGuard AI · base + transplanter module · one plug per cycle',
    title: 'How the robot <em>carries each plug</em> to its hole',
    lede: 'The transplanter module grips plugs from an onboard magazine while the base supplies the reach: grip, drive one pitch, set the plug, log the trial. Wheel encoders do all the aiming, so the row stays straight with no camera involved.',
    titleBlock: { title: 'Transplanter run', dwg: 'CG-TP-001' },
    alt: 'Interactive 3D sheet of the CropGuard AI base carrying a plug from its magazine to a bed hole',
    layout: 'sheet',
  },
  cycle: 360,
  start: 20,
  phases: [
    { name: 'Grip', nick: 'pinch', list: 'Grip', short: 'GRIP', key: 'Fingers close', color: C.grip,
      text: 'The winch pays out rope and the gripper sinks into the next magazine cell. The fingers close on the plug, break it free of its cup, and lift it clear.' },
    { name: 'Carry', nick: 'haul', list: 'Carry', short: 'CARRY', key: 'Base drives', color: C.carry,
      text: 'The base drives one hole pitch forward with the plug held high. Wheel encoders count ticks the whole way: odometry, not sight, decides when to stop.' },
    { name: 'Place', nick: 'set', list: 'Place', short: 'PLACE', key: 'Down to soil', color: C.set,
      text: 'Over the marked hole the winch lowers the plug to soil depth. The fingers open, the plug settles into the bed, and the rope runs back up.' },
    { name: 'Log', nick: 'note', list: 'Log', short: 'LOG', key: 'Trial recorded', color: C.log,
      text: 'The ESP32 logs the trial: plugs placed, travel, ticks and drift. The magazine feeds the next plug while the base rolls on to the next hole.' },
  ],
  bounds: () => [0, 110, 240, 330],
  instances: { count: 1, label: 'Robot', short: 'Robot', offset: [0] },
  driver: {
    inputLabel: 'Field pace',
    inputHint: 'Plugs per minute. One cycle grips, carries one pitch and sets one plug.',
    input: 0.35,
    target: (x) => 3 + 6 * x,
    inputFormat: (x) => `${Math.round(3 + 6 * x)} plugs/min`,
    inertia: 2,
    degPerSec: (cpm) => cpm * 6,
  },
  speeds: [8, 4, 1],
  speed: 4,
  gauge: { max: 3, red: 2.4, minor: 0.1, major: 0.5, label: 'Winch servo', unit: 'A',
    value: (s) => servoAmps(fOf(s.theta)),
    readout: (v) => v.toFixed(2), tick: (v) => v.toFixed(1) },
  plot: { label: 'Winch rope length vs cycle', x: (phi) => phi / 360, y: (phi) => ropeLen(phi) / 2.9,
    yUnit: 'rope', xTicks: ['0°', 'one plug cycle', '360°'], yMin: 1.15 },
  chart: { label: 'Transplant cycle', note: 'Red tick: the plug is set and logged. Each cycle advances the row one pitch.',
    markers: [{ at: 300, kind: 'tick' }] },
  layers: [
    { key: 'seedl', label: 'Placed seedlings', on: true },
    { key: 'rack', label: 'Magazine rail', on: true },
    { key: 'loom', label: 'Power loom', on: true },
  ],
  view: { target: [0, 1.8, 1.5], dir: [3.0, 2.0, 4.4], radius: 8.5, radiusFigure: 8.8, radiusCompact: 11,
    minDist: 5, maxDist: 36, box: [[-9.6, 0, -1.8], [4.8, 4.7, 5.1]] },
  compactCallouts: [1, 4, 7, 8, 10, 12],

  build(kit, { state }) {
    const { THREE, part, ghost, toon, M, lineMat, markLine, stream, flash, scene } = kit;
    const root = new THREE.Group();
    scene.add(root);
    const vCyl = (r, len, seg = 24, open = false) => new THREE.CylinderGeometry(r, r, len, seg, 1, open);
    const zCyl = (r, len, seg = 24) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
    const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

    // extra palette: soil, dark hole interior, leaves, red loom
    const soil = toon('#c3b294');
    const holeIn = toon('#6a7482');
    const leaf = toon('#8fae74');
    const leafDark = toon('#7ea266');
    const loomRed = toon('#cf6a55');

    /* ================= ground: bed, berms, holes, seedlings ================= */
    const bed = new THREE.Group();
    root.add(bed);
    const soilStrip = part(box(24, 1.0, 2.2), soil);
    soilStrip.position.set(0, 0.5, 3.9);
    bed.add(soilStrip);
    [-0.95, 0.95].forEach((dz) => {
      const berm = part(box(24, 1.3, 0.25), soil);
      berm.position.set(0, 0.65, 3.9 + dz);
      bed.add(berm);
    });
    // bench line the robot sits on
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(
      [new THREE.Vector3(-9.4, 0.001, -0.9), new THREE.Vector3(4.6, 0.001, -0.9)]), lineMat));

    // 8 identical holes, seamless modulo window (pattern period 24 = window width)
    const holeGeo = vCyl(0.17, 0.36, 14);
    const holes = [];
    for (let m = 0; m < 8; m++) {
      const h = part(holeGeo, holeIn, { edges: 0, outline: false });
      h.position.set(0, BED_TOP - 0.16, GRIPPER_Z);
      bed.add(h);
      holes.push(h);
    }

    // seedling pool: plug of soil + two leaf cones, one per placed hole
    const seedlG = new THREE.Group();
    root.add(seedlG);
    const seedlings = [];
    for (let c = 0; c < 8; c++) {
      const g = new THREE.Group();
      const soilPlug = part(new THREE.CylinderGeometry(0.075, 0.1, 0.22, 12), soil, { edges: 0 });
      soilPlug.position.y = 0.11;
      g.add(soilPlug);
      [[0.16, 0.3, 0.22], [-0.14, 0.26, -0.1]].forEach((t) => {
        const lf = part(new THREE.ConeGeometry(0.07, 0.3, 6), c % 2 ? leaf : leafDark, { edges: 0, outline: false });
        lf.position.set(t[0], 0.38, t[2]);
        lf.rotation.z = t[0] > 0 ? -0.5 : 0.5;
        g.add(lf);
      });
      g.visible = false;
      seedlG.add(g);
      seedlings.push(g);
    }
    /* ================= the robot (fixed at origin, ground scrolls) ================= */
    const robot = new THREE.Group();
    root.add(robot);

    // chassis frame
    const deck = part(box(3.5, 0.1, 2.5), M.alloy);
    deck.position.set(0, 1.25, 0);
    robot.add(deck);
    [-1.16, 1.16].forEach((dz) => {
      const rail = part(box(3.5, 0.18, 0.18), M.steel);
      rail.position.set(0, 1.05, dz);
      robot.add(rail);
    });
    [-1.2, 0, 1.2].forEach((dx) => {
      const cross = part(box(0.14, 0.14, 2.3), M.steel);
      cross.position.set(dx, 1.05, 0);
      robot.add(cross);
    });

    // drive wheels + encoder discs + gearbox pods (2WD: one per side)
    const tyreGeo = zCyl(0.5, 0.28, 26);
    const hubGeo = zCyl(0.14, 0.34, 12);
    const discGeo = zCyl(0.3, 0.03, 20);
    const spokeGeo = box(0.06, 0.72, 0.05);
    const wheelGs = [];
    [[1.25, -0.2], [-1.25, -0.2]].forEach(([wz, wx]) => {
      const wg = new THREE.Group();
      wg.position.set(wx, WHEEL_R, wz);
      const tyre = part(tyreGeo, M.rubber);
      wg.add(tyre);
      wg.add(part(hubGeo, M.steel, { outline: false }));
      const disc = part(discGeo, M.ceramic, { edges: 0, outline: false });
      disc.position.z = wz > 0 ? 0.17 : -0.17;
      wg.add(disc);
      const mark = markLine(0.09, 0.12);
      mark.position.z = wz > 0 ? 0.19 : -0.19;
      wg.add(mark);
      [0, 1, 2].forEach((k) => {
        const sp = part(spokeGeo, M.steel, { outline: false });
        sp.rotation.z = k * Math.PI / 3;
        wg.add(sp);
      });
      robot.add(wg);
      wheelGs.push(wg);
      // gearbox pod inboard
      const pod = part(box(0.45, 0.5, 0.35), M.dark);
      pod.position.set(wx - 0.05, 0.5, wz > 0 ? wz - 0.42 : wz + 0.42);
      robot.add(pod);
      const shaft = part(zCyl(0.05, 0.3, 8), M.steel, { edges: 0, outline: false });
      shaft.position.set(wx, 0.5, wz > 0 ? wz - 0.25 : wz + 0.25);
      robot.add(shaft);
    });

    // casters front and rear (centered)
    [[1.3], [-1.5]].forEach(([cx]) => {
      const plate = part(box(0.24, 0.05, 0.24), M.dark);
      plate.position.set(cx, 0.98, 0);
      robot.add(plate);
      const forkA = part(box(0.06, 0.5, 0.08), M.steel, { outline: false });
      forkA.position.set(cx, 0.7, 0.12);
      robot.add(forkA);
      const forkB = forkA.clone();
      forkB.position.z = -0.12;
      robot.add(forkB);
      const cw = part(zCyl(0.25, 0.16, 16), M.rubber);
      cw.position.set(cx, 0.25, 0);
      robot.add(cw);
    });

    // SLA battery under the deck, nudged out on the work side so it reads
    const sla = part(box(0.75, 0.47, 0.32), M.dark);
    sla.position.set(-0.2, 0.85, 0.35);
    robot.add(sla);
    [-0.25, 0.25].forEach((dx) => {
      const term = part(vCyl(0.035, 0.09, 8), M.copper, { outline: false });
      term.position.set(-0.2 + dx, 1.12, 0.35);
      robot.add(term);
    });
    const label = part(box(0.4, 0.2, 0.02), M.alloy, { edges: 0 });
    label.position.set(-0.2, 0.85, 0.52);
    robot.add(label);

    // ESP32 DevKit V1 on the deck, rear left
    const esp = part(box(0.27, 0.05, 0.14), M.valve);
    esp.position.set(-1.0, 1.33, -0.5);
    robot.add(esp);
    const can = part(box(0.12, 0.045, 0.1), M.steel, { outline: false });
    can.position.set(-1.05, 1.37, -0.5);
    robot.add(can);
    const usb = part(box(0.06, 0.035, 0.08), M.dark, { outline: false });
    usb.position.set(-1.15, 1.33, -0.5);
    robot.add(usb);
    for (let k = 0; k < 8; k++) {
      const pin = part(vCyl(0.008, 0.05, 6), M.copper, { edges: 0, outline: false });
      pin.position.set(-0.95 + k * 0.026, 1.38, -0.44);
      robot.add(pin);
    }

    // BTS7960 drivers with heat sink fins, one per side of the deck
    [[0.2, 0.75], [0.2, -0.75]].forEach(([bx, bz]) => {
      const body = part(box(0.22, 0.1, 0.27), M.valve);
      body.position.set(bx, 1.33, bz);
      robot.add(body);
      for (let k = 0; k < 4; k++) {
        const fin = part(box(0.2, 0.1, 0.02), M.steel, { edges: 0, outline: false });
        fin.position.set(bx, 1.42, bz - 0.09 + k * 0.055);
        robot.add(fin);
      }
    });

    // buck + UBEC
    [[-0.35, 0.9, M.valve], [-0.35, 1.18, M.steel]].forEach(([bx, bz, mt]) => {
      const b = part(box(0.16, 0.06, 0.22), mt);
      b.position.set(bx, 1.33, bz - 0.9);
      robot.add(b);
    });

    // laptop on the rear deck (AI perception runs there)
    const lapBase = part(box(0.62, 0.03, 0.45), M.dark);
    lapBase.position.set(-0.7, 1.32, -0.45);
    robot.add(lapBase);
    const lapLid = part(box(0.62, 0.45, 0.02), M.dark);
    lapLid.position.set(-1.0, 1.53, -0.45);
    lapLid.rotation.z = 1.75;
    robot.add(lapLid);

    // e-stop on a rear corner post
    const estopPost = part(vCyl(0.05, 0.5, 10), M.steel);
    estopPost.position.set(1.62, 1.55, 0.6);
    robot.add(estopPost);
    const estopBox = part(box(0.16, 0.14, 0.1), M.dark);
    estopBox.position.set(1.62, 1.85, 0.6);
    robot.add(estopBox);
    const mushroom = part(new THREE.SphereGeometry(0.09, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.rubber);
    mushroom.position.set(1.62, 1.92, 0.6);
    robot.add(mushroom);
    const guard = part(new THREE.TorusGeometry(0.12, 0.018, 8, 20), M.valve, { outline: false });
    guard.rotation.x = Math.PI / 2;
    guard.position.set(1.62, 1.9, 0.6);
    robot.add(guard);

    // camera mast at the front
    const camMast = part(vCyl(0.04, 1.1, 10), M.steel);
    camMast.position.set(1.5, 1.8, -0.4);
    robot.add(camMast);
    const cam = part(box(0.18, 0.1, 0.12), M.dark);
    cam.position.set(1.5, 2.4, -0.28);
    cam.rotation.x = 0.35;
    robot.add(cam);
    const lens = part(vCyl(0.035, 0.03, 10), M.copper, { edges: 0, outline: false });
    lens.rotation.x = Math.PI / 2 + 0.35;
    lens.position.set(1.5, 2.37, -0.21);
    robot.add(lens);

    /* ---------- transplanter module: dock plate, mast, boom, winch ---------- */
    // interface plate on the work-side rail: pogo pins + code resistor
    const plate = part(box(0.5, 0.34, 0.07), M.alloy);
    plate.position.set(GRIPPER_X, 1.25, 1.32);
    robot.add(plate);
    [-0.15, 0.15].forEach((dx) => {
      const pin = part(vCyl(0.016, 0.08, 8), M.copper, { edges: 0, outline: false });
      pin.position.set(GRIPPER_X + dx, 1.25, 1.28);
      robot.add(pin);
    });
    const codeR = part(box(0.09, 0.045, 0.06), M.copper);
    codeR.position.set(GRIPPER_X + 0.24, 1.3, 1.3);
    robot.add(codeR);

    // mast up from the plate, boom out over the bed
    const mast = part(vCyl(0.09, 2.75, 14), M.steel);
    mast.position.set(GRIPPER_X, 2.62, 1.35);
    robot.add(mast);
    const boom = part(box(0.09, 0.09, 2.7), M.steel);
    boom.position.set(GRIPPER_X, PULLEY_Y, 1.35 + 1.3);
    robot.add(boom);
    const pulley = part(zCyl(0.12, 0.08, 14), M.dark);
    pulley.position.set(GRIPPER_X, PULLEY_Y - 0.09, GRIPPER_Z);
    robot.add(pulley);
    const pulleyMark = markLine(0.07, 0.1);
    pulleyMark.position.set(GRIPPER_X, PULLEY_Y - 0.09, GRIPPER_Z);
    robot.add(pulleyMark);
    // boom brace back to the mast
    const brace = part(box(0.05, 0.05, 1.5), M.dark, { outline: false });
    brace.position.set(GRIPPER_X, PULLEY_Y - 0.45, 2.1);
    brace.rotation.x = 0.6;
    robot.add(brace);

    // winch servo + drum at the mast top
    const servoBody = part(box(0.2, 0.19, 0.1), M.valve);
    servoBody.position.set(GRIPPER_X, PULLEY_Y + 0.12, 1.5);
    robot.add(servoBody);
    const drum = new THREE.Group();
    drum.position.set(GRIPPER_X, PULLEY_Y + 0.02, 1.62);
    robot.add(drum);
    drum.add(part(zCyl(0.09, 0.12, 14), M.copper));
    const drumMark = markLine(0.06, 0.06);
    drumMark.position.z = 0.07;
    drum.add(drumMark);

    // rope: static drum-to-pulley run + live pulley-to-gripper drop
    const ropeStatic = part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(GRIPPER_X, PULLEY_Y + 0.02, 1.68),
      new THREE.Vector3(GRIPPER_X, PULLEY_Y - 0.02, 2.8),
      new THREE.Vector3(GRIPPER_X, PULLEY_Y - 0.09, GRIPPER_Z - 0.05)]), 12, 0.011, 6), M.copper, { edges: false, outline: false });
    robot.add(ropeStatic);
    const ropeDropGeo = vCyl(0.011, 1, 6);
    ropeDropGeo.translate(0, -0.5, 0);           // origin at the top so scale.y = length
    const ropeDrop = part(ropeDropGeo, M.copper, { edges: false, outline: false });
    ropeDrop.position.set(GRIPPER_X, PULLEY_Y - 0.09, GRIPPER_Z);
    robot.add(ropeDrop);

    // gripper head: crossbar + two finger servos + compliant pads
    const head = new THREE.Group();
    head.position.set(GRIPPER_X, PULLEY_Y - 0.55, GRIPPER_Z);
    robot.add(head);
    head.add(part(box(0.34, 0.06, 0.12), M.steel));
    const servoL = part(box(0.1, 0.1, 0.2), M.valve, { outline: false });
    servoL.position.set(-0.12, 0.08, 0);
    head.add(servoL);
    const servoR = servoL.clone();
    servoR.position.x = 0.12;
    head.add(servoR);
    const fingers = [];
    [[-0.075, 1], [0.075, -1]].forEach(([fx, dir]) => {
      const fg = new THREE.Group();
      fg.position.set(fx, -0.03, 0);
      const armGeo = box(0.04, 0.26, 0.07);
      armGeo.translate(0, -0.13, 0);           // pivot at the top
      fg.add(part(armGeo, M.steel, { outline: false }));
      const pad = part(box(0.02, 0.16, 0.06), M.rubber, { edges: 0, outline: false });
      pad.position.set(fx > 0 ? -0.026 : 0.026, -0.14, 0);
      fg.add(pad);
      head.add(fg);
      fingers.push({ g: fg, dir });
    });

    // the carried plug (rides under the head between grip and release)
    const plugGeo = new THREE.CylinderGeometry(0.055, 0.08, 0.2, 10);
    const carriedPlug = new THREE.Group();
    const cpSoil = part(plugGeo, soil, { edges: 0, outline: false });
    carriedPlug.add(cpSoil);
    [[0.05, 0.16], [-0.05, 0.14]].forEach(([lx, lh], i) => {
      const lf = part(new THREE.ConeGeometry(0.045, 0.18, 6), i ? leaf : leafDark, { edges: 0, outline: false });
      lf.position.set(lx, 0.24, 0);
      lf.rotation.z = lx > 0 ? -0.4 : 0.4;
      carriedPlug.add(lf);
    });
    carriedPlug.visible = false;
    robot.add(carriedPlug);

    /* ---------- magazine rail: cantilevered cell row at the boom line ---------- */
    const rackG = new THREE.Group();
    robot.add(rackG);
    const railBeam = part(box(9.6, 0.06, 0.24), M.alloy);
    railBeam.position.set(-3.6, 2.95, GRIPPER_Z);
    rackG.add(railBeam);
    const railStay = part(box(0.05, 0.5, 2.5), M.dark, { outline: false });
    railStay.position.set(-3.6, 2.7, 2.6);
    rackG.add(railStay);
    const cupGeo = vCyl(0.13, 0.3, 14, true);   // open-ended tube: a cell cup
    const cupFloor = vCyl(0.12, 0.02, 14);
    const cellPlugs = [];
    CELLS.forEach((cx) => {
      const cup = part(cupGeo, M.valve, { outline: false });
      cup.position.set(cx, 2.9, GRIPPER_Z);
      rackG.add(cup);
      const floor = part(cupFloor, M.valve, { edges: 0, outline: false });
      floor.position.set(cx, 2.66, GRIPPER_Z);
      rackG.add(floor);
      const plug = new THREE.Group();
      plug.add(part(plugGeo, soil, { edges: 0, outline: false }));
      const lf1 = part(new THREE.ConeGeometry(0.045, 0.18, 6), leaf, { edges: 0, outline: false });
      lf1.position.set(0.04, 0.24, 0);
      lf1.rotation.z = -0.4;
      plug.add(lf1);
      const lf2 = part(new THREE.ConeGeometry(0.04, 0.15, 6), leafDark, { edges: 0, outline: false });
      lf2.position.set(-0.04, 0.22, 0.03);
      lf2.rotation.z = 0.4;
      plug.add(lf2);
      plug.position.set(cx, 2.77, GRIPPER_Z);
      rackG.add(plug);
      cellPlugs.push(plug);
    });

    /* ---------- power loom (layer) ---------- */
    const loomG = new THREE.Group();
    robot.add(loomG);
    const loomCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.35, 1.1, 0.35),   // battery +
      new THREE.Vector3(0.2, 1.2, 0.5),      // fuse block
      new THREE.Vector3(0.2, 1.28, 0.75),    // BTS7960 right
      new THREE.Vector3(-0.35, 1.28, -0.75), // across the deck
      new THREE.Vector3(-1.0, 1.28, -0.5),   // ESP32 rail
    ]);
    loomG.add(part(new THREE.TubeGeometry(loomCurve, 24, 0.02, 6), loomRed, { edges: false, outline: false }));
    const loomCurve2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.2, 1.1, 0.3),
      new THREE.Vector3(0.2, 1.16, 0.45),
      new THREE.Vector3(0.2, 1.24, -0.75),
      new THREE.Vector3(-1.0, 1.24, -0.44),
    ]);
    loomG.add(part(new THREE.TubeGeometry(loomCurve2, 24, 0.02, 6), M.dark, { edges: false, outline: false }));
    // mast loom up to the winch servo
    const mastLoom = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.0, 1.28, -0.44),
      new THREE.Vector3(0.2, 1.35, 0.9),
      new THREE.Vector3(0.86, 2.6, 1.35),
      new THREE.Vector3(GRIPPER_X, PULLEY_Y + 0.12, 1.55),
    ]);
    loomG.add(part(new THREE.TubeGeometry(mastLoom, 24, 0.014, 6), loomRed, { edges: false, outline: false }));

    /* ---------- log flash at the release point ---------- */
    const hit = flash(0.001);
    hit.position.set(GRIPPER_X, BED_TOP + 0.12, GRIPPER_Z);
    scene.add(hit);

    // live values for callouts
    const live = { L: 0.16, headY: PULLEY_Y - 0.28, cellX: CELLS[0], X: 0, v: 0, playing: false };

    /* ================= pose: every part from theta ================= */
    let lastTheta = state.theta;
    function pose(theta, dt, s) {
      const prev = lastTheta;
      const dTheta = theta - prev;
      lastTheta = theta;
      const f = fOf(theta);
      const n = nOf(theta);
      const X = travelOf(theta);
      live.X = X;

      // ground scrolls left; robot, camera and booms stay put
      for (let m = 0; m < 8; m++) {
        holes[m].position.x = mod(m * P - X - HOLE_MIN, HOLE_PERIOD) + HOLE_MIN;
      }
      const nPlaced = placedOf(theta);
      for (let c = 0; c < 8; c++) {
        const g = seedlings[c];
        const shown = c < nPlaced;
        if (shown) {
          const x = mod(0.9 + P * (c + 1) - X - HOLE_MIN, HOLE_PERIOD) + HOLE_MIN;
          g.position.set(x, BED_TOP - 0.02, GRIPPER_Z);
          g.visible = x > -11.4;
        } else {
          g.visible = false;
        }
      }

      // wheels roll with true travel; encoder discs spin with them
      const spin = -X / WHEEL_R;
      wheelGs.forEach((wg) => { wg.rotation.z = spin; });

      // winch: rope length, drum wind, head height
      const L = ropeLen(f);
      live.L = L;
      const headY = PULLEY_Y - 0.09 - L - 0.03;
      live.headY = headY;
      head.position.y = headY;
      ropeDrop.scale.y = Math.max(L - 0.1, 0.05);
      drum.rotation.z = (0.16 - L) / 0.09;

      // fingers
      const o = fingerOpen(f);
      fingers.forEach((fg) => { fg.g.rotation.z = fg.dir * 0.5 * o; });

      // carried plug: attaches below the head from break-out to release
      const carrying = f >= 100 && f < 300;
      carriedPlug.visible = carrying;
      if (carrying) {
        const sway = 0.05 * Math.sin((f - 100) * 0.14) * Math.exp(-(f - 100) / 70);
        carriedPlug.position.set(GRIPPER_X + sway * 0.4, headY - 0.36, GRIPPER_Z);
        carriedPlug.rotation.z = sway;
      }

      // magazine cell plugs: hide the one being carried, refill during LOG
      const k = n % 4;
      live.cellX = CELLS[k];
      cellPlugs.forEach((plug, i) => {
        plug.visible = !(i === k && f >= 100);
      });

      // log flash right after release
      const rel = smooth(300, 306, f) * (1 - smooth(308, 318, f));
      hit.scale.setScalar(0.001 + 0.3 * rel);

      // nominal ground speed while playing (m/min)
      if (Math.abs(dTheta) > 0) {
        const dX = travelOf(theta) - travelOf(prev);
        live.v = Math.abs(dX / dTheta) * ((s.rate || 0) / (s.slow || 1)) * (U_MM / 1000) * 60;
      }
      live.playing = !!s.playing;
    }

    return {
      root,
      pose,
      setLayer(key, on) {
        if (key === 'seedl') seedlG.visible = on;
        if (key === 'rack') rackG.visible = on;
        if (key === 'loom') loomG.visible = on;
      },
      callouts: [
        { n: 1, name: 'Winch servo + drum', at: (v) => v.set(GRIPPER_X, PULLEY_Y + 0.12, 1.5) },
        { n: 2, name: 'Boom tip pulley', at: (v) => v.set(GRIPPER_X, PULLEY_Y - 0.09, GRIPPER_Z) },
        { n: 3, name: 'Winch rope', at: (v) => v.set(GRIPPER_X, (PULLEY_Y - 0.09 + live.headY) / 2, GRIPPER_Z) },
        { n: 4, name: 'Fingers + compliant pads', at: (v) => v.set(GRIPPER_X, live.headY - 0.1, GRIPPER_Z) },
        { n: 5, name: 'Plug in cell', at: (v) => v.set(live.cellX, 2.77, GRIPPER_Z) },
        { n: 6, name: 'Magazine rail (pitch = hole pitch)', at: (v) => v.set(-3.6, 2.95, GRIPPER_Z) },
        { n: 7, name: 'Dock plate + code resistor', at: (v) => v.set(GRIPPER_X, 1.3, 1.32) },
        { n: 8, name: 'ESP32 DevKit V1', at: (v) => v.set(-1.0, 1.36, -0.5) },
        { n: 9, name: 'BTS7960 driver + sink', at: (v) => v.set(0.2, 1.4, 0.75) },
        { n: 10, name: '12 V 7 Ah SLA battery', at: (v) => v.set(-0.2, 0.85, 0.35) },
        { n: 11, name: 'E-stop, logic-rated', at: (v) => v.set(1.62, 1.92, 0.6) },
        { n: 12, name: '37GB wheel + encoder disc', at: (v) => v.set(-0.2, 0.5, 1.25) },
        { n: 13, name: 'Caster, 50 mm', at: (v) => v.set(1.3, 0.25, 0) },
      ],
      readouts: [
        { label: 'Plugs placed', value: ({ s }) => ({ text: `${placedOf(s.theta)}`, cls: 'on' }) },
        { label: 'Travelled', value: ({ s }) => `${(travelOf(s.theta) * U_MM / 1000).toFixed(2)} m` },
        { label: 'Wheel ticks L/R', value: ({ s }) => {
            const t = Math.floor(travelOf(s.theta) * U_MM / MM_PER_TICK);
            return `${t} / ${t}`;
          } },
        { label: 'Odometry drift', value: ({ s }) => `±${(travelOf(s.theta) * U_MM * 0.008).toFixed(0)} mm` },
        { label: 'Ground speed', value: ({ s }) => live.playing ? `${(live.v || 0).toFixed(1)} m/min` : 'stopped' },
        { label: 'Magazine', value: ({ s }) => {
            const k = nOf(s.theta) % 4;
            return fOf(s.theta) >= 100 ? `cell ${k + 1} carried` : `cell ${k + 1} of 4`;
          } },
      ],
    };
  },
};
