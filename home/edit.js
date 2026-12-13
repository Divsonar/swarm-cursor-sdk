const preview = document.querySelector('.dispatch-preview')
const film = preview.querySelector('video')
const button = preview.querySelector('.edit-replay')
const message = preview.querySelector('[role=status]')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let inside = false, started = false, finished = false, source
const visible = () => inside && !document.hidden && !reduced.matches

function finish() {
  film.pause()
  finished = true
  preview.classList.remove('watching')
  if (film.error || reduced.matches) button.hidden = true
  message.textContent = 'HD-4073. Packed: 12 of 12. Status: Ready to ship.'
}

function sync() {
  if (reduced.matches) return finish()
  if (!visible()) return film.pause()
  if (finished) {
    button.hidden = !!film.error
    return
  }
  const width = preview.clientWidth
  const clip = width <= 410 ? 'dispatch-phone' : width < 507 ? 'dispatch-mid' : 'dispatch'
  if (clip !== source) {
    source = clip
    film.src = new URL('./' + clip + '.webm', import.meta.url)
    film.load()
  }
  started = true
  film.play().catch(error => { if (error.name !== 'AbortError') finish() })
}

film.addEventListener('playing', () => {
  if (finished) return
  button.hidden = false
  preview.classList.add('watching')
})
film.addEventListener('ended',finish)
film.addEventListener('error',finish)
button.addEventListener('click', () => {
  message.textContent = ''
  finished = false
  film.currentTime = 0
  sync()
})
new IntersectionObserver(([entry]) => {
  inside = entry.isIntersecting && (started || entry.intersectionRatio >= .85)
  sync()
}, {threshold:[0,.85]}).observe(preview)
new ResizeObserver(sync).observe(preview)
reduced.addEventListener('change', sync)
document.addEventListener('visibilitychange', sync)
window.addEventListener('pagehide', () => film.pause())
window.addEventListener('pageshow', sync)
