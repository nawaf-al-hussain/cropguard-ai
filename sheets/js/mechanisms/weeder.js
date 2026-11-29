/* =========================================================================
   Mechanism: CropGuard AI crop-aware weeder, one band pass.
   Scale: 1 unit = 200 mm. The laptop vision designates the weeds in the
   inter-row band; the ESP32 lowers the sweep blade to a HARD depth stop
   (25 mm, held by a depth gauge wheel riding the bed) and rakes the band
   between the crop rows while the base drives one band length. The safe
   margin either side of a crop row is wider than the worst odometry
   drift, so the blade cannot reach a plant.

   Driver variable theta = cycle progress, 360 degrees = one band weeded.
   The ground scrolls left so the robot stays in frame; crops and weeds
   repeat with the pattern period, so the scroll is seamless. Cut state
   is a closed-form function of screen position: a band weed is cut once
   its scrolled x passes the blade (travel only advances while the blade
   is down, in SWEEP). Geometry is simplified; depths, widths and drift
   are the real spec-sheet values.
   ========================================================================= */
import { HUES, mod, clamp01, smooth } from '../kit.js';

// ---------- dimensions (1 unit = 200 mm) ----------
const U_MM = 200;
const BAND = 3.0;                        // band length = hole pitch = 600 mm
const WHEEL_R = 0.5;                     // 100 mm drive wheels
const GAUGE_R = 0.2;                     // 80 mm depth gauge wheel
const MM_PER_TICK = Math.PI * 100 / 20;  // 20-slot encoder disc
const BED_TOP = 1.0;                     // bed surface
const ROW_Z = 3.9;                       // band centreline (bed centre)
const CROP_Z = 1.2;                      // crop rows at band +/- 1.2 (240 mm)
const BLADE_X = 1.2;                     // blade station, robot-local
const DEPTH_MM = 25;                     // hard depth stop
const DEPTH_U = DEPTH_MM / U_MM;         // 0.125 units into the soil
const PERIOD = 24, MIN = -12;            // seamless scroll window [-12, 12)

// ---------- closed-form kinematics ----------
const nOf = (theta) => Math.floor(theta / 360);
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

/** holder height on the slider post (units): rest 1.85, cut 1.33 (edge 25 mm into soil) */
const holderPts = [[0, 1.85], [90, 1.85], [140, 1.33], [320, 1.33], [345, 1.85], [360, 1.85]];
const holderY = (f) => kf(f, holderPts);

/** cutting depth in mm, from holder height (25 mm at the stop, 1.33) */
const depthOf = (f) => Math.max(0, ((1.85 - holderY(f)) / (1.85 - 1.33)) * DEPTH_MM);

/** forward travel: the base drives one band length during SWEEP only */
const travelOf = (theta) => (nOf(theta) + smooth(140, 320, fOf(theta))) * BAND;

/** bands completed (one per finished cycle) */
const bandsOf = (theta) => nOf(theta) + (fOf(theta) >= 320 ? 1 : 0);

const C = { scan: HUES.blue, dive: HUES.ochre, sweep: HUES.grey, lift: HUES.red };

export default {
  id: 'weeder',
  meta: {
    pageTitle: 'CropGuard AI: how the blade weeds a band',
    fig: 'Fig. 06',
    caption: 'CropGuard AI · weeder module · one band per cycle',
    title: 'How the blade <em>weeds the band</em> between the rows',
    lede: 'The laptop designates the weeds; the ESP32 drops the sweep blade to a hard 25 mm depth stop — a gauge wheel holds it there — and rakes the band between the crop rows. The safe margin either side of a row is wider than the worst odometry drift, so the blade cannot touch a plant.',
    titleBlock: { title: 'Weeder pass', dwg: 'CG-WD-001' },
    alt: 'Interactive 3D sheet of the CropGuard AI weeder cutting a band between crop rows',
    layout: 'sheet',
  },
  cycle: 360,
  start: 20,
  phases: [
    { name: 'Scan', nick: 'mark', list: 'Scan', short: 'SCAN', key: 'Vision designates', color: C.scan,
      text: 'The camera head sweeps the band ahead of the blade. Detection runs on the laptop; only the target list crosses to the ESP32 — the microcontroller never sees an image.' },
    { name: 'Dive', nick: 'sink', list: 'Dive', short: 'DIVE', key: 'Down to the stop', color: C.dive,
      text: 'The slider runs the holder down its post until it seats on the hard stop while the gauge wheel lands on the bed. Blade edge ends 25 mm under the surface — set once, held by geometry.' },
    { name: 'Sweep', nick: 'rake', list: 'Sweep', short: 'SWEEP', key: 'Blade live', color: C.sweep,
      text: 'The base drives one band length with the blade buried. Weeds are undercut at the crown and laid flat; the furrow closes behind. Wheel encoders count the band, as everywhere on this robot.' },
    { name: 'Lift', nick: 'clear', list: 'Lift', short: 'LIFT', key: 'Out of the soil', color: C.lift,
      text: 'The holder climbs back up the post, the band result is logged, and the next scan begins. Weeds inside the crop-safe margins were never in the blade path — they stay for hand row work.' },
  ],
  bounds: () => [0, 90, 140, 320],
  instances: { count: 1, label: 'Robot', short: 'Robot', offset: [0] },
  driver: {
    inputLabel: 'Pass pace',
    inputHint: 'Bands per minute. One cycle scans, dives, sweeps one band length and lifts.',
    input: 0.35,
    target: (x) => 3 + 6 * x,
    inputFormat: (x) => `${Math.round(3 + 6 * x)} bands/min`,
    inertia: 2,
    degPerSec: (bpm) => bpm * 6,
  },
  speeds: [8, 4, 1],
  speed: 4,
  gauge: { max: 60, red: 45, minor: 5, major: 15, label: 'Cutting depth', unit: 'mm',
    value: (s) => depthOf(fOf(s.theta)),
    readout: (v) => v.toFixed(0), tick: (v) => v.toFixed(0) },
  plot: { label: 'Blade depth vs cycle', x: (phi) => phi / 360, y: (phi) => (depthOf(phi) + 5) / 34,
    yUnit: 'depth', xTicks: ['0°', 'one band cycle', '360°'], yMin: 1.15 },
  chart: { label: 'Weeding cycle', note: 'Red tick: blade seats on the hard stop (140°) and again at lift (320°). The band is one pitch long.',
    markers: [{ at: 140, kind: 'tick' }, { at: 320, kind: 'tick' }] },
  layers: [
    { key: 'crops', label: 'Crop rows', on: true },
    { key: 'weeds', label: 'Weeds', on: true },
    { key: 'furrow', label: 'Furrow', on: true },
  ],
  view: { target: [0, 1.5, 2.2], dir: [2.8, 2.2, 4.6], radius: 8.2, radiusFigure: 8.6, radiusCompact: 10.5,
    minDist: 5, maxDist: 38, box: [[-10.8, 0, -1.9], [3.4, 5.2, 5.9]] },
  compactCallouts: [1, 3, 5, 8, 10, 12],

  build(kit, { state }) {
    const { THREE, part, toon, M, lineMat, markLine, flash, scene } = kit;
    const root = new THREE.Group();
    scene.add(root);
    const vCyl = (r, len, seg = 24) => new THREE.CylinderGeometry(r, r, len, seg);
    const zCyl = (r, len, seg = 24) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
    const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

    // extra palette: soil, furrow, weeds, crops
    const soil = toon('#c3b294');
    const furrowMat = toon('#93835f');
    const weedLeaf = toon('#7d9a68');
    const cropLeaf = toon('#8fae74');
    const cropLeaf2 = toon('#7ea266');

    /* ================= ground: bed, berms, crop rows, weeds ================= */
    const bed = new THREE.Group();
    root.add(bed);
    const strip = part(box(26, 1.0, 3.4), soil);
    strip.position.set(0, 0.5, ROW_Z);
    bed.add(strip);
    [-2.0, 2.0].forEach((dz) => {
      const berm = part(box(26, 1.3, 0.3), soil);
      berm.position.set(0, 0.65, ROW_Z + dz);
      bed.add(berm);
    });
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(
      [new THREE.Vector3(-12.2, 0.001, -0.9), new THREE.Vector3(3.2, 0.001, -0.9)]), lineMat));

    // crop plants: two staggered rows, pitch 3.0, one full 24-unit period
    const cropsG = new THREE.Group();
    root.add(cropsG);
    const crops = [];
    for (let c = 0; c < 8; c++) {
      const g = new THREE.Group();
      const stem = part(new THREE.ConeGeometry(0.035, 0.34, 6), cropLeaf2, { edges: 0, outline: false });
      stem.position.y = 0.17;
      g.add(stem);
      [[0.11, 0.28, 0.3], [-0.1, 0.24, -0.3], [0.02, 0.3, 0.07]].forEach((t, i) => {
        const lf = part(new THREE.ConeGeometry(0.06, 0.24, 6), i % 2 ? cropLeaf : cropLeaf2, { edges: 0, outline: false });
        lf.position.set(t[0], t[1], t[2]);
        lf.rotation.z = t[0] > 0 ? -0.9 : 0.9;
        g.add(lf);
      });
      g.visible = false;
      cropsG.add(g);
      crops.push(g);
    }

    // weeds: 16 band slots + 4 safe-margin slots per 24-unit period
    const weedsG = new THREE.Group();
    root.add(weedsG);
    const BAND_ZOFF = [-0.18, 0.1, -0.05, 0.15, -0.12, 0.06, -0.15, 0.12];
    const SAFE = [[2.75, -0.8], [8.85, 0.8], [14.75, -0.8], [20.85, 0.8]];   // [x in period, dz from band]
    function makeWeed(scale) {
      const g = new THREE.Group();
      const stem = part(new THREE.ConeGeometry(0.028, 0.16, 5), weedLeaf, { edges: 0, outline: false });
      stem.position.y = 0.08;
      g.add(stem);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.4;
        const lf = part(new THREE.ConeGeometry(0.045, 0.18, 5), k % 2 ? weedLeaf : cropLeaf2, { edges: 0, outline: false });
        lf.position.set(Math.cos(a) * 0.06, 0.05, Math.sin(a) * 0.06);
        lf.rotation.z = Math.cos(a) > 0 ? -1.25 : 1.25;
        lf.rotation.x = Math.sin(a) * 1.2;
        lf.scale.setScalar(scale);
        g.add(lf);
      }
      return g;
    }
    const bandWeeds = [], safeWeeds = [], rings = [];
    for (let m = 0; m < 16; m++) {
      const w = makeWeed(1);
      w.visible = false;
      weedsG.add(w);
      bandWeeds.push(w);
      const ring = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(
          Array.from({ length: 26 }, (_, k) => {
            const a = (k / 25) * Math.PI * 2;
            return new THREE.Vector3(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
          })), lineMat);
      ring.visible = false;
      weedsG.add(ring);
      rings.push(ring);
    }
    for (let m = 0; m < 4; m++) {
      const w = makeWeed(1.25);
      w.visible = false;
      weedsG.add(w);
      safeWeeds.push(w);
    }

    /* ================= the robot (fixed at origin, ground scrolls) ================= */
    const robot = new THREE.Group();
    root.add(robot);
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

    // drive wheels + encoders (2WD) + casters, as the BOM specifies
    const tyreGeo = zCyl(0.5, 0.28, 26);
    const hubGeo = zCyl(0.14, 0.34, 12);
    const discGeo = zCyl(0.3, 0.03, 20);
    const wheelGs = [], gaugeWheelGs = [];
    [[1.25, -0.2], [-1.25, -0.2]].forEach(([wz, wx]) => {
      const wg = new THREE.Group();
      wg.position.set(wx, WHEEL_R, wz);
      wg.add(part(tyreGeo, M.rubber));
      wg.add(part(hubGeo, M.steel, { outline: false }));
      const disc = part(discGeo, M.ceramic, { edges: 0, outline: false });
      disc.position.z = wz > 0 ? 0.17 : -0.17;
      wg.add(disc);
      const mark = markLine(0.09, 0.12);
      mark.position.z = wz > 0 ? 0.19 : -0.19;
      wg.add(mark);
      robot.add(wg);
      wheelGs.push(wg);
      const pod = part(box(0.45, 0.5, 0.35), M.dark);
      pod.position.set(wx - 0.05, 0.5, wz > 0 ? wz - 0.42 : wz + 0.42);
      robot.add(pod);
    });
    [[1.3], [-1.5]].forEach(([cx]) => {
      const plate = part(box(0.24, 0.05, 0.24), M.dark);
      plate.position.set(cx, 0.98, 0);
      robot.add(plate);
      const cw = part(zCyl(0.25, 0.16, 16), M.rubber);
      cw.position.set(cx, 0.25, 0);
      robot.add(cw);
    });

    // SLA + ESP32 + BTS7960 + e-stop, compressed from the rover sheet
    const sla = part(box(0.75, 0.47, 0.32), M.dark);
    sla.position.set(-0.2, 0.85, 0.35);
    robot.add(sla);
    const esp = part(box(0.27, 0.05, 0.14), M.valve);
    esp.position.set(-1.0, 1.33, -0.5);
    robot.add(esp);
    const can = part(box(0.12, 0.045, 0.1), M.steel, { outline: false });
    can.position.set(-1.05, 1.37, -0.5);
    robot.add(can);
    const bts = part(box(0.22, 0.1, 0.27), M.valve);
    bts.position.set(0.2, 1.33, 0.75);
    robot.add(bts);
    for (let k = 0; k < 4; k++) {
      const fin = part(box(0.2, 0.1, 0.02), M.steel, { edges: 0, outline: false });
      fin.position.set(0.2, 1.42, 0.66 + k * 0.055);
      robot.add(fin);
    }
    const estopBox = part(box(0.16, 0.14, 0.1), M.dark);
    estopBox.position.set(1.62, 1.85, 0.6);
    robot.add(estopBox);
    const mushroom = part(new THREE.SphereGeometry(0.09, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.rubber);
    mushroom.position.set(1.62, 1.92, 0.6);
    robot.add(mushroom);

    // laptop (vision) + camera head on the weeder gantry
    const lapLid = part(box(0.62, 0.45, 0.02), M.dark);
    lapLid.position.set(-1.0, 1.53, -0.45);
    lapLid.rotation.z = 1.75;
    robot.add(lapLid);

    /* ---------- weeder module: gantry arm, slider post, blade, gauge wheel ---------- */
    // dock plate + code resistor on the work-side rail
    const plate = part(box(0.5, 0.34, 0.07), M.alloy);
    plate.position.set(0.9, 1.25, 1.32);
    robot.add(plate);
    const codeR = part(box(0.09, 0.045, 0.06), M.copper);
    codeR.position.set(1.14, 1.3, 1.3);
    robot.add(codeR);

    // mast + cross gantry out over the band
    const mast = part(vCyl(0.09, 2.75, 14), M.steel);
    mast.position.set(0.9, 2.62, 1.35);
    robot.add(mast);
    const gantry = part(box(0.09, 0.09, 2.62), M.steel);
    gantry.position.set(0.9, 3.95, 2.62);
    robot.add(gantry);
    const bridge = part(box(0.45, 0.07, 0.09), M.steel, { outline: false });
    bridge.position.set(1.05, 3.95, ROW_Z);
    robot.add(bridge);
    const dropLink = part(box(0.07, 0.5, 0.07), M.dark, { outline: false });
    dropLink.position.set(BLADE_X, 3.78, ROW_Z);
    robot.add(dropLink);

    // camera head under the gantry nose, looking down the band
    const camHead = new THREE.Group();
    camHead.position.set(BLADE_X + 0.55, 3.55, ROW_Z);
    robot.add(camHead);
    camHead.add(part(box(0.2, 0.14, 0.16), M.dark));
    const lens = part(vCyl(0.04, 0.05, 10), M.copper, { edges: 0, outline: false });
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0.06, -0.1, 0);
    lens.rotation.z = 0.5;
    camHead.add(lens);

    // slider post: from the drop link down to just above the bed
    const post = part(vCyl(0.05, 2.6, 10), M.steel);
    post.position.set(BLADE_X, 2.48, ROW_Z);
    robot.add(post);
    // fixed hard-stop collar: the holder seats on its top at the cut depth
    const stopCollar = part(vCyl(0.11, 0.09, 14), M.copper);
    stopCollar.position.set(BLADE_X, 1.215, ROW_Z);
    robot.add(stopCollar);

    // sliding holder + sweep blade + cutting edge
    const holder = new THREE.Group();
    robot.add(holder);
    const collar = part(vCyl(0.095, 0.14, 14), M.dark);
    holder.add(collar);
    const holderArm = part(box(0.4, 0.1, 0.16), M.valve);
    holderArm.position.set(0.14, -0.08, 0);
    holder.add(holderArm);
    const sweep = part(box(0.34, 0.05, 0.9), M.steel);
    sweep.position.set(0.02, -0.42, 0);
    holder.add(sweep);
    const edge = part(box(0.38, 0.03, 0.94), M.dark, { outline: false });
    edge.position.set(0.02, -0.455, 0);
    holder.add(edge);

    // depth gauge wheel on a leading arm: rides the bed, sets the depth
    const arm = part(box(0.06, 1.0, 0.06), M.steel, { outline: false });
    arm.position.set(BLADE_X + 0.52, 0, ROW_Z);
    robot.add(arm);
    const hub = part(zCyl(0.05, 0.1, 10), M.steel, { outline: false });
    hub.position.set(BLADE_X + 0.52, BED_TOP + GAUGE_R, ROW_Z);
    robot.add(hub);
    const gWheel = new THREE.Group();
    gWheel.position.set(BLADE_X + 0.52, BED_TOP + GAUGE_R, ROW_Z);
    gWheel.add(part(zCyl(GAUGE_R, 0.09, 18), M.rubber));
    const gMark = markLine(0.1, GAUGE_R * 0.6);
    gMark.position.z = 0.06;
    gWheel.add(gMark);
    robot.add(gWheel);
    gaugeWheelGs.push(gWheel);

    // furrow strip: revealed behind the blade while it is buried
    const furrow = part(box(1, 0.02, 0.86), furrowMat, { edges: 0, outline: false });
    furrow.position.set(0, BED_TOP + 0.012, ROW_Z);
    furrow.visible = false;
    root.add(furrow);
    let furrowOn = true;

    // designate flash when the scan locks on
    const hit = flash(0.001);
    hit.position.set(BLADE_X, BED_TOP + 0.2, ROW_Z);
    scene.add(hit);

    // live values for callouts
    const live = { holderY: 1.85, firstWeedX: 3, firstAlive: false, X: 0 };

    /* ================= pose: every part from theta ================= */
    function pose(theta, dt, s) {
      const f = fOf(theta);
      const X = travelOf(theta);
      live.X = X;

      // crops scroll with the field (staggered rows, pitch 3.0)
      for (let c = 0; c < 8; c++) {
        const row = c % 2 ? CROP_Z : -CROP_Z;
        const x = mod(c * 3.0 + 0.9 - X - MIN, PERIOD) + MIN;
        crops[c].position.set(x, BED_TOP - 0.02, ROW_Z + row);
        crops[c].visible = x > -11.6;
      }

      // band weeds: scroll + closed-form cut state (passed the blade?)
      let firstAlive = false;
      for (let m = 0; m < 8; m++) {
        const w = bandWeeds[m], ring = rings[m];
        const x = mod(m * 1.5 + 0.6 - X - MIN, PERIOD) + MIN;
        const z = ROW_Z + BAND_ZOFF[m];
        const cut = x <= BLADE_X + 0.01;
        w.position.set(x, BED_TOP - 0.01, z);
        w.visible = x > -11.6;
        const tilt = cut ? clamp01((BLADE_X - x) / 0.3) : 0;
        w.rotation.z = 1.35 * tilt;
        w.position.y = BED_TOP - 0.01 + 0.03 * tilt;
        const design = smooth(15, 75, f) * (1 - tilt);
        ring.position.set(x, BED_TOP + 0.02, z);
        ring.scale.setScalar(0.2 + 0.8 * design);
        ring.visible = w.visible && design > 0.02 && !cut;
        if (w.visible && !cut && !firstAlive) {
          firstAlive = true;
          live.firstWeedX = x;
        }
      }
      live.firstAlive = firstAlive;
      // safe-margin weeds: never in the blade path
      SAFE.forEach(([sx, dz], m) => {
        const x = mod(sx - X - MIN, PERIOD) + MIN;
        safeWeeds[m].position.set(x, BED_TOP - 0.01, ROW_Z + dz);
        safeWeeds[m].visible = x > -11.6;
      });

      // wheels roll with true travel
      const spin = -X / WHEEL_R;
      wheelGs.forEach((wg) => { wg.rotation.z = spin; });

      // blade dive + gauge wheel
      const hy = holderY(f);
      live.holderY = hy;
      holder.position.set(BLADE_X, hy, ROW_Z);
      const depth = depthOf(f);
      furrow.visible = furrowOn && depth > 15;
      if (furrow.visible) {
        const len = Math.max(BLADE_X - (-11.8), 0.05);
        furrow.scale.x = len;
        furrow.position.x = (-11.8 + BLADE_X) / 2;
      }
      const gSpin = -X / GAUGE_R;
      gWheel.rotation.z = gSpin;
      // gauge arm telescopes with the holder
      const hubY = BED_TOP + GAUGE_R;
      const topY = hy - 0.1;
      arm.position.y = (topY + hubY) / 2;
      arm.scale.y = Math.max(topY - hubY, 0.1) / 1.0;

      // camera scan wiggle
      camHead.rotation.y = 0.3 * Math.sin(f * 0.12) * (1 - smooth(80, 95, f));

      // designate flash at the end of SCAN
      const pulse = smooth(72, 80, f) * (1 - smooth(84, 96, f));
      if (firstAlive) hit.position.set(live.firstWeedX, BED_TOP + 0.2, ROW_Z + BAND_ZOFF[0]);
      hit.scale.setScalar(0.001 + 0.22 * pulse);
    }

    return {
      root,
      pose,
      setLayer(key, on) {
        if (key === 'crops') cropsG.visible = on;
        if (key === 'weeds') weedsG.visible = on;
        if (key === 'furrow') furrowOn = on;
      },
      callouts: [
        { n: 1, name: 'Camera head (band scan)', at: (v) => v.set(BLADE_X + 0.55, 3.55, ROW_Z) },
        { n: 2, name: 'Gantry from dock mast', at: (v) => v.set(0.9, 3.95, 2.4) },
        { n: 3, name: 'Slider post', at: (v) => v.set(BLADE_X, 2.2, ROW_Z) },
        { n: 4, name: 'Hard depth-stop collar', at: (v) => v.set(BLADE_X, 1.26, ROW_Z) },
        { n: 5, name: 'Holder (slides on post)', at: (v) => v.set(BLADE_X, live.holderY, ROW_Z) },
        { n: 6, name: 'Sweep blade + cutting edge', at: (v) => v.set(BLADE_X, live.holderY - 0.44, ROW_Z) },
        { n: 7, name: 'Depth gauge wheel, 80 mm', at: (v) => v.set(BLADE_X + 0.52, BED_TOP + GAUGE_R, ROW_Z) },
        { n: 8, name: 'Designated weed', at: (v) => v.set(live.firstWeedX, BED_TOP + 0.1, ROW_Z + BAND_ZOFF[0]) },
        { n: 9, name: 'Furrow, closed behind', at: (v) => v.set(-1.5, BED_TOP + 0.03, ROW_Z) },
        { n: 10, name: 'Crop rows, 480 mm apart', at: (v) => v.set(0.5, BED_TOP + 0.25, ROW_Z - CROP_Z) },
        { n: 11, name: 'Crop-safe margin weed', at: (v) => v.set(-2.2, BED_TOP + 0.1, ROW_Z + SAFE[1][1]) },
        { n: 12, name: 'Dock plate + code resistor', at: (v) => v.set(0.9, 1.3, 1.32) },
        { n: 13, name: '37GB wheel + encoder', at: (v) => v.set(-0.2, 0.5, 1.25) },
      ],
      readouts: [
        { label: 'Blade', value: ({ s }) => {
            const d = depthOf(fOf(s.theta));
            return d > 20 ? 'cutting · 25 mm' : d > 2 ? `diving · ${d.toFixed(0)} mm` : 'raised';
          } },
        { label: 'Weeds cut (this band)', value: ({ s }) => {
            const f = fOf(s.theta);
            const swept = smooth(140, 320, f) * BAND;
            let n = 0;
            for (let m = 0; m < 16; m++) {
              const x = mod(m * 1.5 + 0.6 - travelOf(s.theta) - MIN, PERIOD) + MIN;
              if (x <= BLADE_X + 0.01 && x > BLADE_X - swept - 0.01 && x > -11.6) n++;
            }
            return `${n}`;
          } },
        { label: 'Skipped (safe)', value: () => '4' },
        { label: 'Bands weeded', value: ({ s }) => `${bandsOf(s.theta)}` },
        { label: 'Travelled', value: ({ s }) => `${(travelOf(s.theta) * U_MM / 1000).toFixed(2)} m` },
        { label: 'Wheel ticks L/R', value: ({ s }) => {
            const t = Math.floor(travelOf(s.theta) * U_MM / MM_PER_TICK);
            return `${t} / ${t}`;
          } },
      ],
    };
  },
};
