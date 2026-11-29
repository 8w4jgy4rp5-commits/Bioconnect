// Music and effects are always on; the device's silent mode is the switch.
// Browsers hold audio until the first touch or key, so that unlocks it.
// Inside the app, the field book and guide open over the game in a frame
// and borrow the game's player (app/app-pages.js), so the tune carries on.
window.BioAudio = window.BIO_HOST_AUDIO || (() => {
  // The app holds the music until its opening has finished (app/app-flow.js).
  let ctx, synth, paused = true, theme = 'title', adMuted = false, held = !!window.BIO_MUSIC_WAIT;
  let timer = 0, beat = 0, nextTime = 0, lastEffect = -1;
  const discovered = new Set();
  let playingKinds = [], pinch = false, playingPinch = false;
  // Fetch our local asset early, then decode once the browser has an audio context.
  // Failure leaves the usual merge sounds intact; never substitute synthetic claps.
  // Resolved next to this script, so the field book (animals/) finds them too.
  const base = document.currentScript ? document.currentScript.src : location.href;
  const load = url => fetch(new URL(url, base))
    .then(response => response.ok ? response.arrayBuffer() : null).catch(() => null);
  const applauseData = load('audio/applause-02.mp3'), cheerData = load('audio/cheer-crowd01-6.mp3');
  // Missing until the owner's recording is added; a 404 just means no voice.
  const announcerData = load('audio/announcer-bioconnect.mp3');

  // Safari: "ambient" obeys the ring/silent switch and mixes with other audio.
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (_) {}

  function context() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !window.BioSound) return null;
      if (!ctx) {
        ctx = new AC(); synth = window.BioSound.create(ctx);
        // iOS leaves the context "interrupted" after another app took over and
        // may refuse to resume without a touch, so listen for one again.
        ctx.onstatechange = () => { sync(); if (ctx.state !== 'running' && !document.hidden) arm(); };
        applauseData.then(data => data && ctx.decodeAudioData(data))
          .then(buffer => { if (buffer) synth.setApplause(buffer); }).catch(() => {});
        cheerData.then(data => data && ctx.decodeAudioData(data))
          .then(buffer => { if (buffer) synth.setCheer(buffer); }).catch(() => {});
        announcerData.then(data => data && ctx.decodeAudioData(data))
          .then(buffer => { if (buffer) synth.setAnnouncer(buffer); }).catch(() => {});
      }
      if (ctx.state !== 'running' && !document.hidden) ctx.resume().then(sync).catch(() => {});
      return ctx;
    } catch (_) { return null; }
  }

  function schedule() {
    if (!ctx || ctx.state !== 'running') return;
    // A stalled tab skips silence rather than bursting through missed notes.
    if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + .035;
    while (nextTime < ctx.currentTime + .16) {
      // Join on the next bar without restarting the tune or its tempo.
      // The pinch tempo also switches on a bar, in either direction.
      if (theme === 'game' && beat % 4 === 0) { playingKinds = [...discovered]; playingPinch = pinch; }
      synth.musicBeat(beat, nextTime, theme, playingKinds, playingPinch);
      beat = (beat + 1) % window.BioSound.BEATS;
      nextTime += window.BioSound.beatLength(theme, playingPinch);
    }
  }

  // The title plays a music-box arrangement of Tiptoe Hollow, the
  // countdown is quiet ('rest'), and the game plays the full band.
  // Otherwise only a hidden tab silences it.
  function sync() {
    const active = !adMuted && !held && !document.hidden && ctx && ctx.state === 'running' && theme !== 'rest';
    if (active && !timer) {
      nextTime = ctx.currentTime + .04;
      schedule(); timer = setInterval(schedule, 50);
    } else if (!active && timer) {
      clearInterval(timer); timer = 0;
      synth.cancel('music');
    }
  }

  const unlockEvents = ['pointerdown', 'touchend', 'keydown', 'click'];
  function unlock() {
    if (context() && ctx.state === 'running') {
      unlockEvents.forEach(type => document.removeEventListener(type, unlock, true));
    }
  }
  function arm() { unlockEvents.forEach(type => document.addEventListener(type, unlock, true)); }
  arm();
  // Some browsers allow sound on open without a touch; try right away.
  document.addEventListener('DOMContentLoaded', () => { if (context()) sync(); });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (synth) synth.cancel();
      sync();
      if (ctx) ctx.suspend().catch(() => {});
    } else if (ctx) {
      // If iOS will not resume on its own, the next touch brings the music back.
      arm();
      ctx.resume().then(sync).catch(() => {});
    }
  });

  return {
    ad(on) {
      adMuted = on;
      if (on && synth) synth.cancel();
      sync();
    },
    discover(kinds) {
      const known = new Set((window.BioSound && window.BioSound.instruments || []).map(i => i.kind));
      for (const kind of Array.isArray(kinds) ? kinds : [kinds]) {
        if (known.has(kind)) discovered.add(kind);
      }
    },
    band() { return { discovered: [...discovered], playing: playingKinds.slice(), theme, adMuted, pinch: playingPinch }; },
    // A crowded board asks for the urgent arrangement; it lands on the next bar.
    pinch(on) { pinch = !!on; },
    theme(name) {
      if (theme === name) return;
      theme = name;
      if (synth) synth.cancel('music');
      clearInterval(timer); timer = 0; beat = 0;
      sync();
    },
    // The pause screen silences the music too; button coins still play.
    hold(on) {
      held = on;
      sync();
    },
    pause(on) {
      if (paused === on) return;
      paused = on;
      if (on && synth) synth.cancel('effects');
    },
    reset() {
      discovered.clear(); playingKinds = []; pinch = playingPinch = false;
      if (synth) { synth.cancel(); synth.setEnsemble([], ctx.currentTime); }
      clearInterval(timer); timer = 0; beat = 0; lastEffect = -1;
      sync();
    },
    // Button feedback plays even while the meadow is paused.
    coin() {
      if (adMuted || document.hidden || !context()) return;
      synth.coin();
    },
    // Crystals added: plays even while the meadow is paused (the shop pauses it).
    chime() {
      if (adMuted || document.hidden || !context()) return;
      synth.chime();
    },
    effect(kind, count = 1) {
      if (adMuted || document.hidden || !ctx || ctx.state !== 'running') return;
      if (paused && kind !== 'ready' && kind !== 'go' && kind !== 'gameover' && kind !== 'revivepop') return;
      // Replace the preceding move's queued pops on a rapid new placement.
      if (kind === 'place') { synth.cancel('effects', true); lastEffect = ctx.currentTime; }
      if (kind === 'eat' && ctx.currentTime - lastEffect < .45) return;
      if (kind === 'merge' || kind === 'finish') lastEffect = ctx.currentTime + Math.min(11, count) * .145;
      synth.effect(kind, count);
    }
  };
})();
