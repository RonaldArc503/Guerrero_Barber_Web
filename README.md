# Guerrero Barber Shop Web

Web pública de Guerrero Barber Shop, Santa Ana. Incluye servicios, galería, acceso con correo o Google, Club de Lealtad y Games. Está hecha con Astro, TypeScript y React.

[Visitar la web pública](https://guerrerobarbershopsv.web.app/)

## Desarrollo local

Usa Node.js 24 y npm. Para conectar la cuenta y Lealtad, copia `.env.example` a `.env.local` y completa los valores de configuración para el SDK web de Firebase. Los archivos `.env.local` y `.env.production.local` se mantienen fuera del repositorio.

```bash
npm ci
npm run dev
```

Astro muestra la dirección local en la terminal. Para verificar y generar la versión estática, ejecuta `npm run check`, `npm test` y `npm run build`. El resultado queda en `dist/`. `npm run preview` permite revisar esa compilación.

## Datos y alojamiento

- Firebase Auth y Firestore comparten las cuentas y los datos de la app Android. Hosting sirve la web desde un proyecto separado. Usa una clave de navegador limitada al dominio autorizado y a las APIs necesarias.
- Inicio y Servicios se generan como HTML. `src/data/services.json` contiene una copia de los servicios activos, limitada a nombre, descripción, precio y duración. Una sesión activa consulta el catálogo de Firestore. Actualiza esa copia y vuelve a compilar cuando cambien los precios que verá el público.
- `/catalogo.json` combina el catálogo legado, en solo lectura, con el catálogo de Render. Astro consulta ambas fuentes al solicitar el archivo en desarrollo y al generar la compilación estática. La galería de Firebase Hosting mostrará los datos de su última compilación. El Muro se consulta en Firestore con sesión activa.
- Perfil y Lealtad usan las colecciones existentes. Los favoritos conservan las claves de Android y Mi QR utiliza el formato `GBL1`. La activación de una tarjeta crea la cuenta y el primer ciclo en una sola transacción.
- `firebase.json` usa el destino `web-publica` para servir `dist/`. La vinculación del sitio se configura localmente. Para que Games acepte peticiones autenticadas, Render debe tener autorizado el origen HTTPS de Hosting.
- Las pruebas autenticadas se pueden ejecutar en una copia de desarrollo con `PUBLIC_USE_EMULATORS=true`, Firebase demo `demo-guerrero-web`, Auth en `127.0.0.1:9259` y Firestore en `127.0.0.1:8280`. Usa las reglas de la app Android para comprobar los permisos de los flujos.
