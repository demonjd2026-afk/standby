<p align="center"><img src="docs/editor.png" alt="Standby during a show: the host is on air, the next cue is marked green and the show is running three minutes late" width="860"></p>

<h1 align="center">Standby</h1>
<p align="center"><strong>Plan a live show cue by cue. Run it to the second.</strong></p>

<p align="center">
  <a href="https://github.com/demonjd2026-afk/standby/actions/workflows/ci.yml"><img src="https://github.com/demonjd2026-afk/standby/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2f6fdd" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/React-19-7a58e0" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-strict-2f6fdd" alt="TypeScript strict">
  <img src="https://img.shields.io/badge/server-none-12805a" alt="No server">
</p>

<p align="center"><a href="https://demonjd2026-afk.github.io/standby/"><strong>Live app</strong></a> | <a href="#try-it-in-a-minute"><strong>Try it</strong></a> | <a href="#how-it-works"><strong>How it works</strong></a> | <a href="docs/PARITY.md"><strong>What matches the reference</strong></a></p>

> **This is a Clone Hackathon build.** It is a clean-room study of [Rundown Studio](https://rundownstudio.app/), made for the haX.baby Clone Hackathon. It was written from the product's public documentation. The name, look, code and sample text are original, and it is not affiliated with Rundown Studio.

## Try it in a minute

The first visit opens a sample awards night.

1. Change the length of **House open** to `20`. Every start time below it moves, and a gap appears before the opening film.
2. Press **Fix** on that gap. Each option names the new value before you choose it.
3. Press **Ctrl Z**, then **Rehearse now**. Press **Space** to go to the next cue.
4. Reload the page mid-show. The countdown is still right.
5. Open **Screens, Stage screen** and put the windows side by side.

Press `?` for every shortcut.

## Run it yourself

Needs Node 20 or newer.

```bash
npm ci
npm run dev        # http://localhost:5173
npm test           # unit and property tests
npm run build
npx playwright install chromium
npm run e2e        # browser tests, on the built app
```

Pushing to `main` tests the app and deploys it to GitHub Pages. Set **Settings, Pages, Source** to **GitHub Actions** once.

## How it works

![Architecture](docs/architecture.png)

- **Start times are never stored.** They are worked out from lengths and pinned times in one pass, so they can't disagree with the plan.
- **The show stores moments, not counters.** It keeps when the cue started and how long it was paused. A reload, a sleeping laptop and a second window all reach the same answer from the same facts.
- **Auto-start uses the exact due time.** If the laptop slept through three cues, it wakes on the right one. Two windows agree without electing a leader.
- **Every edit is a command.** That gives undo, one place to protect the cue on air, and no way for a component to change data by itself.
- **Outside data has one door.** Saved records, other windows and imported files all pass through `schema.ts`, which copies known fields and drops the rest.

| Folder | Holds |
|---|---|
| `src/domain` | Pure rules: time, schedule, show, commands, fixes, CSV, data checks |
| `src/store` | Saving, undo and the link between windows |
| `src/ui` | React components |
| `src/styles` | Hand-written CSS and design tokens |

## Edge cases it handles

| When | Then |
|---|---|
| A show runs past midnight | 00:15 after 23:50 counts as tomorrow, marked +1 |
| A pinned time leaves a gap or overlap | It is shown on the cue, with four fixes; ones that can't work say why |
| You delete, skip or undo away the cue on air | Refused, with the reason |
| Someone holds Space | One cue only |
| You click a button, then press Space | Next cue, not the button again |
| Storage is full or blocked | A banner says so and offers a backup file |
| Saved data is damaged | It is set aside, never overwritten, and can be downloaded |
| A CSV holds a formula | Defused on export |
| An import is hostile or huge | Checked field by field, with size limits |
| Motion is turned down in system settings | Rows and the tally move instantly |

## Security

No server, no accounts, no trackers, no third-party requests. A strict content security policy blocks inline scripts, and all typed text is shown as text. `vercel.json` adds response headers for hosts that read it.

## Limits

- Rundowns live in one browser. Two devices can't edit together; move a rundown with a backup file.
- Two windows editing at once: the latest edit wins.
- Times use the device's time zone.
- The page needs a connection to load. After that it makes no network calls.

## Credits

[React](https://react.dev) (MIT), [Vite](https://vite.dev) (MIT), [Lucide](https://lucide.dev) icons (ISC), [Archivo](https://fonts.google.com/specimen/Archivo) typeface (OFL). [MIT license](LICENSE).
