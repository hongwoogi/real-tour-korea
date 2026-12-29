declare module 'n8ao' {
  import { Pass } from 'postprocessing'
  import { Camera, Scene, ShaderMaterial, WebGLRenderTarget } from 'three'
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width: number, height: number)
    configureDenoisePass(depth?: number, ortho?: boolean): void
    standardDenoiseMaterial: ShaderMaterial
    depthDownsampleTarget?: WebGLRenderTarget
    outputTargetInternal: WebGLRenderTarget
    copyQuad: { render: () => void }
    depthMipAtlas?: { dispose(): void }
    autoDetectTransparency: boolean
    configuration: { [name: string]: unknown }
    setQualityMode(mode: string): void
  }
}
