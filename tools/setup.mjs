import assert from 'node:assert/strict'

// Derive the handoff from the exact packed README so the code, pin and
// install steps cannot silently drift from the human instructions.
export function setupForAgent(manifest, file, digest, readme) {
  const blocks = [...readme.matchAll(/^```(sh|html|js)\n([\s\S]*?)\n```$/gm)]
  assert.deepEqual(blocks.map(block => block[1]), ['sh', 'html', 'sh', 'js'])
  const [install, sample, command, original] = blocks.map(block => block[2])
  assert.equal(install, 'pnpm add --offline --ignore-scripts ./vendor/' + file)
  assert.equal(command, 'node ./node_modules/' + manifest.name + '/smoke/serve.mjs')
  const link = prefix => {
    const url = [...readme.matchAll(/\]\((https:\/\/[^)]+)\)/g)].map(m => m[1]).find(u => u.startsWith(prefix))
    assert.ok(url, 'Missing creator link: ' + prefix)
    return url
  }
  const pinned = link('https://github.com/DhvanilPatel/swarm-cursors/blob/')
  const raw = link('https://raw.githubusercontent.com/DhvanilPatel/')
  assert.equal(pinned.replace('github.com/', 'raw.githubusercontent.com/').replace('/blob/', '/'), raw)
  const credit = link('https://github.com/califa/swarm-site')

  const release = 'https://github.com/Divsonar/swarm-cursor-sdk/releases/download/v' + manifest.version + '/'
  for (const asset of [file, 'SHA256SUMS', 'setup.txt']) assert.equal(link(release + asset), release + asset)
  const rights = 'The SDK source is publicly viewable. No license is granted.'
  assert.ok(readme.includes(rights))

  return `Integrate ${manifest.name} ${manifest.version} into this app. Preserve the existing UI and persistence.
${rights} Confirm authorization for this use before installing.
SDK, built-in renderer and adapter by Holden Han / Divsonar.

1. Start with the built-in renderer.

Get the pinned tarball from the official GitHub Release and save it to ./vendor/${file}.
${release}${file}
Verify the SHA-256 against ${release}SHA256SUMS and the digest below. Stop on any mismatch. Do not substitute a registry install or a hosted bundle.
SHA-256: ${digest}

${install}

For a plain HTML check, serve this from the project root on a development server. In a bundled app import mount and cursorRenderer from '${manifest.name}'.

${sample}

Click Add one, then Replay. Verify a named Review cursor on both passes, a single saved change and zero requests during playback. The included standalone check also works with Node.js 24 or later.

${command}

Read node_modules/${manifest.name}/INTEGRATION.md. Wire one real save in the app. Resolve stable keys against the current DOM and preserve iframe isolation. Give each attempt a fresh ID. Send started, then failed on rejection. Send committed only after persistence and rendering. Never retry a write because playback failed. Check that a rejected change shows no success, replay follows a moved target without a second save, and disposal on unmount removes the overlay.

2. Use the original runtime only if the user requests it and has permission.

A. Get the official file with permission. Dhvanil Patel created Swarm Rebuild, the upstream extension. This adapter targets its pinned script. Credit Joel Califa's original Swarm (${credit}). Public source access grants no reuse rights.
Pinned source: ${pinned}
Download swarm.js directly from the creator's GitHub repository (user action only): ${raw}

B. Supply the local file. The user saves the raw file outside the project, selects Original runtime in the included check and chooses it through the browser file picker. Never fetch it automatically or fetch the website's internal bundle as a substitute. Do not host, proxy or upload the file. Never commit or deploy the supplied runtime without the user's own explicit permission. The adapter verifies the exact file and requires Web Crypto and local blob module support. Do not weaken security settings.

C. Run the smoke test. Click Run smoke test. Verify one original cursor and one replay with only one saved edit. For the app, call the following helper from a local file-input handler. Show any error as text and keep the working renderer until the new mount succeeds. Then dispose the old controller and repeat the same workflow test.

${original}

Report the exact installed version, workflow and browser results.`
}
