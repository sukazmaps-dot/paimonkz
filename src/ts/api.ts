import type { Product } from './types';

function resolveLocalAsset(path?: string): string | undefined {
  if (!path) return undefined;
  if (/^(https?:|data:|\/)/i.test(path)) return path;
  return `${import.meta.env.BASE_URL}${path}`;
}

function interleaveByCategory(items: Product[]): Product[] {
  const buckets = new Map<string, Product[]>();
  for (const item of items) {
    const arr = buckets.get(item.category) ?? [];
    arr.push(item);
    buckets.set(item.category, arr);
  }
  const queues = Array.from(buckets.values());
  const mixed: Product[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const q of queues) {
      const next = q.shift();
      if (next) {
        mixed.push(next);
        added = true;
      }
    }
  }
  return mixed;
}

export async function loadProducts(): Promise<{ items: Product[]; source: string }> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/products.json`);
  const baseRaw: Product[] = await res.json();
  const base: Product[] = baseRaw.map((p) => {
    const resolvedMain = resolveLocalAsset(p.image);
    const resolvedGallery = (p.gallery ?? (p.image ? [p.image] : []))
      .map((g) => resolveLocalAsset(g))
      .filter((x): x is string => Boolean(x));
    return {
      ...p,
      image: resolvedMain,
      gallery: resolvedGallery,
      fit: p.fit ?? 'cover',
      source: 'products.json',
    };
  });

  return { items: interleaveByCategory(base), source: 'products.json (v19)' };
}
