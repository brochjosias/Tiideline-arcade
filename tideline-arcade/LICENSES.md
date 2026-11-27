# Asset sources and license status

## Challenge art and sound assets

The art, sprite sheets, tiles and WAV files in `public/assets/` were copied from the asset directory linked by the game challenge:

- Source: [Jungle Gaming game-developer-challenge assets](https://github.com/junglegaming/game-developer-challenge/tree/main/assets)
- The supplied image, effects and WAV files are retained under their original folder structure. Ship art, explosions, cannon shots, damage, pause/result cues and ocean ambience use that package.
- The upstream repository contains the challenge README and asset directory, but no repository license file or per-asset license/notice was present when checked on 2026-11-27. The challenge asks candidates to use these assets, but that alone does not state redistribution or commercial-use terms. No specific asset license is asserted here.

The challenge specification explicitly provides this asset directory for the implementation. Confirm the upstream rights before publishing the artwork or WAV files publicly or using them outside the challenge context. The project keeps source attribution and filenames; it does not invent a license.

## Fonts

The CSS requests `DM Sans`, `DM Mono` and `Playfair Display` with local fallback families. No font files are bundled or fetched from a font service. If the interface is changed to load font files, add their source and license here.

## Runtime and development dependencies

Dependency versions and license metadata are pinned by `pnpm-lock.yaml` and package metadata. Inspect each installed package's `LICENSE` file when producing a third-party notice for a redistributed build.
