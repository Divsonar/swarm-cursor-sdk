import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const sha = bytes => createHash('sha256').update(bytes).digest('hex')

const modules = ['index', 'types', 'targets', 'projection', 'host', 'cursor', 'original']
const sources = modules.map(name => 'src/' + name + '.ts')
const output = modules.flatMap(name => ['core/' + name + '.js', 'core/' + name + '.d.ts'])
const other = ['README.md', 'INTEGRATION.md', 'NOTICE.md', 'smoke/index.html', 'smoke/serve.mjs']
const files = [...output, ...other]
const slash = path => path.replaceAll('\\', '/')

async function read(name) {
  const file = join(root, name)
  assert.ok((await lstat(file)).isFile() && await realpath(file) === file, 'Expected a regular file: ' + name)
  return (await readFile(file, 'utf8')).replaceAll('\r\n', '\n')
}

function publicManifest(manifest) {
  const { name, version, description, private: restricted, license, type, sideEffects, types, exports: entries } = manifest
  assert.equal(name, '@divsonar/swarm-cursor')
  assert.match(version, /^\d+\.\d+\.\d+$/)
  assert.equal(restricted, true)
  assert.equal(license, 'UNLICENSED')
  assert.equal(type, 'module')
  assert.equal(sideEffects, false)
  assert.equal(types, './core/index.d.ts')
  assert.deepEqual(manifest.files, files)
  assert.deepEqual(entries, {
    '.': { types, import: './core/index.js' },
    './original': { types: './core/original.d.ts', import: './core/original.js' },
    './guide': './INTEGRATION.md',
    './package.json': './package.json',
  })
  return { name, version, description, private: restricted, license, type, sideEffects, types, exports: entries, files }
}

/** Collect a fresh in-memory distribution. Prior output is never a build input. */
export async function build() {
  const manifest = publicManifest(JSON.parse(await read('package.json')))
  const config = JSON.parse(await read('tsconfig.json'))
  const pins = JSON.parse(await read('tools/inputs.json'))
  assert.deepEqual(Object.keys(config).sort(), ['compilerOptions', 'files'])
  assert.deepEqual(config.files, sources)
  assert.deepEqual(Object.keys(pins).sort(), [...sources, 'smoke/index.html', 'smoke/serve.mjs'].sort())
  const reviewed = new Map()
  for (const name of Object.keys(pins)) {
    const text = await read(name)
    assert.equal(sha(text), pins[name], 'Review the changed file before updating its input pin: ' + name)
    reviewed.set(name, text)
  }

  const { options, errors } = ts.convertCompilerOptionsFromJson(config.compilerOptions, root)
  assert.equal(errors.length, 0)
  assert.ok(options.declaration && !options.declarationMap && !options.inlineSources && !options.inlineSourceMap && !options.sourceMap)
  assert.equal(resolve(options.outDir), join(root, 'core'))
  const program = ts.createProgram(sources.map(name => join(root, name)), options)
  for (const file of program.getSourceFiles()) {
    if (program.isSourceFileDefaultLibrary(file)) continue
    const name = slash(relative(root, file.fileName))
    assert.ok(sources.includes(name), 'Unexpected source: ' + name)
    assert.ok(file.text.replaceAll('\r\n', '\n') === reviewed.get(name), 'Source changed during build: ' + name)
  }

  const bytes = new Map()
  const emit = program.emit(undefined, (file, code) => {
    const name = slash(relative(root, file))
    assert.ok(output.includes(name) && !bytes.has(name), 'Unexpected compiler output: ' + name)
    assert.doesNotMatch(code, /sourceMappingURL|sourceURL=|data:(?:image|audio)|https?:|\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|eval)\s*\(/)
    if (name !== 'core/original.js') assert.doesNotMatch(code, /\bimport\s*\(\s*[^'"]|createObjectURL/)
    bytes.set(name, Buffer.from(code))
  })
  const diagnostics = ts.getPreEmitDiagnostics(program).concat(emit.diagnostics)
  if (diagnostics.length) {
    throw new Error(ts.formatDiagnostics(diagnostics, {
      getCanonicalFileName: file => file, getCurrentDirectory: () => root, getNewLine: () => '\n',
    }))
  }
  assert.ok(!emit.emitSkipped)
  for (const file of other) bytes.set(file, Buffer.from(reviewed.get(file) ?? await read(file)))
  assert.deepEqual([...bytes.keys()].sort(), [...files].sort())
  bytes.set('package.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n'))
  return { bytes, manifest }
}

if (import.meta.main) {
  const { bytes } = await build()
  const dir = join(root, 'core')
  await mkdir(dir, { recursive: true })
  assert.equal(await realpath(dir), dir)
  for (const file of output) {
    const path = join(root, file)
    const old = await lstat(path).catch(error => { if (error.code !== 'ENOENT') throw error })
    assert.ok(!old || (old.isFile() && old.nlink === 1))
    await writeFile(path, bytes.get(file))
  }
  console.log('Built ' + modules.length + ' browser modules and their declarations.')
}
