import { assertNoLandPolicies, landPolicyStateSchema, validateLandPolicies } from './land-policy-state';
import { assertNoWorkerPolicies, workerPolicyStateSchema, validateWorkerPolicies } from './worker-policy-state';
import { assertNoPatrols, patrolStateSchema, validatePatrols } from './patrol-state';
import { assertNoSelectionGroups, selectionGroupCounterSchema, selectionGroupStateSchema, validateSelectionGroups } from './selection-groups';
import { assertNoTheaters, assertNoTheaterReinforcements, defenseTheaterV33StateSchema, defenseTheaterV34StateSchema, defenseTheaterStateSchema, theaterCounterSchema, validateTheaters } from './theater-state';
import { assertNoSupplyAccess, createSupplyAccess, supplyAccessStateSchema, validateSupplyAccess } from './supply-access-state';
import { battleDevelopmentSchema, battleDevelopmentEffects } from './combat/development-snapshot';
import { sortedExploredCells } from './canonical-cells';
import { isCityState, legalFactionColors } from './seats';
import { sealBattleReport, sealedProjection } from './battle-record';
import { selectDefendingArmies } from './battle-frontage';
import { isHull } from './combat/individual';
import { createDevelopmentState, developmentStateSchema, validateDevelopment } from './development';
import { resourceStateSchema, validateResources } from './resources';
import { z } from 'zod';
import { ARCANE_DISCOVERIES, BUILDINGS, IMPROVEMENTS, UNIFICATION_VICTORY, CHARACTER_DEFINITIONS, CHARACTER_SKILLS, COMMANDER_ABILITIES, CONTENT_HASH, DOCTRINES, hearthEventsForRules, FACTIONS, FACTION_ROSTERS, UNITS, campaignPaceSchema, checksum, legacyRosterVersionSchema, rosterVersionSchema, CITY_STATES } from '@theandril/content';
import { BIOME, MAP_TYPES, deriveBiomes, deriveWaterDepth, isLake, isPassable, isValidBiome, neighbors, SeededRandom, supportedLayouts, validateHydrology, type MapLayout } from '@theandril/mapgen';
import { emptyRoadState, roadStateSchema, validateRoads } from './roads';
import { applyCommand, initializeLegacyLand } from './simulation';
import { emptyLandState, landStateSchema, landStateV15Schema, landStateV10Schema, validateLand, validateLandKnowledge } from './territory';
import { cellsWithin, rebuildIndexes, claimSightEnabled } from './visibility';
import type { Army, CampaignBattle, GameCommand, GameState } from './types';
import { battleStateSchema, schema15BattleStateSchema, legacyBattleStateSchema, schema13BattleStateSchema } from './combat';
import { arcaneResearchSchema, arcaneResearchV31Schema, validateArcaneResearch } from './magic';
import { battleAbilityStateSchema, validateBattleAbilities } from './battle-abilities';
import { MAX_BATTLE_REPORTS } from './warfare';
import { createDiplomacy, diplomacyStateSchema, historicalDiplomacySchema, validateDiplomacy } from './diplomacy';
import { clientBondSchema, clientOfferSchema } from './clients';
import { arcaneSurveySchema, hasArcaneSurveys, validateArcaneSurveys, arcaneSearchSchema, hasArcaneSearches, validateArcaneSearches } from './arcane-sites';
import { assertNoSubjectRule, captureDecisionSchema, captureDecisionV15Schema, captureDecisionV39Schema, ruinSchema, siegeSchema, siegeV20Schema, validateSieges } from './siege';
import { assertNoWards, validateWards, wardStateSchema } from './rites';
import { assertHearthEventsWithin, assertNoHearthEvents, emptyHearthEvents, hearthEventStateSchema, validateHearthEvents } from './hearth-events';
import { allianceStateSchema, allianceStateV50Schema, assertNoAllianceCalls, assertNoAlliances, emptyAlliances, validateAlliances } from './alliances';
import { assertNoCrises, assertNoRegionalCrisis, crisisStateSchema, emptyCrises, validateCrises } from './crises';
import { assertNoDemands, demandStateSchema, emptyDemands, validateDemands } from './demands';
import { assertNoRelics, emptyRelics, relicStateSchema, validateRelics } from './relics';
import { assertNoOffices, emptyOffices, officeStateSchema, validateOffices } from './offices';
import { assertNoHires, emptyHires, hireStateSchema, validateHires } from './hires';
import { assertNoTaxes, emptyTaxes, taxStateSchema, validateTaxes } from './taxes';
import { assertNoUnrest, emptyUnrest, unrestStateSchema, validateUnrest } from './unrest';
import { assertNoMapShares, emptyMapShares, mapShareStateSchema, validateMapShares } from './map-sharing';
import { assertNoDeployments, assertNoWings, validateDeployments } from './deployment';
import { assertNoAttunement, createFactionProgression, doctrineEffects, factionProgressionSchema, validateProgression, victoryProjectSchema, victorySchema, victoryV19Schema, victoryV38Schema } from './progression';
import { movementRouteSchema, validateMovement } from './movement';

import { armyMovement, effectiveArmyMovement, armySight } from './army-composition';
import { armyDomain, armyTerrainBlocker, validateTransports } from './naval';
import { charterStateSchema, validateCharters } from './charters';
import { musterStateSchema, postingStateSchema, validatePostings } from './postings';
import { depotStateSchema, validateDepots } from './depots';
import { assertNoSalvage, validateSalvage } from './salvage';
import { assertNoTrade, emptyTrade, tradeStateSchema, validateTrade } from './trade';
import { LEGACY_UNIT_IDS, PRE_SPECIALIST_UNIT_IDS, withRules, type RulesVersion } from './rules';
import { characterAftermathSchema, characterBattleSnapshotSchema, schema13CharacterBattleSnapshotSchema, schema13CharacterSchema, legacyCharacterBattleSnapshotSchema, characterLeadership, characterSkillEffects, characterSchema, characterV63Schema, assertNoNotables, legacyCharacterSchema, rebuildCharacterIndexes, validateCharacters, validateCharacterTraining } from './characters';

export const SAVE_VERSION = 83;
/** The campaign event ring buffer. Declared here because the save schema needs it
 * while the module graph is still loading; the simulation imports it back. */
export const MAX_EVENTS = 200;
/** Rules 18 content, before rules 19 added the Unification victory. */
export const PRE_UNIFICATION_CONTENT_HASH = '98b97bba';
/** Rules 19–20 content, before rules 21 added the city-state roster. */
export const PRE_CITY_STATE_CONTENT_HASH = '3127e431';
/** Rules 21 content, before rules 22 repriced the longest campaign for patronage. */
export const PRE_PATRONAGE_CONTENT_HASH = 'f70d99d5';
/** Rules 22–23 content, before rules 24 added unbinding and culture traditions. */
export const PRE_COUNTER_CONTENT_HASH = 'f4076f55';
/** Rules 24–37 content, before rules 38 added the Attunement victory and path deepening. */
export const PRE_ATTUNEMENT_CONTENT_HASH = '015468d1';
/** Rules 38–39 content, before rules 40 added strategic rites. */
export const PRE_RITE_CONTENT_HASH = '03ac0328';
/** Rules 40 content, before rules 41 added the ward-breaking counter-rite. */
export const PRE_BREAKING_CONTENT_HASH = 'ac80514d';
/** Rules 41 content, before rules 42 added the Flame kindling rite. */
export const PRE_KINDLING_CONTENT_HASH = '78df970c';
/** Rules 42–43 content, before rules 44 re-priced Attunement and the Epic Hearth Exchange. */
export const PRE_SEAM_PRICING_CONTENT_HASH = 'f738e917';
/** Rules 44 content, before rules 45 re-priced Attunement once AI realms guarded their seam hearths. */
export const PRE_SEAM_WATCH_PRICING_CONTENT_HASH = '88b0823d';
/** Rules 45 content, before rules 46 added hearth events. */
export const PRE_EVENTS_CONTENT_HASH = '1f0c41ca';
/** Rules 46 content, the first eight hearth events, before rules 47 added sixteen more. */
export const PRE_EVENTS_II_CONTENT_HASH = '8a737501';
/** Rules 47 content, twenty-four hearth events, before rules 48 added the chains. */
export const PRE_CHAINS_CONTENT_HASH = 'c1e05b8e';
/** Rules 48 content, thirty-three hearth events, before rules 49 added the ages. */
export const PRE_EPOCHS_CONTENT_HASH = '4847de40';
/** Rules 49 and 50 content, the ages, before rules 51 added the landmarks. */
export const PRE_LANDMARKS_CONTENT_HASH = '5b9864d4';
/** The rules 51 pack, before rules 52 added the landmark events. */
export const PRE_LANDMARK_EVENTS_CONTENT_HASH = '33f583e9';
/** The rules 52 pack, before rules 53 added the crises. */
export const PRE_CRISES_CONTENT_HASH = 'd76aa9bb';
/** The rules 53 pack, before rules 54 added the crisis events. */
export const PRE_CRISIS_EVENTS_CONTENT_HASH = 'd50775cf';
/** The rules 54–56 pack, before rules 57 added the second landmark catalogue and its events. */
export const PRE_LANDMARKS_II_CONTENT_HASH = '7cad9f6e';
/** The rules 57–58 pack, before rules 59 added the regional crises and their events. */
export const PRE_REGIONAL_CRISES_CONTENT_HASH = '0eed2d1a';
/** The rules 59 pack, before rules 60 added the city-states' trade goods. */
export const PRE_TRADE_GOODS_CONTENT_HASH = 'b48e6615';
/** The rules 60–61 pack, before rules 62 added the third hearth-event catalogue. */
export const PRE_EVENTS_III_CONTENT_HASH = 'acd39799';
/** The rules 62 pack, before rules 63 added the relics. */
export const PRE_RELICS_CONTENT_HASH = '85443208';
/** The rules 63 pack, before rules 64 added the notable characters. */
export const PRE_NOTABLES_CONTENT_HASH = '513decf2';
/** The rules 64 pack, before rules 65 added the offices. */
export const PRE_OFFICES_CONTENT_HASH = '7bcec806';
/** The rules 65 pack, seventy-five hearth events, before rules 66 added fifteen more. */
export const PRE_EVENTS_IV_CONTENT_HASH = 'cf5b6321';
/** The rules 66 pack, three rites, before rules 67 added the ember host. */
export const PRE_SUMMONING_CONTENT_HASH = 'e291469e';
/** The rules 67 and 68 pack, twenty-four city-states, before rules 69 added the second roster. */
export const PRE_CITY_STATES_II_CONTENT_HASH = '1bd6624e';
/** The rules 69 through 72 pack, ninety hearth events, before rules 73 added fifteen more. */
export const PRE_EVENTS_V_CONTENT_HASH = 'd1205eae';
/** The rules 73 pack, one hundred and five hearth events, before rules 74 added fifteen more. */
export const PRE_EVENTS_VI_CONTENT_HASH = '4c666e0d';
/** The rules 74 through 76 pack, before rules 77 added the city-state kinds. */
export const PRE_KINDS_CONTENT_HASH = '56bc355d';
/** The rules 77 pack, one hundred and twenty hearth events and the city-state kinds, before rules 78 added fifteen more events. */
export const PRE_EVENTS_VII_CONTENT_HASH = 'a1d7c299';
/** The rules 78 pack, one hundred and thirty-five hearth events, before rules 79 added the last fifteen. */
export const PRE_EVENTS_VIII_CONTENT_HASH = '909bc40d';
/** Rules 16–17 content, before rules 18 rebalanced campaign pacing. */
export const PRE_PACING_CONTENT_HASH = 'b79c78ed';
export const PRE_DEVELOPMENT_CONTENT_HASH = 'eec4003a';
export const PRE_SPECIALIST_CONTENT_HASH = 'b6e3bce2';
export const PRE_BATTLE_CONTENT_HASH = '07a58d4f';
export const PRE_EXPANDED_ROSTER_CONTENT_HASH = '3c54fb02';
export const PRE_GEOGRAPHY_CONTENT_HASH = '3c54fb02';
export const PRE_CITY_RESEARCH_CONTENT_HASH = '4c2fed32';
export const PRE_ROSTER_CONTENT_HASH = '9418e598';
export const PRE_TERRITORY_CONTENT_HASH = '257e1e91';
export const PRE_NAVAL_CONTENT_HASH = '9442246b';
export const PRE_CHARACTER_CONTENT_HASH = '96918834';
export const PRE_ARMY_CONTENT_HASH = '3139d4e7';
export const PRE_TRAVEL_CONTENT_HASH = '3139d4e7';
export const PRE_PROGRESSION_CONTENT_HASH = '4dec81ae';
/** The only v1 content pack whose unchanged economic fields can migrate safely. */
export const PRE_COMBAT_CONTENT_HASH = '7baddaff';
const integer = z.number().int().min(0).max(1_000_000_000);
const id = z.string().min(1).max(100).regex(/^[a-z][a-z0-9_.-]*$/);
const name = z.string().min(1).max(80).refine(value => value.trim() === value && [...value].every(char => char.charCodeAt(0) >= 32 && char !== '<' && char !== '>'));
const cell = z.number().int().min(0).max(349_999);
const worldV4Schema = z.object({
  seed: z.number().int().min(0).max(0xffff_ffff), width: z.number().int().min(1).max(4096), height: z.number().int().min(1).max(4096),
  terrain: z.array(z.number().int().min(0).max(4)).max(350_000),
  fertility: z.array(z.number().int().min(0).max(100)).max(350_000),
  starts: z.array(cell).min(1).max(48),
}).strict();
const worldV7Schema = worldV4Schema.extend({ biome: z.array(z.number().int().min(0).max(9)).max(350_000), generatorVersion: z.union([z.literal(1), z.literal(2)]) }).strict();
const worldV8Schema = worldV7Schema.extend({ generatorVersion: z.union([z.literal(1), z.literal(2), z.literal(3)]), waterDepth: z.array(z.number().int().min(0).max(2)).max(350_000) }).strict();
const worldSchema = worldV8Schema.extend({ generatorVersion: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]), biome: z.array(z.number().int().refine(isValidBiome, 'Unknown biome')).max(350_000) }).strict();
const factionSchema = z.object({ id, definitionId: id, name, color: z.number().int().min(0).max(0xffffff), treasury: integer, knowledge: integer }).strict();
const armyV1Schema = z.object({ id, factionId: id, name, unitId: id, cell, movement: integer, strength: integer.positive() }).strict();
const armyV5Schema = armyV1Schema.extend({ morale: z.number().int().min(1).max(100), fatigue: z.number().int().min(0).max(100) }).strict();
export const armyFormationSchema = z.object({ id, unitId: id, strength: integer.positive(), morale: z.number().int().min(1).max(100), fatigue: z.number().int().min(0).max(100) }).strict();
const armyV7Schema = z.object({ id, factionId: id, name, cell, movement: integer, formations: z.array(armyFormationSchema).min(1).max(12) }).strict();
const armySchema = armyV7Schema.extend({ formations: z.array(armyFormationSchema).min(1).max(20) }).strict();
/** Rules 75: a land army may carry its deployment doctrine; envelopes before it carry none. */
const armyCurrentSchema = armyV7Schema.extend({ formations: z.array(armyFormationSchema).min(1).max(20), provisions: z.number().int().min(0).max(8).optional(), deployment: z.enum(['shieldwall', 'pikes', 'skirmish', 'wings']).optional() }).strict()
  .refine(army => army.provisions === undefined || armyDomain(army) === 'naval', 'Only a fleet can carry provisions.')
  .refine(army => army.deployment === undefined || armyDomain(army) === 'land', 'Only a land army keeps a deployment.');
/** Omitted stores preserve old save bytes and mean a newly provisioned fleet. */
const armyV31Schema = armySchema.extend({ provisions: z.number().int().min(0).max(8).optional() }).strict()
  .refine(army => army.provisions === undefined || armyDomain(army) === 'naval', 'Only a fleet can carry provisions.');
const settlementV2Schema = z.object({
  id, factionId: id, name, cell, population: z.number().int().min(1).max(20), food: integer,
  buildings: z.array(id).max(1000), queue: z.array(z.object({ itemId: id, progress: integer }).strict()).max(5),
}).strict();
const settlementSchema = settlementV2Schema.extend({ founderFactionId: id, devastation: z.number().int().min(0).max(100), occupationTurns: z.number().int().min(0).max(5) }).strict();
export const eventSchema = z.object({ turn: z.number().int().min(1).max(1_000_000), type: id, message: z.string().min(1).max(400), factionId: id, cell: cell.optional() }).strict();
const stateV1Shape = {
  turn: z.number().int().min(1).max(1_000_000), nextId: integer.positive(), turnOwnerId: id,
  world: worldV4Schema,
  factions: z.array(factionSchema).min(1).max(48),
  armies: z.array(armyV1Schema).max(60_000), settlements: z.array(settlementV2Schema).max(30_000),
  explored: z.array(z.object({ factionId: id, cells: z.array(cell).max(350_000) }).strict()).min(1).max(48),
  events: z.array(eventSchema).max(MAX_EVENTS),
};
const campaignBattleV2Schema = z.object({
  id, turn: z.number().int().min(1).max(1_000_000), attackerId: id, defenderId: id,
  defenderIds: z.array(id).min(1).max(12), attackerFactionId: id, defenderFactionId: id,
  attackerCell: cell, defenderCell: cell,
  initialStrengths: z.array(z.object({ armyId: id, strength: integer.positive() }).strict()).min(2).max(13),
  aftermath: z.array(z.object({ armyId: id, strength: integer, cell: cell.nullable(), outcome: z.enum(['held', 'advanced', 'retreated', 'destroyed']) }).strict()).max(13),
  combat: legacyBattleStateSchema,
}).strict();
const campaignBattleV3Schema = campaignBattleV2Schema.extend({ settlementId: id.nullable(), militiaId: id.nullable(), fortification: z.number().int().min(0).max(3) }).strict();
export const legacyCampaignBattleSchema = campaignBattleV3Schema.extend({ attackerDoctrineId: id.nullable(), defenderDoctrineId: id.nullable() }).strict();
export const schema6CampaignBattleSchema = legacyCampaignBattleSchema.extend({
  rulesVersion: z.union([z.literal(5), z.literal(6)]),
  formationBindings: z.array(z.object({ battleFormationId: id, formationId: id, armyId: id.nullable() }).strict()).min(2).max(24),
  formationStrengths: z.array(z.object({ formationId: id, strength: integer.positive() }).strict()).min(2).max(24),
  formationAftermath: z.array(z.object({ formationId: id, strength: integer }).strict()).max(24),
}).strict();
export const schema7CampaignBattleSchema = schema6CampaignBattleSchema.extend({
  rulesVersion: z.union([z.literal(5), z.literal(6), z.literal(7)]),
  characterSnapshots: z.array(legacyCharacterBattleSnapshotSchema).max(39),
  characterAftermath: z.array(characterAftermathSchema).max(39),
  usedAbilities: z.array(z.object({ characterId: id, abilityId: id }).strict()).max(13),
}).strict();
const transportAftermathSchema = z.object({ armyId: id, name, lostFormationIds: z.array(id).min(1).max(20), outcome: z.enum(['damaged', 'lost']) }).strict();
const transportSnapshotSchema = z.object({ armyId: id, fleetId: id, factionId: id, name, formationIds: z.array(id).min(1).max(20) }).strict();
export const schema13CampaignBattleSchema = schema7CampaignBattleSchema.extend({
  rulesVersion: z.union([z.literal(5), z.literal(6), z.literal(7), z.literal(8)]),
  domain: z.enum(['land', 'naval']), transportAftermath: z.array(transportAftermathSchema).max(320),
  transportSnapshots: z.array(transportSnapshotSchema).max(320),
  defenderIds: z.array(id).min(1).max(20),
  initialStrengths: z.array(z.object({ armyId: id, strength: integer.positive() }).strict()).min(2).max(21),
  aftermath: z.array(z.object({ armyId: id, strength: integer, cell: cell.nullable(), outcome: z.enum(['held', 'advanced', 'retreated', 'destroyed']) }).strict()).max(21),
  combat: schema13BattleStateSchema,
  formationBindings: z.array(z.object({ battleFormationId: id, formationId: id, armyId: id.nullable() }).strict()).min(2).max(40),
  formationStrengths: z.array(z.object({ formationId: id, strength: integer.positive() }).strict()).min(2).max(40),
  formationAftermath: z.array(z.object({ formationId: id, strength: integer }).strict()).max(40),
  characterSnapshots: z.array(schema13CharacterBattleSnapshotSchema).max(63), characterAftermath: z.array(characterAftermathSchema).max(63),
  usedAbilities: z.array(z.object({ characterId: id, abilityId: id }).strict()).max(21),
}).strict();
export const schema15CampaignBattleSchema = schema13CampaignBattleSchema.extend({
  rulesVersion: z.union([z.literal(5), z.literal(6), z.literal(7), z.literal(8), z.literal(9)]),
  combat: schema15BattleStateSchema, characterSnapshots: z.array(characterBattleSnapshotSchema).max(63), abilityState: battleAbilityStateSchema.optional(),
}).strict();
export const campaignBattleSchema = schema15CampaignBattleSchema.extend({ rulesVersion: z.union([z.literal(5), z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10)]), combat: battleStateSchema, developmentSnapshots: z.array(battleDevelopmentSchema).max(40).optional() }).strict();
const stateV1Schema = z.object(stateV1Shape).strict();
const stateV2Shape = {
  ...stateV1Shape, armies: z.array(armyV5Schema).max(60_000),
  wars: z.array(z.tuple([id, id])).max(1128),
  battle: campaignBattleV2Schema.nullable(), battleReports: z.array(campaignBattleV2Schema).max(MAX_BATTLE_REPORTS),
};
const stateV2Schema = z.object(stateV2Shape).strict();
const stateV3Shape = {
  ...stateV2Shape, settlements: z.array(settlementSchema).max(30_000),
  battle: campaignBattleV3Schema.nullable(), battleReports: z.array(campaignBattleV3Schema).max(MAX_BATTLE_REPORTS),
  sieges: z.array(siegeSchema).max(30_000), pendingCapture: captureDecisionV15Schema.nullable(), ruins: z.array(ruinSchema).max(30_000), diplomacy: historicalDiplomacySchema,
};
const stateV3Schema = z.object(stateV3Shape).strict();
const stateV4Schema = stateV3Schema.extend({
  pace: campaignPaceSchema,
  battle: legacyCampaignBattleSchema.nullable(), battleReports: z.array(legacyCampaignBattleSchema).max(MAX_BATTLE_REPORTS),
  progression: z.array(z.object({ factionId: id, ...factionProgressionSchema.shape }).strict()).min(1).max(48),
  projects: z.array(victoryProjectSchema).max(48), victory: victorySchema.nullable(),
}).strict();
const stateV5Schema = stateV4Schema.extend({ world: worldV7Schema, routes: z.array(movementRouteSchema).max(60_000) }).strict();
const stateV6Schema = stateV5Schema.extend({ armies: z.array(armyV7Schema).max(60_000), battle: schema6CampaignBattleSchema.nullable(), battleReports: z.array(schema6CampaignBattleSchema).max(MAX_BATTLE_REPORTS) }).strict();
const stateV7Schema = stateV6Schema.extend({ characters: z.array(legacyCharacterSchema).max(4608), battle: schema7CampaignBattleSchema.nullable(), battleReports: z.array(schema7CampaignBattleSchema).max(MAX_BATTLE_REPORTS) }).strict();
const stateV8Schema = stateV7Schema.extend({ world: worldV8Schema, armies: z.array(armySchema).max(60_000), characters: z.array(schema13CharacterSchema).max(4608), battle: schema13CampaignBattleSchema.nullable(), battleReports: z.array(schema13CampaignBattleSchema).max(MAX_BATTLE_REPORTS), transports: z.array(z.object({ armyId: id, fleetId: id }).strict()).max(60_000) }).strict();
const stateV9Schema = stateV8Schema.extend({ world: worldSchema, land: landStateV10Schema }).strict();
// This schema must never inherit a later roster enum through an expanded alias.
const stateV10Schema = stateV9Schema.extend({ rosterVersion: legacyRosterVersionSchema }).strict();
const stateV11Schema = stateV10Schema.extend({ land: landStateV15Schema }).strict();
const modernWorldSchema = worldSchema.extend({ generatorVersion: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7)]), layout: z.enum(['legacy', 'continents', 'islands', 'archipelago']), hydrology: z.array(z.number().int().min(0).max(63)).max(350_000) }).strict();
const stateV12Schema = stateV11Schema.extend({ world: modernWorldSchema, roads: roadStateSchema }).strict();
const stateV13Schema = stateV12Schema.extend({ rosterVersion: rosterVersionSchema }).strict();
const stateV15Schema = stateV13Schema.extend({ characters: z.array(characterV63Schema).max(4608), battle: schema15CampaignBattleSchema.nullable(), battleReports: z.array(schema15CampaignBattleSchema).max(MAX_BATTLE_REPORTS), arcaneResearch: arcaneResearchV31Schema }).strict();
const stateV17Schema = stateV15Schema.extend({
  pendingCapture: captureDecisionSchema.nullable(),
  resources: resourceStateSchema, development: developmentStateSchema, land: landStateSchema,
  battle: campaignBattleSchema.nullable(), battleReports: z.array(campaignBattleSchema).max(MAX_BATTLE_REPORTS),
  settlements: z.array(settlementSchema.extend({ population: z.number().int().positive().safe(), food: z.number().int().nonnegative().safe() }).strict()).max(350_000),
  factions: z.array(factionSchema.extend({ treasury: z.number().int().nonnegative().safe(), knowledge: z.number().int().nonnegative().safe() }).strict()).min(1).max(48),
}).strict();
/** Rules 18 accepts generator-8 worlds; older envelopes keep their exact schema. */
const worldV18Schema = modernWorldSchema.extend({ generatorVersion: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7), z.literal(8)]), layout: z.enum(['legacy', ...MAP_TYPES.map(type => type.id)] as [MapLayout, ...MapLayout[]]) }).strict();
const stateV18Schema = stateV17Schema.extend({ world: worldV18Schema }).strict();
/** Rules 19 records Unification bids beside Prosperity projects on the public ledger. */
const stateV19Schema = stateV18Schema.extend({ projects: z.array(victoryProjectSchema).max(96), victory: victoryV19Schema.nullable() }).strict();
/** Rules 20 measures siege supplies in turns of stored food. */
const stateV20Schema = stateV19Schema.extend({ sieges: z.array(siegeV20Schema).max(30_000) }).strict();
/** Rules 21 seats up to 42 realms plus independent city-states. */
export const MAX_FACTIONS = 64;
const stateV21Schema = stateV20Schema.extend({
  world: worldV18Schema.extend({ starts: z.array(cell).min(1).max(MAX_FACTIONS) }).strict(),
  factions: z.array(factionSchema.extend({ treasury: z.number().int().nonnegative().safe(), knowledge: z.number().int().nonnegative().safe() }).strict()).min(1).max(MAX_FACTIONS),
  explored: z.array(z.object({ factionId: id, cells: z.array(cell).max(350_000) }).strict()).min(1).max(MAX_FACTIONS),
  progression: z.array(z.object({ factionId: id, ...factionProgressionSchema.shape }).strict()).min(1).max(MAX_FACTIONS),
  projects: z.array(victoryProjectSchema).max(MAX_FACTIONS * 2), victory: victoryV19Schema.nullable(),
}).strict();
/** Rules 22 records patronage: standing obligations between realms. */
const stateV22Schema = stateV21Schema.extend({ diplomacy: diplomacyStateSchema }).strict();
/** Rules 23 records which realms have surveyed the world's arcane seams. */
const stateV23Schema = stateV22Schema.extend({ arcaneSurveys: arcaneSurveySchema }).strict();
/** Rules 25 records standing production charters. */
const stateV25Schema = stateV23Schema.extend({ charters: charterStateSchema }).strict();
/** Rules 26 records standing army postings and the hearths that muster into them. */
const stateV27Schema = stateV25Schema.extend({ postings: postingStateSchema, musters: musterStateSchema }).strict();
/** Rules 28 records built supply depots. */
const stateV30Schema = stateV27Schema.extend({ depots: depotStateSchema }).strict();
/** Rules 31 makes a fleet's finite stores canonical; old schemas stay strict. */
const stateV31Schema = stateV30Schema.extend({ armies: z.array(armyV31Schema).max(60_000) }).strict();
/** Rules32 adds organizational groups with an independent ID sequence. */
const stateV32Schema = stateV31Schema.extend({ arcaneResearch: arcaneResearchSchema, selectionGroups: selectionGroupStateSchema, nextSelectionGroupId: selectionGroupCounterSchema }).strict();
/** Rules33 records explicitly delegated defense theaters and their bounded run reports. */
const stateV33Schema = stateV32Schema.extend({ theaters: defenseTheaterV33StateSchema, nextTheaterId: theaterCounterSchema }).strict();
/** Current saves require explicit policy defaults; frozen33 rejects those fields. */
const stateV34Schema = stateV33Schema.extend({
  theaters: defenseTheaterV34StateSchema,
  supplyAccess: supplyAccessStateSchema,
}).strict();
const stateV35Schema = stateV34Schema.extend({ patrols: patrolStateSchema }).strict();
const stateV36Schema = stateV35Schema.extend({ workerPolicies: workerPolicyStateSchema }).strict();
const stateV37Schema = stateV36Schema.extend({ landPolicies: landPolicyStateSchema }).strict();
/** Rules 38 records Attunement beside the other two paths on the public ledger. */
const stateV38Schema = stateV37Schema.extend({ projects: z.array(victoryProjectSchema).max(MAX_FACTIONS * 3), victory: victoryV38Schema.nullable() }).strict();
/** Rules 39 lets a pending capture quote subject rule; the content pack is unchanged. */
const stateV39Schema = stateV38Schema.extend({ pendingCapture: captureDecisionV39Schema.nullable(), arcaneSearches: arcaneSearchSchema }).strict();
/** Rules 40 records standing strategic wards. */
const stateV45Schema = stateV39Schema.extend({ wards: wardStateSchema }).strict();
/** Rules 46 records pending hearth events and each realm's last draw for one; rules 47 through 49 add no canonical field. */
const stateV49Schema = stateV45Schema.extend({ hearthEvents: hearthEventStateSchema }).strict();
/** Rules 50 records alliances and the offers of them; rules 51 and 52 add no canonical field. */
const stateV52Schema = stateV49Schema.extend({ alliances: allianceStateV50Schema }).strict();
/** Rules 53 records the standing crisis and the crises past; rules 54 and 55 add no canonical field. */
const stateV55Schema = stateV52Schema.extend({ crises: crisisStateSchema }).strict();
/** Rules 56 records the calls of alliance that were answered; rules 57 through 60 add no canonical field. */
const stateV60Schema = stateV49Schema.extend({ alliances: allianceStateSchema, crises: crisisStateSchema }).strict();
/** Rules 61 records the tribute demands made of city-states; rules 62 adds no canonical field. */
const stateV62Schema = stateV60Schema.extend({ demands: demandStateSchema }).strict();
/** Rules 63 records the relics of the old places and their bearers. */
const stateV63Schema = stateV62Schema.extend({ relics: relicStateSchema }).strict();
/** Rules 64 names the notable figures a realm appoints; the register is the same, each character may carry one more field. */
const stateV64Schema = stateV49Schema.extend({ alliances: allianceStateSchema, crises: crisisStateSchema, demands: demandStateSchema, relics: relicStateSchema, characters: z.array(characterSchema).max(4608) }).strict();
/** Rules 65 records the offices of the realms and their holders; rules 66 and 67 add no canonical field. */
const stateV67Schema = stateV49Schema.extend({ alliances: allianceStateSchema, crises: crisisStateSchema, demands: demandStateSchema, relics: relicStateSchema, characters: z.array(characterSchema).max(4608), offices: officeStateSchema }).strict();
/** Rules 68 records the companies hired from city-states; rules 69 adds no canonical field. */
const stateV69Schema = stateV49Schema.extend({ alliances: allianceStateSchema, crises: crisisStateSchema, demands: demandStateSchema, relics: relicStateSchema, characters: z.array(characterSchema).max(4608), offices: officeStateSchema, hires: hireStateSchema }).strict();
/** Rules 70 records the realms' tax rates. */
const stateV70Schema = stateV49Schema.extend({ alliances: allianceStateSchema, crises: crisisStateSchema, demands: demandStateSchema, relics: relicStateSchema, characters: z.array(characterSchema).max(4608), offices: officeStateSchema, hires: hireStateSchema, taxes: taxStateSchema }).strict();
/** Rules 71 records the unrest in the hearths. */
const stateV71Schema = stateV49Schema.extend({ alliances: allianceStateSchema, crises: crisisStateSchema, demands: demandStateSchema, relics: relicStateSchema, characters: z.array(characterSchema).max(4608), offices: officeStateSchema, hires: hireStateSchema, taxes: taxStateSchema, unrest: unrestStateSchema }).strict();
/** Rules 72 records the maps allies shared; rules 73 and 74 add no canonical field. */
const stateV74Schema = stateV49Schema.extend({ alliances: allianceStateSchema, crises: crisisStateSchema, demands: demandStateSchema, relics: relicStateSchema, characters: z.array(characterSchema).max(4608), offices: officeStateSchema, hires: hireStateSchema, taxes: taxStateSchema, unrest: unrestStateSchema, mapShares: mapShareStateSchema }).strict();
/** Rules 75 lets an army carry its deployment doctrine. */
const stateV82Schema = stateV49Schema.extend({ alliances: allianceStateSchema, crises: crisisStateSchema, demands: demandStateSchema, relics: relicStateSchema, characters: z.array(characterSchema).max(4608), offices: officeStateSchema, hires: hireStateSchema, taxes: taxStateSchema, unrest: unrestStateSchema, mapShares: mapShareStateSchema, armies: z.array(armyCurrentSchema).max(60_000) }).strict();
/** Rules 83 records the trade agreements between realms and the offers of them. */
const stateSchema = stateV82Schema.extend({ trade: tradeStateSchema }).strict();
const searchesFor = (factions: readonly { id: string }[]) => factions.map(faction => ({ factionId: faction.id, cells: [] as number[] })).sort((a, b) => a.factionId < b.factionId ? -1 : 1);
const withLandPolicies = <T extends { factions: { id: string }[] }>(state: T) => ({ ...state, landPolicies: [] as z.infer<typeof landPolicyStateSchema>, arcaneSearches: searchesFor((state as { factions: { id: string }[] }).factions), wards: [] as z.infer<typeof wardStateSchema> });
const withWorkerPolicies = <T extends { factions: { id: string }[] }>(state: T) => ({ ...state, workerPolicies: [] as z.infer<typeof workerPolicyStateSchema>, landPolicies: [] as z.infer<typeof landPolicyStateSchema>, arcaneSearches: searchesFor((state as { factions: { id: string }[] }).factions), wards: [] as z.infer<typeof wardStateSchema> });
const withPatrols = <T extends { factions: { id: string }[] }>(state: T) => ({ ...state, patrols: [] as z.infer<typeof patrolStateSchema>, workerPolicies: [] as z.infer<typeof workerPolicyStateSchema>, landPolicies: [] as z.infer<typeof landPolicyStateSchema>, arcaneSearches: searchesFor((state as { factions: { id: string }[] }).factions), wards: [] as z.infer<typeof wardStateSchema> });
const withLogistics = <T extends { theaters: z.infer<typeof defenseTheaterV33StateSchema>; factions: { id: string }[] }>(state: T) => ({ ...state,
  theaters: state.theaters.map(theater => ({ ...theater, reinforcementLimit: 0, reinforcementHolds: [] })), supplyAccess: createSupplyAccess(), patrols: [] as z.infer<typeof patrolStateSchema>, workerPolicies: [] as z.infer<typeof workerPolicyStateSchema>, landPolicies: [] as z.infer<typeof landPolicyStateSchema>, arcaneSearches: searchesFor((state as { factions: { id: string }[] }).factions), wards: [] as z.infer<typeof wardStateSchema> });
const emptyTheaters = (factions: readonly { id: string }[]) => ({ theaters: [] as z.infer<typeof defenseTheaterV34StateSchema>, nextTheaterId: 1, supplyAccess: createSupplyAccess(), patrols: [] as z.infer<typeof patrolStateSchema>, workerPolicies: [] as z.infer<typeof workerPolicyStateSchema>, landPolicies: [] as z.infer<typeof landPolicyStateSchema>, arcaneSearches: searchesFor(factions), wards: [] as z.infer<typeof wardStateSchema> });
const withTheaters = <T extends { factions: { id: string }[] }>(state: T) => ({ ...state, ...emptyTheaters(state.factions) });
const withSelectionGroups = <T extends { factions: { id: string }[] }>(state: T) => withTheaters({ ...state, selectionGroups: [] as z.infer<typeof selectionGroupStateSchema>, nextSelectionGroupId: 1 });
const withDepots = <T extends { factions: { id: string }[] }>(state: T) => withSelectionGroups({ ...state, depots: [] as z.infer<typeof depotStateSchema> });
/** A campaign before these registers is identical to one whose realms hold none. */
const withCharters = <T extends { factions: { id: string }[] }>(state: T) => ({ ...state, charters: [] as z.infer<typeof charterStateSchema>, ...emptyOrders(state.factions) });
const emptyOrders = (factions: readonly { id: string }[]) => ({ ...emptyTheaters(factions), selectionGroups: [] as z.infer<typeof selectionGroupStateSchema>, nextSelectionGroupId: 1, postings: [] as z.infer<typeof postingStateSchema>, musters: [] as z.infer<typeof musterStateSchema>, depots: [] as z.infer<typeof depotStateSchema> });
const withOrders = <T extends { factions: { id: string }[] }>(state: T) => ({ ...state, ...emptyOrders(state.factions) });
/** Older envelopes carry no patronage; their states gain empty registers on load.
 * The original bytes are verified first, then the upgraded state is re-sealed. */
const withPatronage = <T extends { diplomacy: z.infer<typeof historicalDiplomacySchema>; factions: { id: string }[] }>(state: T) =>
  ({ ...state, diplomacy: { ...state.diplomacy, clients: [] as z.infer<typeof clientBondSchema>[], clientOffers: [] as z.infer<typeof clientOfferSchema>[] }, arcaneSurveys: state.factions.map(faction => ({ factionId: faction.id, cells: [] as number[] })).sort((a, b) => a.factionId < b.factionId ? -1 : 1), charters: [] as z.infer<typeof charterStateSchema>, ...emptyOrders(state.factions) });
/** A rules-22 campaign hides no seams; one that never surveyed any is identical. */
const withSeams = <T extends { factions: { id: string }[] }>(state: T) =>
  ({ ...state, arcaneSurveys: state.factions.map(faction => ({ factionId: faction.id, cells: [] as number[] })).sort((a, b) => a.factionId < b.factionId ? -1 : 1), charters: [] as z.infer<typeof charterStateSchema>, ...emptyOrders(state.factions) });
const saveSchema = z.object({ version: z.literal(83), gameVersion: z.literal('0.1.0'), contentHash: z.string(), stateChecksum: z.string().regex(/^[a-f0-9]{8}$/), state: stateSchema }).strict();
/** v50 through v52 envelopes carry the rules 50 state and differ only in their version and the pack they were sealed under; the wrapper below adds what rules 53 records. */
/** v53 through v55 envelopes carry the rules 53 state and differ only in their version and, for v53, the pack it was sealed under; the wrapper below adds what rules 56 records. */
/** v56 through v60 envelopes carry the rules 56 state and differ in their version and the pack they were sealed under; the wrapper below adds what rules 61 records. */
/** v61 and v62 envelopes carry the rules 61 state and differ in their version and the pack they were sealed under; the wrapper below adds what rules 63 records. */
/** v72 through v74 envelopes carry the rules 72 state and differ in their version and the pack they were sealed under; no army of them carries a doctrine. */
/** Rules 76 adds a doctrine value only; a v75 envelope differs in its version and may not name the wings. Rules 77 changes content only; a v76 envelope differs in its version and the pack it was sealed under. */
/** v75 through v82 envelopes carry the rules 75 state (the ruin's salvage optional from v81) and differ in their version and the pack they were sealed under; the wrapper in parseSave adds what rules 83 records. */
type Through82 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV82Schema> };
const saveV82Schema = saveSchema.extend({ version: z.literal(82), state: stateV82Schema }).strict();
/** Rules 78 through 80 change no canonical field; v77 and v78 envelopes differ only in their version and the pack they were sealed under, a v79 envelope only in its version. */
/** Rules 82 changes no canonical field; a v81 envelope differs only in its version. */
const saveV81Schema = saveSchema.extend({ version: z.literal(81), state: stateV82Schema }).strict();
/** A v80 envelope carries no salvage; rules 81 adds one optional field to the ruin. */
const saveV80Schema = saveSchema.extend({ version: z.literal(80), state: stateV82Schema }).strict();
const saveV79Schema = saveSchema.extend({ version: z.literal(79), state: stateV82Schema }).strict();
const saveV78Schema = saveSchema.extend({ version: z.literal(78), state: stateV82Schema }).strict();
const saveV77Schema = saveSchema.extend({ version: z.literal(77), state: stateV82Schema }).strict();
const saveV76Schema = saveSchema.extend({ version: z.literal(76), state: stateV82Schema }).strict();
const saveV75Schema = saveSchema.extend({ version: z.literal(75), state: stateV82Schema }).strict();
type Through74 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV74Schema> };
const saveV74Schema = saveSchema.extend({ version: z.literal(74), state: stateV74Schema }).strict();
const saveV73Schema = saveSchema.extend({ version: z.literal(73), state: stateV74Schema }).strict();
const saveV72Schema = saveSchema.extend({ version: z.literal(72), state: stateV74Schema }).strict();
/** A v71 envelope carries the rules 71 state and differs in its version; the wrapper below adds what rules 72 records. */
type Through71 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV71Schema> };
const saveV71Schema = saveSchema.extend({ version: z.literal(71), state: stateV71Schema }).strict();
/** A v70 envelope carries the rules 70 state and differs in its version; the wrapper below adds what rules 71 records. */
type Through70 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV70Schema> };
const saveV70Schema = saveSchema.extend({ version: z.literal(70), state: stateV70Schema }).strict();
/** v68 and v69 envelopes carry the rules 68 state and differ in their version and the pack they were sealed under; the wrapper below adds what rules 70 records. */
type Through69 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV69Schema> };
const saveV69Schema = saveSchema.extend({ version: z.literal(69), state: stateV69Schema }).strict();
const saveV68Schema = saveSchema.extend({ version: z.literal(68), state: stateV69Schema }).strict();
/** v65 through v67 envelopes carry the rules 65 state and differ in their version and the pack they were sealed under; the wrapper below adds what rules 68 records. */
type Through67 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV67Schema> };
const saveV67Schema = saveSchema.extend({ version: z.literal(67), state: stateV67Schema }).strict();
const saveV66Schema = saveSchema.extend({ version: z.literal(66), state: stateV67Schema }).strict();
const saveV65Schema = saveSchema.extend({ version: z.literal(65), state: stateV67Schema }).strict();
/** A v64 envelope carries the rules 64 state and differs in its version and the pack it was sealed under; the wrapper below adds what rules 65 records. */
type Through64 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV64Schema> };
const saveV64Schema = saveSchema.extend({ version: z.literal(64), state: stateV64Schema }).strict();
/** A v63 envelope carries the rules 63 state and differs in its version and the pack it was sealed under; no character of it is a notable figure. */
type Through63 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV63Schema> };
const saveV63Schema = saveSchema.extend({ version: z.literal(63), state: stateV63Schema }).strict();
type Through62 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV62Schema> };
const saveV62Schema = saveSchema.extend({ version: z.literal(62), state: stateV62Schema }).strict();
const saveV61Schema = saveSchema.extend({ version: z.literal(61), state: stateV62Schema }).strict();
type Through60 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV60Schema> };
const saveV60Schema = saveSchema.extend({ version: z.literal(60), state: stateV60Schema }).strict();
const saveV59Schema = saveSchema.extend({ version: z.literal(59), state: stateV60Schema }).strict();
const saveV58Schema = saveSchema.extend({ version: z.literal(58), state: stateV60Schema }).strict();
const saveV57Schema = saveSchema.extend({ version: z.literal(57), state: stateV60Schema }).strict();
const saveV56Schema = saveSchema.extend({ version: z.literal(56), state: stateV60Schema }).strict();
type Through55 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV55Schema> };
const saveV55Schema = saveSchema.extend({ version: z.literal(55), state: stateV55Schema }).strict();
const saveV54Schema = saveSchema.extend({ version: z.literal(54), state: stateV55Schema }).strict();
const saveV53Schema = saveSchema.extend({ version: z.literal(53), state: stateV55Schema }).strict();
type Through52 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV52Schema> };
const saveV52Schema = saveSchema.extend({ version: z.literal(52), state: stateV52Schema }).strict();
const saveV51Schema = saveSchema.extend({ version: z.literal(51), state: stateV52Schema }).strict();
const saveV50Schema = saveSchema.extend({ version: z.literal(50), state: stateV52Schema }).strict();
/** v46 through v49 envelopes carry the rules 46 state and differ only in their version and the pack they were sealed under; the wrapper below adds what rules 50 records. */
type Through49 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV49Schema> };
const saveV49Schema = saveSchema.extend({ version: z.literal(49), state: stateV49Schema }).strict();
const saveV48Schema = saveSchema.extend({ version: z.literal(48), state: stateV49Schema }).strict();
const saveV47Schema = saveSchema.extend({ version: z.literal(47), state: stateV49Schema }).strict();
const saveV46Schema = saveSchema.extend({ version: z.literal(46), state: stateV49Schema }).strict();
/** Every envelope through v45 carries the rules 40–45 state; the wrapper below adds what rules 46 records. */
type Through45 = Omit<z.infer<typeof saveSchema>, 'state'> & { state: z.infer<typeof stateV45Schema> };
const saveV45Schema = saveSchema.extend({ version: z.literal(45), state: stateV45Schema }).strict();
/** Rules 41 through 45 change no canonical field; v40 and v41 envelopes differ only in their seals, a v42 envelope only in its version, and rules 44 and 45 each re-price the pack earlier envelopes were sealed under. */
const saveV44Schema = saveSchema.extend({ version: z.literal(44), state: stateV45Schema }).strict();
const saveV43Schema = saveSchema.extend({ version: z.literal(43), state: stateV45Schema }).strict();
const saveV42Schema = saveSchema.extend({ version: z.literal(42), state: stateV45Schema }).strict();
const saveV41Schema = saveSchema.extend({ version: z.literal(41), state: stateV45Schema }).strict();
const saveV40Schema = saveSchema.extend({ version: z.literal(40), state: stateV45Schema }).strict();
const saveV39Schema = saveSchema.extend({ version: z.literal(39), state: stateV39Schema }).strict();
const saveV38Schema = saveSchema.extend({ version: z.literal(38), state: stateV38Schema }).strict();
const saveV37Schema = saveSchema.extend({ version: z.literal(37), state: stateV37Schema }).strict();
const saveV36Schema = saveSchema.extend({ version: z.literal(36), state: stateV36Schema }).strict();
const saveV35Schema = saveSchema.extend({ version: z.literal(35), state: stateV35Schema }).strict();
const saveV34Schema = saveSchema.extend({ version: z.literal(34), state: stateV34Schema }).strict();
const saveV33Schema = saveSchema.extend({ version: z.literal(33), state: stateV33Schema }).strict();
const saveV32Schema = saveSchema.extend({ version: z.literal(32), state: stateV32Schema }).strict();
const saveV31Schema = saveSchema.extend({ version: z.literal(31), state: stateV31Schema }).strict();
const saveV30Schema = saveSchema.extend({ version: z.literal(30), state: stateV30Schema }).strict();
/** Rules 30 carries harbour supply over water, which is derived from the map:
 * a rules-28 state is already the modern shape and only behaviour differs. */
const saveV29Schema = saveV30Schema.extend({ version: z.literal(29) }).strict();
const saveV28Schema = saveV29Schema.extend({ version: z.literal(28) }).strict();
const saveV27Schema = saveSchema.extend({ version: z.literal(27), state: stateV27Schema }).strict();
/** Rules 27 keeps supply lines, which are derived from the map: a rules-26 state
 * is already the rules-27 shape, and only the behaviour it records differs. */
const saveV26Schema = saveV27Schema.extend({ version: z.literal(26) }).strict();
const saveV25Schema = saveSchema.extend({ version: z.literal(25), state: stateV25Schema }).strict();
const saveV24Schema = saveSchema.extend({ version: z.literal(24), state: stateV23Schema }).strict();
/** Rules 24 changed content only, so a rules-23 state is the same shape as a rules-24 one. */
const saveV23Schema = saveV24Schema.extend({ version: z.literal(23) }).strict();
const saveV22Schema = saveSchema.extend({ version: z.literal(22), state: stateV22Schema }).strict();
const saveV21Schema = saveSchema.extend({ version: z.literal(21), state: stateV21Schema }).strict();
const saveV20Schema = saveSchema.extend({ version: z.literal(20), state: stateV20Schema }).strict();
const saveV19Schema = saveSchema.extend({ version: z.literal(19), state: stateV19Schema }).strict();
const saveV18Schema = saveSchema.extend({ version: z.literal(18), state: stateV18Schema }).strict();
const saveV17Schema = saveSchema.extend({ version: z.union([z.literal(16), z.literal(17)]), state: stateV17Schema }).strict();
const saveV15Schema = saveSchema.extend({ version: z.literal(15), state: stateV15Schema }).strict();
const saveV14Schema = saveV15Schema.extend({ version: z.literal(14) }).strict();
const saveV13Schema = saveSchema.extend({ version: z.literal(13), state: stateV13Schema }).strict();
const saveV12Schema = saveSchema.extend({ version: z.literal(12), state: stateV12Schema }).strict();
const saveV11Schema = saveSchema.extend({ version: z.literal(11), state: stateV11Schema }).strict();
const saveV10Schema = saveSchema.extend({ version: z.literal(10), state: stateV10Schema }).strict();
const saveV9Schema = saveSchema.extend({ version: z.literal(9), state: stateV9Schema }).strict();
const saveV8Schema = saveSchema.extend({ version: z.literal(8), state: stateV8Schema }).strict();
const saveV7Schema = saveSchema.extend({ version: z.literal(7), state: stateV7Schema }).strict();
const saveV6Schema = saveSchema.extend({ version: z.literal(6), state: stateV6Schema }).strict();
const saveV5Schema = saveSchema.extend({ version: z.literal(5), state: stateV5Schema }).strict();
const saveV4Schema = saveSchema.extend({ version: z.literal(4), state: stateV4Schema }).strict();
const saveV3Schema = saveSchema.extend({ version: z.literal(3), state: stateV3Schema }).strict();
const saveV2Schema = saveSchema.extend({ version: z.literal(2), state: stateV2Schema }).strict();
const saveV1Schema = saveSchema.extend({ version: z.literal(1), state: stateV1Schema }).strict();
// v0 is the pre-release snapshot using nextEntityId. Its explicit schema rejects
// unknown fields before migration; no user state is silently dropped.
const legacyStateSchema = stateV1Schema.omit({ nextId: true }).extend({ nextEntityId: integer.positive() }).strict();
const legacySchema = z.object({ version: z.literal(0), gameVersion: z.literal('0.0.0'), contentHash: z.string(), state: legacyStateSchema }).strict();

function upgradePatronage(prior: z.infer<typeof saveV21Schema> | z.infer<typeof saveV20Schema> | z.infer<typeof saveV19Schema> | z.infer<typeof saveV18Schema> | z.infer<typeof saveV17Schema>, label: string): Through45 {
  assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), `${label} snapshot checksum does not match its contents`);
  const state = withPatronage(prior.state);
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
}

const compareId = (a: { id: string }, b: { id: string }): number => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const KNOWN_LAND_KEYS = ['biome', 'settlementId', 'factionId', 'improvementId'] as const;
const CANONICAL_ID = /^[a-z][a-z0-9_.-]*$/, CANONICAL_CELL_KEY = /^(0|[1-9][0-9]{0,5})$/;
const plainRecord = (value: unknown): value is Record<string, unknown> => {
  if (!value || typeof value !== 'object') return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return (prototype === Object.prototype || prototype === null) && Object.getOwnPropertySymbols(value).length === 0;
};
const canonicalId = (value: unknown): boolean => typeof value === 'string' && value.length >= 1 && value.length <= 100 && CANONICAL_ID.test(value);
/** Remembered land is over half of a mature campaign's canonical bytes and is
 * rebuilt every end of turn. When every record already has the exact schema
 * key order and valid values, the original records serialize to the same bytes
 * as their parsed copies, so they are referenced instead of re-parsed. Any
 * deviation returns undefined and the caller takes the original full parse,
 * which reports exactly the errors it always has. */
function exactKnownLand(known: unknown): Record<string, Record<string, unknown>> | undefined {
  if (!plainRecord(known)) return undefined;
  const owners = Object.keys(known);
  for (const owner of owners) {
    const cells = known[owner];
    if (!canonicalId(owner) || !plainRecord(cells)) return undefined;
    for (const key in cells) {
      const record = cells[key];
      if (!CANONICAL_CELL_KEY.test(key) || !plainRecord(record)) return undefined;
      const keys = Object.keys(record);
      if (keys.length !== 4 || keys[0] !== KNOWN_LAND_KEYS[0] || keys[1] !== KNOWN_LAND_KEYS[1] || keys[2] !== KNOWN_LAND_KEYS[2] || keys[3] !== KNOWN_LAND_KEYS[3]) return undefined;
      const { biome, settlementId, factionId, improvementId } = record;
      if (typeof biome !== 'number' || !Number.isInteger(biome) || biome < 0 || biome > 11
        || (settlementId !== null && !canonicalId(settlementId)) || (factionId !== null && !canonicalId(factionId)) || (improvementId !== null && !canonicalId(improvementId))) return undefined;
    }
  }
  return Object.fromEntries(owners.sort((a, b) => a < b ? -1 : a > b ? 1 : 0).map(owner => [owner, known[owner] as Record<string, unknown>]));
}
function canonicalLand(state: GameState) {
  // The old JSON round trip removed prototypes before validation. Do not let
  // Zod's ordinary property reads start accepting inherited canonical fields.
  const plain = (value: unknown): void => {
    if (!value || typeof value !== 'object') throw new Error('Canonical land requires plain data records.');
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) throw new Error('Canonical land requires plain data records.');
  };
  const source = state.land;
  plain(source); plain(source.settlements); plain(source.biomes); plain(source.capitals); plain(source.cultivation); plain(source.known);
  for (const town of Object.values(source.settlements)) {
    plain(town); plain(town.improvements);
    if (town.work !== null) plain(town.work);
  }
  const sorted = <T>(record: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(record).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  const finish = (land: z.infer<typeof landStateSchema>) => {
    // Only ID dictionaries need sorting. Validated cell keys are canonical array
    // indexes (0..999999), so JavaScript already enumerates them numerically.
    land.settlements = sorted(land.settlements);
    land.capitals = sorted(land.capitals);
    land.cultivation = sorted(land.cultivation);
    return land;
  };
  const known = exactKnownLand(source.known);
  if (known) {
    // The remaining registries are small; they keep the full strict parse.
    const rest = landStateSchema.safeParse({ ...source, known: {} });
    if (rest.success) { rest.data.known = known as typeof rest.data.known; return finish(rest.data); }
  }
  for (const cells of Object.values(source.known)) {
    plain(cells);
    for (const known of Object.values(cells)) plain(known);
  }
  // Parse the *whole* original object: unknown keys and invalid values must be
  // rejected, not silently omitted by a hand-written projection. This also
  // detaches all nested data and emits fixed fields in the exact schema order.
  const land = finish(landStateSchema.parse(source));
  land.known = sorted(land.known);
  return land;
}

function canonicalRoads(state: GameState) {
  const plain = (value: object) => { const prototype: unknown = Object.getPrototypeOf(value); if (prototype !== Object.prototype && prototype !== null) throw new Error('Canonical roads require plain data records.'); };
  plain(state.roads); plain(state.roads.edges); plain(state.roads.projects); plain(state.roads.known);
  for (const project of Object.values(state.roads.projects)) plain(project);
  for (const known of Object.values(state.roads.known)) plain(known);
  const roads = roadStateSchema.parse(state.roads);
  roads.projects = Object.fromEntries(Object.entries(roads.projects).sort(([a], [b]) => a < b ? -1 : 1));
  roads.known = Object.fromEntries(Object.entries(roads.known).sort(([a], [b]) => a < b ? -1 : 1));
  return roads;
}

const canonicalReports = new WeakMap<CampaignBattle, z.infer<typeof campaignBattleSchema>>();
function canonicalPayload(state: GameState) {
  const sorted = <T>(record: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(record).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  const development = developmentStateSchema.parse(state.development);
  development.formations = sorted(development.formations);
  development.hearths = sorted(development.hearths);
  development.factions = sorted(development.factions);
  const resources = resourceStateSchema.parse(state.resources);
  resources.stockpiles = sorted(Object.fromEntries(Object.entries(resources.stockpiles).map(([owner, stock]) => [owner, sorted(stock)])));
  const payload = {
      turn: state.turn, nextId: state.nextId, turnOwnerId: state.turnOwnerId,
      world: { seed: state.world.seed, width: state.world.width, height: state.world.height, terrain: [...state.world.terrain], fertility: [...state.world.fertility], starts: [...state.world.starts], biome: [...state.world.biome], generatorVersion: state.world.generatorVersion, waterDepth: [...state.world.waterDepth], layout: state.world.layout, hydrology: [...state.world.hydrology] },
      factions: state.factions.map(faction => ({ id: faction.id, definitionId: faction.definitionId, name: faction.name, color: faction.color, treasury: faction.treasury, knowledge: faction.knowledge })),
      armies: Object.values(state.armies).sort(compareId).map(army => armyCurrentSchema.parse({ id: army.id, factionId: army.factionId, name: army.name, cell: army.cell, movement: army.movement, formations: army.formations, ...(army.provisions === undefined ? {} : { provisions: army.provisions }), ...(army.deployment === undefined ? {} : { deployment: army.deployment }) })),
      settlements: Object.values(state.settlements).sort(compareId).map(settlement => ({ id: settlement.id, factionId: settlement.factionId, name: settlement.name, cell: settlement.cell, population: settlement.population, food: settlement.food, buildings: [...settlement.buildings].sort(), queue: settlement.queue.map(queued => ({ itemId: queued.itemId, progress: queued.progress })), founderFactionId: settlement.founderFactionId, devastation: settlement.devastation, occupationTurns: settlement.occupationTurns })),
      explored: state.factions.map(faction => ({ factionId: faction.id, cells: sortedExploredCells(state.explored[faction.id] ?? []) })),
      events: state.events.map(event => ({ turn: event.turn, type: event.type, message: event.message, factionId: event.factionId, ...(event.cell === undefined ? {} : { cell: event.cell }) })),
      wars: state.wars.map(pair => [...pair]),
      battle: state.battle ? campaignBattleSchema.parse(state.battle) : null,
      battleReports: state.battleReports.map(battle => sealedProjection(canonicalReports, battle, report => campaignBattleSchema.parse(report))),
      sieges: Object.values(state.sieges).sort((a, b) => a.settlementId < b.settlementId ? -1 : a.settlementId > b.settlementId ? 1 : 0).map(siege => siegeV20Schema.parse(siege)),
      pendingCapture: state.pendingCapture ? captureDecisionV39Schema.parse(state.pendingCapture) : null,
      ruins: Object.values(state.ruins).sort(compareId).map(ruin => ruinSchema.parse(ruin)), diplomacy: diplomacyStateSchema.parse(state.diplomacy),
      pace: state.pace,
      progression: Object.entries(state.progression).sort(([a], [b]) => a < b ? -1 : 1).map(([factionId, progress]) => ({ factionId, ...factionProgressionSchema.parse(progress) })),
      projects: state.projects.map(project => victoryProjectSchema.parse(project)), victory: state.victory ? victoryV38Schema.parse(state.victory) : null,
      routes: Object.values(state.routes).sort((a, b) => a.armyId < b.armyId ? -1 : 1).map(route => movementRouteSchema.parse(route)),
      characters: Object.values(state.characters).sort(compareId).map(character => characterSchema.parse(character)),
      transports: Object.entries(state.transports).sort(([a], [b]) => a < b ? -1 : 1).map(([armyId, fleetId]) => ({ armyId, fleetId })),
      land: canonicalLand(state),
      rosterVersion: state.rosterVersion,
      roads: canonicalRoads(state),
      arcaneResearch: arcaneResearchSchema.parse(Object.entries(state.arcaneResearch).sort(([a], [b]) => a < b ? -1 : 1).map(([factionId, discoveries]) => ({ factionId, discoveries: [...discoveries] }))),
      resources, development,
      arcaneSurveys: arcaneSurveySchema.parse(state.factions.map(faction => ({ factionId: faction.id, cells: [...(state.arcaneSurveys[faction.id] ?? [])].sort((a, b) => a - b) })).sort((a, b) => a.factionId < b.factionId ? -1 : 1)),
      charters: charterStateSchema.parse([...state.charters].sort((a, b) => a.settlementId < b.settlementId ? -1 : a.settlementId > b.settlementId ? 1 : 0)),
      postings: postingStateSchema.parse([...state.postings].sort((a, b) => a.armyId < b.armyId ? -1 : a.armyId > b.armyId ? 1 : 0)),
      musters: musterStateSchema.parse([...state.musters].sort((a, b) => a.settlementId < b.settlementId ? -1 : a.settlementId > b.settlementId ? 1 : 0)),
      depots: depotStateSchema.parse([...state.depots].sort((a, b) => a.cell - b.cell)),
      selectionGroups: selectionGroupStateSchema.parse(state.selectionGroups),
      nextSelectionGroupId: selectionGroupCounterSchema.parse(state.nextSelectionGroupId),
      theaters: defenseTheaterStateSchema.parse(state.theaters.map(theater => ({ ...theater,
        reinforcementLimit: theater.reinforcementLimit === undefined ? 0 : theater.reinforcementLimit,
        reinforcementHolds: theater.reinforcementHolds === undefined ? [] : theater.reinforcementHolds }))),
      nextTheaterId: theaterCounterSchema.parse(state.nextTheaterId),
      supplyAccess: supplyAccessStateSchema.parse(state.supplyAccess),
      patrols: patrolStateSchema.parse(state.patrols),
      workerPolicies: workerPolicyStateSchema.parse(state.workerPolicies),
      landPolicies: landPolicyStateSchema.parse(state.landPolicies),
      // Rules 39 appends surveyed ground last, matching the schema's key order that the checksum reads.
      arcaneSearches: arcaneSearchSchema.parse(state.factions.map(faction => ({ factionId: faction.id, cells: [...(state.arcaneSearches[faction.id] ?? [])] })).sort((a, b) => a.factionId < b.factionId ? -1 : 1)),
      wards: wardStateSchema.parse([...state.wards].sort((a, b) => a.settlementId < b.settlementId ? -1 : a.settlementId > b.settlementId ? 1 : 0)),
      // Rules 46 appends hearth events last, in id and realm order.
      hearthEvents: hearthEventStateSchema.parse({ pending: [...state.hearthEvents.pending].sort(compareId), recent: [...state.hearthEvents.recent].sort((a, b) => a.factionId < b.factionId ? -1 : a.factionId > b.factionId ? 1 : 0) }),
      // Rules 50 appends alliances last.
      alliances: allianceStateSchema.parse({ pacts: [...state.alliances.pacts].sort(compareId).map(pact => ({ ...pact, parties: [...pact.parties] })), offers: [...state.alliances.offers].sort(compareId), calls: [...state.alliances.calls].sort((a, b) => a.allyId < b.allyId ? -1 : a.allyId > b.allyId ? 1 : a.attackerId < b.attackerId ? -1 : a.attackerId > b.attackerId ? 1 : a.partnerId < b.partnerId ? -1 : a.partnerId > b.partnerId ? 1 : 0).map(call => ({ ...call })) }),
      // Rules 53 appends the crises last.
      crises: crisisStateSchema.parse({ active: state.crises.active ? { ...state.crises.active, sheltered: [...state.crises.active.sheltered].sort() } : null, past: state.crises.past.map(item => ({ ...item })) }),
      // Rules 61 appends the tribute demands last, in order.
      demands: demandStateSchema.parse(state.demands.map(item => ({ ...item }))),
      // Rules 63 appends the relics last, by landmark.
      relics: relicStateSchema.parse([...state.relics].sort(compareId).map(item => ({ ...item }))),
      // Rules 65 appends the offices last, by office and realm.
      offices: officeStateSchema.parse([...state.offices].sort(compareId).map(item => ({ ...item }))),
      // Rules 68 appends the hires last, in order.
      hires: hireStateSchema.parse(state.hires.map(item => ({ ...item }))),
      // Rules 70 appends the tax rates last, by realm.
      taxes: taxStateSchema.parse([...state.taxes].sort((a, b) => a.factionId < b.factionId ? -1 : 1).map(item => ({ ...item }))),
      // Rules 71 appends the unrest last, by hearth.
      unrest: unrestStateSchema.parse([...state.unrest].sort((a, b) => a.settlementId < b.settlementId ? -1 : 1).map(item => ({ ...item }))),
      // Rules 72 appends the shared maps last, by pair.
      mapShares: mapShareStateSchema.parse(state.mapShares.map(item => ({ parties: [item.parties[0], item.parties[1]] as [string, string], turn: item.turn }))),
      // Rules 83 appends the trade last.
      trade: tradeStateSchema.parse({ offers: [...state.trade.offers].sort(compareId).map(item => ({ ...item })), agreements: [...state.trade.agreements].sort(compareId).map(item => ({ ...item, parties: [item.parties[0], item.parties[1]] as [string, string] })) }),
  };
  return payload;
}

/** Old reports retain their original battlefield IDs and factual logs. */
export function battleReportForVersion(battle: CampaignBattle, version: RulesVersion) {
  if (version >= 16) return campaignBattleSchema.parse(battle);
  if (version >= 14) return schema15CampaignBattleSchema.parse(battle);
  if (battle.rulesVersion >= 9 || battle.abilityState || battle.characterSnapshots.some(item => item.aptitudes || item.spellIds)) throw new Error('This battle cannot be represented by pre-ability rules.');
  if (version >= 8) return schema13CampaignBattleSchema.parse(battle);
  if (battle.rulesVersion >= 8 || battle.domain !== 'land' || battle.transportAftermath.length || battle.transportSnapshots.length || battle.characterSnapshots.some(item => item.learnedSkillIds.length)) throw new Error('This battle cannot be represented by pre-naval rules.');
  const { domain: _domain, transportAftermath: _transport, transportSnapshots: _cargo, ...beforeNaval } = battle;
  const schema7 = { ...beforeNaval, characterSnapshots: beforeNaval.characterSnapshots.map(({ learnedSkillIds: _learned, ...snapshot }) => snapshot) };
  if (version === 7) return schema7CampaignBattleSchema.parse(schema7);
  if (battle.rulesVersion === 7 || battle.characterSnapshots.length || battle.characterAftermath.length || battle.usedAbilities.length) throw new Error('This battle cannot be represented by pre-character rules.');
  const { characterSnapshots: _characters, characterAftermath: _charactersAftermath, usedAbilities: _abilities, ...schema6 } = schema7;
  if (version === 6) return schema6CampaignBattleSchema.parse(schema6);
  if (battle.rulesVersion !== 5) throw new Error('This battle cannot be represented by legacy rules.');
  const { rulesVersion: _version, formationBindings: _bindings, formationStrengths: _strengths, formationAftermath: _aftermath, ...legacy } = schema6;
  return legacyCampaignBattleSchema.parse(legacy);
}

/** Only JSON.stringify-produced bytes enter the envelope; caller JSON is never accepted. */
function envelopeParts(version: RulesVersion, contentHash: string, payload: object): readonly [string, string, string] {
  const stateText = JSON.stringify(payload);
  // Preserve the historical header order and JSON escaping. Reusing these exact
  // bytes avoids a second traversal of the payload by an enclosing stringify.
  const header = JSON.stringify({ version, gameVersion: '0.1.0', contentHash, stateChecksum: checksum(stateText) });
  return [header.slice(0, -1) + ',"state":', stateText, '}'];
}

/** Serialize the validated projection once, preserving every historical byte. */
function serializeEnvelope(version: RulesVersion, contentHash: string, payload: object): string {
  const [header, stateText, end] = envelopeParts(version, contentHash, payload);
  return header + stateText + end;
}

/** Same FNV-1a UTF-16 fold as checksum(), without joining/flattening a full envelope.
 * The payload checksum is still computed first and included in the outer hash. */
function hashEnvelope(version: RulesVersion, contentHash: string, payload: object): string {
  let hash = 2166136261;
  for (const part of envelopeParts(version, contentHash, payload)) {
    for (let index = 0; index < part.length; index++) hash = Math.imul(hash ^ part.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Exact old envelope projection, never a silently rewritten archive seal. */
export function serializeGameForVersion(state: GameState, version: RulesVersion): string {
  if (version < 40) assertNoWards(state);
  if (version < 39) assertNoSubjectRule(state);
  if (version < 38) assertNoAttunement(state);
  if (version < 37) assertNoLandPolicies(state);
  if (version < 36) assertNoWorkerPolicies(state);
  if (version < 35) assertNoPatrols(state);
  if (version < 34) { assertNoTheaterReinforcements(state); assertNoSupplyAccess(state); }
  if (version < 33) assertNoTheaters(state);
  if (version < 32) assertNoSelectionGroups(state);
  if (version < 31) assertNoFleetProvisions(state);
  if (version < 28) assertNoDepots(state);
  if (version < 26) assertNoStandingOrders(state);
  if (version < 25) assertNoCharters(state);
  if (version < 24) assertNoCounterMagic(state);
  if (version < 23) assertNoArcaneSites(state);
  if (version < 22) assertNoPatronage(state);
  if (version < 21) assertHistoricalSeats(state);
  if (version < 20) assertHistoricalSieges(state);
  if (version < 19) assertNoUnification(state);
  if (version < 50) assertNoAlliances(state);
  if (version < 46) assertNoHearthEvents(state); else if (version < SAVE_VERSION) assertHearthEventsWithin(state, version);
  if (version < 83) assertNoTrade(state);
  if (version < 81) assertNoSalvage(state);
  if (version < 76) assertNoWings(state);
  if (version < 75) assertNoDeployments(state);
  if (version < 72) assertNoMapShares(state);
  if (version < 71) assertNoUnrest(state);
  if (version < 70) assertNoTaxes(state);
  if (version < 69) assertNoSecondRoster(state);
  if (version < 68) assertNoHires(state);
  if (version < 65) assertNoOffices(state);
  if (version < 64) assertNoNotables(state);
  if (version < 63) assertNoRelics(state);
  if (version < 61) assertNoDemands(state);
  if (version < 59) assertNoRegionalCrisis(state);
  if (version < 56) assertNoAllianceCalls(state);
  if (version < 53) assertNoCrises(state);
  if (version < 39) assertNoArcaneSearches(state);
  const latest = canonicalPayload(state);
  const beforePatronage = payloadForVersion(state, version, latest);
  if (version >= 16) return serializeEnvelope(version, envelopeContentHash(state, version), beforePatronage);
  if (latest.resources.version || Object.keys(latest.resources.deposits).length || Object.values(latest.resources.stockpiles).some(stock => Object.values(stock).some(Boolean)) || Object.values(latest.development).some(records => Object.keys(records).length)) throw new Error('This campaign has resources or development unavailable in historical rules.');
  const { resources: _resources, development: _development, ...historical } = beforePatronage;
  const { visibilityVersion: _visibility, ...historicalLand } = historical.land;
  const canonical = stateV15Schema.parse({ ...historical, land: historicalLand });
  assertPreDevelopmentContent(canonical);
  if (version === 15) return serializeEnvelope(15, PRE_DEVELOPMENT_CONTENT_HASH, canonical);
  assertPreSpecialistContent(canonical);
  if (version === 14) return serializeEnvelope(14, PRE_SPECIALIST_CONTENT_HASH, canonical);
  if (canonical.arcaneResearch.some(item => item.discoveries.length) || canonical.characters.some(item => item.aptitudes || !v9Characters.has(item.definitionId))) throw new Error('This campaign has magic unavailable in the frozen pre-ability pack.');
  const { arcaneResearch: _arcane, ...beforeAbilities } = canonical;
  const modernPayload = { ...beforeAbilities, battle: beforeAbilities.battle ? schema13CampaignBattleSchema.parse(beforeAbilities.battle) : null, battleReports: beforeAbilities.battleReports.map(battle => schema13CampaignBattleSchema.parse(battle)) };
  if (version === 13) return serializeEnvelope(13, PRE_BATTLE_CONTENT_HASH, modernPayload);
  assertLegacyRoster(modernPayload);
  if (version === 12) return serializeEnvelope(12, PRE_EXPANDED_ROSTER_CONTENT_HASH, modernPayload);
  if (state.world.generatorVersion > 4 || state.world.layout !== 'legacy' || state.world.hydrology.some(value => value !== 0) || Object.keys(state.roads.edges).length || Object.keys(state.roads.projects).length || Object.values(state.roads.known).some(cells => Object.keys(cells).length)) throw new Error('This campaign has geography or roads unavailable in historical rules.');
  const { roads: _roads, ...priorPayload } = modernPayload;
  const { layout: _layout, hydrology: _hydrology, ...priorWorld } = priorPayload.world;
  const currentPayload = { ...priorPayload, world: worldSchema.parse(priorWorld) };
  if (version === 11) return serializeEnvelope(11, PRE_GEOGRAPHY_CONTENT_HASH, currentPayload);
  if (Object.values(currentPayload.land.settlements).some(land => land.borderGrowth !== 0)) throw new Error('This campaign has border progress unavailable in pre-city-growth rules.');
  const previousLand = { ...currentPayload.land, settlements: Object.fromEntries(Object.entries(currentPayload.land.settlements).map(([id, { borderGrowth: _growth, ...land }]) => [id, land])) };
  const beforeCityGrowth = { ...currentPayload, land: landStateV10Schema.parse(previousLand) };
  assertV9Content(beforeCityGrowth, 10);
  if (version === 10) return serializeEnvelope(10, PRE_CITY_RESEARCH_CONTENT_HASH, beforeCityGrowth);
  const { rosterVersion: _rosterVersion, ...beforeRoster } = beforeCityGrowth;
  assertV9Content(beforeRoster);
  if (version === 9) return serializeEnvelope(9, PRE_ROSTER_CONTENT_HASH, beforeRoster);
  if (state.world.generatorVersion > 3 || state.factions.some(faction => !FACTIONS.slice(0, 4).some(definition => definition.id === faction.definitionId)) || Object.keys(state.land.biomes).length || Object.values(state.land.settlements).some(land => land.work || Object.keys(land.improvements).length) || Object.values(state.land.cultivation).some(count => count > 0)) throw new Error('This campaign cannot be represented by pre-territory rules.');
  const { land: _land, ...modern } = beforeRoster;
  if (version === 8) return serializeEnvelope(8, PRE_TERRITORY_CONTENT_HASH, modern);
  if (modern.transports.length || modern.characters.some(character => character.learnedSkillIds.length) || modern.armies.some(army => army.formations.length > 12 || armyDomain(army) === 'naval') || modern.settlements.some(town => town.buildings.includes('building.harbor') || town.queue.some(item => item.itemId === 'building.harbor' || UNITS.find(unit => unit.id === item.itemId)?.movementDomain === 'naval')) || modern.progression.some(progress => progress.technologies.some(id => id === 'technology.coastal_navigation' || id === 'technology.ocean_navigation'))) throw new Error('This campaign cannot be represented by pre-naval rules.');
  if (modern.world.generatorVersion > 2) throw new Error('This world cannot be represented by pre-naval generator rules.');
  const { transports: _transports, ...withoutTransport } = modern;
  const { waterDepth: _depth, ...oldWorld } = modern.world;
  const schema7 = { ...withoutTransport, world: oldWorld, characters: modern.characters.map(({ learnedSkillIds: _learned, ...character }) => character), battle: state.battle ? battleReportForVersion(state.battle, version) : null, battleReports: state.battleReports.map(report => battleReportForVersion(report, version)) };
  if (version === 7) return serializeEnvelope(7, PRE_NAVAL_CONTENT_HASH, schema7);
  if (modern.characters.length) throw new Error('This campaign contains characters and cannot be represented by pre-character rules.');
  const { characters: _characters, ...beforeCharacters } = schema7;
  const current = { ...beforeCharacters, battle: state.battle ? battleReportForVersion(state.battle, version) : null, battleReports: state.battleReports.map(report => battleReportForVersion(report, version)) };
  if (version < 6) {
    const unavailable = Object.values(state.armies).some(army => army.formations.some(item => !LEGACY_UNIT_IDS.has(item.unitId)))
      || Object.values(state.settlements).some(town => town.queue.some(item => UNITS.some(unit => unit.id === item.itemId) && !LEGACY_UNIT_IDS.has(item.itemId)));
    if (unavailable) throw new Error('This content cannot be represented by the legacy content pack.');
    const armies = state.armies;
    const previous = {
      ...current,
      armies: current.armies.map(army => {
        const item = army.formations[0];
        if (army.formations.length !== 1 || !item || item.id !== `formation.${army.id.slice(5)}`) throw new Error('This army cannot be represented by legacy singleton rules.');
        return { id: army.id, factionId: army.factionId, name: army.name, unitId: item.unitId, cell: army.cell, movement: armies[army.id]!.movement, strength: item.strength, morale: item.morale, fatigue: item.fatigue };
      }),
      battle: state.battle ? battleReportForVersion(state.battle, version) : null,
      battleReports: state.battleReports.map(report => battleReportForVersion(report, version)),
    };
    if (version === 4) {
      if (state.world.generatorVersion !== 1 || Object.keys(state.routes).length) throw new Error('This campaign cannot be represented by the legacy schema-4 rules.');
      const { routes: _routes, ...rest } = previous;
      const { biome: _biome, generatorVersion: _generatorVersion, ...world } = previous.world;
      const payload = { ...rest, world };
      return serializeEnvelope(4, PRE_TRAVEL_CONTENT_HASH, payload);
    }
    return serializeEnvelope(5, PRE_ARMY_CONTENT_HASH, previous);
  }
  return serializeEnvelope(6, PRE_CHARACTER_CONTENT_HASH, current);
}

export function serializeGame(state: GameState): string {
  return serializeGameForVersion(state, SAVE_VERSION);
}
/** Rules 69 seats the second roster; a campaign holding one of its city-states cannot be sealed under earlier rules. */
function assertNoSecondRoster(state: GameState): void {
  const second = new Set(CITY_STATES.filter(item => item.sinceRules).map(item => item.id));
  if (state.factions.some(faction => second.has(faction.id))) throw new Error('This campaign seats city-states unavailable in historical rules.');
}
function assertNoFleetProvisions(state: GameState): void {
  if (Object.values(state.armies).some(army => army.provisions !== undefined)) throw new Error('This campaign has fleet provisions unavailable in historical rules.');
}
function assertNoDepots(state: GameState): void {
  if (state.depots.length) throw new Error('This campaign has supply depots unavailable in historical rules.');
}
function assertNoStandingOrders(state: GameState): void {
  if (state.postings.length || state.musters.length) throw new Error('This campaign has standing postings unavailable in historical rules.');
}
function assertNoCharters(state: GameState): void {
  if (state.charters.length) throw new Error('This campaign has standing charters unavailable in historical rules.');
}
function assertNoCounterMagic(state: GameState): void {
  const modern = new Set(ARCANE_DISCOVERIES.filter(item => (item.sinceRules ?? 14) >= 24).map(item => item.id));
  if (Object.values(state.arcaneResearch).some(list => list.some(id => modern.has(id)))) throw new Error('This campaign has arcane theory unavailable in historical rules.');
}
function assertNoArcaneSites(state: GameState): void {
  if (hasArcaneSurveys(state)) throw new Error('This campaign has arcane surveys unavailable in historical rules.');
}
function assertNoArcaneSearches(state: GameState): void {
  if (hasArcaneSearches(state)) throw new Error('This campaign remembers surveyed ground unavailable in historical rules.');
}
function assertNoPatronage(state: GameState): void {
  if (state.diplomacy.clients.length || state.diplomacy.clientOffers.length) throw new Error('This campaign has patronage unavailable in historical rules.');
}
function assertHistoricalSeats(state: GameState): void {
  if (state.factions.length > 48) throw new Error('This campaign seats more realms than historical rules allow.');
  if (state.factions.some(faction => isCityState(faction.id))) throw new Error('This campaign has city-states unavailable in historical rules.');
}
function assertHistoricalSieges(state: GameState): void {
  if (Object.values(state.sieges).some(siege => siege.supplies > 3)) throw new Error('This campaign has siege stores unavailable in historical rules.');
}
function assertNoUnification(state: GameState): void {
  if (state.victory?.path === 'unification' || state.projects.some(project => project.projectId === UNIFICATION_VICTORY.id)) throw new Error('This campaign has a unification bid unavailable in historical rules.');
}
/** Older envelopes seal their frozen packs and cannot carry newer geography or victories. */
function envelopeContentHash(state: GameState, version: RulesVersion): string {
  if (version < 40) assertNoWards(state);
  if (version < 39) assertNoSubjectRule(state);
  if (version < 38) assertNoAttunement(state);
  if (version < 37) assertNoLandPolicies(state);
  if (version < 36) assertNoWorkerPolicies(state);
  if (version < 35) assertNoPatrols(state);
  if (version < 34) { assertNoTheaterReinforcements(state); assertNoSupplyAccess(state); }
  if (version < 33) assertNoTheaters(state);
  if (version < 32) assertNoSelectionGroups(state);
  if (version < 31) assertNoFleetProvisions(state);
  if (version < 28) assertNoDepots(state);
  if (version < 26) assertNoStandingOrders(state);
  if (version < 25) assertNoCharters(state);
  if (version < 24) assertNoCounterMagic(state);
  if (version < 23) assertNoArcaneSites(state);
  if (version < 22) assertNoPatronage(state);
  if (version < 21) assertHistoricalSeats(state);
  if (version < 20) assertHistoricalSieges(state);
  if (version < 46) assertNoHearthEvents(state); else if (version < SAVE_VERSION) assertHearthEventsWithin(state, version);
  if (version < 39) assertNoArcaneSearches(state);
  if (version < 83) assertNoTrade(state);
  if (version < 81) assertNoSalvage(state);
  if (version < 76) assertNoWings(state);
  if (version < 75) assertNoDeployments(state);
  if (version < 72) assertNoMapShares(state);
  if (version < 71) assertNoUnrest(state);
  if (version < 70) assertNoTaxes(state);
  if (version < 69) assertNoSecondRoster(state);
  if (version < 68) assertNoHires(state);
  if (version < 65) assertNoOffices(state);
  if (version < 64) assertNoNotables(state);
  if (version >= 79) return CONTENT_HASH;
  if (version >= 78) return PRE_EVENTS_VIII_CONTENT_HASH;
  if (version >= 77) return PRE_EVENTS_VII_CONTENT_HASH;
  if (version >= 74) return PRE_KINDS_CONTENT_HASH; // rules 75 and 76 changed no content
  if (version >= 73) return PRE_EVENTS_VI_CONTENT_HASH;
  if (version >= 69) return PRE_EVENTS_V_CONTENT_HASH; // rules 70 through 72 changed no content
  if (version >= 67) return PRE_CITY_STATES_II_CONTENT_HASH; // rules 68 changed no content
  if (version >= 66) return PRE_SUMMONING_CONTENT_HASH;
  if (version >= 65) return PRE_EVENTS_IV_CONTENT_HASH;
  if (version >= 64) return PRE_OFFICES_CONTENT_HASH;
  if (version >= 63) return PRE_NOTABLES_CONTENT_HASH;
  if (version >= 62) return PRE_RELICS_CONTENT_HASH;
  if (version >= 60) return PRE_EVENTS_III_CONTENT_HASH; // rules 61 changed no content
  if (version >= 59) return PRE_TRADE_GOODS_CONTENT_HASH;
  if (version >= 57) return PRE_REGIONAL_CRISES_CONTENT_HASH; // rules 58 changed no content
  if (version >= 54) return PRE_LANDMARKS_II_CONTENT_HASH; // rules 55 and 56 changed no content
  if (version >= 53) return PRE_CRISIS_EVENTS_CONTENT_HASH;
  if (version >= 52) return PRE_CRISES_CONTENT_HASH;
  if (version >= 51) return PRE_LANDMARK_EVENTS_CONTENT_HASH;
  if (version >= 49) return PRE_LANDMARKS_CONTENT_HASH; // rules 50 changed no content
  if (version >= 48) return PRE_EPOCHS_CONTENT_HASH;
  if (version >= 47) return PRE_CHAINS_CONTENT_HASH;
  if (version >= 46) return PRE_EVENTS_II_CONTENT_HASH;
  if (version >= 45) return PRE_EVENTS_CONTENT_HASH;
  if (version >= 44) return PRE_SEAM_WATCH_PRICING_CONTENT_HASH;
  if (version >= 42) return PRE_SEAM_PRICING_CONTENT_HASH;
  if (version >= 41) return PRE_KINDLING_CONTENT_HASH;
  if (version >= 40) return PRE_BREAKING_CONTENT_HASH;
  if (version >= 38) return PRE_RITE_CONTENT_HASH;
  if (version >= 24) return PRE_ATTUNEMENT_CONTENT_HASH;
  if (version >= 22) return PRE_COUNTER_CONTENT_HASH;
  if (version >= 21) return PRE_PATRONAGE_CONTENT_HASH;
  if (version >= 19) return PRE_CITY_STATE_CONTENT_HASH;
  assertNoUnification(state);
  if (version >= 18) return PRE_UNIFICATION_CONTENT_HASH;
  if (state.world.generatorVersion > 7) throw new Error('This campaign has geography unavailable in historical rules.');
  return PRE_PACING_CONTENT_HASH;
}
/** An older envelope never carries newer registers, so its hash never sees them. */
function payloadForVersion(state: GameState, version: RulesVersion, latest = canonicalPayload(state)) {
  if (version >= 83) return latest;
  const { trade: _trade, ...beforeTrade } = latest;
  if (version >= 72) return beforeTrade;
  const { mapShares: _mapShares, ...beforeMapShares } = beforeTrade;
  if (version >= 71) return beforeMapShares;
  const { unrest: _unrest, ...beforeUnrest } = beforeMapShares;
  if (version >= 70) return beforeUnrest;
  const { taxes: _taxes, ...beforeTaxes } = beforeUnrest;
  if (version >= 68) return beforeTaxes;
  const { hires: _hires, ...beforeHires } = beforeTaxes;
  if (version >= 65) return beforeHires;
  const { offices: _offices, ...beforeOffices } = beforeHires;
  if (version >= 63) return beforeOffices;
  const { relics: _relics, ...beforeRelics } = beforeOffices;
  if (version >= 61) return beforeRelics;
  const { demands: _demands, ...beforeDemands } = beforeRelics;
  if (version >= 56) return beforeDemands;
  const { calls: _calls, ...allianceRegisters } = beforeDemands.alliances;
  const beforeCalls = { ...beforeDemands, alliances: allianceRegisters };
  if (version >= 53) return beforeCalls;
  const { crises: _crises, ...beforeCrises } = beforeCalls;
  if (version >= 50) return beforeCrises;
  const { alliances: _alliances, ...beforeAlliances } = beforeCrises;
  if (version >= 46) return beforeAlliances;
  const { hearthEvents: _events, ...beforeEvents } = beforeAlliances;
  if (version >= 40) return beforeEvents;
  const { wards: _wards, ...beforeWards } = beforeEvents;
  if (version >= 39) return beforeWards;
  const { arcaneSearches: _searches, ...beforeSearches } = beforeWards;
  if (version >= 37) return beforeSearches;
  const { landPolicies: _landPolicies, ...beforeLandPolicies } = beforeSearches;
  if (version >= 36) return beforeLandPolicies;
  const { workerPolicies: _workers, ...beforeWorkers } = beforeLandPolicies;
  if (version >= 35) return beforeWorkers;
  const { patrols: _patrols, ...beforePatrols } = beforeWorkers;
  if (version >= 34) return beforePatrols;
  const { supplyAccess: _access, ...withoutAccess } = beforePatrols;
  const beforeLogistics = { ...withoutAccess, theaters: withoutAccess.theaters.map(({ reinforcementLimit: _limit, reinforcementHolds: _holds, ...theater }) => theater) };
  if (version >= 33) return beforeLogistics;
  const { theaters: _theaters, nextTheaterId: _theaterId, ...beforeTheaters } = beforeLogistics;
  if (version >= 32) return beforeTheaters;
  // Earlier engines could generate 64 seats but their strict research register
  // could save only 48. Never emit an old envelope its frozen schema cannot load.
  arcaneResearchV31Schema.parse(latest.arcaneResearch);
  const { selectionGroups: _groups, nextSelectionGroupId: _groupId, ...beforeGroups } = beforeTheaters;
  if (version >= 28) return beforeGroups;
  const { depots: _depots, ...beforeDepots } = beforeGroups;
  if (version >= 26) return beforeDepots;
  const { postings: _postings, musters: _musters, ...beforeOrders } = beforeDepots;
  if (version >= 25) return beforeOrders;
  const { charters: _charters, ...beforeCharters } = beforeOrders;
  if (version >= 23) return beforeCharters;
  const { arcaneSurveys: _surveys, ...beforeSeams } = beforeCharters;
  if (version >= 22) return beforeSeams;
  const { clients: _clients, clientOffers: _clientOffers, ...diplomacy } = beforeSeams.diplomacy;
  return { ...beforeSeams, diplomacy: historicalDiplomacySchema.parse(diplomacy) };
}

export function stateHashForVersion(state: GameState, version: RulesVersion): string {
  if (version >= 16) return hashEnvelope(version, envelopeContentHash(state, version), payloadForVersion(state, version));
  return checksum(serializeGameForVersion(state, version));
}

export function stateHash(state: GameState): string {
  return stateHashForVersion(state, SAVE_VERSION);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error('Invalid save: ' + message);
}

function assertLegacyRoster(state: { rosterVersion: number; factions: readonly { definitionId: string }[] }): void {
  assert(state.rosterVersion <= 3 && state.factions.every(faction => (FACTION_ROSTERS[3] as readonly string[]).includes(faction.definitionId)), 'culture or roster unavailable in the frozen pre-expansion pack');
}

/** IDs, not the current pack's length: later additions cannot masquerade as old content. */
const v9Units = PRE_SPECIALIST_UNIT_IDS;
const v9Buildings = new Set(['building.granary', 'building.workshop', 'building.market', 'building.archive', 'building.harbor']);
const v9Technologies = new Set(['technology.cinder_masonry', 'technology.civic_accounts', 'technology.coastal_navigation', 'technology.ocean_navigation']);
const v9Institutions = new Set(['institution.charter_compact', 'institution.common_stewardship']);
const v9Doctrines = new Set(['doctrine.shield_cohesion', 'doctrine.march_columns']);
const v9Characters = new Set(['character.marshal', 'character.surveyor', 'character.engineer']);
const v9Missions = new Set(['mission.survey', 'mission.refit', 'mission.sabotage']);
const v9Skills = new Set(['skill.steadfast', 'skill.decisive', 'skill.fieldcraft', 'skill.siegecraft', 'skill.muster_rolls', 'skill.field_orders', 'skill.measured_advance', 'skill.unbroken_line', 'skill.horizon_studies', 'skill.column_workshops', 'skill.sapper_watch']);
const v9Improvements = new Set(['improvement.terraced_fields', 'improvement.managed_woodlot', 'improvement.quarry', 'improvement.reedworks', 'improvement.shore_fishery']);
function assertV9Content(state: Pick<z.infer<typeof stateV9Schema>, 'world' | 'factions' | 'armies' | 'settlements' | 'progression' | 'characters' | 'battle' | 'battleReports' | 'land'>, version: 9 | 10 = 9): void {
  const roster: readonly string[] = FACTION_ROSTERS[version === 10 ? 3 : state.world.generatorVersion < 4 ? 1 : 2];
  const battles = [...(state.battle ? [state.battle] : []), ...state.battleReports];
  const oldCharacter = (character: { definitionId: string; skillId: string | null; learnedSkillIds: string[] }) => v9Characters.has(character.definitionId)
    && (character.skillId === null || v9Skills.has(character.skillId)) && character.learnedSkillIds.every(id => v9Skills.has(id));
  assert(state.factions.every(faction => roster.includes(faction.definitionId))
    && state.armies.every(army => army.formations.every(item => v9Units.has(item.unitId)))
    && state.settlements.every(town => town.buildings.every(id => v9Buildings.has(id)) && town.queue.every(item => v9Buildings.has(item.itemId) || v9Units.has(item.itemId)))
    && state.progression.every(progress => progress.technologies.every(id => v9Technologies.has(id)) && (progress.institutionId === null || v9Institutions.has(progress.institutionId)) && (progress.doctrineId === null || v9Doctrines.has(progress.doctrineId)))
    && state.characters.every(character => oldCharacter(character) && (!character.mission || v9Missions.has(character.mission.definitionId)))
    && battles.every(battle => [...battle.combat.attacker, ...battle.combat.defender].every(item => v9Units.has(item.unitId)) && battle.characterSnapshots.every(oldCharacter) && battle.usedAbilities.every(item => item.abilityId === 'ability.rally')
      && (battle.attackerDoctrineId === null || v9Doctrines.has(battle.attackerDoctrineId)) && (battle.defenderDoctrineId === null || v9Doctrines.has(battle.defenderDoctrineId)))
    && Object.values(state.land.settlements).every(land => Object.values(land.improvements).every(id => v9Improvements.has(id)) && (!land.work || land.work.kind === 'terraform' || v9Improvements.has(land.work.improvementId)))
    && Object.values(state.land.known).every(cells => Object.values(cells).every(cell => cell.improvementId === null || v9Improvements.has(cell.improvementId))), `v${version} references content absent from its frozen pack or roster`);
}

function assertPreSpecialistContent(state: Pick<z.infer<typeof stateSchema>, 'armies' | 'settlements' | 'battle' | 'battleReports'>): void {
  const battles = [...(state.battle ? [state.battle] : []), ...state.battleReports];
  assert(state.armies.every(army => army.formations.every(item => PRE_SPECIALIST_UNIT_IDS.has(item.unitId)))
    && state.settlements.every(town => town.queue.every(item => v9Buildings.has(item.itemId) || PRE_SPECIALIST_UNIT_IDS.has(item.itemId)))
    && battles.every(battle => [...battle.combat.attacker, ...battle.combat.defender].every(item => PRE_SPECIALIST_UNIT_IDS.has(item.unitId))), 'formation content unavailable in the frozen pre-specialist pack');
}

function assertPreDevelopmentContent(state: z.infer<typeof stateV15Schema>): void {
  const skills = new Set(CHARACTER_SKILLS.filter(skill => !skill.introducedInRules).map(skill => skill.id));
  assert(state.characters.every(character => character.learnedSkillIds.every(id => skills.has(id))) && [...(state.battle ? [state.battle] : []), ...state.battleReports].every(battle => battle.rulesVersion <= 9 && battle.characterSnapshots.every(character => character.learnedSkillIds.every(id => skills.has(id)))), 'development content unavailable in the frozen pre-development pack');
  const works = new Set(IMPROVEMENTS.filter(item => (item.introducedInRules ?? 9) <= 15).map(item => item.id));
  assert(Object.values(state.land.settlements).every(land => Object.values(land.improvements).every(id => works.has(id)) && (!land.work || land.work.kind !== 'improve' || works.has(land.work.improvementId))) && Object.values(state.land.known).every(cells => Object.values(cells).every(cell => !cell.improvementId || works.has(cell.improvementId))), 'resource works unavailable in the frozen pre-development pack');
}

/** Every branch below seals the rules 40–45 state; rules 46 is added by parseSave. */
function parseSaveThrough45(raw: unknown): Through45 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  const migrateV15 = (prior: z.infer<typeof saveV15Schema>): Through45 => {
    assert(prior.contentHash === PRE_DEVELOPMENT_CONTENT_HASH, 'v15 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v15 snapshot checksum does not match its contents');
    assertPreDevelopmentContent(prior.state);
    const state = stateV45Schema.parse({ ...withPatronage(prior.state), land: { ...prior.state.land, visibilityVersion: 0 }, resources: { version: 0, deposits: {}, stockpiles: Object.fromEntries(prior.state.factions.map(faction => [faction.id, {}])) }, development: createDevelopmentState() });
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  };
  const migrateV14 = (prior: z.infer<typeof saveV14Schema>): Through45 => {
    assert(prior.contentHash === PRE_SPECIALIST_CONTENT_HASH, 'v14 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v14 snapshot checksum does not match its contents');
    assertPreSpecialistContent(prior.state);
    return migrateV15({ ...prior, version: 15, contentHash: PRE_DEVELOPMENT_CONTENT_HASH });
  };
  const migrateV13 = (prior: z.infer<typeof saveV13Schema>): Through45 => {
    assert(prior.contentHash === PRE_BATTLE_CONTENT_HASH, 'v13 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v13 snapshot checksum does not match its contents');
    assert([...prior.state.characters, ...[...(prior.state.battle ? [prior.state.battle] : []), ...prior.state.battleReports].flatMap(battle => battle.characterSnapshots)].every(character => v9Characters.has(character.definitionId)), 'v13 references a character absent from its frozen pack');
    const state = stateV15Schema.parse({ ...prior.state, arcaneResearch: prior.state.factions.map(faction => ({ factionId: faction.id, discoveries: [] })).sort((a, b) => a.factionId < b.factionId ? -1 : 1) });
    return migrateV14({ ...prior, version: 14, contentHash: PRE_SPECIALIST_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrateV12 = (prior: z.infer<typeof saveV12Schema>): Through45 => {
    assert(prior.contentHash === PRE_EXPANDED_ROSTER_CONTENT_HASH, 'v12 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v12 snapshot checksum does not match its contents');
    assertLegacyRoster(prior.state);
    return migrateV13({ ...prior, version: 13, contentHash: PRE_BATTLE_CONTENT_HASH });
  };
  const migrateV11 = (prior: z.infer<typeof saveV11Schema>): Through45 => {
    assert(prior.contentHash === PRE_GEOGRAPHY_CONTENT_HASH, 'v11 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v11 snapshot checksum does not match its contents');
    assertLegacyRoster(prior.state);
    const state = stateV12Schema.parse({ ...prior.state, world: { ...prior.state.world, layout: 'legacy', hydrology: Array<number>(prior.state.world.terrain.length).fill(0) }, roads: emptyRoadState(prior.state.factions.map(faction => faction.id)) });
    return migrateV12({ version: 12, gameVersion: '0.1.0', contentHash: PRE_EXPANDED_ROSTER_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrateV10 = (prior: z.infer<typeof saveV10Schema>): Through45 => {
    assert(prior.contentHash === PRE_CITY_RESEARCH_CONTENT_HASH, 'v10 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v10 snapshot checksum does not match its contents');
    assertV9Content(prior.state, 10);
    const state = stateV11Schema.parse({ ...prior.state, land: { ...prior.state.land, settlements: Object.fromEntries(Object.entries(prior.state.land.settlements).map(([id, land]) => [id, { ...land, borderGrowth: 0 }])) } });
    return migrateV11({ version: 11, gameVersion: '0.1.0', contentHash: PRE_GEOGRAPHY_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrateV9 = (prior: z.infer<typeof saveV9Schema>): Through45 => {
    assert(prior.contentHash === PRE_ROSTER_CONTENT_HASH, 'v9 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v9 snapshot checksum does not match its contents');
    assertV9Content(prior.state);
    const historicalRoster: readonly string[] = FACTION_ROSTERS[prior.state.world.generatorVersion < 4 ? 1 : 2];
    assert(prior.state.factions.every(faction => historicalRoster.includes(faction.definitionId)), 'v9 references a faction absent from its frozen roster');
    const state = stateV10Schema.parse({ ...prior.state, rosterVersion: prior.state.world.generatorVersion < 4 ? 1 : 2 });
    return migrateV10({ version: 10, gameVersion: '0.1.0', contentHash: PRE_CITY_RESEARCH_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrateV8 = (prior: z.infer<typeof saveV8Schema>): Through45 => {
    assert(prior.contentHash === PRE_TERRITORY_CONTENT_HASH, 'v8 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v8 snapshot checksum does not match its contents');
    assert(prior.state.factions.every(faction => FACTIONS.slice(0, 4).some(definition => definition.id === faction.definitionId)), 'v8 references a faction absent from its frozen pack');
    const { visibilityVersion: _visibility, ...land } = emptyLandState(prior.state.factions.map(faction => faction.id), 8);
    const state = stateV9Schema.parse({ ...prior.state, land });
    return migrateV9({ version: 9, gameVersion: '0.1.0', contentHash: PRE_ROSTER_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrateV7 = (prior: z.infer<typeof saveV7Schema>): Through45 => {
    assert(prior.contentHash === PRE_NAVAL_CONTENT_HASH, 'v7 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v7 snapshot checksum does not match its contents');
    const oldUnits = new Set(['unit.colonist', 'unit.scout', 'unit.guard', 'unit.spearman', 'unit.heavy_infantry', 'unit.cavalry']);
    const oldBuildings = new Set(['building.granary', 'building.workshop', 'building.market', 'building.archive']);
    const oldTechnologies = new Set(['technology.cinder_masonry', 'technology.civic_accounts']);
    const oldSkills = new Set(['skill.steadfast', 'skill.decisive', 'skill.fieldcraft', 'skill.siegecraft']);
    const battles = [...(prior.state.battle ? [prior.state.battle] : []), ...prior.state.battleReports];
    assert(prior.state.armies.every(army => army.formations.every(item => oldUnits.has(item.unitId)))
      && prior.state.settlements.every(town => town.buildings.every(id => oldBuildings.has(id)) && town.queue.every(item => oldBuildings.has(item.itemId) || oldUnits.has(item.itemId)))
      && prior.state.progression.every(progress => progress.technologies.every(id => oldTechnologies.has(id)))
      && prior.state.characters.every(character => character.skillId === null || oldSkills.has(character.skillId))
      && battles.every(battle => [...battle.combat.attacker, ...battle.combat.defender].every(item => oldUnits.has(item.unitId)) && battle.characterSnapshots.every(character => character.skillId === null || oldSkills.has(character.skillId))), 'v7 references content absent from its frozen pack');
    const world = prior.state.world;
    const migrateBattle = (battle: z.infer<typeof schema7CampaignBattleSchema>) => ({ ...battle, domain: 'land', transportAftermath: [], transportSnapshots: [], characterSnapshots: battle.characterSnapshots.map(snapshot => ({ ...snapshot, learnedSkillIds: [] })) });
    const state = stateV8Schema.parse({ ...prior.state, world: { ...world, waterDepth: [...deriveWaterDepth(world.width, world.height, Uint8Array.from(world.terrain))] }, transports: [], characters: prior.state.characters.map(character => ({ ...character, learnedSkillIds: [] })), battle: prior.state.battle ? migrateBattle(prior.state.battle) : null, battleReports: prior.state.battleReports.map(migrateBattle) });
    return migrateV8({ version: 8, gameVersion: '0.1.0', contentHash: PRE_TERRITORY_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrateV6 = (prior: z.infer<typeof saveV6Schema>): Through45 => {
    assert(prior.contentHash === PRE_CHARACTER_CONTENT_HASH, 'v6 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v6 snapshot checksum does not match its contents');
    const migrateBattle = (battle: z.infer<typeof schema6CampaignBattleSchema>) => ({ ...battle, characterSnapshots: [], characterAftermath: [], usedAbilities: [] });
    const state = stateV7Schema.parse({ ...prior.state, characters: [], battle: prior.state.battle ? migrateBattle(prior.state.battle) : null, battleReports: prior.state.battleReports.map(migrateBattle) });
    return migrateV7({ version: 7, gameVersion: '0.1.0', contentHash: PRE_NAVAL_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrateV5 = (prior: z.infer<typeof saveV5Schema>): Through45 => {
    assert(prior.contentHash === PRE_ARMY_CONTENT_HASH, 'v5 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v5 snapshot checksum does not match its contents');
    const migrateBattle = (battle: z.infer<typeof legacyCampaignBattleSchema>): z.infer<typeof schema6CampaignBattleSchema> => {
      const formationBindings = [...battle.combat.attacker, ...battle.combat.defender].sort(compareId).map(item => ({
        battleFormationId: item.id, formationId: item.id === battle.militiaId ? item.id : `formation.${item.id.slice(5)}`, armyId: item.id === battle.militiaId ? null : item.id,
      }));
      return { ...battle, rulesVersion: 5, formationBindings,
        formationStrengths: formationBindings.map(binding => ({ formationId: binding.formationId, strength: battle.initialStrengths.find(item => item.armyId === binding.battleFormationId)?.strength ?? 0 })),
        formationAftermath: battle.aftermath.length ? formationBindings.map(binding => ({ formationId: binding.formationId, strength: battle.aftermath.find(item => item.armyId === binding.battleFormationId)?.strength ?? 0 })) : [],
      };
    };
    const state = stateV6Schema.parse({ ...prior.state,
      armies: prior.state.armies.map(({ unitId, strength, morale, fatigue, ...army }) => ({ ...army, formations: [{ id: `formation.${army.id.slice(5)}`, unitId, strength, morale, fatigue }] })),
      battle: prior.state.battle ? migrateBattle(prior.state.battle) : null, battleReports: prior.state.battleReports.map(migrateBattle),
    });
    return migrateV6({ version: 6, gameVersion: '0.1.0', contentHash: PRE_CHARACTER_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrateV4 = (prior: z.infer<typeof saveV4Schema>): Through45 => {
    assert(prior.contentHash === PRE_TRAVEL_CONTENT_HASH, 'v4 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v4 snapshot checksum does not match its contents');
    const world = prior.state.world;
    const state = stateV5Schema.parse({ ...prior.state, world: { ...world, biome: [...deriveBiomes(world.seed, world.width, world.height, Uint8Array.from(world.terrain), 1)], generatorVersion: 1 }, routes: [] });
    return migrateV5({ version: 5, gameVersion: '0.1.0', contentHash: PRE_ARMY_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrateV3 = (prior: z.infer<typeof saveV3Schema>): Through45 => {
    assert(prior.contentHash === PRE_PROGRESSION_CONTENT_HASH, 'v3 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v3 snapshot checksum does not match its contents');
    const migrateBattle = (battle: z.infer<typeof campaignBattleV3Schema>) => ({ ...battle, attackerDoctrineId: null, defenderDoctrineId: null });
    const state = stateV4Schema.parse({ ...prior.state, pace: 'short',
      battle: prior.state.battle ? migrateBattle(prior.state.battle) : null, battleReports: prior.state.battleReports.map(migrateBattle),
      progression: prior.state.factions.map(faction => ({ factionId: faction.id, ...createFactionProgression() })).sort((a, b) => a.factionId < b.factionId ? -1 : 1), projects: [], victory: null,
    });
    return migrateV4({ version: 4, gameVersion: '0.1.0', contentHash: PRE_TRAVEL_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrateV2 = (prior: z.infer<typeof saveV2Schema>): Through45 => {
    assert(prior.contentHash === PRE_PROGRESSION_CONTENT_HASH, 'v2 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v2 snapshot checksum does not match its contents');
    // A v2 state predates patronage; its registers are added once it reaches rules 22.
    const { clients: _clients, clientOffers: _clientOffers, ...diplomacy } = createDiplomacy();
    diplomacy.relations = prior.state.wars.map(parties => ({ parties, trust: 0, respect: 0, grievances: 0, warStartedTurn: prior.state.turn, lastOfferTurn: 0 }));
    const migrateBattle = (battle: z.infer<typeof campaignBattleV2Schema>) => ({ ...battle, settlementId: null, militiaId: null, fortification: 0 });
    const state = stateV3Schema.parse({
      ...prior.state,
      settlements: prior.state.settlements.map(town => ({ ...town, founderFactionId: town.factionId, devastation: 0, occupationTurns: 0 })),
      battle: prior.state.battle ? migrateBattle(prior.state.battle) : null, battleReports: prior.state.battleReports.map(migrateBattle),
      sieges: [], pendingCapture: null, ruins: [], diplomacy,
    });
    return migrateV3({ version: 3, gameVersion: '0.1.0', contentHash: PRE_PROGRESSION_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  const migrate = (prior: z.infer<typeof saveV1Schema>): Through45 => {
    assert(prior.contentHash === PRE_COMBAT_CONTENT_HASH, 'v1 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v1 snapshot checksum does not match its contents');
    const state = stateV2Schema.parse({
      ...prior.state,
      armies: prior.state.armies.map(army => {
        const unit = UNITS.find(item => item.id === army.unitId);
        assert(unit, 'unknown v1 army definition');
        return { ...army, morale: unit.morale, fatigue: 0 };
      }),
      wars: [], battle: null, battleReports: [],
    });
    return migrateV2({ version: 2, gameVersion: '0.1.0', contentHash: PRE_PROGRESSION_CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state });
  };
  if (version === 0) {
    const legacy = legacySchema.parse(raw);
    const { nextEntityId, ...rest } = legacy.state;
    const migrated = stateV1Schema.parse({ ...rest, nextId: nextEntityId });
    return migrate({ version: 1, gameVersion: '0.1.0', contentHash: legacy.contentHash, stateChecksum: checksum(JSON.stringify(migrated)), state: migrated });
  }
  if (version === 1) return migrate(saveV1Schema.parse(raw));
  if (version === 2) return migrateV2(saveV2Schema.parse(raw));
  if (version === 3) return migrateV3(saveV3Schema.parse(raw));
  if (version === 4) return migrateV4(saveV4Schema.parse(raw));
  if (version === 5) return migrateV5(saveV5Schema.parse(raw));
  if (version === 6) return migrateV6(saveV6Schema.parse(raw));
  if (version === 7) return migrateV7(saveV7Schema.parse(raw));
  if (version === 8) return migrateV8(saveV8Schema.parse(raw));
  if (version === 9) return migrateV9(saveV9Schema.parse(raw));
  if (version === 10) return migrateV10(saveV10Schema.parse(raw));
  if (version === 11) return migrateV11(saveV11Schema.parse(raw));
  if (version === 12) return migrateV12(saveV12Schema.parse(raw));
  if (version === 13) return migrateV13(saveV13Schema.parse(raw));
  if (version === 14) return migrateV14(saveV14Schema.parse(raw));
  if (version === 15) return migrateV15(saveV15Schema.parse(raw));
  // Versions 16 and 17 share canonical fields and content; rules 18 changes
  // pacing content only, so their states continue unchanged under the new pack.
  // Rules 20 and 21 change semantics and seat limits; a v19/v20 state stays valid
  // under the newer pack, which only adds the city-state roster.
  if (version === 44) {
    const prior = saveV44Schema.parse(raw);
    assert(prior.contentHash === PRE_SEAM_WATCH_PRICING_CONTENT_HASH, 'v44 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v44 snapshot checksum does not match its contents');
    // Rules 45 re-prices Attunement as content only; the state continues unchanged under the new pack.
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 43) {
    const prior = saveV43Schema.parse(raw);
    assert(prior.contentHash === PRE_SEAM_PRICING_CONTENT_HASH, 'v43 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v43 snapshot checksum does not match its contents');
    // Rules 44 re-prices Attunement and the Epic project as content only; the state continues unchanged under the new pack.
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 42) {
    const prior = saveV42Schema.parse(raw);
    assert(prior.contentHash === PRE_SEAM_PRICING_CONTENT_HASH, 'v42 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v42 snapshot checksum does not match its contents');
    // Rules 43 changes how a battle working is answered, not the pack or any field; rules 44 re-prices the pack.
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 41) {
    const prior = saveV41Schema.parse(raw);
    assert(prior.contentHash === PRE_KINDLING_CONTENT_HASH, 'v41 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v41 snapshot checksum does not match its contents');
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 40) {
    const prior = saveV40Schema.parse(raw);
    assert(prior.contentHash === PRE_BREAKING_CONTENT_HASH, 'v40 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v40 snapshot checksum does not match its contents');
    // Rules 41 adds a counter-rite as content only; the state continues unchanged under the new pack.
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 39) {
    const prior = saveV39Schema.parse(raw);
    assert(prior.contentHash === PRE_RITE_CONTENT_HASH, 'v39 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v39 snapshot checksum does not match its contents');
    // Rules 40 adds standing wards no older campaign can hold.
    const state = { ...prior.state, wards: [] as z.infer<typeof wardStateSchema> };
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
  }
  if (version === 38) {
    const prior = saveV38Schema.parse(raw);
    assert(prior.contentHash === PRE_RITE_CONTENT_HASH, 'v38 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v38 snapshot checksum does not match its contents');
    // Rules 39 adds surveyed-ground memory beside what a new capture decision may quote; rules 40 adds wards.
    const state = { ...prior.state, arcaneSearches: searchesFor(prior.state.factions), wards: [] as z.infer<typeof wardStateSchema> };
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
  }
  if (version === 37) {
    const prior = saveV37Schema.parse(raw);
    assert(prior.contentHash === PRE_ATTUNEMENT_CONTENT_HASH, 'v37 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v37 snapshot checksum does not match its contents');
    // Rules 38 adds a victory path and skills no older campaign can hold; rules 39 adds surveyed-ground memory; rules 40 adds wards.
    const state = { ...prior.state, arcaneSearches: searchesFor(prior.state.factions), wards: [] as z.infer<typeof wardStateSchema> };
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
  }
  if (version === 36) {
    const prior = saveV36Schema.parse(raw);
    assert(prior.contentHash === PRE_ATTUNEMENT_CONTENT_HASH, 'v36 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v36 snapshot checksum does not match its contents');
    const state = withLandPolicies(prior.state);
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  }
  if (version === 35) {
    const prior = saveV35Schema.parse(raw);
    assert(prior.contentHash === PRE_ATTUNEMENT_CONTENT_HASH, 'v35 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v35 snapshot checksum does not match its contents');
    const state = withWorkerPolicies(prior.state);
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  }
  if (version === 34) {
    const prior = saveV34Schema.parse(raw);
    assert(prior.contentHash === PRE_ATTUNEMENT_CONTENT_HASH, 'v34 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v34 snapshot checksum does not match its contents');
    const state = withPatrols(prior.state);
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  }
  if (version === 33) {
    const prior = saveV33Schema.parse(raw);
    assert(prior.contentHash === PRE_ATTUNEMENT_CONTENT_HASH, 'v33 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v33 snapshot checksum does not match its contents');
    const state = withLogistics(prior.state);
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  }
  if (version === 32) {
    const prior = saveV32Schema.parse(raw);
    assert(prior.contentHash === PRE_ATTUNEMENT_CONTENT_HASH, 'v32 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v32 snapshot checksum does not match its contents');
    const state = withTheaters(prior.state);
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  }
  if (version === 31 || version === 30 || version === 29 || version === 28) {
    const prior = version === 31 ? saveV31Schema.parse(raw) : version === 30 ? saveV30Schema.parse(raw) : version === 29 ? saveV29Schema.parse(raw) : saveV28Schema.parse(raw);
    assert(prior.contentHash === PRE_ATTUNEMENT_CONTENT_HASH, `v${version} content hash is not a recognized compatible pack`);
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), `v${version} snapshot checksum does not match its contents`);
    const state = withSelectionGroups(prior.state);
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  }
  if (version === 27 || version === 26) {
    const prior = version === 27 ? saveV27Schema.parse(raw) : saveV26Schema.parse(raw);
    assert(prior.contentHash === PRE_ATTUNEMENT_CONTENT_HASH, `v${version} content hash is not a recognized compatible pack`);
    const state = withDepots(prior.state);
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  }
  if (version === 25) {
    const prior = saveV25Schema.parse(raw);
    assert(prior.contentHash === PRE_ATTUNEMENT_CONTENT_HASH, 'v25 content hash is not a recognized compatible pack');
    const state = withOrders(prior.state);
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  }
  if (version === 24 || version === 23) {
    const prior = version === 24 ? saveV24Schema.parse(raw) : saveV23Schema.parse(raw);
    assert(prior.contentHash === (version === 24 ? PRE_ATTUNEMENT_CONTENT_HASH : PRE_COUNTER_CONTENT_HASH), `v${version} content hash is not a recognized compatible pack`);
    const state = withCharters(prior.state);
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  }
  if (version === 22) {
    const prior = saveV22Schema.parse(raw);
    assert(prior.contentHash === PRE_COUNTER_CONTENT_HASH, 'v22 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v22 snapshot checksum does not match its contents');
    const state = withSeams(prior.state);
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, state, stateChecksum: checksum(JSON.stringify(state)) };
  }
  if (version === 21) {
    const prior = saveV21Schema.parse(raw);
    assert(prior.contentHash === PRE_PATRONAGE_CONTENT_HASH, 'v21 content hash is not a recognized compatible pack');
    return upgradePatronage(prior, 'v21');
  }
  if (version === 20 || version === 19) {
    const prior = version === 20 ? saveV20Schema.parse(raw) : saveV19Schema.parse(raw);
    assert(prior.contentHash === PRE_CITY_STATE_CONTENT_HASH, `v${version} content hash is not a recognized compatible pack`);
    return upgradePatronage(prior, `v${version}`);
  }
  if (version === 18) {
    const prior = saveV18Schema.parse(raw);
    assert(prior.contentHash === PRE_UNIFICATION_CONTENT_HASH, 'v18 content hash is not a recognized compatible pack');
    return upgradePatronage(prior, 'v18');
  }
  if (version === 16 || version === 17) {
    const prior = saveV17Schema.parse(raw);
    assert(prior.contentHash === PRE_PACING_CONTENT_HASH, `v${version} content hash is not a recognized compatible pack`);
    return upgradePatronage(prior, `v${version}`);
  }
  if (version === 45) {
    const prior = saveV45Schema.parse(raw);
    assert(prior.contentHash === PRE_EVENTS_CONTENT_HASH, 'v45 content hash is not a recognized compatible pack');
    assert(prior.stateChecksum === checksum(JSON.stringify(prior.state)), 'v45 snapshot checksum does not match its contents');
    return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  throw new Error(`Unsupported save version ${version}.`);
}
/** The current envelope loads as it is; every older one is upgraded through its own branch and then given what newer rules record: hearth events from rules 46, alliances from rules 50, crises from rules 53. */
function parseSave(raw: unknown): z.infer<typeof saveSchema> {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === SAVE_VERSION) return saveSchema.parse(raw);
  // Rules 83 adds the trade as a new register; every older envelope loads with none.
  const prior = parseSaveThrough82(raw);
  const state = { ...prior.state, trade: emptyTrade() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough82(raw: unknown): Through82 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 82) {
    const sealed = saveV82Schema.parse(raw);
    assert(sealed.contentHash === CONTENT_HASH, 'v82 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v82 snapshot checksum does not match its contents');
    return { ...sealed, version: SAVE_VERSION };
  }
  if (version === 81) {
    const sealed = saveV81Schema.parse(raw);
    assert(sealed.contentHash === CONTENT_HASH, 'v81 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v81 snapshot checksum does not match its contents');
    // Rules 82 reads legitimacy from the world; the state and the pack continue unchanged.
    return { ...sealed, version: SAVE_VERSION };
  }
  if (version === 80) {
    const sealed = saveV80Schema.parse(raw);
    assert(sealed.contentHash === CONTENT_HASH, 'v80 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v80 snapshot checksum does not match its contents');
    assert(sealed.state.ruins.every(ruin => ruin.salvagedByFactionId === undefined), 'v80 envelope names salvage of later rules');
    // Rules 81 adds salvage to the ruins; a v80 ruin has none and continues unchanged under the same pack.
    return { ...sealed, version: SAVE_VERSION };
  }
  if (version === 79) {
    const sealed = saveV79Schema.parse(raw);
    assert(sealed.contentHash === CONTENT_HASH, 'v79 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v79 snapshot checksum does not match its contents');
    assert(sealed.state.ruins.every(ruin => ruin.salvagedByFactionId === undefined), 'v79 envelope names salvage of later rules');
    // Rules 80 restores hearths by a rule only; the state and the pack continue unchanged.
    return { ...sealed, version: SAVE_VERSION };
  }
  if (version === 78) {
    const sealed = saveV78Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_VIII_CONTENT_HASH, 'v78 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v78 snapshot checksum does not match its contents');
    assert(sealed.state.hearthEvents.pending.every(pending => hearthEventsForRules(78).some(item => item.id === pending.templateId)), 'v78 envelope names a hearth event of later rules');
    // Rules 79 adds hearth events to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 77) {
    const sealed = saveV77Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_VII_CONTENT_HASH, 'v77 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v77 snapshot checksum does not match its contents');
    assert(sealed.state.hearthEvents.pending.every(pending => hearthEventsForRules(77).some(item => item.id === pending.templateId)), 'v77 envelope names a hearth event of later rules');
    // Rules 78 adds hearth events to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 76) {
    const sealed = saveV76Schema.parse(raw);
    assert(sealed.contentHash === PRE_KINDS_CONTENT_HASH, 'v76 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v76 snapshot checksum does not match its contents');
    // Rules 77 adds content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 75) {
    const sealed = saveV75Schema.parse(raw);
    assert(sealed.contentHash === PRE_KINDS_CONTENT_HASH, 'v75 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v75 snapshot checksum does not match its contents');
    assert(sealed.state.armies.every(army => army.deployment !== 'wings'), 'v75 envelope names a doctrine of later rules');
    // Rules 76 adds a doctrine value only; the state continues unchanged under the same pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  return parseSaveThrough74(raw);
}
function parseSaveThrough74(raw: unknown): Through74 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 74) {
    const sealed = saveV74Schema.parse(raw);
    assert(sealed.contentHash === PRE_KINDS_CONTENT_HASH, 'v74 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v74 snapshot checksum does not match its contents');
    // Rules 75 lets an army carry a doctrine; a v74 army carries none and continues unchanged under the same pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 73) {
    const sealed = saveV73Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_VI_CONTENT_HASH, 'v73 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v73 snapshot checksum does not match its contents');
    assert(sealed.state.hearthEvents.pending.every(pending => hearthEventsForRules(73).some(item => item.id === pending.templateId)), 'v73 envelope names a hearth event of later rules');
    // Rules 74 adds hearth events to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 72) {
    const sealed = saveV72Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_V_CONTENT_HASH, 'v72 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v72 snapshot checksum does not match its contents');
    assert(sealed.state.hearthEvents.pending.every(pending => hearthEventsForRules(72).some(item => item.id === pending.templateId)), 'v72 envelope names a hearth event of later rules');
    // Rules 73 adds hearth events to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough71(raw);
  const state = { ...prior.state, mapShares: emptyMapShares() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough71(raw: unknown): Through71 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 71) {
    const sealed = saveV71Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_V_CONTENT_HASH, 'v71 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v71 snapshot checksum does not match its contents');
    // Rules 72 adds the shared maps as a new register; the state continues unchanged under the same pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough70(raw);
  const state = { ...prior.state, unrest: emptyUnrest() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough70(raw: unknown): Through70 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 70) {
    const sealed = saveV70Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_V_CONTENT_HASH, 'v70 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v70 snapshot checksum does not match its contents');
    // Rules 71 adds the unrest as a new register; the state continues unchanged under the same pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough69(raw);
  const state = { ...prior.state, taxes: emptyTaxes() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough69(raw: unknown): Through69 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 69) {
    const sealed = saveV69Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_V_CONTENT_HASH, 'v69 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v69 snapshot checksum does not match its contents');
    // Rules 70 adds the taxes as a new register; the state continues unchanged under the same pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 68) {
    const sealed = saveV68Schema.parse(raw);
    assert(sealed.contentHash === PRE_CITY_STATES_II_CONTENT_HASH, 'v68 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v68 snapshot checksum does not match its contents');
    // Rules 69 adds city-states to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough67(raw);
  const state = { ...prior.state, hires: emptyHires() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough67(raw: unknown): Through67 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 67) {
    const sealed = saveV67Schema.parse(raw);
    assert(sealed.contentHash === PRE_CITY_STATES_II_CONTENT_HASH, 'v67 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v67 snapshot checksum does not match its contents');
    // Rules 68 adds the hires as a new register; the state continues unchanged under the same pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 66) {
    const sealed = saveV66Schema.parse(raw);
    assert(sealed.contentHash === PRE_SUMMONING_CONTENT_HASH, 'v66 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v66 snapshot checksum does not match its contents');
    // Rules 67 adds a rite to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 65) {
    const sealed = saveV65Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_IV_CONTENT_HASH, 'v65 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v65 snapshot checksum does not match its contents');
    assert(sealed.state.hearthEvents.pending.every(pending => hearthEventsForRules(65).some(item => item.id === pending.templateId)), 'v65 envelope names a hearth event of later rules');
    // Rules 66 adds hearth events to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough64(raw);
  const state = { ...prior.state, offices: emptyOffices() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough64(raw: unknown): Through64 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 64) {
    const sealed = saveV64Schema.parse(raw);
    assert(sealed.contentHash === PRE_OFFICES_CONTENT_HASH, 'v64 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v64 snapshot checksum does not match its contents');
    // Rules 65 adds the offices as a new register; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  return parseSaveThrough63(raw);
}
function parseSaveThrough63(raw: unknown): Through63 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 63) {
    const sealed = saveV63Schema.parse(raw);
    assert(sealed.contentHash === PRE_NOTABLES_CONTENT_HASH, 'v63 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v63 snapshot checksum does not match its contents');
    // Rules 64 names the figures a realm appoints from here on; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough62(raw);
  const state = { ...prior.state, relics: emptyRelics() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough62(raw: unknown): Through62 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 62) {
    const sealed = saveV62Schema.parse(raw);
    assert(sealed.contentHash === PRE_RELICS_CONTENT_HASH, 'v62 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v62 snapshot checksum does not match its contents');
    // Rules 63 adds the relics as a new register; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 61) {
    const sealed = saveV61Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_III_CONTENT_HASH, 'v61 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v61 snapshot checksum does not match its contents');
    assert(sealed.state.hearthEvents.pending.every(pending => hearthEventsForRules(61).some(item => item.id === pending.templateId)), 'v61 envelope names a hearth event of later rules');
    // Rules 62 adds hearth events to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough60(raw);
  const state = { ...prior.state, demands: emptyDemands() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough60(raw: unknown): Through60 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 60) {
    const sealed = saveV60Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_III_CONTENT_HASH, 'v60 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v60 snapshot checksum does not match its contents');
    // Rules 61 adds the tribute demands as a new register; rules 62 re-seals under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 59) {
    const sealed = saveV59Schema.parse(raw);
    assert(sealed.contentHash === PRE_TRADE_GOODS_CONTENT_HASH, 'v59 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v59 snapshot checksum does not match its contents');
    // Rules 60 adds the city-states' trade goods to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 58) {
    const sealed = saveV58Schema.parse(raw);
    assert(sealed.contentHash === PRE_REGIONAL_CRISES_CONTENT_HASH, 'v58 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v58 snapshot checksum does not match its contents');
    assert(sealed.state.hearthEvents.pending.every(pending => hearthEventsForRules(58).some(item => item.id === pending.templateId)), 'v58 envelope names a hearth event of later rules');
    // Rules 59 adds the regional crises to the content; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 57) {
    const sealed = saveV57Schema.parse(raw);
    assert(sealed.contentHash === PRE_REGIONAL_CRISES_CONTENT_HASH, 'v57 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v57 snapshot checksum does not match its contents');
    // Rules 58 lets a patron answer a war on its client, a rule only; rules 59 re-seals under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 56) {
    const sealed = saveV56Schema.parse(raw);
    assert(sealed.contentHash === PRE_LANDMARKS_II_CONTENT_HASH, 'v56 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v56 snapshot checksum does not match its contents');
    assert(sealed.state.hearthEvents.pending.every(pending => hearthEventsForRules(56).some(item => item.id === pending.templateId)), 'v56 envelope names a hearth event of later rules');
    // Rules 57 adds landmarks and their events to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough55(raw);
  const state = { ...prior.state, alliances: { ...prior.state.alliances, calls: [] } };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough55(raw: unknown): Through55 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 55) {
    const sealed = saveV55Schema.parse(raw);
    assert(sealed.contentHash === PRE_LANDMARKS_II_CONTENT_HASH, 'v55 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v55 snapshot checksum does not match its contents');
    // Rules 56 adds the calls of alliance as a new register; rules 57 re-seals under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 54) {
    const sealed = saveV54Schema.parse(raw);
    assert(sealed.contentHash === PRE_LANDMARKS_II_CONTENT_HASH, 'v54 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v54 snapshot checksum does not match its contents');
    // Rules 55 adds the migration after a crisis, a rule only; rules 57 re-seals under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 53) {
    const sealed = saveV53Schema.parse(raw);
    assert(sealed.contentHash === PRE_CRISIS_EVENTS_CONTENT_HASH, 'v53 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v53 snapshot checksum does not match its contents');
    assert(sealed.state.hearthEvents.pending.every(pending => hearthEventsForRules(53).some(item => item.id === pending.templateId)), 'v53 envelope names a hearth event of later rules');
    // Rules 54 adds crisis events to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough52(raw);
  const state = { ...prior.state, crises: emptyCrises() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough52(raw: unknown): Through52 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 52) {
    const sealed = saveV52Schema.parse(raw);
    assert(sealed.contentHash === PRE_CRISES_CONTENT_HASH, 'v52 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v52 snapshot checksum does not match its contents');
    // Rules 53 adds the crises as a new register; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 51) {
    const sealed = saveV51Schema.parse(raw);
    assert(sealed.contentHash === PRE_LANDMARK_EVENTS_CONTENT_HASH, 'v51 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v51 snapshot checksum does not match its contents');
    assert(sealed.state.hearthEvents.pending.every(pending => hearthEventsForRules(51).some(item => item.id === pending.templateId)), 'v51 envelope names a hearth event of later rules');
    // Rules 52 adds landmark events to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 50) {
    const sealed = saveV50Schema.parse(raw);
    assert(sealed.contentHash === PRE_LANDMARKS_CONTENT_HASH, 'v50 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v50 snapshot checksum does not match its contents');
    // Rules 51 adds landmarks to the content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough49(raw);
  const state = { ...prior.state, alliances: emptyAlliances() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}
function parseSaveThrough49(raw: unknown): Through49 {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 49) {
    const sealed = saveV49Schema.parse(raw);
    assert(sealed.contentHash === PRE_LANDMARKS_CONTENT_HASH, 'v49 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v49 snapshot checksum does not match its contents');
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 48) {
    const sealed = saveV48Schema.parse(raw);
    assert(sealed.contentHash === PRE_EPOCHS_CONTENT_HASH, 'v48 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v48 snapshot checksum does not match its contents');
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 47) {
    const sealed = saveV47Schema.parse(raw);
    assert(sealed.contentHash === PRE_CHAINS_CONTENT_HASH, 'v47 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v47 snapshot checksum does not match its contents');
    // Rules 48 adds chained templates and an optional key no v47 state carries; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  if (version === 46) {
    const sealed = saveV46Schema.parse(raw);
    assert(sealed.contentHash === PRE_EVENTS_II_CONTENT_HASH, 'v46 content hash is not a recognized compatible pack');
    assert(sealed.stateChecksum === checksum(JSON.stringify(sealed.state)), 'v46 snapshot checksum does not match its contents');
    // Rules 47 adds templates to the catalogue, content only; the state continues unchanged under the new pack.
    return { ...sealed, version: SAVE_VERSION, contentHash: CONTENT_HASH };
  }
  const prior = parseSaveThrough45(raw);
  const state = { ...prior.state, hearthEvents: emptyHearthEvents() };
  return { ...prior, version: SAVE_VERSION, contentHash: CONTENT_HASH, stateChecksum: checksum(JSON.stringify(state)), state };
}

export function deserializeGame(text: string): GameState {
  if (text.length > 128 * 1024 * 1024) throw new Error('Save exceeds the supported 128 MiB import size.');
  let envelope: z.infer<typeof saveSchema>;
  let originalVersion: number;
  try { const raw: unknown = JSON.parse(text); originalVersion = z.object({ version: z.number() }).parse(raw).version; envelope = parseSave(raw); }
  catch (error) { throw new Error('Cannot read save: ' + (error instanceof Error ? error.message : 'invalid JSON')); }
  assert(envelope.contentHash === CONTENT_HASH, 'content hash does not match this game build');
  const data = envelope.state;
  assert(envelope.stateChecksum === checksum(JSON.stringify(data)), 'snapshot checksum does not match its contents');
  const totalCells = data.world.width * data.world.height;
  assert(totalCells <= 350_000, 'world exceeds the supported cell limit');
  assert(data.world.terrain.length === totalCells && data.world.fertility.length === totalCells && data.world.biome.length === totalCells && data.world.waterDepth.length === totalCells, 'world array dimensions disagree');
  assert(data.world.waterDepth.every((depth, cell) => data.world.terrain[cell] === 0 ? depth === 1 || depth === 2 : depth === 0), 'water depth disagrees with physical terrain');
  assert(data.world.hydrology.length === totalCells, 'hydrology dimensions disagree');
  assert(data.world.hydrology.every((value, cell) => !isLake(value) || data.world.waterDepth[cell] === 1), 'freshwater lakes must use shallow water depth');
  assert(data.world.generatorVersion < 5 ? data.world.layout === 'legacy' && data.world.hydrology.every(value => value === 0) : supportedLayouts(data.world.generatorVersion).some(layout => layout === data.world.layout), 'geography does not match generator version');
  validateHydrology({ width: data.world.width, height: data.world.height, terrain: Uint8Array.from(data.world.terrain), hydrology: Uint8Array.from(data.world.hydrology) });
  assert(data.world.biome.every((biome, cell) => {
    const terrain = data.world.terrain[cell];
    if (data.world.generatorVersion < 4 && biome > 9) return false;
    if (terrain === 0) return biome === BIOME.ocean;
    if (terrain === 4) return biome === BIOME.alpine;
    if (biome === BIOME.ocean || biome === BIOME.alpine) return false;
    return data.world.generatorVersion !== 1 || biome === (terrain === 2 ? BIOME.temperateForest : BIOME.grassland);
  }), 'biomes disagree with physical terrain or legacy generator semantics');
  const validCell = (value: number): boolean => value < totalCells;
  const landCell = (value: number): boolean => validCell(value) && isPassable(data.world.terrain[value] ?? 0);
  const waterCell = (value: number): boolean => validCell(value) && data.world.terrain[value] === 0;
  assert(data.world.starts.length === data.factions.length, 'starting positions do not match factions');
  assert(new Set(data.world.starts).size === data.world.starts.length && data.world.starts.every(landCell), 'starting positions must be distinct, passable cells');
  const factionIds = new Set(data.factions.map(faction => faction.id));
  assert(factionIds.size === data.factions.length, 'duplicate faction IDs');
  assert(factionIds.has(data.turnOwnerId), 'unknown turn owner');
  const definitions = new Map<string, (typeof FACTIONS)[number]>(FACTIONS.map(faction => [faction.id, faction]));
  const rosterIds: readonly string[] = FACTION_ROSTERS[data.rosterVersion];
  for (const faction of data.factions) {
    const definition = definitions.get(faction.definitionId);
    assert(definition, 'unknown faction definition');
    assert(rosterIds.includes(faction.definitionId), 'faction definition is absent from the saved roster');
    // A seat flies its culture's colour, its own rules-21 variant colour, or — for a city-state — its chartered colour.
    assert(legalFactionColors(faction).includes(faction.color), 'faction color differs from its seat');
    assert(!isCityState(faction.id) || originalVersion >= 21, 'city-states need a rules-21 envelope');
  }
  const unitById = new Map(UNITS.map(unit => [unit.id, unit]));
  const progression = Object.fromEntries(data.progression.map(({ factionId, ...progress }) => [factionId, progress]));
  assert(Object.keys(progression).length === data.progression.length && data.progression.every((entry, i) => factionIds.has(entry.factionId) && (i === 0 || entry.factionId > (data.progression[i - 1]?.factionId ?? ''))), 'duplicate, unknown or unordered progression faction');
  const buildingById = new Map(BUILDINGS.map(building => [building.id, building]));
  const entityIds = new Set<string>();
  const checkEntity = (entityId: string, kind: 'army' | 'formation' | 'settlement' | 'battle'): void => {
    assert(new RegExp(`^${kind}\\.[1-9][0-9]*$`).test(entityId), 'invalid runtime entity ID');
    const serial = Number(entityId.slice(kind.length + 1));
    assert(Number.isSafeInteger(serial) && serial < data.nextId, 'next entity ID would collide');
    assert(!entityIds.has(entityId), 'duplicate entity ID'); entityIds.add(entityId);
  };
  const occupied = new Map<number, string>();
  const transported = new Set(data.transports.map(item => item.armyId));
  for (const army of data.armies) {
    checkEntity(army.id, 'army');
    assert(factionIds.has(army.factionId), 'unknown army owner');
    const domain = armyDomain(army);
    assert(domain === 'naval' || transported.has(army.id) ? waterCell(army.cell) : landCell(army.cell), 'army must occupy a cell permitted by its movement domain or carrier');
    for (const [i, item] of army.formations.entries()) {
      checkEntity(item.id, 'formation');
      const unit = unitById.get(item.unitId);
      assert(unit && item.strength <= unit.strength && item.morale <= unit.morale, 'invalid formation definition, morale or strength');
      assert((unit.movementDomain === 'naval' ? 'naval' : 'land') === domain, 'land and naval formations cannot share an army');
      assert(i === 0 || item.id > (army.formations[i - 1]?.id ?? ''), 'army formations must be canonically ordered');
    }
    assert(army.movement <= armyMovement(army, progression[army.factionId]?.doctrineId ?? null), 'invalid army movement');
    assert(!occupied.has(army.cell) || occupied.get(army.cell) === army.factionId, 'hostile armies cannot share a cell');
    occupied.set(army.cell, army.factionId);
  }
  const settled = new Set<number>();
  const names = new Set<string>();
  for (const settlement of data.settlements) {
    checkEntity(settlement.id, 'settlement');
    assert(factionIds.has(settlement.factionId), 'unknown settlement owner');
    assert(factionIds.has(settlement.founderFactionId), 'unknown settlement founder');
    assert(landCell(settlement.cell) && !settled.has(settlement.cell), 'invalid or duplicated settlement position');
    assert(!occupied.has(settlement.cell) || occupied.get(settlement.cell) === settlement.factionId, 'hostile army occupies settlement');
    settled.add(settlement.cell);
    const nameKey = `${settlement.factionId}:${settlement.name}`;
    assert(!names.has(nameKey), 'duplicate settlement name'); names.add(nameKey);
    assert(settlement.name.length <= 40, 'settlement name exceeds command limit');
    const built = new Set(settlement.buildings);
    assert(built.size === settlement.buildings.length, 'duplicate building');
    assert(settlement.buildings.every(building => buildingById.has(building)), 'unknown building');
    assert(settlement.buildings.every(building => !buildingById.get(building)?.coastalOnly || neighbors(settlement.cell, data.world.width, data.world.height).some(waterCell)), 'a coastal building requires an adjacent water hex');
    for (const queued of settlement.queue) {
      const definition = buildingById.get(queued.itemId) ?? unitById.get(queued.itemId);
      assert(definition && queued.progress < definition.cost, 'invalid production item or progress');
      if (buildingById.has(queued.itemId)) {
        assert(!built.has(queued.itemId), 'duplicate queued or built building'); built.add(queued.itemId);
      }
    }
    assert(settlement.queue.slice(1).every(queued => queued.progress === 0), 'only the first production item may have progress');
  }
  assert(data.explored.length === data.factions.length, 'visibility must cover each faction');
  const explored: Record<string, Set<number>> = {};
  for (const knowledge of data.explored) {
    assert(factionIds.has(knowledge.factionId) && !Object.hasOwn(explored, knowledge.factionId), 'invalid visibility owner');
    assert(knowledge.cells.every(validCell), 'explored cell outside the world');
    assert(new Set(knowledge.cells).size === knowledge.cells.length, 'duplicated explored cells');
    explored[knowledge.factionId] = new Set(knowledge.cells);
  }
  for (const event of data.events) assert(event.turn <= data.turn && factionIds.has(event.factionId) && (event.cell === undefined || validCell(event.cell)), 'invalid event references');
  const warKeys = new Set<string>();
  let lastWar: [string, string] | undefined;
  for (const pair of data.wars) {
    assert(factionIds.has(pair[0]) && factionIds.has(pair[1]) && pair[0] < pair[1], 'war pairs require two distinct canonical faction IDs');
    const key = pair.join(':');
    assert(!warKeys.has(key) && (!lastWar || pair[0] > lastWar[0] || (pair[0] === lastWar[0] && pair[1] > lastWar[1])), 'wars must be unique and canonically ordered');
    warKeys.add(key); lastWar = pair;
  }
  const armyById = new Map(data.armies.map(army => [army.id, army]));
  const validateBattle = (battle: z.infer<typeof campaignBattleSchema>, pending: boolean): void => {
    checkEntity(battle.id, 'battle');
    assert(battle.turn <= data.turn && (!pending || battle.turn === data.turn), 'invalid battle turn');
    assert(factionIds.has(battle.attackerFactionId) && factionIds.has(battle.defenderFactionId) && battle.attackerFactionId !== battle.defenderFactionId, 'invalid battle faction references');
    for (const [factionId, doctrineId] of [[battle.attackerFactionId, battle.attackerDoctrineId], [battle.defenderFactionId, battle.defenderDoctrineId]] as const) {
      assert(doctrineId === null || DOCTRINES.some(item => item.id === doctrineId) && doctrineId === progression[factionId]?.doctrineId, 'battle doctrine differs from faction doctrine');
      if (pending) assert(doctrineId === progression[factionId]?.doctrineId, 'pending battle doctrine snapshot disagrees');
    }
    const battleCell = battle.domain === 'naval' ? waterCell : landCell;
    assert(battleCell(battle.attackerCell) && battleCell(battle.defenderCell) && neighbors(battle.attackerCell, data.world.width, data.world.height).includes(battle.defenderCell), 'battle positions must be adjacent cells permitted by the battle domain');
    if (battle.rulesVersion < 8) { legacyBattleStateSchema.parse(battle.combat); assert(battle.domain === 'land' && !battle.transportAftermath.length && !battle.transportSnapshots.length && battle.characterSnapshots.every(item => !item.learnedSkillIds.length), 'historical battle cannot include modern naval or skill-tree metadata'); }
    assert(battle.domain !== 'naval' || !battle.settlementId && !battle.militiaId && !battle.fortification, 'naval combat cannot bypass a settlement assault');
    assert(battle.combat.terrain === data.world.terrain[battle.defenderCell], 'battle terrain differs from its strategic cell');
    const besieged = battle.settlementId ? data.settlements.find(town => town.id === battle.settlementId) : undefined;
    const siege = battle.settlementId ? data.sieges.find(siege => siege.settlementId === battle.settlementId) : undefined;
    if (battle.settlementId) {
      assert(/^settlement\.[1-9][0-9]*$/.test(battle.settlementId) && Number(battle.settlementId.slice(11)) < data.nextId, 'invalid assault settlement reference');
      if (pending) assert(besieged && siege && siege.armyId === battle.attackerId && besieged.cell === battle.defenderCell && besieged.factionId === battle.defenderFactionId && Math.floor(siege.defenses / 10) === battle.fortification, 'pending assault differs from its siege');
      if (battle.militiaId) assert(battle.militiaId === `militia.${battle.settlementId}` && battle.defenderIds.length === 1 && battle.defenderId === battle.militiaId, 'invalid settlement militia identity');
    } else assert(battle.militiaId === null && battle.fortification === 0, 'field battle cannot include settlement defenses');
    const serial = Number(battle.id.slice('battle.'.length));
    const expectedSeed = new SeededRandom((data.world.seed ^ serial) >>> 0).nextUint32();
    assert(battle.combat.seed === expectedSeed, 'battle random stream has the wrong seed');
    const terminalCast = battle.rulesVersion >= 9 && battle.abilityState?.sources.some(source => source.abilityId === 'spell.cinder_thread' && source.usesRemaining < 2)
      && (battle.combat.result?.reason === 'formations destroyed' || battle.combat.result?.reason === 'morale rout');
    assert(pending ? !battle.combat.result : battle.combat.result && (battle.combat.round > 0 || terminalCast), 'pending battle/report completion state disagrees');
    const formations = [...battle.combat.attacker, ...battle.combat.defender];
    if (battle.rulesVersion >= 10) assert(battle.developmentSnapshots?.length === formations.length && formations.every(item => item.position && item.cohesion !== undefined && (isHull(item.unitId) ? item.members === undefined : item.members?.length === item.strength)), 'modern battle omitted individual or development state');
    else { schema15BattleStateSchema.parse(battle.combat); assert(!battle.developmentSnapshots, 'historical battle contains future development'); }
    const bindings = new Map(battle.formationBindings.map(binding => [binding.battleFormationId, binding]));
    const formationIds = new Set(battle.formationBindings.map(binding => binding.formationId));
    assert(bindings.size === formations.length && battle.formationBindings.length === formations.length && formationIds.size === formations.length && formations.every(item => bindings.has(item.id)), 'battle bindings must cover every distinct formation');
    const defenderIds = battle.defenderIds;
    assert(new Set(defenderIds).size === defenderIds.length && defenderIds.includes(battle.defenderId) && defenderIds.every((id, i) => i === 0 || id > (defenderIds[i - 1] ?? '')), 'defending army references disagree');
    const participantIds = new Set([battle.attackerId, ...defenderIds]);
    assert(participantIds.size === 1 + defenderIds.length, 'battle sides cannot share an army');
    const snapshots = new Map(battle.characterSnapshots.map(item => [item.characterId, item]));
    assert(snapshots.size === battle.characterSnapshots.length, 'duplicate battle character snapshots');
    if (battle.rulesVersion < 7) assert(!snapshots.size && !battle.characterAftermath.length && !battle.usedAbilities.length && (!pending || !data.characters.length), 'historical battle cannot include character rules');
    const leaders = new Map<string, { attack: number; armor: number; marshals: number; companions: number }>();
    for (const [i, snapshot] of battle.characterSnapshots.entries()) {
      assert(/^character\.[1-9][0-9]*$/.test(snapshot.characterId) && Number(snapshot.characterId.slice(10)) < data.nextId && (i === 0 || snapshot.characterId > (battle.characterSnapshots[i - 1]?.characterId ?? '')), 'invalid or unordered battle character identity');
      assert(participantIds.has(snapshot.armyId) && snapshot.armyId !== battle.militiaId && snapshot.factionId === (snapshot.armyId === battle.attackerId ? battle.attackerFactionId : battle.defenderFactionId), 'battle character belongs to the wrong army or side');
      const definition = CHARACTER_DEFINITIONS.find(item => item.id === snapshot.definitionId);
      const skill = CHARACTER_SKILLS.find(item => item.id === snapshot.skillId);
      assert(definition && (snapshot.skillId === null || skill && definition.skillIds.includes(skill.id) && skill.roles.includes(definition.role)) && name.safeParse(snapshot.name).success, 'invalid battle character definition, skill or name');
      // A format-10 battle snapshot was taken under the campaign's rules, which
      // the save version tracks: skills introduced after rules 16, such as a
      // Waykeeper's path deepening (rules 38), are as valid in it as in the
      // living character. Older battle formats keep their frozen versions.
      const trainingVersion = battle.rulesVersion >= 10 ? Math.max(16, originalVersion) : battle.rulesVersion >= 9 ? 14 : battle.rulesVersion;
      const effectsVersion = battle.rulesVersion >= 10 ? Math.max(16, originalVersion) : battle.rulesVersion;
      validateCharacterTraining(snapshot, trainingVersion);
      const leadership = characterLeadership({ ...snapshot, dead: false }, effectsVersion);
      const rallyRestore = definition.role === 'marshal' && !snapshot.woundedTurns ? (COMMANDER_ABILITIES.find(item => item.id === 'ability.rally')?.moraleRestore ?? 0) + characterSkillEffects(snapshot, effectsVersion).rallyBonus : 0;
      assert(leadership.attack === snapshot.leadership.attack && leadership.armor === snapshot.leadership.armor && snapshot.rallyRestore === rallyRestore, 'battle character effects differ from frozen content');
      const leader = leaders.get(snapshot.armyId) ?? { attack: 0, armor: 0, marshals: 0, companions: 0 };
      // Rules 63: the relics the character bore into the battle are frozen with the snapshot and counted with the skills.
      leader.attack += leadership.attack + (snapshot.relicLeadership?.attack ?? 0); leader.armor += leadership.armor + (snapshot.relicLeadership?.armor ?? 0); leader.marshals += Number(definition.role === 'marshal'); leader.companions += Number(definition.role !== 'marshal'); leaders.set(snapshot.armyId, leader);
      assert(leader.marshals <= 1 && leader.companions <= 2, 'battle character capacity exceeded');
      if (pending) {
        const character = data.characters.find(item => item.id === snapshot.characterId);
        assert(character && !character.dead && !character.mission && character.location?.kind === 'army' && character.location.armyId === snapshot.armyId && character.factionId === snapshot.factionId && character.name === snapshot.name && character.definitionId === snapshot.definitionId && character.skillId === snapshot.skillId && character.experience === snapshot.experience && character.woundedTurns === snapshot.woundedTurns, 'pending character snapshot disagrees with its strategic participant');
        assert(character.learnedSkillIds.join('|') === snapshot.learnedSkillIds.join('|'), 'pending character tree differs from its battle snapshot');
      }
    }
    const abilityCharacters = new Set<string>();
    for (const used of battle.usedAbilities) {
      assert(used.abilityId === 'ability.rally' && (snapshots.get(used.characterId)?.rallyRestore ?? 0) > 0 && !abilityCharacters.has(used.characterId), 'invalid or duplicated battle ability use');
      abilityCharacters.add(used.characterId);
    }
    if (pending && battle.rulesVersion >= 7) assert(data.characters.filter(character => !character.dead && character.location?.kind === 'army' && participantIds.has(character.location.armyId)).every(character => snapshots.has(character.id)), 'pending battle omitted an attached character');
    const initial = new Map(battle.initialStrengths.map(item => [item.armyId, item.strength]));
    const entering = new Map(battle.formationStrengths.map(item => [item.formationId, item.strength]));
    assert(initial.size === participantIds.size && battle.initialStrengths.length === participantIds.size && [...initial.keys()].every(id => participantIds.has(id)), 'invalid initial battle strengths');
    assert(entering.size === formations.length && battle.formationStrengths.length === formations.length && [...entering.keys()].every(id => formationIds.has(id)), 'invalid entering formation strengths');
    const aggregate = new Map<string, number>();
    const liveFormations = new Map<string, { army: Army; item: Army['formations'][number] }>();
    for (const armyId of participantIds) {
      const army = armyById.get(armyId);
      if (army) for (const item of army.formations) liveFormations.set(item.id, { army, item });
    }
    for (const formation of formations) {
      const binding = bindings.get(formation.id);
      assert(binding, 'missing formation binding');
      const militia = formation.id === battle.militiaId;
      const defending = battle.combat.defender.some(item => item.id === formation.id);
      const strategicId = binding.armyId ?? binding.battleFormationId;
      assert(defending ? defenderIds.includes(strategicId) : binding.armyId === battle.attackerId, 'formation assigned to the wrong strategic side');
      if (militia) assert(binding.armyId === null && binding.formationId === battle.militiaId, 'invalid militia binding');
      else {
        assert(binding.armyId && /^army\.[1-9][0-9]*$/.test(binding.armyId) && Number(binding.armyId.slice(5)) < data.nextId, 'invalid historical army ID');
        assert(/^formation\.[1-9][0-9]*$/.test(binding.formationId) && Number(binding.formationId.slice(10)) < data.nextId, 'invalid historical formation ID');
        assert(battle.rulesVersion === 5 ? binding.battleFormationId === binding.armyId && binding.formationId === `formation.${binding.armyId.slice(5)}` : binding.battleFormationId === binding.formationId, 'battle identity disagrees with its rules version');
      }
      const unit = unitById.get(formation.unitId);
      assert(unit && (unit.movementDomain === 'naval' ? 'naval' : 'land') === battle.domain, 'battle formation differs from its combat domain');
      const effects = doctrineEffects(defending ? battle.defenderDoctrineId : battle.attackerDoctrineId);
      const leadership = leaders.get(binding.armyId ?? '') ?? { attack: 0, armor: 0 };
      const snapshot = battle.developmentSnapshots?.find(item => item.formationId === binding.formationId);
      const training = battleDevelopmentEffects(snapshot, unit.id, progression[defending ? battle.defenderFactionId : battle.attackerFactionId]);
      if (battle.rulesVersion >= 10) {
        assert(snapshot && battle.developmentSnapshots!.filter(item => item.formationId === binding.formationId).length === 1, 'missing or duplicate formation development snapshot');
        if (militia || unit.canFound) assert(!snapshot.trainingIds.length && !snapshot.traditionIds.length, 'nonmilitary participant cannot have company development');
        if (pending && !militia && !unit.canFound) assert(snapshot.trainingIds.join('|') === (data.development.formations[binding.formationId]?.nodeIds ?? []).join('|') && snapshot.traditionIds.join('|') === (data.development.factions[defending ? battle.defenderFactionId : battle.attackerFactionId]?.nodeIds ?? []).join('|'), 'pending battle development differs from participants');
      }
      assert(unit && (militia ? formation.unitId === 'unit.guard' && formation.maxStrength >= 20 && formation.maxStrength <= 60 && formation.maxStrength % 10 === 0 : formation.maxStrength === unit.strength)
        && formation.attack === unit.attack + effects.attack + leadership.attack + training.attack && formation.armor === unit.armor + effects.armor + leadership.armor + training.armor + (defending ? battle.fortification : 0) && formation.initiative === unit.initiative + training.initiative && formation.range === unit.range + training.range && formation.morale <= Math.min(100, unit.morale + training.morale), 'battle formation differs from unit content');
      const enteringStrength = entering.get(binding.formationId);
      assert(enteringStrength !== undefined && enteringStrength <= unit.strength && enteringStrength >= formation.strength, 'invalid entering battle strength');
      if (formation.members) assert(formation.members.every(slot => slot < enteringStrength), 'surviving soldier identity exceeds entering company size');
      aggregate.set(strategicId, (aggregate.get(strategicId) ?? 0) + enteringStrength);
      if (pending) {
        if (militia) {
          assert(siege && besieged && formation.maxStrength === Math.min(60, 10 + besieged.population * 10) && enteringStrength === siege.militiaStrength, 'pending militia differs from the besieged settlement');
        } else {
          const live = liveFormations.get(binding.formationId);
          assert(live && live.army.id === binding.armyId && live.item.unitId === formation.unitId && live.item.strength === enteringStrength && live.army.cell === (defending ? battle.defenderCell : battle.attackerCell) && live.army.factionId === (defending ? battle.defenderFactionId : battle.attackerFactionId) && live.army.movement === 0, 'pending battle disagrees with its strategic participants');
        }
      }
    }
    assert([...initial].every(([id, strength]) => aggregate.get(id) === strength), 'army and formation entering strengths disagree');
    if (battle.rulesVersion === 5) assert(formations.length === participantIds.size && battle.combat.attacker.length === 1, 'legacy battle must contain singleton armies');
    if (pending) {
      assert(battle.aftermath.length === 0 && battle.formationAftermath.length === 0 && battle.characterAftermath.length === 0 && battle.transportAftermath.length === 0, 'pending battle cannot have strategic aftermath');
      const pair = [battle.attackerFactionId, battle.defenderFactionId].sort().join(':');
      assert(warKeys.has(pair), 'pending battle requires a declared war');
      const stack = data.armies.filter(army => !transported.has(army.id) && army.cell === battle.defenderCell);
      const expected = (originalVersion >= 17 ? selectDefendingArmies(stack, battle.settlementId ? undefined : battle.defenderId) : stack).map(army => army.id).sort();
      assert(battle.militiaId ? stack.length === 0 : stack.every(army => army.factionId === battle.defenderFactionId) && expected.length === defenderIds.length && expected.every((id, i) => id === defenderIds[i]), 'battle omitted a defending army');
      assert([...liveFormations.keys()].every(id => formationIds.has(id)), 'battle omitted a participant formation');
    } else {
      const aftermath = new Map(battle.aftermath.map(item => [item.armyId, item]));
      const endings = new Map(battle.formationAftermath.map(item => [item.formationId, item.strength]));
      assert(aftermath.size === participantIds.size && battle.aftermath.length === participantIds.size && [...aftermath.keys()].every(id => participantIds.has(id)), 'report aftermath must cover every army');
      assert(endings.size === formations.length && battle.formationAftermath.length === formations.length && [...endings.keys()].every(id => formationIds.has(id)), 'report aftermath must cover every formation');
      const surviving = new Map<string, number>();
      for (const formation of formations) {
        const binding = bindings.get(formation.id)!;
        const id = binding.armyId ?? binding.battleFormationId;
        const strength = endings.get(binding.formationId);
        const ending = aftermath.get(id);
        assert(strength !== undefined && strength <= formation.strength && ending, 'aftermath creates combat strength');
        assert(ending.outcome === 'destroyed' ? strength === 0 : strength === formation.strength, 'formation outcome differs from its army');
        surviving.set(id, (surviving.get(id) ?? 0) + strength);
      }
      for (const ending of battle.aftermath) {
        assert(ending.strength === surviving.get(ending.armyId), 'army aftermath differs from its surviving formations');
        if (ending.outcome === 'destroyed') assert(ending.strength === 0 && ending.cell === null, 'destroyed army cannot have survivors or a position');
        else {
          assert(ending.strength > 0 && ending.cell !== null && battleCell(ending.cell), 'invalid surviving army aftermath');
          const attacking = ending.armyId === battle.attackerId;
          const origin = attacking ? battle.attackerCell : battle.defenderCell;
          if (ending.outcome === 'held') assert(ending.cell === origin, 'holding army changed its position');
          if (ending.outcome === 'advanced') assert(attacking && battle.combat.result?.winner === 'attacker' && ending.cell === battle.defenderCell, 'invalid advance after battle');
          if (ending.outcome === 'retreated') assert(neighbors(origin, data.world.width, data.world.height).includes(ending.cell), 'retreat must reach an adjacent cell');
        }
      }
      const characterEndings = new Map(battle.characterAftermath.map(item => [item.characterId, item]));
      assert(characterEndings.size === snapshots.size && battle.characterAftermath.length === snapshots.size && [...characterEndings.keys()].every(id => snapshots.has(id)), 'character aftermath must cover every snapshot');
      for (const snapshot of battle.characterSnapshots) {
        const ending = characterEndings.get(snapshot.characterId)!;
        const armyEnding = aftermath.get(snapshot.armyId)!;
        const dead = armyEnding.outcome === 'destroyed';
        const wounds = dead ? 0 : armyEnding.outcome === 'retreated' ? Math.max(2, snapshot.woundedTurns) : snapshot.woundedTurns;
        const won = battle.combat.result?.winner === (snapshot.factionId === battle.attackerFactionId ? 'attacker' : 'defender');
        const experience = dead ? snapshot.experience : Math.min(1_000_000, snapshot.experience + (won ? 3 : 1));
        assert(ending.name === snapshot.name && ending.experience === experience && ending.woundedTurns === wounds && ending.outcome === (dead ? 'dead' : wounds ? 'wounded' : 'survived'), 'character aftermath differs from its army outcome');
      }
    }
    const cargoIds = new Set<string>(), cargoFormations = new Set<string>();
    for (const [i, snapshot] of battle.transportSnapshots.entries()) {
      assert(battle.domain === 'naval' && !cargoIds.has(snapshot.armyId) && !participantIds.has(snapshot.armyId) && /^army\.[1-9][0-9]*$/.test(snapshot.armyId) && Number(snapshot.armyId.slice(5)) < data.nextId
        && (i === 0 || snapshot.armyId > battle.transportSnapshots[i - 1]!.armyId), 'invalid or unordered cargo snapshot identity');
      assert(participantIds.has(snapshot.fleetId) && snapshot.factionId === (snapshot.fleetId === battle.attackerId ? battle.attackerFactionId : battle.defenderFactionId), 'invalid cargo snapshot carrier or owner');
      cargoIds.add(snapshot.armyId);
      for (const [j, formationId] of snapshot.formationIds.entries()) {
        assert(/^formation\.[1-9][0-9]*$/.test(formationId) && Number(formationId.slice(10)) < data.nextId && !cargoFormations.has(formationId) && !formationIds.has(formationId)
          && (j === 0 || formationId > snapshot.formationIds[j - 1]!), 'invalid or unordered cargo snapshot formation');
        cargoFormations.add(formationId);
      }
      if (pending) {
        const army = armyById.get(snapshot.armyId);
        assert(army && data.transports.some(binding => binding.armyId === army.id && binding.fleetId === snapshot.fleetId) && army.name === snapshot.name
          && army.formations.map(item => item.id).join('|') === snapshot.formationIds.join('|'), 'pending cargo snapshot disagrees with its carried army');
      }
    }
    if (pending) assert(data.transports.filter(binding => participantIds.has(binding.fleetId)).every(binding => cargoIds.has(binding.armyId)), 'battle omitted carried army evidence');
    const expectedCargoAftermath: CampaignBattle['transportAftermath'] = [];
    for (const fleetId of [...participantIds].sort()) {
      const passengers = battle.transportSnapshots.filter(item => item.fleetId === fleetId);
      const hulls = formations.filter(item => bindings.get(item.id)?.armyId === fleetId);
      const capacity = (surviving: boolean) => hulls.reduce((sum, hull) => sum + ((!surviving || battle.formationAftermath.some(ending => ending.formationId === bindings.get(hull.id)!.formationId && ending.strength > 0)) ? unitById.get(hull.unitId)?.naval?.transportCapacity ?? 0 : 0), 0);
      const carried = passengers.reduce((sum, item) => sum + item.formationIds.length, 0);
      assert(carried <= capacity(false), 'battle cargo exceeds entering hull capacity');
      let excess = Math.max(0, carried - capacity(true));
      if (!pending) for (const snapshot of [...passengers].reverse()) {
        const lostFormationIds = [...snapshot.formationIds].reverse().slice(0, excess); excess -= lostFormationIds.length;
        if (lostFormationIds.length) expectedCargoAftermath.push({ armyId: snapshot.armyId, name: snapshot.name, lostFormationIds, outcome: lostFormationIds.length === snapshot.formationIds.length ? 'lost' : 'damaged' });
      }
    }
    assert(JSON.stringify(battle.transportAftermath) === JSON.stringify(expectedCargoAftermath), 'cargo aftermath differs from actual surviving transport capacity');
  };
  if (data.battle) validateBattle(data.battle, true);
  for (const report of data.battleReports) validateBattle(report, false);
  const state: GameState = {
    resources: data.resources, development: data.development,
    arcaneResearch: Object.fromEntries(data.arcaneResearch.map(item => [item.factionId, item.discoveries])),
    arcaneSurveys: Object.fromEntries(data.factions.map(faction => [faction.id, [...(data.arcaneSurveys.find(item => item.factionId === faction.id)?.cells ?? [])]])),
    arcaneSearches: Object.fromEntries(data.factions.map(faction => [faction.id, [...(data.arcaneSearches.find(item => item.factionId === faction.id)?.cells ?? [])]])),
    wards: data.wards.map(ward => ({ ...ward })),
    hearthEvents: { pending: data.hearthEvents.pending.map(item => ({ ...item })), recent: data.hearthEvents.recent.map(item => ({ ...item })) },
    alliances: { pacts: data.alliances.pacts.map(pact => ({ ...pact, parties: [...pact.parties] as [string, string] })), offers: data.alliances.offers.map(offer => ({ ...offer })), calls: data.alliances.calls.map(call => ({ ...call })) },
    crises: { active: data.crises.active ? { ...data.crises.active, sheltered: [...data.crises.active.sheltered] } : null, past: data.crises.past.map(item => ({ ...item })) },
    demands: data.demands.map(item => ({ ...item })),
    relics: data.relics.map(item => ({ ...item })),
    offices: data.offices.map(item => ({ ...item })),
    hires: data.hires.map(item => ({ ...item })),
    taxes: data.taxes.map(item => ({ ...item })),
    unrest: data.unrest.map(item => ({ ...item })),
    mapShares: data.mapShares.map(item => ({ parties: [item.parties[0], item.parties[1]] as [string, string], turn: item.turn })),
    trade: { offers: data.trade.offers.map(item => ({ ...item })), agreements: data.trade.agreements.map(item => ({ ...item, parties: [item.parties[0], item.parties[1]] as [string, string] })) },
    roads: data.roads,
    rosterVersion: data.rosterVersion,
    land: data.land,
    turn: data.turn, nextId: data.nextId, turnOwnerId: data.turnOwnerId, pace: data.pace,
    world: { ...data.world, terrain: Uint8Array.from(data.world.terrain), fertility: Uint8Array.from(data.world.fertility), biome: Uint8Array.from(data.world.biome), waterDepth: Uint8Array.from(data.world.waterDepth), hydrology: Uint8Array.from(data.world.hydrology) },
    factions: data.factions, armies: Object.fromEntries(data.armies.map(army => [army.id, army])),
    settlements: Object.fromEntries(data.settlements.map(settlement => [settlement.id, settlement])),
    explored, events: data.events, wars: data.wars, battle: data.battle, battleReports: data.battleReports,
    sieges: Object.fromEntries(data.sieges.map(siege => [siege.settlementId, siege])), pendingCapture: data.pendingCapture,
    ruins: Object.fromEntries(data.ruins.map(ruin => [ruin.id, ruin])), diplomacy: data.diplomacy,
    progression, projects: data.projects, victory: data.victory,
    routes: Object.fromEntries(data.routes.map(route => [route.armyId, route])),
    characters: Object.fromEntries(data.characters.map(character => [character.id, character])),
    transports: Object.fromEntries(data.transports.map(item => [item.armyId, item.fleetId])),
    selectionGroups: data.selectionGroups, nextSelectionGroupId: data.nextSelectionGroupId,
    theaters: data.theaters, nextTheaterId: data.nextTheaterId,
    supplyAccess: data.supplyAccess, patrols: data.patrols, workerPolicies: data.workerPolicies, landPolicies: data.landPolicies,
    charters: data.charters, postings: data.postings, musters: data.musters, depots: data.depots,
  };
  assert(Object.keys(state.sieges).length === data.sieges.length && Object.keys(state.ruins).length === data.ruins.length, 'duplicate siege or ruin records');
  validateSieges(state);
  validateDiplomacy(state);
  validateProgression(state);
  assert(Object.keys(state.characters).length === data.characters.length && data.characters.every((character, i) => i === 0 || character.id > (data.characters[i - 1]?.id ?? '')), 'duplicate or unordered character records');
  validateCharacters(state);
  assert(data.arcaneResearch.length === state.factions.length && data.arcaneResearch.every((item, i) => i === 0 || item.factionId > data.arcaneResearch[i - 1]!.factionId), 'duplicate or unordered arcane research');
  validateArcaneResearch(state);
  validateArcaneSurveys(state);
  validateArcaneSearches(state);
  validateWards(state);
  validateHearthEvents(state);
  validateAlliances(state);
  validateCrises(state);
  validateDemands(state);
  validateRelics(state);
  validateOffices(state);
  validateHires(state);
  validateTaxes(state);
  validateUnrest(state);
  validateSalvage(state);
  validateMapShares(state);
  validateTrade(state);
  validateDeployments(state);
  validateSelectionGroups(state);
  validateTheaters(state);
  validatePatrols(state);
  validateWorkerPolicies(state);
  validateLandPolicies(state);
  validateSupplyAccess(state);
  validateCharters(state);
  validatePostings(state);
  validateDepots(state);
  if (state.battle) validateBattleAbilities(state, state.battle, true);
  for (const report of state.battleReports) validateBattleAbilities(state, report, false);
  rebuildCharacterIndexes(state);
  assert(Object.keys(state.transports).length === data.transports.length && data.transports.every((item, index) => index === 0 || item.armyId > (data.transports[index - 1]?.armyId ?? '')), 'duplicate or unordered transport bindings');
  validateTransports(state);
  for (const army of Object.values(state.armies)) {
    assert(army.movement <= effectiveArmyMovement(state, army), 'army movement exceeds effective command capacity');
    if (!state.transports[army.id]) assert(!armyTerrainBlocker(state, army, army.cell), 'army cannot occupy this movement domain or ocean depth');
  }
  assert(Object.keys(state.routes).length === data.routes.length && data.routes.every((route, i) => i === 0 || route.armyId > (data.routes[i - 1]?.armyId ?? '')), 'duplicate or unordered travel records');
  validateMovement(state);
  // Validate local visibility and settlement spacing before rebuilding caches.
  // Loading must never "repair" fog data and silently change its canonical hash.
  const requiredSight = new Map(state.factions.map(faction => [faction.id, new Set<number>()]));
  for (const army of data.armies) {
    if (transported.has(army.id)) continue;
    const sight = armySight(army);
    const seen = cellsWithin(state, army.cell, sight);
    assert(seen.every(value => explored[army.factionId]?.has(value)), 'army vision missing from exploration');
    for (const cell of seen) requiredSight.get(army.factionId)!.add(cell);
  }
  const checkedSettlements = new Set<number>();
  for (const settlement of data.settlements) {
    const seen = cellsWithin(state, settlement.cell, 3);
    assert(seen.every(value => explored[settlement.factionId]?.has(value)), 'settlement vision missing from exploration');
    for (const cell of seen) requiredSight.get(settlement.factionId)!.add(cell);
    assert(!cellsWithin(state, settlement.cell, 2).some(value => checkedSettlements.has(value)), 'settlements are too close together');
    checkedSettlements.add(settlement.cell);
  }
  if (originalVersion < 9) withRules(state, originalVersion as RulesVersion, () => initializeLegacyLand(state));
  if (claimSightEnabled(state)) for (const settlement of data.settlements) {
    for (const claimed of state.land.settlements[settlement.id]?.claimed ?? []) {
      for (const cell of cellsWithin(state, claimed, 1)) {
        assert(explored[settlement.factionId]?.has(cell), 'claimed land vision missing from exploration');
        requiredSight.get(settlement.factionId)!.add(cell);
      }
    }
  }
  validateResources(state);
  validateDevelopment(state);
  withRules(state, originalVersion < 16 ? 15 : 16, () => validateLand(state));
  validateRoads(state, requiredSight);
  for (const faction of state.factions) validateLandKnowledge(state, faction.id, requiredSight.get(faction.id)!);
  withRules(state, originalVersion < 16 ? 15 : 16, () => rebuildIndexes(state));
  for (const report of state.battleReports) sealBattleReport(report);
  return state;
}

export function replayGame(initialSave: string, commands: GameCommand[]): GameState {
  const state = deserializeGame(initialSave);
  commands.forEach((command, index) => {
    const result = applyCommand(state, command);
    if (!result.ok) throw new Error(`Replay command ${index + 1} rejected: ${result.error}`);
  });
  return state;
}
