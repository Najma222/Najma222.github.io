# Starfall Lantern Garden — Everything in order

You have already done Phase 1. This file continues from there and fixes the
"too dark / can't see the lake" problem FIRST, because every later phase builds on it.

Routine for every phase:
1. In Claude Code type `/clear`, then paste the prompt.
2. Run `npm run dev` in a second PowerShell window and check "You should see".
3. Test on your phone too (`npm run dev -- --host`, open the Network URL, same Wi-Fi).
4. `git add -A`, `git commit -m "Phase N"`, `git push`.
Never start the next phase until the current one looks right.

---------------------------------------------------------------------------
## PART A — MCP setup (Windows, optional but worth it now)

The MCP lets Claude Code look at your running scene and take screenshots, so it can
check the "too dark" problem itself instead of guessing.

1. In PowerShell (any folder):
   `claude mcp add threejs-devtools-mcp -- cmd /c npx -y threejs-devtools-mcp`
2. Check it registered: `claude mcp list`
3. Go to your project folder and start Claude Code: `claude`
4. In another window run `npm run dev`.
5. Tell Claude: "Use the threejs-devtools MCP to open my running scene
   (http://localhost:5173) and take a screenshot."
   It may open its own browser tab. KEEP THAT TAB OPEN, or the tools stop working.
6. Give objects names in code (`mesh.name = "player"`, `"lake"`, `"moon"`) so Claude
   can find them.

Notes:
- It's a small community package that runs code on your PC. Skim its npm/GitHub page
  before installing.
- If it won't connect, ignore it. Manual loop works: look at the page, tell Claude what
  you see, or drag a screenshot file into the terminal (if your terminal supports it).
- Restart `claude` after adding an MCP so it loads.

---------------------------------------------------------------------------
## PART B — Add visibility + device rules to CLAUDE.md

Paste this into Claude Code once. It makes the rules permanent for all phases.

```
Append the following two sections to CLAUDE.md exactly, and replace the Palette line
in "Visual language" with the new palette below.

## Visibility rules (the scene must NEVER look black)
- Moonlit twilight, not pitch black. Sky gradient: zenith #1a2766, mid #2f4398,
  horizon glow #7f8fe0 fading to faint violet #b79cf0. A large soft moon with halo
  (about 15 to 20 degrees above the horizon) and a visible moon reflection path on
  the water.
- Lake: base color #1b5a8a near the camera brightening toward #3b86c4 at the horizon.
  Use fresnel so the water reflects the sky gradient and moon. It must be clearly
  distinguishable from the sky at a glance, on a cheap phone screen at low brightness.
- Add a HemisphereLight (sky #8fa4ff, ground #1b3a5c, intensity about 0.9) so
  silhouettes (lanterns, shrine, pier) are readable even when unlit.
- Fog color equals the horizon glow so water melts into the horizon and distance reads.
- Unlit lanterns must be visible: soft cool teal rim glow, emissive intensity >= 0.35,
  and a slow pulse as a hint. Never invisible.
- The lake needs a readable edge: stones, reeds or a lit shore ring, with rim light.
- Tone mapping: ACES with exposure >= 1.2. Verify the darks are not crushed.
- A Brightness setting with 3 steps (Dim / Normal / Bright), default Normal. It adjusts
  exposure and sky lift. Keep it in memory for the session only.
- Verify visibility after every visual change: take a screenshot (MCP if available) and
  confirm the lake, sky, star and lanterns are all clearly visible. If something is too
  dark, fix it before finishing.
- All HUD text sits on glass cards with at least WCAG AA contrast.

## Cross-device rules (priority: phone portrait, then desktop; tablet and landscape must work)
- Viewport: use 100dvh/100svh instead of 100vh, viewport-fit=cover, and
  env(safe-area-inset-*) padding on all fixed HUD elements.
- Use Pointer Events only. Canvas has touch-action:none. Disable double-tap zoom and
  pull-to-refresh on the canvas. All buttons at least 44x44 px.
- Camera framing adapts to aspect ratio: in portrait pull back or widen the FOV so the
  lake and nearby lanterns stay in view. Compute from aspect, do not hardcode.
- Debounced resize and orientationchange handling. Pixel ratio capped by tier.
- Auto-downgrade the quality tier if fps stays under 30 for 3 seconds. Never upgrade
  automatically.
- Handle webglcontextlost / webglcontextrestored without a blank screen.
- Add -webkit-backdrop-filter next to backdrop-filter, with a solid-color fallback.
- Audio: iOS needs a user gesture, so unlock the audio context on the first tap.
- Test matrix after each phase: 360x640, 390x844, 768x1024, 844x390 (landscape phone),
  1366x768, 1920x1080.
```

---------------------------------------------------------------------------
## PART C — Phase 1b: Fix the dark lake and sky (do this next)

```
Read CLAUDE.md, especially "Visibility rules" and "Cross-device rules". Phase 1 is done
but the lake and sky are too dark to see anything. Fix it. Do not start Phase 2.
1. Rebuild the sky in world/sky.js as a gradient dome (zenith/mid/horizon colors from
   CLAUDE.md), keep the twinkling stars, and add a large soft moon with a halo.
2. Rebuild the water in world/water.js: lighter blue base, fresnel reflection of the sky
   gradient, and a moon reflection path. On the low tier use a cheap fake (gradient plane
   plus mirrored moon and star points), no Reflector.
3. Add a HemisphereLight, matching fog, and set tone-mapping exposure per the rules.
4. Add a visible shore ring / reeds / stones so the lake boundary reads clearly.
5. Add the 3-step Brightness control (Dim / Normal / Bright) as a small accessible button
   in a corner, respecting safe-area insets.
6. Apply every item in "Cross-device rules": dvh units, safe areas, pointer events,
   aspect-adaptive camera framing, debounced resize, context-loss handling, and the fps
   auto-downgrade.
7. Verify: if the threejs-devtools MCP is available, take screenshots at 390x844 and
   1366x768 and check the lake and sky are clearly visible. Otherwise tell me exactly
   what to check.
Tell me what I should see, in plain words, when done.
```
You should see: a twilight-blue sky with a moon, a clearly visible lighter-blue lake with
the moon's reflection, a readable shore, and a brightness button. If it's still dim on
your phone, press Bright and tell Claude to raise the default.

---------------------------------------------------------------------------
## PART D — Phases 2 to 9

### Phase 2 — The star
```
Read CLAUDE.md. Do Phase 2 only. Add player/star.js: a glowing orb (small emissive sphere
plus additive sprite halo) with a PointLight that softly lights the water. Add a particle
trail (pooled Points, fixed buffer, no per-frame allocation) that fades behind it. Add
UnrealBloomPass via EffectComposer on high/medium tiers only; tune bloom so it never washes
out the sky or lake. Opening sequence: the star streaks down from the sky and lands on the
lake with a glow pulse, then control unlocks. Skip the sequence instantly if
prefers-reduced-motion. Name the mesh "player". The star must be clearly visible against
the lake on a phone at normal brightness. Check visibility per CLAUDE.md. Do not start
Phase 3.
```
You should see: a star falls and lands with a soft glow, clearly visible.

### Phase 3 — Movement + ripples
```
Read CLAUDE.md. Do Phase 3 only. Smooth gliding movement (acceleration and deceleration,
no hard stops):
- WASD and arrow keys.
- Click or tap anywhere on the water: raycast to the water plane and glide there.
- Touch drag steers the star.
- Soft circular lake boundary (gentle push-back, not a wall).
- Expanding ring ripples at the star's position while moving (pooled, max about 12 alive,
  fading), clearly visible on the lighter lake.
- Damped follow camera, slightly above and behind, aspect-aware per the cross-device rules.
No allocations in the update loop. Report fps on the low tier. Test the matrix in
CLAUDE.md. Do not start Phase 4.
```
You should see: tap anywhere or use the keys and the star glides, leaving ripples.

### Before Phase 4 — Repo audit (then edit src/data/projects.json yourself)
```
Audit my GitHub repos for portfolio fit. Run:
gh repo list Najma222 --limit 100 --json name,description,updatedAt,isPrivate,primaryLanguage,url
For each public repo, read its README and top-level file list (shallow clone into a temp
folder outside this project if needed). Score each on 6 criteria: runs or has a demo,
README quality, explainable in 2 minutes, relevant skill (full-stack, React, computer
vision, deep learning), code readability, secrets risk (scan files and git history for
.env, API keys, tokens). Write docs/repo-audit.md: repo | score /6 | tier suggestion
(flagship / supporting / experiment / skip) | one-line reason | fixes needed. Do not
modify or push anything.
```
Needs GitHub CLI and `gh auth login`. Keep 4 to 6 projects.

### Phase 4 — Lanterns + project cards
```
Read CLAUDE.md. Do Phase 4 only. Build world/lanterns.js from src/data/projects.json:
- One floating paper lantern per project, deterministic layout around the lake (flagship
  larger and farther, supporting smaller). Gentle bobbing. Unlit lanterns are visible
  (cool teal rim glow, slow pulse) per the visibility rules.
- Status look: live/repo-only = full gold or cyan on ignite; in-progress = dimmer
  flickering glow; planned = faint violet.
- When the star gets close, ignite it with warm emissive bloom, shoot a pooled spark up
  into the sky, then open ui/cards.js.
- ui/cards.js: dismissible glassmorphism card (title, tagline, description, tech chips,
  status badge, repo/demo links only if non-null, note text if present). Esc and a Close
  button dismiss; focus returns to the canvas. A lit lantern reopens its card only on
  click, tap or Enter.
- Cards fit a 360x640 phone without scrolling the page behind, with safe-area padding.
Do not start Phase 5.
```
You should see: visible unlit lanterns that light up on approach and open a card.

### Phase 5 — Constellation in the sky
```
Read CLAUDE.md. Do Phase 5 only. In world/sky.js add constellation stars: predefined sky
positions that spell NAJMA (stylised, readable from the start camera angle in portrait and
landscape), one star per lantern, with connecting line segments that draw in as each star
appears. When a lantern ignites, its spark flies up and becomes the next star (bright
pulse), and its reflection appears on the water. When all lanterns are lit: slow camera
tilt up, the name glows, and a card says "Najma means star." with buttons Contact, GitHub,
LinkedIn, Replay. Persist nothing between visits. The constellation must be bright enough
to read against the moonlit sky. Do not start Phase 6.
```

### Phase 6 — About, contact, navigation
```
Read CLAUDE.md. Do Phase 6 only. Add:
- world/shrine.js: Lotus Shrine at the spawn point. Approaching opens an About card (short
  bio with clear TODO text I will replace, plus GitHub, LinkedIn, email links).
- world/pier.js: Wishing Pier. Approaching opens a contact card with a mailto: button and
  GitHub and LinkedIn links. Optional: a purely visual paper lantern floats into the sky
  after clicking send (no data collected).
- ui/hud.js: progress counter ("3 / 6 lanterns lit"), soft edge arrows to the nearest unlit
  lantern, and a "Jump to" menu (Shrine, each project, Pier) that glides the star there
  (instant if reduced-motion). The menu must work before the user has moved, and must be
  reachable by thumb on a phone.
- First-load hint: "WASD / tap the water to glide".
Do not start Phase 7.
```

### Phase 7 — Sound + polish (optional)
```
Read CLAUDE.md. Do Phase 7 only. Add audio/chimes.js with the Web Audio API (no audio
files): pentatonic scale, one soft chime per lantern ignition, a very quiet ambient pad.
Muted by default, one toggle button, starts only after the user taps it (iOS-safe). Add
polish: lantern glow pulse on ignite, a very light vignette that does not darken the scene
(keep visibility rules), and floating fireflies (pooled, scaled by tier). Stay within the
performance budget. Do not start Phase 8.
```

### Phase 8 — Performance, accessibility, QA
```
Read CLAUDE.md. Do Phase 8 only:
- Add a dev-only overlay (toggle with the ` key) showing fps and renderer.info (draw calls,
  triangles, textures, geometries). Report numbers and fix anything over budget.
- Confirm dispose() paths, no per-frame allocations, pixel ratio caps, fps auto-downgrade.
- Accessibility: focus order, visible focus rings, aria labels on icon buttons, Esc closes
  overlays, contrast on cards, reduced-motion behaviour.
- Test fallbacks: force WebGL off, force the low tier, simulate context loss, and every
  size in the test matrix, including landscape phone.
- Re-check visibility: lake, sky, star, lanterns, shrine, pier all clearly visible at each
  brightness step.
- Update the README (what it is, how to run, how to edit projects.json).
Give me a checklist of what you changed and what I should test manually.
```

### Phase 9 — Deploy
```
Read CLAUDE.md. Do Phase 9 only. Verify .github/workflows/deploy.yml and vite.config.js
work for my repo Najma222.github.io (the workflow sets VITE_BASE automatically), fix
anything outdated, add social preview meta tags (title, description) and a favicon, and
add a short DEPLOY section to the README. Tell me the exact clicks needed in GitHub.
```
In GitHub: Settings → Pages → Source → GitHub Actions. Then push; the site goes live at
https://najma222.github.io/

---------------------------------------------------------------------------
## PART E — Final checks
- [ ] Lake, sky, star and lanterns clearly visible on a real phone at normal brightness
- [ ] Works in phone portrait AND landscape, tablet, laptop, large monitor
- [ ] Tap-only (no keyboard) can finish everything; keyboard-only works too
- [ ] "Skip the game, view as list" gets to projects and contact in under 10 seconds
- [ ] Private or unpushed projects show notes, not dead links
- [ ] No secrets in the repo or its history
- [ ] Sound is muted until tapped; reduced-motion respected
- [ ] First load is quick on mobile data (under about 5 seconds)

If Claude drifts from the rules: "Re-read CLAUDE.md and list which rules your last change
might violate, then fix them."
