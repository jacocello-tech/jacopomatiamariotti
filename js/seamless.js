/* Navigazione interna senza ricaricare la pagina, così il player audio resta attivo. */
(function () {
  'use strict';

  if (!window.history || !window.fetch || !window.DOMParser) return;

  var busy = false;

  function samePage(url) {
    return url.pathname === location.pathname && url.search === location.search;
  }

  function isHtmlPath(url) {
    var path = url.pathname;
    if (path.endsWith('/') || path.endsWith('.html')) return true;
    var last = path.split('/').pop();
    return last.indexOf('.') === -1;
  }

  function shouldHandle(anchor, event) {
    if (!anchor || event.defaultPrevented) return false;
    if (event.button !== 0) return false;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    if (anchor.target && anchor.target !== '_self') return false;
    if (anchor.hasAttribute('download')) return false;
    var raw = anchor.getAttribute('href');
    if (!raw || raw.charAt(0) === '#') return false;
    if (/^(mailto:|tel:|javascript:)/i.test(raw)) return false;
    var url;
    try { url = new URL(anchor.href, location.href); } catch (e) { return false; }
    if (url.origin !== location.origin) return false;
    if (url.hostname === 'wa.me') return false;
    if (!isHtmlPath(url)) return false;
    if (samePage(url) && url.hash) return false;
    return true;
  }

  function absUrl(href, base) {
    try { return new URL(href, base).href; } catch (e) { return href; }
  }

  function setMeta(doc, pageUrl) {
    document.documentElement.lang = doc.documentElement.lang || document.documentElement.lang;
    document.title = doc.title;
    var desc = doc.querySelector('meta[name="description"]');
    var curDesc = document.querySelector('meta[name="description"]');
    if (desc && curDesc) curDesc.setAttribute('content', desc.getAttribute('content') || '');
    var alts = doc.querySelectorAll('link[rel="alternate"]');
    var curAlts = document.querySelectorAll('link[rel="alternate"]');
    for (var i = 0; i < curAlts.length && i < alts.length; i++) {
      curAlts[i].setAttribute('href', absUrl(alts[i].getAttribute('href') || '', pageUrl));
      if (alts[i].getAttribute('hreflang')) curAlts[i].setAttribute('hreflang', alts[i].getAttribute('hreflang'));
    }
    ['link[rel="icon"]', 'link[rel="stylesheet"]', 'link[rel="preload"]'].forEach(function (sel) {
      var next = doc.querySelector(sel);
      var cur = document.querySelector(sel);
      if (next && cur && next.getAttribute('href')) cur.setAttribute('href', absUrl(next.getAttribute('href'), pageUrl));
    });
  }

  function replaceNode(selector, doc) {
    var next = doc.querySelector(selector);
    var cur = document.querySelector(selector);
    if (next && cur) cur.replaceWith(document.importNode(next, true));
  }

  function syncPlayer(doc) {
    var player = document.querySelector('.daylight-player');
    var incoming = doc.querySelector('.daylight-player');
    if (!player || !incoming) return;
    var base = incoming.getAttribute('data-base');
    if (base) player.setAttribute('data-base', base);
    if (window.__daylightSyncLabels) window.__daylightSyncLabels();
    var toggle = player.querySelector('.daylight-toggle');
    var audio = player.querySelector('audio');
    if (toggle && audio) {
      var lang = (document.documentElement.lang || 'it').toLowerCase();
      var playing = !audio.paused;
      if (lang.indexOf('en') === 0) toggle.setAttribute('aria-label', playing ? 'Pause Daylight' : 'Play Daylight');
      else toggle.setAttribute('aria-label', playing ? 'Metti in pausa Daylight' : 'Riproduci Daylight');
    }
  }

  function runInlineScripts(scope) {
    var scripts = scope.querySelectorAll('script:not([src])');
    for (var i = 0; i < scripts.length; i++) {
      var old = scripts[i];
      var s = document.createElement('script');
      s.textContent = old.textContent;
      old.replaceWith(s);
    }
  }

  function ensureOnde(doc) {
    if (window.__onde) return;
    var tag = doc.querySelector('script[src*="onde.js"]');
    if (!tag) return;
    var s = document.createElement('script');
    s.src = tag.getAttribute('src');
    s.defer = true;
    document.body.appendChild(s);
  }

  function closeMenu() {
    var toggle = document.getElementById('menu-toggle');
    if (toggle) toggle.checked = false;
  }

  function scrollToTarget(url) {
    if (url.hash) {
      var id = decodeURIComponent(url.hash.slice(1));
      var el = id && document.getElementById(id);
      if (el) {
        el.scrollIntoView();
        return;
      }
    }
    window.scrollTo(0, 0);
  }

  function apply(html, url, push) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    if (!doc.querySelector('main') || !doc.querySelector('header.top')) throw new Error('bad page');
    setMeta(doc, url.href);
    replaceNode('header.top', doc);
    replaceNode('main', doc);
    replaceNode('footer', doc);
    syncPlayer(doc);
    closeMenu();
    if (push) history.pushState({ seamless: true }, '', url.href);
    runInlineScripts(document.querySelector('main'));
    ensureOnde(doc);
    scrollToTarget(url);
  }

  function navigate(href, push) {
    var url = new URL(href, location.href);
    if (busy) return;
    busy = true;
    fetch(url.href, { credentials: 'same-origin' })
      .then(function (res) {
        if (!res.ok) throw new Error('status ' + res.status);
        var type = res.headers.get('content-type') || '';
        if (type && type.indexOf('html') === -1) throw new Error('not html');
        return res.text().then(function (html) {
          apply(html, new URL(res.url || url.href), push);
        });
      })
      .catch(function () {
        location.href = url.href;
      })
      .then(function () { busy = false; }, function () { busy = false; });
  }

  document.addEventListener('click', function (event) {
    var anchor = event.target.closest && event.target.closest('a');
    if (!shouldHandle(anchor, event)) return;
    event.preventDefault();
    navigate(anchor.href, true);
  });

  window.addEventListener('popstate', function () {
    navigate(location.href, false);
  });

  history.replaceState({ seamless: true }, '', location.href);
})();
