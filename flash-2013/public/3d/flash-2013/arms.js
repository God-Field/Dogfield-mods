// Fists, spears, axes, whips, a staff and the slingshot. Most lie flat in the picture and take their colours from it; see blades.js.
const D = Math.PI / 180;
export default ({ THREE, mesh, material, white, parts: { line, gem, stone, surface, plate, smooth, mix, tongue } }) => ({
  c25: { attack: 'punch', model: k => { // Steel Knuckle
    k.frame([8, 10, -39], [40, 38, 0]);
    const c = Math.cos(39 * D), n = Math.sin(39 * D), steel = { shine: .7, lit: .6, uv: (x, y) => [40 + x * .88 * c - y * .95 * n, 38 + x * .88 * n + y * .95 * c] }, dark = { color: '#56585c', shine: .8, grain: .7 }, coal = { color: '#2e3034', shine: .6 };
    const back = [[-30, 13, 10], [-20, 16, 12.4], [-6, 17, 12.4], [6, 17.4, 11], [13, 17, 10]], s = surface(back, 2.6), d = s.deg;
    k.hull(back, { sides: 20, square: 2.6, ...steel });
    /* the round cuff, dark, with a rolled edge, and dark inside */ k.hull([[-35, 14.6, 11.4], [-32, 16.6, 13.4], [-24, 17.6, 14], [-17, 17.8, 13.8]], { sides: 20, square: 2.6, thick: 2.4, ...dark, fade: [.8, 1.15], warp: (x, y, z) => [x, y > -20 && z > 0 ? y - 5 * Math.max(0, 1 - Math.abs(x) / 12) : y, z] }); k.hull([[-33.6, 12.6, 9.6], [-28, 12, 9]], { sides: 16, square: 2.6, color: '#121316', lit: .4 });
    /* white rays round a wheel */ for (let i = 0; i < 8; i++) { const a = (i * 45 + 22) * D, w = 15 * D, at = (r, b) => [Math.sin(a + b) * r * 1.05, -6 - Math.cos(a + b) * r, 0], far = i > 1 && i < 6 ? 13 : 17; k.blade([at(8, -w * 1.6), at(far, 0), at(8, w * 1.6)], [at(7, 0), at(far - 1, 0)], 5, { warp: (x, y, z) => s.on(x, y, z + .4), color: '#f0f1f3', shine: .8, grain: .4, flat: true }); }
    const z = s.at(0, -6)[2]; k.lathe([0, -6, z - 2], [0, -6, z + 1.6], [[0, 10], [.7, 9.4], [1, 8]], { sides: 22, color: '#85878c', shine: .8 }); k.ring(0, -6, 7.4, 1.6, { z: z + 2, segments: 20, ...coal }); k.ball(0, -6, [5.8, 5.8, 2], { z: z + 1, color: '#d4d6da', shine: .9, detail: 2 }); for (let i = 0; i < 6; i++) k.ball(Math.sin(i * 60 * D) * 4.2, -6 - Math.cos(i * 60 * D) * 4.2, 1.1, { z: z + 2.4, ...coal, detail: 0 }); stone(k, [0, -6, z + 2.6], 2, dark);
    /* four long plates over the fingers, which end in dark round tips */
    [27, 30, 29, 25].forEach((l, i) => { const x = (i - 1.5) * 8.6; k.tube([[x * .7, 1, 8.4], [x * .92, 9, 9.4], [x, l - 8, 7.4], [x * 1.03, l, 4]], [3.4, 4.5, 4.8, 4.2], { sides: 8, ...steel }); k.tube([[x * 1.02, l - 1.6, 4], [x * 1.05, l + 3.2, 1.4], [x * 1.04, l + 6, -2.6], [x * 1.02, l + 4, -7]], [4.5, 4.7, 4.3, 2.6], { sides: 8, ...dark, fade: [1.3, .7] }); k.tube([[x * .95, 7, -4], [x, l - 6, -5], [x * 1.02, l + 3, -7]], [4.4, 4.6, 3], { sides: 7, ...dark }); });
    /* the thumb, and steel over the wrist below */ k.tube([[-14, -8, 1], [-20.6, 0, 3], [-21, 9, 4]], [4.6, 4.8, 3], { sides: 7, ...dark, color: '#74767a' }); for (const m of [1, -1]) plate(k, s, [[d(112) * m, -14], [d(180) * m, -14], [d(180) * m, 9], [d(116) * m, 9]], 2.6, dark);
    k.points([0, 34, 0], [0, -28, 0]);
  } },
  c28: { // Adult Slingshot: the band is drawn back, away from whom it hits
    model: k => {
      k.frame([4, 40, 0], [20, 44, 0]);
      const steel = { color: '#8c94ac', shine: .95, grain: .5 }, gold = { color: '#f0d840', shine: .9 }, amber = { color: '#d87a1c', shine: .6 }, band = { color: '#8c8478', shine: .5 };
      k.lathe([0, -14, 0], [3, 32, 0], [[0, 4.6], [.08, 3.6], [.5, 3.3], [.94, 3.5], [1, 2.6]], { sides: 10, color: '#d8b4cc', shine: .9, grain: .5, fade: [.95, 1.12] }); k.ball(0, -15, [4.6, 4.4, 4], { color: '#c090b4', shine: .8, detail: 1 });
      for (const m of [1, -1]) { const top = [m * 17, -32, 0]; k.tube([[m * 1.6, -15, 0], [m * 9, -23.6, 0], [m * 15, -30, 0]], [3.6, 3, 2.9], { sides: 9, ...steel, color: '#a0a4b0', fade: [.8, 1.2] }); k.tube([[m * 14, -29, 0], [m * 18, -33.4, 0]], [3.3, 3], { sides: 9, ...steel, color: '#4c5470' }); k.ball(m * 18, -33.4, 3, { ...steel, color: '#4c5470' });
        /* golden studs hold bands of amber */ stone(k, [m * 14.6, -28.8, 2.4], 1.8, gold); stone(k, [m * 6, -20, 2.4], 1.8, gold);
        line(k, [[m * 14.6, -28.6, 2], [m * 12.6, -26, 9], [m * 8, -23, 13]], [1.5, 2, 1.2], { ...amber, sides: 5 }); line(k, [[m * 6, -20, 2], [m * 8, -20.6, 8], [m * 8, -23, 13]], [1.5, 2, 1.2], { ...amber, sides: 5 }); stone(k, [m * 8, -23, 13], 2.2, gold); stone(k, [m * 12, -25.4, 9.6], 1.4, gold); void top; }
      k.part('band'); for (const m of [1, -1]) { line(k, [[m * 8, -23, 13], [m * 6, -28, 40], [m * 3.4, -34, 70]], .8, band); } line(k, [[-3.6, -34, 70], [-2.6, -34, 74.6], [0, -34, 76], [2.6, -34, 74.6], [3.6, -34, 70]], [1.2, 2.4, 2.6, 2.4, 1.2], { color: '#7c3c20', shine: .3, sides: 4 });
      k.part('shot'); k.ball(0, -34, 5, { z: 70.4, color: '#f8d858', shine: 1, detail: 2 }); k.part();
      k.points([0, -28, -8], [0, -30, 60]);
    },
    attack: async a => { // it is drawn back once more and let go
      const V = (...p) => new THREE.Vector3(...p), up = V(0, 1, 0), parts = a.model?.userData.parts ?? {}, start = a.thing.position.clone(), gold = material(a.env, white(), { color: '#f8d858', shine: 1, lit: .7 }), skin = material(a.env, white(), { color: '#a49a88', lit: .6 }), across = V().crossVectors(up, a.forward);
      const stand = a.from.clone().addScaledVector(a.forward, 1.3).setY(a.from.y + .9), size = a.thing.scale.x, turn = new THREE.Quaternion(), was = a.thing.quaternion.clone(); { const m = a.model, o = a.thing; const tip = m ? m.userData.tip.clone().sub(m.userData.grip).normalize() : V(1, 0, 0); if (m) tip.applyQuaternion(m.quaternion); turn.setFromUnitVectors(tip, a.forward); void o; }
      await a.tween(.3, k => { const u = k * k * (3 - 2 * k); a.thing.position.lerpVectors(start, stand, u); a.thing.quaternion.slerpQuaternions(was, turn, u); a.thing.scale.setScalar(size * (1 + u * .35)); }); for (const n of ['band', 'shot']) if (parts[n]) parts[n].visible = false;
      const ball = a.add(mesh(new THREE.IcosahedronGeometry(.3, 2), gold)), cords = [1, -1].map(() => a.add(mesh(new THREE.CylinderGeometry(.05, .05, 1, 5), skin))), fork = s => stand.clone().addScaledVector(across, s * .55).setY(stand.y + .75), rest = stand.clone().setY(stand.y + .75);
      const cord = p => cords.forEach((c, i) => { const q = fork(i ? -1 : 1), d = p.clone().sub(q), l = d.length() || .01; c.position.copy(q).addScaledVector(d, .5); c.quaternion.setFromUnitVectors(up, d.divideScalar(l)); c.scale.y = l; });
      await a.tween(.38, k => { const u = 1 - (1 - k) ** 2; ball.position.copy(rest).addScaledVector(a.forward, -1.9 * u).add(V(0, Math.sin(k * 70) * .03 * k, 0)); cord(ball.position); });
      const from = ball.position.clone(), to = a.how === 'miss' ? a.to.clone().addScaledVector(a.forward, 5) : a.to; void a.tween(.4, k => cord(rest.clone().addScaledVector(a.forward, Math.cos(k * 40) * .5 * (1 - k)))).catch(() => {});
      await a.tween(.2, k => { ball.position.lerpVectors(from, to, k); ball.position.y += Math.sin(k * Math.PI) * .5; }); a.land(); if (a.how !== 'miss') { a.flash(a.to, '#ffe890', 4); a.burst(a.to, '#f8d858', 14, 5); }
      if (a.how === 'stop' || a.how === 'safe') { const p = ball.position.clone(); await a.tween(.35, k => { ball.position.copy(p).addScaledVector(a.forward, -k * 2.4); ball.position.y += Math.sin(k * 2.4) * 1.2 - k * k * 2; }); } ball.visible = false; await a.wait(.12);
    },
  },
  c31: { attack: 'thrust', model: k => { // Spear of Defense
    const silver = { color: '#d8d4d4', shine: .95, grain: .5 };
    k.blade([[3, 3], [9, 7.2], [16.6, 15], [13.4, 17.6], [7, 11.4]], [[3.6, 3.8], [14, 15.4]], 4, { shine: .9, flat: true });
    /* a red stone in a silver setting full of holes */ k.ball(21, 21.4, [4.9, 4.9, 5.4], { layer: 2, shine: 1, detail: 2 }); for (const s of [1, -1]) { k.ring(21, 21.4, 5.8, 1.3, { z: s * 2.2, ...silver, segments: 18 }); for (const [p, r] of [[[[15, 15.4], [13.4, 19.4], [15.4, 25.4], [19.6, 28.4], [25, 29.6]], [1.3, 1.9, 1.5, 1.4, .6]], [[[15, 15.4], [19.4, 13.2], [25, 15.6], [28, 20], [29.6, 25]], [1.3, 1.9, 1.5, 1.4, .6]], [[[23, 26.4], [26, 29], [30, 30], [32.6, 33]], [.9, 1.2, 1.3, 1]], [[[26.4, 23], [29, 26], [30, 30]], [.9, 1.2, .8]], [[[25.4, 25.6], [28, 28]], [1.2, 1.5]], [[[22.6, 28.6], [23.4, 31.4], [27, 31]], [.8, 1, .4]], [[[28.4, 22.4], [31.2, 23.2], [31, 27]], [.8, 1, .4]]]) line(k, p.map(([x, y]) => [x, y, s * 1.6]), r, { ...silver, sides: 5 }); }
    k.lathe([13.8, 14.2], [17.4, 17.8], [[0, 1.6], [.4, 3], [1, 2.2]], silver); k.lathe([28, 28], [34, 34], [[0, 2], [.5, 3.1], [.7, 2.2], [.85, 3], [1, 2.4]], { ...silver, sides: 9 });
    k.lathe([33, 33], [66, 65.4], [[0, 2.1], [1, 2.1]], { layer: 1, sides: 9, shine: .7 }); k.lathe([65, 64.4], [77.4, 76.8], [[0, 2.2], [.04, 2.9], [.1, 2.4], [.8, 2.5], [.88, 3], [1, 1.6]], { layer: 2, sides: 9, shine: .8 });
    k.points([3.4, 3.4], [58, 57.4]);
  } },
  c52: { attack: 'ray', model: k => { // Cosmic Rod: a shell full of stars
    const pink = { shine: .7 }, coat = { shine: .7, grain: .4 }, blue = '#4c94c8';
    const spin = Array.from({ length: 27 }, (_, i) => { const t = i / 26, a = (35 + t * 640) * D, r = 11.6 * (1 - t) ** .8 + 1.2; return [15.6 + Math.cos(a) * r * .96, 17.2 + Math.sin(a) * r, 0]; }), wide = spin.map((_, i) => 2.6 * (1 - i / 26) ** .7 + 1);
    k.tube(spin.slice(0, 16), wide.slice(0, 16), { sides: 8, color: '#e0a4bc', ...coat, fade: [1.12, .8] }); k.tube(spin.slice(15), wide.slice(15), { sides: 7, color: '#f4c4d8', ...coat });
    /* night behind the winding, and little worlds in it */ k.lathe([15.2, 17, -.4], [15.2, 17, .4], [[0, 8.8], [.5, 9.4], [1, 8.8]], { sides: 16, color: '#3c1c60', shine: .9 });
    for (const s of [1, -1]) { gem(k, 12.8, 13.6, [3.1, 3.1], '#7cb8e4', { z: s * 2.6, rim: .6, gold: '#c890a8', high: 3 }); for (const [x, y, r] of [[17.8, 12.4, 1.2], [20.8, 16.4, 1.3], [11, 18, 1.3], [11.6, 21, 1.1], [20.6, 20.4, 1]]) k.ball(x, y, r, { z: s * 2, color: blue, shine: 1, detail: 0 }); }
    for (const [x, y, r = 2] of [[2.6, 5.4, 2.6], [12, 3], [19, 5.6], [24, 9.6], [27.6, 14.6], [2.2, 15.4], [19, 30.4, 2.4], [6, 24]]) { const d = Math.hypot(x - 15.6, y - 17.2), q = [15.6 + (x - 15.6) / d * 10, 17.2 + (y - 17.2) / d * 10.4]; tongue(k, [...q, 0], [x, y, 0], r, { color: '#f6e4dc', shine: .7, sides: 5 }); }
    for (const s of [1, -1]) for (const a of [0, 60, 120, 200, 260, 320]) tongue(k, [15.6 + Math.cos(a * D) * 10.6, 17.2 + Math.sin(a * D) * 11, s * 1.6], [15.6 + Math.cos(a * D) * 13, 17.2 + Math.sin(a * D) * 13.4, s * 6], 1.5, { color: '#f6e4dc', shine: .7, sides: 4 });
    k.lathe([22.6, 24.4], [49, 47.6], [[0, 3.4], [.14, 2.8], [.3, 2.2], [1, 2.1]], { layer: 1, sides: 9, ...pink }); k.lathe([47, 45.8], [52, 50.4], [[0, 1.8], [.2, 3], [.5, 2.4], [.8, 3.2], [1, 2.2]], { layer: 2, sides: 9, ...pink });
    /* the grip is fluted */ k.lathe([50, 48.6], [72.4, 69.4], [[0, 2.2], [.3, 2.8], [.75, 3.4], [.92, 3], [1, 2]], { layer: 1, sides: 9, ...pink }); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, n = [.68, -.73], at = (t, r) => [50 + 22.4 * t + n[0] * r * Math.cos(a), 48.6 + 20.8 * t + n[1] * r * Math.cos(a), Math.sin(a) * r]; line(k, [at(.12, 2.4), at(.4, 3.1), at(.75, 3.7), at(.95, 2.8)], [.5, 1, 1.1, .5], { color: '#f4c8d8', shine: .7 }); }
    k.ball(74.6, 72, 2.9, { layer: 3, shine: 1, detail: 1 }); k.ring(73, 70.4, 2.4, .7, { spin: [0, 0, 0], color: '#f0c4d4', shine: .8 });
    k.points([13, 14], [64, 62]);
  } },
  c60: { attack: 'thrust', model: k => { // Bamboo Spear: cut slantwise at its end
    const u = [.6764, .7365], n = [.7365, -.6764], ring = (x, y) => { const t = (x - 10) * u[0] + (y - 7.4) * u[1], s = (x - 10) * n[0] + (y - 7.4) * n[1]; return [10 + u[0] * t + n[0] * s * .66, 7.4 + u[1] * t + n[1] * s * .66]; }, green = { shine: .5, sides: 10, uv: ring }, at = t => [10 + u[0] * t, 7.4 + u[1] * t, 0];
    /* the ring at the end is moved into the plane of the cut */ const cut = (x, y, z) => { const t = (x - 10) * u[0] + (y - 7.4) * u[1], s = (x - 10) * n[0] + (y - 7.4) * n[1]; if (t > 1) return [x, y, z]; const d = (s / 3.2 + 1) * 6 - 3; return [x + u[0] * d, y + u[1] * d, z]; };
    k.tube([at(0), at(12), at(24)], [3.2, 3.3, 3.3], { ...green, warp: cut }); /* it is hollow */ k.tube([at(-.5), at(.4)], [2.3, 2.3], { sides: 10, color: '#5c7040', warp: (x, y, z) => { const t = (x - 10) * u[0] + (y - 7.4) * u[1], s = (x - 10) * n[0] + (y - 7.4) * n[1], d = (s / 3.2 + 1) * 6 - 3 + t * .2; return [x + u[0] * d, y + u[1] * d, z]; } });
    for (const [a, b] of [[24, 46], [46, 68.6], [68.6, 91]]) k.lathe(at(a), at(b), [[0, 3.8], [.03, 3.3], [.5, 3.35], [.97, 3.4], [1, 3.9]], green); for (const t of [24, 46, 68.6]) { k.lathe(at(t - 1), at(t + 1), [[0, 3.4], [.3, 4.1], [.5, 3.5], [.7, 4.1], [1, 3.4]], { ...green, layer: 1 }); }
    k.lathe(at(90), at(91.4), [[0, 3.9], [.6, 3.9], [1, 3.3]], green); k.lathe(at(91.2), at(91.8), [[0, 2.5], [1, 2.4]], { sides: 10, color: '#5c7040' });
    k.points([8, 5], [58, 59.6]);
  } },
  c66: { attack: 'smash', model: k => { // Aqua Axe
    const pearl = { shine: .8 }, teal = { shine: .9, sides: 10 };
    /* a leaf of clear water behind a blade of pearl */ k.blade([[44, 14.4], [36, 11.8], [27, 11.8], [18, 16.4], [11.4, 25], [9.8, 34], [13, 43.4], [20, 50.4], [30, 53.8], [40, 52.4], [50, 44], [52.4, 38], [40, 42], [30, 46], [22, 40], [19, 30], [22, 20], [32, 17]], [[38, 14], [26, 15], [15, 26], [15, 38], [26, 49.6], [40, 48], [50, 41]], 5, { color: '#a8c8f0', opacity: .62, shine: 1, grain: .4 });
    k.puff([[45, 15.6], [38, 17.4], [30, 19.4], [22.6, 21], [22.4, 28], [25.4, 37], [31.6, 47.4], [40, 43], [51.4, 38.4], [50, 28]], 9, { layer: 1, spacing: 6, ...pearl });
    k.blade([[23.4, 19.6], [19, 22.6], [17, 28], [18.4, 36], [22.4, 43], [28, 48], [32.8, 48.4], [28.4, 42], [25, 34], [23.6, 26]], [[22, 21.6], [20.4, 28], [22.4, 37], [29, 46.6]], 8, { layer: 2, ...pearl });
    /* the handle bends like seaweed, with rings and a row of pearls */ k.tube(smooth([[46.4, 13.4, 0], [49.6, 20, 0], [52.4, 28, 0], [54, 38, 0]]), 4.1, { layer: 3, ...teal }); k.lathe([42.6, 5.6], [47, 14], [[0, .2], [.25, 2.4], [.7, 3.6], [1, 3.4]], { layer: 3, ...teal });
    k.lathe([46, 11.6], [47.8, 14.8], [[0, 3.8], [.3, 5], [.7, 5], [1, 4]], { layer: 4, ...teal }); k.lathe([53.9, 36], [54, 39.6], [[0, 4.2], [.3, 5.4], [.7, 5.4], [1, 4.2]], { layer: 4, ...teal });
    k.tube(smooth([[54, 39, 0], [52.8, 46, 0], [53.6, 54, 0], [57, 61, 0], [62, 67, 0]]), [4.2, 4.3, 4.3, 4.2, 4, 3.9, 3.8, 3.6, 3.4, 3.2, 3, 2.8, 2.6], { layer: 3, ...teal });
    for (let i = 0; i < 6; i++) { const p = mix([56.6, 52.4, 0], [64, 63.6, 0], i / 5); k.ball(p[0] + (i === 5 ? 0 : Math.sin(i / 5 * 3.14) * -.8), p[1], 1.25 + i * .06, { layer: 5, shine: 1, color: '#f4ecec', detail: 0 }); } k.ball(64.6, 69.6, 4.5, { layer: 5, shine: 1, detail: 2 });
    k.points([22, 24], [57, 58]);
  } },
  c76: { attack: 'slash', model: k => { // Scorpion: its tail carries the blade
    const grey = { color: '#8c84a0', shine: .7, grain: .6 }, pale = { color: '#b8b0cc', shine: .8, grain: .5 };
    k.blade([[6.4, 9.4], [12, 8.6], [20, 10], [28, 14.6], [36, 21.6], [41.6, 29.6], [35, 28.6], [28.6, 30.4], [22, 23.4], [14, 14.4]], [[8, 9.8], [20, 14.6], [30, 24]], 6.4, { shine: .85, flat: true });
    const tail = smooth([[29.6, 30, 0], [28.2, 35, 0], [30.4, 41, 0], [35, 44, 0], [42, 44.6, 0]], 4); tail.forEach((p, i) => { const q = tail[Math.min(tail.length - 1, i + 1)], o = tail[Math.max(0, i - 1)], d = [q[0] - o[0], q[1] - o[1]], l = Math.hypot(...d) || 1, a = [p[0] - d[0] / l * 1.1, p[1] - d[1] / l * 1.1, 0], b = [p[0] + d[0] / l * 1.1, p[1] + d[1] / l * 1.1, 0]; k.lathe(a, b, [[0, 1.5], [.4, 2.3], [.8, 2], [1, 1.3]], { sides: 8, ...(i % 2 ? grey : pale) }); });
    /* the body in rings, a claw on its back */ const c = [50, 50.4], u = [.77, .638]; k.lathe([40.6, 42.6], [60, 58.6], [[0, 2], [.2, 7], [.5, 8.4], [.8, 7], [1, 2.4]], { sides: 12, color: '#4c4660', shine: .5 }); for (let i = 0; i < 8; i++) { const t = -10.2 + i * 2.9, r = 9.4 * Math.sqrt(Math.max(.1, 1 - (t / 12.6) ** 2)); k.lathe([c[0] + u[0] * (t - 1), c[1] + u[1] * (t - 1), 0], [c[0] + u[0] * (t + 1.1), c[1] + u[1] * (t + 1.1), 0], [[0, r - 1.4], [.35, r], [.75, r - .2], [1, r - 1.6]], { sides: 14, ...(i % 2 ? pale : grey), fade: [1.15, .62] }); }
    line(k, [[45, 43.6, 0], [41, 39.6, 0], [36.8, 34.4, 0]], [2.6, 1.9, 0], { color: '#ece8e4', shine: .8, sides: 6 }); for (const z of [5, -5]) for (const t of [-4, 0, 4]) tongue(k, [c[0] + u[0] * t - 4, c[1] + u[1] * t + 5.6, z], [c[0] + u[0] * t - 7.6, c[1] + u[1] * t + 9.6, z * 1.5], 1.1, { color: '#544c68', shine: .6, swing: [0, -.6, z * .3] });
    /* two pincers like drops, and yellow eyes */ for (const [p, e, a] of [[[[57.6, 55.4, 1.6], [62, 54.6, 2], [64.6, 57, 2]], [66.6, 60.4], .62], [[[52, 58, -1.6], [52.6, 62, -2], [54.6, 64.6, -2]], [57, 67.8], .75]]) { line(k, p, [1.5, 1.1, 1], grey); k.ball(e[0], e[1], [2.9, 4.8, 2.9], { spin: [0, 0, -a], color: '#8884a4', shine: 1, detail: 2 }); tongue(k, [e[0] + 1.6, e[1] + 2.6, 0], [e[0] + 3.4, e[1] + 5.4, 0], 1.5, pale); }
    for (const [x, y] of [[59.8, 55.8], [56.4, 58.8]]) for (const z of [2, -2]) k.ball(x, y, 1.2, { z, color: '#e0c81c', shine: 1, detail: 0 });
    k.points([7, 9.4], [55, 55]);
  } },
  c82: { attack: 'smash', model: k => { // Lightning Axe
    const coal = { color: '#4a4640', shine: .85 }, bolt = { shine: .6, lit: .3 };
    k.puff([[23.4, 6], [29, 13], [35, 23], [37.4, 32], [30, 44], [20.6, 66], [21.6, 45], [11.4, 62], [15.4, 34.6], [6.4, 48], [9, 27], [15, 16.4]], 8, { ...bolt, spacing: 7, flat: true });
    /* its dark back, and the dark edge of each jag */ for (const [p, r] of [[[[24, 5.4], [17, 14.6], [9.4, 26]], [1.9, 1.3, .3]], [[[37.4, 31], [30, 44.6], [20.4, 66]], [2, 1.5, .2]], [[[21.6, 45], [17.4, 53], [11.2, 62.4]], [1, .9, .2]], [[[15.4, 34.6], [11, 41.6], [6.2, 48.4]], [1, .9, .2]]]) line(k, p.map(q => [...q, 0]), r, { color: '#5c5420', shine: .6, sides: 5 });
    /* two rails, and gold that is caught between them */ line(k, [[27.4, 11, 0], [33, 18.4, 0], [38, 26, 0], [37.4, 32.6, 0]], [2, 2.2, 2.3, 1.9], { ...coal, sides: 7 }); line(k, [[31.4, 8.4, 0], [38, 18, 0], [48, 33, 0]], [2.2, 2.4, 2.4], { ...coal, sides: 7 });
    k.blade([[24, 3.4], [29.4, 9], [38, 22], [46.4, 34], [43, 37], [38, 28], [32, 17]], [[25, 4.6], [44, 34.6]], 4.6, { color: '#f0e28c', lit: .3, shine: .6 }); tongue(k, [44, 33, 0], [34, 40, 0], 2.2, { color: '#f0e28c', lit: .3 });
    k.lathe([43.4, 33.4], [47.4, 39.4], [[0, 4.6], [.2, 6.4], [.7, 6.6], [1, 5.4]], { layer: 2, sides: 12, ...coal, color: '#5c5a58' }); k.lathe([46, 37.6], [61.6, 60.4], [[0, 5.6], [.2, 6.6], [.6, 6.4], [1, 5]], { layer: 1, sides: 12, shine: .9, uv: (x, y) => { const a = (x - 46) * .565 + (y - 37.6) * .825; return [47 + a * .565 + ((x - 46) - a * .565) * .4, 37.4 + a * .825 + ((y - 37.6) - a * .825) * .4]; } });
    /* scales cover the grip, which ends in a cap with a thorn */ const n = [.825, -.565], u = [.565, .825]; k.lathe([59, 56.6], [71, 74], [[0, 5], [.5, 3.8], [1, 2.4]], { sides: 10, color: '#8c7c18', shine: .6 });
    for (let r = 0; r < 6; r++) for (let i = 0; i < 7; i++) { const a = (i + r % 2 * .5) / 7 * Math.PI * 2, t = 2 + r * 3.7, w = 6.6 - r * .68, at = (t, w, a) => [54 + u[0] * t + n[0] * w * Math.cos(a), 49 + u[1] * t + n[1] * w * Math.cos(a), Math.sin(a) * w]; k.tube([at(t, w - .4, a), at(t + 2.6, w + .5, a), at(t + 6, w - .3, a)], [.6, 1.6, 0], { sides: 4, color: r % 2 ? '#2c3424' : '#20281c', shine: .8 }); }
    k.lathe([69, 69.6], [72.6, 74.8], [[0, 2.8], [.3, 4.4], [.8, 3.2], [1, 1.6]], { layer: 3, sides: 6, color: '#54404c', shine: .8 }); tongue(k, [72, 73.8, 0], [75, 78, 0], 2, { color: '#f0e8e0', shine: .8, sides: 5 }); for (const e of [[67, 71.4, 0], [73.6, 67.4, 0]]) tongue(k, [70.6, 71.6, 0], e, 1.8, { color: '#4a3840', shine: .7 });
    k.points([14, 34], [66, 66]);
  } },
  c22: { attack: { like: 'weapons/thorn-whip' }, model: k => { // Energy Whip: a jagged white ribbon
    const white = { color: '#f0f2f8', shine: .7, lit: .45, grain: .45 }, path = smooth([[60, 50, 0], [66, 43, 2], [70, 33, 4], [69.4, 22, 5], [63, 14, 4], [53.6, 11, 2], [43, 13.4, -1], [33, 18.8, -4], [24.6, 26, -6], [19.8, 35, -6], [22, 44, -5], [30, 49.6, -3], [41, 49.6, 0], [52, 44, 2], [58, 35, 4], [57, 25, 5], [49.4, 19, 5], [39.6, 17.6, 5], [28, 20.4, 5], [17, 26, 4], [9.4, 34, 3], [8.6, 43, 2], [13, 50.6, 1], [23.4, 56, 0]], 3), n = path.length;
    k.part('lash'); k.tube(path, path.map((_, i) => i < 3 ? 1 : i > n - 9 ? 1.9 * (n - 1 - i) / 8 : 1.9), { sides: 6, ...white });
    path.forEach((p, i) => { if (i < 5 || i > n - 5 || i % 3 === 0) return; const a = path[i - 1], b = path[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], s = i % 2 ? 1 : -1, m = [t[1] * s, -t[0] * s], z = p[2] ?? 0, big = i % 6 === 1 ? 1.5 : 1; k.blade([[p[0] - t[0] * 1, p[1] - t[1] * 1, z], [p[0] + (m[0] * 2.4 - t[0] * 3) * big, p[1] + (m[1] * 2.4 - t[1] * 3) * big, z], [p[0] + (m[0] * 3 + t[0] * .4) * big, p[1] + (m[1] * 3 + t[1] * .4) * big, z], [p[0] + t[0] * 2.6, p[1] + t[1] * 2.6, z]], [p, [p[0] + m[0] * 1.8, p[1] + m[1] * 1.8, z]], 2.6, { ...white, color: '#ffffff' }); });
    k.part(); const lime = { color: '#c8dc70', shine: .8 };
    k.lathe([60.6, 49], [55, 57.6], [[0, 1.4], [.2, 3], [.5, 2.8], [1, 1.8]], { ...lime, sides: 9 }); k.ball(57.2, 54.6, [2.5, 4.2, 3.4], { spin: [0, 0, .62], color: '#9c60b8', shine: 1, detail: 2 }); for (const s of [1, -1]) line(k, [[60.8, 50.4, s * 1.4], [57.4, 54.6, s * 3.7], [54, 59.4, s * 1.4]], .7, { ...lime, color: '#e4f0a8' }); tongue(k, [59.6, 51.4, 0], [63.4, 52.6, 0], 1.7, { ...lime, swing: [1, -1.4, 0] }); tongue(k, [58.8, 51, 0], [55.6, 49.4, 0], 1.7, { ...lime, swing: [-.6, -1.4, 0] });
    k.lathe([54.6, 58.4], [47.4, 67.4], [[0, 1.7], [.2, 1.3], [.8, 1.4], [1, 2]], { sides: 7, color: '#d4d8c0', shine: .9 }); line(k, [[54, 57.6, 0], [50, 63.2, 0], [46.4, 66, 0]], .6, lime); line(k, [[55.6, 59, 0], [51.4, 64.6, 0], [48.8, 68, 0]], .6, lime);
    k.ball(47, 68, 2.4, { color: '#6c645c', shine: 1, detail: 1 }); tongue(k, [45.8, 67.4, 0], [40.8, 68.6, 0], 1.5, { ...lime, sides: 4 }); tongue(k, [47.4, 69.4, 0], [48, 74, 0], 1.5, { ...lime, sides: 4 });
    k.points([69, 28], [50, 63.6]);
  } },
  c86: { attack: 'whip', model: k => { // Whip of Ancient Plant: a young fern out of an ammonite
    const horn = { shine: .5, grain: .8 };
    /* the radius of the fern at every quarter: right, below, left, above */ const at = (cx, cy, r, z = 0) => r.flatMap((v, i) => i === r.length - 1 ? [[i * 90, v]] : [0, 1, 2, 3].map(j => [i * 90 + j * 22.5, v + (r[i + 1] - v) * j / 4])).map(([a, v], i, l) => [cx + Math.cos(a * D) * v, cy + Math.sin(a * D) * v, z * (i / l.length)]);
    const fern = at(38.6, 33.6, [.4, 1.6, 6, 6.4, 7.4, 9, 11.8, 14.8, 15.6, 20.4, 24, 26.6, 29], 0).map(([x, y], i) => [x, y, Math.sin(i * .16) * 3]); fern.push([65.6, 43, 1], [61.6, 52, .6], [55, 58.6, 0]);
    k.part('lash'); k.tube(fern, fern.map((_, i) => .8 + Math.min(1, i / 26) * .9), { sides: 7, color: '#a89c88', ...horn, fade: [1.12, .82] }); k.ball(37.6, 33.8, 1.9, { color: '#a89c88', ...horn }); for (const s of [1, -1]) k.tube(fern.map(([x, y, z], i) => [x, y, z + s * (.7 + Math.min(1, i / 26) * .8)]), .38, { sides: 3, color: '#e8dcc4', shine: .4 }); k.part();
    /* the shell, wound flat, the same on both sides */ const shell = at(45.4, 63.6, [.4, 1.4, 2.4, 3, 3.6, 4.4, 5, 5.6, 6.2, 6.6, 6.8, 6.9, 6.6]); k.tube(shell, shell.map((_, i) => 1 + i / shell.length * 1.2), { sides: 7, color: '#b8a888', ...horn, fade: [1.2, .7] }); k.lathe([45.4, 63.6, -.4], [45.4, 63.6, .4], [[0, 6.6], [.5, 7.2], [1, 6.6]], { sides: 16, color: '#3c3424' }); shell.forEach((p, i) => { if (i % 2 || i < 6) return; const r = 1 + i / shell.length * 1.2; for (const s of [1, -1]) k.ball(p[0], p[1], [r * .5, r * .5, r * .4], { z: s * r * .8, color: '#e4d8b8', shine: .5, detail: -1 }); });
    /* thorns on one side, the stem to hold on the other */ for (const [x, y, r, z] of [[70, 61.8, 1.4, 0], [63.4, 66.6, 1.3, 0], [56.6, 71.2, 1.2, 0], [51.6, 72.4, 1, 0], [64, 63, 1.1, 5], [64, 63, 1.1, -5], [58, 68.6, 1, 4], [58, 68.6, 1, -4]]) { const d = Math.hypot(x - 45.4, y - 63.6); tongue(k, [45.4 + (x - 45.4) / d * 7.4, 63.6 + (y - 63.6) / d * 7.4, z * .3], [x, y, z], r, { color: '#f0ecdc', shine: .6, sides: 5 }); }
    k.lathe([38.4, 66.2], [12, 74.6], [[0, 2.6], [.1, 1.9], [.3, 2], [.32, 1.7], [.6, 1.9], [.62, 1.6], [.92, 1.8], [.95, 2.3], [1, 1.6]], { sides: 8, color: '#c4c0b4', shine: .7, fade: [1.12, .7] });
    k.points([60, 14], [24, 71]);
  } },
});
