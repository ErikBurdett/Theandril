# Where to raise the first hearth

Local developer dispatch draft for the working tree based on e3f3931. The opening, map and realm-management changes run alongside the local rules 83 trade work. This draft awaits review and publication.

The Ashen Compact's first caravan on seed 20260905 has temperate grassland under its wheels. Its culture earns an extra food on that ground. Open **Found here** and the game shows what that means: the center supplies three food per turn by itself. The caravan can settle now, or its Wayfinder can look beyond the known ground before the player commits. [The founding decision on desktop](../../development/2026-12-03-first-hearth/first-hearth-site-1440.png)

Choose a neighboring plot and give the hearth a name. Once Emberwatch stands, the land inspector opens on that plot. Assigning the first household is a separate order. This lets a player follow the same piece of ground from the caravan's estimate to the town's actual harvest. The simulation supplies both numbers. [The first worker's plot on mobile](../../development/2026-12-03-first-hearth/first-household-assigned-390.png) · [Founding journey](../../../tests/gameplay/first-hearth.spec.ts)

A Wayfinder also has two newly recognizable destinations. The Witness Stair and Drowned Causeway have had stories and worked yields for many versions. The map now draws their own silhouettes on explored ground. The two originals share the game's existing map atlas. Exploring a seeded world still determines where a realm can see them. [The Witness Stair after scouting](../../development/2026-12-03-first-hearth/landmarks/stair-discovered.png) · [The Drowned Causeway at the coast](../../development/2026-12-03-first-hearth/landmarks/causeway-near.png) · [Exploration journeys](../../../tests/gameplay/landmarks.spec.ts)

Later, a heavy harvest at Glasswatch can interrupt an ordinary turn. The HUD names the hearth, the deadline and the answer its people will take at current prices. Open the decision to compare filling the granary with selling the surplus. The same simulation rule picks the default when the deadline arrives. If Glasswatch leaves your realm, its unanswered decision lapses and the campaign can be saved and resumed. [A harvest decision on the campaign map](../../development/2026-12-03-first-hearth/hearth-decision-hud.png)

## Scope and review

This slice advances exploration, settlement management and strategic interface work under the existing release plan. The new art covers two of 24 landmark kinds. City-state silhouettes, broader settlement art, rival victory cues and army formation AI remain future work. All fifteen release gates are open. The next design check is a human first-play session on an unfamiliar seed: can the player explain why they settled there and point to a place they want their Wayfinder to reach? [Game scope](../../../GAME_1_0_SCOPE.md) · [Implementation and verification](../../development/prompt-reports/2026-12-03-first-hearth.md)
