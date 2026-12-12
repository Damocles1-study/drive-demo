// Generated from src/playback.ts by node build-clock.mjs
var DrivePlayback = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	// src/playback.ts
	var stepUs = 2e5;
	function wallUs(ms) {
		const us = Math.round(ms * 1e3);
		if (!Number.isSafeInteger(us) || us < 0) throw RangeError("Invalid animation timestamp");
		return us;
	}
	var PlaybackClock = class {
		#timeline;
		#positionUs = 0;
		#wallUs = null;
		constructor(timeline) {
			const { runId, stage, lastTick, elapsedMs } = timeline;
			if (!runId.trim() || ![
				stage,
				lastTick,
				elapsedMs
			].every((i) => Number.isSafeInteger(i) && i >= 0) || !Number.isSafeInteger(elapsedMs * 1e3 + lastTick * stepUs)) throw RangeError("Invalid timeline");
			this.#timeline = { ...timeline };
		}
		get tick() {
			return Math.floor(this.#positionUs / stepUs);
		}
		get phaseUs() {
			return this.#positionUs % stepUs;
		}
		simSeconds(localSeconds) {
			return (this.#timeline.elapsedMs * 1e3 + wallUs(localSeconds * 1e3)) / 1e6;
		}
		get playing() {
			return this.#wallUs !== null;
		}
		get cursor() {
			const { runId, stage, lastTick, elapsedMs } = this.#timeline;
			const tick = this.tick, localMs = this.#positionUs / 1e3;
			return Object.freeze({
				runId,
				stage,
				tick,
				nextTick: Math.min(tick + 1, lastTick),
				alpha: this.phaseUs / stepUs,
				localMs,
				simMs: elapsedMs + localMs
			});
		}
		pause() {
			this.#wallUs = null;
		}
		seek(tick, phaseUs = 0) {
			if (!Number.isSafeInteger(tick)) throw RangeError("Invalid tick");
			if (!Number.isSafeInteger(phaseUs) || phaseUs < 0 || phaseUs >= stepUs) throw RangeError("Invalid phase");
			this.pause();
			const last = this.#timeline.lastTick;
			this.#positionUs = Math.max(0, Math.min(last, tick)) * stepUs;
			if (tick >= 0 && tick < last) this.#positionUs += phaseUs;
		}
		start(nowMs) {
			if (this.playing || !this.#timeline.lastTick) return;
			this.#wallUs = wallUs(nowMs);
			if (this.tick === this.#timeline.lastTick) this.#positionUs = 0;
		}
		consume(us) {
			if (!this.playing) return 0;
			if (!Number.isSafeInteger(us) || us < 0) throw RangeError("Invalid playback interval");
			const remaining = this.#timeline.lastTick * stepUs - this.#positionUs;
			this.#positionUs += Math.min(us, remaining);
			if (us >= remaining) this.pause();
			return Math.max(0, us - remaining);
		}
		advance(nowMs, rate) {
			if (this.#wallUs === null) return {
				elapsedMs: 0,
				overflowUs: 0
			};
			if (![
				1,
				4,
				12,
				24
			].includes(rate)) throw RangeError("Invalid playback rate");
			const now = Math.max(wallUs(nowMs), this.#wallUs);
			const elapsed = now - this.#wallUs;
			this.#wallUs = now;
			return {
				elapsedMs: elapsed / 1e3,
				overflowUs: this.consume(Math.min(35e4, elapsed) * rate)
			};
		}
	};
	function displayFrame(frames, cursor) {
		const { tick, nextTick, alpha, localMs } = cursor;
		const a = frames[tick], b = frames[nextTick];
		if (!a || !b || a.t !== tick * stepUs / 1e6 || b.t !== nextTick * stepUs / 1e6) throw RangeError("Invalid frame pair");
		if (!alpha) return a;
		const mix = (x, y) => x + (y - x) * alpha;
		const angle = (x, y) => x + Math.atan2(Math.sin(y - x), Math.cos(y - x)) * alpha;
		const p = {
			x: mix(a.p.x, b.p.x),
			h: mix(a.p.h, b.p.h),
			z: mix(a.p.z, b.p.z),
			ang: angle(a.p.ang, b.p.ang)
		};
		const actors = a.actors.map((actor) => {
			const n = b.actors.find((other) => other.id === actor.id);
			return n ? {
				...actor,
				x: mix(actor.x, n.x),
				y: mix(actor.y, n.y),
				pz: mix(actor.pz, n.pz),
				ang: angle(actor.ang, n.ang)
			} : actor;
		});
		return {
			...a,
			p,
			actors,
			t: localMs / 1e3,
			km: mix(a.km, b.km),
			v: mix(a.v, b.v),
			energy: mix(a.energy, b.energy),
			steer: mix(a.steer, b.steer),
			pitch: mix(a.pitch, b.pitch),
			d: a.id === b.id ? mix(a.d, b.d) : a.d + (b.km - a.km) * 1e3 * alpha
		};
	}
	exports.PlaybackClock = PlaybackClock;
	exports.displayFrame = displayFrame;
	return exports;
})({});
