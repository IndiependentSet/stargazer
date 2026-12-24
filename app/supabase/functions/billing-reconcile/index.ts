import { denoDeps } from '../_shared/deno.ts';
import { handleReconcile } from '../_shared/reconcile.ts';

Deno.serve(request => handleReconcile(request, denoDeps));
