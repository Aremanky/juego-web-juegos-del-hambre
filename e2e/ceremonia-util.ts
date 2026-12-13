import type { Socket } from 'socket.io-client';
import type { CeremoniaState } from '../packages/shared/src/game/ceremonia';

/**
 * Pasa la Cosecha y la Entrevista desde los sockets de prueba: cada uno responde y vota la primera respuesta ajena.
 * Hay que llamarla antes de que empiece la ceremonia (justo al prepararse) y termina cuando empieza el episodio.
 */
export function pasarCeremonia(...ss: Socket[]): Promise<void> {
  return Promise.all(
    ss.map(
      (s) =>
        new Promise<void>((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('la ceremonia no termina')), 90_000);
          let empezada = false;
          let respondida = false;
          let votada = false;
          const ver = (c: CeremoniaState | null) => {
            if (!c) {
              if (!empezada) return;
              clearTimeout(t);
              s.off('ceremonia:estado', ver);
              resolve();
              return;
            }
            empezada = true;
            if (c.fase === 'responder' && !respondida && c.tributos.some((x) => x.tuyo)) {
              respondida = true;
              void s.timeout(8000).emitWithAck('ceremonia:answer', { text: 'Con una sartén y mucha fe' }).catch(() => undefined);
            }
            const ajena = c.entrevista?.respuestas.find((r) => !r.tuya);
            if (c.fase === 'votar' && !votada && ajena) {
              votada = true;
              void s.timeout(8000).emitWithAck('ceremonia:vote', { answerId: ajena.id }).catch(() => undefined);
            }
          };
          s.on('ceremonia:estado', ver);
        }),
    ),
  ).then(() => undefined);
}
