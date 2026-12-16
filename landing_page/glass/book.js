(() => {
  const prefix = '#book/';
  const get = id => document.getElementById(id);
  const bookHash = (slug, anchor) => prefix + encodeURIComponent(slug) + (anchor ? '/' + encodeURIComponent(anchor) : '');
  let dialog = get('glass-book');
  let shell, edition, chapters, opener, previousHash, revision = 0;
  let closeDeepLink = false, view, turnMotion, drag, preview, reflowFrame;
  let sizes = '', suppressClick = false, reflowAfterTurn = false;
  const pages = new Map();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function readLocation() {
    if (!location.hash.startsWith(prefix)) return null;
    try {
      const [slug, anchor] = location.hash.slice(prefix.length).split('/').map(decodeURIComponent);
      return {slug: slug || 'about', anchor};
    } catch { return null; }
  }

  async function loadShell() {
    if (!dialog) {
      const response = await fetch('/glass/book.html');
      if (!response.ok) throw new Error('Book unavailable');
      const html = await response.text();
      const template = document.createElement('template');
      template.innerHTML = html;
      document.body.append(template.content);
      dialog = get('glass-book');
    }
    if (document.fonts) {
      Promise.allSettled(['400', 'italic', '700'].map(style => document.fonts.load(style + ' 17px "Crimson Text"')));
    }
    const index = dialog.querySelector('.book-index');
    const verso = document.createElement('section');
    verso.className = 'book-verso';
    verso.hidden = true;
    index.append(verso);
    const spread = dialog.querySelector('.book-spread');
    spread.addEventListener('pointerdown', beginDrag);
    spread.addEventListener('pointermove', trackDrag);
    spread.addEventListener('pointerup', endDrag);
    spread.addEventListener('pointercancel', abandonDrag);
    spread.addEventListener('lostpointercapture', event => {
      if (event.target === spread && !spread.hasPointerCapture(event.pointerId)) abandonDrag(event);
    });
    spread.addEventListener('click', event => {
      if (suppressClick && event.detail) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      suppressClick = false;
    }, true);
    new ResizeObserver(() => {
      if (dialog.open) window.GlassPaperTurn.bindRibbon(spread);
      repaginate();
    }).observe(spread);
    document.fonts?.addEventListener('loadingdone', event => {
      if (event.fontfaces.some(face => face.family.includes('Crimson'))) repaginate(true);
    });
    reduced.addEventListener('change', () => { stopTurning(); repaginate(true); });
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeBook(); });
    dialog.addEventListener('click', event => {
      if (event.target === dialog || event.target.closest('#book-close')) closeBook();
    });
    dialog.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || window.getSelection()?.toString()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeBook();
        return;
      }
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      const target = destination(event.key === 'ArrowRight');
      if (target) {
        event.preventDefault();
        go(target.hash, null, target.leaf);
      }
    });
    return dialog;
  }

  function makeLink(text, href) {
    const link = document.createElement('a');
    link.textContent = text;
    link.href = href;
    return link;
  }

  async function loadEdition() {
    const response = await fetch('/glass/book-content.json');
    if (!response.ok) throw new Error('Pages unavailable');
    const items = await response.json();
    const list = document.createDocumentFragment();
    items.forEach((chapter, index) => {
      const link = makeLink('', bookHash(chapter.slug));
      const name = document.createElement('span');
      name.textContent = index ? chapter.title : 'About';
      const number = document.createElement('span');
      number.textContent = index ? String(index) : 'i';
      number.setAttribute('aria-hidden', 'true');
      link.append(name, number);
      const item = document.createElement('li');
      item.append(link);
      list.append(item);
    });
    get('book-chapters').replaceChildren(list);
    chapters = items;
  }

  function rememberScroll() {
    if (dialog?.open && readLocation()) {
      const scroll = preview?.scroll ?? get('book-leaf').scrollTop;
      if ((history.state?.bookScroll || 0) !== scroll) history.replaceState({...history.state, bookScroll: scroll}, '');
    }
  }

  function go(hash, trigger, leaf = 0) {
    const current = preview?.view || view;
    if (location.hash === hash && (current?.route.anchor || (current?.first ?? 0) === leaf)) return;
    const prior = readLocation();
    if (!prior) opener = trigger || get('sill-book');
    rememberScroll();
    const depth = prior ? (history.state?.bookDepth || 0) + 1 : 1;
    history.pushState({bookLeaf: leaf, bookDepth: depth, bookFromWindow: !prior || !!history.state?.bookFromWindow}, '', hash);
    sync(true);
  }

  function closeBook() {
    if (dialog.dataset.carry === 'down' || !readLocation()) return;
    const depth = history.state?.bookDepth || 0;
    if (depth) {
      closeDeepLink = !history.state?.bookFromWindow;
      history.go(-depth);
    } else {
      history.replaceState(null, '', location.pathname + location.search);
      sync();
    }
  }

  function destination(forward) {
    if (!view) return null;
    const {index, first, total, two} = view;
    if (index < 0) return forward ? {hash: bookHash('about'), leaf: 0} : null;
    const step = two && first !== 0 ? 2 : 1;
    if (forward && first + step < total) return {hash: bookHash(chapters[index].slug), leaf: first + step};
    if (!forward && first > 0) return {hash: bookHash(chapters[index].slug), leaf: Math.max(0, first - (two ? 2 : 1))};
    const adjacent = chapters[index + (forward ? 1 : -1)];
    return adjacent ? {hash: bookHash(adjacent.slug), leaf: forward ? 0 : -1} : null;
  }

  function turnControl(id, forward) {
    const link = get(id), dest = destination(forward);
    if (!dest) {
      link.removeAttribute('href');
      link.removeAttribute('data-leaf');
      link.removeAttribute('title');
      return;
    }
    const chapter = chapters.find(item => bookHash(item.slug) === dest.hash);
    link.href = dest.hash;
    link.dataset.leaf = dest.leaf;
    link.title = (forward ? 'Next page' : 'Previous page') + (view.index === chapters.indexOf(chapter) ? '' : ' · ' + chapter.title);
    link.setAttribute('aria-label', link.title);
  }

  function formattedDate(date) {
    return new Intl.DateTimeFormat('en-US', {year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'})
      .format(new Date(date.slice(0, 10) + 'T00:00:00Z'));
  }

  function pencilFootnotes(content, slug) {
    // Give a few of the author's own asides a place beside the line they refer to.
    const numbers = {'solving-a-boggle-board': [2, 6], 'big-o-and-feature-selection': [7]};
    for (const number of numbers[slug] || []) {
      const passage = content.getElementById('fnref:' + number)?.closest('p');
      const footnote = content.getElementById('fn:' + number)?.querySelector('p');
      if (!passage || !footnote) continue;
      const pair = document.createElement('div');
      pair.className = 'book-annotated';
      const note = document.createElement('aside');
      note.className = 'book-pencil book-sidenote';
      // The endnote and its backlink retain the accessible copy in reading order.
      note.setAttribute('aria-hidden', 'true');
      for (const part of footnote.childNodes) {
        if (!part.matches?.('.footnote-backref')) note.append(part.cloneNode(true));
      }
      passage.before(pair);
      pair.append(passage, note);
    }
  }

  function article(chapter) {
    // Pelican supplies the published article markup. Resolve every relative reference
    // against the original document before moving it into the window.
    const template = document.createElement('template');
    template.innerHTML = chapter.content;
    const base = new URL(chapter.url, location.origin);
    template.content.querySelectorAll('[src], a[href]').forEach(el => {
      const attr = el.hasAttribute('src') ? 'src' : 'href';
      const url = new URL(el.getAttribute(attr), base);
      const target = attr === 'href' && chapters.find(item => {
        const page = new URL(item.url, location.origin);
        return url.origin === page.origin && url.pathname === page.pathname;
      });
      if (target) {
        el.href = bookHash(target.slug, url.hash.slice(1));
      } else {
        el.setAttribute(attr, url.href);
      }
    });
    pencilFootnotes(template.content, chapter.slug);
    return template.content;
  }

  const spread = () => dialog.querySelector('.book-spread');

  function dimensions() {
    const box = spread();
    return [innerWidth, innerHeight, box.clientWidth, box.clientHeight, getComputedStyle(dialog).getPropertyValue('--book-leaves')].join('/');
  }

  function stopTurning() {
    turnMotion?.remove();
    turnMotion = null;
    if (preview) {
      const prior = preview;
      preview = null;
      render(prior.view.route, prior.view.first);
      get('book-leaf').scrollTop = prior.scroll;
    }
    if (drag && spread().hasPointerCapture(drag.id)) spread().releasePointerCapture(drag.id);
    drag = null;
    if (dialog) delete dialog.dataset.turning;
  }

  function repaginate(force) {
    if (!dialog?.open || !view) return;
    if (force !== true && dimensions() === sizes) return;
    cancelAnimationFrame(reflowFrame);
    reflowFrame = requestAnimationFrame(() => {
      if (!dialog.open || !view) return;
      if (force === true && turnMotion) { reflowAfterTurn = true; return; }
      stopTurning();
      const previous = view, scroll = get('book-leaf').scrollTop;
      const offset = view.first > 0 ? pages.get(view.index)?.slice(0, view.first).reduce((sum, page) => sum + page.textContent.length, 0) : null;
      const focused = document.activeElement;
      const restoreFocus = focused === dialog || !dialog.contains(focused) || !!focused?.closest('.book-leaf, .book-index-scroll');
      pages.clear();
      render(previous.route, previous.first, offset);
      get('book-leaf').scrollTop = scroll;
      if (restoreFocus) focusPage();
    });
  }

  function showVerso(index, fragment, number, note, two) {
    const indexPage = dialog.querySelector('.book-index');
    const contents = indexPage.querySelector('.book-index-scroll');
    const verso = indexPage.querySelector('.book-verso');
    contents.hidden = index > 0;
    verso.hidden = !two || !contents.hidden;
    verso.replaceChildren();
    if (verso.hidden) {
      indexPage.setAttribute('aria-labelledby', 'book-index-title');
      indexPage.removeAttribute('aria-label');
      return;
    }
    indexPage.removeAttribute('aria-labelledby');
    indexPage.setAttribute('aria-label', chapters[index].title);
    const running = document.createElement('header');
    running.className = 'book-running';
    const label = document.createElement('span');
    label.textContent = chapters[index].title;
    running.append(label);
    const body = document.createElement('div');
    body.className = 'book-leaf';
    body.tabIndex = -1;
    const folio = document.createElement('footer');
    folio.className = 'book-verso-footer book-turns';
    const pageNumber = document.createElement('span');
    pageNumber.className = 'book-folio';
    folio.append(pageNumber);
    if (fragment) {
      const text = document.createElement('div');
      text.className = 'book-text';
      text.append(fragment.cloneNode(true));
      body.append(text);
      if (note) {
        const inscription = get('book-inscription').cloneNode(true);
        inscription.removeAttribute('id');
        inscription.hidden = false;
        body.append(inscription);
      }
      pageNumber.textContent = String(number);
    } else {
      body.classList.add('book-plate');
      const figure = pages.get(index)?.map(piece => piece.querySelector('figure')).find(Boolean)?.cloneNode(true);
      const numeral = document.createElement('span');
      numeral.className = 'book-plate-number';
      numeral.textContent = String(index);
      const label = document.createElement('span');
      label.className = 'book-imprint';
      label.textContent = 'Chapter';
      if (figure) {
        figure.removeAttribute('id');
        figure.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
        figure.querySelectorAll('a').forEach(link => link.replaceWith(...link.childNodes));
        body.append(figure);
      } else body.append(label, numeral);
      running.textContent = 'Howdy.';
    }
    verso.append(running, body, folio);
  }

  function render(route, requestedLeaf, offset) {
    const index = chapters.findIndex(chapter => chapter.slug === route.slug);
    const chapter = chapters[index];
    const contents = index < 0;
    if (dimensions() !== sizes) pages.clear();
    const two = getComputedStyle(dialog).getPropertyValue('--book-leaves').trim() !== '1';
    dialog.toggleAttribute('data-index', contents);
    dialog.dataset.page = chapter?.slug || 'contents';
    // The outgoing sheet keeps its typography when the next chapter opens.
    get('book-leaf').parentElement.dataset.page = dialog.dataset.page;
    const kicker = get('book-kicker'), title = get('book-title'), byline = get('book-byline');
    const head = [kicker, title, byline];
    kicker.textContent = contents ? '' : index ? 'Chapter ' + index : 'About';
    title.textContent = chapter?.title || 'Howdy.';
    byline.textContent = chapter?.date ? chapter.authors.join(', ') + ' · ' + formattedDate(chapter.date) : 'By Jesse Lumarie';
    const inscription = get('book-inscription');
    inscription.textContent = chapter?.inscription || '';
    const leaf = get('book-leaf'), text = get('book-text');
    let pieces = pages.get(index);
    if (!pieces && chapter) {
      head.forEach(el => { el.hidden = false; });
      inscription.hidden = !chapter.inscription;
      const whole = article(chapter);
      pieces = index ? window.GlassPagination.pages(whole, leaf, {firstHead: head, lastNote: chapter.inscription ? inscription : null}) : [whole];
      pages.set(index, pieces);
    }
    const total = pieces?.length || 1;
    let wanted = requestedLeaf < 0 ? total - 1 : requestedLeaf;
    if (offset != null && pieces) {
      let end = 0;
      const match = pieces.findIndex(piece => (end += piece.textContent.length) > offset);
      wanted = match < 0 ? total - 1 : match;
    }
    if (route.anchor && pieces) {
      const found = pieces.findIndex(fragment => fragment.getElementById(route.anchor));
      if (found >= 0) wanted = found;
    }
    wanted = Math.max(0, Math.min(wanted, total - 1));
    const first = two && wanted > 0 ? 1 + 2 * Math.floor((wanted - 1) / 2) : wanted;
    const facing = two && first > 0;
    const right = facing ? first + 1 : first;
    head.forEach(el => { el.hidden = right !== 0; });
    inscription.hidden = !chapter?.inscription || right !== total - 1;
    text.replaceChildren();
    if (pieces?.[right]) text.append(pieces[right].cloneNode(true));
    leaf.scrollTop = 0;
    showVerso(index, facing ? pieces[first] : null, first + 1, chapter?.inscription && first === total - 1, two);
    get('book-folio').textContent = contents || right >= total ? '' : index ? String(right + 1) : 'i';
    view = {route, index, first, total, two};
    dialog.dataset.leaf = first;
    dialog.dataset.pageCount = total;
    dialog.style.setProperty('--book-progress', String(Math.max(.06, (Math.max(0,index) + (first + 1) / total) / chapters.length)));
    get('book-chapters').querySelectorAll('a').forEach((link, i) => {
      if (i === index) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    turnControl('book-prev', false);
    turnControl('book-next', true);
    sizes = dimensions();
  }

  function focusPage() {
    const anchor = view.route.anchor && get(view.route.anchor);
    const left = dialog.querySelector('.book-verso .book-leaf');
    const heading = view.index < 0 ? get('book-index-title') : view.first > 0
      ? (view.two ? left : get('book-leaf')) : get('book-title');
    if (anchor && dialog.contains(anchor)) {
      anchor.tabIndex = -1;
      anchor.focus({preventScroll: true});
      anchor.scrollIntoView({block: 'nearest'});
    } else heading?.focus({preventScroll: true});
  }

  function settle(committed) {
    const prior = preview, motion = turnMotion;
    if (committed) preview = null;
    motion.settle(committed ? 1 : 0, () => {
      if (motion !== turnMotion) return;
      turnMotion = null;
      delete dialog.dataset.turning;
      if (!committed && prior) {
        preview = null;
        render(prior.view.route, prior.view.first);
        get('book-leaf').scrollTop = prior.scroll;
      }
      if (reflowAfterTurn) { reflowAfterTurn = false; repaginate(true); }
    });
  }

  function navigate(route, leaf) {
    if (preview?.target.hash === location.hash && preview.target.leaf === leaf) {
      focusPage();
      settle(true);
      return;
    }
    stopTurning();
    const old = view;
    const before = old && !reduced.matches && window.GlassPaperTurn.snapshot(spread());
    render(route, leaf);
    get('book-leaf').scrollTop = history.state?.bookScroll || 0;
    if (before && (view.index !== old.index || view.first !== old.first)) {
      const forward = view.index === old.index ? view.first > old.first : view.index > old.index;
      turnMotion = window.GlassPaperTurn.mount(spread(), before, window.GlassPaperTurn.snapshot(spread()), forward);
      focusPage();
      dialog.dataset.turning = '';
      settle(true);
    } else focusPage();
  }

  function beginDrag(event) {
    suppressClick = false;
    if (!view || dialog.dataset.carry || !event.isPrimary || event.button !== 0 || event.target.closest('a,button,input,select,textarea,pre,table')) return;
    const box = spread().getBoundingClientRect();
    const edge = Math.max(23, Math.min(52, box.width * .09));
    const x = event.clientX - box.left;
    if (x > edge && x < box.width - edge) return;
    stopTurning();
    const forward = x >= box.width / 2;
    const target = destination(forward);
    if (!target) return;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY, since: event.timeStamp,
      forward, target, width: box.width / (view.two ? 2 : 1), grip: 2 * (event.clientY - box.top) / box.height - 1, progress: 0};
  }

  function trackDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = (drag.x - event.clientX) * (drag.forward ? 1 : -1);
    const dy = Math.abs(drag.y - event.clientY);
    if (!drag.active) {
      if (dy > 7 && dy > Math.abs(dx)) { drag = null; return; }
      if (dx < 6 || dx < dy) return;
      drag.active = true;
      spread().setPointerCapture(drag.id);
      if (!reduced.matches) {
        preview = {view, scroll: get('book-leaf').scrollTop, target: drag.target};
        const before = window.GlassPaperTurn.snapshot(spread());
        const slug = decodeURIComponent(drag.target.hash.slice(prefix.length));
        render({slug}, drag.target.leaf);
        turnMotion = window.GlassPaperTurn.mount(spread(), before, window.GlassPaperTurn.snapshot(spread()), drag.forward, drag.grip);
        dialog.dataset.turning = '';
      }
    }
    event.preventDefault();
    drag.progress = Math.min(1, Math.max(0, dx / drag.width));
    turnMotion?.draw(drag.progress);
  }

  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const gesture = drag;
    drag = null;
    if (!gesture.active) return;
    suppressClick = true;
    if (spread().hasPointerCapture(gesture.id)) spread().releasePointerCapture(gesture.id);
    const distance = gesture.progress * gesture.width;
    const speed = distance / Math.max(1, event.timeStamp - gesture.since);
    if (gesture.progress >= .34 || (distance > 34 && speed > .55)) go(gesture.target.hash, null, gesture.target.leaf);
    else if (turnMotion) settle(false);
  }

  function abandonDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    if (turnMotion && preview) settle(false);
  }

  // The closed book rests sideways. Its long edge becomes the height of
  // the right leaf as the binding turns toward the reader.
  function carry(direction) {
    const book = get('sill-book');
    if (reduced.matches || !book) return;
    if (dialog.dataset.carry) {
      // Escape or browser Forward during pickup/return reverses in place.
      for (const motion of dialog.getAnimations({subtree: true})) {
        if (motion.animationName?.startsWith('howdy-')) motion.reverse();
      }
    } else {
      const box = book.getBoundingClientRect(), reader = dialog.getBoundingClientRect();
      const leaf = reader.width / Number(getComputedStyle(dialog).getPropertyValue('--book-leaves'));
      dialog.style.setProperty('--from-x', box.left + box.width * .48 - (reader.right - leaf / 2) + 'px');
      dialog.style.setProperty('--from-y', box.bottom - box.width * .15 - (reader.top + reader.height / 2) + 'px');
      dialog.style.setProperty('--on-sill', box.width * .96 / reader.height);
      dialog.style.setProperty('--flight', direction === 'up' ? '.82s normal' : '.56s reverse');
    }
    dialog.dataset.carry = direction;
    const lift = dialog.getAnimations().find(a => a.animationName === 'howdy-lift');
    if (!lift) { delete dialog.dataset.carry; return; }
    // A change to reduced motion cancels the CSS animation mid-flight.
    return lift.finished.catch(() => {}).then(() => {
      if (dialog.dataset.carry === direction) delete dialog.dataset.carry;
    });
  }

  async function sync(force) {
    if (closeDeepLink) {
      closeDeepLink = false;
      history.replaceState(null, '', location.pathname + location.search);
    }
    const key = location.hash + '|' + (history.state?.bookLeaf || 0);
    if (force !== true && previousHash === key) return;
    const initial = previousHash == null;
    previousHash = key;
    const route = readLocation();
    const current = ++revision;
    if (!route) {
      stopTurning();
      view = null;
      if (dialog?.open) {
        await carry('down');
        if (current !== revision) return;
        dialog.close();
        delete dialog.dataset.page;
        (opener?.isConnected ? opener : get('sill-book'))?.focus({preventScroll: true});
      }
      return;
    }
    try {
      shell ||= loadShell().catch(error => { shell = null; throw error; });
      await shell;
      if (current !== revision) return;
      if (!dialog.open) {
        dialog.showModal();
        window.GlassPaperTurn.bindRibbon(spread());
        if (!initial) carry('up');
      } else if (dialog.dataset.carry === 'down') carry('up');
      if (!chapters) {
        get('book-title').textContent = 'Opening the book…';
        edition ||= loadEdition().catch(error => { edition = null; throw error; });
        await edition;
      }
      if (current === revision) navigate(route, history.state?.bookLeaf || 0);
    } catch {
      if (current !== revision) return;
      const fallback = route.slug === 'about' ? '/about/' : '/blog/';
      if (!dialog?.open) { location.assign(fallback); return; }
      get('book-title').textContent = 'The book couldn’t open.';
      get('book-text').replaceChildren(makeLink(route.slug === 'about' ? 'Read About' : 'Read Writing', fallback));
    }
  }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const link = event.target.closest('a');
    if (!link) return;
    if (link.dataset.bookPage || (dialog?.contains(link) && link.hash.startsWith(prefix))) {
      event.preventDefault();
      go(link.dataset.bookPage ? bookHash(link.dataset.bookPage) : link.hash, link, Number(link.dataset.leaf || 0));
    }
  });
  window.addEventListener('popstate', sync);
  window.addEventListener('hashchange', sync);
  sync();
})();
