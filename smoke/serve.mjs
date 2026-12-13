// Local smoke test. Only the example and the seven compiled modules are routable.
// The selected file stays in the browser. There is no upload route.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const read = file => readFile(new URL(file, import.meta.url), 'utf8')
const html = await read('./index.html')
const scripts = new Map()
for (const name of ['index', 'cursor', 'host', 'projection', 'targets', 'types', 'original']) {
  const path = '/core/' + name + '.js'
  scripts.set(path, await read('..' + path))
}

function digest(text) {
  return "'sha256-" + createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('base64') + "'"
}
const script = digest(html.match(/<script type="module">([\s\S]*?)<\/script>/)[1])
const style = digest(html.match(/<style>([\s\S]*?)<\/style>/)[1])
const policy = [
  "default-src 'none'", "script-src 'self' " + script + " blob:", "style-src " + style,
  "img-src 'self'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'",
].join('; ')

const server = createServer((req, res) => {
  if (req.headers.host !== '127.0.0.1:' + server.address().port) return res.writeHead(403).end()
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
  if (req.url === '/favicon.ico') return res.writeHead(204).end()
  const page = req.url === '/'
  const body = page ? html : scripts.get(req.url)
  if (!body) return res.writeHead(404).end()
  res.writeHead(200, {
    'Content-Type': (page ? 'text/html' : 'text/javascript') + '; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': policy,
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  })
  res.end(body)
})

server.listen(0, '127.0.0.1', () => {
  console.log('Open http://127.0.0.1:' + server.address().port + '/')
  console.log('Press Ctrl+C to stop the local smoke test.')
})
