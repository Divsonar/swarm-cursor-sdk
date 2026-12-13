// Keep the rotation in one place. The only spoken heading is the static H1.
const words = [
  'work', 'process', 'project', 'progress', 'build', 'edits', 'changes',
  'steps', 'decisions', 'details', 'handoff', 'iteration', 'assembly', 'fixes', 'result'
]
const hold = 1800, type = 50, backspace = 30

export function headline(hero) {
  const word = hero.querySelector('#word')
  const line = word.closest('.line')
  const button = hero.querySelector('#words')
  let index = 0, count = words[0].length, deleting = true
  let started = false, visible = false, paused = false
  let timer, due, remaining

  function schedule() {
    if (!started || !visible || paused || timer !== undefined) return
    due = performance.now() + remaining
    timer = setTimeout(step, remaining)
  }

  function suspend() {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    remaining = Math.max(0, due - performance.now())
  }

  function step() {
    timer = undefined
    count += deleting ? -1 : 1
    if (!count) {
      index = (index + 1) % words.length
      deleting = false
    }
    const full = count === words[index].length
    word.textContent = words[index].slice(0,count)
    line.classList.toggle('editing',!full)
    if (full) deleting = true
    remaining = full ? hold : deleting ? backspace : type
    schedule()
  }

  function reset() {
    suspend()
    started = false
    index = 0
    count = words[0].length
    deleting = true
    word.textContent = words[0]
    line.classList.remove('editing')
  }

  button.addEventListener('click', () => {
    paused = !paused
    button.toggleAttribute('data-paused',paused)
    const label = paused ? 'Resume' : 'Pause'
    button.title = label + ' headline'
    button.setAttribute('aria-label',button.title)
    button.querySelector('span').textContent = label + ' text'
    if (paused) suspend()
    else schedule()
  })

  return {
    get paused() { return paused },
    get started() { return started },
    reset,
    cue() {
      if (started) return
      started = true
      if (!paused) line.classList.add('editing')
      // Let the press settle and the label start its retreat before typing.
      remaining = 300
      schedule()
    },
    visibility(on) {
      visible = on
      if (on) schedule()
      else suspend()
    }
  }
}
