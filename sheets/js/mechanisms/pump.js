/* =========================================================================
   Mechanism: CropGuard AI peristaltic dosing pump (sprayer module).
   Scale: 1 unit = 20 mm. A 12 V motor turns a rotor with three rollers;
   the rollers squeeze a 6 mm silicone tube against the pump head. The
   fluid is trapped between two rollers and carried around the wrap, so
   one roller pass delivers one metered slug and nothing can flow back.

   Driver variable theta = rotor angle, 360 degrees = one revolution
   = three roller passes = three metered slugs. The fluid slugs ride the
   rotor rigidly: they are trapped between rollers, exactly like the real
   pump. A slug's leading edge crosses the outlet every 120 degrees,
   first crossing at theta = 120. Geometry is simplified; the volumes
   are computed from the real tube size (ID 6 mm, wrap 300 degrees at a
   22.4 mm path radius).
   ========================================================================= */
import { HUES, mod, smooth, D2R } from '../kit.js';

// ---------- scale and geometry of the fluid path ----------
const R_TUBE = 1.12;                    // tube centre-line path radius (22.4 mm)
const R_ROLLER = 0.97;                  // roller centre radius
const TUBE_R = 0.15;                    // 6 mm OD silicone tube
const ENTRY = -60, EXIT = 240;          // wrap sweep: 300 degrees
const PASS_ML = 1.1;                    // per roller pass: 39 mm tube x 28.3 mm2
const PULSE_A = 120;                    // first exit crossing at theta = 120

const fOf = (theta) => mod(theta, 360);
/** metered volume since load (ml): one slug per 120 degree crossing */
const mlOf = (theta) => {
  if (theta < PULSE_A) return 0;
  const n = Math.floor((theta - PULSE_A) / 120) + 1;
  const p = mod(theta - PULSE_A, 120) / 120;
  return (n + p) * PASS_ML;
};

const C = { seal: HUES.blue, push: HUES.ochre, draw: HUES.grey };

export default {
  id: 'pump',
  meta: {
    pageTitle: 'CropGuard AI: how the dosing pump meters a spray pulse',
    fig: 'Fig. 05',
    caption: 'CropGuard AI · peristaltic dosing pump · one slug per roller pass',
    title: 'How a <em>peristaltic pump</em> meters the spray',
    lede: 'Three rollers on one rotor squeeze a silicone tube against the pump head. The fluid never touches the mechanism: it is trapped between two rollers and carried around the wrap, so each pass delivers one measured slug and backflow is impossible.',
    titleBlock: { title: 'Dosing pump', dwg: 'CG-SP-001' },
    alt: 'Interactive 3D sheet of the CropGuard AI peristaltic dosing pump carrying dye slugs around a roller head',
    layout: 'sheet',
  },
  cycle: 360,
  start: 40,
  phases: [
    { name: 'Seal', nick: 'hold', list: 'Seal', short: 'SEAL', key: 'Trapped between rollers', color: C.seal,
      text: 'Two rollers trap each slug of dye between them. The tube is squeezed shut on both sides, so nothing can slip back while the rotor carries the fluid around the wrap.' },
    { name: 'Deliver', nick: 'push', list: 'Deliver', short: 'DELIVER', key: 'Slug crosses the outlet', color: C.push,
      text: 'The leading roller sweeps past the outlet and the trapped slug is squeezed out of the tube. One pass delivers about 1.1 ml at this tube size, and a spray pulse is two passes.' },
    { name: 'Refill', nick: 'draw', list: 'Refill', short: 'REFILL', key: 'Tube springs open', color: C.draw,
      text: 'Behind the same roller the tube springs back open. The rebound draws fresh dye from the reservoir, so the next slug is already loaded before the next roller arrives.' },
  ],
  bounds: () => [0, 140, 220],
  instances: { count: 1, label: 'Pump', short: 'Pump', offset: [0] },
  driver: {
    inputLabel: 'Pump speed',
    inputHint: 'Rotor revolutions per minute. One revolution passes three rollers, so three slugs per revolution.',
    input: 0.3,
    target: (x) => 2 + 10 * x,
    inputFormat: (x) => `${(2 + 10 * x).toFixed(1)} rev/min`,
    inertia: 2,
    degPerSec: (rpm) => rpm * 6,
  },
  speeds: [8, 4, 1],
  speed: 4,
  gauge: { max: 40, red: 36, minor: 2, major: 10, label: 'Flow', unit: 'ml/min',
    value: (s) => (s.rate || 0) * 3 * PASS_ML,
    readout: (v) => v.toFixed(1), tick: (v) => v.toFixed(0) },
  plot: { label: 'Slug position vs cycle', x: (phi) => phi / 360, y: (phi) => mod(phi + 120, 120) / 120,
    yUnit: 'lead edge', xTicks: ['0°', 'one revolution', '360°'], yMin: 1.15 },
  chart: { label: 'Dosing cycle', note: 'Red tick: a slug crosses the outlet. Three ticks per revolution, one slug each.',
    markers: [{ at: 120, kind: 'tick' }, { at: 240, kind: 'tick' }, { at: 360, kind: 'tick' }] },
  layers: [
    { key: 'head', label: 'Pump head (ghost)', on: true },
    { key: 'flow', label: 'Fluid', on: true },
  ],
  view: { target: [0, -0.1, 0.3], dir: [2.6, 1.5, 3.2], radius: 4.6, radiusFigure: 5.2, radiusCompact: 6,
    minDist: 2.5, maxDist: 16, box: [[-2.4, -2.2, -3.6], [1.4, 2.0, 3.8]] },
  compactCallouts: [1, 3, 4, 6, 8],

  build(kit, { state }) {
    const { THREE, part, ghost, ghostRings, toon, M, markLine, stream, flash, scene } = kit;
    const root = new THREE.Group();
    scene.add(root);
    const xCyl = (r, len, seg = 24) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2);
    const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

    const fluid = toon('#8dbcf2', { transparent: true, opacity: 0.55, depthWrite: false });
    if (state.mech.ml == null) state.mech.ml = 0;   // sheet.js pre-creates state.mech = {}

    /* ---------- tube path: inlet stub, 300 degree wrap, outlet stub ---------- */
    const pt = (aDeg, r = R_TUBE) => {
      const a = aDeg * D2R;
      return new THREE.Vector3(0, Math.sin(a) * r, Math.cos(a) * r);
    };
    const wrapPts = [];
    for (let a = ENTRY; a <= EXIT; a += 15) wrapPts.push(pt(a));
    const TANK_NECK = new THREE.Vector3(0, -0.5, 3.0);
    const NOZZLE_END = new THREE.Vector3(0, 0.1, -2.5);
    const curvePts = [
      TANK_NECK.clone(), new THREE.Vector3(0, -0.85, 1.9), pt(ENTRY),
      ...wrapPts,
      pt(EXIT), new THREE.Vector3(0, -0.8, -1.9), NOZZLE_END.clone(),
    ];
    const curve = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal');
    root.add(part(new THREE.TubeGeometry(curve, 96, TUBE_R, 10), M.glass, { outline: false }));
    root.add(ghostRings(curve, TUBE_R + 0.02, 10));

    /* ---------- pump head: ghost housing + backing plate ---------- */
    const headG = new THREE.Group();
    root.add(headG);
    headG.add(ghost(box(0.55, 3.0, 3.0)));
    const backPlate = part(box(0.1, 3.0, 3.0), M.valve);
    backPlate.position.x = -0.33;
    root.add(backPlate);

    /* ---------- drive: motor, gearbox, mount ---------- */
    const motor = part(xCyl(0.5, 1.1, 18), M.steel);
    motor.position.x = -1.35;
    root.add(motor);
    const gearBox = part(box(0.45, 0.7, 0.7), M.dark);
    gearBox.position.x = -0.72;
    root.add(gearBox);
    const mount = part(box(0.06, 2.4, 1.2), M.alloy);
    mount.position.set(-1.35, -0.9, 0);
    root.add(mount);
    [-0.55, 0.55].forEach((mz) => {
      const foot = part(box(0.3, 0.08, 0.3), M.dark, { outline: false });
      foot.position.set(-1.35, -0.45, mz);
      root.add(foot);
    });

    /* ---------- rotor disc (cosmetic spin) + arms + rollers ---------- */
    const rotor = new THREE.Group();
    root.add(rotor);
    const disc = part(xCyl(0.62, 0.16, 24), M.alloy);
    disc.position.x = -0.4;
    rotor.add(disc);
    const discMark = markLine(0.16, 0.3);
    discMark.position.x = -0.4;
    rotor.add(discMark);

    // arms: parent group angle = 90 deg minus rotor angle maps +Y onto the
    // tube-path convention (y = sin, z = cos); each arm pre-tilted -m*120 deg
    const armsG = new THREE.Group();
    root.add(armsG);
    for (let m = 0; m < 3; m++) {
      const armGeo = box(0.08, 0.97, 0.12);
      armGeo.translate(0, 0.485, 0);       // pivot at the rotor centre
      const arm = part(armGeo, M.steel, { outline: false });
      arm.position.x = -0.36;
      arm.rotation.x = -m * 120 * D2R;
      armsG.add(arm);
    }

    // rollers squeeze the tube: positioned every frame in world space
    const rollerGeo = xCyl(0.32, 0.5, 18);
    const rollers = [];
    for (let m = 0; m < 3; m++) {
      const r = new THREE.Group();
      r.add(part(rollerGeo, M.steel));
      const rm = markLine(0.1, 0.2);
      rm.position.x = 0.26;
      r.add(rm);
      root.add(r);
      rollers.push(r);
    }

    /* ---------- reservoir, outlet nozzle ---------- */
    const tank = part(box(0.8, 1.6, 1.0), M.glass, { outline: false });
    tank.position.set(0, -0.6, 3.45);
    root.add(tank);
    const tankFluid = part(box(0.72, 0.9, 0.9), fluid, { edges: 0, outline: false });
    tankFluid.position.set(0, -0.85, 3.45);
    root.add(tankFluid);
    const tankCap = part(box(0.5, 0.1, 0.5), M.valve, { outline: false });
    tankCap.position.set(0, 0.25, 3.45);
    root.add(tankCap);

    const nozzle = part(new THREE.ConeGeometry(0.16, 0.4, 12).rotateX(-Math.PI / 2), M.copper);
    nozzle.position.set(0, 0.1, -2.72);
    root.add(nozzle);
    const nozzleTip = part(xCyl(0.05, 0.16, 8), M.copper, { edges: 0, outline: false });
    nozzleTip.rotation.y = Math.PI / 2;
    nozzleTip.position.set(0, 0.1, -2.9);
    root.add(nozzleTip);

    /* ---------- fluid: slugs ride the rotor, streams in the stubs ---------- */
    const flowG = new THREE.Group();
    root.add(flowG);
    const slugSphereGeo = new THREE.SphereGeometry(0.13, 10, 8);
    const slugs = [];
    for (let m = 0; m < 3; m++) {
      const spheres = [];
      for (let j = 0; j < 8; j++) {
        const sp = new THREE.Mesh(slugSphereGeo, fluid);
        flowG.add(sp);
        spheres.push(sp);
      }
      slugs.push(spheres);
    }
    const inletStream = stream(
      [TANK_NECK.clone(), new THREE.Vector3(0, -0.85, 1.9), pt(ENTRY), pt(ENTRY + 30)],
      HUES.blue, { count: 14, size: 5, parent: flowG });
    const sprayStream = stream(
      [NOZZLE_END.clone(), new THREE.Vector3(0, 0.18, -3.3), new THREE.Vector3(0, 0.05, -3.8)],
      HUES.blue, { count: 12, size: 6, parent: flowG });

    const hit = flash(0.001);
    hit.position.set(0, 0.1, -2.95);
    scene.add(hit);

    const live = { leadY: 0, leadZ: 0 };
    const STUB_A = new THREE.Vector3(), STUB_B = new THREE.Vector3();

    /* ================= pose: every part from theta ================= */
    let lastTheta = state.theta;
    function pose(theta, dt, s) {
      const prev = lastTheta;
      const dTheta = theta - prev;
      lastTheta = theta;
      const f = fOf(theta);
      const aRad = theta * D2R;

      // rotor disc and arms
      rotor.rotation.x = aRad;
      armsG.rotation.x = Math.PI / 2 - aRad;

      // rollers ride the tube path
      for (let m = 0; m < 3; m++) {
        const am = (theta + m * 120) * D2R;
        rollers[m].position.set(0, Math.sin(am) * R_ROLLER, Math.cos(am) * R_ROLLER);
        rollers[m].rotation.x = -aRad;
      }

      // slugs ride rigidly between roller m and roller m + 1, through the stubs
      for (let m = 0; m < 3; m++) {
        const a0 = theta + m * 120;          // trailing roller angle (deg)
        for (let j = 0; j < 8; j++) {
          const phi = a0 + (j / 7) * 120;    // sector spans 120 degrees
          const sp = slugs[m][j];
          const ang = phi * D2R;
          if (phi >= ENTRY && phi <= EXIT) {
            sp.position.set(0, Math.sin(ang) * R_TUBE, Math.cos(ang) * R_TUBE);
            sp.visible = true;
          } else if (phi > EXIT && phi <= EXIT + 120) {
            // inside the outlet stub, heading for the nozzle
            const t = clampFrac((phi - EXIT) / 120);
            STUB_A.copy(pt(EXIT)); STUB_B.copy(NOZZLE_END);
            sp.position.set(0, STUB_A.y + (STUB_B.y - STUB_A.y) * t, STUB_A.z + (STUB_B.z - STUB_A.z) * t);
            sp.visible = true;
          } else if (phi < ENTRY && phi >= ENTRY - 120) {
            // inside the inlet stub, freshly drawn from the reservoir
            const t = clampFrac((ENTRY - phi) / 120);
            STUB_A.copy(TANK_NECK); STUB_B.copy(pt(ENTRY));
            sp.position.set(0, STUB_A.y + (STUB_B.y - STUB_A.y) * t, STUB_A.z + (STUB_B.z - STUB_A.z) * t);
            sp.visible = true;
          } else {
            sp.visible = false;
          }
        }
      }

      // streams: inlet draws continuously, spray only while a slug crosses
      if (dTheta > 0 && dTheta < 360) inletStream.advance(dTheta / 360);
      const p = mod(theta - PULSE_A, 120) / 120;
      const crossing = theta >= PULSE_A && dTheta > 0 && dTheta < 360;
      if (crossing && p < 0.9) sprayStream.advance(dTheta / 120);
      sprayStream.mat.opacity = crossing && p < 0.9 ? 0.9 : 0;
      const bell = smooth(114, 120, f) * (1 - smooth(124, 138, f));
      hit.scale.setScalar(0.001 + 0.26 * bell);

      // delivered volume: forward-only accumulation (scrubbing back does not refund)
      if (dTheta > 0 && dTheta < 360) {
        const gained = mlOf(theta) - mlOf(prev);
        if (gained > 0) state.mech.ml += gained;
      }

      live.leadY = Math.sin((theta + 240) * D2R) * R_TUBE;
      live.leadZ = Math.cos((theta + 240) * D2R) * R_TUBE;
    }

    return {
      root,
      pose,
      setLayer(key, on) {
        if (key === 'head') headG.visible = on;
        if (key === 'flow') flowG.visible = on;
      },
      callouts: [
        { n: 1, name: '12 V motor + gearbox', at: (v) => v.set(-1.35, 0.2, 0.4) },
        { n: 2, name: 'Rotor disc', at: (v) => v.set(-0.4, 0.55, 0.25) },
        { n: 3, name: 'Roller (rides the tube)', at: (v) => v.set(0, live.leadY, live.leadZ) },
        { n: 4, name: 'Silicone tube, ID 6 mm', at: (v) => v.set(0, 1.24, 0.2) },
        { n: 5, name: 'Pump head (ghosted)', at: (v) => v.set(0.28, -0.9, -1.2) },
        { n: 6, name: 'Inlet from reservoir', at: (v) => v.set(0, -0.85, 1.9) },
        { n: 7, name: 'Reservoir: dye + water', at: (v) => v.set(0, -0.6, 3.45) },
        { n: 8, name: 'Outlet to nozzle', at: (v) => v.set(0, 0.1, -2.5) },
        { n: 9, name: 'Metered spray pulse', at: (v) => v.set(0, 0.1, -3.3) },
      ],
      readouts: [
        { label: 'Volume this run', value: () => ({ text: `${state.mech.ml.toFixed(1)} ml`, cls: 'on' }) },
        { label: 'Per roller pass', value: () => `${PASS_ML.toFixed(1)} ml` },
        { label: 'Spray pulse (2 passes)', value: () => `${(PASS_ML * 2).toFixed(1)} ml` },
        { label: 'Tube state', value: ({ s }) => {
            const f = fOf(s.theta);
            return f >= 140 && f < 220 ? { text: 'delivering', cls: 'hot' } : 'sealed / filling';
          } },
        { label: 'Backflow', value: () => ({ text: 'impossible', cls: 'on' }) },
      ],
    };
  },
};

function clampFrac(t) { return Math.min(1, Math.max(0, t)); }
