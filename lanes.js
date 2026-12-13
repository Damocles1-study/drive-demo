// Generated from src/lanes.ts by node build-clock.mjs
var DriveLanes = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	// src/conflicts.ts
	var radius$1 = 1;
	var dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
	function shift(p, angle, d, lateral = 0) {
		const c = Math.cos(angle), s = Math.sin(angle);
		return [p[0] + c * d - s * lateral, p[1] + s * d + c * lateral];
	}
	function curve(start, end, inAngle, outAngle, reach) {
		const u = shift(start, inAngle, reach * .6), v = shift(end, outAngle, -reach * .6);
		const points = [start], marks = [0];
		for (let k = 1; k <= 32; k++) {
			const t = k / 32, w = 1 - t;
			const blend = (m) => w ** 3 * start[m] + 3 * w * w * t * u[m] + 3 * w * t * t * v[m] + t ** 3 * end[m];
			const p = [blend(0), blend(1)];
			marks.push(marks[k - 1] + dist(points[k - 1], p));
			points.push(p);
		}
		return {
			points,
			marks,
			length: marks.at(-1)
		};
	}
	function path(center, reach, a, b, i, j) {
		const start = shift(center, a.angle, -reach, a.offset + i * a.width);
		const end = shift(center, b.angle, reach, b.offset + j * b.width);
		const from = a.lanes[i], to = b.lanes[j];
		return {
			id: from + ">" + to,
			from,
			to,
			entry: a.key,
			exit: b.key,
			...curve(start, end, a.angle, b.angle, reach),
			entryLength: a.length,
			exitLength: b.length,
			entryWidth: a.width,
			exitWidth: b.width,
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
	function side$1(a, b, p) {
		return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
	}
	function overlaps(a, b, c, d) {
		return side$1(a, b, c) * side$1(a, b, d) < 0 && side$1(c, d, a) * side$1(c, d, b) < 0 || near(a, c, d) || near(b, c, d) || near(c, a, b) || near(d, a, b);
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
		return before + radius$1 <= 0 && after + radius$1 > 0 ? color : null;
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
				if (d > c.p.length + radius$1) c.cleared = true;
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
	// src/corridor.ts
	var angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
	var length = (a, b) => Math.hypot(b[1] - a[1], b[0] - a[0]);
	function band(trace) {
		const { points, offset, width } = trace;
		const angles = points.slice(1).map((b, i) => angle(points[i], b));
		const lane = points.map((q, i) => {
			const a = angles[i - 1] ?? angles[0], b = angles[i] ?? a;
			const half = Math.atan2(Math.sin(b - a), Math.cos(b - a)) / 2;
			return shift(q, a + half, 0, offset / Math.cos(half));
		});
		const marks = [0];
		for (let i = 1; i < lane.length; i++) {
			const a = lane[i - 1], b = lane[i], d = length(a, b);
			if (d < .01 || Math.cos(angle(a, b) - angles[i - 1]) < .99) {
				trace.reason = "车道折返";
				lane.length = i;
				break;
			}
			marks.push(marks[i - 1] + d);
		}
		const size = marks.at(-1);
		function at(s) {
			const i = marks.findIndex((m, j) => j > 0 && m >= s);
			const k = i < 0 ? Math.max(0, marks.length - 2) : i - 1;
			return {
				point: shift(lane[k], angles[k], s - marks[k]),
				angle: angles[k]
			};
		}
		let station = 0;
		const strips = angles.slice(0, lane.length - 1).map((a, i) => {
			const p = points[i], d = length(p, points[i + 1]), c = Math.cos(a), s = Math.sin(a);
			const start = station;
			station += d;
			return (q, bayStart) => {
				const x = q[0] - p[0], y = q[1] - p[1], u = c * x + s * y, v = c * y - s * x;
				if (u > d) return false;
				const w = start + u >= bayStart && v < 0 ? Math.max(width / 2, 3.9) : width / 2;
				return v * v + Math.min(0, u) ** 2 <= w * w;
			};
		});
		return {
			...trace,
			at,
			size,
			contains: (q, bayStart) => strips.some((test) => test(q, bayStart))
		};
	}
	function follow(p, reach, search) {
		const entry = band(search(p.from, true)), exit = band(search(p.to, false));
		const incoming = entry.at(reach), outgoing = exit.at(reach);
		const inAngle = incoming.angle + Math.PI, outAngle = outgoing.angle;
		const start = incoming.point, end = outgoing.point;
		return {
			path: {
				...p,
				...curve(start, end, inAngle, outAngle, reach),
				inAngle,
				outAngle,
				line: [shift(start, inAngle, 0, -p.entryWidth / 2), shift(start, inAngle, 0, p.entryWidth / 2)],
				entryLength: entry.size,
				exitLength: exit.size
			},
			entry,
			exit
		};
	}
	// src/audit.ts
	var delta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
	var distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
	var radius = (a) => Math.hypot(a.l, a.w);
	function gap$2(a, b) {
		let result = Math.abs(a.h - b.h) - 1.8;
		for (const angle of [
			a.ang,
			b.ang,
			a.ang + Math.PI / 2,
			b.ang + Math.PI / 2
		]) {
			const reach = (q) => q.l * Math.abs(Math.cos(angle - q.ang)) + q.w * Math.abs(Math.sin(angle - q.ang));
			const d = (a.x - b.x) * Math.cos(angle) + (a.z - b.z) * Math.sin(angle);
			result = Math.max(result, Math.abs(d) - reach(a) - reach(b));
		}
		return result;
	}
	function sweep(a, b, c, d) {
		const reach = radius(a) + radius(c);
		if (distance(a, c) > reach + distance(a, b) + distance(c, d)) return "clear";
		if (gap$2(a, c) <= 0 || gap$2(b, d) <= 0) return "endpoint";
		const r = delta(a.ang, b.ang), s = delta(c.ang, d.ang);
		if (!r && !s) {
			let lo = 0, hi = 1;
			function clip(start, end, span) {
				if (start === end) return Math.abs(start) <= span;
				const u = (-span - start) / (end - start), v = (span - start) / (end - start);
				lo = Math.max(lo, Math.min(u, v));
				hi = Math.min(hi, Math.max(u, v));
				return lo <= hi;
			}
			if (!clip(a.h - c.h, b.h - d.h, 1.8)) return "clear";
			for (const angle of [
				a.ang,
				c.ang,
				a.ang + Math.PI / 2,
				c.ang + Math.PI / 2
			]) {
				const along = (p, q) => (p.x - q.x) * Math.cos(angle) + (p.z - q.z) * Math.sin(angle);
				const extent = (q) => q.l * Math.abs(Math.cos(angle - q.ang)) + q.w * Math.abs(Math.sin(angle - q.ang));
				if (!clip(along(a, c), along(b, d), extent(a) + extent(c))) return "clear";
			}
			return "between";
		}
		const speed = Math.max(Math.abs(a.h - b.h - (c.h - d.h)), Math.hypot(a.x - b.x - (c.x - d.x), a.z - b.z - (c.z - d.z)) + Math.abs(r) * radius(a) + Math.abs(s) * radius(c));
		function at(p, q, yaw, t) {
			return {
				x: p.x + (q.x - p.x) * t,
				z: p.z + (q.z - p.z) * t,
				h: p.h + (q.h - p.h) * t,
				ang: p.ang + yaw * t,
				l: p.l,
				w: p.w
			};
		}
		function check(t, half) {
			const g = gap$2(at(a, b, r, t), at(c, d, s, t));
			if (g <= 0) return "between";
			if (g > speed * half) return "clear";
			if (half <= 1 / 2048) return "uncertain";
			const left = check(t - half / 2, half / 2);
			if (left === "between") return left;
			const right = check(t + half / 2, half / 2);
			return right === "clear" ? left : right;
		}
		return check(.5, .5);
	}
	function createAudit(sizes) {
		let previous = /* @__PURE__ */ new Map();
		const found = /* @__PURE__ */ new Map(), unknown = /* @__PURE__ */ new Set();
		const guards = [], appearances = [], jumps = [];
		let frames = 0, pairs = 0, steps = 0;
		function add(f) {
			const tick = frames++, now = /* @__PURE__ */ new Map();
			const ego = {
				...f.p,
				l: 2.25,
				w: f.cfg.body === "suv" ? 1.025 : .96,
				id: "自车",
				type: "ego"
			};
			now.set(ego.id, ego);
			for (const a of f.actors) {
				const size = sizes[a.type];
				if (!size) {
					unknown.add(a.type);
					continue;
				}
				if (now.has(a.id)) throw Error("Duplicate actor " + a.id);
				now.set(a.id, {
					id: a.id,
					type: a.type,
					x: a.x,
					z: a.pz,
					h: a.y,
					ang: a.ang,
					l: size[0] / 2,
					w: size[1] / 2
				});
			}
			if (f.mode === "近场占用停车" || f.mode === "近场占用制动") guards.push(tick);
			if (f.mode === "近距出现保护") appearances.push(tick);
			const moved = /* @__PURE__ */ new Set();
			for (const q of now.values()) {
				if (![
					q.x,
					q.z,
					q.h,
					q.ang,
					q.l,
					q.w
				].every(Number.isFinite)) throw Error("Invalid pose " + q.id);
				const p = previous.get(q.id);
				if (!p || p.type !== q.type) continue;
				const metres = distance(p, q);
				if (metres > 2.05) {
					jumps.push({
						tick,
						id: q.id,
						metres
					});
					moved.add(q.id);
				}
			}
			const bounds = Array.from(now.values(), (q) => {
				const old = previous.get(q.id), p = old?.type === q.type ? old : q, r = radius(q);
				return {
					q,
					old,
					x0: Math.min(p.x, q.x) - r,
					x1: Math.max(p.x, q.x) + r,
					z0: Math.min(p.z, q.z) - r,
					z1: Math.max(p.z, q.z) + r
				};
			});
			for (const left of bounds) for (const right of bounds) {
				const { q: b, old: a } = left, { q: d, old: c } = right;
				if (d === b) break;
				pairs++;
				const adjacent = a && c && a.type === b.type && c.type === d.type;
				if (adjacent) steps++;
				if (left.x1 + 1e-8 < right.x0 || right.x1 + 1e-8 < left.x0 || left.z1 + 1e-8 < right.z0 || right.z1 + 1e-8 < left.z0) continue;
				let kind;
				if (adjacent) kind = sweep(a, b, c, d);
				else kind = distance(b, d) <= radius(b) + radius(d) && gap$2(b, d) <= 0 ? "endpoint" : "clear";
				if (kind === "clear") continue;
				const row = b.id < d.id ? [b, d] : [d, b], ids = row.map((q) => q.id), types = row.map((q) => q.type);
				const key = JSON.stringify(ids);
				const prior = found.get(key);
				if (!prior || prior.kind === "uncertain" && kind !== "uncertain") found.set(key, {
					tick,
					ids,
					types,
					kind,
					jump: moved.has(b.id) || moved.has(d.id)
				});
			}
			previous = now;
		}
		function report() {
			return {
				frames,
				pairs,
				steps,
				guards,
				appearances,
				jumps,
				unknown: [...unknown],
				findings: [...found.values()].sort((a, b) => a.tick - b.tick)
			};
		}
		return {
			add,
			report
		};
	}
	// src/meeting.ts
	var half$1 = 2.2;
	var side = .96;
	var dt = .2;
	var wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
	var gap$1 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
	function bodyContact(a, b) {
		const dx = a.point[0] - b.point[0], dy = a.point[1] - b.point[1];
		if (Math.hypot(dx, dy) > 2 * Math.hypot(half$1, side)) return false;
		for (const angle of [
			a.angle,
			b.angle,
			a.angle + Math.PI / 2,
			b.angle + Math.PI / 2
		]) {
			const reach = (p) => half$1 * Math.abs(Math.cos(angle - p.angle)) + side * Math.abs(Math.sin(angle - p.angle));
			if (Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle)) > reach(a) + reach(b)) return false;
		}
		return true;
	}
	function blend(a, b, f) {
		const mix = (i) => a.point[i] + (b.point[i] - a.point[i]) * f;
		return {
			point: [mix(0), mix(1)],
			angle: a.angle + wrap(b.angle - a.angle) * f
		};
	}
	function sweptContact(a, b, c, d) {
		if (contact(a.point, b.point, c.point, d.point)) return true;
		if (gap$1(a.point, c.point) > 5 + gap$1(a.point, b.point) + gap$1(c.point, d.point)) return false;
		for (let k = 0; k <= 4; k++) if (bodyContact(blend(a, b, k / 4), blend(c, d, k / 4))) return true;
		return false;
	}
	function location(p, d, offset, band, reach = 0) {
		function at(s) {
			if (band && s >= p.length) return band.exit.at(reach + s - p.length).point;
			const f = Math.max(0, Math.min(1, (-s - 2.5) / 8));
			const x = offset * f * f * (3 - 2 * f);
			if (band && s <= 0) {
				const q = band.entry.at(reach - s);
				const a = band.entry.at(reach - s - .5).point, b = band.entry.at(reach - s + .5).point;
				return shift(q.point, Math.atan2(a[1] - b[1], a[0] - b[0]), 0, x);
			}
			return shift(position(p, s), p.inAngle, 0, x);
		}
		const a = at(d - .05), b = at(d + .05);
		return {
			point: at(d),
			angle: Math.atan2(b[1] - a[1], b[0] - a[0])
		};
	}
	function reserve(model, ids, groups, { search, strip = false, depth = 1, visibility = 40 } = {}) {
		if (!Number.isInteger(depth) || depth < 1 || depth > 3 || !Number.isFinite(visibility) || visibility < 0 || !ids.length || !groups.length) throw Error("Invalid meeting options");
		const original = ids.map((id) => {
			const p = model.paths.find((p) => p.id === id);
			if (!p || groups.filter((g) => g.includes(id)).length !== 1) throw Error("Invalid reservation path");
			return p;
		});
		const bands = search ? original.map((p) => follow(p, model.reach, search)) : [];
		const paths = search ? bands.map((b) => b.path) : original;
		if (new Set(paths.map((p) => p.entry)).size !== paths.length) throw Error("Duplicate entry");
		const opposing = (a, b) => a.entry.slice(0, -1) === b.exit.slice(0, -1) && a.entry !== b.exit;
		const needsStrip = (path) => {
			const p = original[paths.indexOf(path)];
			return original.some((q) => opposing(p, q) && gap$1(p.points[0], q.points.at(-1)) < 2.4);
		};
		const bay = paths.map(needsStrip);
		const start = (p) => needsStrip(p) ? 10.5 : 2.75;
		const last = (p) => start(p) + (depth - 1) * 6;
		const setback = Math.max(...paths.map(last));
		const exit = (p) => Math.max(half$1, ...paths.filter((q) => opposing(q, p)).map((q) => last(q) + 2 * half$1 + 1));
		const short = paths.some((p) => p.entryLength < model.reach + last(p) + half$1 || p.exitLength < model.reach + exit(p) + half$1 || Math.min(p.entryWidth, p.exitWidth) < 2 * side);
		const limits = bands.flatMap(({ path: p, entry, exit: out }) => [{
			arm: entry,
			need: model.reach + last(p) + half$1
		}, {
			arm: out,
			need: model.reach + exit(p) + half$1
		}]);
		const stop = limits.find((q) => q.arm.size < q.need);
		const issue = short ? "可用路段不足" + (stop ? " · " + stop.arm.reason + "，缺 " + (stop.need - stop.arm.size).toFixed(1) + " 米" : "") : bay.some(Boolean) && !strip ? "缺少避让空间" : "";
		const cars = Array.from({ length: depth }, (_, row) => paths.map((p, i) => ({
			p,
			row,
			approach: i,
			id: p.id + "#" + (row + 1),
			offset: bay[i] && strip ? 2.65 : 0,
			d: -start(p) - row * 6,
			v: 0,
			ready: 0,
			delay: 1 + (row + i) % 2,
			cleared: false
		}))).flat();
		let owner = -1;
		const events = [];
		const sample = (tick) => cars.map((c, i) => ({
			...location(c.p, c.d, c.offset, bands[c.approach], model.reach),
			id: c.id,
			approach: c.approach,
			row: c.row,
			d: c.d,
			v: c.v,
			color: light(groups, c.p.id, tick),
			cleared: c.cleared,
			granted: i === owner
		}));
		const frames = [sample(0)];
		const outside = /* @__PURE__ */ new Set();
		const roads = bands.flatMap((b, i) => [{
			arm: b.entry,
			added: !!bay[i] && strip
		}, {
			arm: b.exit,
			added: false
		}]);
		function checkEdge(p, id, tick) {
			if (!roads.length || outside.has(id)) return;
			for (const x of [
				-2.2,
				0,
				half$1
			]) for (const y of [
				-.96,
				0,
				side
			]) {
				const q = shift(p.point, p.angle, x, y);
				if (!roads.some((r) => r.arm.contains(q, r.added ? model.reach : 1e400))) {
					outside.add(id);
					events.push({
						tick,
						kind: "越出路缘",
						id
					});
					return;
				}
			}
		}
		if (!issue) for (const c of frames[0]) checkEdge(c, c.id, 0);
		const box = (p) => ({
			x: p.point[0],
			z: p.point[1],
			h: 0,
			ang: p.angle,
			l: half$1,
			w: side
		});
		const hits = /* @__PURE__ */ new Set(), uncertain = /* @__PURE__ */ new Set();
		const horizon = 60 * (groups.length * depth + 1);
		for (let tick = 0; !issue && tick < horizon && cars.some((c) => !c.cleared); tick++) {
			const before = frames.at(-1);
			if (owner < 0) {
				owner = cars.findIndex((c, i) => {
					if (c.cleared || before[i].color !== "绿" || -c.d > visibility) return false;
					if (cars.some((q) => q.approach === c.approach && q.row < c.row && !q.cleared)) return false;
					const distance = -c.d - half$1 + (c.offset ? .6 : 0);
					const seconds = distance <= 4 ? Math.sqrt(distance) : 2 + (distance - 4) / 4;
					return tick % 60 + c.delay + Math.ceil(seconds / dt) < 40;
				});
				if (owner >= 0) events.push({
					tick,
					kind: "授权",
					id: cars[owner].id
				});
			}
			const c = cars[owner];
			if (c && ++c.ready > c.delay) {
				const v = Math.min(4, c.v + 2 * dt);
				const distance = (c.v + v) * dt / 2;
				let delta = distance;
				if (c.offset && c.d < 0) for (let n = 0; n < 3; n++) {
					const step = gap$1(before[owner].point, location(c.p, c.d + delta, c.offset, bands[c.approach], model.reach).point);
					if (step > 0) delta *= distance / step;
				}
				const d = search ? Math.min(c.d + delta, c.p.length + exit(c.p)) : c.d + delta;
				if (c.d + half$1 <= 0 && d + half$1 > 0) events.push({
					tick,
					kind: before[owner].color,
					id: c.id
				});
				c.d = d;
				c.v = v;
				if (d >= c.p.length + exit(c.p)) {
					events.push({
						tick: tick + 1,
						kind: "释放",
						id: c.id
					});
					c.cleared = true;
					owner = -1;
				}
			}
			const after = sample(tick + 1);
			if (search) for (const [i, q] of after.entries()) {
				const a = before[i];
				if (!a.cleared && q.d !== a.d) for (let k = 1; k <= 4; k++) checkEdge(blend(a, q, k / 4), q.id, tick + 1);
			}
			for (let i = 1; i < cars.length; i++) for (let j = 0; j < i; j++) {
				const key = i + "/" + j;
				const a = before[i], b = after[i], c = before[j], d = after[j];
				if (a.cleared || c.cleared || hits.has(key)) continue;
				const state = search ? sweep(box(a), box(b), box(c), box(d)) : "clear";
				if (sweptContact(a, b, c, d) || state === "between" || state === "endpoint") {
					hits.add(key);
					events.push({
						tick,
						kind: "接触",
						id: key
					});
				} else if (state === "uncertain" && !uncertain.has(key)) {
					uncertain.add(key);
					events.push({
						tick,
						kind: "待核查",
						id: key
					});
				}
			}
			frames.push(after);
		}
		const completed = cars.every((c) => c.cleared);
		return {
			frames,
			events,
			completed,
			reason: issue || (completed ? "" : cars.some((c) => !c.cleared && -c.d > visibility) ? "视距不足" : "等待超时"),
			bay,
			setback,
			paths,
			extensions: new Set(limits.flatMap(({ arm }) => arm.ids.slice(1))).size,
			roads: roads.map(({ arm, added }) => ({
				points: arm.points,
				width: arm.width,
				added
			}))
		};
	}
	// src/crossing.ts
	var start = -2.75;
	var half = 2.2;
	var arm = (s) => s.slice(0, -1);
	function strip(a, b, width) {
		const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
		return (q) => {
			const x = q[0] - a[0], z = q[1] - a[1];
			const along = (x * dx + z * dz) / len;
			return {
				end: Math.max(0, -along, along - len),
				side: Math.abs(x * dz - z * dx) / len - width / 2
			};
		};
	}
	function connectTraffic(graph, roads, signals, priority = false) {
		let base = 0;
		const starts = /* @__PURE__ */ new Map();
		const pieces = roads.flatMap((e) => {
			starts.set(e.id, base);
			base += e.len;
			return e.pts.slice(1).map((b, i) => ({
				id: e.ids[i],
				a: e.pts[i],
				b,
				road: e.id,
				d: e.marks[i],
				name: e.name,
				width: e.sections[i].width,
				center: e.sections[i].center
			}));
		});
		const { junctions, issues } = graph.inspect(pieces);
		const narrow = [];
		const entries = [];
		if (priority) for (const { node, at, pairs, signal } of junctions) {
			const station = starts.get(at.road) + at.d;
			const model = graph.intersection(node);
			const [first, second] = pairs[0] ?? [];
			if (!first || !second) continue;
			const reverse = (lane) => lane.split("/")[0].replace(/[+-]$/, (c) => c === "+" ? "-" : "+");
			const back = reverse(first);
			if (!graph.links.has(reverse(second) + "/0")) {
				const path = model.paths.filter((p) => p.exit === back && p.to.endsWith("/0") && p.entryLength > 15 && p.entryWidth >= 2.2 && p.exitWidth >= 2.2 && p.exitLength >= 8).sort((a, b) => Math.cos(b.inAngle - b.outAngle) - Math.cos(a.inAngle - a.outAngle))[0];
				if (path) entries.push({
					station,
					path
				});
			}
			if (signal) continue;
			const test = compare(model, first + ">" + second);
			if (!test?.separate.events.some((e) => e.kind === "接触")) continue;
			const p = model.paths.find((q) => q.id === test.ids[1]);
			const pose = (d) => location(p, d, 0);
			const end = p.length + half;
			const points = Array.from({ length: Math.ceil((end - start) * 2) + 1 }, (_, i) => pose(Math.min(end, start + i / 2)).point);
			narrow.push({
				node,
				station,
				ids: test.ids,
				start,
				end,
				pose,
				points,
				short: p.short,
				forward: station - model.reach,
				reverse: station + model.reach
			});
		}
		const rows = junctions.map(({ node, at, pairs, signal }) => {
			const station = starts.get(at.road) + at.d;
			const index = pieces.indexOf(at);
			const pair = pairs.find(([a, b]) => Math.abs(graph.lateral(a) - pieces[index - 1].center) < 1e-6 && Math.abs(graph.lateral(b) - pieces[index].center) < 1e-6);
			const line = signals.find((q) => q.x + "," + q.z === node && Math.abs(starts.get(q.edge.id) + (q.d + q.reverse) / 2 - station) < .05);
			const info = {
				station,
				node,
				main: pair?.join(">") ?? "",
				signal
			};
			if (!signal) return {
				...info,
				reason: "无地图信号点"
			};
			if (!line) return {
				...info,
				reason: "主行程未设对应灯"
			};
			if (!pair) return {
				...info,
				reason: "主车道偏移不符"
			};
			const model = graph.intersection(node), id = info.main;
			const main = model.paths.find((p) => p.id === id);
			if (!main) return {
				...info,
				reason: "主转向未建模"
			};
			const shared = [arm(main.entry), arm(main.exit)];
			const conflicts = new Set(model.zones.flatMap((z) => z.a === id ? [z.b] : z.b === id ? [z.a] : []));
			const candidates = model.paths.filter((p) => conflicts.has(p.id) && !shared.includes(arm(p.entry)) && !shared.includes(arm(p.exit))).sort((a, b) => Math.cos(b.inAngle - b.outAngle) - Math.cos(a.inAngle - a.outAngle));
			const { reach } = model;
			for (const p of candidates) {
				const band = follow(p, reach, graph.trace);
				if (band.entry.size < reach - start + half || band.exit.size < reach + 2 * half || Math.min(p.entryWidth, p.exitWidth) < 1.92) continue;
				const end = band.path.length + half;
				const pose = (d) => location(band.path, d, 0, band, reach);
				const room = Math.min(24, band.entry.size - reach - half);
				const slots = Array.from({ length: 1 + Math.floor((room + start) * 2) }, (_, i) => pose(start - i / 2).point);
				const points = slots.slice(1).reverse().concat(Array.from({ length: Math.ceil((end - start) * 2) + 1 }, (_, i) => pose(Math.min(end, start + i / 2)).point));
				const mainBand = follow(main, reach, graph.trace);
				const strips = [
					mainBand.entry,
					mainBand.exit,
					band.entry,
					band.exit
				];
				const transverse = [band.entry, band.exit].flatMap((b) => b.points.slice(1).map((q, i) => strip(b.points[i], q, b.width)));
				const nearSide = (q, margin) => transverse.some((test) => {
					const { end, side } = test(q);
					return end <= margin && side <= margin;
				});
				const route = pieces.flatMap((q, i) => {
					const from = starts.get(q.road) + q.d;
					if (from > station + 40 || from + Math.hypot(q.a[0] - q.b[0], q.a[1] - q.b[1]) < station - 40) return [];
					const prev = pieces[i - 1];
					const radius = prev && Math.hypot(prev.b[0] - q.a[0], prev.b[1] - q.a[1]) < .05 ? Math.min(prev.width, q.width) / 2 : 0;
					return [{
						id: q.id,
						test: strip(q.a, q.b, q.width),
						a: q.a,
						radius
					}];
				});
				function outside(body, l, w) {
					const misses = [];
					for (const x of [
						-l,
						0,
						l
					]) for (const y of [
						-w,
						0,
						w
					]) {
						const q = shift([body.x, body.pz], body.ang, x, y);
						if (strips.some((strip) => strip.contains(q, 1e400))) continue;
						const covering = route.find((r) => {
							const { end, side } = r.test(q);
							return !end && side <= 0;
						});
						const join = covering ? void 0 : route.find((r) => r.radius && Math.hypot(q[0] - r.a[0], q[1] - r.a[1]) <= r.radius);
						misses.push({
							x,
							y,
							q,
							segment: covering?.id,
							join: join?.id
						});
					}
					return misses;
				}
				function inside(body, l = half, w = .96) {
					for (const x of [
						-l,
						0,
						l
					]) for (const y of [
						-w,
						0,
						w
					]) {
						const q = shift([body.x, body.pz], body.ang, x, y);
						if (!strips.some((strip) => strip.contains(q, 1e400))) return false;
					}
					return true;
				}
				const offset = starts.get(line.edge.id);
				const meta = {
					...info,
					reason: "可预约",
					side: p.id,
					offset: line.offset,
					forward: offset + line.d,
					reverse: offset + line.reverse,
					start,
					end,
					extended: p.entryLength < reach - start + half || p.exitLength < reach + 2 * half
				};
				return {
					...meta,
					plan: {
						...meta,
						pose,
						points,
						slots,
						inside,
						nearSide,
						outside
					}
				};
			}
			return {
				...info,
				reason: candidates.length ? "横向车道空间不足" : "没有独立横向冲突臂"
			};
		});
		return {
			issues,
			narrow,
			entries,
			rows: rows.map((row) => {
				if (!("plan" in row)) return row;
				const { plan, ...info } = row;
				return info;
			}),
			plans: rows.flatMap((row) => "plan" in row ? [row.plan] : [])
		};
	}
	function createEdgeAudit(plans, roads, sizes) {
		let prev = /* @__PURE__ */ new Map(), start = 0;
		const bases = /* @__PURE__ */ new Map(), records = /* @__PURE__ */ new Map();
		for (const e of roads) {
			bases.set(e.id, start);
			start += e.len;
		}
		function add(frame, tick) {
			const now = /* @__PURE__ */ new Map();
			const ego = {
				id: "自车",
				type: "ego",
				d: frame.d,
				origin: bases.get(frame.id),
				direction: 1,
				x: frame.p.x,
				pz: frame.p.z,
				ang: frame.p.ang
			};
			for (const a of [ego, ...frame.actors]) {
				if (a.cross === void 0 && !a.direction) continue;
				const old = prev.get(a.id), at = a.origin + a.d, b = old ?? a;
				now.set(a.id, a);
				for (const [i, p] of plans.entries()) {
					if (a.cross !== void 0 ? a.cross !== i : at < p.forward - 2 || at > p.reverse + 2) continue;
					const group = a === ego ? "ego" : a.cross === i ? "side" : "other", key = i + "/" + group;
					const size = a === ego ? [4.5, frame.cfg.body === "suv" ? 2.05 : 1.92] : sizes[a.type];
					const delta = a.ang - b.ang;
					for (let k = old ? 1 : 4; k <= 4; k++) {
						const t = k / 4;
						const misses = p.outside({
							x: b.x + (a.x - b.x) * t,
							pz: b.pz + (a.pz - b.pz) * t,
							ang: b.ang + Math.atan2(Math.sin(delta), Math.cos(delta)) * t
						}, size[0] / 2, size[1] / 2);
						for (const miss of misses) {
							const witness = {
								tick,
								id: a.id,
								k,
								...miss
							};
							let row = records.get(key);
							if (!row) {
								row = {
									node: p.node,
									group,
									first: witness,
									samples: 0
								};
								records.set(key, row);
							}
							row.samples++;
							if (miss.segment !== void 0) row.covered ??= witness;
							else if (miss.join !== void 0) row.join ??= witness;
							else row.outside ??= witness;
						}
					}
				}
			}
			prev = now;
		}
		return {
			add,
			report: () => Array.from(records.values())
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
				segment: s,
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
		function trace(lane, entry) {
			let arc = arcs.get(lane.split("/")[0]);
			if (!arc || !arc.lanes.includes(lane)) throw Error("Unknown lane");
			const index = arc.lanes.indexOf(lane), points = [], ids = [];
			const offset = arc.offset + index * arc.width, width = arc.segment.count * arc.width;
			let reason = "", distance = 0;
			while (true) {
				const { segment: s, key: id } = arc;
				const forward = id.endsWith("+") !== entry;
				if (!ids.length) points.push(forward ? s.a : s.b);
				points.push(forward ? s.b : s.a);
				distance += arc.length;
				ids.push(id);
				const node = entry ? arc.from : arc.to;
				if (distance >= 100) break;
				if (arms.get(node)?.size !== 2) {
					reason = centers.has(node) ? "相邻路口" : "道路尽头";
					break;
				}
				const candidates = ((entry ? incoming : outgoing).get(node) ?? []).filter((a) => a.segment !== s);
				if (candidates.length !== 1) {
					reason = "方向或连接不明";
					break;
				}
				const next = candidates[0], t = next.segment;
				if (permission(...entry ? [next.key, id] : [id, next.key]) === "forbidden") {
					reason = "禁止转向";
					break;
				}
				if (s.way === void 0 || s.way !== t.way || s.part === void 0 || t.part !== s.part + (forward ? 1 : -1) || next.key.at(-1) !== id.at(-1) || s.one !== t.one || s.count !== t.count || arc.width !== next.width) {
					reason = "通行带不明";
					break;
				}
				if (!links.get(arc.lanes[index])[entry ? "prev" : "next"].includes(next.lanes[index]) || ids.includes(next.key)) {
					reason = "车道断链";
					break;
				}
				if (Math.cos(arc.angle - next.angle) < Math.cos(Math.PI / 6)) {
					reason = "折角过大";
					break;
				}
				arc = next;
			}
			return {
				points,
				ids,
				reason,
				offset: entry ? -offset : offset,
				width
			};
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
		function lateral(lane) {
			const arc = arcs.get(lane.split("/")[0]);
			return arc.offset + arc.width * arc.lanes.indexOf(lane);
		}
		return {
			inspect,
			intersection,
			trace,
			lateral,
			links,
			arcCount: arcs.size
		};
	}
	exports.bodyContact = bodyContact;
	exports.checkPhases = checkPhases;
	exports.compare = compare;
	exports.connectTraffic = connectTraffic;
	exports.contact = contact;
	exports.createAudit = createAudit;
	exports.createEdgeAudit = createEdgeAudit;
	exports.createLaneGraph = createLaneGraph;
	exports.crossing = crossing;
	exports.light = light;
	exports.overlaps = overlaps;
	exports.reserve = reserve;
	exports.sweep = sweep;
	exports.sweptContact = sweptContact;
	exports.trial = trial;
	return exports;
})({});
