# 0119 · Sending a patronage offer on a border report

## Context

A realm may have explored a foreign border without seeing the hearth at its center. The campaign already saves the settlement ID and the banner last seen on each claimed hex. The diplomacy screen could identify that realm, but the planner required one of its town centers in sight before it could send an envoy. Rimehorn’s previous Long campaign exposed the consequence on a round when it had coin and no foreign town center in view. [Prior trace](../development/2026-12-03-coalition-terms/coalition-measurements.md)

## Decision

During the existing scan of the observer’s known borders, the simulation counts distinct foreign settlement IDs by the banner recorded on the land. A town currently in sight or owned by the observer is excluded from this count. Conflicting banners for a settlement ID withhold it from both counts. The positive count is optional on already known faction identities in patronage-era observations. The simulation returns neither additional locations nor new contacts. Existing saves already carry the evidence.

Realm affairs distinguishes centers in sight from border reports. When an established coalition has exhausted its eligible smaller neighbors in sight, its planner may send the existing patronage offer to a known realm supported by this evidence. Receivers answer by the existing rules. Reported hearths do not change a victory total. Only the actual oath and canonical holdings do that.

## Consequences

Exploration can guide diplomacy after a scout leaves. Hidden ownership can change or a town can be razed before a report is refreshed. The count deliberately carries that uncertainty. No new treaty, intelligence-sharing permission, canonical save field or rules version is required. New AI orders can take an existing save along a different course. Historical command replay retains its original inputs. [Fog and compatibility tests](../../packages/sim/src/territory.test.ts) · [AI policy](../../packages/ai/src/diplomacy.ts)
