// spec/checks/index.md, "Checks declares its cross-area wires and read tool"
import { Schema } from "effect"

export const ExpectationIndex = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 128 }))
export const AdditionalExpectations = Schema.Array(ExpectationIndex).check(Schema.isMinLength(1), Schema.isMaxLength(127))
export const coordinate = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 131073 }))
const Observation = Schema.Struct({
  database: Schema.optionalKey(Schema.Literals(["conflictKey", "column", "table", "bindings", "duplicate", "required", "reference", "syntax"])),
  request: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  method: Schema.Literals(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]),
  status: Schema.Int.check(Schema.isBetween({ minimum: 100, maximum: 599 })),
})
export const ServerProbe = Schema.Union([Observation, Schema.Struct({
  check: Schema.Literals(["assertion", "order"]),
  at: Schema.Struct({ line: coordinate, column: coordinate }),
  last: Schema.optionalKey(Observation),
  expectation: Schema.optionalKey(ExpectationIndex),
}), Schema.Struct({
  expectation: ExpectationIndex,
  alsoMissing: Schema.optionalKey(AdditionalExpectations),
  method: Schema.Literals(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  status: Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 499 })),
}), Schema.Struct({
  check: Schema.Literal("disabled"),
  at: Schema.Struct({ line: coordinate, column: coordinate }),
}), Schema.Struct({
  check: Schema.Literals(["import", "syntax", "name", "type", "readback", "sharing", "wait", "ambiguous"]),
  at: Schema.optionalKey(Schema.Struct({ line: coordinate, column: coordinate })),
})])
