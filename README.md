# ASBR ULTIMATE

An unofficial, private companion for **JoJo's Bizarre Adventure: All-Star Battle R**, built for one friend group.

It does **not** simulate the game. It runs beside it — on a phone, a laptop, or the TV — and handles the parts that always turn into an argument: who gets which fighters, whose turn it is to ban, what the score actually is, and who has been quietly dodging whom for three weeks.

Everyone opening the link joins the same board. There is no login, no host, and no "waiting for player 2". Whoever taps first starts the session; every other screen follows along live.

> Unofficial friend-group companion. Not affiliated with, endorsed by, or connected to Bandai Namco or CyberConnect2. No official assets, logos, audio, or voice lines are used — the sound effects are synthesised at runtime with the Web Audio API, and the visual identity is original.

---

## Smallest possible setup

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

That's genuinely it. There is **no `.env.local` to create** — the Supabase URL and anon key ship as defaults in `lib/supabase/credentials.ts`. That key is a public browser key by design; this app has no accounts and no private data, so there is nothing for it to protect.

### The one manual step

An anon browser key cannot create PostgreSQL tables, policies, or Realtime publications. That's a database permission boundary, not a design choice. So if the Supabase project doesn't have the shared table yet, do this **once**:

1. Open the Supabase SQL editor for the project.
2. Paste the whole of [`supabase/schema.sql`](supabase/schema.sql).
3. Run it.

The app detects the missing table on startup and shows exactly this instruction with a direct link, so nobody has to go looking. The script is idempotent — running it again is safe and never destroys data.

**Status of the bundled project (`tfkxnoburevcefehhvka`) as of this build: the `shared_state` table does not exist yet.** PostgREST answers `PGRST205 — Could not find the table 'public.shared_state'`. Run the script once and everything works; until then the app loads, renders, and shows the setup notice instead of pretending to be connected.

The script also leaves the previous tracker's `players`, `matches`, and `collections` rows completely untouched. ASBR ULTIMATE only reads and writes keys prefixed `asbr:v2:event:main:`, so the old data stays intact and recoverable.

### Pointing at a different Supabase project

Both variables are optional overrides:

```bash
cp .env.example .env.local
```

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```

Never put a service-role key here. Nothing in this app needs one.

---

## Deploying

Free tiers are the target — Vercel plus Supabase, nothing else.

1. Push the repo to GitHub.
2. Import it on Vercel. Framework detection handles the rest; the default build command is correct.
3. Set no environment variables (or set the two `NEXT_PUBLIC_*` ones if you forked the database).
4. Deploy, then share the URL with the group.

There is no server to run, no cron, no queue, no edge function, and no paid API. The whole backend is one Postgres table.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit`, strict |
| `npm run test` | Vitest domain suite |
| `npm run e2e` | Playwright browser flows (needs the table to exist) |
| `npm run e2e:install` | One-time Playwright browser download |
| `npm run verify` | lint → typecheck → unit tests → build |

---

## How the shared board works

The hard part of this app isn't the randomizer — it's that six people can tap at once and every screen has to end up agreeing.

**Append-only events.** Every meaningful action is one immutable row in `shared_state`, keyed `asbr:v2:event:main:<id>`. Nothing is ever rewritten or deleted. Corrections, voids, and undos are *compensating* events that reference the original, which is why fixing a two-week-old result silently recalculates every statistic and every Elo rating that came after it.

**A pure reducer.** `domain/reducers` folds the event log into canonical state. It reads no clock, uses no randomness, and does no I/O — same events in canonical order, same state, on every device, forever. Anything derived (Elo, win rates, leaderboards, pick rates, ban rates, rivalries) is recomputed rather than stored, so it can never drift out of sync with the history it came from.

**Gap-free startup.** The engine opens the Realtime channel *first* and buffers what arrives, *then* reads the existing log (paginated — it never assumes one page of 1,000 rows is the whole history), then merges, de-duplicates, sorts canonically, and reduces. Doing it the other way round silently drops every event that lands between the fetch and the subscribe, which is exactly when two people tapping at once produces one.

**Randomness happens once.** A draw is generated on the device that pressed the button and persisted with its seed, algorithm version, frozen eligible roster, frozen tier map, and frozen settings. Every other device replays that record. Refreshing doesn't re-roll. A device that joins late doesn't re-roll. The seed also drives the ink splatter, particle placement, and card cycling, so the reveal is the same picture everywhere.

**Synchronized reveals.** The engine estimates its offset from Supabase's clock (keeping the sample with the *lowest* round-trip, not the average) and schedules dramatic moments ~1.5 s ahead on that shared clock. Each device computes where in the timeline it is. Arrive late and you jump to the right frame — or straight to the finished result if it's over. Skipping is purely local and writes nothing.

**Losing a race is a real outcome.** Events can carry an `expectedRevision`; the reducer drops any that lost, and the originating device is told *"Another action reached the board first."* Draft picks, bans, and battle results each have their own guards on top of that. This is a consistency mechanism, not a permission system — every device has equal control by design.

**Connection states:** `CONNECTING · LIVE · SAVING · RESYNCING · OFFLINE · ERROR`. Offline shows the last known board and pauses shared writes rather than inventing local results that would contradict everyone else the moment the connection returned.

---

## The modes

Seven, and only seven.

| Mode | Shape |
| --- | --- |
| **Team Battle** | The default. Two players, three fighters each. Draw → tap winners → done. |
| **Community Ranked** | Six bans (A–B–B–A–A–B), best-of-5, first to three. The only mode that moves Elo. |
| **Better Team Battle** | 2v2 / 3v3 / 4v4 human teams. One best-of-3 fixture per pairing, one team point each. |
| **Draft Arena** | Six face-up fighters, one shared pool, A–B–B–A–A–B snake draft. |
| **Part War** | One JoJo Part against another. |
| **Hero vs Villain** | Three heroes against three villains, with editable alignments. |
| **Mirror** | Both players get the identical three fighters. |

Both real ASBR Team Battle structures are supported throughout:

- **Total Points** — three fixed slot-vs-slot matchups, one point each. All three are played, which is what makes a 3–0 possible; the app records exactly which fighter beat which.
- **Knockout** — the loser is eliminated and the winner stays on, until one side has lost everyone. The chronological defeat chain is stored.

Players, history, statistics, roster editing, and settings are sections, not modes.

---

## The three randomizers

Every result records its algorithm, version, seed, eligible roster, tier snapshot, and settings snapshot — so any draw can be re-derived and audited months later.

### Balanced (default)

Shuffle the *whole* eligible pool uniformly, take six, then enumerate every 3-v-3 split of those six and pick the one with the smallest power gap, breaking ties at random.

The part people get wrong: **tiers do not change who appears.** Every eligible fighter is equally likely to be among the six — tiers only decide how those six are *divided*. Balanced never makes strong fighters rarer, it just stops one player getting all of them. There's a unit test that measures this against the real roster.

### Chaos

Shuffle, deal, flip a coin for who gets which half. No power balancing, no tier weighting, no pity, no loss-streak help, no player history. Lopsided teams are the point.

### Comeback

The successor to the old tracker's "Resonance" pity system, with three deliberate changes.

**1. Tier-first.** The old version weighted every individual fighter (OP 2, VS 4, S 14, N 50, Bad 90, VBad 70). Against the roster of the time that produced these whole-tier odds:

| Tier | Baseline |
| --- | ---: |
| Overpowered | 1.079% |
| Very Strong | 8.273% |
| Strong | 21.403% |
| Normal | 40.468% |
| Bad | 16.187% |
| Very Bad | 12.590% |

Those percentages are preserved exactly — but they're now applied by picking a *tier* first and then a fighter uniformly inside it. Under the old scheme the advertised odds silently moved whenever a fighter was reclassified or filtered out. Now they don't.

**2. Transparent.** Every number that shaped a draw is shown: the exact odds used, both luck meters, the loss-streak bonus, and whether the guarantee fired or why it couldn't.

**3. Fair order.** Draws interleave between players with a randomized first pick, so player 1 can't systematically eat the scarce fighters.

The mechanics:

```
adjustedWeight = baseTierProbability × luckMultiplier × lossStreakMultiplier
```

normalized across only the tiers that still contain an eligible fighter. Meters exist for Strong, Very Strong, and Overpowered (boost 0.06 / 0.10 / 0.05 per point; gain 2.0 / 3.0 / 1.6 on a miss; cap 60). After an accepted team:

```
bestPower = strongest fighter in the team
severity  = max(0.35, 1 + (3 − bestPower) × 0.5)
```

Hit a protected tier and its meter drops to 15% of its value; miss it and it charges by `gain × severity`. At 42 on the Very Strong meter a guarantee arms — and if *both* players are charged, a qualifying fighter is reserved for each **before** any ordinary slot is filled, scarcer side served first. If filters make it impossible, the meter is kept and the panel says why. A filter is never broken to satisfy a guarantee.

Consecutive losses add `+10% / +7% / +3%` per loss to the three protected tiers, capped at three.

**Pity and the collection only move on an *accepted* draw.** Previewing, rerolling, refreshing, or replaying an animation cannot farm either — there are tests specifically for this.

Every one of these numbers is editable under Settings → Comeback randomizer, with Restore Defaults.

---

## Power tiers

The group's own ratings, restored exactly from the old tracker. **Not** a competitive tier list.

| Stored | Label | Power |
| ---: | --- | ---: |
| 1 | Overpowered | 6 |
| 3 | Very Strong | 5 |
| 5 | Strong | 4 |
| 7 | Normal | 3 |
| 9 | Bad | 2 |
| 10 | Very Bad | 1 |

Every tier carries four redundant cues — colour, glyph, badge silhouette, and the written label — so meaning never depends on colour perception alone.

Edit them by dragging between six lanes in **Roster & Tiers** (or tapping a fighter then a lane, which works better on a phone). Changes sync immediately but only affect *future* draws: every session freezes the tier map it started with, so editing tiers can't rewrite history. "Restore previous defaults" puts everything back.

---

## The roster

All **60** fighters, including **Baoh** — the old tracker's JSON had 59 and was missing him entirely. He's a guest from another Araki manga, so he belongs to no Part and never appears in Part War.

Ownership groups follow the game's real release split, so anyone who doesn't own the season passes can switch them off in one tap:

- **Paid DLC:** Risotto Nero, Rudol von Stroheim, Keicho Nijimura, Diego Brando (THE WORLD), Leone Abbacchio, Yuya Fungami, Wonder of U
- **Free update:** Weather Report, Enrico Pucci (Final)
- **Base:** everything else

**Part 8** has only two playable fighters in ASBR, so it's unavailable in Part War at a team size of three and becomes selectable at two. It is never padded with a duplicate — the app explains the reason rather than quietly breaking the rule.

`assistMetadata` is deliberately **absent** for every fighter: per-fighter Assault/Reversal use counts couldn't be verified from an authoritative source, and inventing them would be worse than omitting them. The interface degrades cleanly without them.

### Portraits

Portraits are hot-linked from the JoJo wiki CDN. Any of them can vanish, so a failed image never shows a broken-image icon — it renders a deliberate inked silhouette in that fighter's Part colours with their name and Part still legible. Focal-point metadata keeps faces in frame across phone, desktop, ultrawide, and TV crops.

**Baoh currently always renders as the silhouette.** No portrait URL for him could be verified on the CDN the rest of the roster uses, and pointing at a guessed path would just cost a 404 and a flash of empty frame — so both image fields are left unset and the silhouette draws immediately. To give him artwork later, set either `imageUrl` (a remote URL) or `localImagePath` (a file under `public/`) on his entry in `data/fighters.ts`. Nothing else needs to change.

The other 59 portrait URLs were each verified to return `200` during this build.

---

## Community Ranked rating

Labelled that way everywhere, because it has nothing to do with ASBR's official online ranking.

Classic Elo, start 1000, **K = 32**, one update per completed set:

```
expectedA = 1 / (1 + 10 ^ ((ratingB − ratingA) / 400))
newA      = round(ratingA + 32 × (actualA − expectedA))
```

Deliberately **not** margin-scaled — a 3–0 is more impressive than a 3–2 and the statistics say so, but the rating moves the same either way. A forfeit is an ordinary Ranked loss; a no-contest moves nothing; BTB never touches Elo at all.

Ratings are never stored. The whole ladder is replayed from the match log on every read, which is what makes correcting an old set fix every rating after it.

---

## Accessibility & presentation

Maximal visuals, but you must be able to read the score from the sofa.

- **Quick / Showtime** per device. Quick keeps the same polished layout with transitions compressed and no forced pauses; Showtime plays the full cinematic. Both reach identical state.
- **Reduced Motion** overrides everything, including Showtime. Screen shake toggles separately.
- Motion intensity slider, high contrast mode, TV/stream mode, fullscreen.
- Keyboard navigation with loud visible focus, 44px+ touch targets, alt text on every portrait, safe-area insets, and no high-frequency flashing.
- Every long cinematic is skippable in one tap, and skipping changes nothing shared.

**Device-local (never synced):** volume, mute, Reduced Motion, motion intensity, screen shake, high contrast, TV mode, fullscreen, scroll position. A phone can be silent with motion off while the TV runs full Showtime — and both still show the same score at the same instant.

---

## Project layout

```
app/               routes: home, play, players, history, stats, roster, settings
components/
  battle/          versus spread, score tracker, setup, victory, mode boards
  btb/ draft/ ranked/   mode-specific boards
  fighters/        portraits (with silhouette fallback), cards, tier badges, picker
  layout/          shell, nav, connection badge, presentation controls
  ui/              panels, buttons, print-texture decor
data/fighters.ts   the 60-fighter roster
domain/            PURE, no I/O, no React
  events/          event shapes, canonical ordering, merge/dedupe
  reducers/        the deterministic reducer + scoring
  randomizer/      balanced / chaos / comeback, eligibility, shortage messages
  rules/           mode rules (Part War, ranked, draft, BTB tiebreaks)
  elo/ stats/      derived-only calculations
  rng.ts tiers.ts types.ts
lib/
  supabase/        client, baked-in public credentials, error classification
  sync/            engine, shared clock, local read-cache
  store.ts actions.ts audio.ts hooks.ts
supabase/schema.sql
tests/             Vitest — 184 domain tests
e2e/               Playwright browser flows
```

`domain/` never imports from `lib/` or `components/`. That's what keeps it testable as pure functions.

---

## Tests

`npm run test` runs 184 unit tests covering seeded-RNG reproducibility, Fisher–Yates uniformity, Balanced partitioning (brute-forced against every possible split), Chaos's indifference to tiers, Comeback's tier-first selection and empty-tier renormalization, luck gain/discharge/cap, the Very Strong guarantee including both-player reservation under scarcity, filter-shortage messages, loss-streak capping, accepted-draw-only collection changes, Mirror duplication rules, draft snake order and simultaneous-pick conflicts, ranked ban order and set termination, Elo including chronological recalculation after a correction, Total Points and Knockout scoring, BTB fixture scoring and both tiebreakers, Part 8 validation, event ordering and deduplication, reducer convergence under permutation, and compensating undo/correction events.

`npm run e2e` drives real browsers (desktop Chrome and an emulated Pixel 7) through a full Team Battle, a Ranked ban phase, a six-fighter draft, BTB fixture progress, reload persistence *with identical fighters*, two contexts converging, a late device joining an active reveal, phone navigation, and a layout-viewport guard on every route.

It talks to the real shared board — that being the point — so the mutating specs need the table to exist. Without it they skip with an actionable message rather than failing noisily. **In this build the 18 shared-board specs skipped for exactly that reason; the 2 that don't need the board passed.** Run the SQL once and the rest will execute.

That layout-viewport guard exists because it caught a real bug: mobile Chrome *grows* the layout viewport to fit horizontal overflow instead of showing a scrollbar, so a single grid item refusing to shrink (grid items default to `min-width: auto`) silently rendered the entire site zoomed out on a phone — a 679px layout viewport on a 412px device. Asserting "no scrollbar" would never have caught it; asserting "layout viewport still equals device width" does.

`e2e/visibility.spec.ts` guards a second one, and it needs no shared board so it always runs. Routes were loading and then showing nothing: the wrapper around every page was a `<motion.div initial={{ opacity: 0 }}>`, so the server-rendered HTML painted invisible and only appeared once React had hydrated and Framer Motion had run an entrance. That gap is long on the heavy routes and unbounded if a bundle stalls. Every entrance that reveals persistent content is now a CSS animation (`.enter` in `globals.css`) whose final frame is the element's ordinary style, so nothing is ever waiting on JavaScript in order to be seen. The spec loads each route with JavaScript disabled — which is precisely that window, held still — and asserts the page is fully opaque.

---

## Deliberate non-goals

No authentication, roles, permissions, invite codes, rate limiting, or protected routes. No tournaments, gauntlets, King of the Hill, predictions, or challenge cards. No ORM, edge functions, second database, or custom server.

Anyone with the link can read and change the shared data. That is the intended behaviour for a private group link, and the schema comments say so plainly — don't reuse this setup for anything that needs access control.
