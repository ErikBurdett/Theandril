import { useState } from 'react';
import { BIOME_NAMES } from '@theandril/mapgen';
import type { ArmyView, FirstHearthSite, Observation } from '@theandril/sim';
import { yieldText } from './land-text';

interface Props {
  army: ArmyView;
  growth: Observation['growth'];
  name: string;
  setName: (name: string) => void;
  busy: boolean;
  site?: FirstHearthSite;
  found: (plot?: number) => void;
  scout?: { name: string; select: () => void };
}

export function FoundingForm({ army, growth, name, setName, busy, site, found, scout }: Props) {
  const [selected, setSelected] = useState<number>();
  const plot = site?.plots.find(item => item.cell === selected) ?? site?.plots[0];
  const blocker = army.firstHearthSite?.blocker ?? growth?.founding.blocker;
  return <form className="found-form" onSubmit={event => { event.preventDefault(); if (!blocker) found(plot?.cell); }}>
    {site && <section className="founding-land" aria-label="Founding site">
      <h4>{BIOME_NAMES[site.center.biome]} · Hex {site.center.cell}</h4>
      <p>The center provides {yieldText(site.center.total)} each turn without a worker.</p>
      {Object.values(site.center.affinity).some(Boolean) && <p>Your culture contributes {yieldText(site.center.affinity)} here.</p>}
      {plot ? <><label>First household plot<select value={plot.cell} onChange={event => setSelected(Number(event.target.value))}>
        {site.plots.map(item => <option key={item.cell} value={item.cell}>{item.direction[0]!.toUpperCase() + item.direction.slice(1)} · {BIOME_NAMES[item.biome]} · {yieldText(item.total)}</option>)}
      </select></label>
        <p data-testid="first-household-yield">Assign a household to hex {plot.cell} after founding for {yieldText(plot.total)} per turn.
          {Object.values(plot.affinity).some(Boolean) && <> Includes {yieldText(plot.affinity)} from your culture.</>}</p>
      </> : <p>No visible neighboring plot is available for the first household.</p>}
    </section>}
    <label>Settlement name<input value={name} maxLength={40} required onChange={event => setName(event.target.value)}/></label>
    {(!site || army.formations.length > 1) && <p className="field-help">One caravan formation becomes a settlement here. Any escorts remain, spend their remaining movement, and pause their travel order.</p>}
    {growth && <p className="field-help">Founding supplies: {growth.founding.coinCost} coin · realm upkeep rises by {growth.founding.additionalUpkeep} coin / turn.</p>}
    {blocker && <p className="land-blocker">{blocker}</p>}
    <div className={site ? 'founding-choices' : undefined}>
      <button className="primary wide" type="submit" disabled={busy || Boolean(blocker) || growth?.founding.canAfford === false}>Found settlement</button>
      {scout && <button type="button" className="wide" disabled={busy} onClick={scout.select}>Scout with {scout.name}</button>}
    </div>
  </form>;
}
