// Read-only projection for migration tests. No simulation state or clock is advanced here.
export interface LegacyFrame {
  readonly t: number
  readonly id: string
  readonly p: { readonly x: number, readonly z: number, readonly h: number, readonly ang: number }
  readonly v: number
  readonly km: number
  readonly energy: number
  readonly gear: 'D' | 'P' | 'R'
  readonly mode: string
  readonly cfg: { readonly seed: number, readonly elapsed?: number }
  readonly tracks: readonly { readonly x: number, readonly pz: number, readonly source: string }[]
  readonly motorTracks: readonly {
    readonly key: string, readonly px: number, readonly pz: number, readonly age: number
    readonly phase: 'seen' | 'predict' | 'match'
  }[]
}

export interface ReplayContext {
  readonly runId: string
  readonly stage: number
  readonly tick: number
}

function finite(n: number): number {
  if (!Number.isFinite(n)) throw new RangeError('Non-finite frame value')
  return n
}

function index(n: number): number {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Invalid frame index')
  return n
}

function name(value: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('Missing frame label')
  return value
}

export function readFrame(frame: LegacyFrame, context: ReplayContext) {
  const { t, p, cfg } = frame
  const localMs = index(context.tick) * 200
  if (Math.abs(finite(t) * 1000 - localMs) > 1e-6) throw new RangeError('Replay clock mismatch')
  const elapsedMs = index(Math.round(finite(cfg.elapsed ?? 0) * 1000))
  const simMs = index(elapsedMs + localMs)
  const seed = index(cfg.seed)
  if (seed > 0xffffffff || !['D','P','R'].includes(frame.gear)) throw new RangeError('Invalid configuration')
  const observations = frame.tracks.map(a => Object.freeze({
    source: name(a.source), eastM: finite(a.x), southM: finite(a.pz)
  }))
  const tracks = frame.motorTracks.map(a => {
    const ageMs = index(Math.round(finite(a.age) * 1000))
    if (ageMs > localMs || !['predict','match','seen'].includes(a.phase)) throw new RangeError('Invalid track')
    return Object.freeze({
      key: name(a.key), phase: a.phase, lastSeenMs: simMs - ageMs,
      eastM: finite(a.px), southM: finite(a.pz)
    })
  })
  return Object.freeze({
    schema: 'legacy-replay/1' as const,
    runId: name(context.runId), stage: index(context.stage), tick: context.tick,
    localMs, simMs, seed, roadId: name(frame.id), mode: name(frame.mode),
    ego: Object.freeze({
      eastM: finite(p.x), southM: finite(p.z), upM: finite(p.h), yawRad: finite(p.ang),
      speedMps: finite(frame.v), distanceM: finite(frame.km * 1000),
      energyPct: finite(frame.energy), gear: frame.gear
    }),
    observationKind: 'simulated-geometry' as const,
    observations: Object.freeze(observations),
    tracks: Object.freeze(tracks)
  })
}

export type ReplayFrame = ReturnType<typeof readFrame>

export {PlaybackClock, displayFrame} from './playback'
export {loadReplay, ReplayWindow} from './chunks'
export * from './lanes'
export * from './vehicle'
