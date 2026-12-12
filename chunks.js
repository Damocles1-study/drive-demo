// Generated from src/chunks.ts by node build-clock.mjs
var DriveChunks = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	// src/window.ts
	var size = 128;
	var ReplayWindow = class {
		input;
		create;
		summarize;
		frames = [];
		index = [];
		points = [];
		cache = /* @__PURE__ */ new Map();
		runner;
		last = -1;
		restores = 0;
		steps = 0;
		constructor(input, create, summarize) {
			this.input = input;
			this.create = create;
			this.summarize = summarize;
		}
		append(batch, point) {
			const start = this.frames.length, first = batch[0];
			if (!first || start % size || batch.length > size || point?.version !== 1 || point.runId !== this.input.runId || point.stage !== this.input.stage || point.tick !== start || point.state.t !== first.t || point.state.id !== first.id || point.state.cfg.seed !== this.input.config.seed || !(point.state.life?.positions instanceof Map)) throw Error("Invalid window checkpoint");
			this.points.push(point);
			if (!start) this.cache.set(start, freezeSample(batch));
			for (const sample of batch) {
				this.index.push(freezeSample(this.summarize(sample)));
				this.addSlot(this.frames.length);
			}
		}
		addSlot(tick) {
			Object.defineProperty(this.frames, tick, {
				enumerable: true,
				get: () => this.at(tick)
			});
		}
		at(tick) {
			const start = tick - tick % size;
			let block = this.cache.get(start);
			if (block) {
				if (this.cache.keys().next().value === start && this.cache.size > 1) {
					this.cache.delete(start);
					this.cache.set(start, block);
				}
			} else {
				if (this.cache.size === 2) this.cache.delete(this.cache.keys().next().value);
				block = [];
				this.cache.set(start, block);
			}
			const offset = tick - start;
			if (block[offset]) return block[offset];
			if (!this.runner) {
				this.runner = this.create();
				this.runner.reset(this.input);
			}
			const run = this.runner;
			if (!block.length || this.last !== start + block.length - 1) {
				run.restore(this.points[start / size]);
				this.last = start;
				this.restores++;
			}
			while (this.last <= tick) {
				if (this.last >= start + block.length) {
					const sample = run.snapshot();
					if (sample.tick !== this.last) throw Error("Window clock mismatch");
					block.push(freezeSample(sample.frame));
				}
				if (this.last === tick) break;
				if (this.input.fork?.tick === this.last) run.chooseBay(this.input.fork.bay);
				if (!run.step()) throw Error("Window ended early");
				this.last++;
				this.steps++;
			}
			return block[offset];
		}
		get stats() {
			return {
				checkpoints: this.points.length,
				cached: [...this.cache.values()].reduce((n, a) => n + a.length, 0),
				restores: this.restores,
				steps: this.steps
			};
		}
	};
	function freezeSample(value) {
		if (value && typeof value === "object" && !Object.isFrozen(value)) {
			Object.freeze(value);
			for (const child of Object.values(value)) freezeSample(child);
		}
		return value;
	}
	// src/chunks.ts
	function validate(batch, next, seed) {
		const { tick, count, frames, finished, state } = batch;
		if (tick !== next) throw Error("Unexpected batch tick");
		if (batch.error !== void 0) throw Error(batch.error);
		if (!Array.isArray(frames) || frames.length !== count || count < 1 || count > 128 || !finished && count !== 128 || tick + count > 7501) throw Error("Invalid batch size");
		for (const [i, frame] of frames.entries()) {
			if (!Number.isFinite(frame.t) || Math.abs(frame.t * 1e3 - (tick + i) * 200) > 1e-6 || frame.cfg.seed !== seed || typeof frame.done !== "boolean") throw Error("Invalid replay sample");
			if ((frame.done || frame.t >= 1500) !== (finished && i === count - 1)) throw Error("Unexpected final sample");
		}
		if (finished !== (state !== void 0) || finished && !state) throw Error("Invalid completion");
		const last = frames[count - 1];
		if (state && (state.t !== last.t || state.done !== last.done || state.km !== last.km || state.energy !== last.energy || state.cfg.seed !== seed || !Array.isArray(state.events) || !Array.isArray(state.history) || !state.waits)) throw Error("Invalid final state");
	}
	function loadReplay(input, signal, progress, storage) {
		const { runId, stage, config: { seed } } = input;
		return new Promise((resolve, reject) => {
			signal.throwIfAborted();
			const worker = new Worker("test-worker.js");
			const frames = storage?.frames ?? [];
			let closed = false, timer;
			function close() {
				closed = true;
				clearTimeout(timer);
				signal.removeEventListener("abort", abort);
				worker.terminate();
			}
			function fail(reason) {
				if (closed) return;
				close();
				reject(reason);
			}
			function abort() {
				fail(signal.reason);
			}
			function send(message) {
				timer = globalThis.setTimeout(() => fail(Error("Replay timeout at " + frames.length)), 6e4);
				try {
					worker.postMessage(message);
				} catch (error) {
					fail(error);
				}
			}
			signal.addEventListener("abort", abort, { once: true });
			worker.onerror = (e) => {
				e.preventDefault?.();
				fail(Error(e.message));
			};
			worker.onmessageerror = () => fail(Error("Unreadable replay message"));
			worker.onmessage = ({ data }) => {
				if (closed || data?.runId !== runId || data.stage !== stage) return;
				clearTimeout(timer);
				try {
					validate(data, frames.length, seed);
					if (storage) storage.append(data.frames, data.checkpoint);
					else frames.push(...freezeSample(data.frames));
					progress?.(frames.length);
					if (closed) return;
					if (data.state) {
						close();
						Object.freeze(frames);
						resolve({
							frames,
							state: data.state
						});
					} else send({
						action: "next",
						runId,
						stage,
						tick: frames.length
					});
				} catch (error) {
					fail(error);
				}
			};
			send({
				...input.auditWorld ? { auditWorld: true } : {},
				replay: runId,
				stage,
				route: input.route,
				config: input.config,
				fork: input.fork,
				pull: true,
				checkpoints: !!storage
			});
		});
	}
	exports.ReplayWindow = ReplayWindow;
	exports.freezeSample = freezeSample;
	exports.loadReplay = loadReplay;
	return exports;
})({});
