import data from '../../models.json' with { type: 'json' };
import type { Dimensions } from './dimensions.ts';

/** One entry in models.json. Files live in public/models/<id>/. */
export interface Model {
  id: string;
  group: 'models' | 'calibration';
  title: string;
  description: string;
  alt: string;
  tool: string;
  /** Real size in metres. */
  dimensions: Dimensions;
  /** True if model.usdz exists. Used on iPhone at 100% only. */
  usdz?: boolean;
  /** 1 is true size, 0.1 is 1:10. */
  defaultScale: number;
  cameraOrbit?: string;
}

export const models = data as Model[];

export const modelFolder = (base: string, id: string) => `${base}models/${id}/`;
