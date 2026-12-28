import { options, type ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect } from 'preact/hooks';
import { goBack } from '#modern/app/navigation.ts';
import { DialogHost } from '#modern/app/Shell.tsx';
import { dialog } from '#modern/app/store.ts';
import type { Battle } from '#modern/battle/battle.ts';
import { BoardView, OpeningBanner } from '#modern/battle/BoardView.tsx';
import type { Effect } from '#modern/battle/effects.ts';
import { EffectsView } from '#modern/battle/EffectsView.tsx';
import { digits } from '#modern/battle/parts.tsx';
import type { HandCard, Place } from '#modern/battle/hand.ts';
import { HandView, Tile, TradeCard } from '#modern/battle/HandView.tsx';
import { ChatLog } from '#modern/chat/ChatViews.tsx';
import { layout } from '#modern/design/layout.ts';
import { teamColors } from '#modern/design/teams.tsx';
import { after, before, Button, effect, Fit, mode, modTools, ms, paced, signal, sounds, state, wrap, type ClientMod } from '#modern/mods/api.ts';
import { GameModePrivate, GameModeTraining } from '#modern/platform.ts';
import { Entries } from '#modern/rooms/Lobby.tsx';
import { PrivateBar, UserList } from '#modern/rooms/PrivateControls.tsx';
import type { Room } from '#modern/rooms/room.ts';
import { RoomPage } from '#modern/rooms/RoomPage.tsx';
import { Home } from '#modern/screens/Home.tsx';

const mod = modTools('flash-look'), images = '/flash/assets/images', game = `${images}/component/game`;

// Pictures

/** The only cards that were drawn again since. The others still have the pictures of the Flash version. */
const cards: Record<string, string> = {
  'items/trade/exchange': 'trade/ryougae', 'items/trade/sell': 'trade/uru', 'items/trade/buy': 'trade/kau', 'items/trade/discard': 'fixed/suteru',
  'items/armor/uranus-ring': 'protector/tennou_no_yubiwa', 'items/miracles/dream': 'magic/genkaku', 'items/guardians/drop': 'assistant/morasu',
};
/** What the Flash version calls things whose names have changed. */
const oldNames: Record<string, string> = { dream: 'illusion', flash: 'glory', darkcloud: 'dark_cloud', wood: 'tree', stone: 'soil', darkness: 'dark' };
const oldName = (name: string): string => oldNames[name] ?? name;
const folders: Record<string, string> = {
  elements: 'attribute', 'curses/small': 'status/harm', 'curses/medium': 'status/harm',
  'guardians/small': 'status/assistant', 'guardians/medium': 'status/assistant', 'guardians/large': 'assistant',
};
const known = /^(fire|water|wood|stone|light|darkness|cold|fever|hell|heaven|fog|dream|flash|darkcloud|mars|mercury|jupiter|saturn|uranus|pluto|neptune|venus|earth|moon)$/;
function oldPicture(source: string): string {
  const [, folder, name] = /^\/images\/(.+)\/(.+)\.webp$/.exec(source) ?? [];
  const card = cards[`${folder}/${name}`];
  if (card) return `${images}/card/${card}.png`;
  return folder && folders[folder] && known.test(name!) ? `${game}/${folders[folder]}/${oldName(name!)}.png` : source;
}
const { vnode: previous } = options;
options.vnode = (vnode) => {
  const { src } = vnode.props as { src?: string };
  if (vnode.type === 'img' && src && mod.isOn) Object.assign(vnode.props, { src: oldPicture(src) });
  previous?.(vnode);
};

/** Words are pictures, which only exist in two languages. */
const wordFile = (name: string): string | null => {
  const language = state.language.key;
  return ['en', 'ja'].includes(language) ? `${images}/component_${language}/${name}` : null;
};
const word = (name: string): string | null => wordFile(`game/effect/${name}.png`);

/** Controls that become a picture with its words. In other languages they keep their text, on the ground that style.css gives them. */
const buttons: Record<string, string> = {
  '.back': 'offline_button', '.shell:is([data-view="private"], [data-view$="battle"]) .back': 'room/exit_button',
  '.home-form .text-submit': 'offline/login_button', '.duel .main-action': 'duel/entry_button', '.lobby-shuffle': 'freefight/team_shuffle_button',
  '.chat-badge': 'room/chat_toggle', '.chat-line.team .chat-badge': 'room/chat_toggle_selected',
  '.flash-cancel': 'alert_cancel_button',
  '.flash-users-toggle': 'room/user_list_toggle', '.flash-users-toggle[aria-pressed="true"]': 'room/user_list_toggle_selected',
};
const labels: Record<string, string> = {
  '.lobby-teams': 'freefight/entry_dialog', '.ending[data-draw="false"] > .ending-banner': 'game/winner/win', '.ending[data-draw="true"] > .ending-banner': 'game/winner/draw',
};
const wordStyle = document.head.appendChild(document.createElement('style'));
effect(() => {
  const rule = (selector: string, hidden: string, file: string) => {
    const root = `:root[data-layout="desktop"] ${selector}`;
    return `${root} { background: url("${wordFile(`${file}.png`)}") 0 0 / 100% 100% !important; } ${root} ${hidden} { visibility: hidden; }\n`;
  };
  const looks = { up: '', over: ':hover', down: ':active' };
  wordStyle.textContent = !mod.isOn || !wordFile('') ? '' : [
    ...Object.entries(buttons).flatMap(([selector, name]) => Object.entries(looks).map(([look, state]) => rule(selector + state, '> *', `${name}_${look}`))),
    ...Object.entries(labels).map(([selector, name]) => rule(selector, ':is(strong, .fit:only-child)', name)),
  ].join('');
});
const Digits = ({ kind, value }: { kind: string; value: number }) => <>
  {[...String(value)].map((digit, index) => <img key={index} src={`${game}/effect/${kind}_${digit}.png`} alt={digit} />)}
</>;

const words: Record<string, string> = { block: 'block', reflect: 'reflect', bounce: 'flick', safe: 'no_change' };
const stats = { hp: 'hp', mp: 'mp', cp: 'yen' };

/** The old picture of an effect, for those that had one. */
function oldEffect(shown: Effect) {
  const picture = (name: string | undefined, kind = 'word') => {
    const source = name && word(name);
    return source ? <div class="flash-effect" data-kind={kind} data-side={'side' in shown ? shown.side : 1}><img src={source} alt={name} /></div> : null;
  };
  switch (shown.kind) {
    case 'word': return picture(words[shown.word]);
    case 'outcome': return shown.outcome === 'darkcloud' ? null : picture(shown.outcome);
    case 'curse': return known.test(shown.curse.key) ? picture(oldName(shown.curse.key)) : null;
    case 'death': return picture('dead', 'death');
    case 'damage': {
      const kind = shown.isDark ? 'damage_dark' : 'damage', caption = word(kind);
      return <div class="flash-effect" data-kind="damage" data-side={shown.side}>
        <Digits kind={kind} value={shown.amount} />{caption && <img class="flash-caption" src={caption} alt="" />}
      </div>;
    }
    case 'stat': return shown.amount < 0 ? null : <div class="flash-effect" data-kind="stat" data-side={shown.side}>
      <img src={`${game}/effect/${stats[shown.stat]}_increase.png`} alt="" /><Digits kind={stats[shown.stat]} value={shown.amount} />
    </div>;
    default: return null;
  }
}

// The hand of 16 cards, and a row of its own for the used miracles

const COLUMNS = 8, ROWS = 2, USED_ROW = 2.06, USED_PLACES = 6;

function FlashHand({ battle }: { battle: Battle }) {
  const all = battle.hand.cards.value, usedCount = all.filter(({ place }) => place.value.from === 'end').length;
  let rows = ROWS;
  while (rows * Math.floor(COLUMNS * rows / ROWS) < all.length - usedCount) rows++;
  const columns = Math.floor(COLUMNS * rows / ROWS), scale = ROWS / rows;
  const cellOf = ({ from, index }: Place) => {
    if (from === 'start') return { index, column: index % columns, row: Math.floor(index / columns) };
    const place = usedCount - index, step = Math.min(1, (USED_PLACES - 1) / (usedCount - 1));
    return { index: rows * columns + place, column: place * step / scale, row: USED_ROW / scale };
  };
  return <section class="hand" style={{ transform: scale < 1 ? `scale(${scale})` : undefined }}>
    {[...all].sort((a: HandCard, b: HandCard) => a.key - b.key).map((card) =>
      <Tile key={card.key} battle={battle} card={card} cell={cellOf(card.place.value)} entry={card.entry && cellOf(card.entry)} />)}
  </section>;
}

/** Puts all cards back, which leaves a prayer for the OK button. */
const PrayCard = ({ battle: { command, hand } }: { battle: Battle }) => layout.value !== 'desktop' || !hand.trade.value ? null
  : <Button class="flash-pray" aria-label={state.translations.getGameText('pray')} sound={null} disabled={hand.hasWeapon}
    action={() => { if (command.chosen.value[0]) command.toggle(command.chosen.value[0]); }}><img src={`${images}/card/fixed/inoru.png`} alt="" /></Button>;

// The pages around a battle

const isListOpen = signal(true);
/** The people and the chat have places of their own, not only a line in the bar. */
const RoomPanels = ({ list, room }: { list: ComponentChildren; room: Room }) => {
  const isPlaying = room.battle.value !== null, count = room.users.value.length;
  useEffect(() => { isListOpen.value = !isPlaying; }, [isPlaying]);
  return <>
    {isListOpen.value && <section class="flash-users"><b>{countText(count)}</b>{list}</section>}
    {room.chat && <ChatLog chat={room.chat} />}
  </>;
};
const countText = (count: number) => state.translations.getPrivateText('userCount').replace('{{count}}', String(count));
const ListToggle = ({ room }: { room: Room }) => <Button class="flash-users-toggle" aria-label={countText(room.users.value.length)} aria-pressed={isListOpen.value}
  action={() => { isListOpen.value = !isListOpen.value; }}><Fit>{countText(room.users.value.length)}</Fit></Button>;

/** Whoever takes part already has the row of the battle, with what everybody starts with. */
const EntryRows = ({ room, lobby: { entries } }: Parameters<typeof Entries>[0]) => <div class="fighters">
  {entries.map((entry) => <div key={entry.userId} class="fighter" data-away={room.isAway(entry.userId)} style={teamColors(entry.team)}><div class="fighter-name wide">
    <Fit class="fighter-name-text" data-kind="person">{room.nameOf(entry.userId) ?? ''}</Fit>
    {(['hp', 'mp', 'cp'] as const).map((stat) => <span key={stat} class="fighter-stat" data-stat={stat}>
      <small>{state.translations.getGameText(stat)}</small>
      <b style={digits(startOf(stat))}>{startOf(stat)}</b>
    </span>)}
  </div></div>)}
</div>;
const startOf = (stat: 'hp' | 'mp' | 'cp'): number => ({ hp: state.rules.startingHp, mp: state.rules.startingMp, cp: state.rules.startingCp })[stat];

/** The corner under the players, where private rooms have their chat. */
const Ground = () => layout.value !== 'desktop' || mode.value?.index === GameModePrivate.index ? null
  : <section class="flash-ground">{mode.value?.index === GameModeTraining.index && <p>{mod.text('howTo')}</p>}</section>;

/** Whose answer everybody waits for. */
const Thinking = ({ battle }: { battle: Battle }) => {
  const { board, command, isOver, self } = battle, cards = board.cards.value;
  if (layout.value !== 'desktop' || isOver.value || command.phase.value) return null;
  const side = cards[board.attackSide].length ? board.targetSide : board.attackSide, fighter = board.badges.value[side]?.fighter;
  return fighter && fighter !== self && !cards[side].length ? <div class="flash-thinking" data-side={side}>{mod.text('thinking')}</div> : null;
};

/** Every window had a button to close it, and showed what is chosen. */
const Cancel = () => {
  useLayoutEffect(() => {
    const chosen = document.querySelector('.count-picker') ? parseInt(document.querySelector('.training-count')?.textContent ?? '') : document.querySelector('.tiebreak-button .gf')?.textContent;
    for (const option of document.querySelectorAll('.count-option, .tiebreak-option')) option.setAttribute('aria-pressed', String(option.textContent === String(chosen)));
  }, [dialog.value]);
  return layout.value === 'desktop' && dialog.value ? <Button class="flash-cancel" aria-label={mod.text('cancel')} sound={null} action={goBack}><Fit>{mod.text('cancel')}</Fit></Button> : null;
};

const Credits = () => layout.value === 'desktop' ? <div class="flash-credits">
  <p><b>Guuji</b>Game Design<br />Program<br />Component Image Design<br />Sound Effect</p><p><b>Itou Ami</b>Main Image Design</p>
</div> : null;

const sound = (name: string) => `/flash/assets/sounds/${name}.mp3`;

export default {
  views: [
    wrap(HandView, (Original) => (props) => layout.value === 'desktop' ? <FlashHand {...props} /> : <Original {...props} />),
    after(TradeCard, PrayCard),
    before(BoardView, Thinking),
    after(Home, Credits),
    after(RoomPage, Ground),
    after(PrivateBar, ListToggle),
    after(DialogHost, Cancel),
    wrap(UserList, (Original) => (props) => <RoomPanels list={<Original {...props} />} {...props} />),
    wrap(Entries, (Original) => (props) => layout.value === 'desktop' ? <EntryRows {...props} /> : <Original {...props} />),
    wrap(EffectsView, (Original) => ({ battle }) => <>
      {battle.effects.playing.value.map((entry) => {
        const old = oldEffect(entry.effect);
        return old ? <div key={entry.key} class="effects">{old}</div>
          : <Original key={entry.key} battle={{ effects: { playing: { value: [entry] } } } as unknown as Battle} />;
      })}
    </>),
    wrap(OpeningBanner, (Original) => () => {
      const start = word('game_start');
      return start ? <div class="flash-start">
        {[3, 2, 1].map((count, index) => <img key={count} src={`${game}/effect/game_start_${count}.png`} alt="" style={{ animationDelay: `${paced(index * ms.fast)}ms` }} />)}
        <img src={start} alt="" style={{ animationDelay: `${paced(3 * ms.fast)}ms` }} />
      </div> : <Original />;
    }),
  ],
  sounds: {
    [sounds.addCurse]: sound('harm_add'), [sounds.addItem]: sound('card'), [sounds.alert]: sound('alert'), [sounds.attackByGuardian]: sound('assistant'),
    [sounds.attackDyingly]: sound('dying_attack'), [sounds.attractDanger]: sound('mortar'), [sounds.block]: sound('block'), [sounds.boostCp]: sound('yen_increase'),
    [sounds.boostHp]: sound('hp_increase'), [sounds.boostMp]: sound('mp_increase'), [sounds.bounce]: sound('flick'), [sounds.cancelItem]: sound('card'),
    [sounds.click]: sound('button_down'), [sounds.command]: sound('button_down'), [sounds.counterAttack]: sound('counter'), [sounds.dealDamage]: sound('damage'),
    [sounds.dealDarkDamage]: sound('damage_dark'), [sounds.die]: sound('dead'), [sounds.disease]: sound('disease'), [sounds.drawGame]: sound('game_draw'),
    [sounds.dream]: sound('illusion_item'), [sounds.exchange]: sound('exchange'), [sounds.gift]: sound('open_cover'), [sounds.hit]: sound('hit'),
    [sounds.makeEntry]: sound('entry_down'), [sounds.miss]: sound('miss'), [sounds.moveCp]: sound('yen_absorb'), [sounds.phenomenon]: sound('mystery'),
    [sounds.reference]: sound('book_tab_down'), [sounds.reflect]: sound('reflect'), [sounds.removeCurses]: sound('harm_remove'), [sounds.removeGuardian]: sound('assistant_remove'),
    [sounds.removeItems]: sound('item_remove'), [sounds.revive]: sound('revive'), [sounds.safe]: sound('no_change'), [sounds.selectItem]: sound('card'),
    [sounds.selfCurse]: sound('defense_harm'), [sounds.setGuardian]: sound('assistant_add'), [sounds.startGame]: sound('game_start'), [sounds.startTurn]: sound('client_turn'),
    [sounds.targetPlayer]: sound('target'), [sounds.upgradeDisease]: sound('worse'), [sounds.upgradeHeaven]: sound('seizure'), [sounds.winGame]: sound('game_win'),
  },
} satisfies ClientMod;
