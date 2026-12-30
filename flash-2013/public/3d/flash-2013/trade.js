// Exchange, Sell and Buy: a thick coin in a steel rim, with its sign on both sides.
const curve = (p, n = 5) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, [a, b, c] = p; return [a[0] * (1 - t) ** 2 + 2 * b[0] * t * (1 - t) + c[0] * t * t, a[1] * (1 - t) ** 2 + 2 * b[1] * t * (1 - t) + c[1] * t * t]; });
const rect = (l, t, r, b) => [[l, t], [r, t], [r, b], [l, b]];
// The strokes of the signs, in the pixels of the picture. A list whose first entry is a list of lists has holes.
const both = { // 両
  strokes: [
    [[19.8, 21], [61, 21], [61, 27], [43.6, 27], [43.6, 29.4], [59.6, 29.4], [59.6, 58], [57, 61.2], [51.6, 61.2], [49, 55.2], [52.8, 55.2], [52.8, 35.2], [43.6, 35.2], [43.6, 48], [37, 48], [37, 35.2], [28.4, 35.2], [28.4, 61.2], [21.6, 61.2], [21.6, 29.4], [37, 29.4], [37, 27], [19.8, 27]],
    [[29.6, 37.4], [35.2, 37.4], [35.2, 48.6], [45.6, 48.6], [45.6, 37.4], [51.4, 37.4], [51.4, 53.8], [36, 53.8], [36, 56], [29.6, 56]],
  ],
};
const sell = { // 売
  strokes: [
    [[19.4, 21.2], [37, 21.2], [37, 19], [43.6, 19], [43.6, 21.2], [61.2, 21.2], [61.2, 27], [43.6, 27], [43.6, 29.2], [57.6, 29.2], [57.6, 34.4], [23.2, 34.4], [23.2, 29.2], [37, 29.2], [37, 27], [19.4, 27]],
    [[20, 36], [61, 36], [61, 47.6], [54.4, 47.6], [54.4, 41.8], [26.8, 41.8], [26.8, 47.6], [20, 47.6]],
    [[31.4, 43], [38.4, 43], ...curve([[38, 48], [36, 59], [24, 62]]), [20, 56], ...curve([[24, 55], [31, 52.4], [31.2, 46]])],
    [[41.2, 43], [48, 43], [48, 54], [54.4, 54], [54.8, 49], [61.8, 51.2], ...curve([[61, 57], [59.6, 61], [55, 61.2]]), [45, 61.2], [41.2, 57]],
  ],
};
const buy = { // 買
  strokes: [
    [rect(21, 20.4, 59, 31), rect(27.8, 24.6, 32, 26.6), rect(38, 24.6, 42.2, 26.6), rect(48.4, 24.6, 52.6, 26.6)],
    [rect(24.8, 32.6, 55.6, 52.8), rect(31, 36.4, 49.4, 38.2), rect(31, 41.4, 49.4, 43.2), rect(31, 46.4, 49.4, 48.2)],
    [[25, 54.2], [31, 54.2], [35, 53.8], [38, 55.6], ...curve([[36, 58], [31, 61.4], [24.4, 62]]), [20, 56]],
    [[55.4, 54.2], [49.4, 54.2], [45.4, 53.8], [42.4, 55.6], ...curve([[44.4, 58], [49.4, 61.4], [56, 62]]), [61.2, 56]],
  ],
};
const coin = ({ strokes }, { dish, deep, sign }) => k => {
  const steel = { shine: .9, lit: .5, uv: (x, y) => [40 + x, 40 + y] };
  k.frame([0, 0, 0], [40, 40, 0]);
  /* the rim, with a groove round its edge */ k.lathe([0, 0, -6], [0, 0, 6], [[0, 28.6], [.02, 30.6], [.16, 34], [.36, 34.4], [.44, 33.6], [.56, 33.6], [.64, 34.4], [.84, 34], [.98, 30.6], [1, 28.6]], { sides: 36, ...steel });
  for (const s of [1, -1]) {
    k.lathe([0, 0, s * 5], [0, 0, s * 5.9], [[0, 28.9], [1, 28.6]], { sides: 36, color: deep, shine: .6 });
    /* the dish bulges a little */ k.lathe([0, 0, s * 6], [0, 0, s * 7.2], [[0, 28.3], [.4, 22], [.8, 12], [1, 3]], { sides: 30, color: dish, shine: .9, grain: .5, fade: [.72, 1.25] });
    /* the sign reads the right way from both sides */
    for (const stroke of strokes) { const l = Array.isArray(stroke[0][0]) ? stroke : [stroke], to = p => p.map(([x, y]) => [(x - 40) * s, y - 40, s * 8]), [edge, ...holes] = l.map(to); for (const [w, z, o] of [[1, 0, { color: deep, shine: .3 }], [0, .8, { color: sign, shine: .55, fade: [1.06, .9] }]]) k.slab(edge.map(([x, y]) => [x + w * .7 * s, y + w * .8, s * (7.4 + z)]), w ? 1.6 : 3, { bevel: w ? .1 : .7, holes, grain: .35, ...o }); }
  }
  k.points([0, -34, 0], [0, 34, 0]);
};
export default () => ({
  c2: { like: 'trade/exchange', model: coin(both, { dish: '#a89a20', deep: '#5c5410', sign: '#f8f490' }) },
  c3: { like: 'trade/sell', model: coin(sell, { dish: '#0a8a88', deep: '#04444c', sign: '#d8eef2' }) },
  c4: { like: 'trade/buy', model: coin(buy, { dish: '#c478a4', deep: '#70385c', sign: '#fbd8e4' }) },
});
