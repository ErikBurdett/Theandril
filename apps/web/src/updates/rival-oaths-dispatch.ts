import type { Dispatch } from './types';

const packet = 'docs/development/2026-12-09-rival-oaths';

export const rivalOathsDispatch: Dispatch = {
  publication: 'published', sourceRevision: '1357f7a8d34a55766f7da5a71ba3b65acdb1046c', sequence: 24,
  id: 'rival-oaths', edition: '24', title: 'One turn before the Duskpress oath expires',
  subtitle: '9 December 2026 · Diplomacy and Unification',
  summary: 'Duskpress has one turn left under Reedbound protection. Ashen can face both realms today or court the city tomorrow. Play either choice from the same campaign.',
  topic: 'Engineering', tags: ['Diplomacy', 'Unification', 'Trade', 'City-states'],
  status: 'Reviewed checkpoint', checkpoint: 'Rival oaths · rules 83', image: 'duskpress-calendar',
  takeaways: [
    'The Victory ledger lists the next known rival client oaths to expire and takes you to each realm.',
    'A war declaration shows which allies and patrons would join, and what their entry would cost you in trade.',
    'A campaign saved after a trade partner enters the war can now be restored before the next collection.',
  ],
  sections: [
    { id: 'stand-at-duskpress', title: 'Play the eve of the oath', campaign: { path: 'updates/duskpress.theandril', label: 'Download the turn 139 Duskpress campaign' }, paragraphs: [
      'Download the campaign below and choose Import save file on the game’s opening screen. You command the Ashen Compact on turn 139. A scout can see a Duskpress army. The city has sworn itself to Reedbound Council, whose merchants currently earn four coin a turn for each of your realms. Ashen is already fighting Cinder March.',
      'Open Realm progression, choose Victory and look under Unification. Duskpress appears first, with its oath due on turn 140. Select the city to open its entry in Realm affairs. These dates come from public agreements covering realms you know. Your scout has supplied no fresh report of the town center.',
    ] },
    { id: 'choose-a-course', title: 'Fight today or send an envoy tomorrow', paragraphs: [
      'Review the declaration against Duskpress. Reedbound Council would enter as its patron. If Ashen and Reedbound are still at war at the next collection, their trade agreement ends before either side is paid. You can cancel here. Confirming brings you into two new wars. The journal records why Reedbound answered, and the unrelated Glass Tide agreement continues.',
      'To court Duskpress instead, cancel and end the turn. When the oath expires, offer forty coin up front and ask for three coin a turn over forty turns. In this campaign Duskpress signs through turn 180, pledging its hearths to Ashen. Consent depends on the city and the terms. The same position can be imported again to try the other choice.',
    ] },
    { id: 'build-a-coalition', title: 'Know whose hearths you can count', paragraphs: [
      'Coalition building begins with imperfect information. An envoy can approach a realm whose banner your scouts remember from a border. Its last reported hearths may have changed hands. A client reviewing a proposal sees how many of its own hearths it would pledge. During a public Unification bid it can trace that pledge to the oath and decide whether to withdraw.',
      'Trade gives allies and would-be enemies a reason to pay attention to one another. Under rules 83, two eligible major realms can agree to thirty turns of trade. Each receives coin according to the smaller realm’s hearth count, up to six each turn. An offer needs an answer. The first-hearth controls, Witness Stair and Drowned Causeway also join the public game in this build.',
    ] },
    { id: 'the-campaign-record', title: 'What the campaigns showed', paragraphs: [
      'The declaration and its forecast use the same rules. Across two generated positions, all 222 forecasts matched the actual orders. Older same-turn saves could fail when a trading partner had just entered a war. The loader now recognizes that brief interval before collection. The Duskpress declaration and the following round reproduce their original campaign hashes.',
      'Standard, Long and Epic twelve-realm campaigns on seed 20260905 finished on turns 213, 305 and 389. Each ended through Prosperity. Autonomous realms offered Duskpress no oath through turn 152 in the measured continuation. Learning when to contest expiring commitments remains part of the work on Unification. This checkpoint advances existing campaign, diplomacy and save goals. All fifteen 1.0 gates remain open.',
    ] },
  ],
  evidence: [
    { label: 'Playthrough, checks and scope', path: 'docs/development/prompt-reports/2026-12-09-rival-oaths.md', note: 'Two played branches, same-turn save recovery and remaining campaign work.' },
    { label: 'War review on a phone', path: `${packet}/duskpress-war-390.png`, note: 'The complete declaration and Reedbound trade warning at 390 pixels.' },
    { label: 'Generated campaign and both outcomes', path: `${packet}/capture-duskpress.ts`, note: 'Regenerate the starting position and play each course through ordinary orders.' },
    { label: 'War declarations checked against orders', path: `${packet}/forecasts.json`, note: 'All known foreign targets across two saved campaigns and 28 seats.' },
    { label: 'The restored war and next collection', path: `${packet}/war-save.json`, note: 'The restored campaign hash and the two notices that end the trade agreement.' },
    { label: 'Twelve-realm campaign measurements', path: `${packet}/pacing.json`, note: 'One seed at each pace, with winners, final states and observed backing.' },
    { label: 'Envoys beyond sight', path: 'docs/development/prompt-reports/2026-12-04-distant-envoys.md', note: 'Negotiation from either side using last-reported borders.' },
    { label: 'The first hearth and two landmarks', path: 'docs/development/prompt-reports/2026-12-03-first-hearth.md', note: 'Founding controls, approved landmark pixels and fog checks.' },
  ],
};
