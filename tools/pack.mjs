import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtempDisposable, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, root, sha } from './build.mjs'
import { setupForAgent } from './setup.mjs'

const { manifest, bytes } = await build()
const name = 'divsonar-swarm-cursor-' + manifest.version + '.tgz'
const scratch = await mkdtempDisposable(join(tmpdir(), 'cursor-pack-'))
try {
  const cwd = join(scratch.path, 'package')
  await mkdir(join(cwd, 'core'), { recursive: true })
  await mkdir(join(cwd, 'smoke'))
  for (const [file, data] of bytes) {
    await writeFile(join(cwd, file), data, { flag: 'wx', mode: 0o644 })
  }
  // The staged manifest has no scripts, dependency graph or installation hooks.
  const args = ['pack', '--pack-destination', '..']
  const win = process.platform === 'win32'
  execFileSync(win ? 'cmd.exe' : 'pnpm', win ? ['/d', '/c', 'pnpm.cmd', ...args] : args,
    { cwd, windowsHide: true, stdio: 'inherit' })

  const archive = join(scratch.path, name)
  const files = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trim().split(/\r?\n/)
  assert.deepEqual(files.sort(), [...bytes.keys()].map(f => 'package/' + f).sort())
  for (const [file, data] of bytes) {
    const content = execFileSync('tar', ['-xOzf', archive, 'package/' + file])
    if (file === 'package.json') assert.deepEqual(JSON.parse(content.toString()), manifest)
    else assert.deepEqual(content, data, 'Archive content mismatch: ' + file)
  }

  const artifact = await readFile(archive)
  const digest = sha(artifact)
  const instructions = setupForAgent(manifest, name, digest, bytes.get('README.md').toString())
  const destination = join(root, 'artifacts')
  await mkdir(destination, { recursive: true })
  assert.equal(await realpath(destination), destination)
  const results = new Map([
    [name, artifact],
    ['setup.txt', instructions],
    ['SHA256SUMS', digest + '  ' + name + '\n' + sha(instructions) + '  setup.txt\n'],
  ])
  for (const [file, data] of results) await writeFile(join(destination, file), data)
  console.log(name, digest, files.length + ' files verified')
} finally {
  await scratch.remove()
}
