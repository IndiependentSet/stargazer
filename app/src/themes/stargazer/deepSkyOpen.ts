/* Deep Sky is not a mode yet: a preview of it opens from Tonight only in a build made with VITE_DEEP_SKY=true
   (.env.local or the host's settings, e.g. a preview deployment). Its skies are built on the device and nothing is
   saved, so it needs no database. */
export const DEEP_SKY_OPEN: boolean = import.meta.env.VITE_DEEP_SKY === 'true';
