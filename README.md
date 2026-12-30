# True Scale

View 3D models in your own room, at their real size, from a phone browser. There is no app to install.

**[Open the site](https://webar-true-scale.vercel.app/)** · [View your own file](https://webar-true-scale.vercel.app/view/) · [Export guide](https://webar-true-scale.vercel.app/guide/) · [About](https://webar-true-scale.vercel.app/about/)

![The gallery, with a bar under each model that shows its size](docs/gallery.webp)

## What it does

- **Gallery:** satellites, a Starship display model and two calibration cubes, at 1:1 or a chosen scale.
- **Your own files:** open a GLB, STL or OBJ file, pick its unit, and place it in your room. The file never leaves your device.
- **Sizes you can check:** width, height and depth are always shown, and the cubes are there to hold a tape measure against.
- **On a computer:** look at the model in 3D, then scan a QR code to continue on a phone.
- **On Android:** raise the model to look underneath, and take photos and videos in AR. The iPhone's AR viewer has both built in.

| A model page | Your own file |
| --- | --- |
| ![A satellite with its dimensions, scale choices and QR code](docs/model-page.webp) | ![A rocket opened from a file, with its size](docs/your-file.webp) |

## Which phones work

| Device | Gallery model at 1:1 | Other scales and your own files |
| --- | --- | --- |
| iPhone and iPad | AR Quick Look | AR Quick Look |
| Android with WebXR (Chrome) | WebXR | WebXR |
| Other Android with AR | Scene Viewer | Not possible |

Tried on an iPhone 13 and a Realme 9 Pro+. The [About page](https://webar-true-scale.vercel.app/about/#limitations) lists the limitations. The main ones: pinching in AR still resizes the model, large files may fail on some phones, and accuracy has not been measured with a tape yet.

## How the scale stays right

1. Everything inside the site is in metres. STL and OBJ files store no unit, so the visitor picks one.
2. The conversion is written into the model itself, not only into the 3D view, so every AR viewer gets the same size.
3. `src/core/ar-support.ts` picks an AR viewer that keeps the chosen scale. Scene Viewer, for example, ignores changes made in the page, so it is only used at 1:1.
4. `npm run check:models` measures each gallery model and fails if it does not match the size stated in `models.json`.

## Run it yourself

You need Node.js 22.18 or newer.

```sh
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks the types |
| `npm test` | Runs the unit tests |
| `npm run check:models` | Checks the size, triangle count and format of the gallery models |
| `npm run build` | Builds the site into `dist` |
| `npm run preview` | Serves that build on your computer |

AR needs HTTPS and a phone, so test it on a deployed copy.

### Add a gallery model

1. Shrink the model and put it in place: `npm run prepare:model -- model.glb my-model`
2. Add an entry with the same id to `models.json`. No code changes are needed.
3. Run `npm run dev` and open `/models/my-model/?capture` to save its preview images.
4. Run `npm run check:models`.

### Deploy

Every push to `main` is published by Vercel, using `vercel.json`. The site is static, so any host works. Set `BASE_PATH=/ar/` to serve it from a folder, and `SITE_URL` so that shared links show a preview image.

### Test in AR

- `?ar=webxr`, `?ar=scene-viewer` or `?ar=quick-look` allows only that AR viewer. A phone without that viewer ignores it.
- It also shows "Test details", such as which AR viewer opens.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/core` | Units, scale, sizes and AR rules, without any page code |
| `src/convert` | Reads STL, OBJ and GLB files and builds the model for AR |
| `src/ui` | The 3D view, height slider, shutter button and shared page parts |
| `src/text` | All interface text, ready for a second language |
| `scripts` | Prepares and checks models, and builds their pages |

Three files extend model-viewer 4.4.0 from the inside: `ar-height.ts`, `ar-capture.ts` and `model-viewer.ts`, all in `src/ui`. Check them when upgrading it.

## Built with

[model-viewer](https://modelviewer.dev/), [three.js](https://threejs.org/), [Mediabunny](https://mediabunny.dev/) (MPL-2.0, unmodified), [node-qrcode](https://github.com/soldair/node-qrcode), [glTF Transform](https://gltf-transform.dev/), [Vite](https://vite.dev/) and TypeScript.

A personal, non-commercial project. The Starship model is fan-made and not affiliated with SpaceX.

Contact: [ikhlas.sabilly@gmail.com](mailto:ikhlas.sabilly@gmail.com)
