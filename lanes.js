// Generated from src/lanes.ts by node build-clock.mjs
var DriveLanes = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	// src/conflicts.ts
	var radius = 1;
	var dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
	function shift(p, angle, d, lateral = 0) {
		const c = Math.cos(angle), s = Math.sin(angle);
		return [p[0] + c * d - s * lateral, p[1] + s * d + c * lateral];
	}
	function path(center, reach, a, b, i, j) {
		const start = shift(center, a.angle, -reach, a.offset + i * a.width);
		const end = shift(center, b.angle, reach, b.offset + j * b.width);
		const u = shift(start, a.angle, reach * .6), v = shift(end, b.angle, -reach * .6);
		const points = [start], marks = [0];
		for (let k = 1; k <= 32; k++) {
			const t = k / 32, w = 1 - t;
			const blend = (m) => w ** 3 * start[m] + 3 * w * w * t * u[m] + 3 * w * t * t * v[m] + t ** 3 * end[m];
			const p = [blend(0), blend(1)];
			marks.push(marks[k - 1] + dist(points[k - 1], p));
			points.push(p);
		}
		const from = a.lanes[i], to = b.lanes[j];
		return {
			id: from + ">" + to,
			from,
			to,
			entry: a.key,
			exit: b.key,
			points,
			marks,
			length: marks.at(-1),
			inAngle: a.angle,
			outAngle: b.angle,
			short: a.length < reach || b.length < reach,
			line: [shift(start, a.angle, 0, -a.width / 2), shift(start, a.angle, 0, a.width / 2)]
		};
	}
	function near(p, a, b) {
		const x = b[0] - a[0], y = b[1] - a[1];
		const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
		return (a[0] + x * t - p[0]) ** 2 + (a[1] + y * t - p[1]) ** 2 <= 4;
	}
	function side(a, b, p) {
		return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
	}
	function overlaps(a, b, c, d) {
		return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0 || near(a, c, d) || near(b, c, d) || near(c, a, b) || near(d, a, b);
	}
	function zone(a, b) {
		let lo = 1e400, hi = 0, left = 1e400, right = 0;
		for (let i = 1; i < a.points.length; i++) for (let j = 1; j < b.points.length; j++) {
			if (!overlaps(a.points[i - 1], a.points[i], b.points[j - 1], b.points[j])) continue;
			lo = Math.min(lo, i - 1);
			hi = i;
			left = Math.min(left, j - 1);
			right = Math.max(right, j);
		}
		if (!hi) return;
		return {
			a: a.id,
			b: b.id,
			first: [lo, hi],
			second: [left, right]
		};
	}
	function checkPhases(paths, zones, phases) {
		const index = /* @__PURE__ */ new Map();
		const issues = [];
		for (const [n, group] of phases.entries()) for (const id of group) {
			if (!paths.some((p) => p.id === id)) issues.push("unknown " + id);
			if (index.has(id)) issues.push("duplicate " + id);
			index.set(id, n);
		}
		for (const p of paths) if (!index.has(p.id)) issues.push("missing " + p.id);
		for (const { a, b } of zones) if (index.has(a) && index.get(a) === index.get(b)) issues.push("conflict " + a + " " + b);
		return issues;
	}
	function buildIntersection(center, incoming, outgoing, links, signal) {
		const reach = Math.max(...[...incoming, ...outgoing].map((a) => a.offset + (a.lanes.length - .5) * a.width)) + 4;
		const paths = [], zones = [], phases = [];
		for (const a of incoming) for (const b of outgoing) {
			if (Math.cos(a.angle - b.angle) < Math.cos(150 * Math.PI / 180)) continue;
			a.lanes.forEach((from, i) => b.lanes.forEach((to, j) => {
				if (links.get(from).next.includes(to)) paths.push(path(center, reach, a, b, i, j));
			}));
		}
		for (const [i, p] of paths.entries()) {
			const blocked = /* @__PURE__ */ new Set();
			for (let j = 0; j < i; j++) {
				const q = paths[j], z = zone(q, p);
				if (z) {
					zones.push(z);
					blocked.add(q.id);
				}
			}
			const group = phases.find((g) => g.every((id) => !blocked.has(id)));
			if (group) group.push(p.id);
			else phases.push([p.id]);
		}
		return {
			center,
			reach,
			signal,
			paths,
			zones,
			phases
		};
	}
	function light(groups, id, tick) {
		if (!Number.isSafeInteger(tick) || tick < 0) throw Error("Invalid signal tick");
		if (!groups[Math.floor(tick / 60) % groups.length]?.includes(id)) return "红";
		return tick % 60 < 40 ? "绿" : tick % 60 < 50 ? "黄" : "红";
	}
	function position(p, d) {
		if (d <= 0) return shift(p.points[0], p.inAngle, d);
		if (d >= p.length) return shift(p.points.at(-1), p.outAngle, d - p.length);
		const i = p.marks.findIndex((s) => s >= d), lo = p.marks[i - 1];
		const t = (d - lo) / (p.marks[i] - lo), a = p.points[i - 1], b = p.points[i];
		return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
	}
	function contact(a, b, c, d) {
		return near([0, 0], [a[0] - c[0], a[1] - c[1]], [b[0] - d[0], b[1] - d[1]]);
	}
	function crossing(before, after, color) {
		return before + radius <= 0 && after + radius > 0 ? color : null;
	}
	function trial(model, ids, groups = model.phases, guard = false) {
		const cars = ids.map((id, i) => {
			const p = model.paths.find((x) => x.id === id);
			if (!p) throw Error("Unknown path");
			return {
				p,
				d: -1.5,
				v: 0,
				delay: i % 2 + 1,
				seen: 0,
				cleared: false
			};
		});
		if (new Set(cars.map((c) => c.p.entry)).size !== cars.length) throw Error("Repeated approach");
		const sample = (tick) => cars.map(({ p, d, v, cleared }) => ({
			id: p.id,
			d,
			v,
			point: position(p, d),
			color: light(groups, p.id, tick),
			cleared
		}));
		const frames = [sample(0)], events = [];
		const pairs = /* @__PURE__ */ new Set();
		for (let tick = 0; tick < 60 * (groups.length + 1) && cars.some((c) => !c.cleared); tick++) {
			const prev = frames.at(-1);
			for (const [i, c] of cars.entries()) {
				if (c.cleared) continue;
				const color = prev[i].color;
				const blocked = guard && c.v === 0 && color === "绿" && prev.some((q, j) => j !== i && !q.cleared && q.v === 0 && (c.p.points.some((b, k) => k > 0 && near(q.point, c.p.points[k - 1], b)) || near(q.point, c.p.points.at(-1), position(c.p, c.p.length + 2))));
				c.seen = color === "绿" && !blocked ? c.seen + 1 : 0;
				if (c.d > -1 || c.seen > c.delay) c.v = Math.min(5, c.v + .4);
				else c.v = Math.max(0, c.v - .8);
				const d = c.d + (prev[i].v + c.v) * .1;
				const pass = crossing(c.d, d, color);
				if (pass) events.push({
					tick,
					kind: pass,
					id: c.p.id
				});
				c.d = d;
				if (d > c.p.length + radius) c.cleared = true;
			}
			const next = sample(tick + 1);
			for (let i = 0; i < cars.length; i++) for (let j = 0; j < i; j++) {
				const id = i + "/" + j;
				if (prev[i].cleared || prev[j].cleared || pairs.has(id)) continue;
				if (contact(prev[i].point, next[i].point, prev[j].point, next[j].point)) {
					events.push({
						tick,
						kind: "接触",
						id
					});
					pairs.add(id);
				}
			}
			frames.push(next);
		}
		return {
			frames,
			events,
			completed: cars.every((c) => c.cleared)
		};
	}
	function compare(model, id) {
		const p = model.paths.find((q) => q.id === id);
		if (!p) return;
		const others = model.zones.filter((z) => z.a === id || z.b === id).map((z) => model.paths.find((q) => q.id === (z.a === id ? z.b : z.a))).filter((q) => q.entry !== p.entry);
		const other = others.find((q) => q.exit !== p.exit) ?? others[0];
		const ids = other ? [id, other.id] : [id];
		const start = model.phases.findIndex((g) => g.includes(id));
		const phases = model.phases.slice(start).concat(model.phases.slice(0, start));
		return {
			ids,
			phases,
			conflicts: others.length,
			separate: trial(model, ids, phases),
			guarded: trial(model, ids, phases, true),
			together: trial(model, ids, [ids])
		};
	}
	// src/lanes.ts
	var key = (p) => p.join(",");
	var gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
	function createLaneGraph(segments, rules = [], signals = []) {
		const source = /* @__PURE__ */ new Map();
		const arcs = /* @__PURE__ */ new Map();
		const arms = /* @__PURE__ */ new Map();
		const incoming = /* @__PURE__ */ new Map();
		const outgoing = /* @__PURE__ */ new Map();
		const links = /* @__PURE__ */ new Map();
		function add(s, a, b, direction) {
			const id = s.id + direction, from = key(a), to = key(b);
			const n = s.one ? s.count : Math.max(1, s.count / 2);
			const lanes = Array.from({ length: n }, (_, i) => id + "/" + i);
			const width = s.laneWidth ?? 3.5;
			if (!Number.isFinite(width) || width <= 0) throw Error("Invalid lane width");
			const arc = {
				key: id,
				from,
				to,
				width,
				offset: (s.one ? (1 - n) / 2 : s.count === 1 ? 0 : .5) * width,
				length: gap(a, b),
				angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
				lanes
			};
			arcs.set(id, arc);
			if (!incoming.has(to)) incoming.set(to, []);
			incoming.get(to).push(arc);
			for (const lane of lanes) links.set(lane, {
				prev: [],
				next: []
			});
			if (!outgoing.has(from)) outgoing.set(from, []);
			outgoing.get(from).push(arc);
			for (const [p, q] of [[from, to], [to, from]]) {
				if (!arms.has(p)) arms.set(p, /* @__PURE__ */ new Set());
				arms.get(p).add(q);
			}
		}
		for (const s of segments) {
			if (source.has(s.id) || !Number.isSafeInteger(s.count) || s.count < 1 || !s.one && s.count > 1 && s.count % 2 || !(gap(s.a, s.b) > 0)) throw Error("Invalid lane segment");
			source.set(s.id, s);
			add(s, s.a, s.b, "+");
			if (!s.one) add(s, s.b, s.a, "-");
		}
		const centers = /* @__PURE__ */ new Map();
		for (const [node, neighbors] of arms) if (neighbors.size >= 3) {
			const [x, y] = node.split(",").map(Number);
			centers.set(node, [x, y]);
		}
		const matched = /* @__PURE__ */ new Set();
		for (const p of signals) {
			let best = 6, hit = "";
			for (const [id, q] of centers) {
				const d = gap(p, q);
				if (d < best) {
					best = d;
					hit = id;
				}
			}
			if (hit) matched.add(hit);
		}
		function intersection(node) {
			const center = centers.get(node);
			if (!center) throw Error("Unknown intersection");
			return buildIntersection(center, incoming.get(node) ?? [], outgoing.get(node) ?? [], links, matched.has(node));
		}
		for (const r of rules) if (!arcs.has(r.from) || !arcs.has(r.to) || arcs.get(r.from).to !== arcs.get(r.to).from) throw Error("Disconnected turn rule");
		function permission(from, to) {
			const relevant = rules.filter((r) => r.from === from);
			if (relevant.some((r) => r.kind === "no" && r.to === to)) return "forbidden";
			const only = relevant.filter((r) => r.kind === "only");
			if (!only.length) return "unknown";
			return only.some((r) => r.to === to) ? "designated" : "forbidden";
		}
		for (const a of arcs.values()) for (const b of outgoing.get(a.to) || []) {
			if (permission(a.key, b.key) === "forbidden") continue;
			a.lanes.forEach((u, i) => b.lanes.forEach((v, j) => {
				if (i * b.lanes.length >= (j + 1) * a.lanes.length || j * a.lanes.length >= (i + 1) * b.lanes.length) return;
				links.get(u).next.push(v);
				links.get(v).prev.push(u);
			}));
		}
		function locate(p) {
			const s = p.id === void 0 ? void 0 : source.get(p.id);
			if (!s) return { issue: "unknown" };
			const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], len = gap(s.a, s.b);
			const at = (q) => ((q[0] - s.a[0]) * dx + (q[1] - s.a[1]) * dz) / len;
			const on = (q) => Math.abs((q[0] - s.a[0]) * dz - (q[1] - s.a[1]) * dx) / len <= .05 && at(q) >= -.05 && at(q) <= len + .05;
			if (!on(p.a) || !on(p.b) || gap(p.a, p.b) < .001) return { issue: "geometry" };
			const arc = arcs.get(s.id + (at(p.b) > at(p.a) ? "+" : "-"));
			return arc ? { arc } : { issue: "wrongWay" };
		}
		function inspect(pieces) {
			const directions = pieces.map(locate);
			const issues = [];
			const junctions = [];
			for (const [i, current] of directions.entries()) {
				const at = pieces[i];
				if (!current.arc) issues.push({
					at,
					reason: current.issue
				});
				if (!i) continue;
				const prev = pieces[i - 1], a = directions[i - 1].arc, b = current.arc;
				if (gap(prev.b, at.a) > .05) {
					issues.push({
						at,
						reason: "gap"
					});
					continue;
				}
				if (!a || !b || a === b) continue;
				if (a.to !== b.from) {
					issues.push({
						at,
						reason: "disconnected"
					});
					continue;
				}
				const legal = permission(a.key, b.key);
				const pairs = a.lanes.flatMap((u) => links.get(u).next.filter((v) => b.lanes.includes(v)).map((v) => [u, v]));
				if (legal === "forbidden" || !pairs.length) issues.push({
					at,
					reason: legal === "forbidden" ? "forbidden" : "disconnected"
				});
				const degree = arms.get(a.to).size;
				if (degree < 3) continue;
				const turn = b.angle - a.angle, angle = Math.atan2(Math.sin(turn), Math.cos(turn)) * 180 / Math.PI;
				const movement = Math.abs(angle) < 30 ? "直行" : Math.abs(angle) > 150 ? "掉头" : angle > 0 ? "右转" : "左转";
				junctions.push({
					node: a.to,
					signal: matched.has(a.to),
					degree,
					at,
					from: prev.name,
					entry: a.lanes.length,
					exit: b.lanes.length,
					movement,
					angle,
					legal,
					pairs
				});
			}
			return {
				issues,
				junctions
			};
		}
		return {
			inspect,
			intersection,
			links,
			arcCount: arcs.size
		};
	}
	exports.checkPhases = checkPhases;
	exports.compare = compare;
	exports.contact = contact;
	exports.createLaneGraph = createLaneGraph;
	exports.crossing = crossing;
	exports.light = light;
	exports.overlaps = overlaps;
	exports.trial = trial;
	return exports;
})({});
