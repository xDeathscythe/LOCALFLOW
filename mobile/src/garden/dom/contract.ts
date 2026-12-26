import type { DOMImperativeFactory } from 'expo/dom';
import type { GardenChange } from '~/src/garden/types';

/** News for the garden inside the WebView. */
export type Signal =
  | { kind: 'change'; change: GardenChange }
  | { kind: 'level'; level: number }
  | { kind: 'phrase'; id: string; text?: string; error?: string }
  | { kind: 'end' };
/** An error does not cross the bridge with its words, so it travels as a value. */
export type Answer = { value: unknown } | { error: string };
export interface GroundRef extends DOMImperativeFactory { signal: (signal: any) => void }
