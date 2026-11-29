/* ============================================================
   CROPGUARD_AI — 3D workshop-accurate robot v5 (three.js)
   satin-painted panels · bolted MS sheets · visible power/jumper looms
   profiled lathe solids · swept-tube hoses/cables · lattice truss mast
   4 swap-in tool modules · scripted drive demo: cruise → operate → gate log
   ============================================================ */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('robotCanvas');
const chip = document.getElementById('chip3d');
const chipName = document.getElementById('chip3dName');
const chipDesc = document.getElementById('chip3dDesc');
const statusEl = document.getElementById('stageStatus');

if (stage && canvas) {
  try { init(); } catch (err) { fail(err); }
}

function fail(err) {
  console.warn('[cropguard3d]', err);
  const hud = stage.querySelector('.stage-hud');
  if (hud) hud.innerHTML = '<span style="color:var(--dim)">3D preview unavailable on this device</span>';
}

function init() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = window.matchMedia('(pointer: coarse)').matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  /* v4 fidelity: filmic tone mapping + real shadow mapping */
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0d110e, 320, 640);

  /* v4 fidelity: studio environment — paint and metals get real reflections */
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(32, 1, 1, 1200);
  camera.position.set(158, 108, 178);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 16, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0.85;
  controls.minPolarAngle = 0.35;
  controls.maxPolarAngle = 1.42;
  if (coarse) controls.enableRotate = false;

  /* ---------- ground ---------- */
  const grid = new THREE.GridHelper(340, 34, 0x2a382d, 0x1a241d);
  grid.material.transparent = true;
  grid.material.opacity = 0.75;
  scene.add(grid);

  /* soft blob contact shadow — audit fix: scene had zero grounding */
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(30, 28),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1.18, 0.78, 1);
  shadow.position.y = 0.06;
  scene.add(shadow);

  /* v4 fidelity: real shadow catcher under the grid — meshes now cast true shadows */
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 340),
    new THREE.ShadowMaterial({ opacity: 0.4 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.04;
  ground.receiveShadow = true;
  scene.add(ground);

  /* v4 fidelity: key light casts real shadows; rim + fill separate silhouettes */
  scene.add(new THREE.HemisphereLight(0x5a7a66, 0x141a16, 0.5));
  const keyLight = new THREE.DirectionalLight(0xfff2dd, 1.9);
  keyLight.position.set(90, 150, 70);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  keyLight.shadow.camera.left = -140;
  keyLight.shadow.camera.right = 140;
  keyLight.shadow.camera.top = 90;
  keyLight.shadow.camera.bottom = -90;
  keyLight.shadow.camera.near = 20;
  keyLight.shadow.camera.far = 500;
  keyLight.shadow.bias = -0.0002;
  keyLight.shadow.normalBias = 0.04;
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x6f9d84, 0.75);
  rimLight.position.set(-100, 60, -90);
  scene.add(rimLight);
  const fillLight = new THREE.DirectionalLight(0x8fb89f, 0.35);
  fillLight.position.set(40, 40, -120);
  scene.add(fillLight);

  /* ---------- groups ---------- */
  const LEAF = 0x7fe08a;
  const AMBER = 0xf0b24a;
  /* v4 fidelity palette — industrial orange shell over graphite steel */
  const ORANGE = 0xd96a1e;
  const SEAM = 0x11161a;          // panel-gap edge lines (replaces the green sketch ink)
  const FACE_STEEL = 0x3d4448;    // default machined-steel face
  const FACE_MAP = {              // legacy dark-green fills remapped into the product palette
    0x0d1410: 0x22282c, 0x111a13: 0x1b2024, 0x111b13: 0x272d31, 0x101812: 0x23282c,
    0x12190f: 0x23282c, 0x131d14: 0x20262a, 0x11160f: 0x20262a, 0x1a231c: 0x1b2024,
    0x18220f: 0x262b2f, 0x0f1c14: 0x0f3226, 0x202a22: 0x9aa3aa
  };
  const robot = new THREE.Group();     // moves during drive demo
  const field = new THREE.Group();     // static world
  scene.add(robot);
  scene.add(field);

  const records = [];
  const faceMeshes = [];
  const modules = {};                  // tool -> module group
  const moduleMats = {};               // tool -> [materials]
  const moduleRecs = {};               // tool -> record
  let activeTool = 'gripper';
  const wheelRecs = [];

  function part(name, desc, geoms, pos, exp, opts) {
    opts = opts || {};
    const g = new THREE.Group();
    const mats = [];
    geoms.forEach(function (item) {
      const geo = item.geo;
      const lineMat = new THREE.LineBasicMaterial({
        color: item.color || SEAM, transparent: true, opacity: item.lo !== undefined ? item.lo : 0.5
      });
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, item.merge || 12), lineMat);
      g.add(edges);
      mats.push(lineMat);
      if (!opts.edgesOnly) {
        /* v4 fidelity: solid PBR paint/steel replaces the translucent sketch fill;
           legacy dark-green hexes remap into the product palette, fo keeps layering
           as a brightness tint. Modules stay transparent so dock fades still work. */
        const rawFace = item.face === undefined ? FACE_STEEL
          : (FACE_MAP[item.face] !== undefined ? FACE_MAP[item.face] : item.face);
        const tint = item.fo !== undefined ? (0.62 + 0.42 * item.fo) : 1.04;
        const faceMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(rawFace).multiplyScalar(tint),
          roughness: item.rough !== undefined ? item.rough : 0.52,
          metalness: item.metal !== undefined ? item.metal : 0.35,
          envMapIntensity: 0.5,
          transparent: !!opts.module, opacity: item.op !== undefined ? item.op : 1,
          polygonOffset: true, polygonOffsetFactor: 1.2, polygonOffsetUnits: 1.2,
          depthWrite: true
        });
        const mesh = new THREE.Mesh(geo, faceMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
        mats.push(faceMat);
      }
      if (item.off) {
        const n = g.children.length;
        const cnt = opts.edgesOnly ? 1 : 2;   // offset BOTH edges and face fill
        for (let k = n - cnt; k < n; k++) {
          g.children[k].position.set(item.off[0], item.off[1], item.off[2]);
        }
      }
    });
    g.position.set(pos[0], pos[1], pos[2]);
    (opts.field ? field : robot).add(g);
    if (opts.module) {
      modules[opts.module] = g;
      moduleMats[opts.module] = mats;
      mats.forEach(function (m) { m._base = m.opacity; });
    }
    const rec = {
      name: name, desc: desc, group: g,
      base: new THREE.Vector3(pos[0], pos[1], pos[2]),
      exp: new THREE.Vector3(exp[0], exp[1], exp[2]),
      tool: opts.module || null
    };
    if (opts.module) moduleRecs[opts.module] = rec;
    g.traverse(function (o) {
      if (o.isMesh) {
        o.userData.rec = opts.noRec ? null : rec;
        o.userData.tool = opts.module || null;
        if (!opts.noRec) faceMeshes.push(o);
      }
    });
    if (!opts.noRec) records.push(rec);
    return rec;
  }

  /* ---------- geometry helpers ---------- */
  const BOX = function (w, h, d) { return new THREE.BoxGeometry(w, h, d); };
  const CYL_Z = function (r, h, s) { const g = new THREE.CylinderGeometry(r, r, h, s || 22); g.rotateX(Math.PI / 2); return g; };
  const CYL_X = function (r, h, s) { const g = new THREE.CylinderGeometry(r, r, h, s || 18); g.rotateZ(Math.PI / 2); return g; };
  const CYL_Y = function (rT, rB, h, s) { return new THREE.CylinderGeometry(rT, rB, h, s || 14); };
  // revolution solid from a [[radius, y], …] profile — tyres, funnels, lens barrels
  const LATHE_Y = function (pts, seg) {
    return new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), seg || 18);
  };
  // swept tube through [[x,y,z], …] waypoints — cables, hoses, conduit runs
  const TUBE = function (pts, r, tub, rad) {
    const c = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
    return new THREE.TubeGeometry(c, tub || 20, r, rad || 6, false);
  };
  const BLOB = function (r, d) { return new THREE.IcosahedronGeometry(r, d || 0); };

  /* ================= ROBOT ================= */

  // chassis: frame + deck + cross rails + end gussets + skirt vents + datum pins
  part('Chassis frame', 'Welded MS/aluminium frame — carries every module through keyed datum pins.',
    [{ geo: BOX(56, 12, 34), face: ORANGE, rough: 0.62, metal: 0.2 }, { geo: BOX(58, 2, 36), off: [0, 7, 0], face: 0x0d1410, fo: 0.9 },
     { geo: BOX(52, 1.5, 2), off: [0, -6.5, 10], face: 0x0d1410, fo: 0.9 },
     { geo: BOX(52, 1.5, 2), off: [0, -6.5, -10], face: 0x0d1410, fo: 0.9 },
     { geo: BOX(2, 1.5, 30).rotateZ(0.61).translate(20, -3, 0), lo: 0.8 },
     { geo: BOX(2, 1.5, 30).rotateZ(-0.61).translate(-20, -3, 0), lo: 0.8 },
     { geo: BOX(54, 3, 1.2), off: [0, 2.2, 17.6], face: 0x111a13, fo: 0.9 },
     { geo: BOX(54, 3, 1.2), off: [0, 2.2, -17.6], face: 0x111a13, fo: 0.9 },
     { geo: BOX(6, 1, 0.6), off: [12, 2.2, 18.3], lo: 0.7, edgesOnly: true },
     { geo: BOX(6, 1, 0.6), off: [2, 2.2, 18.3], lo: 0.7, edgesOnly: true },
     { geo: BOX(6, 1, 0.6), off: [-8, 2.2, 18.3], lo: 0.7, edgesOnly: true },
     { geo: BOX(6, 1, 0.6), off: [12, 2.2, -18.3], lo: 0.7, edgesOnly: true },
     { geo: BOX(6, 1, 0.6), off: [2, 2.2, -18.3], lo: 0.7, edgesOnly: true },
     { geo: BOX(6, 1, 0.6), off: [-8, 2.2, -18.3], lo: 0.7, edgesOnly: true },
     { geo: CYL_Y(0.9, 0.9, 2.4, 8), off: [24, 8.6, 13], edgesOnly: true },
     { geo: CYL_Y(0.9, 0.9, 2.4, 8), off: [24, 8.6, -13], edgesOnly: true },
     { geo: CYL_Y(0.9, 0.9, 2.4, 8), off: [-24, 8.6, 13], edgesOnly: true },
     { geo: CYL_Y(0.9, 0.9, 2.4, 8), off: [-24, 8.6, -13], edgesOnly: true },
     { geo: BOX(1.6, 10, 1.6), off: [27.2, 0, 16.2], fo: 0.9 },
     { geo: BOX(1.6, 10, 1.6), off: [-27.2, 0, 16.2], fo: 0.9 },
     { geo: BOX(1.6, 10, 1.6), off: [27.2, 0, -16.2], fo: 0.9 },
     { geo: BOX(1.6, 10, 1.6), off: [-27.2, 0, -16.2], fo: 0.9 },
     { geo: CYL_Y(0.8, 0.8, 0.8, 6), off: [26, 8.5, 16], fo: 0.95, face: 0xb8bfc4, rough: 0.35, metal: 0.8, lo: 1 },
     { geo: CYL_Y(0.8, 0.8, 0.8, 6), off: [-26, 8.5, 16], fo: 0.95, face: 0xb8bfc4, rough: 0.35, metal: 0.8, lo: 1 },
     { geo: CYL_Y(0.8, 0.8, 0.8, 6), off: [26, 8.5, -16], fo: 0.95, face: 0xb8bfc4, rough: 0.35, metal: 0.8, lo: 1 },
     { geo: CYL_Y(0.8, 0.8, 0.8, 6), off: [-26, 8.5, -16], fo: 0.95, face: 0xb8bfc4, rough: 0.35, metal: 0.8, lo: 1 },
     { geo: CYL_Y(0.8, 0.8, 0.8, 6), off: [0, 8.5, 16], fo: 0.95, face: 0xb8bfc4, rough: 0.35, metal: 0.8, lo: 1 },
     { geo: CYL_Y(0.8, 0.8, 0.8, 6), off: [0, 8.5, -16], fo: 0.95, face: 0xb8bfc4, rough: 0.35, metal: 0.8, lo: 1 }],
    [0, 18, 0], [0, 0, 0]);

  // 4 drive wheels: profiled lathe tyre + spoked rim + bolt circle + encoder disc; gearbox pod + cable
  const wheelDesc = '37GB 200 RPM geared motor, 10 kg·cm class — IR encoder disc feeds relative odometry.';
  const TYRE = LATHE_Y([[4.4, -3.4], [9.6, -3.4], [11, -2.2], [11.4, 0], [11, 2.2], [9.6, 3.4], [4.4, 3.4]], 22).rotateX(Math.PI / 2);
  const SPOKE = function (a) { return BOX(1.3, 6.2, 1.0).translate(0, 5.7, 0).rotateZ(a); };
  [[20, 21], [20, -21], [-20, 21], [-20, -21]].forEach(function (p) {
    const dirX = p[0] > 0 ? 1 : -1, dirZ = p[1] > 0 ? 1 : -1;
    wheelRecs.push(part('Drive wheel + encoder', wheelDesc,
      [{ geo: TYRE, merge: 25, face: 0x17191c, rough: 0.92, metal: 0.08 },
       { geo: CYL_Z(4.4, 6.6, 18) },
       { geo: CYL_Z(1.5, 0.7, 10), off: [0, 0, 3.3], fo: 0.9, face: ORANGE, rough: 0.62 },
       { geo: CYL_Z(2.2, 9, 12), edgesOnly: true, merge: 30 },
       { geo: CYL_Z(0.7, 0.7, 6).translate(0, 0, 3.1), off: [2.9, 0, 0], edgesOnly: true },
       { geo: CYL_Z(0.7, 0.7, 6).translate(0, 0, 3.1), off: [0, 2.9, 0], edgesOnly: true },
       { geo: CYL_Z(0.7, 0.7, 6).translate(0, 0, 3.1), off: [-2.9, 0, 0], edgesOnly: true },
       { geo: CYL_Z(0.7, 0.7, 6).translate(0, 0, 3.1), off: [0, -2.9, 0], edgesOnly: true },
       { geo: SPOKE(0), lo: 0.9 },
       { geo: SPOKE(1.257), lo: 0.9 },
       { geo: SPOKE(2.513), lo: 0.9 },
       { geo: SPOKE(3.770), lo: 0.9 },
       { geo: SPOKE(5.027), lo: 0.9 },
       { geo: CYL_Z(5.4, 0.8, 20), off: [0, 0, -dirZ * 4.6], color: AMBER, lo: 1, fo: 0.9, face: 0x1a1408, merge: 22 }],
      [p[0], 11, p[1]], [dirX * 8, 0, dirZ * 20]));
    part('Gearbox pod', '37GB gearbox inline with the wheel — 200 RPM at 12 V under load.',
      [{ geo: BOX(8, 9, 5) },
       { geo: CYL_Z(2.4, 6.2, 14), off: [0, 0, dirZ * 3.0], fo: 0.9 },
       { geo: TUBE([[0, 4.8, -1.6], [1.2, 5.8, -2.6], [2.4, 5.2, -3.6], [2.8, 4.0, -4.0]], 0.4, 10, 5), lo: 0.85, color: 0xa83426, face: 0x51201a }],
      [p[0], 11, p[1] - dirZ * 6.8], [dirX * 8, 0, dirZ * 12], { noRec: true });
  });

  // casters front / rear — mounting plate + fork arms + wheel
  part('Casters', '50 mm heavy-duty casters — front/rear support on the prepared demo path.',
    [{ geo: BOX(6, 1.2, 6), off: [0, 7, 0] },
     { geo: BOX(1.1, 3.2, 4.4), off: [2.0, 5.0, 0], fo: 0.9 },
     { geo: BOX(1.1, 3.2, 4.4), off: [-2.0, 5.0, 0], fo: 0.9 },
     { geo: CYL_X(2.5, 2.0, 14), off: [0, 3.6, 0], fo: 0.9 }],
    [26, 3.5, 0], [14, 0, 0]);
  part('Casters', '50 mm heavy-duty casters — front/rear support on the prepared demo path.',
    [{ geo: BOX(6, 1.2, 6), off: [0, 7, 0] },
     { geo: BOX(1.1, 3.2, 4.4), off: [2.0, 5.0, 0], fo: 0.9 },
     { geo: BOX(1.1, 3.2, 4.4), off: [-2.0, 5.0, 0], fo: 0.9 },
     { geo: CYL_X(2.5, 2.0, 14), off: [0, 3.6, 0], fo: 0.9 }],
    [-26, 3.5, 0], [-14, 0, 0]);

  // SLA battery under deck — terminals + carry bar + label plate
  part('12 V 7 Ah SLA battery', '45-minute demo session = 19% of capacity — sized by calculation, not guesswork.',
    [{ geo: BOX(16, 10, 18), face: 0x191d21, rough: 0.58, metal: 0.3 },
     { geo: CYL_Y(1, 1, 1.6, 10), off: [-5.5, 5.8, 3], fo: 0.9, color: AMBER, lo: 1 },
     { geo: CYL_Y(1, 1, 1.6, 10), off: [-5.5, 5.8, -3], fo: 0.9, color: AMBER, lo: 1 },
     { geo: BOX(10, 1, 2.6), off: [0, 5.8, 0], edgesOnly: true },
     { geo: BOX(0.4, 6.4, 12), off: [8.1, 0, 0], face: 0xc2a63e, fo: 0.9, lo: 0.8 }],
    [-8, 7, 0], [0, -10, 0]);

  // v5: main power loom — SLA → driver rail, red/black pair clipped along the deck edge
  part('Power loom', '',
    [{ geo: TUBE([[-8, 12.6, 6], [-5, 18, 8.4], [-1, 24.4, 8.8], [2, 26.2, 8.6]], 0.4, 14, 6), lo: 0.9, color: 0xa83426, face: 0x51201a },
     { geo: TUBE([[-8, 12.6, 4.4], [-5.4, 17.6, 6.8], [-1.4, 24, 7.2], [1.6, 25.8, 7.0]], 0.4, 14, 6), lo: 0.9, color: 0x141414, face: 0x0a0a0a }],
    [0, 0, 0], [0, 0, 0], { noRec: true });

  // ESP32 DevKit V1 on deck — shield can + USB port + pin header row
  part('ESP32 DevKit V1', 'Dual-core 240 MHz — owns motion, safety timing and the e-stop interrupt. AI never touches safety.',
    [{ geo: BOX(10, 1.4, 6.5), face: 0x0f1c14 },
     { geo: BOX(9, 1.6, 0.8), off: [0, 0.4, 2.9], fo: 0.9 },
     { geo: BOX(9, 1.6, 0.8), off: [0, 0.4, -2.9], fo: 0.9 },
     { geo: BOX(4.6, 1.3, 3.6), off: [-1.4, 1.35, 0], face: 0x202a22, fo: 0.95 },
     { geo: BOX(1.6, 1.2, 2), off: [5.6, 0, 0], fo: 0.9 },
     { geo: BOX(1.4, 0.7, 1.6), off: [-4.4, 0.9, 0], color: AMBER, lo: 1 },
     { geo: BOX(0.9, 1.4, 6.4), off: [3.9, 1.1, 0], edgesOnly: true }],
    [8, 26.4, -6], [0, 16, 0]);

  // v5: jumper leads from the ESP32 rail across the deck — visible wiring is part of the real build
  part('ESP32 leads', '',
    [{ geo: TUBE([[8, 27.2, -3.2], [10.2, 26.8, -3.0], [12.4, 26.4, -1.6], [13.2, 26.2, 0.4]], 0.24, 10, 5), lo: 0.9, color: 0xa83426, face: 0x51201a },
     { geo: TUBE([[8, 27.2, -8.8], [10.2, 26.8, -9.0], [12.4, 26.4, -10.4], [13.2, 26.2, -12.2]], 0.24, 10, 5), lo: 0.9, color: 0x141414, face: 0x0a0a0a }],
    [0, 0, 0], [0, 0, 0], { noRec: true });

  // BTS7960 drivers with heat sinks
  part('BTS7960 43 A drivers', 'IBT-2 H-bridges — one per motor side, enable lines wired to the e-stop loop.',
    [{ geo: BOX(8, 1.2, 6) },
     { geo: BOX(7.4, 1.1, 0.5), off: [0, 1.0, 1.3], fo: 0.9 },
     { geo: BOX(7.4, 1.1, 0.5), off: [0, 1.0, 0], fo: 0.9 },
     { geo: BOX(7.4, 1.1, 0.5), off: [0, 1.0, -1.3], fo: 0.9 },
     { geo: BOX(1.6, 1.4, 2.2), off: [3.4, 1.3, 0], fo: 0.9 },
     { geo: BOX(1.6, 1.4, 2.2), off: [-3.4, 1.3, 0], fo: 0.9 }],
    [0, 26.2, 9], [0, 20, 14]);
  part('BTS7960 43 A drivers', 'IBT-2 H-bridges — one per motor side, enable lines wired to the e-stop loop.',
    [{ geo: BOX(8, 1.2, 6) },
     { geo: BOX(7.4, 1.1, 0.5), off: [0, 1.0, 1.3], fo: 0.9 },
     { geo: BOX(7.4, 1.1, 0.5), off: [0, 1.0, 0], fo: 0.9 },
     { geo: BOX(7.4, 1.1, 0.5), off: [0, 1.0, -1.3], fo: 0.9 },
     { geo: BOX(1.6, 1.4, 2.2), off: [3.4, 1.3, 0], fo: 0.9 },
     { geo: BOX(1.6, 1.4, 2.2), off: [-3.4, 1.3, 0], fo: 0.9 }],
    [0, 26.2, -9], [0, 20, -14]);

  // power regulation: buck, UBEC, fuse block
  part('Power regulation', 'LM2596 → 5 V logic rail · 5 A UBEC servo rail · 20 A main fuse with 10/5/5/2 A branches.',
    [{ geo: BOX(5, 1.2, 4), off: [0, 0, 4] },
     { geo: BOX(5, 1.2, 3.4), off: [0, 0, -2.5], fo: 0.9 },
     { geo: BOX(4, 1.5, 7), off: [-6.5, 0, 0] },
     { geo: BOX(0.9, 0.9, 0.9), off: [-6.5, 1.2, 2.2], color: AMBER, lo: 1 },
     { geo: BOX(0.9, 0.9, 0.9), off: [-6.5, 1.2, 0.7], color: AMBER, lo: 1 },
     { geo: BOX(0.9, 0.9, 0.9), off: [-6.5, 1.2, -0.8], color: AMBER, lo: 1 },
     { geo: BOX(0.9, 0.9, 0.9), off: [-6.5, 1.2, -2.3], color: AMBER, lo: 1 },
     { geo: TUBE([[6.5, 0.8, 2], [8.2, 1.8, 2.2], [9.4, 1.2, 2.4]], 0.35, 8, 5), lo: 0.7 }],
    [12, 26.3, 2], [0, 22, 0]);

  // e-stop on rear corner — mushroom + guard ring + back box
  part('E-stop · logic-rated', '16 mm mushroom — switches driver ENABLE lines and raises an ESP32 interrupt. Never breaks motor current.',
    [{ geo: CYL_Z(1.2, 3) },
     { geo: new THREE.TorusGeometry(2.5, 0.35, 6, 20).rotateY(Math.PI / 2), off: [1.2, 0, 0], color: AMBER, lo: 1, edgesOnly: true },
     { geo: new THREE.SphereGeometry(2.3, 14, 10), color: AMBER, lo: 1, fo: 0.9, face: 0x1a1408 },
     { geo: BOX(3.4, 1, 3.4), off: [0, -2.2, 0], fo: 0.9 },
     { geo: BOX(3.8, 2.4, 3.8), off: [0, -3.4, 0], fo: 0.9 }],
    [-22, 28.5, 12], [0, 10, 10]);

  // vision mast: lattice truss + camera head + lens stack + scan frustum
  part('Vision mast', 'Camera mast — carries the active module calibration: camera offset + working height.',
    [{ geo: BOX(0.9, 24, 0.9), off: [1.9, 0, 1.9], lo: 0.9 },
     { geo: BOX(0.9, 24, 0.9), off: [1.9, 0, -1.9], lo: 0.9 },
     { geo: BOX(0.9, 24, 0.9), off: [-1.9, 0, 1.9], lo: 0.9 },
     { geo: BOX(0.9, 24, 0.9), off: [-1.9, 0, -1.9], lo: 0.9 },
     { geo: BOX(3.8, 0.7, 0.7), off: [0, -8, 1.9], lo: 0.85 },
     { geo: BOX(3.8, 0.7, 0.7), off: [0, 0, 1.9], lo: 0.85 },
     { geo: BOX(3.8, 0.7, 0.7), off: [0, 8, 1.9], lo: 0.85 },
     { geo: BOX(3.8, 0.7, 0.7), off: [0, -8, -1.9], lo: 0.85 },
     { geo: BOX(3.8, 0.7, 0.7), off: [0, 0, -1.9], lo: 0.85 },
     { geo: BOX(3.8, 0.7, 0.7), off: [0, 8, -1.9], lo: 0.85 },
     { geo: BOX(0.7, 0.7, 3.8), off: [1.9, -8, 0], lo: 0.85 },
     { geo: BOX(0.7, 0.7, 3.8), off: [1.9, 0, 0], lo: 0.85 },
     { geo: BOX(0.7, 0.7, 3.8), off: [1.9, 8, 0], lo: 0.85 },
     { geo: BOX(0.7, 0.7, 3.8), off: [-1.9, -8, 0], lo: 0.85 },
     { geo: BOX(0.7, 0.7, 3.8), off: [-1.9, 0, 0], lo: 0.85 },
     { geo: BOX(0.7, 0.7, 3.8), off: [-1.9, 8, 0], lo: 0.85 },
     { geo: BOX(0.5, 7.4, 0.5).rotateZ(0.72).translate(0, 4, 1.9), lo: 0.8 },
     { geo: BOX(0.5, 7.4, 0.5).rotateZ(-0.72).translate(0, -4, 1.9), lo: 0.8 },
     { geo: BOX(0.5, 7.4, 0.5).rotateZ(-0.72).translate(0, 4, -1.9), lo: 0.8 },
     { geo: BOX(0.5, 7.4, 0.5).rotateZ(0.72).translate(0, -4, -1.9), lo: 0.8 },
     { geo: BOX(7, 1.2, 7), off: [0, 12.4, 0], fo: 0.9 },
     { geo: BOX(7, 1.2, 7), off: [0, -12.4, 0], fo: 0.9 }],
    [16, 36, 0], [0, 14, 0]);
  part('Camera head', 'AI perception input — detection runs on the laptop; ESP32 only receives target commands.',
    [{ geo: BOX(16, 10, 11), face: ORANGE, rough: 0.62, metal: 0.2 },
     { geo: CYL_X(3, 4, 16), off: [8.5, 0, 0], fo: 0.9 },
     { geo: CYL_X(2.2, 1.4, 14), off: [10.6, 0, 0], edgesOnly: true, merge: 30 },
     { geo: CYL_X(1.1, 0.7, 10), off: [11.4, 0, 0], face: 0x050a06, fo: 0.95, lo: 1, rough: 0.12, metal: 0.7 },
     { geo: new THREE.TorusGeometry(3.4, 0.6, 8, 24).rotateY(Math.PI / 2), off: [8.5, 0, 0], color: AMBER, lo: 1 },
     { geo: BOX(2.2, 2.6, 7.4), off: [-9.1, 0, 0], fo: 0.9 },
     { geo: BOX(6, 0.8, 8), off: [4, 5.7, 0], face: 0x131d14, fo: 0.9, lo: 0.85 },
     { geo: TUBE([[-9.1, -1.5, 0], [-10.3, -3.6, 0.4], [-9.9, -5.9, 1.0], [-8.4, -6.6, 1.2]], 0.45, 12, 6), lo: 0.85, color: 0x9aa0a4, face: 0x3a3f43 }],
    [16, 52, 0], [0, 22, 0]);

  // AI scan frustum — apex at the camera lens, widening toward the demo strip
  (function () {
    const geo = new THREE.ConeGeometry(9, 30, 4, 1, true);
    geo.rotateZ(Math.PI / 2);        // apex → -X, base widens +X
    geo.translate(15, 0, 0);         // apex at origin
    geo.rotateZ(-0.30);              // pitch base down
    geo.rotateY(-0.44);              // yaw toward the demo strip (z +14)
    geo.translate(24, 52, 0);        // apex at the camera head front
    const e = new THREE.EdgesGeometry(geo, 1);
    frustumGeo = e;
  })();
  var frustum = new THREE.LineSegments(
    frustumGeo,
    new THREE.LineBasicMaterial({ color: AMBER, transparent: true, opacity: 0.32 })
  );
  frustum.visible = false;
  robot.add(frustum);

  // Wi-Fi antenna
  part('Wi-Fi antenna', '2.4 GHz link to the laptop AI assist layer — commands in, telemetry out.',
    [{ geo: new THREE.CylinderGeometry(0.55, 0.55, 16, 10), off: [0, 8, 0], lo: 0.85 },
     { geo: new THREE.SphereGeometry(1.9, 14, 12), off: [0, 17, 0] },
     { geo: BOX(3, 1.4, 3), off: [0, -0.7, 0], fo: 0.9 },
     { geo: new THREE.SphereGeometry(0.55, 8, 6), off: [0, 19.2, 0], color: AMBER, lo: 1, fo: 0.9, face: 0x1a1408 }],
    [-24, 34, -12], [-8, 24, -26]);

  /* ================= TOOL MODULES (docked) ================= */

  part('Transplanter gripper', '2× MG996R finger servos + servo winch over a pulley — lifts uniform plugs from the 105-cell tray.',
    [{ geo: BOX(9, 1.6, 9), face: ORANGE, rough: 0.62, metal: 0.2 },
     { geo: BOX(1.0, 9.4, 1.4), off: [-3.3, -5.6, 0], lo: 0.9 },
     { geo: BOX(1.0, 9.4, 1.4), off: [3.3, -5.6, 0], lo: 0.9 },
     { geo: BOX(7.6, 3.2, 6.4), off: [0, -6.6, 0], fo: 0.92 },
     { geo: BOX(4.6, 5.2, 4.6), off: [0, -1.6, 0], fo: 0.92 },
     { geo: CYL_X(1.7, 5.6, 12), off: [0, -9.8, 0], fo: 0.9 },
     { geo: BOX(1.5, 4.6, 1.5).rotateX(0.44).translate(0, -2.1, 2.7), off: [0, -11.2, 0], lo: 0.95 },
     { geo: BOX(1.5, 4.6, 1.5).rotateX(-0.44).translate(0, -2.1, -2.7), off: [0, -11.2, 0], lo: 0.95 },
     { geo: BOX(2.6, 3.6, 1.1), off: [0, -14.8, 3.3], fo: 0.95, face: 0x1a1d20, rough: 0.72, metal: 0.05 },
     { geo: BOX(2.6, 3.6, 1.1), off: [0, -14.8, -3.3], fo: 0.95, face: 0x1a1d20, rough: 0.72, metal: 0.05 },
     { geo: CYL_X(0.5, 2.6, 8), off: [0, -14.8, 2.5], edgesOnly: true },
     { geo: CYL_X(0.5, 2.6, 8), off: [0, -14.8, -2.5], edgesOnly: true },
     { geo: CYL_Z(0.4, 6.4), off: [0, -5.2, 0], lo: 0.8 }],
    [-15, 24, 0], [-44, -12, 0], { module: 'gripper' });

  var frustumGeo;
  const plug = new THREE.Mesh(
    new THREE.ConeGeometry(1.5, 3.4, 7),
    new THREE.MeshBasicMaterial({ color: 0x0a120c, transparent: true, opacity: 0.85 })
  );
  plug.position.set(-15, 10.5, 0);
  plug.visible = false;
  robot.add(plug);
  const plugEdge = new THREE.LineSegments(
    new THREE.EdgesGeometry(plug.geometry, 12),
    new THREE.LineBasicMaterial({ color: LEAF, transparent: true, opacity: 0.95 })
  );
  plugEdge.position.copy(plug.position);
  plugEdge.visible = false;
  robot.add(plugEdge);

  part('Spot sprayer', '12 V peristaltic pump, metered pulses — water + food dye at demos, never agrochemicals.',
    [{ geo: BOX(12, 8, 10), off: [2, 7, 0], face: 0xb9c8cc, rough: 0.42, metal: 0.05, op: 0.82 },
     { geo: BOX(12.6, 1, 10.6), off: [2, 3.4, 0], face: 0x12190f, fo: 0.9, lo: 0.8 },
     { geo: BOX(12.6, 1, 10.6), off: [2, 10.4, 0], face: 0x12190f, fo: 0.9, lo: 0.8 },
     { geo: CYL_Y(1.4, 1.4, 1.8, 10), off: [2, 11.8, 0], fo: 0.9, face: ORANGE, rough: 0.62 },
     { geo: CYL_X(2.2, 5, 14), off: [6, 3.2, 3], fo: 0.9 },
     { geo: BOX(3.4, 3.4, 3.4), off: [6.6, 3.2, -1.2], fo: 0.9 },
     { geo: TUBE([[6, 5.2, 3], [7.5, 6.5, 2], [8, 8.5, 1], [6.5, 9.6, -1], [3.5, 9.8, -2.5], [2, 8.6, -3.4], [2, 6.2, -3.6], [2, 3.4, -3.6], [2, 1.2, -2.2], [2, -0.6, 1.5], [2, -1.6, 5.0], [2, -1.6, 7.5]], 0.45, 24, 6), lo: 0.8 },
     { geo: BOX(1, 1, 9), off: [2, -1.6, 7.5], fo: 0.9 },
     { geo: new THREE.ConeGeometry(0.9, 2, 8).rotateX(Math.PI), off: [2, -3.2, 10], fo: 0.9 },
     { geo: new THREE.ConeGeometry(0.9, 2, 8).rotateX(Math.PI), off: [2, -3.2, 6], fo: 0.9 }],
    [-15, 24, 0], [10, 12, 30], { module: 'sprayer' });

  part('Mechanical weeder', 'Adjustable sweep blade with hard depth stop — skips inside crop-safe zones, sized wider than odometry error.',
    [{ geo: BOX(2.5, 20, 2.5), off: [0, -10, 0] },
     { geo: CYL_Y(1.6, 1.6, 3.4, 12), off: [0, 2.6, 0], fo: 0.9 },
     { geo: new THREE.TorusGeometry(1.4, 0.35, 6, 14).rotateX(Math.PI / 2), off: [0, -8.6, 0], edgesOnly: true },
     { geo: BOX(3.4, 2.4, 4.4), off: [3, -19.2, 6], fo: 0.92, face: ORANGE, rough: 0.62, metal: 0.2 },
     { geo: BOX(2.2, 1.2, 14), off: [3, -20, 6], color: 0xd8e8d0, lo: 1, fo: 0.9, face: 0xb9c2c8, rough: 0.28, metal: 0.85 },
     { geo: BOX(2.4, 0.5, 14.4), off: [3, -21.1, 6], face: 0x1a231c, fo: 0.9, lo: 0.85 },
     { geo: BOX(0.8, 4, 0.8), off: [3, -18.2, 12.2], fo: 0.9 },
     { geo: BOX(0.8, 4, 0.8), off: [3, -18.2, -0.2], fo: 0.9 }],
    [-15, 24, 0], [-30, -6, 0], { module: 'weeder' });

  part('Seeder fallback', 'Pre-priced fallback if the W3 transplanter gate fails — metered hopper drops one seed per marked hole.',
    [{ geo: LATHE_Y([[1.2, 0], [3.4, 1.1], [5.4, 3.1], [6.2, 5.3], [6.2, 6.8], [5.6, 6.8]], 16).translate(0, -10.2, 0), fo: 0.92, face: ORANGE, rough: 0.36, metal: 0.2 },
     { geo: CYL_Y(6.4, 6.4, 0.8, 16), off: [0, -3.1, 0], fo: 0.9 },
     { geo: BOX(0.7, 3.6, 0.7).rotateZ(0.26).translate(2.1, -1.8, 0), lo: 0.85 },
     { geo: BOX(0.7, 3.6, 0.7).rotateZ(0.26).translate(2.1, -1.8, 0).rotateY(2.094), lo: 0.85 },
     { geo: BOX(0.7, 3.6, 0.7).rotateZ(0.26).translate(2.1, -1.8, 0).rotateY(4.189), lo: 0.85 },
     { geo: TUBE([[0, -3.4, 0], [0.3, -5.6, 0.2], [0.1, -8.2, 0.05], [0, -11.5, 0]], 0.55, 14, 6), lo: 0.85 },
     { geo: CYL_Y(1.5, 1.5, 2.6, 12), off: [0, -13.2, 0], fo: 0.9 },
     { geo: CYL_Y(0.7, 0.7, 2.6, 8), off: [0, -15.6, 0], fo: 0.9 },
     { geo: CYL_Z(1.5, 1), off: [0, -17.6, 0], color: AMBER, lo: 1, fo: 0.9, face: 0x1a1408 }],
    [-15, 24, 0], [-44, -12, 0], { module: 'seeder' });

  // quick-swap dock
  part('Quick-swap dock', 'Keyed interface: XT60 power + resistor-coded ID block tells the base which tool is docked.',
    [{ geo: BOX(18, 3, 14), face: 0x101812, fo: 0.9 },
     { geo: BOX(2.4, 2.4, 2.4), off: [0, 2.6, 0], color: AMBER, lo: 1 },
     { geo: CYL_Y(0.7, 0.7, 2, 8), off: [7.4, 2.4, 5.4], edgesOnly: true },
     { geo: CYL_Y(0.7, 0.7, 2, 8), off: [-7.4, 2.4, 5.4], edgesOnly: true },
     { geo: CYL_Y(0.7, 0.7, 2, 8), off: [7.4, 2.4, -5.4], edgesOnly: true },
     { geo: CYL_Y(0.7, 0.7, 2, 8), off: [-7.4, 2.4, -5.4], edgesOnly: true },
     { geo: BOX(2.2, 1.2, 3.4), off: [6.6, 2.1, 0], fo: 0.9 },
     { geo: BOX(2.2, 1.2, 3.4), off: [-6.6, 2.1, 0], fo: 0.9 }],
    [-15, 26, 0], [-26, 6, 0]);

  /* ================= FIELD (static) ================= */

  part('Raised bed', 'Prepared brinjal bed — the crop row CropGuard services.',
    [{ geo: BOX(92, 3, 12), face: 0x141209, fo: 0.9 },
     { geo: BOX(92, 0.5, 1.1), off: [0, 1.6, 3.4], face: 0x1b160b, fo: 0.9, lo: 0.7 },
     { geo: BOX(92, 0.5, 1.1), off: [0, 1.6, -3.4], face: 0x1b160b, fo: 0.9, lo: 0.7 }],
    [0, 1.5, 32], [0, 0, 0], { field: true, noRec: true });
  part('Raised bed', 'Prepared brinjal bed — the crop row CropGuard services.',
    [{ geo: BOX(92, 3, 12), face: 0x141209, fo: 0.9 },
     { geo: BOX(92, 0.5, 1.1), off: [0, 1.6, 3.4], face: 0x1b160b, fo: 0.9, lo: 0.7 },
     { geo: BOX(92, 0.5, 1.1), off: [0, 1.6, -3.4], face: 0x1b160b, fo: 0.9, lo: 0.7 }],
    [0, 1.5, -32], [0, 0, 0], { field: true, noRec: true });
  part('Demo strip', 'Nursery lane for the showcase: tray in, marked holes out — the 3-minute demo script runs here.',
    [{ geo: BOX(76, 2.5, 8), face: 0x131007, fo: 0.9 }],
    [-6, 1.25, 14], [0, 0, 0], { field: true, noRec: true });

  // corner marker flags on the demo strip
  [[-43.5, 10.8, 1], [-43.5, 17.2, 1], [31.5, 10.8, -1], [31.5, 17.2, -1]].forEach(function (f) {
    part('Strip marker', '',
      [{ geo: CYL_Y(0.18, 0.18, 7, 6).translate(0, 3.5, 0), lo: 0.7 },
       { geo: new THREE.ConeGeometry(1.1, 2.2, 4).rotateZ(-f[2] * Math.PI / 2).translate(f[2] * 1.1, 5.9, 0), color: AMBER, lo: 1, fo: 0.9, face: 0x1a1408 }],
      [f[0], 2.6, f[1]], [0, 0, 0], { field: true, noRec: true });
  });

  // brinjal crop plants on beds — stem + leaf clusters, not bare cones
  const plantDesc = 'Brinjal seedling — raised-bed crop. Crop-safe zones skip rather than risk a seedling.';
  for (let i = 0; i < 7; i++) {
    const x = -24 + i * 8;
    [1, -1].forEach(function (side) {
      const s = 0.8 + ((i * 13 + (side > 0 ? 5 : 0)) % 5) / 10;
      const rec = part('Brinjal crop', plantDesc,
        [{ geo: CYL_Y(0.3, 0.42, 4.2, 6).translate(0, 2.1, 0), lo: 0.85, color: 0x8fce96, face: 0x1d3320 },
         { geo: BLOB(1.7, 0).scale(1, 0.62, 1).translate(1.15, 3.4, 0.4), fo: 0.85, face: 0x1d4d2a, lo: 0.85, color: LEAF },
         { geo: BLOB(1.5, 0).scale(1, 0.6, 1).rotateY(1.1).translate(-1.1, 2.8, 0.7), fo: 0.85, face: 0x1d4d2a, lo: 0.85, color: LEAF },
         { geo: BLOB(1.4, 0).scale(1, 0.58, 1).rotateY(2.3).translate(0.2, 2.3, -1.2), fo: 0.85, face: 0x1d4d2a, lo: 0.85, color: LEAF },
         { geo: new THREE.ConeGeometry(0.5, 1.4, 5).translate(0, 4.9, 0), fo: 0.9, lo: 0.9, color: LEAF, face: 0x275c33 }],
        [x, 3.1, side * 32], [0, 0, side * 14], { field: true });
      rec.group.scale.set(s, s, s);
    });
  }

  // weeds (removal targets) on the demo strip edge
  const weeds = [];
  const weedXZ = [[-6, 10.5], [-1, 12], [4, 10], [9, 12.5], [14, 10.5], [-11, 12.5], [19, 11.5], [-16, 10.2], [24, 12.4], [10, 9.6]];
  weedXZ.forEach(function (p, i) {
    const s = 0.75 + (i % 3) * 0.18;
    const rec = part('Weed target', 'Camera-designated weed — the weeder cuts it, the sprayer hits it with a metered pulse.',
      [{ geo: new THREE.ConeGeometry(1.0, 3.4, 6).translate(0, 1.7, 0), lo: 0.9, color: 0x87a186, face: 0x0e130d, fo: 0.85 },
       { geo: BOX(3.0, 0.4, 0.7).translate(0, 0.9, 0), color: 0x87a186, lo: 0.8, face: 0x18211a },
       { geo: BOX(0.7, 0.4, 3.0).translate(0, 1.4, 0), color: 0x87a186, lo: 0.8, face: 0x18211a },
       { geo: BOX(2.4, 0.35, 0.6).rotateY(0.7).translate(0, 1.1, 0), color: 0x87a186, lo: 0.75, face: 0x18211a },
       { geo: new THREE.ConeGeometry(0.6, 2.0, 5).translate(0.8, 1.0, 0.4), lo: 0.8, color: 0x87a186, face: 0x0e130d, fo: 0.8 }],
      [p[0], 2.6, p[1]], [0, 0, 0], { field: true });
    rec.group.scale.set(s, s, s);
    rec.group.rotation.y = i * 0.63;
    rec.alive = true;
    weeds.push(rec);
  });

  // 105-cell tray + plugs
  part('105-cell tray', 'Uniform plugs make pick success measurable — the W3 gate runs 10 consecutive picks from here.',
    [{ geo: BOX(11, 2.6, 7), face: 0x191d20, rough: 0.8, metal: 0.05 },
     { geo: BOX(10.4, 0.5, 1), off: [0, 1.5, -1.8], fo: 0.9 },
     { geo: BOX(10.4, 0.5, 1), off: [0, 1.5, 0], fo: 0.9 },
     { geo: BOX(10.4, 0.5, 1), off: [0, 1.5, 1.8], fo: 0.9 },
     { geo: new THREE.ConeGeometry(1.1, 2.4, 6), off: [-3.5, 2.4, -1.8], fo: 0.85, color: LEAF, face: 0x1d4d2a },
     { geo: new THREE.ConeGeometry(1.1, 2.4, 6), off: [-1.2, 2.4, 0], fo: 0.85, color: LEAF, face: 0x1d4d2a },
     { geo: new THREE.ConeGeometry(1.1, 2.4, 6), off: [2, 2.4, -1.8], fo: 0.85, color: LEAF, face: 0x1d4d2a },
     { geo: new THREE.ConeGeometry(1.1, 2.4, 6), off: [3.8, 2.4, 1.8], fo: 0.85, color: LEAF, face: 0x1d4d2a },
     { geo: new THREE.ConeGeometry(1.1, 2.4, 6), off: [0.4, 2.4, 1.8], fo: 0.85, color: LEAF, face: 0x1d4d2a },
     { geo: BOX(1.4, 0.8, 1.4), off: [4.4, -1.7, 2.6], edgesOnly: true },
     { geo: BOX(1.4, 0.8, 1.4), off: [-4.4, -1.7, -2.6], edgesOnly: true }],
    [-40, 3.8, 14], [-10, 0, 8], { field: true });

  // marked holes + planted results
  const holes = [-8, 6, 20].map(function (x) { return { x: x, z: 14, filled: false }; });
  holes.forEach(function (h) {
    part('Planting hole', 'Marked hole in the nursery strip — placement error is logged for the gate.',
      [{ geo: CYL_Z(1.7, 0.7), color: 0x6b5a35, lo: 1, face: 0x120e06, fo: 0.9 }],
      [h.x, 2.9, h.z], [0, 0, 0], { field: true });
  });
  const planted = holes.map(function (h) {
    const g = new THREE.Group();
    const geo = new THREE.ConeGeometry(2.1, 6, 7);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 12),
      new THREE.LineBasicMaterial({ color: LEAF, transparent: true, opacity: 0.9 }));
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x2e7d40, roughness: 0.55, metalness: 0.05, transparent: true, opacity: 0.95 }));
    g.add(e); g.add(m);
    g.position.set(h.x, 6, h.z);
    g.scale.set(0.01, 0.01, 0.01);
    g.visible = false;
    field.add(g);
    return g;
  });

  // lane dashes (odometry test lane) — one merged line object
  (function () {
    const pts = [];
    for (let x = -56; x <= 56; x += 8) pts.push(x, 0.2, 0, x + 3.4, 0.2, 0);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x2a382d, transparent: true, opacity: 0.8 })));
  })();

  /* ---------- explode state ---------- */
  const state = { t: 0 };
  let legendTimer = null, legendIdx = 0, legendList = null;
  function stopLegend() {
    if (legendTimer) { clearInterval(legendTimer); legendTimer = null; }
    setHover(null);
  }
  function startLegend() {
    stopLegend();
    const seen = {};
    legendList = records.filter(function (r) {
      if (r.tool || r.group.parent !== robot) return false;
      if (seen[r.name]) return false;
      seen[r.name] = 1;
      return true;
    });
    legendIdx = 0;
    const showNext = function () {
      if (!legendList.length) return;
      setHover(legendList[legendIdx % legendList.length]);
      legendIdx++;
      if (chip) { chip.style.left = '16px'; chip.style.top = '64px'; }
    };
    showNext();
    legendTimer = setInterval(showNext, 2400);
  }
  window.__cropguardExplode = function (on) {
    if (driving) return;                     // never explode mid-sequence
    if (window.anime && !reduced) {
      window.anime({ targets: state, t: on ? 1 : 0, duration: 1150, easing: 'easeInOutQuart' });
    } else { state.t = on ? 1 : 0; }
    // audit fix: freeze the spin and run a guided part tour while exploded
    if (on) { controls.autoRotate = false; startLegend(); }
    else { controls.autoRotate = !reduced; stopLegend(); }
  };

  /* ---------- hover raycast ---------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hovered = null;
  let running = true;
  let activeMeshes = [];

  function rebuildMeshes() {
    activeMeshes = faceMeshes.filter(function (m) {
      return !m.userData.tool || m.userData.tool === activeTool;
    });
  }

  function setHover(rec) {
    if (hovered === rec) return;
    if (hovered) hovered.group.traverse(function (o) {
      if (o.isLineSegments && o.material._base !== undefined) o.material.color.setHex(o.material._base);
      if (o.isMesh && o.material.emissive) o.material.emissive.setHex(0x000000);
    });
    hovered = rec;
    if (rec) {
      rec.group.traverse(function (o) {
        if (o.isLineSegments) {
          if (o.material._base === undefined) o.material._base = o.material.color.getHex();
          o.material.color.setHex(AMBER);
        }
        if (o.isMesh && o.material.emissive) o.material.emissive.setHex(0x2a1a05);
      });
      chipName.textContent = rec.name;
      chipDesc.textContent = rec.desc;
      chip.hidden = false;
      canvas.style.cursor = 'pointer';
    } else {
      chip.hidden = true;
      canvas.style.cursor = '';
    }
  }

  if (!coarse) {
    canvas.addEventListener('pointermove', function (ev) {
      const r = canvas.getBoundingClientRect();
      ndc.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
      ndc.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(activeMeshes, false);
      const rec = hits.length ? hits[0].object.userData.rec : null;
      setHover(rec);
      if (rec) {
        const sr = stage.getBoundingClientRect();
        let cx = ev.clientX - sr.left + 16;
        let cy = ev.clientY - sr.top + 14;
        if (cx + 240 > sr.width) cx = ev.clientX - sr.left - 246;
        if (cy + 90 > sr.height) cy = ev.clientY - sr.top - 92;
        cx = Math.max(8, Math.min(cx, sr.width - 248));
        cy = Math.max(8, Math.min(cy, sr.height - 94));
        chip.style.left = cx + 'px';
        chip.style.top = cy + 'px';
      }
    });
    canvas.addEventListener('pointerleave', function () { setHover(null); });
    canvas.addEventListener('click', function () {
      if (!hovered || !window.anime || reduced) return;
      window.anime({
        targets: hovered.group.scale,
        x: [{ value: 1.14, duration: 170 }, { value: 1, duration: 340 }],
        y: [{ value: 1.14, duration: 170 }, { value: 1, duration: 340 }],
        z: [{ value: 1.14, duration: 170 }, { value: 1, duration: 340 }],
        easing: 'easeOutQuad'
      });
    });
  }

  /* ---------- status line ---------- */
  function setStatus(txt) { if (statusEl) statusEl.textContent = txt; }

  /* ---------- tool docking ---------- */
  const TOOL_ID = { gripper: '0x01', sprayer: '0x02', weeder: '0x03', seeder: '0x04' };
  const TOOL_NAME = { gripper: 'GRIPPER', sprayer: 'SPRAYER', weeder: 'WEEDER', seeder: 'SEEDER' };

  function fadeModule(mats, from, to, done) {
    if (window.anime && !reduced) {
      const o = { v: from };
      window.anime({
        targets: o, v: to, duration: 320, easing: 'linear',
        update: function () { mats.forEach(function (m) { m.opacity = o.v * m._base; }); },
        complete: done
      });
    } else {
      mats.forEach(function (m) { m.opacity = to * m._base; });
      if (done) done();
    }
  }

  function dockTool(tool, silent) {
    if (tool === activeTool && modules[tool] && modules[tool].visible) return;
    const old = modules[activeTool];
    const oldMats = moduleMats[activeTool];
    activeTool = tool;
    const next = modules[tool];
    const nextMats = moduleMats[tool];
    plug.visible = plugEdge.visible = false;
    setHover(null);
    rebuildMeshes();
    // docking pulls the new module to its datum — if exploded, reassemble first
    if (state.t > 0) {
      window.__cropguardExplode(false);
      window.dispatchEvent(new CustomEvent('cropguard:assemble'));
    }
    if (old) {
      old.visible = true;
      fadeModule(oldMats, 1, 0, function () { old.visible = false; });
      if (window.anime && !reduced) setTimeout(showNext, 300); else showNext();
    } else showNext();

    function showNext() {
      next.visible = true;
      fadeModule(nextMats, 0, 1);
    }
    if (!silent) {
      setStatus('MODULE DOCKED — ID ' + TOOL_ID[tool] + ' · ' + TOOL_NAME[tool] + ' — press drive demo');
      window.dispatchEvent(new CustomEvent('cropguard:dock', { detail: { tool: tool } }));
    }
  }
  dockTool('gripper', true);
  // v5 fix: hide undocked modules at init — they used to stack visibly at the dock position
  Object.keys(modules).forEach(function (k) { if (k !== activeTool) modules[k].visible = false; });
  rebuildMeshes();   // audit fix: init early-returns before building raycast targets — hover was dead until the first tool switch

  const stageHint = document.querySelector('.hud-hint');
  if (stageHint && coarse) stageHint.textContent = 'tap tools · press drive demo';

  document.querySelectorAll('.tool-btn[data-tool]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.tool-btn[data-tool]').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      if (driving) stopDrive();
      dockTool(b.dataset.tool);
    });
  });

  /* ---------- drive demo state machine ---------- */
  let driving = false;
  let seq = [], phase = 0, pt = 0, trials = 0, gripperHi = 0;
  let camGoalY = 16;   // demo camera choreography: pan target height per phase
  const START_X = -23;   // gripper (robot-local x -15) aligns with tray plugs at world x -38

  // phase factories
  function act(dur, label, update, end) { return { label: label, dur: dur, update: update, end: end }; }
  function cruise(getTo, dur, label, camY) {
    let from = null;
    return act(dur, label, function (k) {
      if (camY !== undefined) camGoalY = camY;
      if (from === null) from = robot.position.x;
      const to = (typeof getTo === 'function') ? getTo() : getTo;
      const nx = from + (to - from) * k;
      const dx = nx - robot.position.x;
      robot.position.x = nx;
      wheelRecs.forEach(function (w) { w.group.rotation.z -= dx / 11; });
    }, function () {
      robot.position.x = (typeof getTo === 'function') ? getTo() : getTo;
    });
  }

  /* audit fix: amber designation highlight on camera-selected weeds */
  function markWeed(w, on) {
    w.group.traverse(function (o) {
      if (o.isLineSegments) {
        if (on) {
          if (o.material._wbase === undefined) o.material._wbase = o.material.color.getHex();
          o.material.color.setHex(AMBER);
        } else if (o.material._wbase !== undefined) {
          o.material.color.setHex(o.material._wbase);
        }
      }
    });
  }

  function nearestWeeds(n) {
    return weeds.filter(function (w) { return w.alive; })
      .sort(function (a, b) { return Math.abs(a.group.position.x - 4) - Math.abs(b.group.position.x - 4); })
      .slice(0, n);
  }
  function killWeed(w, cb) {
    w.alive = false;
    if (window.anime && !reduced) {
      window.anime({ targets: w.group.scale, x: 0.01, y: 0.01, z: 0.01, duration: 380, easing: 'easeInQuad', complete: cb });
    } else { w.group.scale.set(0.01, 0.01, 0.01); if (cb) cb(); }
  }
  function restoreWeeds() {
    weeds.forEach(function (w, i) {
      const s = 0.75 + (i % 3) * 0.18;
      w.alive = true;
      w.group.scale.set(s, s, s);
      markWeed(w, false);
    });
  }
  function pulse(x, z) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 1.1, 24),
      new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.5, z);
    field.add(ring);
    if (window.anime && !reduced) {
      const o = { s: 1 };
      window.anime({ targets: o, s: 4.6, duration: 620, easing: 'easeOutCubic',
        update: function () { ring.scale.set(o.s, o.s, o.s); } });
      window.anime({ targets: ring.material, opacity: 0, duration: 640, easing: 'easeOutCubic',
        complete: function () { field.remove(ring); } });
    } else setTimeout(function () { field.remove(ring); }, 300);
  }
  function hidePlanted(fast) {
    planted.forEach(function (g) {
      if (!g.visible) return;
      if (window.anime && !reduced && !fast) {
        window.anime({ targets: g.scale, x: 0.01, y: 0.01, z: 0.01, duration: 400, easing: 'easeInQuad', complete: function () { g.visible = false; } });
      } else { g.scale.set(0.01, 0.01, 0.01); g.visible = false; }
    });
  }
  function growPlant(i, small) {
    const g = planted[i];
    g.visible = true;
    if (window.anime && !reduced) {
      const target = small ? 0.7 : 1;
      window.anime({ targets: g.scale, x: target, y: target, z: target, duration: 800, easing: 'easeOutElastic' });
    } else g.scale.set(1, 1, 1);
  }
  function passTrial(msg) {
    trials++;
    setStatus('GATE LOG — TRIAL ' + trials + ' · PASS — ' + msg);
    window.dispatchEvent(new CustomEvent('cropguard:trial', { detail: { trials: trials } }));
  }

  function buildSeq(tool) {
    if (tool === 'gripper') {
      return [
        act(0.4, 'SEQ 01 — ALIGN WITH TRAY', function () { camGoalY = 16; }),
        act(0.8, 'SEQ 02 — LOWER GRIPPER', function (k) {
          camGoalY = 9;
          modules.gripper.position.y = moduleRecs.gripper.base.y - 4 * k;
          plug.visible = plugEdge.visible = k > 0.9;
          plug.position.y = plugEdge.position.y = 10.5 - 4 * k;
        }),
        act(0.5, 'SEQ 03 — GRIP PLUG', function () { camGoalY = 9; }),
        act(0.7, 'SEQ 04 — WINCH LIFT', function (k) {
          camGoalY = 11;
          modules.gripper.position.y = moduleRecs.gripper.base.y - 4 + 4 * k;
          plug.position.y = plugEdge.position.y = 6.5 + 4 * k;
        }),
        cruise(function () { return holes[gripperHi].x + 15; }, 2.4, 'SEQ 05 — CARRY PLUG', 12),
        act(0.8, 'SEQ 06 — LOWER TO HOLE', function (k) {
          camGoalY = 9;
          modules.gripper.position.y = moduleRecs.gripper.base.y - 4 * k;
          plug.position.y = plugEdge.position.y = 10.5 - 4 * k;
        }),
        act(0.5, 'SEQ 07 — RELEASE', function () { camGoalY = 9; }, function () {
          plug.visible = plugEdge.visible = false;
          growPlant(gripperHi);
          passTrial('placement ' + (3 + gripperHi) + ' mm');
        }),
        act(0.7, 'SEQ 08 — STOW', function (k) {
          camGoalY = 13;
          modules.gripper.position.y = moduleRecs.gripper.base.y - 4 + 4 * k;
        }),
        cruise(START_X, 2.6, 'SEQ 09 — RETURN TO LANE START', 16),
        act(0.01, 'CYCLE COMPLETE', null, function () {
          gripperHi++;
          if (gripperHi >= holes.length) { gripperHi = 0; hidePlanted(); }
        })
      ];
    }
    if (tool === 'sprayer') {
      const targets = nearestWeeds(3);
      let ti = 0;
      return [
        cruise(17, 2.4, 'SEQ 01 — CRUISE TO PATCH', 12),   // nozzles (robot-local -13) over the weed patch
        act(0.9, 'SEQ 02 — AI SCAN (LAPTOP VISION)', function (k) {
          frustum.visible = true;              // audit fix: frustum only during laptop-vision phases
          frustum.rotation.y = Math.sin(k * Math.PI * 2) * 0.07;
          targets.forEach(function (w) { if (w.alive) markWeed(w, true); });
        }, function () {
          frustum.visible = false;
        }),
        act(0.7, 'SEQ 03 — METERED PULSE', null, function () {
          const w = targets[ti];
          if (w) { markWeed(w, false); pulse(w.group.position.x, w.group.position.z); killWeed(w); ti++; }
          passTrial('target hit — ' + ti + '/3 this run');
        }),
        act(0.7, 'SEQ 04 — METERED PULSE', null, function () {
          const w = targets[ti];
          if (w) { markWeed(w, false); pulse(w.group.position.x, w.group.position.z); killWeed(w); ti++; }
          passTrial('non-target spray 0%');
        }),
        act(0.7, 'SEQ 05 — METERED PULSE', null, function () {
          const w = targets[ti];
          if (w) { markWeed(w, false); pulse(w.group.position.x, w.group.position.z); killWeed(w); ti++; }
          passTrial('liquid per target 2 ml');
        }),
        cruise(START_X, 2.6, 'SEQ 06 — RETURN', 16),
        act(0.01, 'CYCLE COMPLETE', null, function () { restoreWeeds(); })
      ];
    }
    if (tool === 'weeder') {
      let cutFrom = null;
      return [
        cruise(-24, 1.8, 'SEQ 01 — CRUISE TO ROW START', 12),
        act(0.9, 'SEQ 02 — DESIGNATE TARGETS (LAPTOP VISION)', function (k) {
          frustum.visible = true;              // audit fix: frustum only during laptop-vision phases
          frustum.rotation.y = Math.sin(k * Math.PI * 2) * 0.07;
        }, function () {
          frustum.visible = false;
          weeds.forEach(function (w) {
            const p = w.group.position;
            if (w.alive && p.z > 8 && p.z < 13.5) markWeed(w, true);
          });
        }),
        act(0.7, 'SEQ 03 — BLADE DOWN', function (k) {
          camGoalY = 10;
          modules.weeder.position.y = moduleRecs.weeder.base.y - 2.2 * k;
        }),
        act(5.6, 'SEQ 04 — SWEEP PASS (BLADE LIVE)', function (k) {
          if (cutFrom === null) cutFrom = robot.position.x;
          const nx = cutFrom + (36 - cutFrom) * k;   // blade (robot-local -12) rakes x -36 → 24
          const dx = nx - robot.position.x;
          robot.position.x = nx;
          wheelRecs.forEach(function (w) { w.group.rotation.z -= dx / 11; });
          weeds.forEach(function (w) {
            if (!w.alive) return;
            const p = w.group.position;
            if (p.z <= 8 || p.z >= 13.5) return;
            const d = Math.abs(p.x - (robot.position.x + 3));
            if (d < 2.0) {
              killWeed(w);
              passTrial('weed removed · crop skipped');
            } else if (d < 5.0) markWeed(w, true);
          });
        }),
        act(0.7, 'SEQ 05 — BLADE UP', function (k) {
          camGoalY = 14;
          modules.weeder.position.y = moduleRecs.weeder.base.y - 2.2 + 2.2 * k;
        }),
        cruise(START_X, 2.8, 'SEQ 06 — RETURN', 16),
        act(0.01, 'CYCLE COMPLETE', null, function () { restoreWeeds(); })
      ];
    }
    // seeder fallback
    return [
      cruise(function () { return holes[0].x + 15; }, 2.4, 'SEQ 01 — CRUISE TO HOLE 1', 12),
      act(0.7, 'SEQ 02 — DROP SEED', function (k) {
        camGoalY = 10;
        modules.seeder.position.y = moduleRecs.seeder.base.y - 3 * k;
      }, function () {
        growPlant(0, true); passTrial('seed metered — 1 per hole');
      }),
      act(0.6, 'SEQ 03 — METER RESET', function (k) {
        camGoalY = 12;
        modules.seeder.position.y = moduleRecs.seeder.base.y - 3 + 3 * k;
      }),
      cruise(function () { return holes[1].x + 15; }, 2.0, 'SEQ 04 — CRUISE TO HOLE 2', 12),
      act(0.7, 'SEQ 05 — DROP SEED', function (k) {
        camGoalY = 10;
        modules.seeder.position.y = moduleRecs.seeder.base.y - 3 * k;
      }, function () {
        growPlant(1, true); passTrial('spacing ±10 mm');
      }),
      act(0.6, 'SEQ 06 — METER RESET', function (k) {
        camGoalY = 12;
        modules.seeder.position.y = moduleRecs.seeder.base.y - 3 + 3 * k;
      }),
      cruise(function () { return holes[2].x + 15; }, 2.0, 'SEQ 07 — CRUISE TO HOLE 3', 12),
      act(0.7, 'SEQ 08 — DROP SEED', function (k) {
        camGoalY = 10;
        modules.seeder.position.y = moduleRecs.seeder.base.y - 3 * k;
      }, function () {
        growPlant(2, true); passTrial('emergence check queued');
      }),
      act(0.6, 'SEQ 09 — METER RESET', function (k) {
        camGoalY = 12;
        modules.seeder.position.y = moduleRecs.seeder.base.y - 3 + 3 * k;
      }),
      cruise(START_X, 2.8, 'SEQ 10 — RETURN', 16),
      act(0.01, 'CYCLE COMPLETE', null, function () { hidePlanted(); })
    ];
  }

  const driveBtn = document.getElementById('driveBtn');
  const exBtn = document.getElementById('explodeBtn');

  function startDrive() {
    if (driving) return;
    driving = true;
    if (state.t !== 0 && window.anime) window.anime({ targets: state, t: 0, duration: 500, easing: 'easeOutQuad' });
    else state.t = 0;
    if (exBtn) { exBtn.classList.add('disabled'); exBtn.title = 'stop the demo to explode'; }
    if (driveBtn) { driveBtn.classList.add('active'); driveBtn.textContent = '[ stop ]'; }
    frustum.visible = false;   // audit fix: frustum appears only during laptop-vision scan phases
    trials = 0;
    hidePlanted(true);
    holes.forEach(function (h) { h.filled = false; });
    restoreWeeds();
    robot.position.x = START_X;
    camGoalY = 16;
    seq = buildSeq(activeTool);
    phase = 0; pt = 0;
    setStatus(seq[0].label);
    controls.autoRotate = false;
  }

  function stopDrive() {
    if (!driving) return;
    driving = false;
    seq = []; phase = 0; pt = 0;
    camGoalY = 16;
    if (exBtn) { exBtn.classList.remove('disabled'); exBtn.title = ''; }
    if (driveBtn) { driveBtn.classList.remove('active'); driveBtn.textContent = '[ drive demo ]'; }
    frustum.visible = false;
    plug.visible = plugEdge.visible = false;
    const m = modules[activeTool];
    if (m && window.anime && !reduced) window.anime({ targets: m.position, y: moduleRecs[activeTool].base.y, duration: 500, easing: 'easeOutCubic' });
    else if (m) m.position.y = moduleRecs[activeTool].base.y;
    if (window.anime && !reduced) {
      window.anime({ targets: robot.position, x: START_X, duration: 900, easing: 'easeInOutQuad' });
      window.anime({ targets: controls.target, x: 0, duration: 900, easing: 'easeInOutQuad' });
    } else { robot.position.x = START_X; controls.target.set(0, 16, 0); }
    controls.autoRotate = !reduced;
    setStatus('STANDBY — docked: ' + TOOL_NAME[activeTool] + ' · trials logged: ' + trials);
  }

  if (driveBtn) {
    driveBtn.addEventListener('click', function () { driving ? stopDrive() : startDrive(); });
    driveBtn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); driving ? stopDrive() : startDrive(); }
    });
  }

  /* ---------- resize / visibility ---------- */
  function resize() {
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  new IntersectionObserver(function (entries) {
    running = entries[0].isIntersecting;
  }, { threshold: 0.02 }).observe(stage);

  /* ---------- loop ---------- */
  const clock = new THREE.Clock();
  let last = 0;
  function tick() {
    requestAnimationFrame(tick);
    const t = clock.getElapsedTime();
    const dt = Math.min(t - last, 0.05);
    last = t;
    if (!running) return;
    // audit fix: bob stays above the grid (wheels used to sink through it)
    const bobAmp = driving ? 0.22 : 0.5;
    robot.position.y = reduced ? 0 : (Math.sin(t * (driving ? 7 : 1.1)) * 0.5 + 0.5) * bobAmp;
    shadow.position.x = robot.position.x;
    shadow.material.opacity = 0.18 - robot.position.y * 0.07;
    const ssc = 1 + robot.position.y * 0.05;
    shadow.scale.set(1.18 * ssc, 0.78 * ssc, 1);

    if (driving && seq.length) {
      const ph = seq[phase];
      pt += dt;
      const k = Math.min(pt / ph.dur, 1);
      if (ph.update) ph.update(k, dt);
      if (k >= 1) {
        if (ph.end) ph.end();
        phase++; pt = 0;
        if (phase >= seq.length) { seq = buildSeq(activeTool); phase = 0; }
        setStatus(seq[phase].label);
      }
      controls.target.x += (robot.position.x * 0.75 - controls.target.x) * 0.06;
    }
    controls.target.y += (camGoalY - controls.target.y) * 0.06;

    // explode repositioning — modules excluded while driving (phases own them)
    records.forEach(function (r) {
      if (r.tool) return;
      r.group.position.copy(r.base).addScaledVector(r.exp, state.t);
    });
    if (!driving && state.t > 0) {
      Object.keys(modules).forEach(function (k2) {
        const rec = moduleRecs[k2];
        modules[k2].position.copy(rec.base).addScaledVector(rec.exp, state.t);
      });
    }

    controls.update();
    renderer.render(scene, camera);
  }
  tick();

  setStatus('STANDBY — docked: GRIPPER · press [ drive demo ] to run a cycle');
}
