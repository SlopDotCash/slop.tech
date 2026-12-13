// spec/models/index.md, "Story: Record every model call"
import { expect, it } from "vitest";
import { buyerCost, replyOf, tallyEnd, tallyFeed, tallyStart } from "../src/completions.vibe";

it('keeps the provider charge through a streamed reply (spec/models/index.md, "Story: Record every model call")', () => {
  const first = tallyFeed(tallyStart, 'data: {"id":"req_1","usage":{"prompt_tokens":10,"completion_tokens":2,"buyer_cost_micro":3}}\n');
  const last = tallyEnd(tallyFeed(first, 'data: {"usage":{"prompt_tokens":10,"completion_tokens":3}}\ndata: [DONE]\n'));
  expect(last.usage.buyerCostMicro).toBe(3);
  expect(replyOf(last).usage).toMatchObject({ buyer_cost_micro: 3 });
});

it('distinguishes an explicit zero receipt from missing or malformed cost (spec/models/index.md, "Story: Record every model call")', () => {
  expect(buyerCost(0)).toBe(0);
  for (const invalid of [undefined, null, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER]) expect(buyerCost(invalid)).toBeUndefined();
  const unknown = tallyEnd(tallyFeed(tallyStart, '{"usage":{"prompt_tokens":10,"completion_tokens":2}}'));
  expect(unknown.usage.buyerCostMicro).toBeUndefined();
  expect(replyOf(unknown).usage).not.toHaveProperty("buyer_cost_micro");
});
