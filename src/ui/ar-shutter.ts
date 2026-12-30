/** The shutter button shown in WebXR, and the list of captures shown after AR closes. */
import { text } from '../text/en.ts';
import type { ArCapture } from './ar-capture.ts';

const t = text.capture;
/** Holding longer than this starts a video, as on an iPhone. */
export const HOLD_MS = 350;
/** The video is kept in memory until it is saved. */
export const MAX_VIDEO_MS = 60_000;

export const shutterHtml = `
  <div class="ar-shutter interactive" hidden>
    <p role="status"></p>
    <button type="button" aria-label="${t.shutter}"></button>
  </div>`;

export const capturesHtml = `
  <section class="captures" aria-labelledby="captures-title" hidden>
    <h2 id="captures-title">${t.title}</h2>
    <p class="hint">${t.keep}</p>
    <ul role="list"></ul>
  </section>`;

export interface ShutterActions {
  photo(): void;
  startVideo(): void;
  stopVideo(): void;
}

/** Tap for a photo, hold for a video. Returns a function that ends a running video. */
export function addShutterGestures(button: HTMLElement, actions: ShutterActions): () => void {
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let limitTimer: ReturnType<typeof setTimeout> | undefined;
  let pressed = false;
  let filming = false;
  /** Whether this press already became a video, even if the time limit has ended it. */
  let held = false;

  function endVideo(): void {
    clearTimeout(limitTimer);
    if (!filming) return;
    filming = false;
    actions.stopVideo();
  }
  button.addEventListener('pointerdown', (event) => {
    if (pressed) return; // a second finger
    pressed = true;
    held = false;
    button.setPointerCapture?.(event.pointerId);
    holdTimer = setTimeout(() => {
      filming = held = true;
      actions.startVideo();
      limitTimer = setTimeout(endVideo, MAX_VIDEO_MS);
    }, HOLD_MS);
  });
  const release = (takePhoto: boolean) => () => {
    if (!pressed) return;
    pressed = false;
    clearTimeout(holdTimer);
    endVideo();
    if (takePhoto && !held) actions.photo();
  };
  button.addEventListener('pointerup', release(true));
  button.addEventListener('pointercancel', release(false));
  button.addEventListener('contextmenu', (event) => event.preventDefault());
  // Keyboards and screen readers send a click without a press.
  button.addEventListener('click', (event) => {
    if ((event as MouseEvent).detail === 0) actions.photo();
  });
  return endVideo;
}

export interface Shutter {
  connect(capture: ArCapture): void;
  setAvailable(available: boolean): void;
  /** Call when AR closes. */
  finish(): void;
}

export function createShutter(app: HTMLElement): Shutter {
  const root = app.querySelector<HTMLElement>('.ar-shutter')!;
  const button = root.querySelector('button')!;
  const status = root.querySelector('p')!;
  const captures = app.querySelector<HTMLElement>('.captures')!;
  const list = captures.querySelector('ul')!;
  const unsaved = new Set<string>();
  let capture: ArCapture | null = null;
  let clock: ReturnType<typeof setInterval> | undefined;
  let isNew = false;
  let closed = true;

  function reveal(): void {
    if (!closed || !isNew) return;
    isNew = false;
    captures.hidden = false;
    captures.scrollIntoView({ block: 'nearest' });
  }

  function add(blob: Blob, kind: 'photo' | 'video'): void {
    const number = list.children.length + 1;
    const extension = kind === 'photo' ? 'jpg' : 'mp4';
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    const file = new File([blob], `true-scale-${stamp}-${number}.${extension}`, { type: blob.type });
    const url = URL.createObjectURL(file);
    const name = t.names[kind](number);
    unsaved.add(url);

    const preview = kind === 'photo'
      ? Object.assign(new Image(), { src: url, alt: name })
      : Object.assign(document.createElement('video'), { src: url, controls: true, playsInline: true, ariaLabel: name });
    const save = Object.assign(document.createElement('a'), { className: 'button', href: url, download: file.name, textContent: t.save });
    save.setAttribute('aria-label', `${t.save} ${name}`);
    save.addEventListener('click', () => unsaved.delete(url));
    const item = document.createElement('li');
    item.append(preview, save);
    if (navigator.canShare?.({ files: [file] })) {
      const share = Object.assign(document.createElement('button'), { type: 'button', className: 'button', textContent: t.share });
      share.setAttribute('aria-label', `${t.share} ${name}`);
      share.addEventListener('click', () => {
        navigator.share({ files: [file] }).then(() => unsaved.delete(url), () => {}); // closing the share menu is fine
      });
      item.append(share);
    }
    list.append(item);
    isNew = true;
    status.textContent = t.taken[kind];
    reveal();
  }

  function fail(error: unknown): void {
    console.error(error);
    status.textContent = t.failed;
  }

  const endVideo = addShutterGestures(button, {
    photo() {
      capture?.takePhoto().then((blob) => add(blob, 'photo')).catch(fail);
    },
    startVideo() {
      capture?.startVideo();
      button.classList.add('filming');
      const start = Date.now();
      const tick = () => { status.textContent = t.filming(Math.floor((Date.now() - start) / 1000)); };
      tick();
      clock = setInterval(tick, 1000);
    },
    stopVideo() {
      clearInterval(clock);
      button.classList.remove('filming');
      status.textContent = t.finishing;
      capture?.stopVideo().then((video) => {
        if (video) {
          add(video.blob, 'video');
          const { frames, skipped, seconds } = video;
          app.querySelector('[data-detail="video"]')!.textContent =
            text.details.videoStats(seconds > 0 ? (frames - 1) / seconds : 0, frames, skipped);
        } else status.textContent = t.tooShort;
      }).catch(fail);
    },
  });

  addEventListener('beforeunload', (event) => {
    if (unsaved.size > 0) event.preventDefault();
  });

  return {
    connect(next) {
      capture = next;
    },
    setAvailable(available) {
      root.hidden = !available;
      if (!available) return;
      closed = false;
      status.textContent = t.hint;
    },
    finish() {
      closed = true;
      endVideo();
      reveal();
    },
  };
}
