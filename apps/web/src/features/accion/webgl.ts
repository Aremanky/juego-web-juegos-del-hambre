// Comprobación de WebGL sin cargar three (la usan la partida y el editor de apariencia).

/**
 * ¿Hay WebGL y va por la gráfica? Sin él la partida sigue en la caja gris 2D. Si lo pinta el procesador
 * (SwiftShader, llvmpipe: gráfica vetada o sin controladores), el 3D iría a tirones: «auto» se queda en 2D.
 */
let webglVisto: 'no' | 'lento' | 'si' | null = null;
export function webgl(): 'no' | 'lento' | 'si' {
  if (webglVisto) return webglVisto;
  webglVisto = probarWebgl();
  return webglVisto;
}
function probarWebgl(): 'no' | 'lento' | 'si' {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return 'no';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const nombre = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(nombre) ? 'lento' : 'si';
  } catch {
    return 'no';
  }
}
