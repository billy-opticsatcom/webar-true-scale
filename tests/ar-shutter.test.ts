import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { videoSize } from '../src/ui/ar-capture.ts';
import { addShutterGestures, HOLD_MS, MAX_VIDEO_MS } from '../src/ui/ar-shutter.ts';

describe('shutter button', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function setUp() {
    const button = new EventTarget();
    const log: string[] = [];
    const end = addShutterGestures(button as HTMLElement, {
      photo: () => log.push('photo'),
      startVideo: () => log.push('start'),
      stopVideo: () => log.push('stop'),
    });
    const send = (type: string, detail = 1) => button.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, detail }));
    return { log, end, send };
  }

  it('takes one photo on a tap, although the browser also sends a click', () => {
    const { log, send } = setUp();
    send('pointerdown');
    send('pointerup');
    send('click');
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(log).toEqual(['photo']);
  });
  it('records while held', () => {
    const { log, send } = setUp();
    send('pointerdown');
    vi.advanceTimersByTime(HOLD_MS + 2000);
    send('pointerup');
    vi.advanceTimersByTime(MAX_VIDEO_MS);
    expect(log).toEqual(['start', 'stop']);
  });
  it('stops at the time limit without also taking a photo', () => {
    const { log, send } = setUp();
    send('pointerdown');
    vi.advanceTimersByTime(HOLD_MS + MAX_VIDEO_MS + 1000);
    send('pointerup');
    expect(log).toEqual(['start', 'stop']);
    send('pointerdown');
    send('pointerup');
    expect(log).toEqual(['start', 'stop', 'photo']);
  });
  it('ends the video when AR closes or the touch is interrupted', () => {
    const { log, end, send } = setUp();
    send('pointerdown');
    vi.advanceTimersByTime(HOLD_MS + 500);
    end();
    send('pointercancel');
    send('pointerdown');
    send('pointercancel');
    expect(log).toEqual(['start', 'stop']);
  });
  it('works from a keyboard', () => {
    const { log, send } = setUp();
    send('click', 0);
    expect(log).toEqual(['photo']);
  });
});

describe('video size', () => {
  it('keeps the shape, with sides that divide by 8 and a short side of at most 720', () => {
    expect(videoSize(1080, 2400)).toEqual({ width: 720, height: 1600 });
    expect(videoSize(2400, 1080)).toEqual({ width: 1600, height: 720 });
    expect(videoSize(541, 1201)).toEqual({ width: 544, height: 1200 });
  });
});
