import type { DeliveryMethod, PaymentMethod, Product } from './types';
import * as cart from './cart';
import * as wishlist from './wishlist';
import * as recent from './recent';
import { FREE_KAZPOST_THRESHOLD, WA_PHONE } from './config';

interface CategoryDef {
  id: string;
  label: string;
}

type SortOrder = 'featured' | 'price-asc' | 'price-desc' | 'newest';
type PriceBucket = 'all' | 'under-6k' | '6k-12k' | 'over-12k';

const ICONS = {
  sun: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
  moon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  heart: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
  share: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>',
  placeholder: '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
};

const CATEGORIES: CategoryDef[] = [
  { id: 'Все', label: 'Все товары' },
  { id: 'Фигурки', label: 'Фигурки' },
  { id: 'Манга', label: 'Манга' },
  { id: 'Lego', label: 'Лего' },
  { id: 'Карточки', label: 'Карточки' },
  { id: 'Парики', label: 'Парики' },
  { id: 'Одежда', label: 'Одежда' },
];

const PRICE_OPTIONS: { id: PriceBucket; label: string }[] = [
  { id: 'all', label: 'Любая' },
  { id: 'under-6k', label: 'До 6 000 ₸' },
  { id: '6k-12k', label: '6–12 000 ₸' },
  { id: 'over-12k', label: 'От 12 000 ₸' },
];

const BADGE_OPTIONS = ['Хит', 'Новинка'];
const QUICK_TAGS = ['Годжо', 'Берсерк', 'Pokémon', 'Парики', 'Lego'];
const THEME_KEY = 'paimon_theme_v4';
const RECENT_SEARCH_KEY = 'paimon_recent_searches_v1';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

function highlightText(raw: string, needle: string): string {
  const q = needle.trim();
  if (q.length < 2) return esc(raw);
  const lower = raw.toLowerCase();
  const qLower = q.toLowerCase();
  let out = '';
  let pos = 0;
  while (pos < raw.length) {
    const idx = lower.indexOf(qLower, pos);
    if (idx === -1) {
      out += esc(raw.slice(pos));
      break;
    }
    out += esc(raw.slice(pos, idx));
    out += `<mark class="hl">${esc(raw.slice(idx, idx + q.length))}</mark>`;
    pos = idx + q.length;
  }
  return out;
}

function readRecentSearches(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_SEARCH_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

let recentSearches: string[] = readRecentSearches();
const saveRecentSearches = () => localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(recentSearches));

function recordSearch(term: string) {
  const clean = term.trim();
  if (clean.length < 2) return;
  recentSearches = [clean, ...recentSearches.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
  saveRecentSearches();
  renderRecentSearches();
}

let all: Product[] = [];
let cat = 'Все';
let query = '';
let onlyInStock = false;
let onlyWishlist = false;
let priceBucket: PriceBucket = 'all';
let selectedFandoms = new Set<string>();
let selectedBadges = new Set<string>();
let showAllFandoms = false;
let sortOrder: SortOrder = 'featured';
let modalProductId: number | null = null;
let modalPhotoIdx = 0;
let modalSelectedOption: string | undefined = undefined;
let toastTimer: number | undefined;
let searchRecordTimer: number | undefined;

const askUrl = (p: Product, opt?: string) => {
  const optText = opt ? ` (${opt})` : '';
  return (
    `https://wa.me/${WA_PHONE}?text=` +
    encodeURIComponent(`Привет, Paimon! Подскажите наличие: ${p.title}${optText} (${cart.money(p.price)})`)
  );
};

const artHtml = (p: Product) => {
  if (!p.image) return ICONS.placeholder;
  const fitClass = p.fit === 'contain' ? ' class="contain"' : '';
  return `<img${fitClass} src="${esc(p.image)}" alt="${esc(p.title)}" loading="lazy">`;
};

function showToast(msg: string) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 2200);
}

function matchesPrice(price: number, bucket: PriceBucket): boolean {
  if (bucket === 'under-6k') return price <= 6000;
  if (bucket === '6k-12k') return price > 6000 && price <= 12000;
  if (bucket === 'over-12k') return price > 12000;
  return true;
}

function getAvailableFandoms(): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const p of all) {
    if (!p.fandom) continue;
    counts.set(p.fandom, (counts.get(p.fandom) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru'));
}

function getFilteredProducts(): Product[] {
  const q = query.trim().toLowerCase();
  const filtered = all.filter((p) => {
    if (cat !== 'Все' && p.category !== cat) return false;
    if (onlyInStock && !p.inStock) return false;
    if (onlyWishlist && !wishlist.has(p.id)) return false;
    if (!matchesPrice(p.price, priceBucket)) return false;
    if (selectedBadges.size > 0 && (!p.badge || !selectedBadges.has(p.badge))) return false;
    if (selectedFandoms.size > 0 && (!p.fandom || !selectedFandoms.has(p.fandom))) return false;
    if (q) {
      const hay = `${p.title} ${p.category} ${p.fandom ?? ''} ${p.passport ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sortOrder === 'price-asc') return [...filtered].sort((a, b) => a.price - b.price);
  if (sortOrder === 'price-desc') return [...filtered].sort((a, b) => b.price - a.price);
  if (sortOrder === 'newest') {
    return [...filtered].sort((a, b) => (b.badge === 'Новинка' ? 1 : 0) - (a.badge === 'Новинка' ? 1 : 0));
  }
  return filtered;
}

function activeFiltersCount(): number {
  let n = 0;
  if (cat !== 'Все') n++;
  if (onlyInStock) n++;
  if (onlyWishlist) n++;
  if (priceBucket !== 'all') n++;
  n += selectedFandoms.size;
  n += selectedBadges.size;
  return n;
}

function syncUrlState() {
  const params = new URLSearchParams();
  if (cat !== 'Все') params.set('cat', cat);
  if (query.trim()) params.set('q', query.trim());
  if (onlyInStock) params.set('stock', '1');
  if (onlyWishlist) params.set('fav', '1');
  if (priceBucket !== 'all') params.set('price', priceBucket);
  if (sortOrder !== 'featured') params.set('sort', sortOrder);
  if (modalProductId !== null) params.set('item', String(modalProductId));
  const qs = params.toString();
  const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
  window.history.replaceState(null, '', nextUrl);
}

function readInitialUrlState(): number | null {
  const params = new URLSearchParams(window.location.search);
  const c = params.get('cat');
  if (c && CATEGORIES.some((x) => x.id === c)) cat = c;
  const q = params.get('q');
  if (q) query = q;
  if (params.get('stock') === '1') onlyInStock = true;
  if (params.get('fav') === '1') onlyWishlist = true;
  const pr = params.get('price');
  if (pr === 'under-6k' || pr === '6k-12k' || pr === 'over-12k') priceBucket = pr;
  const s = params.get('sort');
  if (s === 'price-asc' || s === 'price-desc' || s === 'newest') sortOrder = s;
  const item = Number(params.get('item'));
  return Number.isFinite(item) && item > 0 ? item : null;
}

function resetAllFilters() {
  cat = 'Все';
  onlyInStock = false;
  onlyWishlist = false;
  priceBucket = 'all';
  selectedFandoms.clear();
  selectedBadges.clear();
  sortOrder = 'featured';
  $<HTMLSelectElement>('sortSelect').value = 'featured';
  setQuery('');
}

function renderCategoryBar() {
  $('catBar').innerHTML = CATEGORIES.map((c) => {
    const count = c.id === 'Все' ? all.length : all.filter((p) => p.category === c.id).length;
    const active = c.id === cat;
    return `<button class="cat-pill" type="button" data-cat="${c.id}" aria-pressed="${active}">
      <span>${c.label}</span>
      <span class="cat-cnt">${count}</span>
    </button>`;
  }).join('');
}

function renderQuickTags() {
  $('quickTags').innerHTML = QUICK_TAGS.map(
    (tag) => `<button class="qtag" type="button" data-qtag="${esc(tag)}" aria-pressed="${query.toLowerCase() === tag.toLowerCase()}">${esc(tag)}</button>`,
  ).join('');
}

function renderRecentSearches() {
  const wrap = $('recentSearchesWrap');
  if (recentSearches.length === 0) {
    wrap.hidden = true;
    $('recentSearches').innerHTML = '';
    return;
  }
  wrap.hidden = false;
  $('recentSearches').innerHTML = recentSearches
    .map(
      (term) =>
        `<button class="qtag" type="button" data-qtag="${esc(term)}" aria-pressed="${query.toLowerCase() === term.toLowerCase()}">${esc(term)}</button>`,
    )
    .join('');
}

function buildFilterGroupsHtml(includeCategories: boolean): string {
  const inStockCount = all.filter((p) => p.inStock).length;
  const wishCount = wishlist.count();
  const fandoms = getAvailableFandoms();
  const primaryFandoms = fandoms.filter((f) => f.count > 1 || selectedFandoms.has(f.name));
  const hiddenFandomsCount = Math.max(0, fandoms.length - primaryFandoms.length);
  const visibleFandoms = showAllFandoms || primaryFandoms.length === 0 ? fandoms : primaryFandoms;

  const catList = CATEGORIES.map((c) => {
    const count = c.id === 'Все' ? all.length : all.filter((p) => p.category === c.id).length;
    return `<label class="f-check">
      <span class="f-check-left">
        <input type="radio" name="f-cat" value="${esc(c.id)}" ${cat === c.id ? 'checked' : ''}>
        <span>${esc(c.label)}</span>
      </span>
      <span class="f-cnt">${count}</span>
    </label>`;
  }).join('');

  const pricePills = PRICE_OPTIONS.map(
    (opt) => `<button class="price-pill" type="button" data-price-bucket="${opt.id}" aria-pressed="${priceBucket === opt.id}">${opt.label}</button>`,
  ).join('');

  const badgeList = BADGE_OPTIONS.map((b) => {
    const cnt = all.filter((p) => p.badge === b).length;
    return `<label class="f-check">
      <span class="f-check-left">
        <input type="checkbox" data-badge="${esc(b)}" ${selectedBadges.has(b) ? 'checked' : ''}>
        <span>${esc(b === 'Хит' ? 'Хиты продаж' : 'Новинки')}</span>
      </span>
      <span class="f-cnt">${cnt}</span>
    </label>`;
  }).join('');

  const fandomList = visibleFandoms
    .map(
      (f) => `<label class="f-check" title="${esc(f.name)}">
        <span class="f-check-left">
          <input type="checkbox" data-fandom="${esc(f.name)}" ${selectedFandoms.has(f.name) ? 'checked' : ''}>
          <span>${esc(f.name)}</span>
        </span>
        <span class="f-cnt">${f.count}</span>
      </label>`,
    )
    .join('');

  const fandomToggleBtn =
    hiddenFandomsCount > 0 && primaryFandoms.length > 0
      ? `<button class="f-more-btn" type="button" data-toggle-fandoms>${
          showAllFandoms ? 'Свернуть' : `Все фандомы (+${hiddenFandomsCount})`
        }</button>`
      : '';

  return `
    <div class="f-group">
      <span class="f-group-title">Наличие</span>
      <div class="f-list">
        <label class="f-check">
          <span class="f-check-left">
            <input type="checkbox" data-filter-instock ${onlyInStock ? 'checked' : ''}>
            <span>Только в наличии</span>
          </span>
          <span class="f-cnt">${inStockCount}</span>
        </label>
        <label class="f-check">
          <span class="f-check-left">
            <input type="checkbox" data-filter-wishlist ${onlyWishlist ? 'checked' : ''}>
            <span>Избранное</span>
          </span>
          <span class="f-cnt">${wishCount}</span>
        </label>
      </div>
    </div>

    <div class="f-group">
      <span class="f-group-title">Подборка</span>
      <div class="f-list">${badgeList}</div>
    </div>

    <div class="f-group">
      <span class="f-group-title">Цена</span>
      <div class="price-presets">${pricePills}</div>
    </div>

    ${
      includeCategories
        ? `<div class="f-group">
            <span class="f-group-title">Категория</span>
            <div class="f-list">${catList}</div>
          </div>`
        : ''
    }

    ${
      fandoms.length
        ? `<div class="f-group">
            <span class="f-group-title">Фандом</span>
            <div class="f-list">${fandomList}${fandomToggleBtn}</div>
          </div>`
        : ''
    }`;
}

function renderFilterPanels(filteredCount: number) {
  $('desktopFiltersBody').innerHTML = buildFilterGroupsHtml(false);
  $('mobileFiltersBody').innerHTML = buildFilterGroupsHtml(true);

  const badgeCount = activeFiltersCount();
  const hasAnyFilter = badgeCount > 0 || query.trim().length > 0;

  $('sidebarResetBtn').hidden = !hasAnyFilter;
  const badge = $('activeFilterCount');
  badge.hidden = badgeCount === 0;
  badge.textContent = String(badgeCount);

  $<HTMLInputElement>('quickInStock').checked = onlyInStock;
  $('filterApplyBtn').textContent = `Показать (${filteredCount})`;
}

function renderActiveChips() {
  const chips: string[] = [];
  if (cat !== 'Все') {
    const label = CATEGORIES.find((x) => x.id === cat)?.label ?? cat;
    chips.push(`<button class="f-chip" type="button" data-clear-cat>${esc(label)} ×</button>`);
  }
  if (onlyInStock) {
    chips.push(`<button class="f-chip" type="button" data-clear-instock>В наличии ×</button>`);
  }
  if (onlyWishlist) {
    chips.push(`<button class="f-chip" type="button" data-clear-wishlist>Избранное ×</button>`);
  }
  for (const b of selectedBadges) {
    chips.push(`<button class="f-chip" type="button" data-clear-badge="${esc(b)}">${esc(b === 'Хит' ? 'Хиты' : 'Новинки')} ×</button>`);
  }
  if (priceBucket !== 'all') {
    const label = PRICE_OPTIONS.find((x) => x.id === priceBucket)?.label ?? '';
    chips.push(`<button class="f-chip" type="button" data-clear-price>${esc(label)} ×</button>`);
  }
  for (const f of selectedFandoms) {
    chips.push(`<button class="f-chip" type="button" data-clear-fandom="${esc(f)}">${esc(f)} ×</button>`);
  }
  if (query.trim()) {
    chips.push(`<button class="f-chip" type="button" data-clear-query>«${esc(query.trim())}» ×</button>`);
  }

  const box = $('activeChips');
  if (chips.length === 0) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  box.hidden = false;
  box.innerHTML = `${chips.join('')}<button class="f-chip-clear" type="button" data-reset-all>Сбросить</button>`;
}

function cardActionHtml(p: Product): string {
  const q = cart.qtyOf(p.id);
  if (p.options && p.options.length > 0) {
    const label = q > 0 ? `Выбрать ещё (${q} в корзине)` : `Выбрать ${p.optionLabel?.toLowerCase() ?? 'вариант'}`;
    return `<button class="btn add-btn" type="button" data-open="${p.id}">${esc(label)}</button>`;
  }
  if (q > 0) {
    return `<div class="stepper" role="group" aria-label="Количество в корзине">
      <button type="button" data-dec="${p.id}" aria-label="Уменьшить количество">−</button>
      <span>${q} шт.</span>
      <button type="button" data-inc="${p.id}" aria-label="Увеличить количество">+</button>
    </div>`;
  }
  return `<button class="btn add-btn" type="button" data-add="${p.id}">В корзину</button>`;
}

function pluralItems(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} товар`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} товара`;
  return `${n} товаров`;
}

function renderCatalog() {
  const list = getFilteredProducts();

  renderCategoryBar();
  renderQuickTags();
  renderRecentSearches();
  renderFilterPanels(list.length);
  renderActiveChips();
  syncUrlState();

  $('catalogCount').textContent = pluralItems(list.length);

  $('grid').innerHTML = list.length
    ? list
        .map((p, i) => {
          const isFav = wishlist.has(p.id);
          return `<article class="card" style="--i:${i}">
  <div class="art" data-open="${p.id}" role="button" tabindex="0" aria-label="Подробнее: ${esc(p.title)}">
    ${p.badge ? `<span class="hit">${esc(p.badge)}</span>` : ''}
    <button class="fav-btn" type="button" data-fav="${p.id}" aria-pressed="${isFav}" aria-label="${isFav ? 'Убрать из избранного' : 'В избранное'}">${ICONS.heart}</button>
    ${artHtml(p)}
  </div>
  <div class="card-body">
    <span class="cat-sub">${esc(p.fandom || p.category)}</span>
    <h3 data-open="${p.id}">${highlightText(p.title, query)}</h3>
    ${p.passport ? `<p class="card-passport">${esc(p.passport)}</p>` : ''}
    <div class="price-row">
      <div class="price">${cart.money(p.price)}</div>
      <span class="stock ${p.inStock ? 'ok' : 'wait'}">${p.inStock ? 'В наличии' : 'Под заказ'}</span>
    </div>
  </div>
  <div class="card-actions">
    ${cardActionHtml(p)}
  </div>
</article>`;
        })
        .join('')
    : `<div class="empty-state">
        <p>По выбранным параметрам товаров не найдено.</p>
        <div class="empty-actions">
          <button class="btn" type="button" id="resetFilters">Сбросить фильтры</button>
        </div>
      </div>`;
}

function renderWishlist() {
  const saved = wishlist
    .list()
    .map((id) => all.find((x) => x.id === id))
    .filter((x): x is Product => Boolean(x));

  const cnt = saved.length;
  const badge = $('wishlistCount');
  badge.hidden = cnt === 0;
  badge.textContent = String(cnt);
  $('wishlistBtn').classList.toggle('has-items', cnt > 0);
  $('wishlistFooter').hidden = cnt === 0;

  $('wishlistLines').innerHTML = cnt
    ? saved
        .map((p) => {
          const hasOpts = Boolean(p.options && p.options.length > 0);
          const actionBtn = hasOpts
            ? `<button class="btn secondary wish-add-btn" type="button" data-wish-open="${p.id}">Выбрать</button>`
            : `<button class="btn primary wish-add-btn" type="button" data-wish-add="${p.id}">В корзину</button>`;
          return `<div class="line">
  <div class="line-main">
    ${p.image ? `<img class="line-thumb" src="${esc(p.image)}" alt="${esc(p.title)}" data-wish-open="${p.id}">` : ''}
    <div class="line-info">
      <b data-wish-open="${p.id}" style="cursor:pointer">${esc(p.title)}</b>
      <span class="line-sub">${cart.money(p.price)} · ${p.inStock ? 'В наличии' : 'Под заказ'}</span>
    </div>
  </div>
  <div class="wish-actions">
    ${actionBtn}
    <button class="x" type="button" data-wish-del="${p.id}" aria-label="Удалить из избранного">×</button>
  </div>
</div>`;
        })
        .join('')
    : '<p class="empty-cart">В избранном пока пусто. Нажимайте на сердечко, чтобы сохранить понравившиеся товары.</p>';
}

function renderRecentViewed() {
  const items = recent
    .list()
    .map((id) => all.find((x) => x.id === id))
    .filter((x): x is Product => Boolean(x));

  const section = $('recentSection');
  if (items.length === 0) {
    section.hidden = true;
    $('recentStrip').innerHTML = '';
    return;
  }
  section.hidden = false;
  $('recentStrip').innerHTML = items
    .map(
      (p) => `<button class="recent-card" type="button" data-recent-open="${p.id}">
        ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.title)}" loading="lazy">` : ''}
        <span class="recent-meta">
          <span class="related-title">${esc(p.title)}</span>
          <span class="related-price">${cart.money(p.price)}</span>
        </span>
      </button>`,
    )
    .join('');
}

function renderCart() {
  const rows = cart.detailed(all);
  const totalQty = cart.count();
  $('cartCount').textContent = String(totalQty);

  const dock = $('mobileCartDock');
  dock.hidden = totalQty === 0;
  document.body.classList.toggle('has-mobile-dock', totalQty > 0);
  if (totalQty > 0) {
    $('mobileDockCount').textContent = String(totalQty);
    $('mobileDockTotal').textContent = cart.money(cart.total(all));
  }

  const opts = cart.getCheckout();
  document.querySelectorAll<HTMLInputElement>('input[name="delivery"]').forEach((el) => {
    el.checked = el.value === opts.delivery;
  });
  document.querySelectorAll<HTMLInputElement>('input[name="payment"]').forEach((el) => {
    el.checked = el.value === opts.payment;
  });

  // Free Kazpost delivery progress indicator
  const prog = $('deliveryProgress');
  if (rows.length > 0 && opts.delivery === 'kazpost') {
    const sub = cart.subtotal(all);
    const rem = cart.freeDeliveryRemaining(all);
    const pct = Math.min(100, Math.round((sub / FREE_KAZPOST_THRESHOLD) * 100));
    prog.hidden = false;
    prog.innerHTML = `
      <span class="delivery-progress-text">${
        rem > 0
          ? `Добавьте ещё на ${cart.money(rem)} для бесплатной Казпочты`
          : 'Бесплатная доставка Казпочтой активирована!'
      }</span>
      <div class="delivery-bar-track"><div class="delivery-bar-fill" style="width:${pct}%"></div></div>`;
  } else {
    prog.hidden = true;
    prog.innerHTML = '';
  }

  $('cartLines').innerHTML = rows.length
    ? rows
        .map((d) => {
          const optData = d.option !== undefined ? ` data-opt="${esc(d.option)}"` : '';
          const optLine = d.option ? `<span class="line-opt">${esc(d.option)}</span>` : '';
          return `<div class="line">
  <div class="line-main">
    ${d.p.image ? `<img class="line-thumb" src="${esc(d.p.image)}" alt="${esc(d.p.title)}" data-cart-open="${d.p.id}">` : ''}
    <div class="line-info">
      <b>${esc(d.p.title)}</b>
      ${optLine}
      <span class="line-sub">${cart.money(d.p.price)} × ${d.qty}</span>
    </div>
  </div>
  <div class="line-right">
    <span class="line-sum">${cart.money(d.p.price * d.qty)}</span>
    <div class="qty">
      <button type="button" data-dec="${d.p.id}"${optData} aria-label="Меньше">−</button>
      <span>${d.qty}</span>
      <button type="button" data-inc="${d.p.id}"${optData} aria-label="Больше">+</button>
    </div>
  </div>
</div>`;
        })
        .join('')
    : '<p class="empty-cart">Корзина пуста. Выберите товары в каталоге.</p>';

  const checkoutBox = $('checkoutBox');
  checkoutBox.hidden = rows.length === 0;

  // Promo UI state
  const appliedPromo = cart.getAppliedPromo();
  const promoAppliedEl = $('promoApplied');
  const promoFormEl = $('promoForm');
  const disc = cart.discount(all);
  if (appliedPromo) {
    promoFormEl.hidden = true;
    promoAppliedEl.hidden = false;
    const promoNote =
      disc > 0
        ? `${appliedPromo.code} · ${appliedPromo.label}`
        : `${appliedPromo.code} · нужен заказ от ${cart.money(appliedPromo.minSubtotal ?? 0)}`;
    promoAppliedEl.innerHTML = `<span>${esc(promoNote)}</span><button class="promo-remove" type="button" id="promoRemoveBtn" aria-label="Удалить промокод">×</button>`;
  } else {
    promoFormEl.hidden = false;
    promoAppliedEl.hidden = true;
    promoAppliedEl.innerHTML = '';
  }

  const discEl = $('cartDiscount');
  if (rows.length && disc > 0 && appliedPromo) {
    discEl.hidden = false;
    discEl.textContent = `Скидка (${appliedPromo.code}): −${cart.money(disc)}`;
  } else {
    discEl.hidden = true;
    discEl.textContent = '';
  }

  if (rows.length) {
    const fee = cart.deliveryFee(all);
    const deliveryNote =
      opts.delivery === 'pickup'
        ? 'Самовывоз · 0 ₸'
        : opts.delivery === 'courier'
          ? 'Курьер Яндекс · по тарифу'
          : fee === 0
            ? 'Казпочта · 0 ₸ (бесплатно)'
            : `Казпочта · ${cart.money(fee)}`;
    $('cartSub').textContent = deliveryNote;
    $('cartTotal').textContent = `Итого: ${cart.money(cart.total(all))}`;
  } else {
    $('cartSub').textContent = '';
    $('cartTotal').textContent = '';
  }

  const send = $<HTMLAnchorElement>('cartSend');
  send.href = rows.length ? cart.orderUrl(all) : '#';
  send.setAttribute('aria-disabled', String(!rows.length));
}

function getRelatedProducts(p: Product): Product[] {
  return all
    .filter((x) => x.id !== p.id)
    .sort((a, b) => {
      const score = (item: Product) =>
        (item.fandom && p.fandom && item.fandom === p.fandom ? 2 : 0) + (item.category === p.category ? 1 : 0);
      return score(b) - score(a);
    })
    .slice(0, 3);
}

function renderModalContent(p: Product) {
  const headTitle = document.getElementById('modalHeadTitle');
  if (headTitle) headTitle.textContent = p.category || 'О товаре';
  const photos = p.gallery && p.gallery.length > 0 ? p.gallery : p.image ? [p.image] : [];
  const safeIdx = Math.min(modalPhotoIdx, Math.max(0, photos.length - 1));
  const currentImg = photos[safeIdx];
  const fitClass = p.fit === 'contain' ? ' class="contain"' : '';

  const activeOpt = p.options && p.options.length > 0 ? modalSelectedOption ?? p.options[0] : undefined;
  const q = cart.qtyOf(p.id, activeOpt ?? '');
  const isFav = wishlist.has(p.id);

  const primaryAction =
    q > 0
      ? `<div class="stepper modal-stepper" role="group" aria-label="Количество в корзине">
          <button type="button" data-modal-dec="${p.id}" aria-label="Меньше">−</button>
          <span>${q} шт. в корзине</span>
          <button type="button" data-modal-inc="${p.id}" aria-label="Больше">+</button>
        </div>`
      : `<button class="btn" type="button" data-modal-add="${p.id}">Добавить в корзину</button>`;

  const thumbsHtml =
    photos.length > 1
      ? `<div class="modal-thumbs" role="group" aria-label="Ракурсы товара">
          ${photos
            .map(
              (src, idx) => `<button class="modal-thumb" type="button" data-photo-idx="${idx}" aria-pressed="${idx === safeIdx}">
                <img src="${esc(src)}" alt="${idx === 0 ? 'Основное фото' : 'Макро-детализация'}">
                <span>${idx === 0 ? 'Основное' : 'Макро'}</span>
              </button>`,
            )
            .join('')}
        </div>`
      : '';

  const optionsHtml =
    p.options && p.options.length > 0
      ? `<div class="modal-options">
          <span class="passport-label">${esc(p.optionLabel ?? 'Вариант')}</span>
          <div class="option-pills" role="group" aria-label="${esc(p.optionLabel ?? 'Вариант')}">
            ${p.options
              .map(
                (opt) => `<button class="opt-pill" type="button" data-select-opt="${esc(opt)}" aria-pressed="${opt === activeOpt}">${esc(opt)}</button>`,
              )
              .join('')}
          </div>
        </div>`
      : '';

  const related = getRelatedProducts(p);
  const relatedHtml =
    related.length > 0
      ? `<div class="modal-related">
          <span class="passport-label">Похожие товары</span>
          <div class="related-grid">
            ${related
              .map(
                (r) => `<button class="related-card" type="button" data-modal-open="${r.id}">
                  ${r.image ? `<img src="${esc(r.image)}" alt="${esc(r.title)}" loading="lazy">` : ''}
                  <span class="related-title">${esc(r.title)}</span>
                  <span class="related-price">${cart.money(r.price)}</span>
                </button>`,
              )
              .join('')}
          </div>
        </div>`
      : '';

  $('modalBody').innerHTML = `
    <div class="modal-grid">
      <div class="modal-gallery">
        <div class="art modal-art" id="modalArtStage">
          ${p.badge ? `<span class="hit">${esc(p.badge)}</span>` : ''}
          ${currentImg ? `<img${fitClass} src="${esc(currentImg)}" alt="${esc(p.title)}">` : ICONS.placeholder}
        </div>
        ${thumbsHtml}
      </div>
      <div class="modal-info">
        <div class="modal-meta">
          <span class="modal-cat">${esc(p.fandom || p.category)}</span>
          <span class="stock ${p.inStock ? 'ok' : 'wait'}">${p.inStock ? 'В наличии' : 'Под заказ'}</span>
        </div>
        <h3>${esc(p.title)}</h3>
        <div class="price">${cart.money(p.price)}</div>
        ${
          p.passport
            ? `<div class="passport-box">
                <span class="passport-label">Паспорт товара</span>
                <p class="passport-val">${esc(p.passport)}</p>
              </div>`
            : ''
        }
        ${optionsHtml}
        <div class="modal-bottom">
          <p class="modal-desc">Самовывоз сегодня на ул. Толе би, 124 (10:30–19:30), Яндекс Курьер по Алматы или бесплатная Казпочта от 20 000 ₸.</p>
          <div class="modal-actions">
            <div class="modal-action-row">
              ${primaryAction}
              <button class="btn secondary modal-icon-action" type="button" data-modal-fav="${p.id}" aria-pressed="${isFav}" aria-label="${isFav ? 'Убрать из избранного' : 'В избранное'}">${ICONS.heart}</button>
              <button class="btn secondary modal-icon-action" type="button" data-modal-share="${p.id}" aria-label="Скопировать ссылку на товар">${ICONS.share}</button>
            </div>
            <a class="btn secondary" target="_blank" rel="noopener" href="${askUrl(p, activeOpt)}">Уточнить наличие в WhatsApp</a>
          </div>
        </div>
      </div>
    </div>
    ${relatedHtml}`;
}

function syncScrollLock() {
  const modal = document.getElementById('productModal') as HTMLDialogElement | null;
  const locked = Boolean(modal?.open) || isCartOpen() || isFilterSheetOpen() || isWishlistOpen();
  const root = document.documentElement;
  if (locked) {
    const scrollbarW = Math.max(0, window.innerWidth - root.clientWidth);
    root.style.setProperty('--scrollbar-comp', `${scrollbarW}px`);
    root.classList.add('scroll-locked');
    document.body.classList.add('scroll-locked');
  } else {
    root.classList.remove('scroll-locked');
    document.body.classList.remove('scroll-locked');
    root.style.removeProperty('--scrollbar-comp');
  }
}

function openProductModal(id: number) {
  const p = all.find((x) => x.id === id);
  if (!p) return;
  modalProductId = id;
  modalPhotoIdx = 0;
  modalSelectedOption = p.options && p.options.length > 0 ? p.options[0] : undefined;
  recent.push(id);
  renderRecentViewed();
  renderModalContent(p);
  syncUrlState();
  const dialog = $<HTMLDialogElement>('productModal');
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $('modalBody').scrollTop = 0;
  syncScrollLock();
}

function syncAllViews() {
  renderCatalog();
  renderCart();
  renderWishlist();
  if (modalProductId !== null && $<HTMLDialogElement>('productModal').open) {
    const p = all.find((x) => x.id === modalProductId);
    if (p) renderModalContent(p);
  }
}

function setQuery(next: string, scrollToCatalog = false) {
  query = next;
  $<HTMLInputElement>('qInput').value = next;
  $('clearSearch').hidden = next.length === 0;
  $('searchKbd').hidden = next.length > 0 || document.activeElement === $('qInput');
  renderCatalog();
  window.clearTimeout(searchRecordTimer);
  if (next.trim().length >= 2) {
    searchRecordTimer = window.setTimeout(() => recordSearch(next), 900);
  }
  if (scrollToCatalog) {
    $('catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function isCartOpen(): boolean {
  return $('cart').classList.contains('open');
}

function setCartOpen(open: boolean) {
  if (open) setWishlistOpen(false);
  $('cart').classList.toggle('open', open);
  $('cart').setAttribute('aria-hidden', String(!open));
  $('cartBackdrop').classList.toggle('open', open);
  $('cartBackdrop').setAttribute('aria-hidden', String(!open));
  syncScrollLock();
}

function isWishlistOpen(): boolean {
  return $('wishlistSheet').classList.contains('open');
}

function setWishlistOpen(open: boolean) {
  if (open) setCartOpen(false);
  $('wishlistSheet').classList.toggle('open', open);
  $('wishlistSheet').setAttribute('aria-hidden', String(!open));
  $('wishlistBackdrop').classList.toggle('open', open);
  $('wishlistBackdrop').setAttribute('aria-hidden', String(!open));
  syncScrollLock();
}

function isFilterSheetOpen(): boolean {
  return $('filterSheet').classList.contains('open');
}

function setFilterSheetOpen(open: boolean) {
  $('filterSheet').classList.toggle('open', open);
  $('filterSheet').setAttribute('aria-hidden', String(!open));
  $('filterBackdrop').classList.toggle('open', open);
  $('filterBackdrop').setAttribute('aria-hidden', String(!open));
  syncScrollLock();
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const initial = saved === 'dark' || saved === 'light' ? saved : 'light';
  document.documentElement.dataset.theme = initial;
  const btn = $('themeBtn');
  const syncBtn = (t: string) => {
    btn.innerHTML = t === 'dark' ? ICONS.sun : ICONS.moon;
    btn.setAttribute('aria-label', t === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
  };
  syncBtn(initial);
  btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem(THEME_KEY, next);
    syncBtn(next);
  });
}

export function syncHeaderHeight() {
  const header = document.getElementById('siteHeader');
  if (!header) return;
  const h = Math.floor(header.getBoundingClientRect().height);
  if (h > 0 && h < 240) {
    document.documentElement.style.setProperty('--header-h', `${h}px`);
  }
}

function handleFilterPanelInteraction(container: HTMLElement) {
  container.addEventListener('change', (e) => {
    const target = e.target as HTMLInputElement;
    if (target.name === 'f-cat') {
      cat = CATEGORIES.some((x) => x.id === target.value) ? target.value : 'Все';
      renderCatalog();
    } else if (target.hasAttribute('data-filter-instock')) {
      onlyInStock = target.checked;
      renderCatalog();
    } else if (target.hasAttribute('data-filter-wishlist')) {
      onlyWishlist = target.checked;
      renderCatalog();
    } else if (target.dataset.badge) {
      const b = target.dataset.badge;
      if (target.checked) selectedBadges.add(b);
      else selectedBadges.delete(b);
      renderCatalog();
    } else if (target.dataset.fandom) {
      const f = target.dataset.fandom;
      if (target.checked) selectedFandoms.add(f);
      else selectedFandoms.delete(f);
      renderCatalog();
    }
  });

  container.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const toggleFandoms = target.closest<HTMLElement>('[data-toggle-fandoms]');
    if (toggleFandoms) {
      showAllFandoms = !showAllFandoms;
      renderCatalog();
      return;
    }
    const btn = target.closest<HTMLElement>('[data-price-bucket]');
    if (btn) {
      priceBucket = btn.dataset.priceBucket as PriceBucket;
      renderCatalog();
    }
  });
}

export function init(items: Product[]) {
  all = items;
  if (window.location.hash === '#') {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  const initialItemId = readInitialUrlState();

  $<HTMLInputElement>('qInput').value = query;
  $('clearSearch').hidden = query.length === 0;
  $('searchKbd').hidden = query.length > 0;
  $<HTMLSelectElement>('sortSelect').value = sortOrder;

  syncHeaderHeight();
  initTheme();
  renderCatalog();
  renderCart();
  renderWishlist();
  renderRecentViewed();

  if (initialItemId !== null) {
    openProductModal(initialItemId);
  }

  document.getElementById('brandLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  });

  $('catBar').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-cat]');
    if (b) {
      cat = CATEGORIES.some((x) => x.id === b.dataset.cat) ? b.dataset.cat! : 'Все';
      renderCatalog();
    }
  });

  const qInput = $<HTMLInputElement>('qInput');
  const popover = $('searchPopover');

  qInput.addEventListener('focus', () => {
    popover.hidden = false;
    $('searchKbd').hidden = true;
  });

  qInput.addEventListener('blur', () => {
    $('searchKbd').hidden = qInput.value.length > 0;
  });

  qInput.addEventListener('input', (e) => {
    setQuery((e.target as HTMLInputElement).value);
  });

  $('clearSearch').addEventListener('click', () => {
    setQuery('');
    qInput.focus();
  });

  $('clearRecentSearches').addEventListener('click', () => {
    recentSearches = [];
    saveRecentSearches();
    renderRecentSearches();
  });

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (!target.closest('#searchWrap')) {
      popover.hidden = true;
    }
    const qtag = target.closest<HTMLElement>('[data-qtag]');
    if (qtag) {
      const val = qtag.dataset.qtag ?? '';
      const next = query.toLowerCase() === val.toLowerCase() ? '' : val;
      cat = 'Все';
      popover.hidden = true;
      if (next) recordSearch(next);
      setQuery(next, true);
    }
  });

  handleFilterPanelInteraction($('desktopFiltersBody'));
  handleFilterPanelInteraction($('mobileFiltersBody'));

  $('quickInStock').addEventListener('change', (e) => {
    onlyInStock = (e.target as HTMLInputElement).checked;
    renderCatalog();
  });

  $('sortSelect').addEventListener('change', (e) => {
    sortOrder = (e.target as HTMLSelectElement).value as SortOrder;
    renderCatalog();
  });

  $('sidebarResetBtn').addEventListener('click', resetAllFilters);
  $('filterSheetResetBtn').addEventListener('click', resetAllFilters);
  $('filterApplyBtn').addEventListener('click', () => setFilterSheetOpen(false));
  $('openFiltersBtn').addEventListener('click', () => setFilterSheetOpen(true));
  $('filterClose').addEventListener('click', () => setFilterSheetOpen(false));
  $('filterBackdrop').addEventListener('click', () => setFilterSheetOpen(false));

  $('activeChips').addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    if (t.hasAttribute('data-clear-cat')) {
      cat = 'Все';
      renderCatalog();
    } else if (t.hasAttribute('data-clear-instock')) {
      onlyInStock = false;
      renderCatalog();
    } else if (t.hasAttribute('data-clear-wishlist')) {
      onlyWishlist = false;
      renderCatalog();
    } else if (t.dataset.clearBadge) {
      selectedBadges.delete(t.dataset.clearBadge);
      renderCatalog();
    } else if (t.hasAttribute('data-clear-price')) {
      priceBucket = 'all';
      renderCatalog();
    } else if (t.dataset.clearFandom) {
      selectedFandoms.delete(t.dataset.clearFandom);
      renderCatalog();
    } else if (t.hasAttribute('data-clear-query')) {
      setQuery('');
    } else if (t.hasAttribute('data-reset-all')) {
      resetAllFilters();
    }
  });

  window.addEventListener('resize', syncHeaderHeight, { passive: true });
  const siteHeader = document.getElementById('siteHeader');
  if (siteHeader && 'ResizeObserver' in window) {
    new ResizeObserver(syncHeaderHeight).observe(siteHeader);
  }

  // Scroll-to-top button visibility
  const scrollTopBtn = $('scrollTopBtn');
  window.addEventListener(
    'scroll',
    () => {
      scrollTopBtn.hidden = window.scrollY < 480;
    },
    { passive: true },
  );
  scrollTopBtn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Grid interactions
  $('grid').addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('#resetFilters')) {
      resetAllFilters();
      return;
    }
    const favBtn = target.closest<HTMLElement>('[data-fav]');
    if (favBtn) {
      e.stopPropagation();
      const id = Number(favBtn.dataset.fav);
      const item = all.find((x) => x.id === id);
      const added = wishlist.toggle(id);
      syncAllViews();
      if (item) showToast(added ? `В избранном: ${item.title}` : `Убрано из избранного`);
      return;
    }
    const addBtn = target.closest<HTMLElement>('[data-add]');
    if (addBtn) {
      const id = Number(addBtn.dataset.add);
      const item = all.find((x) => x.id === id);
      cart.add(id);
      syncAllViews();
      if (item) showToast(`Добавлено: ${item.title}`);
      return;
    }
    const incBtn = target.closest<HTMLElement>('[data-inc]');
    if (incBtn) {
      cart.change(Number(incBtn.dataset.inc), 1);
      syncAllViews();
      return;
    }
    const decBtn = target.closest<HTMLElement>('[data-dec]');
    if (decBtn) {
      cart.change(Number(decBtn.dataset.dec), -1);
      syncAllViews();
      return;
    }
    const openEl = target.closest<HTMLElement>('[data-open]');
    if (openEl) openProductModal(Number(openEl.dataset.open));
  });

  $('grid').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const target = e.target as HTMLElement;
      if (target.closest('[data-fav]')) return;
      const openEl = target.closest<HTMLElement>('[data-open]');
      if (openEl) {
        e.preventDefault();
        openProductModal(Number(openEl.dataset.open));
      }
    }
  });

  // Recently viewed interactions
  $('recentStrip').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-recent-open]');
    if (btn) openProductModal(Number(btn.dataset.recentOpen));
  });
  $('clearRecentBtn').addEventListener('click', () => {
    recent.clear();
    renderRecentViewed();
  });

  // Wishlist sheet interactions
  $('wishlistBtn').addEventListener('click', () => setWishlistOpen(!isWishlistOpen()));
  $('wishlistClose').addEventListener('click', () => setWishlistOpen(false));
  $('wishlistBackdrop').addEventListener('click', () => setWishlistOpen(false));

  $('wishlistLines').addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const delBtn = target.closest<HTMLElement>('[data-wish-del]');
    if (delBtn) {
      wishlist.remove(Number(delBtn.dataset.wishDel));
      syncAllViews();
      return;
    }
    const addBtn = target.closest<HTMLElement>('[data-wish-add]');
    if (addBtn) {
      const id = Number(addBtn.dataset.wishAdd);
      const item = all.find((x) => x.id === id);
      cart.add(id);
      syncAllViews();
      if (item) showToast(`Добавлено в корзину: ${item.title}`);
      return;
    }
    const openBtn = target.closest<HTMLElement>('[data-wish-open]');
    if (openBtn) {
      setWishlistOpen(false);
      openProductModal(Number(openBtn.dataset.wishOpen));
    }
  });

  $('wishlistFilterBtn').addEventListener('click', () => {
    onlyWishlist = true;
    setWishlistOpen(false);
    renderCatalog();
    $('catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('wishlistClearBtn').addEventListener('click', () => {
    wishlist.clear();
    onlyWishlist = false;
    syncAllViews();
  });

  // Quick-view modal interactions + swipe gallery
  const modal = $<HTMLDialogElement>('productModal');
  let touchStartX = 0;

  modal.addEventListener(
    'touchstart',
    (e) => {
      if ((e.target as HTMLElement).closest('#modalArtStage')) {
        touchStartX = e.changedTouches[0]?.clientX ?? 0;
      }
    },
    { passive: true },
  );

  modal.addEventListener(
    'touchend',
    (e) => {
      if (!touchStartX || modalProductId === null) return;
      const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX;
      touchStartX = 0;
      if (Math.abs(dx) < 40) return;
      const item = all.find((x) => x.id === modalProductId);
      const len = item?.gallery?.length ?? 0;
      if (!item || len < 2) return;
      modalPhotoIdx = (modalPhotoIdx + (dx < 0 ? 1 : len - 1)) % len;
      renderModalContent(item);
    },
    { passive: true },
  );

  $('modalClose').addEventListener('click', () => modal.close());
  modal.addEventListener('close', () => {
    modalProductId = null;
    syncUrlState();
    syncScrollLock();
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      const rect = modal.getBoundingClientRect();
      const outside =
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom;
      if (outside) {
        modal.close();
        return;
      }
    }
    const target = e.target as HTMLElement;

    const switchModal = target.closest<HTMLElement>('[data-modal-open]');
    if (switchModal) {
      openProductModal(Number(switchModal.dataset.modalOpen));
      return;
    }

    const photoBtn = target.closest<HTMLElement>('[data-photo-idx]');
    if (photoBtn && modalProductId !== null) {
      modalPhotoIdx = Number(photoBtn.dataset.photoIdx);
      const item = all.find((x) => x.id === modalProductId);
      if (item) renderModalContent(item);
      return;
    }

    const optBtn = target.closest<HTMLElement>('[data-select-opt]');
    if (optBtn && modalProductId !== null) {
      modalSelectedOption = optBtn.dataset.selectOpt;
      const item = all.find((x) => x.id === modalProductId);
      if (item) renderModalContent(item);
      return;
    }

    const favBtn = target.closest<HTMLElement>('[data-modal-fav]');
    if (favBtn) {
      const id = Number(favBtn.dataset.modalFav);
      const added = wishlist.toggle(id);
      syncAllViews();
      showToast(added ? 'Сохранено в избранном' : 'Убрано из избранного');
      return;
    }

    const shareBtn = target.closest<HTMLElement>('[data-modal-share]');
    if (shareBtn) {
      const url = `${window.location.origin}${window.location.pathname}?item=${shareBtn.dataset.modalShare}`;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(url).then(() => showToast('Ссылка на товар скопирована'));
      } else {
        showToast('Ссылка готова в адресной строке');
      }
      return;
    }

    const addBtn = target.closest<HTMLElement>('[data-modal-add]');
    if (addBtn) {
      const id = Number(addBtn.dataset.modalAdd);
      const item = all.find((x) => x.id === id);
      const opt = item?.options?.length ? modalSelectedOption ?? item.options[0] : undefined;
      cart.add(id, opt);
      syncAllViews();
      if (item) showToast(`Добавлено: ${item.title}${opt ? ` (${opt})` : ''}`);
      return;
    }
    const incBtn = target.closest<HTMLElement>('[data-modal-inc]');
    if (incBtn) {
      const id = Number(incBtn.dataset.modalInc);
      const item = all.find((x) => x.id === id);
      const opt = item?.options?.length ? modalSelectedOption ?? item.options[0] : undefined;
      cart.change(id, 1, opt);
      syncAllViews();
      return;
    }
    const decBtn = target.closest<HTMLElement>('[data-modal-dec]');
    if (decBtn) {
      const id = Number(decBtn.dataset.modalDec);
      const item = all.find((x) => x.id === id);
      const opt = item?.options?.length ? modalSelectedOption ?? item.options[0] : undefined;
      cart.change(id, -1, opt);
      syncAllViews();
    }
  });

  // Cart interactions & promo code
  $('cartLines').addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const openThumb = target.closest<HTMLElement>('[data-cart-open]');
    if (openThumb) {
      setCartOpen(false);
      openProductModal(Number(openThumb.dataset.cartOpen));
      return;
    }
    const t = target.closest<HTMLElement>('button');
    if (!t) return;
    const opt = t.dataset.opt;
    if (t.dataset.inc) cart.change(Number(t.dataset.inc), 1, opt);
    if (t.dataset.dec) cart.change(Number(t.dataset.dec), -1, opt);
    syncAllViews();
  });

  $('checkoutBox').addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.name === 'delivery') {
      cart.setDelivery(input.value as DeliveryMethod);
      renderCart();
    } else if (input.name === 'payment') {
      cart.setPayment(input.value as PaymentMethod);
      renderCart();
    }
  });

  $('promoForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $<HTMLInputElement>('promoInput');
    const status = $('promoStatus');
    const res = cart.applyPromo(input.value, all);
    status.hidden = false;
    status.textContent = res.message;
    status.classList.toggle('ok', res.ok);
    if (res.ok) {
      input.value = '';
      renderCart();
    }
  });

  $('checkoutBox').addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('#promoRemoveBtn')) {
      cart.clearPromo();
      $('promoStatus').hidden = true;
      renderCart();
      showToast('Промокод удалён');
    }
  });

  $('cartSend').addEventListener('click', (e) => {
    if ($('cartSend').getAttribute('aria-disabled') === 'true') e.preventDefault();
  });

  $('cartClear').addEventListener('click', () => {
    cart.clear();
    $('promoStatus').hidden = true;
    syncAllViews();
  });

  $('cartBtn').addEventListener('click', () => setCartOpen(!isCartOpen()));
  $('mobileDockBtn').addEventListener('click', () => setCartOpen(true));
  $('cartClose').addEventListener('click', () => setCartOpen(false));
  $('cartBackdrop').addEventListener('click', () => setCartOpen(false));

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement)?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if ((e.key === '/' && !isTyping) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      qInput.focus();
      qInput.select();
      return;
    }

    if (modal.open && modalProductId !== null && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const item = all.find((x) => x.id === modalProductId);
      const len = item?.gallery?.length ?? 0;
      if (item && len > 1) {
        e.preventDefault();
        modalPhotoIdx = (modalPhotoIdx + (e.key === 'ArrowRight' ? 1 : len - 1)) % len;
        renderModalContent(item);
      }
      return;
    }

    if (e.key === 'Escape') {
      popover.hidden = true;
      if (document.activeElement === qInput) qInput.blur();
      if (isCartOpen()) setCartOpen(false);
      if (isWishlistOpen()) setWishlistOpen(false);
      if (isFilterSheetOpen()) setFilterSheetOpen(false);
    }
  });
}
