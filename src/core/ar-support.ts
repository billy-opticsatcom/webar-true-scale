import { isTrueSize } from './scale.ts';

export type ArMode = 'webxr' | 'scene-viewer' | 'quick-look';

export interface ArSettings {
  modes: ArMode[];
  /** Undefined means model-viewer generates the USDZ from what is on screen. */
  iosSrc: string | undefined;
}

export type ModelSource = 'gallery' | 'local-file';

/**
 * Scene Viewer downloads the original file, so it cannot open a visitor's local
 * file and would ignore a custom scale. It is only offered for gallery models at 100%.
 */
export function chooseArSettings(input: {
  source: ModelSource;
  factor: number;
  iosSrc?: string | undefined;
}): ArSettings {
  if (input.source === 'gallery' && isTrueSize(input.factor)) {
    return { modes: ['webxr', 'scene-viewer', 'quick-look'], iosSrc: input.iosSrc };
  }
  return { modes: ['webxr', 'quick-look'], iosSrc: undefined };
}

/**
 * Testing aid: `?ar=scene-viewer` forces one viewer. It can only narrow the allowed modes,
 * and is ignored on a device without that viewer: the QR code passes the address on, so a
 * link for testing Android can end up on an iPhone.
 */
export function applyTestOverride(
  modes: ArMode[],
  search: string,
  platform: Platform,
  webxrSupported: boolean,
): ArMode[] {
  const forced = new URLSearchParams(search).get('ar');
  const match = modes.filter((mode) => mode === forced);
  return expectedMode(match, platform, webxrSupported) ? match : modes;
}

/**
 * If WebXR fails to start, model-viewer opens the next mode without saying so. Scene Viewer
 * has no height slider or shutter button, so it is only for phones without WebXR.
 */
export function dropSilentFallback(modes: ArMode[], webxrSupported: boolean): ArMode[] {
  return webxrSupported && modes.includes('webxr') ? modes.filter((mode) => mode !== 'scene-viewer') : modes;
}

export interface DeviceInfo {
  userAgent: string;
  maxTouchPoints: number;
}

export type Platform = 'ios' | 'android' | 'desktop';

export function detectPlatform({ userAgent, maxTouchPoints }: DeviceInfo): Platform {
  if (/iPad|iPhone|iPod/.test(userAgent)) return 'ios';
  // iPadOS Safari identifies itself as a Mac, but Macs have no touch screen.
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';
  return 'desktop';
}

/** Best effort: apps can change their user agent at any time. */
export function isInAppBrowser(userAgent: string): boolean {
  return /Instagram|FBAN|FBAV|LinkedInApp|WhatsApp|MicroMessenger|BytedanceWebview|musical_ly|TikTok|\bLine\/|Twitter|; wv\)/i.test(
    userAgent,
  );
}

export type ArProblem =
  | 'in-app-browser'
  | 'desktop'
  | 'ios-unsupported'
  | 'android-unsupported'
  | 'android-scale'
  | 'android-local-file';

export function explainMissingAr(device: DeviceInfo, modes: ArMode[], source: ModelSource): ArProblem {
  const platform = detectPlatform(device);
  if (platform === 'desktop') return 'desktop';
  if (isInAppBrowser(device.userAgent)) return 'in-app-browser';
  if (platform === 'ios') return 'ios-unsupported';
  // Without WebXR, Android still has Scene Viewer, but only for gallery models at 100%.
  if (source === 'local-file') return 'android-local-file';
  return modes.includes('scene-viewer') ? 'android-unsupported' : 'android-scale';
}

/** Which viewer model-viewer should pick: the first allowed mode the device supports. */
export function expectedMode(
  modes: ArMode[],
  platform: Platform,
  webxrSupported: boolean,
): ArMode | null {
  return (
    modes.find(
      (mode) =>
        (mode === 'webxr' && webxrSupported) ||
        (mode === 'scene-viewer' && platform === 'android') ||
        (mode === 'quick-look' && platform === 'ios'),
    ) ?? null
  );
}
