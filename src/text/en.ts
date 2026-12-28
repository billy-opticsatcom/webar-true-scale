import type { ArMode, ArProblem } from '../core/ar-support.ts';

/** All text a visitor can read. Add id.ts with the same shape for Indonesian. */
export const text = {
  pageTitle: '1 m calibration cube in AR',
  title: '1 m calibration cube',
  intro:
    'Place this cube on your floor and check it with a tape measure. Every edge should be 100 cm. Each orange or white mark is 10 cm long.',
  modelAlt: 'A cube with 1 metre edges and a ruler band of 10 centimetre marks around every face',
  loadFailed: 'The model could not be loaded. Check your connection and reload the page.',
  viewInSpace: 'View in your space',
  openingAr: 'Opening AR…',
  arFailed: 'AR could not start. Reload the page and try again.',
  width: 'Width',
  height: 'Height',
  depth: 'Depth',
  qrTitle: 'Open this page on your phone',
  qrBody: 'AR needs a phone or tablet camera. Scan the code with your phone to continue there.',
  qrAlt: 'QR code with the address of this page',
  problems: {
    desktop: '',
    'in-app-browser':
      'This app’s built-in browser may block AR. Open its menu and choose “Open in Safari” or “Open in Chrome”.',
    'ios-unsupported':
      'This browser cannot open AR. Open this page in Safari, on an iPhone or iPad with a recent iOS version.',
    'android-unsupported':
      'AR is not available here. It needs Chrome and a phone that supports Google Play Services for AR. You can still rotate the model in 3D.',
  } satisfies Record<ArProblem, string>,
  detailsTitle: 'Test details',
  detailsViewer: 'Expected AR viewer',
  detailsForced: 'forced by the ?ar= test link',
  detailsUsdz: 'iPhone file',
  usdzFile: 'ready-made USDZ',
  usdzGenerated: 'generated in the page',
  detailsStatus: 'AR status',
  detailsBrowser: 'Browser',
  detailsNone: 'none',
  statusIdle: 'not started',
  viewers: {
    webxr: 'WebXR (inside the browser)',
    'scene-viewer': 'Scene Viewer (Google app)',
    'quick-look': 'AR Quick Look (iOS)',
  } satisfies Record<ArMode, string>,
};
