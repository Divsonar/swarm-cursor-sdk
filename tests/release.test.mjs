import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { createConsumer, open, example, root, file, archive, manifest } from './consumer.mjs'

let env
before(async () => { env = await createConsumer() })
after(async () => { await env?.close() })

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const instructions = () => readFile(join(root, 'artifacts/setup.txt'), 'utf8')
const pkg = '@divsonar/swarm-cursor'

test('archive and install match the allowlist byte for byte with no workspace links', async () => {
  const bundled = JSON.parse(await readFile(join(env.sdk, 'package.json')))
  assert.equal(bundled.name, pkg)
  assert.equal(bundled.version, manifest.version)
  assert.equal(bundled.private, true)
  assert.equal(bundled.license, 'UNLICENSED')
  for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies', 'scripts', 'bin']) {
    assert.equal(bundled[key], undefined)
  }
  assert.deepEqual(Object.keys(bundled.exports), ['.', './original', './guide', './package.json'])
  const entries = ['package.json', ...manifest.files].sort()
  const listed = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trim().split(/\r?\n/)
  assert.deepEqual(listed.sort(), entries.map(name => 'package/' + name))
  const installed = await readdir(env.sdk, { recursive: true, withFileTypes: true })
  assert.deepEqual(installed.filter(f => f.isFile()).map(f =>
    relative(env.sdk, join(f.parentPath, f.name)).replaceAll('\\', '/')).sort(), entries)
  assert.ok(!relative(await realpath(env.app), await realpath(env.sdk)).startsWith('..'))
  for (const entry of entries) {
    assert.doesNotMatch(entry, /\.map$|\.(?:png|svg|css|woff2|wav|webm|zip)$/)
    const bytes = await readFile(join(env.sdk, entry))
    assert.deepEqual(bytes, execFileSync('tar', ['-xOzf', archive, 'package/' + entry]))
    if (entry.startsWith('core/')) {
      assert.doesNotMatch(bytes.toString(), /sourceMappingURL|data:(?:audio|image)|https?:|\b(?:fetch|WebSocket|XMLHttpRequest|eval)\s*\(/)
    }
  }
})

test('README, agent setup, digest, local install and example agree', async () => {
  const setup = await instructions()
  const readme = await readFile(join(env.sdk, 'README.md'), 'utf8')
  const sums = await readFile(join(root, 'artifacts/SHA256SUMS'), 'utf8')
  assert.ok(sums.includes(digest(setup) + '  setup.txt'))
  assert.ok(sums.includes(digest(await readFile(archive)) + '  ' + file))
  assert.ok(setup.includes(digest(await readFile(archive))))
  for (const match of readme.matchAll(/^```(?:sh|html|js)\n([\s\S]*?)\n```$/gm)) assert.ok(setup.includes(match[1]))
  assert.ok(setup.includes('pnpm add --offline --ignore-scripts ./vendor/' + file))
  const assets = 'https://github.com/Divsonar/swarm-cursor-sdk/releases/download/v' + manifest.version + '/'
  for (const text of [readme, setup]) {
    assert.ok(text.includes('The SDK source is publicly viewable. No license is granted.'))
    assert.ok(text.includes(assets + file) && text.includes(assets + 'SHA256SUMS'))
    assert.doesNotMatch(text, /-rc\.|release candidate|license decision/i)
  }
  assert.ok(setup.includes('https://raw.githubusercontent.com/DhvanilPatel/'))
  assert.doesNotMatch(setup, /localhost|127\.0\.0\.1|[A-Z]:\\|private\s+(?:build|archive|workspace)|npm (?:i|install) @/i)
})

test('consumer typechecking covers the default mount, custom renderer and local File contract', async () => {
  const source = `import { mount, cursorRenderer, hostEffects, type Renderer } from '@divsonar/swarm-cursor'
    import { originalRenderer } from '@divsonar/swarm-cursor/original'
    const resolve = (id:string) => document.getElementById(id)
    const host: Renderer = hostEffects(t => t.element.animate([], {duration:20}))
    const custom: Renderer = {play(context) {return cursorRenderer({label:'Review'}).play(context)}}
    const swarm = mount({resolve})
    mount({resolve, renderer: custom})
    mount({resolve, presentation: host})
    mount({resolve, renderer: await originalRenderer(new File([], 'swarm.js'))})
    swarm.feed({type:'committed', id:'ok', kind:'style', target:'status'})
    // @ts-expect-error move needs a source anchor
    swarm.feed({type:'committed', id:'bad', kind:'move', target:'status'})
    // @ts-expect-error the optional adapter only accepts browser files or blobs
    originalRenderer('file.js')
  `
  await writeFile(join(env.app, 'consumer.ts'), source)
  execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--strict', '--noEmit',
    '--module', 'NodeNext', '--target', 'ES2022', '--lib', 'ES2024,DOM,DOM.Iterable', 'consumer.ts'],
    { cwd: env.app, stdio: 'inherit' })
})

test('smoke server exposes only its page and modules, accepts no upload', async () => {
  for (const route of ['swarm.js', 'README.md', 'core/index.js.map', 'package.json', 'src/index.ts']) {
    assert.equal((await fetch(env.url + route)).status, 404)
  }
  assert.equal((await fetch(env.url, { method: 'POST' })).status, 405)
})

test('the exact quickstart paints a named cursor twice, saves once and follows a moved target', async t => {
  const { page, requests } = await example(t, env)
  const initial = requests.length
  assert.ok(!requests.includes('original.js'))
  await page.evaluate(() => {
    const save = Storage.prototype.setItem
    window.writes = 0
    Storage.prototype.setItem = function (...args) {
      window.writes++
      return save.apply(this, args)
    }
  })
  for (const button of ['save', 'again']) {
    if (button === 'again') await page.locator('#count').evaluate(el => { el.style.marginLeft = '230px' })
    await page.locator('#' + button).click()
    await page.waitForFunction(() => {
      const plane = document.querySelector('[data-swarm-cursor="core"]')?.shadowRoot.firstChild
      if (!plane || plane.lastChild.textContent !== 'Review') return false
      const tip = plane.firstChild.getBoundingClientRect()
      const box = document.getElementById('count').getBoundingClientRect()
      return Math.hypot(tip.x - box.x - box.width / 2, tip.y - box.y - box.height / 2) < .5
    })
    await page.waitForSelector('[data-swarm-cursor]', { state: 'detached' })
    assert.equal(await page.locator('#count').textContent(), '1')
    assert.equal(await page.evaluate(() => window.writes), 1)
  }
  assert.equal(requests.length, initial)
  await page.reload()
  assert.equal(await page.locator('#count').textContent(), '1')
})

for (const motion of ['no-preference', 'reduce']) {
  test('installed smoke test, browser motion preference ' + motion, async t => {
    const { page, requests } = await open(t, env, { reducedMotion: motion, viewport: { width: 355, height: 710 } })
    await page.goto(env.url)
    assert.ok(!requests.includes('core/original.js'))
    const atStart = requests.length
    await page.click('#run')
    await page.waitForSelector('[data-result="pass"]')
    assert.equal((await page.locator('#status').textContent()).includes('Motion skipped'), motion === 'reduce')
    assert.equal(await page.locator('#count').textContent(), '1')
    assert.equal(await page.locator('[data-swarm-cursor]').count(), 0)
    assert.equal(requests.length, atStart)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  })
}

test('optional input rejects missing, incompatible and same-size wrong files before any save or module execution', async t => {
  const { page } = await open(t, env)
  await page.goto(env.url)
  await page.selectOption('#renderer', 'original')
  await page.evaluate(() => {
    window.executed = false
    URL.createObjectURL = () => { window.executed = true; throw new Error('Unexpected module') }
  })
  for (const size of [null, 10, 153179]) {
    if (size) await page.setInputFiles('#runtime', { name: 'swarm.js', mimeType: 'text/javascript', buffer: Buffer.alloc(size) })
    await page.click('#run')
    await page.waitForSelector('[data-result="error"]')
    assert.match(await page.locator('#status').textContent(), size ? /Incompatible/ : /Choose a local/)
    assert.equal(await page.locator('#count').textContent(), '0')
    assert.equal(await page.evaluate(() => window.executed), false)
  }
  await page.selectOption('#renderer', 'core')
  await page.click('#run')
  await page.waitForSelector('[data-result="pass"]')
})

test('only valid committed edits can advance replay history', async t => {
  const { page } = await example(t, env)
  const result = await page.evaluate(async () => {
    const { mount } = await import('./node_modules/@divsonar/swarm-cursor/core/index.js')
    const api = mount({ resolve: id => document.getElementById(id), speed: 'instant' })
    const event = { type: 'committed', kind: 'style', id: 'first', target: 'count' }
    const invalid = [
      { ...event, source: 'save' }, { ...event, x: 40 }, { ...event, kind: 'move' },
      { ...event, dependsOn: ['first'] }, { ...event, script: 'alert' }, [event, event],
    ]
    const rejected = await Promise.all(invalid.map(item => api.feed(item).then(() => false, () => true)))
    const steps = []
    for (const input of [event, { type: 'started', id: 'second' }, { type: 'failed', id: 'second' },
      { ...event, id: 'second' }, { ...event, id: 'third', target: 'absent' }]) {
      steps.push((await api.feed(input)).status)
    }
    const first = api.replay()
    const shared = first === api.replay()
    const last = await first
    api.dispose()
    return { rejected, steps, shared, last }
  })
  assert.ok(result.rejected.every(Boolean))
  assert.deepEqual(result.steps, ['played', 'pending', 'failed', 'duplicate', 'unresolved'])
  assert.equal(result.shared, true)
  assert.deepEqual(result.last, { status: 'replayed', ids: ['first'] })
})

test('pause, speed changes and cancellation leave no overlay or pending receipt', async t => {
  const { page } = await example(t, env)
  const result = await page.evaluate(async () => {
    const { mount } = await import('./node_modules/@divsonar/swarm-cursor/core/index.js')
    const api = mount({ resolve: id => document.getElementById(id) })
    const start = id => api.feed({ type: 'committed', id, kind: 'style', target: 'count' })
    const active = start('active')
    const queued = start('queued')
    const frame = () => new Promise(requestAnimationFrame)
    await frame()
    await frame()
    api.pause()
    const tip = document.querySelector('[data-swarm-cursor]').shadowRoot.firstChild.firstChild
    const before = tip.style.transform
    api.setSpeed(5)
    await frame()
    await frame()
    const frozen = before === tip.style.transform
    api.resume()
    await frame()
    api.cancel()
    api.setSpeed('instant')
    const next = await start('after')
    api.dispose()
    return { frozen, statuses: [(await active).status, (await queued).status, next.status],
      remaining: document.querySelectorAll('[data-swarm-cursor]').length }
  })
  assert.deepEqual(result, { frozen: true, statuses: ['cancelled', 'cancelled', 'played'], remaining: 0 })
})

test('caller renderer receives the prior presentation record on replay', async t => {
  const { page } = await example(t, env)
  const state = await page.evaluate(async () => {
    const { mount } = await import('./node_modules/@divsonar/swarm-cursor/core/index.js')
    const calls = []
    const renderer = {
      play(ctx) {
        const [edit] = ctx.changes
        calls.push([ctx.replay, ctx.previous ?? null, ctx.resolve(edit.target).element.id])
        return {
          finished: Promise.resolve({ status: 'played', record: 'gesture' }),
          pause() {}, resume() {}, setMuted() {}, setSpeed() {}, cancel() {},
        }
      },
      dispose() { calls.push('disposed') },
    }
    const api = mount({ renderer, resolve: id => document.getElementById(id) })
    await api.feed({ type: 'committed', id: 'saved', kind: 'text', target: 'count' })
    await api.replay()
    api.dispose()
    return calls
  })
  assert.deepEqual(state, [[false, null, 'count'], [true, 'gesture', 'count'], 'disposed'])
})

test('iframe projection accepts only an isolated, same-origin, script-disabled preview', async t => {
  const { page } = await example(t, env)
  const result = await page.evaluate(async () => {
    const { inFrame, resolveTarget } = await import('./node_modules/@divsonar/swarm-cursor/core/index.js')
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-same-origin')
    frame.style.cssText = 'position:absolute;top:80px;left:80px;width:400px;height:240px;border:0;transform:scale(.5);transform-origin:0 0'
    const ready = new Promise(resolve => { frame.onload = resolve })
    frame.srcdoc = '<style>body{margin:0}b{display:block;width:60px;height:40px}</style><b>Value</b>'
    document.body.append(frame)
    await ready
    const target = resolveTarget(inFrame(frame, 'b'))
    frame.removeAttribute('sandbox')
    let rejected = false
    try { inFrame(frame, 'b') } catch { rejected = true }
    frame.remove()
    return { rect: [target.x, target.y, target.width, target.height], rejected }
  })
  assert.deepEqual(result, { rect: [80, 80, 30, 20], rejected: true })
})

test('packaged docs resolve locally and use only the reviewed release and upstream locations', async () => {
  const external = new Set()
  for (const name of ['README.md', 'INTEGRATION.md', 'NOTICE.md']) {
    const doc = await readFile(join(env.sdk, name), 'utf8')
    for (const match of doc.matchAll(/\]\(([^)]+)\)/g)) {
      const href = match[1]
      if (href.startsWith('https://')) {
        external.add(href)
        continue
      }
      assert.ok(href.startsWith('./'))
      const [ref, slug] = href.slice(2).split('#')
      assert.ok(env.fileSet.has(ref), 'No packaged file for ' + href)
      if (slug) {
        const text = await readFile(join(env.sdk, ref), 'utf8')
        const anchors = [...text.matchAll(/^#+ (.+)$/gm)].map(m => m[1].toLowerCase().replaceAll(' ', '-'))
        assert.ok(anchors.includes(slug), 'Missing anchor: ' + href)
      }
    }
  }
  const commit = 'eef4b5e38dcfe30064d5272d8ce5ee738d855f80'
  const releases = 'https://github.com/Divsonar/swarm-cursor-sdk/releases/'
  const assets = releases + 'download/v' + manifest.version + '/'
  assert.deepEqual(external, new Set([
    releases + 'tag/v' + manifest.version,
    assets + file, assets + 'setup.txt', assets + 'SHA256SUMS',
    'https://divsonar.github.io/swarm-cursor-sdk/docs/',
    'https://github.com/califa/swarm-site',
    'https://github.com/DhvanilPatel/swarm-cursors',
    'https://github.com/DhvanilPatel/swarm-cursors/blob/' + commit + '/swarm-rebuild/swarm.js',
    'https://raw.githubusercontent.com/DhvanilPatel/swarm-cursors/' + commit + '/swarm-rebuild/swarm.js',
  ]))
  const adapter = await readFile(join(env.sdk, 'core/original.js'), 'utf8')
  const notice = await readFile(join(env.sdk, 'NOTICE.md'), 'utf8')
  const checksum = notice.match(/[a-f0-9]{64}/)[0]
  assert.ok(adapter.includes(commit) && adapter.includes(checksum))
})
