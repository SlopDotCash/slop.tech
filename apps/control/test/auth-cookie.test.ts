import { expect, test } from "vitest";
import { cookieValue } from "../src/auth.platform.ts";

test("cookieValue handles quoted, whitespace and empty-shadowed cookies", () => {
  expect(cookieValue("vc_review=abc123; theme=dark", "vc_review")).toBe("abc123");
  expect(cookieValue('vc_review="abc123"; theme=dark', "vc_review")).toBe("abc123");
  expect(cookieValue("vc_review = abc123", "vc_review")).toBe("abc123");
  expect(cookieValue("vc_review=; vc_review=abc123", "vc_review")).toBe("abc123");
  expect(cookieValue("vc_review; vc_review=abc123", "vc_review")).toBe("abc123");
  expect(cookieValue("theme=dark; vc_review=a%20b", "vc_review")).toBe("a b");
  expect(cookieValue("vc_review=abc=def", "vc_review")).toBe("abc=def");
  expect(cookieValue("theme=dark", "vc_review")).toBeUndefined();
  expect(cookieValue("vc_review=", "vc_review")).toBeUndefined();
  expect(cookieValue(undefined, "vc_review")).toBeUndefined();
});
