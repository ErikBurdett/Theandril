import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { deserializeCampaign, importSave } from '../../../packages/persistence/src/index';
import { applyCommand, deserializeGame, getObservation, serializeGame, stateHash, type ObservationOptions } from '../../../packages/sim/src/index';

const options: ObservationOptions = { landDetails: 'none', developmentCandidates: false, firstHearthSites: true, journalMessages: true };
const quoted = { ...options, warDeclarations: true };
const pairs = 30;
const median = (values: number[]) => {
  const ordered = values.slice().sort((a, b) => a - b);
  return (ordered[Math.floor((ordered.length - 1) / 2)]! + ordered[Math.floor(ordered.length / 2)]!) / 2;
};
const round = (value: number) => Number(value.toFixed(3));

async function measure(file: string) {
  const bytes = await readFile(new URL(file, import.meta.url));
  const { game } = deserializeCampaign(await importSave(bytes));
  const hash = stateHash(game), saved = serializeGame(game);
  const coverage = { cases: 0, legal: 0, blocked: 0, joins: 0, bound: 0, alreadyAtWar: 0 };
  const reasons: Record<string, number> = {};
  const newWars = { ally: 0, patron: 0 };
  const seats = game.factions.map(({ id }) => {
    const plain = getObservation(game, id, options);
    const view = getObservation(game, id, quoted);
    const originalFields = view.factions.map(({ warDeclaration, ...identity }) => {
      assert.equal(Boolean(warDeclaration), identity.id !== id);
      return identity;
    });
    assert.deepEqual({ ...view, factions: originalFields }, plain);
    const extraBytes = Buffer.byteLength(JSON.stringify(view)) - Buffer.byteLength(JSON.stringify(plain));
    let legal = 0, blocked = 0;
    for (const target of view.factions) {
      if (target.id === id) continue;
      coverage.cases++;
      const forecast = target.warDeclaration!;
      const copy = deserializeGame(saved);
      const result = applyCommand(copy, { type: 'declareWar', factionId: id, targetFactionId: target.id });
      assert.equal(result.error ?? null, forecast.blocker);
      assert.equal(result.ok, !forecast.blocker);
      if (forecast.blocker) {
        coverage.blocked++;
        blocked++;
        reasons[forecast.blocker] = (reasons[forecast.blocker] ?? 0) + 1;
        assert.deepEqual(forecast.responders, []);
        assert.deepEqual(copy.wars, game.wars);
      } else {
        coverage.legal++;
        legal++;
        const newlyAtWar = [target.id];
        for (const call of forecast.responders) {
          const isObligated = call.role === 'ally'
            ? plain.alliances?.pacts.some(pact => pact.parties.includes(call.factionId) && pact.parties.includes(target.id))
            : plain.diplomacy.clients.some(bond => bond.patronId === call.factionId && bond.clientId === target.id);
          assert.ok(isObligated);
          const prefix = call.role === 'ally' ? 'alliance_' : 'patronage_';
          const notice = result.events.find(event => event.factionId === call.factionId && event.type.startsWith(prefix));
          if (call.outcome === 'alreadyAtWar') {
            assert.ok(plain.wars.includes(call.factionId));
            assert.equal(notice, undefined);
            coverage.alreadyAtWar++;
          } else if (call.outcome === 'blocked') {
            assert.equal(notice?.type, prefix + 'unanswered');
            assert.ok(call.reason && notice?.message.endsWith(call.reason));
            coverage.bound++;
          } else {
            assert.equal(notice?.type, prefix + 'answered');
            newlyAtWar.push(call.factionId);
            coverage.joins++;
            newWars[call.role]++;
          }
        }
        assert.deepEqual(copy.wars, [...game.wars, ...newlyAtWar.map(enemy => [id, enemy].sort())].sort());
      }
    }
    const baseMs: number[] = [], forecastMs: number[] = [], differences: number[] = [];
    const time = (config: ObservationOptions) => {
      const start = performance.now();
      getObservation(game, id, config);
      return performance.now() - start;
    };
    for (let i = -6; i < pairs; i++) {
      const first = i % 2 === 0 ? options : quoted;
      const firstMs = time(first), secondMs = time(first === options ? quoted : options);
      if (i < 0) continue;
      const base = first === options ? firstMs : secondMs, withForecast = first === quoted ? firstMs : secondMs;
      baseMs.push(base);
      forecastMs.push(withForecast);
      differences.push(withForecast - base);
    }
    return { id, knownTargets: view.factions.length - 1, legal, blocked, extraBytes, medianPlainMs: round(median(baseMs)),
      medianForecastMs: round(median(forecastMs)), medianPairedDeltaMs: round(median(differences)) };
  });
  assert.equal(stateHash(game), hash);
  return { file, seed: game.world.seed, turn: game.turn, hash, coverage, reasons, newWars, seats,
    maxExtraBytesPerSeat: Math.max(...seats.map(seat => seat.extraBytes)),
    medianOfSeatPairedDeltasMs: round(median(seats.map(seat => seat.medianPairedDeltaMs))) };
}
const campaigns = [];
for (const file of ['./duskpress.theandril', '../2026-12-03-coalition-terms/coalition-campaign.theandril']) campaigns.push(await measure(file));
console.log(JSON.stringify({ timing: { scope: 'Full player-worker observations. Times exclude serialization, clone and command execution.',
  warmupPairsPerSeat: 6, alternatingPairsPerSeat: pairs }, campaigns }, null, 2));
