/**
 * Per-browser conveniences (language, last station, dock session). Storage can be missing or
 * refused (private window, OBS dock): every access is guarded and the dock works without it.
 */
export function readStored(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string | null): void {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, value);
  } catch {
    // Not stored: only remembered until the page is closed.
  }
}
