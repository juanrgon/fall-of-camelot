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

## Duel a friend

Choose **Duel a friend**, then copy or share the invitation link. You can switch apps to send it. Return to the same browser tab after sharing. Your friend opens the link and chooses **Join duel**. Both players press **Ready** to start the countdown.

Each player starts with 100 HP, a sword and one flask. There are no heirlooms or blessings in these fights. Each player sees themselves as Arthur and their friend as the armored knight. A shared referee decides hits and dodges. Both players can choose **Rematch** to keep score in the same room.

Invitations are for two players and expire after 15 minutes if unused. Either player can switch tabs or apps for up to 15 minutes. Return to the same tab to resume after a countdown. **Cancel** or **Leave** closes the room. Friend duels do not affect solo saves, unlocks or records.

## Run locally

With Node.js 22.12+ and npm installed:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite in a browser with WebGL 2. Run `npm test` for the tests or `npm run build` to build the static site in `dist/`.

To test multiplayer, run this in a second terminal and open the invitation in another browser:

```sh
npx wrangler dev --local --port 49111 --var LOCAL:yes
```

The local game uses `ws://127.0.0.1:49111`. For a separate deployment, set `ORIGIN` in `wrangler.jsonc` to the game’s HTTPS origin, deploy the Worker and build the frontend with `VITE_DUEL_URL` set to its `wss://` origin. Each room lives in one Cloudflare Durable Object. Lobby reservations, paused fights and rematch scores expire automatically.

## Credits

Built with [Three.js](https://threejs.org/) and [Vite](https://vite.dev/). See [asset credits](public/credits.txt) for the models, animations, textures, and fonts.
