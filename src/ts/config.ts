import type { PromoCodeDef } from './types';

export const WA_PHONE = '77084859010'; // WhatsApp магазина
export const DGIS_URL = 'https://2gis.kz/almaty/search/%D0%A2%D0%BE%D0%BB%D0%B5%20%D0%B1%D0%B8%20124';
export const KAZPOST_FEE = 1400;
export const FREE_KAZPOST_THRESHOLD = 20000;

export const PROMO_CODES: Record<string, PromoCodeDef> = {
  PAIMON10: {
    code: 'PAIMON10',
    type: 'percent',
    value: 10,
    label: '−10% на товары',
  },
  NEWBIE: {
    code: 'NEWBIE',
    type: 'percent',
    value: 5,
    label: '−5% на первый заказ',
  },
  ALMATY500: {
    code: 'ALMATY500',
    type: 'fixed',
    value: 500,
    minSubtotal: 10000,
    label: '−500 ₸ от 10 000 ₸',
  },
};
