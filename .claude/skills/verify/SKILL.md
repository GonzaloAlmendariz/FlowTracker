---
name: verify
description: Abre FlowTracker con datos inventados y mira las pantallas que cambiaron, en iPhone, iPad y PC. Úsala después de cualquier cambio que se vea (componentes, estilos, textos) y antes de cada commit o entrega que lo incluya.
---

# Verificar una pantalla

Verificar es mirar la captura. Las pruebas en verde no dicen si se ve bien.

Si el cambio no se ve (datos, servidor, documentos), sáltate esta skill: bastan sus pruebas. Si
ya miraste estas pantallas y no cambió nada desde entonces, tampoco la repitas.

## 1. Servir la app

```bash
npm run build
npx vite preview --host 127.0.0.1 --port 4173 --strictPort   # en segundo plano
```

## 2. Capturar según el tamaño del cambio

| Cambio | Capturas |
| --- | --- |
| Arreglo chico | la pantalla tocada en iPhone, iPad y PC |
| Pantalla nueva o rediseño | sus pantallas en los tres, claro y oscuro, con 1 y 8 ciclos |
| Estilo compartido (kit, tokens, una hoja común) | además, `npm run qa:censo -- --base` antes del cambio y `npm run qa:censo` después |

```bash
# arreglo chico
RUTAS=plan/metas npm run qa:capturas -- http://127.0.0.1:4173 /tmp/capturas
# rediseño
RUTAS=plan/metas TEMAS=claro,oscuro CICLOS=1,8 npm run qa:capturas -- http://127.0.0.1:4173 /tmp/capturas
# la misma pantalla en la casa, y una hoja o un diálogo abiertos
RUTAS=casa/resumen PERFIL=casa npm run qa:capturas -- http://127.0.0.1:4173 /tmp/capturas
RUTAS=plan/metas ABRIR="Nueva meta" npm run qa:capturas -- http://127.0.0.1:4173 /tmp/capturas
```

Si la pantalla existe en el libro personal y en la casa, captura las dos. Las rutas están en
`src/navigation.ts`.

## 3. Mirar

Abre primero la hoja de cada ruta (`hoja__….png`) y después las capturas sueltas. Busca:

- Tarjetas de una misma fila con distinto alto, huecos entre ellas o una columna angosta en PC.
- Iconos, pastillas, números o leyendas corridos del centro.
- Texto cortado, pisado o en dos líneas donde iba una. Prueba un nombre largo y un monto de
  cinco cifras.
- Con un solo ciclo: gráficos vacíos, tarjetas enormes sin nada, un cero que afirma algo que no
  se sabe.
- Poco contraste, y un tema oscuro distinto del claro.
- Rótulos que no siguen `.claude/rules/textos.md`.
- La misma cifra con dos valores en dos lugares.

## 4. Medir lo que el ojo no ve

```bash
RUTAS=plan/metas npm run qa:pantallas
```

Mide alturas, márgenes, centrado y franjas en esas rutas, en unos 30 segundos. En el PR corren todas,
y además las pantallas de iPhone y iPad en el motor de Safari. Esas capturas quedan en el run, en
`capturas-safari`; se bajan desde el navegador o la Mac, no desde un hilo en la nube.

## 5. Decir qué se vio

Arregla lo que encontraste y vuelve a capturar solo eso. Al entregar, nombra las pantallas y los
aparatos que miraste y lo que no se pudo probar: un iPhone de verdad no está aquí, y el motor de
Safari solo corre en el PR.

Si es una pantalla nueva o un rediseño, pásale las capturas al agente `revisor-visual` antes de
entregar. Dos rondas como máximo.
