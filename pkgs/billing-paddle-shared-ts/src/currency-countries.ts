const EUROZONE = [
  'AT',
  'BE',
  'BG',
  'CY',
  'DE',
  'EE',
  'ES',
  'FI',
  'FR',
  'GR',
  'HR',
  'IE',
  'IT',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'PT',
  'SI',
  'SK',
] as const;

export const PADDLE_CURRENCY_COUNTRIES: Readonly<
  Record<string, readonly string[]>
> = {
  aud: ['AU'],
  brl: ['BR'],
  cad: ['CA'],
  eur: EUROZONE,
  gbp: ['GB'],
  inr: ['IN'],
  jpy: ['JP'],
  mxn: ['MX'],
  sgd: ['SG'],
  zar: ['ZA'],
};
