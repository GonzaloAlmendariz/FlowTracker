---
name: publicar
description: Pasos para unir un PR de FlowTracker a main, que es publicar la app a los teléfonos de la casa. Úsala cuando Gonzalo apruebe unir o publicar un PR, o pregunte qué falta para publicarlo.
---

# Publicar

Unir a `main` publica: `deploy.yml` prueba, aplica las migraciones de D1 y despliega. En unos
minutos los teléfonos de la casa abren esa versión.

## 1. Confirmar qué se aprobó

- Hace falta un mensaje de Gonzalo que apruebe unir **este** PR. «Me gusta» sobre una maqueta o un
  «apruebo» en otro hilo no cuentan. Con varios PR abiertos y un «únelo» sin número, pregunta cuál.
- Si el cambio reescribe libros guardados o trae una migración, dile qué pasa con los datos de hoy
  y espera su respuesta.

## 2. Ponerlo al día

```bash
git fetch origin main && git merge --no-edit origin/main
```

Después sube la versión, siempre como último commit del PR: arreglo, el tercer número; función
nueva, el segundo; cambio de aspecto completo, el primero.

```bash
npm version X.Y.Z --no-git-tag-version
perl -pi -e 's/flowtracker-shell-[0-9.]+-v1/flowtracker-shell-X.Y.Z-v1/' public/sw.js
npm test && npm run build
```

`public/sw.js` lleva la versión en el nombre de su caché. Si no cambia, los teléfonos siguen con la
app anterior. Una prueba comprueba que coincida con `package.json`.

Un PR que solo trae documentos, guiones o pruebas no sube la versión: al unirlo se publica otra vez la
misma y en los teléfonos no cambia nada.

## 3. Unir

Espera a que las pruebas del PR terminen en verde. Une con squash y el título
`Lo que cambió (#N) — X.Y.Z`:

```bash
gh api -X PUT repos/gonzaloalmendariz/flowtracker/pulls/N/merge -f merge_method=squash -f commit_title="Lo que cambió (#N) — X.Y.Z"
```

## 4. Comprobar

Mira el run de «Publicar en Cloudflare» del commit de `main`:

```bash
gh api "repos/gonzaloalmendariz/flowtracker/actions/runs?branch=main&per_page=3" --jq '.workflow_runs[] | [.name, .status, .conclusion, .head_sha[0:7]] | @tsv'
```

Su último paso pide la app publicada y comprueba la versión. Desde un hilo en la nube no siempre se
puede abrir la dirección de producción: ese paso es la prueba.

## 5. Avisar

Di la versión, qué cambia en la app y que hay que cerrarla y volver a abrirla para verla. Di qué no
se probó. Si hay otros PR abiertos, avisa que tienen que traer `main`.

## Si sale mal

- Falló el run antes de «Publicar»: producción no cambió. Arregla y vuelve a intentar.
- La app publicada falla: revierte con un PR que lleve su propia versión nueva, no la anterior.
- Una migración de D1 no se revierte con un PR. Pregunta antes de tocar la base. Un respaldo de D1
  trae los libros de las cuentas legibles: no lo dejes en el repositorio ni en un PR.
