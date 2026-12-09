import { z } from 'zod';
import { HEARTH_EVENT_ANSWER_TURNS, HEARTH_EVENT_CHANCE_PERCENT, HEARTH_EVENT_FIRST_TURN, HEARTH_EVENT_INTERVAL, hearthEventEffect, hearthEventsForRules, UNITS, type HearthEventDefinition, type HearthEventEffects } from '@theandril/content';
import { neighbors, SeededRandom } from '@theandril/mapgen';
import type { CommandResult, DomainEvent, GameState } from './types';
import { rulesVersion } from './rules';
import { arcaneSites, controllingSettlement } from './arcane-sites';
import { epochIndex } from './epochs';
import { landmarks } from './landmarks';
import { epochIndexOf } from '@theandril/content';

/** Rules 46: hearth events. At the start of a turn a realm that has had no
 * event for ten turns may be offered one at a hearth of its own that is
 * neither besieged nor occupied: the hearth, the event and whether one comes
 * at all are drawn from the campaign seed, the turn and the realm's seat, so a
 * replay offers the same events and a save loads into the same offers. The
 * realm answers with one of the event's choices by command; an event left
 * unanswered for five turns takes its first choice. Every effect moves a field
 * that already exists; nothing is created that older rules could not hold. */
const id = z.string().min(1).max(100);
const turn = z.number().int().min(1).max(1_000_030);
export const MAX_PENDING_HEARTH_EVENTS = 64;
/** Rules 48: `turn` may lie ahead for an event an answer scheduled; it is offered, seen and answerable only from that turn, and `chainedFrom` names the event it follows. */
export const pendingHearthEventSchema = z.object({ id, factionId: id, settlementId: id, templateId: id, turn, expiresTurn: turn, chainedFrom: id.optional() }).strict();
export const hearthEventStateSchema = z.object({
  pending: z.array(pendingHearthEventSchema).max(MAX_PENDING_HEARTH_EVENTS),
  recent: z.array(z.object({ factionId: id, turn }).strict()).max(64),
}).strict();
export type PendingHearthEvent = z.infer<typeof pendingHearthEventSchema>;
export type HearthEventState = z.infer<typeof hearthEventStateSchema>;
export interface ObservedHearthEventChoice { id: string; label: string; description: string; effects: HearthEventEffects; summary: string; blocker: string | null; followUp?: { templateId: string; name: string; afterTurns: number } }
export interface ObservedHearthEvent { id: string; settlementId: string; settlementName: string; cell: number; name: string; text: string; turn: number; expiresTurn: number; defaultChoiceLabel: string; followsFrom?: string; choices: ObservedHearthEventChoice[] }
export const hearthEventCommandSchemas = [
  z.object({ type: z.literal('resolveHearthEvent'), factionId: id, eventId: id, choiceId: z.string().min(1).max(100) }).strict(),
] as const;
const fail = (error: string): CommandResult => ({ ok: false, error, events: [] });
const byId = (a: { id: string }, b: { id: string }): number => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const byFaction = (a: { factionId: string }, b: { factionId: string }): number => a.factionId < b.factionId ? -1 : a.factionId > b.factionId ? 1 : 0;
const units = new Map(UNITS.map(unit => [unit.id, unit]));
const ASHGLASS = 'resource.ashglass';
/** The realm's land companies quartered at a hearth, by id: the garrison an event can harden or thin. */
const garrisonAt = (state: GameState, settlementId: string) => {
  const town = state.settlements[settlementId];
  return town ? Object.values(state.armies).filter(army => army.factionId === town.factionId && army.cell === town.cell
    && army.formations.some(formation => units.get(formation.unitId)?.movementDomain !== 'naval' && !units.get(formation.unitId)?.canFound)).sort(byId) : [];
};

export const emptyHearthEvents = (): HearthEventState => ({ pending: [], recent: [] });
export const hasHearthEvents = (state: GameState): boolean => (state.hearthEvents?.pending.length ?? 0) > 0 || (state.hearthEvents?.recent.length ?? 0) > 0;
export function assertNoHearthEvents(state: GameState): void {
  if (hasHearthEvents(state)) throw new Error('This campaign has hearth events unavailable in historical rules.');
}
/** A pending event of a later catalogue cannot be sealed under an older rules version. */
export function assertHearthEventsWithin(state: GameState, version: number): void {
  const known = new Set(hearthEventsForRules(version).map(item => item.id));
  if (state.hearthEvents.pending.some(item => !known.has(item.templateId))) throw new Error('This campaign has hearth events unavailable in historical rules.');
}
const templates = (state: GameState) => hearthEventsForRules(rulesVersion(state));
const templateOf = (state: GameState, templateId: string): HearthEventDefinition | undefined => templates(state).find(item => item.id === templateId);

/** Whether a template's condition holds at a hearth, from canonical state only. */
export function hearthEventConditionHolds(state: GameState, template: HearthEventDefinition, settlementId: string): boolean {
  const town = state.settlements[settlementId];
  if (!town) return false;
  // Rules 49: an event of a later age waits for the world to reach it.
  if (template.epoch && epochIndex(state) < epochIndexOf(template.epoch)) return false;
  switch (template.condition) {
    case 'any': return true;
    case 'populous': return town.population >= 6;
    case 'devastated': return town.devastation >= 20;
    case 'coastal': return neighbors(town.cell, state.world.width, state.world.height).some(cell => (state.world.waterDepth[cell] ?? 0) > 0);
    case 'seam': return arcaneSites(state.world).some(site => controllingSettlement(state, site.cell, town.factionId) === settlementId);
    case 'wartime': return state.wars.some(pair => pair.includes(town.factionId));
    case 'peace': return !state.wars.some(pair => pair.includes(town.factionId));
    case 'harbor': return town.buildings.includes('building.harbor');
    case 'archive': return town.buildings.includes('building.archive');
    case 'garrisoned': return garrisonAt(state, settlementId).length > 0;
    case 'wide': return Object.values(state.settlements).filter(item => item.factionId === town.factionId).length >= 4;
    case 'young': return town.population <= 2;
    case 'chained': return false;
    // Rules 54: a crisis event is never drawn; the crisis offers it as it comes.
    case 'crisis': return false;
    // Rules 52: the hearth's own borders hold a landmark; no survey is needed to know one.
    case 'landmark': return landmarks(state.world, rulesVersion(state)).some(site => state.land.settlements[settlementId]?.claimed.includes(site.cell));
  }
}
/** Hearths an event may visit: the realm's own, neither besieged nor occupied, by id. */
const eligibleHearths = (state: GameState, factionId: string) => Object.values(state.settlements)
  .filter(town => town.factionId === factionId && !state.sieges[town.id] && !town.occupationTurns).sort(byId);
/** The draw for one realm on one turn, independent of every other draw in the campaign. */
const draw = (state: GameState, seat: number): SeededRandom =>
  new SeededRandom(((state.world.seed >>> 0) ^ Math.imul(state.turn, 0x9e3779b1) ^ Math.imul(seat + 1, 0x85ebca77)) >>> 0);

export function describeHearthEventEffects(effects: HearthEventEffects): string {
  const parts: string[] = [];
  const signed = (value: number) => (value > 0 ? '+' : '') + value;
  if (effects.food) parts.push(`${signed(effects.food)} stored food`);
  if (effects.population) parts.push(`${signed(effects.population)} population`);
  if (effects.devastation) parts.push(`${signed(effects.devastation)} devastation`);
  if (effects.coin) parts.push(`${signed(effects.coin)} coin`);
  if (effects.knowledge) parts.push(`${signed(effects.knowledge)} knowledge`);
  if (effects.ashglass) parts.push(`${signed(effects.ashglass)} ashglass`);
  if (effects.garrison) parts.push(`${signed(effects.garrison)} garrison strength`);
  return parts.length ? parts.join(', ') : 'no change';
}
/** An answer that costs coin or knowledge the realm does not have is not on offer; nothing is ever paid short. */
export function hearthEventChoiceBlocker(state: GameState, factionId: string, effects: HearthEventEffects): string | null {
  const faction = state.factions.find(item => item.id === factionId);
  if (!faction) return 'Unknown realm.';
  if (effects.coin < 0 && faction.treasury < -effects.coin) return `Requires ${-effects.coin} coin.`;
  if (effects.knowledge < 0 && faction.knowledge < -effects.knowledge) return `Requires ${-effects.knowledge} knowledge.`;
  const ashglass = hearthEventEffect(effects, 'ashglass');
  if (ashglass < 0 && (state.resources.stockpiles[factionId]?.[ASHGLASS] ?? 0) < -ashglass) return `Requires ${-ashglass} ashglass.`;
  return null;
}
function applyEffects(state: GameState, pending: PendingHearthEvent, effects: HearthEventEffects): void {
  const town = state.settlements[pending.settlementId], faction = state.factions.find(item => item.id === pending.factionId);
  if (town && town.factionId === pending.factionId) {
    town.food = Math.max(0, town.food + effects.food);
    town.population = Math.max(1, town.population + effects.population);
    town.devastation = Math.max(0, Math.min(100, town.devastation + effects.devastation));
  }
  if (faction) {
    faction.treasury = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, faction.treasury + effects.coin));
    faction.knowledge = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, faction.knowledge + effects.knowledge));
    const ashglass = hearthEventEffect(effects, 'ashglass');
    if (ashglass) {
      const stock = state.resources.stockpiles[faction.id] ?? (state.resources.stockpiles[faction.id] = {});
      const next = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, (stock[ASHGLASS] ?? 0) + ashglass));
      if (next) stock[ASHGLASS] = next; else delete stock[ASHGLASS];
    }
  }
  const garrison = hearthEventEffect(effects, 'garrison');
  if (garrison && town && town.factionId === pending.factionId) for (const army of garrisonAt(state, town.id)) for (const formation of army.formations) {
    const unit = units.get(formation.unitId);
    if (!unit || unit.movementDomain === 'naval' || unit.canFound) continue;
    formation.strength = Math.max(1, Math.min(unit.strength, formation.strength + garrison));
  }
}
const remove = (state: GameState, eventId: string): void => { state.hearthEvents.pending = state.hearthEvents.pending.filter(item => item.id !== eventId); };
/** An offered decision or its scheduled follow-up belongs to the realm that held its host. */
export function lapseLostHearthEvent(state: GameState, settlementId: string, previousOwnerId: string, events: DomainEvent[]): void {
  const pending = state.hearthEvents.pending.find(item => item.settlementId === settlementId && item.factionId === previousOwnerId);
  if (!pending) return;
  remove(state, pending.id);
  const site = state.settlements[settlementId] ?? state.ruins[settlementId];
  const name = pending.turn <= state.turn ? templateOf(state, pending.templateId)?.name : undefined;
  events.push({ turn: state.turn, factionId: previousOwnerId, type: 'hearth_event_lapsed', cell: site?.cell,
    message: `${name ?? 'The pending decision'} passed when its hearth left your realm.` });
}
const noteTurn = (state: GameState, factionId: string): void => {
  state.hearthEvents.recent = [...state.hearthEvents.recent.filter(item => item.factionId !== factionId), { factionId, turn: state.turn }].sort(byFaction);
};
const storyText = (template: HearthEventDefinition, hearthName: string): string => template.text.split('{hearth}').join(hearthName);
const seatOf = (state: GameState, factionId: string): number => Math.max(0, state.factions.findIndex(faction => faction.id === factionId));
/** Applies the answer's effects and, under rules 48, schedules the follow-up it names at the same hearth; the chain keeps the realm's one pending slot. */
function settle(state: GameState, pending: PendingHearthEvent, template: HearthEventDefinition, choice: HearthEventDefinition['choices'][number]): string {
  applyEffects(state, pending, choice.effects);
  const next = choice.followUp && rulesVersion(state) >= 48 ? templateOf(state, choice.followUp.templateId) : undefined;
  if (!next || !choice.followUp) return '';
  const offerTurn = state.turn + choice.followUp.afterTurns;
  state.hearthEvents.pending = [...state.hearthEvents.pending, { id: `event.${offerTurn}.${seatOf(state, pending.factionId) + 1}`, factionId: pending.factionId, settlementId: pending.settlementId, templateId: next.id, turn: offerTurn, expiresTurn: offerTurn + HEARTH_EVENT_ANSWER_TURNS, chainedFrom: template.id }].sort(byId);
  return ` What follows comes in ${choice.followUp.afterTurns} turn${choice.followUp.afterTurns === 1 ? '' : 's'}.`;
}

/** Rules 54: the crisis that begins offers its event to every realm whose event
 * slot is free, at its first eligible hearth in id order; a realm already
 * answering an event is not offered it, and the offer does not reset the
 * realm's ordinary cadence. The id carries a suffix so it never reuses the
 * id of a draw answered earlier in the same turn. */
export function offerCrisisEvents(state: GameState, crisisId: string, crisisName: string, events: DomainEvent[], reaches: (town: GameState['settlements'][string]) => boolean = () => true): void {
  if (rulesVersion(state) < 54 || state.victory) return;
  const template = templates(state).find(item => item.condition === 'crisis' && item.crisis === crisisId);
  if (!template) return;
  const offered = new Set(state.hearthEvents.pending.map(item => item.factionId));
  state.factions.map((faction, seat) => ({ faction, seat })).sort((a, b) => byId(a.faction, b.faction)).forEach(({ faction, seat }) => {
    if (offered.has(faction.id) || state.hearthEvents.pending.length >= MAX_PENDING_HEARTH_EVENTS) return;
    const town = eligibleHearths(state, faction.id).find(reaches);
    if (!town) return;
    const pending: PendingHearthEvent = { id: `event.${state.turn}.${seat + 1}.crisis`, factionId: faction.id, settlementId: town.id, templateId: template.id, turn: state.turn, expiresTurn: state.turn + HEARTH_EVENT_ANSWER_TURNS };
    state.hearthEvents.pending = [...state.hearthEvents.pending, pending].sort(byId);
    events.push({ turn: state.turn, factionId: faction.id, type: 'hearth_event_offered', cell: town.cell, message: `${template.name} at ${town.name}, with ${crisisName}: ${storyText(template, town.name)} Answer it by turn ${pending.expiresTurn}.` });
  });
}

function defaultHearthAnswer(state: GameState, factionId: string, template: HearthEventDefinition) {
  return template.choices.find(choice => hearthEventChoiceBlocker(state, factionId, choice.effects) === null)
    ?? template.choices[template.choices.length - 1]!;
}

/** Lapsed events take their first choice; then each realm without an event may be offered one. Bounded by realms and their hearths, never by tiles. */
export function advanceHearthEvents(state: GameState, events: DomainEvent[]): void {
  if (rulesVersion(state) < 46 || state.victory) return;
  for (const pending of [...state.hearthEvents.pending].sort(byId)) {
    const template = templateOf(state, pending.templateId), town = state.settlements[pending.settlementId];
    // A scheduled follow-up is offered on its turn, with the event it follows named.
    if (pending.turn === state.turn && pending.chainedFrom) {
      if (template && town && town.factionId === pending.factionId) events.push({ turn: state.turn, factionId: pending.factionId, type: 'hearth_event_offered', cell: town.cell, message: `${template.name} at ${town.name}, following ${templateOf(state, pending.chainedFrom)?.name.toLowerCase() ?? pending.chainedFrom}: ${storyText(template, town.name)} Answer it by turn ${pending.expiresTurn}.` });
      continue;
    }
    if (pending.expiresTurn > state.turn) continue;
    remove(state, pending.id);
    if (!template || !town || town.factionId !== pending.factionId) {
      events.push({ turn: state.turn, factionId: pending.factionId, type: 'hearth_event_lapsed', message: `${template?.name ?? pending.templateId} passed: the hearth is no longer the realm's.` });
      continue;
    }
    // The first answer the realm can afford; the last if it can afford none, which costs nothing it has.
    const choice = defaultHearthAnswer(state, pending.factionId, template);
    const follows = settle(state, pending, template, choice);
    events.push({ turn: state.turn, factionId: pending.factionId, type: 'hearth_event_lapsed', cell: town.cell, message: `${template.name} at ${town.name} went unanswered, so ${choice.label.toLowerCase()} was taken: ${describeHearthEventEffects(choice.effects)}.${follows}` });
  }
  const catalogue = templates(state);
  if (!catalogue.length || state.turn < HEARTH_EVENT_FIRST_TURN) return;
  const recent = new Map(state.hearthEvents.recent.map(item => [item.factionId, item.turn]));
  const offered = new Set(state.hearthEvents.pending.map(item => item.factionId));
  state.factions.map((faction, seat) => ({ faction, seat })).sort((a, b) => byId(a.faction, b.faction)).forEach(({ faction, seat }) => {
    if (offered.has(faction.id) || state.hearthEvents.pending.length >= MAX_PENDING_HEARTH_EVENTS) return;
    const last = recent.get(faction.id);
    if (last !== undefined && state.turn - last < HEARTH_EVENT_INTERVAL) return;
    const hearths = eligibleHearths(state, faction.id);
    if (!hearths.length) return;
    const random = draw(state, seat);
    if (random.nextInt(100) >= HEARTH_EVENT_CHANCE_PERCENT) { noteTurn(state, faction.id); return; }
    const town = hearths[random.nextInt(hearths.length)]!;
    const eligible = catalogue.filter(template => hearthEventConditionHolds(state, template, town.id));
    if (!eligible.length) { noteTurn(state, faction.id); return; }
    const total = eligible.reduce((sum, template) => sum + template.weight, 0);
    let roll = random.nextInt(total);
    const template = eligible.find(item => (roll -= item.weight) < 0) ?? eligible[eligible.length - 1]!;
    // One event per realm per turn, so the id needs no counter and shifts no other id in the campaign.
    const pending: PendingHearthEvent = { id: `event.${state.turn}.${seat + 1}`, factionId: faction.id, settlementId: town.id, templateId: template.id, turn: state.turn, expiresTurn: state.turn + HEARTH_EVENT_ANSWER_TURNS };
    state.hearthEvents.pending = [...state.hearthEvents.pending, pending].sort(byId);
    noteTurn(state, faction.id);
    events.push({ turn: state.turn, factionId: faction.id, type: 'hearth_event_offered', cell: town.cell, message: `${template.name} at ${town.name}: ${storyText(template, town.name)} Answer it by turn ${pending.expiresTurn}.` });
  });
}

export function hearthEventObjection(state: GameState, factionId: string, eventId: string, choiceId: string): string | null {
  if (rulesVersion(state) < 46) return 'Hearth events are unavailable under these historical rules.';
  if (state.victory) return 'This campaign has ended in victory.';
  if (state.battle || state.pendingCapture) return 'Resolve the pending battle or capture first.';
  const pending = state.hearthEvents.pending.find(item => item.id === eventId);
  if (!pending || pending.factionId !== factionId || pending.turn > state.turn) return 'You have no such hearth event to answer.';
  const template = templateOf(state, pending.templateId);
  if (!template) return 'This event is unknown to the current rules.';
  const choice = template.choices.find(item => item.id === choiceId);
  if (!choice) return 'Choose one of the event’s own answers.';
  return hearthEventChoiceBlocker(state, factionId, choice.effects);
}
export function resolveHearthEvent(state: GameState, factionId: string, eventId: string, choiceId: string): CommandResult {
  const objection = hearthEventObjection(state, factionId, eventId, choiceId);
  if (objection) return fail(objection);
  const pending = state.hearthEvents.pending.find(item => item.id === eventId)!, template = templateOf(state, pending.templateId)!;
  const choice = template.choices.find(item => item.id === choiceId)!, town = state.settlements[pending.settlementId];
  remove(state, pending.id);
  if (!town || town.factionId !== factionId) return { ok: true, events: [{ turn: state.turn, factionId, type: 'hearth_event_lapsed', message: `${template.name} passed: the hearth is no longer the realm's.` }] };
  const follows = settle(state, pending, template, choice);
  return { ok: true, events: [{ turn: state.turn, factionId, type: 'hearth_event_resolved', cell: town.cell, message: `${template.name} at ${town.name}: ${choice.label.toLowerCase()}. ${describeHearthEventEffects(choice.effects)}.${follows}` }] };
}
/** Own pending events in full, with every answer quoted. */
export function observeHearthEvents(state: GameState, factionId: string): ObservedHearthEvent[] {
  if (rulesVersion(state) < 46) return [];
  return state.hearthEvents.pending.filter(item => item.factionId === factionId && item.turn <= state.turn).flatMap(pending => {
    const template = templateOf(state, pending.templateId), town = state.settlements[pending.settlementId];
    if (!template || !town || (rulesVersion(state) >= 83 && town.factionId !== factionId)) return [];
    const followsFrom = pending.chainedFrom ? templateOf(state, pending.chainedFrom)?.name : undefined;
    return [{ id: pending.id, settlementId: town.id, settlementName: town.name, cell: town.cell, name: template.name, text: storyText(template, town.name), turn: pending.turn, expiresTurn: pending.expiresTurn, defaultChoiceLabel: defaultHearthAnswer(state, factionId, template).label, ...(followsFrom ? { followsFrom } : {}),
      choices: template.choices.map(choice => {
        const next = choice.followUp ? templateOf(state, choice.followUp.templateId) : undefined;
        return { id: choice.id, label: choice.label, description: choice.description, effects: choice.effects, summary: describeHearthEventEffects(choice.effects), blocker: hearthEventChoiceBlocker(state, factionId, choice.effects),
          ...(next && choice.followUp ? { followUp: { templateId: next.id, name: next.name, afterTurns: choice.followUp.afterTurns } } : {}) };
      }) }];
  });
}
export function validateHearthEvents(state: GameState): void {
  const assert = (condition: unknown, message: string): void => { if (!condition) throw new Error('Invalid save: hearth event ' + message); };
  const seenFactions = new Set<string>();
  state.hearthEvents.pending.forEach((pending, index) => {
    assert(index === 0 || byId(state.hearthEvents.pending[index - 1]!, pending) < 0, 'records must be ordered by id without repeats');
    assert(!seenFactions.has(pending.factionId), 'offers a realm two events at once'); seenFactions.add(pending.factionId);
    const town = state.settlements[pending.settlementId];
    assert(state.factions.some(faction => faction.id === pending.factionId), 'names an unknown realm');
    assert(town && town.factionId === pending.factionId, 'names a hearth the realm does not hold');
    assert(templateOf(state, pending.templateId), 'names an unknown event');
    assert(pending.turn <= state.turn + 10 && pending.expiresTurn === pending.turn + HEARTH_EVENT_ANSWER_TURNS, 'has an invalid term');
    assert(pending.turn <= state.turn || pending.chainedFrom, 'lies ahead without an event it follows');
    assert(!pending.chainedFrom || templateOf(state, pending.chainedFrom), 'follows an unknown event');
  });
  state.hearthEvents.recent.forEach((item, index) => {
    assert(index === 0 || byFaction(state.hearthEvents.recent[index - 1]!, item) < 0, 'memory must be ordered by realm without repeats');
    assert(state.factions.some(faction => faction.id === item.factionId) && item.turn <= state.turn, 'memory names an unknown realm or a future turn');
  });
}
