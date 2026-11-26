import '../css/base.css';
import '../css/layout.css';
import '../css/components.css';
import '../css/responsive.css';
import { loadProducts } from './api';
import { init, syncHeaderHeight } from './ui';

syncHeaderHeight();

loadProducts().then(({ items, source }) => {
  init(items);
  if (import.meta.env.DEV) console.info(`Источник товаров: ${source}`);
});
