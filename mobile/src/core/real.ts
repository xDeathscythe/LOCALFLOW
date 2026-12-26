import { createCore, type Core } from './core';
import { expoPlatform } from './platform/expo';

export const createReal = (): Core => createCore(expoPlatform);
