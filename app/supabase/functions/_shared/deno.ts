import type { Deps } from './deps.ts';

/** The real world. The one shared file that needs Deno: only the index.ts files import it. */
export const denoDeps: Deps = {
  fetch: (url, init) => fetch(url, init),
  env: name => Deno.env.get(name),
  now: () => Date.now(),
  log: (level, message, fields) => console[level](JSON.stringify({ message, ...fields })),
};
