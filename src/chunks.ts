import { freezeSample } from './window'
import type { LegacyFrame } from './replay'

export interface ReplayRequest {
  runId: string
  stage: number
  route: object
  config: {seed: number}
  auditWorld?: boolean
  fork?: {tick: number, bay: string}
}

export type Sample = LegacyFrame & {done: boolean}
interface EndState {
  done: boolean
  t: number
  km: number
  energy: number
  cfg: Sample['cfg']
  events: unknown[]
  history: string[]
  waits: Record<string, number>
}

export interface Checkpoint {
  version: number
  runId: string
  stage: number
  tick: number
  state: {t: number, cfg: Sample['cfg'], id: string, life: {positions: Map<unknown,unknown>}}
}

interface Batch {
  checkpoint?: Checkpoint
  runId: string
  stage: number
  tick: number
  count: number
  frames: Sample[]
  finished: boolean
  state?: EndState
  error?: string
}

function validate(batch: Batch, next: number, seed: number) {
  const {tick, count, frames, finished, state} = batch
  if (tick !== next) throw Error('Unexpected batch tick')
  if (batch.error !== undefined) throw Error(batch.error)
  if (!Array.isArray(frames) || frames.length !== count || count < 1 || count > 128 ||
      (!finished && count !== 128) || tick + count > 7501) throw Error('Invalid batch size')
  for (const [i, frame] of frames.entries()) {
    if (!Number.isFinite(frame.t) || Math.abs(frame.t * 1000 - (tick + i) * 200) > 1e-6 ||
        frame.cfg.seed !== seed || typeof frame.done !== 'boolean') throw Error('Invalid replay sample')
    if ((frame.done || frame.t >= 1500) !== (finished && i === count - 1))
      throw Error('Unexpected final sample')
  }
  if (finished !== (state !== undefined) || (finished && !state)) throw Error('Invalid completion')
  const last = frames[count - 1]!
  if (state && (state.t !== last.t || state.done !== last.done || state.km !== last.km ||
      state.energy !== last.energy || state.cfg.seed !== seed || !Array.isArray(state.events) ||
      !Array.isArray(state.history) || !state.waits)) throw Error('Invalid final state')
}

// Each request has its own worker and staging buffer. Only a complete, validated
// segment is returned. A superseding build can abort even during a physics step.
export function loadReplay(input: ReplayRequest, signal: AbortSignal, progress?: (count: number) => void,
  storage?: {frames: Sample[], append: (frames: Sample[], checkpoint?: Checkpoint) => void}) {
  const {runId, stage, config:{seed}} = input
  return new Promise<{frames: Sample[], state: EndState}>((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker('test-worker.js')
    const frames = storage?.frames ?? []
    let closed = false, timer: number
    function close() {
      closed = true
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      worker.terminate()
    }
    function fail(reason: unknown) {
      if (closed) return
      close()
      reject(reason)
    }
    function abort() { fail(signal.reason) }
    function send(message: object) {
      timer = globalThis.setTimeout(() => fail(Error('Replay timeout at ' + frames.length)), 60000)
      try { worker.postMessage(message) } catch (error) { fail(error) }
    }
    signal.addEventListener('abort', abort, {once:true})
    worker.onerror = e => { e.preventDefault?.(); fail(Error(e.message)) }
    worker.onmessageerror = () => fail(Error('Unreadable replay message'))
    worker.onmessage = ({data}: MessageEvent<Batch>) => {
      if (closed || data?.runId !== runId || data.stage !== stage) return
      clearTimeout(timer)
      try {
        validate(data, frames.length, seed)
        if (storage) storage.append(data.frames, data.checkpoint)
        else frames.push(...freezeSample(data.frames))
        progress?.(frames.length)
        if (closed) return
        if (data.state) {
          close()
          Object.freeze(frames)
          resolve({frames, state:data.state})
        } else send({action:'next', runId, stage, tick:frames.length})
      } catch (error) { fail(error) }
    }
    send({...(input.auditWorld?{auditWorld:true}:{}), replay:runId, stage, route:input.route, config:input.config, fork:input.fork, pull:true, checkpoints:!!storage})
  })
}

export {ReplayWindow, freezeSample} from './window'
