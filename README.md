# Wobble

**Can you stand still and think?** Stand on one leg with your phone on your chest, then do it again while doing maths. Wobble shows how your steadiness changes when your brain is busy.

Built from zero at ETHChiangmai & Longevity Hackathon 2026, 26 to 27 December, by team Meawsom. There is no earlier version.

## Try it

Open **https://wobble-check.vercel.app** on a phone, stand beside a wall and tap **Start the check**. It takes about 90 seconds. On a computer, add `?sim=1` to see the flow with a simulated sensor, which is labelled on every screen.

## Why

Daily life rarely lets you give balance your full attention.

- In 40 healthy people over 50, time on one leg dropped more per decade of age (0.62 SD on the non-dominant leg) than grip (0.34 SD) or knee strength (0.26 SD). Cross-sectional ([PLOS ONE 2024](https://doi.org/10.1371/journal.pone.0310764)).
- In 1,702 people aged 51 to 75, being unable to stand on one leg for 10 seconds was associated with higher mortality, hazard ratio 1.84, 95% CI 1.23 to 2.78 ([Araujo 2022](https://doi.org/10.1136/bjsports-2021-105360)). This is an association, not a cause.
- In 30 older adults, movement from a phone held against the chest correlated moderately to strongly with a force plate in challenging stances, rho 0.42 to 0.81 ([Hsieh 2019](https://pubmed.ncbi.nlm.nih.gov/30340129/)). That was their app, not ours.

One-leg apps and phone-based dual-task studies already exist. Wobble puts the two together as a check anyone can do at home without equipment.

## How it works

1. Three rounds on the same leg: count up, take away sevens, count up again. You speak in all three, so talking is not what changes.
2. The first 3 seconds of each round are ignored and the next 12 are measured.
3. The phone's accelerometer gives the direction of gravity. We low-pass it at 3 Hz and take the RMS deviation around its average, shown in degrees of apparent tilt.
4. The maths round is compared with the average of the two counting rounds. The gap between those two, or 10% if larger, is your noise. Anything inside it is reported as no clear difference.
5. A foot touching down ends the round, through a jolt or the button. Stepping down earlier in maths than in both counting rounds is reported first.

The logic is in `core.js` and the tests in `core.test.js`.

## When Wobble is wrong, it pays

A health app usually says "for information only" and leaves you with its mistakes. Wobble puts money behind one narrow promise: **if your raised foot touches the floor between second 3 and second 15 and Wobble doesn't notice, it pays you.** The money sits in a contract, `court/src/OwnUp.sol`.

It is live on Gnosis with 2.45 xDAI locked: [contract](https://gnosisscan.io/address/0xfdc0dbcf9241cade5da6a8f835843137354f9982), [case file the jurors read](https://cdn.kleros.link/ipfs/QmXEvRu7dTL5e6eqf7M5sCixbVR1rd81JogRJkmPh2DRML), [every report and ruling](https://wobble-check.vercel.app/court.html). The court is the real Kleros one, court 21 with three jurors.

1. On the result screen you mark the moment, agree to publish that round, and send the recording with a small stake.
2. Wobble's agent (`agent.js`, `review.js`) looks again with a different test, compared with your own movement. It pays, or rejects with a reason, with nobody at a keyboard. No answer within an hour counts as yes.
3. If it rejects, you can take it to [Kleros](https://kleros.io). Jurors see the chart, both sides' words and any video. The screen shows a check number during every round, so a video can be matched to its recording.
4. If they side with you, the bond pays the bounty and your court fee, and `live()` turns false. The app asks `live()` before every check, so **step detection goes off for everyone** until a new version puts up a new bond. If it cannot ask and has no earlier answer, detection stays off and the button still works.

Saying yes costs Wobble one bounty. Wrongly saying no costs the bounty, the court fee and the feature.

| Ruling | What the contract does |
|---|---|
| 1, Wobble missed it | bounty, stake and court fee to the person, promise struck, detection off |
| 2, it did not, or it was not shown | stake to Wobble, detection stays on |
| 0, jurors refuse | stake back to the person, detection stays on |

The contract speaks ERC-792 and ERC-1497, so the court is a constructor argument. `PracticeCourt.sol` stands in for Kleros while testing, and every page then says "Practice run". The tests also file a case with the real Kleros court on a fork of Gnosis.

```
cd court && forge test                                              # contract
GNOSIS_RPC=https://rpc.gnosischain.com forge test --match-test fork # against the real court
cd .. && node --test court/path.test.mjs                            # report, answer, court, ruling, switch-off
```

## Limits

- The contract is a hackathon prototype and has not been audited. The first ruling is final.
- Someone could fake a recording. The agent refuses copies and, on real money, pays at most three reports a day on a recording alone. After that it takes a video and the jurors.
- The agent's second look uses thresholds we set by hand.

- Prototype, not validated, not a medical device. It does not diagnose, or predict falls or lifespan.
- Nobody has shown that using Wobble improves balance.
- The step-down threshold and the 10% floor are our own choices.
- Counting and sevens may still differ in how fast you speak.
- A gentle touch of the foot can go unnoticed, and two feet are steadier than one.
- Holding the phone loosely adds movement that is not sway.

## Privacy

Movement is processed in the browser. No account, no analytics. Saved results stay on the phone. A recording leaves only if you report a miss and tick the box, and then one round is public on the chain for good, without a name or location.

## Run it

No build step. The one dependency, viem, is bundled in `vendor/`. `court/deploy.mjs` puts up the contract and the bond.

```
python3 -m http.server 8000
npm test
```

Spoken lines are in `lines.js`. `tools/make_voice.py` renders them with Gemini TTS into `voice/`. If a file is missing, the phone's own voice reads the line.

Typeface: Familjen Grotesk, SIL Open Font License. Built with help from AI coding tools.
