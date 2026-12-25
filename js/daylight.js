/* Musica di sottofondo: album Daylight di Aura Q, tracce 01–08 in sequenza, poi di nuovo 01.
   Parte solo al gesto dell'utente. Stato salvato in localStorage tra le pagine. */
(function () {
  'use strict';

  var KEY = 'auraq-daylight';
  var VOLUME = 0.35;
  var RESTART_AFTER = 3;
  var TRACKS = [
    { file: '01-peoples.mp3', title: 'Peoples' },
    { file: '02-primeroses.mp3', title: 'Primeroses' },
    { file: '03-sand.mp3', title: 'Sand' },
    { file: '04-pearl.mp3', title: 'Pearl' },
    { file: '05-sea.mp3', title: 'Sea' },
    { file: '06-moth.mp3', title: 'Moth' },
    { file: '07-playground.mp3', title: 'Playground' },
    { file: '08-snow.mp3', title: 'Snow' }
  ];

  var root = document.querySelector('.daylight-player');
  if (!root) return;

  var btn = root.querySelector('.daylight-toggle');
  var prevBtn = root.querySelector('.daylight-prev');
  var nextBtn = root.querySelector('.daylight-next');
  var titleEl = root.querySelector('.daylight-title');
  var audio = root.querySelector('audio');
  function audioBase() {
    return root.getAttribute('data-base') || 'audio/daylight/';
  }
  function labels() {
    var lang = (document.documentElement.lang || 'it').toLowerCase();
    return lang.indexOf('en') === 0
      ? { play: 'Play Daylight', pause: 'Pause Daylight', prev: 'Previous track', next: 'Next track' }
      : { play: 'Riproduci Daylight', pause: 'Metti in pausa Daylight', prev: 'Brano precedente', next: 'Brano successivo' };
  }

  var index = 0;
  var wantPlay = false;
  var seeking = false;
  var saveTimer = 0;
  var lastTime = 0;
  var titlePinned = false;

  audio.preload = 'none';
  audio.volume = VOLUME;
  audio.setAttribute('preload', 'none');
  function syncControlLabels() {
    var lab = labels();
    if (prevBtn) prevBtn.setAttribute('aria-label', lab.prev);
    if (nextBtn) nextBtn.setAttribute('aria-label', lab.next);
  }
  syncControlLabels();
  window.__daylightSyncLabels = syncControlLabels;

  function readState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function writeState() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        playing: wantPlay,
        index: index,
        time: (audio.currentTime > 0 ? audio.currentTime : lastTime) || 0
      }));
    } catch (e) {}
  }

  function setUi(playing) {
    root.classList.toggle('is-playing', playing);
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    var lab = labels();
    btn.setAttribute('aria-label', playing ? lab.pause : lab.play);
    syncControlLabels();
    if (playing || titlePinned) {
      titleEl.hidden = false;
      titleEl.textContent = 'Aura Q — ' + TRACKS[index].title;
    } else {
      titleEl.hidden = true;
    }
  }

  function srcFor(i) {
    return audioBase() + TRACKS[i].file;
  }

  function loadTrack(i, time) {
    index = ((i % TRACKS.length) + TRACKS.length) % TRACKS.length;
    seeking = true;
    audio.src = srcFor(index);
    var target = time > 0 ? time : 0;
    lastTime = target;
    function applyTime() {
      if (target > 0 && isFinite(audio.duration) && target < audio.duration) {
        try { audio.currentTime = target; } catch (e) {}
      }
      seeking = false;
    }
    if (audio.readyState >= 1) applyTime();
    else audio.addEventListener('loadedmetadata', applyTime, { once: true });
  }

  function playNow() {
    wantPlay = true;
    var p = audio.play();
    if (p && p.then) {
      p.then(function () {
        setUi(true);
        writeState();
      }).catch(function () {
        setUi(false);
      });
    } else {
      setUi(true);
      writeState();
    }
  }

  function pauseNow() {
    wantPlay = false;
    lastTime = audio.currentTime || lastTime;
    audio.pause();
    setUi(false);
    writeState();
  }

  function currentTime() {
    return audio.currentTime > 0 ? audio.currentTime : lastTime;
  }

  function changeTrack(nextIndex, restart) {
    var keepPlaying = wantPlay || !audio.paused;
    loadTrack(nextIndex, 0);
    titlePinned = true;
    if (keepPlaying) playNow();
    else {
      wantPlay = false;
      audio.pause();
      setUi(false);
      writeState();
    }
  }

  function goNext() {
    changeTrack(index + 1);
  }

  function goPrev() {
    if (currentTime() > RESTART_AFTER) changeTrack(index);
    else changeTrack(index - 1);
  }

  btn.addEventListener('click', function () {
    if (!audio.getAttribute('src')) loadTrack(index, 0);
    if (audio.paused) playNow();
    else pauseNow();
  });

  if (prevBtn) prevBtn.addEventListener('click', goPrev);
  if (nextBtn) nextBtn.addEventListener('click', goNext);

  audio.addEventListener('ended', function () {
    loadTrack(index + 1, 0);
    titlePinned = true;
    if (wantPlay) playNow();
  });

  audio.addEventListener('timeupdate', function () {
    if (seeking || audio.paused) return;
    lastTime = audio.currentTime || lastTime;
    if (saveTimer) return;
    saveTimer = window.setTimeout(function () {
      saveTimer = 0;
      writeState();
    }, 1000);
  });

  window.addEventListener('pagehide', writeState);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') writeState();
  });

  var saved = readState();
  if (saved) {
    if (typeof saved.index === 'number' && saved.index >= 0 && saved.index < TRACKS.length) {
      index = saved.index;
    }
    var resumeTime = typeof saved.time === 'number' && saved.time > 0 ? saved.time : 0;
    lastTime = resumeTime;
    if (saved.playing) {
      loadTrack(index, resumeTime);
      wantPlay = true;
      var resume = audio.play();
      if (resume && resume.then) {
        resume.then(function () {
          setUi(true);
          writeState();
        }).catch(function () {
          setUi(false);
        });
      }
    } else {
      setUi(false);
    }
  } else {
    setUi(false);
  }
})();
