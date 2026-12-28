import { useEffect, useState } from 'react';
import { chapterAccess, nightAccess } from '../../../../domain/access';
import { CHAPTERS } from '../../../../domain/campaign';
import type { AppState } from '../../../../game/useAppState';
import { offerFromSearch, withoutOffer } from './offerLink';
import type { Offer } from './offers';
import { useShop, type Shop } from './useShop';

/** the pages an offer can lead to */
type Target = 'offer' | 'archive' | 'voyage' | 'rush' | 'me';

export interface Offers<Route extends string> {
  shop: Shop;
  /** the offer page's offer, and the page its Back returns to */
  at: { offer: Offer; from: Route } | null;
  /** the past night open */
  night: number | null;
  openNight: (day: number) => void;
  /** the only way an offer opens; nothing happens when there is none to make */
  offer: (offer: Offer, from: Route) => void;
  /** it is theirs: on to what they came for */
  after: (offer: Offer) => void;
  /** a flight has landed on this world: its offer, when it has still to be bought. The first moment out of play. */
  arrivedAt: (chapter: number, from: Route) => void;
}

/* Which offer is open and where it leads, for the theme's root. `home` is the page the game opens on: an offer carried
   through a Google sign-in opens over it once the server has answered, and never over anything else (it may be play). */
export function useOffers<Route extends string>(app: Pick<AppState, 'access' | 'purchase' | 'session'>, route: Route, home: Route, go: (to: Target) => void): Offers<Route> {
  const shop = useShop(app.access);
  const [at, setAt] = useState<Offers<Route>['at']>(null);
  const [night, setNight] = useState<number | null>(null);
  const [carried, setCarried] = useState(() => offerFromSearch(window.location.search));
  useEffect(() => {
    const clean = withoutOffer(window.location.href);
    if (clean !== window.location.href) window.history.replaceState(window.history.state, '', clean);
  }, []);

  const offer = (o: Offer, from: Route) => {
    if (!shop.canOffer(o.key)) return;
    app.purchase.close();   // a fresh start, unless a payment is under way: then the page shows that instead
    setAt({ offer: o, from }); go('offer');
  };
  /* a night in the address is anybody's to write: it is offered as itself only when the archive has it, locked */
  if (carried && app.access.status !== 'loading' && !(carried.why === 'night' && shop.archiveLoading)) {
    setCarried(null);
    const real = carried.why !== 'night' || nightAccess(shop.access, carried.day, app.session.day, shop.archiveDays) === 'locked';
    if (route === home && shop.canOffer(carried.key)) { setAt({ offer: real ? carried : { key: 'plus', why: 'archive' }, from: home }); go('offer'); }
  }
  const openNight = (day: number) => { setNight(day); go('archive'); };
  return {
    shop, at, night, openNight, offer,
    after: o => { if (o.why === 'night') openNight(o.day); else go(o.key === 'voyage' ? 'voyage' : o.why === 'rush' ? 'rush' : 'me'); },
    arrivedAt: (chapter, from) => { if (chapterAccess(shop.access, CHAPTERS[chapter]) === 'locked') offer({ key: 'voyage', why: 'arrived' }, from); },
  };
}
