import type { ArMode, ArProblem } from '../core/ar-support.ts';

/** All interface text. Add id.ts with the same shape for Indonesian. Model text is in models.json. */
export const text = {
  siteName: 'True Scale',
  gallery: {
    title: '3D models at their real size, in your room',
    intro: 'Pick a model, turn it around, then place it on your floor with your phone. No app to install.',
    scaleNote: 'The bars share one scale, so you can compare sizes. Each tick is 1 m.',
    calibrationTitle: 'Check the scale yourself',
    calibrationIntro: 'Place a cube of known size and hold a tape measure against it.',
  },
  model: {
    back: 'All models',
    width: 'Width',
    height: 'Height',
    depth: 'Depth',
    madeWith: (tool: string) => `Made with ${tool}`,
    scaleTitle: 'Size in AR',
    trueSize: '1:1 (true size)',
    customLabel: 'Custom, in %',
    customInvalid: 'Enter a number from 0.1 to 1000.',
    footprint: (area: string) => `Needs ${area} of clear floor at this size.`,
    pinchHint: 'AR opens at this size. Pinching in AR changes it, so avoid pinching if you want to measure.',
    heightLabel: 'Height above floor',
    heightValue: (metres: number) => `${metres.toFixed(2)} m`,
    heightHint: {
      webxr: 'To look underneath, raise the model with the height slider in AR.',
      'quick-look': 'To look underneath, drag up with two fingers in AR to lift the model.',
    },
    viewInSpace: 'View in your space',
    openingAr: 'Opening AR…',
    arFailed: 'AR could not start. Reload the page and try again.',
    loadFailed: 'The model could not be loaded. Check your connection and reload the page.',
    qrTitle: 'Open this page on your phone',
    qrBody: 'AR needs a phone or tablet camera. Scan the code to continue there at the same size.',
    qrAlt: 'QR code with the address of this page',
  },
  problems: {
    desktop: '',
    'in-app-browser':
      'This app’s built-in browser may block AR. Open its menu and choose “Open in Safari” or “Open in Chrome”.',
    'ios-unsupported':
      'This browser cannot open AR. Open this page in Safari, on an iPhone or iPad with a recent iOS version.',
    'android-unsupported':
      'AR is not available here. It needs Chrome and a phone that supports Google Play Services for AR. You can still rotate the model in 3D.',
    'android-scale': 'This phone can only show the model at true size. Choose 1:1 to open AR.',
  } satisfies Record<ArProblem, string>,
  details: {
    title: 'Test details',
    viewer: 'Expected AR viewer',
    forced: 'forced by the ?ar= test link',
    none: 'none',
    iphoneFile: 'iPhone file',
    readyMade: 'ready-made USDZ',
    generated: 'generated in the page',
    status: 'AR status',
    statusIdle: 'not started',
    browser: 'Browser',
    viewers: {
      webxr: 'WebXR (inside the browser)',
      'scene-viewer': 'Scene Viewer (Google app)',
      'quick-look': 'AR Quick Look (iOS)',
    } satisfies Record<ArMode, string>,
  },
};
