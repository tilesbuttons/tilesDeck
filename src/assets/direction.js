// Slide direction as a View Transition type. Inlined in every page's <head> by build.js as a
// classic script, so it runs before first render. `pagereveal` fires before the first render;
// a deferred module (deck.js) can miss it on heavier pages, and the move falls back to the fade.
(() => {
  // Tile coordinates from a page URL: index.html, index or a folder → the deck start;
  // page1-2.html, page1-2 (hosts that strip .html) and page1-2/ → 1-2.
  // The start tile is in <meta name="start"> (0-0 unless deck.json says otherwise).
  const START = (document.querySelector('meta[name="start"]')?.content ?? '0-0').split('-').map(Number);
  const tileOf = (url) => {
    const name = new URL(url, location.href).pathname.replace(/\/$/, '').split('/').pop();
    const m = /^page(\d+)-(\d+)(?:\.html)?$/.exec(name);
    return m ? [Number(m[1]), Number(m[2])] : START;
  };

  window.addEventListener('pagereveal', (event) => {
    const from = window.navigation?.activation?.from?.url;
    if (!event.viewTransition || !from) return;
    const [r0, c0] = tileOf(from);
    const [r1, c1] = tileOf(location.href);
    const type = r1 > r0 ? 'slide-up' : r1 < r0 ? 'slide-down' : c1 > c0 ? 'slide-left' : c1 < c0 ? 'slide-right' : null;
    if (type) event.viewTransition.types.add(type);
  });
})();
