const link = (url: unknown): string | null => (typeof url === 'string' && /^https:\/\//.test(url) ? url : null);

/** Where to ask for help with a payment, when this build is told (VITE_SUPPORT_URL: a page, or a mailto: address). */
export function supportLink(env: Record<string, unknown> = import.meta.env): string | null {
  const url = env.VITE_SUPPORT_URL;
  return link(url) ?? (typeof url === 'string' && /^mailto:[^\s@]+@[^\s@]+$/.test(url) ? url : null);
}

/** The terms and privacy pages, when this build is told where they are (VITE_TERMS_URL, VITE_PRIVACY_URL). */
export function legalLinks(env: Record<string, unknown> = import.meta.env): { label: string; href: string }[] {
  return [{ label: 'Terms', href: link(env.VITE_TERMS_URL) }, { label: 'Privacy', href: link(env.VITE_PRIVACY_URL) }]
    .filter((l): l is { label: string; href: string } => l.href !== null);
}
