# hello-world
First repository

Because someone has to create the software to power Newt's #MoonBase. 

So here it is.

![A MoonBase colony at night, with lit habitats, greenhouses and smelters](docs/screenshot.png)

## Play

Open `index.html` in a browser. There is nothing to install or build.

Grow the base from 100 settlers to 13,000 residents, the number Newt Gingrich
proposed for a lunar colony to petition for statehood.

- Ice mines supply water. Electrolyzers and greenhouses turn it into oxygen and food.
- The sun shines for 14 days, then sets for 14. Store power in batteries, build
  reactors, or put solar arrays on the peaks that are always lit.
- A shuttle lands every 7 days. Settlers join if there are free homes and enough supplies.
- Watch for meteorites, solar flares and moonquakes.

| Key | Action |
| --- | --- |
| 1 to 9 | Choose a building |
| Arrows, Enter | Move around the map, build or select |
| Space | Pause or resume |
| Esc | Cancel |

The game saves in your browser after every day and every change.

## Code

| File | Purpose |
| --- | --- |
| `src/engine.js` | The simulation and all balance numbers. No browser code. |
| `src/render.js` | Draws the map on a canvas |
| `src/ui.js` | Input, panels, saving and the game loop |
| `test/bot.js` | A simple automatic player, used to check that the game can be won |

Run the tests with `npm test` (Node 20 or later).
