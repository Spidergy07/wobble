# Wobble

**Can you stand still and think?** Stand on one leg with your phone on your chest, then do it again while doing maths. Wobble shows how much steadiness you lose when your brain is busy.

Built from zero at ETHChiangmai & Longevity Hackathon 2026, 26 to 27 December, by team Meawsom. There is no earlier version.

## Try it

Open the site on a phone, stand beside a wall and tap **Start the check**. It takes about 90 seconds. On a computer, add `?sim=1` to see the flow with a simulated sensor, which is labelled on every screen.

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

## Limits

- Prototype, not validated, not a medical device. It does not diagnose, or predict falls or lifespan.
- Nobody has shown that using Wobble improves balance.
- The step-down threshold and the 10% floor are our own choices.
- Counting and sevens may still differ in how fast you speak.
- A gentle touch of the foot can go unnoticed, and two feet are steadier than one.
- Holding the phone loosely adds movement that is not sway.

## Privacy

Movement is processed in the browser. No account, no server, no analytics. Saved results stay on the phone.

## Run it

No build step and no dependencies.

```
python3 -m http.server 8000
npm test
```

Spoken lines are in `lines.js`. `tools/make_voice.py` renders them with Gemini TTS into `voice/`. If a file is missing, the phone's own voice reads the line.

Typeface: Familjen Grotesk, SIL Open Font License. Built with help from AI coding tools.
