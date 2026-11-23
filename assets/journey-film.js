import { filmMediaURL, getFilmMedia, loadFilmMedia } from './film-media.js';
import { buildJourney, JOURNEY_INTRO_MS } from './journey-timeline.js';
import { withMontageAssets } from './montage-data.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export function bindJourneyFilm(button, backgroundAudio, disarmAutoplay, setMusicIcon) {
  const dialog = document.getElementById('journey-film');
  const form = dialog.querySelector('form');
  const password = form.elements.password;
  const submit = form.querySelector('button[type="submit"]');
  const feedback = form.querySelector('[role="alert"]');
  const player = dialog.querySelector('.journey-player');
  const stage = dialog.querySelector('.journey-stage');
  const artwork = dialog.querySelector('.journey-artwork');
  const label = dialog.querySelector('.journey-label');
  const play = dialog.querySelector('.journey-play');
  const sound = dialog.querySelector('.journey-sound');
  const seek = dialog.querySelector('.journey-seek');
  const time = dialog.querySelector('.journey-time');
  const audio = dialog.querySelector('.journey-soundtrack');
  let loadRequest, timeline, currentLabel, video, resumeBackground = false;
  let position = 0, index = -1, revision = 0, frame = 0, lastFrame = 0;
  let playing = false, soundOn = true, mediaReady = true, waitUntil = 0, introGrid, introTitle;

  function syncControls() {
    play.textContent = playing ? 'Ⅱ' : position >= timeline.total ? '↻' : '▶';
    play.setAttribute('aria-label', playing ? 'Tạm dừng phim' : position >= timeline.total ? 'Xem lại từ đầu' : 'Phát phim');
    sound.textContent = soundOn ? '♫' : '♩';
    sound.setAttribute('aria-label', soundOn ? 'Tắt nhạc phim' : 'Bật nhạc phim');
    sound.setAttribute('aria-pressed', String(soundOn));
  }

  function syncProgress() {
    const seconds = Math.min(Number(seek.max), position / 1000);
    seek.value = String(seconds);
    time.textContent = `${clock(position)} / ${clock(timeline.total)}`;
  }

  function syncAudio() {
    if (!playing || !soundOn) {
      audio.pause();
      return;
    }
    const activeFilm = timeline;
    audio.play().catch(error => {
      if (timeline !== activeFilm || !playing || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') {
        setPlaying(false);
        return;
      }
      soundOn = false;
      syncControls();
    });
  }

  function setPlaying(active) {
    playing = active;
    if (video) {
      if (active) void video.play().catch(() => {});
      else video.pause();
    }
    syncAudio();
    syncControls();
  }

  function removeVideo() {
    if (!video) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
    video = null;
  }

  function attachPhoto(url, target, token, onReady = () => {}) {
    function attach() {
      if (token !== revision) return;
      const source = getFilmMedia(url);
      if (source) {
        const image = source.cloneNode();
        image.className = 'journey-photo';
        image.alt = '';
        target.classList.toggle('journey-wide-photo', source.naturalWidth / source.naturalHeight >= .84);
        target.prepend(image);
        if (target.classList.contains('journey-wide-photo')) {
          const backdrop = image.cloneNode();
          backdrop.className = 'journey-photo-backdrop';
          target.prepend(backdrop);
        }
      }
      onReady(Boolean(source));
    }
    if (getFilmMedia(url)) attach();
    else void loadFilmMedia(url, 'image', 'high').then(attach);
  }

  function warmUpcoming() {
    const shots = timeline.shots.slice(index + 1, index + 8);
    for (const shot of shots) if (shot.type === 'image') void loadFilmMedia(shot.url, 'image', 'auto');
  }

  function renderLabel(value) {
    if (value === currentLabel) return;
    currentLabel = value;
    label.hidden = !value;
    if (!value) {
      label.replaceChildren();
      return;
    }
    label.replaceChildren(element('span', 'journey-date', value.date), element('strong', 'journey-title', value.title));
    if (value.description) label.append(element('span', 'journey-description', value.description));
  }

  function showShot(next) {
    removeVideo();
    index = next;
    const shot = timeline.shots[index];
    const token = ++revision;
    mediaReady = true;
    waitUntil = performance.now() + 3500;
    introGrid = introTitle = null;
    stage.dataset.shot = shot.type;
    artwork.replaceChildren();
    artwork.classList.remove('journey-wide-photo');
    renderLabel(shot.label);
    warmUpcoming();

    if (shot.type === 'intro') {
      introGrid = element('div', 'journey-grid');
      introGrid.setAttribute('aria-hidden', 'true');
      introTitle = element('div', 'journey-end-copy');
      introTitle.append(element('span', 'journey-kicker', 'CẢ HÀNH TRÌNH'),
        element('strong', '', 'của chúng mình'));
      artwork.append(introGrid, introTitle);
      for (const photo of shot.grid) {
        const tile = element('div', 'journey-tile');
        introGrid.append(tile);
        attachPhoto(photo.url, tile, token);
      }
    } else if (shot.type === 'outro') {
      if (shot.url) attachPhoto(shot.url, artwork, token);
      artwork.append(element('div', 'journey-end-copy', 'Và mình vẫn đang viết tiếp…'));
    } else if (shot.type === 'image') {
      mediaReady = false;
      attachPhoto(shot.url, artwork, token, loaded => {
        mediaReady = true;
        if (!loaded) artwork.append(element('span', 'journey-media-status', 'Chưa tải được ảnh.'));
      });
    } else if (shot.type === 'video') {
      mediaReady = false;
      const clip = video = element('video', 'journey-clip');
      clip.muted = clip.defaultMuted = true;
      clip.playsInline = true;
      clip.preload = 'auto';
      clip.addEventListener('loadeddata', () => { if (token === revision) mediaReady = true; });
      clip.addEventListener('error', () => {
        if (token !== revision) return;
        mediaReady = true;
        artwork.append(element('span', 'journey-media-status', 'Chưa tải được đoạn video.'));
      });
      artwork.append(clip);
      clip.src = shot.url;
      if (playing) void clip.play().catch(() => {});
    }
  }

  function renderPosition() {
    const next = timeline.offsets.findLastIndex(start => start <= position);
    if (next !== index) showShot(next);
    if (introGrid) {
      const elapsed = position / JOURNEY_INTRO_MS;
      introGrid.classList.toggle('journey-grid-color', elapsed >= .69);
      introTitle.hidden = elapsed < .72;
      Array.from(introGrid.children).forEach((tile, i) => tile.classList.toggle('journey-tile-visible', elapsed >= .02 + i * .068));
    }
    syncProgress();
  }

  function seekTo(target) {
    position = Math.max(0, Math.min(target, timeline.total));
    renderPosition();
    const offset = (position - timeline.offsets[index]) / 1000;
    if (video) {
      const clip = video;
      const cue = () => { if (clip === video && Number.isFinite(clip.duration)) clip.currentTime = Math.min(offset, clip.duration); };
      if (clip.readyState) cue();
      else clip.addEventListener('loadedmetadata', cue, { once: true });
    }
    if (Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = position / 1000 % audio.duration;
  }

  function tick(now) {
    if (!dialog.open || !timeline) return;
    if (playing && (mediaReady || now >= waitUntil)) {
      position = Math.min(timeline.total, position + Math.min(100, Math.max(0, now - lastFrame)));
      renderPosition();
      if (position >= timeline.total) setPlaying(false);
    }
    lastFrame = now;
    frame = requestAnimationFrame(tick);
  }

  function start(data) {
    timeline = buildJourney(data, filmMediaURL);
    disarmAutoplay();
    resumeBackground = !backgroundAudio.paused;
    backgroundAudio.pause();
    setMusicIcon(false);
    audio.currentTime = 0;
    position = 0;
    index = -1;
    soundOn = true;
    seek.max = String(timeline.total / 1000);
    form.hidden = true;
    player.hidden = false;
    renderPosition();
    lastFrame = performance.now();
    setPlaying(!document.hidden);
    frame = requestAnimationFrame(tick);
    play.focus();
  }

  button.addEventListener('click', () => {
    disarmAutoplay();
    feedback.textContent = '';
    dialog.showModal();
    password.focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (loadRequest) return;
    const request = loadRequest = new AbortController();
    submit.disabled = true;
    feedback.textContent = '';
    try {
      const response = await fetch('/api/journey', {
        method: 'POST', cache: 'no-store', signal: request.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password.value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Chưa mở được phim.');
      const currentStory = await withMontageAssets(data);
      if (dialog.open && !request.signal.aborted) {
        password.value = '';
        start(currentStory);
      }
    } catch (error) {
      if (!request.signal.aborted) feedback.textContent = error.message || 'Chưa mở được phim.';
    } finally {
      if (loadRequest === request) {
        loadRequest = null;
        submit.disabled = false;
        if (!form.hidden) password.focus();
      }
    }
  });
  play.addEventListener('click', () => {
    if (position >= timeline.total) seekTo(0);
    lastFrame = performance.now();
    setPlaying(!playing);
  });
  sound.addEventListener('click', () => {
    soundOn = !soundOn;
    syncAudio();
    syncControls();
  });
  seek.addEventListener('input', () => seekTo(Number(seek.value) * 1000));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && timeline) setPlaying(false);
  });
  dialog.querySelector('.journey-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    loadRequest?.abort();
    loadRequest = null;
    submit.disabled = false;
    password.value = '';
    cancelAnimationFrame(frame);
    ++revision;
    removeVideo();
    artwork.replaceChildren();
    renderLabel(undefined);
    audio.pause();
    if (resumeBackground) {
      void backgroundAudio.play().then(() => setMusicIcon(true), () => setMusicIcon(false));
    }
    resumeBackground = false;
    timeline = null;
    playing = false;
    form.hidden = false;
    player.hidden = true;
    button.focus();
  });
}
