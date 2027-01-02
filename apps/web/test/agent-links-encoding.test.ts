import { expect, test } from "vitest";
import { agentLaunchers } from "../src/screens/public/agentLinks.ts";

test("every launcher prompt decodes back to the prompt text", () => {
  const { prompt, links } = agentLaunchers("build: a b", "https://slop.tech");
  for (const link of links) {
    const url = new URL(link.href);
    const carried = url.searchParams.get("text") ?? url.searchParams.get("q") ?? url.searchParams.get("prompt");
    expect(carried).toBe(prompt);
  }
});
