# Browser API

[Install and run the examples](./README.md) · [Source and dependency notices](./NOTICE.md)

## Mount

```js
import { mount, cursorRenderer } from '@divsonar/swarm-cursor'

const swarm = mount({
  resolve: key => document.getElementById(key),
  renderer: cursorRenderer({ label: 'Editor' }),
  speed: 'auto'
})
```

Mount after `document.body` exists. Use a modern browser with ES modules, Shadow DOM, animation frames and `Promise.withResolvers`.

| Option | Meaning |
| --- | --- |
| `resolve(key)` | Required synchronous lookup. Return the current element or null. |
| `renderer` | Defaults to the silent built-in cursor. A label can be a string or a function of the change and its zero-based batch index. |
| `presentation` | Compatibility alias for `renderer`. Choose only one. |
| `speed` | Initial playback rate. Defaults to `'auto'`. |
| `muted` | Starts true. Built-in renderers are silent. |
| `reducedMotion` | Uses the browser preference unless explicitly set. |
| `onProgress(change, paint, replay)` | Optional frame feedback. `paint.visible` describes visibility. Built-in cursors set `paint.applied` at contact. |
| `onResult(receipt)` | Optional notification of a settled request. |

## Feed committed edits

```js
async function approve(id, saveAndRender) {
  await swarm.feed({ type: 'started', id })
  try {
    await saveAndRender()
  } catch (error) {
    await swarm.feed({ type: 'failed', id })
    throw error
  }
  return swarm.feed({ type: 'committed', id, target: 'approval', kind: 'style' })
}
```

The SDK never runs `saveAndRender`. Keep persistence logic outside playback and always close failed attempts. The `started` event is optional. Duplicate IDs are ignored. Do not reuse a finalized ID for a retry.

A committed event has a nonempty `id`, a semantic `target` key and a `kind`. Keys and IDs are limited to 256 characters. Optional metadata includes `text` and `beforeText` up to 32,000 characters each, and a boolean `isNew`. Text is data. The SDK leaves app content alone.

| Kinds | Required live targets |
| --- | --- |
| `box`, `text`, `line`, `asset`, `style`, `remove` | `target`. Point a removal at a surviving visible anchor. |
| `move`, `resize`, `duplicate` | `source` and `target`. Keep both anchors visible. |

Pass an array of 1–1,600 commits to `feed` to play them together. Optional `dependsOn` arrays refer to distinct earlier IDs in the same batch. Independent built-in effects can run concurrently, up to 50. Shared DOM elements are locked even when resolved through different keys. A batch that mixes new and finalized IDs rejects before playback.

## Replay and controls

`feed` and `replay` return promises for `{ status, ids }`. The possible statuses are `pending`, `failed`, `duplicate`, `played`, `replayed`, `unresolved`, `cancelled` and `empty`. Malformed events or renderer errors reject the promise. Check the receipt before showing success.

- `replay()` re-resolves targets for the last successfully played batch on this mount. Simultaneous requests share a promise. Replay never performs the application write.
- `pause()` and `resume()` freeze and resume visual work.
- `setSpeed(value)` accepts 1, 2, 3, 5, 8, 10, `'auto'` and `'instant'`. Use `PLAYBACK_SPEEDS`, `isPlaybackSpeed` and `speedLabel` for controls. Built-in Auto uses natural time. Instant and reduced motion validate anchors and skip animation.
- `setMuted(boolean)` and `unlockAudio()` forward audio controls to renderers that implement them.
- `cancel()` clears queued and active feedback. `dispose()` releases watchers, overlays and renderer resources. Neither changes app data.

## Targeting and projection

`swarm.resolve(key)` and `resolveTarget(element)` return a `Target` with `element`, `x`, `y`, `width`, `height`, `clip` and `visible`, or null. Coordinates are in CSS pixels of the mounting window. An absent, hidden or fully clipped target yields unresolved playback.

`swarm.watch(key, listener)` calls the listener immediately and on subsequent layout changes. Call the returned unsubscribe function to stop.

`inFrame(frame, selector)` accepts a trusted selector in a same-origin, script-disabled iframe with exactly `sandbox="allow-same-origin"`. Do not relax sandboxing or turn arbitrary input into a selector.

For a custom overlay, `liveProjection(swarm.resolve)` returns `projectFrame(stage)` and `afterPaint({ cursorEls })`. A `ProjectionStage` describes cursor positions, guides and edit lines. Use a `ProjectionTask` with a stable `elementId` and the reference rectangle in `to` or `from`. Supply `sourceId` and `sourceRect` for a second live anchor. Project each frame, draw it and call `afterPaint` with a map of cursor IDs to elements. `MissingTarget` reports a missing reference or vanished anchor.

## Custom renderers

For a simple host animation, `hostEffects` accepts a callback that returns a finite Web Animation of up to 60 seconds.

```js
import { hostEffects } from '@divsonar/swarm-cursor'

const feedback = hostEffects(({ element }) =>
  element.animate([{ outlineOffset: '6px' }, { outlineOffset: '0px' }], { duration: 250 })
)
```

Pass the result as `renderer`. For a custom runtime, implement the exported contracts.

```ts
interface Renderer {
  play(context: RendererContext): Playback
  unlockAudio?(): void
  dispose?(): void
}

interface Playback {
  finished: Promise<{ status: 'played' | 'unresolved', record?: unknown }>
  pause(): void
  resume(): void
  cancel(): void
  setSpeed(rate: PlaybackSpeed): void
  setMuted(value: boolean): void
}
```

`play` returns a playback synchronously. The context carries validated read-only `changes`, `replay`, optional `previous`, live `resolve(key)`, initial `speed`, `muted`, `reduced` and optional `progress(change, paint, replay)`. Own the renderer’s scheduling, dependencies, reduced-motion behavior and cleanup. Re-resolve each target as the layout changes.

Resolve `finished` after removing visual effects. Return `unresolved` for an unavailable target. Reject on an implementation error. An optional successful `record` is passed back as `previous` on replay. Store presentation information only. `cancel()` must release work promptly and settle the playback. `Presentation` and `PresentationContext` are compatible type aliases.

## Local file adapter

`originalRenderer(file)` from `@divsonar/swarm-cursor/original` takes a user-selected `File` or `Blob` and returns a promise for a renderer. It rejects paths, URLs, missing or incompatible files and blocked module imports. Call it from a file input change handler or after an explicit user action. Display the error in a text node and keep the working mount until verification succeeds.

The adapter verifies the pinned size and SHA-256, imports selected declarations through a temporary blob URL, and revokes the URL. It uses the original pointer, movement and click methods. It never starts the extension, scans the page, uploads a file or caches it across reloads. It does not recreate the complete website showcase. See the [three-step setup](./README.md#use-the-original-runtime).
