const WISHLIST_KEY = 'paimon_wishlist_v1';

function readIds(): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(WISHLIST_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return Array.from(new Set(raw.filter((x): x is number => typeof x === 'number')));
  } catch {
    return [];
  }
}

let ids: number[] = readIds();

const save = () => localStorage.setItem(WISHLIST_KEY, JSON.stringify(ids));

export const list = (): number[] => [...ids];
export const count = (): number => ids.length;
export const has = (id: number): boolean => ids.includes(id);

export function toggle(id: number): boolean {
  if (has(id)) {
    ids = ids.filter((x) => x !== id);
    save();
    return false;
  }
  ids = [id, ...ids];
  save();
  return true;
}

export function remove(id: number) {
  ids = ids.filter((x) => x !== id);
  save();
}

export function clear() {
  ids = [];
  save();
}
