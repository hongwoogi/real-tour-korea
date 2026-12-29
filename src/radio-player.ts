import type Hls from 'hls.js'
import { liveUrl } from './radio-source'
import { type Broadcast, sourceId } from './radio-stations'

export type PlayerState = 'idle' | 'tuning' | 'playing' | 'waiting' | 'blocked' | 'error'
export class RadioPlayer {
  state: PlayerState = 'idle'
  current?: Broadcast
  private audio?: HTMLAudioElement
  private session?: AbortController
  private hls?: Hls
  private watchdog = 0
  private resume?: () => void
  private level = 0.55
  private silent = false
  canSetVolume = true

  constructor(private onChange: () => void) {}

  get active() {
    return this.state === 'playing' || this.state === 'tuning' || this.state === 'waiting'
  }

  volume(level: number, muted: boolean) {
    this.level = level
    this.silent = muted
    if (!this.audio) return
    this.audio.muted = muted || level === 0
    this.audio.volume = level
    // iOS may delegate the gain control to the physical device.
    this.canSetVolume = Math.abs(this.audio.volume - level) < 0.01
  }

  private change(state: PlayerState) {
    this.state = state
    this.onChange()
  }

  private clear() {
    clearTimeout(this.watchdog)
    this.resume = undefined
    this.session?.abort()
    this.session = undefined
    this.hls?.destroy()
    this.hls = undefined
    if (this.audio) {
      this.audio.pause()
      this.audio.removeAttribute('src')
      this.audio.load()
    }
  }

  stop(state: 'idle' | 'error' | 'blocked' = 'idle') {
    this.clear()
    this.current = undefined
    this.change(state)
  }

  start(station: Broadcast) {
    if (this.active && this.current && sourceId(station) === sourceId(this.current)) return
    if (this.resume && this.current && sourceId(station) === sourceId(this.current)) {
      this.resume()
      return
    }
    // Preserve one media element across retunes (including iOS playback consent).
    this.audio ??= new Audio()
    this.volume(this.level, this.silent)
    void this.connect(station)
  }

  private async connect(station: Broadcast, refreshed = false) {
    this.clear()
    const audio = this.audio!
    const { signal } = (this.session = new AbortController())
    this.current = station
    this.change('tuning')
    let heard = false
    const fail = () => {
      if (signal.aborted) return
      // Resolve one new address for an expired live session. Never loop on
      // denied channels or keep audio requests alive after stopping.
      if (heard && !refreshed) void this.connect(station, true)
      else if (station.backup) void this.connect(station.backup)
      else this.stop('error')
    }
    const watch = () => {
      clearTimeout(this.watchdog)
      this.watchdog = window.setTimeout(fail, 16000)
    }
    const play = () => {
      if (signal.aborted) return
      this.resume = undefined
      this.change('tuning')
      watch()
      void audio.play().catch((error: DOMException) => {
        if (signal.aborted) return
        if (error.name !== 'NotAllowedError') return fail()
        // Keep the already-resolved player briefly so a second gesture can
        // call play() synchronously. A blocked player never runs indefinitely.
        clearTimeout(this.watchdog)
        this.resume = play
        this.watchdog = window.setTimeout(() => this.stop('blocked'), 20000)
        this.change('blocked')
      })
    }
    watch()
    const source = station.source
    // Opening the radio panel alone must not import HLS or contact a station.
    const native = !!audio.canPlayType('application/vnd.apple.mpegurl')
    const useNative =
      native && (typeof MediaSource === 'undefined' || navigator.vendor === 'Apple Computer, Inc.')
    try {
      const address = source.type === 'hls' ? source.url : await liveUrl(source, signal)
      if (signal.aborted) return
      const Hls = useNative ? null : (await import('hls.js/light')).default
      if (signal.aborted) return
      audio.addEventListener(
        'playing',
        () => {
          if (audio.paused || audio.readyState < 2) return
          heard = true
          clearTimeout(this.watchdog)
          this.change('playing')
        },
        { signal },
      )
      audio.addEventListener(
        'waiting',
        () => {
          if (this.state === 'playing') {
            this.change('waiting')
            watch()
          }
        },
        { signal },
      )
      audio.addEventListener(
        'pause',
        () => {
          if (heard && audio.paused && !audio.error && !audio.ended) this.stop()
        },
        { signal },
      )
      audio.addEventListener('ended', fail, { signal })
      audio.addEventListener(
        'error',
        () => {
          if (audio.error) fail()
        },
        { signal },
      )
      if (Hls?.isSupported()) {
        const hls = (this.hls = new Hls({
          enableWorker: false,
          lowLatencyMode: false,
          maxBufferLength: 12,
          maxMaxBufferLength: 24,
          maxBufferSize: 512 * 1024,
          backBufferLength: 3,
          xhrSetup: (_xhr, url) => {
            if (!url.startsWith('https://')) throw new Error('Insecure radio segment')
          },
        }))
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) fail()
        })
        hls.loadSource(address)
        hls.attachMedia(audio)
      } else if (native) {
        audio.src = address
      } else {
        this.stop('error')
        return
      }
      play()
    } catch {
      fail()
    }
  }
}
