import { customerState, mergeStates, type CustomerState } from './billing.ts';
import { call, RATE_LIMITED, ServiceError, type Deps } from './deps.ts';

const API = 'https://api.revenuecat.com/v1/subscribers/';

async function read(deps: Deps, key: string, user: string, sandbox: boolean, warn: (message: string) => void): Promise<CustomerState> {
  const answer = await call(deps, API + encodeURIComponent(user), {
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', 'X-Is-Sandbox': String(sandbox) },
  });
  if (!answer.ok) throw new ServiceError(`RevenueCat answered ${answer.status}`, answer.status === 429 ? RATE_LIMITED : null);
  return customerState(await answer.json(), deps.now(), warn);
}

/** A customer's state now. Asked once per environment, because RevenueCat's SDK says which one it is in with
    `X-Is-Sandbox` and we could not check whether the answer depends on it: if it doesn't, the two are the same.
    Which environment an entitlement belongs to is read from its purchase, never from which question found it. */
export async function fetchCustomerState(deps: Deps, key: string, user: string): Promise<CustomerState> {
  const said = new Set<string>();
  const warn = (message: string) => {
    if (!said.has(message)) deps.log('warn', message, { user });
    said.add(message);
  };
  const [production, sandbox] = await Promise.all([read(deps, key, user, false, warn), read(deps, key, user, true, warn)]);
  return mergeStates(production, sandbox);
}
