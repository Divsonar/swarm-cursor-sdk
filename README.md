# Swarm Cursor SDK

Show a named cursor at the exact element your app changed. Replay the edit after a scroll, resize or rerender without repeating the write.

Your app saves the change. Swarm Cursor resolves the target in the current layout and draws the gesture. The default renderer has no runtime dependencies, remote assets or API keys.

[Release v0.3.1](https://github.com/Divsonar/swarm-cursor-sdk/releases/tag/v0.3.1) · [Documentation](https://divsonar.github.io/swarm-cursor-sdk/docs/) · [Setup for coding agents](https://github.com/Divsonar/swarm-cursor-sdk/releases/download/v0.3.1/setup.txt)

**The SDK source is publicly viewable. No license is granted.**

**Credits**

- **Joel Califa** created the [original Swarm](https://github.com/califa/swarm-site).
- **Dhvanil Patel** created [Swarm Rebuild](https://github.com/DhvanilPatel/swarm-cursors), the upstream extension supported by the optional adapter.
- **Holden Han / Divsonar** created the SDK, its built-in renderer and the adapter.

Credit does not grant permission to redistribute anyone’s work. The upstream runtime and assets are excluded. See [notices and provenance](./NOTICE.md).

## Quickstart

For authorized use, download [`divsonar-swarm-cursor-0.3.1.tgz`](https://github.com/Divsonar/swarm-cursor-sdk/releases/download/v0.3.1/divsonar-swarm-cursor-0.3.1.tgz) and [`SHA256SUMS`](https://github.com/Divsonar/swarm-cursor-sdk/releases/download/v0.3.1/SHA256SUMS) from the release. Verify the tarball’s SHA-256 and put the file in `vendor/` at the root of a project with a `package.json`. Run this from the project root with pnpm.

```sh
pnpm add --offline --ignore-scripts ./vendor/divsonar-swarm-cursor-0.3.1.tgz
```

Save this as `index.html` beside `node_modules` in a new project. Serve it over HTTP with your development server. Click **Add one**, then **Replay**. The **Review** cursor visits the count twice. The count increases once.

```html
<!doctype html>
<button id="save">Add one</button>
<output id="count">0</output>
<button id="again" disabled>Replay</button>
<script type="module">
  import { mount, cursorRenderer } from './node_modules/@divsonar/swarm-cursor/core/index.js'

  const find = id => document.getElementById(id)
  const swarm = mount({ resolve: find, renderer: cursorRenderer({ label: 'Review' }) })
  const count = find('count')
  count.value = localStorage.getItem('edit-count') || '0'

  find('save').onclick = async () => {
    const id = String(Number(count.value) + 1)
    localStorage.setItem('edit-count', id)
    count.value = id
    const result = await swarm.feed({ type: 'committed', id, kind: 'text', target: 'count' })
    find('again').disabled = result.status !== 'played'
  }
  find('again').onclick = () => swarm.replay()
</script>
```

Using a bundler? Import `mount` and `cursorRenderer` from `@divsonar/swarm-cursor`. The relative import above is for a plain HTML development example.

### Run the included smoke test

No development server is needed for this check. With Node.js 24 or later, run the following command and open the URL it prints.

```sh
node ./node_modules/@divsonar/swarm-cursor/smoke/serve.mjs
```

Keep **Built-in cursor** selected and click **Run smoke test**. Look for **Passed · 1 save, 1 replay**. Press Ctrl+C in the terminal when finished.

## Use the original runtime

This optional adapter supports one verified revision of [Dhvanil Patel’s Swarm Rebuild](https://github.com/DhvanilPatel/swarm-cursors/blob/eef4b5e38dcfe30064d5272d8ce5ee738d855f80/swarm-rebuild/swarm.js). The source is a Chrome extension script with its own startup logic. The adapter works with the pinned extension file. The adapter uses the original cursor movement, click and drawing methods without running the extension.

1. **Get permission and the official file.** If authorized for your use, [download the pinned swarm.js from GitHub](https://raw.githubusercontent.com/DhvanilPatel/swarm-cursors/eef4b5e38dcfe30064d5272d8ce5ee738d855f80/swarm-rebuild/swarm.js) and save the unmodified file outside your project. Public source access grants no reuse rights.
2. **Supply the local file.** In the included smoke test, select **Original runtime** and choose the file. The browser verifies the exact bytes. The file stays in the tab.
3. **Run the smoke test.** Click **Run smoke test**. Check the original cursor on both passes and confirm one saved edit. Select the file again after a reload.

For an app integration, pass an HTML file input to this helper after the user chooses a file. Supply the returned controller to the same edit handlers used above. Replace an existing controller only after the new one mounts successfully, then dispose the old one.

```js
import { mount } from '@divsonar/swarm-cursor'
import { originalRenderer } from '@divsonar/swarm-cursor/original'

async function useOriginal(input) {
  const file = input.files[0]
  if (!file) throw new Error('Choose an authorized swarm.js file.')
  const renderer = await originalRenderer(file)
  return mount({ renderer, resolve: key => document.getElementById(key) })
}
```

This bridge is maintained by Swarm Cursor. It requires a secure browser context with Web Crypto and support for local `blob:` module imports. Keep your existing security policy. Never upload, commit or deploy the runtime without permission for that use.

## Connect a real edit

- Resolve stable keys to the current DOM nodes. Use a fresh action ID for every save attempt.
- Send `started` while saving and `failed` on rejection. Send `committed` only after persistence and the DOM update. A playback error must never retry a write.
- Use `swarm.replay()` for the last played batch and `swarm.dispose()` on unmount.

See the [API guide](./INTEGRATION.md) for batches, iframe targeting, renderer controls and custom renderers.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No cursor | Make the target visible before committing. Reduced motion and Instant skip visual effects. |
| Replay returns `empty` | Wait for a committed batch to finish with `played`. |
| Missing or incompatible file | Choose the raw file from the exact pin. HTML pages, changed line endings and other versions fail verification. |
| Browser blocks the optional module | Keep the built-in cursor. Do not weaken your content security policy. |
