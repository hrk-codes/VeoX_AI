"""The VeoX cut-out engine. It reads checked numbers and pictures, never code.

engine.py prepare job.json   cut every drawing out of its magenta background and draw the in-between frames
engine.py shoot   job.json   animate one shot and pipe its frames to FFmpeg
engine.py still   job.json   one frame of a shot as a picture
"""

import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import cv2, numpy as np

W, H, FPS = 1920, 1080, 24
SIDE = 768  # every drawing is brought to this square
FINE, QUICK = 704, 512  # size of a cut drawing, and of an in-between frame that is seen for a moment
BETWEEN = 6  # steps from one pose to the next
KEY = np.array([255, 0, 255], np.float32)
TAU = 2 * np.pi
cv2.setNumThreads(4)
smooth = lambda u: u * u * (3 - 2 * u)


# ---------- cutting ----------


def pink(image):
    """How much magenta is in a colour."""
    return np.minimum(image[..., 0], image[..., 2]) - image[..., 1]


def cut(image, own=None):
    """Magenta to transparent. Returns premultiplied BGRA. "own" is how pink the subject itself is, known for in-between frames."""
    image = image.astype(np.float32)
    edge = np.concatenate([image[:6].reshape(-1, 3), image[-6:].reshape(-1, 3), image[:, :6].reshape(-1, 3), image[:, -6:].reshape(-1, 3)])
    back = np.median(edge, 0)
    away = np.linalg.norm(image - back, axis=2)
    count, label, stats, _ = cv2.connectedComponentsWithStats((away < 75).astype(np.uint8), connectivity=4)
    large = np.zeros(count, bool)
    large[1:] = stats[1:, cv2.CC_STAT_AREA] > 40
    empty = large[label]
    depth = cv2.distanceTransform((~empty).astype(np.uint8), cv2.DIST_L2, 3)
    inside = depth > 2.6
    alpha = np.where(inside, 1, np.clip((away - 35) / 200, 0, 1) * ~empty)
    # The soft edge takes its colour from the drawing just inside it, so no pink line is left.
    weight = inside.astype(np.float32)
    near = cv2.blur(image * weight[..., None], (7, 7)) / np.maximum(cv2.blur(weight, (7, 7)), 1e-4)[..., None]
    colour = np.where((inside | (cv2.blur(weight, (7, 7)) < 0.01))[..., None], image, near)
    if own is not None:
        # Between two poses a limb may be half faded into the background. Take that much magenta out again.
        fade = np.clip((pink(image) - own - 12) / np.maximum(255 - own, 1), 0, 1)
        seen = np.maximum(1 - fade, 0.02)
        colour = np.where((fade > 0)[..., None], np.clip((colour - KEY * fade[..., None]) / seen[..., None], 0, 255), colour)
        alpha = np.minimum(alpha, 1 - fade)
    # Loose specks far from the subject are faults of the drawing.
    count, label, stats, _ = cv2.connectedComponentsWithStats((alpha > 0.3).astype(np.uint8), connectivity=8)
    if count > 2:
        keep = stats[:, cv2.CC_STAT_AREA] > 0.004 * stats[1:, cv2.CC_STAT_AREA].max()
        keep[0] = False
        alpha = alpha * cv2.dilate(keep[label].astype(np.uint8), np.ones((5, 5)))
    return np.dstack([colour * alpha[..., None], alpha * 255]).round().astype(np.uint8)


def box(sprite):
    ys, xs = np.where(sprite[..., 3] > 100)
    if len(ys) < 400:
        sys.exit("nothing drawn")
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


def torn(sprite):
    """Half-faded pixels for every pixel of outline. A limb that dissolves between two poses has many of them."""
    alpha = sprite[..., 3]
    return ((alpha > 20) & (alpha < 235)).sum() / max(1, np.count_nonzero(cv2.Canny((alpha > 100).astype(np.uint8) * 255, 50, 150)))


def on_key(sprite):
    return (sprite[..., :3] + KEY * (1 - sprite[..., 3:] / 255.0)).round().astype(np.uint8)


def prepare(job):
    root = Path("sprites")
    boxes = {}

    def one(member):
        who = member["who"]
        (root / who).mkdir(parents=True, exist_ok=True)
        sprites = {}
        for name, file in member["pictures"].items():
            image = cv2.imread(file)
            if image.shape[:2] != (SIDE, SIDE):
                image = cv2.resize(image, (SIDE, SIDE), interpolation=cv2.INTER_AREA)
            sprites[name] = cut(image)
        base = box(sprites["base"])
        for name, sprite in sprites.items():
            # Feet stay on one line. Wings and fins may hang lower, so those poses stay where they were drawn.
            if name != "base" and member["moves"] not in ("fly", "swim", "float"):
                down = base[3] - box(sprite)[3]
                sprites[name] = cv2.warpAffine(sprite, np.float32([[1, 0, 0], [0, 1, down]]), (SIDE, SIDE))
        # One square around all poses, so that no pixel is spent on empty background.
        every = np.array([box(s) for s in sprites.values()])
        x0, y0, x1, y1 = [*every[:, :2].min(0) - 12, *every[:, 2:].max(0) + 12]
        side = max(x1 - x0, y1 - y0)
        k = FINE / side
        move = np.float32([[k, 0, k * (side - x0 - x1) / 2], [0, k, k * (side - y0 - y1) / 2]])
        for name, sprite in sprites.items():
            sprites[name] = cv2.warpAffine(sprite, move, (FINE, FINE), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
            cv2.imwrite(str(root / who / f"{name}.png"), sprites[name])
        boxes[who] = [base[0] * k + move[0, 2], base[1] * k + move[1, 2], base[2] * k + move[0, 2], base[3] * k + move[1, 2]]
        boxes[who] = [float(v) for v in boxes[who]]
        return who, sprites

    with ThreadPoolExecutor(4) as pool:
        drawn = dict(pool.map(one, job["members"]))
    (root / "boxes.json").write_text(json.dumps(boxes))
    if job.get("rife") and job["pairs"]:
        between(job, drawn, root)


def between(job, drawn, root):
    """All in-betweens in one run. The pictures are laid in a row in which neighbours are pairs as often as possible."""
    left = [tuple(p) for p in job["pairs"]]
    row = []
    while left:
        at = row[-1] if row else None
        step = next(((p, p[2] if p[1] == at[1] else p[1]) for p in left if at and p[0] == at[0] and at[1] in p[1:]), None)
        if not step:
            # Begin a new walk at a pose with only one neighbour, if there is one.
            ends = [(p[0], n) for p in left for n in p[1:]]
            start = min(ends, key=ends.count)
            row.append(start)
            continue
        left.remove(step[0])
        row.append((at[0], step[1]))
    source, target = Path("pairs/in"), Path("pairs/out")
    source.mkdir(parents=True)
    target.mkdir()
    for i, (who, name) in enumerate(row):
        cv2.imwrite(str(source / f"{i:04}.png"), on_key(cv2.resize(drawn[who][name], (QUICK, QUICK), interpolation=cv2.INTER_AREA)))
    subprocess.run(
        [job["rife"] + "/" + job["program"], "-i", str(source.resolve()), "-o", str(target.resolve()),
         "-n", str(len(row) * BETWEEN), "-m", job["model"], "-j", "2:2:4"],
        cwd=job["rife"], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120,
    )  # fmt: skip
    files = sorted(target.glob("*.png"))

    def keep(i):
        (who, a), (other, b) = row[i], row[i + 1]
        pair = next((p for p in job["pairs"] if p[0] == who == other and {p[1], p[2]} == {a, b}), None)
        if not pair:
            return
        solid = [drawn[who][n] for n in (a, b)]
        own = max(0, *(float(np.percentile(pink(s[s[..., 3] == 255].astype(np.float32)), 99)) for s in solid))
        out = root / who / f"{pair[1]}+{pair[2]}"
        out.mkdir(exist_ok=True)
        images = [cut(cv2.imread(str(files[i * BETWEEN + k])), own) for k in range(1, BETWEEN)]
        faults = [torn(image) for image in images]
        good = [k for k, fault in enumerate(faults) if fault <= 1.6 * min(faults)]
        for k in range(BETWEEN - 1):
            best = min(good, key=lambda g: abs(g - k))
            cv2.imwrite(str(out / f"{k + 1 if a == pair[1] else BETWEEN - 1 - k}.png"), images[best])

    with ThreadPoolExecutor(4) as pool:
        list(pool.map(keep, range(len(row) - 1)))


# ---------- acting ----------


class Actor:
    def __init__(self, plan, member, box_, number):
        self.plan, self.member, self.box, self.number = plan, member, box_, number
        self.steps = plan["steps"]
        self.moves = member["moves"]
        high = member["size"] / 100 * H
        width, height = box_[2] - box_[0], box_[3] - box_[1]
        self.scale = min(high / height, 0.8 * W / width)
        self.high, self.wide = height * self.scale, width * self.scale
        self.pixels, self.edges = {}, {}
        self.spans = spans(self.steps, member["pictures"])
        self.turns = self.facing()

    def facing(self):
        side = -1 if self.plan.get("faces") == "left" else 1
        turns, x = [], self.plan["x"]
        for i, s in enumerate(self.steps):
            if s["do"] not in ("stay", "tug", "held", "bounce", "roll") and abs(s["x"] - x) > 3:
                side = 1 if s["x"] > x else -1
            elif i == 0 and not self.plan.get("faces"):
                later = [q for q in self.steps if abs(q["x"] - x) > 3]
                side = 1 if not later or later[0]["x"] > x else -1
            turns.append(side if self.moves != "ball" else 1)
            x = s["x"]
        return turns

    def at(self, t):
        i = next((i for i, s in enumerate(self.steps) if t < s["to"]), len(self.steps) - 1)
        s = self.steps[i]
        before = self.steps[i - 1] if i else self.plan
        return i, s, before, float(np.clip((t - s["from"]) / max(1e-6, s["to"] - s["from"]), 0, 1))

    def place(self, t, cast):
        """Lowest point on screen in percent, height above its ground, turn in degrees, squash, and whether a shadow falls."""
        i, s, before, u = self.at(t)
        do, long = s["do"], s["to"] - s["from"]
        x0, y0, x1, y1 = before["x"], before["y"], s["x"], s["y"]
        ease = 0.5 * u + 0.5 * smooth(u)
        x, y, lift, turn, sx, sy = x0 + (x1 - x0) * ease, y0 + (y1 - y0) * ease, 0, 0, 1, 1
        tall = self.high / H * 100
        ground = self.moves in ("walk", "ball", "slide")
        wave = np.sin(TAU * t / 2.3 + self.number * 1.7)
        if do == "held":
            carrier = cast[s["by"]]
            a, b, now = carrier.place(s["from"], cast), carrier.place(s["to"] - 1e-3, cast), carrier.place(t, cast)
            k = smooth(min(1, u * long / 0.35))
            x = now[0] + (x0 - a[0]) * (1 - k) + (x1 - b[0]) * k
            y = now[1] - now[2] + (y0 - a[1] + a[2]) * (1 - k) + (y1 - b[1] + b[2]) * k
            ground = False
        elif do in ("walk", "run"):
            _, _, _, half = self.cycle(t)
            lift = (0.02 if do == "walk" else 0.05) * tall * abs(np.sin(np.pi * half))
            turn = 1.5 * self.turns[i] if do == "run" else 0
        elif do == "fly":
            _, _, _, half = self.cycle(t)
            lift = 1.1 * np.sin(np.pi * half) + 0.8 * wave
            turn = float(np.clip((y1 - y0) * 0.5, -22, 30)) * np.sin(np.pi * min(1, u * 1.4)) * self.turns[i]
        elif do == "hop":
            n = max(1, round(long / 0.6))
            v = (u * n) % 1 if u < 1 else 1
            far = (np.floor(u * n) + np.clip((v - 0.18) / 0.64, 0, 1)) / n if u < 1 else 1
            x, y = x0 + (x1 - x0) * far, y0 + (y1 - y0) * far
            jump = np.clip((v - 0.18) / 0.64, 0, 1)
            lift = min(22, 0.45 * tall) * 4 * jump * (1 - jump)
            press = np.sin(np.pi * np.clip(v / 0.18, 0, 1)) + np.sin(np.pi * np.clip((v - 0.82) / 0.18, 0, 1))
            sy, sx = 1 - 0.13 * press + 0.05 * (0 < jump < 1), 1 + 0.09 * press
        elif do == "arc":
            x, y = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u
            lift = max(9, 0.28 * abs(x1 - x0)) * 4 * u * (1 - u)
            if self.moves not in ("ball", "fly"):
                turn = (-18 + 36 * u) * self.turns[i]
        elif do == "bounce":
            drop = y1 - y0
            tops, times = ([drop], [1.0]) if drop > 6 else ([], [])
            for k in range(1, 5):
                tops.append(max(drop, 24) * 0.5**k)
                times.append(2 * 0.5 ** (k / 2))
            clock = u * sum(times)
            x, y, lift = x0 + (x1 - x0) * (1 - (1 - u) ** 1.6), y1, 0
            for k, (top, span) in enumerate(zip(tops, times)):
                if clock <= span:
                    v = clock / span
                    lift = top * (1 - v * v) if k == 0 and drop > 6 else top * 4 * v * (1 - v)
                    press = max(0, 1 - lift / 3) * (1 - u) * (u > 0.02)
                    sy, sx = 1 - 0.2 * press, 1 + 0.14 * press
                    break
                clock -= span
        elif do == "roll":
            x = x0 + (x1 - x0) * (1 - (1 - u) ** 1.8)
        elif do == "tug":
            pull = np.sin(TAU * t * 2.6) * np.sin(np.pi * u) ** 0.5
            turn, x = 2.4 * pull - 2 * self.turns[i], x + 0.35 * pull
        elif do == "swim":
            lift = 0.9 * wave
        if self.moves == "ball":
            self_x = (x - self.plan["x"]) / 100 * W
            turn = np.degrees(self_x / max(20, self.wide / 2))
        if self.moves == "float":
            lift, turn = lift + 0.5 * wave, 1.3 * np.sin(TAU * t / 3.1)
        if self.moves == "slide" and abs(x1 - x0) > 3 and do == "slide":
            lift += 0.12 * abs(np.sin(TAU * t * 4))
        if self.moves in ("walk", "fly") and do in ("stay", "tug", "held"):
            sy, sx = sy * (1 + 0.013 * wave), sx * (1 - 0.007 * wave)
        return x, y, lift, turn, sx, sy, ground and y > 60 and lift < 45

    def cycle(self, t):
        for a, b, start, end, halves in self.spans:
            if t < end or end == self.spans[-1][3]:
                u = np.clip((t - start) / max(1e-6, end - start), 0, 1) * halves
                return a, b, (1 - abs(1 - u % 2)), u

    def picture(self, t):
        a, b, u, _ = self.cycle(t)
        k = int(round(u * BETWEEN))
        folder = Path("sprites") / self.member["who"]
        file = folder / (f"{a}.png" if k == 0 or a == b else f"{b}.png" if k == BETWEEN else f"{a}+{b}/{k}.png")
        if not file.exists():  # no in-between program on this computer: change pose at once, as in classic cartoons
            file = folder / (f"{a}.png" if u < 0.5 else f"{b}.png")
        if file not in self.pixels:
            image = cv2.imread(str(file), cv2.IMREAD_UNCHANGED)
            size = round(FINE * min(1, self.scale * 1.25))
            self.small = size / FINE
            image = cv2.resize(image, (size, size), interpolation=cv2.INTER_AREA if size < len(image) else cv2.INTER_CUBIC)
            self.pixels[file] = np.clip(image * self.tint, 0, 255).astype(np.uint8)
        self.shown = file
        return self.pixels[file]

    def outline(self, t):
        """Points on the edge of the drawing shown now."""
        image = self.picture(t)
        if self.shown not in self.edges:
            found, _ = cv2.findContours((image[:, :, 3] > 128).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
            self.edges[self.shown] = np.concatenate(found)[:, 0].astype(float) if found else np.zeros((0, 2))
        return self.edges[self.shown]


def string(frame, holder, thing, zoom):
    """A fishing line, a leash or the string of a kite: from the hand or the rod of one figure to the nearest edge of another."""
    (_, m, shift, edge), (_, n, move, other) = holder, thing
    if not len(edge) or not len(other):
        return
    start = m @ edge[np.argmax(edge @ (0.95, -0.3))] + shift  # every drawing faces right, so the hand or rod is its front
    ends = other @ n.T + move
    end = ends[np.argmin(np.sum((ends - start) ** 2, 1))]
    long = np.linalg.norm(end - start)
    u = np.linspace(0, 1, 24)[:, None]
    curve = start + (end - start) * u + np.array([0, 0.06 * long]) * 4 * u * (1 - u)
    cv2.polylines(frame, [np.round(curve * 16).astype(np.int32)], False, (70, 60, 60), max(2, round(2.2 * zoom)), cv2.LINE_AA, 4)


def spans(steps, pictures):
    """Which two drawings are mixed when: [from pose, to pose, start, end, number of half cycles]."""
    out, rest = [], "base"
    for s in steps:
        start, end = s["from"], s["to"]
        if s["do"] in ("walk", "run") and "~step" in pictures:
            first, second, half = "base", "~step", 0.25 if s["do"] == "walk" else 0.16
        elif s["do"] == "fly" and "~up" in pictures and not s.get("pose"):
            first, second, half = "~up", "~down", 0.17
        else:
            first = second = s["pose"] if s.get("pose") in pictures else "base"
            half = 0
            if first + "~" in pictures:  # the same action one moment later
                second, half = first + "~", 0.3 if s["do"] == "tug" else 0.55
        if rest != first:
            change = min(0.3, (end - start) * 0.5)
            out.append((rest, first, start, start + change, 1))
            start += change
        out.append((first, second, start, end, 2 * max(1, round((end - start) / half / 2)) if half else 0))
        rest = first
    return out


# ---------- light, water, air ----------


def blend(frame, image, x, y):
    """Premultiplied BGRA over the frame, cropped at its edges."""
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(W, x + image.shape[1]), min(H, y + image.shape[0])
    if x0 >= x1 or y0 >= y1:
        return
    b, g, r, a = cv2.split(image[y0 - y : y1 - y, x0 - x : x1 - x])
    under = cv2.bitwise_not(a)
    frame[y0:y1, x0:x1] = cv2.add(cv2.multiply(frame[y0:y1, x0:x1], cv2.merge([under] * 3), scale=1 / 255), cv2.merge([b, g, r]))


def dot(frame, x, y, r, colour, alpha, shape="dot", angle=0.0):
    size = int(r * 2 + 6)
    c = size
    image = np.zeros((2 * size, 2 * size), np.uint8)
    if shape == "dot":
        cv2.circle(image, (c, c), max(1, int(r)), 255, -1, cv2.LINE_AA)
    elif shape == "glow":
        g = np.exp(-((np.arange(2 * size) - c) ** 2) / (2 * (r / 2.2) ** 2))
        image = (np.outer(g, g) * 255).astype(np.uint8)
    elif shape == "line":
        cv2.line(image, (c, c), (int(c + r * np.cos(angle)), int(c + r * np.sin(angle))), 255, 3, cv2.LINE_AA)
    else:
        if shape == "heart":
            v = np.linspace(0, TAU, 24)
            p = np.stack([16 * np.sin(v) ** 3, -(13 * np.cos(v) - 5 * np.cos(2 * v) - 2 * np.cos(3 * v) - np.cos(4 * v))], 1) / 16
        elif shape == "star":
            v = np.linspace(0, TAU, 11)[:-1]
            p = np.stack([np.sin(v), -np.cos(v)], 1) * np.where(np.arange(10) % 2, 0.42, 1)[:, None]
        else:
            p = np.array([[-1, 0], [-0.3, -0.45], [0.6, -0.3], [1, 0], [0.5, 0.35], [-0.3, 0.4]])
        turn = np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]])
        cv2.fillPoly(image, [np.int32(p @ turn.T * r + c)], 255, cv2.LINE_AA)
    a = image.astype(np.float32)[..., None] / 255 * alpha
    blend(frame, np.dstack([a * np.float32(colour), a * 255]).astype(np.uint8), int(x) - c, int(y) - c)


def effect(frame, e, t, view, number):
    t -= e["at"]
    long = e["for"]
    if t < 0 or t > long + 0.8:
        return
    rng = np.random.default_rng(number + 11)
    kind = e["do"]
    x, y = e["x"] / 100 * W, e["y"] / 100 * H
    show = min(1, t / 0.3) * np.clip((long + 0.8 - t) / 0.8, 0, 1)
    if kind in ("splash", "dust", "confetti"):
        amount = {"splash": 46, "dust": 16, "confetti": 90}[kind]
        for i in range(amount):
            born = rng.uniform(0, max(0.05, long * 0.6)) if kind != "splash" else rng.uniform(0, min(0.35, long * 0.5))
            a, v, r, c = rng.uniform(-np.pi * 0.93, -np.pi * 0.07), rng.uniform(260, 760), rng.uniform(4, 13), rng.integers(0, 5)
            s = t - born
            if s < 0 or s > 1.3:
                continue
            if kind == "splash":
                px, py = x + np.cos(a) * v * 0.55 * s, y + np.sin(a) * v * s + 1100 * s * s
                if py < y + 8:
                    dot(frame, *view(px, py), r * (1 - s * 0.45), (255, 240, 205), 0.85)
            elif kind == "dust":
                dot(frame, *view(x + np.cos(a) * v * 0.25 * s, y - 40 * s), 14 + 40 * s, (190, 215, 230), 0.4 * (1 - s / 1.3))
            else:
                px, py = x + np.cos(a) * v * s, y + np.sin(a) * v * 1.1 * s + 700 * s * s
                colour = [(80, 90, 240), (70, 200, 250), (110, 210, 120), (240, 170, 80), (210, 110, 230)][c]
                dot(frame, *view(px, py), r, colour, 1 - s / 1.4, "leaf", a + s * 9)
        if kind == "splash":
            for k in range(3):
                s = t - k * 0.22
                if 0 < s < 1.2:
                    px, py = view(x, y)
                    cv2.ellipse(frame, (int(px), int(py)), (int(40 + 190 * s), int(10 + 42 * s)), 0, 0, 360, (255, 245, 225), max(1, int(5 * (1 - s / 1.2))), cv2.LINE_AA)
        return
    if kind in ("rain", "snow", "leaves", "fireflies", "sparkles", "stars"):
        amount = {"rain": 170, "snow": 110, "leaves": 22, "fireflies": 26, "sparkles": 26, "stars": 20}[kind]
        for i in range(amount):
            px, py, v, p = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(0.7, 1.3), rng.uniform(0, TAU)
            if kind == "rain":
                dot(frame, (px - 160 * t) % W, (py + 1500 * v * t) % H, 34 * v, (255, 235, 215), 0.4 * show, "line", 1.68)
            elif kind == "snow":
                dot(frame, (px + 26 * np.sin(t * v + p)) % W, (py + 110 * v * t) % H, 5 * v, (255, 255, 255), 0.85 * show)
            elif kind == "leaves":
                colour = [(60, 140, 235), (70, 185, 240), (80, 170, 120)][i % 3]
                dot(frame, (px + 150 * t + 40 * np.sin(t * 2 + p)) % W, (py + 120 * v * t) % H, 13 * v, colour, 0.9 * show, "leaf", p + t * 2.2 * v)
            else:
                # Small lights. Fireflies wander everywhere, sparkles and stars stay around their point.
                near = kind != "fireflies"
                qx, qy = (x + (px / W - 0.5) * 520, y + (py / H - 0.5) * 420) if near else (px + 60 * np.sin(t * 0.7 * v + p), H * 0.25 + py * 0.65 + 40 * np.cos(t * 0.9 * v + p))
                glow = show * (0.5 + 0.5 * np.sin(t * (4 if near else 2.2) * v + p)) ** 1.5
                if near:
                    dot(frame, *view(qx, qy), 14 * v * (0.4 + glow), (150, 235, 255), glow, "star", p * 0.1)
                else:
                    dot(frame, *view(qx, qy), 20, (130, 240, 255), 0.55 * glow, "glow")
                    dot(frame, *view(qx, qy), 4, (210, 255, 255), glow)
        return
    for i in range({"hearts": 11, "bubbles": 18, "smoke": 14, "notes": 8}.get(kind, 0)):
        born, side, v, p = rng.uniform(0, long), rng.uniform(-1, 1), rng.uniform(0.7, 1.3), rng.uniform(0, TAU)
        s = t - born
        if 0 < s < 1.9:
            px, py = view(x + side * 90 + 22 * np.sin(s * 3 + p), y - 190 * v * s)
            fade = min(1, s * 5) * (1 - s / 1.9)
            if kind == "hearts":
                dot(frame, px, py, 24 * v, (110, 80, 245), fade, "heart")
            elif kind == "bubbles":
                cv2.circle(frame, (int(px), int(py)), int(6 + 12 * v), (255, 250, 230), 2, cv2.LINE_AA)
            else:
                dot(frame, px, py, 20 + 34 * s, (225, 225, 225), 0.35 * fade)


# ---------- filming ----------


def roomy(cast):
    """Big figures that would cover each other become smaller, all by the same amount, so their proportions stay."""
    factor = 1
    big = [a for a in cast if a.wide > 0.1 * W]
    for i, a in enumerate(big):
        for b in big[i + 1 :]:
            for p, q in zip([a.plan, *a.steps], [b.plan, *b.steps]):
                gap = abs(p["x"] - q["x"]) / 100 * W
                if gap > 0.1 * W:
                    factor = min(factor, gap / (0.45 * (a.wide + b.wide)))
    for a in cast:
        k = max(0.5, factor)
        a.scale, a.high, a.wide = a.scale * k, a.high * k, a.wide * k


def film(job, times, write):
    shot, members = job["shot"], {m["who"]: m for m in job["members"]}
    boxes = json.loads(Path("sprites/boxes.json").read_text()) if members else {}
    long = shot["seconds"]
    cast = [Actor(a, members[a["who"]], boxes[a["who"]], i) for i, a in enumerate(shot["actors"])]
    roomy(cast)
    place = cv2.imread(job["place"])
    # The painting covers the picture. It is enlarged once, then the camera moves over it.
    fit = max(W / place.shape[1], H / place.shape[0])
    place = cv2.resize(place, None, fx=fit, fy=fit, interpolation=cv2.INTER_LANCZOS4)
    place = place[(place.shape[0] - H) // 2 :, (place.shape[1] - W) // 2 :][:H, :W]
    place = cv2.addWeighted(place, 1.25, cv2.GaussianBlur(place, (0, 0), 2.2), -0.25, 0)
    # Figures take a little of the light of the place, so a bright drawing does not glow at night.
    light = cv2.resize(place, (1, 1), interpolation=cv2.INTER_AREA)[0, 0].astype(np.float32)
    level = float(light.mean())
    tint = np.clip(0.8 + 0.2 * light / max(level, 1), 0.8, 1.15) * np.clip(0.62 + level / 260, 0.6, 1)
    tint = np.append(np.minimum(tint, 1.02), 1).astype(np.float32)
    for a in cast:
        a.tint = tint
    inside = [(min(100, max(0, q["x"])), q["y"]) for a in shot["actors"] for q in [a, *a["steps"]] if -5 < q["x"] < 105]
    focus = np.mean(inside, 0) / 100 * (W, H) - (0, 0.12 * H) if inside else np.array([W / 2, H / 2])
    shade = np.exp(-np.linspace(-2.2, 2.2, 96) ** 2)
    shade = np.outer(shade, shade).astype(np.float32)

    for t in times:
        u = smooth(min(1, t / long))
        kind = shot["camera"]
        zoom = {"still": 1.03 + 0.02 * u, "in": 1.03 + 0.2 * u, "out": 1.23 - 0.2 * u}.get(kind, 1.14)
        middle = np.array([W / 2, H / 2]) + ((focus - (W / 2, H / 2)) * 0.9 if kind in ("in", "out") else 0)
        if kind in ("left", "right"):
            middle[0] += (u - 0.5) * (0.12 * W) * (1 if kind == "right" else -1)
        half = np.array([W, H]) / 2 / zoom
        middle = np.clip(middle, half, (W, H) - half)
        view = lambda x, y: ((x - middle[0]) * zoom + W / 2, (y - middle[1]) * zoom + H / 2)
        move = np.float32([[zoom, 0, W / 2 - middle[0] * zoom], [0, zoom, H / 2 - middle[1] * zoom]])
        frame = cv2.warpAffine(place, move, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        stand = [(a, a.place(t, cast)) for a in cast]
        # A carried thing is drawn with its carrier, the rest from far to near.
        # Small things come last, or a ball would vanish behind an elephant.
        near = lambda q: cast[q[0].at(t)[1]["by"]].place(t, cast)[1] + 0.1 if q[0].at(t)[1]["do"] == "held" else q[1][1] + 30 * (q[0].member["size"] <= 16)
        for actor, (x, y, lift, *_, shadow) in stand:
            if shadow:
                px, py = view(x / 100 * W, y / 100 * H)
                k = 1 / (1 + lift / 9)
                wide, high = max(8, int(actor.wide * 1.25 * zoom * (0.6 + 0.4 * k))), max(4, int(actor.wide * 0.2 * zoom * (0.6 + 0.4 * k)))
                dark = cv2.resize(shade, (wide, high)) * 0.42 * k
                blend(frame, np.dstack([np.zeros((high, wide, 3), np.uint8), (dark * 255).astype(np.uint8)]), int(px - wide / 2), int(py - high / 2))
        order, drawn = sorted(stand, key=near), {}
        for actor, (x, y, lift, turn, sx, sy, _) in order:
            image = actor.picture(t)
            px, py = view(x / 100 * W, (y - lift) / 100 * H)
            size = actor.scale * zoom / actor.small
            side = actor.turns[actor.at(t)[0]]
            bx, by = (actor.box[0] + actor.box[2]) / 2 * actor.small, actor.box[3] * actor.small
            # Things that spin turn around their middle, everything else around its feet.
            pivot = (actor.box[1] + actor.box[3]) / 2 * actor.small if actor.moves in ("ball", "fly", "swim") or actor.at(t)[1]["do"] == "arc" else by
            c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
            m = np.array([[c, -s], [s, c]]) @ np.diag([size * sx * side, size * sy])
            shift = np.array([px, py - (by - pivot) * size * sy]) - m @ (bx, pivot)
            drawn[actor.number] = image, m, shift, actor.outline(t)
        for actor, _ in order:
            image, m, shift, outline = drawn[actor.number]
            line = actor.plan.get("line")
            if line in drawn:
                string(frame, drawn[line], drawn[actor.number], zoom)
            h, w = image.shape[:2]
            bx = (actor.box[0] + actor.box[2]) / 2 * actor.small
            if actor.moves == "swim":
                xs, ys = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
                back = np.clip((bx + 0.15 * w - xs) / (0.6 * w), 0, 1) ** 2
                image = cv2.remap(image, xs, ys + 0.055 * h * back * np.sin(TAU * t * 1.7 + xs / w * 4).astype(np.float32), cv2.INTER_LINEAR)
            corners = (m @ np.array([[0, w, w, 0], [0, 0, h, h]])).T + shift
            low, top = np.floor(corners.min(0)).astype(int), np.ceil(corners.max(0)).astype(int)
            if low[0] >= W or low[1] >= H or top[0] <= 0 or top[1] <= 0:
                continue
            warped = cv2.warpAffine(image, np.float32(np.column_stack([m, shift - low])), tuple(int(v) for v in top - low), flags=cv2.INTER_LINEAR)
            blend(frame, warped, int(low[0]), int(low[1]))
        for i, e in enumerate(shot["effects"]):
            effect(frame, e, t, view, i)
        write(frame)


def main():
    command, job = sys.argv[1], json.loads(Path(sys.argv[2]).read_text("utf-8"))
    if command == "prepare":
        return prepare(job)
    if command == "still":
        return film(job, [job["time"]], lambda frame: cv2.imwrite(job["out"], frame, [cv2.IMWRITE_JPEG_QUALITY, 92]))
    count = round(job["shot"]["seconds"] * FPS)
    encoder = subprocess.Popen(
        [job["ffmpeg"], "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "pipe:0",
         "-an", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", job["out"]],
        stdin=subprocess.PIPE,
    )  # fmt: skip
    try:
        film(job, [i / FPS for i in range(count)], lambda frame: encoder.stdin.write(frame.tobytes()))
        encoder.stdin.close()
        if encoder.wait():
            sys.exit("FFmpeg failed")
    finally:
        if encoder.poll() is None:
            encoder.kill()


main()
