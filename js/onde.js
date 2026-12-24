/* Onde concentriche al clic/tocco sulle immagini (galleria, hero, foto nelle pagine).
   Distorsione reale dell'immagine con WebGL, senza librerie.
   Alternativa: cerchi sottili in CSS se WebGL non è disponibile o se è attivo prefers-reduced-motion.
   Non blocca né ritarda i clic: gli eventi non vengono intercettati (listener passivi). */
(function () {
  'use strict';

  var SELECTOR = 'main img, .hero';
  var MAX_RIPPLES = 6;
  var LIFE = 2.4;            // secondi di vita di ogni onda
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- utilità ---------- */
  function parsePos(str, fallback) {
    if (!str) return fallback;
    var parts = str.trim().split(/\s+/);
    function one(v, fb) {
      if (v == null) return fb;
      if (v === 'left' || v === 'top') return 0;
      if (v === 'right' || v === 'bottom') return 1;
      if (v === 'center') return 0.5;
      if (/%$/.test(v)) return parseFloat(v) / 100;
      return fb;
    }
    if (parts.length === 1) {
      if (parts[0] === 'top' || parts[0] === 'bottom') return [0.5, one(parts[0])];
      return [one(parts[0], fallback[0]), 0.5];
    }
    return [one(parts[0], fallback[0]), one(parts[1], fallback[1])];
  }

  // Ritaglio visibile (object-fit / background-size) in coordinate normalizzate dell'immagine.
  function visibleRect(nw, nh, bw, bh, fit, pos) {
    var scale;
    if (fit === 'contain') scale = Math.min(bw / nw, bh / nh);
    else if (fit === 'fill') scale = null;
    else if (fit === 'none') scale = 1;
    else if (fit === 'scale-down') scale = Math.min(1, Math.min(bw / nw, bh / nh));
    else scale = Math.max(bw / nw, bh / nh); // cover
    var u0 = 0, v0 = 0, uw = 1, vh = 1;
    if (scale === null) return [0, 0, 1, 1];
    var dw = nw * scale, dh = nh * scale;
    // porzione visibile in pixel dell'elemento
    uw = Math.min(1, bw / dw);
    vh = Math.min(1, bh / dh);
    u0 = (1 - uw) * pos[0];
    v0 = (1 - vh) * pos[1];
    // con contain l'immagine può essere più piccola del riquadro: coordinate oltre [0,1]
    if (dw < bw) { uw = bw / dw; u0 = -(bw - dw) * pos[0] / dw; }
    if (dh < bh) { vh = bh / dh; v0 = -(bh - dh) * pos[1] / dh; }
    return [u0, v0, uw, vh];
  }

  /* ---------- alternativa senza distorsione (CSS) ---------- */
  var cssReady = false;
  function cssStyles() {
    if (cssReady) return;
    cssReady = true;
    var s = document.createElement('style');
    s.textContent =
      '.onde-strato{position:absolute;overflow:hidden;pointer-events:none;z-index:5}' +
      '.onde-anello{position:absolute;border-radius:50%;border:1px solid rgba(255,255,255,.55);' +
      'box-shadow:0 0 0 1px rgba(0,0,0,.08);transform:translate(-50%,-50%) scale(.05);opacity:0;' +
      'animation:onde-css 1.8s cubic-bezier(.2,.6,.3,1) forwards}' +
      '@keyframes onde-css{0%{transform:translate(-50%,-50%) scale(.05);opacity:.7}' +
      '100%{transform:translate(-50%,-50%) scale(1);opacity:0}}' +
      '.onde-quieto{animation:onde-quieto 1.2s ease-out forwards;transform:translate(-50%,-50%) scale(1)}' +
      '@keyframes onde-quieto{0%{opacity:0}25%{opacity:.55}100%{opacity:0}}';
    document.head.appendChild(s);
  }
  function cssRipple(target, cx, cy, quiet) {
    cssStyles();
    var r = target.getBoundingClientRect();
    var layer = document.createElement('div');
    layer.className = 'onde-strato';
    var cs = getComputedStyle(target);
    layer.style.borderRadius = cs.borderRadius;
    layer.style.left = (r.left + window.scrollX) + 'px';
    layer.style.top = (r.top + window.scrollY) + 'px';
    layer.style.width = r.width + 'px';
    layer.style.height = r.height + 'px';
    var size = Math.max(r.width, r.height) * 1.6;
    var n = quiet ? 2 : 3;
    for (var i = 0; i < n; i++) {
      var c = document.createElement('div');
      c.className = 'onde-anello' + (quiet ? ' onde-quieto' : '');
      var f = quiet ? (0.18 + i * 0.14) : 1;
      c.style.width = c.style.height = (size * f) + 'px';
      c.style.left = (cx - r.left) + 'px';
      c.style.top = (cy - r.top) + 'px';
      c.style.animationDelay = (i * (quiet ? 0.18 : 0.22)) + 's';
      layer.appendChild(c);
    }
    document.body.appendChild(layer);
    setTimeout(function () { if (layer.parentNode) layer.parentNode.removeChild(layer); }, 2600);
  }

  /* ---------- WebGL ---------- */
  var VS = 'attribute vec2 p;varying vec2 v;void main(){v=p*0.5+0.5;gl_Position=vec4(p,0.0,1.0);}';
  var FS = [
    'precision highp float;',
    'varying vec2 v;',
    'uniform sampler2D tex;',
    'uniform vec4 rect;',      // u0, v0, uw, vh
    'uniform vec2 size;',      // dimensione in px CSS
    'uniform int n;',
    'uniform vec3 rip[6];',    // x, y (px, origine in alto a sinistra), età (s)
    'uniform float gray;',
    'void main(){',
    '  vec2 px = vec2(v.x, 1.0 - v.y) * size;',
    '  vec2 disp = vec2(0.0);',
    '  float light = 0.0;',
    '  float maxd = length(size);',
    '  for (int i = 0; i < 6; i++) {',
    '    if (i >= n) break;',
    '    vec2 d = px - rip[i].xy;',
    '    float r = length(d);',
    '    float t = rip[i].z;',
    '    float R = 230.0 * t;',                     // fronte che si allarga
    '    float x = r - R;',
    '    float env = exp(-x * x / (2.0 * 34.0 * 34.0));',
    '    float decay = exp(-t * 1.35) * smoothstep(0.0, 0.08, t);',
    '    float edge = 1.0 - smoothstep(maxd * 0.55, maxd * 1.05, R);',
    '    float wave = sin(x * 0.11) * env * decay * edge;',
    '    vec2 dir = r > 0.001 ? d / r : vec2(0.0);',
    '    disp += dir * wave * 11.0;',                // spostamento in px
    '    light += cos(x * 0.11) * env * decay * edge;',
    '  }',
    '  vec2 q = vec2(v.x, 1.0 - v.y) - disp / size;',
    '  vec2 uv = rect.xy + q * rect.zw;',
    '  uv = clamp(uv, 0.0, 1.0);',
    '  vec4 c = texture2D(tex, uv);',
    '  if (gray > 0.5) { float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); c.rgb = vec3(l); }',
    '  c.rgb += light * 0.045;',                     // riflesso appena percettibile sulle creste
    '  gl_FragColor = vec4(c.rgb, 1.0);',
    '}'
  ].join('\n');

  var canvas = null, gl = null, prog = null, U = {}, texCache = [], ripples = [], raf = 0;
  var current = null; // {el, kind}
  var glFailed = false;

  function initGL() {
    if (gl || glFailed) return !!gl;
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'onde-canvas';
    canvas.style.cssText = 'position:absolute;pointer-events:none;z-index:5;display:none';
    var opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false };
    try { gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts); } catch (e) { gl = null; }
    if (!gl) { glFailed = true; return false; }
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
      return s;
    }
    var vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) { gl = null; glFailed = true; return false; }
    prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; glFailed = true; return false; }
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['tex', 'rect', 'size', 'n', 'rip', 'gray'].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault(); stop(); gl = null; glFailed = true;
    });
    document.body.appendChild(canvas);
    return true;
  }

  function sourceOf(el) {
    if (el.tagName === 'IMG') return { url: el.currentSrc || el.src, img: el };
    var bg = getComputedStyle(el).backgroundImage;
    var m = /url\(["']?([^"')]+)["']?\)/.exec(bg);
    return m ? { url: m[1], img: null } : null;
  }

  function getTexture(url, cb) {
    for (var i = 0; i < texCache.length; i++) if (texCache[i].url === url) { cb(texCache[i]); return; }
    var im = new Image();
    im.onload = function () {
      if (!gl) return;
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      var e = { url: url, tex: t, w: im.naturalWidth, h: im.naturalHeight };
      texCache.push(e);
      if (texCache.length > 8) { var old = texCache.shift(); gl.deleteTexture(old.tex); }
      cb(e);
    };
    im.onerror = function () { cb(null); };
    im.src = url;
  }

  function place(el) {
    var r = el.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.left = (r.left + window.scrollX) + 'px';
    canvas.style.top = (r.top + window.scrollY) + 'px';
    canvas.style.width = r.width + 'px';
    canvas.style.height = r.height + 'px';
    canvas.style.borderRadius = getComputedStyle(el).borderRadius;
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return r;
  }

  function draw(now) {
    raf = 0;
    if (!gl || !current) return;
    var t = now / 1000;
    ripples = ripples.filter(function (rp) { return t - rp.t0 < LIFE; });
    if (!ripples.length) { stop(); return; }
    var el = current.el;
    var r = place(el);
    var tex = current.tex;
    var cs = getComputedStyle(el);
    var rect, gray = 0;
    if (el.tagName === 'IMG') {
      rect = visibleRect(tex.w, tex.h, r.width, r.height, cs.objectFit || 'fill', parsePos(cs.objectPosition, [0.5, 0.5]));
    } else {
      var bs = cs.backgroundSize;
      var fit = bs === 'contain' ? 'contain' : 'cover';
      rect = visibleRect(tex.w, tex.h, r.width, r.height, fit, parsePos(cs.backgroundPosition, [0.5, 0.5]));
    }
    if (/grayscale\(\s*(1|100%)\s*\)/.test(cs.filter || '')) gray = 1;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex.tex);
    gl.uniform1i(U.tex, 0);
    gl.uniform4f(U.rect, rect[0], rect[1], rect[2], rect[3]);
    gl.uniform2f(U.size, r.width, r.height);
    gl.uniform1f(U.gray, gray);
    var arr = new Float32Array(MAX_RIPPLES * 3);
    var n = Math.min(ripples.length, MAX_RIPPLES);
    for (var i = 0; i < n; i++) {
      arr[i * 3] = ripples[i].x; arr[i * 3 + 1] = ripples[i].y; arr[i * 3 + 2] = t - ripples[i].t0;
    }
    gl.uniform1i(U.n, n);
    gl.uniform3fv(U.rip, arr);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    canvas.style.display = 'block';
    raf = requestAnimationFrame(draw);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    ripples = [];
    current = null;
    if (canvas) canvas.style.display = 'none';
  }

  function webglRipple(el, cx, cy) {
    if (!initGL()) return false;
    var src = sourceOf(el);
    if (!src) return false;
    if (el.tagName === 'IMG' && !el.complete) return false;
    getTexture(src.url, function (tex) {
      if (!tex || !gl) { if (!tex) cssRipple(el, cx, cy, false); return; }
      var r = el.getBoundingClientRect();
      if (current && current.el !== el) ripples = [];
      current = { el: el, tex: tex };
      ripples.push({ x: cx - r.left, y: cy - r.top, t0: performance.now() / 1000 });
      if (ripples.length > MAX_RIPPLES) ripples.shift();
      place(el);
      if (!raf) raf = requestAnimationFrame(draw);
    });
    return true;
  }

  /* ---------- eventi ---------- */
  function findTarget(node) {
    if (!node || !node.closest) return null;
    var img = node.closest('main img');
    if (img) return img;
    return node.closest('.hero');
  }

  function trigger(target, cx, cy) {
    if (reduced && reduced.matches) { cssRipple(target, cx, cy, true); return; }
    // Hero con video in riproduzione: il ripple WebGL mostrerebbe la foto di sfondo, quindi solo anelli CSS.
    var hv = target.classList && target.classList.contains('hero') ? target.querySelector('.hero-video:not(.is-off)') : null;
    if (hv) { cssRipple(target, cx, cy, false); return; }
    if (!webglRipple(target, cx, cy)) cssRipple(target, cx, cy, false);
  }

  var down = null;
  document.addEventListener('pointerdown', function (e) {
    if (e.button != null && e.button !== 0 && e.pointerType === 'mouse') return;
    var tg = findTarget(e.target);
    down = tg ? { tg: tg, x: e.clientX, y: e.clientY, id: e.pointerId } : null;
  }, { passive: true });

  document.addEventListener('pointerup', function (e) {
    if (!down || down.id !== e.pointerId) return;
    var d = down; down = null;
    if (Math.abs(e.clientX - d.x) > 10 || Math.abs(e.clientY - d.y) > 10) return; // scorrimento, non tocco
    trigger(d.tg, e.clientX, e.clientY);
  }, { passive: true });

  document.addEventListener('pointercancel', function () { down = null; }, { passive: true });

  // debug per le anteprime
  window.__onde = { mode: function () { return (reduced && reduced.matches) ? 'reduced' : (glFailed ? 'css' : 'webgl'); } };
})();
