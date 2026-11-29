# Prueba de carga

Generado con `npm run load`: 24 humanos en la misma partida (mapa grande, 128 × 128, con
niebla de guerra), cada uno dando una orden de movimiento cada 1–2 s durante 31.9 s. Clientes y
servidor comparten proceso en la misma máquina, así que las cifras son pesimistas.

| Medida | Resultado | Presupuesto |
|---|---:|---:|
| Órdenes enviadas / rechazadas | 489 / 0 | < 5 % rechazadas |
| Respuesta a una orden (p50 / p95 / máx.) | 3 / 5 / 23 ms | p95 < 250 ms |
| Tick del servidor (p50 / p95 / p99 / máx.) | 1.47 / 3.31 / 4.22 / 7.77 ms | p95 < 15 ms (hay 100 ms por tick) |
| Retraso del bucle de eventos (p99 / máx.) | 12.7 / 29.9 ms | p99 < 100 ms |
| Tráfico por jugador (media / máx.) | 7.5 / 11.54 KB/s | < 20 KB/s |
| Fotogramas por jugador | 7.53 /s | — |
| Tráfico total de partida enviado por el servidor | 166.7 KB/s | — |
| Memoria del proceso durante la prueba | +13.9 MB | — |

Al terminar se para a todos y se comprueba que la réplica de cada cliente (instantánea + fotogramas)
coincide exactamente con la vista que el servidor calcula para él.
