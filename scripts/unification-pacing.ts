import { UNIFICATION_VICTORY } from '../packages/content/src/index';
import type { CommandResult, GameCommand, GameState, Observation, VictoryProject } from '../packages/sim/src/index';

/** Follow actual offers made against old border evidence to their recipient's answer. */
export function trackDistantEnvoys(state: GameState) {
  const offers = new Map<string, { turn: number; patronId: string; clientId: string; reports: number; outcome?: 'accepted' | 'declined'; answeredTurn?: number }>();
  return {
    record(command: GameCommand, result: CommandResult, view?: Observation) {
      if (!result.ok) return;
      if (command.type === 'respondClient') {
        const entry = offers.get(command.offerId);
        if (entry) {
          entry.outcome = command.accept ? 'accepted' : 'declined';
          entry.answeredTurn = state.turn;
        }
      }
      if (command.type !== 'proposeClient' || view?.factionId !== command.factionId) return;
      const clientId = command.targetFactionId;
      const reports = view.factions.find(faction => faction.id === clientId)?.rememberedHearths;
      if (!reports || view.settlements.some(town => town.factionId === clientId)) return;
      const offer = state.diplomacy.clientOffers.find(item => item.patronId === command.factionId && item.clientId === clientId);
      if (offer) offers.set(offer.id, { turn: state.turn, patronId: command.factionId, clientId, reports });
    },
    summary() {
      const pending = new Set(state.diplomacy.clientOffers.map(offer => offer.id));
      return [...offers].map(([id, entry]) => ({ ...entry, outcome: entry.outcome ?? (pending.has(id) ? 'pending' : 'unanswered') }));
    },
  };
}

/** Measure each new or retired oath once, using the canonical bond ID. This
 * also distinguishes negotiated patronage from subjection after capture. */
export function trackClientTerms(state: GameState) {
  const bonds = () => new Map(state.diplomacy.clients.map(bond => [bond.id, bond]));
  let live = bonds();
  const initial = live.size;
  const swornByTerm: Record<number, number> = {};
  const endings = { completedTerm: 0, tributeLapsed: 0, released: 0, renounced: 0 };
  let imposed = 0;
  let finishedBondTurns = 0;
  let peakClientsOfOnePatron = 0;
  function countClients() {
    const counts = new Map<string, number>();
    for (const bond of live.values()) {
      const count = (counts.get(bond.patronId) ?? 0) + 1;
      counts.set(bond.patronId, count);
      peakClientsOfOnePatron = Math.max(peakClientsOfOnePatron, count);
    }
  }
  countClients();
  return {
    record(command: GameCommand, result: CommandResult) {
      if (!result.ok || !result.events.some(event => event.type === 'client_accepted' || event.type === 'client_ended'
        || event.type === 'client_lapsed' || event.type === 'client_broken' || event.type === 'client_released')) return;
      const current = bonds();
      for (const [id, bond] of current) {
        if (live.has(id)) continue;
        if (command.type === 'respondClient') swornByTerm[bond.terms.termTurns] = (swornByTerm[bond.terms.termTurns] ?? 0) + 1;
        else imposed++;
      }
      for (const [id, bond] of live) {
        if (current.has(id)) continue;
        finishedBondTurns += state.turn - bond.startedTurn;
        if (command.type === 'renounceClient') endings.renounced++;
        else if (command.type === 'releaseClient') endings.released++;
        else if (state.turn >= bond.expiresTurn) endings.completedTerm++;
        else endings.tributeLapsed++;
      }
      live = current;
      countClients();
    },
    summary() {
      // Sum elapsed campaign turns for each bond, including still-open terms.
      let bondTurns = finishedBondTurns;
      for (const bond of live.values()) bondTurns += state.turn - bond.startedTurn;
      return { initial, swornByTerm: { ...swornByTerm }, imposed, ...endings, activeAtFinish: live.size, peakClientsOfOnePatron, bondTurns };
    },
  };
}

/** Per-campaign observations. A broadcast to twelve seats is still one bid. */
export function trackUnificationBids() {
  const bids = new Map<string, { patronId: string; status: VictoryProject['status']; withdrawals: number }>();
  let bestObservedBacking: { turn: number; factionId: string; held: number; pledged: number; required: number; total: number } | null = null;
  return {
    observe(view: Observation) {
      const standing = view.progression.unification;
      if (!standing || standing.total < standing.minimum || standing.own === 0) return;
      if (bestObservedBacking && standing.held * bestObservedBacking.required <= bestObservedBacking.held * standing.required) return;
      bestObservedBacking = { turn: view.turn, factionId: view.factionId, held: standing.held,
        pledged: standing.pledged, required: standing.required, total: standing.total };
    },
    record(state: GameState, command: GameCommand, result: CommandResult) {
      if (!result.ok) return;
      if (command.type === 'renounceClient') {
        const patron = result.events.find(event => event.factionId !== command.factionId
          && (event.type === 'client_broken' || event.type === 'client_ended'));
        const bid = patron && [...bids.values()].find(item => item.patronId === patron.factionId && item.status === 'active');
        if (bid && Object.values(state.settlements).some(town => town.factionId === command.factionId)) bid.withdrawals++;
      }
      if (!result.events.some(event => event.type === 'victory_project_started' || event.type === 'victory_project_cancelled' || event.type === 'campaign_victory')) return;
      const projects = state.projects.filter(project => project.projectId === UNIFICATION_VICTORY.id);
      for (const project of projects) {
        const bid = bids.get(project.id);
        if (bid) bid.status = project.status;
        else bids.set(project.id, { patronId: project.factionId, status: project.status, withdrawals: 0 });
      }
      // The sim retains the latest bid for each realm. A lost bid can be
      // replaced by a fresh one at a different capital in the same round.
      for (const [id, bid] of bids) if (bid.status === 'active' && !projects.some(project => project.id === id)) bid.status = 'cancelled';
    },
    summary() {
      const all = [...bids.values()];
      return { opened: all.length, contestedByWithdrawal: all.filter(bid => bid.withdrawals > 0).length,
        oathWithdrawals: all.reduce((sum, bid) => sum + bid.withdrawals, 0),
        cancelled: all.filter(bid => bid.status === 'cancelled').length, won: all.filter(bid => bid.status === 'completed').length,
        bestObservedBacking };
    },
  };
}
