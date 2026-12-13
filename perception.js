// Generated from src/perception.ts by node build-clock.mjs
var DrivePerception = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	// src/perception.ts
	var dt = .2;
	function extrapolate(t, tick) {
		const p = t.history.at(-1), age = dt * (tick - p.tick);
		return {
			x: p.x + t.vx * age,
			z: p.z + t.vz * age
		};
	}
	function predict(t, tick, index) {
		const age = tick - t.history.at(-1).tick;
		const mean = extrapolate(t, tick);
		const speed = Math.hypot(t.vx, t.vz);
		const cv = Array.from({ length: 10 }, (_, i) => extrapolate(t, tick + i + 1));
		const recent = t.history.slice(-3);
		const atRest = t.history.length >= 3 && speed < .42;
		const center = (k) => recent.reduce((s, p) => s + p[k], 0) / recent.length;
		const slow = cv.map((_, i) => {
			if (atRest) return {
				x: center("x"),
				z: center("z")
			};
			const a = t.walk ? 1.6 : 3.4, time = Math.min((i + 1) * dt, speed / a);
			const scale = time * (1 - .5 * a * time / Math.max(.001, speed));
			return {
				x: mean.x + t.vx * scale,
				z: mean.z + t.vz * scale
			};
		});
		const h = t.history, prior = h.at(-4), last = h.at(-1);
		const recentSpeed = prior ? Math.hypot(last.x - prior.x, last.z - prior.z) / ((last.tick - prior.tick) * dt) : speed;
		const braking = recentSpeed + .65 < speed;
		const p = atRest ? .92 : braking ? .71 : .13;
		const modes = [{
			p: 1 - p,
			path: cv
		}, {
			p,
			path: slow
		}];
		if (!t.walk && prior && speed > 3 && h.length === 7) {
			const first = h[0];
			const oldYaw = Math.atan2(prior.z - first.z, prior.x - first.x);
			const yaw = Math.atan2(last.z - prior.z, last.x - prior.x);
			const delta = Math.atan2(Math.sin(yaw - oldYaw), Math.cos(yaw - oldYaw));
			const elapsed = (last.tick - first.tick) * dt;
			const noise = Math.sqrt(t.variance) * 6 / (speed * elapsed / 2);
			if (Math.abs(delta) > Math.max(.15, noise)) {
				const rate = Math.max(-.8, Math.min(.8, 2 * delta / elapsed));
				let x = last.x, z = last.z;
				const path = Array.from({ length: age + 10 }, (_, i) => {
					const angle = yaw + rate * Math.min(1, dt * (i + .5 + (last.tick - prior.tick) / 2));
					x += dt * recentSpeed * Math.cos(angle);
					z += dt * recentSpeed * Math.sin(angle);
					return {
						x,
						z
					};
				}).slice(age);
				modes.forEach((m) => m.p *= .35);
				modes.push({
					p: .65,
					path
				});
			}
		}
		return {
			key: t.key,
			index,
			walk: t.walk,
			age,
			mean,
			variance: t.variance + .04 * age ** 2,
			hits: h.length,
			vx: t.vx,
			vz: t.vz,
			modes,
			top: modes.length === 3 ? 2 : p > .5 ? 1 : 0
		};
	}
	function plan(ego, line, tracks) {
		const choices = [
			0,
			2,
			4,
			6,
			8,
			10
		].map((target) => {
			let { x, v } = ego, risk = 0, effort = 0, reason = "巡航";
			const path = [];
			for (let i = 0; i < 10; i++) {
				const dv = Math.min(1.674 * dt, Math.max(-4.6 * dt, target - v));
				x += (v + dv / 2) * dt;
				v += dv;
				path.push(x);
				effort += dv * dv;
				function penalize(deficit, why, weight) {
					if (deficit <= 0) return;
					risk += weight * deficit ** 2;
					reason = why;
				}
				if (line !== null) penalize(x + 2.25 + 1.2 + v * v / 7 - line, "停车线", 100);
				for (const t of tracks) {
					if (t.mean.x < ego.x - 3) continue;
					for (const m of t.modes) {
						const q = m.path[i];
						if (!(t.walk && t.hits >= 2 && Math.abs(t.mean.z) < 5.7 && t.mean.z * t.vz <= .4) && Math.abs(q.z) > (t.walk ? 2.2 : 2.45) + Math.min(.7, Math.sqrt(t.variance))) continue;
						const buffer = (t.walk ? 4 : 6) + .55 * v + v * v / 8;
						penalize(x + buffer - q.x, t.walk ? "行人" : "前车", 30 * m.p);
					}
				}
			}
			const progress = x - ego.x;
			return {
				target,
				path,
				reason,
				risk,
				effort,
				progress,
				cost: risk + .18 * effort - progress
			};
		});
		return {
			choices,
			target: choices.reduce((a, b) => a.cost <= b.cost ? a : b).target,
			constraint: choices.at(-1).reason
		};
	}
	function controller() {
		let next = 0, serial = 0, latest = -1;
		let tracks = [], light = null;
		return ({ tick, ego, line, scan }) => {
			if (tick !== next || ![
				ego.x,
				ego.v,
				line ?? 0
			].every(Number.isFinite) || ego.v < 0) throw Error("Invalid feedback");
			if (scan) {
				const { capture, available, points } = scan;
				if (!Number.isInteger(capture) || capture <= latest || !Number.isInteger(available) || capture > available || available > tick) throw Error("Invalid scan time");
				if (points.some((d) => ![
					d.x,
					d.z,
					d.sigma,
					d.pedestrian
				].every(Number.isFinite) || d.sigma <= 0 || d.pedestrian < 0 || d.pedestrian > 1)) throw Error("Invalid detection");
				latest = capture;
				light = scan.light;
			}
			next++;
			tracks = tracks.filter((t) => tick - t.history.at(-1).tick <= 6);
			const assigned = /* @__PURE__ */ new Map();
			if (scan) {
				const { capture, points } = scan;
				const edges = tracks.flatMap((t) => {
					const p = extrapolate(t, capture), gap = (capture - t.history.at(-1).tick) * dt;
					return points.flatMap((d, i) => {
						const r = Math.hypot(p.x - d.x, p.z - d.z);
						const gate = .6 + gap * (t.history.length === 1 ? 11 : 4);
						return t.walk === d.pedestrian > .5 && r < gate ? [{
							t,
							i,
							r
						}] : [];
					});
				}).sort((a, b) => a.r - b.r);
				const owners = /* @__PURE__ */ new Map();
				for (const { t, i } of edges) if (!assigned.has(t) && !owners.has(i)) {
					assigned.set(t, i);
					owners.set(i, t);
				}
				points.forEach((d, i) => {
					let t = owners.get(i);
					if (!t) {
						t = {
							key: ++serial,
							walk: d.pedestrian > .5,
							history: [],
							vx: 0,
							vz: 0,
							variance: d.sigma ** 2
						};
						tracks.push(t);
						assigned.set(t, i);
					}
					const h = t.history;
					h.push({
						tick: capture,
						x: d.x,
						z: d.z
					});
					if (h.length > 7) h.shift();
					const mean = h.reduce((s, p) => s + p.tick, 0) / h.length;
					const spread = h.reduce((s, p) => s + (p.tick - mean) ** 2, 0);
					if (spread) {
						const slope = (k) => h.reduce((s, p) => s + (p.tick - mean) * p[k], 0) / (spread * dt);
						t.vx = slope("x");
						t.vz = slope("z");
					}
					t.variance = d.sigma ** 2;
				});
			}
			const estimates = tracks.map((t) => predict(t, tick, assigned.get(t) ?? -1));
			const stop = line !== null && line > ego.x + 2.25 && (light !== "green" || tick - latest > 4);
			return {
				tick,
				light,
				estimates,
				...plan(ego, stop ? line : null, estimates)
			};
		};
	}
	exports.controller = controller;
	return exports;
})({});
