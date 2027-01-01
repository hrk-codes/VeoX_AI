"""Cut one cartoon animal, drawn on white, into a puppet. Run inside a private working folder:

    python rig.py who.png points.json 1|0

points.json holds several sets of pointed-at parts from the vision model, scaled 0-1000. Every other number is
measured from the picture. Writes layers/*.png and rig.json. Exit code 3 means this picture cannot be cut."""

import json, os, shutil, sys, cv2, numpy as np
from skimage.graph import route_through_array, MCP_Geometric

W, H, NX, NY = (1024, 768, 160, 120)


class Unusable(Exception):
    """The picture does not have the shape a puppet needs. A new drawing may."""


def need(ok, reason):
    if not ok:
        raise Unusable(reason)


def points(path, width, height):
    """The median of the answers, in picture pixels. One stray answer cannot move a joint."""
    got = json.load(open(path))
    P = {
        n: [
            float(np.median([g[n][1] for g in got])) * width / 1000,
            float(np.median([g[n][0] for g in got])) * height / 1000,
        ]
        for n in got[0]
        if not n.endswith("_eye_box")
    }
    P["eyes"] = []
    for n in ("near_eye_box", "far_eye_box"):
        seen = [g[n] for g in got if n in g]
        if 2 * len(seen) > len(got):  # the far eye shows in some drawings only
            y0, x0, y1, x1 = np.median(seen, 0)
            P["eyes"].append([x0 * width / 1000, y0 * height / 1000, x1 * width / 1000, y1 * height / 1000])
    return P


def comps(m, c=8):
    n, l, s, k = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=c)
    return (n, l, s, k)


def biggest(m):
    n, l, s, _ = comps(m)
    return l == 1 + np.argmax(s[1:, 4]) if n > 1 else m > 0


def el(r):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def grow(m, r):
    return cv2.dilate(m.astype(np.uint8), el(r)) > 0


def shrink(m, r):
    return cv2.erode(m.astype(np.uint8), el(r)) > 0


def soft(m, r=1):
    return cv2.GaussianBlur((shrink(m, r) if r else m).astype(np.float32), (0, 0), 0.9)


def ss(a, b, x):
    x = np.clip((x - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)


def snap(m, p):
    ys, xs = np.nonzero(m)
    i = np.argmin((xs - p[0]) ** 2 + (ys - p[1]) ** 2)
    return (int(xs[i]), int(ys[i]))


def runs(row, least):
    d = np.diff(np.r_[0, row.astype(np.int8), 0])
    return [(a, b) for a, b in zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]) if b - a >= least]


def build(png, answers, nose, out=".", log=print):
    shutil.rmtree(out + "/layers", ignore_errors=True)
    os.makedirs(out + "/layers")
    im = cv2.imread(png)
    need(im is not None, "unreadable picture")
    s = min(W / im.shape[1], H / im.shape[0])
    im = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_LANCZOS4)
    full = np.full((H, W, 3), 255, np.uint8)
    full[: im.shape[0], : im.shape[1]] = im
    P = points(answers, im.shape[1], im.shape[0])
    im = full
    yy, xx = np.mgrid[:H, :W]
    # 1. Lift the animal off the white paper.
    n, l, whites, _ = comps(255 - im.min(2).astype(int) < 26, 4)
    white = l
    edge = set(l[0]) | set(l[-1]) | set(l[:, 0]) | set(l[:, -1])
    edge.discard(0)
    fg = biggest(~np.isin(l, list(edge)))
    area = fg.sum()
    size = np.sqrt(area)
    lum = im.max(2).astype(int)
    ink = fg & (lum < 0.52 * np.median(lum[fg]))
    # The width of the outline, read along the middle of every dark line. A black mane or hoof has few such middles.
    deep = cv2.distanceTransform(ink.astype(np.uint8), 2, 5)
    ridge = ink & (deep >= cv2.dilate(deep, np.ones((3, 3), np.uint8))) & (deep > 1.5)
    need(ridge.any(), "no outline")
    t = 2 * float(np.median(deep[ridge])) + 2
    inkc = np.median(im[ink & (cv2.dilate(np.where(ridge, deep, 0).astype(np.float32), el(int(t))) < t)], 0)
    need(0.05 < area / (W * H) < 0.7, "no single animal on white paper")
    # 2. Far legs: shapes closed off by the outline, low down and darker than the main shape.
    paint = fg & ~ink
    n, l, st, ce = comps(paint, 4)
    main = 1 + np.argmax(st[1:, 4])
    ground = np.nonzero(fg)[0].max()
    bc = snap(l == main, P["body_center"])
    tone = lambda m: im[m].mean(0)
    far = np.zeros_like(fg)
    for i in range(1, n):
        if i == main or st[i, 4] < 0.004 * area or st[i, 1] + st[i, 3] < ground - 0.22 * size or (ce[i][1] < bc[1]):
            continue
        if cv2.distanceTransform((l == i).astype(np.uint8), 2, 5).max() < 0.012 * size:
            continue  # only the soft rim of the outline
        if st[i, 4] < 0.012 * area and np.median(lum[l == i]) < 0.66 * tone(l == main).max():
            continue  # the shine on a dark hoof, looked at below
        if tone(l == i).mean() < 0.97 * tone(l == main).mean():
            far |= l == i
    # A strip beside a near leg is the edge of a far leg too, even when it is lit or very thin. Never the tail.
    for i in range(1, n):
        x, y, w, h, count = st[i]
        if i == main or (far & (l == i)).any() or h < 0.12 * size or h < 2 * w or ce[i][1] < bc[1]:
            continue
        if y + h < ground - 0.22 * size or count < 40 or (im[l == i].min(1) > 225).mean() > 0.5:
            continue
        if min(np.hypot(xx - q[0], yy - q[1])[l == i].min() for q in (P["tail_base"], P["tail_tip"])) < 0.08 * size:
            continue
        if cv2.distanceTransform((l == i).astype(np.uint8), 2, 5).max() >= 2:
            far |= l == i
    # The vision model points at the far paws. A lit or pale far leg is found that way.
    paw = lambda n: l[tuple(snap(paint, P[n])[::-1])]
    near = {main, paw("near_front_paw"), paw("near_hind_paw")}
    for n_ in ("far_front_paw", "far_hind_paw"):
        i = paw(n_)
        if i not in near and 0.002 * area < st[i, 4] < 0.1 * area and st[i, 1] > bc[1] and ce[i][1] > bc[1]:
            far |= l == i
    far0 = far.copy()
    black = ink.copy()  # the ink, and the lighter shine on a dark hoof
    if far.sum():  # small closed bits against a far leg, such as toes, go with it
        da, dm = [cv2.distanceTransform((~q).astype(np.uint8), 2, 5) for q in (far0, l == main)]
        for i in range(1, n):
            if 20 < st[i, 4] < 0.012 * area and np.median(lum[l == i]) < 0.8 * min(tone(l == main).max(), tone(far0).max()):
                black |= l == i
            elif (
                i != main
                and 20 < st[i, 4] < 0.004 * area
                and (ce[i][1] > bc[1])
                and (
                    da[l == i].min() < 0.6 * dm[l == i].min()
                    or (
                        da[l == i].min() < 0.05 * size
                        and abs(tone(l == i).mean() - tone(far0).mean())
                        < 0.5 * abs(tone(l == i).mean() - tone(l == main).mean())
                    )
                )
            ):
                far |= l == i
    # Paper shut in between a near and a far leg. On a white animal it cannot be told from fur, so it stays.
    if far.any() and np.median(im[l == main].min(1)) < 215:
        close = [grow(q, int(0.03 * size)) for q in (far, l == main)]
        for i in range(1, len(whites)):
            x, y, w, h, count = whites[i]
            gap = white == i if count < 0.05 * area and y > bc[1] and h > 0.05 * size else None
            if gap is not None and i not in edge and np.median(im[gap].min(1)) > 249 and all((gap & q).any() for q in close):
                gap = grow(gap, 1)
                fg &= ~gap
                paint &= ~gap
                ink &= ~gap
    keep = paint & ~far & ~black
    keep = cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_OPEN, el(2)) > 0
    df = cv2.distanceTransform((~far).astype(np.uint8), 2, 5)
    dk = cv2.distanceTransform((~keep).astype(np.uint8), 2, 5)
    # A dark hoof or sock is as black as the outline but thicker. Each goes whole with the leg that stands on it.
    opened = lambda m, r: cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, el(r)) > 0
    inner = opened(black & (lum > 1.35 * np.percentile(lum[ink], 20)), 3)  # hooves that touch, parted by their outline
    whole = comps(opened(black, max(4, int(t * 0.45))), 4)[1]
    whole[np.isin(whole, np.unique(whole[inner]))] = 0
    solid, other = np.zeros_like(fg), np.zeros_like(fg)
    for lab in (comps(inner, 4)[1], whole) if far.any() else ():
        for i in range(1, lab.max() + 1):
            q = lab == i
            if not q.any() or df[q].min() > 2.2 * t:
                continue
            up = np.any([np.roll(q, -int(k * t), 0) for k in (1.5, 2, 2.5, 3)], 0)  # what stands on it
            on, off = (up & keep).sum(), (up & far).sum()
            if on > 1.5 * off or on == off and dk[q].mean() < 0.5 * df[q].mean():
                # A far hoof of the same black can hang on at the heel. The near hoof is as wide as its leg there.
                over = np.nonzero((up & keep).any(0))[0]
                span = (xx > over.min() - 0.3 * t) if over.size else q
                solid |= grow(q & span, int(t * 0.6)) & black & span
                other |= grow(q, int(t * 0.6)) & black & ~span
            else:
                other |= grow(q, int(t * 0.6)) & black
    other &= ~solid & (dk > 0.5 * t)
    line = ink & ~solid & (df < 2.2 * t) & (dk > t - 2)
    body = biggest(fg & ~(far | line | other)) if far.any() else fg.copy()
    if far.any():
        op = cv2.morphologyEx(body.astype(np.uint8), cv2.MORPH_OPEN, el(4)) > 0
        body = biggest(body & ~((df < 5 * t) & ~grow(op, 1)))
        # Dots of ink left where a far leg touched the outline. A median keeps the line and drops the dots.
        calm = cv2.medianBlur(body.astype(np.uint8), 2 * int(t * 0.6) + 1) > 0
        body = biggest(np.where(df < 2.5 * t, calm & body, body))
        # Where a far leg was cut off, smooth the edge and draw its line again in one piece.
        beside = (df < 2.2 * t) & (dk < 1.5 * t)
        even = cv2.GaussianBlur(body.astype(np.float32), (0, 0), t * 0.3) > 0.5
        body = biggest(np.where(beside, even & fg, body))
        seam = body & beside & ~shrink(body, max(2, int(t * 0.3))) & grow(fg & ~body, int(t * 0.3))
        k = cv2.GaussianBlur(seam.astype(np.float32), (0, 0), 0.8)[..., None]
        im = (im * (1 - k) + np.median(im[ink & (lum < np.median(lum[ink]) + 1)], 0) * k).astype(np.uint8)
    log(f"far legs {'found' if far.any() else 'not separate'}, outline {t:.0f} px")
    # 3. Trunk and tail: a centre line, and the region beyond the place where it joins.
    dt = cv2.distanceTransform(body.astype(np.uint8), 2, 5)
    cost = np.where(body, 1 / (0.03 + dt / dt.max()) ** 2, 1000000.0)[::2, ::2]

    def limb(a, b):
        a, b = (snap(body, a), snap(body, b))
        path = np.array(route_through_array(cost, (a[1] // 2, a[0] // 2), (b[1] // 2, b[0] // 2))[0])[:, ::-1] * 2.0
        k = max(3, len(path) // 60)
        pad = np.pad(path, ((4 * k, 4 * k), (0, 0)), "edge")
        line = np.stack([np.convolve(pad[:, i], np.ones(8 * k + 1) / (8 * k + 1), "valid") for i in (0, 1)], 1)
        line = line[np.linspace(0, len(line) - 1, 60).astype(int)]
        for j in range(0, 36):
            c, d = (line[j], line[min(59, j + 3)] - line[max(0, j - 1)])
            d = d / (np.linalg.norm(d) + 1e-06)
            q = np.array([-d[1], d[0]])
            r = dt[int(c[1]), int(c[0])] * 1.7 + 8
            m = body.astype(np.uint8).copy()
            cv2.line(m, tuple((int(v) for v in c - q * r)), tuple((int(v) for v in c + q * r)), 0, 3)
            _, lab, _, _ = comps(m, 4)
            tip = lab[b[1], b[0]]
            if tip and tip != lab[bc[1], bc[0]] and ((lab == tip).sum() < 0.25 * area):
                return (line[j:], lab == tip)
        return None

    trunk = limb(P["trunk_base"], P["trunk_tip"]) if nose else None
    tail = limb(P["tail_base"], P["tail_tip"])
    log(f"trunk {'found' if trunk else 'none'}, tail {'found' if tail else 'none'}")
    need(trunk or not nose, "trunk touches the body")
    torso = body.copy()
    for q in (trunk, tail):
        if q:
            torso &= ~q[1]
    # 4. Legs: rows of the shape near the ground, up to where the belly closes the gap.
    foot = int(np.nonzero(torso)[0].max())
    r = runs(torso[int(foot - 0.07 * size)], 0.03 * size)
    need(2 <= len(r) <= 4, "legs are not separate")
    gaps = [(b[0] - a[1], (a[1] + b[0]) / 2) for a, b in zip(r, r[1:])]
    mid = int(max(gaps)[1])
    belly = foot
    while belly > 0 and (not torso[belly, mid]):
        belly -= 1
    L = foot - belly
    hip, knee = (belly - 0.45 * L, belly + 0.38 * L)
    need(L > 0.12 * size, "legs are too short to walk")

    def at(y, a, b):
        c = (a + b) / 2
        q = runs(torso[int(y)], 4)
        q = [u for u in q if u[1] > a and u[0] < b]
        u = min(q, key=lambda u: abs((u[0] + u[1]) / 2 - c)) if q else (a, b)
        return u

    legs = []
    for a, b in r:
        k = at(knee, a, b)
        top = at(belly + 0.1 * L, *k)
        half = min((k[1] - k[0]) / 2, 0.22 * size)
        cx = lambda u: (u[0] + u[1]) / 2
        legs.append(
            {
                "side": "hind" if (a + b) / 2 < mid else "front",
                "hip": [cx(top), hip],
                "knee": [cx(k), knee],
                "foot": [[a + 3, foot], [cx((a, b)), foot], [b - 3, foot]],
                "half": half,
                "runs": (a, b),
            }
        )
    log(f"{len(legs)} leg(s) in the main shape, leg length {L:.0f} px")
    # 5. Far legs are redrawn whole: shaded copies of the near ones, standing where the drawn ones stood.
    farlegs = []
    if far.any() and len(legs) == 2:
        shade = np.clip(tone(far) / tone((l == main) & (yy > belly - 0.3 * L)), 0.4, 1)
        for g in legs:
            m = np.zeros_like(torso)
            # Above this row the near leg widens into the thigh. The far leg goes straight up behind the body instead.
            thigh = belly + 0.2 * L
            edge = at(thigh, *g["runs"])
            axis = lambda y: np.interp(y, [hip, knee, foot], [g["hip"][0], g["knee"][0], g["foot"][1][0]])
            for y in range(int(hip), foot + 1):
                c = axis(y)
                # Below the thigh everything drawn near the axis counts: where toes begin, a row holds the leg and a toe apart.
                a, b = (0, W) if y > thigh else [c + e - axis(thigh) for e in edge]
                wd = g["half"] * (1.15 + 2 * max(0, y - knee) / L)
                cap = (y - hip) / g["half"]
                if cap < 1:  # a round top, so no cut edge can ever look out from behind the body
                    wd *= np.sqrt(max(0, 1 - (1 - cap) ** 2))
                a, b = (max(a, c - wd), min(b, c + wd))
                m[y, int(max(0, a)) : int(b)] = True
            m = biggest(cv2.morphologyEx((m & torso).astype(np.uint8), cv2.MORPH_OPEN, el(int(g["half"] * 0.35))) > 0)
            m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), max(1, g["half"] * 0.12)) > 0.5
            need(np.nonzero(m)[0].max() > foot - 0.15 * L, "a far leg without a foot")
            rim = (m & ~shrink(np.pad(m, 9), max(2, round(t * 0.7)))[9:-9, 9:-9])[..., None]  # a whole outline, also where it was cut
            side = far0 & (xx < mid if g["side"] == "hind" else xx >= mid)
            if side.sum() > 0.002 * area:
                ys, xs = np.nonzero(side & (yy > np.nonzero(side)[0].max() - 0.05 * size))
                off = [xs.max() - g["foot"][2][0], np.nonzero(side)[0].max() - foot + t]
            else:
                off = [g["half"] * 0.8, -0.02 * size]
            off = [float(np.clip(off[0], -1.6 * g["half"], 1.8 * g["half"])), float(np.clip(off[1], -0.12 * size, 0))]
            cv2.imwrite(
                f"{out}/layers/far-{g['side']}.png",
                np.dstack(
                    [np.where(rim, inkc, np.where(black[..., None], im, im * shade)).astype(np.uint8), (soft(m) * 255).astype(np.uint8)]
                ),
            )
            # The top of the leg stays behind the body. Only the part below moves out to where the leg was drawn.
            lo, hi = (0, W)
            for y in range(int(hip + off[1]), int(hip + g["half"])):
                u = at(y, g["hip"][0] - g["half"], g["hip"][0] + g["half"])
                lo, hi = (max(lo, u[0]), min(hi, u[1]))
            room = [lo + t + g["half"] * 1.15 - g["hip"][0], hi - t - g["half"] * 1.15 - g["hip"][0]]
            top = float(np.clip(off[0], *room)) if room[0] < room[1] else 0.0
            farlegs.append({"side": g["side"], "off": off, "top": top})
    # 6. Ear: its own layer when the outline closes it, otherwise the skin itself is stretched.
    base = im.copy()
    alpha = body.copy()
    e = snap(paint & body, P["ear_center"])
    i = l[e[1], e[0]]
    ear = None
    root = P["ear_attachment_edge"]
    # Under a mane the face is a closed shape too. It is never an ear when it holds the head's middle, the nose or an eye.
    face = [P["head_center"], P["nose_tip"]] + [[(q[0] + q[2]) / 2, (q[1] + q[3]) / 2] for q in P["eyes"]]
    x0, y0, w, h = st[i, :4]
    holds = any(x0 < q[0] < x0 + w and y0 < q[1] < y0 + h for q in face)
    if i != main and i > 0 and not holds and (0.008 * area < st[i, 4] < 0.2 * area):
        m = cv2.morphologyEx((l == i).astype(np.uint8), cv2.MORPH_CLOSE, el(int(t))) > 0
        m = biggest(cv2.morphologyEx(np.pad(m, 1).astype(np.uint8), cv2.MORPH_CLOSE, el(3))[1:-1, 1:-1] > 0)
        ear = (m | grow(m, int(t * 1.5)) & ink) & body
        ear = biggest(cv2.morphologyEx(ear.astype(np.uint8), cv2.MORPH_OPEN, el(4)) > 0)
        hole = grow(ear, 3) & body
        x0, y0, w, h = cv2.boundingRect(ear.astype(np.uint8))
        rest = body & ~hole
        k = int(max(w, h) * 0.55)
        pad = k + 4
        closed = cv2.morphologyEx(np.pad(rest, pad).astype(np.uint8), cv2.MORPH_CLOSE, el(k))[pad:-pad, pad:-pad] > 0
        fill = hole & closed
        src = rest & ~grow(ink, 2)
        sm = im.astype(np.float32) * src[..., None]
        wt = src.astype(np.float32)
        col = np.zeros_like(sm)
        have = np.zeros(wt.shape, np.float32)
        for sg in (6, 14, 30, 60, 120):
            a = cv2.GaussianBlur(sm, (0, 0), sg)
            b = cv2.GaussianBlur(wt, (0, 0), sg)
            u = (1 - have) * np.clip(b * 12, 0, 1)
            col += a / (b[..., None] + 1e-06) * u[..., None]
            have += u
        base = np.where(hole[..., None], col / (have[..., None] + 1e-06), base).clip(0, 255).astype(np.uint8)
        alpha = rest | fill
        rim = alpha & ~shrink(alpha, int(t * 0.7)) & grow(fill, 2) & hole
        k = cv2.GaussianBlur(rim.astype(np.float32), (0, 0), 0.8)[..., None]
        base = (base * (1 - k) + inkc * k).astype(np.uint8)
        cv2.imwrite(out + "/layers/ear.png", np.dstack([im, (soft(ear, 0) * 255).astype(np.uint8)]))
        box = [x0, y0, x0 + w, y0 + h]
    else:
        d = 0.13 * size
        box = [P["ear_center"][0] - d, P["ear_center"][1] - d, P["ear_center"][0] + d, P["ear_center"][1] + d]
    log(f"ear {'cut out' if ear is not None else 'stretched in place'}")
    # 7. Eyes: tighten each box to the drawn eye, then paint a closed lid. Every eye that shows must close.
    need(P["eyes"], "no visible eye")
    shut = base.astype(np.float32)
    found = []
    inside = shrink(np.pad(alpha, 20), int(t * 0.8))[20:-20, 20:-20]  # a lid never covers the outline of the face
    for x0, y0, x1, y1 in P["eyes"]:
        mx, my = ((x1 - x0) * 0.15 + 3, (y1 - y0) * 0.15 + 3)
        win = np.zeros_like(fg)
        win[int(y0 - my) : int(y1 + my), int(x0 - mx) : int(x1 + mx)] = 1
        core = np.zeros_like(fg)
        core[int(y0) : int(y1), int(x0) : int(x1)] = 1
        rest = grow(win, 12) & ~win & paint
        pale = rest.any() and np.median(im[rest].min(1)) > 200  # on white fur, white is not the eye
        eye = win & body & (ink | (core if pale else im.min(2) > 218))
        eye = cv2.morphologyEx(eye.astype(np.uint8), cv2.MORPH_CLOSE, el(3)) > 0
        n, q, qs, _ = comps(eye)
        if n < 2:
            continue
        j = 1 + int(np.argmax([(core & (q == i)).sum() for i in range(1, n)]))
        x, y, w, h = [int(v) for v in qs[j, :4]]
        m = np.zeros((H, W), np.uint8)
        cv2.ellipse(m, (x + w // 2, y + h // 2), (w // 2 + 3, h // 2 + 3), 0, 0, 360, 1, -1)
        m = (m > 0) | grow(q == j, 2)
        ring = (grow(m, 12) & ~grow(m, 3) & paint & body).astype(np.float32)
        if not ring.any():
            continue
        skin = np.median(im[ring > 0], 0)
        # The lid takes the colours around the eye, so a blush or a shadow runs on through it.
        sg = max(w, h) * 0.5
        near = cv2.GaussianBlur(ring, (0, 0), sg)[..., None]
        lid = (cv2.GaussianBlur(im * ring[..., None], (0, 0), sg) + skin * 0.002) / (near + 0.002)
        k = cv2.GaussianBlur((m & inside).astype(np.float32), (0, 0), 1.2)[..., None]
        shut = shut * (1 - k) + lid * k
        u = np.linspace(-1, 1, 30)
        arc = np.stack([x + w / 2 + u * w * 0.5, y + h * 0.62 - h * 0.24 * (1 - u * u)], 1)
        shut = np.ascontiguousarray(shut.clip(0, 255).astype(np.uint8))
        cv2.polylines(
            shut, [np.round(arc * 8).astype(np.int32)], False, inkc.tolist(), max(3, round(t * 0.7)), cv2.LINE_AA, 3
        )
        shut = shut.astype(np.float32)
        found.append(([x, y, w, h], skin))
    need(found, "no visible eye")
    (x, y, w, h), skin = found[0]
    shut = shut.clip(0, 255).astype(np.uint8)
    if tail:  # its own layer, or a mesh cell that holds tail and leg would tear when they part
        cx, cy = tail[0][0]
        joint = np.hypot(xx - cx, yy - cy) < dt[int(cy), int(cx)] * 1.5 + 6  # both layers cover the joint, so no gap shows
        held = tail[1] | grow(tail[1], 4) & body & joint
        cv2.imwrite(out + "/layers/tail.png", np.dstack([im, (np.minimum(soft(held, 0), soft(body)) * 255).astype(np.uint8)]))
        alpha &= ~tail[1] | grow(torso, 10) & joint
    A = (soft(alpha) * 255).astype(np.uint8)
    cv2.imwrite(out + "/layers/body.png", np.dstack([base, A]))
    cv2.imwrite(out + "/layers/shut.png", np.dstack([shut, A]))
    # 8. How strongly each part of the skin follows each bone.
    core = torso & (yy < belly + 2)
    g = core[::2, ::2]
    cst = np.where(g, 1.0, 100000.0)
    seeds = [bc] + [snap(core, (x["hip"][0], y)) for x in legs for y in (hip, bc[1])] + [snap(core, P["tail_base"])]
    hc = snap(core, P["head_center"])
    db = MCP_Geometric(cst).find_costs([(p[1] // 2, p[0] // 2) for p in seeds])[0]
    dh = MCP_Geometric(cst).find_costs([(hc[1] // 2, hc[0] // 2)])[0]
    hw = ss(-0.45, 0.3, (db - dh) / (db + dh + 1e-06))
    hw[~g] = 0
    hw = cv2.resize(hw.astype(np.float32), (W, H))
    inner = cv2.resize(cv2.erode(g.astype(np.uint8), el(2)), (W, H), interpolation=cv2.INTER_NEAREST) > 0
    _, ix = cv2.distanceTransformWithLabels((~inner).astype(np.uint8), 2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    lt = np.zeros(ix.max() + 1, int)
    lt[ix[inner]] = np.nonzero(inner.ravel())[0]
    # Carried past the edge, so the outline moves with the skin.
    hw = cv2.GaussianBlur(hw.ravel()[lt[ix]].reshape(H, W), (0, 0), 0.02 * size)
    ring = core & (abs(hw - 0.5) < 0.12)
    need(ring.any(), "no neck")
    neck = [float(xx[ring].mean()), float(yy[ring].mean())]
    part = np.zeros((H, W), np.uint8)
    part[torso] = 1
    if trunk:
        part[trunk[1]] = 2
    _, idx = cv2.distanceTransformWithLabels((part == 0).astype(np.uint8), 2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    lut = np.zeros(idx.max() + 1, int)
    on = part > 0
    lut[idx[on]] = np.nonzero(on.ravel())[0]
    near = lut[idx]
    gap = cv2.distanceTransform((part == 0).astype(np.uint8), 2, 5)

    def along(line, p):
        d = np.linalg.norm(line - p, axis=1)
        return float(np.argmin(d) / (len(line) - 1))

    swing = [
        round(along(tail[0], np.array([i * W / NX, j * H / NY])), 4) if tail else 0 for j in range(NY + 1) for i in range(NX + 1)
    ]
    V = []
    for j in range(NY + 1):
        for i in range(NX + 1):
            p = np.array([i * W / NX, j * H / NY])
            if gap[min(H - 1, int(p[1])), min(W - 1, int(p[0]))] > 30:  # empty paper, no layer reaches it
                V.append([0, 0, -1, -1, -1, 0, 0])
                continue
            o = near[min(H - 1, int(p[1])), min(W - 1, int(p[0]))]
            k = part.flat[o]
            v = [0, 0, -1, -1, -1, 0, 0]  # head, ear, trunk, unused, leg, thigh, shin
            if k == 2:
                v[0] = 1
                v[2] = along(trunk[0], p)
            else:
                qy, qx = divmod(int(o), W)
                lg = [
                    (abs(p[0] - np.interp(p[1], [hip, knee, foot], [g["hip"][0], g["knee"][0], g["foot"][1][0]])), n)
                    for n, g in enumerate(legs)
                ]
                d, n = min(lg)
                h = legs[n]["half"]
                f = 1 - ss(h * 1.3, h * 2.5, d) * (1 - ss(belly - 0.02 * L, belly + 0.2 * L, p[1]))
                v[4] = n
                v[5] = round(float(ss(hip, belly + 0.12 * L, p[1]) * f), 4)
                v[6] = round(float(ss(knee - 0.26 * L, knee + 0.26 * L, p[1]) * f), 4)
                v[0] = round(float(hw[qy, qx]) * (1 - v[5]), 4)
                if ear is None:
                    ex, ey = (
                        (p[0] - (box[0] + box[2]) / 2) / (box[2] - box[0]) * 2,
                        (p[1] - (box[1] + box[3]) / 2) / (box[3] - box[1]) * 2,
                    )
                    v[1] = round(float(ss(0, 1, 1.25 - np.hypot(ex, ey))), 4)
            V.append(v)
    grid = {}
    for f in sorted(os.listdir(out + "/layers")):
        a = cv2.imread(out + "/layers/" + f, -1)[..., 3]
        a = grow(a > 0, 2)
        grid[f[:-4]] = [
            j * NX + i
            for j in range(NY)
            for i in range(NX)
            if a[int(j * H / NY) : int((j + 1) * H / NY) + 1, int(i * W / NX) : int((i + 1) * W / NX) + 1].any()
        ]
    for g in legs:
        g.pop("runs")
    x0, y0, x1, y1 = (
        np.nonzero(fg.any(0))[0].min(),
        np.nonzero(fg.any(1))[0].min(),
        np.nonzero(fg.any(0))[0].max(),
        foot,
    )
    rig = {
        "w": W,
        "h": H,
        "nx": NX,
        "ny": NY,
        "foot": foot,
        "belly": belly,
        "legLength": L,
        "box": [int(v) for v in (x0, y0, x1, y1)],
        "center": [float(bc[0]), float(bc[1])],
        "neck": neck,
        "head": [float(v) for v in hc],
        "legs": legs,
        "far": farlegs,
        "trunk": trunk[0].tolist() if trunk else None,
        "tail": tail[0].tolist() if tail else None,
        "ear": {"root": root, "box": [float(v) for v in box], "cut": ear is not None},
        "eye": [x, y, w, h],
        "skin": skin[::-1].tolist(),
        "ink": inkc[::-1].tolist(),
        "weights": V,
        "swing": swing,
        "cells": grid,
    }
    with open(out + "/rig.json", "w") as f:
        json.dump(rig, f, default=float)


if __name__ == "__main__":
    try:
        build(sys.argv[1], sys.argv[2], sys.argv[3] == "1")
    except Unusable as reason:
        print(reason, file=sys.stderr)
        sys.exit(3)
    except (IndexError, ValueError) as problem:  # an empty region, a point outside the shape
        print("unexpected shape:", problem, file=sys.stderr)
        sys.exit(3)
