// tilesDeck runtime: keyboard and swipe navigation.
// The slide direction (view transition type) is set by direction.js, inlined in <head> by build.js.
// Works without this file: every slide links to its neighbors.

const KEYS = {ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right'};

const map = document.getElementById('deck-map');
const notes = document.getElementById('deck-notes'); // only on slides that have notes

// Inside the open map, arrows move between map tiles instead of changing slide.
function moveInMap(dir) {
  const tiles = [...map.querySelectorAll('a[data-row]')];
  const here = tiles.find((t) => t === document.activeElement) ?? map.querySelector('[aria-current]');
  const [dr, dc] = {up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1]}[dir];
  const r0 = Number(here.dataset.row);
  const c0 = Number(here.dataset.col);
  let best = null;
  let bestScore = Infinity;
  for (const t of tiles) {
    const r = Number(t.dataset.row) - r0;
    const c = Number(t.dataset.col) - c0;
    const along = r * dr + c * dc; // distance in the pressed direction
    if (along <= 0) continue;
    const score = along * 10 + Math.abs(r * dc + c * dr); // prefer straight ahead, then the closest
    if (score < bestScore) [best, bestScore] = [t, score];
  }
  best?.focus();
}

document.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key === 'n' && notes) {
    notes.togglePopover();
    return;
  }
  if (map?.matches(':popover-open') && event.key in KEYS) {
    event.preventDefault();
    moveInMap(KEYS[event.key]);
    return;
  }
  // Arrow keys inside a control (e.g. the <tb-theme> radio group) belong to that control.
  if (event.composedPath().some((el) => el instanceof Element && el.matches('input, select, textarea, [contenteditable], tb-theme'))) return;
  if (event.key === 'm' && map) {
    map.togglePopover();
    return;
  }
  const dir = KEYS[event.key];
  const link = dir && document.querySelector(`a[data-dir="${dir}"]`);
  if (!link) return;
  event.preventDefault();
  link.click();
});

// The map opens and closes natively (popover): Esc closes it and focus returns to the Map button.
// On open, put focus on the current tile so arrows and Enter work at once.
map?.addEventListener('toggle', (event) => {
  if (event.newState === 'open') map.querySelector('[aria-current]')?.focus();
});

// Swipe: a clear swipe on a slide follows the matching neighbor link, like the arrow keys.
// The content follows the finger, so swiping left goes to the neighbor on the right.
// Optional: if the module is missing, keys and links still work.
const TOWARD = {left: 'right', right: 'left', up: 'down', down: 'up'};
// Not on controls, scrolling code blocks or the map; not while text is selected.
const SKIP = 'input, select, textarea, [contenteditable], tb-theme, pre, .deck-controls, .deck-map';

const swipeModule = import('./assets/swipe.js'); // not a static import: a missing file must not break deck.js

swipeModule
  .then(({swipe}) => {
    swipe(
      document,
      ({direction}) => {
        if (map?.matches(':popover-open')) return;
        document.querySelector(`a[data-dir="${TOWARD[direction]}"]`)?.click();
      },
      {
        filter: (event) =>
          !map?.matches(':popover-open') &&
          getSelection().isCollapsed &&
          !event.composedPath().some((el) => el instanceof Element && el.matches(SKIP)),
      },
    );
    // Let the browser keep vertical scrolling only when this slide overflows; otherwise
    // vertical swipes are ours. Pinch zoom always stays. Horizontal swipes are always ours.
    const fit = () => {
      const scrolls = document.documentElement.scrollHeight > document.documentElement.clientHeight + 1;
      document.documentElement.style.touchAction = scrolls ? 'pan-y pinch-zoom' : 'pinch-zoom';
    };
    fit();
    addEventListener('resize', fit, {passive: true});
  })
  .catch(() => {});
