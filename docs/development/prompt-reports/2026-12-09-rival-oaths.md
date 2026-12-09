# One turn before the Duskpress oath expires

## Prompt

Continue developing Theandril toward 1.0.

## Delivered

Victory now shows up to three known rival clients whose oaths will expire next. Each entry opens the corresponding realm in the diplomacy ledger. A player can inspect the public term, wait for independence and negotiate, or review who would answer a declaration of war. The review includes threatened trade income and direct supply agreements. A new enemy joining is the condition for the extra confirmation. [Victory calendar](../2026-12-09-rival-oaths/oath-calendar.png) · [Desktop](../2026-12-09-rival-oaths/duskpress-war-1440.png) · [Phone](../2026-12-09-rival-oaths/duskpress-war-390.png)

Import the [Duskpress position](../2026-12-09-rival-oaths/duskpress.theandril) to play either branch. Ashen can declare on turn 139 and go to war with both Duskpress and its patron, Reedbound Council. Reedbound’s trade with Ashen is currently worth four coin per realm each turn. Waiting until turn 140 opens a peaceful route. For a subsidy of forty and tribute of three per turn, Duskpress signs with Ashen through turn 180. The generated position uses seed 74, Tiny Continents, Standard pace, four major realms and four city-states. [Reproduction from seed](../2026-12-09-rival-oaths/capture-duskpress.ts) · [Resulting agreements and wars](../2026-12-09-rival-oaths/duskpress.json)

## Changed

- The simulation shares declaration blockers and defensive obligations between the order and the optional player forecast. Current contact governs direct declarations. Old border reports and public obligations can inform diplomacy while the land stays hidden. The worker requests the forecast for player campaigns. [Declaration](../../../packages/sim/src/warfare.ts) · [Ally and patron calls](../../../packages/sim/src/alliances.ts) · [Observation](../../../packages/sim/src/simulation.ts) · [Worker](../../../apps/web/src/simulation.worker.ts)
- Realm affairs and map diplomacy use the same declaration controls. The Victory calendar links to an encounter inside the affairs dialog. [Encounters](../../../apps/web/src/diplomacy.tsx) · [Victory](../../../apps/web/src/progression.tsx) · [Window navigation](../../../apps/web/src/main.tsx)
- Trade save validation now recognizes the interval between the declaration and the next collection. It checks the pair’s recorded war start turn and still rejects an agreement that has survived a previous round at war. Rules and save format remain at 83. [Validator](../../../packages/sim/src/trade.ts) · [Regression](../../../packages/sim/src/trade.test.ts) · [Original failure](../2026-12-09-rival-oaths/trade-test-before.log)

## Verified

- Typecheck, lint, the production build, 2,425 unit tests and 57 campaign tests passed. [Typecheck](../2026-12-09-rival-oaths/typecheck.log) · [Lint](../2026-12-09-rival-oaths/lint.log) · [Build](../2026-12-09-rival-oaths/build.log) · [Unit](../2026-12-09-rival-oaths/unit.log) · [Campaigns](../2026-12-09-rival-oaths/campaigns.log)
- Two new desktop and phone journeys exercised both decisions and recovered the same hashes as the headless branches after reloading. Eighteen existing diplomacy, trade, Unification and map journeys passed. One additional journey exercised the production bundle with development hooks absent. It navigated from Victory to Duskpress, declared war, saved and restored, checked Duskpress had left the calendar and read the trade settlement in the journal. [Decision journeys](../2026-12-09-rival-oaths/journeys.log) · [Existing journeys](../2026-12-09-rival-oaths/gameplay.log) · [Built game](../2026-12-09-rival-oaths/production.log)
- Across two generated saves with 28 total seats, 222 declaration forecasts matched the command. Of those, 75 were legal, with 23 new defenders. Removing the forecast field reproduced the original observation. The largest serialized increment was 1,093 bytes for a seat. The medians of seat-level paired observation-time differences were +0.025 ms and +0.011 ms for the eight- and twenty-seat positions. These timings exclude message serialization and rendering. [Measurement script](../2026-12-09-rival-oaths/measure-forecasts.ts) · [Results](../2026-12-09-rival-oaths/forecasts.json)
- The turn-139 war produced its original event sequence and hash `62ecea8e`. Reloading now gives that same hash. Closing the round with no intervening AI orders reproduces the original turn-140 hash `e7e50ce6`, including both trade-ended notices. The peaceful player continuation restored at `9bd15d86`. [Before](../2026-12-09-rival-oaths/before-war-save.json) · [After](../2026-12-09-rival-oaths/war-save.json) · [Peaceful branch](../2026-12-09-rival-oaths/duskpress.json)
- All three twelve-realm headline runs for seed 20260905 matched the December 4 measurements in every recorded field except elapsed time. Standard ended at turn 213, Long at 305 and Epic at 389. All three winners built the Hearth Exchange. [Current results](../2026-12-09-rival-oaths/pacing.json) · [Prior Standard](../2026-12-04-distant-envoys/standard.json) · [Prior Long](../2026-12-04-distant-envoys/long.json) · [Prior Epic](../2026-12-04-distant-envoys/headline.json)

## Limits and follow-up

The player can contest an expiring oath. Whether autonomous patrons can turn similar opportunities into enough pledged hearths for a Unification bid remains open. With every seat under ordinary AI control from the same Duskpress position, no realm sent it an offer from turn 139 through turn 152. Compare this window with other natural expiries before changing courtship frequency or pricing. The three pacing runs cover one seed per pace. [Autonomous comparison](../2026-12-09-rival-oaths/independent-duskpress.json) · [Earlier twelve-realm shortfall](../2026-12-04-distant-envoys/sable-coalition.md)

This local change advances M1 diplomacy and the save/load portion of M0. All fifteen release gates remain open. The working tree and the [developer dispatch draft](../../updates/drafts/2026-12-09-rival-oaths.md) remain unpublished.
