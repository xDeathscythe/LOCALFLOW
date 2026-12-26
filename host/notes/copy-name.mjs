/** "Plan" becomes "Plan (1)", a copy of "Plan (1)" the next free number. */
export function copyName(label, beside) {
  const base = label.replace(/ \(\d{1,4}\)$/, '').slice(0, 290).trim() || 'Untitled', taken = new Set(beside);
  for (let number = 1; ; number++) if (!taken.has(`${base} (${number})`)) return `${base} (${number})`;
}
