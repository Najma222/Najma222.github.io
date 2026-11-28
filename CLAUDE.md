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
Palette: void #05040d, nebula violet #3a1c71, starlight cyan #4fd8e8,
lantern gold #f0b429, text white #f5f5fa, muted #8a8fa3.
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
