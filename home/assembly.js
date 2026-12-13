import {headline} from './headline.js'

const hero = document.querySelector('.convergence')
const gallery = hero.querySelector('.gallery')
const film = hero.querySelector('#assembly-film')
const controls = hero.querySelector('.transport')
const play = hero.querySelector('#assemble')
const slider = hero.querySelector('#assembly')
const meter = hero.querySelector('.counter')
const words = headline(hero)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const portrait = matchMedia('(max-aspect-ratio: 50/47), (max-width: 539px)')
const variants = [
  ['51/100','assembly-phone'], ['63/100','assembly-compact'],
  ['50/47','assembly-tablet'], ['3/2','assembly-square'],
  ['17/10','assembly-laptop'], ['39/20','assembly']
].map(([ratio, name]) => [matchMedia('(max-aspect-ratio: ' + ratio + ')'), name])
const intro = 0.64
let source, onScreen = false, wanted = true, stopped = false
let at = 0, frame
const visible = () => onScreen && !document.hidden && !reduced.matches
function recording() {
  const choice = variants.find(([query]) => query.matches)?.[1] || 'assembly-wide'
  if (portrait.matches && !variants[2][0].matches) return 'assembly-tablet'
  return choice
}

function label() {
  const name = wanted ? 'Pause' : stopped ? 'Replay' : 'Resume'
  play.querySelector('span').textContent = name
  play.setAttribute('aria-label', name + ' assembly')
  if (stopped) delete play.dataset.icon
  else play.dataset.icon = wanted ? 'hold' : 'resume'
  hero.dataset.playback = controls.hidden ? 'static' : stopped ? 'finished'
    : !wanted ? 'paused' : visible() ? 'playing' : 'suspended'
}

function update() {
  cancelAnimationFrame(frame)
  if (film.readyState < 1 || !Number.isFinite(film.duration)) return
  const progress = film.currentTime - intro
  const length = film.duration - intro
  const fraction = progress < 0 ? -progress / intro : Math.min(1,progress / length)
  slider.value = Math.round(1000 * fraction)
  slider.parentElement.style.setProperty('--scrub', fraction * 100 + '%')
  const seconds = Math.max(0, progress).toFixed(2)
  meter.textContent = seconds.padStart(5,'0') + ' s'
  slider.setAttribute('aria-valuetext', fraction === 1 ? 'Assembled' : seconds + ' seconds')
  if (film.currentTime >= 2.8 && !stopped && visible()) words.cue()
  if (!film.paused && visible() && !film.ended) frame = requestAnimationFrame(update)
}

function playback() {
  words.visibility(visible() && !controls.hidden)
  if (!visible() || !wanted) film.pause()
  else if (!controls.hidden && film.paused) {
    film.play().catch(error => {
      if (error.name === 'AbortError') return
      wanted = false
      label()
    })
  }
  label()
  update()
}

function poster() {
  film.pause()
  words.visibility(false)
  gallery.classList.remove('painted')
  controls.hidden = true
  label()
}

function sync() {
  if (reduced.matches) {
    if (source) { wanted = false; stopped = true }
    words.reset()
    poster()
    return
  }
  if (visible() && source !== recording()) {
    at = stopped ? 1 : !source || !Number.isFinite(film.duration) ? 0 : film.currentTime / film.duration
    poster()
    source = recording()
    film.src = new URL('./' + source + '.webm', import.meta.url)
    film.load()
  } else if (film.readyState >= 2 && !film.error) ready()
  else playback()
}

function ready() {
  if (reduced.matches) return
  if (controls.hidden) {
    if (at || stopped) film.currentTime = (stopped ? 1 : at) * film.duration
    controls.hidden = false
    gallery.classList.add('painted')
  }
  playback()
}

film.addEventListener('loadeddata', ready)
film.addEventListener('error', poster)
for (const event of ['playing','seeked','pause']) film.addEventListener(event,update)
film.addEventListener('ended', () => {
  stopped = true
  wanted = false
  label()
  update()
})
play.addEventListener('click', () => {
  if (stopped) {
    film.currentTime = 0
    stopped = false
    if (!words.paused) words.reset()
  }
  wanted = !wanted
  playback()
})
function pause() {
  wanted = false
  playback()
}
slider.addEventListener('pointerdown', pause)
slider.addEventListener('input', () => {
  const value = slider.valueAsNumber / 1000
  wanted = false
  stopped = value === 1
  film.pause()
  film.currentTime = intro + value * (film.duration - intro)
  playback()
})
slider.addEventListener('keydown', e => {
  const steps = {ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageDown:-10,PageUp:10}
  if (!Object.hasOwn(steps, e.key)) return
  e.preventDefault()
  slider.value = slider.valueAsNumber + steps[e.key] * (e.shiftKey ? 100 : 10)
  slider.dispatchEvent(new Event('input'))
})
for (const media of [portrait, ...variants.map(([query]) => query), reduced]) media.addEventListener('change',sync)
document.addEventListener('visibilitychange',sync)
window.addEventListener('pageshow',sync)
window.addEventListener('pagehide',() => { film.pause(); words.visibility(false) })
new IntersectionObserver(([entry]) => {
  onScreen = entry.isIntersecting && entry.intersectionRatio > 0
  sync()
}, {threshold:[0,.001]}).observe(hero)
