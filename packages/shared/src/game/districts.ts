/** Distritos: 12 distritos × 2 plazas (masculina y femenina). Son identidad (nombre, industria y color), sin reglas de juego. */
export const DISTRICT_COUNT = 12;
export const GENDERS = ['M', 'F'] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_LABEL: Record<Gender, string> = { M: 'Masculino', F: 'Femenino' };

export interface DistrictDef {
  id: number;
  roman: string;
  name: string;
  industry: string;
  color: string;
}

/** Cada color es el material de su industria: óxido, verdín, latón, mar, sodio, raíl, pino, rubia, trigo, glaciar, tinta y carbón. */
export const DISTRICTS: DistrictDef[] = [
  { id: 1, roman: 'I', name: 'Forjas', industry: 'Metalurgia', color: '#c96546' },
  { id: 2, roman: 'II', name: 'Laboratorios', industry: 'Química y medicina', color: '#5aa898' },
  { id: 3, roman: 'III', name: 'Talleres', industry: 'Ingeniería', color: '#c9a04e' },
  { id: 4, roman: 'IV', name: 'Puertos', industry: 'Pesca y navegación', color: '#5b8cb3' },
  { id: 5, roman: 'V', name: 'Centrales', industry: 'Energía', color: '#cfba5a' },
  { id: 6, roman: 'VI', name: 'Raíles', industry: 'Transporte', color: '#a88474' },
  { id: 7, roman: 'VII', name: 'Aserraderos', industry: 'Madera', color: '#6c9b58' },
  { id: 8, roman: 'VIII', name: 'Telares', industry: 'Textil', color: '#b57499' },
  { id: 9, roman: 'IX', name: 'Graneros', industry: 'Cereal', color: '#d8b56e' },
  { id: 10, roman: 'X', name: 'Cumbres', industry: 'Pastoreo de montaña', color: '#9fb7c9' },
  { id: 11, roman: 'XI', name: 'Archivos', industry: 'Comunicación', color: '#8583c2' },
  { id: 12, roman: 'XII', name: 'Minas', industry: 'Carbón', color: '#9399a3' },
];

export function districtById(id: number | null | undefined): DistrictDef | undefined {
  if (id == null) return undefined;
  return DISTRICTS[id - 1];
}

export const MAX_PER_GENDER = DISTRICT_COUNT;
