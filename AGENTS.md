# AGENTS.md — pomodoro_slowburn

Instructions for coding agents (Claude Code, Codex, Cursor, etc.) working in this repo.

## Product

A single-page Pomodoro timer with a GitHub-style focus heatmap. Modern, calm, minimal UI.

Layout is two stacked rows:

1. **Timer row** — set focus length and break length, start/pause/reset, show the countdown and current phase (Focus / Break).
2. **Heatmap row** — last 52 weeks of focused time, one cell per day, GitHub contribution-graph style.

Only completed (or partially completed, see below) **focus** time counts toward the heatmap. Break time never counts.

## Stack (defaults — change here if we decide otherwise)

- Vite + React + TypeScript (strict mode)
- Styling: plain CSS with design tokens as CSS custom properties (no UI kit)
- Persistence: `localStorage` only; no backend, no accounts
- Tests: Vitest for logic; no snapshot tests
- Package manager: npm
- Hosting: GitHub Pages via a GitHub Actions workflow (`.github/workflows/deploy.yml`). Vite `base` is `/pomodoro_slowburn/`.

Do not add dependencies without a clear reason. Prefer a few lines of code over a library (e.g. no date library unless date math becomes genuinely hard; no charting library for the heatmap — it is a grid of divs or SVG rects).

## Commands

```bash
npm install
npm run dev        # local dev server
npm run build      # typecheck + production build
npm run test       # vitest
npm run lint       # oxlint
```

Run `npm run build` and `npm run test` before calling a task done.

## Project structure

```
src/
  main.tsx
  App.tsx              # two-row layout
  components/
    Timer/             # settings, countdown, controls
    Heatmap/           # 52-week grid, legend, tooltip
    ThemeMenu/         # sun button + Auto/Light/Dark menu
  hooks/
    usePomodoro.ts     # wires lib/ to React state, storage, and ticking
    alerts.ts          # phase-end chime + browser notification
    useTheme.ts        # theme preference: <html data-theme> + storage
  lib/
    timer.ts           # pure timer state machine
    sessions.ts        # session record type, validation, append
    storage.ts         # localStorage load/save for settings, timer, sessions
    heatmap.ts         # day bucketing + intensity levels
    tags.ts            # tag list: defaults, add, remove/archive
    breakdown.ts       # per-tag totals + tag filter
    backup.ts          # history export/import (JSON file) + merge
    theme.ts           # theme preference type + validation
  styles/
    tokens.css         # colors, spacing, radii, fonts (dark base + light overrides)
```

Keep logic in `src/lib/` as pure, tested functions. Components stay thin.

## Domain rules

### Timer

- Settings: focus minutes (default 25, range 1–120) and break minutes (default 5, range 1–60). Persist settings.
- Toggle settings (switches in the timer row, persisted):
  - **Long breaks** (default off): every 4th break is a long break. When on, show a long-break minutes input (default 15, range 5–60).
  - **Auto-start next phase** (default off): when off, the timer stops at phase end and waits for a click.
  - **Count early stops** (default on): when on, a focus phase stopped early still records its focused time.
- All settings, including toggles, are editable only while the timer is `idle`. Disable the controls (not hide them) while a session is running or paused.
- Phases: `idle → focus → break → focus …` (with `longBreak` replacing every 4th break when enabled).
- "Skip break" ("Skip long break"), next to Stop during any break (running, paused, or waiting to start), ends the break and starts the next focus phase running right away, with the same tag. It needs an active tag, like starting focus. Without it, auto-start runs the full break.
- **Never count down by summing `setInterval` ticks.** Store the phase's `endsAt` timestamp and derive remaining time from `Date.now()`. Background tabs throttle timers; timestamps stay correct.
- Survive reloads: persist running state (`phase`, `endsAt` or `remainingMs` if paused) so a refresh resumes the timer.
- At phase end: play a short sound and, if permission granted, show a browser `Notification`. Update `document.title` with the remaining time while running.

### Sessions and storage

- On focus end (or when the user stops a focus phase early), append a session record:
  ```ts
  type FocusSession = { id: string; start: number; end: number; focusedMs: number };
  ```
- Early-stopped focus time counts only when the "Count early stops" toggle is on. Ignore sessions shorter than 1 minute either way.
- Storage key prefix: `slowburn:`. Version the stored shape (`slowburn:v1:sessions`) so migrations are possible.
- Wrap every `localStorage` access in try/catch; the app must work (without history) if storage is unavailable.
- History is per browser and per origin. Settings has a "History" row (under "Count early stops") with Export (downloads `slowburn-backup-YYYY-MM-DD.json` holding sessions + tags) and Import (merges a backup file). Import never deletes: sessions dedupe by id, tags match by id then by name, existing tags keep their local name and archived state. Like other settings, export/import are disabled (greyed out) while the timer runs.

### Tags

- Each focus session carries one optional tag (`tag: string | null`, the tag's id). Defaults: Study, Reading, Research, Teaching. Users can add and delete tags.
- A tag is required to start a focus phase (from idle or between phases). "Start focus" stays disabled with a hint until an active tag is selected; `start()` also refuses. Starting a break or resuming a paused phase needs no tag.
- The tag lives on the timer state. A focus phase records the tag selected when it started; the tag can change only while idle or waiting between phases, never mid-phase. Stopping keeps the tag selected for next time.
- Deleting a tag that any session uses (or that the running phase will record) archives it: hidden from the picker, still shown in the breakdown. Re-adding the same name restores it.
- Sessions from before tags existed load as untagged. Unknown tag ids count as untagged. Untagged sessions are kept in storage but not shown anywhere.
- Storage key: `slowburn:v1:tags`. No stored key means first run, which gets the defaults.

### Breakdown and filter

- Under the heatmap, a "By tag" list shows each tag's focus time over the same 52-week window as the heatmap, most first, with a relative bar, duration, streak, and share. Untagged time (legacy sessions, unknown tag ids) is not listed and does not count toward the heatmap, its headline, or "focused today"; shares are of tagged time. The data stays in storage.
- Streaks: consecutive local days with at least 1 minute of that tag (the same rule that colors a heatmap square). The current streak counts back from today, or from yesterday if today has nothing yet, so it isn't broken until a full day is missed. Also show the longest streak ever.
- Selecting a row filters the heatmap to that tag (headline becomes "N hours of <Tag> in the last year"); selecting it again, or "Show all tags", clears it. One tag at a time. The filter is not persisted.

### Heatmap

- 53 columns × 7 rows (weeks × weekdays), ending at today, weeks start on Sunday (match GitHub).
- Bucket sessions by the **user's local calendar day** of the session start. A session spanning midnight is split across both days.
- Intensity: 5 levels (0 = none, 1–4), scaled to the busiest day in the visible window (like GitHub): levels 1–4 cover (0, ¼], (¼, ½], (½, ¾] and (¾, 1] of that day's focus time, so the busiest day is always level 4. A day needs at least 1 minute to be colored at all. When a tag filter is on, the max is that tag's busiest day.
- Month labels across the top, weekday labels (Mon/Wed/Fri) on the left, a "Less ▢▢▢▢▢ More" legend, and a headline like "412 sessions across 213 days in the last year" (sessions started in the window; days with a colored square). Filtered: "86 Teaching sessions across 54 days in the last year".
- Hover/focus on a cell shows a tooltip: date + focused time (e.g. "Nov 15, 2026 — 2h 05m").
- Cells are keyboard-focusable and have `aria-label`s.
- Clicking a cell (or Enter/Space on it) selects that day and lists its sessions under the grid (time range, tag, duration, Delete), honoring the tag filter; a midnight-spanning session shows on both days. Selecting it again or "Close" hides the list. Delete asks for confirmation and removes the record for good (a later Import of an older backup brings it back). Editing sessions is not supported yet.

## Design

- Minimalist and modern: generous whitespace, rounded cards, a large tabular-numeral countdown, no decoration that doesn't carry meaning.
- Themes: Auto (follows the OS), Light, Dark; default Auto. A sun icon button in the page's top-right corner (above the settings card) opens the menu. Persisted at `slowburn:v1:theme`; `index.html` applies it before first paint. Dark: black/grey surfaces and neutral grey text. Light: off-white page, white cards, and the accent is GitHub's light-mode link blue (`#0969da`) with white text and icons on it (`--accent-ink`). All light values live in `tokens.css`.
- Black/grey (or white/grey) surfaces and neutral grey text. One accent color, GitHub's blue (`#1f6feb` dark, the selected-year background on a profile's contribution graph; `#0969da` light, the link blue), with white text and icons on it, used sparingly — primary button, active toggle, and running-phase indicator. The heatmap uses GitHub's own green contribution-graph colors (light and dark sets), not the accent.
- Suggested tokens (all colors live in `tokens.css`; components never hard-code hex values):
  ```css
  --bg: #0a0a0a;          /* page */
  --surface: #141414;     /* cards */
  --surface-2: #1f1f1f;   /* inputs, empty heatmap cells */
  --border: #2a2a2a;
  --text: #ededed;
  --text-muted: #8a8a8a;
  --accent: #1f6feb;
  --accent-ink: #ffffff;  /* text on accent */
  /* heatmap levels 0–4: GitHub contribution-graph colors */
  --heat-0: #161b22;      /* light theme: #ebedf0 */
  --heat-1: #0e4429;      /*              #9be9a8 */
  --heat-2: #006d32;      /*              #40c463 */
  --heat-3: #26a641;      /*              #30a14e */
  --heat-4: #39d353;      /*              #216e39 */
  ```
- Font: system UI stack or Inter; tabular numerals for all times.
- Locked settings: while the timer runs, the whole settings card, including History, is greyed out (dimmed + grayscale) and "Stop the timer to change settings" slides down out from under the settings card in the accent color, hand-written font (`--font-hand`: Informal Roman, falling back to Permanent Marker). It slides back up when the timer stops. The visible text is `aria-hidden`; a visually hidden live region carries the message.
- Responsive: on narrow screens the heatmap scrolls horizontally inside its card and starts scrolled to the most recent week; the page itself never scrolls sideways.
- Respect `prefers-reduced-motion`.

## Testing priorities

Test the logic, not the pixels:

- `heatmap.ts`: day bucketing, midnight-spanning sessions, DST transitions, 52-week window boundaries, max-relative levels.
- `timer.ts`: phase transitions, pause/resume, reload restoration from persisted state.
- `sessions.ts`: storage read/write, corrupted JSON, missing storage.

Use fake timers / injected `now` rather than real waiting.

## Conventions

- TypeScript strict; no `any` without a comment explaining why.
- Functions take `now: number` as a parameter where time matters, so they are testable.
- Small commits with conventional prefixes (`feat:`, `fix:`, `chore:`, `test:`, `docs:`).
- Do not commit or push unless asked.

## Out of scope (for now)

Accounts, sync, backend, task lists, multiple tags per session, tag colors, configurable long-break interval, statistics beyond the heatmap. Add to this list or move items into scope deliberately.
