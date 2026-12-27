import { options } from 'preact';
import type { Battle } from '#modern/battle/battle.ts';
import { OpeningBanner } from '#modern/battle/BoardView.tsx';
import type { Effect } from '#modern/battle/effects.ts';
import { EffectsView } from '#modern/battle/EffectsView.tsx';
import type { HandCard, Place } from '#modern/battle/hand.ts';
import { HandView, Tile, TradeCard } from '#modern/battle/HandView.tsx';
import { layout } from '#modern/design/layout.ts';
import { after, Button, modTools, ms, paced, sounds, state, wrap, type ClientMod } from '#modern/mods/api.ts';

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
const word = (name: string): string | null => {
  const language = state.language.key;
  return ['en', 'ja'].includes(language) ? `${images}/component_${language}/game/effect/${name}.png` : null;
};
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

const sound = (name: string) => `/flash/assets/sounds/${name}.mp3`;

export default {
  views: [
    wrap(HandView, (Original) => (props) => layout.value === 'desktop' ? <FlashHand {...props} /> : <Original {...props} />),
    after(TradeCard, PrayCard),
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
