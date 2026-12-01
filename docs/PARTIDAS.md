# Partidas completas simuladas (bots)

Generado con `npm run simular`: 16 partidas por modo, 16 bots, mapa de 96 casillas, ritmo estándar, zona normal y eventos de intensidad media.
Los bots van con los ocho arquetipos (dos de cada), en dificultad normal, con el carácter y el estilo rotando de una
partida a otra para que no se confundan con el arquetipo. Mide
partidas enteras (zona, eventos, alianzas, mecenas), no encuentros sueltos (eso es `docs/BALANCE.md`). Solo hay
bots: los humanos dudan más y pelean menos, así que con gente las partidas tienden a durar más.

## Ritmo y tratos por modo de visibilidad

| Modo | Duración (min) | Primer combate | Primera caída | Combates por bot | Calma más larga | Eventos (uno cada) | Alianzas | Pactos | Trueques | Traiciones | Solo puede quedar uno | Terminadas |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| visible | 25,4 (15,7–31,9) | 0,0 | 0,8 | 1,9 | 2,9 | 6,9 (3,7 min) | 4,1 | 7,1 | 0,1 | 0,3 | 5/16 | 16/16 |
| parcial | 24,2 (18,8–30,4) | 0,0 | 0,8 | 1,9 | 3,1 | 6,3 (3,9 min) | 4,6 | 7,0 | 0,1 | 0,5 | 5/16 | 16/16 |
| niebla | 29,7 (21,0–42,7) | 0,0 | 0,8 | 2,0 | 3,1 | 8,4 (3,6 min) | 4,3 | 6,3 | 0,3 | 0,6 | 7/16 | 16/16 |

## Quién gana (todas las partidas)

| Arquetipo | Victorias | Plazas | Tasa por plaza (esperada 6 %) | Puesto medio | Minutos vivo |
|---|---|---|---|---|---|
| Cazador | 12 | 96 | 13 % | 7,7 | 12,0 |
| Titán | 13 | 96 | 14 % | 6,7 | 14,5 |
| Sombra | 5 | 96 | 5 % | 7,5 | 12,9 |
| Ingeniero | 5 | 96 | 5 % | 9,1 | 10,0 |
| Equilibrado | 3 | 96 | 3 % | 9,2 | 9,4 |
| Diplomático | 0 | 96 | 0 % | 11,6 | 6,4 |
| Explorador | 10 | 96 | 10 % | 7,2 | 14,5 |
| Superviviente | 0 | 96 | 0 % | 9,0 | 10,2 |

## Bola de nieve del favor

Quien va primero en favor a los 10 minutos gana 17 % de las partidas (48 con alguien con favor). Si no hubiera ventaja, sería un 7 % aproximado (los que siguen vivos a los 10 min).

## Combates

- Combates que acaban en tablas (40 rondas sin caída ni huida): 1 de 1470.
- Uno contra varios: 222 combates; el que está solo cae en 43 %, huye en 38 % y gana su duelo en 19 %.

## Límites

- Solo bots, con su IA del servidor: no mide si un humano se aburre ni si entiende lo que pasa (eso lo dicen
  las métricas de cada partida y la encuesta del final, en la administración).
- «Calma más larga» cuenta combates, caídas y eventos; no cuenta tratos ni hallazgos.
- Los combates de uno contra varios se cuentan por duelo que termina: es una aproximación.
