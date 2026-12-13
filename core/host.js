/** Shared lifecycle for the built-in cursor and host effects. No global timeline
 * or persistent RAF. A batch only advances while it owns a scheduled frame. */
export function playBatch(context, start) {
    const active = new Map();
    const owned = new WeakMap();
    const pending = new Map(context.changes.map((change, index) => [change, index]));
    const completedIds = new Set();
    const { promise, resolve, reject } = Promise.withResolvers();
    let speed = context.speed, paused = false, ended = false;
    let timestamp, frame;
    function unschedule() {
        if (frame !== undefined)
            cancelAnimationFrame(frame);
        frame = timestamp = undefined;
    }
    function stop() {
        ended = true;
        unschedule();
        for (const item of active.values())
            item.drawing.remove();
        active.clear();
    }
    function finish(status) { stop(); resolve({ status }); }
    function read(change) {
        const target = context.resolve(change.target, owned);
        const source = change.source ? context.resolve(change.source, owned) : null;
        return target?.visible && (!change.source || source?.visible) ? { target, source } : null;
    }
    function schedule() {
        if (frame === undefined && !ended && !paused)
            frame = requestAnimationFrame(tick);
    }
    function tick(now) {
        frame = undefined;
        if (paused || ended)
            return;
        try {
            if (context.reduced || speed === 'instant') {
                finish(context.changes.every(change => read(change)) ? 'played' : 'unresolved');
                return;
            }
            const delta = (now - (timestamp ?? now)) * (speed === 'auto' ? 1 : speed);
            timestamp = now;
            // Rebuild locks from the current DOM. Distinct keys may be aliases,
            // and a framework can replace a target between any two frames.
            const locks = new Set();
            const positions = new Map();
            function claim(change, anchors) {
                const { target, source } = anchors;
                if (locks.has(target.element) || (source && locks.has(source.element)))
                    return false;
                locks.add(target.element);
                if (source)
                    locks.add(source.element);
                positions.set(change, anchors);
                return true;
            }
            for (const change of active.keys()) {
                const next = read(change);
                if (!next || !claim(change, next)) {
                    finish('unresolved');
                    return;
                }
            }
            for (const [change, index] of pending) {
                if (active.size >= 50)
                    break;
                if (change.dependsOn?.some(id => !completedIds.has(id)))
                    continue;
                const next = read(change);
                if (!next) {
                    finish('unresolved');
                    return;
                }
                if (!claim(change, next))
                    continue;
                pending.delete(change);
                const drawing = start(next, change, index, owned);
                if (ended) {
                    drawing.remove();
                    return;
                }
                active.set(change, { drawing, elapsed: 0 });
            }
            for (const [change, entry] of active) {
                entry.elapsed += delta;
                const completed = entry.drawing.paint(positions.get(change), entry.elapsed, delta);
                if (ended)
                    return;
                if (!completed)
                    continue;
                entry.drawing.remove();
                active.delete(change);
                completedIds.add(change.id);
            }
            if (!active.size && !pending.size)
                finish('played');
            else
                schedule();
        }
        catch (error) {
            stop();
            reject(error);
        }
    }
    schedule();
    return {
        finished: promise,
        pause() { paused = true; unschedule(); },
        resume() { paused = false; schedule(); },
        cancel() { if (!ended)
            finish('unresolved'); },
        setSpeed(value) { speed = value; schedule(); },
        setMuted() { },
    };
}
/** The host supplies a finite Web Animation. It owns its content and styles. */
export function hostEffects(effect) {
    if (typeof effect !== 'function')
        throw new TypeError('Supply an application effect.');
    return { play(context) {
            return playBatch(context, ({ target }, change, _index, owned) => {
                function make(node) {
                    const a = effect(node, change, context.replay);
                    if (!a || typeof a.pause !== 'function' || !a.effect) {
                        a?.cancel?.();
                        throw new TypeError('An effect must return a Web Animation.');
                    }
                    const duration = Number(a.effect.getComputedTiming().endTime);
                    if (!Number.isFinite(duration) || duration < 0 || duration > 60000) {
                        a.cancel();
                        throw new RangeError('Use a finite animation of at most 60 seconds.');
                    }
                    a.pause();
                    owned.set(node.element, a);
                    return { element: node.element, animation: a, duration };
                }
                let current = make(target);
                return {
                    paint(next, elapsed) {
                        if (current.element !== next.target.element) {
                            current.animation.cancel();
                            current = make(next.target);
                        }
                        current.animation.currentTime = Math.min(elapsed, current.duration);
                        return elapsed >= current.duration;
                    },
                    remove() { current.animation.cancel(); },
                };
            });
        } };
}
