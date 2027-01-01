// The puppet theatre. It knows actions, not animals: every measure comes from rig.json, every event from plan.json. A frame depends only on t.
const W = 1920,
  H = 1080,
  FPS = 30,
  TAU = Math.PI * 2;
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  mix = (a, b, k) => a + (b - a) * k,
  ss = (a, b, x) => {
    x = cl((x - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
const rnd = s => () => {
  s |= 0;
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rot = (p, c, a) => {
  const s = Math.sin(a),
    k = Math.cos(a),
    x = p[0] - c[0],
    y = p[1] - c[1];
  return [c[0] + x * k - y * s, c[1] + x * s + y * k];
};
const wrap = a => {
  a = (a + Math.PI) % TAU;
  return (a < 0 ? a + TAU : a) - Math.PI;
};
let R,
  P,
  S,
  GY,
  ctx,
  cv,
  gl,
  glc,
  buf,
  tex = {},
  bg,
  SEC,
  X1,
  restAng = {};
// ---------- events ----------
const on = (name, t, a = 0.3, b = 0.3) => {
  let v = 0;
  for (const e of P.actions)
    if (e.do === name)
      v = Math.max(v, ss(e.from - a * 0.4, e.from + a * 0.6, t) * (1 - ss(e.to - b * 0.5, e.to + b * 0.5, t)));
  return v;
};
const since = (name, t) => {
  for (const e of P.actions) if (e.do === name && t >= e.from && t <= e.to) return [t - e.from, e.to - e.from];
  return null;
};
// ---------- limbs that bend along a line ----------
function bones(line) {
  const L = [0],
    A = [];
  for (let i = 1; i < line.length; i++) {
    L.push(L[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  }
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 2)],
      b = line[Math.min(line.length - 1, i + 2)];
    A.push(Math.atan2(b[1] - a[1], b[0] - a[0]));
  }
  for (let i = 1; i < A.length; i++) A[i] = A[i - 1] + wrap(A[i] - A[i - 1]);
  return { line, L, A, n: line.length - 1, len: L[L.length - 1] };
}
function bend(b, turn, grow = 1) {
  const out = [b.line[0].slice()],
    th = [turn(0)];
  for (let i = 1; i <= b.n; i++) {
    const a = turn(i / b.n);
    th.push(a);
    const m = (a + th[i - 1]) / 2,
      d = [(b.line[i][0] - b.line[i - 1][0]) * grow, (b.line[i][1] - b.line[i - 1][1]) * grow],
      q = rot(d, [0, 0], m);
    out.push([out[i - 1][0] + q[0], out[i - 1][1] + q[1]]);
  }
  return { out, th };
}
function follow(b, k, p, s) {
  const u = s * b.n,
    i = Math.min(b.n - 1, u | 0),
    f = u - i,
    c = [mix(b.line[i][0], b.line[i + 1][0], f), mix(b.line[i][1], b.line[i + 1][1], f)],
    o = [mix(k.out[i][0], k.out[i + 1][0], f), mix(k.out[i][1], k.out[i + 1][1], f)],
    q = rot([p[0] - c[0], p[1] - c[1]], [0, 0], mix(k.th[i], k.th[i + 1], f));
  return [o[0] + q[0], o[1] + q[1]];
}
// where a long nose points, base to tip (screen angles: 0 ahead, + down, - up)
const NOSE = {
  rest: null,
  down: s => mix(0.75, 1.62, ss(0, 0.45, s)) - ss(0.72, 1, s) * 0.75,
  up: s => mix(0.1, -1.5, ss(0, 0.62, s)) + ss(0.66, 1, s) * 0.75,
  ahead: s => mix(0.1, -0.45, s),
};
function nose(t) {
  const b = restAng.trunk;
  if (!b) return null;
  const d = on('drink', t, 0.8, 0.7),
    u = Math.max(on('spray', t, 0.7, 0.4), 0.9 * on('call', t, 0.5, 0.5)),
    sp = since('spray', t),
    sweep = sp ? (0.02 + 0.6 * Math.sin(sp[0] * 2.5 - 0.6)) * ss(0.2, 0.9, sp[0]) : 0;
  return bend(
    b,
    s => {
      const e = ss(0, 0.3, s),
        r = b.A[Math.round(s * b.n)];
      let a = 0.07 * Math.sin(t * 2.1 - s * 2.6) * s * 2;
      a += wrap(NOSE.down(s) - r) * d;
      a += (wrap(NOSE.up(s) - r) + sweep * (0.35 + s * 0.9)) * u;
      a += u * 0.035 * Math.sin(t * 31) * s;
      return a * e;
    },
    mix(1 + 0.12 * u, reach(b), ss(0.55, 1, d)),
  );
}
// a lowered nose is drawn long enough to touch the ground, within reason
const reach = b => cl((R.foot - b.line[0][1] - 14) / (b.len * 0.9), 1, 1.5);
function wag(t) {
  const b = restAng.tail;
  if (!b) return null;
  const j = Math.max(on('happy', t), on('spray', t), 0.5 * on('walk', t)),
    amp = mix(0.13, 0.42, j),
    f = mix(1.1, 2.3, j);
  return bend(b, s => amp * Math.sin(t * TAU * f - s * 1.6) * ss(0, 0.3, s) * (0.5 + 0.6 * s));
}
// ---------- walking ----------
let gait;
function gaitTable() {
  const L = R.legLength * 1.45,
    sum = [0];
  let A = 0.3,
    T = mix(0.62, 1.15, cl(((R.box[3] - R.box[1]) * S) / 800));
  for (let i = 1; i <= SEC * 120; i++) sum.push(sum[i - 1] + Math.max(0, on('walk', i / 120, 0.05, 0.5)) / 120);
  // A long walk is a slower one, so the face is in the picture from the first moments.
  const far = (4 * L * S * Math.sin(A) * sum.at(-1)) / T,
    room = X1 - (R.box[2] - R.box[0]) * S * 0.15; // about two thirds of the animal shows in the first frame
  if (far > room) {
    const slow = Math.min(1.4, (far / room) ** 0.4);
    T *= slow;
    A = Math.max(0.12, Math.asin((Math.sin(A) * room * slow) / far));
  }
  gait = { A, T, V: (4 * L * S * Math.sin(A)) / T, sum };
}
const gone = t => {
  const x = cl(t * 120, 0, gait.sum.length - 1.001),
    i = x | 0;
  return mix(gait.sum[i], gait.sum[i + 1], x - i);
};
function step(ph, k, hind) {
  ph = ((ph % 1) + 1) % 1;
  const A = gait.A;
  if (ph < 0.6) return [(-A + (2 * A * ph) / 0.6) * k, 0, 0];
  const u = (ph - 0.6) / 0.4,
    e = u * u * (3 - 2 * u);
  return [(A - 2 * A * e) * k, Math.sin(Math.PI * u) * 0.55 * k, Math.sin(Math.PI * u) * 0.1 * R.legLength * k];
}
function pose(t) {
  const k = on('walk', t, 0.15, 0.5),
    ph = gone(t) / gait.T + 0.15,
    c = TAU * ph * 2,
    d = on('drink', t, 0.8, 0.7),
    u = on('spray', t, 0.7, 0.4),
    look = Math.max(on('look_up', t, 0.5, 0.5), on('call', t, 0.4, 0.4)),
    joy = Math.max(on('happy', t), 0.55 * u),
    o = {};
  o.near = { hind: step(ph, k, 1), front: step(ph + 0.75, k) };
  o.far = { hind: step(ph + 0.5, k, 1), front: step(ph + 0.25, k) };
  const J = since('jump', t);
  let air = 0,
    cr = 0;
  if (J) {
    const q = J[0] / J[1];
    air = q > 0.3 && q < 0.8 ? 4 * ((q - 0.3) / 0.5) * (1 - (q - 0.3) / 0.5) : 0;
    cr = ss(0.08, 0.24, q) * (1 - ss(0.27, 0.33, q)) + ss(0.78, 0.84, q) * (1 - ss(0.86, 1, q));
    for (const s of ['near', 'far'])
      for (const f of ['hind', 'front'])
        o[s][f] = [o[s][f][0] + (f === 'hind' ? 0.5 : -0.55) * Math.min(1, air * 1.4), o[s][f][1] + 0.4 * cr, 0];
  }
  const beat = Math.abs(Math.sin(t * TAU * 1.25)),
    breathe = Math.sin(t * 2.6);
  o.head =
    0.035 * Math.sin(c + 0.8) * k +
    0.16 * d -
    0.13 * u -
    0.32 * look +
    0.03 * Math.sin(t * 2.5 - 0.4) * u +
    0.02 * breathe * (1 - k);
  o.pitch =
    0.012 * Math.sin(c) * k +
    0.03 * d -
    0.045 * u -
    0.05 * Math.min(1, air * 2) * Math.cos(Math.PI * (J ? J[0] / J[1] : 0)) * 2;
  o.sy = 1 + 0.006 * breathe - 0.09 * cr - 0.018 * joy * beat;
  o.sx = 1 - 0.003 * breathe + 0.045 * cr + 0.009 * joy * beat;
  o.up = air * 150 + 7 * Math.abs(Math.sin(c / 2)) * k;
  o.ear =
    0.1 * (1 + Math.sin(t * 1.9)) +
    joy * 0.22 * (1 + Math.sin(t * TAU * 1.7)) +
    0.1 * k * (1 + Math.sin(c)) +
    0.1 * look;
  o.nose = nose(t);
  o.tail = wag(t);
  o.x = X1 - (gait.sum.at(-1) - gone(t)) * gait.V;
  o.shut = [0.9, 3.4, 5.7, 8.3, 11.2, 14.6].some(b => Math.abs(t - b) < 0.075);
  const sp = since('spray', t);
  if (sp && sp[0] > 1.1 && sp[0] % 2.6 > 1.1 && sp[0] % 2.6 < 2.2) o.shut = true;
  if (since('happy', t) && on('happy', t) > 0.8 && Math.sin(t * 2) > 0) o.shut = true;
  o.y = 0;
  let low = -1e9;
  for (const g of R.legs) for (const f of g.foot) low = Math.max(low, body(legs(f, g, o.near[g.side], 1, 1), o)[1]);
  for (const f of R.far) {
    const g = R.legs.find(g => g.side === f.side);
    for (const q of g.foot) low = Math.max(low, body(farMove(q, g, f, o), o)[1] - f.off[1] * S);
  }
  o.y = GY - low - o.up;
  return o;
}
// ---------- skin ----------
function legs(p, g, [a, b, up], w1, w2) {
  p = [p[0], p[1] - up * w2];
  p = rot(p, g.knee, b * w2);
  return rot(p, g.hip, a * w1);
}
const farMove = (p, g, f, o) => {
  const L = R.legLength,
    q = legs(
      p,
      g,
      o.far[f.side],
      ss(g.hip[1], R.belly + 0.12 * L, p[1]),
      ss(g.knee[1] - 0.26 * L, g.knee[1] + 0.26 * L, p[1]),
    );
  return [q[0] + mix(f.top, f.off[0], ss(g.hip[1], R.belly + 0.3 * L, p[1])), q[1] + f.off[1]];
};
const body = (p, o) => {
  const q = rot([(p[0] - R.center[0]) * o.sx, (p[1] - R.foot) * o.sy], [0, R.belly - R.foot], o.pitch);
  return [q[0] * S, q[1] * S];
};
const world = (q, o) => [q[0] + o.x, q[1] + o.y];
const EAR = (p, o) => {
  const r = R.ear.root,
    k = 1 - 0.34 * Math.min(1, o.ear);
  return rot([r[0] + (p[0] - r[0]) * k, p[1] + (p[0] - r[0]) * 0.1 * o.ear], r, -0.1 * o.ear);
};
function skin(i, part, o) {
  const p = [((i % (R.nx + 1)) * R.w) / R.nx, (((i / (R.nx + 1)) | 0) * R.h) / R.ny],
    w = R.weights[i];
  if (part.far) {
    const g = R.legs.find(g => g.side === part.far.side);
    return world(body(farMove(p, g, part.far, o), o), o);
  }
  let q = p;
  if (part.tail) q = o.tail ? follow(restAng.tail, o.tail, p, R.swing[i]) : p;
  else if (part.ear) q = rot(EAR(p, o), R.neck, o.head);
  else {
    if (w[2] >= 0 && o.nose) q = follow(restAng.trunk, o.nose, p, w[2]);
    else if (w[4] >= 0 && w[5] > 0) q = legs(p, R.legs[w[4]], o.near[R.legs[w[4]].side], w[5], w[6]);
    if (w[1] > 0) {
      const e = EAR(p, o);
      q = [q[0] + (e[0] - p[0]) * w[1] * 1.3, q[1] + (e[1] - p[1]) * w[1] * 1.3];
    }
    if (w[0] > 0) q = rot(q, R.neck, o.head * w[0]);
  }
  return world(body(q, o), o);
}
function tip(o) {
  const k = o.nose.out,
    n = k.length - 1,
    f = q => world(body(rot(q, R.neck, o.head), o), o),
    a = f(k[n]),
    b = f(k[n - 3]),
    d = Math.atan2(a[1] - b[1], a[0] - b[0]);
  return { p: a, a: d };
}
// ---------- drawing the skin ----------
function shader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
  return s;
}
let UV;
function mesh(name, part, o, cam) {
  const n = (R.nx + 1) * (R.ny + 1),
    pos = new Float32Array(n * 2);
  for (const i of tex[name].used) {
    const q = cam(skin(i, part, o));
    pos[2 * i] = q[0];
    pos[2 * i + 1] = q[1];
  }
  gl.bindTexture(gl.TEXTURE_2D, tex[name].t);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.p);
  gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.u);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tex[name].i);
  gl.drawElements(gl.TRIANGLES, tex[name].n, gl.UNSIGNED_SHORT, 0);
}
function animal(o, cam) {
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  for (const f of R.far) mesh('far-' + f.side, { far: f }, o, cam);
  mesh(o.shut ? 'shut' : 'body', {}, o, cam);
  if (R.tail) mesh('tail', { tail: 1 }, o, cam);
  if (R.ear.cut) mesh('ear', { ear: 1 }, o, cam);
}
function make(w, h, f) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  f(c.getContext('2d'), w, h);
  return c;
}
async function setup(d) {
  R = d.rig;
  P = d.plan;
  SEC = P.seconds;
  cv = document.querySelector('canvas');
  cv.width = W;
  cv.height = H;
  ctx = cv.getContext('2d');
  const load = async b => {
    // The page's content policy blocks image URLs. A bitmap made from bytes needs none, and is already premultiplied.
    return createImageBitmap(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: 'image/png' }));
  };
  const [bx0, by0, bx1, by1] = R.box;
  S = P.actions.some(a => a.do === 'spray')
    ? Math.min(640 / (by1 - by0), 915 / (bx1 - bx0))
    : Math.min(735 / (by1 - by0), 1060 / (bx1 - bx0));
  GY = P.ground;
  X1 = P.actions.some(a => ['spray', 'drink', 'call', 'look_up'].includes(a.do)) ? 770 : 960;
  if (R.trunk) restAng.trunk = bones(R.trunk);
  if (R.tail) restAng.tail = bones(R.tail);
  gaitTable();
  glc = document.createElement('canvas');
  glc.width = W;
  glc.height = H;
  gl = glc.getContext('webgl2', { premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
  const prog = gl.createProgram();
  gl.attachShader(
    prog,
    shader(
      gl.VERTEX_SHADER,
      `#version 300 es
layout(location=0) in vec2 p;layout(location=1) in vec2 u;out vec2 v;void main(){v=u;gl_Position=vec4(p.x/${W / 2}.-1.,1.-p.y/${H / 2}.,0,1);}`,
    ),
  );
  gl.attachShader(
    prog,
    shader(
      gl.FRAGMENT_SHADER,
      `#version 300 es
precision highp float;in vec2 v;uniform sampler2D s;out vec4 c;void main(){c=texture(s,v);}`,
    ),
  );
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.enable(gl.BLEND);
  // Where skin folds over at a joint, the turned-over part is left out. It would show as a row of dashes.
  gl.enable(gl.CULL_FACE);
  gl.frontFace(gl.CW);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  UV = [];
  for (let j = 0; j <= R.ny; j++) for (let i = 0; i <= R.nx; i++) UV.push(i / R.nx, j / R.ny);
  buf = { p: gl.createBuffer(), u: gl.createBuffer() };
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.u);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(UV), gl.STATIC_DRAW);
  for (const [n, b] of Object.entries(d.layers)) {
    const im = await load(b),
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, a, gl.CLAMP_TO_EDGE);
    const idx = [];
    for (const c of R.cells[n]) {
      const j = (c / R.nx) | 0,
        i = c % R.nx,
        a = j * (R.nx + 1) + i;
      idx.push(a, a + 1, a + R.nx + 1, a + 1, a + R.nx + 2, a + R.nx + 1);
    }
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    tex[n] = { t, i: ib, n: idx.length, used: new Set(idx) };
  }
  const place = await load(d.place);
  bg = make(W + 240, H + 135, (g, w, h) => {
    g.imageSmoothingQuality = 'high';
    g.drawImage(place, 0, 0, w, h);
  });
  drops();
}
// ---------- water: a list of drops, each one a throw with a birth, a place and a landing ----------
const G = 1500;
let D = [],
  LAND = [];
function drops() {
  const r = rnd(11);
  for (const e of P.actions.filter(a => a.do === 'spray')) {
    for (let t = e.from + 0.62; t < e.to - 0.12; t += 1 / 260) {
      const o = pose(t),
        n = tip(o),
        z = r(),
        a = n.a + (r() - 0.5) * (0.5 + 1.1 * r()),
        v = mix(480, 1380, Math.pow(r(), 0.9));
      const vx = Math.cos(a) * v,
        vy = Math.sin(a) * v,
        y1 = GY + mix(-34, 70, z),
        q = Math.sqrt(vy * vy + 2 * G * Math.max(1, y1 - n.p[1])),
        life = (-vy + q) / G;
      D.push({ t, x: n.p[0], y: n.p[1], vx, vy, life, s: mix(5, 15, Math.pow(r(), 1.6)), z, k: r() });
      if (r() < 0.3) LAND.push({ t: t + life, x: n.p[0] + vx * life, y: y1, s: mix(0.6, 1.25, r()), k: r() });
    }
  }
  for (const e of P.actions.filter(a => a.do === 'drink'))
    for (let t = e.from + 0.9; t < e.to - 0.5; t += 0.24) {
      const n = tip(pose(t));
      LAND.push({ t, x: n.p[0], y: Math.max(GY - 10, n.p[1]), s: 1.25, k: r(), ring: 1 });
    }
  if (P.water) {
    const s = gait;
    for (let i = 0; i < 40; i++) {
      const u = (i * 0.5 - 0.15 + 0.05) * gait.T;
      let t = 0;
      while (t < SEC && gone(t) < u) t += 1 / 60;
      if (t < SEC && gait.sum.at(-1) > u)
        for (const g of R.legs) {
          LAND.push({
            t: t + ((0.02 * i) % 3) * 0.05,
            x: pose(t).x + (g.foot[1][0] - R.center[0]) * S,
            y: GY + 4,
            s: 1.3,
            k: 0.5,
          });
        }
    }
  }
}
function drop(g, x, y, vx, vy, s, al) {
  const a = Math.atan2(vy, vx),
    l = 1 + Math.min(1.1, Math.hypot(vx, vy) / 900);
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.globalAlpha = al;
  g.beginPath();
  g.moveTo(-s * l * 1.7, 0);
  g.quadraticCurveTo(-s * 0.4, -s * 0.95, s * 0.35, -s * 0.82);
  g.arc(s * 0.35, 0, s * 0.82, -Math.PI / 2, Math.PI / 2);
  g.quadraticCurveTo(-s * 0.4, s * 0.95, -s * l * 1.7, 0);
  g.fillStyle = '#8fdcf7';
  g.fill();
  g.lineWidth = Math.max(1.6, s * 0.24);
  g.strokeStyle = '#2b7fb8';
  g.stroke();
  g.globalAlpha = al * 0.95;
  g.fillStyle = '#fff';
  g.beginPath();
  g.ellipse(s * 0.35, -s * 0.3, s * 0.34, s * 0.2, 0, 0, TAU);
  g.fill();
  g.restore();
}
function water(g, t, cam, z, front) {
  for (const d of D) {
    const a = t - d.t;
    if (a < 0 || a > d.life || d.z > 0.5 !== front) continue;
    const p = cam([d.x + d.vx * a, d.y + d.vy * a + (G / 2) * a * a]);
    drop(g, p[0], p[1], d.vx, d.vy + G * a, d.s * z * mix(0.8, 1.15, d.z) * ss(0, 0.06, a), 1);
  }
  for (const l of LAND) {
    const a = (t - l.t) / 0.55;
    if (a < 0 || a > 1 || l.y > GY + 16 !== front) continue;
    const p = cam([l.x, l.y]);
    if (P.water) {
      g.lineWidth = 4 * (1 - a) * z;
      g.strokeStyle = `rgba(255,255,255,${0.85 * (1 - a)})`;
      for (const m of [1, 0.55]) {
        g.beginPath();
        g.ellipse(p[0], p[1], (14 + 62 * a) * l.s * m * z, (4 + 15 * a) * l.s * m * z, 0, 0, TAU);
        g.stroke();
      }
    }
    if (!l.ring && a < 0.6)
      for (let i = 0; i < 4; i++) {
        const b = a / 0.6,
          an = -Math.PI / 2 + (i - 1.5) * 0.55,
          v = (34 + 20 * ((l.k * 7 + i * 3) % 1)) * l.s;
        drop(
          g,
          p[0] + Math.cos(an) * v * b * z * 1.2,
          p[1] + (Math.sin(an) * v * 1.5 * b + 70 * b * b) * z,
          Math.cos(an),
          Math.sin(an) + b * 2,
          4.6 * l.s * z * (1 - b * 0.5),
          1 - b * b,
        );
      }
  }
}
function jet(g, t, o, cam, z) {
  const u = since('spray', t);
  if (!u || !o.nose) return;
  const k = ss(0.55, 0.75, u[0]) * (1 - ss(u[1] - 0.25, u[1] - 0.02, u[0]));
  if (k <= 0) return;
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const b = (i / 16) * 0.36,
      n = tip(pose(t - b)),
      v = 820,
      p = cam([n.p[0] + Math.cos(n.a) * v * b, n.p[1] + Math.sin(n.a) * v * b + (G / 2) * b * b]);
    pts.push([...p, i / 16]);
  }
  const side = (w, s) =>
    pts.map(([x, y, q], i) => {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(16, i + 1)],
        d = Math.atan2(b[1] - a[1], b[0] - a[0]),
        r = (w * (9 + 26 * Math.sqrt(q)) + 3 * Math.sin(t * 40 - i * 1.3) * q) * z * k;
      return [x - Math.sin(d) * r * s, y + Math.cos(d) * r * s];
    });
  for (const [w, c] of [
    [1.22, 'rgba(43,127,184,.75)'],
    [1, 'rgba(150,224,250,.92)'],
    [0.42, 'rgba(255,255,255,.8)'],
  ]) {
    const a = side(w, 1),
      b = side(w, -1).reverse(),
      e = pts[16],
      l = g.createLinearGradient(pts[0][0], pts[0][1], e[0], e[1]);
    l.addColorStop(0, c);
    l.addColorStop(0.55, c);
    l.addColorStop(1, c.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = l;
    g.beginPath();
    [...a, ...b].forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
    g.closePath();
    g.fill();
  }
}
function rainbow(g, t, cam, z) {
  const e = P.actions.find(a => a.do === 'spray');
  if (!e || e.to - e.from < 2.5) return;
  const k = ss(e.from + 1.3, e.from + 2.3, t) * (1 - ss(e.to - 0.3, e.to + 0.5, t)) * 0.42;
  if (k <= 0) return;
  const c = cam([X1 + 430, GY - 40]);
  g.save();
  g.filter = 'blur(5px)';
  ['#ff6b6b', '#ffb14d', '#ffe66b', '#7be08a', '#6bc7ff', '#a78bfa'].forEach((q, i) => {
    g.globalAlpha = k;
    g.strokeStyle = q;
    g.lineWidth = 17 * z;
    g.beginPath();
    g.arc(c[0], c[1], (560 - i * 16) * z, Math.PI * 1.04, Math.PI * 1.96);
    g.stroke();
  });
  g.restore();
}
// ---------- one frame ----------
function draw(t) {
  const g = ctx,
    o = pose(t),
    z = 1 + 0.045 * ss(0, SEC, t),
    cam = p => [960 + (p[0] - 960) * z, GY + (p[1] - GY) * z],
    drift = mix(60, -60, ss(0, SEC, t));
  g.setTransform(1, 0, 0, 1, 0, 0);
  const bz = 1 + 0.02 * ss(0, SEC, t);
  g.save();
  g.translate(960 + drift * 0.6, GY);
  g.scale(bz, bz);
  g.translate(-960, -GY);
  g.drawImage(bg, -120, -P.lift, W + 240, H + 135);
  g.restore();
  rainbow(g, t, cam, z);
  const foot = cam([o.x, GY - 4]),
    w = (R.legs.at(-1).foot[1][0] - R.legs[0].foot[1][0] + R.legs[0].half * 4) * S * 0.62 * z;
  if (P.water) {
    g.save();
    g.beginPath();
    g.rect(0, GY - 6, W, H);
    g.clip();
    g.globalAlpha = 0.24;
    g.filter = 'blur(5px)';
    animal(o, p => {
      const q = cam(p);
      return [q[0] + 5 * Math.sin(q[1] * 0.09 + t * 3), GY + (GY - q[1]) * 0.42 + 6];
    });
    g.drawImage(glc, 0, 0);
    g.restore();
  }
  g.save();
  g.translate(foot[0] + ((R.legs[0].foot[1][0] + R.legs.at(-1).foot[1][0]) / 2 - R.center[0]) * S * z, foot[1]);
  g.scale(1, 0.13);
  const q = g.createRadialGradient(0, 0, 0, 0, 0, w);
  q.addColorStop(0, `rgba(30,35,50,${0.5 / (1 + o.up / 60)})`);
  q.addColorStop(0.65, `rgba(30,35,50,${0.28 / (1 + o.up / 60)})`);
  q.addColorStop(1, 'rgba(30,35,50,0)');
  g.fillStyle = q;
  g.fillRect(-w, -w, 2 * w, 2 * w);
  g.restore();
  water(g, t, cam, z, false);
  animal(o, cam);
  g.drawImage(glc, 0, 0);
  if (P.water)
    for (const L of [
      ...R.legs.map(l => [l, o.near[l.side], 0]),
      ...R.far.map(f => [R.legs.find(l => l.side === f.side), o.far[f.side], f]),
    ]) {
      const [l, m, f] = L,
        b = l.foot[1],
        p = world(body(f ? farMove(b, l, f, o) : legs(b, l, m, 1, 1), o), o);
      if (p[1] < GY - 26) continue;
      const c = cam([p[0], Math.min(GY + 3, p[1]) - 2]),
        r = l.half * S * z * 1.25;
      g.lineWidth = 3.5;
      for (const [a, s] of [
        [0.85, 1],
        [0.4, 1.35],
      ]) {
        g.strokeStyle = `rgba(255,255,255,${a})`;
        g.beginPath();
        g.ellipse(c[0], c[1], r * (s + 0.05 * Math.sin(t * 5 + b[0])), r * 0.2 * s, 0, 0.02, Math.PI - 0.02);
        g.stroke();
      }
    }
  jet(g, t, o, cam, z);
  water(g, t, cam, z, true);
  const v = g.createRadialGradient(960, 480, 500, 960, 540, 1250);
  v.addColorStop(0, 'rgba(255,235,180,.05)');
  v.addColorStop(1, 'rgba(20,25,60,.22)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
}
function shoot(t, q) {
  draw(t);
  return cv.toDataURL('image/jpeg', q).split(',')[1];
}
