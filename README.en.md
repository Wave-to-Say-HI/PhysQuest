# PhysQuest · 探理实验室

[![Preflight](https://github.com/Wave-to-Say-HI/PhysQuest/actions/workflows/preflight.yml/badge.svg)](https://github.com/Wave-to-Say-HI/PhysQuest/actions/workflows/preflight.yml)
[![Deploy](https://github.com/Wave-to-Say-HI/PhysQuest/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/Wave-to-Say-HI/PhysQuest/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

[中文](./README.md) · **English** · **Live demo** → https://wave-to-say-hi.github.io/PhysQuest/

---

An open-source, zero-backend physics inquiry platform with **200 knowledge points** spanning six domains from primary school through university.

**Guess first. Then experiment. Get proven wrong. Then understand.**

Before dragging a slider, students must lock in a physical prediction. Getting proven wrong by real engine readings is the moment they remember — and it works completely offline, with no AI key and no server required.

![Knowledge map](docs/screenshots/01-map.png)

---

## Five interactive modules + six knowledge domains

| Domain / Module | Knowledge Points | Challenges | Key Instruments |
|---|---|---|---|
| Optics | 36 | 22 | Optical bench, laser, converging/diverging lenses, mirror, aperture, filter, refracting plane, pinhole, eye model |
| Mechanics | 49 | 38 | Rigid bodies, springs, ramps, ropes, rods, dampers, force sources, dynamometer, rollers, fluid drag, pulley |
| Circuits & EM | 46 | 33 | DC/AC/current sources, resistor, capacitor, inductor, switch, lamp, voltmeter, ammeter, rheostat, bar magnet, E/B fields |
| Acoustics | 18 | 14 | Point source, directional source, measurement microphone |
| Thermodynamics | 31 | 26 | Thermometer, constant-temperature heat source, conducting rod, ideal gas piston |
| Modern physics | 20 | 0 | Two-sided cards, formula lab, and quiz (no quantum solver yet) |

**55 instruments total.** All physics runs locally in the browser — Cannon for rigid bodies, nodal analysis + backward Euler for circuits, paraxial optics & Snell's law, spherical-wave superposition for acoustics, Fourier conduction & ideal gas law (`PV = nRT`) for thermodynamics.

**116 of the 133 challenges ship with runnable `.pqexp.json` experiments.** The remaining 17 thermodynamics topics (phase changes, statistical distributions, radiation) honestly state what the platform cannot simulate yet.

![Mechanics module](docs/screenshots/02-hub.png)

![Optics bench](docs/screenshots/03-lab-optics.png)

![Circuits bench](docs/screenshots/04-lab-circuit.png)

![Thermodynamics bench](docs/screenshots/05-lab-thermal.png)

---

## One complete learning loop

1. **Knowledge map** — pick a module or browse **200 two-sided knowledge cards**
2. **Challenge hub** — each module breaks down into focused single-question challenges
3. **Predict first** — commit to a physical cognitive-conflict guess (locked once submitted, visible in the bench bar)
4. **Experiment** — drag sliders, wire circuits, adjust apparatus, and silently capture multiple control-variable snapshots via **"Record snapshot"**
5. **Satisfaction gate** — compare **real engine readouts vs. your locked prediction** side by side (highlighting hits and overturned guesses), rate 1–5 stars, and record your reasoning
6. **Lock run** — parameters, real readings, star rating, and reasoning are saved; quizzes are suggested, never forced
7. **Question bank** — pick topics freely and progress from easy → medium → hard with per-option explanations
8. **Write reflection** — at least 10 characters written by the student (AI never ghostwrites reflections)
9. **Report & grading** — dynamic multi-module `.md` report export, 4-dimension experiment grading, and zero-backend classroom aggregation

---

## Question bank, formula lab, grading & teacher tools

- **Question bank**: **917 questions** (252 handwritten + 441 original physics questions + derived items; 292 easy / 336 medium / 289 hard) covering all **200 knowledge points**, with per-option explanations and deterministic option shuffling.
- **Formula lab**: **105 entries** (86 live calculators + 19 guided diagrams) powered by a custom tokenizer + recursive-descent evaluator with `symlog` sliders (never calls `eval` on untrusted strings).
- **Multi-lab experiment grading (116 challenges covered)**: 4 dimensions — Assembly 30% / Observation 30% / Variable Control 25% / Conclusion 15%. The first three are computed strictly locally across all 5 modules; AI only evaluates conclusion alignment against local engine tables and has no `score` field. Works without an API key (shows local dimensions).
- **Unified AI assistance (BYOK)**: Inside the workbench (`view === 'lab'`), AI runs through Fieldlab's built-in assistant with access to all 55 instruments and real simulation readouts; outside the workbench, a Socratic concept & misconception tutor guides conceptual reasoning without inventing numbers or writing reflections.
- **Zero-backend teacher classroom summary & share links**: Batch-import student `.json` exports directly in the browser to rank top misconceptions and per-challenge prediction error rates, and export a classroom debrief `.md`; share direct links via `?challenge=...&view=lab`.
- **Full 5-module backup**: Export/import learner records across all 5 modules (including ratings and reasoning) with timestamp-based union merge.

![Quiz](docs/screenshots/06-quiz.png)

![Report](docs/screenshots/07-report.png)

---

## Run it

### Online (zero install)

Open https://wave-to-say-hi.github.io/PhysQuest/ — GitHub Pages automatically bundles the standalone offline workbench (`workbench.html`), so interactive experiments work directly in the browser.

### Local full edition (with CORS-free LLM proxy & MCP)

```bash
cd apps/web && npm install && npm run build
cd ../launcher && node src/server.mjs
```

Or double-click `start.command` (macOS) / `apps/launcher/start.bat` (Windows). The browser opens `http://127.0.0.1:8787`.

To also run the live workbench server and MCP endpoint (if stopped, the launcher automatically falls back to the standalone offline workbench):

```bash
node scripts/run-platform.mjs
```

See [`docs/LAUNCHER.md`](./docs/LAUNCHER.md) for details.

### Development & validation

```bash
cd apps/web
npm install
npm run dev        # → http://localhost:5180
npm test           # 335 frontend tests (including 42 physics engine assertions)
```

```bash
node shared/knowledge-data/schema/validate.mjs   # 200 points / 133 challenges / 46 misconceptions / 105 formula labs
cd platform && node scripts/sync-physquest.mjs && node scripts/gen-test-assets.mjs && npm test   # 173 platform tests
```

---

## Architecture (four sentences)

1. **Physics is computed by local deterministic engines; AI only explains.**
2. **The workbench is a parameter-driven renderer** backed by 55 local physical models.
3. **Zero backend.** Learner records and API keys stay strictly in the browser.
4. **Content is data, not code.** 200 knowledge points, 200 cards, 133 challenges, 105 formula labs, and 917 questions live in structured data files.

### Per-stage distribution

| Stage | Points | Focus |
|---|---|---|
| Primary | 29 | Visible phenomena, no formula symbols |
| Junior | 62 | Bench scales, focusing, core mechanics/circuits/sound/heat |
| Senior | 72 | Quantitative laws, curves, transients, waves |
| University | 37 | Model boundaries, approximations, matrix & thermodynamic limits |

---

## Contributors

| | GitHub | Contributions | Share |
|---|---|---|---|
| **A** | [@NikiTheBear](https://github.com/NikiTheBear) | Web app, physics engines, knowledge cards, quiz & generation pipelines, AI prompts & grading, local launcher, CI/CD, bilingual docs | 40% |
| **B** | [@FCZ19](https://github.com/FCZ19) | Fieldlab platform: physics solvers, instrument catalog, MCP tools, full-screen workbench, platform tests | 34% |
| **C** | [@yoyosiqidai-cpu](https://github.com/yoyosiqidai-cpu) | Formula lab definitions, 46 misconceptions, handwritten questions, 30+ handwritten experiments, UI polish, 4 teacher handbook chapters | 26% |

### One file, one owner

| Scope | Owner |
|---|---|
| `apps/web/src/**`, `scripts/**`, `apps/launcher/**`, `.github/**` | A |
| `platform/**` (solvers, workbench, instrument catalog, MCP tools, tests) | B |
| `shared/knowledge-data/card-text/**`, `card-detail/**`, `question-bank.ts` | A |
| `platform/experiments/*.pqexp.json`, `docs/handbook/**` | C |

---

## Roadmap

| | Content | Status |
|---|---|---|
| M1 | Physics engine + dual-pane bench | ✅ |
| M2 | Complete learning loop | ✅ |
| M2.5 | Fieldlab merged + knowledge cards | ✅ |
| M2.6 | Selectable quiz topics + per-option explanations | ✅ |
| M2.7 | Optics expanded into a full domain | ✅ |
| M3.1 | Formula lab (105 entries) | ✅ |
| M3.2 | Multi-lab experiment grading (116 challenges) | ✅ |
| M3.3 | Full 5-module export/import & teacher classroom summary | ✅ |
| M3.4 | Thermodynamics module + 200 points / 55 instruments | ✅ |
| M4 | Quantum schematic instruments for the 20 modern-physics points | ⬜ |
| M5 | Offline single-file portable edition | ⬜ |
| M6 | Textbook-aligned curriculum restructuring | 🚧 |

---

## One hard rule

**We will never write a single line of server-side code that can receive a student's API key.**

Keys live only in the student's browser. The local launcher listens on `127.0.0.1` only — no logging, no persistence.

---

## Docs

| File | Contents |
|---|---|
| [`CHANGELOG.md`](./CHANGELOG.md) | Release changelog (including v0.3.0) |
| [`docs/STUDENT-FLOW.md`](./docs/STUDENT-FLOW.md) | The nine steps from opening the page to exporting a report |
| [`docs/LAUNCHER.md`](./docs/LAUNCHER.md) | The local launcher: why it exists and how to use it |
| [`docs/DELIVERY-TEST.md`](./docs/DELIVERY-TEST.md) | Delivery test checklist (10 scenarios) |
| [`docs/handbook/`](./docs/handbook/) | Teacher handbook (4 chapters) |
| [`platform/experiments/FORMAT.md`](./platform/experiments/FORMAT.md) | Experiment file format (`.pqexp.json`) |

---

## License

[MIT](./LICENSE)
