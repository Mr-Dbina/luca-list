// Luca's artwork and rig. Generated with the artwork: change a number only if the art changes.
// Every layer is a square picture that covers the same 1024 x 1024 canvas, so draw them all at 0,0
// at the same size. Positions and pivots are in canvas units: multiply by size / 1024.
import type { ImageSourcePropType } from 'react-native';

export const LUCA_CANVAS = 1024;
/** The ground Luca stands on, and the card edge his paws rest on in `peek`. */
export const LUCA_GROUND_Y = 960;
export const LUCA_PEEK_EDGE_Y = 754;

export const lucaLayers = {
  'bow-body': require('../../../assets/luca/bow-body.webp') as ImageSourcePropType,
  'bow-tail': require('../../../assets/luca/bow-tail.webp') as ImageSourcePropType,
  'earL': require('../../../assets/luca/earL.webp') as ImageSourcePropType,
  'earR': require('../../../assets/luca/earR.webp') as ImageSourcePropType,
  'eyes-closed': require('../../../assets/luca/eyes-closed.webp') as ImageSourcePropType,
  'eyes-happy': require('../../../assets/luca/eyes-happy.webp') as ImageSourcePropType,
  'eyes-open': require('../../../assets/luca/eyes-open.webp') as ImageSourcePropType,
  'eyes-up': require('../../../assets/luca/eyes-up.webp') as ImageSourcePropType,
  'head-head': require('../../../assets/luca/head-head.webp') as ImageSourcePropType,
  'head-ruff': require('../../../assets/luca/head-ruff.webp') as ImageSourcePropType,
  'mouth-ball': require('../../../assets/luca/mouth-ball.webp') as ImageSourcePropType,
  'mouth-closed': require('../../../assets/luca/mouth-closed.webp') as ImageSourcePropType,
  'mouth-open': require('../../../assets/luca/mouth-open.webp') as ImageSourcePropType,
  'mouth-pencil': require('../../../assets/luca/mouth-pencil.webp') as ImageSourcePropType,
  'paw-body': require('../../../assets/luca/paw-body.webp') as ImageSourcePropType,
  'paw-paw': require('../../../assets/luca/paw-paw.webp') as ImageSourcePropType,
  'peek-body': require('../../../assets/luca/peek-body.webp') as ImageSourcePropType,
  'peek-paw': require('../../../assets/luca/peek-paw.webp') as ImageSourcePropType,
  'rub-paw': require('../../../assets/luca/rub-paw.webp') as ImageSourcePropType,
  'shadow': require('../../../assets/luca/shadow.webp') as ImageSourcePropType,
  'sit-body': require('../../../assets/luca/sit-body.webp') as ImageSourcePropType,
  'sit-tail': require('../../../assets/luca/sit-tail.webp') as ImageSourcePropType,
  'sleep-body': require('../../../assets/luca/sleep-body.webp') as ImageSourcePropType,
  'sleep-tail': require('../../../assets/luca/sleep-tail.webp') as ImageSourcePropType,
  'sniff-body': require('../../../assets/luca/sniff-body.webp') as ImageSourcePropType,
  'sniff-tail': require('../../../assets/luca/sniff-tail.webp') as ImageSourcePropType,
  'stand-body': require('../../../assets/luca/stand-body.webp') as ImageSourcePropType,
  'stand-tail': require('../../../assets/luca/stand-tail.webp') as ImageSourcePropType,
  'toys-body': require('../../../assets/luca/toys-body.webp') as ImageSourcePropType,
  'toys-prop': require('../../../assets/luca/toys-prop.webp') as ImageSourcePropType,
  'toys-tail': require('../../../assets/luca/toys-tail.webp') as ImageSourcePropType,
  'wait-body': require('../../../assets/luca/wait-body.webp') as ImageSourcePropType,
  'wait-tail': require('../../../assets/luca/wait-tail.webp') as ImageSourcePropType,
} as const;

export type LucaLayer = keyof typeof lucaLayers;
export type LucaEyes = 'open' | 'happy' | 'closed' | 'up';
export type LucaMouth = 'open' | 'closed' | 'pencil' | 'ball';
export type LucaPoint = readonly [x: number, y: number];

export interface LucaPoseRig {
  body: LucaLayer;
  tail?: LucaLayer;
  tailPivot?: LucaPoint;
  tailInFront?: boolean;
  prop?: LucaLayer;
  paw?: LucaLayer;
  pawPivot?: LucaPoint;
  /** true: draw the paw over the head (rub) or over your card (peek). false: under the head. */
  pawInFront?: boolean;
  /** Shared head: x, y, degrees, scale. */
  head: readonly [x: number, y: number, rotate: number, scale: number];
  /** Resting turn of each ear in degrees: viewer's left, viewer's right. */
  ears?: readonly [left: number, right: number];
  eyes?: LucaEyes;
  mouth?: LucaMouth;
  /** Ground shadow: centre x and half width. Height 60, centred on y 958. */
  shadow?: readonly [centerX: number, halfWidth: number];
}

/** Pivots inside the shared head, before the head is placed. */
export const lucaHeadPivots = {
  origin: [512, 300] as LucaPoint,
  neck: [512, 500] as LucaPoint,
  earL: [386, 160] as LucaPoint,
  earR: [638, 160] as LucaPoint,
};

export const lucaPoses = {
  sit: { tail: 'sit-tail', body: 'sit-body', tailPivot: [676, 906], shadow: [528, 340], head: [512, 300, 0, 1] },
  blink: { tail: 'sit-tail', body: 'sit-body', tailPivot: [676, 906], shadow: [528, 340], head: [512, 300, 0, 1], eyes: 'happy' },
  tilt: { tail: 'sit-tail', body: 'sit-body', tailPivot: [676, 906], shadow: [528, 340], head: [540, 302, 13, 1], mouth: 'closed', ears: [6, -5] },
  paw: { tail: 'sit-tail', body: 'paw-body', tailPivot: [676, 906], shadow: [528, 340], head: [512, 300, 0, 1], paw: 'paw-paw', pawPivot: [452, 610] },
  rub: { tail: 'sit-tail', body: 'paw-body', tailPivot: [676, 906], shadow: [528, 340], head: [486, 346, -15, 1], eyes: 'closed', mouth: 'closed', ears: [5, 0], paw: 'rub-paw', pawPivot: [458, 730], pawInFront: true },
  happy: { tail: 'stand-tail', body: 'stand-body', tailPivot: [650, 700], shadow: [512, 250], head: [512, 296, -5, 1], eyes: 'happy', ears: [5, -7] },
  stand: { tail: 'stand-tail', body: 'stand-body', tailPivot: [650, 700], shadow: [512, 250], head: [512, 300, 0, 1] },
  fetch: { tail: 'stand-tail', body: 'stand-body', tailPivot: [650, 700], shadow: [512, 250], head: [512, 300, 0, 1], mouth: 'ball' },
  pencil: { tail: 'stand-tail', body: 'stand-body', tailPivot: [650, 700], shadow: [512, 250], head: [512, 300, 6, 1], mouth: 'pencil' },
  sleep: { tail: 'sleep-tail', body: 'sleep-body', tailPivot: [896, 820], shadow: [600, 390], head: [330, 758, -10, 0.82], eyes: 'closed', mouth: 'closed', tailInFront: true },
  wait: { tail: 'wait-tail', body: 'wait-body', tailPivot: [870, 900], shadow: [560, 410], head: [338, 722, 0, 0.82], eyes: 'up', mouth: 'closed' },
  bow: { tail: 'bow-tail', body: 'bow-body', tailPivot: [806, 480], shadow: [520, 380], head: [334, 672, -4, 0.82], ears: [4, -6] },
  sniff: { tail: 'sniff-tail', body: 'sniff-body', tailPivot: [836, 560], shadow: [520, 390], head: [334, 742, 5, 0.82], mouth: 'closed' },
  toys: { tail: 'toys-tail', body: 'toys-body', tailPivot: [856, 850], shadow: [560, 410], head: [332, 486, 4, 0.82], prop: 'toys-prop' },
  peek: { body: 'peek-body', head: [512, 534, 0, 1], paw: 'peek-paw', pawPivot: [512, 770], pawInFront: true },
} as const satisfies Record<string, LucaPoseRig>;

export type LucaPose = keyof typeof lucaPoses;
