import type {ClientHooks, ClientMod} from '../../src/mods';
import {asMap} from '../../src/shared/collections';
import {allCurses} from '../../src/domain/enums';
import {duration} from '../../src/ui/theme';

const royalePlayers = 3;

export default (mod: ClientMod): ClientHooks => ({
  battleEvents: {
    async 'storm:strike'(event, {page}) {
      const flash = document.createElement('div');
      flash.className = 'storm-flash';
      flash.textContent = mod.text('strike', {name: page.playerRoster.requirePlayer(event.playerId).name});
      page.effects.domElement.append(flash);
      mod.play('storm-strike');
      try {
        await page.animateAsync(duration.slow);
      } finally {
        flash.remove();
      }
    },

    'storm:grounded'(event, {page}) {
      const curse = allCurses.find(curse => curse.key === 'static')!;
      page.playerRoster.requirePlayer(event.playerId).removeStatusEffect(curse);
    },
  },

  biblePages: {
    records: {
      title: () => mod.text('records'),
      async render(element) {
        element.classList.add('storm-records');
        const wins = document.createElement('p');
        element.append(wins);
        const record = await mod.playerData();
        wins.textContent = mod.text('wins', {count: Number(record.get('wins') ?? 0)});
      },
    },
  },

  modes: {
    'storm-royale': {
      lobby({lobby, element, mobile}) {
        for (const view of [element, mobile]) {
          const names = lobby.users.map(user => {
            const name = document.createElement('li');
            name.textContent = user.displayName;
            return name;
          });
          const title = document.createElement('strong');
          title.textContent = mod.text('waiting', {count: names.length, players: royalePlayers});
          view.className = 'storm-queue';
          view.replaceChildren(title, ...names);
        }
      },
    },
  },

  room({app, room, game, data}) {
    if (room.mode.key !== 'thunderstorm' || !room.gamePage || !game) return;
    const page = room.gamePage.domElement;
    const player = game.players.find(player => player.userId === app.userId);
    const state = asMap(asMap(asMap(data.get('game')).get('mods')).get('storm'));
    const called = state.get('called') as number[] | undefined;
    const usable = player && !player.dead && !game.isOver && !called?.includes(player.id);
    let button = page.querySelector<HTMLButtonElement>('.storm-call');
    if (!usable) {
      button?.remove();
      return;
    }
    if (!button) {
      button = document.createElement('button');
      button.className = 'storm-call';
      button.textContent = mod.text('call');
      button.addEventListener('click', () => {
        button!.disabled = true;
        // On success the next room update removes the button.
        mod.action(room, 'call').catch(() => { button!.disabled = false; });
      });
      page.append(button);
    }
    button.hidden = game.attack !== null || game.attackTurnPlayerId !== player.id;
  },
});
