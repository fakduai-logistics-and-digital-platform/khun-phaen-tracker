(() => {
  if (window.__kpRecorder) return;
  window.__kpRecorder = true;
  const emit = (event) => {
    try { window.kpEvent(JSON.stringify(event)); } catch (_) {}
  };
  const unique = (selector) => {
    try { return document.querySelectorAll(selector).length === 1; } catch (_) { return false; }
  };
  const esc = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : v);
  const selectorOf = (el) => {
    if (el.id && unique('#' + esc(el.id))) return '#' + esc(el.id);
    for (const attr of ['data-testid', 'data-test', 'data-cy', 'aria-label', 'name']) {
      const v = el.getAttribute(attr);
      if (!v) continue;
      const sel = el.tagName.toLowerCase() + '[' + attr + '="' + v.replace(/"/g, '\\"') + '"]';
      if (unique(sel)) return sel;
    }
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.body && parts.length < 6) {
      let part = node.tagName.toLowerCase();
      const same = node.parentElement
        ? Array.from(node.parentElement.children).filter((c) => c.tagName === node.tagName)
        : [];
      if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(node) + 1) + ')';
      parts.unshift(part);
      const path = parts.join(' > ');
      if (unique(path)) return path;
      node = node.parentElement;
    }
    return parts.join(' > ');
  };
  const label = (el) => (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const TEXT_INPUT = /^(text|email|search|tel|url|number|password|date|time|datetime-local|month|week)$/i;
  const isTyping = (el) =>
    el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TEXT_INPUT.test(el.type || 'text'));
  const flush = (el) => {
    if (!isTyping(el) || el.__kpLast === el.value) return;
    el.__kpLast = el.value;
    const secret = el.type === 'password';
    emit({ type: 'fill', selector: selectorOf(el), value: secret ? '{{secret:password}}' : el.value });
  };

  document.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    const el = target.closest('a,button,[role=button],[role=tab],[role=menuitem],input,select,textarea,label,summary,[onclick]') || target;
    if (e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      const text = label(el);
      if (text) emit({ type: 'expect_text', text });
      el.style.outline = '2px solid #22c55e';
      setTimeout(() => (el.style.outline = ''), 600);
      return;
    }
    if (isTyping(el) || el.tagName === 'SELECT') return;
    emit({ type: 'click', selector: selectorOf(el), text: label(el) || null });
  }, true);

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!(el instanceof Element)) return;
    if (el.tagName === 'SELECT') emit({ type: 'select', selector: selectorOf(el), value: el.value });
    else flush(el);
  }, true);

  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!(el instanceof Element) || e.key !== 'Enter' || el.tagName === 'TEXTAREA') return;
    if (isTyping(el)) {
      flush(el);
      emit({ type: 'press', key: 'Enter', selector: selectorOf(el) });
    }
  }, true);

  const banner = () => {
    if (document.getElementById('__kp-banner') || !document.body) return;
    const b = document.createElement('div');
    b.id = '__kp-banner';
    b.textContent = '● Recording — Alt+click adds a check';
    b.style.cssText = 'position:fixed;z-index:2147483647;top:8px;right:8px;padding:4px 10px;border-radius:6px;font:12px system-ui;background:#111;color:#fff;opacity:.85;pointer-events:none';
    document.body.appendChild(b);
  };
  document.addEventListener('DOMContentLoaded', banner);
  window.addEventListener('load', banner);
})();
