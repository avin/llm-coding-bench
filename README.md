# LLM Coding Bench

Песочница для сравнения LLM в задачах генерации JavaScript-кода, который рисует на фиксированном HTML canvas. Модели вызываются через OpenRouter, ответы сохраняются в файлы, затем каждый результат запускается в Playwright, а скриншот области canvas попадает в итоговый отчет.

## Установка

```bash
npm install
npx playwright install chromium
```

Создайте локальный конфиг:

```bash
cp sandbox.config.example.yaml sandbox.config.yaml
```

Укажите ключ OpenRouter прямо в `sandbox.config.yaml`. Этот файл добавлен в `.gitignore`, чтобы случайно не сохранить ключ в репозитории.

## Глобальный конфиг

Файл `sandbox.config.yaml` хранит общие настройки доступа к OpenRouter и значения по умолчанию:

```yaml
openrouter:
  apiKey: sk-or-your-openrouter-api-key
  baseUrl: https://openrouter.ai/api/v1
  appName: LLM Coding Bench
  siteUrl: http://localhost

defaults:
  temperature: 0
  maxTokens: 4096
  maxParallelModels: 3
  requestTimeoutMs: 120000
  browserTimeoutMs: 15000
  resultDirName: results
  canvas:
    width: 800
    height: 600
```

## Формат папки задания

Каждая папка задания должна содержать файл `task.yaml`.

```text
tasks/
  dollar-sign/
    task.yaml
```

Пример:

```yaml
name: dollar-sign
description: Draw a dollar sign using Bezier curves and lines.

prompt: |
  Ты программист ассистент. Твоя задача написать код целиком по заданной заготовке.
  В итоге ты должен представить полный текст файла кода.

  Вот заготовка кода:

  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 600;
  canvas.style.border = '1px solid black';
  document.body.appendChild(canvas);

  Ты должен нарисовать знак доллара кривыми Безье и линиями.

models:
  - openai/gpt-4.1-mini
  - anthropic/claude-3.5-sonnet

canvas:
  width: 800
  height: 600
```

`models` должен быть массивом строк с оригинальными названиями моделей OpenRouter. Алиасы в конфиге задания не используются. Для имен файлов скрипт автоматически заменяет недопустимые символы на `_`: например `anthropic/claude-3.5-sonnet` станет `anthropic_claude-3.5-sonnet.js`.

## Запуск

Из корня проекта:

```bash
npm run run-task -- tasks/dollar-sign
```

С явным глобальным конфигом:

```bash
node src/cli.js run tasks/dollar-sign --config sandbox.config.yaml
```

Полезные режимы:

```bash
node src/cli.js run tasks/dollar-sign --skip-llm
node src/cli.js run tasks/dollar-sign --skip-render
```

`--skip-llm` повторно использует уже сохраненные ответы в последней папке результата. Это удобно, если нужно только перерендерить canvas и отчет.

`defaults.maxParallelModels` задает максимальное количество одновременных запросов к моделям OpenRouter.

## Результаты

Для каждого запуска создается папка:

```text
tasks/dollar-sign/results/2026-05-05T12-30-00-000Z/
  responses/
    openai_gpt-4.1-mini.raw.txt
    openai_gpt-4.1-mini.js
    openai_gpt-4.1-mini.meta.json
  renders/
    openai_gpt-4.1-mini.html
  screenshots/
    openai_gpt-4.1-mini.png
  errors/
    openai_gpt-4.1-mini.txt
  report.md
  report.html
  report.json
```

`raw.txt` содержит исходный ответ модели. `.js` или `.html` содержит извлеченный исполняемый код. `report.md` и `report.html` встраивают скриншоты canvas и показывают статус выполнения каждой модели.
