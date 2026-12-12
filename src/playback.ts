// One display cursor. Simulation steps and exported samples stay at 5 Hz.
const stepUs = 200_000

function wallUs(ms: number) {
  const us = Math.round(ms * 1000)
  if (!Number.isSafeInteger(us) || us < 0) throw RangeError('Invalid animation timestamp')
  return us
}

export interface Timeline {
  runId: string
  stage: number
  lastTick: number
  elapsedMs: number
}

export class PlaybackClock {
  readonly #timeline: Timeline
  #positionUs = 0
  #wallUs: number | null = null

  constructor(timeline: Timeline) {
    const {runId, stage, lastTick, elapsedMs} = timeline
    if (!runId.trim() || ![stage,lastTick,elapsedMs].every(i => Number.isSafeInteger(i) && i >= 0)
      || !Number.isSafeInteger(elapsedMs * 1000 + lastTick * stepUs)) throw RangeError('Invalid timeline')
    this.#timeline = {...timeline}
  }

  get tick() { return Math.floor(this.#positionUs / stepUs) }
  get phaseUs() { return this.#positionUs % stepUs }
  simSeconds(localSeconds: number) {
    return (this.#timeline.elapsedMs * 1000 + wallUs(localSeconds * 1000)) / 1_000_000
  }
  get playing() { return this.#wallUs !== null }
  get cursor() {
    const {runId,stage,lastTick,elapsedMs} = this.#timeline
    const tick = this.tick, localMs = this.#positionUs / 1000
    return Object.freeze({
      runId, stage, tick, nextTick: Math.min(tick + 1, lastTick),
      alpha: this.phaseUs / stepUs, localMs, simMs: elapsedMs + localMs
    })
  }

  pause() { this.#wallUs = null }

  seek(tick: number, phaseUs = 0) {
    if (!Number.isSafeInteger(tick)) throw RangeError('Invalid tick')
    if (!Number.isSafeInteger(phaseUs) || phaseUs < 0 || phaseUs >= stepUs) throw RangeError('Invalid phase')
    this.pause()
    const last = this.#timeline.lastTick
    this.#positionUs = Math.max(0, Math.min(last, tick)) * stepUs
    if (tick >= 0 && tick < last) this.#positionUs += phaseUs
  }

  start(nowMs: number) {
    if (this.playing || !this.#timeline.lastTick) return
    this.#wallUs = wallUs(nowMs)
    if (this.tick === this.#timeline.lastTick) this.#positionUs = 0
  }

  // Transfer the unused part of a display interval across a stage boundary.
  consume(us: number) {
    if (!this.playing) return 0
    if (!Number.isSafeInteger(us) || us < 0) throw RangeError('Invalid playback interval')
    const remaining = this.#timeline.lastTick * stepUs - this.#positionUs
    this.#positionUs += Math.min(us, remaining)
    if (us >= remaining) this.pause()
    return Math.max(0, us - remaining)
  }

  advance(nowMs: number, rate: number) {
    if (this.#wallUs === null) return {elapsedMs:0, overflowUs:0}
    if (![1,4,12,24].includes(rate)) throw RangeError('Invalid playback rate')
    const now = Math.max(wallUs(nowMs), this.#wallUs)
    const elapsed = now - this.#wallUs
    this.#wallUs = now
    return {elapsedMs:elapsed / 1000, overflowUs:this.consume(Math.min(350_000, elapsed) * rate)}
  }
}

type Actor = {id:string, x:number, y:number, pz:number, ang:number}
interface Sample {
  id:string
  t:number
  p:{x:number, h:number, z:number, ang:number}
  actors:readonly Actor[]
  km:number
  v:number
  energy:number
  steer:number
  d:number
  pitch:number
}

// Only continuous display values are blended. Never interpolate a decision,
// measurement, track identity or elapsed time across two route stages.
export function displayFrame<T extends Sample>(frames: readonly T[], cursor: PlaybackClock['cursor']) {
  const {tick,nextTick,alpha,localMs} = cursor
  const a = frames[tick], b = frames[nextTick]
  if (!a || !b || a.t !== tick * stepUs / 1e6 || b.t !== nextTick * stepUs / 1e6) throw RangeError('Invalid frame pair')
  if (!alpha) return a
  const mix = (x:number,y:number) => x + (y - x) * alpha
  const angle = (x:number,y:number) => x + Math.atan2(Math.sin(y-x),Math.cos(y-x)) * alpha
  const p = {x:mix(a.p.x,b.p.x),h:mix(a.p.h,b.p.h),z:mix(a.p.z,b.p.z),ang:angle(a.p.ang,b.p.ang)}
  const actors = a.actors.map(actor => {
    const n = b.actors.find(other => other.id === actor.id)
    return n ? {...actor,x:mix(actor.x,n.x),y:mix(actor.y,n.y),pz:mix(actor.pz,n.pz),ang:angle(actor.ang,n.ang)} : actor
  })
  return {...a, p, actors, t:localMs/1000, km:mix(a.km,b.km), v:mix(a.v,b.v),
    energy:mix(a.energy,b.energy), steer:mix(a.steer,b.steer), pitch:mix(a.pitch,b.pitch),
    // Road station resets at the next edge, while cumulative mileage continues.
    d:a.id === b.id ? mix(a.d,b.d) : a.d + (b.km-a.km) * 1000 * alpha}
}
