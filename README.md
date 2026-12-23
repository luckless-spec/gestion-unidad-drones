# Gestión Unidad de Drones

App para el móvil y el ordenador que reúne la formación de los pilotos y el control de drones, mandos y baterías. Funciona sin cobertura.

**Aquí no hay datos.** La app se abre vacía. Los datos entran con dos Excel y se guardan solo en el dispositivo; la propia página tiene bloqueadas las conexiones a otros servidores. No subas nunca esos Excel a este repositorio: contienen datos personales, números de serie y contraseñas.

## Secciones

- **Inicio:** certificados caducados o próximos, equipos averiados y caducidades de los drones.
- **Pilotos:** formación de pilotos y de responsables ACU y ACA.
- **Drones:** tablero, drones, mandos, baterías, averías e historial, con escáner de números de serie.
- **Patrullas:** pilotos y drones de cada patrulla.
- **Datos:** cargar y guardar los dos Excel.

## Excel

Son los mismos que usan Formación Pilotos UAS y Control de drones, y valen en los dos sentidos:

- `Control_formación_pilotos.xlsx`
- `Control_UAS_<fecha>.xlsx`

Cargar un Excel sustituye los datos de su parte; la otra no se toca.

## Desarrollo

App estática, sin compilación. `pilotos/` viene de formacion-pilotos y `flota/` de control-drones; los archivos que leen y generan los Excel están sin modificar. `js/resumen.js` pinta Inicio y Patrullas.

Después de cambiar cualquier archivo de la app: `node herramientas/version.mjs`. Así los móviles reciben la versión nueva.

Pruebas: `npm install` y `npm test`.

Los nombres de almacenamiento empiezan por `gestion-udr` para no mezclarse con otras apps publicadas en la misma dirección.
