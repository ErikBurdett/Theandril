import type { LandPolicy, LandPolicyCommand, ObservedLandPolicy } from './land-policy-state';
import type { WorkerPolicy, WorkerPolicyCommand, ObservedWorkerPolicy } from './worker-policy-state';
import type { Patrol, ObservedPatrol, PatrolCommand } from './patrol-state';
import type { DefenseTheater, ObservedDefenseTheater, TheaterCommand } from './theaters';
import type { SupplyAccessState, SupplyAccessObservation, SupplyAccessCommand } from './supply-access-state';
import type { SelectionGroup, SelectionGroupKind } from './selection-groups';
import type { ResourceState, ResourceObservation, ResourceCommand } from './resources';
import type { DevelopmentState, DevelopmentObservation, DevelopmentCommand } from './development';
import type { GrowthObservation } from './growth-economy';
import type { GeneratorVersion, MapSize, MapLayout, World } from '@theandril/mapgen';
import type { RoadState, RoadObservation } from './roads';
import type { CampaignPace, RosterVersion } from '@theandril/content';
import type { BattleOrder, BattleState } from './combat';
import type { DiplomacyObservation, DiplomacyState, PeaceTerms } from './diplomacy';
import type { ClientTerms } from './clients';
import type { Charter, CharterFocus, ObservedCharter } from './charters';
import type { Muster, ObservedPosting, Posting, PostingMode } from './postings';
import type { ArmySupply } from './supply';
import type { Depot } from './depots';
import type { ArcaneSearchState, ArcaneSurveyState, ObservedArcaneSite } from './arcane-sites';
import type { ObservedWard, RiteOption, Ward } from './rites';
import type { HearthEventState, ObservedHearthEvent } from './hearth-events';
import type { ObservedEpoch } from './epochs';
import type { AllianceState, ObservedAlliances } from './alliances';
import type { ObservedLandmark } from './landmarks';
import type { CrisisState, ObservedCrisis } from './crises';
import type { ObservedDemands, TributeDemand } from './demands';
import type { ObservedRelic, RelicRecord } from './relics';
import type { ObservedOffice, OfficeRecord } from './offices';
import type { HireRecord, ObservedHires } from './hires';
import type { ObservedTaxes, TaxRecord } from './taxes';
import type { ObservedUnrest, UnrestRecord } from './unrest';
import type { ObservedLegitimacy } from './legitimacy';
import type { MapShare, ObservedMapShare } from './map-sharing';
import type { ObservedTrade, TradeState } from './trade';
import type { FactionProgression, ProgressionObservation, Victory, VictoryProject } from './progression';
import type { MovementRoute } from './movement';
import type { Character, CharacterBattleSnapshot, CharacterAftermath, CharacterView, CharacterSummary, CharacterRecruitmentOption, CommanderAbilityOption } from './characters';
import type { WarDeclarationForecast } from './warfare';
import type { NavalArmyView, ProductionOption, TransportAftermath } from './naval';
import type { LandState, LandObservation, LandCommand, FirstHearthSite } from './territory';
import type { ArcaneResearchState, ArcaneResearchObservation } from './magic';
import type { BattleAbilityState, BattleAbilityOption } from './battle-abilities';
import type { BattleSceneSnapshot } from './combat/presentation';

export interface ArmyFormation {
  id: string;
  unitId: string;
  strength: number;
  morale: number;
  fatigue: number;
}

export interface Army {
  id: string;
  factionId: string;
  /** Rules 75: how the army draws up for battle; absent for the line. */
  deployment?: 'shieldwall' | 'pikes' | 'skirmish' | 'wings';
  name: string;
  cell: number;
  movement: number;
  formations: ArmyFormation[];
  /** Rules 31: turns of stores aboard a fleet. Absent on a new/legacy hull means full. */
  provisions?: number;
}

/** Observed whole-army frontage, not an estimate of who will win. */
export interface BattleDefense {
  engagedFormations: number;
  engagedStrength: number;
  reserveFormations: number;
  reserveStrength: number;
}

/** Detached, derived roster summary; none of these aggregate values are canonical. */
export interface ArmyView extends Army, NavalArmyView {
  firstHearthSite?: FirstHearthSite;
  battleDefense?: BattleDefense;
  /** Rules 75: the doctrine the army draws up by and the unit names of its front rank. */
  doctrine: 'line' | 'shieldwall' | 'pikes' | 'skirmish' | 'wings';
  frontRank: string[];
  formationCapacity: number;
  overCommand: boolean;
  commandBlocker: string | null;
  capacityReason: string;
  splitFormationLimit: number;
  mergeOptions: { armyId: string; label: string; resultCapacity: number; canMerge: boolean; blocker: string | null; transferLimit: number; transferBlocker: string | null }[];
  mergeOptionsTruncated: boolean;
  commander: CharacterSummary | null;
  agents: CharacterSummary[];
  movementBlocker: string | null;
  reorganizationBlocker: string | null;
  unitId: string;
  displayUnitId: string;
  strength: number;
  maxStrength: number;
  morale: number;
  fatigue: number;
  maxMovement: number;
  sight: number;
  upkeep: number;
  canFound: boolean;
  canAttack: boolean;
}

export interface Settlement {
  id: string;
  factionId: string;
  name: string;
  cell: number;
  population: number;
  food: number;
  buildings: string[];
  queue: { itemId: string; progress: number }[];
  founderFactionId: string;
  devastation: number;
  occupationTurns: number;
}

export interface Siege {
  settlementId: string;
  armyId: string;
  factionId: string;
  startedTurn: number;
  defenses: number;
  supplies: number;
  militiaStrength: number;
  militiaMorale: number;
  militiaFatigue: number;
}

export interface SiegeObservation extends Siege {
  /** Rules 40: the hearth's walls are warded; siege works and sabotage cannot wear them down. */
  warded?: true;
  /** Rules 42: the hearth is kindled; every besieging company loses strength each turn. */
  kindled?: true;
  battleDefense?: BattleDefense;
  canAssault: boolean;
  assaultBlocker: string | null;
  defenderStrength: number;
}

export type CaptureOutcome = 'occupy' | 'sack' | 'raze' | 'liberate' | 'subject';
export interface CaptureOption {
  outcome: CaptureOutcome;
  label: string;
  description: string;
  coinGain: number;
  populationLoss: number;
  buildingsLost: number;
  devastation: number;
  occupationTurns: number;
  recipientFactionId: string | null;
}
export interface CaptureDecision {
  /** Missing on preserved older decisions, whose quoted consequences stay frozen.
   * Rules 39 decisions may quote the subject outcome. */
  rulesVersion?: 16 | 39;
  settlementId: string;
  armyId: string;
  factionId: string;
  previousOwnerId: string;
  options: CaptureOption[];
}
export interface Ruin {
  id: string;
  name: string;
  cell: number;
  founderFactionId: string;
  razedByFactionId: string;
  turn: number;
  /** Rules 81: the realm that took the ruins' one salvage. */
  salvagedByFactionId?: string;
}

export interface FactionState {
  id: string;
  definitionId: string;
  name: string;
  color: number;
  treasury: number;
  knowledge: number;
}

export interface DomainEvent {
  turn: number;
  type: string;
  message: string;
  factionId: string;
  cell?: number;
}

export interface CampaignBattle {
  rulesVersion: 5 | 6 | 7 | 8 | 9 | 10;
  developmentSnapshots?: import('./combat/development-snapshot').BattleDevelopmentSnapshot[];
  abilityState?: BattleAbilityState;
  domain: 'land' | 'naval';
  transportAftermath: TransportAftermath[];
  transportSnapshots: import('./naval').TransportSnapshot[];
  characterSnapshots: CharacterBattleSnapshot[];
  characterAftermath: CharacterAftermath[];
  usedAbilities: { characterId: string; abilityId: string }[];
  formationBindings: { battleFormationId: string; formationId: string; armyId: string | null }[];
  formationStrengths: { formationId: string; strength: number }[];
  formationAftermath: { formationId: string; strength: number }[];
  id: string;
  turn: number;
  attackerId: string;
  defenderId: string;
  defenderIds: string[];
  attackerFactionId: string;
  defenderFactionId: string;
  attackerCell: number;
  defenderCell: number;
  settlementId: string | null;
  militiaId: string | null;
  fortification: number;
  attackerDoctrineId: string | null;
  defenderDoctrineId: string | null;
  initialStrengths: { armyId: string; strength: number }[];
  aftermath: { armyId: string; strength: number; cell: number | null; outcome: 'held' | 'advanced' | 'retreated' | 'destroyed' }[];
  combat: BattleState;
}

/** Completed battles use the same metadata; save validation requires combat.result. */
export type BattleReport = CampaignBattle;

export type GameCommand =
  | LandPolicyCommand
  | WorkerPolicyCommand
  | PatrolCommand
  | SupplyAccessCommand
  | TheaterCommand
  | { type: 'setSelectionGroup'; factionId: string; groupId?: string; kind: SelectionGroupKind; name: string; memberIds: string[] }
  | { type: 'deleteSelectionGroup'; factionId: string; groupId: string }
  | ResourceCommand
  | DevelopmentCommand
  | { type: 'researchArcane'; factionId: string; discoveryId: string }
  | { type: 'setBattleAbilityAuto'; factionId: string; battleId: string; sourceId: string; abilityId: string; automatic: boolean }
  | { type: 'useBattleAbility'; factionId: string; battleId: string; sourceId: string; abilityId: string; targetId?: string }
  | { type: 'accelerateRoad'; factionId: string; settlementId: string }
  | { type: 'shelterFromCrisis'; factionId: string; crisisId: string }
  | { type: 'demandTribute'; factionId: string; cityStateId: string; armyId: string }
  | { type: 'bestowRelic'; factionId: string; relicId: string; bearerId: string | null }
  | { type: 'holdOffice'; factionId: string; officeId: string; holderId: string }
  | { type: 'resignOffice'; factionId: string; officeId: string }
  | { type: 'hireCompany'; factionId: string; cityStateId: string; armyId: string }
  | { type: 'setTaxRate'; factionId: string; rate: 'lean' | 'steady' | 'heavy' }
  | { type: 'shareMaps'; factionId: string; allyId: string }
  | { type: 'setDeployment'; factionId: string; armyId: string; deployment: 'line' | 'shieldwall' | 'pikes' | 'skirmish' | 'wings' }
  | LandCommand
  | { type: 'embarkArmy'; factionId: string; armyId: string; fleetId: string }
  | { type: 'disembarkArmy'; factionId: string; armyId: string; target: number }
  | { type: 'recruitCharacter'; factionId: string; settlementId: string; definitionId: string }
  | { type: 'assignCharacter'; factionId: string; characterId: string; armyId: string }
  | { type: 'unassignCharacter'; factionId: string; characterId: string; settlementId: string }
  | { type: 'promoteCharacter'; factionId: string; characterId: string; skillId: string }
  | { type: 'startCharacterMission'; factionId: string; characterId: string; missionId: string; targetCell?: number; settlementId?: string }
  | { type: 'cancelCharacterMission'; factionId: string; characterId: string }
  | { type: 'useCommanderAbility'; factionId: string; characterId: string; abilityId: string }
  | { type: 'mergeArmies'; factionId: string; sourceArmyId: string; targetArmyId: string }
  | { type: 'transferFormations'; factionId: string; sourceArmyId: string; targetArmyId: string; formationIds: string[] }
  | { type: 'splitArmy'; factionId: string; armyId: string; formationIds: string[]; name?: string }
  | { type: 'found'; factionId: string; armyId: string; name: string }
  | { type: 'move'; factionId: string; armyId: string; target: number }
  | { type: 'moveTo'; factionId: string; armyId: string; target: number }
  | { type: 'queueMovement'; factionId: string; armyId: string; target: number; append?: boolean }
  | { type: 'cancelMovement'; factionId: string; armyId: string }
  | { type: 'resumeMovement'; factionId: string; armyId: string }
  | { type: 'queue'; factionId: string; settlementId: string; itemId: string }
  | { type: 'setCharter'; factionId: string; settlementId: string; focus: CharterFocus | 'none'; ceiling: number }
  | { type: 'setPosting'; factionId: string; armyId: string; cell: number; mode: PostingMode | 'none' }
  | { type: 'setMuster'; factionId: string; settlementId: string; cell: number | null }
  | { type: 'buildDepot'; factionId: string; armyId: string }
  | { type: 'abandonDepot'; factionId: string; cell: number }
  | { type: 'declareWar'; factionId: string; targetFactionId: string }
  | { type: 'attack'; factionId: string; armyId: string; targetArmyId: string }
  | { type: 'battleOrder'; factionId: string; order: BattleOrder }
  | { type: 'autoResolveBattle'; factionId: string }
  | { type: 'besiege'; factionId: string; armyId: string; settlementId: string }
  | { type: 'liftSiege'; factionId: string; settlementId: string }
  | { type: 'assault'; factionId: string; settlementId: string }
  | { type: 'resolveCapture'; factionId: string; settlementId: string; outcome: CaptureOutcome }
  | { type: 'proposePeace'; factionId: string; targetFactionId: string; terms: PeaceTerms }
  | { type: 'proposeClient'; factionId: string; targetFactionId: string; terms: ClientTerms }
  | { type: 'respondClient'; factionId: string; offerId: string; accept: boolean }
  | { type: 'releaseClient'; factionId: string; clientId: string }
  | { type: 'renounceClient'; factionId: string }
  | { type: 'searchArcane'; factionId: string; armyId: string }
  | { type: 'respondPeace'; factionId: string; offerId: string; accept: boolean }
  | { type: 'research'; factionId: string; technologyId: string }
  | { type: 'adoptInstitution'; factionId: string; institutionId: string }
  | { type: 'adoptDoctrine'; factionId: string; doctrineId: string }
  | { type: 'startVictoryProject'; factionId: string; settlementId: string }
  | { type: 'startAttunement'; factionId: string; settlementId: string; characterId: string }
  | { type: 'cedeSettlement'; factionId: string; settlementId: string; recipientFactionId: string }
  | { type: 'performRite'; factionId: string; characterId: string; riteId: string }
  | { type: 'resolveHearthEvent'; factionId: string; eventId: string; choiceId: string }
  | { type: 'proposeAlliance'; factionId: string; targetFactionId: string; termTurns: number }
  /** Rules 83: trade agreements between realms. */
  | { type: 'proposeTrade'; factionId: string; targetFactionId: string }
  | { type: 'respondTrade'; factionId: string; offerId: string; accept: boolean }
  | { type: 'endTrade'; factionId: string; partnerId: string }
  | { type: 'respondAlliance'; factionId: string; offerId: string; accept: boolean }
  | { type: 'renounceAlliance'; factionId: string; allyId: string }
  | { type: 'endTurn'; factionId: string };

/** Canonical state stays in the simulation owner. Clients receive Observation. */
export interface GameState {
  patrols: Patrol[];
  workerPolicies: WorkerPolicy[];
  landPolicies: LandPolicy[];
  supplyAccess: SupplyAccessState;
  theaters: DefenseTheater[];
  nextTheaterId: number;
  selectionGroups: SelectionGroup[];
  nextSelectionGroupId: number;
  resources: ResourceState;
  development: DevelopmentState;
  arcaneResearch: ArcaneResearchState;
  /** Rules 23: the seams each realm has paid to survey. The seams themselves are geography. */
  arcaneSurveys: ArcaneSurveyState;
  /** Rules 39: every hex each realm has surveyed, found or not, oldest first. */
  arcaneSearches: ArcaneSearchState;
  /** Rules 40: standing strategic wards, one per hearth, ordered by hearth. */
  wards: Ward[];
  /** Rules 46: pending hearth events, one per realm, and when each realm last drew for one. */
  hearthEvents: HearthEventState;
  /** Rules 50: defensive pacts between realms and the offers of them. */
  alliances: AllianceState;
  /** Rules 53: the standing crisis of the age and the crises past. */
  crises: CrisisState;
  /** Rules 61: the tribute demands realms have made of city-states, in order. */
  demands: TributeDemand[];
  /** Rules 63: the relics brought up from the old places, by landmark, with their bearers. */
  relics: RelicRecord[];
  /** Rules 65: the offices of every realm and who holds them, by office and realm. */
  offices: OfficeRecord[];
  /** Rules 68: the companies realms have hired from city-states, in order. */
  hires: HireRecord[];
  /** Rules 70: the realms whose taxes depart from steady, by realm. */
  taxes: TaxRecord[];
  /** Rules 71: the hearths with unrest and its level, by hearth. */
  unrest: UnrestRecord[];
  /** Rules 83: the trade agreements between realms and the offers of them. */
  trade: TradeState;
  /** Rules 72: the pairs of allies that shared maps and when, by pair. */
  mapShares: MapShare[];
  roads: RoadState;
  /** Rules 25: standing production charters, one per hearth, ordered by settlement. */
  charters: Charter[];
  /** Rules 26: standing army postings and the hearths that muster into them. */
  postings: Posting[];
  musters: Muster[];
  /** Rules 28: built supply posts, ordered by hex. */
  depots: Depot[];
  rosterVersion: RosterVersion;
  land: LandState;
  /** Land army ID -> carrying fleet ID; sparse, no nested transports. */
  transports: Record<string, string>;
  characters: Record<string, Character>;
  pace: CampaignPace;
  turn: number;
  nextId: number;
  turnOwnerId: string;
  world: World;
  factions: FactionState[];
  armies: Record<string, Army>;
  routes: Record<string, MovementRoute>;
  settlements: Record<string, Settlement>;
  explored: Record<string, Set<number>>;
  events: DomainEvent[];
  wars: [string, string][];
  battle: CampaignBattle | null;
  battleReports: BattleReport[];
  sieges: Record<string, Siege>;
  pendingCapture: CaptureDecision | null;
  ruins: Record<string, Ruin>;
  diplomacy: DiplomacyState;
  progression: Record<string, FactionProgression>;
  projects: VictoryProject[];
  victory: Victory | null;
}

export type ObservedFactionIdentity = Pick<FactionState, 'id' | 'definitionId' | 'name' | 'color'>;

export interface Observation {
  /** Rules 35: observation-based siege establishment quotes are available. */
  siegeEstablishment?: true;
  /** Generic command refusal only; never exposes private battle/capture facts. */
  strategicCommandBlocker?: string | null;
  patrols?: ObservedPatrol[];
  /** Rules 36: optional standing worker allocation, owned policies only. */
  workerPolicies?: ObservedWorkerPolicy[];
  /** Rules 37: owned paid land-work commissions; summaries never scan tiles. */
  landPolicies?: ObservedLandPolicy[];
  supplyAccess?: SupplyAccessObservation;
  theaterReinforcement?: true;
  theaters?: ObservedDefenseTheater[];
  selectionGroups: SelectionGroup[];
  resources?: ResourceObservation;
  development?: DevelopmentObservation;
  growth?: GrowthObservation;
  battleScene: BattleSceneSnapshot | null;
  battleAbilities: BattleAbilityOption[];
  arcaneResearch: ArcaneResearchObservation;
  arcaneSites: ObservedArcaneSite[];
  /** Rules 39: own surveyed ground, oldest first; absent under historical rules. */
  arcaneSearches?: number[];
  /** Rules 40: own standing wards and every Waykeeper's rite options with exact blockers. */
  wards?: ObservedWard[];
  rites?: RiteOption[];
  /** Rules 46: own pending hearth events with every answer quoted; absent under historical rules. */
  hearthEvents?: ObservedHearthEvent[];
  /** Rules 49: the world's current age; absent under historical rules. */
  epoch?: ObservedEpoch;
  /** Rules 50: every pact, and the realm's own alliance offers with their acceptance blockers; absent under historical rules. */
  alliances?: ObservedAlliances;
  /** Rules 51: every landmark on explored ground; absent under historical rules. */
  landmarks?: ObservedLandmark[];
  /** Rules 53: the crisis that stands, with the realm's own shelter quote; absent while none stands or under historical rules. */
  crisis?: ObservedCrisis;
  /** Rules 61: the realm's tribute quotes at city-state gates and the demands it made or was made of; absent under historical rules. */
  tribute?: ObservedDemands;
  /** Rules 63: the realm's relics with their bearers; absent under historical rules. */
  relics?: ObservedRelic[];
  /** Rules 65: the realm's offices with their holders and seats; absent under historical rules. */
  offices?: ObservedOffice[];
  /** Rules 68: the realm's hire quotes at city-state gates and the hires it made or sold; absent under historical rules. */
  hires?: ObservedHires;
  /** Rules 70: the realm's tax rate and what it does; absent under historical rules. */
  tax?: ObservedTaxes;
  /** Rules 71: the unrest in each of the realm's hearths with its pressures; absent under historical rules. */
  unrest?: ObservedUnrest[];
  /** Rules 82: the realm's legitimacy and its reasons. */
  legitimacy?: ObservedLegitimacy;
  /** Rules 72: for each ally, whether maps can be shared now and when they last were; absent under historical rules. */
  mapShares?: ObservedMapShare[];
  /** Rules 83: every trade agreement, the realm's own offers with their blockers and what its hearths bring. */
  trade?: ObservedTrade;
  arcaneSearchCoinCost: number;
  /** Public world-generation choice; legacy saves retain their original geography. */
  layout?: MapLayout;
  roads?: RoadObservation[];
  land: LandObservation;
  productionOptions: ProductionOption[];
  charters: ObservedCharter[];
  postings: ObservedPosting[];
  musters: Muster[];
  /** Rules 27: whether each of the realm's own armies is fed, and by which hearth. */
  supply: ArmySupply[];
  /** Own supply plus last-known contracted reach; actual own-army supply is in supply. */
  suppliedCells: number[];
  depots: Depot[];
  depotCoinCost: number;
  characters: CharacterView[];
  characterRecruitment: CharacterRecruitmentOption[];
  commanderAbilities: CommanderAbilityOption[];
  pace: CampaignPace;
  turn: number;
  factionId: string;
  factionCount: number;
  factions: (ObservedFactionIdentity & {
    /** Immediate diplomatic consequences for the observing realm. */
    warDeclaration?: WarDeclarationForecast;
    /** Distinct hearths attested by this observer's border reports whose centers are out of sight. */
    rememberedHearths?: number;
    /** The good this known city-state sends per paid tribute turn under these rules. */
    patronageGood?: { resourceId: string; name: string; amount: number };
  })[];
  treasury: number;
  knowledge: number;
  settlements: Settlement[];
  armies: ArmyView[];
  routes: MovementRoute[];
  events: (DomainEvent & { journalMessage?: string })[];
  cells: { cell: number; terrain: number; biome: number; waterDepth: number; fertility: number; visible: boolean; hydrology?: number; roadMask?: number; featureMask?: number; settlementId?: string | null; factionId?: string | null; improvementId?: string | null; resourceId?: string }[];
  width: number;
  height: number;
  seed: number;
  wars: string[];
  battle: CampaignBattle | null;
  battleReports: BattleReport[];
  sieges: SiegeObservation[];
  /** Visible blockade presence only; third-party siege participants and statistics stay private. */
  visibleSiegeSettlementIds: string[];
  /** The capturer also learns why the subject outcome is not on offer, when it is not. */
  pendingCapture: (CaptureDecision & { unavailable?: { outcome: CaptureOutcome; reason: string }[] }) | null;
  ruins: Ruin[];
  diplomacy: DiplomacyObservation;
  progression: ProgressionObservation;
  projects: VictoryProject[];
  victory: Victory | null;
}

export interface NewGameOptions {
  /** Explicit historical origin generation; the campaign UI always uses the latest rules. */
  rulesVersion?: import('./rules').RulesVersion;
  layout?: Exclude<MapLayout, 'legacy'>;
  rosterVersion?: RosterVersion;
  seed: number;
  size: MapSize;
  factionCount?: number;
  /** Rules 21: independent single-hearth powers seated beside the realms. */
  cityStateCount?: number;
  factionDefinitionId?: string;
  pace?: CampaignPace;
  generatorVersion?: GeneratorVersion;
}

export interface CommandResult {
  ok: boolean;
  error?: string;
  events: DomainEvent[];
  diagnostics?: string[];
}

/** Observational instrumentation only: its measurements never enter game state. */
export type PhaseObserver = (phase: 'sieges' | 'settlements' | 'upkeep' | 'movement' | 'characters' | 'travel' | 'diplomacy' | 'progression', edge: 'start' | 'end') => void;
