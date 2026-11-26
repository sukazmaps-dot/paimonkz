export interface Product {
  id: number;
  title: string;
  category: string;
  fandom?: string;
  price: number;
  inStock: boolean;
  emoji?: string;
  image?: string;
  gallery?: string[];
  passport?: string;
  optionLabel?: string;
  options?: string[];
  badge?: string;
  fit?: 'cover' | 'contain';
  source?: string;
}

export interface CartLine {
  id: number;
  qty: number;
  option?: string;
}

export type DeliveryMethod = 'pickup' | 'courier' | 'kazpost';
export type PaymentMethod = 'kaspi_qr' | 'kaspi_red' | 'cash';

export interface PromoCodeDef {
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  minSubtotal?: number;
  label: string;
}

export interface CheckoutOptions {
  delivery: DeliveryMethod;
  payment: PaymentMethod;
  promoCode?: string;
}
