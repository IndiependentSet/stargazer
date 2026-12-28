/* The playground can be opened to anyone, with no sign-in and no database, so gameplay changes can be tried by
   whoever has the link. It's a build-time choice (VITE_OPEN_PLAYGROUND=true in .env.local or the host's settings),
   never a URL flag. Safe either way: the playground makes every sky on the device and saves nothing, and the
   database's own checks are the lock on everything that writes. */
export const PLAYGROUND_OPEN: boolean = import.meta.env.VITE_OPEN_PLAYGROUND === 'true';
