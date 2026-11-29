/* =========================================================================
   Mechanism: CropGuard AI general arrangement - one alignment drill.
   Scale: 1 unit = 200 mm. The full machine stands on its two driven wheels
   and two casters and runs the drill that precedes every field trial:
   a straight 600 mm run, a pivot left, a pivot right, then the encoders
   are compared against the floor tape and the odometry is zeroed.

   Driver variable theta = drill progress, 360 degrees = one drill.
   The floor tape scrolls left so the machine stays in frame; tape strips
   repeat every pitch so the scroll is seamless. Wheel spin, heading,
   odometry sums and currents are all closed-form functions of theta.
   The wheel-slip button feeds the left encoder a missed patch, and the
   readouts show exactly what dead reckoning then gets wrong.

   Real numbers: 37GB 12 V 200 rpm motors (0.8 A cruise, 7-20 A stall),
   100 mm wheels, 500 mm track, 20-slot discs (15.7 mm/tick), BTS7960
   drivers, 12 V 7 Ah SLA (151 x 93.5 x 65 mm), logic-rated e-stop.
   ========================================================================= */
import { HUES, mod, clamp01, smooth, D2R } from '../kit.js';
import {
  part, rpart, panel, aluAngle, screw, screws4, loom,
  mg996, motor37gb, wheel100, caster50, sla7, esp32devkit, bts7960, lm2596, ubec5a, estop, rocker, xt60, fuseBlock5,
  PM,
} from '../product.js';

// ---------- dimensions (1 unit = 200 mm) ----------
const U_MM = 200;
const u = 1 / U_MM;                      // units per mm
const mm = (x, y, z) => [x * U_MM, y * U_MM, z * U_MM]; // unit triple -> mm triple
const P = 3.0;                           // tape pitch = 600 mm
const WHEEL_R = 0.5;                     // 100 mm dia wheels
const TRACK = 2.5;                       // 500 mm between wheel centres
const PULLEY_Y = 4.0;                    // boom height, 0.8 m
const GRIPPER_X = 0.9, GRIPPER_Z = 3.95; // mast line, over the work side
const CELLS = [0.9, -2.1, -5.1, -8.1];   // magazine cell x
const TAPE_N = 8, TAPE_PERIOD = 24;      // seamless tape window

// ---------- closed-form kinematics ----------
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

/** travel (units): 600 mm during STRAIGHT, still through both pivots */
const travelOf = (f) => kf(f, [[0, 0], [90, P], [360, P]]);

/** heading (deg): 0 -> +90 -> 0 through the two pivots */
const headingOf = (f) => kf(f, [[0, 0], [90, 0], [180, 90], [270, 0], [360, 0]]);

/** wheel spin (deg, forward = negative): one straight run + mirrored pivots */
const spinL = (f) => kf(f, [[0, 0], [90, -344], [180, -119], [270, -344], [360, -344]]);
const spinR = (f) => kf(f, [[0, 0], [90, -344], [180, -569], [270, -344], [360, -344]]);

/** wheel path in mm, forward positive (spin is negative going forward) */
const pathL = (f) => -spinL(f) * D2R * 100;   // 100 mm wheel
const pathR = (f) => -spinR(f) * D2R * 100;

/** drive current (A): cruise 0.8, pivot inrush 1.9, idle 0.06 */
const ampsOf = (f) => kf(f, [[0, 0.8], [85, 0.8], [95, 1.9], [115, 1.15], [175, 1.15], [185, 1.9], [205, 1.1], [265, 1.1], [278, 0.06], [360, 0.06]]);

/** bus volts: 12.6 resting, sag under cruise and pivot load */
const busV = (f) => kf(f, [[0, 12.6], [85, 12.4], [100, 11.9], [175, 11.95], [190, 11.9], [265, 11.9], [280, 12.5], [360, 12.6]]);

const C = { roll: HUES.blue, left: HUES.ochre, right: HUES.grey, log: HUES.red };

export default {
  id: 'robot',
  meta: {
    pageTitle: 'CropGuard AI: the machine and its alignment drill',
    fig: 'Fig. 01',
    caption: 'CropGuard AI · general arrangement · one alignment drill',
    title: 'How the base <em>steers on two driven wheels</em>',
    lede: 'Two driven wheels, two casters, an encoder on every wheel. This is the drill that runs before every field trial: one straight tape length, a pivot each way, then the tick counts are compared against the tape and the odometry is zeroed.',
    titleBlock: { title: 'General arrangement', dwg: 'CG-GA-001' },
    alt: 'Interactive 3D sheet of the CropGuard AI machine running a straight run and two pivots while wheel encoders count ticks',
    layout: 'sheet',
  },
  cycle: 360,
  start: 20,
  phases: [
    { name: 'Straight', nick: 'roll', list: 'Straight', short: 'STRAIGHT', key: 'Equal ticks', color: C.roll,
      text: 'Both wheels get the same PWM. Each encoder counts the same ticks and the machine covers one tape length, 600 mm. Equal ticks on a straight run is the first thing the drill checks.' },
    { name: 'Pivot left', nick: 'left', list: 'Pivot left', short: 'PIVOT L', key: 'Right drives, left reverses', color: C.left,
      text: 'The right wheel drives forward while the left wheel reverses, so the machine turns about its own centre. The casters swivel to follow and the heading rises 90 degrees.' },
    { name: 'Pivot right', nick: 'right', list: 'Pivot right', short: 'PIVOT R', key: 'Left drives, right reverses', color: C.right,
      text: 'The mirror pivot: left wheel forward, right wheel back. Heading returns to zero and the tape line comes back under the wheels.' },
    { name: 'Log', nick: 'check', list: 'Log', short: 'LOG', key: 'Odometry checked + zeroed', color: C.log,
      text: 'The tick counts feed the odometry sums: distance and heading, no camera involved. The ESP32 logs the error against the tape, zeroes the sums, and the machine is cleared for the field.' },
  ],
  bounds: () => [0, 90, 180, 270],
  instances: { count: 1, label: 'Machine', short: 'Machine', offset: [0] },
  driver: {
    inputLabel: 'Drill pace',
    inputHint: 'Drills per minute. One drill: straight run, pivot, pivot, check.',
    input: 0.35,
    target: (x) => 2 + 6 * x,
    inputFormat: (x) => `${Math.round(2 + 6 * x)} drills/min`,
    inertia: 2,
    degPerSec: (dpm) => dpm * 6,
  },
  speeds: [8, 4, 1],
  speed: 4,
  gauge: { max: 3, red: 2.4, minor: 0.1, major: 0.5, label: 'Drive motor', unit: 'A',
    value: (s) => ampsOf(fOf(s.theta)),
    readout: (v) => v.toFixed(2), tick: (v) => v.toFixed(1) },
  plot: { label: 'Heading vs drill', x: (phi) => phi / 360, y: (phi) => headingOf(phi) / 100,
    yUnit: 'heading', xTicks: ['0°', 'one drill', '360°'], yMin: 1.15 },
  chart: { label: 'Alignment drill', note: 'Red ticks: each pivot ends (180°, 270°). The drill ends with the odometry sums zeroed.',
    markers: [{ at: 180, kind: 'tick' }, { at: 270, kind: 'tick' }] },
  layers: [
    { key: 'loom', label: 'Power loom', on: true },
    { key: 'marks', label: 'Floor tape', on: true },
  ],
  actions: [
    { label: 'Simulate wheel slip',
      run(state) { state.mech.slipMm = (state.mech.slipMm || 0) + 40; } },
    { label: 'Zero the encoders',
      run(state) { state.mech.slipMm = 0; } },
  ],
  view: { target: [0, 1.4, 0.9], dir: [2.6, 1.7, 3.6], radius: 4.4, radiusFigure: 4.8, radiusCompact: 6.0,
    minDist: 3, maxDist: 24, box: [[-3.0, 0, -2.0], [3.0, 5.4, 4.6]] },
  compactCallouts: [1, 2, 4, 5, 7, 10],

  build(kit, { state }) {
    const { THREE, markLine, flash, scene } = kit;
    const root = new THREE.Group();
    scene.add(root);
    const vCyl = (r, len, seg = 20, open = false) => new THREE.CylinderGeometry(r, r, len, seg, 1, open);
    const zCyl = (r, len, seg = 20) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);

    const soil = PM.dark;      // plug soil reads as the dark grey
    const leaf = PM.pcbG;      // ink green
    const leafDark = PM.pcbG;

    /* ================= floor: scrolling tape on the paper grid ================= */
    const marksG = new THREE.Group();
    root.add(marksG);
    const tapes = [];
    for (let m = 0; m < TAPE_N; m++) {
      const g = new THREE.Group();
      const strip = part(new THREE.BoxGeometry(0.05, 0.02, 4.6), PM.alu, { edges: 0, outline: false });
      g.add(strip);
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.5), new THREE.MeshBasicMaterial({ color: 0xe5482f }));
      g.add(tick);
      marksG.add(g);
      tapes.push(g);
    }
    const cross = new THREE.Group();
    cross.add(part(new THREE.BoxGeometry(0.5, 0.02, 0.05), PM.alu, { edges: 0, outline: false }));
    cross.add(part(new THREE.BoxGeometry(0.05, 0.02, 0.5), PM.alu, { edges: 0, outline: false }));
    marksG.add(cross);

    /* ================= the machine (fixed at origin, tape scrolls) ================= */
    const robot = new THREE.Group();
    root.add(robot);

    // plywood deck on two L-angle rails + cross members
    const deck = panel(700, 12, 500, PM.ply, 8);
    deck.scale.setScalar(u);
    deck.position.set(0, 1.25, 0);
    robot.add(deck);
    const deckScrews = screws4(660, 460, 36, 3.4);
    deckScrews.scale.setScalar(u);
    deckScrews.position.set(0, 1.282, 0);
    robot.add(deckScrews);
    [-1.15, 1.15].forEach((rz) => {
      const rail = aluAngle(700, 40, 40, 4, PM.alu);
      rail.scale.setScalar(u);
      rail.position.set(-0.1, 1.12, rz);
      robot.add(rail);
    });
    [-1.0, 1.0].forEach((cx) => {
      const crossBar = rpart(40, 4, 440, PM.alu, 1);
      crossBar.scale.setScalar(u);
      crossBar.position.set(cx, 1.12, 0);
      robot.add(crossBar);
    });
    // corner gussets tying the deck to the rails
    [[-1.7, -1.08], [1.65, -1.08], [-1.7, 1.08], [1.65, 1.08]].forEach(([gx, gz]) => {
      const gus = rpart(60, 50, 4, PM.steel, 2);
      gus.scale.setScalar(u);
      gus.position.set(gx, 1.18, gz);
      robot.add(gus);
      const gs = screw(3.4, PM.steel);
      gs.scale.setScalar(u);
      gs.position.set(gx, 1.212, gz);
      robot.add(gs);
    });
    // deck label: build plate on the front edge
    const deckLabel = rpart(150, 2, 34, PM.ceramic, 2);
    deckLabel.scale.setScalar(u);
    deckLabel.position.set(-0.6, 1.286, 1.1);
    robot.add(deckLabel);
    const deckRule = rpart(120, 1.2, 3, PM.red, 0.5, { edges: 0, outline: false });
    deckRule.scale.setScalar(u);
    deckRule.position.set(-0.6, 1.292, 1.1);
    robot.add(deckRule);

    // drive wheels + 37GB pods (2WD, true to the BOM)
    const wheelGs = [];      // [0] = right (+Z), [1] = left (-Z)
    [1.25, -1.25].forEach((wz) => {
      const w = wheel100();
      w.scale.setScalar(u);
      w.position.set(-0.2, WHEEL_R, wz);
      robot.add(w);
      wheelGs.push(w);
      const motor = motor37gb({ encoder: true });
      motor.scale.setScalar(u);
      motor.position.set(-0.2, WHEEL_R, wz > 0 ? wz - 0.175 : wz + 0.175);
      motor.rotation.y = wz > 0 ? 0 : Math.PI;
      robot.add(motor);
      const bracket = rpart(60, 70, 46, PM.steel, 3);
      bracket.scale.setScalar(u);
      bracket.position.set(-0.2, 0.86, wz > 0 ? wz - 0.36 : wz + 0.36);
      robot.add(bracket);
      const bScrews = screws4(46, 46, 7, 2.75);
      bScrews.scale.setScalar(u);
      bScrews.rotation.x = Math.PI / 2;
      bScrews.position.set(-0.2, 0.86, wz > 0 ? wz - 0.585 : wz + 0.585);
      robot.add(bScrews);
    });

    // casters front and rear, drop brackets down from the deck (axle at 25 mm)
    const casters = [];
    [1.3, -1.5].forEach((cx) => {
      const c = caster50({ drop: 215 });
      c.scale.setScalar(u);
      c.position.set(cx, 1.22, 0);
      robot.add(c);
      casters.push(c);
    });

    // SLA battery under the deck on the work side, strapped down
    const sla = sla7();
    sla.scale.setScalar(u);
    sla.position.set(-0.2, 0.35 + 93.5 * u / 2, 0.35);
    robot.add(sla);
    [-0.55, 0.12].forEach((sx) => {
      const strap = rpart(14, 4, 70, PM.alu, 1);
      strap.scale.setScalar(u);
      strap.position.set(-0.2 + sx, 0.83, 0.35);
      robot.add(strap);
    });

    // electronics on the deck
    const esp = esp32devkit();
    esp.scale.setScalar(u);
    esp.position.set(-1.0, 1.282, -0.5);
    robot.add(esp);
    [0.2, 0.2].forEach((bx, k) => {
      const b = bts7960();
      b.scale.setScalar(u);
      b.position.set(bx, 1.282, k === 0 ? -0.75 : 0.75);
      robot.add(b);
    });
    const buck = lm2596();
    buck.scale.setScalar(u);
    buck.position.set(-0.55, 1.282, -0.12);
    robot.add(buck);
    const ubec = ubec5a();
    ubec.scale.setScalar(u);
    ubec.position.set(-0.55, 1.288, 0.28);
    robot.add(ubec);
    const fuses = fuseBlock5(['10', '10', '5', '5', '2']);
    fuses.scale.setScalar(u);
    fuses.position.set(0.22, 1.288, 0.02);
    robot.add(fuses);
    const plug12 = xt60();
    plug12.scale.setScalar(u);
    plug12.position.set(-0.12, 1.29, 0.42);
    robot.add(plug12);
    const sw = rocker(true);
    sw.scale.setScalar(u);
    sw.position.set(-0.12, 1.288, 0.62);
    robot.add(sw);

    // laptop on the rear deck (the AI reporting layer runs there)
    const lapBase = rpart(124, 8, 92, PM.dark, 3);
    lapBase.scale.setScalar(u);
    lapBase.position.set(-1.05, 1.296, -1.05);
    robot.add(lapBase);
    const keys = rpart(104, 1.2, 62, PM.steel, 1, { edges: 0 });
    keys.scale.setScalar(u);
    keys.position.set(-1.02, 1.306, -1.02);
    robot.add(keys);
    const lapLid = rpart(124, 92, 7, PM.dark, 3);
    lapLid.scale.setScalar(u);
    lapLid.position.set(-1.42, 1.42, -1.05);
    lapLid.rotation.z = 1.62;
    robot.add(lapLid);

    // e-stop on a rear corner post
    const estopPost = rpart(16, 120, 16, PM.alu, 2);
    estopPost.scale.setScalar(u);
    estopPost.position.set(1.62, 1.6, 0.6);
    robot.add(estopPost);
    const estopG = estop();
    estopG.scale.setScalar(u);
    estopG.position.set(1.62, 1.9, 0.6);
    robot.add(estopG);

    // camera mast at the front
    const camMast = part(vCyl(11, 220, 14), PM.alu, { edges: 14 });
    camMast.scale.setScalar(u);
    camMast.position.set(1.5, 1.85, -0.4);
    robot.add(camMast);
    const camBracket = rpart(44, 8, 30, PM.steel, 2);
    camBracket.scale.setScalar(u);
    camBracket.position.set(1.5, 2.38, -0.33);
    robot.add(camBracket);
    const cam = rpart(34, 22, 26, PM.dark, 3);
    cam.scale.setScalar(u);
    cam.position.set(1.5, 2.44, -0.28);
    cam.rotation.x = 0.35;
    robot.add(cam);
    const lens = part(vCyl(8, 6, 12), PM.darker, { edges: 0 });
    lens.scale.setScalar(u);
    lens.rotation.x = Math.PI / 2 + 0.35;
    lens.position.set(1.5, 2.42, -0.185);
    robot.add(lens);

    /* ---------- transplanter module: dock plate, mast, boom, winch ---------- */
    const plateG = rpart(100, 14, 34, PM.alu, 3);
    plateG.scale.setScalar(u);
    plateG.position.set(GRIPPER_X, 1.28, 1.3);
    robot.add(plateG);
    const plateScrews = screws4(100, 34, 10, 2.4);
    plateScrews.scale.setScalar(u);
    plateScrews.rotation.x = Math.PI / 2;
    plateScrews.position.set(GRIPPER_X, 1.222, 1.3);
    robot.add(plateScrews);
    [-15, 15].forEach((dx) => {
      const pin = part(vCyl(1.6, 9, 8), PM.copper, { edges: 0, outline: false });
      pin.scale.setScalar(u);
      pin.position.set(GRIPPER_X + dx * u, 1.3, 1.27);
      robot.add(pin);
    });
    const codeR = rpart(9, 4.5, 6, PM.copper, 1);
    codeR.scale.setScalar(u);
    codeR.position.set(GRIPPER_X + 24 * u, 1.335, 1.27);
    robot.add(codeR);

    const mast = part(vCyl(18, 550, 16), PM.alu, { edges: 16 });
    mast.scale.setScalar(u);
    mast.position.set(GRIPPER_X, 2.62, 1.35);
    robot.add(mast);
    const mastBase = rpart(90, 4, 90, PM.steel, 3);
    mastBase.scale.setScalar(u);
    mastBase.position.set(GRIPPER_X, 1.284, 1.35);
    robot.add(mastBase);
    const mastScrews = screws4(90, 90, 12, 3.4);
    mastScrews.scale.setScalar(u);
    mastScrews.position.set(GRIPPER_X, 1.292, 1.35);
    robot.add(mastScrews);
    const boom = rpart(18, 18, 540, PM.alu, 2);
    boom.scale.setScalar(u);
    boom.position.set(GRIPPER_X, PULLEY_Y, 2.65);
    robot.add(boom);
    const brace = rpart(12, 12, 300, PM.steel, 1.5, { outline: false });
    brace.scale.setScalar(u);
    brace.position.set(GRIPPER_X, PULLEY_Y - 0.45, 2.1);
    brace.rotation.x = 0.6;
    robot.add(brace);
    const pulley = part(zCyl(24, 16, 14), PM.dark, { edges: 14 });
    pulley.scale.setScalar(u);
    pulley.position.set(GRIPPER_X, PULLEY_Y - 0.09, GRIPPER_Z);
    robot.add(pulley);
    const pulleyMark = markLine(0.07, 0.1);
    pulleyMark.position.set(GRIPPER_X, PULLEY_Y - 0.09, GRIPPER_Z);
    robot.add(pulleyMark);

    // winch servo (MG996R) on a bracket at the mast top, drum on the horn
    const servoPlate = rpart(60, 4, 50, PM.steel, 2);
    servoPlate.scale.setScalar(u);
    servoPlate.position.set(GRIPPER_X, 4.02, 1.5);
    robot.add(servoPlate);
    const winch = mg996();
    winch.scale.setScalar(u);
    winch.position.set(GRIPPER_X, 4.07, 1.5);
    robot.add(winch);
    const drum = new THREE.Group();
    drum.position.set(0, 38, 0);            // horn-local: stacked on the horn
    drum.add(part(zCyl(18, 24, 14), PM.copper, { edges: 14 }));
    const drumMark = markLine(0.06, 0.09);
    drumMark.position.z = 0.06;
    drum.add(drumMark);
    winch.horn.add(drum);

    // rope: static drum-to-pulley run + live pulley-to-gripper drop
    const ropeCurve = new THREE.CatmullRomCurve3(
      [mm(0.9, 4.24, 1.56), mm(0.9, 4.14, 2.6), mm(0.9, 3.91, 3.9)].map((p) => new THREE.Vector3(p[0], p[1], p[2])),
      false, 'centripetal');
    const ropeStatic = part(new THREE.TubeGeometry(ropeCurve, 12, 2.2, 6), PM.copper, { edges: false, outline: false });
    ropeStatic.scale.setScalar(u);
    robot.add(ropeStatic);
    const ropeDropGeo = vCyl(2.2, 1, 6);
    ropeDropGeo.translate(0, -0.5, 0);
    const ropeDrop = part(ropeDropGeo, PM.copper, { edges: false, outline: false });
    ropeDrop.scale.set(u, 0.5, u);
    ropeDrop.position.set(GRIPPER_X, PULLEY_Y - 0.09, GRIPPER_Z);
    robot.add(ropeDrop);

    // gripper head: crossbar + two compact finger servos + compliant pads
    const head = new THREE.Group();
    head.position.set(GRIPPER_X, PULLEY_Y - 0.55, GRIPPER_Z);
    robot.add(head);
    const crossbar = rpart(88, 12, 24, PM.steel, 2);
    crossbar.scale.setScalar(u);
    head.add(crossbar);
    const fingers = [];
    [[-30, 1], [30, -1]].forEach(([sx, dir]) => {
      const sg = new THREE.Group();
      sg.position.set(sx * u, 16 * u, 0);
      const body = rpart(22, 40, 20, PM.dark, 2);
      body.scale.setScalar(u);
      sg.add(body);
      const boss = part(vCyl(6, 4, 10), PM.steel, { edges: 0 });
      boss.scale.setScalar(u);
      boss.position.x = dir > 0 ? 14 * u : -14 * u;
      boss.rotation.z = Math.PI / 2;
      sg.add(boss);
      const horn = part(vCyl(10, 2.5, 14), PM.alu, { edges: 14 });
      horn.scale.setScalar(u);
      horn.position.x = dir > 0 ? 17 * u : -17 * u;
      horn.rotation.z = Math.PI / 2;
      sg.add(horn);
      head.add(sg);
      const fg = new THREE.Group();
      fg.position.set(sx * u + dir * 19 * u, -0.03, 0);
      const armGeo = new THREE.BoxGeometry(8, 52, 14);
      armGeo.translate(0, -26, 0);
      const arm = part(armGeo, PM.steel, { outline: false });
      arm.scale.setScalar(u);
      fg.add(arm);
      const pad = rpart(4, 32, 12, PM.rubber, 1, { edges: 0, outline: false });
      pad.scale.setScalar(u);
      pad.position.set(dir > 0 ? -5.2 * u : 5.2 * u, -28 * u, 0);
      fg.add(pad);
      head.add(fg);
      fingers.push({ g: fg, dir });
    });

    // the carried plug (rides under the head between grip and release)
    const plugGeo = new THREE.CylinderGeometry(0.055, 0.08, 0.2, 10);
    const carriedPlug = new THREE.Group();
    carriedPlug.add(part(plugGeo, soil, { edges: 0, outline: false }));
    [[0.05, 0.16], [-0.05, 0.14]].forEach(([lx], i) => {
      const lf = part(new THREE.ConeGeometry(0.045, 0.18, 6), i ? leaf : leafDark, { edges: 0, outline: false });
      lf.position.set(lx, 0.24, 0);
      lf.rotation.z = lx > 0 ? -0.4 : 0.4;
      carriedPlug.add(lf);
    });
    carriedPlug.visible = false;
    robot.add(carriedPlug);

    /* ---------- power loom (layer) ---------- */
    const loomG = new THREE.Group();
    robot.add(loomG);
    function loomMm(ptsMm, r, mat) {
      const curve = new THREE.CatmullRomCurve3(ptsMm.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
      const l = part(new THREE.TubeGeometry(curve, 24, r, 6), mat, { edges: false, outline: false });
      l.scale.setScalar(u);
      loomG.add(l);
    }
    loomMm([mm(-0.2, 0.7, 0.62), mm(-0.1, 1.22, 0.5), mm(0.12, 1.27, 0.2), mm(0.22, 1.29, 0.05)], 2.4, PM.red);   // battery + to fuse block
    loomMm([mm(0.5, 1.3, 0.02), mm(0.45, 1.3, -0.4), mm(0.35, 1.3, -0.68)], 2.4, PM.red);                          // fuse to BTS L
    loomMm([mm(0.5, 1.3, 0.4), mm(0.5, 1.3, 0.68)], 2.4, PM.red);                                                   // fuse to BTS R
    loomMm([mm(-0.75, 1.3, -0.12), mm(-0.85, 1.3, -0.35), mm(-0.92, 1.3, -0.46)], 1.6, PM.darker);                 // buck to ESP32
    loomMm([mm(-0.42, 1.3, 0.28), mm(-0.75, 1.31, 0.0), mm(-0.85, 1.3, -0.3)], 1.6, PM.darker);                    // ubec to ESP32
    loomMm([mm(-1.0, 1.3, -0.44), mm(0.3, 1.34, 0.9), mm(0.86, 2.6, 1.35), mm(0.9, 4.12, 1.44)], 1.8, PM.red);     // mast loom to winch
    loomMm([mm(-0.2, 0.7, 0.1), mm(0.3, 0.9, 0.0), mm(0.55, 1.1, -0.3), mm(0.62, 1.22, -0.6)], 2.4, PM.darker);    // battery - to BTS L

    /* ---------- log flash when the ticks are compared ---------- */
    const hit = flash(0.001);
    hit.position.set(0.22, 1.4, 0.02);
    scene.add(hit);

    /* ================= pose: every part from theta ================= */
    function pose(theta, dt, s) {
      const f = fOf(theta);
      const X = travelOf(f);
      const psi = headingOf(f);

      // machine heading: the whole machine pivots about its centre
      robot.rotation.y = psi * D2R;

      // tape scrolls under the machine (period 24 = 8 strips x 3 pitch)
      tapes.forEach((g, m) => { g.position.x = mod(m * P - X, TAPE_PERIOD) - 12; });
      cross.position.x = mod(-X, TAPE_PERIOD) - 12;
      cross.visible = mod(-X, TAPE_PERIOD) - 12 > -11.5;

      // wheels roll closed-form; discs and their red marks ride on the hub
      wheelGs.forEach((w, i) => { w.spin.rotation.z = (i === 0 ? spinR(f) : spinL(f)) * D2R; });

      // casters trail the heading change, closed form
      const psiLag = headingOf(mod(f - 12, 360));
      const swivel = (psiLag - psi) * D2R;
      casters.forEach((c) => { c.swivel.rotation.y = swivel; });

      // fingers idle open; rope static during the drill
      fingers.forEach((fg) => { fg.g.rotation.z = fg.dir * 0.5; });
      const rel = smooth(278, 284, f) * (1 - smooth(290, 305, f));
      hit.scale.setScalar(0.001 + 0.3 * rel);

      void dt;
    }

    return {
      root,
      pose,
      setLayer(key, on) {
        if (key === 'loom') loomG.visible = on;
        if (key === 'marks') marksG.visible = on;
      },
      callouts: [
        { n: 1, name: '37GB gearmotor, 200 rpm', at: (v) => v.set(-0.2, 0.5, 0.82) },
        { n: 2, name: 'Encoder disc, 20 slots', at: (v) => v.set(-0.2, 0.5, 1.43) },
        { n: 3, name: 'Drive wheel, 100 mm', at: (v) => v.set(-0.02, 0.5, 1.25) },
        { n: 4, name: 'Caster, 50 mm swivel', at: (v) => v.set(1.3, 0.25, 0) },
        { n: 5, name: '12 V 7 Ah SLA, 151 x 65 x 94', at: (v) => v.set(-0.2, 0.58, 0.35) },
        { n: 6, name: 'BTS7960 driver', at: (v) => v.set(0.2, 1.36, -0.75) },
        { n: 7, name: 'ESP32 DevKit V1', at: (v) => v.set(-1.0, 1.34, -0.5) },
        { n: 8, name: 'LM2596 + UBEC, 5 V rails', at: (v) => v.set(-0.55, 1.34, 0.08) },
        { n: 9, name: 'Blade-fuse block, 20 A main', at: (v) => v.set(0.22, 1.36, 0.02) },
        { n: 10, name: 'E-stop, logic-rated', at: (v) => v.set(1.62, 1.96, 0.6) },
        { n: 11, name: 'Dock plate + code resistor', at: (v) => v.set(GRIPPER_X, 1.34, 1.3) },
        { n: 12, name: 'Winch servo, MG996R', at: (v) => v.set(GRIPPER_X, 4.14, 1.5) },
      ],
      readouts: [
        { label: 'Bus', value: ({ s }) => `${busV(fOf(s.theta)).toFixed(1)} V` },
        { label: 'Drive L/R', value: ({ s }) => {
            const a = ampsOf(fOf(s.theta));
            return `${a.toFixed(2)} / ${a.toFixed(2)} A`;
          } },
        { label: 'Ticks L/R', value: ({ s }) => {
            const f = fOf(s.theta);
            if (f >= 350) return '0 / 0 (zeroed)';
            const slipMm = s.mech.slipMm || 0;
            const tL = Math.round((pathL(f) - slipMm) / 15.7);
            const tR = Math.round(pathR(f) / 15.7);
            return `${tL} / ${tR}`;
          } },
        { label: 'Heading (odometry)', value: ({ s }) => {
            const f = fOf(s.theta);
            if (f >= 350) return '0.0° (zeroed)';
            const slipMm = s.mech.slipMm || 0;
            const d = (pathR(f) - (pathL(f) - slipMm)) / (TRACK * U_MM);
            return `${(d * 180 / Math.PI).toFixed(1)}°`;
          } },
        { label: 'Error vs tape', value: ({ s }) => {
            const f = fOf(s.theta);
            if (f >= 350) return 'logged · cleared';
            const slipMm = s.mech.slipMm || 0;
            const xOdom = (pathL(f) - slipMm + pathR(f)) / 2;
            const ex = xOdom - travelOf(f) * U_MM;
            const dPsi = (pathR(f) - (pathL(f) - slipMm)) / (TRACK * U_MM) - headingOf(f) * D2R;
            return `${ex >= 0 ? '+' : ''}${ex.toFixed(0)} mm · ${(dPsi * 180 / Math.PI >= 0 ? '+' : '')}${(dPsi * 180 / Math.PI).toFixed(1)}°`;
          } },
        { label: 'Tool ID', value: () => ({ text: '0x01 · transplanter', cls: 'on' }) },
      ],
    };
  },
};
