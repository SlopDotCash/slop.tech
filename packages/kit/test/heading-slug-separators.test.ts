import { expect, test } from "vitest";
import { slug } from "../src/headings.ts";

test("ordinary headings slugify as before", () => {
  expect(slug("Hello World")).toBe("hello-world");
  expect(slug("Story: Ship it")).toBe("ship-it");
});

test("separator runs collapse to one hyphen", () => {
  expect(slug("Hello  --  World!")).toBe("hello-world");
  expect(slug("- Hello -")).toBe("hello");
  expect(slug("A - B")).toBe("a-b");
});
