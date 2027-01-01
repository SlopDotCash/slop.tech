import { expect, test } from "vitest";
import { prepareEgressMeasure } from "../src/metering.ts";

test("HEAD reports zero egress regardless of method case", async () => {
  await expect(prepareEgressMeasure(new Response("hello"), "HEAD", false).bytes).resolves.toBe(0);
  await expect(prepareEgressMeasure(new Response("hello"), "head", false).bytes).resolves.toBe(0);
});

test("ordinary responses still report declared length", async () => {
  const response = new Response("hello", { headers: { "content-length": "5" } });
  await expect(prepareEgressMeasure(response, "GET", false).bytes).resolves.toBe(5);
});
