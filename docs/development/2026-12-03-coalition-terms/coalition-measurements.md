# What happened to Rimehorn’s coalition

On turn 89 of the twelve-realm Long campaign on seed 20260905, Rimehorn held six hearths directly. Cinder March backed it with four, Morrow Spore with five and Saltwind with five. It needed 41. All three clients fulfilled their original twenty-turn oaths. Cinder’s term ended on turn 90, Morrow’s on 98, and Saltwind’s on 109. Morrow also lost one hearth on turn 92. By turn 109 all fourteen pledged hearths had fallen away, while the world had grown from 60 to 63 hearths. [Baseline observations](rimehorn-before.json)

Rimehorn had ample coin to seek another agreement. On turn 96, its next scheduled opportunity to court, it had 1,398 coin and could see none of its neighbors’ hearths. At its next two opportunities, turns 106 and 116, it saw hearths belonging only to Mire Courts, a realm already bound by patronage. The trace distinguishes the actual holdings backing a bid from the hearths the patron can presently see when it chooses an envoy’s destination. [Reproduction](trace-rimehorn.ts)

Under the new planner Cinder received the original twenty-turn offer. Morrow and Saltwind signed for forty turns and remained under oath on turn 109, backing Rimehorn with nine hearths. When Morrow’s term ended on 118, Mire Courts joined and Rimehorn held twelve pledged hearths. Saltwind eventually won by Prosperity in both campaigns. The new course ended on turn 282 and the previous one on turn 299. [New observations](rimehorn-after.json)

| Turn | Directly held, before / after | Pledged, before / after | Required, before / after |
| --- | --- | --- | --- |
| 89 | 6 / 6 | 14 / 14 | 41 / 41 |
| 90 | 6 / 6 | 10 / 10 | 41 / 41 |
| 98 | 6 / 6 | 5 / 9 | 41 / 41 |
| 109 | 6 / 6 | 0 / 9 | 43 / 43 |
| 118 | 6 / 6 | 0 / 12 | 43 / 43 |

## Results across nine matched campaigns

| Measure | Earlier planner | Coalition policy |
| --- | ---: | ---: |
| Voluntary twenty-turn oaths | 236 | 185 |
| Voluntary forty-turn oaths | 0 | 40 |
| Imposed subject bonds | 1 | 2 |
| Bonds that reached the end of their term | 213 | 196 |
| Bonds still active at victory | 24 | 31 |
| Elapsed bond-turns | 4,492 | 4,943 |
| Elapsed campaign rounds | 2,544 | 2,522 |

Across the nine campaigns, the average number of active bonds worldwide rose from 1.77 to 1.96 per round, an 11% increase. Eight of the nine matched cases had a higher average. The peak number of simultaneous clients under any one patron stayed the same in each matched pair. Every bond that ended ran to term. Neither batch opened a Unification bid. Prosperity won all nine earlier campaigns and eight of the new campaigns, with Attunement winning the ninth. [Earlier campaigns](baseline-nine.json) · [Coalition policy campaigns](policy-nine.json)

## A campaign with the opening screen’s seats

A separate Standard campaign on the same seed used twelve major realms and eight city-states on Continents. Under the earlier planner, Glass Tide won by Prosperity on turn 235. Under the coalition policy, Saltwind won by Prosperity on turn 228. Both games reached victory without a refused command or a Unification bid. [Earlier campaign](player-campaign-before.json) · [Coalition policy campaign](player-campaign.json)

| Measure | Earlier planner | Coalition policy |
| --- | ---: | ---: |
| Twenty-turn / forty-turn voluntary oaths | 43 / 0 | 26 / 11 |
| Imposed subject bonds | 1 | 1 |
| Simultaneous clients under the largest patron | 2 | 3 |
| Bonds active at victory | 6 | 8 |
| Elapsed bond-turns | 836 | 842 |
| Best observed backing, including pledged hearths | Iron Covenant, 20 of 63 required | Morrow Spore, 22 of 61 required |

Mire Courts offered the player a forty-turn oath on turn 149 in the new campaign. The generated save captures that choice before the player acts. [Playable save](coalition-campaign.theandril) · [Campaign script](player-campaign.ts)

## Reproducing the comparison

The headless pacing cases generate twelve major realms with the pacing script’s default of zero city-states. The same AI plans, commands, capture decisions and battle autoresolutions drive the specific-realm trace. Only the trace recorder reads the hidden distribution of its clients’ hearths. It samples immediately before Rimehorn’s planning pass on turns 65 through 125, then continues the campaign to victory so the terminal hash can be matched. The baseline diagnostic used a temporary copy of the working AI package made before the policy changed. Its runtime differs from the new planner only in `packages/ai/src/diplomacy.ts`. The old file is the exact content at `e3f3931` with SHA-256 `6a2be7b383a07e9d2eefa0a09459f3b04629e3409d882a2ea450187d0e31316d`.

From a copy of the working rules 83 checkout, the commands below reproduce the new measurements. A second, isolated copy with the earlier AI file reproduces the baseline. The simulated Long terminal hashes are `f9ca838d` before and `8c5a1616` after.

```sh
./node_modules/.bin/tsx docs/development/2026-12-03-coalition-terms/trace-rimehorn.ts > /tmp/rimehorn.json
./node_modules/.bin/tsx scripts/measure-pacing.ts headline standard long --seeds=20260905,20260906,20260907 --json=/tmp/coalition-nine.json
```

The new `clientTerms` section in each pacing result counts negotiated bonds by the term the client accepted. An imposed subject bond has a separate count. Each ending uses its unique canonical bond ID, so two parties hearing one event produce one ending. `peakClientsOfOnePatron` measures the largest simultaneous roster belonging to a single patron. `bondTurns` adds elapsed campaign turns for each bond, including its elapsed time when the game ends. Dividing by elapsed campaign rounds gives the average number of live bonds across the world. These counts include clients beyond the specific realm traced above. [Counter implementation](../../../scripts/unification-pacing.ts) · [Regression checks](counter-tests.log)
