/**
 * Photos and videos of an AR session in Chrome on Android. The iPhone's AR viewer has its
 * own shutter; WebXR has none, and a web page may not record the screen on Android.
 *
 * Instead, Chrome can hand the page each camera picture (`camera-access`). When a capture
 * is wanted, the camera picture and the model are drawn a second time, onto the page's own
 * canvas. Extends model-viewer 4.4.0: check it again when upgrading.
 */
import {
  Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector4,
  type ArrayCamera, type ExternalTexture, type WebGLRenderer,
} from 'three';

/** The parts of model-viewer's ARRenderer used here. */
export interface CaptureRendererParts {
  threeRenderer: WebGLRenderer;
  presentedScene: (Scene & { getCamera(): ArrayCamera }) | null;
  overlay: Element | null;
  resolveARSession(): Promise<XRSession>;
  onWebXRFrame(time: number, frame: XRFrame): void;
}

export interface ArCapture {
  takePhoto(): Promise<Blob>;
  startVideo(): void;
  /** Resolves to null when the recording was too short to hold a picture. */
  stopVideo(): Promise<Blob | null>;
}

export interface CaptureEvents {
  /** The camera picture is, or is no longer, available. */
  onAvailable(available: boolean): void;
  /** The browser refused to open AR. */
  onRefused(error: unknown): void;
}

const FRAMES_PER_SECOND = 30;
/** Enough for sharing, and light enough to encode while AR is running. */
const VIDEO_SHORT_SIDE = 720;

/** Video encoders need even sizes. */
export function videoSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, VIDEO_SHORT_SIDE / Math.min(width, height));
  const even = (value: number) => Math.round((value * scale) / 2) * 2;
  return { width: even(width), height: even(height) };
}

interface Recorder {
  /** False while the encoder is busy: frames are then skipped, so AR stays smooth. */
  readonly ready: boolean;
  /** Time of the newest frame, in seconds. */
  readonly last: number;
  addFrame(canvas: HTMLCanvasElement, seconds: number): void;
  finish(): Promise<Blob | null>;
}

/** The slow part, done as soon as AR shows a picture, so a video starts when the button is held. */
async function prepareVideo(sourceWidth: number, sourceHeight: number) {
  const library = await import('mediabunny');
  const { getFirstEncodableVideoCodec, QUALITY_HIGH } = library;
  const { width, height } = videoSize(sourceWidth, sourceHeight);
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width, height, quality: QUALITY_HIGH });
  if (!codec) throw new Error('This browser cannot encode video');
  return { library, codec, width, height };
}

async function createRecorder(prepared: ReturnType<typeof prepareVideo>): Promise<Recorder> {
  const { library, codec, width, height } = await prepared;
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH } = library;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { alpha: false })!;
  const source = new CanvasSource(canvas, { codec, quality: QUALITY_HIGH });
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  output.addVideoTrack(source, { frameRate: FRAMES_PER_SECOND });
  await output.start();

  let start: number | null = null;
  let last = -Infinity;
  let pending: Promise<void> | null = null;
  let failure: unknown = null;
  return {
    addFrame(picture, seconds) {
      start ??= seconds;
      last = seconds;
      context.drawImage(picture, 0, 0, width, height);
      pending = source.add(seconds - start, 1 / FRAMES_PER_SECOND)
        .catch((error: unknown) => { failure = error; })
        .finally(() => { pending = null; });
    },
    get ready() {
      return pending === null && failure === null;
    },
    get last() {
      return last;
    },
    async finish() {
      await pending;
      if (failure !== null || start === null) {
        await output.cancel();
        if (failure !== null) throw failure;
        return null;
      }
      await output.finalize();
      return new Blob([output.target.buffer!], { type: 'video/mp4' });
    },
  };
}

/** Fills the picture with the camera image, colours untouched. */
function createBackdrop() {
  const material = new ShaderMaterial({
    uniforms: { picture: { value: null as ExternalTexture | null } },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D picture; varying vec2 at; void main() { gl_FragColor = vec4(texture2D(picture, at).rgb, 1.0); }',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);
  return { scene, camera: new OrthographicCamera(), picture: material.uniforms.picture! };
}

export function addCapture(renderer: CaptureRendererParts, events: CaptureEvents): ArCapture {
  const { threeRenderer } = renderer;
  const backdrop = createBackdrop();
  let available = false;
  let photo: { resolve(blob: Promise<Blob>): void; reject(error: unknown): void } | null = null;
  let prepared: ReturnType<typeof prepareVideo> | null = null;
  let recording: Promise<Recorder> | null = null;
  let recorder: Recorder | null = null;

  // three.js asks for the camera picture on every frame. A failure there would stop AR itself.
  if (typeof XRWebGLBinding !== 'undefined' && 'getCameraImage' in XRWebGLBinding.prototype) {
    const binding = XRWebGLBinding.prototype as unknown as { getCameraImage(camera: unknown): WebGLTexture | null };
    const original = binding.getCameraImage;
    binding.getCameraImage = function (camera) {
      try {
        return original.call(this, camera);
      } catch {
        return null;
      }
    };
  }

  const requestSession = (...extra: string[]) => navigator.xr!.requestSession('immersive-ar', {
    requiredFeatures: [],
    optionalFeatures: ['hit-test', 'dom-overlay', 'light-estimation', ...extra],
    ...(renderer.overlay ? { domOverlay: { root: renderer.overlay } } : {}),
  });

  // As in model-viewer, plus camera access. If that is refused, AR still opens, without the shutter.
  renderer.resolveARSession = async () => {
    const session = await requestSession('camera-access')
      .catch((error: unknown) => {
        console.warn('AR with camera access was refused, trying without', error);
        return requestSession();
      })
      .catch((error: unknown) => {
        events.onRefused(error);
        throw error;
      });
    const { xr } = threeRenderer;
    xr.setReferenceSpaceType('local');
    await xr.setSession(session);
    xr.cameraAutoUpdate = false;
    session.addEventListener('end', () => {
      setAvailable(false);
      photo?.reject(new Error('AR was closed'));
      photo = null;
    });
    return session;
  };

  function setAvailable(next: boolean): void {
    if (next === available) return;
    available = next;
    if (next) {
      const { width, height } = threeRenderer.domElement;
      prepared = prepareVideo(width, height);
      prepared.catch(() => {}); // reported when a video is wanted; photos still work
    }
    events.onAvailable(next);
  }

  function findCameraPicture(frame: XRFrame): ExternalTexture | null {
    const { xr } = threeRenderer;
    const space = xr.getReferenceSpace();
    const view = space && (frame.getViewerPose(space)?.views[0] as (XRView & { camera?: unknown }) | undefined);
    if (!view?.camera) return null;
    const texture = (xr as unknown as { getCameraTexture(camera: unknown): ExternalTexture | undefined }).getCameraTexture(view.camera);
    return texture?.sourceTexture ? texture : null;
  }

  /** Draws the camera picture and the model onto the page's canvas, which AR itself does not use. */
  function compose(picture: ExternalTexture): HTMLCanvasElement {
    const { state, xr, domElement: canvas } = threeRenderer;
    const gl = threeRenderer.getContext();
    const scene = renderer.presentedScene!;
    const camera = scene.getCamera();
    const { viewport } = camera.cameras[0]!;
    const before = {
      target: threeRenderer.getRenderTarget(),
      autoClear: threeRenderer.autoClear,
      xrEnabled: xr.enabled,
      viewport: threeRenderer.getViewport(new Vector4()),
      cameraViewport: viewport!.clone(),
    };
    try {
      state.bindTexture(gl.TEXTURE_2D, picture.sourceTexture as WebGLTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      xr.enabled = false; // otherwise three.js swaps in the headset camera for the backdrop
      threeRenderer.setRenderTarget(null);
      threeRenderer.setViewport(0, 0, canvas.width, canvas.height);
      viewport!.set(0, 0, canvas.width, canvas.height);
      threeRenderer.autoClear = true;
      backdrop.picture.value = picture;
      threeRenderer.render(backdrop.scene, backdrop.camera);
      threeRenderer.autoClear = false;
      threeRenderer.render(scene, camera);
    } finally {
      viewport!.copy(before.cameraViewport);
      threeRenderer.autoClear = before.autoClear;
      threeRenderer.setViewport(before.viewport);
      threeRenderer.setRenderTarget(before.target);
      xr.enabled = before.xrEnabled;
    }
    return canvas;
  }

  /** The picture must be copied now: the canvas changes with the next frame. */
  function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
    const copy = new OffscreenCanvas(canvas.width, canvas.height);
    copy.getContext('2d', { alpha: false })!.drawImage(canvas, 0, 0);
    return copy.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  }

  const onWebXRFrame = renderer.onWebXRFrame.bind(renderer);
  renderer.onWebXRFrame = (time, frame) => {
    onWebXRFrame(time, frame);
    if (!renderer.presentedScene) return;
    try {
      const picture = findCameraPicture(frame);
      if (!picture) return;
      setAvailable(true);
      const seconds = time / 1000;
      // Half a frame of slack, so a 60 Hz phone lands on every second frame.
      const videoFrame = recorder?.ready && seconds - recorder.last > 0.5 / FRAMES_PER_SECOND;
      if (!photo && !videoFrame) return;
      const canvas = compose(picture);
      if (videoFrame) recorder!.addFrame(canvas, seconds);
      photo?.resolve(toJpeg(canvas));
      photo = null;
    } catch (error) {
      console.error(error); // AR itself carries on
      photo?.reject(error);
      photo = null;
    }
  };

  return {
    takePhoto: () => new Promise<Blob>((resolve, reject) => { photo = { resolve, reject }; }),
    startVideo() {
      if (!prepared) return;
      const starting = createRecorder(prepared);
      recording = starting;
      starting.then((created) => {
        if (recording === starting) recorder = created;
      }, () => {}); // reported by stopVideo
    },
    async stopVideo() {
      const stopping = recording;
      recording = recorder = null;
      return stopping ? (await stopping).finish() : null;
    },
  };
}
