import { BUILDINGS, UNITS } from '@theandril/content';
import { hexDistance, neighbors } from '@theandril/mapgen';
import { MAX_ARMY_FORMATIONS, foundingCoinCost, getMovementQuery, planDevelopment, type GameCommand, type Observation } from '@theandril/sim';
import { answerAlliance, answerPatronage, proposeAlliance, proposePatronage, planDiplomacy, protectedFactions, type AiPlan } from './diplomacy';
import { planDepot } from './supply';
import { planArcaneSurvey, planGlassApproach, planSeamExpedition, SEAM_OBJECTIVE_RANGE, seamObjective, seamRally } from './arcane';
import { planConquestDecision } from './conquest';
import { planRites } from './rites';
import { planWardenReturn } from './wardens';
import { planProgression } from './progression';
import { createNavigation } from './navigation';
import { planCharacters } from './characters';
import { coastalFoundingSite, oceanScoutReserve as reserveOceanScout, planNaval, sparseContactNeeded } from './naval';
import { planLand } from './land';
import { recruitmentRoster } from './recruitment';
import { planRoadAcceleration } from './roads';
import { settlementSpacing, settlementSiteValue } from './expansion';
import { isCityState } from '@theandril/sim';
import { observedCells } from './observation-index';
import { heldDelegatedArmyIds, planDefenseTheater, planSeamWatch } from './theaters';
import { planHearthEvents } from './hearth-events';
import { planCrisis } from './crises';
import { planDemand } from './demands';
import { planHire } from './hires';
import { planTaxes } from './taxes';
import { planGarrisons } from './garrisons';
import { answerTrade, proposeTrade } from './trade';
/** Rules 81: how far a free land company walks for untouched ruins. */
export const SALVAGE_REACH = 6;
import { planRelics } from './relics';
import { planOffices } from './offices';
import { planPatrol } from './patrols';
import { answerSupplyAccess, pendingSupplyAccessFees, planSupplyAccess } from './supply-access';

export { chooseCaptureOption } from './conquest';
export { aiObservationOptions, landPlanningTowns, LAND_PLANNING_TOWN_LIMIT } from './observation-options';
export type { AiPlan } from './diplomacy';
const units = new Map(UNITS.map(unit => [unit.id, unit]));

/** Bounded proposals use only this faction's filtered observation. Sim validates every one. */
export function planTurn(view: Observation): GameCommand[] {
  return planTurnWithReasons(view).commands;
}

/** A survey is quoted on the carrier's present ground; a march ordered earlier in the same
 * batch may chart that ground first and the simulation then refuses the survey. Each survey,
 * with the assignment that puts its surveyor on the carrier, is issued just before the batch's
 * first march; the carrier's own orders that stood after that march — its training, its glass
 * search, its depot — are issued before the survey too, since the survey spends the carrier's
 * turn. Everything else keeps its order. */
export function surveysBeforeMarches(view: Observation, plans: readonly GameCommand[]): GameCommand[] {
  const surveys = plans.filter(command => command.type === 'startCharacterMission' && command.missionId === 'mission.survey');
  const firstMarch = plans.findIndex(command => command.type === 'moveTo' || command.type === 'queueMovement');
  if (!surveys.length || firstMarch < 0) return [...plans];
  const surveyors = new Set(surveys.map(command => (command as { characterId: string }).characterId));
  const assignments = plans.filter(command => command.type === 'assignCharacter' && surveyors.has(command.characterId));
  const carriers = new Set<string>();
  for (const command of assignments) carriers.add((command as { armyId: string }).armyId);
  for (const character of view.characters) if (surveyors.has(character.id) && character.location?.kind === 'army') carriers.add(character.location.armyId);
  const carrierFormations = new Set(view.armies.filter(army => carriers.has(army.id)).flatMap(army => army.formations.map(formation => formation.id)));
  const carrierOrder = (command: GameCommand): boolean => command.type !== 'moveTo' && command.type !== 'queueMovement'
    && (('armyId' in command && typeof command.armyId === 'string' && carriers.has(command.armyId)) || (command.type === 'develop' && command.scope === 'formation' && carrierFormations.has(command.entityId)));
  const block = new Set<GameCommand>([...assignments, ...surveys]);
  const before = plans.slice(0, firstMarch).filter(command => !block.has(command));
  const after = plans.slice(firstMarch).filter(command => !block.has(command));
  const hoisted = after.filter(carrierOrder);
  return [...before, ...hoisted, ...assignments, ...surveys, ...after.filter(command => !carrierOrder(command))];
}
export function planTurnWithReasons(view: Observation): AiPlan {
  if (view.victory) return { commands: [], reasons: ['The campaign has ended; no further orders are proposed.'] };
  if (view.battle) return { commands: [{ type: 'autoResolveBattle', factionId: view.factionId }], reasons: ['Resolve the current battle through shared tactical rules.'] };
  const capture = view.pendingCapture ? planConquestDecision(view) : null;
  if (capture) return capture;
  if (view.strategicCommandBlocker) return { commands: [], reasons: [view.strategicCommandBlocker] };
  // Promised fees also constrain paid peace terms and patronage decisions.
  // This private planning purse never mutates the permitted observation.
  const promisedSupplyFees = pendingSupplyAccessFees(view);
  if (promisedSupplyFees) view = { ...view, treasury: Math.max(0, view.treasury - promisedSupplyFees) };
  // Rules 46: hearth events are answered after the turn's other orders, so an
  // answer that moves a hearth's people or stores never unsettles an order
  // planned on them; its cost in coin or knowledge is taken off the purse
  // before the rest of the turn is planned, so that coin is still there at the end.
  const hearthAnswers = planHearthEvents(view);
  if (hearthAnswers) view = { ...view, treasury: Math.max(0, view.treasury - hearthAnswers.coinSpent), knowledge: Math.max(0, view.knowledge - hearthAnswers.knowledgeSpent) };
  // Rules 53: shelter from the standing crisis is bought before anything else is planned, off the same purse,
  // and issued first in the batch so no quoted order can spend the coin it was planned on.
  const shelter = planCrisis(view);
  if (shelter) view = { ...view, treasury: Math.max(0, view.treasury - shelter.coinSpent) };
  // The seam of the missing path, the last gap before the working, is one
  // objective for the whole turn: diplomacy holds the war for it, the siege
  // planner keeps or hands over the siege of its hearth, and the field
  // companies within range gather before it.
  const seamGoal = isCityState(view.factionId) ? null : seamObjective(view, protectedFactions(view));
  const diplomatic = planDiplomacy(view, seamGoal);
  if (diplomatic) return diplomatic;
  const answered = answerPatronage(view);
  if (answered) return answered;
  // Rules 50: an alliance offer is answered before anything else is planned, as an oath is.
  const allied = answerAlliance(view);
  if (allied) return allied;
  // Rules 83: a trade offer is answered the same way, before the turn's other work.
  const dealing = answerTrade(view);
  if (dealing) return dealing;
  const supplyAnswer = answerSupplyAccess(view);
  if (supplyAnswer) return supplyAnswer;

  // Rules 41: a ward is broken before a warded siege is judged hopeless and lifted.
  const warding = planRites(view);
  if (warding) return warding;
  const siegeDecision = planConquestDecision(view, heldDelegatedArmyIds(view), seamGoal);
  if (siegeDecision) return siegeDecision;
  const oceanScoutReserve = reserveOceanScout(view);
  const pendingFounder = view.armies.some(army => army.factionId === view.factionId && army.formations.some(formation => units.get(formation.unitId)?.canFound)) || view.settlements.some(town => town.factionId === view.factionId && town.queue.some(order => order.itemId === 'unit.colonist'));
  const expansionAffordable = Boolean(view.growth && view.treasury >= view.growth.founding.coinCost + UNITS[0]!.coinCost + view.growth.founding.additionalUpkeep * 6 + 24);
  // Protect the whole next hearth — caravan and founding fee — from victory
  // savings, so a saving realm keeps settling instead of freezing at its
  // current borders for the rest of the campaign. Within the final tenth of the
  // project's price the bid comes first: the caravan waits a turn or two rather
  // than leaving the realm permanently one hearth short of its own victory.
  const finalProjectGap = view.progression.project.coinCost > 0 && view.treasury >= Math.floor(view.progression.project.coinCost * 9 / 10)
    && !view.projects.some(project => project.factionId === view.factionId && project.status === 'active');
  const caravanCost = pendingFounder ? 0 : UNITS[0]!.coinCost;
  const foundingReserve = !finalProjectGap && view.growth && (pendingFounder || expansionAffordable) ? Math.min(Math.max(0, view.treasury - oceanScoutReserve), view.growth.founding.coinCost + caravanCost) : 0;
  let caravanPurse = Math.max(0, Math.min(caravanCost, foundingReserve - (view.growth?.founding.coinCost ?? 0)));
  // Save toward the next useful expedition before optional purchases, even
  // below its full funding threshold. Otherwise cheap upgrades repeatedly spend
  // the coins needed to reach that threshold and an inland realm never departs.
  const basicBuildingPurse = Math.max(0, ...view.settlements.filter(town => town.factionId === view.factionId && !town.queue.length).map(town => BUILDINGS.find(building => !building.coastalOnly && !town.buildings.includes(building.id)
    && view.productionOptions.some(option => option.settlementId === town.id && option.itemId === building.id && option.canQueue))?.coinCost ?? 0));
  const expeditionSavings = view.growth && view.factionCount > 1 && view.factions.length === 1 && !pendingFounder && !expansionAffordable && view.settlements.some(town => town.factionId === view.factionId)
    ? Math.max(0, view.treasury - oceanScoutReserve - basicBuildingPurse) : 0;
  // City-states are independent single-city powers: they keep one hearth, never
  // open a war and never pursue a public victory. They still build, defend and
  // answer peace offers through the ordinary commands.
  const minor = isCityState(view.factionId);
  const advancement = planProgression(view, foundingReserve + expeditionSavings + oceanScoutReserve, !minor);
  if (advancement.commands.some(command => command.type === 'startVictoryProject')) return advancement;
  const supplyPurchase = planSupplyAccess(view, advancement.coinSpent + advancement.reserve + foundingReserve + expeditionSavings + oceanScoutReserve
    + Math.max(0, -(view.growth?.economy.net ?? 0)));
  const supplyFee = (supplyPurchase?.commands ?? []).reduce((sum, command) => sum + (command.type === 'proposeSupplyAccess' ? command.feeCoin : 0), 0);
  if (supplyFee) view = { ...view, treasury: Math.max(0, view.treasury - supplyFee) };
  const factionId = view.factionId;
  const theater = planDefenseTheater(view);
  // Once the realm holds a seam hearth, its own home watch adopts it.
  const seamWatch = theater.commands.length ? null : planSeamWatch(view, theater.heldArmyIds);
  if (seamWatch) { theater.commands.push(...seamWatch.commands); theater.reasons.push(...seamWatch.reasons); for (const id of seamWatch.heldArmyIds) theater.heldArmyIds.add(id); }
  for (const id of supplyPurchase?.heldArmyIds ?? []) theater.heldArmyIds.add(id);
  // A company carrying a caster home for a sealed working keeps that road; so does one bringing a warden to a besieged seam hearth.
  for (const id of advancement.heldArmyIds) theater.heldArmyIds.add(id);
  const wardenReturn = planWardenReturn(view);
  for (const id of wardenReturn.heldArmyIds) theater.heldArmyIds.add(id);
  // Rules 80: a conquered hearth whose lanes may rise for its founder keeps or gets a garrison.
  const garrisons = minor ? null : planGarrisons(view, theater.heldArmyIds);
  for (const id of garrisons?.heldArmyIds ?? []) theater.heldArmyIds.add(id);
  const patrol = planPatrol(view, theater.heldArmyIds);
  for (const id of patrol.heldArmyIds) theater.heldArmyIds.add(id);
  // Patronage is one bounded diplomatic order beside the turn's ordinary work.
  const patronage = proposePatronage(view);
  // Rules 61: a realm short of coin presses a city-state its company stands beside.
  const demand = minor ? null : planDemand(view, theater.heldArmyIds);
  // Rules 68: a realm at war with coin to spare hires a company at a city-state's gate.
  const hire = minor ? null : planHire(view, theater.heldArmyIds);
  // Rules 70: taxes follow the treasury and the lanes.
  const taxes = minor ? null : planTaxes(view);
  // Rules 63: a relic waiting in the hearth goes to the character with the strongest company.
  const relics = planRelics(view);
  const courting = minor ? null : proposeAlliance(view);
  const trading = minor ? null : proposeTrade(view);
  // An occasional paid survey of ground the realm already holds; both are bounded
  // orders that travel with the turn rather than replacing its ordinary work.
  const survey = planArcaneSurvey(view, theater.heldArmyIds);
  // A company already standing on fresh glass surveys; otherwise one may walk to glass in sight.
  const glassApproach = survey ? null : planGlassApproach(view, theater.heldArmyIds);
  for (const id of glassApproach?.heldArmyIds ?? []) theater.heldArmyIds.add(id);
  // A seam found far from every hearth is held by settling beside it: a free
  // caravan takes the road and keeps it, or one is raised at the nearest hearth.
  const expedition = minor ? null : planSeamExpedition(view, theater.heldArmyIds);
  for (const id of expedition?.heldArmyIds ?? []) theater.heldArmyIds.add(id);
  // A surveying company spends its movement on the ground it stands on, so nothing
  // later in this pass may march it away.
  // Rules 28: a force wasting outside supply raises a depot under itself instead.
  // It never takes a company the survey has already spent this turn.
  const surveyed = new Set((survey?.commands ?? []).flatMap(command => command.type === 'searchArcane' ? [command.armyId] : []));
  const depot = planDepot(view, new Set([...theater.heldArmyIds, ...surveyed]));
  const surveying = new Set([...surveyed, ...(depot?.commands ?? []).flatMap(command => command.type === 'buildDepot' ? [command.armyId] : [])]);
  const plans: GameCommand[] = [...advancement.commands, ...wardenReturn.commands, ...(garrisons?.commands ?? []), ...(supplyPurchase?.commands ?? []), ...theater.commands, ...patrol.commands, ...(patronage?.commands ?? []), ...(demand?.commands ?? []), ...(hire?.commands ?? []), ...(taxes?.commands ?? []), ...(relics?.commands ?? []), ...(courting?.commands ?? []), ...(trading?.commands ?? []), ...(survey?.commands ?? []), ...(glassApproach?.commands ?? []), ...(expedition?.commands ?? []), ...(depot?.commands ?? [])];
  const reasons: string[] = [...(hearthAnswers?.reasons ?? []), ...(shelter?.reasons ?? []), ...advancement.reasons, ...wardenReturn.reasons, ...(garrisons?.reasons ?? []), ...(supplyPurchase?.reasons ?? []), ...theater.reasons, ...patrol.reasons, ...(patronage?.reasons ?? []), ...(demand?.reasons ?? []), ...(hire?.reasons ?? []), ...(taxes?.reasons ?? []), ...(relics?.reasons ?? []), ...(courting?.reasons ?? []), ...(trading?.reasons ?? []), ...(survey?.reasons ?? []), ...(glassApproach?.reasons ?? []), ...(expedition?.reasons ?? []), ...(depot?.reasons ?? [])];
  if (expeditionSavings > 0) reasons.push(`Retain ${expeditionSavings} coin toward a caravan, its ${view.growth!.founding.coinCost}-coin founding fee and the next hearth’s running costs; fund basic buildings while saving.`);
  const market = view.resources?.marketSettlementIds[0];
  const surplus = market ? view.resources?.stockpiles.filter(stock => stock.amount > 12).sort((a, b) => b.salePrice * (b.amount - 6) - a.salePrice * (a.amount - 6) || (a.resourceId < b.resourceId ? -1 : a.resourceId > b.resourceId ? 1 : 0))[0] : undefined;
  if (market && surplus) {
    const amount = Math.min(1_000_000, surplus.amount - 6, Math.floor((Number.MAX_SAFE_INTEGER - view.treasury) / surplus.salePrice));
    if (amount > 0) {
      plans.push({ type: 'sellResource', factionId: view.factionId, settlementId: market, resourceId: surplus.resourceId, amount });
      reasons.push(`Sell ${amount} ${surplus.name} at the quoted ${surplus.salePrice} coin each, retaining six for development. Proceeds enter the next planning purse.`);
    }
  }
  const cells = observedCells(view);
  const ownSettlements = view.settlements.filter(town => town.factionId === factionId);
  const allOwnArmies = view.armies.filter(army => army.factionId === factionId);
  const ownArmies = allOwnArmies.filter(army => army.domain !== 'naval' && !army.carrierId);
  const protectedIds = protectedFactions(view);
  for (const command of supplyPurchase?.commands ?? []) if (command.type === 'proposeSupplyAccess') protectedIds.add(command.targetFactionId);
  const enemies = view.armies.filter(army => army.factionId !== factionId && army.domain !== 'naval' && !army.carrierId);
  const enemyTowns = view.settlements.filter(town => town.factionId !== factionId);
  const enemyByCell = new Map<number, typeof enemies>();
  const strengthByCell = new Map<number, number>();
  for (const enemy of enemies) {
    const stack = enemyByCell.get(enemy.cell) ?? [];
    stack.push(enemy); enemyByCell.set(enemy.cell, stack);
    strengthByCell.set(enemy.cell, (strengthByCell.get(enemy.cell) ?? 0) + enemy.strength);
  }
  const townByCell = new Map(enemyTowns.map(town => [town.cell, town]));
  const besiegers = new Set(view.sieges.map(siege => siege.armyId));
  const besiegedTowns = new Set([...view.sieges.map(siege => siege.settlementId), ...view.visibleSiegeSettlementIds]);
  const projectHosts = new Set(view.projects.filter(project => project.factionId !== factionId && (project.status === 'active' || project.status === 'paused')).map(project => project.settlementId));
  // A seam of a lacking path inside another realm's borders is an objective of
  // war: the hearths within claim reach of it rank with an enemy victory host,
  // and the seam itself draws field armies until one of them is in sight.
  const objective = seamGoal && !protectedIds.has(seamGoal.holderId) ? seamGoal : null;
  const seamHosts = new Set(objective ? enemyTowns.filter(town => town.factionId === objective.holderId && hexDistance(town.cell, objective.seam.cell, view.width) <= 3).map(town => town.id) : []);
  const rally = objective ? seamRally(view, objective) : undefined;
  const priority = (town: { id: string }): number => Number(projectHosts.has(town.id) || seamHosts.has(town.id));
  const objectives = enemyTowns.filter(town => !protectedIds.has(town.factionId)).sort((a, b) => priority(b) - priority(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, 64);
  const approachCells = [...new Set([...enemies, ...enemyTowns].filter(entity => !protectedIds.has(entity.factionId)).map(entity => entity.cell))].slice(0, 64);
  if (objective) reasons.push(`A ${objective.seam.pathName.toLowerCase()} seam at hex ${objective.seam.cell} lies in ${objective.holderId}'s borders, ${objective.distance} hexes from the realm's hearths: the realm lacks that path, so the hearth holding it is an objective of ${objective.atWar ? 'the war' : 'war'}; its column gathers at hex ${rally}.`);
  // An embarked founder belongs to a separate expedition. It must not freeze
  // affordable overland expansion while a distant fleet searches for a landing.
  const hasColonist = ownArmies.some(army => army.formations.some(formation => units.get(formation.unitId)?.canFound));
  let plannedColonist = hasColonist || ownSettlements.some(town => town.queue.some(order => order.itemId === 'unit.colonist')) || Boolean(expedition?.queuedColonist);
  const formations = allOwnArmies.filter(army => army.domain !== 'naval').flatMap(army => army.formations);
  const militaryCount = formations.filter(formation => !units.get(formation.unitId)?.canFound).length;
  const areaPerFaction = view.width * view.height / Math.max(1, view.factionCount);
  const settlementTarget = areaPerFaction > 12_000 ? 8 : areaPerFaction > 3000 ? 6 : 4;
  const expand = minor ? false : view.growth ? expansionAffordable : ownSettlements.length < settlementTarget;
  const formationTarget = ownSettlements.length * 3 + 1;
  const roster = recruitmentRoster(view.factions.find(faction => faction.id === factionId)?.definitionId);
  const rosterCounts = new Map(UNITS.map(unit => [unit.id, formations.filter(formation => formation.unitId === unit.id).length + ownSettlements.reduce((sum, town) => sum + town.queue.filter(order => order.itemId === unit.id).length, 0)]));
  const rotate = <T,>(items: T[], stride: number): T[] => {
    const offset = items.length ? ((view.turn - 1) * stride) % items.length : 0;
    return [...items.slice(offset), ...items.slice(0, offset)];
  };
  // Every order already placed this pass has spent real coin: the survey, the
  // depot and a patronage subsidy all pay before the rest of the turn is planned,
  // and the budget below must not offer that coin a second time.
  const committed = (survey ? view.arcaneSearchCoinCost : 0) + (depot ? view.depotCoinCost : 0) + (expedition?.coinSpent ?? 0)
    + (patronage?.commands ?? []).reduce((sum, command) => sum + (command.type === 'proposeClient' ? command.terms.giftCoin : 0), 0);
  let budget = Math.max(0, view.treasury - advancement.coinSpent - advancement.reserve - foundingReserve - expeditionSavings - committed);
  // Protect the next expansion caravan and one basic building before optional appointments.
  const production = new Map(view.productionOptions.map(option => [option.settlementId + ':' + option.itemId, option.canQueue]));
  const canQueue = (settlementId: string, itemId: string): boolean => production.get(settlementId + ':' + itemId) === true;
  const economyReserve = (expand && !plannedColonist ? UNITS[0]!.coinCost : 0)
    + Math.max(0, ...ownSettlements.filter(town => !town.queue.length).map(town => BUILDINGS.find(item => !item.coastalOnly && !town.buildings.includes(item.id) && canQueue(town.id, item.id))?.coinCost ?? 0));
  // A researched ocean scout is a real expansion need. Preserve its current legal
  // quote before optional officers spend the same coins; do not reserve for a
  // blocked harbor, queued hull or an already operating deep-water escort.
  const recurringBudget = view.growth ? Math.max(0, view.growth.economy.net - view.growth.economy.queuedUpkeep - 2) : Infinity;
  // Preserve a small positive cash flow for existing caravans and civic growth.
  // Recruit quotes stay canonical; this only ranks optional new obligations.
  const characterView = view.growth ? { ...view, characterRecruitment: view.characterRecruitment.filter(option => option.upkeep <= recurringBudget) } : view;
  const specialists = planCharacters(characterView, Math.max(0, budget - economyReserve - oceanScoutReserve), theater.heldArmyIds);
  plans.push(...specialists.commands); reasons.push(...specialists.reasons);
  budget -= specialists.coinSpent;
  // Rules 65: a vacant office goes to a character the turn's work leaves sitting in a hearth.
  const offices = planOffices(view, new Set(specialists.commands.flatMap(command => command.type === 'assignCharacter' || command.type === 'startCharacterMission' ? [command.characterId] : [])));
  if (offices) { plans.push(...offices.commands); reasons.push(...offices.reasons); }
  let plannedUpkeep = specialists.commands.reduce((sum, command) => sum + (command.type === 'recruitCharacter' ? view.characterRecruitment.find(option => option.definitionId === command.definitionId)?.upkeep ?? 0 : 0), 0);
  const knowledgeSpent = advancement.commands.reduce((sum, command) => sum + (command.type === 'research' ? view.progression.technologyChoices.find(choice => choice.id === command.technologyId)?.knowledgeCost ?? 0 : command.type === 'researchArcane' ? view.arcaneResearch.choices.find(choice => choice.id === command.discoveryId)?.knowledgeCost ?? 0 : 0), 0);
  // Normally retain a caravan's funding; honor a legally quoted first ocean
  // scout before generic economic reserves can repeatedly consume its coins.
  // This never spends the progression reserve already removed from budget.
  const naval = planNaval(view, Math.max(0, budget - Math.min(economyReserve, 16), Math.min(budget, oceanScoutReserve)), { heldArmyIds: new Set([...theater.heldArmyIds, ...specialists.heldArmyIds, ...surveying]), knowledgeBudget: Math.max(0, view.knowledge - knowledgeSpent), protectedFactionIds: protectedIds });
  plans.push(...naval.commands); reasons.push(...naval.reasons); budget -= naval.coinSpent;
  plannedUpkeep += naval.commands.reduce((sum, command) => sum + (command.type === 'queue' ? units.get(command.itemId)?.upkeep ?? 0 : 0), 0);
  if (naval.interrupts) return { commands: plans, reasons };
  if (naval.commands.some(command => command.type === 'queue' && command.itemId === 'unit.colonist')) plannedColonist = true;
  let plannedMilitary = ownSettlements.reduce((count, town) => count + town.queue.filter(order => units.has(order.itemId) && units.get(order.itemId)?.movementDomain !== 'naval' && order.itemId !== 'unit.colonist').length, 0);
  const productionLimit = Math.min(112, plans.length + 96);
  const unreached: string[] = [];
  for (const town of rotate(ownSettlements, 96)) {
    if (plans.length >= productionLimit) { if (!town.queue.length) unreached.push(town.id); continue; }
    if (town.queue.length || naval.queuedSettlementIds.has(town.id)) continue;
    const building = BUILDINGS.find(item => !item.coastalOnly && !town.buildings.includes(item.id) && item.coinCost <= budget && canQueue(town.id, item.id));
    const desired = [...new Set(roster)].sort((a, b) => (rosterCounts.get(a) ?? 0) / roster.filter(id => id === a).length - (rosterCounts.get(b) ?? 0) / roster.filter(id => id === b).length || roster.indexOf(a) - roster.indexOf(b));
    const recruit = desired.map(id => units.get(id)).find(unit => unit && unit.coinCost <= budget && unit.upkeep + plannedUpkeep <= recurringBudget && canQueue(town.id, unit.id));
    // A newly unlocked role may enter an existing army even when the current
    // force-count target is met. At peace it waits until expansion is funded:
    // otherwise each new role's upkeep can starve the next caravan indefinitely.
    const missingRole = Boolean(view.growth && recruit && (rosterCounts.get(recruit.id) ?? 0) === 0 && (view.wars.length > 0 || expansionAffordable));
    const item = building ?? (expand && !plannedColonist && canQueue(town.id, UNITS[0]!.id) ? UNITS[0] : militaryCount + plannedMilitary < formationTarget || missingRole ? recruit : undefined);
    const caravan = item?.id === UNITS[0]!.id ? Math.min(caravanPurse, item.coinCost) : 0;
    if (item && budget + caravan >= item.coinCost) {
      plans.push({ type: 'queue', factionId, settlementId: town.id, itemId: item.id });
      caravanPurse -= caravan;
      budget -= item.coinCost - caravan;
      if (units.has(item.id)) plannedUpkeep += units.get(item.id)!.upkeep;
      if (item.id === 'unit.colonist') plannedColonist = true;
      if (units.has(item.id) && item.id !== 'unit.colonist') { plannedMilitary++; rosterCounts.set(item.id, (rosterCounts.get(item.id) ?? 0) + 1); }
    }
  }
  // Rules 25: a realm wider than one turn's orders leaves standing charters behind
  // it, so a hearth the planner never reached still builds itself out. Works alone:
  // a charter must never spend on companies the planner has not budgeted upkeep for.
  const chartered = new Set(view.charters.map(charter => charter.settlementId));
  const delegated = unreached.filter(id => !chartered.has(id)).slice(0, 8);
  for (const settlementId of delegated) plans.push({ type: 'setCharter', factionId, settlementId, focus: 'works', ceiling: 24 });
  if (delegated.length) reasons.push(`Leave ${delegated.length} outlying hearth${delegated.length === 1 ? '' : 's'} a Works charter: the realm is too wide to order every hearth each turn.`);
  const development = planDevelopment(view, Math.max(0, view.treasury - budget + 24), Math.max(0, recurringBudget - plannedUpkeep));
  // Training quotes were observed before this batch's missions/embarkation.
  // Execute paid development first so those later transitions cannot stale them.
  plans.unshift(...development.commands); budget -= development.coinSpent;
  const road = planRoadAcceleration(view, Math.max(0, budget - 24));
  // Its quote depends on current worker sight. Execute before any officer/boarding/march
  // proposal can remove that sight; the total budget already accounts for every order.
  if (road.command) { plans.unshift(road.command); reasons.push(road.reason!); budget -= road.coinSpent; }
  const land = planLand(view, Math.max(0, budget - 24), new Set(plans.flatMap(command => command.type === 'queue' ? [command.settlementId] : [])));
  plans.push(...land.commands); reasons.push(...land.reasons); budget -= land.coinSpent;
  const claimed = new Set<number>();
  const navigation = createNavigation(view);
  const wars = new Set(view.wars);
  // Rules 50: a war declared on a realm brings its allies in at once, so a later order in this batch against one of them would be refused as already at war.
  const alliesOfRealm = (id: string): string[] => (view.alliances?.pacts ?? []).filter(pact => pact.parties.includes(id)).map(pact => pact.parties[0] === id ? pact.parties[1] : pact.parties[0]);
  // Rules 58: so does its patron.
  const patronOfRealm = (id: string): string | undefined => view.diplomacy.clients.find(bond => bond.clientId === id)?.patronId;
  const openWar = (id: string): void => { wars.add(id); for (const ally of alliesOfRealm(id)) if (!protectedIds.has(ally)) wars.add(ally); const patron = patronOfRealm(id); if (patron && !protectedIds.has(patron)) wars.add(patron); };
  const settlementNames = new Set(ownSettlements.map(town => town.name));
  const foundingCells = view.settlements.map(town => town.cell);
  let hearthNumber = ownSettlements.length;
  let foundingCount = ownSettlements.length, foundingBudget = budget + foundingReserve;
  // A hearth founded beside a seam this pass takes its name, its ground and its founding fee before any other caravan settles.
  for (const command of expedition?.commands ?? []) if (command.type === 'found') {
    settlementNames.add(command.name); foundingCount++;
    const caravan = view.armies.find(army => army.id === command.armyId);
    if (caravan) foundingCells.push(caravan.cell);
  }
  const reorganized = new Set<string>();
  const ownTownCells = new Set(ownSettlements.map(town => town.cell));
  // A charted foreign border is a discovery clue, not permission to attack or a
  // revealed settlement. A nearby wayfinder can approach it to establish contact.
  const foreignBorders = view.cells.filter(cell => cell.factionId && cell.factionId !== factionId);
  const borderStride = Math.max(1, Math.ceil(foreignBorders.length / 64));
  const contactClues = foreignBorders.filter((_, index) => index % borderStride === 0).slice(0, 64);
  // Keep one fast reconnaissance detachment independent. Other recruits join real field armies.
  const explorerId = ownArmies.find(army => army.formations.length === 1 && army.unitId === 'unit.scout')?.id;
  // The hearth holding the seam objective is besieged by the strongest company
  // beside it, so a weaker one does not take the siege from the column.
  const ownField = ownArmies.filter(army => army.canAttack && !army.canFound && army.id !== explorerId);
  const strongestBeside = (army: typeof ownArmies[number], town: { cell: number }): boolean => !ownField.some(other => other.id !== army.id
    && hexDistance(other.cell, town.cell, view.width) === 1 && (other.strength > army.strength || (other.strength === army.strength && other.id < army.id)));
  // Companies gathering for the seam share the rally hex instead of each claiming its own.
  const rallyClaimed = new Set<number>();
  const groups = new Map<number, typeof ownArmies>();
  const desiredConcentration = (army: typeof ownArmies[number]): number => army.commander
    ? Math.min(army.formationCapacity, Math.max(12, ...enemies.filter(enemy => hexDistance(army.cell, enemy.cell, view.width) <= 18).map(enemy => enemy.formations.length + 2)))
    : Math.min(6, army.formationCapacity);
  for (const army of ownArmies) if (!army.canFound && army.id !== explorerId && !besiegers.has(army.id) && !naval.heldArmyIds.has(army.id) && !surveying.has(army.id) && !army.reorganizationBlocker) {
    const group = groups.get(army.cell) ?? []; group.push(army); groups.set(army.cell, group);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => Number(Boolean(b.commander)) - Number(Boolean(a.commander)) || b.formations.length - a.formations.length || (a.id < b.id ? -1 : 1));
    const target = group[0]; if (!target) continue;
    let size = target.formations.length;
    let commanderCount = Number(Boolean(target.commander));
    let companionCount = target.agents.length;
    for (const source of group.slice(1)) {
      const option = source.mergeOptions.find(option => option.armyId === target.id);
      if (plans.length >= 112 || !option?.canMerge || size + source.formations.length > Math.min(desiredConcentration(target), option.resultCapacity) || commanderCount + Number(Boolean(source.commander)) > 1 || companionCount + source.agents.length > 2) continue;
      plans.push({ type: 'mergeArmies', factionId, sourceArmyId: source.id, targetArmyId: target.id });
      reorganized.add(source.id); reorganized.add(target.id); size += source.formations.length;
      commanderCount += Number(Boolean(source.commander)); companionCount += source.agents.length;
      if (reasons.length < 16) reasons.push(`Concentrate ${source.name} with ${target.name}: ${size} formations in one field army.`);
    }
  }
  for (const army of rotate(ownArmies, 32).slice(0, 128)) {
    if (plans.length >= 128) break;
    if (besiegers.has(army.id) || reorganized.has(army.id) || naval.heldArmyIds.has(army.id) || surveying.has(army.id)) continue; // Composition/assignment/transport changes need fresh facts.
    const portSite = coastalFoundingSite(view, army);
    if (army.canFound && portSite !== null && portSite !== army.cell && view.growth && sparseContactNeeded(view) && view.factions.length === 1) {
      const route = view.routes.find(route => route.armyId === army.id);
      if (route?.status === 'active') {
        if (reasons.length < 16) reasons.push(`${army.id} continues its saved maritime outlet route to ${portSite}; do not replace it with local exploration.`);
        continue;
      }
      const preview = getMovementQuery(view, army.id, portSite).preview;
      if (preview?.canQueue && preview.action === 'move') {
        plans.push({ type: 'queueMovement', factionId, armyId: army.id, target: portSite });
        reasons.push(`${army.id} retains a charted ${preview.cost}-movement route to a maritime outlet; pay founding and harbor costs on arrival.`);
      }
      else if (reasons.length < 16) reasons.push(`${army.id} waits on its maritime outlet route: ${preview?.blocker ?? 'no observed route is available'}`);
      continue;
    }
    if (army.canFound && (portSite === null || portSite === army.cell) && army.movement > 0 && !cells.get(army.cell)?.settlementId && foundingCells.every(cell => hexDistance(cell, army.cell, view.width) >= settlementSpacing(view, army.cell)) && (!view.growth || foundingBudget >= foundingCoinCost(foundingCount))) {
      let name: string;
      do { name = `Hearth ${++hearthNumber}`; } while (settlementNames.has(name));
      settlementNames.add(name);
      foundingCells.push(army.cell);
      if (view.growth) foundingBudget -= foundingCoinCost(foundingCount++);
      plans.push({ type: 'found', factionId, armyId: army.id, name });
      continue;
    }
    if (army.movement <= 0) continue;
    const adjacent = neighbors(army.cell, view.width, view.height);
    // One representative per adjacent stack bounds public attack queries to six;
    // strengthByCell still includes every container and strategic reserve.
    const targets = adjacent.flatMap(cell => (enemyByCell.get(cell) ?? []).slice(0, 1));
    const military = army.canAttack && !army.canFound && army.id !== explorerId && !army.commandBlocker;
    if (military) {
      if (army.morale < 35 || army.fatigue > 65) {
        if (reasons.length < 16) reasons.push(`${army.id} rests to recover morale and fatigue.`);
        continue;
      }
      const target = targets.find(other => {
        // Reserves remain a strategic threat, even when only a contingent fights.
        if (protectedIds.has(other.factionId) || (strengthByCell.get(other.cell) ?? 0) > army.strength || townByCell.has(other.cell)) return false;
        if (wars.has(other.factionId)) {
          const preview = getMovementQuery(view, army.id, other.cell).preview;
          return preview?.action === 'attack' && preview.canMoveNow;
        }
        // Preserve the historical declaration policy. A new contingent still
        // waits for post-declaration canonical legality before issuing its attack.
        const defenders = enemyByCell.get(other.cell) ?? [];
        const terrain = cells.get(other.cell)?.terrain;
        const cost = terrain === 2 || terrain === 3 ? 2 : 1;
        return cost <= army.movement && (other.battleDefense?.engagedFormations ?? defenders.reduce((sum, defender) => sum + defender.formations.length, 0)) <= MAX_ARMY_FORMATIONS;
      });
      if (target && plans.length <= 126 && (!minor || wars.has(target.factionId))) {
        if (!wars.has(target.factionId)) {
          plans.push({ type: 'declareWar', factionId, targetFactionId: target.factionId });
          openWar(target.factionId);
          // New contingent attacks need a real post-declaration movement quote;
          // do not invent a war in the observation to bypass its current blocker.
          if (target.battleDefense) return { commands: plans, reasons };
        }
        plans.push({ type: 'attack', factionId, armyId: army.id, targetArmyId: target.id });
        // Retreats can change occupancy beyond the attacked hex: the next pass needs fresh sight.
        return { commands: plans, reasons };
      }
      const town = adjacent.map(cell => townByCell.get(cell)).find(town => town && !protectedIds.has(town.factionId) && !besiegedTowns.has(town.id) &&
        (strengthByCell.get(town.cell) ?? 0) <= army.strength && (!seamHosts.has(town.id) || strongestBeside(army, town)));
      if (town && plans.length <= 126 && (!minor || wars.has(town.factionId))) {
        if (!wars.has(town.factionId)) {
          plans.push({ type: 'declareWar', factionId, targetFactionId: town.factionId });
          openWar(town.factionId);
        }
        plans.push({ type: 'besiege', factionId, armyId: army.id, settlementId: town.id });
        besiegedTowns.add(town.id);
        reasons.push(`${army.id} invests visible settlement ${town.id}; assess its defenses next pass.`);
        continue;
      }
      if (ownTownCells.has(army.cell) && army.formations.length < (army.commander ? desiredConcentration(army) : 3) && militaryCount + plannedMilitary < formationTarget + 3) {
        const reinforcements = ownSettlements.find(town => town.cell === army.cell)?.queue.some(order => units.has(order.itemId) && order.itemId !== 'unit.colonist') || plans.some(command => command.type === 'queue' && command.settlementId === ownSettlements.find(town => town.cell === army.cell)?.id && units.has(command.itemId) && command.itemId !== 'unit.colonist');
        if (reinforcements) { if (reasons.length < 16) reasons.push(`${army.id} holds its recruitment point for a mixed formation column.`); continue; }
      }
    }
    const nearbyObjectives = military ? objectives.filter(town => hexDistance(army.cell, town.cell, view.width) <= 18) : [];
    const nearbyContacts = army.id === explorerId && !enemyTowns.length && !enemies.length
      ? contactClues.filter(cell => hexDistance(army.cell, cell.cell, view.width) <= 18) : [];
    const nearbyThreat = enemies.filter(enemy => wars.has(enemy.factionId) && hexDistance(army.cell, enemy.cell, view.width) <= 10 && enemy.strength > army.strength).slice(0, 64);
    // Rules 28: a visible enemy depot is a target of opportunity. Taking it strands
    // the force it feeds, but it is never worth marching for and never outranks
    // engaging an enemy army, so it is weighted below the ordinary approach.
    const raidCells = military ? view.depots.filter(depot => wars.has(depot.factionId) && hexDistance(army.cell, depot.cell, view.width) <= 3).map(depot => depot.cell).slice(0, 16) : [];
    // Rules 81: untouched ruins in reach are picked over; never worth more than an enemy depot or a visible enemy.
    const salvageCells = !army.canFound ? view.ruins.filter(ruin => !ruin.salvagedByFactionId && hexDistance(army.cell, ruin.cell, view.width) <= SALVAGE_REACH).map(ruin => ruin.cell).slice(0, 8) : [];
    // The seam objective draws every field army within range of it to the
    // column's rally hex. The company at the rally leads the column: it closes
    // on the hearth holding the seam once that is in sight and otherwise holds
    // the rally for the companies gathering on it.
    const seamApproach = military && objective && rally !== undefined && hexDistance(army.cell, objective.seam.cell, view.width) <= SEAM_OBJECTIVE_RANGE ? rally : undefined;
    let seamTarget = seamApproach;
    if (seamApproach !== undefined && army.cell === seamApproach) {
      const host = enemyTowns.filter(town => seamHosts.has(town.id)).sort((a, b) => hexDistance(a.cell, army.cell, view.width) - hexDistance(b.cell, army.cell, view.width) || (a.id < b.id ? -1 : 1))[0];
      if (host && !adjacent.includes(host.cell)) seamTarget = host.cell;
      else {
        if (reasons.length < 16) reasons.push(`${army.id} holds the column's rally before the ${objective!.seam.pathName.toLowerCase()} seam.`);
        continue;
      }
    }
    const score = (cell: number): number => {
      const distance = Math.min(20, ...ownSettlements.map(town => hexDistance(cell, town.cell, view.width)));
      const invading = nearbyObjectives.length > 0;
      const approach = seamTarget !== undefined ? -hexDistance(cell, seamTarget, view.width) * 500
        : invading ? Math.max(...nearbyObjectives.map(town => (priority(town) ? 1000 : 0) - hexDistance(cell, town.cell, view.width) * 500))
        : raidCells.length ? -Math.min(...raidCells.map(post => hexDistance(cell, post, view.width))) * 80
        : salvageCells.length && !(military && approachCells.length) ? -Math.min(...salvageCells.map(ruin => hexDistance(cell, ruin, view.width))) * 300
          : military && approachCells.length ? -Math.min(...approachCells.map(enemy => hexDistance(cell, enemy, view.width))) * 100 : 0;
      const danger = nearbyThreat.reduce((sum, enemy) => sum + Math.max(0, 5 - hexDistance(cell, enemy.cell, view.width)) * 1200, 0);
      return (portSite !== null ? -hexDistance(cell, portSite, view.width) * 500 : army.canFound ? view.growth ? settlementSiteValue(view, cell) : distance * 100
        : nearbyContacts.length ? -Math.min(...nearbyContacts.map(clue => hexDistance(cell, clue.cell, view.width))) * 500 : approach) - danger;
    };
    const strategic = army.canFound || nearbyContacts.length > 0 || raidCells.length > 0 || salvageCells.length > 0 || seamTarget !== undefined || military && approachCells.length > 0 || enemies.some(enemy => wars.has(enemy.factionId) && hexDistance(army.cell, enemy.cell, view.width) <= 10);
    const distantContact = !strategic && sparseContactNeeded(view) && army.id === explorerId && view.factions.length === 1;
    // One scout broadens the contact search while ordinary field armies retain
    // local exploration. Only new sight earns the public inward bearing: zero
    // gain still invokes the bounded frontier search, never a center magnet.
    const chartCenter = Math.floor(view.height / 2) * view.width + Math.floor(view.width / 2);
    const target = navigation.destination(army, army.sight, seamTarget !== undefined && seamTarget === seamApproach ? rallyClaimed : claimed, strategic ? score : undefined, undefined,
      distantContact ? (cell, gain) => gain * 100 + (gain > 0 ? (hexDistance(army.cell, chartCenter, view.width) - hexDistance(cell, chartCenter, view.width)) * 500 : 0) : undefined);
    if (target !== undefined) {
      claimed.add(target);
      plans.push({ type: 'moveTo', factionId, armyId: army.id, target });
      if (reasons.length < 16) reasons.push(`${army.id} ${strategic ? 'advances toward its visible objective' : 'explores new ground'} using its available movement budget.`);
    }
  }
  return { commands: [...(shelter?.commands ?? []), ...surveysBeforeMarches(view, plans), ...(hearthAnswers?.commands ?? [])], reasons };
}
