// Generated from src/chunks.ts by node build-clock.mjs
var DriveChunks = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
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
	function loadReplay(input, signal, progress) {
		const { runId, stage, config: { seed } } = input;
		return new Promise((resolve, reject) => {
			signal.throwIfAborted();
			const worker = new Worker("test-worker.js");
			const frames = [];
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
					frames.push(...data.frames);
					progress?.(frames.length);
					if (closed) return;
					if (data.state) {
						close();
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
				replay: runId,
				stage,
				route: input.route,
				config: input.config,
				fork: input.fork,
				pull: true
			});
		});
	}
	exports.loadReplay = loadReplay;
	return exports;
})({});
