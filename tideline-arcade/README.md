# Tideline - Arcade Fleet Command

Tideline is a browser based naval shooter built with React, TypeScript and PixiJS. Matches and options run locally. Ranking and match history use REST shaped endpoints intercepted by MSW and persisted in the browser.

## Requirements

- Node.js 20.19+ or 22.12+
- pnpm 10.10.0 (the project pins this version through Corepack)
- Chromium for Playwright E2E runs

## Setup

```sh
corepack enable
corepack prepare pnpm@10.10.0 --activate
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite. No account, API key, or environment file is required. MSW starts before React and also serves in production builds so the ranking and history work on a static host.

## Commands

| Command                                       | Purpose                                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                    | Start the development server                                                                                  |
| `pnpm build`                                  | Type check and create an optimized static build in `dist/`                                                    |
| `pnpm preview`                                | Serve the production build locally                                                                            |
| `pnpm lint`                                   | Run Oxlint                                                                                                    |
| `pnpm typecheck`                              | Run strict TypeScript checks                                                                                  |
| `pnpm exec playwright install chromium`       | Install the browser once                                                                                      |
| `pnpm test:e2e`                               | Run the Playwright suite in desktop and mobile Chromium                                                       |
| `pnpm test:e2e -- --project=chromium-desktop` | Run the desktop project only                                                                                  |
| `pnpm test:e2e -- --project=chromium-mobile`  | Run the mobile project only                                                                                   |
| `pnpm test:e2e:report`                        | Open the HTML report from the last run                                                                        |
| `pnpm profile`                                | Build optimized output, run the 3-minute Chromium profile and write memory/performance evidence to `reports/` |

Playwright writes the HTML report and traces/screenshots for failures to `reports/e2e-html/` and `reports/e2e-artifacts/`; versioned image baselines live in `tests/e2e/game.spec.ts-snapshots/`. The profile command intentionally takes about three minutes plus browser startup; it tests the production preview at 1440×900. Post-GC heap samples cover five start/play/abandon cycles. GPU and whole-process memory are outside the browser heap metric.

## Controls

| Action          | Keyboard               | Touch                            |
| --------------- | ---------------------- | -------------------------------- |
| Sail forward    | `W` or `↑`             | Hold the up control              |
| Turn            | `A` / `D` or `←` / `→` | Hold the left or right control   |
| Bow cannon      | `Space`                | Hold the center cannon control   |
| Left broadside  | `J`                    | Hold the left broadside control  |
| Right broadside | `K`                    | Hold the right broadside control |
| Pause / resume  | `Esc`                  | Pause and resume buttons         |

Movement and weapons can be held together. The mobile layout supports landscape and adapts to portrait with a rotate hint; it does not change simulation or collision rules.

## Gameplay and options

Options exposes **Game session time** (60–180 seconds in 15-second steps), **Enemy spawn time** (1–30 seconds), and a persistent **Game sound** toggle. The spawn interval is an integer in seconds: shorter intervals create denser waves, while 30 seconds is the slowest supported setting. Each match receives a copied, typed configuration snapshot.

The balance constants live in `src/game/config.ts`. Chasers pursue and explode on hull contact. Shooters approach to their configured range, then fire aimed projectiles. A bow hit is worth 1 point when it sinks an enemy; a chaser that collides with the player awards no points. Islands block ships and projectiles. Round time counts active simulation time only.

## Ranking, history and local data

The typed contracts are in `src/data/contracts.ts`. Axios calls `/api/ranking`, `/api/history` and `/api/matches`; TanStack Query handles cache, loading, refresh, retries and invalidation. The MSW handlers are in `src/data/handlers.ts` and are shared by the development and published demo. Confirmed records and pending submissions use local storage.

Each result gets a stable `matchId` before its first POST. A timeout leaves the record in the pending outbox. Repeating a POST returns the already stored record, so retrying or refreshing does not create a second ranking/history row. A new match is available while a previous result is pending. Leaving a live match abandons it and does not submit it.

Ranking compares records with the same session-time and spawn-interval pair. Ties sort by score descending, then earliest play date, player ID and match ID. Other captains come from `src/data/fixtures.ts`.

## Network scenarios

Open **Options → Network scenarios** to select a response scenario and a deterministic latency seed.

| Scenario                                 | Reproduction                                                                            |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| Normal service                           | Successful queries and submissions                                                      |
| Empty lists                              | Both list endpoints return empty pages                                                  |
| Slow service                             | List and submit responses take 900 ms                                                   |
| Variable latency                         | Seeded delays vary by request and may finish out of order                               |
| Out-of-order responses                   | Ranking page 1 waits 1.4 seconds while page 2 returns in 80 ms                          |
| Request timeout / Connection unavailable | Query latency exceeds the Axios timeout; the query retries once                         |
| HTTP 400 / HTTP 500                      | All API resources return a client or server error                                       |
| Ranking error / History error            | Fail only the selected list endpoint                                                    |
| Post timeout after save                  | Finish a match, wait for its local pending status, switch to Normal service, then retry |
| Service unavailable                      | Finish a match while unavailable, switch to Normal service, then retry                  |

**Restore initial demo state** clears saved mock records and pending records, restores the normal scenario and returns the fixtures. **Reset local game data** also restores the gameplay options and clears the last result. Network failures never block starting a match or opening Options.

## Testing

The E2E tests start each browser context with isolated local storage and exercise the actual keyboard/touch controls and simulation. In development, the test clock can be enabled with `?e2e=1`; the special asset retry case also uses `?asset-failure=once`. These hooks are compiled out of the regular production build. E2E coverage includes options and sound preference persistence, texture retry, movement and island collision, both weapons, cooldowns, enemy types, scoring, death and time results, pause/focus, abandonment, pagination, API errors, pending recovery, idempotency, deterministic out-of-order responses and desktop/mobile layouts.

Run `pnpm profile` for an optimized-build 180-second match and five lifecycle memory cycles. The profiling URL raises only the test player's health to keep the match alive for the full measurement; this fixture is documented in the generated report. The generated `reports/performance.md` and `.json` record frame timing, entity counts and environment details; inspect the limitations section before comparing results across machines.

The repository's asset source and known license status are recorded in `LICENSES.md`. See `ARCHITECTURE.md` for lifecycle, collision, cache and persistence decisions.

## Static hosting

The optimized output is `dist/`. `vercel.json` provides SPA fallback routing for Vercel, and `public/_redirects` provides the same fallback for Netlify and Cloudflare Pages. The host must serve the site over HTTPS (or localhost) so the MSW service worker can register. The published build has no dependency on a private API.
