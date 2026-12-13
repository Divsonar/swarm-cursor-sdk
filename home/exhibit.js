const $ = selector => document.querySelector(selector)

function setup() {
  const buttons = [...document.querySelectorAll('.copy')]
  const note = $('#copy-note')
  const manual = $('.fallback')
  const select = $('#select-text')
  const text = $('#setup')
  const timers = new Map()
  let attempt = 0

  function selectAll() {
    text.focus({preventScroll:true})
    text.select()
    text.setSelectionRange(0,text.value.length)
  }
  select.addEventListener('click',selectAll)
  function clear(button) {
    clearTimeout(timers.get(button))
    button.classList.remove('copied')
  }
  async function copy(event) {
    const button = event.currentTarget
    const id = ++attempt
    try {
      // Stay in this user activation. No fetch, feedback or timer before write.
      const write = navigator.clipboard.writeText(text.value)
      note.textContent = ''
      await write
    } catch {
      if (attempt !== id) return
      clear(button)
      note.textContent = ''
      manual.hidden = false
      selectAll()
      manual.scrollIntoView({block:'center'})
      return
    }
    if (attempt !== id) return
    manual.hidden = true
    clear(button)
    // Re-arm just this button when two copies happen within the same stamp.
    void button.offsetWidth
    button.classList.add('copied')
    note.textContent = 'Copied. Paste into your coding agent.'
    timers.set(button,setTimeout(() => {
      clear(button)
      if (attempt === id) note.textContent = ''
    },2000))
  }

  fetch('./setup.txt').then(async response => {
    if (!response.ok || !response.headers.get('content-type')?.includes('text/plain')) throw Error()
    const payload = await response.text()
    if (!payload.startsWith('Integrate @divsonar/swarm-cursor 0.3.1') ||
        !payload.includes('https://github.com/Divsonar/swarm-cursor-sdk/releases/download/v0.3.1/divsonar-swarm-cursor-0.3.1.tgz') ||
        !payload.includes('62088e2e67928f8da024a73dba9e675d52647ac4aa26ae54da631e74dd8298fb') ||
        !payload.includes('pnpm add --offline --ignore-scripts ./vendor/divsonar-swarm-cursor-0.3.1.tgz') ||
        !payload.trimEnd().endsWith('workflow and browser results.')) throw Error()
    text.value = payload
    buttons.forEach(button => {
      button.addEventListener('click',copy)
      button.disabled = false
    })
  }).catch(() => {
    // A login response or a partial file must never become a prompt.
    manual.hidden = false
    text.hidden = select.hidden = true
    manual.querySelector('label').textContent = 'Unable to load the setup instructions.'
    manual.querySelector('a').hidden = false
    buttons.forEach(button => {
      button.querySelector('.copy-label').textContent = 'Setup unavailable'
      button.title = 'Reload the page to try again'
    })
  })
}

function player() {
  const frame = $('.player')
  const video = $('#movie')
  const play = $('#play')
  const expand = $('#expand')
  const rate = $('#rate')
  const heroPlay = $('.watch')
  const start = $('#start-film')
  const seek = $('#seek')
  const note = $('.video-note')
  const format = seconds => Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')
  let raf

  function update() {
    const length = video.duration
    if (!Number.isFinite(length)) return
    const progress = video.currentTime/length || 0
    seek.value = Math.round(progress*1000)
    seek.style.setProperty('--progress',progress*100+'%')
    seek.setAttribute('aria-valuetext',format(video.currentTime)+' of '+format(length))
    $('#time').textContent = format(video.ended ? Math.ceil(length) : video.currentTime)
    $('#duration').textContent = format(Math.ceil(length))
  }
  function tick() {
    update()
    if (!video.paused && !video.ended) raf = requestAnimationFrame(tick)
  }
  function state() {
    cancelAnimationFrame(raf)
    const playing = !video.paused && !video.ended
    frame.classList.toggle('playing',playing)
    play.setAttribute('aria-label',playing?'Pause recording':video.ended?'Replay recording':'Play recording')
    start.hidden = playing || (video.currentTime > 0 && !video.ended)
    if (!start.hidden) start.setAttribute('aria-label',video.ended?'Replay Swarm Studio demo':'Play Swarm Studio demo')
    tick()
  }
  async function begin() {
    note.hidden = true
    try {
      video.playbackRate = Number(rate.value)
      await video.play()
    } catch (error) {
      if (error.name !== 'AbortError') {
        note.textContent = 'Playback unavailable. Save the recording to watch it in a video player.'
        note.hidden = false
      }
    }
  }
  for (const event of ['loadedmetadata','durationchange','play','pause','ended','seeked']) {
    video.addEventListener(event,state)
  }
  for (const element of [heroPlay,$('#play-studio'),$('.still')]) {
    element.addEventListener('click',event => {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) begin()
    })
  }
  for (const trigger of [video,start,play]) {
    trigger.addEventListener('click',() => {
      if (trigger === start) play.focus({preventScroll:true})
      if (video.paused) begin()
      else video.pause()
    })
  }
  seek.addEventListener('input',() => {
    if (Number.isFinite(video.duration)) video.currentTime = video.duration*seek.valueAsNumber/1000
  })
  rate.addEventListener('change',() => { video.playbackRate = Number(rate.value) })
  expand.addEventListener('click',async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (frame.requestFullscreen && document.fullscreenEnabled) await frame.requestFullscreen()
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen()
      else throw Error()
    } catch {
      note.textContent = 'Full screen unavailable in this browser. Open the recording in a new tab.'
      note.hidden = false
    }
  })
  document.addEventListener('fullscreenchange',() => {
    expand.setAttribute('aria-label',document.fullscreenElement ? 'Exit full screen' : 'Full screen')
  })
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting && !document.fullscreenElement && !video.webkitDisplayingFullscreen) video.pause()
  }).observe(frame)
  document.addEventListener('visibilitychange',() => { if (document.hidden) video.pause() })
  state()
}

setup()
player()
