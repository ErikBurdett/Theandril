# Trade agreements between realms (rules/save 83) — 2026-11-01

Design: [ADR 0118](../../architecture/0118-trade-agreements.md).

## What changed

- `packages/sim/src/trade.ts`: the offer and agreement records, the three
  commands (`proposeTrade`, `respondTrade`, `endTrade`) with their
  objections and acceptance blockers, `tradeCoin`, `advanceTrade` (the
  turn's coin to both parties; offers expiring; agreements ending by term,
  war or a vanished realm), `observeTrade`, `assertNoTrade`,
  `validateTrade`. `simulation.ts` creates, dispatches, advances and
  observes it; `types.ts` carries the register and the commands; `save.ts`:
  save 83, the register appended last, every v75–v82 envelope loading with
  none through one wrapper, older envelopes stripped of it, sealing
  refused with any offer or agreement, validation; version plumbing in
  `rules.ts`, chronicle, persistence and `scripts/measure-pacing.ts`.
- `packages/ai/src/trade.ts`: `answerTrade` (accept when nothing blocks,
  refuse otherwise, before the turn's other work) and `proposeTrade`
  (every ten turns to the known realm at peace with the most hearths in
  sight); `index.ts` wires both beside the alliance planners.
- `apps/web/src/diplomacy.tsx`: a trade-offers section with accept and
  refuse, and on each realm's row the agreement with its coin and an end
  button, a pending offer, or the proposal with the realm's quote.
- Tests: `packages/sim/src/trade.test.ts` (objections, the offer seen by
  both parties with its blocker, acceptance and the public agreement, the
  exact coin each round against the same round without it, the same round
  from a save, early ending remembered, war ending it, the limit and
  expiry, validation, nothing under rules 82, sealing refused, a v82
  envelope loading with none), `packages/ai/src/trade.test.ts`,
  `tests/gameplay/trade.spec.ts` (accept from Realm affairs, read the
  agreement and the journal, the treasury after the turn); the sim
  version pins.

## Checks and results

| Check | Result |
| --- | --- |
| `pnpm typecheck`, `pnpm lint` | pass ([log](typecheck-lint.log)) |
| `pnpm test:unit` | November run had 2,384 passes and seven failures ([log](tests-unit.log)) |
| `pnpm test:campaigns` | 57 passed ([log](tests-campaigns.log)) |
| `pnpm measure:pacing headline standard long` | Epic 378, Standard 222, Long 299. Prosperity won each course ([log](pacing-after.log), [json](pacing-after.json)) |
| seeds 20260906 and 20260907 | Epic 354/343, Standard 181/202, Long 296/278. Prosperity won all six ([log](pacing-seeds.log), [json](pacing-seeds.json)) |
| proxies | Epic 309 and 433, Long 316, Standard 197 ([log](pacing-proxies.log), [json](pacing-proxies.json)) |
| `pnpm build` | Passed ([log](build.log)) |
| covering journeys: trade (new), alliances, diplomacy | Seven passed ([log](browser-covering.log); screenshots under `browser-results/`) |
| `@scale` chronicles journey, alone | One passed. The rules 83 chronicle ended on turn 53 ([log](browser-chronicles.log)) |

## What the tests found first

The November unit run failed six synthetic historical-save migrations and one pre-survey-memory fixture. Each started with modern state and retained the empty trade register when constructing an older envelope. The older schemas rejected the unexpected field. On December 3 the fixture projections verified the register was empty and omitted it for the historical format. The focused save, sight and trade files then passed all 33 tests. [Focused rerun](../2026-12-03-first-hearth/legacy-fixtures.log)

## Known limits

- The coin is a flat sum with no route, road, port, good or interception;
  the AI offers to whoever has the most hearths in sight, not to whoever
  would pay most.
