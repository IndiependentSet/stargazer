import { denoDeps } from '../_shared/deno.ts';
import { handleSync } from '../_shared/sync.ts';

Deno.serve(request => handleSync(request, denoDeps));
