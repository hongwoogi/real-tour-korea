import { footfalls, stepLength } from './gait'
import {
  listenMotion,
  rideLevels,
  roadSound,
  walkingGround,
  type Motion,
  type RideLevels,
  type WalkingGround,
} from './ride-mix'
import { clamp } from './route'
import type { Trip } from './trip'

// All loops share a mono buffer. Offsets skip the 250 ms cyclic guard on
// either side of each sound in tools/ride_foley.py.
const clips = {
  chain: [0.25, 5],
  tire: [5.75, 6],
  wind: [12.25, 10],
  spray: [22.75, 2],
  hub: [25.25, 1],
  joint: [26.75, 1],
  slowHub: [28.25, 1],
  fastHub: [29.75, 1],
  gravel: [31.25, 2],
} as const

function effectStage(ctx: BaseAudioContext) {
  const volume = ctx.createGain()
  volume.gain.value = 0
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -9
  limiter.ratio.value = 6
  limiter.knee.value = 6
  limiter.attack.value = 0.003
  limiter.release.value = 0.16
  // Attenuate after compression, including saved levels and previews. The
  // radio has its own media element and never goes through this output.
  const output = ctx.createGain()
  output.gain.value = 10 ** (-10 / 20)
  volume.connect(limiter).connect(output).connect(ctx.destination)

  function filter(type: BiquadFilterType, hz: number, q = 0) {
    const node = ctx.createBiquadFilter()
    node.type = type
    node.frequency.value = hz
    node.Q.value = q
    return node
  }
  function pan(value: number) {
    const node = ctx.createStereoPanner()
    node.pan.value = value
    return node
  }
  // Only sounds near the ground reflect off the tunnel walls. Keep wind
  // local to the ears. Short diffuse returns die out after the exit.
  const ground = ctx.createGain()
  const send = ctx.createGain()
  send.gain.value = 0
  ground.connect(volume)
  const early = ctx.createDelay(0.12)
  const late = ctx.createDelay(0.12)
  early.delayTime.value = 0.032
  late.delayTime.value = 0.079
  const feedback = ctx.createGain()
  feedback.gain.value = 0.37
  ground.connect(send).connect(filter('lowpass', 3800)).connect(early)
  early.connect(pan(-0.57)).connect(volume)
  early.connect(late).connect(pan(0.54)).connect(volume)
  late.connect(feedback).connect(filter('lowpass', 2200)).connect(early)
  let previousLevel = 0,
    previousReflection = 0
  return {
    filter,
    pan,
    ground,
    volume,
    set(level: number, reflection: number, time: number) {
      if (reflection !== previousReflection) send.gain.setTargetAtTime(reflection, time, 0.08)
      if (level !== previousLevel) volume.gain.setTargetAtTime(level, time, 0.085)
      previousReflection = reflection
      previousLevel = level
    },
    fade(time = ctx.currentTime) {
      volume.gain.setTargetAtTime(0, time, 0.019)
      previousLevel = 0
    },
  }
}

export function rideMixer(ctx: BaseAudioContext, bank: AudioBuffer, stage = effectStage(ctx)) {
  if (bank.duration < 33.48) throw new Error('Incomplete bicycle audio')
  const { filter, pan, volume, ground } = stage
  const sources: AudioBufferSourceNode[] = []
  function layer(name: keyof typeof clips, position: number, tone?: BiquadFilterNode, offset = 0) {
    const [start, length] = clips[name]
    const source = ctx.createBufferSource()
    source.buffer = bank
    source.loop = true
    source.loopStart = start
    source.loopEnd = start + length
    const gain = ctx.createGain()
    gain.gain.value = 0
    if (tone) source.connect(tone).connect(gain)
    else source.connect(gain)
    gain.connect(pan(position)).connect(name === 'wind' ? volume : ground)
    sources.push(source)
    source.start(0, start + offset)
    return (time: number, level: number, rate: number) => {
      gain.gain.setTargetAtTime(level, time, name === 'wind' ? 0.14 : 0.036)
      source.playbackRate.setTargetAtTime(rate, time, 0.045)
    }
  }

  const chain = layer('chain', 0.26, filter('lowpass', 6550))
  const slowHub = layer('slowHub', 0.15)
  const hub = layer('hub', 0.15)
  const fastHub = layer('fastHub', 0.15)
  const patch = filter('lowpass', 4400)
  const tire = layer('tire', -0.06, patch)
  const spray = layer('spray', 0.09)
  const gravel = layer('gravel', -0.16)
  const joints = layer('joint', -0.12)
  const brake = layer('tire', -0.23, filter('bandpass', 1940, 0.86), 3.28)
  const left = layer('wind', -0.84)
  const right = layer('wind', 0.84, undefined, 4.19)

  return {
    set(x: RideLevels, level: number, time = ctx.currentTime) {
      chain(time, x.chain, x.chainRate)
      const slow = clamp((29 - x.clicks) / 9)
      const fast = clamp((x.clicks - 53) / 17)
      slowHub(time, x.hub * Math.sqrt(slow), clamp(x.clicks / 14, 0.15, 2.2))
      hub(time, x.hub * Math.sqrt(1 - slow - fast), clamp(x.clicks / 44, 0.42, 1.7))
      fastHub(time, x.hub * Math.sqrt(fast), clamp(x.clicks / 88, 0.56, 2.4))
      tire(time, x.tire, x.tireRate)
      patch.frequency.setTargetAtTime(x.brightness, time, 0.08)
      spray(time, x.spray, x.tireRate * 0.92)
      gravel(time, x.gravel, x.tireRate)
      joints(time, x.joints, x.jointRate)
      brake(time, x.brake, 0.73 + 0.51 * x.tireRate)
      left(time, x.wind, x.windRate)
      right(time, x.wind, x.windRate * 1.019)
      stage.set(level, x.reflection, time)
    },
    fade: stage.fade,
    stop() {
      for (const source of sources) source.stop(ctx.currentTime + 0.09)
    },
  }
}

export function footstepMixer(ctx: BaseAudioContext, bank: AudioBuffer, stage = effectStage(ctx)) {
  if (bank.duration < 9.58) throw new Error('Incomplete footstep audio')
  const left = stage.pan(-0.18)
  const right = stage.pan(0.18)
  left.connect(stage.ground)
  right.connect(stage.ground)
  const active = new Set<AudioBufferSourceNode>()
  // Successive passes use different left/right pairings of the four takes.
  const takes = [0, 1, 3, 2, 1, 0, 2, 3, 1, 2, 0, 3]
  function play(
    group: number,
    take: number,
    ear: StereoPannerNode,
    strength: number,
    rate: number,
    time: number,
  ) {
    const source = ctx.createBufferSource()
    source.buffer = bank
    source.playbackRate.value = rate
    const gain = ctx.createGain()
    gain.gain.value = strength
    source.connect(gain).connect(ear)
    active.add(source)
    source.onended = () => {
      active.delete(source)
      source.disconnect()
      gain.disconnect()
    }
    source.start(time, (group * 4 + take) * 0.4 + 0.015, 0.37)
  }
  return {
    step(n: number, speed: number, ground: WalkingGround, time = ctx.currentTime) {
      const ear = n % 2 ? left : right
      const pace = clamp(speed / 2.15)
      const rate = 0.955 + 0.065 * pace + 0.023 * Math.sin(n * 2.47)
      const pressure = (0.57 + 0.22 * pace) * (1 + 0.055 * Math.cos(n * 1.59))
      const take = takes[(n - 1) % takes.length]
      play(ground.material, take, ear, pressure * (1 - ground.wet * 0.16), rate, time)
      if (ground.wet > 0)
        play(5, takes[(n + 2) % takes.length], ear, pressure * ground.wet * 0.77, rate * 1.025, time + 0.022)
    },
    set(level: number, cover: number, time = ctx.currentTime) {
      stage.set(level, cover * 0.56, time)
    },
    fade: stage.fade,
    stop(immediate = false) {
      for (const source of active) source.stop(ctx.currentTime + (immediate ? 0 : 0.08))
    },
  }
}

export class RideAudio {
  private context?: AudioContext
  private stage?: ReturnType<typeof effectStage>
  private mixer?: ReturnType<typeof rideMixer>
  private feet?: ReturnType<typeof footstepMixer>
  private lastStep = 0
  private tailUntil = 0
  private cover = 0
  private encoded: Partial<Record<'bike' | 'walk', ArrayBuffer>> = {}
  private idle = 0
  private release = 0
  private playing = false
  private last = -1
  private request?: AbortController
  private timeout = 0
  private playbackCheck = 0
  private previewStart?: number
  private disposed = false
  failed = false

  constructor(
    private trip: Trip,
    private changed: () => void,
  ) {}

  get muted() {
    return this.trip.options.rideMuted || this.trip.options.rideVolume === 0
  }

  get previewing() {
    return this.previewStart !== undefined
  }

  get pending() {
    return this.previewStart === -1
  }

  preview() {
    if (this.previewing) return this.silence()
    if (this.muted) return
    this.unlock()
    if (!this.context) return
    this.lastStep = 0
    this.previewStart = -1
    this.changed()
  }

  changeMode() {
    this.silence()
    this.mixer?.stop()
    this.mixer = undefined
    this.feet = undefined
    this.request?.abort()
    this.request = undefined
    clearTimeout(this.timeout)
    this.failed = false
    this.cover = 0
    if (this.trip.auto) this.unlock()
  }

  // Keep only the active mode's decoded PCM. Cache the small compressed
  // files for switching back without a second request.
  private async load(ctx: AudioContext, stage: ReturnType<typeof effectStage>) {
    const mode = this.trip.options.bike ? 'bike' : 'walk'
    const request = (this.request = new AbortController())
    this.timeout = window.setTimeout(() => this.unavailable(), 20000)
    try {
      let bytes = this.encoded[mode]
      if (!bytes) {
        const url =
          mode === 'bike'
            ? new URL('./ride-foley.mp3', import.meta.url)
            : new URL('./footsteps.mp3', import.meta.url)
        const response = await fetch(url, { signal: request.signal })
        if (!response.ok) throw new Error('Travel audio unavailable')
        bytes = await response.arrayBuffer()
        if (request.signal.aborted) return
        this.encoded[mode] = bytes
      }
      const bank = await ctx.decodeAudioData(bytes.slice(0))
      if (request.signal.aborted) return
      if (mode === 'bike') this.mixer = rideMixer(ctx, bank, stage)
      else this.feet = footstepMixer(ctx, bank, stage)
      clearTimeout(this.timeout)
      this.request = undefined
    } catch {
      if (!request.signal.aborted) this.unavailable()
    }
  }

  // Construct and resume in the input handler, before awaiting the file.
  // Some phones grant playback only at the end of a swipe.
  unlock() {
    if (this.disposed || this.muted || this.failed || document.hidden) return
    try {
      if (!this.context) {
        this.context = new AudioContext()
        this.stage = effectStage(this.context)
      }
      if (!this.mixer && !this.feet && !this.request && this.stage) void this.load(this.context, this.stage)
      this.wake()
    } catch {
      this.unavailable()
    }
  }

  private wake() {
    const ctx = this.context
    if (!ctx) return
    clearTimeout(this.idle)
    clearTimeout(this.release)
    this.idle = 0
    if (ctx.state !== 'running') {
      // A denied play request can remain pending on mobile until a tap
      // ends. Allow pointerup to unlock it, but never leave a stuck preview.
      void ctx.resume().catch(() => {})
      clearTimeout(this.playbackCheck)
      this.playbackCheck = window.setTimeout(() => {
        if (this.playing && ctx.state !== 'running' && !document.hidden) this.unavailable()
      }, 4000)
    }
  }

  private unavailable() {
    this.close()
    this.failed = true
    this.changed()
  }

  retry() {
    this.failed = false
    this.unlock()
    this.changed()
  }

  private close() {
    clearTimeout(this.idle)
    clearTimeout(this.release)
    clearTimeout(this.timeout)
    clearTimeout(this.playbackCheck)
    this.idle = 0
    this.playing = false
    this.last = -1
    this.previewStart = undefined
    this.request?.abort()
    this.request = undefined
    this.mixer = undefined
    this.feet = undefined
    this.stage = undefined
    this.encoded = {}
    if (this.context) void this.context.close().catch(() => {})
    this.context = undefined
  }

  dispose() {
    this.disposed = true
    this.close()
  }

  silence(immediate = false) {
    clearTimeout(this.playbackCheck)
    this.lastStep = footfalls(this.trip.walkDistance)
    this.tailUntil = 0
    if (this.previewing) {
      this.previewStart = undefined
      this.changed()
    }
    const ctx = this.context
    if (!ctx || (this.idle && !immediate)) return
    this.playing = false
    this.last = -1
    this.stage?.fade()
    this.feet?.stop(immediate)
    clearTimeout(this.idle)
    const suspend = () => {
      this.idle = 0
      if (ctx.state !== 'closed') void ctx.suspend().catch(() => {})
      // A short stop costs no second decode. Drop all loops and their shared
      // PCM buffer when parked or muted for a longer time. A live
      // ride paused by a menu or a hidden tab needs its unlocked context.
      clearTimeout(this.release)
      this.release = window.setTimeout(() => {
        if (!this.playing && (this.muted || (!this.trip.auto && this.trip.speed === 0))) this.close()
      }, 45000)
    }
    if (immediate) suspend()
    else if (ctx.state === 'running') this.idle = window.setTimeout(suspend, 180)
  }

  update(active: boolean, wet: boolean, view: number, radio: boolean) {
    const ctx = this.context,
      t = this.trip
    let count = footfalls(t.walkDistance)
    if (!ctx) {
      this.lastStep = count
      return
    }
    // A final manual step can land on the very frame the walker stops.
    const landing = this.feet && this.playing && (count > this.lastStep || ctx.currentTime < this.tailUntil)
    const moving = active && !t.done && (t.speed > 0 || landing)
    if ((!moving && !this.previewing) || this.muted || document.hidden) {
      this.lastStep = count
      if (this.playing || (!this.idle && ctx.state === 'running')) this.silence()
      return
    }
    if (!this.playing) {
      this.wake()
      this.playing = true
    }
    if ((!this.mixer && !this.feet) || ctx.state !== 'running') return
    const strike = this.feet && !this.previewing && count !== this.lastStep
    if (!strike && ctx.currentTime - this.last < 1 / 30) return
    this.last = ctx.currentTime
    let motion: Motion = t,
      speed = t.pace
    if (this.previewStart !== undefined) {
      if (this.pending) {
        this.previewStart = this.last
        this.changed()
      }
      const elapsed = this.last - this.previewStart
      if (elapsed >= 6) return this.silence()
      if (this.feet) {
        speed = stepLength * 2
        count = footfalls(elapsed * speed)
      } else motion = listenMotion(elapsed)
    }
    const distance = view === 2 ? 0.52 : view === 1 ? 0.84 : 1
    const volume = t.options.rideVolume * distance * (radio ? 0.52 : 1)
    if (this.feet) {
      if (count > this.lastStep) {
        const ground = walkingGround(t, wet)
        this.cover = ground.cover
        this.feet.step(count, speed, ground)
        this.tailUntil = this.last + 0.38
      }
      this.lastStep = count
      this.feet.set(volume, this.cover)
    } else this.mixer?.set(rideLevels(motion, roadSound(t, wet)), volume)
  }
}
