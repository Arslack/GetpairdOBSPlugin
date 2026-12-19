/**
 * The `keys` of `after` that differ from `before`: a form sends only what was changed in it, so
 * that settings changed meanwhile by another dock are not written back (issue #26).
 */
export function changes<T extends object, K extends keyof T>(
  before: T,
  after: T,
  keys: readonly K[],
): Partial<Pick<T, K>> {
  const patch: Partial<Pick<T, K>> = {};
  for (const key of keys) {
    if (before[key] !== after[key]) patch[key] = after[key];
  }
  return patch;
}

export function isEmpty(value: object): boolean {
  return Object.keys(value).length === 0;
}
