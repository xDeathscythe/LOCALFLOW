import type { Thought } from './types';

type Point = { x: number; y: number };
type Size = { w: number; h: number };
export const REACH: number;
export const SOFT: number;
export const JOIN: number;
export const ROUND: number;
export function sizeOf(thought: Pick<Thought, 'text' | 'image' | 'strong' | 'kind'>): Size;
export function boundsOf(thoughts: Thought[]): Point & Size;
export function groupsOf(thoughts: Thought[]): string[][];
export function placeNear(thoughts: Thought[], anchor: Point, size: Size): Point;
export function arrange(thoughts: Thought[], groups: string[][]): ({ id: string } & Point)[];
