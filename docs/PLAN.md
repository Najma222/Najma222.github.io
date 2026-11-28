# Starfall Lantern Garden — Full Build Plan (Claude Code CLI, Windows; MCP optional)

How to use: do Part 0 once, Part 1 before any code, then paste the Part 3 prompts
one phase at a time. Test in the browser after every phase and commit.

---------------------------------------------------------------------------
## PART 0 — Environment (Windows)

1. Install Node.js (current LTS) from nodejs.org. Check: `node -v` and `npm -v`.
2. Install Git for Windows (git-scm.com). Check: `git --version`.
3. Install GitHub CLI (cli.github.com), then `gh auth login`. (Used for repo audit.)
4. Install Claude Code — PowerShell:
   `irm https://claude.ai/install.ps1 | iex`
   Then open a new terminal, run `claude`, and sign in (`/login`).
5. Get the project: unzip `starfall-garden-starter.zip` (it's already scaffolded:
   Vite + three, CLAUDE.md, docs/PLAN.md, projects.json, deploy workflow).
   ```
   cd starfall-garden
   npm install
   npm run dev
   ```
   You should see a gold orb floating on black. That proves the toolchain works.
   Then: `git init` (see Part 6 for the repo to push to).
6. Edit `src/data/projects.json` after the repo audit (Part 1). Fill every "TODO".
7. Windows gotchas (do these now, they save headaches):
   - If PowerShell says "running scripts is disabled" when you run `npm`, run once:
     `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` and reopen the terminal.
   - Use the Vite dev URL it prints (usually http://localhost:5173) in Chrome or Edge.
   - Test on your phone: run `npm run dev -- --host`, then open the "Network" URL it
     prints on your phone (phone and PC on the same Wi-Fi). Allow it through the
     Windows firewall prompt if asked.
8. MCP is OPTIONAL. Skip it entirely if you want. Without it you verify visuals
   yourself: look at the browser, tell Claude Code what you see (or what's wrong),
   and check performance in Chrome DevTools (F12 -> Performance) plus the
   `renderer.info` numbers Claude will log to the console.
   If you want it later (lets Claude inspect the live scene and take screenshots):
   `claude mcp add threejs-devtools-mcp -- cmd /c npx -y threejs-devtools-mcp`
   then `claude mcp list`. Keep its debug browser tab (localhost:9222) open. It's a
   small community package that runs code on your machine, so skim its page first.
9. First commit:
   `git add . && git commit -m "Scaffold Vite + three + kit"`

---------------------------------------------------------------------------
## PART 1 — Decide which projects go in (do this BEFORE coding)

Rule of thumb: 4-6 lanterns in the main garden. More dilutes the strong ones and
hurts phone performance. Quality beats quantity.

A repo earns a lantern if it passes at least 4 of these 6:
1. It runs, or you have screenshots / a short screen recording of it working.
2. The README explains what it is and how to run it (you can write one in 15 min).
3. You can explain it in 2 minutes in an interview (what, why, what was hard).
4. It shows a skill you want to be hired for (full-stack, React, CV/DL).
5. Code you'd be fine with a stranger reading.
6. No secrets in the repo or its git history (API keys, .env, tokens).

Tiers:
- Flagship (big lantern): best 2-3.
- Supporting (small lantern): solid but simpler.
- Experiment Shoals (optional tiny dim lanterns, far corner): failed trials ONLY if
  you can write one honest line about what you learned. Otherwise leave them out.
  Leaving things out is normal; nobody expects every repo.

Not-ready projects are fine as "forming" lanterns (dim, unlit-looking, labelled
In Progress / Private / Planned) — same honesty system as your old portfolio.

Audit prompt (paste into Claude Code; it only reads, changes nothing):
```
Audit my GitHub repos for portfolio fit. Run:
gh repo list Najma222 --limit 100 --json name,description,updatedAt,isPrivate,primaryLanguage,url
For each public repo, read its README and top-level file list (clone shallow into
a temp folder if needed, outside this project). Score each against these 6
criteria: runs/has demo, README quality, explainable in 2 min, relevant skill
(full-stack, React, computer vision, deep learning), code readability, secrets
risk (scan for .env, API keys, tokens in files and git history). Write
docs/repo-audit.md with a table: repo | score /6 | tier suggestion (flagship /
supporting / experiment / skip) | one-line reason | fixes needed (README, secrets,
screenshots). Do not modify or push anything.
```
Then YOU decide the final list; update src/data/projects.json. Fix secrets first.

---------------------------------------------------------------------------
## PART 2 — Start Claude Code properly

In the project root run `claude`. Tips:
- Use plan mode (Shift+Tab to cycle modes) for Phase 1 so it proposes before it edits.
- Start each phase in a fresh context (`/clear`) — CLAUDE.md reloads automatically.
- Paste ONE phase prompt at a time. Don't skip the "verify" step.

---------------------------------------------------------------------------
## PART 3 — Phase prompts

### Phase 1 — Shell, renderer, quality tiers, fallback
```
Read CLAUDE.md. Build the foundation only (no gameplay yet):
- core/renderer.js: WebGLRenderer, resize handling, pixel ratio cap per
  CLAUDE.md, ACES tone mapping, sRGB output.
- A quality tier system (high/medium/low) chosen at startup from screen width and a
  ~1s fps probe; expose it as a module others import.
- core/loop.js: one rAF loop with delta time and an update registry.
- world/sky.js: night sky dome with ~1500 stars (fewer on low tier), subtle
  twinkle via shader or per-frame opacity without allocations.
- world/water.js: dark lake plane. High/medium: shader-based surface that mirrors
  the sky colors (fresnel + subtle normal animation). Low: simple dark gradient
  plane with mirrored star points. Do NOT use Reflector on low tier.
- ui/listView.js + main.js: WebGL-failure fallback and a visible "Skip the game —
  view as list" button, both rendering the plain project list from
  src/data/projects.json.
Start dev server instructions in your reply. Tell me what I should see.
Commit when I confirm.
```
Verify: dark lake, stars above, resize works, skip button shows list.

### Phase 2 — The star (player) + bloom
```
Read CLAUDE.md. Add player/star.js: a glowing orb (small emissive sphere +
additive sprite halo) with a PointLight that softly lights the water. Add a
particle trail (pooled Points, fixed buffer, no per-frame allocation) that fades
behind it. Add UnrealBloomPass via EffectComposer (high/medium tiers only).
Opening sequence: screen starts black, the star streaks down from the sky, lands
on the lake with a glow pulse, then control unlocks. Skip the sequence instantly
if prefers-reduced-motion. Name the mesh "player".
Tell me what to check in the browser so I can confirm the glow isn't blown out.
```

### Phase 3 — Movement + ripples
```
Read CLAUDE.md. Implement star movement with smooth acceleration/deceleration
(gliding, no hard stops):
- WASD + arrow keys.
- Click or tap anywhere on the water: raycast to the water plane and glide there.
- On touch devices also support dragging to steer.
- Keep the star inside a circular lake boundary (soft push-back, not a wall).
- world/water.js: spawn expanding ring ripples at the star's position while
  moving (pooled meshes or shader uniforms, max ~12 alive), fading out.
- Camera: gentle follow cam, slightly above and behind, damped.
Make sure nothing allocates inside the update loop. Report fps on low tier.
```

### Phase 4 — Lanterns, ignition, glass cards
```
Read CLAUDE.md. Build world/lanterns.js reading src/data/projects.json:
- One floating paper lantern per project, placed by a deterministic layout that
  spreads them around the lake (flagship farther/larger, supporting smaller).
  Gentle bobbing. Unlit state: dim, cool, barely visible emissive.
- Status look: live/repo-only = full gold or cyan on ignite; in-progress = ignites
  to a dimmer flickering glow; planned = ignites faint violet.
- Proximity detection: when the star is within radius, ignite with warm emissive
  bloom, shoot a pooled spark particle up into the sky, then open ui/cards.js.
- ui/cards.js: dismissible glassmorphism card (title, tagline, description, tech
  chips, status badge, links to repo/demo only if non-null, `note` text if present).
  Esc and a Close button dismiss; focus returns to the canvas. Re-approaching an
  already-lit lantern reopens the card only if the user clicks/taps it or presses
  Enter nearby — it must not nag.
- Private/unpushed projects show their `note` instead of a link.
```

### Phase 5 — Constellation in the sky
```
Read CLAUDE.md. In world/sky.js add constellation stars: predefine point
positions in the sky that spell NAJMA (stylised, readable from the start camera
angle) — one star per lantern, plus connecting line segments that draw in
when each star appears. When a lantern ignites, its spark flies up and becomes the
next constellation star (bright pulse), and its reflection appears on the water.
When all lanterns are lit: slow camera tilt up, the name NAJMA glows, a card says
"Najma means star." and offers buttons: Contact, GitHub, LinkedIn, Replay.
Persist nothing between visits.
```

### Phase 6 — Zones + HUD (recruiter-friendly navigation)
```
Read CLAUDE.md. Add:
- world/shrine.js: Lotus Shrine at the spawn point. Approaching opens an About
  card (short bio — leave clear TODO text I will replace, quick links to GitHub,
  LinkedIn, email, resume if owner.resume is set).
- world/pier.js: Wishing Pier. Approaching opens a contact card with a mailto:
  button and GitHub/LinkedIn links. Optional touch: after clicking send, release an
  animated paper lantern into the sky (purely visual, no data collected).
- ui/hud.js: progress counter "3 / 6 lanterns lit", soft edge arrows pointing to
  the nearest unlit lantern, and a "Jump to" menu (Shrine, each project, Pier) that
  glides the star there automatically (instant if reduced-motion). This menu must
  work even before the user has moved.
- A Help hint on first load: "WASD / tap the water to glide".
```

### Phase 7 — Sound + juice (optional)
```
Read CLAUDE.md. Add audio/chimes.js using the Web Audio API (no audio files): a
pentatonic scale, one soft kalimba/chime note per lantern ignition, a very quiet
ambient pad. Muted by default, one toggle button, starts only after the user clicks
it. Add small polish: lantern glow pulse on ignite, soft vignette overlay, subtle
floating fireflies (pooled, tier-scaled). Keep within the performance budget.
```

### Phase 8 — Performance, accessibility, QA
```
Read CLAUDE.md. Do a full pass:
- Add a dev-only overlay (toggle with the ` key) that shows fps and renderer.info
  (draw calls, triangles, textures, geometries). Report numbers and fix anything over
  budget. (If the threejs-devtools MCP is connected, you may use it instead.)
- Confirm dispose() paths, no per-frame allocations, pixel ratio caps.
- Accessibility: focus order, visible focus rings, aria labels on icon buttons,
  Esc closes overlays, color contrast on cards, reduced-motion behaviour.
- Test fallbacks: force WebGL off, force low tier, resize to 360x640.
- Write a short README: what it is, how to run, how to edit projects.json.
Give me a checklist of what you changed and what I should manually test.
```

### Phase 9 — Deploy free (GitHub Pages)
```
Read CLAUDE.md. Verify the existing .github/workflows/deploy.yml and vite.config.js work for
my repo name (the workflow sets VITE_BASE automatically), fix anything outdated,
and add a short DEPLOY section to the README. Tell me the
exact clicks in GitHub (Settings -> Pages -> Source: GitHub Actions) and the final
URL format. Also add social preview meta tags (title, description) and a favicon.
```
Keep your old portfolio live as a link ("Classic version") for slow devices.

---------------------------------------------------------------------------
## PART 4 — Final QA checklist
- [ ] Phone (real device): loads < 5s on mobile data, smooth, tap-to-glide works
- [ ] Laptop trackpad only (no keyboard) can complete everything
- [ ] "Skip the game" reaches projects + contact in under 10 seconds
- [ ] Every link works; private/unpushed projects show notes, not dead links
- [ ] No secrets in repo or history; .env ignored
- [ ] Reduced-motion on: no heavy motion, no auto-travel animation
- [ ] Sound is muted until clicked
- [ ] Lighthouse accessibility > 90

## PART 5 — If something breaks
- `npm` blocked in PowerShell: see the ExecutionPolicy fix in Part 0.
- Phone can't open the dev URL: use `npm run dev -- --host`, same Wi-Fi, allow firewall.
- (Only if you use the MCP) it shows in `claude mcp list` but won't connect: re-add
  with the `cmd /c npx` wrapper and make sure Node is on PATH; if tools stop
  responding, the debug tab (localhost:9222) was closed.
- Blank screen: open browser console; usually a bad `three/addons/...` import path.
- Janky on phone: force low tier, lower particle counts, drop bloom first.
- Claude drifts from the plan: re-read CLAUDE.md with it ("Re-read CLAUDE.md and
  confirm which rules your last change might violate.").

---------------------------------------------------------------------------
## PART 6 — Which GitHub repo? (new one, keep the old)

Make a NEW repo. Do NOT reuse or rename the old portfolio repo.
- Reusing it would overwrite the live old site. Renaming it changes its Pages URL
  and breaks any link you've already shared.
- Best: create a repo named exactly `Najma222.github.io`. Your new site then lives
  at https://najma222.github.io/ (clean main link for resume/LinkedIn), and the old
  one keeps working at https://najma222.github.io/<old-repo-name>/ as "Classic version".
- Alternative: a repo named `starfall-garden` -> https://najma222.github.io/starfall-garden/
- Either way: Settings -> Pages -> Source: GitHub Actions. The workflow handles the
  base path automatically.
First push (PowerShell, inside the project folder):
```
git init
git add .
git commit -m "Starfall Lantern Garden starter"
git branch -M main
git remote add origin https://github.com/Najma222/REPO-NAME.git
git push -u origin main
```
