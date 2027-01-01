import { expect, test } from "vitest";
import { consentRedirect, type ConsentRequest } from "../src/screens/public/consentReturn.ts";

const request: ConsentRequest = {
  kind: "review", query: "", person: "per_test" as ConsentRequest["person"],
  clientId: "client", scopes: [], callback: "https://example.com/cb?a=1&b=2", state: "s1",
};
const issuer = "https://slop.tech";

test("the same parameters in another order are accepted", () => {
  const url = "https://example.com/cb?b=2&code=abc&state=s1&iss=https%3A%2F%2Fslop.tech&a=1";
  expect(consentRedirect(request, true, url, issuer)).toBe(url);
});

test("changed or extra parameters are still refused", () => {
  const changed = "https://example.com/cb?b=3&a=1&code=abc&state=s1&iss=https%3A%2F%2Fslop.tech";
  const extra = "https://example.com/cb?b=2&a=1&c=3&code=abc&state=s1&iss=https%3A%2F%2Fslop.tech";
  expect(consentRedirect(request, true, changed, issuer)).toBeUndefined();
  expect(consentRedirect(request, true, extra, issuer)).toBeUndefined();
});
