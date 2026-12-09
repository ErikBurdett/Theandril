# ADR 0118 — Rules/save 83: trade agreements between realms

**Status:** accepted, 2026-11-01. New canonical register (`trade`), three
commands, no content. Save 83. Evidence:
[`docs/development/2026-11-01-trade/`](../development/2026-11-01-trade/README.md).

## Context

The scope names trade routes and trade agreements, and the supply-and-trade
roadmap asks for recurring paid trade with player, AI and save
integration. The city-states' goods (rules 60) flow only from a client to
its patron; two realms at peace had no trade of their own, and peace
itself paid nothing. The alliance (rules 50) is the shape a pact between
realms already takes: offered, answered, held for a term, public, ended by
war.

## Decision

- **An agreement for a term.** Two realms at peace, neither a city-state,
  agree a term of thirty turns. Each turn it stands, each realm takes coin
  equal to the smaller realm's hearth count, at most six. Offers await an
  answer for three turns; a realm keeps at most four agreements and offers
  together. War between the parties ends the agreement before the next collection. Ending it
  before its term costs ten trust with the partner; at term either may end
  it without a mark.
- **Read.** Every agreement is public with its coin; a realm's own offers
  carry their acceptance blockers; the realm's quote is what its own
  hearths bring, at most the cap, so no partner's hearth count leaks. Realm
  affairs offers, answers, lists and ends them.
- **Played by the AI.** A trade offer is answered before the turn's other
  work: accepted when nothing blocks it, refused otherwise. Every ten
  turns, on its own seat's turn of the cycle, a realm with room offers one
  to the known realm at peace with the most hearths in sight that it does
  not trade with.
- **Save 83** appends the register; older envelopes load with none and a
  campaign with any offer or agreement cannot be sealed under earlier
  rules. The content pack is unchanged.

## Consequences

- On the first trade build the headline Epic, Long and Standard games ended on turns 378, 299 and 222. The tiny watch chronicle ended on turn 53. [Other seeds and proxy courses](../development/2026-11-01-trade/README.md)
- The coin is a flat sum; no route, road, port or interception exists, and
  no good changes hands. Interception and resource processing remain open.
