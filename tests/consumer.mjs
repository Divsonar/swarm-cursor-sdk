import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { copyFile, mkdir, mkdtempDisposable, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const manifest = JSON.parse(await readFile(join(root, 'package.json')))
export const file = 'divsonar-swarm-cursor-' + manifest.version + '.tgz'
export const archive = join(root, 'artifacts', file)

async function launchServer(app) {
  const proc = spawn(process.execPath, ['./node_modules/@divsonar/swarm-cursor/smoke/serve.mjs'],
    { cwd: app, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  const stop = async () => {
    if (proc.exitCode !== null || proc.signalCode !== null) return
    const exit = once(proc, 'exit')
    proc.kill()
    await exit
  }
  try {
    const url = await new Promise((resolve, reject) => {
      let out = '', error = ''
      const timer = setTimeout(() => reject(new Error('No smoke test URL. ' + error)), 10000)
      proc.stderr.on('data', chunk => { error += chunk })
      proc.on('error', reason => { clearTimeout(timer); reject(reason) })
      proc.on('exit', () => { clearTimeout(timer); reject(new Error('Smoke test exited. ' + error)) })
      proc.stdout.on('data', chunk => {
        out += chunk
        const match = out.match(/Open (http:\/\/127\.0\.0\.1:\d+\/)\s/)
        if (match) { clearTimeout(timer); resolve(match[1]) }
      })
    })
    return { url, stop }
  } catch (error) {
    await stop()
    throw error
  }
}

/** Install exactly the documented tarball into a new, unrelated pnpm project. */
export async function createConsumer() {
  const scratch = await mkdtempDisposable(join(tmpdir(), 'cursor-consumer-'))
  const app = scratch.path
  const sdk = join(app, 'node_modules', manifest.name)
  let server, browser
  async function close() {
    try { await browser?.close() } finally {
      try { await server?.stop() } finally { await scratch.remove() }
    }
  }
  try {
    await mkdir(join(app, 'vendor'))
    await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'review-counter', type: 'module', private: true }))
    await writeFile(join(app, 'pnpm-workspace.yaml'), "packages: ['.']\n")
    await copyFile(archive, join(app, 'vendor', file))
    assert.match(file, /^divsonar-swarm-cursor-[.\d]+\.tgz$/)
    const args = ['add', '--offline', '--ignore-scripts', './vendor/' + file]
    const win = process.platform === 'win32'
    execFileSync(win ? 'cmd.exe' : 'pnpm', win ? ['/d', '/c', 'pnpm.cmd', ...args] : args,
      { cwd: app, windowsHide: true, stdio: 'inherit' })
    server = await launchServer(app)
    const path = process.env.CHROMIUM_PATH
    browser = await chromium.launch(path ? { executablePath: path } : { channel: win ? 'msedge' : 'chrome' })
    return { app, sdk, url: server.url, fileSet: new Set(manifest.files), browser, close }
  } catch (error) {
    await close()
    throw error
  }
}

export async function open(t, env, options = {}) {
  const page = await env.browser.newPage({ serviceWorkers: 'block', reducedMotion: 'no-preference', ...options })
  page.setDefaultTimeout(8000)
  const errors = [], requests = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    const url = route.request().url()
    if (!url.startsWith(env.url) && !url.startsWith('blob:' + env.url)) {
      errors.push('Unexpected request: ' + url)
      return route.abort()
    }
    requests.push(url.slice(env.url.length))
    return route.continue()
  })
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  return { page, requests }
}

export async function example(t, env) {
  const { page, requests } = await open(t, env, { viewport: { width: 1000, height: 660 } })
  const readme = await readFile(join(env.sdk, 'README.md'), 'utf8')
  const html = readme.match(/^```html\n([\s\S]*?)\n```$/m)[1]
  const prefix = env.url + 'node_modules/@divsonar/swarm-cursor/core/'
  await page.route(env.url + 'index.html', route => route.fulfill({ contentType: 'text/html', body: html }))
  await page.route(prefix + '*', route => {
    const resource = route.request().url().slice(prefix.length)
    assert.ok(env.fileSet.has('core/' + resource) && resource.endsWith('.js'))
    requests.push(resource)
    return route.fulfill({ path: join(env.sdk, 'core', resource), contentType: 'text/javascript' })
  })
  await page.goto(env.url + 'index.html')
  return { page, requests }
}
