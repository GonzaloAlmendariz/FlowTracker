# ADR-0007: Electron como shell de escritorio

- Estado: aceptado
- Fecha: 2026-07-20

## Contexto

FlowTracker es una aplicación React/Vite local-first. El lanzador de macOS levantaba Vite y abría
la URL local en una ventana de Google Chrome. Esto hacía que la experiencia, el ciclo de vida y el
perfil de datos pertenecieran al navegador, aunque la ventana ocultara su barra de navegación.

El producto debe ejecutarse como una aplicación independiente, conservar su funcionamiento sin
servidor en producción y habilitar integraciones de escritorio posteriores sin exponer Node.js a
la interfaz financiera.

## Decisión

FlowTracker se empaqueta con Electron y Electron Forge:

- React/Vite continúa siendo el renderer y la fuente única de la interfaz.
- Desarrollo usa Vite con recarga en caliente dentro de `BrowserWindow`.
- Producción carga `dist/` desde el protocolo seguro `flowtracker://app`, no desde una URL remota.
- El renderer mantiene `nodeIntegration: false`, `contextIsolation: true`, sandbox y `webSecurity`.
- El `preload` solo expone metadatos inertes; toda capacidad futura deberá usar IPC estrecho,
  validado y específico por operación.
- Las solicitudes de permisos se deniegan por defecto; navegación y ventanas nuevas se limitan al
  origen del renderer, y únicamente enlaces HTTPS explícitos pueden salir al navegador del sistema.
- El paquete usa ASAR, validación de integridad y fuses que deshabilitan RunAsNode, `NODE_OPTIONS`
  y argumentos de inspección.

## Sincronización saliente

El renderer de producción conserva `flowtracker://app` como origen local y nunca carga la interfaz
desde Internet. Cuando el paquete habilita captura móvil:

- `FLOWTRACKER_SYNC_ORIGIN` debe contener un único origen HTTPS exacto; HTTP se admite únicamente
  para `localhost` durante pruebas.
- Vite incorpora ese mismo origen a la política de URL del cliente y a `connect-src`.
- Electron no admite que el usuario sustituya el relay compilado por otro host.
- El relay permite CORS para su propio origen PWA y para `flowtracker://app`, no mediante wildcard.
- El enlace de emparejamiento se construye desde el origen público del relay/PWA; nunca contiene
  el esquema Electron.
- Si el paquete no tiene un origen compilado, la sincronización falla cerrada con un mensaje
  explícito.

Una prueba con el renderer real confirmó que las solicitudes salientes informan
`Origin: flowtracker://app`. La integración automatizada repite el flujo contra Wrangler y D1,
cierra el escritorio y demuestra que el pull se ejecuta automáticamente al reabrirlo.

## Persistencia y migración

La primera versión conserva Dexie/IndexedDB para no cambiar simultáneamente el shell y el modelo
financiero. Electron mantiene un perfil de aplicación separado del perfil de Chrome. Los datos ya
existentes no se copian silenciosamente entre perfiles: se trasladan mediante **Exportar respaldo**
en la instancia anterior y **Restaurar respaldo** en Electron, usando el límite y la validación de
integridad existentes.

Una migración futura a almacenamiento nativo requerirá otro ADR, compatibilidad hacia atrás y una
ruta de rollback probada.

## Distribución

`desktop:package` genera el `.app`; `desktop:make` genera además el ZIP de distribución para macOS.
Los artefactos locales son de desarrollo. La distribución pública requiere certificado de Apple,
firma, notarización y un canal de actualizaciones aprobado.

## Consecuencias

- FlowTracker obtiene ventana, Dock, menú, perfil local y ciclo de vida propios.
- El frontend web y sus QA siguen disponibles sin bifurcar la lógica de producto.
- Aumentan el tamaño del artefacto, el mantenimiento de seguridad de Electron y las obligaciones de
  firma/notarización.
- Keychain, diálogos nativos, notificaciones y actualizaciones quedan habilitados como extensiones
  futuras, pero no se conceden automáticamente en esta decisión.
