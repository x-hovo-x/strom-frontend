# Electrician — Build Your Smart Home

Educational circuit laboratory built on the existing vanilla JavaScript/Vite frontend and Spring Boot/MongoDB backend. The campaign, circuit laboratory and smart-home builder are the single application experience.

## Run locally

Use a current Node.js 22 LTS installation and Java 21 for the backend.

```sh
npm ci
npm run dev
```

Open `http://localhost:5173`. Vite forwards `/api` requests to the existing backend at `http://localhost:8080`. Guests can play missions 1–5 with local progress and drafts. Mission 6 and later, the laboratory, smart-home builder and advanced experiments require a verified account. Guest work remains on the device while registering and is merged into the account after sign-in.

```sh
cd ../backend
./gradlew bootRun
```

Configure MongoDB and JWT as described in the backend README. Email confirmation also needs Resend's HTTPS API key, a verified sender address, and the public frontend URL; see the backend README for the backend-only environment variables. Do not copy production credentials into frontend environment files. For a separately hosted API, set the public build-time `VITE_API_URL`; the default same-origin deployment needs no frontend environment variable.

## Implemented modules

- `src/game/app.js` and `src/game/progress-view.js`: campaign navigation, results, account integration and a progress dashboard with chapter completion, best records and recent attempts. Dialogs keep keyboard focus inside, make the background inert, and return focus when closed; chapter tabs support arrow keys, Home and End.
- `src/game/learning-view.js`: contextual wiring/current-meter/voltage-meter guides with live circuit status; guides are dismissible and can be reopened without changing the learner's design.
- `src/game/editor.js` and `src/game/wire-routing.js`: SVG component library, pointer/touch editing, actual terminal connections, movement, rotation, pan/zoom and measurements. Automatic wire paths leave terminals outward and route around rotated component cards when possible; wire strokes draw above cards with a contrasting outline, while interactive terminals remain on top. This keeps accidental connections such as a battery connected to itself visible and selectable. Tap **Add** or press its button from the keyboard to place a component at the visible workspace center; on touch devices, the separate drag handle keeps the rest of the library scrollable and previews valid drops in the workspace. Press `Esc`, cancel the pointer gesture, or navigate away to cancel placement; rerenders clean up active gestures. Coordinates and component count are bounded. Select a wire to highlight its two connected terminals; drag an endpoint directly to another terminal or click the endpoint and then its destination to reconnect it without deleting the wire. Reconnection preserves the wire ID, route points and branching behavior, is undoable, and rejects duplicate connections. Add, drag, nudge, remove or reset up to 32 bend points; points affect only the visual route, persist with saved designs, and never connect crossing wires. Canceled drags do not enter history; completed moves, insertion and removal can be undone/redone. Wires can also be deleted from the inspector or with Delete, keyboard focus survives editor rerenders, and referenced parts show consistent labels.
- `src/game/simulation-view.js`: localized live/paused circuit totals, signed readings for the selected component, solver fault and grouped warning explanations, plus accessible links to affected components. Failed solves never display placeholder values; stopped simulations prompt the student to start.
- `src/game/experiments-view.js` and `src/physics/experiments.js`: separate, localized RC/RL, induction, ideal transformer, motor and finite solar-storage activities with bounded controls, live readings and plots. These experiments never alter the circuit or campaign result.
- `src/game/state.js`: undo/redo history, account-isolated local persistence, drafts and deduplicated recent attempt summaries. Circuit structure checks live in the pure `src/game/circuit-validation.js` module, re-exported by `state.js` for existing frontend callers.
- `src/game/designs.js`: shared save/import validation, explicit circuit/home modes and cloud merging that preserves pending local edits.
- `src/game/locales.js`: centralized German, English and Russian UI translations, browser-language detection and persisted selection. Language switching preserves the active circuit and history.
- `src/game/catalog.json`: localized component definitions, including the circuit breaker and configurable DC multimeter.
- `src/game/campaign.json`: editable import/export source for 100 levels across the ten-chapter sequence. Runtime campaign content is loaded from the backend database through `GET /api/game/content`; it is cached locally only after a validated server publication.
- `src/game/mission-activities.js` and `scripts/update-mission-activities.mjs`: the three required task stages for every mission, with deterministic repair faults and localized calculation data.
- `scripts/learning-hints.mjs`: repeatable authoring helper for localized progressive hints; published lessons are edited through `/admin`.
- `src/physics/solver.js`: pure DC solver, reused by the backend for authoritative circuit validation; advanced effects remain isolated in the experiment module described above.
- `scripts/align-campaign.mjs`: repeatable authoring migration for curriculum labels, references, revised levels 58–90 and component unlocks; it preserves level IDs and the separate smart-home missions 91–100.
- `scripts/review-campaign.mjs`: repeatable authoring corrections for calculation prompts, property-name leakage and safety/model wording before campaign import.
- `scripts/update-opening-progression.mjs`: repeatable content update for the first six required missions, optional number-practice missions 7–10, and the next required mission unlock.
- `src/game/home-model.js` (re-exported by `home.js`) and `home-view-v2.js` (re-exported by `home-view.js`): seven-room smart-home construction with installed motion/light/temperature/door/window sensors, controllers, explicit signal links and device-bound automation. Room inputs are independent; doors and windows are separate. Missing paths remain visible and cannot activate devices. Older shared-environment rules are deterministically upgraded in memory when drafts or saves are loaded; stored MongoDB documents are not rewritten.

Each of the three activities in a published mission has its own three progressive, localized hints. Hints are revealed one at a time, saved with the activity draft, and never bypass build, repair, or calculation validation. Campaigns already published without activity data retain their existing lesson flow until an administrator imports and republishes the new campaign. Home-mission feedback uses the same room-specific scenarios as completion and points out missing devices, disconnected signal paths, incorrect on/off behavior, absent room lights or ineffective energy sources.

Every mission has three required activities: **connect/build**, **find and repair a real fault**, and **calculate** a value tied to the chapter topic. The learner's working design is preserved between stages; the repair activity starts from that checked design with one mission-breaking wire, switch, component, signal, rule, or device fault. The final result is not awarded until the Java backend revalidates the original build, the faulted and repaired designs, and the calculation answer.

Calculation prompts, formulas, answers, tolerances, units and progressive hints are localized in `activities.calculate`. They range from Ohm's law and series/parallel networks to power, energy, protection, LED/transistor models, Faraday induction, transformer ratios and home energy use. After the learner requests the first calculation hint, `src/game/calculation-help.js` shows the lesson's existing formula, localized symbol/unit definitions and a topic-specific clue; multi-step problems also show intermediate relationships. This is interface guidance, so existing published lessons need no database update or republish. Advanced induction/AC/storage calculations are clearly identified as simplified teaching scenarios; the DC circuit solver does not simulate those dynamics. Answers accept a decimal point or comma. To regenerate all activity text deterministically after editing the authoring script, run `npm run update:mission-activities`; then review and import/publish the resulting `src/game/campaign.json` through `/admin`. The published database campaign remains authoritative; deploying code does not replace it.

The campaign review script remains repeatable and can be run with `npm run review:campaign`; after editorial review, campaign changes are imported and published through the admin page.

The opening required path remains intentionally varied: make light, repair a partly wired loop, prove a series switch turns the lamp both on and off, predict current, measure it, and design for a target. Every mission—including optional practice—now adds its own build, repair and calculation activities. Hints reveal the method progressively but do not bypass answer validation. Published campaign content is database-owned, so an administrator must import the updated `src/game/campaign.json` and publish it in `/admin` for the revised tasks to appear in the live game; existing progress and IDs remain intact.

The client evaluates circuits immediately for interactive feedback, but activity checks do not award progress individually. After all three activities pass, authenticated results submit the three evidence records to `/api/game/results`; Java revalidates them and calculates stars/XP. Guest completion requires the public, non-persisting `/api/game/validate` check to succeed. A validation/network failure preserves the student's work and does not award completion. Simulation starts, language changes and navigation do not count as result attempts.

Each level retains its attempt count, recorded hint-use total, best successful duration, first completion time, maximum earned stars/XP and the minimum hints used on a successful run. Up to 30 recent attempt summaries are stored per level; they contain outcome, time, hints and score metadata, not circuit snapshots. Older progress records remain valid: unavailable historical attempts or incomplete hint totals are shown as unavailable rather than reconstructed. Home-mission efficiency credit requires that no individual device, signal connection or rule can be removed while still passing the same mission scenarios. The check is per-item and evaluates task scope—not real building quality or overall energy optimization; unusually large home designs receive no efficiency credit until simplified. Circuit missions retain their existing component-count efficiency check.

Open a named design to update it with **Save changes**, or choose **Save a copy**. Saves and deletions queue locally when offline, and the header's sync button retries pending operations. Pending local edits take precedence over a cloud refresh. A stable client identifier prevents duplicate cloud saves when an upload succeeds but its response is lost. Guest designs are carried into each account once on this device, so signing in again does not restore deleted copies or overwrite later account edits. JSON exports include the workspace mode so house designs reopen in the house builder; previous exports remain importable.

### Backend API

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /api/game/campaign` | Public | Published level definitions; returns `503` until an admin publishes the first campaign |
| `GET /api/game/campaign/{id}` | Public | One published level definition |
| `GET /api/game/content` | Public | Published chapters, translations, references and levels with database revision |
| `GET /api/game/components` | Public | Component catalog |
| `POST /api/game/validate` | Public | Non-persisting validation of one activity or the complete three-activity set; guests are limited to missions 1–5 |
| `GET`, `PUT /api/game/settings` | Authenticated | Language preference `{language: "de"\|"en"\|"ru"}` |
| `GET /api/game/progress` | Authenticated | Own campaign progress |
| `POST /api/game/results` | Authenticated | Revalidate all three activity evidence records, enforce prerequisites, and compute stars/XP server-side |
| `GET`, `POST /api/game/circuits` | Authenticated | List/create/update own saved designs |
| `DELETE /api/game/circuits/{id}` | Authenticated | Delete an owned design |
| `POST /api/auth/register` | Public | Create a pending account; accepts username, password, email, display name and language, but does not issue a session |
| `POST /api/auth/verify` | Public | Consume a single-use, expiring email-confirmation token |
| `POST /api/auth/verification/resend` | Public | Resend to a pending account with username/password; one-minute cooldown |
| `POST /api/auth/email/attach` | Public | Add an email to an existing unverified account using its username/password |
| `POST /api/auth/login` | Public | Issue a session only after email verification |
| `GET /api/admin/campaign` | ADMIN | Read the published campaign and revision, or revision 0 before first publication |
| `PUT /api/admin/campaign` | ADMIN | Validate and atomically publish campaign content using `{expectedRevision, content}` |
| `POST /api/admin/campaign/preview` | ADMIN | Preview one draft activity (connect, repair, or calculation) without publishing or saving progress |

To provision the first administrator, register and verify a normal account, then temporarily set `BOOTSTRAP_ADMIN_EMAIL` on the backend to that verified email and restart it. The startup bootstrap adds `ADMIN` only to that existing verified account; it does not create an account. Remove the environment variable and restart again after promotion. At `/admin`, sign in and import `src/game/campaign.json` as a draft if no campaign has been published. The editor provides searchable chapter/mission navigation, localized content and hint fields, a visual starter circuit/home editor, readable objective/settings forms, and a student preview checked by the Java backend. Drafts are stored per administrator in that browser; publication always confirms the changed content and uses the expected database revision. JSON import/export remains under **Advanced**. No public registration field or API request can grant the admin role.

`POST /api/game/validate` enforces the same guest boundary as the UI: guests may validate only missions 1–5. The backend checks verification status on each JWT-authenticated request, so old sessions from unverified accounts cannot bypass registration.

Circuit saves accept optional `clientId` (1–80 letters, digits, `_` or `-`) and `mode` (`circuit` or `home`). Repeating a create with the same account and `clientId` updates the same document. For queued deletions whose create response was lost, `{id}` can also be the original `local_…` client identifier. These fields are additive; existing save payloads remain supported.

The Java backend runs typed Java circuit, campaign and smart-home validators; it does not execute JavaScript for validation. The browser keeps the solver for immediate measurements and visualization, while explicit Check actions call `POST /api/game/validate` and use the backend's completion and score response. The combined Docker deployment packages the built frontend as static assets so Spring can serve the UI. Saves are limited to 25 per account, 150 circuit components and 400 wires per design, with payload and structural checks. Unfinished and electrically faulty designs may be saved; saving is not level completion.

Campaign publication uses the separate `game_campaign` collection. Existing `game_levels`, `level_progress`, and `sandbox_boards` collections are not deleted or rewritten. Campaign startup seeding and automatic content updates have been removed: an authorized admin explicitly imports/publishes the initial campaign at `/admin`, and later edits use a revision check to prevent overwriting concurrent changes. Progress and saved circuits are unaffected by publication.

## Local integration verification

Run the backend against a disposable MongoDB database with a temporary Base64 JWT secret and throwaway accounts; never reuse production credentials or data. Local API smoke checks verified public content/catalog delivery, authoritative circuit completion and retry deduplication, account-scoped language and saved circuits, cross-account isolation, prerequisite rejection, and unauthenticated `401` responses. Playwright also checks circuit completion, language/state persistence, editing and saving, sensor-controller-actuator construction, admin role gating/publication and horizontal overflow at 390, 768 and 1440 pixels. These local checks do not verify a real network outage/reconnect cycle, staging, or Render deployment.

## Repeatable QA

Run from the frontend directory:

```sh
npm test
npm run test:browser
npm run build
```

The frontend tests use Node's built-in test runner. Playwright starts Vite and runs the browser scenarios. Backend tests exercise typed Java validation and API behavior; the Spring context test needs a reachable MongoDB. One disposable local database can be started without mounting the existing persistent compose volume:

```sh
docker run --detach --rm --name strom-qa-mongo --publish 127.0.0.1:27019:27017 mongo:7
until docker exec strom-qa-mongo mongosh --quiet --eval 'db.runCommand({ping:1}).ok' | awk '$1 == 1 {ready=1} END {exit !ready}'; do sleep 1; done
cd ../backend
MONGODB_URI=mongodb://127.0.0.1:27019/strom_qa \
JWT_SECRET=MTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTI= \
./gradlew clean test bootJar
docker stop strom-qa-mongo
```

Build and smoke-test the production image from the parent `strom` directory, on a separate temporary network and database:

```sh
docker network create strom-qa
docker run --detach --rm --name strom-qa-mongo --network strom-qa mongo:7
until docker exec strom-qa-mongo mongosh --quiet --eval 'db.runCommand({ping:1}).ok' | awk '$1 == 1 {ready=1} END {exit !ready}'; do sleep 1; done
docker build --tag electrician-qa --file Dockerfile .
docker run --detach --rm --name strom-qa-app --network strom-qa --publish 127.0.0.1:8088:8080 \
  --env MONGODB_URI=mongodb://strom-qa-mongo:27017/strom_qa \
  --env JWT_SECRET=MTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTI= electrician-qa
until curl --fail --silent http://127.0.0.1:8088/api/health; do sleep 2; done
curl --fail http://127.0.0.1:8088/api/health
curl --fail http://127.0.0.1:8088/api/game/components
docker stop strom-qa-app strom-qa-mongo
docker network rm strom-qa
```

Also verify at least one authenticated save/result and account-ownership check before release. If a command fails, stop and remove only the QA containers/network created for it. Never attach these checks to the persistent `strom-mongo` volume or a production database. Render staging and production should be checked separately after reviewing their environment configuration and using a non-production database.

## Build and deployment

```sh
npm run build
npm run preview
```

The parent `Dockerfile` supports the combined deployment from the `strom` directory: it embeds the Vite output and checks that the backend's committed catalog snapshot matches the frontend sources. For a backend-only deployment (for example, Render with `backend` as its root directory), export the catalog whenever its frontend source changes:

```sh
npm run sync:backend-engine
npm run check:backend-engine
```

Commit the generated file under `backend/src/main/resources/game-engine` with catalog changes. Only `catalog.json` is exported as a backend runtime resource; no campaign JSON snapshots or JavaScript are included. The backend Dockerfile builds using only the backend directory as its context. Gradle compares the exported catalog with `../frontend/src` when the sibling frontend is available; a standalone backend checkout uses the committed catalog snapshot. See `backend/README.md` for campaign publication and admin bootstrap details.

No production deployment or destructive database migration is performed by running the frontend build. The retired workshop routes are no longer served. Existing `level_progress`, `sandbox_boards` and `legacy_levels` MongoDB collections are left untouched and are not used by the current application; campaign data, progress and saved circuits use the separate `game_*` collections. Never overwrite production environment variables or delete existing data to install the campaign.

Email verification adds optional user fields and a sparse unique email index; existing accounts and progress are preserved. Pending accounts receive no JWT until verification. Configure `RESEND_API_KEY`, `EMAIL_FROM`, and `APP_PUBLIC_URL` on the backend deployment only. Without Resend configuration, registration remains pending and the UI clearly reports that delivery is unavailable; there is no development auto-verification path. Confirmation links use a URL fragment and only verify after the frontend explicitly posts the token, so mail link scanners do not consume it. See `backend/README.md` for setup details.

## Scientific scope and remaining work

The campaign sequence now follows the requested progression: first circuits; voltage/current; resistance and Ohm's law; series; parallel; combined networks and energy; low-voltage distribution and safety; semiconductors and sensors; electromagnetism and energy-generation models; smart home. Lessons are labeled as core curriculum topics, additional physics or engineering enrichment rather than claiming universal coverage across Bavarian school types. Official LehrplanPLUS and ISB references are shown in the campaign and level details.

The laboratory calculates steady-state DC networks: voltage sources, resistance, series/parallel/combined circuits, measurement and power, switches, short circuits, fuses/breakers and simplified semiconductor/control models. The configurable multimeter models voltage input resistance, a current shunt, and range-overload warnings; it does not model AC modes, instrument fuses or accuracy. Circuit breakers trip immediately above their configured rating; they do not have time-current curves or persistent mechanical state. Bulbs use constant resistance; LED brightness is illustrative. Redundant ideal-wire loops have no unique wire-current distribution, so those wires do not show directional flow animation.

The circuit solver remains steady-state DC, so capacitors and transformers remain open branches there. Separate experiments now teach exact first-order RC/RL charging and decay, Faraday induction for an ideal rotating coil (mechanical work is required), ideal 50 Hz transformer RMS ratios (steady DC produces no secondary voltage), a simplified linear DC motor, and solar/storage energy balance. Storage uses a configurable time scale, 90% charge/discharge efficiency and a 500 W limit; it does not model electrochemistry, aging, switching transients, magnetic saturation, real motor commutation or losses beyond those stated. These are isolated lesson models, not network components or validated level results. The smart home is a logical, fixed-load automation simulation rather than mains wiring or thermal dynamics. Sensor-to-controller-to-device links are explicit; inputs are room-specific, while the security arm switch and solar level are house-wide. Storage has a fixed reserve and discharge limit but no time-varying state of charge. All safety lessons use virtual low voltage and are not instructions for real electrical installations.

The chapter sequence, safety/measurement lessons and core/additional/enrichment labels have been aligned to the brief; detailed curriculum review by Bavarian school type and human editorial review of all 100 missions remain follow-ups. Existing component unlocks are applied by the campaign library; the free laboratory exposes all components for experimentation. Achievements are currently derived from persisted progress rather than a separate achievement ledger. Full installable offline/PWA caching is not implemented.

Automated frontend, browser, and backend checks run locally as documented above. Responsive browser assertions cover narrow, tablet and desktop viewport widths, but do not replace hands-on touch, screen-reader, keyboard and accessibility review. No Render staging or production deployment was performed; configure the Resend API key, verified sender, and public URL in staging and verify delivery before release.