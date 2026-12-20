// Plain DOM canvas on purpose: the toolbar in the graph chunk calls this to decide whether
// the 3D toggle is offered, so it must not pull three or the 3D chunk in.
// Only support is remembered: a null context can be transient (the browser's live-context
// cap is exhausted), and caching it would hide 3D for the whole session.
let coHoTro = false

export function hoTroWebGL(): boolean {
  if (coHoTro) return true
  try {
    const c = document.createElement('canvas')
    // three's WebGLRenderer creates WebGL2 contexts only.
    const gl = c.getContext('webgl2')
    coHoTro = !!gl
    // The probe context would otherwise count against the browser cap until GC.
    try {
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch {
      // Releasing is best effort; support was already decided.
    }
  } catch (e) {
    console.warn('[hoTroWebGL] Could not create a WebGL2 context to probe.', e)
  }
  return coHoTro
}
