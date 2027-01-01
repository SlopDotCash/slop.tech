import { expect, test } from "vitest";
import { match } from "../src/routes.ts";

test("ordinary parameters still match", () => {
  expect(match("/org1/proj1/chat")?.params).toMatchObject({ org: "org1", project: "proj1" });
});

test("dot segments are not bound as parameters", () => {
  expect(match("/..")).toBeUndefined();
  expect(match("/org1/../chat")).toBeUndefined();
  expect(match("/org1/./chat")).toBeUndefined();
});
