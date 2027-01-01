import { expect, test } from "vitest";
import { match, startReturn } from "../src/routes.ts";

const start = (search: string) => {
  const route = match("/start", search);
  if (!route) throw new Error("no start route");
  return startReturn(route);
};

test("single-valued start links are unchanged", () => {
  expect(start("?mode=in")).toMatchObject({ place: "start", mode: "in" });
  expect(start("?step=organization")).toMatchObject({ place: "start", step: "organization" });
});

test("duplicated mode, step and agent parameters are rejected", () => {
  expect(start("?mode=in&mode=in")).toBeUndefined();
  expect(start("?step=organization&step=organization")).toBeUndefined();
  expect(start("?agent=claude&agent=claude")).toBeUndefined();
});
