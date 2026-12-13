# Build from source

Use Node.js 24.4 or later, pnpm 11.25.0 and a system `tar` command. The browser tests use an existing installation of Microsoft Edge on Windows or Google Chrome elsewhere. Set `CHROMIUM_PATH` to select a compatible browser executable.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run pack:sdk
pnpm test
```

The first command installs two development tools. Use `--offline` when they are already cached. The packer compiles the reviewed source files in memory and writes the SDK tarball, agent setup and checksums to `artifacts/`. The optional `pnpm run build` command writes modules and declarations to `core/` for development.

The tests install the local tarball offline in a fresh project and run the documented workflow in a browser. They verify source-independent installation, live targets, replay, failed edits, custom renderers and rejection of invalid files. The optional valid-file test is manual and requires a separately authorized input. Follow [Use the original runtime](./README.md#use-the-original-runtime).

## Review changes

- Review implementation changes and their provenance before changing any SHA-256 in `tools/inputs.json`. The checks use UTF-8 with LF line endings.
- Keep source files, generated modules and other package files explicit in the build allowlist. The packer checks the full inventory and each packed file.
- Keep documentation examples runnable. The setup generator takes its snippets and creator links from the README. Repack and run the tests after documentation edits.
- Keep third-party source, assets and user-selected files out of commits and release artifacts. Record any new dependencies and their notices separately.

See [notices and provenance](./NOTICE.md) for the current distribution boundary.
