// Compatibility vocabulary, independent of the site's timing implementation.
const choices = [
    [1, '1\u00d7'], [2, '2\u00d7'], [3, '3\u00d7'], [5, '5\u00d7'], [8, '8\u00d7'], [10, '10\u00d7'],
    ['auto', 'Auto'], ['instant', 'Instant'],
];
export const PLAYBACK_SPEEDS = Object.freeze(choices.map(([value]) => value));
export function isPlaybackSpeed(value) {
    return choices.some(([key]) => key === value);
}
export function speedLabel(value) {
    const choice = choices.find(([key]) => key === value);
    if (!choice)
        throw new TypeError('Unsupported playback speed.');
    return choice[1];
}
