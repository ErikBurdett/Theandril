# Envoys beyond sight · December 4, 2026

## Prompt

Continue toward 1.0. The previous twelve-realm Long campaign showed Rimehorn had the coin to seek another client but could see no eligible hearth center. This checkpoint asks whether a court can use its own exploration to contact a willing partner. [Previous investigation](2026-12-04-coalition-terms.md)

## Delivered

| Importable position | Player decision |
| --- | --- |
| [Morrow Spore’s envoy, turn 78](../2026-12-04-distant-envoys/distant-envoy.theandril) | Morrow Spore sent an envoy on turn 77 after reading two hearths in old Ashen border reports. You actually hold four. Open **What wants a decision**. Take the 40-coin subsidy and pledge your four hearths until turn 118, or refuse and keep your independence. [Offer in the built game](../2026-12-04-distant-envoys/morrow-envoy.png) |
| [Send your own envoy, turn 149](../2026-12-03-coalition-terms/coalition-campaign.theandril) | Open **Realm affairs** and find Cinder March. Your reports record five distinct hearths and none of its town centers are in sight. Offer 40 coin, three tribute and forty turns. Cinder March accepts before turn 150. Reimport to court Ossary instead. Its envoys first attend to peace and Ossary signs on turn 151. [Cinder March](../2026-12-04-distant-envoys/envoy-1440.png) · [Ossary on a phone](../2026-12-04-distant-envoys/envoy-390.png) |

Both starts are unedited positions from generated campaigns. The second was retained before this change and can now use its existing border memory. Canceling a draft returns focus to the offer control. Pending terms survive saving and restoring. A refusal names both realms in the recent journal and in the finished history tome when the underlying record identifies both parties. The raw technical archive keeps the original notices.

## Changed

- The simulation counts distinct hearth IDs in a faction’s own observed borders. Seeing several plots of one hearth counts once. A town in sight is reported separately. Conflicting banners leave the town out of both estimates. Hidden destruction or capture may make a report stale until exploration refreshes it. Reads reveal no new realm, location or live ownership. [Observation decision](../../architecture/0119-patronage-border-reports.md) · [Fog regressions](../../../packages/sim/src/territory.test.ts)
- A patron with pledged support, enough coin and the minimum supporting hearths can court a realm identified only by reports when it has exhausted eligible smaller partners in sight. The reports distinguish candidates. They contribute no support themselves. Each recipient answers under the existing rules. [Planner](../../../packages/ai/src/diplomacy.ts) · [Realm affairs](../../../apps/web/src/diplomacy.tsx)
- A participant’s journal joins the two matching stored notices into a named refusal. A one-sided record falls back to its surviving text. The tome uses the recorded response and recipient copies to name the parties once. [Journal presentation](../../../packages/sim/src/clients.ts) · [History](../../../packages/chronicle/src/index.ts) · [Refusal regression](../2026-12-04-distant-envoys/refusal-and-tome.log)

## Generated results

The primary comparison uses standard-size maps, twelve major realms, zero city-states and seeds 20260905–07 at each pace. Every row compares the previous checkpoint with the same seed and pace under the new policy. All nine new campaigns ended by Prosperity and submitted zero invalid orders. The previous batch had eight Prosperity victories and one Attunement victory. None of these campaigns opened a Unification bid. [Prior batch](../2026-12-03-coalition-terms/policy-nine.json) · [Standard](../2026-12-04-distant-envoys/standard.json) · [Long](../2026-12-04-distant-envoys/long.json) · [Epic](../2026-12-04-distant-envoys/headline.json)

| Pace | Seed ending | Victory turn, before → after | Distant envoys signed / sent | Largest simultaneous client roster, before → after |
| --- | ---: | ---: | ---: | ---: |
| Standard | 905 | 220 → 213 | 4 / 9 | 2 → 2 |
| Standard | 906 | 181 → 180 | 3 / 8 | 2 → 2 |
| Standard | 907 | 202 → 202 | 3 / 9 | 2 → 2 |
| Long | 905 | 282 → 305 | 14 / 21 | 3 → 4 |
| Long | 906 | 295 → 278 | 11 / 16 | 2 → 3 |
| Long | 907 | 291 → 276 | 10 / 16 | 2 → 3 |
| Epic | 905 | 354 → 389 | 21 / 31 | 3 → 4 |
| Epic | 906 | 348 → 325 | 10 / 21 | 2 → 3 |
| Epic | 907 | 358 → 339 | 11 / 18 | 2 → 4 |

Across the nine games, 87 distant offers were accepted, 53 were declined and nine went unanswered. Average simultaneous oaths worldwide rose from 1.96 to 3.07. In the Long campaign Rimehorn regained a former client after Morrow Spore’s previous term expired on turn 118. It declined Rimehorn on turn 125 and signed on turn 135. On turn 154 Sable Steppe had 29 of the 45 hearths needed for a bid, including 23 supplied by its clients. [Rimehorn’s old and new partners](../2026-12-04-distant-envoys/rimehorn-long.json) · [Envoys and answers in all three Long campaigns](../2026-12-04-distant-envoys/long.json)

The separate Standard opening-screen sample added eight city-states and used the ordinary AI land-planning window. Ten of fourteen distant offers were accepted. The largest patron grew from three clients to four. Saltwind won by Prosperity on turn 217, compared with 228. Masking the new observation field reproduced the previous terminal hash `116612a0`. [Generated course](../2026-12-04-distant-envoys/player.json) · [Comparison](../2026-12-04-distant-envoys/player-before.json) · [Playback and capture](../2026-12-04-distant-envoys/trace-campaign.ts)

At its strongest share on turn 154, Sable Steppe held its capital and 7,916 coin. Its court had reports of three Reedbound hearths. In the full diagnostic, Reedbound held five and Cinder March held four. They were the only two realms free to receive a new offer. Even if both had signed immediately, Sable would have reached only 38 of 45. On turn 164 it signed the Ashen Compact just as Iron Covenant’s seven-hearth oath expired. This case makes expansion, competing political ties and the timing of oaths the next design question. The hidden counts are diagnostic and never shown to the AI. [Turn-by-turn explanation](../2026-12-04-distant-envoys/sable-coalition.md) · [Sable’s court and the world at turn 154](../2026-12-04-distant-envoys/sable-long.json) · [Reproduction](../2026-12-04-distant-envoys/trace-sable.ts)

## Verified

- TypeScript, ESLint, 2,420 unit tests, 57 campaign tests and a forced production build passed. Targeted simulation regressions cover hidden razing, returning sight, contradictory border records and old saves. [Typecheck](../2026-12-04-distant-envoys/typecheck.log) · [Lint](../2026-12-04-distant-envoys/lint.log) · [Unit](../2026-12-04-distant-envoys/unit.log) · [Campaigns](../2026-12-04-distant-envoys/campaigns.log) · [Build](../2026-12-04-distant-envoys/build.log) · [Fog](../2026-12-04-distant-envoys/fog-tests.log)
- The generated turn-149 campaign has 87 towns, 266 armies and twenty seats. Across 320 alternating full AI views per implementation, median observation time measured 2.35 ms before and 2.38 ms after. The extra serialized faction data cost 88–198 bytes per observer. Removing the new field yielded identical views and the game hash stayed fixed. [Benchmark](../2026-12-04-distant-envoys/observation.json)
- Nineteen covering Chromium journeys passed, including a complete generated watch campaign with replay. Three additional journeys in the production bundle covered both answers to Morrow Spore and the previous Mire Courts offer. On turn 78, agreeing raised the treasury from 167 to 207 coin. Refusing held it at 167 and recorded the named decision. The T149 desktop and phone journeys verify the pending offer across reload, eventual consent and unchanged exploration when the offer is sent, with no town center of the chosen realm in sight. [Production journeys](../2026-12-04-distant-envoys/production.log) · [Covering journeys](../2026-12-04-distant-envoys/gameplay.log) · [Focused player journeys](../2026-12-04-distant-envoys/player-verified-stable.log)
- A generated four-realm Short campaign ended on turn 53. Its 1,002 orders and 3,161 events survived export, import and replay. Two real refusals in a separate partial archive retained four raw notices and yielded two named lines in the tome. [Chronicle benchmark](../2026-12-04-distant-envoys/history-benchmark.json) · [Archive tests](../2026-12-04-distant-envoys/history.log)

## Limits and follow-up

The two extra Epic seeds ended 25 and 11 turns below the 350–400 target. The headline seed ended within the band at 389. The batch also lost the previous Standard Attunement outcome. No victory prices, assertion bounds or timeouts were adjusted. Human playtesting, multiplayer acceptance and organic Unification remain open.

The first browser runs exposed an incorrect assumption about when Ossary would answer, an invalid scouting position in the authored visibility variant, and interruptions while the development server reloaded changed modules. The final cases follow the actual three-round negotiation and use an unoccupied, passable approach. The tsx CLI also hit a local IPC socket collision starting one parallel pacing process. Starting that measurement with the installed Node tsx loader completed it. The production build retains its large-chunk warning. [Initial journeys](../2026-12-04-distant-envoys/player-journey.log) · [Integration run](../2026-12-04-distant-envoys/player-journey-final.log) · [CLI startup](../2026-12-04-distant-envoys/headline.log)

Local rules/save 83 working tree based on `e3f3931`. The new planner can choose different future orders when an existing save is continued. The downloadable positions are snapshots without a complete command history from turn one. No publication, deployment or gate closure. [Release criteria](../../../DEFINITION_OF_DONE.md) · [Local dispatch](../../updates/drafts/2026-12-04-distant-envoys.md)
