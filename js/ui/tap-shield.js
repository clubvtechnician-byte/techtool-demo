// Tap shield: the first tap of a double tap can change what is under the finger. After a tick, untick
// or undo the list repaints and the next row slides up; after an opener, a sheet and its backdrop
// appear. While a shielded action runs, and for `ms` after it settles, further shielded taps are ignored.
export function createTapShield({ ms = 500, now = () => Date.now() } = {}) {
  let running = false;
  let until = -Infinity;
  const settle = () => { running = false; until = now() + ms; };
  return {
    // Runs fn and returns its result as a promise, or returns null when the tap is ignored.
    run(fn) {
      if (running || now() < until) return null;
      running = true;
      let result;
      try { result = Promise.resolve(fn()); } catch (err) { result = Promise.reject(err); }
      return result.finally(settle);
    },
    // Raises the shield now, as if a shielded action had just finished.
    hold() { until = now() + ms; },
    // True while an action runs or the shield is still up.
    held: () => running || now() < until,
  };
}
