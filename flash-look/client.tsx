import { createContext, options, type ComponentChildren } from 'preact';
import { useContext, useEffect, useLayoutEffect } from 'preact/hooks';
import { goBack } from '#modern/app/navigation.ts';
import { DialogHost } from '#modern/app/Shell.tsx';
import { dialog } from '#modern/app/store.ts';
import type { Battle } from '#modern/battle/battle.ts';
import { Gauge } from '#modern/battle/BattlePage.tsx';
import { BoardView, OpeningBanner, PanelView } from '#modern/battle/BoardView.tsx';
import { ExchangeControls } from '#modern/battle/CommandViews.tsx';
import { damageMs, darkDamageMs, type Effect } from '#modern/battle/effects.ts';
import { EffectsView } from '#modern/battle/EffectsView.tsx';
import { digits, StatBar } from '#modern/battle/parts.tsx';
import type { Panel } from '#modern/battle/panels.ts';
import type { HandCard, Place } from '#modern/battle/hand.ts';
import { HandView, Tile, TradeCard } from '#modern/battle/HandView.tsx';
import type { Fighter } from '#modern/battle/fighters.ts';
import { FighterRow, NameRow, StatRow } from '#modern/battle/RosterView.tsx';
import { Elements } from '#modern/bible/Explanations.tsx';
import { ChatLog } from '#modern/chat/ChatViews.tsx';
import { guardianImage } from '#modern/design/artwork.ts';
import { layout } from '#modern/design/layout.ts';
import { teamColors } from '#modern/design/teams.tsx';
import { after, before, Button, effect, Fit, mode, modTools, ms, paced, signal, sounds, state, wrap, type ClientMod } from '#modern/mods/api.ts';
import { CurseDarkcloud, curseTextColor, GameModePrivate, GameModeTraining, isModOn, type Curse } from '#modern/platform.ts';
import { Entries } from '#modern/rooms/Lobby.tsx';
import { PrivateBar, UserList } from '#modern/rooms/PrivateControls.tsx';
import type { Room } from '#modern/rooms/room.ts';
import { RoomPage } from '#modern/rooms/RoomPage.tsx';
import { Home } from '#modern/screens/Home.tsx';

const mod = modTools('flash-look'), images = '/flash/assets/images', game = `${images}/component/game`;
/** Tells the styles of other mods, such as Dark mode, that the look is on. */
effect(() => { document.documentElement.toggleAttribute('data-flash-look', mod.isOn); });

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
  '.home-form .text-submit': 'offline/login_button', '.duel .main-action': 'duel/entry_button', '.lobby-shuffle': 'freefight/team_shuffle_button', '.open-rooms .new-room': 'freefight/room_create_button',
  '.chat-badge': 'room/chat_toggle', '.chat-line.team .chat-badge': 'room/chat_toggle_selected',
  '.flash-cancel': 'alert_cancel_button', '.offer-choice[data-buying="true"]': 'game/buy/do_button', '.offer-choice[data-buying="false"]': 'game/buy/do_not_button',
  '.flash-users-toggle': 'room/user_list_toggle', '.flash-users-toggle[aria-pressed="true"]': 'room/user_list_toggle_selected',
};
const labels: Record<string, string> = {
  '.lobby-teams': 'freefight/entry_dialog', '.ending[data-draw="false"] > .ending-banner': 'game/winner/win', '.ending[data-draw="true"] > .ending-banner': 'game/winner/draw',
};
const wordStyle = document.head.appendChild(document.createElement('style'));
effect(() => {
  /** Until the first file is loaded, the next one shows. */
  const rule = (selector: string, hidden: string, ...files: string[]) => {
    const root = `:root[data-layout="desktop"] ${selector}`;
    return `${root} { background: ${files.map((file) => `url("${wordFile(`${file}.png`)}") 0 0 / 100% 100%`).join()} !important; } ${root} ${hidden} { opacity: 0; }\n`;
  };
  const looks = { up: '', over: ':hover', down: '[data-held]' };
  wordStyle.textContent = !mod.isOn || !wordFile('') ? '' : [
    ...Object.entries(buttons).flatMap(([selector, name]) => Object.entries(looks).map(([look, state]) => rule(selector + state, '> *', `${name}_${look}`, `${name}_up`))),
    // The pictures have their own shapes, and one for each look.
    ...Object.keys(buttons).map((selector) => `:root[data-layout="desktop"] ${selector} { border-radius: 0; clip-path: none; } :root[data-layout="desktop"] ${selector}::before { content: none; }\n`),
    ...Object.entries(labels).map(([selector, name]) => rule(selector, ':is(strong, .fit:only-child)', name)),
    rule('.lobby-shuffle:disabled', '> *', 'freefight/team_shuffle_button_disabled'),
    // These pictures have their own edges, and the arrow is not a rectangle.
    ':root[data-layout="desktop"] :is(.open-rooms .new-room, .lobby .lobby-shuffle) { border: 0; }',
    ':root[data-layout="desktop"] .lobby .lobby-shuffle { opacity: 1 !important; }',
  ].join('');
});
/** The buttons of the teams, in the order of the page. */
const teamStyle = document.head.appendChild(document.createElement('style'));
effect(() => {
  const looks = { up: '', over: ':hover:not(:disabled)', down: '[data-held]:not(:disabled)' };
  const isDesktop = layout.value === 'desktop', folder = `${images}/component/freefight/entry_toggle`;
  if (!isDesktop) looks.over = '[data-never]';
  const places = ['.lobby-side:first-child .team-button', ...[2, 3, 4, 5].map((place) => `.lobby-side:last-child .team-button:nth-child(${place})`)];
  // The panel of the original has holes for the shapes. Phones have no panel, so every button brings its piece of it.
  const hole = (team: number) => isDesktop ? '' : `, url("${images}/component_en/freefight/entry_dialog.png") ${team ? 35.366 + 19.512 * (team - 1) : 35.366}% ${team ? 50 : 5}% / 685.714% 385.714%`;
  teamStyle.textContent = !mod.isOn ? '' : places.flatMap((place, team) => ['', '_selected'].flatMap((selected) => Object.entries(looks).map(([look, state]) =>
    `:root[data-layout] ${place}${selected && '[aria-pressed="true"]'}${state} { background: url("${folder}/${team ? `team${team}` : 'single'}${selected}_${look}.png") 0 0 / 100% 100%${hole(team)}; }`))).join('\n');
});
const Digits = ({ kind, value }: { kind: string; value: number }) => <>
  {[...String(value)].map((digit, index) => <img key={index} decoding="sync" src={`${game}/effect/${kind}_${digit}.png`} alt={digit} />)}
</>;

const stats = { hp: 'hp', mp: 'mp', cp: 'yen' };
/** The colors of the words that never had a picture, and of all words in other languages. */
const inks: Record<string, string> = {
  block: '#22aa22', bounce: '#ffcc22', reflect: '#ff44aa', hit: '#ff6666', die: '#ff3300', pray: '#33bb99', poor: '#ee5577', redraw: '#ffaa33', upgradeHeaven: '#dd0000', damage: '#666666',
};
const Word = ({ file, text, ink = 'white' }: { file?: string; text: string; ink?: string }) => {
  const source = file && word(file);
  return source ? <img decoding="sync" src={source} alt={text} /> : <Fit class="flash-word" style={{ color: ink }}>{text}</Fit>;
};
const effectWord = (key: string, file?: string) => <Word file={file} text={state.translations.getEffectsText(key)} ink={inks[key]} />;
const curseWord = (curse: Curse) => <Word file={known.test(curse.key) ? oldName(curse.key) : undefined} text={state.translations.getCurseNamesText(curse.key)} ink={curseTextColor(curse) ?? undefined} />;
/** Something that moves on its side of the board. style.css tells how. */
const Move = ({ name, children, ...rest }: { name: string; children: ComponentChildren; style?: Record<string, string | number> }) => <div class="flash-move" data-move={name} {...rest}>{children}</div>;
const files: Record<string, string> = { block: 'block', reflect: 'reflect', bounce: 'flick', safe: 'no_change' };

/** Every effect as the Flash version showed it, except for those that only move a card. */
function oldEffect(shown: Effect): ComponentChildren {
  switch (shown.kind) {
    case 'word': return <Move name={shown.word}>{effectWord(shown.word, files[shown.word])}</Move>;
    case 'outcome': return <Move name={shown.outcome}>{shown.outcome === 'darkcloud' ? curseWord(CurseDarkcloud) : effectWord(shown.outcome, shown.outcome)}</Move>;
    case 'damage': {
      const kind = shown.isDark ? 'damage_dark' : 'damage', duration = `${paced((shown.isDark ? darkDamageMs : damageMs).fall)}ms`;
      return <>
        <div class="flash-window" data-window={kind}><Move name={kind} style={{ animationDuration: duration }}><Digits kind={kind} value={shown.amount} /></Move></div>
        <div class="flash-move flash-caption" data-move={`${kind}-caption`} style={{ animationDelay: duration }}>{effectWord('damage', kind)}</div>
      </>;
    }
    case 'stat': return <Move name="stat">
      {shown.amount < 0 ? <Word text={state.translations.getEffectsText(shown.stat).replace(/{{.*}}/, String(shown.amount))} />
        : <><img src={`${game}/effect/${stats[shown.stat]}_increase.png`} alt="" /><Digits kind={stats[shown.stat]} value={shown.amount} /></>}
    </Move>;
    case 'coins': return <Move name={!shown.hasItem ? 'coins' : shown.from === shown.to ? 'coins-back' : 'coins-below'} style={{ '--from-x': shown.from - shown.to }}>
      <img src={`${game}/effect/yen.png`} alt="¥" /><Digits kind="yen" value={shown.amount} />
    </Move>;
    case 'curse': return <div class="flash-window" data-window="curse"><Move name="curse">{curseWord(shown.curse)}</Move></div>;
    case 'disease': return <Move name="disease">{curseWord(shown.curse)}</Move>;
    case 'disease-worse': return <>
      <div class="flash-window" data-window="before"><Move name={shown.isMoving ? 'before' : 'still'}>{curseWord(shown.before)}</Move></div>
      {shown.isMoving && <div class="flash-window" data-window="after"><Move name="after">{curseWord(shown.after)}</Move></div>}
    </>;
    case 'heaven': return shown.isOpen ? <>
      <Move name="opens">{effectWord('upgradeHeaven', 'seizure')}</Move>
      <Move name="upper">{curseWord(shown.curse)}</Move><Move name="lower">{curseWord(shown.curse)}</Move>
    </> : <Move name="still">{curseWord(shown.curse)}</Move>;
    case 'curses-removed': return shown.curses.map((curse, index) => <Move key={curse.key} name="removed" style={{ animationDelay: `${paced(index * ms.normal)}ms, ${paced((index + 1) * ms.normal)}ms` }}>
      {curseWord(curse)}<Word file="harm_remove" text={mod.text('removed')} />
    </Move>);
    case 'guardian': return <div class="flash-window" data-window="guardian"><Move name={shown.move}><img src={guardianImage(shown.guardian, 'large')} alt="" /></Move></div>;
    case 'confusion': return <Move name="confusion">{effectWord('confusion', 'illusion')}</Move>;
    case 'redraw': return <Move name="redraw">{effectWord('redraw')}</Move>;
    case 'death': return <Move name="death">{effectWord('die', 'dead')}</Move>;
    default: return null;
  }
}

/** The pictures have to be there when their effect starts, so they stay in memory. */
let kept: HTMLImageElement[] = [];
const preload = () => { kept = [
  ...['damage', 'damage_dark', 'hp', 'mp', 'yen'].flatMap((kind) => Array.from({ length: 10 }, (_, digit) => `${kind}_${digit}`)), 'hp_increase', 'mp_increase', 'yen_increase', 'yen',
].map((name) => `${game}/effect/${name}.png`).concat(
  'block reflect flick no_change hit miss damage damage_dark dead cold fever hell heaven seizure fog glory illusion dark_cloud harm_remove game_win game_draw'.split(' ').flatMap((name) => word(name) ?? []),
).map((src) => Object.assign(new Image(), { src })); };

/** How a battle ends, before the list of its winners. */
const GameOver = ({ battle }: { battle: Battle }) => {
  useEffect(preload, []);
  const ending = battle.board.ending.value, source = word(ending?.winners.length ? 'game_win' : 'game_draw');
  return ending && source ? <div class="flash-over"><img src={source} alt="" /></div> : null;
};

/** What an exchange starts from. */
const ExchangeStart = ({ battle: { command, self } }: { battle: Battle }) => layout.value !== 'desktop' || !command.exchange.value || !self ? null
  : <div class="fx-exchange"><StatBar team={self.team} values={self.stats.value} /><i class="icon" /></div>;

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
const EntryRows = ({ room, lobby: { entries } }: Parameters<typeof Entries>[0]) => <div class="fighters" style={{ '--u': `${Math.min(1, 9 / entries.length)}px` }}>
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
  : <section class="flash-ground">{mode.value?.index === GameModeTraining.index && <>
    <p>{mod.text('howTo')}</p><u>{mod.text('elements')}</u><div class="flash-elements"><Elements /></div>
  </>}</section>;

/** The sum left out how often an attack hits, which its card tells. */
function withoutHitRate(panel: Panel): Panel {
  if (panel.kind !== 'attack' || !panel.items[0]) return panel;
  const [first, ...others] = panel.items;
  return { ...panel, hitRate: 0, items: [Object.create(first, { hitRate: { value: 0 } }), ...others] };
}

/** Whose turn an event started, until the battle has a new state that tells it. */
const turn = signal<{ state: unknown; id: number } | null>(null);
/** Turns go by the order of the room, so who comes later still has one in this round. The rules of 2013 have an order of their own, and mark the players themselves. */
function isWaiting(battle: Battle, fighter: Fighter): boolean {
  const state = battle.shown.value, current = turn.value?.state === state ? turn.value.id : state?.attackTurnPlayerId;
  return !isModOn('flash-2013') && !battle.isOver.value && current !== undefined && !fighter.dead.value && !fighter.isHidden && fighter.id > current;
}

/** For the names, which do not know the battle. style.css gives the players with this mark a bright one. */
const Waiting = createContext(false);

/** Whose answer everybody waits for. */
const Thinking = ({ battle }: { battle: Battle }) => {
  const { board, command, isOver, self } = battle, cards = board.cards.value;
  if (isOver.value || command.phase.value) return null;
  const side = cards[board.attackSide].length ? board.targetSide : board.attackSide, fighter = board.badges.value[side]?.fighter;
  return fighter && fighter !== self && !cards[side].length ? <div class="flash-thinking" data-side={side}><span>{mod.text('thinking')}</span></div> : null;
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

/** Sounds that the game has no name for. A browser refuses them before the first click on the page. */
function playOld(name: string): void {
  if (state.isMuted) return;
  const audio = new Audio(sound(name));
  audio.volume = state.volume / 100;
  audio.play().catch(() => {});
}
type ButtonProps = Parameters<typeof Button>[0];
/** What the names of the sounds of a button start with: one when the pointer reaches it, and one when it is pressed. */
const soundOf = ({ class: name = '', ...props }: ButtonProps): string => /\bteam-button\b/.test(name) ? 'entry_toggle'
  : /\bmain-action\b/.test(name) && !/\b(lobby-shuffle|reset-button)\b/.test(name) ? 'entry'
  : /\bbible-category\b/.test(name) ? 'book_tab' : 'aria-pressed' in props ? 'toggle' : 'button';
/** Cards and names had no sound to reach them, and the volume was one slider. */
const silent = /\b(fighter-aim|moon-aim|flash-pray|bible-tile|picker-card|volume-bar)\b/;
const pressSounds = ['entry_toggle', 'entry', 'toggle'];
function soundingButton(props: ButtonProps): ButtonProps {
  const kind = soundOf(props), { action, disabled, class: name = '' } = props;
  return {
    ...props,
    ...props.sound === undefined && props.type !== 'submit' && pressSounds.includes(kind) && { sound: null, action: () => { playOld(`${kind}_down`); return action?.(); } },
    ...!silent.test(name) && { onPointerEnter: ({ pointerType }: PointerEvent) => {
      if (pointerType === 'mouse' && layout.peek() === 'desktop' && !disabled) playOld(`${kind === 'toggle' ? 'button' : kind}_over`);
    } },
  };
}

export default {
  views: [
    wrap(HandView, (Original) => (props) => layout.value === 'desktop' ? <FlashHand {...props} /> : <Original {...props} />),
    after(TradeCard, PrayCard),
    wrap(Button, (Original) => (props) => <Original {...soundingButton(props)} />),
    wrap(PanelView, (Original) => ({ panel, ...props }) => <Original {...props} panel={layout.value === 'desktop' ? withoutHitRate(panel) : panel} />),
    wrap(Gauge, (Original) => (props) => <div class="flash-gauge" data-phase={props.battle.command.phase.value ?? undefined}><Original {...props} /></div>),
    before(BoardView, Thinking),
    after(BoardView, GameOver),
    before(ExchangeControls, ExchangeStart),
    wrap(FighterRow, (Original) => (props) => <Waiting.Provider value={isWaiting(props.battle, props.fighter)}><Original {...props} /></Waiting.Provider>),
    wrap(NameRow, (Original) => ({ children, ...props }) => <Original {...props}>{children}{useContext(Waiting) && <i class="flash-waiting" />}</Original>),
    wrap(StatRow, (Original) => (props) => <div class="flash-row" data-weak={props.fighter.stats.value.hp < 10}><Original {...props} /></div>),
    after(Home, Credits),
    after(RoomPage, Ground),
    after(PrivateBar, ListToggle),
    after(DialogHost, Cancel),
    wrap(UserList, (Original) => (props) => <RoomPanels list={<Original {...props} />} {...props} />),
    wrap(Entries, (Original) => (props) => layout.value === 'desktop' ? <EntryRows {...props} /> : <Original {...props} />),
    wrap(EffectsView, (Original) => ({ battle }) => <>
      {battle.effects.playing.value.map((entry) => {
        const old = oldEffect(entry.effect), side = 'side' in entry.effect ? entry.effect.side : 'to' in entry.effect ? entry.effect.to : entry.effect.kind === 'outcome' ? 1 : 0;
        return old ? <div key={entry.key} class="effects"><div class="flash-effect" data-side={side}>{old}</div></div>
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
  events: {
    advanceGF: (event, battle, next) => {
      turn.value = { state: battle.shown.peek(), id: event.playerId };
      return next();
    },
  },
  sounds: {
    [sounds.addCurse]: sound('harm_add'), [sounds.addItem]: sound('card'), [sounds.alert]: sound('alert'), [sounds.attackByGuardian]: sound('assistant'),
    [sounds.attackDyingly]: sound('dying_attack'), [sounds.attractDanger]: sound('mortar'), [sounds.block]: sound('block'), [sounds.boostCp]: sound('yen_increase'),
    [sounds.boostHp]: sound('hp_increase'), [sounds.boostMp]: sound('mp_increase'), [sounds.bounce]: sound('flick'), [sounds.cancelItem]: sound('card'),
    [sounds.click]: sound('button_down'), [sounds.command]: sound('button_down'), [sounds.counterAttack]: sound('counter'), [sounds.dealDamage]: sound('damage'),
    [sounds.dealDarkDamage]: sound('damage_dark'), [sounds.die]: sound('dead'), [sounds.disease]: sound('disease'), [sounds.drawGame]: sound('game_draw'),
    [sounds.dream]: sound('illusion_item'), [sounds.exchange]: sound('exchange'), [sounds.gift]: sound('open_cover'), [sounds.hit]: sound('hit'),
    [sounds.makeEntry]: sound('target'), [sounds.miss]: sound('miss'), [sounds.moveCp]: sound('yen_absorb'), [sounds.phenomenon]: sound('mystery'),
    [sounds.reference]: sound('book_tab_down'), [sounds.reflect]: sound('reflect'), [sounds.removeCurses]: sound('harm_remove'), [sounds.removeGuardian]: sound('assistant_remove'),
    [sounds.removeItems]: sound('item_remove'), [sounds.revive]: sound('revive'), [sounds.safe]: sound('no_change'), [sounds.selectItem]: sound('card'),
    [sounds.selfCurse]: sound('defense_harm'), [sounds.setGuardian]: sound('assistant_add'), [sounds.startGame]: sound('game_start'), [sounds.startTurn]: sound('client_turn'),
    [sounds.targetPlayer]: sound('target'), [sounds.upgradeDisease]: sound('worse'), [sounds.upgradeHeaven]: sound('seizure'), [sounds.winGame]: sound('game_win'),
  },
} satisfies ClientMod;
