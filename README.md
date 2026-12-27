# Starfall Lantern Garden — Najma Lanka

A 3D portfolio. You are a fallen star gliding over a moonlit lake. Every
lantern you light is a project; each one sends a spark into the sky, and when
all are lit the stars spell **NAJMA** ("Najma" means star).

Built with Vite, vanilla JavaScript and three.js. No backend.

- **Lanterns** = projects (from `src/data/projects.json`)
- **Lotus Shrine** (next to where you land) = About
- **Wishing Pier** = Contact
- **Jump to** (bottom-right) reaches any of them directly
- **Skip the game — view as list** (top-right) shows everything as a plain,
  accessible page. The same page appears automatically if the browser can't run WebGL.

## Run locally (Windows PowerShell)

```
npm install
npm run dev
```

Open the URL it prints (usually http://localhost:5173).

On your phone: `npm run dev -- --host`, then open the "Network" URL on the same Wi-Fi
(allow it through the Windows firewall if asked).

If PowerShell says "running scripts is disabled": run
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once and reopen the terminal.

## Controls

| Input | What it does |
|---|---|
| WASD / arrow keys | Glide |
| Click or tap the water | Glide there |
| Hold and drag | Steer continuously |
| Tap a lit lantern, the shrine or the pier | Open its card |
| Enter (near a lit lantern / shrine / pier) | Open its card |
| Esc | Close a card, menu or the list view |

## Edit your content: `src/data/projects.json`

Everything shown about you comes from this one file; the scene never hardcodes it.

**`owner`**: `name`, `tagline`, `nameMeaning`, `bio` (a list of paragraphs, shown in
the About card and the list view), `email`, `github`, `linkedin`, `resume`
(a URL, or `null` to hide it).

**`projects`**: one entry per lantern (4 to 6 is the sweet spot):

```json
{
  "id": "unique-id",
  "title": "Project name",
  "tagline": "One line",
  "description": "Two or three sentences.",
  "tech": ["React", "Python"],
  "tier": "flagship",
  "status": "live",
  "color": "gold",
  "links": { "repo": "https://github.com/...", "demo": null },
  "note": "Optional, e.g. Private repository"
}
```

- `tier`: `flagship` (bigger, farther out), `supporting`, or `experiment` (small, far edge)
- `status`: `live` / `repo-only` (bright), `in-progress` (dimmer, flickers), `planned` (faint violet)
- `color`: `gold`, `cyan` or `violet` (planned lanterns are always violet)
- `links`: use `null` for anything that doesn't exist; cards only show real links.
  For private or unpushed work, set both to `null` and explain it in `note`.

The layout, pier position and constellation adapt to however many projects you list.
See `docs/repo-audit.md` for which repos are portfolio-ready.

## Quality, accessibility, settings

- Quality tier (high / medium / low) is picked from screen size plus a short fps
  check, and drops a tier if fps stays under 30 for 3 seconds. Force one with
  `?tier=low`, `?tier=medium` or `?tier=high`.
- Brightness (Dim / Normal / Bright) and Sound (off by default) live in the top-left.
  Neither is saved: every visit starts fresh.
- `prefers-reduced-motion`: no intro animation, no camera tilt, instant jumps,
  fewer particles.

### Dev-only helpers (`npm run dev` only, never in the build)

| | |
|---|---|
| `` ` `` key | Toggle the fps / draw calls / triangles / textures overlay |
| Shift + K | Simulate a lost WebGL context (restores after 2 s) |
| `?ignite=0` | Light lantern 0 right after landing |
| `?ignite=all` | Light everything (skips the project cards) to see the finale |
| `?jump=N` | Run Jump-to destination N (0 = shrine, last = pier) |
| `?glide=x,z` | Glide to a point after landing |

## Project structure

```
src/
  main.js              boot, wiring, fallback decision
  core/                renderer + bloom, quality tiers, loop, framing, brightness, dev stats
  world/               sky + NAJMA constellation, water, shore, lighting, lanterns,
                       shrine, pier, fireflies
  player/              star, movement, follow camera, intro
  ui/                  HUD, cards, list view
  audio/chimes.js      Web Audio chimes (no files)
  data/projects.json   all content
```

## Deploy (GitHub Pages)

This repo is `Najma222/Najma222.github.io`, so the site lives at
**https://najma222.github.io/**.

1. One-time: on GitHub open the repo → **Settings** → **Pages** → under
   *Build and deployment*, set **Source** to **GitHub Actions**.
2. Push to `main` (PowerShell): `git push`
3. Watch it build: repo → **Actions** tab → "Deploy to GitHub Pages". When it is
   green (about 1–2 minutes), the site is live.

How it works: `.github/workflows/deploy.yml` runs `npm ci` and `npm run build`
on Node 24, sets `VITE_BASE` (`/` for a `<user>.github.io` repo, `/<repo>/` for
any other repo name), and publishes `dist/`. `vite.config.js` reads `VITE_BASE`,
so the same code works locally and on Pages.

Link previews (WhatsApp, LinkedIn, Slack) use `public/og-image.jpg` and the
`og:` / `twitter:` tags in `index.html`. If you ever move the site to another
URL, update the absolute URLs there.

## Manage content from `/admin/` (private, optional backend)

The site reads its projects and texts from one place (`src/data/source.js`): the
bundled `src/data/projects.json` and `src/data/content.json`, a build-time snapshot of
what is published in the CMS (Node + MySQL, `server/`). The public site never talks
to the database.

The admin page is **not** part of the public GitHub Pages build (`npm run build`). It
is built only for the CMS server (`npm run build:cms`, used by `railway.json`) and lives
at `https://<your CMS address>/admin/`, open from any device after signing in.
Locally: `npm run server:dev` + `npm run dev`, then http://localhost:5173/admin/.

Setup and security model: **`server/README.md`**; going online: **`docs/RAILWAY.md`**.
Secrets stay in server environment variables (never in `VITE_` variables or Git).

### URL switches
- `?tier=high|medium|low` (force a quality tier) · `?scale=0.8` (force a render scale)
- `?perf=1` (boot timings) · `?intro=1` (always play the full opening)
