import { vi } from "vitest";
import type { SqlDriver } from "@vc/kit";
import type { D1DatabaseLike } from "../src/db.vibe";
import { serverRegistrar } from "../src/registration.vibe";

interface Pilot {
  readonly db: D1DatabaseLike;
  readonly org: string;
  readonly endpoint: string;
  readonly namespace: string;
  readonly store: SqlDriver;
}

export function pilotFixture({ db, org, endpoint, namespace, store }: Pilot) {
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/cloudflare$/.test(endpoint)) throw new Error("Expected a local Cloudflare twin");
  const accountId = "00000000000000000000000000000001";
  const registrant = {
    email: "pilot@example.com", phone: "+1.4155550112",
    postal_info: {
      name: "Pilot Owner", organization: "Example Pilot",
      address: { street: "22 Pilot Street", city: "San Francisco", state: "CA", postal_code: "94105", country_code: "US" },
    },
  };
  const config = {
    accountId, testOrg: org, token: "cf_twin_token", contact: JSON.stringify(registrant), sandboxToken: undefined,
    origin: "https://slop.tech", stripeApi: "https://api.stripe.com", stripeKey: "rk_live_twin", stripeWebhook: "whsec_twin",
  };
  const connect = (overrides: Partial<Parameters<typeof serverRegistrar>[2]> = {}) => serverRegistrar(db, { org, store }, { ...config, ...overrides });
  const registrar = connect();
  const upstream = globalThis.fetch;
  const transport = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const { origin, pathname } = new URL(request.url);
    if (origin === new URL(endpoint).origin) return upstream(input, init);
    if (origin !== "https://api.cloudflare.com" || !pathname.startsWith(`/client/v4/accounts/${accountId}/registrar/`) ||
        request.headers.get("authorization") !== "Bearer cf_twin_token" || request.redirect !== "manual") throw new Error("Unexpected registrar request");
    const headers = new Headers(request.headers);
    headers.set("x-vibestack-namespace", namespace);
    return upstream(endpoint + pathname.replace("/registrar/", "/registrar-sandbox/"), { ...init, headers, redirect: "manual" });
  });
  return {
    registrar, config, registrant, connect,
    /** @throws {never} */
    close: () => transport.mockRestore(),
  };
}
