/* Video di sfondo nella home: parte da solo, senza audio, in loop.
   Se l'utente preferisce meno movimento, se il browser blocca l'autoplay o se il video non si carica,
   il video viene tolto e resta l'immagine di copertina (poster / sfondo della hero). */
(function () {
  'use strict';
  var v = document.querySelector('.hero-video');
  if (!v) return;
  var hero = v.closest('.hero');
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  function off() {
    try { v.pause(); } catch (e) {}
    v.classList.add('is-off');
    if (hero) hero.classList.add('no-video');
  }
  function on() {
    v.classList.remove('is-off');
    if (hero) hero.classList.remove('no-video');
  }
  v.muted = true;
  v.defaultMuted = true;
  v.addEventListener('error', off);
  var srcs = v.querySelectorAll('source');
  if (srcs.length) srcs[srcs.length - 1].addEventListener('error', off);
  function start() {
    if (reduced && reduced.matches) { off(); return; }
    on();
    var p = v.play();
    if (p && p.catch) p.catch(function () { off(); });
  }
  if (reduced && reduced.addEventListener) reduced.addEventListener('change', start);
  start();
  window.__heroVideo = v;
})();
