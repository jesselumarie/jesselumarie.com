(() => {
  const prefix = '#book/';
  const get = id => document.getElementById(id);
  const bookHash = (slug, anchor) => prefix + encodeURIComponent(slug) + (anchor ? '/' + encodeURIComponent(anchor) : '');
  let dialog = get('glass-book');
  let shell, edition, chapters, opener, previousHash, revision = 0;
  let closeDeepLink = false;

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
      if (dialog.dataset.index !== undefined || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      const turn = get(event.key === 'ArrowLeft' ? 'book-prev' : 'book-next');
      if (turn.hasAttribute('href')) {
        event.preventDefault();
        go(turn.hash);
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
      history.replaceState({...history.state, bookScroll: get('book-leaf').scrollTop}, '');
    }
  }

  function go(hash, trigger) {
    if (location.hash === hash) return;
    const prior = readLocation();
    if (!prior) opener = trigger || get('sill-book');
    rememberScroll();
    const depth = prior ? (history.state?.bookDepth || 0) + 1 : 1;
    history.pushState({bookDepth: depth, bookFromWindow: !prior || !!history.state?.bookFromWindow}, '', hash);
    sync();
  }

  function closeBook() {
    const depth = history.state?.bookDepth || 0;
    if (depth) {
      closeDeepLink = !history.state?.bookFromWindow;
      history.go(-depth);
    } else {
      history.replaceState(null, '', location.pathname + location.search);
      sync();
    }
  }

  function turn(id, chapter) {
    const link = get(id);
    if (chapter) {
      link.href = bookHash(chapter.slug);
      link.title = chapter.slug === 'about' ? 'About' : chapter.title;
      link.setAttribute('aria-label', (id === 'book-next' ? 'Next' : 'Previous') + ' chapter, ' + link.title);
    } else {
      link.removeAttribute('href');
      link.removeAttribute('title');
    }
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

  function setArticle(chapter) {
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
    get('book-text').replaceChildren(template.content);
  }

  function turnLeaf(forward) {
    const curl = get('book-curl');
    curl.getAnimations().forEach(animation => animation.cancel());
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // A passing fold catches the light nearest the spine, then lies flat.
    curl.animate([
      {opacity: 0, transform: 'translateX(-45%) scaleX(.3)'},
      {opacity: .88, transform: 'translateX(-3%) scaleX(.9)', offset: .46},
      {opacity: 0, transform: 'translateX(68%) scaleX(.45)'}
    ], {duration: 340, easing: 'ease-in-out', direction: forward ? 'reverse' : 'normal'});
  }

  function display(route) {
    const index = chapters.findIndex(chapter => chapter.slug === route.slug);
    const isContents = index < 0;
    const chapter = chapters[index];
    const previous = chapters.findIndex(item => item.slug === dialog.dataset.page);
    if (index >= 0 && previous >= 0 && index !== previous) turnLeaf(index > previous);
    dialog.toggleAttribute('data-index', isContents);
    dialog.dataset.page = isContents ? 'contents' : chapter.slug;
    get('book-chapters').querySelectorAll('a').forEach((link, i) => {
      if (i === index) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    get('book-kicker').textContent = isContents ? '' : index ? 'Chapter ' + index : 'About';
    get('book-title').textContent = isContents ? 'Howdy.' : chapter.title;
    const byline = get('book-byline');
    byline.textContent = chapter?.date ? chapter.authors.join(', ') + ' · ' + formattedDate(chapter.date) : 'By Jesse Lumarie';
    const inscription = get('book-inscription');
    inscription.hidden = !chapter?.inscription;
    inscription.textContent = chapter?.inscription || '';
    if (chapter) setArticle(chapter);
    else get('book-text').replaceChildren();
    get('book-folio').textContent = isContents ? '' : index ? String(index) : 'i';
    turn('book-prev', chapters[index - 1]);
    turn('book-next', chapters[index + 1]);
    const leaf = get('book-leaf');
    const target = route.anchor && Array.from(leaf.querySelectorAll('[id]')).find(el => el.id === route.anchor);
    const heading = get(isContents ? 'book-index-title' : 'book-title');
    if (target) {
      target.tabIndex = -1;
      target.focus({preventScroll: true});
      target.scrollIntoView({block: 'start'});
    } else {
      heading.focus({preventScroll: true});
      leaf.scrollTop = history.state?.bookScroll || 0;
    }
  }

  async function sync() {
    if (closeDeepLink) {
      closeDeepLink = false;
      history.replaceState(null, '', location.pathname + location.search);
    }
    if (previousHash === location.hash) return;
    previousHash = location.hash;
    const route = readLocation();
    const current = ++revision;
    if (!route) {
      if (dialog?.open) {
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
      if (!dialog.open) dialog.showModal();
      if (!chapters) {
        get('book-title').textContent = 'Opening the book…';
        edition ||= loadEdition().catch(error => { edition = null; throw error; });
        await edition;
      }
      if (current === revision) display(route);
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
      go(link.dataset.bookPage ? bookHash(link.dataset.bookPage) : link.hash, link);
    }
  });
  window.addEventListener('popstate', sync);
  window.addEventListener('hashchange', sync);
  sync();
})();
