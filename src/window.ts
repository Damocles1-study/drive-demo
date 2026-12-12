import type { Checkpoint, ReplayRequest, Sample } from './chunks'

interface Runner {
  reset(input: ReplayRequest): void
  restore(point: Checkpoint): void
  step(): boolean
  chooseBay(bay: string): void
  snapshot(): {tick: number, frame: Sample}
}

const size = 128

// Keep indexed access for the original view code. Only bounded, local reads
// use frames. Whole-trip queries (including export) use the smaller index.
export class ReplayWindow<T> {
  readonly frames: Sample[] = []
  readonly index: T[] = []
  private readonly points: Checkpoint[] = []
  private readonly cache = new Map<number, Sample[]>()
  private runner?: Runner
  private last = -1
  private restores = 0
  private steps = 0

  constructor(private readonly input: ReplayRequest, private readonly create: () => Runner,
              private readonly summarize: (frame: Sample) => T) {}

  append(batch: Sample[], point?: Checkpoint) {
    const start = this.frames.length, first = batch[0]
    if (!first || start % size || batch.length > size || point?.version !== 1 ||
        point.runId !== this.input.runId || point.stage !== this.input.stage ||
        point.tick !== start || point.state.t !== first.t || point.state.id !== first.id ||
        point.state.cfg.seed !== this.input.config.seed || !(point.state.life?.positions instanceof Map))
      throw Error('Invalid window checkpoint')
    this.points.push(point)
    if (!start) this.cache.set(start, freezeSample(batch))
    for (const sample of batch) {
      this.index.push(freezeSample(this.summarize(sample)))
      this.addSlot(this.frames.length)
    }
  }

  // Keep these closures separate from append so none retains the incoming batch.
  private addSlot(tick: number) {
    Object.defineProperty(this.frames, tick, {enumerable:true, get:() => this.at(tick)})
  }

  private at(tick: number): Sample {
    const start = tick - tick % size
    let block = this.cache.get(start)
    if (block) {
      if (this.cache.keys().next().value === start && this.cache.size > 1) {
        this.cache.delete(start)
        this.cache.set(start, block)
      }
    } else {
      if (this.cache.size === 2) this.cache.delete(this.cache.keys().next().value!)
      block = []
      this.cache.set(start, block)
    }
    const offset = tick - start
    if (block[offset]) return block[offset]

    // Sequential playback normally requires just one additional step. Random
    // access starts at the batch boundary, even when the previous block is hot.
    if (!this.runner) {
      this.runner = this.create()
      this.runner.reset(this.input)
    }
    const run = this.runner
    if (!block.length || this.last !== start + block.length - 1) {
      run.restore(this.points[start / size]!)
      this.last = start
      this.restores++
    }
    while (this.last <= tick) {
      if (this.last >= start + block.length) {
        const sample = run.snapshot()
        if (sample.tick !== this.last) throw Error('Window clock mismatch')
        block.push(freezeSample(sample.frame))
      }
      if (this.last === tick) break
      if (this.input.fork?.tick === this.last) run.chooseBay(this.input.fork.bay)
      if (!run.step()) throw Error('Window ended early')
      this.last++
      this.steps++
    }
    return block[offset]!
  }

  get stats() {
    return {checkpoints:this.points.length, cached:[...this.cache.values()].reduce((n,a)=>n+a.length,0),
      restores:this.restores, steps:this.steps}
  }
}

// Samples are plain objects and arrays. Freeze shared subtrees (such as the
// speed profile) only once. Trip's mutable internal state is kept separate.
export function freezeSample<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) freezeSample(child)
  }
  return value
}
