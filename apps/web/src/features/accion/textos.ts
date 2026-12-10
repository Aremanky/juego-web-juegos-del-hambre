import type { Arma, Causa, Consumible, JugadorMeta } from '@ceniza/accion';

export const NOMBRE_ARMA: Record<Arma, string> = { punos: 'Puños', sarten: 'Sartén', arco: 'Arco', lanza: 'Lanza' };
export const NOMBRE_CONSUMIBLE: Record<Consumible, string> = { pan: 'Pan', botiquin: 'Botiquín' };

/** Rótulo grande sobre el sitio de la baja. */
export const TEXTO_CAUSA: Record<Causa, string> = {
  golpe: '¡K.O.!',
  flecha: '¡FLECHAZO!',
  lanza: '¡ENSARTADO!',
  bomba: '¡BUM!',
  abismo: '¡AL ABISMO!',
  cascada: '¡CASCADA!',
  muro: '¡ACHICHARRADO!',
  mina: '¡MINA!',
  lanzado: '¡POR LOS AIRES!',
  abandono: 'ABANDONA',
};

/** Cómo cayó, para la tabla de resultados. */
export const CAUSA_LARGA: Record<Causa, string> = {
  golpe: 'a golpes',
  flecha: 'de un flechazo',
  lanza: 'ensartado',
  bomba: 'por una bomba',
  abismo: 'al abismo',
  cascada: 'por la cascada',
  muro: 'contra el muro',
  mina: 'por la mina de su plataforma',
  lanzado: 'lanzado por los aires',
  abandono: 'abandonó',
};

export function nombreObjeto(tipo: string | undefined, n: number | undefined): string {
  switch (tipo) {
    case 'flechas':
      return `${n ?? 1} flechas`;
    case 'bomba':
      return (n ?? 1) > 1 ? `${n} bombas` : 'Bomba';
    case 'pan':
      return 'Pan';
    case 'botiquin':
      return 'Botiquín';
    case 'sarten':
      return 'Sartén';
    case 'arco':
      return 'Arco';
    case 'lanza':
      return 'Lanza';
    default:
      return 'Objeto';
  }
}

/** Línea del marcador de bajas. */
export function fraseMuerte(js: JugadorMeta[], k: number, v: number, causa: Causa): string {
  const victima = js[v]?.nombre ?? '?';
  const asesino = k >= 0 && k !== v ? (js[k]?.nombre ?? null) : null;
  if (asesino) {
    switch (causa) {
      case 'flecha':
        return `${asesino} acierta a ${victima} con una flecha`;
      case 'lanza':
        return `${asesino} ensarta a ${victima}`;
      case 'bomba':
        return `${asesino} vuela a ${victima} con una bomba`;
      case 'abismo':
        return `${asesino} tira a ${victima} al abismo`;
      case 'cascada':
        return `${asesino} manda a ${victima} cascada abajo`;
      case 'muro':
        return `${asesino} empuja a ${victima} contra el muro`;
      case 'lanzado':
        return `${asesino} lanza a ${victima} por los aires`;
      default:
        return `${asesino} tumba a ${victima}`;
    }
  }
  switch (causa) {
    case 'bomba':
      return k === v ? `${victima} se come su propia bomba` : `${victima} salta por los aires`;
    case 'abismo':
      return `${victima} cae al abismo`;
    case 'cascada':
      return `${victima} se va por la cascada`;
    case 'muro':
      return `${victima} se achicharra en el muro`;
    case 'mina':
      return `${victima} se baja antes del gong`;
    case 'abandono':
      return `${victima} abandona`;
    default:
      return `${victima} cae`;
  }
}
