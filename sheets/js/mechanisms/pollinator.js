/* =========================================================================
   Mechanism: CropGuard AI buzz-pollination assist - one flower per pass.
   Scale: 1 unit = 200 mm. The docked fourth module carries an MG996R
   tapper on a linear slide. One visit: the probe head slides to a freshly
   opened brinjal flower, the crank-and-link strokes the compliant tip
   against the anther cone for the 1-2 s protocol window, pollen drops
   onto the black card clipped under the truss, and the base advances one
   600 mm pot pitch while the trial is logged against its no-vibration
   control pair (the Week-5 gate: >=8/10 clean contacts, failures logged).

   Driver variable theta = visit progress, 360 degrees = one flower.
   The pot row scrolls left so the machine stays in frame; pots repeat
   every pitch so the scroll is seamless. Slide position, crank angle,
   wheel spin, specks and currents are all closed-form functions of theta.

   Real numbers: MG996R tapper (BOM G1, ৳354 + fab, vibration-motor
   variant runs 100-200 Hz), black cards + slides (G3), ESP32-CAM (F2,
   ৳1,370) as the streaming camera, module mass 0.15 kg, 100 mm wheels,
   12 V 7 Ah SLA, logic-rated e-stop, poricidal anthers on brinjal
   (Cooley 2021: buzz-pollinated crops review).
   ========================================================================= */
import { HUES, mod, clamp01, smooth, D2R } from '../kit.js';
import {
  part, rpart, panel, aluAngle, screw, screws4, loom,
  mg996, wheel100, caster50, sla7, esp32devkit, bts7960, rocker, xt60, fuseBlock5, estop,
  PM,
} from '../product.js';

// ---------- dimensions (1 unit = 200 mm) ----------
const U_MM = 200;
const u = 1 / U_MM;
const mm = (x, y, z) => [x * U_MM, y * U_MM, z * U_MM];
const P = 3.0;                       // pot pitch = 600 mm
const WHEEL_R = 0.5;                 // 100 mm dia wheels
const FLOWER_Y = 2.32, FLOWER_Z = 2.14;  // cone-tip plane (pot line z = 2.30)
const HORN_Y = 2.42, CRANK_R = 0.07; // horn centre below the carriage, crank radius 14 mm
const TIP_REST = 0.195;              // plunger tip offset from carriage z
const POT_N = 8, POT_PERIOD = 24, POT_MIN = -12;

// ---------- closed-form kinematics ----------
const fOf = (theta) => mod(theta, 360);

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

/** travel (units): one 600 mm pitch during Advance only */
const travelOf = (f) => kf(f, [[0, 0], [216, 0], [360, P]]);

/** wheel spin (deg): forward = negative */
const spinOf = (f) => -travelOf(f) * U_MM * 360 / (Math.PI * 100);

/** slide carriage z: parked -> pressed, retract after the tap */
const slideOf = (f) => kf(f, [[0, 1.62], [80, 1.88], [126, 1.88], [148, 1.62], [360, 1.62]]);

/** crank angle (deg): rises, dwells pressed through the contact window, returns */
const crankOf = (f) => kf(f, [[0, 0], [90, 0], [96, 86], [120, 86], [126, 120], [134, 120], [150, 0], [360, 0]]);

/** plunger stroke (units): crank pin projects sin(theta) onto the slide axis */
const strokeOf = (f) => CRANK_R * Math.sin(crankOf(f) * D2R);

/** servo-rail current (A): MG996R working during the stroke, idle otherwise */
const ampsOf = (f) => kf(f, [[0, 0.06], [78, 0.28], [92, 1.80], [120, 1.80], [130, 0.40], [156, 0.10], [220, 0.06], [360, 0.06]]);

/** bus volts: 12.6 resting, small sag while the tapper works */
const busV = (f) => kf(f, [[0, 12.6], [85, 12.5], [95, 12.35], [120, 12.4], [132, 12.55], [360, 12.6]]);

const C = { aim: HUES.blue, tap: HUES.ochre, catch: HUES.red, next: HUES.grey };

export default {
  id: 'pollinator',
  meta: {
    pageTitle: 'CropGuard AI: how the probe pollinates a brinjal flower',
    fig: 'Fig. 08',
    caption: 'CropGuard AI · buzz-pollination probe · one flower per pass',
    title: 'How the probe <em>shakes pollen loose</em>',
    lede: 'A probe on the docked fourth module presses a freshly opened brinjal flower and strokes it the way a bumblebee\'s thorax buzz does: the poricidal anthers open their pores and shoot pollen onto the black card clipped under the truss. Contact lasts one to two seconds, then the pass is scored against a no-vibration control pair.',
    titleBlock: { title: 'Pollination assist', dwg: 'CG-PL-001' },
    alt: 'Interactive 3D sheet of the CropGuard AI pollination probe stroking a brinjal flower and catching pollen on a black card',
    layout: 'sheet',
  },
  cycle: 360,
  start: 30,
  phases: [
    { name: 'Aim', nick: 'slide', list: 'Aim', short: 'AIM', key: 'Probe slides to the truss', color: C.aim,
      text: 'The ESP32-CAM streams the truss while the probe head slides along its rail to the freshly opened flower — assisted targeting, manual position first, vision later. The dock\'s resistor code tells the base which tool it is carrying before anything moves.' },
    { name: 'Tap', nick: 'stroke', list: 'Tap', short: 'TAP', key: '1–2 s contact', color: C.tap,
      text: 'The MG996R tapper drives a crank and link, and the compliant silicone tip strokes the anther cone inside the 1–2 s protocol window. Brinjal anthers are poricidal — pollen only escapes through pores at the tips — so vibration works where shaking the plant does not. The kit\'s vibration-motor variant runs the same trick at 100–200 Hz.' },
    { name: 'Catch', nick: 'card', list: 'Catch', short: 'CATCH', key: 'Pollen onto the card', color: C.catch,
      text: 'Released pollen falls onto the black card clipped under the truss — section G of the bill of materials prices a pack of cards and slides for exactly this. A phone photo of the card counts deposition squares, so the result is a number, not an impression.' },
    { name: 'Advance', nick: 'next', list: 'Advance', short: 'ADVANCE', key: 'One pitch + log', color: C.next,
      text: 'The base advances one 600 mm pot pitch and the trial is logged against the matched no-vibration control flower. Ten consecutive passes decide the Week-5 gate: eight clean contacts with no petal damage and the fourth module locks.' },
  ],
  bounds: () => [0, 90, 126, 216],
  instances: { count: 1, label: 'Probe', short: 'Probe', offset: [0] },
  driver: {
    inputLabel: 'Pass pace',
    inputHint: 'Flowers per minute. One visit: aim, tap, catch, advance.',
    input: 0.35,
    target: (x) => 2 + 6 * x,
    inputFormat: (x) => `${Math.round(2 + 6 * x)} flowers/min`,
    inertia: 2,
    degPerSec: (fpm) => fpm * 6,
  },
  speeds: [8, 4, 1],
  speed: 4,
  gauge: { max: 5, red: 4.0, minor: 0.25, major: 1, label: 'Servo rail', unit: 'A',
    value: (s) => ampsOf(fOf(s.theta)),
    readout: (v) => v.toFixed(2), tick: (v) => v.toFixed(1) },
  plot: { label: 'Crank angle vs visit', x: (phi) => phi / 360, y: (phi) => crankOf(phi) / 360,
    yUnit: 'crank', xTicks: ['0°', 'one visit', '360°'], yMin: 0.45 },
  chart: { label: 'Pollination visit', note: 'Red ticks: the 1–2 s contact window opens and closes. Each pass scores one vibrated flower against its no-vibration pair.',
    markers: [{ at: 90, kind: 'tick' }, { at: 126, kind: 'tick' }] },
  layers: [
    { key: 'loom', label: 'Probe loom', on: true },
    { key: 'marks', label: 'Pot pitch marks', on: true },
  ],
  actions: [
    { label: 'Log a missed flower',
      run(state) { state.mech.missed = (state.mech.missed || 0) + 1; } },
    { label: 'Clear the log',
      run(state) { state.mech.missed = 0; } },
  ],
  view: { target: [0.88, 2.38, 2.05], dir: [1.0, 0.30, -0.40], radius: 2.9, radiusFigure: 3.2, radiusCompact: 4.6,
    minDist: 2.0, maxDist: 20, box: [[-3.0, 0, -2.0], [3.0, 5.6, 4.8]] },
  compactCallouts: [1, 3, 5, 6, 8, 10],

  build(kit, { state }) {
    const { THREE, markLine, flash, scene, toon, lineMat } = kit;
    const root = new THREE.Group();
    scene.add(root);
    const vCyl = (r, len, seg = 20, open = false) => new THREE.CylinderGeometry(r, r, len, seg, 1, open);
    const zCyl = (r, len, seg = 20) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);

    // row palette: terracotta pots, dry soil, ink-green leaves, violet petals
    const potClay = toon('#bd8f72');
    const soil = toon('#a89478');
    const leaf = toon('#4a6b58');
    const stem = toon('#5d7a52');
    const petal = toon('#7d68c4');
    const petalPale = toon('#9683d4');
    const cardMat = toon('#2b2e34');
    const stakeMat = toon('#c9b27f');
    const pollen = toon('#e0b968');

    /* ================= the machine (fixed at origin, pot row scrolls) ================= */
    const robot = new THREE.Group();
    root.add(robot);

    // plywood deck on two L-angle rails + cross members (same chassis as CG-GA-001)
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
    [[-1.7, -1.08], [1.65, -1.08], [-1.7, 1.08], [1.65, 1.08]].forEach(([gx, gz]) => {
      const gus = rpart(60, 50, 4, PM.steel, 2);
      gus.scale.setScalar(u);
      gus.position.set(gx, 1.18, gz);
      robot.add(gus);
    });
    const deckLabel = rpart(150, 2, 34, PM.ceramic, 2);
    deckLabel.scale.setScalar(u);
    deckLabel.position.set(-0.6, 1.286, 1.1);
    robot.add(deckLabel);
    const deckRule = rpart(120, 1.2, 3, PM.red, 0.5, { edges: 0, outline: false });
    deckRule.scale.setScalar(u);
    deckRule.position.set(-0.6, 1.292, 1.1);
    robot.add(deckRule);

    // drive wheels + 37GB pods (2WD, true to the BOM)
    const wheelGs = [];
    [1.25, -1.25].forEach((wz) => {
      const w = wheel100();
      w.scale.setScalar(u);
      w.position.set(-0.2, WHEEL_R, wz);
      robot.add(w);
      wheelGs.push(w);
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

    // casters front and rear
    [1.3, -1.5].forEach((cx) => {
      const c = caster50({ drop: 215 });
      c.scale.setScalar(u);
      c.position.set(cx, 1.22, 0);
      robot.add(c);
    });

    // SLA battery under the deck, strapped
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
    const bts = bts7960();
    bts.scale.setScalar(u);
    bts.position.set(0.2, 1.282, -0.75);
    robot.add(bts);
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

    // laptop on the rear deck (reporting layer: the card photos land here)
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

    /* ---------- pollination module: dock plate, mast, slide, tapper ---------- */
    const plateG = rpart(100, 14, 34, PM.alu, 3);
    plateG.scale.setScalar(u);
    plateG.position.set(0.9, 1.28, 1.05);
    robot.add(plateG);
    const plateScrews = screws4(100, 34, 10, 2.4);
    plateScrews.scale.setScalar(u);
    plateScrews.rotation.x = Math.PI / 2;
    plateScrews.position.set(0.9, 1.222, 1.05);
    robot.add(plateScrews);
    [-15, 15].forEach((dx) => {
      const pin = part(vCyl(1.6, 9, 8), PM.copper, { edges: 0, outline: false });
      pin.scale.setScalar(u);
      pin.position.set(0.9 + dx * u, 1.3, 1.02);
      robot.add(pin);
    });
    const codeR = rpart(9, 4.5, 6, PM.copper, 1);
    codeR.scale.setScalar(u);
    codeR.position.set(0.924, 1.335, 1.02);
    robot.add(codeR);

    // mast + cantilevered slide boom reaching over the pot line
    const mast = part(vCyl(18, 300, 16), PM.alu, { edges: 16 });
    mast.scale.setScalar(u);
    mast.position.set(0.9, 2.04, 1.05);
    robot.add(mast);
    const mastBase = rpart(90, 4, 90, PM.steel, 3);
    mastBase.scale.setScalar(u);
    mastBase.position.set(0.9, 1.284, 1.05);
    robot.add(mastBase);
    const mastScrews = screws4(90, 90, 12, 3.4);
    mastScrews.scale.setScalar(u);
    mastScrews.position.set(0.9, 1.292, 1.05);
    robot.add(mastScrews);
    [-0.05, 0.05].forEach((dx) => {
      const rail = rpart(10, 10, 240, PM.alu, 1.5);
      rail.scale.setScalar(u);
      rail.position.set(0.9 + dx, 2.62, 1.65);
      robot.add(rail);
    });
    const endPlate = rpart(40, 40, 6, PM.steel, 3);
    endPlate.scale.setScalar(u);
    endPlate.position.set(0.9, 2.62, 2.25);
    robot.add(endPlate);
    // 45-degree brace: deck anchor behind the mast up to the boom
    const brace = rpart(12, 12, 354, PM.steel, 1.5, { outline: false });
    brace.scale.setScalar(u);
    brace.position.set(0.9, 1.95, 1.2);
    brace.rotation.x = -0.826;
    robot.add(brace);

    // ESP32-CAM streaming camera on the mast, tilted to the truss
    const camBracket = rpart(30, 8, 26, PM.steel, 2);
    camBracket.scale.setScalar(u);
    camBracket.position.set(0.9, 2.82, 1.16);
    robot.add(camBracket);
    const camG = new THREE.Group();
    camG.position.set(0.9, 2.9, 1.14);
    camG.rotation.x = -0.55;
    robot.add(camG);
    const camPcb = rpart(40.5, 1.6, 27.5, PM.pcbG, 1.5);
    camPcb.scale.setScalar(u);
    camG.add(camPcb);
    const camLens = part(vCyl(9, 14, 14), PM.darker, { edges: 0 });
    camLens.scale.setScalar(u);
    camLens.position.set(14 * u, -1.2, 6 * u);
    camG.add(camLens);
    const camGlass = part(vCyl(6.5, 2, 12), PM.ceramic, { edges: 0, outline: false });
    camGlass.scale.setScalar(u);
    camGlass.position.set(14 * u, -1.6, 12 * u);
    camG.add(camGlass);

    /* ---------- the tapper head: slide carriage + MG996R + crank + plunger ---------- */
    const headG = new THREE.Group();     // slides in z with the carriage
    robot.add(headG);
    const carriage = rpart(70, 8, 120, PM.steel, 3);
    carriage.scale.setScalar(u);
    carriage.position.set(0.9, 2.56, 0);
    headG.add(carriage);
    [-0.05, 0.05].forEach((dx) => {      // roller blocks gripping the rails
      const bush = rpart(24, 14, 40, PM.darker, 2);
      bush.scale.setScalar(u);
      bush.position.set(0.9 + dx, 2.62, 0);
      headG.add(bush);
    });

    // MG996R with shaft along +X; body hangs behind the carriage
    const tapper = mg996();
    tapper.scale.setScalar(u);
    tapper.rotation.z = -Math.PI / 2;
    tapper.position.set(0.9 - 0.134, HORN_Y, 0);
    headG.add(tapper);

    // crank arm on the horn: pin sweeps radius 14 mm in the YZ plane
    const crank = new THREE.Group();
    crank.position.set(0, HORN_Y, 0);
    headG.add(crank);
    const crankHub = part(new THREE.CylinderGeometry(5, 5, 26, 12).rotateZ(Math.PI / 2), PM.alu, { edges: 0 });
    crankHub.scale.setScalar(u);
    crank.add(crankHub);
    const armGeo = new THREE.BoxGeometry(6, CRANK_R * U_MM, 8);
    armGeo.translate(0, -CRANK_R * U_MM / 2, 0);
    const arm = part(armGeo, PM.steel, { edges: 0 });
    arm.scale.setScalar(u);
    crank.add(arm);
    const pinCap = part(vCyl(3.5, 8, 10), PM.darker, { edges: 0 });
    pinCap.scale.setScalar(u);
    pinCap.position.set(0, -CRANK_R, 0);
    crank.add(pinCap);

    // plunger: rides in a guide hung off the carriage front, dome toward the flower
    const guide = rpart(20, 16, 60, PM.alu, 2, { edges: 14 });
    guide.scale.setScalar(u);
    guide.position.set(0.9, FLOWER_Y, 0.02);
    headG.add(guide);
    const stemG = rpart(12, 130, 14, PM.steel, 2);   // carriage -> guide hanger
    stemG.scale.setScalar(u);
    stemG.position.set(0.9, 2.455, 0.02);
    headG.add(stemG);
    const plg = new THREE.Group();
    plg.position.set(0.9, FLOWER_Y, 0);
    headG.add(plg);
    const rod = part(zCyl(3, 120, 10), PM.steel, { edges: 0 });
    rod.scale.setScalar(u);
    rod.position.z = 0.06;
    plg.add(rod);
    const dome = part(new THREE.SphereGeometry(11, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), PM.rubber, { edges: 0 });
    dome.scale.setScalar(u);
    dome.rotation.x = Math.PI / 2;
    dome.position.z = TIP_REST - 11 * u;
    plg.add(dome);
    // link rod crank-pin -> plunger rear (re-aimed every frame in pose)
    const link = part(vCyl(2.4, 1, 8), PM.steel, { edges: 0, outline: false });
    link.scale.setScalar(u);
    headG.add(link);

    /* ---------- pot row: 8 identical potted brinjal plants + cards ---------- */
    const pots = [];
    function flower(withCone) {
      const g = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * Math.PI * 2 + 0.3;
        const p = part(new THREE.SphereGeometry(1, 10, 8), k % 2 ? petal : petalPale, { edges: 0, outline: false });
        p.scale.set(0.062, 0.011, 0.082);
        p.position.set(Math.sin(a) * 0.062, Math.cos(a) * 0.062, -0.03);
        p.rotation.set(1.25, 0, a);
        g.add(p);
      }
      if (withCone) {
        const cone = part(zCyl(0.028, 0.09, 10), pollen, { edges: 0, outline: false });
        cone.position.z = -0.055;
        g.add(cone);
        const tip = part(new THREE.ConeGeometry(0.028, 0.05, 10).rotateX(-Math.PI / 2), pollen, { edges: 0, outline: false });
        tip.position.z = -0.12;
        g.add(tip);
        const calyx = part(new THREE.ConeGeometry(0.045, 0.06, 8).rotateX(Math.PI / 2), stem, { edges: 0, outline: false });
        calyx.position.z = 0.02;
        g.add(calyx);
      }
      return g;
    }
    for (let m = 0; m < POT_N; m++) {
      const g = new THREE.Group();
      // pot: lathe profile with rim + foot ring
      const prof = [
        new THREE.Vector2(0.02, 0), new THREE.Vector2(0.30, 0), new THREE.Vector2(0.36, 0.06),
        new THREE.Vector2(0.50, 0.88), new THREE.Vector2(0.52, 0.95), new THREE.Vector2(0.46, 0.95),
        new THREE.Vector2(0.44, 0.90), new THREE.Vector2(0.32, 0.10), new THREE.Vector2(0.02, 0.10),
      ];
      const pot = part(new THREE.LatheGeometry(prof, 22), potClay, { edges: 22 });
      g.add(pot);
      const soilTop = part(vCyl(0.43, 0.05, 20), soil, { edges: 0, outline: false });
      soilTop.position.y = 0.87;
      g.add(soilTop);
      // bamboo stake + stems + leaves
      const stake = part(vCyl(0.02, 1.95, 8), stakeMat, { edges: 0, outline: false });
      stake.position.set(0.18, 1.82, 0.14);
      g.add(stake);
      [[-0.16, -0.12, 2.05, -0.5], [0.14, -0.06, 1.75, 0.42], [-0.05, 0.12, 1.45, -0.2]].forEach(([sx, sz, h, tilt]) => {
        const st = part(vCyl(0.016, h, 8), stem, { edges: 0, outline: false });
        st.position.set(sx, 0.88 + h / 2, sz);
        st.rotation.z = tilt;
        g.add(st);
        for (let l = 0; l < 2; l++) {
          const lf = part(new THREE.ConeGeometry(0.14, 0.34, 6), l ? leaf : stem, { edges: 0, outline: false });
          lf.scale.set(1, 1, 0.45);
          lf.position.set(sx + (l ? 0.16 : -0.15) * Math.cos(tilt), 0.95 + h * (0.45 + 0.3 * l), sz + 0.04);
          lf.rotation.z = (l ? -1.1 : 1.1) + tilt * 0.6;
          g.add(lf);
        }
      });
      // truss: one open target flower facing the probe + two side buds
      const target = flower(true);
      target.position.set(0, FLOWER_Y, 0.02);   // on the machine side of the pot
      target.scale.setScalar(1.25);             // cone tip lands on FLOWER_Z plane
      g.add(target);
      const bud1 = flower(false);
      bud1.position.set(0.18, FLOWER_Y - 0.17, 0.06);
      bud1.scale.setScalar(0.85);
      g.add(bud1);
      const bud2 = flower(false);
      bud2.position.set(-0.16, FLOWER_Y - 0.26, 0.0);
      bud2.scale.setScalar(0.75);
      g.add(bud2);
      // black card on its own stake, angled up under the truss
      const cardStake = part(vCyl(0.014, 1.1, 8), stakeMat, { edges: 0, outline: false });
      cardStake.position.set(0, 0.55, 0.32);
      g.add(cardStake);
      const card = rpart(90, 2, 140, cardMat, 4);
      card.scale.setScalar(u);
      card.position.set(0, 1.48, 0.02);
      card.rotation.x = -0.55;
      g.add(card);
      for (let k = 0; k < 4; k++) {          // deposition marks from earlier trials
        const s = [-0.08, 0.05, 0.14, -0.02][k];
        const sp = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 5), pollen);
        sp.position.set([-0.09, 0.07, -0.03, 0.1][k], 1.48 - (s - 0.02) * 0.61 + 0.012, s - 0.008);
        g.add(sp);
      }
      // pot pitch mark rides with the pot (marks layer)
      const mark = rpart(6, 1.5, 60, PM.alu, 0.6, { edges: 0, outline: false });
      mark.scale.setScalar(u);
      mark.position.set(0, 0.008, -0.9);
      g.add(mark);
      root.add(g);
      pots.push({ g, mark, target });
    }

    /* ---------- falling pollen specks (machine frame, closed form) ---------- */
    const specks = [];
    for (let k = 0; k < 12; k++) {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), pollen);
      sp.visible = false;
      root.add(sp);
      specks.push(sp);
    }

    /* ---------- probe loom (layer) ---------- */
    const loomG = new THREE.Group();
    robot.add(loomG);
    function loomMm(ptsMm, r, mat) {
      const curve = new THREE.CatmullRomCurve3(ptsMm.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
      const l = part(new THREE.TubeGeometry(curve, 24, r, 6), mat, { edges: false, outline: false });
      l.scale.setScalar(u);
      loomG.add(l);
    }
    loomMm([mm(0.78, 2.42, 1.88), mm(0.7, 2.6, 1.6), mm(0.85, 2.68, 1.12), mm(0.88, 2.6, 1.06)], 1.6, PM.darker); // servo lead
    loomMm([mm(1.02, 2.86, 1.16), mm(1.0, 2.7, 1.1), mm(0.95, 2.2, 1.08), mm(0.9, 1.5, 1.06)], 1.6, PM.darker);   // cam lead down the mast
    loomMm([mm(-0.2, 0.7, 0.62), mm(0.0, 1.22, 0.4), mm(0.2, 1.28, 0.1)], 2.4, PM.red);                        // battery feed

    /* ---------- pollen burst flash at the cone ---------- */
    const hit = flash(0.001);
    hit.position.set(0.9, FLOWER_Y + 0.04, FLOWER_Z - 0.02);
    scene.add(hit);

    /* ================= pose: every part from theta ================= */
    const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();
    function pose(theta, dt, s) {
      const f = fOf(theta);
      const X = travelOf(f);
      liveTheta(theta, f, X, s);
      void dt;
    }
    function liveTheta(theta, f, X, s) {
      // pot row scrolls on the work-side line z = 2.3; each pot carries its pitch mark
      for (let m = 0; m < POT_N; m++) {
        pots[m].g.position.set(mod(m * P + 0.9 - X - POT_MIN, POT_PERIOD) + POT_MIN, 0, 2.3);
      }
      // wheels roll with true travel
      wheelGs.forEach((w) => { w.spin.rotation.z = spinOf(f) * D2R; });

      // tapper head: slide, crank, plunger, link
      const cz = slideOf(f);
      headG.position.z = cz;
      const th = crankOf(f);
      crank.rotation.x = -th * D2R;
      const stroke = strokeOf(f);
      plg.position.z = stroke;
      // link: crank pin -> plunger rear
      V1.set(0, HORN_Y - CRANK_R * Math.cos(th * D2R), cz + CRANK_R * Math.sin(th * D2R));
      V2.set(0.9, FLOWER_Y, cz + stroke);
      V3.copy(V2).sub(V1);
      const len = V3.length();
      link.position.copy(V1).addScaledVector(V3, 0.5);
      link.scale.set(u, len, u);
      link.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V3.normalize());

      // falling specks during the catch
      const catching = f >= 128 && f < 216;
      for (let k = 0; k < 12; k++) {
        const sp = specks[k];
        const o = k / 12 * 0.3;
        const p = clamp01((f - 128) / 70 - o);
        const on = catching && p > 0 && p <= 1;
        sp.visible = on;
        if (on) {
          sp.position.set(0.9 + ((k % 3) - 1) * 0.05 + 0.02 * Math.sin(k * 7), FLOWER_Y - p * p * 0.88, FLOWER_Z - 0.03 - p * 0.14);
        }
      }
      // burst flash right as the stroke ends
      const rel = smooth(118, 124, f) * (1 - smooth(140, 156, f));
      hit.scale.setScalar(0.001 + 0.55 * rel);

      void theta; void s;
    }

    return {
      root,
      pose,
      setLayer(key, on) {
        if (key === 'loom') loomG.visible = on;
        if (key === 'marks') pots.forEach((p) => { p.mark.visible = on; });
      },
      callouts: [
        { n: 1, name: 'Tapper servo, MG996R', at: (v) => v.set(0.72, 2.42, 1.88) },
        { n: 2, name: 'Crank + link, 14 mm stroke', at: (v) => v.set(0.9, 2.5, 1.9) },
        { n: 3, name: 'Compliant silicone tip', at: (v) => v.set(0.9, 2.32, 2.12) },
        { n: 4, name: 'Probe head on linear slide', at: (v) => v.set(0.9, 2.56, 1.75) },
        { n: 5, name: 'ESP32-CAM streaming camera', at: (v) => v.set(0.9, 2.92, 1.15) },
        { n: 6, name: 'Dock plate + code resistor', at: (v) => v.set(0.9, 1.34, 1.05) },
        { n: 7, name: 'E-stop, logic-rated', at: (v) => v.set(1.62, 1.96, 0.6) },
        { n: 8, name: 'BTS7960 driver', at: (v) => v.set(0.2, 1.36, -0.75) },
        { n: 9, name: '12 V 7 Ah SLA, 151 x 65 x 94', at: (v) => v.set(-0.2, 0.58, 0.35) },
        { n: 10, name: 'Drive wheel, 100 mm', at: (v) => v.set(-0.02, 0.5, 1.25) },
      ],
      readouts: [
        { label: 'Bus', value: ({ s }) => `${busV(fOf(s.theta)).toFixed(1)} V` },
        { label: 'Tapper', value: ({ s }) => `${ampsOf(fOf(s.theta)).toFixed(2)} A` },
        { label: 'Probe', value: ({ s }) => {
            const f = fOf(s.theta);
            if (f < 90) return 'sliding to truss';
            if (f < 126) return 'contact · stroking (1–2 s)';
            if (f < 216) return 'pollen on card · counting squares';
            return 'advancing one pitch';
          } },
        { label: 'Gate log', value: ({ s }) => {
            const n = Math.floor(Math.max(0, s.theta) / 360);
            const miss = s.mech.missed || 0;
            return miss ? `visited ${n} · missed ${miss}` : `visited ${n} · 0 missed`;
          } },
        { label: 'Tool ID', value: () => ({ text: 'coded · pollinator', cls: 'on' }) },
      ],
    };
  },
};
