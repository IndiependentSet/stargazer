/* Who answers for the players' data, and the few facts the privacy and terms pages, the sign-in cards and the tests share. */

/** Fill these two in before the pages go live: until then they read as placeholders and the pages carry a "draft" notice. */
export const CONTROLLER = {
  name: '[NOME E COGNOME]',
  email: '[EMAIL PRIVACY]',
};

/** a value still to be filled in */
export const isPlaceholder = (value: string): boolean => /^\[.*\]$/.test(value);
export const LEGAL_DRAFT: boolean = Object.values(CONTROLLER).some(isPlaceholder);

export const SITE_HOST = 'asterlit.app';
/** Italy's age for agreeing to an online service by yourself (Codice privacy, art. 2-quinquies). */
export const MIN_AGE = 14;
export const PRIVACY_URL = '/privacy.html';
export const TERMS_URL = '/terms.html';
/** when the texts last changed, year-month-day */
export const LEGAL_UPDATED = '2027-01-01';
