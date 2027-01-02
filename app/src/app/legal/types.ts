export type Lang = 'it' | 'en';

/** A paragraph, or a bulleted list. */
export type Block = string | string[];
export interface LegalText { title: string; intro: string; sections: { heading: string; body: Block[] }[] }
export interface LegalDoc { id: 'privacy' | 'terms'; text: Record<Lang, LegalText> }
