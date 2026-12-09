# The AI-watch chronicle journey's victory turn under rules 83

`tests/gameplay/chronicles.spec.ts` pins the turn on which the generated
AI-watch campaign (seed 20260905, tiny, short pace, four realms) ends: 57
under rules 78 through 82. Under rules 83 it ends on **53**.

[replay-watch-campaign.ts](replay-watch-campaign.ts) replays the campaign
headlessly with the worker's planning loop, rules 82 against current
([output](chronicle-replay.txt)): rules 82 ends on 57, rules 83 on 53, and
the first of 970 commands to differ is the 59th, on turn 7, where a realm
of the age now offers a trade agreement on its seat's turn of the cycle
and the batch's order shifts from there; the agreement that follows pays
both realms a coin a turn, and the campaign with its Prosperity completes
four turns sooner. Every command before it is identical. The pin now reads
53 and names this note; no assertion was weakened and no timeout changed.
