// What a page showed last time on this visit, so coming back shows it at once and refreshes quietly.
// Memory only, and wiped when someone signs out.

const kept = new Map<string, unknown>();

export const recall = <T>(key: string): T | null => (kept.get(key) as T | undefined) ?? null;

export function remember<T>(key: string, value: T): T {
  kept.set(key, value);
  return value;
}

export const forgetAll = () => kept.clear();
