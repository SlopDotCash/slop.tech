// spec/checks/index.md, "Story: Check every change"
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { RuleEvidenceList } from "@vc/kit";
import { Schema } from "effect";
import { expect, it } from "vitest";
import { applicationVerificationSource } from "../src/index.ts";

const file = "spec/seats/index.md";
const story = "Reserve a seat";
const invariant = "A reservation has a ticket";
const goal = "A seat can be reserved";
const source = `# Seats

## Story: ${story}

> I want to keep my ticket.

### Seat records

\`\`\`quint
type Seat = { reserved: bool, ticket: bool }
pure val initial = { reserved: false, ticket: false }
\`\`\`

### ${invariant}

\`\`\`quint
pure def alwaysTicket(s: Seat): bool = s.reserved implies s.ticket
\`\`\`

### ${goal}

\`\`\`quint
pure def reserve(s: Seat): Seat = { reserved: true, ticket: true }
pure def sometimesReserved(s: Seat): bool = s.reserved
\`\`\`
`;

const row = (stage: string, summary: string, where = file) => ({ stage, summary, where, detail: "", ok: true });
const phases = ["generation", "simulation", "replay", "types", "proof", "tests", "explore"].map(phase => ({ phase, ok: true }));
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(RuleEvidenceList));

it('reports only the rules reached by the checked module (spec/checks/index.md, "Story: Check every change"; spec/checks/index.md, "A run finds each rule broken, held on traces or held by proof, and a rule it did not reach keeps its last finished state")', () => {
  const cwd = mkdtempSync(join(tmpdir(), "slop-rules-"));
  try {
    mkdirSync(join(cwd, "spec/seats"), { recursive: true });
    writeFileSync(join(cwd, file), source);
    const verify = (rows: readonly unknown[], results = phases, sha?: string) => decode(execFileSync(process.execPath, ["--input-type=module"], {
      cwd, encoding: "utf8", input: `import fs from "node:fs"
        import { spawnSync } from "node:child_process"
        ${applicationVerificationSource}
        const evidence = await ruleEvidence(${JSON.stringify(resolve(import.meta.dirname, "../../.."))}, ${JSON.stringify(rows)}, ${JSON.stringify(results)}, ${JSON.stringify(sha)})
        process.stdout.write(JSON.stringify(evidence ?? []))`,
    }));
    const model = row("model", `${file}: 1 transitions, 1 always, 1 sometimes`);
    const simulation = row("always", "no rule broken in 1000 simulated traces");
    const witness = row("sometimes", "sometimesReserved is reachable");
    const replay = row("replay", "generated TypeScript agrees with Quint on 10 traces: every state, and 2 definitions evaluated on them");
    const proof = row("proof", "seats.ts: all 3 obligations proved for all states and inputs", "seats.ts");
    const checked = [model, simulation, witness, replay];
    const expected = (state: string, goalState = "tested") => [{ file, story, body: "I want to keep my ticket.", rules: [
      { title: invariant, state }, { title: goal, state: goalState },
    ] }];
    const successful = verify([...checked, proof]);
    expect(successful).toMatchObject(expected("proved"));
    const accepted = "seats.ts: 3 obligations, of which 1 are simulated only (accepted) and the rest proved for all states and inputs";
    expect(verify([...checked, { ...proof, summary: accepted }])).toMatchObject(expected("tested"));
    expect(verify(checked, phases.slice(0, 3))).toMatchObject(expected("tested"));
    expect(verify([...checked, proof], [...phases.slice(0, 3), { phase: "types", ok: false }])).toMatchObject(expected("tested"));
    expect(verify([...checked, { ...proof, where: "other.ts" }])).toMatchObject(expected("tested"));
    const unproved = { ...proof, ok: false, summary: "seats.ts: 1 of 3 obligations not proved" };
    expect(verify([...checked, unproved], [...phases.slice(0, 4), { phase: "proof", ok: false }])).toMatchObject(expected("tested"));
    expect(verify([model, simulation, replay, proof])).toMatchObject(expected("proved", "unchecked"));
    writeFileSync(join(cwd, file), source.replace("I want to keep my ticket.", "界".repeat(11_000)));
    expect(verify([...checked, proof])).toEqual([]);
    writeFileSync(join(cwd, file), source.replace("alwaysTicket(s: Seat): bool =", "alwaysTicket(s: Seat): bool =" + " ".repeat(33_000)));
    const compact = verify([...checked, proof]);
    expect(compact).toMatchObject(expected("proved"));
    expect(compact[0].rules[0]).not.toHaveProperty("quint");
    writeFileSync(join(cwd, file), source);
    const unchecked = expected("unchecked", "unchecked");
    const mismatch = row("model", `${file}: 1 transitions, 2 always, 1 sometimes`);
    expect(verify([mismatch, simulation, witness, replay, proof])).toMatchObject(unchecked);
    expect(verify([model, simulation, witness, { ...replay, where: "spec/other.md" }, proof])).toMatchObject(unchecked);
    expect(verify(checked, [...phases.slice(0, 2), { phase: "replay", ok: false }])).toMatchObject(unchecked);

    writeFileSync(join(cwd, file), source.replace("pure def sometimesReserved(s: Seat): bool = s.reserved",
      'pure def leadsToReserved(s: Seat, later: Seat): bool = s.reserved or later.reserved\npure val fair_reserve = "weak"'));
    const temporal = [
      row("model", `${file}: 1 transitions, 1 always, 1 leadsTo`),
      row("always", simulation.summary + ", and no fair run that stops or loops in 100 of them breaks a `leadsTo` rule (0 loops found) · bounded simulation, up to 20 steps, seed 1 · fairness reserve=weak · deadlines none · sampled choices default domains"),
      replay,
    ];
    const scope = " · bounded simulation separately checks leadsToReserved with fairness reserve=weak";
    const scoped = (summary: string) => verify([...temporal, { ...proof, summary }]);
    expect(scoped(proof.summary + scope)).toMatchObject(expected("proved", "tested"));
    expect(scoped(proof.summary + scope.replace("weak", "strong"))).toMatchObject(expected("tested"));
    expect(scoped(proof.summary + scope.replace("leadsToReserved", "leadsToOther"))).toMatchObject(expected("tested"));
    expect(scoped(proof.summary + " · assumed laws lawOther" + scope)).toMatchObject(expected("tested"));
    expect(scoped(accepted + scope)).toMatchObject(expected("tested"));

    writeFileSync(join(cwd, "spec/prices.md"), "# Prices\n\n### Costs agree\n\n```quint\npure def lawPrice(n: int): bool = n == n\n```\n");
    writeFileSync(join(cwd, file), source.replace("type Seat", 'import prices.* from "../prices"\ntype Seat'));
    const lemma = row("proof", "prices.ts: all 1 obligations proved for all states and inputs", "prices.ts");
    const reference = { ...proof, summary: proof.summary + " · referenced proof lemmas prices.ts#lawPrice" };
    expect(verify([...checked, reference, lemma])).toMatchObject(expected("proved"));
    expect(verify([...checked, reference])).toMatchObject(expected("tested"));
    expect(verify([...checked, reference, { ...lemma, summary: lemma.summary + " · assumed laws lawTax" }])).toMatchObject(expected("tested"));
    expect(verify([...checked, { ...reference, summary: reference.summary + "Wrong" }, lemma])).toMatchObject(expected("tested"));
    rmSync(join(cwd, "spec/prices.md"));

    writeFileSync(join(cwd, file), source.replace("ticket: true", "ticket: false"));
    const key = (title: string) => `Story: ${story} / ${title}`;
    const cite = (title: string) => `"${key(title)}" (${file}:${source.split("\n").indexOf("### " + title) + 1})`;
    const broken = {
      ...row("always", `a reachable state breaks ${cite(invariant)}: fix the model, or add the rule that forbids this trace`),
      ok: false, detail: `the last event is ${cite(goal)}; it has no guard`,
      rules: [invariant, goal].map(title => ({ file, key: key(title) })),
    };
    const failed = verify([model, broken], [phases[0], { phase: "simulation", ok: false }]);
    expect(failed).toMatchObject(expected("failing", "unchecked"));
    expect(failed[0].rules[0].hash).not.toBe(successful[0].rules[0].hash);

    writeFileSync(join(cwd, file), source.replace("type Seat", 'import machine as M from "../machine"\ntype Seat'));
    execFileSync("git", ["init", "-q"], { cwd });
    const revision = "a".repeat(40);
    expect(verify([...checked, proof], phases, revision)).toEqual([]);
    execFileSync("git", ["add", "--", file], { cwd });
    expect(verify([...checked, proof], phases, revision)).toMatchObject(expected("proved"));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
