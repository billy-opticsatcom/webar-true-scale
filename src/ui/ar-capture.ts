/**
 * Photos and videos of an AR session in Chrome on Android. The iPhone's AR viewer has its
 * own shutter; WebXR has none, and a web page may not record the screen on Android.
 *
 * Instead, Chrome can hand the page each camera picture (`camera-access`). When a capture
 * is wanted, the camera picture and the model are drawn a second time, onto the page's own
 * canvas. Extends model-viewer 4.4.0: check it again when upgrading.
 */
import {
  FramebufferTexture, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector4,
  WebGLRenderTarget, type ArrayCamera, type ExternalTexture, type Texture, type WebGLRenderer,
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
  stopVideo(): Promise<Video | null>;
}

export interface Video {
  blob: Blob;
  /** Pictures in the video, pictures skipped to keep up, and seconds between the first and last. */
  frames: number;
  skipped: number;
  seconds: number;
}

export interface CaptureEvents {
  /** The camera picture is, or is no longer, available. */
  onAvailable(available: boolean): void;
}

const FRAMES_PER_SECOND = 30;
/** Enough for sharing, and light enough to encode while AR is running. */
const VIDEO_SHORT_SIDE = 720;

/** Pictures on their way from the graphics chip to the encoder. More would only add delay. */
const MAX_IN_FLIGHT = 4;

/** The converter below packs four pixels at a time, and encoders like sizes that divide by 8. */
export function videoSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, VIDEO_SHORT_SIDE / Math.min(width, height));
  const round = (value: number) => Math.max(8, Math.round((value * scale) / 8) * 8);
  return { width: round(width), height: round(height) };
}

interface Recorder {
  readonly width: number;
  readonly height: number;
  /** Whether a picture is due at this time. Skips it if the phone is behind, so AR stays smooth. */
  wants(seconds: number): boolean;
  /** Takes the picture in the lower left corner of the canvas. Does not wait for the graphics chip. */
  addFrame(seconds: number): void;
  finish(): Promise<Video | null>;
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

async function createRecorder(renderer: WebGLRenderer, prepared: ReturnType<typeof prepareVideo>): Promise<Recorder> {
  const { library, codec, width, height } = await prepared;
  const { BufferTarget, Mp4OutputFormat, Output, QUALITY_HIGH, VideoSample, VideoSampleSource } = library;
  const source = new VideoSampleSource({ codec, quality: QUALITY_HIGH, latencyMode: 'realtime' });
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  output.addVideoTrack(source, { frameRate: FRAMES_PER_SECOND });
  await output.start();
  const converter = createConverter(renderer, width, height);

  let start: number | null = null;
  let last = -Infinity;
  let inFlight = 0;
  let frames = 0;
  let skipped = 0;
  let queue = Promise.resolve();
  let failure: unknown = null;

  return {
    width,
    height,
    wants(seconds) {
      // A quarter of a frame of slack: a 60 Hz phone lands on every second frame, a 30 Hz one on each.
      if (failure !== null || seconds - last < 0.75 / FRAMES_PER_SECOND) return false;
      if (inFlight < MAX_IN_FLIGHT) return true;
      skipped++;
      last = seconds;
      return false;
    },
    addFrame(seconds) {
      start ??= seconds;
      last = seconds;
      inFlight++;
      const timestamp = seconds - start;
      const reading = converter.read();
      reading.catch(() => {}); // handled below, in order
      queue = queue.then(async () => {
        const data = await reading;
        if (failure !== null) return;
        const sample = new VideoSample(data, {
          format: 'NV12',
          codedWidth: width,
          codedHeight: height,
          timestamp,
          duration: 1 / FRAMES_PER_SECOND,
          colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
        });
        try {
          await source.add(sample);
          frames++;
        } finally {
          sample.close();
        }
      }).catch((error: unknown) => { failure ??= error; }).finally(() => { inFlight--; });
    },
    async finish() {
      await queue;
      converter.dispose();
      if (failure !== null || start === null) {
        await output.cancel();
        if (failure !== null) throw failure;
        return null;
      }
      await output.finalize();
      return { blob: new Blob([output.target.buffer!], { type: 'video/mp4' }), frames, skipped, seconds: last - start };
    },
  };
}

/** A picture that covers the whole view. */
function createCover(fragmentShader: string, uniforms: ShaderMaterial['uniforms'] = {}) {
  const material = new ShaderMaterial({
    uniforms: { picture: { value: null as Texture | null }, ...uniforms },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; uniform sampler2D picture; varying vec2 at; ${fragmentShader}`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);
  return {
    scene,
    camera: new OrthographicCamera(),
    picture: material.uniforms.picture as { value: Texture | null },
    dispose() {
      material.dispose();
      mesh.geometry.dispose();
    },
  };
}

/**
 * Turns the canvas picture into the encoder's own colour format (NV12) on the graphics chip,
 * then fetches it without waiting. Handing Chrome the canvas instead made it copy and convert
 * every picture itself, and a Realme 9 Pro+ only managed 18 pictures per second.
 *
 * NV12 is a full-size brightness image, followed by a half-size image of colour pairs, from
 * the top row down. Four bytes are packed into each RGBA pixel.
 */
function createConverter(renderer: WebGLRenderer, width: number, height: number) {
  const picture = new FramebufferTexture(width, height);
  picture.minFilter = picture.magFilter = LinearFilter; // averages four pixels for the half-size colours
  const target = new WebGLRenderTarget(width / 4, (height * 3) / 2, { depthBuffer: false });
  const cover = createCover(`
    uniform vec2 size;
    vec3 pixel(float x, float y) { return texture2D(picture, vec2(x, size.y - y) / size).rgb; }
    float luma(vec3 c) { return (16.0 + 219.0 * dot(c, vec3(0.2126, 0.7152, 0.0722))) / 255.0; }
    vec2 chroma(vec3 c) {
      return (128.0 + 224.0 * vec2(dot(c, vec3(-0.114572, -0.385428, 0.5)), dot(c, vec3(0.5, -0.454153, -0.045847)))) / 255.0;
    }
    void main() {
      vec2 cell = floor(gl_FragCoord.xy);
      float x = cell.x * 4.0;
      if (cell.y < size.y) {
        float y = cell.y + 0.5;
        gl_FragColor = vec4(luma(pixel(x + 0.5, y)), luma(pixel(x + 1.5, y)), luma(pixel(x + 2.5, y)), luma(pixel(x + 3.5, y)));
      } else {
        float y = (cell.y - size.y) * 2.0 + 1.0;
        gl_FragColor = vec4(chroma(pixel(x + 1.0, y)), chroma(pixel(x + 3.0, y)));
      }
    }`, { size: { value: [width, height] } });
  cover.picture.value = picture;
  return {
    read(): Promise<Uint8Array<ArrayBuffer>> {
      renderer.copyFramebufferToTexture(picture);
      renderer.setRenderTarget(target);
      renderer.render(cover.scene, cover.camera);
      const data = new Uint8Array(width * height * 1.5);
      return renderer.readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height, data) as Promise<Uint8Array<ArrayBuffer>>;
    },
    dispose() {
      picture.dispose();
      target.dispose();
      cover.dispose();
    },
  };
}

export function addCapture(renderer: CaptureRendererParts, events: CaptureEvents): ArCapture {
  const { threeRenderer } = renderer;
  const backdrop = createCover('void main() { gl_FragColor = vec4(texture2D(picture, at).rgb, 1.0); }');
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

  // As in model-viewer, plus camera access. It is optional: if it is refused, AR still opens.
  renderer.resolveARSession = async () => {
    const session = await navigator.xr!.requestSession('immersive-ar', {
      requiredFeatures: [],
      optionalFeatures: ['hit-test', 'dom-overlay', 'light-estimation', 'camera-access'],
      ...(renderer.overlay ? { domOverlay: { root: renderer.overlay } } : {}),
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

  /**
   * Draws the camera picture and the model onto the page's canvas, which AR itself does not use,
   * in the lower left corner. `use` must take the result at once.
   */
  function compose(picture: ExternalTexture, width: number, height: number, use: () => void): void {
    const { state, xr } = threeRenderer;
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
      threeRenderer.setViewport(0, 0, width, height);
      viewport!.set(0, 0, width, height);
      threeRenderer.autoClear = true;
      backdrop.picture.value = picture;
      threeRenderer.render(backdrop.scene, backdrop.camera);
      threeRenderer.autoClear = false;
      threeRenderer.render(scene, camera);
      use();
    } finally {
      viewport!.copy(before.cameraViewport);
      threeRenderer.autoClear = before.autoClear;
      threeRenderer.setViewport(before.viewport);
      threeRenderer.setRenderTarget(before.target);
      xr.enabled = before.xrEnabled;
    }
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
      if (recorder?.wants(seconds)) {
        const { width, height } = recorder;
        compose(picture, width, height, () => recorder!.addFrame(seconds));
      }
      if (photo) {
        const canvas = threeRenderer.domElement;
        compose(picture, canvas.width, canvas.height, () => photo!.resolve(toJpeg(canvas)));
        photo = null;
      }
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
      const starting = createRecorder(threeRenderer, prepared);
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
