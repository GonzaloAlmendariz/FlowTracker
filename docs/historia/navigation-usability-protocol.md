# FlowTracker — protocolo de validación de arquitectura de información

| Campo | Valor |
| --- | --- |
| Versión | 1.0.0 |
| Fecha | 2026-07-19 |
| Estado | Listo para ejecución humana; evidencia pendiente |
| Objetivos | C2, C4 y decisión sobre IA-16/IA-21/IA-25 |

## Preguntas de investigación

1. ¿Los usuarios eligen en el primer intento el hogar correcto para categorías/planes, respaldo, tarjetas, metas y reportes?
2. ¿Los nombres canónicos reducen expectativas falsas respecto de los nombres anteriores?
3. ¿Hace falta una cronología global o los historiales por dominio son suficientes?
4. ¿Los separadores del riel mejoran comprensión sin convertir la navegación compacta en un índice denso?

## Participantes

- 5–8 adultos que administren finanzas propias o de hogar.
- Al menos tres con uso habitual de tarjeta y metas; al menos dos con más de una cuenta.
- Excluir miembros del equipo y personas que conozcan la arquitectura propuesta.
- Registrar experiencia con hojas de cálculo/apps financieras, dispositivo y frecuencia de revisión.

## Material

- Build local con datos ficticios consistentes, 1440×932 o 1366×641.
- Variante A: arquitectura canónica implementada.
- Variante B solo para evaluar separadores; mismo contenido, orden y copy.
- Hoja de registro con primer click, ruta final, tiempo, retrocesos, comentario y confianza 1–5.

## Tareas, sin mencionar el nombre del destino

| ID | Consigna | Destino esperado | Umbral |
| --- | --- | --- | --- |
| T1 | «Quieres cambiar cuánto planeas gastar en Alimentación cada mes.» | Gastos / Categorías y planes | ≥80 % primer click |
| T2 | «Quieres recuperar tus datos desde una copia JSON.» | Ajustes / Datos y respaldo | ≥80 % |
| T3 | «Quieres ver cuánto debes y registrar un pago de Visa.» | Crédito | ≥80 % |
| T4 | «Quieres revisar el avance de tu fondo de emergencia.» | Metas | ≥80 % |
| T5 | «Quieres descargar los movimientos de julio en CSV y comprobar antes qué incluye.» | Análisis / Reportes | ≥80 % |
| T6 | «Quieres comparar lo planeado con lo gastado este mes.» | Análisis / Plan vs. real | ≥80 % |
| T7 | «Quieres encontrar una transferencia hecha entre dos cuentas.» | Registrar primera elección; función aún no publicada | ≥60 % elige Cuentas para validar IA-18 |
| T8 | «Quieres ver juntos todos tus ingresos, gastos y transferencias recientes.» | Registrar expectativa | Promover IA-25 solo si ≥60 % busca un hogar global y verbaliza necesidad frecuente |

## Procedimiento

1. Explicar que se evalúa la organización, no a la persona; no enseñar la navegación.
2. Empezar cada tarea desde Inicio · Tarjetas y restaurar el estado entre tareas.
3. Pedir que el participante diga dónde haría click primero y por qué.
4. Registrar el primer click antes de ayudar. Permitir terminar para medir recuperación.
5. Alternar el orden de tareas. Para Variante B, contrabalancear A/B entre participantes.
6. Cerrar con card sorting abierto de: movimientos, categorías, planes, transferencias, conciliación, recurrencias, tarjetas, metas, reportes, respaldo y sincronización.

## Criterios de decisión

- Mantener un nombre/ubicación si alcanza ≥80 % y no presenta un patrón cualitativo de expectativa falsa.
- Iterar copy antes que jerarquía si los usuarios llegan al padre correcto pero dudan entre subtabs.
- Cambiar agrupación solo si el error se repite en ≥3 participantes y la alternativa tiene primera elección claramente superior.
- Implementar separadores solo si mejoran al menos 15 puntos porcentuales en tareas de dominios distintos y no empeoran tiempo ni lectura en 1366×641.
- Promover Movimientos global solo si T8 y card sorting coinciden; una preferencia aislada no basta.
- Un resultado no se marca «aprobado» con menos de cinco participantes válidos.

## Registro

| Participante | Tarea | Primer click | Ruta final | Tiempo (s) | Retrocesos | Confianza 1–5 | Nota |
| --- | --- | --- | --- | ---: | ---: | ---: | --- |
| — | — | — | — | — | — | — | — |

## Informe mínimo

- Muestra y limitaciones.
- Éxito de primer click por tarea con numerador/denominador.
- Errores recurrentes y citas breves parafraseadas.
- Comparación A/B si se evaluaron separadores.
- Decisión: conservar, ajustar copy, mover o abrir investigación; cada decisión enlazada a C2/C4 o al candidato correspondiente.

## Evidencia actual

No se ejecutaron sesiones humanas en la corrida agéntica de 2026-07-19. Las pruebas automáticas confirman hashes, aliases, teclado, foco, historial y ausencia de overflow; no sustituyen comprensión ni primera elección.
