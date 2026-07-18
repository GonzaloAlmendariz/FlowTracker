# Playbook de producción — método de oleadas

Método probado para producir una identidad de app y aplicarla al código con
calidad verificable. Complementa —no repite— `orchestration-contract.md`: aquel
define el contrato de lanes (campos, ownership, evidencia de gate); este
documenta **cómo se produce** dentro de esos lanes. Todo lo específico de un
producto aparece marcado como *ejemplo*; el caso resuelto al final (Prosecnur)
sirve como referencia de escala.

Hay dos pipelines. A produce la identidad (manifiesto + dirección + manual);
B la aplica al código de la app por oleadas. A siempre precede a B; B puede
repetirse en programas sucesivos contra la misma identidad congelada.

## A. Pipeline de identidad nueva (greenfield o rebranding)

Seis fases estrictamente ordenadas. Ninguna fase de producción arranca sin la
anterior cerrada.

### A.1 RECON en paralelo

Antes de diseñar nada, lanza exploradores **read-only** en paralelo que minen
el sistema vivo: tokens reales en uso, los componentes más profesionales ya
construidos, el motion que de verdad corre, el copy real de botones y errores.
La identidad se **destila del mejor material existente, no se impone**: los
ejemplares más logrados de la app se elevan a «patrones maestros» con nombre,
medidas y receta (*ejemplo: el command bar de 3 zonas, el pillbar centrado y
el switch 44×24 de Prosecnur eran componentes vivos de un módulo antes de ser
norma para todos*). En greenfield puro, el RECON mina el brief, los productos
de referencia y las restricciones de plataforma con la misma disciplina.

### A.2 CONGELAMIENTO

El lead escribe la **dirección creativa como contrato** antes de lanzar ningún
escritor: valores exactos, no adjetivos. Cada regla con su HEX, sus px, sus ms,
su `cubic-bezier` literal; las tablas de escala completas; los patrones
maestros con geometría y receta. Un «documento de congelamiento» declara en su
cabecera que toda pieza de la identidad se produce contra él y cita sus fuentes
de reconocimiento (*ejemplo: `branding/direccion-creativa.md`*). Su gemelo
máquina es el `identity.json` congelado (ver `create-app-identity`); documento
y manifiesto expresan la misma autoridad y se versionan juntos. Las decisiones
que el humano reservó quedan registradas en el freeze, nunca fabricadas.

### A.3 PRODUCCIÓN por fragmentos

Los artefactos grandes (manual, suites de assets, referencias compiladas) se
producen con escritores paralelos bajo tres reglas duras:

- **Ownership disjunto por fragmento**: cada writer posee archivos completos;
  ningún archivo tiene dos dueños.
- **Prefijo de clase/namespace por sección** (`c-`, `m-`, `p-`…): imposibilita
  colisiones entre fragmentos que luego convivirán en un mismo documento.
- **Contrato de tokens cerrado**: lista blanca de variables permitidas;
  cualquier hex, duración o easing fuera de la lista **es un error**, no una
  licencia creativa.

Cada writer ejecuta **validación automática obligatoria** antes de entregar:
parser del formato (HTML/SVG/JSON) + greps de hex crudos, duraciones fuera de
escala y prefijos ajenos. Un fragmento sin su validación ejecutada no se
acepta.

### A.4 ENSAMBLAJE por el lead

El lead integra los fragmentos con un **script de splicing determinista** que
verifica invariantes al ensamblar (slots todos resueltos, ids únicos, ningún
marcador residual). **Nunca concatenación manual**: el ensamblaje a mano es la
fuente clásica de fragmentos duplicados, estilos huérfanos y órdenes rotos.

### A.5 AUDITORÍA adversarial independiente

Un auditor que no escribió ningún fragmento revisa el artefacto ensamblado con
mandato adversarial y emite **veredicto formal** (apto / apto con excepciones /
rechazado). Dimensiones mínimas:

- deriva de color respecto del manifiesto (cada hex del artefacto contra la
  lista blanca);
- colisiones de clase/namespace entre secciones;
- **fidelidad geométrica numérica** de la marca (medidas del SVG recomputadas
  contra la geometría congelada, no «se ve igual»);
- motion fuera de contrato (duraciones, easings, ausencia de vía reducida);
- copy contra la identidad verbal;
- accesibilidad (contraste calculado, foco, semántica).

### A.6 RECONCILIACIÓN antes de publicar

Los hallazgos del auditor **se saldan antes de publicar**: se corrigen, o se
registran como excepción con dueño y condición de revisión. Publicar con
hallazgos abiertos sin registrar es una violación del método.

## B. Pipeline de aplicación al código (build waves)

Convierte la identidad congelada en cambios reales en la app, sin romper lo
que funciona.

### B.1 Auditorías de brechas con tres lentes paralelos

Tres auditores read-only en paralelo, cada uno con un lente:
(1) **estructura/chrome por módulo o superficie**, (2) **componentes y
patrones de dato** (KPIs, switches, tablas), (3) **motion y voz**. Los lentes
se adaptan al producto, pero siempre cubren estructura, componentes y
motion+voz. Toda brecha se reporta con **evidencia `archivo:línea`**; una
observación sin ubicación no entra al plan.

### B.2 Plan por oleadas impacto×riesgo

El lead sintetiza las auditorías en un plan con:

- **tabla de unidades** por oleada (id, unidad, evidencia citada, notas de
  riesgo), ordenadas por impacto×riesgo: primero lo de riesgo ~nulo, después
  el impacto visual alto de riesgo bajo, al final lo estructural por lotes;
- **decisiones reservadas al humano** marcadas explícitamente en la unidad que
  las necesita («decide el usuario en el freeze»), nunca resueltas de facto
  por un writer;
- sección **NO-HACER** con el porqué: lo que se decidió no tocar es parte del
  contrato tanto como lo que sí (*ejemplo: en Prosecnur, la paleta de un
  entregable publicado a clientes quedó fuera por requerir decisión de
  producto*).

### B.3 Oleadas de máximo dos writers con globs disjuntos

Cada oleada lanza a lo sumo dos writers con globs de escritura sin solape.
Cuando dos unidades comparten archivo, **se fusionan en un writer o se
serializan** — nunca se reparten el archivo. El lead conserva los archivos
compartidos (tema global, tokens, manifiesto).

### B.4 Entrega del writer con verificación ejecutada de verdad

Cada writer entrega con typecheck y tests afectados **ejecutados, con salida
literal citada** (no «los tests pasan»), más greps de confirmación de que el
patrón viejo desapareció y el nuevo está donde debe. Una entrega sin salida
literal se devuelve.

### B.5 El lead integra los hallazgos fuera-de-ownership

Los writers reportan como BLOCKED/pendiente todo lo que descubren fuera de su
glob en lugar de tocarlo. El lead **nunca los ignora**: los integra él mismo,
los convierte en unidad de una oleada futura o los registra como decisión.
Un writer que reporta el daño colateral *antes* de causarlo vale oro
(*ejemplo: el writer del contrato de errores de Prosecnur detectó los parseos
ad-hoc `message.includes("E_*")` que el cambio podía romper, verificó que el
código permanecía en el string y lo reportó — el contrato se movió sin romper
ningún consumidor*).

### B.6 QA visual en runtime por oleada

Cada oleada cierra con QA visual **en runtime con proyecto y datos reales**
(no mocks, no Storybook a secas) sobre los módulos tocados, en los viewports
del contrato. Ver §D para las trampas del navegador embebido.

### B.7 Commit atómico por oleada

Una oleada = un commit (o un commit por sub-oleada), con la **verificación
citada en el mensaje** (comandos y resultado). El working tree nunca acumula
más de una oleada sin commitear.

### B.8 Gate verificador integral periódico

Además del gate por unidad, un verificador independiente corre periódicamente
sobre el **rango acumulado de commits** del programa (typecheck completo,
suites afectadas, barrido visual) y emite veredicto. Los hallazgos del gate
se saldan o se convierten en unidades del plan **con la fuente citada**
(*ejemplo: la unidad R4.5 de Prosecnur nació de un hallazgo del gate integral,
citado como evidencia en la tabla del plan*).

## C. Reglas de evidencia

- **Numérica antes que adjetiva**: contrastes calculados (ratio WCAG, no
  «legible»), geometría verificada aritméticamente (posiciones y gaps
  recomputados), hashes recomputados para manifiestos, y **doble corrida
  byte-idéntica** para todo artefacto generado (dos ejecuciones, mismo hash).
- **Mocks verosímiles y aritméticamente coherentes**: los datos de ejemplo en
  demos y mockups usan magnitudes plausibles del dominio y **los totales
  cuadran** (sub-cifras que suman el total, porcentajes que suman 100). Un
  mock incoherente destruye la credibilidad del artefacto que lo exhibe.
- **«Verificado en runtime» significa valores computados + captura**: leer el
  valor efectivo (computed style, medida real) Y capturar el estado. Ni el
  test que pasa ni la captura sola bastan por separado para afirmar runtime.

## D. Trampas de QA en navegador embebido

Oro operativo: cada trampa con su síntoma y su workaround.

| Síntoma | Causa | Workaround |
| --- | --- | --- |
| El scroll de automatización se cuelga y el tab queda inservible | Animaciones CSS infinitas en la página bloquean el barrido | Generar una **variante estática** con `animation: none !important` para los barridos; en la página real, esperar ~1.5s tras cada scroll antes de capturar |
| Capturas en blanco después de hacer scroll | El scroll disparado por JS no garantiza rasterización antes del screenshot | Usar scroll nativo del driver, o verificar por `read_page`/árbol de accesibilidad, que no depende de rasterización |
| `getComputedStyle` devuelve un valor viejo aunque `matches()===true` | Selectores como `grid-template-columns` bajo `:has(:focus-within)` pueden leerse stale | **La captura con el estado sostenido es la verdad**: mantener el foco/hover activo y capturar; no fiarse del valor leído |
| El documento completo es demasiado largo para barrerlo con fiabilidad | Página monolítica (manual de identidad, docs largos) | Generar **páginas aisladas cortas por capítulo** solo para QA y barrerlas una a una |
| La página no carga desde disco | `file://` bloqueado por el navegador embebido | Servir con un server estático declarado en `launch.json` y abrir por `http://localhost` |
| En sesiones largas todo el pane se degrada (capturas lentas, estados fantasma) | Degradación acumulativa del contexto del navegador | Abrir **tabs frescos** y validar sobre la primera carga; desconfiar de un tab con mucha historia |

## E. Gobernanza

- **Gates humanos reales**: el freeze registra las decisiones del humano en el
  manifiesto (`decisions`, con dueño y fecha); nunca se fabrica ni se infiere
  aprobación del silencio. Las decisiones reservadas (§B.2) llegan al humano
  formuladas con sus trade-offs, no ya resueltas.
- **Observaciones de gate**: todo hallazgo de un gate (por unidad o integral)
  se salda en el momento o se convierte en unidad del plan con la fuente
  citada. No existe la tercera opción de «anotado y olvidado».
- **Un solo dueño por archivo compartido**: tema global, tokens, manifiesto,
  plan y dirección creativa pertenecen al lead; los writers los reportan,
  nunca los editan.
- **El manual/Artifact se republica cuando cambian NORMAS, no píxeles**: un
  cambio de regla (nueva escala, nuevo patrón maestro, contrato de voz) exige
  republicar con etiqueta de versión; un retoque cosmético de la app no. El
  criterio es: ¿un lector del manual tomaría hoy una decisión distinta?

## Caso resuelto — programa Prosecnur (referencia de escala)

Rebranding integral de una app Electron+React de 8 módulos (julio 2026):
1. RECON destiló 8 patrones maestros de los ejemplares vivos (command bar de
   3 zonas, pillbar centrado, switch 44×24, KPI 21/900, procedencia por barra
   de 4px, iconografía en dos capas).
2. Congelamiento: `branding/direccion-creativa.md` v1.1→v1.2 + freeze del
   `identity.json` v1.2.0 con carril de compilación determinista.
3. Manual de 10 capítulos ensamblado de fragments paralelos, auditado
   adversarialmente y publicado como Artifact con etiqueta de versión.
4. Tres auditorías de brechas → `branding/plan-rebranding.md`: 4 oleadas
   impacto×riesgo, decisiones reservadas al usuario y sección No-hacer.
5. Seis oleadas de build (R1, R2-a/b, R3-a/b, R4.5) de máximo dos writers,
   cada una con QA visual sobre proyecto real y commit atómico.
6. Gate verificador integral sobre el rango `0749311..HEAD` (11 commits
   atómicos al corte del 2026-07-16): APTO; sus hallazgos volvieron al plan
   como unidades con fuente citada.
