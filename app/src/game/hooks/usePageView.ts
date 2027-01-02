import { useEffect } from 'react';
import { trackPageView } from '../../services/analytics/matomo';

/** Counts each page a theme shows. */
export function usePageView(page: string): void {
  useEffect(() => trackPageView(page), [page]);
}
