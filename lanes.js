// Generated from src/lanes.ts by node build-clock.mjs
var DriveLanes = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	// src/lanes.ts
	var key = (p) => p.join(",");
	var gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
	function createLaneGraph(segments, rules = []) {
		const source = /* @__PURE__ */ new Map();
		const arcs = /* @__PURE__ */ new Map();
		const arms = /* @__PURE__ */ new Map();
		const outgoing = /* @__PURE__ */ new Map();
		const links = /* @__PURE__ */ new Map();
		function add(s, a, b, direction) {
			const id = s.id + direction, from = key(a), to = key(b);
			const n = s.one ? s.count : Math.max(1, s.count / 2);
			const lanes = Array.from({ length: n }, (_, i) => id + "/" + i);
			const arc = {
				key: id,
				from,
				to,
				angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
				lanes
			};
			arcs.set(id, arc);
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
			links,
			arcCount: arcs.size
		};
	}
	exports.createLaneGraph = createLaneGraph;
	return exports;
})({});
