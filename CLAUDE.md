# Starfall Lantern Garden — Najma Lanka's 3D portfolio

"Najma" means "star". The visitor controls a fallen star gliding over a dark lake,
lighting lanterns (projects). Every lit lantern adds a star to the sky until the
constellation reveals the name NAJMA.

## Owner
Najma Lanka — CS engineer. Full-stack, React.js, computer vision, deep learning.
Email: lankanajma@gmail.com
GitHub: https://github.com/Najma222
LinkedIn: https://www.linkedin.com/in/najma-lanka-77aa042b9

## Stack (do not add dependencies without asking me first)
- Vite + vanilla JavaScript (ES modules). No React, no TypeScript.
- three (npm). Imports from "three/addons/..." for EffectComposer, RenderPass,
  UnrealBloomPass, OutputPass.
- Plain HTML/CSS overlay for all text, cards, menus (never render text in canvas).
- No backend. Contact = mailto: link (optional Formspree later, ask first).

## Hard rules
1. DATA-DRIVEN: all project content lives in src/data/projects.json. Scene code
   must never hardcode project names, links or descriptions.
2. MOBILE FIRST: cap devicePixelRatio at 1.5 on small screens. Provide quality
   tiers (high / medium / low) chosen at startup from screen size + a short FPS
   probe. Low tier: no bloom, fewer particles, fake reflection (no Reflector).
3. EVERYTHING REACHABLE: keyboard (WASD/arrows), mouse click, touch tap-to-glide.
   Every interactive overlay element is a real <button>/<a> with focus styles.
4. FALLBACK ALWAYS: a visible "Skip the game — view as list" button, AND an
   automatic fallback to the same plain list if WebGL fails. Recruiters must be
   able to reach projects + contact in under 10 seconds.
5. prefers-reduced-motion: no camera shake, fewer particles, no auto-travel
   animation (jump instantly).
6. AUDIO muted by default. Never autoplay. One mute toggle, remembered in memory
   only for the session.
7. Dispose geometries/materials/textures you remove. No per-frame allocations in
   the animation loop (reuse Vector3 etc.).
8. Never commit secrets, .env files or API keys.
9. Commit after every finished phase with a clear message.

## Visual language
Palette (moonlit twilight, see Visibility rules): sky zenith #1a2766, sky mid #2f4398,
horizon glow #7f8fe0, faint violet #b79cf0, lake near #1b5a8a, lake far #3b86c4,
starlight cyan #4fd8e8, lantern gold #f0b429, text white #f5f5fa, muted #8a8fa3.
UI only (card / list backgrounds): void #05040d, nebula violet #3a1c71.
Fonts: Space Grotesk (headings), Inter (body), JetBrains Mono (labels).
Glass cards: dark translucent bg, 1px cyan/gold border, backdrop-filter blur.

## Target structure
src/
  main.js              entry, boot, quality tier, fallback decision
  core/renderer.js     renderer, composer, resize, quality settings
  core/loop.js         single rAF loop, delta time, update registry
  world/sky.js         star dome + constellation stars (+ their reflections)
  world/water.js       lake surface, ripples
  world/lanterns.js    builds lanterns from data, proximity + ignite logic
  world/shrine.js      lotus shrine (About zone)
  world/pier.js        wishing pier (Contact zone)
  player/star.js       orb, light, trail, movement (keys + pointer)
  ui/hud.js            progress, compass arrows, "jump to" menu
  ui/cards.js          glass project card modal
  ui/listView.js       plain accessible fallback list
  audio/chimes.js      optional note per lantern, pentatonic scale
  data/projects.json   content (source of truth)

## Performance budget
Initial JS+assets < 3 MB. 60 fps on a mid laptop, >= 30 fps on a mid phone
(low tier). Report measured fps after each phase.

## Working style
- Work in small steps, run `npm run dev`, and tell me exactly what to look for
  in the browser to verify each step.
- No MCP is required. If the threejs-devtools MCP happens to be connected, you may
  use it to inspect the scene; otherwise rely on my description of what I see and on
  a dev-only fps / renderer.info overlay.
- I'm on Windows (PowerShell). Give commands that work there; avoid bash-only syntax.
- If something is ambiguous, ask one short question instead of guessing.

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
