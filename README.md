<p align="center"><img src="docs/images/logo.png" width="96" alt="Clevo AI logo: an open book with a spark, under a crossed-out Wi-Fi signal"></p>

# Clevo AI: Offline-First Intelligent Tutoring Platform

## Project title

**Offline-First Intelligent Tutoring Platform: Enabling Resilient Academic Support**

**Repository:** [github.com/NzizaPacifique250/offline_tutor](https://github.com/NzizaPacifique250/offline_tutor)

**Deployed Express/PostgreSQL code:** [backend-express-migration branch](https://github.com/NzizaPacifique250/offline_tutor/tree/backend-express-migration)
**Student:** Nziza Aime Pacifique · **Target device:** ATMPC IT-801B Android tablet · **Pilot:** Rwanda REB Senior Six Advanced Mathematics

## Final submission

- **Walkthrough video (10 minutes, narrated):** [youtu.be/VVfRPJn8KC4](https://youtu.be/VVfRPJn8KC4).
  It shows the core features on the tablet with no internet, accounts and
  sync, the admin and teacher portals, lessons published from the portal,
  then testing, performance and compatibility. The video file is also in
  the submission ZIP.
- **Technical report (PDF, 5 pages):** [docs/report/Technical_Report.pdf](docs/report/Technical_Report.pdf):
  scope against the proposal, how the product works, testing and results,
  performance and compatibility, code quality.
- **Installable app:** Clevo AI release 1.5.0 (build 10) in two builds, both
  in the submission ZIP and not in Git: `ClevoAI-1.5.0-offline.apk`, the study build with no
  internet permission (SHA-256 `5b15ea5a…6583187b`), and `ClevoAI-1.5.0.apk`, the
  connected build with accounts, sync and lesson updates (SHA-256
  `60639bff…e8e6d0eb`); the full checksums are in the release notes. Install either by hand with
  [docs/INSTALLATION_GUIDE.md](docs/INSTALLATION_GUIDE.md), or build them as
  described below.
- **Teacher tools PIN: 4821.** On the tablet, **Teacher tools (PIN)** opens
  class progress (tracked on the tablet, with no internet), the tutor model's
  installation, research export and lesson import from a file. An approved
  teacher or admin account opens them without the PIN.

## Overview

This capstone project proposes an edge-computing tutoring platform that provides personalized, AI-driven academic support without requiring continuous internet connectivity. It is intended to support students in low-connectivity environments by running a language model locally on their device and storing essential curriculum resources and learning data offline.

The capstone will begin as a focused prototype for **one high-school grade and one subject**. After implementation and evaluation, the platform can be expanded to support additional grades and subjects through modular curriculum packages.

## Problem statement

Many AI tutoring systems depend on continuous internet access and cloud-hosted models. This limits their usefulness in communities with unreliable or expensive connectivity, creates recurring operational costs, and raises privacy concerns around student data.

This project investigates whether a resource-efficient language model running locally can provide useful, curriculum-aligned, and personalized academic assistance on modest hardware while remaining functional when the device is offline.

## Main objective

Design, implement, and evaluate an offline-first intelligent tutoring prototype that uses on-device language-model inference and locally stored curriculum resources to provide personalized academic support for students in one selected high-school grade and subject.

## Proposed research question

> To what extent can a resource-efficient, locally deployed language model provide reliable and personalized curriculum-grounded tutoring on devices operating with limited or no internet connectivity?

## Initial strategy

1. Build a prototype for one grade, one subject, selected topics, and one target device category.
2. Evaluate educational quality, offline reliability, performance, resource consumption, and usability.
3. Improve the prototype based on evaluation results.
4. Expand to other high-school grades and subjects using modular curriculum packages.

## Repository structure

```
offline_tutor/
├── app/                        React Native application for the tablet (TypeScript)
│   ├── App.tsx                 start-up, navigation between screens, sync and update schedules
│   ├── src/
│   │   ├── account/            accounts that sign in offline after the first time
│   │   ├── checker/            on-device answer checker: complex-number parser and evaluator
│   │   ├── content/            curriculum import into SQLite, keyed reads, topic router
│   │   ├── device/, native/    bridge to the Kotlin module: build info, model install, files
│   │   ├── export/             research export (CSV and manifest)
│   │   ├── guidance/           the tutor: prompts, model service, step pacing, answer masking, log
│   │   ├── katex/              formulas rendered offline in a WebView
│   │   ├── learner/            learner records, sessions and the progress engine
│   │   ├── screens/            screens and UI components (layout and events only)
│   │   ├── sharing/            progress files passed between tablets
│   │   ├── study/              practice rules: hint order, solution gate, feedback
│   │   ├── sync/               optional sync to the Express API and its settings
│   │   ├── teacher/            teacher PIN and class progress
│   │   └── updates/            lesson updates: release files checked, offered and installed
│   ├── __tests__/              Jest suites for offline and connected behaviour
│   ├── jest/                   test helpers: real SQLite (sql.js), native mocks, waitUntil
│   ├── android/                Android project; Kotlin device module in app/src/main/java/rw/offlinetutor/device/
│   └── scripts/                build and install, tablet UI driver (ui.py), offline test, demo recording
├── admin/                      web portal for teachers and admins (Next.js 16)
│   ├── app/                    pages: sign-in, overview, users, classes, tablets, content
│   │                           (lesson releases), activity, tutor performance
│   ├── components/, lib/       shared UI; Express API client, queries and statistics
│   └── proxy.ts                sends signed-out visitors to the sign-in page
├── server/                    Express API, PostgreSQL schema, tests and one-time import tool
├── supabase/                  legacy migration files retained for historical reference
├── curriculum/rw_s6_mathematics/packages/
│                               one package per unit: u1, u4, u5, u9 (lessons, exercises, hints, keys)
├── tools/                      Python: SymPy grader, package validator, release exporter,
│                               corpus extractor, model fetcher, benchmark driver
├── bench/                      llama.cpp benchmark kit for the tablet, probes and results
└── docs/                       report, architecture, release notes,
                                installation guide, test evidence, screenshots
```

## Setting up the environment and the project

The repository has five parts: `tools/` and `bench/` (Python, run on the
laptop), `curriculum/` (the curriculum packages), `app/` (the React Native
application for the tablet), `server/` (the optional Express/PostgreSQL service) and `admin/` (the web
portal for teachers and admins). Everything was developed on Linux; the
commands below assume a Linux or macOS shell.

### Prerequisites

| Component | Version used | Notes |
|---|---|---|
| Python | 3.10 or newer | for the grader, validator, extractor and model fetcher |
| Node.js | 22.11 or newer required by `app/package.json` | the project also runs on Node 20 (a known mismatch, tests pass) |
| JDK | 17 | `app/scripts/env.sh` expects it under `~/Android/jdk-17.0.20.1+1` |
| Android SDK | platform `android-37.0`, build-tools `37.0.0`, NDK `27.1.12297006`, CMake `3.22.1` | installed with `sdkmanager`; `env.sh` checks for them |
| adb | from the SDK platform-tools | the tablet must have USB debugging enabled |
| Target tablet | ATMPC IT-801B, Android 15, 4 GB RAM, arm64 | any arm64 Android device with about 2 GB free RAM should work; this one lacks the `dotprod`/`i8mm` CPU extensions, which is why speeds are what they are |
| Disk | about 6 GB free | model weights (935 MB), Android build output and `node_modules` |

### 1. Clone and install

```bash
git clone https://github.com/NzizaPacifique250/offline_tutor.git
cd offline_tutor

# Python tools
python3 -m venv .venv
.venv/bin/pip install -r tools/requirements.txt

# Application
cd app && npm ci && cd ..
cd server && npm ci && cd ..
cd admin && npm ci && cd ..
```

### 2. Check that the tools work

```bash
./.venv/bin/python tools/grade.py --self-test
for u in u1 u4 u5 u9; do ./.venv/bin/python tools/validate_package.py curriculum/rw_s6_mathematics/packages/$u; done
cd app && scripts/sync_content.sh && scripts/sync_katex_assets.sh   # generated inputs the tests need
npm test && npm run typecheck && npm run lint && cd ..
cd server && npm test && cd ..                               # API tests with PGlite
cd admin && npm run lint && npm run typecheck && npm run build && cd ..
```

The grader and validator should end with `[ok]` lines. The app, API and portal checks should pass; test totals may change as the code evolves.

### 3. Get the model onto the tablet

The model weights are not in the repository. `tools/fetch_models.py`
downloads the candidates listed in `bench/models.json` from Hugging Face
with resumable transfers; the provisional model is Qwen2.5-Math-1.5B-Instruct
Q4_K_M (935 MB).

```bash
./.venv/bin/python tools/fetch_models.py --id qwen25-math-1.5b
bench/scripts/02_push_to_device.sh          # stages models and probes on the tablet over adb
```

### 4. Build, install and run the application

```bash
. app/scripts/env.sh                        # toolchain paths and the memory-capped native build
app/scripts/run_debug.sh                    # validates and bundles the curriculum, builds the APK,
                                            # installs it, starts Metro and launches the app
app/scripts/stage_model.sh                  # copies the model into the app's private storage
```

The first native build takes about 15 minutes on an 8 GB laptop because
the build is deliberately capped at three compilers; later builds take
under a minute. The APK bundles its JavaScript, so once installed the app
runs with the cable removed and the network off; with Metro running it
reloads edits live instead.

To install the signed pilot build on a tablet without any developer tools
(the APK from the Files app, then the model from Teacher tools with its
checksum checked), follow [docs/INSTALLATION_GUIDE.md](docs/INSTALLATION_GUIDE.md).
The release build can sync for accounts that switch it on; for the study,
build with `./gradlew :app:assembleRelease -PofflineOnly`, which removes the
INTERNET permission.

### 4a. Run the optional connected service and admin portal

Create an empty PostgreSQL database locally or on Render. From `server/`, set `DATABASE_URL` in your shell to its PostgreSQL connection URL (see `server/.env.example`; the server does not automatically load that file). Never commit a real URL or password. Then run:

```bash
cd server
npm ci
npm run migrate
npm test
npm start                         # listens on PORT or 3001
# in another terminal: curl http://127.0.0.1:3001/health
```

The health response should be `{"ok":true}` when the database is reachable. For the portal:

```bash
cd admin
npm ci
cp .env.example .env.local
# set CLEVO_API_URL=http://127.0.0.1:3001 in .env.local
npm run dev                       # http://localhost:3000
```

`CLEVO_API_URL` is read by the portal server. Do not set the portal's old `SUPABASE_*` variables for this branch. The tablet's connected build uses `API_BASE_URL` in `app/src/sync/config.ts`: use `http://10.0.2.2:3001` for the Android emulator, or an HTTPS URL reachable by a physical tablet. The offline tutoring path works without this service. Account sign-in requires an account in the new database; old accounts do not appear automatically. For the one-time migration of existing accounts and study data, see [server/README.md](server/README.md). That procedure requires a source backup and an empty target database.

**Hosted deployment:** The API is at [offline-tutor.onrender.com](https://offline-tutor.onrender.com/health) and the portal is at [offline-tutor-admin.vercel.app](https://offline-tutor-admin.vercel.app/). Deploy the `backend-express-migration` branch on both services. On Render, set root directory `server`, build command `npm ci`, start command `npm run migrate && npm start`, health path `/health`, and `DATABASE_URL` to the Render PostgreSQL **internal** URL. Keep the web service in the same region as the database. On Vercel, set `CLEVO_API_URL=https://offline-tutor.onrender.com` for Production and redeploy. The admin portal's production branch must also be `backend-express-migration` until the migration is merged into `main`. A ready deployment and an HTTP 200 health check do not prove that accounts were imported or that a tablet has completed a live sync.

### 5. Reproduce the benchmark (optional)

`bench/README.md` describes the device profile, the llama.cpp cross-build,
the throughput run and the 28-probe sweep.

### 6. Curriculum source books (optional)

The REB Senior Six Advanced Mathematics Student's Book and Teacher's Guide
are not included in this repository because their copyright notices reserve
all rights. They are only needed to re-run `tools/extract_corpus.py`.
Download them from the REB e-learning portal and place them in
`curriculum/rw_s6_mathematics/sources/` as
`S6_Advanced_Math_StudentBook.pdf` and `S6_Advanced_Math_TeacherGuide.pdf`.

## Designs

This is a software project on an off-the-shelf tablet, so there is no
circuit diagram; the hardware is described in
[bench/results/device_profile.md](bench/results/device_profile.md). The
interface was refined on the device rather than in Figma; the screenshots
below are the interface as built. The data model the app implements is in
`app/src/content/types.ts` and `app/src/learner/store.ts`.

### Application interfaces (screenshots from the tablet, airplane mode on)

| Screen | Screenshot |
|---|---|
| Topics, with progress and the recommended next exercise | ![Topics](docs/images/p4-tablet-topics.png) |
| Lesson rendered offline with KaTeX | ![Lesson](docs/images/p4-tablet-lesson.png) |
| Practice: an answer checked on the device, hints before the solution | ![Practice](docs/images/p4-tablet-practice-correct.png) |
| Worked solution from the book | ![Solution](docs/images/p4-tablet-solution.png) |
| Progress computed from saved attempts | ![Progress](docs/images/p4-tablet-progress.png) |
| Out-of-scope question declined without the model | ![Declined](docs/images/p4-tablet-scope-declined.png) |
| Tutor answering one step at a time | ![Steps](docs/images/p5-tablet-steps.png) |
| A simpler explanation of a step | ![Simpler](docs/images/p5-tablet-simpler.png) |
| Stored hint served before any generation | ![Stored hint](docs/images/p5-tablet-stored-hint.png) |
| Model missing: stored content still works | ![No model](docs/images/p5-tablet-no-model.png) |
| App launched with no laptop attached | ![Untethered](docs/images/p6-tablet-untethered.png) |
| Sign in with an account (works offline after the first time) | ![Sign in](docs/images/p9-tablet-sign-in.png) |
| The account's sync switch and status under the topic list | ![Sync](docs/images/p9-tablet-sync-card.png) |

### Web portal (Chrome, on the demo data)

| Screen | Screenshot |
|---|---|
| Admin: accounts by type, each student's class, wrong answers and struggles | ![Admin users](docs/images/p10-portal-admin-users.png) |
| Teacher: only their own classes and students, the stuck ones marked | ![Teacher classes](docs/images/p10-portal-teacher-classes.png) |

## Deployment plan

The platform deploys to tablets that are prepared once and then used with
no network. The plan, from the state today to the school pilot:

1. **Test build (done).** A debug-signed APK with the JavaScript bundled
   runs on the tablet with no laptop, no tunnel and no Metro. The model is
   copied into the app's private storage with `app/scripts/stage_model.sh`,
   the curriculum package is bundled in the APK and imported into SQLite on
   first launch, and KaTeX is packaged as an asset. Nothing is fetched at
   run time.
2. **Release build and model installation (done, v1.0.0).** A signed
   release APK installed from the tablet's Files app, with no internet
   permission; the 986 MB model is copied onto the tablet and installed
   from Teacher tools, which checks its size and SHA-256
   ([docs/RELEASE_V1.md](docs/RELEASE_V1.md)). The weights are Apache-2.0
   and the app shows the notice.
3. **Diagnostics and result export (done).** Teacher tools export the
   learner records as CSV with a manifest of the build, commit, content
   versions and model checksum; tutor timings are in the records.
4. **Installation guide and tablet test script (done).**
   [docs/INSTALLATION_GUIDE.md](docs/INSTALLATION_GUIDE.md) and
   [docs/TABLET_TEST_CHECKLIST.md](docs/TABLET_TEST_CHECKLIST.md); the
   readiness checks passed on 19 October
   ([docs/evidence/v1-readiness-2026-10-19/](docs/evidence/v1-readiness-2026-10-19/)).
5. **School pilot at Agahozo Shalom Youth Village.** After teacher review
   of the content and the institutional approvals: tablets prepared
   offline, learner codes rather than names, data kept on the device,
   results exported by the researcher.
6. **Updates (done, v1.4.0).** Curriculum packages are versioned. A new
   or corrected unit is exported as a release file
   (`tools/export_package.py`, which validates it first) and published on
   the portal's Content page, for every tablet or chosen ones. A connected
   tablet offers it in a pop-up and installs it on request, after checking
   its SHA-256 and structure, keeping the learners' records; a tablet with
   no internet imports the same file from Teacher tools. New versions of
   the app itself are still installed by hand, as the installation guide
   describes. Synchronization stays optional and never on the tutoring
   path.
7. **After the capstone.** More units and grades through the package
   format, one subject at a time.

## Current status

**Clevo AI has four offline curriculum units, an on-device tutor, teacher tools, optional accounts and sync through the Express/PostgreSQL API, a web portal, and lesson updates.** The offline study build (`-PofflineOnly`, as 1.2.2) passed the proposal's 180-attempt offline test with 178 passes. See [docs/RELEASE_V1.md](docs/RELEASE_V1.md) and [docs/ACCOUNTS_AND_SYNC.md](docs/ACCOUNTS_AND_SYNC.md). Testing with students waits for teacher review of the content and the institutional approvals.

The pilot scope is fixed: Rwanda REB curriculum, Senior Six Advanced
Mathematics, four pilot units, an ATMPC IT-801B Android tablet, React Native
with `llama.rn`.

What exists now:

- `bench/`: a benchmark kit that cross-compiles llama.cpp for the tablet's CPU,
  pushes models over adb, measures throughput and answer quality, and grades answers
  deterministically. See [bench/README.md](bench/README.md).
- `curriculum/rw_s6_mathematics/packages/`: four curriculum packages, one lesson
  each for Complex Numbers, Integration, Differential Equations and Random
  Variables, with worked examples and exercises taken from the REB Student's
  Book, checked by `tools/validate_package.py`.
- `tools/`: model fetcher, benchmark driver, symbolic grader (audited and
  corrected on 2026-09-21), package validator and corpus extractor.
- `app/`: the React Native application. A learner chooses a code, opens a
  lesson in any of the four units rendered with KaTeX from local assets, practises the book's
  exercises with answers checked on the device against the proven keys, reveals
  hints in order before the solution, and reviews progress computed from saved
  attempts; all of it in airplane mode, surviving a restart, with learner codes
  kept apart. A question box asks the local model, but only after the router
  has matched a loaded topic, from one passage of the book, one request at a
  time, cancellable, paced one step at a time with "Next step" and "Explain
  this step more simply", with the text labelled as generated and never used
  for marking; on an exercise the stored hints come first and the model's
  text is masked wherever it states the answer. Behind a PIN, teacher tools
  install the model, show class progress (including progress files received
  from other tablets over Bluetooth), and export the records for research.
- `bench/results/THROUGHPUT_FINDINGS.md`: measured tokens per second on the tablet's
  CPU and GPU and what that means for response time.

Two findings shape everything that follows:

- **Accuracy is not the constraint.** After the grading audit, Qwen2.5-Math-1.5B
  answered 23 of 24 S6 mathematics probes correctly. It is the provisional model.
- **Speed is.** The tablet generates at 2.2–2.7 tokens per second, which rules out
  a live retrieve-then-generate design. The replacement is reviewed content served
  instantly plus short bounded generation.

The application bridge is proven on the device: the correct `armv8-a` native
library loads, the model answers in-app at benchmark speed, records persist
across restarts, and equations render offline.

## Documentation

- [Technical report (PDF)](docs/report/Technical_Report.pdf), built from [its HTML source](docs/report/technical-report.html) by `docs/report/build.sh`
- [Release notes and the readiness run](docs/RELEASE_V1.md)
- [Offline reliability test: protocol and results, 178 of 180](docs/evidence/offline-test-2026-10-28/)
- [Lesson updates on the tablet: the pop-up, the offline import, and the portal](docs/evidence/lesson-updates-2026-10-29/)
- [Accounts, sync, lesson updates and the admin portal](docs/ACCOUNTS_AND_SYNC.md), [the portal's README](admin/README.md) and [the portal in Chrome and Firefox](docs/evidence/portal-browsers/)
- [Installation guide](docs/INSTALLATION_GUIDE.md) and [tablet test checklist](docs/TABLET_TEST_CHECKLIST.md)
- [Readiness run evidence: exported records, app log, temperature](docs/evidence/v1-readiness-2026-10-19/)
- [System architecture](docs/ARCHITECTURE.md)
- [Feature map: which directory owns what, and its tests](docs/feature-map.md)
- [Feasibility findings: model selection and the grading audit](docs/FEASIBILITY_FINDINGS.md)
- [Benchmark kit](bench/README.md) and [throughput findings](bench/results/THROUGHPUT_FINDINGS.md)
