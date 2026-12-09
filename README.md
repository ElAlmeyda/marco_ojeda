# marco_ojeda

Aplicación de gestión para una clínica dental, construida como app híbrida con **Ionic + Angular** y **Firebase** como backend.

## Stack

- Angular 16 + Ionic 7
- Firebase (Cloud Functions incluidas en `/functions`)
- Build nativo para Android (`/android`)
- TypeScript, RxJS, Swiper

## Estructura del proyecto

```
src/            # código de la app Angular/Ionic
android/        # proyecto nativo de Android (Capacitor/Cordova)
functions/      # Cloud Functions de Firebase
```

## Puesta en marcha

```bash
npm install
ionic serve        # correr en navegador
ionic cap run android   # correr en Android
```

Requiere tener configurado un proyecto de Firebase propio (archivo de configuración no incluido en el repo por seguridad).
