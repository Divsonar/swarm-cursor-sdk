class FrameAccessError extends Error {
}
function isolated(frame) {
    if (frame.localName !== 'iframe' || frame.sandbox.length !== 1 || !frame.sandbox.contains('allow-same-origin')) {
        throw new FrameAccessError('Expected a same-origin preview with sandbox="allow-same-origin" and scripts disabled.');
    }
    const doc = frame.contentDocument;
    if (!doc || doc.defaultView?.frameElement !== frame)
        throw new FrameAccessError('Preview is unavailable or cross-origin.');
    return doc;
}
/** A trusted host chooses the selector. Event values never become selectors. */
export function inFrame(frame, selector) {
    if (!frame.isConnected)
        return null;
    const matches = isolated(frame).querySelectorAll(selector);
    if (matches.length > 1)
        throw new Error('The preview target is ambiguous.');
    return matches[0] ?? null;
}
function intersect(a, b, xAxis = true, yAxis = true) {
    const x = xAxis ? Math.max(a.x, b.x) : a.x;
    const y = yAxis ? Math.max(a.y, b.y) : a.y;
    const right = xAxis ? Math.min(a.x + a.width, b.x + b.width) : a.x + a.width;
    const bottom = yAxis ? Math.min(a.y + a.height, b.y + b.height) : a.y + a.height;
    return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}
function inside(element) {
    const el = element;
    const outer = element.getBoundingClientRect();
    const sx = el.offsetWidth ? outer.width / el.offsetWidth : 1;
    const sy = el.offsetHeight ? outer.height / el.offsetHeight : 1;
    return { x: outer.x + element.clientLeft * sx, y: outer.y + element.clientTop * sy,
        width: element.clientWidth * sx, height: element.clientHeight * sy, sx, sy };
}
function parent(element) {
    if (element.parentElement)
        return element.parentElement;
    const tree = element.getRootNode();
    return 'host' in tree ? tree.host : null;
}
/** Resolve into the mounting window, including nested scroll and transformed iframe borders. */
export function resolveTarget(element) {
    return measure(element);
}
// An application fade can intentionally start at opacity zero. Only the
// current presentation's own running effect may account for that opacity.
// The public resolver and every initial measurement remain strict.
function ownFade(el, owned) {
    const animation = owned?.get(el);
    const effect = animation?.effect;
    return !!animation && effect?.target === el && el.getAnimations().includes(animation) &&
        effect.getKeyframes().some(k => Object.hasOwn(k, 'opacity'));
}
export function measure(element, owned) {
    if (!element?.isConnected)
        return null;
    let view = element.ownerDocument.defaultView;
    if (!view)
        return null;
    const rect = element.getBoundingClientRect();
    let box = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    let clip = box;
    let node = element;
    for (;;) {
        for (let p = node; p; p = parent(p)) {
            const style = view.getComputedStyle(p);
            if (style.display === 'none' || style.visibility !== 'visible' || (Number(style.opacity) === 0 && !ownFade(p, owned)) ||
                style.contentVisibility === 'hidden')
                return null;
            if (p !== node && (style.overflowX !== 'visible' || style.overflowY !== 'visible')) {
                clip = intersect(clip, inside(p), style.overflowX !== 'visible', style.overflowY !== 'visible');
            }
        }
        clip = intersect(clip, { x: 0, y: 0, width: view.innerWidth, height: view.innerHeight });
        if (view === window)
            break;
        const frame = view.frameElement;
        if (!frame || isolated(frame) !== node.ownerDocument)
            throw new FrameAccessError('Target is outside the mounted document.');
        if (!frame.isConnected)
            return null;
        const f = inside(frame);
        const project = (r) => ({ x: f.x + r.x * f.sx, y: f.y + r.y * f.sy, width: r.width * f.sx, height: r.height * f.sy });
        box = project(box);
        clip = intersect(project(clip), f);
        node = frame;
        view = frame.ownerDocument.defaultView;
        if (!view)
            return null;
    }
    if (![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0)
        return null;
    return { ...box, clip, visible: clip.width > 0 && clip.height > 0, element };
}
function equalBox(a, b) {
    return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}
export function watchTarget(read, listener) {
    let frame = 0, stopped = false, previous;
    function check() {
        if (stopped)
            return;
        let next;
        try {
            next = read();
        }
        catch (error) {
            // A navigation or sandbox change can invalidate an existing subscription.
            // Clear the old position until access is restored. Initial misconfiguration
            // and unrelated resolver exceptions still surface to the caller.
            if (previous === undefined || !(error instanceof FrameAccessError))
                throw error;
            next = null;
        }
        if (previous === undefined || previous?.element !== next?.element ||
            (next && previous && (!equalBox(previous, next) || !equalBox(previous.clip, next.clip)))) {
            previous = next;
            listener(next);
        }
        if (!stopped)
            frame = requestAnimationFrame(check);
    }
    // The first sample is synchronous, including the initial missing state.
    check();
    return () => { stopped = true; cancelAnimationFrame(frame); };
}
