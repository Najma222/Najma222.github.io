# Starfall Lantern Garden — Najma Lanka's 3D portfolio

"Najma" means "star". The visitor controls a fallen star gliding over the pond of a
Japanese moonlit garden, lighting floating lanterns (projects). Every lit lantern adds
a star to the sky until the constellation reveals the name NAJMA.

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
- Optional backend: the CMS server (server/, Node 24 built-ins + mysql2 only; MySQL 8;
  prepared for Railway, docs/RAILWAY.md) for /admin/, the API and uploaded images
  (persistent UPLOAD_DIR, never in MySQL). The public site never needs it at runtime.
  Contact = mailto: link.

## Hard rules
1. DATA-DRIVEN: projects come from ONE source, src/data/source.js = the bundled
   src/data/projects.json, which is a build-time snapshot of the PUBLISHED rows of the
   MySQL `projects` table, read from the CMS's GET /api/public/portfolio
   (scripts/snapshot-projects.mjs with PORTFOLIO_API_URL; the deploy workflow runs
   it on push, manually and daily; without it the bundled files stay). The public site never queries the database at
   runtime (instant load; a paused DB can't break it). Everything else (profile, contact,
   site texts / SEO, skills, social links) = src/data/content.json, snapshot of the
   published `site_content` / `skills` / `social_links` / `experience` / `education`
   rows (experience / education folded into content.profile); source.js derives `owner`
   from it (src/data/owner.json is only the fallback). Edited in the /admin/ CMS
   (drafts, publish, preview via /website/?preview=1, optional "Publish to live site"
   -> server-side repository_dispatch with GITHUB_TOKEN). Garden and /website/ share this one model.
   Scene code must never hardcode project names, links or descriptions.
11. ADMIN SECURITY: one owner, no sign-up (first owner via one-time ADMIN_SETUP_TOKEN
   or `npm run admin:create`). argon2id hashes, sessions in MySQL behind an HttpOnly
   SameSite=Strict cookie (never localStorage), CSRF header + Origin check on every
   write, sign-in rate limit, server-side validation, uploads sniffed by bytes (no
   SVG). Authorisation is enforced in server/api.js, never only in the browser. No
   secret (DB URL, GitHub token) ever goes into VITE_ variables or the bundle.
2. MOBILE FIRST: cap devicePixelRatio at 1.5 on small screens. Provide quality
   tiers (high / medium / low) chosen at startup from screen size + a short FPS
   probe. Low tier: no bloom, fewer particles, fake reflection (no Reflector).
3. EVERYTHING REACHABLE: keyboard (WASD/arrows), mouse click, touch tap-to-glide.
   Every interactive overlay element is a real <button>/<a> with focus styles.
4. FALLBACK ALWAYS: a visible "Website — no 3D" link in the HUD (to /website/; the
   old "view as list" button was retired 2026-12-27), AND an automatic fallback to the
   plain list (with a link to /website/) if WebGL fails. Recruiters must be
   able to reach projects + contact in under 10 seconds.
5. prefers-reduced-motion: no camera shake, fewer particles, no auto-travel
   animation (jump instantly).
6. AUDIO muted by default. Never autoplay. One mute toggle, remembered in memory
   only for the session.
7. Dispose geometries/materials/textures you remove. No per-frame allocations in
   the animation loop (reuse Vector3 etc.).
8. Never commit secrets, .env files or API keys.
9. Commit after every finished phase with a clear message, but only after I approve
   that commit. Never push to GitHub unless I ask.
10. THE LANTERN IS FROZEN: public/models/lantern_v2.glb is approved as-is. Never
    change its roof, tassel, materials, proportions or geometry (runtime static-mesh
    merging that renders identically is fine).

## Visual language
FINAL DIRECTION (2026-12-03, the default): the Blender garden_v5 look, the far
camera (Version B) and the scroll-driven boat journey. Fallbacks (src/core/look.js):
?look=classic (original look), ?comp=near, ?boat=0; ?reflect=1 = planar reflection.
Palette: sky (linear, as in Blender) zenith (0.007, 0.010, 0.042), mid (0.026, 0.036,
0.11), glow (0.075, 0.072, 0.20), thin horizon violet (0.16, 0.12, 0.30); water near-black
navy (on screen ~ rgb(4, 10, 26) near the viewer); ridges from the Blender ridge
materials (world/ridges.js); lantern / candle light (1.0, 0.66, 0.33) = #ffa854;
starlight cyan #4fd8e8 and lantern gold #f0b429 for UI and the player star,
text white #f5f5fa, muted #8a8fa3.
Project colours (gold / cyan / violet from projects.json) belong to the UI: the
project card, the HUD lantern dots, the Jump-to menu and the spark that becomes a
NAJMA star. The physical lanterns are all warm candlelit paper.
UI only (card / list backgrounds): void #05040d, nebula violet #3a1c71.
Garden materials (moonlit, never black): dark natural wood #3b2a20 (pavilion, bridge,
pier; no red or vermilion lacquer), weathered granite #8a8f9e, moss #3d5f5a,
cherry blossom #f3c9d9, lantern / stone-lantern warm light #ffb85c.
Fonts: Space Grotesk (headings), Inter (body), JetBrains Mono (labels).
Glass cards: dark translucent bg, 1px cyan/gold border, backdrop-filter blur.

## Garden design (Japanese moonlit garden)
Cinematic, peaceful, warm and magical; deep indigo night sky that is never black.
- Pond: an intimate irregular pond ~48 wide x ~63 deep (src/world/pond.js is the
  single source of truth: outline, island, pier/bridge footprints, About/Contact
  anchors, lantern slots, navDist() for movement). The star spawns at (0, 6); the
  camera always faces -z, toward the moon.
- Lanterns: composed slots in projects.json order across foreground, middle distance
  and background, all six visible from the desktop start view. Tier sets size only.
  Every lantern HANGS (as the model was designed) and stays still: from dark cedar
  arms (beside the low zigzag plank bridge, on a stepping stone, on the east bank),
  from a frame on the west-bank deck, and under the pavilion's front eave.
- Assets from Blender (MCP): public/models/garden/garden_kit.glb (arm, deck frame,
  pavilion, yukimi-doro) and lotus_kit.glb; the moon texture public/textures/moon.webp.
  Sources: assets/prototypes/*.blend. Kit hook offsets live in lanternSupports.js.
- Lotus: sparse and natural clusters, plus 3-4 larger hero blooms (pink / ivory,
  owner-approved 2026-12-24) by the foreground shore and the pavilion; the boat
  route, moonlight path, spawn area and lantern reflections stay open. Flowers are
  held ABOVE their leaves (placed first, taller stems); raised leaves are small and
  keep 1.5 m from any flower; flat pads vary (lotus.js).
- Garden life (world/gardenLife.js): cherry trees and vegetation from Blender:
  public/models/garden/cherry_kit_v3.glb (~710 KB; source
  assets/prototypes/sg_cherry_vegetation_kit_v3.blend, generator
  assets/prototypes/scripts/sg_cherry_kit_v3.py, which reuses v2 / v1 helpers; runs
  headless: blender -b --factory-startup). v3 = visible trunk / limbs / twigs, many
  small blossom clusters with gaps (pink / blush / pale / ivory tops, deep rose
  undersides), loose flowers on twigs; shapes Hero, Medium, Small, Wide, Young (the v2
  kit and sources are kept untouched). Each tree = wood +
  canopy (soft lumpy blossom masses, deeper rose underneath, speckled in the shader)
  + painted sakura quads on the masses (tinted per flower in the shader). Hero cherry
  on the east bank with two long limbs reaching over the water; a rounder medium tree
  on the island's west edge; small trees on the far west shore and the distant
  north-east bank; plus (2026-12-26) a medium tree on the far west shore, a second
  hero-shaped tree on the west bank reaching east over the water, and a young tree on
  the east bank by the bridge. Crowns dissolve (dithered) when the camera passes through them.
  Vegetation in natural groups (landings, tree feet, island edge, shore): grass tufts,
  tall grass, reeds with cattails, iris, clipped azalea mounds, ground cover; moss in
  shore.js. Petals drift (tumbling and turning over) from the hero and island trees
  and through the start view's foreground; 2-3 slow mist layers of long low wisps.
  Canopy rims break into sprays (shader discard by facing + noise) with shadowed
  pockets between clusters. The pavilion's warm shoji light (garden.js; point
  light not on low, water slot on all tiers).
- Celestial objects are WORLD-FIXED (sky.js CELESTIAL_R = 140): the moon is a point at
  mirrorAnchor + MOON_DIR * 140 (updateMoon() re-aims the dome disc at it each frame)
  and the NAJMA constellation group sits at mirrorAnchor scaled to that shell; neither
  follows the camera (only the far star dome does). They show parallax as you move.
- Sky reflections (sky.js MIRROR_GLSL): true planar mirror images of world-fixed
  objects (anchor + direction * 140 m), drawn where camera -> mirror image meets
  the water; never camera-relative, never faded by view direction. NAJMA's unlit
  lines show as a silver guide (sky 0.26; on the water x3.6, unlit mirrored stars
  x1.6), so the figure and its reflection read clearly before any lantern is lit.
  The moon's reflection (water.js moonLane) uses the SAME mirror model: the moon as
  a fixed point (anchor + moon direction * 140 m); its glitter column runs from that
  image toward the viewer, so it is a vertical broken column under the moon from
  every viewpoint (the old fixed lane turned into a searchlight beam from the side).
  The column is a clearly visible silver broken shimmer (lane widens with distance,
  sparkle-weighted, drifting bands). NAJMA's mirrored lines and stars waver with
  distance and break into drifting ripple bands (sky.js mirrorShimmer). The glitter is capped just under the bloom threshold (MOON_CAP), or bloom smears
  it into a milky veil over the pond on high / medium. Verify reflections with
  screenshots of the NATURAL state (never after constellation.preview()).
- Opening (default): "The Garden Between Stars" (ui/gardenIntro.js, ~10.8 s, title at
  ~9.6 s). Owner 2026-12-27: "follow the meteor along the sakura tree, like watching it
  from beneath, and continue to the meteor fall to the other side of the lake".
  THE SAKURA SHOT (0-1.4 s): deep under the east-bank hero cherry, looking up into the
  blossom, a short crane while the gaze lifts to the sky above the crown. THE WATCH
  (1.2-7.5 s): the camera stays beneath the tree (a slow drift toward the water) and
  PANS WITH THE FALLING STAR (world/starfallFx.js flight()): it appears above the
  crown, falls through / past the blossom and across the lake on ONE STRAIGHT line
  (M_FROM (68.9, 37, -75.2) -> IMPACT (-2.65, 0, 6.2), the owner's red point; open
  water left of the final view's foreground lotus, waterDist ~11.7; ~5 s, lands at
  ~6.2 s), the far side of the lake as seen from the tree. The star is walked so the
  camera turns at an even, eased rate (evenPan, angles from the watch point) while it
  drifts across the frame from the centre to low left (sStart -> sEnd, a long stroke,
  so the camera turns less and the blossom stays in view): following, never pinned.
  White-hot head, warm tail (capped to ~10 degrees of sky), fine sparks, mirrored.
  THE RISE (7.5-10.8 s): held on the splash ~1.3 s, then a bowed rise over the water
  into the final view while the garden awakens. Same line on every screen. Never
  toward NAJMA.
  At the strike (a GENTLE, SMALL landing, owner 2026-12-27): a small soft
  flash pool, three small slow concentric silver / gold rings and twinkling glints drawn by the
  water shader itself (water.js lakeWake / wakeLake / wakeLight, no extra surface),
  the lake lifts out of the gloom and stays faintly awake; the light reaches the
  garden (lighting.flare toward the impact + lighting.wake hemisphere bounce,
  atmosphere.glow on the mist, lotus glow). ?impact=x,0,z / ?mfrom=x,y,z tune it;
  ?meteor=0 = the old quieter four-ray signal above NAJMA instead. The meteor wakes the garden: NAJMA draws itself,
  lanterns kindle in a path around the pond, the moon column brightens
  (skyUniforms.uMoonReflect), the pavilion's shoji warms (garden.setGlow), fireflies,
  petal gusts, the boat glides in; the camera rises into the hero framing. The
  timeline only advances on drawn frames (never plays unseen during shader compile).
  Tap / Enter / Space x3, again (or Escape / Skip) ends it; reduced motion = end state.
  Returning visitors (localStorage sg-intro-seen) get it hurried from the start
  (~3 s, one tap ends it); Replay (HUD) asks for the full one (sessionStorage
  sg-replay); an explicit ?intro= always plays in full.
  ?intro=starfall = the meteor-impact version below, ?intro=lotus, ?intro=classic.
- Meteor opening (?intro=starfall): "Starfall Awakening" (ui/starfall.js, ~5-6 s): silence over the
  dark garden; a meteor (core, trail, shed fragments; world/starfallFx.js) crosses from
  the upper left, the camera follows it down; impact in the far lake (flash, light
  column, splash, rings, glowing fragments, a small camera kick, impact sound); the
  garden wakes in sequence from the impact outward (petal gust, lanterns by distance,
  NAJMA + reflection, fireflies, exposure reveal, the boat); the camera pulls back to
  the hero framing; title STARFALL LANTERN GARDEN + Enter the Garden / Explore the
  Website / roam. First tap / Enter / Space speeds it up, a second one (or Escape /
  Skip intro) ends it; Replay in the HUD; reduced motion = settled at once.
  ?intro=lotus = the earlier lotus opening below, ?intro=classic = the classic one.
- Lotus opening (?intro=lotus): "The Awakening of Starfall" (ui/awakening.js): a closed hero
  lotus (world/heroLotus.js) at the spawn; touch / Enter / auto after 4.5 s opens it,
  petals detach, the star rises, a meteor (world/starfallFx.js) crosses the sky and
  splashes into the far lake, NAJMA + reflections appear, lanterns greet, the boat
  glides in, title + Enter the Garden / Explore the Website / roam (~7 s; Skip intro,
  Escape; Replay button in the HUD; reduced motion = settled at once).
  Mist: world/atmosphere.js (pond layers, curved banks, puffs at trees / pavilion),
  thinned near the camera; ridges have faint snow caps and five drifting haze bands.
  Sound (audio/chimes.js, Web Audio, muted, created on first toggle): crickets,
  breeze, water, frog, pad + bloom / meteor / impact / NAJMA / arrive / chimes.
  /website/ (website/index.html, src/website/; redesigned 2026-12-26 "ink and
  starlight"): the editorial portfolio, no WebGL and no moon. Ink page (#07070f),
  hairlines instead of boxes, Space Grotesk display type, lantern gold as the one
  warm accent (project colours only as accents). Signature detail: the hero's
  star-chart plate (SVG) with NAJMA plotted from the garden's own glyph strokes,
  drawn in on load. Restrained 2D-canvas starlight in the hero only (rare meteor).
  Sections numbered in order, empty ones left out (About, Skills, Work, Experience &
  education, Contact). Work is text-led: featured projects as large entries (image
  only when a project has a real one, never filler art), the rest as an index of
  rows; a project dialog (full description, technologies, status, dates, gallery,
  links, deep link #project-<id>; full screen on phones). Quiet reveal on scroll (off
  for reduced motion), no parallax. All text from content.json with neutral
  defaults.
- Classic opening: intro.js dollies the camera from high and behind into the hero
  framing while NAJMA draws, lanterns greet, the boat glides in (openingShow.js).
  Portrait phones start under the hero cherry's limbs (held 1 s) and glide back
  to the pond. Timelines advance by real frame time capped at 0.25 s (slow phones
  stay on schedule; a warm-up stall pauses rather than skips); low tier runs 1.3x.
- Boat keys: Arrow Up / PageDown / Space next, Arrow Down / PageUp back, Escape
  leave; WASD / Arrow Left / Right leave and roam.
- Click / tap the boat while exploring = board it and sail on from the next stop
  (boatJourney.tapBoat, via movement's interceptTap); a floating "Board the boat"
  button (a real <button>) sits over the boat when the star is near; a tap on the
  boat while sailing does nothing (never restarts the journey); pointer cursor on
  hover. After any opening the star's controls are switched on in afterIntro().
- Look around (player/lookControls.js -> followCam.addLook): right-drag, Q / E, R or
  double-click re-centres; two-finger drag on touch (one finger still glides). The
  follow cam orbits the star (yaw +-75 deg, pitch -8..+18 deg); WASD follow the view.
  Not while sailing (the boat directs the camera) or with a card open.
- First-visit guide (ui/hud.js hint): a small dismissible card after the opening
  (glide, look, board, sail, step off; touch / desktop wording), once per browser
  (localStorage sg-guide-seen), reopened by the "?" HUD button, fades after 14 s.
- Lantern light: unlit = the paper's own warm amber at a low ember (emission ~0.5,
  slow ~8 s breathing), no teal tint or rim. Lit (reached / selected) = full warm
  candlelight, several times brighter, a warm halo and real warm light on the nearby
  supports, lotus and water (point lights, no shadow maps: one per lantern on high,
  the nearest 3 on medium, none on low). The garden stays predominantly cool and dark;
  warm light only touches nearby surfaces.
- Water: near-black navy, mirror-like. Dark ridge silhouettes interrupt its horizon
  reflection (the shader uses the same ridge profile as the meshes). Moon and lantern
  reflections are narrow, broken vertical streaks; ripples are gentle and elongated.
  No large white pools under the star, no cyan patches.
  Planar reflection (world/reflection.js) is an EXPERIMENT behind ?reflect=1 (high
  0.5x, medium 0.33x, never on low). Not the default until tested on real devices.
- Atmosphere: five overlapping ridge layers (world/ridges.js): tall, pale, soft far
  ranges; low, dark, sharper near ones with pine / broadleaf treelines on selected
  stretches and a faint moonlit crest rim; three haze bands between layers (the last
  is the low mist over the far water). The water shader uses the same crest profile.
  Dark indigo fog. Strong foreground / middle / background separation.
- About zone: the Moon Pavilion v2 (public/models/garden/pavilion_v2.glb, shown at
  PAVILION_SCALE 1.22; built by assets/prototypes/scripts/sg_pavilion_v2.py from the
  untouched sg_pavilion_final.blend -> sg_pavilion_v2.blend): the approved pavilion
  plus a moon-viewing platform (tsukimidai) across the front: floorboards, edge beams,
  posts into the water, a railing on the front and west sides, the east side open with
  two steps toward the bridge. The platform is a movement blocker (pond.js PLATFORM).
  Original pavilion (pavilion.glb; source
  assets/prototypes/sg_pavilion_final.blend, scripts/sg_buildings.py "moonpavilion"):
  the azumaya's open frame and concave roof + the tea house's warm shoji (back and
  half the right side), timber floor, veranda over the pond. The Deepfake lantern
  hangs from its front-eave hook (KIT_HOOKS.eave in lanternSupports.js must match).
- Bridge: a gently arched dark-wood bridge (garden.js gardenPaths) over the island <->
  east-bank channel; its footprint is a star movement blocker. Also a mossy east-bank
  path and stepping stones at two landings only. Lotus: seeded natural clusters
  (lotus.js) kept clear of the boat route, moon path and lantern reflections.
- Boat journey (player/boatJourney.js, world/boatRoute.js): boat v2 (boat_v2.glb);
  scroll / swipe drives the boat; each stop is a short plateau with a non-modal
  panel; stops exist only for lanterns that exist (projects beyond six get a lantern
  and a Jump-to entry, not a journey stop).
- Contact zone: the Wishing Pier, a dark wooden deck in the west cove with a
  snow-viewing stone lantern (yukimi-doro) at its end. The star may not glide under it.
- Also: natural stepping stones, rock groups of three, moss, iris and reeds, cherry
  trees near the shore, drifting petals, fireflies, layered mountain / forest
  silhouettes, soft clouds, low water mist.
- Style: consistently Japanese. Avoid Chinese elements: sharply upswept "flying"
  eaves on new buildings, round moon gates, red lacquer, dragons, tassels on new
  assets. (The frozen lantern is the one exception.)

## Target structure
src/
  main.js              entry, boot, quality tier, fallback decision
  core/renderer.js     renderer, composer, resize, quality settings
  core/loop.js         single rAF loop, delta time, update registry
  core/look.js         ?look=blender (+ &comp=far) visual experiment switch
  world/sky.js         star dome + constellation stars (+ their reflections)
  world/ridges.js      five distant ridge layers, treelines, haze bands (Blender look)
  world/pond.js        garden layout: pond outline, island, blockers, anchors, slots
  world/water.js       pond surface, ripples
  world/shore.js       terrain from the shoreline distance, waterline, stones, reeds
  world/lanterns.js    builds lanterns from data, proximity + ignite logic
  world/lanternSupports.js  hanging maths: support base, hook and lantern height
  world/lotus.js       lotus from the Blender lotus kit (one merged mesh)
  world/garden.js      supports, zigzag bridge, pavilion, stone lanterns (Blender kit)
  world/gardenLife.js  cherry trees, drifting petals, mist
  ui/openingShow.js    the ~5 s opening (fireflies, lanterns greet, NAJMA, boat)
  world/reflection.js  planar water reflection (experiment, ?reflect=1)
  world/layers.js      render layers (REFLECT_LAYER)
  world/shrine.js      About zone (lotus dais now; island pavilion later)
  world/pier.js        Wishing Pier (Contact zone)
  player/star.js       orb, light, trail, movement (keys + pointer)
  ui/hud.js            progress, compass arrows, "jump to" menu
  ui/cards.js          glass project card modal
  ui/listView.js       plain accessible fallback list
  audio/chimes.js      optional note per lantern, pentatonic scale
  data/source.js       the one project data source (the bundled CMS snapshot)
  data/projects.json   seed / fallback projects; data/owner.json  owner details
  player/boatJourney.js  scroll-driven boat journey, opening, stop panels, rail
  ui/loader.js         the opening (markup + CSS inline in index.html): title, tagline,
                       one line about the garden, a quiet loading line with REAL stages
                       ("Preparing the garden" = shaders, "Lighting the lanterns" =
                       models), then "Begin the journey" / "Explore freely". The garden is
                       drawn behind it as soon as the VISIBLE shaders are compiled
                       (renderer.warmup, sliced; Firefox has no parallel compile); models
                       arriving later are warmed before their first frame; hidden ones in
                       idle time. Recovery line (list) after 8 s; drawn regardless at 12 s.
                       No debug HUD. ?perf=1 logs boot timings.
  world/boatRoute.js   the route + stops (checked against obstacles)
  admin/index.html + src/admin/  private /admin/ dashboard (talks to /api/)
  server/              CMS: index.js (HTTP + static dist), api.js, auth.js, validate.js,
                       portfolio.js, uploads.js, migrate.js + migrations/, seed.sql,
                       create-admin.js; README.md (local setup). docs/RAILWAY.md, railway.json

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

## Visibility rules (dark and cinematic, but never black)
- Deep indigo / navy moonlit night like the Blender garden_v5 render: rich darkness,
  a thin subtle violet at the horizon, warm ivory lantern highlights, controlled bloom.
  The sky is dark navy (~ rgb(32, 49, 87) on screen near the top), never black.
  A large soft moon with a halo (about 15 to 20 degrees up) and its reflection on the
  water as narrow broken streaks.
- Lake: near-black navy, clearly separate from the sky because the ridges and the
  horizon band divide them; fresnel reflection of the sky, moon and ridges.
- Colour pipeline: AgX tone mapping at exposure 1.0 (= Blender's AgX at exposure 0),
  so linear values from the Blender prototypes carry straight over. Bloom threshold
  ~1.0, soft (strength ~0.4): only lit paper, the moon halo and the star glow.
- Light: very little ambient (HemisphereLight ~0.22), a cool moon key light (~0.75,
  colour (0.75, 0.82, 1.0)) that rim-lights silhouettes, and warm lantern light that
  only reaches nearby surfaces. Silhouettes (lanterns, pavilion, bridge, pier) read
  against the lighter sky and mist rather than through fill light.
- Fog: dark indigo (0.07, 0.068, 0.17), so distance sinks into haze, not lavender.
- Unlit lanterns must always be visible as warm embers (emission >= 0.45) with a slow
  breathing hint; lit ones must be unmistakably brighter (>= 3x) so visitors see
  which lantern they reached.
- The pond needs a readable edge: stones, moss, reeds, a faint silver waterline.
- A Brightness setting with 3 steps (Dim / Normal / Bright), default Normal. It adjusts
  exposure (AgX 0.85 / 1.0 / 1.2) and sky lift. Keep it in memory for the session only.
- Verify after every visual change: screenshot desktop and phone, compare with the
  Blender reference, and confirm the lake, sky, star and lanterns are clearly visible
  on a cheap phone screen at low brightness. If anything is lost in the dark, fix it.
- HUD (owner's choice, 2026-12-24): only the name card and Skip sit on glass cards; the
  other controls (sun brightness menu, music, lantern counter, Jump to, Boat / Leave)
  are bare icon + text with a dark text-shadow halo (class .bare), still WCAG AA.

## Cross-device rules (priority: phone portrait, then desktop; tablet and landscape must work)
- Viewport: use 100dvh/100svh instead of 100vh, viewport-fit=cover, and
  env(safe-area-inset-*) padding on all fixed HUD elements.
- Use Pointer Events only. Canvas has touch-action:none. Disable double-tap zoom and
  pull-to-refresh on the canvas. All buttons at least 44x44 px.
- Camera framing adapts to aspect ratio: in portrait pull back or widen the FOV so the
  lake and nearby lanterns stay in view. Compute from aspect, do not hardcode.
  Portrait (core/framing.js portraitness): vertical FOV up to 82 deg and a -4 deg yaw
  so all of NAJMA and the moon fit a tall phone.
- High tier antialiasing is FXAA at the end of the composer chain (a multisampled
  half-float target drew a blank frame on some renderers).
- Debounced resize and orientationchange handling. Pixel ratio capped by tier.
- Render scale first (core/quality.js quality.scale 0.55..1, pixel budget per tier:
  high 3.2 MP, medium 1.6 MP, low 0.75 MP): the garden is fill-rate bound (half the
  pixels = 2.5x fps on an Intel Iris Xe). watchFps lowers the scale 15% after 2 slow
  seconds (no rebuild) and raises it again with headroom; only at the floor does it
  drop a tier (a tier change rebuilds the world). Intel integrated GPUs (not Arc)
  start on low. ?scale=0.8 forces a scale. Never upgrade the tier automatically.
  three's Cache is on (a rebuild never re-downloads models).
- Handle webglcontextlost / webglcontextrestored without a blank screen.
- Add -webkit-backdrop-filter next to backdrop-filter, with a solid-color fallback.
- Audio: iOS needs a user gesture, so unlock the audio context on the first tap.
- Test matrix after each phase: 360x640, 390x844, 768x1024, 844x390 (landscape phone),
  1366x768, 1920x1080.
