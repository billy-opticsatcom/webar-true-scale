import { describe, expect, it } from 'vitest';
import {
  applyTestOverride, chooseArSettings, detectPlatform, dropSilentFallback, expectedMode, explainMissingAr,
} from '../src/core/ar-support.ts';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  iphoneInstagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 390.0',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  androidWebview: 'Mozilla/5.0 (Linux; Android 14; RMX3392; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
};
const device = (userAgent: string, maxTouchPoints = 5) => ({ userAgent, maxTouchPoints });

describe('chooseArSettings', () => {
  it('offers every viewer and the USDZ for a gallery model at 100%', () => {
    expect(chooseArSettings({ source: 'gallery', factor: 1, iosSrc: 'a.usdz' })).toEqual({
      modes: ['webxr', 'scene-viewer', 'quick-look'], iosSrc: 'a.usdz',
    });
  });
  it('drops Scene Viewer and the USDZ at any other scale', () => {
    expect(chooseArSettings({ source: 'gallery', factor: 0.1, iosSrc: 'a.usdz' })).toEqual({
      modes: ['webxr', 'quick-look'], iosSrc: undefined,
    });
  });
  it('never offers Scene Viewer for a local file', () => {
    expect(chooseArSettings({ source: 'local-file', factor: 1 }).modes).not.toContain('scene-viewer');
  });
});

describe('applyTestOverride', () => {
  const all = chooseArSettings({ source: 'gallery', factor: 1 }).modes;
  it('forces one viewer', () => {
    expect(applyTestOverride(all, '?ar=scene-viewer', 'android', true)).toEqual(['scene-viewer']);
    expect(applyTestOverride(all, '?ar=webxr', 'android', true)).toEqual(['webxr']);
  });
  it('ignores unknown values', () => expect(applyTestOverride(all, '?ar=nonsense', 'android', true)).toEqual(all));
  it('ignores a viewer the device does not have, so AR still opens', () => {
    expect(applyTestOverride(all, '?ar=webxr', 'ios', false)).toEqual(all);
    expect(applyTestOverride(all, '?ar=scene-viewer', 'ios', false)).toEqual(all);
    expect(applyTestOverride(all, '?ar=webxr', 'android', false)).toEqual(all);
  });
  it('cannot enable a viewer that the rules exclude', () => {
    expect(applyTestOverride(['webxr', 'quick-look'], '?ar=scene-viewer', 'android', true)).toEqual(['webxr', 'quick-look']);
  });
});

describe('dropSilentFallback', () => {
  const all = chooseArSettings({ source: 'gallery', factor: 1 }).modes;
  it('never swaps WebXR for Scene Viewer, which lacks our controls', () => {
    expect(dropSilentFallback(all, true)).toEqual(['webxr', 'quick-look']);
  });
  it('keeps Scene Viewer for phones without WebXR, and for its test link', () => {
    expect(dropSilentFallback(all, false)).toEqual(all);
    expect(dropSilentFallback(['scene-viewer'], true)).toEqual(['scene-viewer']);
  });
});

describe('device detection', () => {
  it('tells an iPad from a Mac by its touch screen', () => {
    expect(detectPlatform(device(UA.mac, 5))).toBe('ios');
    expect(detectPlatform(device(UA.mac, 0))).toBe('desktop');
  });
  it('explains why AR is missing', () => {
    const all = chooseArSettings({ source: 'gallery', factor: 1 }).modes;
    expect(explainMissingAr(device(UA.windows, 0), all, 'gallery')).toBe('desktop');
    expect(explainMissingAr(device(UA.iphone), all, 'gallery')).toBe('ios-unsupported');
    expect(explainMissingAr(device(UA.iphoneInstagram), all, 'gallery')).toBe('in-app-browser');
    expect(explainMissingAr(device(UA.android), all, 'gallery')).toBe('android-unsupported');
    expect(explainMissingAr(device(UA.androidWebview), all, 'gallery')).toBe('in-app-browser');
    const scaled = chooseArSettings({ source: 'gallery', factor: 0.1 }).modes;
    expect(explainMissingAr(device(UA.android), scaled, 'gallery')).toBe('android-scale');
    expect(explainMissingAr(device(UA.android), scaled, 'local-file')).toBe('android-local-file');
  });
  it('predicts the viewer that opens', () => {
    const all = chooseArSettings({ source: 'gallery', factor: 1 }).modes;
    expect(expectedMode(all, 'android', true)).toBe('webxr');
    expect(expectedMode(all, 'android', false)).toBe('scene-viewer');
    expect(expectedMode(all, 'ios', false)).toBe('quick-look');
    expect(expectedMode(all, 'desktop', false)).toBeNull();
  });
});
