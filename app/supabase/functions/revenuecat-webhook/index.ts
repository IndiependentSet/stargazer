import { denoDeps } from '../_shared/deno.ts';
import { handleWebhook } from '../_shared/webhook.ts';

Deno.serve(request => handleWebhook(request, denoDeps));
