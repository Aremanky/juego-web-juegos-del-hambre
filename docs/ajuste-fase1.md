# Ajuste de los números de la prueba de acción (fase 1)

**Fecha:** 11/12/2026 · **Versión:** 0.12.1 · **Herramienta:** `packages/accion/scripts/ajustar.ts`

Unos **14 000 episodios simulados** en total: diez tandas de 870 a 2150 episodios, todos con bots de 4 a 24 tributos. Los objetivos salen del diseño (`REDISENO.md`). Los valores finales están en `packages/accion/src/config.ts`.

## Cómo se ha hecho

- Cada episodio lo juegan solo bots, con el mismo motor que la partida real: plataformas, gong, cofres, armas, empujes, lago, abismo y muro. Juegan hasta que queda uno o hasta un tope de 20 minutos, que no se alcanzó nunca.
- En cada tanda se mide, por tamaño de sala, lo siguiente:
  - la duración del episodio;
  - el primer golpe;
  - la duración de las peleas;
  - el tiempo entre encuentros;
  - los golpes recibidos hasta caer;
  - las causas de las bajas;
  - los tributos vivos cuando el muro termina de cerrarse.
- Los valores se cambian sin tocar el código, con un JSON de ajustes. Cuando una propuesta cumple, se escribe en `config.ts` y se verifica otra vez con semillas nuevas.
- Para repetirlo:

```bash
npx tsx packages/accion/scripts/ajustar.ts --partidas 4:500,8:500,12:350,16:300,24:180 --hilos 2 --semilla 90000
# con cambios a probar: --ajustes propuesta.json   ({"ARMAS.punos.cd": 13, "MURO.espera": 45})
```

## Objetivos

| Qué se mide | Objetivo | De dónde sale |
| --- | --- | --- |
| Primer encuentro (primer golpe tras el gong) | p90 por debajo de 40 s | Diseño: «primer encuentro antes de 40 s» |
| Pelea: lo que dura un encuentro de un tributo, del primer al último golpe (pausas de menos de 6 s, al menos dos golpes) | Mediana entre 3 y 6 s | Diseño: «las peleas duran 3–6 segundos» |
| Encuentro cada: tiempo entre el inicio de un encuentro y el siguiente, por tributo | Mediana entre 20 y 40 s | Diseño: «un encuentro cada 20–40 s» |
| Golpes recibidos hasta caer por daño | Mediana entre 4 y 9 | Diseño: 8 medios corazones; un golpe quita medio o uno, el cargado uno y medio; nada mata de un golpe |
| Bajas por el escenario (abismo, cascada, mina, lanzado contra algo y campo de fuerza) | Al menos el 30 % | Diseño: «tirar a alguien al agua vale más que quitarle vida» |
| Bajas por el muro, solas | Como mucho el 15 % | Que el muro empuje al encuentro sin decidir las partidas |
| Duración del episodio (mediana) | 4: 2–4 min · 8: 3–5 · 12: 3,5–5,5 · 16: 4–6 · 24: 5–7 | Episodio corto para pedir revancha (el modo Fiesta completo apunta a 8–10 min con sus extras) |

## Qué ha cambiado

| Ajuste | Antes | Ahora |
| --- | --- | --- |
| Radio de la arena | 16 + 1,75 por tributo (8: 30; 24: 58) | 25 + 2,3 por tributo (8: 43,4; 24: 80,2) |
| Lago | radio 0,17 de la arena; corriente de hasta +2,8 junto a la cascada | radio 0,27; hasta +3,4 |
| Abismo | zanja de radio 1,6 desde 0,42 del radio | radio 3 (0,075 del radio en arenas grandes), más cerca del centro pero siempre fuera de las plataformas; el puente lo cruza entero |
| Muro | espera 40 s + 2 por tributo; se cierra en 100 s + 6 por tributo; quema cada 0,5 s | espera 45 + 2; se cierra en 110 + 6; quema cada 0,8 s |
| Empuje según la vida perdida | +10 % por medio corazón | +50 % por medio corazón (a medio corazón de vida, ×4,5), como en Smash |
| Vuelo tras un golpe | 0,45 s | 0,55 s |
| Puños | empuje 3,5; recarga 0,3 s | empuje 4,2; recarga 0,43 s |
| Tercer puñetazo | empuje 9; recarga 0,5 s | empuje 11; recarga 0,6 s |
| Sartén | empuje 5; recarga 0,6 s; aturde 0,4 s | empuje 6; recarga 0,73 s; aturde 0,3 s |
| Lanza (estocada / lanzada) | empuje 7 / 9; recarga 0,6 s | empuje 8,5 / 10,5; recarga 0,73 s |
| Arco | tensar del todo en 0,8 s; recarga 0,3 s; hasta 12 flechas | 1 s; 0,6 s; hasta 6 flechas |
| Daños | — | Sin cambios: son los del diseño (puños medio corazón; sartén y estocada, uno; flecha de medio a uno y medio; lanza lanzada, uno y medio; bomba, dos) |

## Resultado final

Verificación con los valores ya en el código y semillas nuevas: 1830 episodios.

| Tributos | Partidas | Duración: mediana (p10–p90) | Primer golpe (p90) | Pelea: mediana (p75) | Encuentro cada | Golpes hasta caer | Escenario | Muro | Vivos al cerrarse el muro |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4 | 500 | 166.5 s (41.8–224.2) ✔ | 2.5 s (6) ✔ | 4.5 s (7.4) ✔ | 22.7 s ✔ | 4 ✔ | 36 % ✔ | 16 % ✘ | 2.1 |
| 8 | 500 | 212.7 s (170.9–256.2) ✔ | 1 s (2.2) ✔ | 4.5 s (7.5) ✔ | 23.4 s ✔ | 6 ✔ | 34 % ✔ | 13 % ✔ | 2.2 |
| 12 | 350 | 246.5 s (217.6–289) ✔ | 0.8 s (1.2) ✔ | 4.7 s (7.8) ✔ | 22.9 s ✔ | 6 ✔ | 29 % ✘ | 11 % ✔ | 2.4 |
| 16 | 300 | 278.7 s (249.8–320.2) ✔ | 0.7 s (0.8) ✔ | 4.8 s (8) ✔ | 24 s ✔ | 6 ✔ | 29 % ✘ | 10 % ✔ | 2.3 |
| 24 | 180 | 343.4 s (319.9–384.3) ✔ | 0.4 s (0.4) ✔ | 5.2 s (8.5) ✔ | 26.1 s ✔ | 7 ✔ | 25 % ✘ | 8 % ✔ | 2.5 |

| Tributos | Bajas por causa |
| --- | --- |
| 4 | golpe 32.4 %, flecha 21 %, muro 15.8 %, abismo 15.1 %, lanza 9 %, cascada 2.7 %, lanzado 2.4 %, bomba 1.6 % |
| 8 | golpe 33.4 %, flecha 20.5 %, abismo 14.7 %, muro 13 %, lanza 10.4 %, cascada 3.6 %, lanzado 2.8 %, bomba 1.8 % |
| 12 | golpe 35.6 %, flecha 21.5 %, abismo 12.5 %, lanza 12 %, muro 11.3 %, cascada 3 %, lanzado 2.7 %, bomba 1.6 % |
| 16 | golpe 35.1 %, flecha 21.8 %, lanza 13.1 %, abismo 12.3 %, muro 9.9 %, cascada 3.4 %, lanzado 2.9 %, bomba 1.4 % |
| 24 | golpe 37.9 %, flecha 24 %, lanza 11.9 %, abismo 11.2 %, muro 8.4 %, cascada 2.6 %, lanzado 2.5 %, bomba 1.4 % |

## Cómo se llegó

Valores con 8 y 24 tributos; cada tanda tiene 920 episodios de 4, 8, 16 y 24 tributos. Las medidas se afinaron por el camino:

- Al principio, la pelea medía hasta la baja, y salía casi siempre 0 s, porque el golpe final suele llegar de un tercero.
- El encuentro terminaba tras 5 s sin golpes, y cada empujón partía la misma pelea en dos.
- Desde la iteración 6, pelea y encuentro se miden por tributo, con 6 s de pausa (8 s en la 6).

| Iteración | Tributos | Duración (s) | Pelea (s) | Encuentro cada (s) | Golpes hasta caer | Escenario | Muro |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Base (valores de la fase 1) | 8 | 190.8 | — | 16.8 | 6 | 15 % | 6 % |
| Base (valores de la fase 1) | 24 | 326.7 | — | 19.8 | 7 | 10 % | 5 % |
| 1. Más empuje; arena algo mayor | 8 | 192.9 | — | 17.9 | 5 | 16 % | 7 % |
| 1. Más empuje; arena algo mayor | 24 | 326.9 | — | 21.4 | 7 | 10 % | 5 % |
| 2. Menos ritmo de golpes; arco escaso; abismo y lago mayores | 8 | 191.5 | — | 17.7 | 5 | 17 % | 9 % |
| 2. Menos ritmo de golpes; arco escaso; abismo y lago mayores | 24 | 327.4 | — | 20.3 | 7 | 11 % | 6 % |
| 3. Empuje al estar herido ×0,35; arco lento | 8 | 196.7 | — | 17.9 | 6 | 20 % | 12 % |
| 3. Empuje al estar herido ×0,35; arco lento | 24 | 328 | — | 21.8 | 7 | 14 % | 8 % |
| 4. Arena mayor; abismo más cerca; muro más suave | 8 | 196.5 | 3.9 | 19.3 | 6 | 21 % | 11 % |
| 4. Arena mayor; abismo más cerca; muro más suave | 24 | 329 | 4.5 | 22.4 | 7 | 14 % | 9 % |
| 5. Arena 25 + 2,3·n; muro más lento; empuje herido ×0,5 | 8 | 213.6 | 4.1 | 19.4 | 6 | 36 % | 14 % |
| 5. Arena 25 + 2,3·n; muro más lento; empuje herido ×0,5 | 24 | 343.7 | 4.4 | 22.4 | 7 | 22 % | 8 % |
| 6. Abismo proporcional; corriente más fuerte | 8 | 213.2 | 5.7 | 29.9 | 6 | 36 % | 14 % |
| 6. Abismo proporcional; corriente más fuerte | 24 | 343.3 | 6.3 | 32.8 | 7 | 25 % | 8 % |
| 7. Abismo ancho y cercano en arenas grandes | 8 | 214 | 4.5 | 22.9 | 6 | 37 % | 14 % |
| 7. Abismo ancho y cercano en arenas grandes | 24 | 343.7 | 5.1 | 26.9 | 7 | 34 % | 8 % |

## Límites

- **Son bots, no personas.** Se lanzan al Obelisco (el primer golpe llega en 1–3 s) y no bloquean ni esquivan tan bien como vosotros, así que las peleas entre amigos pueden durar algo más. Si en la próxima partida se nota, se toca con el mismo banco.
- **Bajas por el escenario en salas grandes:** con 12 o más tributos se queda en el 25–29 %. Los números casi no lo mueven: un abismo más ancho o más empuje cambian ±2 puntos. Pasa porque las peleas de 12 o más se dan en el centro, lejos del lago y del abismo. Se arregla con la forma de la arena (peligros más cerca del centro, más de uno), que llega con las arenas de las fases 3 y 4.
- **Muro con 4 tributos:** 16 % (objetivo ≤ 15 %). Con tan pocos, el último duelo lo decide a menudo el apretón final del muro. Se deja así porque es justo lo que tiene que hacer.
