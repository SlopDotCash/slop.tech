import { expect, test } from "vitest";
import { canonical } from "../src/routes.ts";

const at = { pathname: "/org1/proj1/chat", search: "", hash: "#runs" };

test("the smallest finite age still wins", () => {
  expect(canonical(at, { running: [{ thread: "thr_a", minutes: 9 }, { thread: "thr_b", minutes: 5 }] }))
    .toContain("/chat/thr_b");
});

test("NaN and negative ages do not shadow a real run", () => {
  expect(canonical(at, { running: [{ thread: "thr_a", minutes: Number.NaN }, { thread: "thr_b", minutes: 5 }] }))
    .toContain("/chat/thr_b");
  expect(canonical(at, { running: [{ thread: "thr_a", minutes: -3 }, { thread: "thr_b", minutes: 5 }] }))
    .toContain("/chat/thr_b");
});
