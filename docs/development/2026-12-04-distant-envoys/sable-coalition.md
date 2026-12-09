# Sable Steppe’s nearest approach

On turn 154 Sable held its capital, six hearths of its own and 23 pledged by four clients. It had 7,916 coin. With 67 hearths in the world, it needed 45. It was missing sixteen. This was the highest **share of the required backing** observed in the headline Long campaign. On turn 173 it had more hearths in absolute terms, 30, but the requirement had grown to 47. [Turn-by-turn trace](sable-long.json) · [Headline result](long.json)

| Sable’s four clients | Hearths they actually held on turn 154 | Oath expires |
| --- | ---: | ---: |
| Iron Covenant | 7 | 164 |
| Glass Tide | 4 | 174 |
| Wardhall Remnant | 5 | 184 |
| Sepulchral Synod | 7 | 194 |

Sable knew seven foreign realms. Glass Tide was the only one with a hearth center it could currently see, and was already sworn. Reports attributed three hearths to Reedbound Council. It was peaceful, free of other oaths and the only known prospect eligible under Sable’s policy. Turn 154 fell between courtship opportunities. On turn 163, the next opportunity, Sable offered terms to Ashen. Ashen accepted on turn 164, the same turn Iron Covenant’s seven-hearth oath ended. Sable found no eligible observed partner at its following two opportunities, on turns 173 and 183.

The independent witness could check all eleven foreign realms. Seven were clients of some realm, including Sable’s four. Rimehorn and Ashen had clients of their own, and Ashen was at war with Sable. Only Reedbound and Cinder March could legally receive a fresh proposal that turn. They held five and four hearths respectively. Cinder was unknown to Sable. If both had freely accepted, on the turn-154 distribution this would have brought Sable to 38 of 45. No hidden holding or legality check entered an AI decision. The witness observed the clients’ individual holdings, while Sable knew the aggregate backing.

The next design question is what a patron can do about rival commitments when the independent realms together cannot supply its shortfall. In this position, scouting every free realm and securing every consent would still have required seven more hearths from transferred loyalties, territorial changes or a change in the world’s distribution. The result is a snapshot of one campaign, and those routes have not been tested here.

Run `./node_modules/.bin/tsx docs/development/2026-12-04-distant-envoys/trace-sable.ts` to reproduce the trace. It uses the Long headline settings, ordinary faction observations and the pacing tool’s battle and capture controllers. Saltwind won by Prosperity on turn 305. The final hash is `b1121c73`. [Reproduction](trace-sable.ts)
