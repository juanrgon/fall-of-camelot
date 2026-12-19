# Fall of Camelot

Fall of Camelot is a vibe-coded game about King Arthur’s last stand. Fight an endless series of duels in a ruined courtyard, choose a blessing after every victory, and face Mordred every fourth fight.

**[Play in your browser](https://fall-of-camelot.vercel.app/)** on mobile or desktop.

## How to play

Arthur always faces his opponent. Circle a knight as he raises his weapon, dodge the swing, then strike before he can turn. Watch the green stamina bar: if you spend it all attacking, you won’t have enough left to dodge.

| Action | Touch | Keyboard and mouse |
| --- | --- | --- |
| Approach or retreat | Drag the left stick up or down | W / S or ↑ / ↓ |
| Strafe | Drag the stick sideways | A / D or ← / → |
| Slash | Tap the sword | J or left click |
| Heavy blow | Tap the heavy blade | K or right click |
| Dodge | Aim with the stick and tap the curved arrow | Space |
| Heal | Tap the flask | F |

Health, flasks, and blessings carry over between duels. Death ends the run, but lifetime kills unlock heirlooms you can equip on future runs. Progress is saved in your browser.

## Run locally

With Node.js 22.12+ and npm installed:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite in a browser with WebGL 2. Run `npm test` for the tests or `npm run build` to build the static site in `dist/`.

## Credits

Built with [Three.js](https://threejs.org/) and [Vite](https://vite.dev/). See [asset credits](public/credits.txt) for the models, animations, textures, and fonts.
