# Replays

The server keeps every finished game of all modes but Flash. Everybody with an account can watch them, from the button Replays in the menu or after a battle. Those who played can download the file, which "Open file" in the list plays again. A game with mods needs the same mods to be loaded.

The mod is on because it is in `mods/default`. With `MODS=storm` only what is named is loaded, so add it: `MODS=storm,replays`. Players can hide its buttons in Settings, and their games are still recorded.

## On the server

Replays are in `replays/` beside the saved state (`DATA_DIR`): one compressed file for each finished game with every update that the clients received, and `index.jsonl` for the list. Games that go on are in `replays/running/`, so they survive a restart, and nobody can watch them. A file has the names of the players but no account IDs, and nothing that mods keep secret; which accounts played is only in the index. `REPLAY_DAYS` limits how long they are kept.

- `server.ts` records what `RoomService` publishes, answers `mod.query('list')` and adds the route `GET /api/replays/<id>`. It does not use `extendRooms`, which would make every room one with mods, without the engine and the bot player of `SERVER_PLUGIN`.
- `store.ts` has the files.

## In the interface

- `recording.ts` checks a file and puts the rules of its game in place.
- `watching.ts` lets the battle of the game show a recording. It hands in the updates as if they came from the server, and moves the hand of the watched player, which no event describes. It only uses what `Battle` and its parts offer to everybody, so `npm run typecheck` notices when something of that changes.
- `replay.ts` moves through a recording. All waits in a battle are animations, so their playback rate is the speed of the replay, and 0 pauses it.
- `ReplayList.tsx` and `ReplayPage.tsx` are the pages.

`server/tests/replays.test.mjs`, `modern/tests/replay.test.mjs` and `modern/tests/replays.mjs` test it. The second one watches whole games as every player and compares each moment with what the server knew. Run them after changes to battles.
