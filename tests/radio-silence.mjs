// Every media request is intercepted, including those made by the sandboxed
// MBC callback. This is one AAC-LC silence frame from ffmpeg anullsrc (48kHz,
// stereo), repeated for a local HLS fixture. No broadcaster content is used.
export const silent = Buffer.from('fff14c8001bffc211004608c1c'.repeat(141), 'hex')
export const playlist = [
  '#EXTM3U',
  '#EXT-X-VERSION:3',
  '#EXT-X-MEDIA-SEQUENCE:99',
  '#EXT-X-TARGETDURATION:4',
  ...Array.from({ length: 40 }, (_, i) => '#EXTINF:3.008,\n' + i + '.aac'),
  '#EXT-X-ENDLIST',
  '',
].join('\n')
