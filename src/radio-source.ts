import type { Source } from './radio-stations'

function checkedUrl(value: unknown, domain: string) {
  if (typeof value !== 'string') throw new Error('Missing live channel')
  const url = new URL(value.trim())
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !(url.hostname === domain || url.hostname.endsWith('.' + domain)) ||
    !url.pathname.endsWith('.m3u8')
  )
    throw new Error('Unexpected live channel')
  return url.href
}

// MBC mini publishes its web player metadata through a JSONP callback. Run
// that callback in an opaque sandbox, never as script in the game's origin.
// The frame cannot access game state and is removed on every exit path.
function mini(code: string, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['sfm', 'mfm', 'chm'].includes(code)) return reject(new Error('Unknown MBC service'))
    const frame = document.createElement('iframe')
    frame.hidden = true
    frame.title = 'MBC 채널 연결'
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.referrerPolicy = 'no-referrer'
    const address = 'https://sminiplay.imbc.com/aacplay.ashx'
    frame.srcdoc =
      '<!doctype html><meta name="referrer" content="no-referrer">' +
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' " +
      address +
      '">' +
      '<script>function __aacplay(result){parent.postMessage(result.AACLiveURL,"*")}</script>' +
      '<script onerror="parent.postMessage(null,\'*\')" src="' +
      address +
      '?channel=' +
      code +
      '&amp;protocol=M3U8&amp;agent=webapp&amp;callback=__aacplay"></script>'
    const remove = () => {
      window.removeEventListener('message', receive)
      signal.removeEventListener('abort', cancel)
      frame.remove()
    }
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.origin !== 'null') return
      remove()
      try {
        resolve(checkedUrl(event.data, 'imbc.com'))
      } catch (error) {
        reject(error)
      }
    }
    const cancel = () => {
      remove()
      reject(signal.reason)
    }
    window.addEventListener('message', receive)
    signal.addEventListener('abort', cancel, { once: true })
    document.body.append(frame)
  })
}

// Only resolve a short-lived address when the listener explicitly tunes in.
// Keep it in memory for the current player only. Never store URLs in saves.
export async function liveUrl(source: Source, signal: AbortSignal) {
  signal.throwIfAborted()
  if (source.type === 'hls') return source.url
  const { code, type } = source
  if (type === 'mbc') return mini(code, signal)
  const address =
    type === 'kbs'
      ? 'https://cfpwwwapi.kbs.co.kr/api/v1/landing/live/channel_code/' + code
      : 'https://apis.sbs.co.kr/play-api/1.0/livestream/' + code + 'pc/' + code + 'fm?protocol=hls&ssl=Y'
  const response = await fetch(address, {
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal,
  })
  if (!response.ok) throw new Error('Unavailable live channel')
  return type === 'kbs'
    ? checkedUrl((await response.json()).channel_item?.[0]?.service_url, 'kbs.co.kr')
    : checkedUrl(await response.text(), 'sbs.co.kr')
}
