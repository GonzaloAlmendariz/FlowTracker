# Loop definido: cinco vueltas

Encargado por Gonzalo el 2026-09-20. No es un loop indefinido: son cinco
vueltas con alcance cerrado, cada una con su verificación y su commit. La
mejora estética de Safari/teléfono no es una vuelta suelta: atraviesa la 3 y
la 5.

Regla de todas: nada se da por hecho sin medirlo sobre el build servido, y
cada reparación consecuente se revierte al final para comprobar que algo se
pone rojo. Si nada se pone rojo, no está sujeta por nada.

---

## Vuelta 1 · Cerrar el perfil del hogar

El perfil compartido ya tiene sus cinco destinos propios (identidad 3.4.0).
Falta que lo que hay dentro esté completo y sea cierto.

- Recorrer los cinco destinos con datos reales de casa —cuenta común, caja,
  categorías propias, adelantos, aportes— y anotar lo que falte o mienta.
- Contrastar contra lo que ADR-0009 promete y contra el plan del hogar:
  composición por categoría en Resumen, posición acumulada, cobertura por
  liquidación, avisos de vencimiento dentro de la app.
- Cerrar los huecos que aparezcan, o declararlos por escrito si son de otra
  fase.

**Verificación:** invariantes del hogar sobre escenarios generados (Σ posiciones
= cuenta común + caja; la caja vale cero en toda fecha), y el recorrido de los
cinco destinos sin ceros afirmados sobre la nada.

## Vuelta 2 · El sync y el uso en web

- Verificar de punta a punta lo que ya existe: el relay, el cifrado, el sobre
  de recuperación, y el núcleo de invitación a la casa.
- Cablear el controlador para que el espacio sincronizado pueda ser la casa
  (hoy lo rechaza en dos sitios) y darle interfaz de invitar/aceptar.
- Probar el uso en web como lo van a usar: dos orígenes, dos dispositivos.

**Verificación:** los e2e de Cloudflare en local, los mutantes de seguridad del
sobre sellado, y un ensayo de dos navegadores contra el mismo espacio.

## Vuelta 3 · Mejora visual de Safari/teléfono

- Barrido estético completo a 320/390/430, en los dos temas, ruta por ruta.
- Lo que Safari hace distinto: visor visible, barras dinámicas, teclado,
  `dvh`, áreas seguras, rebote, foco.
- Cerrar lo que quedó anotado: el peso del acento por dominio, el aire de las
  tarjetas, la densidad compacta.

**Verificación:** `qa:phone` ampliado, capturas de las dos temas por ruta, y
medición del contenido —no de las cajas— en cada panel.

## Vuelta 4 · Pasada de lenguaje

Quitar la jerga y lo que suena a relleno de máquina. Casos ya vistos:
«SALDO (LIBRO MAYOR)», «DEVENGADO VS. CAJA», «Disponible real», «Fijo vs.
flexible», «Reglas del perfil». Hablar como habla la casa.

- Inventario de todo el texto visible, agrupado por cuánto explica y cuánto
  presume.
- Reescribir con la voz de `systems.voice`: factual, sin consejo, sin drama.
- Los términos que sí son necesarios se explican una vez donde aparecen.

**Verificación:** inventario antes/después, y que ningún gate de voz ni de
accesibilidad se rompa.

## Vuelta 5 · Perfeccionamiento general

- Repaso de todo lo que quedó anotado durante las cuatro vueltas.
- Contraste: los 7 ingresos a 4.24 siguen fallando `qa:contrast` a propósito;
  decidir el token con su puerta humana.
- Armonía compositiva de punta a punta (Modo B) y veredicto.

**Verificación:** los ocho gates, las pruebas, y un veredicto de armonía.

---

## Anotado durante la fase 0

- **Hogar no está acotado por ciclo y no ofrece selector.** Dice «Este mes» y no
  deja mirar el ciclo pasado de la casa. `isMonthScoped` no incluye `hogar`. Es
  un hueco real —el cierre de ciclo es justo cuando quieres mirar atrás— y no
  entra en la fase 0 porque no bloquea nada. Candidato claro para la fase 2,
  donde el plan por ciclo lo vuelve necesario.
- El reencuadre al ciclo siguiente es **muy indulgente**: enmascaró mi primer
  mutante. Cualquier prueba sobre `householdContributionDues` tiene que elegir
  fechas donde el reencuadre no pueda rescatar el resultado, o no prueba nada.
