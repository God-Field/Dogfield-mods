# Dogfield-mods

Mods for [Dogfield](https://github.com/God-Field/Dogfield). They use code of the game, so this repository goes into its folder, as `mods`:

```sh
git clone https://github.com/God-Field/Dogfield
cd Dogfield
npm install
git clone https://github.com/God-Field/Dogfield-mods mods
npm run server
```

The mods in [`_default/`](_default/README.md) are on from the start. The owner of a room turns the others on, and players add their modes to the menu in Settings. An own `settings.json` in this folder changes what the settings of mods start with. The [modding guide](https://github.com/God-Field/Dogfield/blob/master/docs/MODDING.md) explains all of it, and how to make a mod.

| Mod | Made of | Shows |
| --- | --- | --- |
| `poison` | Data | A curse with effects, cards, a changed original card, a setting |
| `house-rules` | Data | Rules that room owners set, with conditions |
| `stacking` | Data | Cards that can be played together, and changes to a whole group of cards |
| `bot-spawner` | Data | A card that lets bots join a battle that is going on |
| `moon-amulet` | Data and code | A card that brings a dead player back: another target for it, what bots do with it, and buttons on the names of the dead |
| `comeback` | Code | Changing which cards are dealt |
| `storm` | Data and code | An element, a guardian, a category, modes, and lightning that remembers whom it struck. In the interface: a button, a picture in battles, a waiting room, a page of the Bible |
| `_default/open-melee` | Data and code | A mode that the original once had, with a screen of its own: a list of rooms that anybody can join or watch |
| `dungeon` | Data and code | A mode for friends on one team against waves of monsters: who plays, players who join later, and a banner in battles |
| `_default/tournament` | Data and code | A mode whose room shows a bracket and opens a room for every game, games with the same luck and switched seats, and a game that opens by itself for its players when both are ready or the time is up, one chat for all of them that can also be limited to contestants or watchers, and a button in the top bar |
| `spectator` | Data and code | Watching a battle through the eyes of its players: another hand in the place of the own one, buttons on names, and settings for the dead |
| `flash-2013` | Code | The Flash version of 2013 as modes of its own: its cards, 20 HP for guardians, a new order every round, and a secret turn order that no player can read |
| `flash-extras` | Code | What else the Flash version had, on top of `flash-2013`: the rooms of Open Melee with the old rules, duels and caves with bots for coins, a lottery and a book to collect. Coins and records that the server keeps, a queue that remembers who met, giving up that ends a battle, and pages made of the old pictures |
| `starting-cards` | Code | A page to pick cards on, a choice that the server keeps for each player, and other opening hands |
| `same-luck` | Code | Replacing the random numbers of a battle, with a secret that no player can read |
| `dark-mode` | Interface | New colors, which players turn on in Settings, also for the screens of the other mods. Its test looks for words that are hard to read |
| `flash-look` | Interface | The pictures, sounds and layout of the Flash version, which players turn on in Settings: other pictures and sounds for the whole game, and a hand of another shape |
| `_default/replays` | Code | Recording every game on the server, routes and files of its own, pages with their own bars, and a battle that the mod plays by itself. [More](_default/replays/README.md) |
| `_default/save-account` | Interface | Buttons and windows in Settings, to go on with an account in another browser. No menu lists the mod, so players cannot turn it off |
| `_default/hide-original-modes` | Interface | Switches in Settings for the three original modes, like those for the modes of mods. No menu lists the mod itself |
| `_default/no-store-buttons` | Interface | The smallest one: a single line of CSS that hides the buttons to the app stores |

`bot-spawner` borrows the picture of the Spiritual Doll. The images in `storm/public/` and `poison/public/` are simple placeholders. To replace one, save the new art under the same name and size.

## Checks

In the folder of Dogfield:

```sh
npm run mods:check
npm run mods:check:browser
```

The first one checks the types and runs every `*.test.mjs`, the second one every `*.browser.mjs` with the Chromium in `CHROMIUM_PATH`. The tests of a mod are in its folder, and `all.test.mjs` plays battles with each mod and with all of them. Run both after updating Dogfield too, because its changes can break a mod.
