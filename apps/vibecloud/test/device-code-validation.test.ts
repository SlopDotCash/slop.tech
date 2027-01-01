import { expect, test } from "vitest";
import { requestDeviceCode } from "../src/client.ts";

function fetcher(device: Record<string, unknown>): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    const payload = url.includes(".well-known")
      ? {
          issuer: "https://slop.tech/auth",
          device_authorization_endpoint: "https://slop.tech/auth/device",
          token_endpoint: "https://slop.tech/auth/token",
          registration_endpoint: "https://slop.tech/auth/register",
        }
      : device;
    return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

const valid = {
  device_code: "device-123", user_code: "USER-123",
  verification_uri: "https://slop.tech/device", expires_in: 600, interval: 7,
};

test("accepts a well-formed device code response unchanged", async () => {
  const result = await requestDeviceCode("https://slop.tech", { clientId: "client-1", fetchImpl: fetcher(valid) });
  expect(result.deviceCode).toBe("device-123");
  expect(result.expiresIn).toBe(600);
  expect(result.interval).toBe(7);
});

test("rejects blank codes and defaults non-positive timings", async () => {
  await expect(requestDeviceCode("https://slop.tech", {
    clientId: "client-1", fetchImpl: fetcher({ ...valid, device_code: "   " }),
  })).rejects.toThrow();
  const result = await requestDeviceCode("https://slop.tech", {
    clientId: "client-1", fetchImpl: fetcher({ ...valid, expires_in: -5, interval: 0 }),
  });
  expect(result.expiresIn).toBe(900);
  expect(result.interval).toBe(5);
});
