# SEV-2: The Sovereign Clearinghouse — Asset Licenses & Attribution

All bundled textures, HDRIs, and 3D models under `sev2/assets/` (and reused from `sev1/assets/`) are strictly **CC0 1.0 Universal (Public Domain)**:

- **Poly Haven 2K PBR Textures (CC0)**:
  - `marble_01` (`sev2/assets/textures/marble_{diff,nor,rough}.jpg`)
  - `granite_tile_02` (`sev2/assets/textures/granite_{diff,nor,rough}.jpg`)
  - `blue_metal_plate` (`sev2/assets/textures/titanium_{diff,nor,rough}.jpg`)
  - `brushed_concrete_03` (`sev2/assets/textures/concrete_{diff,nor,rough}.jpg`)
- **Poly Haven 2K HDRI (CC0)**:
  - `shanghai_bund` / `cinema_lobby` (`sev2/assets/hdri/citadel_night_2k.hdr`)
- **Reused CC0 GLB Models from `/sev1/assets/models/`**:
  - `car_hd.glb`, `sculpture_abstract.glb`, `sculpture_glass.glb` (3DAssets.dev / Poly Haven CC0)
- **Runtime Libraries (CDN, Open Source)**:
  - Three.js r170 (MIT)
  - Pyodide v0.26.4 CPython WebAssembly (MPL-2.0)
- **Soundtrack & Audio**:
  - 100% original procedural Web Audio synthesis in `sev2/audio.js` + Deepgram Aura-2 TTS via Cloudflare Workers AI.

This license file stays in source control and is excluded from `_site/` build output.
