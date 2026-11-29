# CropGuard AI — Project Website

Static, single-page site for the **CropGuard AI** project (UIU · EEE 2124 Electronics Lab).
One cheap robot, four real field operations — transplanting, weeding, targeted spraying,
pollination assist — all on a BDT 24,774 modular base.

Built with plain HTML/CSS/JS — no build step, no framework:

- **[anime.js](https://animejs.com/) v3** — hero letter stagger, scroll reveals, counters,
  SVG architecture draw-in, budget bars, 3D explode-view tweening, gate-sim scoring
- **[three.js](https://threejs.org/) r160** — the interactive 3D robot (solid PBR product render), modelled
  part-by-part from the BOM (ESP32, BTS7960s, encoder wheels, SLA battery, e-stop, power rail…)
  - drag to orbit · hover any part for a spec label · click to pulse · `explode view`
  - **tool selector** — dock the gripper / sprayer / weeder / seeder module (watch the
    terminal line in the hero update: `MODULE DOCKED — [ID 0x02 · SPRAYER]`)
  - **drive demo** — a scripted field sequence per tool: the gripper picks a plug from the
    105-cell tray and places it into a marked hole, the sprayer fires metered pulses on
    camera-designated weeds, the weeder rakes the row blade-live, the seeder meters holes.
    Every completed cycle logs a `GATE LOG — TRIAL n · PASS` line
- **gate simulator** — press `run a mock trial set` in the operations section to see how
  the 8/10 consecutive-trial gate scores (clearly labelled illustrative)
- **crop health scan (assist layer)** — a panel after the gate simulator explains the
  laptop-side leaf-symptom classifier fine-tuned on public eggplant data (BELDD, CC BY 4.0):
  reporting only, no actuation, no new hardware — the honest-scope way to add AI value
- **how the dock works (inkworks sheet)** — section 04 embeds a live engineering drawing of the
  resistive-coded quick-swap dock (`dock/`): ink-outlined toon parts on grid paper, numbered
  drafting balloons, a phase you can slow to 1/8 speed, step, scrub on the cycle chart and orbit.
  The divider values are the real ones (3V3 · 1 kΩ reference · GPIO34 · ID 0x01–0x04); the
  geometry is simplified and labelled as such. Open `dock/` standalone for the full sheet
  layout with instruments, gauge and title block
- **the rover, drawn (inkworks sheet)** — section 05 embeds two more sheets (`sheets/`, switch
  with `?m=`): the whole base + transplanter module setting one plug per cycle (grip from the
  onboard magazine, carry one hole pitch, set, log; wheels and encoder discs roll with true
  travel, odometry ticks and drift are live readouts, 2WD as per the BOM), and the peristaltic
  dosing pump metering one slug per roller pass (volumes computed from the real 6 mm tube).
  Every motion is a closed-form function of one driver angle, so stepping and scrubbing are
  exact
- Space Grotesk + IBM Plex Mono via Google Fonts
- All images and flowcharts live in `assets/`

## Files

```
index.html          the whole page (content, hand-drawn architecture SVG)
css/style.css       design system
js/main.js          anime.js motion system
js/robot.js         three.js PBR-rendered robot
dock/               standalone inkworks page: 3D drafting sheet of the tool dock
sheets/             inkworks shell with two more mechanisms: rover (transplant run) and
                    pump (peristaltic dosing) - pick with ?m=rover / ?m=pump, embed with
                    &layout=figure; one mechanism file per machine in js/mechanisms/
assets/             flowcharts, circuit, component photos, UIU logo, favicon
.nojekyll           tells GitHub Pages to skip Jekyll processing
.github/workflows/  optional Pages deployment workflow
```

## Run locally

Any static server works (CDN is needed for fonts/three/anime, so open with internet on):

```bash
cd site            # this folder
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy to GitHub Pages

### Method A — simplest (no workflow)

1. Create a repository, e.g. `cropguard-ai-site` (public).
2. Copy **everything inside this folder** to the repository root.
3. Push to `main`.
4. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch →
   Branch: `main`, folder `/ (root)` → Save.**
5. Site appears at `https://<your-username>.github.io/cropguard-ai-site/` in a minute or two.

### Method B — GitHub Actions

Keep `.github/workflows/deploy.yml` from this folder at your repo root, then
**Settings → Pages → Source: GitHub Actions**. Every push to `main` redeploys automatically.

> All asset paths are relative, so the site works at a repository subpath
> (`/user.github.io/repo/`) as well as at a root domain.

## Honest-scope note

The site reports the project the same way the proposal does: relative odometry only,
AI as an assist layer with mandatory manual mode, water + food dye at demos, and the
8/10 consecutive-trial gate before anything counts as a feature.
