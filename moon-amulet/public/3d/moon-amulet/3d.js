// The sister of the Sun Amulet, in silver and violet: a stone with a moon on it, held by two twisted cords.
// For the 3D client; docs/MODS.md there explains the format.
const D = Math.PI / 180;
export default ({ parts: { line, mix } }) => ({
  cards: {
    'moon-amulet': {
      model: k => {
        const silver = { color: '#b4b6be', shine: .95, grain: .7 }, light = { color: '#d4d6de', shine: .95, grain: .5 }, lead = { color: '#565a6c', shine: .5 };
        k.blade([[30.5, 12], [34, 6.5], [40, 5.5], [47, 6.5], [50, 12], [56.5, 16], [58.5, 21], [61, 28], [63.5, 35], [61, 46], [55, 58], [49, 69], [45, 72.5], [35, 72.5], [30, 68], [24, 57], [19, 46], [16.5, 36], [19, 28], [21, 21], [23.5, 16]], [[40, 16], [40, 40], [40, 62]], 9.4, { ...silver, flat: true });
        for (const s of [1, -1]) for (const [x, y, rx, ry, a] of [[21.5, 36, 3.6, 7.6, 0], [59, 34, 3.6, 7.6, 0], [40, 10.6, 8.4, 3.8, 0], [27, 55, 3, 7, -.42], [53, 58, 3.2, 6.4, .42], [29, 18, 3.4, 4.6, .5], [51, 18, 3.4, 4.6, -.5], [35, 69, 2.6, 3.6, -.3], [46, 69, 2.6, 3.6, .3]]) k.ball(x, y, [rx, ry, 2.6], { z: 2.2 * s, spin: [0, 0, a], ...light, detail: 1 });
        for (const s of [1, -1]) {
          const z = v => v * s, drop = [[40, 21], [47, 23], [52, 28.5], [54, 36], [53, 43], [48.6, 53], [44, 63], [40, 72.4], [36, 63], [31.4, 53], [27, 43], [26, 36], [28, 28.5], [33, 23]].map(([x, y]) => [x, y, z(4)]), edge = [...drop, drop[0]].map(([x, y]) => [x, y, z(4.7)]);
          k.puff(drop, 5, { spacing: 7, color: '#4434a4', shine: .95, grain: 1 }); line(k, edge, .95, light);
          /* its rim is toothed towards the enamel */ edge.slice(0, -1).forEach((p, i) => { const q = edge[i + 1]; for (let n = 0; n < 2; n++) { const c = mix(p, q, (n + .5) / 2), l = Math.hypot(c[0] - 40, c[1] - 40); if (c[1] < 60) k.ball(c[0] + (40 - c[0]) / l * 1.5, c[1] + (40 - c[1]) / l * 1.5, .85, { z: z(5.6), detail: -1, ...light }); } });
          k.ball(37, 26.4, [5, 1.8, .9], { z: z(6.3), color: '#9488ec', shine: 1, grain: .3, spin: [0, 0, -.35] });
          /* night in a ring, and the face of the moon in its crescent */ k.lathe([40, 39.5, z(5.4)], [40, 39.5, z(8.2)], [[0, 9], [.6, 9], [1, 7.6]], { sides: 20, ...silver }); k.ring(40, 39.5, 8.3, 1.15, { z: z(8.2), segments: 22, sides: 5, ...light }); k.ball(38.6, 39.5, [6.6, 7.2, 2.8], { z: z(8), detail: 2, color: '#1c1668', shine: 1, grain: .6 }); k.ball(36.2, 36.6, [1.9, 1.3, .8], { z: z(10.2), color: '#8c84e8', shine: 1 });
          const arc = (r, x, a, b) => Array.from({ length: 11 }, (_, i) => { const t = (a + (b - a) * i / 10) * D; return [x + Math.sin(t) * r, 39.5 - Math.cos(t) * r, z(9.4)]; }); k.slab([...arc(7.6, 40, 4, 176), ...arc(7.2, 36.6, 148, 32)], 2.8, { bevel: .9, ...light });
          k.tube([[44.6, 37.4, z(10.8)], [43.4, 40, z(11.7)], [44.6, 41, z(10.8)]], [.6, 1.1, .5], { sides: 5, ...light }); k.ball(45.4, 37.2, [.95, .55, .5], { z: z(10.9), ...lead }); line(k, [[43.8, 43.2, z(10.7)], [45, 43.6, z(10.8)], [46, 42.8, z(10.6)]], [.25, .5, .25], lead);
          /* twisted cords up to the shoulders, and the thorn below */ for (const m of [1, -1]) { const p = [[40 + m * 7.4, 34.6, z(8.6)], [40 + m * 11, 28.6, z(8)], [40 + m * 15, 21.6, z(5.6)], [40 + m * 18, 15.4, z(2.4)]]; for (let i = 0; i <= 13; i++) { const u = i / 13 * 3, j = Math.min(2, Math.floor(u)), c = mix(p[j], p[j + 1], u - j); k.ball(c[0], c[1], [1.5, 1.25, 1.5], { z: c[2], spin: [0, 0, m * 1.1], detail: 0, ...(i % 2 ? light : { ...silver, color: '#9a98b4' }) }); } }
          line(k, [[40, 48, z(7.4)], [40, 53, z(7.4)], [40, 62, z(6.8)], [40, 71, z(5)], [40, 76, z(1)]], [.5, 1.5, 1.3, .8, .1], light);
        }
        k.points([40, 6], [40, 72]);
      },
    },
  },
});
