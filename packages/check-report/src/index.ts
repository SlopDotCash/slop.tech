// spec/checks/index.md, "Checks declares its cross-area wires and read tool"
import { Schema } from "effect"

export const maxExpectations = 1024
export const ExpectationIndex = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: maxExpectations }))
export const AdditionalExpectations = Schema.Array(ExpectationIndex).check(Schema.isMinLength(1), Schema.isMaxLength(maxExpectations - 1))
export const coordinate = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 131073 }))
const Observation = Schema.Struct({
  database: Schema.optionalKey(Schema.Literals(["conflictKey", "column", "table", "bindings", "duplicate", "required", "reference", "syntax"])),
  request: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 4096 })),
  method: Schema.Literals(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]),
  status: Schema.Int.check(Schema.isBetween({ minimum: 100, maximum: 599 })),
})
const MissingOutcomes = Schema.Struct({
  expectation: ExpectationIndex,
  alsoMissing: Schema.optionalKey(AdditionalExpectations),
  method: Schema.Literals(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  status: Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 499 })),
}).check(Schema.makeFilter(({ expectation, alsoMissing }) => !alsoMissing ||
  alsoMissing.every((position, index, list) => position > (index === 0 ? expectation : list[index - 1]))))
export const ServerProbe = Schema.Union([Observation, Schema.Struct({
  check: Schema.Literals(["assertion", "order"]),
  at: Schema.Struct({ line: coordinate, column: coordinate }),
  last: Schema.optionalKey(Observation),
  unseen: Schema.optionalKey(AdditionalExpectations),
  expectation: Schema.optionalKey(ExpectationIndex),
}), MissingOutcomes, Schema.Struct({
  check: Schema.Literal("disabled"),
  at: Schema.Struct({ line: coordinate, column: coordinate }),
}), Schema.Struct({
  check: Schema.Literals(["import", "syntax", "name", "type", "readback", "sharing", "wait", "ambiguous", "forward"]),
  at: Schema.optionalKey(Schema.Struct({ line: coordinate, column: coordinate })),
})])

const databaseGuidance = {
  conflictKey: "The app tries to prevent duplicate records, but the database has no matching uniqueness rule.",
  column: "The app asked for a field that does not exist in the database.",
  table: "The app tried to use a table that has not been created.",
  bindings: "The app sent the wrong number of values for a database operation.",
  duplicate: "A value that must be unique is already in use. Handle the conflict without overwriting the saved record.",
  required: "The app left out a required value when saving a record.",
  reference: "The app tried to save a link to a record that does not exist.",
  syntax: "The database could not understand the query.",
}

const journeyGuidance = {
  assertion: "The app returned a different result than the check expected. Compare the behavior with the plan.",
  order: "The list has all the expected items but they appear in a different order.",
  import: "The app check could not load an import. Use installed modules and the supplied request and browser helpers.",
  syntax: "The app check could not parse code or data. Check the module syntax and the response format before reading JSON.",
  name: "The app check used an undefined name. Check its imports and the parameters passed to the check.",
  type: "The app check used a value or method it could not call. Use request(path, init) for HTTP and site.page for browser actions.",
  sharing: "Verify the saved change in a second browser. After saving on site.page, use await site.open(), sign in if needed and check that the page reads the result through the planned GET.",
  readback: "The browser saved a change but never read it back. Reload after the save, then check that the page fetches and shows the saved result.",
  forward: "The test browser could not send a request. Check how the test delays and forwards actions.",
  ambiguous: "The browser found several matches for a single step. Use distinct values for separate actions and check the intended item.",
  disabled: "The control stayed disabled. Check for a required field, a missing selection or data that never finished loading.",
  wait: "The browser timed out waiting for a step. Check the control name and the result the page should show.",
}

/** @throws {never} */
export function describeProbe(probe: typeof ServerProbe.Type, database: boolean) {
  if ("check" in probe) {
    const last = "last" in probe ? probe.last : undefined
    return `${journeyGuidance[probe.check]} See server/check.mjs${probe.at ? ` at line ${probe.at.line}, column ${probe.at.column}` : ""}.` +
      (last ? ` Last request ${last.request} (${last.method}, HTTP ${last.status}).` : "")
  }
  if ("expectation" in probe) {
    return probe.alsoMissing ? `${1 + probe.alsoMissing.length} backend checks did not reach their expected results. The first is check ${probe.expectation} (${probe.method}, HTTP ${probe.status}). Review the missing outcomes in Plan.`
      : `Backend check ${probe.expectation} in the plan never reached the expected result (${probe.method}, HTTP ${probe.status}). Check the route and the scenario in server/check.mjs.`
  }
  return database && probe.database ? `${databaseGuidance[probe.database]} Request ${probe.request} (${probe.method}, HTTP ${probe.status}).`
    : `Backend check failed after request ${probe.request} (${probe.method}, HTTP ${probe.status}). Check the response and the expected result in server/check.mjs.`
}
