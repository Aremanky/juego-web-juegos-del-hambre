import type { Gender } from './districts.js';
import type { EpisodeCardDTO } from '../schemas/episode.js';
import type { Rng } from '../util/rng.js';

/**
 * Lo que pasa antes de cada episodio (fase 2, bloque 3): la Cosecha, con «¡Me presento voluntario!», y la Entrevista
 * obligatoria, en la que se vota la respuesta más graciosa. El favor que se gana aquí (y con la nota de los jueces) se
 * guarda para el palco (bloque 5).
 */

export const PRESENTADOR = 'Flavio Brillantina';

/** Tiempos (ms) de la ceremonia; el servidor los multiplica por `CEREMONIA_ESCALA` (las pruebas los acortan). */
export const TIEMPOS_CEREMONIA = {
  /** Cada distrito que se nombra en la Cosecha. */
  revelar: 900,
  /** Después de nombrarlos a todos, tiempo para presentarse voluntario. */
  voluntarios: 8000,
  responder: 30_000,
  votar: 20_000,
  resultado: 7000,
} as const;
export type TiemposCeremonia = { -readonly [K in keyof typeof TIEMPOS_CEREMONIA]: number };

export const RESPUESTA_MAX = 80;

/** Favor: la nota de los jueces da de 1 a 4; presentarse voluntario, 2; cada voto, 1, y la más votada, 2 más. */
export const FAVOR = { voluntario: 2, voto: 1, ganadora: 2, responder: 1 } as const;
export const favorDeNota = (nota: number | null): number => (nota == null ? 0 : Math.ceil(nota / 3));

/** Probabilidad de que un bot se presente voluntario en una Cosecha (si hay alguien de su género con quien cambiarse). */
export const BOT_VOLUNTARIO = 0.06;

/** Nota de un bot (de 3 a 9): no pasan por la galería. */
export const notaDeBot = (rng: Rng): number => 3 + Math.floor(rng.next() * 7);

export type FaseCeremonia = 'cosecha' | 'responder' | 'votar' | 'resultado';

export interface TributoCeremoniaDTO {
  id: string;
  nombre: string;
  genero: Gender;
  bot: boolean;
  ficha: EpisodeCardDTO;
  /** Nota de los jueces (null si no ha pasado por la galería). */
  nota: number | null;
  /** Quién se presentó voluntario por él (su nombre), si alguien lo hizo. */
  voluntarioPor: string | null;
  /** Este tributo eres tú. */
  tuyo: boolean;
}

export interface RespuestaDTO {
  id: number;
  texto: string;
  /** La has escrito tú (no puedes votarla). */
  tuya: boolean;
  /** Solo en el resultado. */
  autor?: string;
  votos?: number;
  ganadora?: boolean;
}

export interface CeremoniaState {
  episodio: number;
  fase: FaseCeremonia;
  /** Cuándo termina la fase (hora del servidor, ms). */
  hasta: number;
  /** Hora del servidor al enviarlo (para corregir el reloj del cliente). */
  ahora: number;
  presentador: string;
  /** Por orden de distrito; en la Cosecha solo están los ya nombrados. */
  tributos: TributoCeremoniaDTO[];
  /** Distritos con tributos (para saber cuántos faltan por nombrar). */
  totalTributos: number;
  /** Puedes presentarte voluntario (una vez por Cosecha). */
  puedesPresentarte: boolean;
  entrevista: {
    pregunta: string;
    /** En «responder» solo está la tuya; después, todas (sin autor hasta el resultado). */
    respuestas: RespuestaDTO[];
    respondida: boolean;
    miVoto: number | null;
    /** Humanos que faltan por responder o votar. */
    faltan: number;
    /** Con un solo humano no se vota. */
    seVota: boolean;
  } | null;
  /** En el resultado: el favor de cada tributo para este episodio. */
  favor: { id: string; nombre: string; favor: number }[];
}

export interface Pregunta {
  texto: string;
  /** Lo que contestan los bots. */
  bots: string[];
}

/** Respuestas que valen para cualquier pregunta (si a los bots se les acaban las suyas). */
export const RESPUESTAS_COMODIN = [
  'Depende de cuántas gallinas haya.',
  'Prefiero no contestar sin mi abogado.',
  'Lo mismo que mi madre, pero con más purpurina.',
  'Con una sartén y mucha fe.',
  'Eso es información del Capitolio.',
  'Pregúntale a mi archienemigo.',
];

export const PREGUNTAS: Pregunta[] = [
  { texto: '¿Qué llevarías a la arena si solo pudieras llevar una cosa?', bots: ['Un sofá. Si voy a morir, cómodo.', 'Mi abuela. Da más miedo que todos vosotros.', 'Un espejo, para ver al ganador.'] },
  { texto: '¿Qué le dirías a tu distrito si ganas?', bots: ['Que me debéis una barbacoa.', 'Que nunca dudé. Mentira: dudé todo el rato.', 'Nada: me mudo al Capitolio.'] },
  { texto: '¿Cuál es tu estrategia secreta?', bots: ['Llorar hasta que se apiaden.', 'Esconderme en un arbusto que parezca más arbusto que los demás.', 'Hacerme amigo de todos y luego, sorpresa.'] },
  { texto: 'Describe tu estilo de combate en tres palabras.', bots: ['Corro, grito, sartén.', 'Mucho, poco, adiós.', 'Elegancia sin control.'] },
  { texto: '¿Qué harías con una gallina en la arena?', bots: ['Nombrarla mi aliada oficial.', 'Lanzarla. Siempre lanzarla.', 'Pedirle consejo. Sabe cosas.'] },
  { texto: '¿Qué te da más miedo de la arena?', bots: ['Que me toque al lado de alguien con lanza.', 'El agua. Y la gente. Y los árboles.', 'Que me hagan esta pregunta otra vez.'] },
  { texto: 'Si fueras un muto, ¿qué muto serías?', bots: ['Un caniche con opiniones.', 'Una ardilla que muerde tobillos.', 'Un mosquito del tamaño de un coche.'] },
  { texto: '¿Cuál es tu peor hábito?', bots: ['Abrir cofres que respiran.', 'Saludar antes de atacar.', 'Comerme las bayas dudosas.'] },
  { texto: '¿Qué pondrías en tu lápida?', bots: ['«Volveré. Probablemente no.»', '«Aquí yace alguien que confió en una bomba.»', '«Fue culpa del lago.»'] },
  { texto: '¿A quién de esta sala te llevarías de aliado y por qué?', bots: ['Al más lento. Para huir mejor.', 'A nadie. Las alianzas acaban en lágrimas.', 'A quien tenga más bocadillos.'] },
  { texto: '¿Cómo celebrarías tu victoria?', bots: ['Bailando encima del Obelisco.', 'Durmiendo tres días seguidos.', 'Pidiendo una revancha, por supuesto.'] },
  { texto: '¿Qué opina tu madre de que estés aquí?', bots: ['Que me abrigue.', 'Que no traiga a nadie a cenar.', 'Ha apostado contra mí.'] },
  { texto: '¿Qué nombre le pondrías a tu sartén?', bots: ['Doña Plancha.', 'La Justiciera.', 'Kevin.'] },
  { texto: 'Si el Capitolio te concede un deseo, ¿qué pides?', bots: ['Que el muro de fuego sea de chocolate.', 'Un puente más ancho, por favor.', 'Que el lago tenga socorrista.'] },
  { texto: '¿Qué harías si te encontraras al favorito en el baño de sangre?', bots: ['Felicitarle por su peinado y huir.', 'Lanzarle una gallina de distracción.', 'Hacerme el muerto. Se me da bien.'] },
  { texto: '¿Cuál es tu talento oculto?', bots: ['Rodar por las escaleras con estilo.', 'Perder flechas sin dispararlas.', 'Dormirme de pie en las plataformas.'] },
  { texto: '¿Qué le susurrarías al oído a tu rival antes del gong?', bots: ['«Llevas una flecha en la espalda.»', '«Te quiero. Mentira.»', '«¿Has visto mi sartén?»'] },
  { texto: 'Describe tu entrenamiento en una frase.', bots: ['Tirar piedras a un melón durante semanas.', 'He visto muchos documentales de pumas.', 'Ninguno. Confío en la suerte.'] },
  { texto: '¿Qué traje llevarías en el desfile?', bots: ['Uno de lechuga. Por el distrito.', 'Uno que se enciende. Literalmente.', 'Pijama. Quiero estar cómodo.'] },
  { texto: '¿Qué harías si cae un paracaídas a tu lado?', bots: ['Abrirlo con los dientes.', 'Sospechar. Seguro que son avispas.', 'Esperar a que se abra solo.'] },
  { texto: 'Confiesa algo que nadie sepa de ti.', bots: ['Le tengo miedo a las gallinas.', 'Nunca he ganado al parchís.', 'No sé nadar. Ni andar bien.'] },
  { texto: '¿Qué harías en tu última noche antes de la arena?', bots: ['Comerme todo el bufé.', 'Escribir mi testamento: «Mi sartén, para nadie».', 'Practicar caras de valiente.'] },
  { texto: '¿Por qué deberían patrocinarte?', bots: ['Porque soy un desastre entretenido.', 'Porque devuelvo los regalos con intereses.', 'Porque tengo la cara más simpática.'] },
  { texto: '¿Qué es lo más raro que te has comido?', bots: ['Una baya que me guiñó un ojo.', 'El bocadillo de otro tributo.', 'Una flecha. No preguntes.'] },
  { texto: 'Si pudieras cambiar una regla de los Juegos, ¿cuál sería?', bots: ['Que valga rendirse con una reverencia.', 'Siestas obligatorias a mediodía.', 'Que gane el que mejor baile.'] },
  { texto: '¿Cómo saldrías de un lago con corriente?', bots: ['Gritando mucho.', 'No saldría. Viviría allí.', 'Agarrando al que pase por al lado.'] },
  { texto: 'Dedícale unas palabras al público del Capitolio.', bots: ['Os veo. Bueno, veo las luces.', 'Votad bien, que os conozco.', 'Mandad pan, por favor.'] },
  { texto: '¿Qué harías si te pillan escondido en un arbusto?', bots: ['Decir que soy un arbusto muy hablador.', 'Ofrecer una alianza vegetal.', 'Seguir quieto. Quizá no me ven.'] },
  { texto: '¿Cuál sería tu frase de victoria?', bots: ['«Os dije que la sartén era buena idea.»', '«Ha sido de chiripa, pero cuenta.»', '«¿Ya está? ¿Otra?»'] },
  { texto: '¿A qué distrito no irías nunca de vacaciones y por qué?', bots: ['Al 12: todo está lleno de carbón.', 'Al 4: demasiado pescado.', 'Al mío: ya me conocen.'] },
];

/** Pregunta del episodio: al azar entre las que no han salido en la sala (si salieron todas, vuelve a empezar). */
export function elegirPregunta(rng: Rng, usadas: Set<number>): number {
  if (usadas.size >= PREGUNTAS.length) usadas.clear();
  const libres = PREGUNTAS.map((_, i) => i).filter((i) => !usadas.has(i));
  const i = libres[Math.floor(rng.next() * libres.length)];
  usadas.add(i);
  return i;
}

/** Cuántas respuestas de bots se enseñan: las justas para que haya donde elegir (como mucho 3; 6 respuestas en total). */
export const respuestasDeBots = (humanos: number, bots: number): number => Math.min(bots, Math.max(0, Math.min(3, 6 - humanos)));
