declare module 'zzfx' {
  export const ZZFX: {
    volume: number;
    sampleRate: number;
    audioContext: AudioContext;
    buildSamples(...parametros: number[]): number[];
    playSamples(canales: number[][], volumen?: number, velocidad?: number, pan?: number, bucle?: boolean): AudioBufferSourceNode;
  };
  export function zzfx(...parametros: number[]): AudioBufferSourceNode;
}
