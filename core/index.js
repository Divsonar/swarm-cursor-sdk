import { isPlaybackSpeed } from './types.js';
import { cursorRenderer } from './cursor.js';
import { measure, watchTarget } from './targets.js';
export { PLAYBACK_SPEEDS, isPlaybackSpeed, speedLabel } from './types.js';
export { resolveTarget, inFrame } from './targets.js';
export { hostEffects } from './host.js';
export { cursorRenderer } from './cursor.js';
export { liveProjection, MissingTarget } from './projection.js';
const twoAnchors = new Set(['duplicate', 'move', 'resize']);
const actions = new Set(['box', 'text', 'line', 'duplicate', 'style', 'move', 'resize', 'remove', 'asset']);
const fields = new Set(['type', 'id', 'kind', 'target', 'source', 'dependsOn', 'text', 'beforeText', 'isNew']);
function validId(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 256 || /[\u0000-\u001f]/.test(value)) {
        throw new TypeError('Expected a nonempty action ID or target key of at most 256 characters.');
    }
}
function changesFor(batch) {
    if (!batch.length || batch.length > 1600)
        throw new RangeError('A batch requires 1 to 1600 committed changes.');
    const seen = new Set();
    return Array.from(batch, event => {
        if (!event || event.type !== 'committed' || !actions.has(event.kind) || !['type', 'id', 'target', 'kind'].every(key => Object.hasOwn(event, key)) ||
            Object.keys(event).some(key => !fields.has(key))) {
            throw new TypeError('Expected a supported committed change.');
        }
        validId(event.id);
        validId(event.target);
        if (seen.has(event.id))
            throw new Error('Duplicate action ID in batch.');
        if (twoAnchors.has(event.kind))
            validId(event.source);
        else if (event.source !== undefined)
            throw new TypeError('Only moves, resizes and duplicates use a source key.');
        if (event.isNew !== undefined && typeof event.isNew !== 'boolean')
            throw new TypeError('Invalid insertion flag.');
        for (const value of [event.text, event.beforeText]) {
            if (value !== undefined && (typeof value !== 'string' || value.length > 32000))
                throw new TypeError('Invalid text payload.');
        }
        const deps = event.dependsOn === undefined ? [] : event.dependsOn;
        if (!Array.isArray(deps) || deps.length > 1600 || new Set(deps).size !== deps.length || Array.from(deps).some(id => !seen.has(id))) {
            throw new Error('Dependencies must name unique earlier changes in this batch.');
        }
        seen.add(event.id);
        const { type: _, ...change } = event;
        return Object.freeze({ ...change, dependsOn: Object.freeze([...deps]) });
    });
}
export function mount(options) {
    if (typeof window === 'undefined' || !document.body)
        throw Error('Mount from the browser after the document is ready.');
    if (typeof options?.resolve !== 'function')
        throw new TypeError('Supply a live target resolver.');
    if (options.renderer !== undefined && options.presentation !== undefined) {
        throw new TypeError('Choose either renderer or presentation.');
    }
    const supplied = options.renderer === undefined ? options.presentation : options.renderer;
    const renderer = supplied === undefined ? cursorRenderer() : supplied;
    if (typeof renderer?.play !== 'function')
        throw new TypeError('Expected a renderer with play(context).');
    if (options.muted !== undefined && typeof options.muted !== 'boolean' ||
        options.reducedMotion !== undefined && typeof options.reducedMotion !== 'boolean')
        throw new TypeError('Expected boolean playback settings.');
    let speed = options.speed ?? 'auto', muted = options.muted ?? true;
    if (!isPlaybackSpeed(speed))
        throw new TypeError('Unsupported playback speed.');
    const pending = new Set(), closed = new Set();
    const watchers = new Set();
    const queue = [];
    let disposed = false, paused = false;
    let active, last, repeat;
    function ready() { if (disposed)
        throw new Error('The swarm has been disposed.'); }
    function resolve(key, owned) {
        ready();
        validId(key);
        return measure(options.resolve(key), owned);
    }
    function result(status, ids) {
        const receipt = Object.freeze({ status, ids: Object.freeze(ids) });
        options.onResult?.(receipt);
        return receipt;
    }
    function settle(job, status) {
        try {
            job.resolve(result(status, job.changes.map(c => c.id)));
        }
        catch (error) {
            job.reject(error);
        }
    }
    async function pump() {
        if (active || paused || disposed || !queue.length)
            return;
        const job = queue.shift();
        active = job;
        try {
            const reduced = options.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
            const playback = renderer.play({ changes: job.changes, replay: job.replay, previous: job.record,
                resolve, speed, muted, reduced, progress: options.onProgress });
            if (typeof playback?.finished?.then !== 'function' ||
                [playback.pause, playback.resume, playback.setSpeed, playback.setMuted, playback.cancel].some(fn => typeof fn !== 'function')) {
                if (typeof playback?.cancel === 'function')
                    playback.cancel();
                throw new TypeError('Renderer.play must return a Playback with controls and a finished promise.');
            }
            if (active !== job) {
                playback.cancel();
                return;
            }
            job.playback = playback;
            if (paused)
                playback.pause();
            const { status, record } = await playback.finished;
            if (status !== 'played' && status !== 'unresolved')
                throw new TypeError('Unexpected renderer result.');
            if (active !== job)
                return;
            active = undefined;
            if (status === 'played' && !job.replay)
                last = { changes: job.changes, record };
            settle(job, status === 'played' && job.replay ? 'replayed' : status);
        }
        catch (error) {
            if (active === job) {
                active = undefined;
                job.playback?.cancel();
                job.reject(error);
            }
        }
        finally {
            if (active === job)
                active = undefined;
            if (!disposed && queue.length)
                queueMicrotask(pump);
        }
    }
    function enqueue(entry, replay) {
        return new Promise((resolve, reject) => {
            queue.push({ ...entry, resolve, reject, replay });
            void pump();
        });
    }
    async function feed(input) {
        ready();
        const individual = Array.isArray(input) ? null : input;
        if (individual && (individual.type === 'started' || individual.type === 'failed')) {
            if (!Object.hasOwn(individual, 'id') || !Object.hasOwn(individual, 'type') || Object.keys(individual).some(k => k !== 'type' && k !== 'id'))
                throw new TypeError('Expected only an action type and ID.');
            const { id, type } = individual;
            validId(id);
            if (closed.has(id) || (type === 'started' && pending.has(id)))
                return result('duplicate', [id]);
            if (type === 'started') {
                pending.add(id);
                return result('pending', [id]);
            }
            pending.delete(id);
            closed.add(id);
            return result('failed', [id]);
        }
        const changes = changesFor(Array.isArray(input) ? input : [input]);
        const ids = changes.map(c => c.id);
        const duplicates = ids.filter(id => closed.has(id));
        if (duplicates.length === ids.length)
            return result('duplicate', ids);
        if (duplicates.length)
            throw new Error('Batch mixes new actions with finalized IDs.');
        for (const id of ids) {
            pending.delete(id);
            closed.add(id);
        }
        return enqueue({ changes: Object.freeze(changes) }, false);
    }
    function replay() {
        ready();
        if (repeat)
            return repeat;
        if (!last)
            return Promise.resolve(result('empty', []));
        const running = enqueue(last, true);
        repeat = running;
        const clear = () => { if (repeat === running)
            repeat = undefined; };
        running.then(clear, clear);
        return running;
    }
    function cancel() {
        const interrupted = active;
        active = undefined;
        repeat = undefined;
        paused = false;
        const waiting = queue.splice(0);
        for (const id of pending)
            closed.add(id);
        pending.clear();
        if (interrupted) {
            interrupted.playback?.cancel();
            settle(interrupted, 'cancelled');
        }
        for (const job of waiting)
            settle(job, 'cancelled');
    }
    return {
        feed, replay, resolve: key => resolve(key), cancel,
        watch(key, listener) {
            ready();
            const stop = watchTarget(() => resolve(key), listener);
            const detach = () => { watchers.delete(detach); stop(); };
            if (disposed)
                stop();
            else
                watchers.add(detach);
            return detach;
        },
        pause() { ready(); paused = true; active?.playback?.pause(); },
        resume() { ready(); paused = false; active?.playback?.resume(); void pump(); },
        setSpeed(value) {
            ready();
            if (!isPlaybackSpeed(value))
                throw new TypeError('Unsupported playback speed.');
            speed = value;
            active?.playback?.setSpeed(value);
        },
        setMuted(value) { ready(); if (typeof value !== 'boolean')
            throw new TypeError('Expected a boolean mute setting.'); muted = value; active?.playback?.setMuted(value); },
        unlockAudio() { ready(); renderer.unlockAudio?.(); },
        dispose() {
            if (disposed)
                return;
            disposed = true;
            for (const stop of watchers)
                stop();
            cancel();
            closed.clear();
            last = undefined;
            renderer.dispose?.();
        },
    };
}
