(() => {
  const root = document.documentElement;
  if (!HTMLImageElement.prototype.decode) return;
  root.classList.add('arriving');

  function reveal(image, name) {
    image.decode().then(() => root.classList.add(name + '-ready')).catch(() => {
      // A failed photograph leaves its small, embedded preview in place.
    });
  }

  // The parser discovers the ridge; listen before it can load from cache.
  document.addEventListener('load', event => {
    if (event.target.matches?.('.ridge-photo')) reveal(event.target, 'ridge');
  }, true);

  function load(name, file) {
    const image = new Image();
    image.fetchPriority = 'low';
    image.src = '/glass/' + file;
    reveal(image, name);
  }
  load('frame', 'window-recess.jpg');
  load('marker', 'sill-marker.png?v=barrel-white');
  load('cirrus', 'clouds-cirrus.webp');
  load('middle', 'clouds-middle.webp?v=volume');
  load('cumulus', 'clouds-cumulus.webp?v=volume');

  // The low overcast bank is only needed once the forecast or preview calls for it.
  const deck = new MutationObserver(() => {
    if (root.dataset.lowCloud !== 'deck') return;
    deck.disconnect();
    load('stratus', 'clouds-stratus.webp');
  });
  deck.observe(root, { attributes: true, attributeFilter: ['data-low-cloud'] });
})();
