import type { ImageSource } from 'expo-image';

/** Pictures behind the menus. `dark` and `light` are what the menus show: the picture through frosted glass, made by .local-tools/backdrops.py. */
type Backdrop = { name: string; picture: ImageSource; dark: ImageSource; light: ImageSource };
export const backdrops: Record<string, Backdrop> = {
  flower: { name: 'Flower', picture: require('../../assets/backdrops/flower.webp'), dark: require('../../assets/backdrops/flower-dark.webp'), light: require('../../assets/backdrops/flower-light.webp') },
  dusk: { name: 'Dusk', picture: require('../../assets/backdrops/dusk.webp'), dark: require('../../assets/backdrops/dusk-dark.webp'), light: require('../../assets/backdrops/dusk-light.webp') },
  petal: { name: 'Petal', picture: require('../../assets/backdrops/petal.webp'), dark: require('../../assets/backdrops/petal-dark.webp'), light: require('../../assets/backdrops/petal-light.webp') },
  hills: { name: 'Hills', picture: require('../../assets/backdrops/hills.webp'), dark: require('../../assets/backdrops/hills-dark.webp'), light: require('../../assets/backdrops/hills-light.webp') },
  veil: { name: 'Veil', picture: require('../../assets/backdrops/veil.webp'), dark: require('../../assets/backdrops/veil-dark.webp'), light: require('../../assets/backdrops/veil-light.webp') },
  cube: { name: 'Cube', picture: require('../../assets/backdrops/cube.webp'), dark: require('../../assets/backdrops/cube-dark.webp'), light: require('../../assets/backdrops/cube-light.webp') },
  dawn: { name: 'Dawn', picture: require('../../assets/backdrops/dawn.webp'), dark: require('../../assets/backdrops/dawn-dark.webp'), light: require('../../assets/backdrops/dawn-light.webp') },
  cape: { name: 'Cape', picture: require('../../assets/backdrops/cape.webp'), dark: require('../../assets/backdrops/cape-dark.webp'), light: require('../../assets/backdrops/cape-light.webp') },
  coat: { name: 'Hat', picture: require('../../assets/backdrops/coat.webp'), dark: require('../../assets/backdrops/coat-dark.webp'), light: require('../../assets/backdrops/coat-light.webp') },
  walk: { name: 'Walk', picture: require('../../assets/backdrops/walk.webp'), dark: require('../../assets/backdrops/walk-dark.webp'), light: require('../../assets/backdrops/walk-light.webp') },
  rear: { name: 'Sunset', picture: require('../../assets/backdrops/rear.webp'), dark: require('../../assets/backdrops/rear-dark.webp'), light: require('../../assets/backdrops/rear-light.webp') },
  light: { name: 'Tail light', picture: require('../../assets/backdrops/light.webp'), dark: require('../../assets/backdrops/light-dark.webp'), light: require('../../assets/backdrops/light-light.webp') },
  drive: { name: 'Drive', picture: require('../../assets/backdrops/drive.webp'), dark: require('../../assets/backdrops/drive-dark.webp'), light: require('../../assets/backdrops/drive-light.webp') },
};
