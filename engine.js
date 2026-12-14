// Generated from src/engine.ts by node build-clock.mjs
var DriveEngine = (function(exports) {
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
	// src/engine.ts
	var dtUs = 2e5;
	function command(name, tick) {
		const phase = (tick - 1) % 150;
		if (name === "carla") return [phase < 15 ? 2 : 0, 0];
		return [phase < 60 ? 13 : phase < 95 ? 3 : 9, name === "python" ? .035 * Math.sin(tick / 29) : 0];
	}
	function validate(frame, name, runId, tick) {
		if (frame.tick !== tick || frame.simUs !== tick * 2e5 || frame.runId !== runId || frame.backend !== name || typeof frame.version !== "string" || !Array.isArray(frame.cars) || frame.cars.length !== (name === "sumo" ? 4 : 1)) throw Error("时钟、来源或车辆数不符");
		let error = 0;
		for (const [i, c] of frame.cars.entries()) {
			const front = name === "sumo" ? 2.3 : 0;
			if (c.id !== (name === "sumo" ? "v" + i : "ego") || !Array.isArray(c.native) || c.native.length !== 3 || ![
				c.x,
				c.z,
				c.ang,
				c.steer,
				c.v,
				...c.native
			].every(Number.isFinite) || c.v < 0 || Math.abs(c.ang + c.native[2]) > 1e-9) throw Error("车辆状态无效");
			const east = 37.25 + c.x + front * Math.cos(c.ang), north = 42.75 - c.z - front * Math.sin(c.ang);
			error = Math.max(error, Math.hypot(east - c.native[0], north - c.native[1]));
			if (name === "carla") {
				const w = c.world;
				if (!w || !Number.isSafeInteger(w.epoch) || w.epoch < 0 || w.frame !== w.epoch + tick * 4 || w.imuFrame !== w.frame || !Array.isArray(w.xyz) || w.xyz.length !== 3 || !Array.isArray(w.imu) || w.imu.length !== 6 || ![
					...w.xyz,
					...w.imu,
					w.yawDeg
				].every(Number.isFinite) || Math.abs(c.ang - w.yawDeg * Math.PI / 180) > 1e-9) throw Error("CARLA 世界帧或惯性测量不符");
				error = Math.max(error, Math.hypot(east - w.xyz[0], north + w.xyz[1]));
			}
			if (i && frame.cars[i - 1].x - c.x <= 4.6) throw Error("车身重叠");
		}
		if (error > .01) throw Error("坐标换算超限");
		return error;
	}
	function advance(frame, name) {
		const tick = frame.tick + 1;
		const [target, angle] = command(name, tick);
		const cars = frame.cars.map((c, i) => {
			const leader = frame.cars[i - 1];
			const gap = leader ? leader.x - c.x - 4.6 : 1e400;
			const { state } = integrate(c, {
				target: leader ? Math.max(0, Math.min(18, (gap - 2.5) / 1.2, leader.v + (gap - 2.5 - 1.2 * c.v) * .45)) : target,
				angle,
				grade: 0,
				direction: 1
			});
			return {
				id: c.id,
				...state
			};
		});
		if (cars.some((c, i) => i > 0 && cars[i - 1].x - c.x <= 4.6)) throw Error("浏览器续算发生接触");
		return {
			runId: frame.runId,
			tick,
			simUs: tick * dtUs,
			backend: "browser",
			version: "bicycle-1",
			cars
		};
	}
	async function request(message) {
		const res = await fetch("engine", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(message),
			signal: AbortSignal.timeout(15e3)
		});
		const result = await res.json();
		if (!res.ok) throw Error(result.error || "引擎不可用");
		return result;
	}
	exports.Session = class Session {
		name;
		send;
		id = crypto.randomUUID();
		get runId() {
			return this.id;
		}
		history = [];
		events = [];
		confirmed;
		remoteId = this.id;
		get pendingRunId() {
			return this.remoteId;
		}
		record(action, detail = {}) {
			this.events.push({
				action,
				runId: this.runId,
				tick: this.last?.tick,
				...detail
			});
		}
		report() {
			return structuredClone({
				schema: 1,
				scenario: "bench-1",
				seed: 20261213,
				dtUs,
				backend: this.name,
				status: this.mode,
				events: this.events,
				confirmed: this.confirmed,
				current: this.last
			});
		}
		accept(frames) {
			if (this.name !== "carla") for (const { runId, ...state } of frames) this.history.push(JSON.stringify(state));
			this.last = this.confirmed = structuredClone(frames.at(-1));
		}
		last;
		busy = false;
		mode = "new";
		constructor(name, send = request) {
			this.name = name;
			this.send = send;
		}
		get status() {
			return this.mode;
		}
		snapshot() {
			return structuredClone(this.last);
		}
		async reset() {
			if (this.busy || this.mode !== "new") throw Error("请新建会话");
			this.busy = true;
			try {
				const f = await this.send({
					action: "reset",
					runId: this.runId,
					backend: this.name,
					scenario: "bench-1",
					seed: 20261213,
					dtUs
				});
				validate(f, this.name, this.runId, 0);
				this.accept([f]);
				this.record("reset");
				this.mode = "active";
				return f;
			} finally {
				this.busy = false;
			}
		}
		async step(count = 1) {
			if (this.busy || this.mode !== "active" || !this.last || !Number.isInteger(count) || count < 1 || count > 25 || this.last.tick + count > 1e3) throw Error("无法步进");
			this.busy = true;
			const tick = this.last.tick + 1;
			try {
				const commands = Array.from({ length: count }, (_, i) => command(this.name, tick + i));
				const frames = await this.send({
					action: "step",
					runId: this.runId,
					tick,
					commands
				});
				if (!Array.isArray(frames) || frames.length !== count) throw Error("批次不完整");
				for (const [i, f] of frames.entries()) {
					validate(f, this.name, this.runId, tick + i);
					if (f.version !== this.last.version || f.cars[0]?.world?.epoch !== this.last.cars[0]?.world?.epoch) throw Error("引擎版本变化");
				}
				this.accept(frames);
				return frames;
			} catch (error) {
				this.mode = "paused";
				this.record("interrupted", {
					from: tick,
					to: tick + count - 1,
					error: String(error)
				});
				throw error;
			} finally {
				this.busy = false;
			}
		}
		pause() {
			if (this.busy || this.mode !== "active") throw Error("不能暂停");
			this.mode = "paused";
			this.record("pause");
		}
		async reconnect() {
			if (this.busy || this.mode !== "paused" || !this.last || this.name === "carla") throw Error("无法重连");
			const next = new Session(this.name, this.send);
			this.busy = true;
			this.record("replay", { candidate: next.runId });
			try {
				await this.send({
					action: "dispose",
					runId: this.remoteId
				});
				this.remoteId = next.runId;
				await next.reset();
				const end = this.last.tick;
				let checked = 0;
				while (checked <= end) {
					if (checked) await next.step(Math.min(25, end - checked + 1));
					while (checked < next.history.length) {
						if (this.history[checked] !== next.history[checked]) throw Error("重放差异 · 第 " + checked + " 步");
						checked++;
					}
				}
				this.id = next.runId;
				this.last = this.confirmed = next.last;
				this.mode = "active";
				this.record("reconnected", { checked });
			} catch (error) {
				this.record("rejected", { error: String(error) });
				if (this.remoteId === next.runId) await next.dispose().catch(() => this.record("cleanupPending", { candidate: this.remoteId }));
				throw error;
			} finally {
				this.busy = false;
			}
		}
		resumeLocal() {
			if (this.busy || this.mode !== "paused" || !this.last) throw Error("请先暂停");
			this.mode = "local";
			this.record("browser");
			return this.snapshot();
		}
		localStep() {
			if (this.mode !== "local" || !this.last || this.last.tick >= 1e3) throw Error("请确认浏览器续算");
			this.last = advance(this.last, this.name);
			return this.snapshot();
		}
		async dispose() {
			if (this.busy) throw Error("请等待当前批次");
			if (this.mode === "closed") return;
			this.mode = "closed";
			await this.send({
				action: "dispose",
				runId: this.remoteId
			});
		}
	};
	exports.advance = advance;
	exports.command = command;
	exports.dtUs = dtUs;
	exports.request = request;
	exports.validate = validate;
	return exports;
})({});
