import type { CartLine, CheckoutOptions, DeliveryMethod, PaymentMethod, Product, PromoCodeDef } from './types';
import { FREE_KAZPOST_THRESHOLD, KAZPOST_FEE, PROMO_CODES, WA_PHONE } from './config';

const CART_KEY = 'paimon_cart_v15';
const CHECKOUT_KEY = 'paimon_checkout_v1';

function readLines(): CartLine[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((x): x is CartLine => typeof x?.id === 'number' && typeof x?.qty === 'number' && x.qty > 0);
  } catch {
    return [];
  }
}

function readCheckout(): CheckoutOptions {
  try {
    const raw = JSON.parse(localStorage.getItem(CHECKOUT_KEY) ?? '{}');
    const delivery: DeliveryMethod =
      raw.delivery === 'courier' || raw.delivery === 'kazpost' ? raw.delivery : 'pickup';
    const payment: PaymentMethod =
      raw.payment === 'kaspi_red' || raw.payment === 'cash' ? raw.payment : 'kaspi_qr';
    const promoCode =
      typeof raw.promoCode === 'string' && PROMO_CODES[raw.promoCode.toUpperCase()]
        ? raw.promoCode.toUpperCase()
        : undefined;
    return { delivery, payment, promoCode };
  } catch {
    return { delivery: 'pickup', payment: 'kaspi_qr' };
  }
}

let lines: CartLine[] = readLines();
let checkout: CheckoutOptions = readCheckout();

const saveLines = () => localStorage.setItem(CART_KEY, JSON.stringify(lines));
const saveCheckout = () => localStorage.setItem(CHECKOUT_KEY, JSON.stringify(checkout));

export const money = (n: number) => n.toLocaleString('ru-RU') + ' ₸';
export const count = () => lines.reduce((s, l) => s + l.qty, 0);

export function qtyOf(id: number, option?: string): number {
  if (option !== undefined) {
    return lines.find((x) => x.id === id && (x.option ?? '') === option)?.qty ?? 0;
  }
  return lines.filter((x) => x.id === id).reduce((s, x) => s + x.qty, 0);
}

export function add(id: number, option?: string) {
  const norm = option || undefined;
  const l = lines.find((x) => x.id === id && (x.option ?? undefined) === norm);
  if (l) l.qty++;
  else lines.push(norm ? { id, qty: 1, option: norm } : { id, qty: 1 });
  saveLines();
}

export function change(id: number, d: number, option?: string) {
  const norm = option || undefined;
  const l =
    option !== undefined
      ? lines.find((x) => x.id === id && (x.option ?? undefined) === norm)
      : lines.find((x) => x.id === id);
  if (!l) return;
  l.qty += d;
  if (l.qty <= 0) lines = lines.filter((x) => x !== l);
  saveLines();
}

export function clear() {
  lines = [];
  saveLines();
}

export function getCheckout(): CheckoutOptions {
  return { ...checkout };
}

export function setDelivery(delivery: DeliveryMethod) {
  checkout.delivery = delivery;
  saveCheckout();
}

export function setPayment(payment: PaymentMethod) {
  checkout.payment = payment;
  saveCheckout();
}

export function getAppliedPromo(): PromoCodeDef | null {
  if (!checkout.promoCode) return null;
  return PROMO_CODES[checkout.promoCode] ?? null;
}

export function applyPromo(rawCode: string, all: Product[]): { ok: boolean; message: string } {
  const code = rawCode.trim().toUpperCase();
  if (!code) return { ok: false, message: 'Введите промокод' };
  const def = PROMO_CODES[code];
  if (!def) return { ok: false, message: 'Промокод не найден' };
  const sub = subtotal(all);
  if (def.minSubtotal && sub < def.minSubtotal) {
    return { ok: false, message: `Действует при заказе от ${money(def.minSubtotal)}` };
  }
  checkout.promoCode = def.code;
  saveCheckout();
  return { ok: true, message: `Промокод ${def.code} применён (${def.label})` };
}

export function clearPromo() {
  checkout.promoCode = undefined;
  saveCheckout();
}

export function detailed(all: Product[]) {
  return lines.flatMap((l) => {
    const p = all.find((x) => x.id === l.id);
    return p ? [{ p, qty: l.qty, option: l.option }] : [];
  });
}

export const subtotal = (all: Product[]) => detailed(all).reduce((s, d) => s + d.p.price * d.qty, 0);

export function discount(all: Product[]): number {
  const promo = getAppliedPromo();
  if (!promo) return 0;
  const sub = subtotal(all);
  if (promo.minSubtotal && sub < promo.minSubtotal) return 0;
  if (promo.type === 'percent') return Math.round((sub * promo.value) / 100);
  return Math.min(sub, promo.value);
}

export function freeDeliveryRemaining(all: Product[]): number {
  return Math.max(0, FREE_KAZPOST_THRESHOLD - subtotal(all));
}

export function deliveryFee(all: Product[]): number {
  if (checkout.delivery !== 'kazpost') return 0;
  return subtotal(all) >= FREE_KAZPOST_THRESHOLD ? 0 : KAZPOST_FEE;
}

export const total = (all: Product[]) => Math.max(0, subtotal(all) - discount(all)) + deliveryFee(all);

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  kaspi_qr: 'Kaspi QR',
  kaspi_red: 'Kaspi Red (рассрочка)',
  cash: 'Перевод / Наличные',
};

export function orderUrl(all: Product[]): string {
  const rows = detailed(all).map((d, i) => {
    const optPart = d.option ? ` [${d.option}]` : '';
    return `${i + 1}. ${d.p.title}${optPart} × ${d.qty} — ${money(d.p.price * d.qty)}`;
  });

  const fee = deliveryFee(all);
  const deliveryText =
    checkout.delivery === 'pickup'
      ? 'Самовывоз (ул. Толе би, 124 — бесплатно)'
      : checkout.delivery === 'courier'
        ? 'Курьер по Алматы (Яндекс — по тарифу)'
        : fee === 0
          ? `Казпочта по Казахстану (бесплатно от ${money(FREE_KAZPOST_THRESHOLD)})`
          : `Казпочта по Казахстану (+${money(fee)})`;

  const disc = discount(all);
  const promo = getAppliedPromo();
  const linesOut = ['Привет, Paimon! Хочу оформить заказ:', ...rows, ''];
  if (disc > 0 && promo) {
    linesOut.push(`Промокод: ${promo.code} (−${money(disc)})`);
  }
  linesOut.push(
    `Получение: ${deliveryText}`,
    `Оплата: ${PAYMENT_LABELS[checkout.payment]}`,
    `Итого: ${money(total(all))}${checkout.delivery === 'courier' ? ' + доставка Яндекс' : ''}`,
  );
  return `https://wa.me/${WA_PHONE}?text=${encodeURIComponent(linesOut.join('\n'))}`;
}
