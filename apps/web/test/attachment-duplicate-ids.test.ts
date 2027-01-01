import { expect, test } from "vitest";
import { validateAttachmentBatch } from "../src/attachments.ts";

const note = (id: string) => ({ id, name: "notes.txt", mimeType: "text/plain", bytes: 12 });

test("distinct attachment ids are accepted", () => {
  const result = validateAttachmentBatch([note("att-1"), note("att-2")]);
  expect(result.ok).toBe(true);
});

test("duplicate attachment ids are rejected", () => {
  const twice = validateAttachmentBatch([note("att-1"), note("att-1")]);
  expect(twice.ok).toBe(false);
  if (!twice.ok) expect(twice.reason).toBe("duplicate-file");
});
