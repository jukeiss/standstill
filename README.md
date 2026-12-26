# Standstill

**Catch the fake phone tower.** Police can buy vans that pretend to be phone towers and pull in every phone nearby. Standstill finds them with a $30 hotspot, because real towers don't drive.

### [Open Standstill](https://jukeiss.github.io/standstill/)

[![A model city with a black van pretending to be a phone tower](docs/home.jpg)](https://jukeiss.github.io/standstill/)

## How to use it

1. **[Set up the hotspot](https://jukeiss.github.io/standstill/setup.html).** Buy one, put in any SIM card, and paste one line on a computer. You only do this once.
2. **[Take it with you](https://jukeiss.github.io/standstill/trips.html).** Press Start on your phone and go about your day.
3. **[Check for vans](https://jukeiss.github.io/standstill/trips.html).** Add the hotspot's file. If a tower moved, you'll see where it was and when.

No hotspot yet? Press "Try it with a sample", or drive the van yourself on the front page and see how long you last.

![A result: one tower was in two places 21 minutes apart](docs/answer.jpg)

## How it works

Every phone tower sends out an ID number. The hotspot writes down each ID it hears and how far away it could be, and your phone writes down where you were. That puts the tower inside a circle.

A real tower stays put, so there's one spot that fits every circle. If no spot fits, the tower moved.

## How good is it?

These numbers come from a simulated city. **Nobody has tried it on a real van yet.**

| Test | Result |
| --- | --- |
| Honest towers wrongly accused | 0 of 4,331 |
| Van following you, caught in one trip | 40 of 40 |
| Van driving its own way, caught in one trip | 8 of 40 |
| The same vans after five days of trips | 40 of 40 |
| Parked van, noticed on a route you'd recorded before | 59 of 60 |

What it can't do:

- It can't block a van. It only tells you one is there.
- It misses a van that only uses 5G.
- A van that changes its ID as it drives looks like several towers, so it can slip through.
- A tower that moved isn't always police. Trains, ships and phone companies use mobile towers too.
- "No tower moved" doesn't mean you're safe.

## Your privacy

Your trips stay in your browser, on your device. The site has no server, no accounts and no tracking. The only outside thing it can load is OpenStreetMap's street pictures, and only after you press "Show streets".

Only put Rayhunter on a hotspot you own. The setup scripts are short, so you can read them first: [setup.sh](site/setup.sh) and [setup.ps1](site/setup.ps1).

## Run it yourself

There's nothing to build. With Node 22 or newer:

```bash
npm start        # opens the site at http://localhost:8137 (needs Python 3)
npm test         # reader, detector and setup tests
npm run test:site   # clicks through the site in a hidden Chrome
```

## Thanks

- [Rayhunter](https://github.com/EFForg/rayhunter) by the EFF does the listening. Standstill reads its recordings and isn't made or endorsed by the EFF.
- [The video that started this](https://www.youtube.com/watch?v=VpL1e-FJuvI), by Moreno Diz.
- [three.js](https://threejs.org) (MIT) and the [Archivo](https://github.com/Omnibus-Type/Archivo) font (OFL).

Free to use, change and share under the [GPL-3.0](LICENSE).
