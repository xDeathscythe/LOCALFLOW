import { createLucideIcon } from 'lucide-react';

/** A stone and the rings raked around it. */
export const GardenIcon = createLucideIcon('GardenIcon', [
  ['circle', { cx: '12', cy: '12', r: '2.4', key: 'stone' }],
  ['path', { d: 'M12 6.2a5.8 5.8 0 1 0 5.8 5.8M12 2a10 10 0 1 0 10 10', key: 'rings' }],
]);
