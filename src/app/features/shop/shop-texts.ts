import { ApiLanguage, Currency } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';

export const LANGUAGE_TEXTS: Record<ApiLanguage, TextKey> = {
  RO: 'language.ro',
  EN: 'language.en',
};

export const CURRENCY_TEXTS: Record<Currency, TextKey> = { RON: 'shop.ron', EUR: 'shop.eur' };
