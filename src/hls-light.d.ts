// The light build has the same player API but omits subtitles, alternate
// audio tracks and EME. hls.js only publishes types for its main export.
declare module 'hls.js/light' {
  export { default } from 'hls.js'
}
