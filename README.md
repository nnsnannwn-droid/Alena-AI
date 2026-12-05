# Alëna AI

**[Открыть Alëna AI в браузере](https://nnsnannwn-droid.github.io/Alena-AI/)**

Веб-версия приложения находится в файле [index.html](./index.html). Android-версия собирается автоматически через GitHub Actions.

## Получить APK

1. Открой вкладку **Actions**.
2. Выбери **Build Alena AI APK**.
3. Нажми **Run workflow**.
4. После успешной сборки скачай артефакт **AlenaAI-debug-apk**.

## Публикация веб-версии

Чтобы ссылка выше открывала приложение, включи GitHub Pages:
**Settings → Pages → Build and deployment → Deploy from a branch → main → /(root) → Save**.

После публикации веб-версия будет доступна по ссылке выше.

## Android

- Package: `com.alenaai.app`
- Minimum Android: 6.0 (API 23)
- Target SDK: 35
- Java: 17
- Gradle: 8.9

API-ключи ИИ добавляй только в настройках самого приложения, не в файлы репозитория.
