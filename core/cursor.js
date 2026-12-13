import { playBatch } from './host.js';
/** A fixed, inert paint surface. It is always owned by the mounting page. */
export function layer(name) {
    const root = document.createElement('span');
    root.dataset.swarmCursor = name;
    root.setAttribute('aria-hidden', 'true');
    root.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none;overflow:hidden;contain:strict';
    const shadow = root.attachShadow({ mode: 'open' });
    const plane = document.createElement('span');
    plane.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    shadow.append(plane);
    return { root, plane };
}
export function center(target) {
    const { x, y, width, height } = target.clip;
    return { x: x + width / 2, y: y + height / 2 };
}
export function departure(target, source) {
    if (source)
        return center(source);
    const { x, y } = center(target);
    return {
        x: x + (x < innerWidth / 2 ? 1 : -1) * Math.min(innerWidth * 0.24, 178),
        y: y + (y < innerHeight / 2 ? 1 : -1) * Math.min(innerHeight * 0.18, 94),
    };
}
/** First-party, silent DOM pointer. No stylesheet, asset, network or page mutation. */
export function cursorRenderer(options = {}) {
    const { label = 'Agent' } = options;
    if (typeof label !== 'string' && typeof label !== 'function')
        throw new TypeError('Provide a cursor name or a label callback.');
    return { play(context) {
            return playBatch(context, (_anchors, change, index) => {
                const { root, plane } = layer('core');
                const tag = document.createElement('span');
                tag.textContent = typeof label === 'function' ? label(change, index) : label;
                tag.style.cssText = 'position:absolute;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:min(170px,65vw);padding:4px 9px;border-radius:5px;background:#1344ab;color:white;font:600 12px/16px system-ui,sans-serif;box-shadow:0 2px 6px #07254930';
                const tip = document.createElement('span');
                tip.style.cssText = 'position:absolute;width:21px;height:24px;transform-origin:0 0;filter:drop-shadow(0 1px 1px #05152c60)';
                const kite = document.createElement('span');
                kite.style.cssText = 'position:absolute;inset:0;background:#2162de;clip-path:polygon(0 0,100% 52%,49% 59%,26% 100%)';
                tip.append(kite);
                plane.append(tip, tag);
                document.body.append(root);
                const w = tag.offsetWidth, h = tag.offsetHeight;
                return {
                    paint({ target, source }, time) {
                        const start = departure(target, source), end = center(target);
                        const t = Math.min(1, time / 520);
                        const blend = t * t * (3 - 2 * t);
                        const x = start.x + (end.x - start.x) * blend;
                        const y = start.y + (end.y - start.y) * blend - 22 * 4 * t * (1 - t);
                        const press = Math.max(0, 1 - Math.abs(time - 595) / 75);
                        tip.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + (1 - press * .24) + ')';
                        tag.style.left = Math.max(2, x + w + 22 < innerWidth ? x + 16 : x - w - 9) + 'px';
                        tag.style.top = Math.max(2, y + h + 23 < innerHeight ? y + 17 : y - h - 9) + 'px';
                        plane.style.opacity = String(Math.max(0, Math.min(1, time / 85, (1080 - time) / 240)));
                        context.progress?.(change, { visible: time < 1080, applied: t === 1 }, context.replay);
                        return time >= 1080;
                    },
                    remove() { root.remove(); },
                };
            });
        } };
}
