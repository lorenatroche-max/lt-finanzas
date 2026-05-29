# LT Finanzas — Configuración

## Paso 1: Crear proyecto en Firebase (gratis)

1. Ir a https://console.firebase.google.com
2. Clic en **"Agregar proyecto"**
3. Nombre: `lt-finanzas` → Siguiente → Crear proyecto

## Paso 2: Activar Authentication

1. En el menú izquierdo: **Authentication** → **Comenzar**
2. Pestaña **Sign-in method** → Activar **Correo electrónico/Contraseña**

## Paso 3: Activar Firestore

1. En el menú: **Firestore Database** → **Crear base de datos**
2. Elegir **"Modo de producción"** → Siguiente
3. Seleccionar ubicación (ej: `southamerica-east1`) → Listo

## Paso 4: Configurar reglas de Firestore

En **Firestore → Reglas**, reemplazar con:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

Clic en **Publicar**.

## Paso 5: Obtener configuración

1. En la página principal del proyecto → ícono ⚙️ **Configuración del proyecto**
2. Bajar a **"Tus apps"** → clic en `</>` (Web)
3. Nombre: `lt-finanzas-web` → **Registrar app**
4. Copiar el objeto `firebaseConfig` que aparece

## Paso 6: Pegar la configuración en la app

Abrir el archivo `js/app.js` y reemplazar las líneas:

```js
const firebaseConfig = {
  apiKey: "REEMPLAZAR",
  authDomain: "REEMPLAZAR",
  ...
};
```

Con los valores que copiaste de Firebase.

## Paso 7: Subir a Vercel (gratis)

### Opción A — Arrastrar carpeta (más fácil):
1. Ir a https://vercel.com → Crear cuenta gratis
2. Clic en **"Add New → Project"**
3. Clic en **"Deploy without Git"** (o "Browse")
4. Arrastrar la carpeta `lt-finanzas`
5. Clic en **Deploy** → ¡Listo!

### Opción B — Con GitHub:
1. Subir la carpeta a un repositorio de GitHub
2. En Vercel → Import Git Repository → seleccionar el repo
3. Deploy → URL pública lista

## Resultado

Tu app estará disponible en una URL del tipo:
`https://lt-finanzas-xxxx.vercel.app`

Funciona en celular, tablet y notebook.
Para instalarla como app en el celular: abrir en Safari/Chrome → "Agregar a pantalla de inicio".
