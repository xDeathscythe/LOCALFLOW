export function validatePresentation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid page appearance.');
  const result = {};
  for (const key of ['wide', 'small', 'locked', 'wiki']) if (key in value) {
    if (typeof value[key] !== 'boolean') throw new Error('Invalid page width.');
    result[key] = value[key];
  }
  if ('template' in value) { if (typeof value.template !== 'string' || !/^[\w-]{1,100}$/.test(value.template)) throw new Error('Invalid page template.'); result.template = value.template; }
  if ('font' in value) { if (!['default','serif','mono'].includes(value.font)) throw new Error('Invalid page font.'); result.font = value.font; }
  for (const key of ['cover', 'icon']) if (key in value) {
    if (typeof value[key] !== 'string' || value[key].length > 4096 || (value[key] && !(key === 'cover' && /^(color|gradient|pattern):[a-z0-9-]{1,40}$/.test(value[key])) && !['localflow-asset:', 'https:', 'http:'].includes(new URL(value[key]).protocol))) throw new Error('Invalid page image.');
    result[key] = value[key];
  }
  if ('iconText' in value) {
    if (typeof value.iconText !== 'string' || value.iconText.length > 64) throw new Error('Use a short page icon.');
    result.iconText = value.iconText;
  }
  if (value.archived) { if (typeof value.archived !== 'string' || Number.isNaN(Date.parse(value.archived))) throw new Error('Invalid archive date.'); result.archived = value.archived; }
  if ('coverPosition' in value) {
    if (!Number.isFinite(value.coverPosition) || value.coverPosition < 0 || value.coverPosition > 100) throw new Error('Invalid cover position.');
    result.coverPosition = value.coverPosition;
  }
  // Display settings of the page and its wiki details.
  for (const [key, allowed] of Object.entries({ backlinks: ['expanded', 'popover', 'off'], comments: ['default', 'minimal', 'off'] })) if (key in value) { if (!allowed.includes(value[key])) throw new Error('Invalid page setting.'); result[key] = value[key]; }
  if ('outline' in value) { if (typeof value.outline !== 'boolean') throw new Error('Invalid page setting.'); result.outline = value.outline; }
  for (const key of ['owner', 'template']) if (value[key] !== undefined) { if (typeof value[key] !== 'string' || value[key].length > 200) throw new Error('Invalid page setting.'); result[key] = value[key]; }
  if (value.verification) {
    const { state, by, at, until } = value.verification;
    if (!['verified', 'unverified'].includes(state) || [by, at, until].some(entry => entry !== undefined && entry !== null && (typeof entry !== 'string' || entry.length > 200))) throw new Error('Invalid verification.');
    result.verification = { state, ...(by ? { by } : {}), ...(at ? { at } : {}), ...(until ? { until } : {}) };
  }
  return result;
}
