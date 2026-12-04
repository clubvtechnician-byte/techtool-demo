// The phone's Back button closes the open sheet instead of leaving the page. While any sheet is
// open, one extra history entry (same URL, a marker in its state) sits on top: Back pops it and
// closes the top sheet, and a sheet that is still open underneath gets a fresh entry. Closing the
// last sheet with a button gives the entry back with history.back(). That back() is asynchronous,
// so navigate() waits for settled() first, or the late back() would undo the navigation.
// Browser-free: the History object is passed in, so tests can use a fake.

// If the popstate of our own back() never arrives, stop waiting for it after this long.
const LOST_BACK_MS = 1000;

export function createSheetHistory(history) {
  // Unique per page load, so an entry left over from before a reload is never taken for ours.
  const token = `${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 8)}`;
  const stack = [];
  let hasEntry = false;
  let pending = 0;
  let lostTimer = null;
  let waiters = [];

  const ours = () => history.state?.techtoolSheet === token;
  function push() {
    history.pushState({ techtoolSheet: token }, '');
    hasEntry = true;
  }
  function backDone() {
    pending = 0;
    clearTimeout(lostTimer);
    lostTimer = null;
    // A sheet opened while the entry was being given back gets its entry now.
    if (stack.length && !hasEntry) push();
    const done = waiters;
    waiters = [];
    done.forEach(resolve => resolve());
  }

  return {
    opened(sheet) {
      stack.push(sheet);
      if (!hasEntry && pending === 0) push();
    },

    // Every close goes through here, whether a button, Escape or Back caused it.
    closed(sheet) {
      const at = stack.indexOf(sheet);
      if (at < 0) return; // Back already took it off
      stack.splice(at, 1);
      if (stack.length || !hasEntry) return;
      hasEntry = false;
      // Only when our entry is the current one: if the page moved on, back() would leave that page.
      if (!ours()) return;
      pending += 1;
      clearTimeout(lostTimer);
      lostTimer = setTimeout(backDone, LOST_BACK_MS);
      history.back();
    },

    onPopState() {
      if (pending > 0) {
        pending -= 1;
        if (pending === 0) backDone();
        return;
      }
      if (ours()) return; // Forward onto an old entry of ours: nothing to reopen
      hasEntry = false;
      const top = stack.at(-1);
      if (!top) return;
      // The announcement popup must be answered: put the entry back and keep it open.
      if (top.locked) { push(); return; }
      stack.pop();
      top.close();
      if (stack.length) push();
    },

    settled() {
      return pending === 0 ? Promise.resolve() : new Promise(resolve => waiters.push(resolve));
    },
  };
}
