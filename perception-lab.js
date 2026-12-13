// Generated from src/perception-lab.ts by node build-clock.mjs
var PerceptionLab = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	var { dt, wheelbase: L, angle, rate, drive, brake } = Object.freeze({
		dt: .2,
		wheelbase: 2.84,
		angle: .52,
		rate: .45,
		drive: 1.8 * .93,
		brake: 4.6
	});
	var clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
	function shift(p, d) {
		return {
			x: p.x + d * Math.cos(p.ang),
			z: p.z + d * Math.sin(p.ang),
			ang: p.ang
		};
	}
	function integrate(s, u, up = drive, down = brake) {
		if (![
			s.x,
			s.z,
			s.ang,
			s.v,
			s.steer,
			u.target,
			u.angle,
			u.grade,
			up,
			down
		].every(Number.isFinite) || s.v < 0 || u.target < 0 || Math.abs(s.steer) > angle || Math.abs(u.direction) !== 1 || up <= 0 || down <= 0) throw Error("Invalid vehicle state or command");
		const steer = clamp(s.steer + clamp(u.angle - s.steer, -rate * dt, rate * dt), -angle, angle);
		const gravity = 9.81 * Math.sin(Math.atan(u.grade));
		const thrust = clamp((u.target - s.v) / dt + gravity, -down, up);
		const v = Math.max(0, s.v + (thrust - gravity) * dt);
		let rear = shift(s, -L / 2);
		for (let i = 0; i < 10; i++) {
			const f = (i + .5) / 10;
			const ds = u.direction * (s.v + (v - s.v) * f) * dt / 10;
			const turn = ds * Math.tan(s.steer + (steer - s.steer) * f) / L;
			rear = {
				...shift({
					...rear,
					ang: rear.ang + turn / 2
				}, ds),
				ang: rear.ang + turn
			};
		}
		const state = {
			...shift(rear, L / 2),
			steer,
			v
		};
		const distance = (s.v + v) * dt / 2;
		return {
			state,
			distance,
			work: 1780 * thrust * distance,
			rise: gravity * distance / 9.81
		};
	}
	// src/audit.ts
	var delta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
	var distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
	var radius = (a) => Math.hypot(a.l, a.w);
	function gap(a, b) {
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
		if (gap(a, c) <= 0 || gap(b, d) <= 0) return "endpoint";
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
			const g = gap(at(a, b, r, t), at(c, d, s, t));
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
				else kind = distance(b, d) <= radius(b) + radius(d) && gap(b, d) <= 0 ? "endpoint" : "clear";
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
	// src/perception-lab.ts
	var names = [
		"前车制动",
		"行人横穿",
		"信号停车"
	];
	var cases = Array.from({ length: 48 }, (_, id) => {
		const kind = Math.floor(id / 16), profile = Math.floor(id % 16 / 4), noise = id % 4;
		const delay = 1 + noise % 2;
		return {
			id,
			kind,
			profile,
			delay,
			sigma: noise < 2 ? .035 : .095,
			name: names[kind] + " " + (profile + 1) + " · " + (noise < 2 ? "低噪" : "高噪") + " " + delay * 200 + " ms"
		};
	});
	function scene(kind, k, tick) {
		const t = tick * .2;
		const actors = [];
		let line = null, light = null;
		if (kind === 0) {
			const speed = 5 + k, start = 1 + .4 * k, rate = 2.5 + k * .55;
			const braking = Math.min(speed / rate, Math.max(0, t - start));
			const restart = Math.max(0, t - 8 - k * .6), accel = Math.min(4, restart);
			const x = 19 + 2 * k + speed * (Math.min(start, t) + braking) - rate * braking ** 2 / 2 + accel ** 2 + 8 * (restart - accel);
			actors.push({
				id: "lead",
				type: "car",
				x,
				pz: 0,
				y: 0,
				ang: 0
			});
		} else if (kind === 1) {
			const z = 5.2 + Math.max(0, t - 1.1 - k * .45) * (-1.15 - .16 * k);
			actors.push({
				id: "walk",
				type: "person",
				x: 29 + 4 * k,
				pz: Math.max(-6, z),
				y: 0,
				ang: 0
			});
		} else {
			line = 28 + 5 * k;
			light = t >= 9 + k ? "green" : k % 2 && t < 1 ? "green" : k % 2 && t < 3 ? "yellow" : "red";
		}
		if (kind !== 2) actors.push({
			id: "opposite",
			type: "car",
			x: 65 - 9 * t,
			pz: -3.6,
			y: 0,
			ang: Math.PI
		});
		return {
			actors,
			line,
			light
		};
	}
	function sensor(id) {
		let seed = 20261213 + id;
		const random = () => (seed = Math.imul(seed, 1664525) + 0x3c6ef35f >>> 0) / 2 ** 32;
		const { sigma, delay } = cases[id];
		const noise = () => sigma * Math.sqrt(3) * (2 * random() - 1);
		return (capture, x, world) => {
			const scan = {
				capture,
				available: capture + delay,
				points: [],
				light: world.light
			};
			const ids = [];
			let visible = 0, missed = 0, masked = 0;
			for (const a of world.actors) {
				const dx = a.x - x;
				if (dx < -5 || Math.hypot(dx, a.pz) > 60) continue;
				visible++;
				const intercept = x + dx * 2.5 / a.pz;
				if (a.pz > 2.5 && intercept >= 18 && intercept <= 21) {
					masked++;
					continue;
				}
				if (random() < .055) {
					missed++;
					continue;
				}
				scan.points.push({
					x: a.x + noise(),
					z: a.pz + noise(),
					sigma,
					pedestrian: a.type === "person" ? .94 : .06
				});
				ids.push(a.id);
			}
			if (random() < .04) {
				scan.points.push({
					x: x + 15 + 20 * random(),
					z: 4 + random(),
					sigma,
					pedestrian: .8
				});
				ids.push("");
			}
			if (random() < .5) {
				scan.points.reverse();
				ids.reverse();
			}
			return {
				scan,
				ids,
				visible,
				masked,
				missed
			};
		};
	}
	function simulate(id, decide, apply) {
		const { profile, kind, delay } = cases[id], observe = sensor(id);
		const audit = createAudit({
			car: [4.5, 1.92],
			person: [.6, .6]
		});
		let ego = {
			x: 0,
			z: 0,
			v: 7 + .65 * profile,
			ang: 0,
			steer: 0
		};
		const queue = [];
		const red = [], guards = [];
		function step(tick) {
			const world = scene(kind, profile, tick);
			audit.add({
				p: {
					...ego,
					h: 0
				},
				actors: world.actors,
				cfg: { body: "sedan" },
				mode: "feedback"
			});
			const sample = observe(tick, ego.x, world);
			queue.push(sample);
			const received = queue[tick - delay];
			const packet = {
				tick,
				ego: {
					x: ego.x,
					v: ego.v
				},
				line: world.line,
				scan: received?.scan ?? null
			};
			const action = decide(structuredClone(packet));
			const target = apply ? apply(action.target) : action.target;
			if (target !== action.target) guards.push(tick);
			const before = ego;
			ego = integrate(before, {
				target,
				direction: 1,
				grade: 0,
				angle: 0
			}).state;
			if (world.light === "red" && before.x + 2.25 <= world.line && ego.x + 2.25 > world.line) red.push(tick);
			return {
				packet,
				action,
				world,
				ids: received?.ids ?? [],
				sample,
				before,
				after: ego
			};
		}
		const frames = Array.from({ length: 120 }, (_, tick) => step(tick));
		audit.add({
			p: {
				...ego,
				h: 0
			},
			actors: scene(kind, profile, frames.length).actors,
			cfg: { body: "sedan" },
			mode: "feedback"
		});
		return {
			frames,
			audit: audit.report(),
			red,
			guards
		};
	}
	function score(frames) {
		let windows = 0, eligible = 0, topADE = 0, topFDE = 0, minADE = 0, minFDE = 0, cvADE = 0, cvFDE = 0, slow = 0, turn = 0;
		for (const [i, f] of frames.entries()) {
			if (i + 10 >= frames.length) break;
			if (f.packet.scan) eligible += frames[f.packet.scan.capture].sample.visible;
			for (const track of f.action.estimates) {
				const id = f.ids[track.index];
				if (!id || track.hits < 2) continue;
				const errors = track.modes.map((m) => {
					const ds = m.path.map((p, j) => {
						const q = frames[i + j + 1].world.actors.find((a) => a.id === id);
						return Math.hypot(p.x - q.x, p.z - q.pz);
					});
					return {
						ade: ds.reduce((a, b) => a + b, 0) / 10,
						fde: ds[9]
					};
				});
				windows++;
				slow += Number(track.top === 1);
				turn += Number(track.top === 2);
				topADE += errors[track.top].ade;
				topFDE += errors[track.top].fde;
				minADE += Math.min(...errors.map((e) => e.ade));
				minFDE += Math.min(...errors.map((e) => e.fde));
				cvADE += errors[0].ade;
				cvFDE += errors[0].fde;
			}
		}
		return {
			windows,
			eligible,
			slow,
			turn,
			topADE,
			topFDE,
			minADE,
			minFDE,
			cvADE,
			cvFDE
		};
	}
	exports.cases = cases;
	exports.score = score;
	exports.simulate = simulate;
	return exports;
})({});
