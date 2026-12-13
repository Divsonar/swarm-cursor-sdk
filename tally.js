import { mount, cursorRenderer } from './core/index.js'

const find = id => document.getElementById(id)
const total = find('tally')
const replay = find('replay')
const receipt = find('receipt')
const save = find('save')
const swarm = mount({ resolve: find, renderer: cursorRenderer({ label: 'Review' }) })

try {
  total.value = localStorage.getItem('demo-tally') ?? '0'
} catch {
  receipt.textContent = 'This example needs browser storage to save the tally.'
  save.disabled = true
}

save.onclick = async () => {
  const id = crypto.randomUUID()
  const next = String(Number(total.value) + 1)
  try {
    localStorage.setItem('demo-tally', next)
  } catch {
    await swarm.feed({type:'failed', id})
    receipt.textContent = 'Unable to save this edit. Check your browser storage settings.'
    return
  }
  total.value = next
  receipt.textContent = 'Tally saved in this browser.'
  replay.disabled = true
  save.disabled = true
  try {
    const result = await swarm.feed({type:'committed', id, target:'count', kind:'style'})
    replay.disabled = result.status !== 'played'
  } catch {
    receipt.textContent = 'Tally saved. Cursor playback unavailable.'
  } finally {
    save.disabled = false
  }
}
replay.onclick = async () => {
  const result = await swarm.replay()
  receipt.textContent = result.status === 'replayed' ? 'Replayed without saving again.' : 'Replay unavailable.'
}
window.addEventListener('pagehide', event => {
  if (!event.persisted) swarm.dispose()
})
