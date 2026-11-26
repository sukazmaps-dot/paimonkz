const RECENT_KEY = 'paimon_recent_v1';
const MAX_RECENT = 6;

function readIds(): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((x): x is number => typeof x === 'number').slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

let ids: number[] = readIds();

const save = () => localStorage.setItem(RECENT_KEY, JSON.stringify(ids));

export const list = (): number[] => [...ids];

export function push(id: number) {
  ids = [id, ...ids.filter((x) => x !== id)].slice(0, MAX_RECENT);
  save();
}

export function clear() {
  ids = [];
  save();
}
