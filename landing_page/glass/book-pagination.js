// Measure printed matter in the same leaf that will display it. Ranges keep inline
// links and emphasis intact when a paragraph continues over the page edge.
(() => {
  function splitParagraph(block, fits) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const breaks = [];
    for (let node; (node = walker.nextNode());) {
      for (const match of node.data.matchAll(/\s+/gu)) breaks.push([node, match.index + match[0].length]);
    }
    const range = document.createRange();
    function piece(at, tail) {
      range.selectNodeContents(block);
      if (tail) range.setStart(...breaks[at]);
      else range.setEnd(...breaks[at]);
      const copy = block.cloneNode(false);
      copy.append(range.cloneContents());
      return copy;
    }
    let low = 0, high = breaks.length - 2, best = -1;
    while (low <= high) {
      const mid = (low + high) >>> 1;
      if (fits(piece(mid, false))) { best = mid; low = mid + 1; }
      else high = mid - 1;
    }
    if (best < 1) return null;
    const tail = piece(best, true);
    tail.removeAttribute('id');
    return [piece(best, false), tail];
  }

  function pages(fragment, leaf, {firstHead = [], lastNote} = {}) {
    const source = fragment.cloneNode(true);
    if (!leaf.clientWidth || !leaf.clientHeight || source.querySelector('.book-card')) return [source];
    // Keep each photograph with its caption. Endnotes can turn independently,
    // retaining both the numbered list and the original backlink.
    for (const gallery of source.querySelectorAll('.calendar-gallery')) gallery.replaceWith(...gallery.childNodes);
    for (const ol of source.querySelectorAll('.footnote > ol')) {
      const notes = Array.from(ol.children);
      notes.forEach((li, index) => {
        const wrapper = ol.parentElement.cloneNode(false);
        wrapper.removeAttribute('id');
        const list = ol.cloneNode(false);
        list.start = Number(ol.start || 1) + index;
        if (!index && ol.previousElementSibling?.matches('hr')) wrapper.append(ol.previousElementSibling);
        list.append(li);
        wrapper.append(list);
        ol.parentElement.before(wrapper);
      });
      ol.parentElement.remove();
    }
    const blocks = Array.from(source.childNodes).filter(node => node.nodeType === 1 || node.textContent.trim());
    const printed = [];
    const probe = leaf.cloneNode(false);
    probe.removeAttribute('id');
    probe.inert = true;
    probe.style.cssText = 'position:absolute;top:0;left:0;display:flow-root;box-sizing:border-box;height:auto;min-height:0;max-height:none;overflow:visible;visibility:hidden;pointer-events:none;';
    probe.style.width = '100%';
    const body = document.createElement('div');
    body.className = 'book-text';
    for (const node of firstHead) {
      const copy = node.cloneNode(true);
      copy.removeAttribute('id');
      probe.append(copy);
    }
    probe.append(body);
    leaf.parentElement.append(probe);
    const height = leaf.clientHeight;
    function fits() { return probe.offsetHeight <= height; }
    function finish() {
      const page = document.createDocumentFragment();
      page.append(...body.childNodes);
      printed.push(page);
      probe.replaceChildren(body);
    }
    try {
      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i];
        body.append(block);
        if (fits()) continue;
        block.remove();
        if (block.nodeName === 'P') {
          const pair = splitParagraph(block, candidate => {
            body.append(candidate);
            const ok = fits();
            candidate.remove();
            return ok;
          });
          if (pair) {
            body.append(pair[0]);
            finish();
            blocks[i] = pair[1];
            i--;
            continue;
          }
        }
        if (!body.childNodes.length && block.matches?.('.book-annotated')) {
          // On a short leaf the author's margin note can follow on the next page.
          blocks.splice(i, 1, ...block.children);
          i--;
          continue;
        }
        if (body.childNodes.length || (!printed.length && probe.children.length > 1)) {
          // Move a dangling subheading onto the same page as its paragraph.
          const heading = body.lastElementChild;
          const carry = body.children.length > 1 && heading?.matches('h2,h3,h4') ? heading : null;
          carry?.remove();
          finish();
          if (carry) body.append(carry);
          i--;
          continue;
        }
        // A single indivisible illustration or table can scroll in its own leaf.
        body.append(block);
      }
      if (lastNote && !lastNote.hidden && lastNote.textContent.trim()) {
        const copy = lastNote.cloneNode(true);
        copy.removeAttribute('id');
        probe.append(copy);
        if (!fits() && body.childNodes.length) finish();
      }
      finish();
      const ids = new Set();
      for (const page of printed) {
        for (const el of page.querySelectorAll('[id]')) {
          if (ids.has(el.id)) el.removeAttribute('id');
          else ids.add(el.id);
        }
      }
      return printed;
    } finally { probe.remove(); }
  }
  window.GlassPagination = {pages};
})();
