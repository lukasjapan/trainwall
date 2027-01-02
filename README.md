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
- There are lakes and forests. Track crosses lakes on bridges, and forests make room for houses.
- Every season has its own life (`nature.js`): blossom, butterflies, ducklings and a rainbow in spring; sailing boats, parasols, sunflowers and fireflies in summer; coloured leaves, pumpkins, mushrooms and geese in autumn; frozen lakes with skaters, snowmen, woolly hats and fairy lights in winter.
- The buttons at the top left bring the next season and switch between day and night.
- Houses, shops, a school, a castle and more appear as you build. They hop aside for new track.
- The ring in the day and night button is a timer that always runs: it fills up once by day and once by night, then the next season comes. A tap on the button switches and starts the timer again. A day lasts 150 seconds and a night about a minute (`DAY_TIME`, `FEST_TIME` and friends at the top of `night.js`).
- People walk, cycle, ride kick scooters and drive cars between the houses, and wait for passing trains (`folk.js`). Aeroplanes and helicopters fly over (`air.js`).
- Tap trains, people, cars, aircraft, houses, mountains and the duck. Tap the grass to plant something.
- A small jazz band plays along. Drawing plays the solo, new houses and trains fall in on the beat, and a bigger town brings in more of the band. The note button turns the music off.
- The round arrow clears everything (tracks, trains, buildings) and starts a new land by day. The season stays.
- To keep phones cool it paints 30 pictures a second, and 60 only while a finger draws.

## Code

Plain HTML and canvas in `public/`, with no dependencies. `art.js` is how things look, `sound.js` is the jazz band and all sounds, `night.js` is the length of the day and the lights, `game.js` is the world and the rules. To run it, open `public/index.html`. `app.webmanifest` and `icon.png` are for adding it to a home screen, where it opens full screen.

## Big screen and phones

**Switched off for now.** Add `?phones` to the address to use it, or set `PHONES` to `true` in `link.js`.

Open the page on the big screen first: it finds no other game in the house and simply starts. Every further device on
the same Wi-Fi is asked whether to **draw from here** (the phone becomes a pad, a small map of the big screen),
**watch**, or **start here instead**. The latest screen wins, and connected devices move over to it.

`public/link.js` does this over WebRTC. The public [PeerJS](https://peerjs.com/) server passes on the handshake; drawing
and video go directly between the devices. The shared id is a hash of a fixed secret and the home internet address, so
it does not work across mobile data, a VPN or iCloud Private Relay. If the server is out of reach, the game runs alone.

## The artifact version with wishes

`artifact/` turns the game into a Claude artifact with a microphone button: say a wish in any language ("a dinosaur running") and Claude writes it into the running game. It uses the Claude plan of whoever plays. `node artifact/build.mjs <folder>` puts the files together from `public/`; `artifact/plugins.js` is the plugin interface every wish is written against (where a thing lives, looks, weather, speeds, events), `artifact/api.js` describes it for Claude, and `artifact/wish.js` asks, listens and shows the buttons. The page needs the capabilities `sample`, `speech`, `dictation` and `ui`. A wish goes with its piece of land behind the horizon, or with a tap on its icon; all are gone after a reload or "start again".
