# Notices and provenance

## First-party distribution

Holden Han / Divsonar created the SDK, the built-in renderer and the optional adapter. The SDK source is publicly viewable. No license is granted. Separate creators retain all rights to their work.

| Component | Provenance and scope |
| --- | --- |
| `index` and `types` | First-party mount, validated events, replay, controls and public browser types. The supported speed values and labels are defined locally. |
| `targets` and `projection` | First-party live geometry, clipping, frame access checks, reflow projection and watchers. |
| `host` | First-party Web Animations integration, DOM locks and per-batch elapsed frame time. |
| `cursor` | First-party CSS pointer drawn with a clipped element, plain text label and browser frame updates. No external art, fonts, sound or styles. |
| `original` | First-party optional adapter with a digest, byte ranges and method calls. No upstream implementation or asset is embedded. |
| Smoke test | First-party HTML, CSS, browser script and a Node standard-library server that serves only the test and compiled modules. |

The shipped browser modules and declarations are generated from the seven reviewed TypeScript files. The source tree records normalized input digests in `tools/inputs.json`. The browser package has no runtime dependencies. It contains no site bundle, example recording, external source file, source map or embedded third-party image.

## Optional upstream source

[Joel Califa](https://github.com/califa/swarm-site) created the original Swarm. Dhvanil Patel created [Swarm Rebuild](https://github.com/DhvanilPatel/swarm-cursors). The adapter targets [this extension revision](https://github.com/DhvanilPatel/swarm-cursors/blob/eef4b5e38dcfe30064d5272d8ce5ee738d855f80/swarm-rebuild/swarm.js). Neither project is distributed here. The authors have not supplied this adapter. Public access to the source and permission to show a demo do not establish redistribution rights. Obtain your own authorization before supplying or adapting the file.

The experimental adapter accepts exactly one unmodified extension script.

| Identifier | Value |
| --- | --- |
| Commit | `eef4b5e38dcfe30064d5272d8ce5ee738d855f80` |
| File | `swarm-rebuild/swarm.js` |
| Size | 153,179 bytes |
| SHA-256 | `b3b16e41ea033e3dd9870f9adcb0f5398d41d35a45d0f2dcc8ef5a4d3b245d40` |

The verifier checks the digest before interpreting any supplied bytes. The adapter uses declaration ranges for pointer helpers, the view and motion. Extension startup, page capture and audio are excluded from the local integration. No link in the documentation is a license.

## Development tools

These tools are installed separately for development. Their implementations and license files are not bundled in the browser package or source snapshot.

| Tool | Use | License and notices in the installed dependency |
| --- | --- | --- |
| TypeScript 5.9.3 | Compile modules and type declarations | Apache-2.0 · `typescript/LICENSE.txt` and `typescript/ThirdPartyNoticeText.txt` |
| Playwright Core 1.65.2 | Browser regression tests | Apache-2.0 · `playwright-core/LICENSE`, `playwright-core/NOTICE` and `playwright-core/ThirdPartyNotices.txt` |

The development tools' licenses cover those tools. They do not license this SDK, the optional upstream script or associated assets.
