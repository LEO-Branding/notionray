// three-render-objects statically imports WebGPURenderer from the three/webgpu entry, which drags
// the WebGPU backend and node-material system into the lazy 3D chunk. Its only use is
// behind `useWebGPU`, and react-force-graph-3d / 3d-force-graph never forward that option,
// so it is unreachable from this app. The wording avoids a quoted import path on purpose:
// the chunk-isolation gate scans source text for quoted `three` import specifiers.
// vite.config.ts aliases that entry to this file.
export class WebGPURenderer {
  constructor() {
    throw new Error('WebGPURenderer is stubbed out of this build; 3D uses WebGLRenderer')
  }
}
