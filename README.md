# PATAGONIA HOTEL

Sitio web y paneles de administración para PATAGONIA HOTEL, General Acha, La Pampa, Argentina.

## Requisitos
- Node.js 20 o superior
- npm

## Ejecución local
1. Instalar dependencias: `npm install`
2. Copiar `.env.example` como `.env` y completar los valores privados.
3. Iniciar: `npm start`
4. Abrir `http://localhost:3000`

## Variables necesarias para producción
- `NODE_ENV=production`
- `SESSION_SECRET`: valor aleatorio largo y privado.
- `EDITOR_PASSWORD`: contraseña única y privada del editor.
- `PORT`: lo asigna normalmente el proveedor de alojamiento.

Las variables de Twilio solo son necesarias si se activa el envío de SMS.

## Seguridad
- Nunca subir el archivo `.env` ni contraseñas, tokens o claves al repositorio.
- Mantener el repositorio privado mientras se configura el sistema.
- Antes de producción, configurar almacenamiento persistente para fotografías y datos que el servidor modifica. El disco efímero de algunos planes gratuitos puede perder esos archivos al reiniciarse o redeplegarse.

## Créditos
Programador y desarrollador: Marino-Gomez@2027.
