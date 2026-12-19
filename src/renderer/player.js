'use strict';

/**
 * Lecteur : ne lit QUE les sources autorisées déclarées par l'utilisateur (sources.json).
 * Gère la langue (VF / VOSTFR / VA), la reprise de lecture et l'historique.
 * Exposé sous window.Player pour être appelé depuis app.js.
 */
(function () {
  let active = null; // { video, hls, flush, removeKeys, removeHash }

  function teardown() {
    if (!active) return;
    try { active.flush(); } catch { /* best effort */ }
    if (active.hls) { active.hls.destroy(); active.hls = null; }
    if (active.removeKeys) active.removeKeys();
    if (active.removeHash) window.removeEventListener('hashchange', active.removeHash);
    active = null;
  }

  function attachKeyboard(video, wrap) {
    const onKey = (e) => {
      if (!document.getElementById('watch-root')) return;
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.key === ' ') { e.preventDefault(); video.paused ? video.play() : video.pause(); }
      else if (e.key === 'ArrowRight') { video.currentTime = Math.min(video.duration || 0, video.currentTime + 10); }
      else if (e.key === 'ArrowLeft') { video.currentTime = Math.max(0, video.currentTime - 10); }
      else if (e.key.toLowerCase() === 'f') { document.fullscreenElement ? document.exitFullscreen() : wrap.requestFullscreen?.(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }

  async function renderWatch({ slug, seasonId, episode, lang }, h) {
    teardown();
    h.markNav('');
    const { el, call, setView, navigate, notice, fail, formatTime, badge } = h;

    if (!slug || !seasonId || !Number.isInteger(episode)) {
      setView(el('p', { class: 'empty', text: 'Épisode introuvable.' }));
      return;
    }

    setView(el('p', { class: 'muted', text: 'Chargement…' }));
    let detail, episodes, sources, current;
    try {
      [detail, episodes] = await Promise.all([
        call('catalog:detail', slug),
        call('catalog:episodes', slug, seasonId),
      ]);
      current = episodes.episodes.find((e) => e.number === episode);
      if (!current) throw Object.assign(new Error('Épisode absent de cette saison.'), { code: 'not_found' });
      sources = await call('sources:forEpisode', slug, seasonId, episode);
    } catch (err) {
      setView(el('p', { class: 'empty', text: 'Lecture impossible pour cet épisode.' }));
      fail(err);
      return;
    }

    const list = sources;
    const progress = current.progress;
    const epIndex = episodes.episodes.findIndex((e) => e.number === episode);
    const nextEp = episodes.episodes[epIndex + 1];
    const prevEp = episodes.episodes[epIndex - 1];
    const seasonName = episodes.seasonName;

    const back = el('button', { class: 'btn', text: '← Retour à la fiche', onclick: () => navigate(`#/item/${slug}`) });
    const langButtons = el('div', { class: 'btn-row' });
    const video = el('video', { controls: true, preload: 'metadata', playsinline: true });
    const player = el('div', { class: 'player-box' }, video);
    const note = el('p', { class: 'player-note' });
    const nav = el('div', { class: 'btn-row' },
      prevEp && el('button', { class: 'btn', text: '‹ Épisode précédent', onclick: () => navigate(`#/watch/${slug}/${seasonId}/${prevEp.number}`) }),
      nextEp && el('button', { class: 'btn', text: 'Épisode suivant ›', onclick: () => navigate(`#/watch/${slug}/${seasonId}/${nextEp.number}`) }),
    );

    const wrap = el('div', { class: 'player-wrap', id: 'watch-root' },
      el('div', { class: 'player-head' }, back,
        el('div', { class: 'muted', text: `${detail.title} · ${seasonName} · Épisode ${episode}` })),
      player,
      el('div', { class: 'btn-row' }, langButtons),
      note,
      nav,
      el('h2', { text: current.title }),
      current.description && el('p', { class: 'synopsis', text: current.description }),
    );
    setView(wrap);

    if (!list.length) {
      player.replaceChildren(el('div', { class: 'empty', text: 'Aucune source autorisée pour cet épisode.' }));
      note.textContent = 'Ajoutez un flux autorisé dans sources.json (voir Réglages).';
      return;
    }

    const available = list.map((s) => s.lang);
    const chosenLang = [lang, progress?.lang, available[0]].find((l) => available.includes(l));
    const buttons = new Map();
    const drawLangButtons = (selected) => {
      langButtons.replaceChildren(...list.map((s) => {
        const b = el('button', { class: `btn small${s.lang === selected ? ' primary' : ''}`, title: s.label, text: `${s.label}` });
        b.prepend(badge(s.lang));
        b.addEventListener('click', () => switchSource(s));
        buttons.set(s.lang, b);
        return b;
      }));
    };

    const frozen = { time: 0, wasPlaying: false };
    let lastSave = 0;
    const save = () => {
      if (!Number.isFinite(video.duration)) return;
      call('library:progress:save', {
        itemId: slug, seasonId, episode,
        title: `${detail.title} — ${current.title}`,
        poster: detail.poster,
        lang: active?.lang || chosenLang,
        position: video.currentTime,
        duration: video.duration,
      }).catch(() => {});
      lastSave = Date.now();
    };

    const removeKeys = attachKeyboard(video, player);

    const loadSource = (src) => {
      if (active?.hls) { active.hls.destroy(); active.hls = null; }
      if (src.type === 'hls') {
        if (!window.Hls || !window.Hls.isSupported()) {
          fail({ message: 'Le flux HLS n’est pas pris en charge ici.' });
          return;
        }
        const hls = new window.Hls({ enableWorker: false, maxBufferLength: 30 });
        hls.on(window.Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) notice(`Erreur de lecture (${data.type}).`, 'error');
        });
        hls.loadSource(src.url);
        hls.attachMedia(video);
        active.hls = hls;
      } else {
        video.src = src.url;
      }
    };

    const switchSource = (src) => {
      frozen.time = video.currentTime || 0;
      frozen.wasPlaying = !video.paused;
      if (active) active.lang = src.lang;
      drawLangButtons(src.lang);
      loadSource(src);
      video.addEventListener('loadedmetadata', function onMeta() {
        video.removeEventListener('loadedmetadata', onMeta);
        if (frozen.time > 1 && Number.isFinite(video.duration)) video.currentTime = Math.min(frozen.time, video.duration - 2);
        if (frozen.wasPlaying) video.play().catch(() => {});
      });
      notice('');
    };

    const onHash = () => teardown();
    window.addEventListener('hashchange', onHash);
    active = {
      video,
      hls: null,
      lang: chosenLang,
      flush: save,
      removeKeys,
      removeHash: onHash,
    };

    video.addEventListener('timeupdate', () => {
      if (Date.now() - lastSave > 5000) save();
    });
    video.addEventListener('pause', save);
    video.addEventListener('ended', () => { save(); if (nextEp) notice('Épisode terminé. Passez au suivant quand vous voulez.', 'ok'); });
    video.addEventListener('loadedmetadata', () => {
      if (progress && !progress.completed && progress.position > 5 && progress.position < video.duration - 10) {
        video.currentTime = progress.position;
        note.textContent = `Reprise à ${formatTime(progress.position)}.`;
      }
    }, { once: true });

    const first = list.find((s) => s.lang === chosenLang) || list[0];
    drawLangButtons(first.lang);
    active.lang = first.lang;
    loadSource(first);
    note.textContent = note.textContent || `Source : ${first.label} (${first.type === 'hls' ? 'HLS' : 'fichier direct'}).`;
  }

  window.Player = { renderWatch, teardown };
})();
