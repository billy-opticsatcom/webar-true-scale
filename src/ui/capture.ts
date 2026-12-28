import type { ModelViewerElement } from '@google/model-viewer';

/** The model without its soft shadow or empty margins, so wide models fill the picture. */
function visibleArea(image: ImageBitmap): DOMRect {
  const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  let [left, top, right, bottom] = [image.width, image.height, 0, 0];
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (data[(y * image.width + x) * 4 + 3]! < 200) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right <= left) throw new Error('The captured picture is empty');
  return new DOMRect(left, top, right - left, bottom - top);
}

/** Development only: saves the gallery image and the link preview for one model. */
export async function capture(viewer: ModelViewerElement, id: string): Promise<void> {
  viewer.removeAttribute('poster');
  viewer.style.cssText = 'position:fixed;inset:0 auto auto 0;width:1200px;height:900px;min-height:0;z-index:9;background:none';
  await customElements.whenDefined('model-viewer');
  if (!viewer.loaded) await new Promise((resolve) => viewer.addEventListener('load', resolve, { once: true }));
  await viewer.updateFraming();
  viewer.jumpCameraToGoal();
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const image = await createImageBitmap(await viewer.toBlob());
  const box = visibleArea(image);

  const save = async (file: string, width: number, height: number, type: string, background?: string) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d')!;
    if (background) {
      context.fillStyle = background;
      context.fillRect(0, 0, width, height);
    }
    const fit = Math.min((width * 0.88) / box.width, (height * 0.84) / box.height);
    context.translate(width / 2, height / 2);
    context.scale(fit, fit);
    context.drawImage(image, -(box.x + box.width / 2), -(box.y + box.height / 2));
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.86));
    const response = await fetch(`/__capture/${id}/${file}`, { method: 'PUT', body: blob });
    if (!response.ok) throw new Error(`Could not save ${file}`);
  };
  await save('poster.webp', 800, 600, 'image/webp');
  await save('og.jpg', 1200, 630, 'image/jpeg', '#eef1ef');
  document.title = `captured ${id}`;
}
