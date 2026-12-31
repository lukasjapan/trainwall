# trainwall

Draw railway tracks with your fingers and a little town grows around them.
Live at https://trainwall.pages.dev

Inspired by the idea of the interactive wall "電車とつくるまち" at the Romancecar
Museum in Ebina. All graphics, sounds and code here are our own.

## How it plays

- The land rolls away from you all the time: it slows down and shrinks towards the top, then sinks behind the horizon. New land comes in at the bottom.
- Drag anywhere to lay track. A train follows your finger. Several fingers or people can draw at once.
- Join two track ends to make a longer railway, or bring the ends together for a loop.
- Mountains get tunnels and the river gets bridges.
- Houses, shops, a school, a castle and more appear as you build. They hop aside for new track.
- The ring around the sun fills up as you draw: evening, then a night with fireworks, then the next season. A day lasts at least 100 seconds and a night about a minute (`DAY_TIME`, `FEST_TIME` and friends at the top of `night.js`).
- Tap trains, houses, mountains and the duck. Tap the grass to plant something.
- Hold the top-left button for one second to start a new land.

## Code

Plain HTML and canvas in `public/`, with no dependencies. `art.js` is how things look and sound, `night.js` is the length of the day and the lights, `game.js` is the world and the rules. To run it, open `public/index.html`.
