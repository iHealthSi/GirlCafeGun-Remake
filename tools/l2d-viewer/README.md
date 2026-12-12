# Live2D viewer

A local page that shows every Live2D model of Girl Cafe Gun the way the game plays it: the idle sequence, the touch
reactions, look-at and hair physics. It also saves a model as standard Cubism files and exports a seamless loop
video with a transparent background. It also plays the game's Spine animations (dress-up skins, animated cards with
their backgrounds, the title girls), the four Unity sprite-rig animations, and shows the four title screens as the
phone shows them, with the Sky title's cherry petals and light.

This folder holds code only. It reads the game data you already have; no game picture, model or table is in the
repository.

## Start

    python tools/l2d-viewer/l2d_viewer.py serve --data <game data folder> --apk <release APK> --open

The page is http://127.0.0.1:4330 (this computer only). `Ctrl+C` stops it.

- **Game data folder** (`--data`, or `GCG_DATA`): the folder that holds `setting.u`, `lang.u` and `l2d/girlNN/*.u`.
  That is the app's `files/` folder, or the place where you unpacked the data packs (the same folder the story
  editor uses).
- **Release APK** (`--apk`, or `GCG_APK`), optional:
  - It gives the card names. The card table in `setting.u` is a binary object whose layout is in the APK's code;
    `release/client/asset_tools.py` reads it from there. The tool looks for that folder in `GCG_CLIENT_DIR`, then in
    its own repository, then (a copy inside the Offline repository) in `repos/GirlCafeGun-Remake*/release/client`.
    Not found: the models are listed as "Model N", and the start log says why.
  - It also gives the Live2D models that only the APK holds: custom girl Neptune (girl 27) and outfit 9101 of girl 7.
  - Without it, card models are listed by outfit and id.
- Needs Python 3.10+ with the packages of `release/client/requirements.txt`, and a browser with WebGL. The first
  start reads the tables (a few seconds); each model is unpacked the first time it is opened (about 1 s, a base
  body about 8 s), or all at once with `prepare` or Settings.

Other commands (same `--data` and `--apk`):

| Command | Result |
|---|---|
| `prepare [--force] [--clear]` | unpacks every model once (about 8 min for 343 models), so the page opens each one at once |
| `list [--girl 04] [--find TEXT]` | the catalog, one model per line: key, girl, model name, kind |
| `extract girl04/l2d8001 [--out DIR] [--no-patches]` | standard Cubism files: model3, moc3, physics3, motion3 per clip, textures (with the model's patches: open the `.patched.model3.json` when there is one) |
| `export girl04/l2d8001 [--out DIR] [--seconds 6] [--height 1600]` | loop video (.webm, VP9 with alpha) and a gate report; any key (Spine, rig, `title/sky`); Spine scenes: `--no-background`, `--no-logo`, `--no-effects` |
| `patches list \| status KEY \| apply KEY ID \| revert KEY ID \| default KEY \| check ID --key KEY` | asset fixes applied after unpacking ([PATCHES.md](PATCHES.md)) |
| `check DIR` | files-only check of an export folder |
| `setup --framework-src DIR` | builds the Live2D framework for the page (see Setup) |

Everything the tool writes goes to `tools/l2d-viewer/work/` (`--cache`, `L2D_VIEWER_CACHE`): tables, unpacked
models, thumbnails, exports. Delete it at any time. `work/` is in `.gitignore`.

**Settings** (button at the top right) shows how many models are unpacked and how much disk they use:
- **Unpack missing models** unpacks the rest in the background, with progress; the page stays usable.
- **Re-extract all models** unpacks them again, for example after a game data update.
- **Clear unpacked data** deletes the unpacked models and thumbnails.
- The list at the bottom shows every patch.

On the first visit, with nothing unpacked yet, the page offers the one-time unpack. A model that is not unpacked
yet still opens: it is unpacked when you pick it (about 1 s; a base body about 8 s).

## Setup: the Live2D runtime

The page draws the models with the official Live2D Cubism Core and Cubism Web Framework. Live2D's licences do not
allow them in this repository, so put them in `work/vendor/` yourself, once:

1. Cubism Core for Web: `tools/l2d-viewer/work/vendor/live2dcubismcore.min.js`
   (https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js; tested with Core 5.1).
2. Cubism Web Framework: clone https://github.com/Live2D/CubismWebFramework (tested with 5-r.5, commit `d4da0aa`),
   then `python tools/l2d-viewer/l2d_viewer.py setup --framework-src <clone>/src`. This turns the TypeScript
   sources into browser modules in `work/vendor/framework/` and copies `Shaders/WebGL` to `work/vendor/shaders/`.
   It needs Node 24 or newer (it uses Node's own TypeScript transform; no npm package).
3. For `export` only: Playwright in the global npm root (`npm install -g playwright`), Microsoft Edge, and ffmpeg
   with ffprobe on `PATH`.

## What it shows

- **Catalog**: every model under `l2d/`, with the English girl and card or dress names of the game tables. The list
  has two sections: Girls (girl 1 to 99) and Other characters (girl 101 and up). Kinds:
  - Card: a card's model.
  - Live2D card: the moving card art (`H80NN` -> `l2d80NN`, `S0NN` -> `l2d50NN`, `S3xxx` -> `l2d3xxx`).
  - Dress-up skin (`girl/SpineSuit`).
  - Base body (`l2d00`, see below).
  - Model: no name found.
  - Left out: a bundle too small to hold a model. The game data has one, `l2d/girl111/l2d999.u` (363 bytes, only a
    text asset named `encrypt`).
- **As in game**: the idle sequence of the game tables (`live2d/action.txt` row `loop_day`, pledge cards
  `ui_shiyue` -> `sequence.txt` -> `motions.txt`), one weighted pick per step, 0.3 s cross-fades.
  - Touch: the areas of `action.txt` in model units. The pointer turns into a finger over an area that would react,
    and "Show touch areas" draws them.
  - Head: stroking it for 0.8 s plays the "love" reaction.
  - Drag rows move their parameter (skirt, ribbon) and spring back. The game's drag maths is C#, so the scale here
    is a guess.
  - Content level is the table's `lockLevel` (game default 3).
  - Look-at follows the pointer while it is pressed, with the ranges of `look_at.txt`.
- **One clip**: any clip of the model, looping.
- **Layers**: the model's parts as a tree with their meshes.
  - A tick hides or shows a mesh or a whole part; a filter finds layers by id.
  - Hovering a row outlines it on the canvas.
  - Hidden layers stay hidden in screenshots and are left out of the export.
- **Base bodies** (`l2d00`, one per girl 1 to 16): no screen of the game shows them, and their own clip is a short
  clip that jerks the hand between poses (kept as `<clip>_own`).
  - Patch `base-body-clips`: they play the clips and table rows of the girl's outfit whose rig matches best. A
    parameter or part that those clips leave alone keeps the base clip's value at time 0.
  - Patch `skin-tone`: Lida (girl 11) has light skin in her base texture and tan skin in all her outfits; the
    patch uses recoloured copies of her textures.
  - Patch `base-body-blush`: Yui (girl 16) has hard, dotted rings as cheek blush in her base texture and soft
    blush in all her outfits; the patch uses a copy of her texture with the outfits' blush.
- **Patches**: code that fixes a model after unpacking, never game files. The Patches section of the right panel
  switches each one on or off for the open model; off shows the game's own files exactly. How patches work, how to
  write and check one: [PATCHES.md](PATCHES.md).
- **Save**: screenshot (tight, transparent PNG), model files as .zip, loop video.

Not shown: voice audio (only the voice event name), the blink and breathing the game adds in C# (the clips already
blink), affection bands other than 26 to 55, the day/night loop switch.

### Spine models and title screens

- **Spine models**: every Spine bundle of `2danimation/` (120 in the EN 1.0.9 data, all Spine 3.8 JSON). Badge
  "Spine". Names from the tables:
  - Dress-up skin: `girl/SpineSuit.txt` row with this girl and `ModelId` (its `ModelName` text; `ClothName` swaps two
    skin names in the game's text). 30 of the 48 skins are Spine, 18 are Live2D; all 48 are listed.
  - Animated card: the card whose `L2dCardId` is `girlNN_S3xxx` (the card prefab loads `girlNN_2da3xxx`), else the
    card `xxx` of that girl [INFER]. No name found: "Spine N".
  - Title animation: `girl1002_2da01..03`, the girls of the snow, sky and shards titles.
- **Animated cards** show their card: the background picture of the card prefab (`l2dcard/girlNN_s3xxx_prefab.u`,
  ImgCard, from `l2dbg/`) under the Spine, and the prefab's pictures over it (Top, Girl, Che, MT, "ImgCard (1)": a
  Canvas with override sorting, drawn by its sorting order; girl09/2da3022 has a boy on a bicycle in front of her).
  The game places the Spine in C#; here the place comes from `card_layouts.json`: `fit_cards.py` fits the Spine's
  first frame into the card's static art (`cardbig/`). Clear fits have scale 1 or 1.9424 (1080 / 556); a card
  without a clear fit takes that rule at the card centre [INFER]. Option "Background picture" shows the girl alone.
- **Title screens** (section at the top): hall, sky, snow and shards as `title_screens.lua` of the phone build sets
  them: background picture covering a 19.5:9 phone screen, the Spine girls at the prefab's place and scale, the logo.
  The view is cropped to the screen. Options: background picture, title logo, petals and light. The hall girls
  picture uses a place measured on a phone screenshot (`spine_catalog.py`).
- **Sky title particles**: the 26 particle systems of `UI_Login` `PnlBGEffect/eftParent4` (cherry petals, light rays,
  haze, flares), read by `unity_particles.py` and played by `web/particles.js` (own code: rate and burst emission, box
  and cone shapes, start values, gravity, velocity and limit velocity over lifetime, size, rotation and colour over
  lifetime, texture sheets, billboard and stretched quads, prewarm). The "back" group draws behind the girls, the rest
  in front. The tint of the Kingsoft particle shaders is taken as doubled, like Unity's legacy particle shaders
  [INFER]; with it the rays match the phone shot best.
- **Sprite rigs**: the 4 bundles of `2danimation/` that hold a Unity scene, not a Spine skeleton: `girl03_2da3022`,
  `girl10_2da80011` (a fish), `girl14_2da3008` and `bglogin02_2da` (an old title that `UI_Login.lua` no longer loads;
  listed as "Old title"). Badge "Sprites". `unity_rig.py` reads transforms, SpriteRenderers, the sprite meshes and
  their 2D Animation SpriteSkin bones, and each Animator's default clip; `web/rig-model.js` plays them. Each bundle
  holds every root object twice (one copy with its Animators, one still copy): the animated copy shows, the still
  copy starts unticked in Layers. Some bglogin02 clips name bones that have moved since (Unity skips those too).
- "As in game" loops the model's stand (or idle) animation; "One clip" plays any animation. Layers are the slots (a
  rig: its sprites). Screenshot, model .zip and the loop video export work for all of them.
- Loop video of a Spine model, card, title or rig: the clip is an exact loop (no physics). A card or title exports its
  scene (no transparent background: the margin and background gates then only report). The particles restart every
  video length with the same random numbers after a warm-up of whole video lengths, so the last frame meets the first;
  in this mode a system's particle cap becomes a rate cap (cap / mean lifetime).
- The Spine player (`web/spine.js`) is written for this tool from the published Spine 3.8 JSON format; it holds no
  Esoteric Software runtime code (the Spine runtimes need a Spine Editor licence). It does what the game's skeletons
  use: all bone inherit modes, IK (one and two bones, softness, stretch), transform and path constraints, weighted
  meshes, deform, draw order, clipping (stencil), normal, additive, multiply and screen blending, two-colour tint.

## How it works

| File | Job |
|---|---|
| `game_data.py` | the tables the catalog needs, written as text from `setting.u` and `lang.u` (card table: `asset_tools.typed_tables` with the APK) |
| `unity_l2d.py` | bundle -> standard Cubism files. moc3 from the `CubismMoc` byte[] (unscrambled, see below); physics from `CubismPhysicsController`; every AnimationClip from Unity's streamed/dense/constant data to motion3 (each cubic key segment becomes one exact Bezier) |
| `catalog.py` | names and kinds; the in-game behaviour resolved to clips that exist in the bundle |
| `patching.py`, `patches/` | the patch framework (find, apply, revert, compose, check) and the patches; `PATCHES.md` |
| `base_models.py` | base-body measurements used by the two patches: donor outfit, rest values, skin stats and recolour |
| `unity_spine.py` | Spine bundle -> skeleton .json, .atlas, page PNGs; title pictures |
| `spine_catalog.py` | Spine and rig keys (`girlNN/2daXX`, `title/<name>`), their names, the title screen layouts, the animated card scenes |
| `fit_cards.py`, `card_layouts.json` | the Spine place on each animated card, fitted to the card art (run by hand; numpy) |
| `unity_particles.py` | Unity particle systems of a prefab -> particles.json + textures |
| `unity_rig.py` | Unity sprite rig -> rig.json + texture pages |
| `l2d_viewer.py` | the commands and the page server |
| `web/` | the page; `runtime.js` drives the Cubism framework (exact-time clip evaluation for exports, look-at, picking), `core-shim.js` lets framework 5-r.5 run on Core 5.1; `spine.js` is the Spine player, `spine-model.js` gives it the members the page uses on a Live2D model, `particles.js` plays particle systems, `rig-model.js` plays sprite rigs |
| `export.py`, `render.mjs`, `gates.mjs` | export: headless Edge renders frames at exact clip times, ffmpeg encodes VP9 with alpha, the gates check the result |
| `build_framework.mjs` | framework TypeScript -> browser modules |

Facts the decoder and the export rely on:

- **moc3 scrambling.** The game scrambles its moc3 files (`CubismMoc.encrypt`): byte `p` is swapped with byte
  `p + 4072` for every `p = 4082 + 8154 k`. Unscrambled, the moc3 of girl04 l2d00 equals the clean moc3 of an
  independent extraction byte for byte. Left scrambled, a few values per model are wrong, which shows as broken
  hair, black patches and stray meshes.
- **Start state.** The baseline is the prefab's `CubismParameter.Value` and `CubismPart.Opacity`, not the moc3
  defaults. A parameter the playing clip does not animate returns to that value every frame, as Unity's Animator
  writes defaults back.
- **Curve order.** Clip curves are written Parameter first, then PartOpacity. The framework reads them in that
  order and stops at the first curve out of order. Unity's binding order mixes them, and the live page would skip
  curves (in 916 of 1238 clips measured).
- **Clipping masks.** One mask buffer holds 36 mask contexts; the renderer gets as many buffers as the model
  needs.
- **Exact loop clock.** The framework's own motion clock drifts by a frame per loop. The export therefore
  evaluates the clip at `(frame mod N) / fps`.
- **Physics period.** The hair physics settles into an exact cycle, but late and not always one clip loop long.
  Measured (first loop whose parameters equal those p loops earlier, bit for bit): girl02/l2d17 1 loop from loop
  15, girl08/l2d21 2 from 27, girl13/l2d14 2 from 49, girl12/l2d07 8 from 51, girl06/l2d08 14 from 64. The
  renderer warms up at least 8 loops, then loop by loop until the state repeats (`--warmup-max-loops`, 256), and
  makes the video a whole number of cycles long (up to `--max-seconds`, 30), so the last frame meets the first
  byte for byte.
- **Loop flags.** Every clip of the game has Loop Time set.

Export gates, each printed as `GATE <name> PASS|FAIL {numbers}`:
- frames;
- seam: exact, `--seam-max-diff N` allows N;
- margin;
- background;
- motion;
- webm: VP9 with alpha in every decoded frame.

`GATE tearing INFO` is a report, not a gate: the frames with more detached pieces (at least 0.1 % of the drawing)
than the frame with the fewest. Many models have parts that leave the body in some frames only (floating flowers,
crystals, fish, tail blades), and pixels cannot tell those from a torn strand, so look at the frame it names.

The last line is `EXPORT OK <dir>` or `EXPORT FAIL <reason>`.

The page server listens on 127.0.0.1 only, answers only requests whose `Host` and `Origin` name it, checks every
export request, and runs one export at a time.

## Tests

    python -m unittest discover -s tools/l2d-viewer -p "test_*.py"

Without game data only the synthetic tests run. Set `GCG_DATA` (and `GCG_APK` for the card table) to run the tests
on real models; `L2D_REFERENCE` (the girl04/l2d00 folder of an independent extraction) adds the byte comparison.
`test_spine.py` runs `node test_spine_js.mjs` (the Spine player's maths on small skeletons) when Node is on `PATH`.
