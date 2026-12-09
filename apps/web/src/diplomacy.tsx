import { UNIFICATION_VICTORY, UNITS } from '@theandril/content';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { clientTermsSchema, clientTributeSchedule, isCityState } from '@theandril/sim';
import type { GameCommand, Observation, PeaceAssessment, PeaceTerms } from '@theandril/sim';
import { FactionArt } from './faction-art';
import { SupplyAccessPanel } from './supply-access';

export type PeaceReview = (targetFactionId: string, terms: PeaceTerms) => Promise<PeaceAssessment>;
type IssueOrder = (command: GameCommand) => void;
export const renounceOathFocusId = (patronId: string) => `renounce-oath-${patronId}`;
export const encounterFocusId = (factionId: string) => `realm-encounter-${factionId}`;
const realmIdentity = (view: Observation, id: string) =>
  view.factions.find(faction => faction.id === id) ?? view.diplomacy.patronageCounterparts?.find(faction => faction.id === id);
const nameOf = (view: Observation, id: string) => realmIdentity(view, id)?.name ?? id;

export { nameOf as diplomacyRealmName };
export const CLIENT_OATH_NOTICE_TURNS = 3;

function TributeQuote({ turn, terms, patron, good }: { turn: number; terms: Extract<GameCommand, { type: 'proposeClient' }>['terms']; patron: boolean; good?: Observation['factions'][number]['patronageGood'] }) {
  const { payments, totalCoin } = clientTributeSchedule(turn, turn + terms.termTurns, terms.tributeCoin);
  const balance = patron ? totalCoin - terms.giftCoin : terms.giftCoin - totalCoin;
  return <div className="field-help" data-testid="tribute-schedule">
    <p>{terms.tributeCoin ? <>{payments} payments of {terms.tributeCoin} coin before expiry, {totalCoin} coin in all.
      {' '}{balance === 0 ? 'Full payment exactly covers the subsidy.' : `After the subsidy, your realm would ${balance > 0 ? 'gain' : 'pay'} ${Math.abs(balance)} coin if all tribute is paid.`}</> : 'This oath carries no coin tribute.'}</p>
    {good && <p>{terms.tributeCoin ? 'Each paid turn' : 'Each turn before expiry'} brings {good.amount} {good.name}, up to {payments * good.amount} over the full oath.</p>}
  </div>;
}

export function clientOathsByExpiry(view: Observation) {
  return view.diplomacy.clients.filter(bond => bond.patronId === view.factionId)
    .sort((first, second) => first.expiresTurn - second.expiresTurn);
}

function OathSupport({ view, patronId, sworn, reviewBid }: { view: Observation; patronId: string; sworn: boolean; reviewBid?: (bidId: string) => void }) {
  const count = view.progression.unification?.own;
  if (count === undefined) return null;
  const patron = nameOf(view, patronId);
  const bid = view.projects.find(project => project.factionId === patronId && project.projectId === UNIFICATION_VICTORY.id && project.status === 'active');
  return <div className="oath-support" data-testid="oath-support">
    <p>{count === 0 ? `You hold no hearths to pledge to ${patron} today.` : `${sworn ? 'Your oath pledges' : 'Accepting would pledge'} your ${count} ${count === 1 ? 'hearth' : 'hearths'} to ${patron} for Unification.`}{bid && ` The public bid has held for ${bid.progress} of ${bid.requiredTurns} turns.`}</p>
    {bid && reviewBid && <button aria-label={`View Unification bid by ${patron}`} onClick={() => reviewBid(bid.id)}>View the public bid</button>}
  </div>;
}

function PeaceBuilder({ view, targetId, busy, stateHash, issue, review, close }: {
  view: Observation; targetId: string; busy: boolean; stateHash: string;
  issue: IssueOrder; review: PeaceReview; close: () => void;
}) {
  const [offerCoin, setOfferCoin] = useState('0');
  const [requestCoin, setRequestCoin] = useState('0');
  const [truceTurns, setTruceTurns] = useState('10');
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState('');
  const [assessment, setAssessment] = useState<{ value: PeaceAssessment; signature: string; hash: string }>();
  const revision = useRef(0);
  const assessmentPanel = useRef<HTMLDivElement>(null);
  const terms: PeaceTerms = { offerCoin: Number(offerCoin), requestCoin: Number(requestCoin), truceTurns: Number(truceTurns) };
  const signature = JSON.stringify(terms);
  const currentReview = assessment?.signature === signature && assessment.hash === stateHash ? assessment.value : undefined;
  useEffect(() => {
    if (!currentReview) return;
    assessmentPanel.current?.focus({ preventScroll: true });
    assessmentPanel.current?.scrollIntoView({ block: 'center' });
  }, [currentReview]);
  const blocked = busy || Boolean(view.battle || view.pendingCapture);
  const update = (write: (value: string) => void, value: string) => { revision.current++; write(value); setError(''); };
  const requestReview = async (event: FormEvent) => {
    event.preventDefault();
    const requestRevision = ++revision.current;
    setReviewing(true); setError('');
    try {
      const value = await review(targetId, terms);
      if (requestRevision === revision.current) setAssessment({ value, signature, hash: stateHash });
    } catch (cause) {
      if (requestRevision === revision.current) setError(cause instanceof Error ? cause.message : String(cause));
    } finally { setReviewing(false); }
  };
  return <section className="peace-builder" data-testid="peace-builder" aria-label={`Peace terms with ${nameOf(view, targetId)}`}>
    <div className="peace-builder-heading"><FactionArt contentId="ui.crest" definitionId={view.factions.find(faction => faction.id === targetId)?.definitionId} label={`${nameOf(view, targetId)} crest`}/><h3>Peace with {nameOf(view, targetId)}</h3><button aria-label="Close peace terms" onClick={close}>×</button></div>
    <form onSubmit={event => { void requestReview(event); }}>
      <label>Coin offered<input type="number" min="0" max="1000000" step="1" required value={offerCoin} onChange={event => update(setOfferCoin, event.target.value)}/></label>
      <label>Coin requested<input type="number" min="0" max="1000000" step="1" required value={requestCoin} onChange={event => update(setRequestCoin, event.target.value)}/></label>
      <label>Peace duration<input type="number" min="5" max="30" step="1" required value={truceTurns} onChange={event => update(setTruceTurns, event.target.value)}/></label>
      <p className="field-help">Choose a payment in one direction, or no coin. Peace lasts 5–30 turns. Acceptance ends the war and prevents renewed declarations for the agreed duration.</p>
      <button className="wide" type="submit" disabled={blocked || reviewing}>{reviewing ? 'Reviewing terms…' : 'Review peace terms'}</button>
    </form>
    {error && <p role="alert" className="negotiation-error">{error}</p>}
    {currentReview && <div className="peace-assessment" data-testid="peace-assessment" role="status" tabIndex={-1} ref={assessmentPanel}>
      <strong>{currentReview.band === 'likely' ? 'Acceptance appears likely' : currentReview.band === 'uncertain' ? 'Acceptance is uncertain' : 'Acceptance appears unlikely'}</strong>
      {currentReview.reasons.length > 0 && <><h4>Reasons to agree</h4><ul>{currentReview.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul></>}
      {currentReview.objections.length > 0 && <><h4>Objections</h4><ul>{currentReview.objections.map(reason => <li key={reason}>{reason}</li>)}</ul></>}
    </div>}
    {assessment && !currentReview && <p className="field-help">The terms or campaign have changed. Review them again before sending.</p>}
    <button className="primary wide" disabled={blocked || reviewing || !currentReview} onClick={() => issue({ type: 'proposePeace', factionId: view.factionId, targetFactionId: targetId, terms })}>Send peace offer</button>
    <p className="field-help">The other faction considers your offer on End turn. It expires after three turns. Coin is transferred only if accepted; keep any offered coin available.</p>
  </section>;
}

function hearthReport(visible: number, remembered = 0): string {
  const sight = visible === 1 ? 'One hearth center in sight.' : visible > 1 ? `${visible} hearth centers in sight.` : 'No hearth centers in sight.';
  if (!remembered) return sight;
  const count = remembered === 1 ? 'one' : String(remembered);
  const hearths = remembered === 1 ? 'hearth' : 'hearths';
  return `${sight} Border reports place ${count}${visible ? ' other' : ''} ${hearths} under this banner. ${remembered === 1 ? 'Its allegiance' : 'Their allegiance'} may have changed.`;
}

function PatronageBuilder({ view, targetId, report, busy, issue, close }: { view: Observation; targetId: string; report: string; busy: boolean; issue: IssueOrder; close: (sent: boolean) => void }) {
  const [giftCoin, setGiftCoin] = useState('40');
  const [tributeCoin, setTributeCoin] = useState('6');
  const [termTurns, setTermTurns] = useState('20');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const gift = Number(giftCoin) || 0, tribute = Number(tributeCoin) || 0, term = Number(termTurns) || 0;
  const terms = { giftCoin: gift, tributeCoin: tribute, termTurns: term };
  const validTerms = Boolean(giftCoin && tributeCoin && termTurns) && clientTermsSchema.safeParse(terms).success;
  const unaffordable = gift > view.treasury;
  const target = view.factions.find(faction => faction.id === targetId);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || unaffordable || !validTerms) return;
    issue({ type: 'proposeClient', factionId: view.factionId, targetFactionId: targetId, terms });
    close(true);
  };
  return <form className="peace-builder patronage-builder" data-testid="patronage-builder" aria-label={`Offer patronage to ${nameOf(view, targetId)}`} onSubmit={submit}>
    <div className="peace-builder-heading"><FactionArt contentId="ui.crest" definitionId={target?.definitionId} label={`${nameOf(view, targetId)} crest`}/><h3 tabIndex={-1} ref={heading}>Offer patronage to {nameOf(view, targetId)}</h3></div>
    <p className="hearth-report">{report}</p>
    <label>Subsidy now<input type="number" min={0} max={1000000} step={1} value={giftCoin} onChange={event => setGiftCoin(event.target.value)}/></label>
    <label>Tribute each turn<input type="number" min={0} max={200} step={1} value={tributeCoin} onChange={event => setTributeCoin(event.target.value)}/></label>
    <label>Term in turns<input type="number" min={10} max={60} step={1} value={termTurns} onChange={event => setTermTurns(event.target.value)}/></label>
    {validTerms && <><p className="field-help">You pay {gift} coin on acceptance for a {term}-turn oath. The realm keeps its hearths and armies, and its hearths stand behind your unification bid. Neither realm may attack the other while the obligation holds.</p>
      <TributeQuote turn={view.turn} terms={terms} patron good={target?.patronageGood}/></>}
    {unaffordable && <p className="negotiation-error" role="status">Your treasury holds {view.treasury} coin.</p>}
    <div className="offer-responses"><button className="primary" type="submit" disabled={busy || unaffordable || !validTerms}>Send offer</button><button type="button" onClick={() => close(false)}>Cancel</button></div>
  </form>;
}

function WarDeclarationControls({ view, target, busy, bound, stateHash, issue }: {
  view: Observation; target: Observation['factions'][number]; busy: boolean; bound: boolean; stateHash: string; issue: IssueOrder;
}) {
  const [reviewedHash, setReviewedHash] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const forecast = target.warDeclaration;
  const responders = forecast?.responders ?? [];
  const joining = responders.filter(realm => realm.outcome === 'joins');
  const requiresReview = !forecast?.blocker && joining.length > 0;
  const reviewing = requiresReview && reviewedHash === stateHash;
  const disabled = busy || (forecast ? Boolean(forecast.blocker) : bound);
  useEffect(() => { if (reviewing) heading.current?.focus(); }, [reviewing]);
  const close = () => { setReviewedHash(undefined); trigger.current?.focus(); };
  const declare = () => {
    if (disabled || (requiresReview && !reviewing)) return;
    trigger.current?.closest<HTMLElement>('.faction-encounter')?.focus();
    setReviewedHash(undefined);
    issue({ type: 'declareWar', factionId: view.factionId, targetFactionId: target.id });
  };

  const opponents = new Set([target.id, ...joining.map(realm => realm.factionId)]);
  const tradeDeals = (view.trade?.agreements ?? []).filter(deal => deal.parties.includes(view.factionId) && deal.parties.some(party => opponents.has(party)));
  const supplyEnds = view.supplyAccess?.agreements.some(deal =>
    (deal.buyerId === view.factionId && deal.providerId === target.id) || (deal.providerId === view.factionId && deal.buyerId === target.id));
  const hasConsequences = responders.length > 0 || tradeDeals.length > 0 || supplyEnds;
  const consequences = hasConsequences && <ul className="declaration-consequences" id={`${id}-terms`}>
    {responders.map(realm => {
      const name = realmIdentity(view, realm.factionId)?.name;
      const who = name ? `${name}, its ${realm.role},` : `Its ${realm.role}`;
      return <li key={`${realm.role}-${realm.factionId}`}>{who} {realm.outcome === 'joins' ? 'would join the war against you.'
        : realm.outcome === 'alreadyAtWar' ? 'is already at war with you.'
        : 'would stay out.'}{realm.reason && ` ${realm.reason[0]!.toUpperCase()}${realm.reason.slice(1)}`}</li>;
    })}
    {supplyEnds && <li>Your supply agreement with {target.name} ends on declaration.</li>}
    {tradeDeals.map(deal => {
      const partner = deal.parties.find(party => party !== view.factionId)!;
      return <li key={deal.id}>If you are still at war at the next collection, trade with {realmIdentity(view, partner)?.name ?? 'another realm'} ends before either realm is paid. Each realm currently earns {deal.coin} coin per turn.</li>;
    })}
  </ul>;
  return <>
    {forecast?.blocker && <p id={`${id}-blocker`} className="declaration-note">{forecast.blocker}</p>}
    {!requiresReview && !forecast?.blocker && consequences}
    <button ref={trigger} disabled={disabled} aria-label={requiresReview ? `Review war with ${target.name}` : `Declare war on ${target.name}`}
      aria-describedby={forecast?.blocker ? `${id}-blocker` : !requiresReview && hasConsequences ? `${id}-terms` : undefined}
      aria-expanded={requiresReview ? reviewing : undefined} aria-controls={reviewing ? `${id}-review` : undefined}
      onClick={() => { if (!requiresReview) declare(); else if (reviewing) close(); else setReviewedHash(stateHash); }}>
      {requiresReview ? 'Review war declaration' : 'Declare war'}
    </button>
    {reviewing && <div className="declaration-review" role="group" id={`${id}-review`} aria-labelledby={`${id}-heading`}
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } }}>
      <h4 ref={heading} tabIndex={-1} id={`${id}-heading`}>War with {target.name}</h4>
      {consequences}
      <div className="offer-responses"><button onClick={close}>Cancel</button><button className="danger" disabled={disabled} onClick={declare}>Declare war on {target.name}</button></div>
    </div>}
  </>;
}

export function FactionEncounters({ view, ownClients, busy, stateHash, issue, review, reviewBid, encounterFocusTargets }: { view: Observation; ownClients: Observation['diplomacy']['clients']; busy: boolean; stateHash: string; issue: IssueOrder; review: PeaceReview; reviewBid?: (bidId: string) => void; encounterFocusTargets?: boolean }) {
  const [negotiating, setNegotiating] = useState<string>();
  const [courting, setCourting] = useState<string>();
  const courtButton = useRef<HTMLButtonElement>(null);
  const patron = view.diplomacy.clients.find(bond => bond.clientId === view.factionId);
  const clientBonds = new Map(view.diplomacy.clients.map(bond => [bond.clientId, bond]));
  const patrons = new Set(view.diplomacy.clients.map(bond => bond.patronId));
  const incomingPatronage = view.diplomacy.clientOffers.filter(offer => offer.clientId === view.factionId);
  const allyWith = (id: string) => view.alliances?.pacts.find(pact => pact.parties.includes(view.factionId) && pact.parties.includes(id));
  const allianceOfferWith = (id: string) => view.alliances?.offers.find(offer => (offer.proposerId === view.factionId && offer.recipientId === id) || (offer.proposerId === id && offer.recipientId === view.factionId));
  const incomingAlliances = (view.alliances?.offers ?? []).filter(offer => offer.recipientId === view.factionId);
  // Rules 83: trade agreements and their offers.
  const tradeWith = (id: string) => view.trade?.agreements.find(agreement => agreement.parties.includes(view.factionId) && agreement.parties.includes(id));
  const tradeOfferWith = (id: string) => view.trade?.offers.find(offer => (offer.proposerId === view.factionId && offer.recipientId === id) || (offer.proposerId === id && offer.recipientId === view.factionId));
  const incomingTrades = (view.trade?.offers ?? []).filter(offer => offer.recipientId === view.factionId);
  const ownAllies = (view.alliances?.pacts ?? []).filter(pact => pact.parties.includes(view.factionId));
  // Rules 56 and 58: the calls the realm answered or was answered for, as an ally or a patron.
  const ownCalls = (view.alliances?.calls ?? []).filter(call => call.allyId === view.factionId || call.partnerId === view.factionId);
  const encounters = view.factions.filter(faction => faction.id !== view.factionId);
  const visibleHearths = new Map<string, number>();
  for (const town of view.settlements) visibleHearths.set(town.factionId, (visibleHearths.get(town.factionId) ?? 0) + 1);
  const blocked = busy || Boolean(view.battle || view.pendingCapture);
  return <section className="faction-encounters" data-testid="faction-encounters" aria-label="Encountered factions">
    <h3>Beyond your borders</h3>
    <SupplyAccessPanel view={view} stateHash={stateHash} busy={blocked} issue={issue}/>
    {encounters.length === 0 && <p className="field-help">Explore to meet the powers beyond your frontier.</p>}
    {encounters.map(faction => {
      const treaty = view.diplomacy.treaties.find(treaty => treaty.parties.includes(faction.id));
      const atWar = view.wars.includes(faction.id);
      const clientBond = clientBonds.get(faction.id);
      const personalBond = patron?.patronId === faction.id ? patron : clientBond?.patronId === view.factionId ? clientBond : undefined;
      const holdsClients = patrons.has(faction.id);
      const pendingOath = view.diplomacy.clientOffers.find(offer => offer.patronId === faction.id || offer.clientId === faction.id);
      const visible = visibleHearths.get(faction.id) ?? 0;
      const report = hearthReport(visible, faction.rememberedHearths);
      return <div className="faction-encounter" key={faction.id} id={encounterFocusTargets ? encounterFocusId(faction.id) : undefined} role="group" aria-label={faction.name} tabIndex={-1}>
        <div className="faction-art-heading"><FactionArt contentId="ui.badge" definitionId={faction.definitionId} label={`${faction.name} badge`}/><strong>{faction.name}</strong></div>
        {(visible > 0 || (faction.rememberedHearths ?? 0) > 0) && courting !== faction.id && <p className="hearth-report">{report}</p>}
        {isCityState(faction.id) && (() => { const kind = view.hires?.kinds?.find(item => item.cityStateId === faction.id); return <small className="field-help" data-testid={`city-state-${faction.id}`}>City-state. It keeps to its own walls and never opens a war.{kind ? ` ${kind.name}: ${kind.description}` : ''}</small>; })()}
        {isCityState(faction.id) && view.tribute && (() => { const quotes = view.tribute.quotes.filter(quote => quote.cityStateId === faction.id); const quote = quotes.find(item => !item.blocker) ?? quotes[0]; return quote ? <div className="offer-responses"><button disabled={blocked || Boolean(quote.blocker)} title={quote.blocker ?? `${quote.coin} coin if its walls yield to the company at its gate; the city remembers either way.`} aria-label={`Demand tribute of ${faction.name}`} onClick={() => issue({ type: 'demandTribute', factionId: view.factionId, cityStateId: faction.id, armyId: quote.armyId })}>Demand tribute ({quote.coin} coin)</button><small className="field-help" data-testid={`tribute-quote-${faction.id}`}>{quote.blocker ?? `${view.armies.find(army => army.id === quote.armyId)?.name ?? quote.armyId} stands at the gate: ${quote.coin} coin if the walls yield.`}</small></div> : null; })()}
        {isCityState(faction.id) && view.hires && (() => { const quotes = view.hires.quotes.filter(quote => quote.cityStateId === faction.id); const quote = quotes.find(item => !item.blocker) ?? quotes[0]; return quote ? <div className="offer-responses"><button disabled={blocked || Boolean(quote.blocker)} title={quote.blocker ?? `${quote.coin} coin for a company of ${UNITS.find(unit => unit.id === quote.unitId)?.name ?? quote.unitId} raised at the gate; the city sells again ten turns on.`} aria-label={`Hire a company from ${faction.name}`} onClick={() => issue({ type: 'hireCompany', factionId: view.factionId, cityStateId: faction.id, armyId: quote.armyId })}>Hire a company ({quote.coin} coin)</button><small className="field-help" data-testid={`hire-quote-${faction.id}`}>{quote.blocker ?? `${view.armies.find(army => army.id === quote.armyId)?.name ?? quote.armyId} stands at the gate: a company of ${UNITS.find(unit => unit.id === quote.unitId)?.name ?? quote.unitId} for ${quote.coin} coin.`}</small></div> : null; })()}
        {allyWith(faction.id) && <small className="field-help" data-testid={`alliance-${faction.id}`}>Allied until turn {allyWith(faction.id)!.expiresTurn}: neither makes war on the other, and each answers a war declared on the other.</small>}
        {allyWith(faction.id) && view.mapShares && (() => { const share = view.mapShares.find(item => item.allyId === faction.id); return share ? <div className="offer-responses"><button disabled={blocked || !share.canShare} title={share.blocker ?? 'Each ally learns every hex the other has explored; the pair may share again twenty turns on.'} aria-label={`Share maps with ${faction.name}`} onClick={() => issue({ type: 'shareMaps', factionId: view.factionId, allyId: faction.id })}>Share maps</button><small className="field-help" data-testid={`map-share-${faction.id}`}>{share.blocker ?? (share.lastTurn === null ? 'Maps have not been shared.' : `Maps were shared on turn ${share.lastTurn}.`)}</small></div> : null; })()}
        {personalBond && <small className="field-help" data-testid={`patronage-${faction.id}`}>{personalBond.patronId === view.factionId ? `Your client until turn ${personalBond.expiresTurn}; ${personalBond.terms.tributeCoin} coin tribute each turn.` : `Your patron until turn ${personalBond.expiresTurn}; you pay ${personalBond.terms.tributeCoin} coin each turn.`}</small>}
        {!personalBond && clientBond && <p className="declaration-note">Sworn to {realmIdentity(view, clientBond.patronId)?.name ?? 'another realm'} until turn {clientBond.expiresTurn}. When the oath ends, you can offer patronage if you are at peace and both realms are free to negotiate.</p>}
        {!personalBond && holdsClients && <p className="declaration-note">This realm has clients of its own. It must release them before it can accept patronage.</p>}
        {atWar ? <><span className="war-state">⚔ At war</span><button disabled={blocked} aria-label={`Negotiate peace with ${faction.name}`} onClick={() => setNegotiating(faction.id)}>Negotiate peace</button></>
          : <><span className="peace-state">{treaty ? `Truce until turn ${treaty.expiresTurn}` : 'At peace'}</span><WarDeclarationControls view={view} target={faction} busy={blocked} bound={Boolean(treaty || personalBond || allyWith(faction.id))} stateHash={stateHash} issue={issue}/></>}
        {pendingOath?.patronId === view.factionId ? <small>Your patronage offer awaits an answer until turn {pendingOath.expiresTurn}.</small>
          : !atWar && !patron && !pendingOath && !allyWith(faction.id) && !clientBond && !holdsClients && <button disabled={blocked} aria-expanded={courting === faction.id} aria-label={`Offer patronage to ${faction.name}`} onClick={event => { courtButton.current = event.currentTarget; setCourting(courting === faction.id ? undefined : faction.id); }}>Offer patronage</button>}
        {view.alliances && !isCityState(faction.id) && !atWar && !personalBond && (allyWith(faction.id)
          ? <button className="danger" disabled={blocked} aria-label={`Renounce the alliance with ${faction.name}`} onClick={() => issue({ type: 'renounceAlliance', factionId: view.factionId, allyId: faction.id })}>{view.turn >= allyWith(faction.id)!.expiresTurn ? 'End the alliance' : 'Renounce the alliance'}</button>
          : allianceOfferWith(faction.id)
            ? <small className="field-help">An alliance offer between you awaits an answer until turn {allianceOfferWith(faction.id)!.expiresTurn}.</small>
            : <button disabled={blocked} aria-label={`Propose an alliance to ${faction.name}`} onClick={() => issue({ type: 'proposeAlliance', factionId: view.factionId, targetFactionId: faction.id, termTurns: 30 })}>Propose an alliance (30 turns)</button>)}
        {view.trade && !isCityState(faction.id) && !atWar && (tradeWith(faction.id)
          ? <><small className="field-help" data-testid={`trade-${faction.id}`}>Trading until turn {tradeWith(faction.id)!.expiresTurn}: {tradeWith(faction.id)!.coin} coin a turn to each realm.</small><button className="danger" disabled={blocked} aria-label={`End the trade agreement with ${faction.name}`} onClick={() => issue({ type: 'endTrade', factionId: view.factionId, partnerId: faction.id })}>{view.turn >= tradeWith(faction.id)!.expiresTurn ? 'End the trade agreement' : 'End the trade agreement early'}</button></>
          : tradeOfferWith(faction.id)
            ? <small className="field-help">A trade offer between you awaits an answer until turn {tradeOfferWith(faction.id)!.expiresTurn}.</small>
            : <button disabled={blocked} aria-label={`Propose a trade agreement to ${faction.name}`} onClick={() => issue({ type: 'proposeTrade', factionId: view.factionId, targetFactionId: faction.id })}>Propose a trade agreement (30 turns, up to {view.trade.quote} coin a turn)</button>)}
        {courting === faction.id && !patron && <PatronageBuilder view={view} targetId={faction.id} report={report} busy={blocked} issue={issue} close={sent => {
          const focus = sent ? courtButton.current?.closest<HTMLElement>('.faction-encounter') : courtButton.current;
          setCourting(undefined);
          focus?.focus();
        }}/>}
      </div>;
    })}
    {negotiating && view.wars.includes(negotiating) && <PeaceBuilder key={negotiating} view={view} targetId={negotiating} busy={busy} stateHash={stateHash} issue={issue} review={review} close={() => setNegotiating(undefined)}/>}
    {incomingTrades.length > 0 && <section className="peace-offers" data-testid="trade-offers" aria-label="Trade offers">
      <h3>Trade offers</h3>
      {incomingTrades.map(offer => <article className="peace-offer" key={offer.id} data-testid={`trade-offer-${offer.id}`}>
        <strong>From {nameOf(view, offer.proposerId)}</strong>
        <p>They offer a trade agreement of 30 turns: each turn it stands, each realm takes coin equal to the smaller realm’s hearths, at most 6. War between you ends it.</p>
        <small>Expires on turn {offer.expiresTurn}.</small>
        {offer.acceptanceBlocker && <p className="negotiation-error" role="status">{offer.acceptanceBlocker}</p>}
        <div className="offer-responses"><button className="primary" disabled={blocked || Boolean(offer.acceptanceBlocker)} aria-label={`Accept trade offer ${offer.id}`} onClick={() => issue({ type: 'respondTrade', factionId: view.factionId, offerId: offer.id, accept: true })}>Accept</button><button disabled={blocked} aria-label={`Refuse trade offer ${offer.id}`} onClick={() => issue({ type: 'respondTrade', factionId: view.factionId, offerId: offer.id, accept: false })}>Refuse</button></div>
      </article>)}
    </section>}
    {(incomingAlliances.length > 0 || ownAllies.length > 0 || ownCalls.length > 0) && <section className="peace-offers" data-testid="alliances" aria-label="Alliances">
      <h3>Allies</h3>
      {ownCalls.map(call => <p key={`${call.allyId}:${call.attackerId}`} className="field-help" data-testid="alliance-call">{call.allyId === view.factionId
        ? `You entered the war against ${nameOf(view, call.attackerId)} on turn ${call.turn} for ${nameOf(view, call.partnerId)}, your ${view.diplomacy.clients.some(bond => bond.patronId === view.factionId && bond.clientId === call.partnerId) ? 'client' : 'ally'}; a peace they make ends your war too.`
        : `${nameOf(view, call.allyId)} entered your war against ${nameOf(view, call.attackerId)} on turn ${call.turn}; a peace you make ends theirs too.`}</p>)}
      {ownAllies.length > 0 && <p>{ownAllies.length === 1 ? 'One realm stands' : `${ownAllies.length} realms stand`} with you: {ownAllies.map(pact => `${nameOf(view, pact.parties.find(id => id !== view.factionId)!)} until turn ${pact.expiresTurn}`).join(', ')}. A war declared on either brings the other in.</p>}
      {incomingAlliances.map(offer => <article className="peace-offer" key={offer.id} data-testid={`alliance-offer-${offer.id}`}>
        <strong>From {nameOf(view, offer.proposerId)}</strong>
        <p>They offer a defensive alliance of {offer.termTurns} turns: neither realm makes war on the other, and each enters a war declared on the other unless an oath, a binding peace or a supply agreement with the attacker binds it.</p>
        <small>Expires on turn {offer.expiresTurn}.</small>
        {offer.acceptanceBlocker && <p className="negotiation-error" role="status">{offer.acceptanceBlocker}</p>}
        <div className="offer-responses"><button className="primary" disabled={blocked || Boolean(offer.acceptanceBlocker)} aria-label={`Accept alliance offer ${offer.id}`} onClick={() => issue({ type: 'respondAlliance', factionId: view.factionId, offerId: offer.id, accept: true })}>Accept the alliance</button><button disabled={blocked} aria-label={`Refuse alliance offer ${offer.id}`} onClick={() => issue({ type: 'respondAlliance', factionId: view.factionId, offerId: offer.id, accept: false })}>Refuse</button></div>
      </article>)}
    </section>}
    {(incomingPatronage.length > 0 || ownClients.length > 0 || patron) && <section className="peace-offers" data-testid="patronage" aria-label="Patronage">
      <h3>Oaths between realms</h3>
      {patron && <article className="peace-offer" aria-label={`Your oath to ${nameOf(view, patron.patronId)}`}><p>Your realm answers to {nameOf(view, patron.patronId)} until turn {patron.expiresTurn}, paying {patron.terms.tributeCoin} coin each turn.{view.alliances?.calls ? ' A war declared on you brings your patron in, unless an oath, a binding peace, a supply agreement or an alliance with the attacker binds it.' : ''}</p>
        <OathSupport view={view} patronId={patron.patronId} sworn reviewBid={reviewBid}/>
        <p id={`oath-terms-${patron.patronId}`}>{view.turn < patron.expiresTurn
          ? 'Renouncing early ends tribute and any binding peace with your patron. A breach can cost trust and leave a grievance.'
          : 'The agreed term has ended. You may withdraw without a breach.'}</p>
        <div className="offer-responses"><button id={renounceOathFocusId(patron.patronId)} className="danger" disabled={blocked} aria-label={`Renounce ${nameOf(view, patron.patronId)}`} aria-describedby={`oath-terms-${patron.patronId}`} onClick={() => issue({ type: 'renounceClient', factionId: view.factionId })}>{view.turn >= patron.expiresTurn ? 'End the obligation' : 'Renounce the oath'}</button></div>
      </article>}
      {ownClients.length > 0 && <section className="client-oaths" aria-label="Your client oaths">
        <h4>Your client oaths</h4>
        <p>While an oath stands, the client’s hearths support your bid for Unification. Releasing the client ends its tribute and pledge immediately.</p>
        {ownClients.map(bond => {
          const identity = realmIdentity(view, bond.clientId);
          const client = identity?.name ?? bond.clientId;
          const remaining = bond.expiresTurn - view.turn;
          const goods = view.diplomacy.clientGoods?.find(item => item.clientId === bond.clientId);
          const tribute = clientTributeSchedule(view.turn, bond.expiresTurn, bond.terms.tributeCoin);
          return <article className="peace-offer client-oath-row" id={bond.id} key={bond.id} tabIndex={-1} aria-label={`Oath of ${client}`} data-expiring={remaining <= CLIENT_OATH_NOTICE_TURNS || undefined}>
            <header><strong className="faction-art-heading"><FactionArt contentId="ui.badge" definitionId={identity?.definitionId} label={`${client} badge`} compact decorative/>{client}</strong><span>Expires turn {bond.expiresTurn} · {remaining} {remaining === 1 ? 'turn' : 'turns'} left</span></header>
            <p>Sworn on turn {bond.startedTurn} for {bond.terms.termTurns} turns. {bond.terms.giftCoin > 0 && `You paid ${bond.terms.giftCoin} coin on acceptance.`}</p>
            <p>Tribute is {bond.terms.tributeCoin} coin per turn. {tribute.payments === 0 ? 'No further payment is scheduled.' : `${tribute.totalCoin} coin remains scheduled.`}{goods && ` Each paid turn also brings ${goods.amount} ${goods.name}.`}{bond.missedTribute > 0 && ` Missed ${bond.missedTribute} consecutive ${bond.missedTribute === 1 ? 'payment' : 'payments'}.`}</p>
            <button disabled={blocked} aria-label={`Release ${client}`} onClick={() => issue({ type: 'releaseClient', factionId: view.factionId, clientId: bond.clientId })}>Release client</button>
          </article>;
        })}
        {view.alliances?.calls && <p>A war declared on a client brings you in as its guarantor unless an oath, binding peace, supply agreement or alliance binds you to the attacker. Your client’s peace ends that war.</p>}
      </section>}
      {incomingPatronage.map(offer => <article className="peace-offer" key={offer.id} id={offer.id} tabIndex={-1} aria-label={`Patronage offer from ${nameOf(view, offer.patronId)}`} data-testid={`patronage-offer-${offer.id}`}>
        <strong>From {nameOf(view, offer.patronId)}</strong>
        <p>They offer {offer.terms.giftCoin} coin now for a {offer.terms.termTurns}-turn oath. You keep your hearths and armies. Neither realm may attack the other while it holds.</p>
        <TributeQuote turn={view.turn} terms={offer.terms} patron={false}/>
        <OathSupport view={view} patronId={offer.patronId} sworn={false} reviewBid={reviewBid}/>
        <small>Expires on turn {offer.expiresTurn}.</small>
        {offer.acceptanceBlocker && <p className="negotiation-error" role="status">{offer.acceptanceBlocker}</p>}
        <div className="offer-responses"><button className="primary" disabled={blocked || Boolean(offer.acceptanceBlocker)} aria-label={`Accept patronage offer ${offer.id}`} onClick={() => issue({ type: 'respondClient', factionId: view.factionId, offerId: offer.id, accept: true })}>Accept patronage</button><button disabled={blocked} aria-label={`Refuse patronage offer ${offer.id}`} onClick={() => issue({ type: 'respondClient', factionId: view.factionId, offerId: offer.id, accept: false })}>Refuse</button></div>
      </article>)}
    </section>}
    {view.diplomacy.offers.length > 0 && <section className="peace-offers" data-testid="peace-offers" aria-label="Peace offers">
      <h3>Envoys at the gate</h3>
      {view.diplomacy.offers.map(offer => {
        const incoming = offer.recipientId === view.factionId;
        return <article className="peace-offer" key={offer.id} data-testid={`peace-offer-${offer.id}`}>
          <strong>{incoming ? `From ${nameOf(view, offer.proposerId)}` : `Sent to ${nameOf(view, offer.recipientId)}`}</strong>
          <p>{incoming ? 'They offer' : 'You offer'} {offer.terms.offerCoin} coin and request {offer.terms.requestCoin} coin. Peace for {offer.terms.truceTurns} turns.</p>
          <small>Expires on turn {offer.expiresTurn}. Coin changes hands on acceptance.</small>
          {offer.acceptanceBlocker && <p className="negotiation-error" id={`peace-blocker-${offer.id}`} role="status">{offer.acceptanceBlocker}</p>}
          {incoming ? <div className="offer-responses"><button className="primary" disabled={blocked || Boolean(offer.acceptanceBlocker)} aria-label={`Accept peace offer ${offer.id}`} aria-describedby={offer.acceptanceBlocker ? `peace-blocker-${offer.id}` : undefined} onClick={() => issue({ type: 'respondPeace', factionId: view.factionId, offerId: offer.id, accept: true })}>Accept offer</button><button disabled={blocked} aria-label={`Reject peace offer ${offer.id}`} onClick={() => issue({ type: 'respondPeace', factionId: view.factionId, offerId: offer.id, accept: false })}>Reject offer</button></div>
            : <p className="field-help">Awaiting a response on End turn.</p>}
        </article>;
      })}
    </section>}
    {view.diplomacy.treaties.length > 0 && <details className="peace-treaties"><summary>Peace commitments</summary>{view.diplomacy.treaties.map(treaty => <p key={treaty.id}>Peace with {nameOf(view, treaty.parties.find(id => id !== view.factionId) ?? '')} until turn {treaty.expiresTurn}.</p>)}</details>}
    {encounters.some(faction => !view.wars.includes(faction.id)) && <p className="field-help">Declaring war permits attacks on this faction’s armies and settlements. Active peace commitments prevent renewed war.</p>}
  </section>;
}
