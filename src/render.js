import { rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { ensureDir, writeText } from './fs-utils.js';

export async function renderResults({ items, resultDir, runOptions }) {
  const browser = await chromium.launch();

  try {
    for (const item of items) {
      if (item.status !== 'generated') {
        continue;
      }

      await renderOne({ browser, item, resultDir, runOptions });
    }
  } finally {
    await browser.close();
  }
}

async function renderOne({ browser, item, resultDir, runOptions }) {
  const errorPath = path.join(resultDir, 'errors', `${item.fileBase}.txt`);
  const context = await browser.newContext({
    viewport: {
      width: runOptions.canvas.width + 80,
      height: runOptions.canvas.height + 80
    },
    deviceScaleFactor: 1
  });

  const errors = [];
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });

  try {
    const htmlPath = await createRenderHtml({ item, resultDir });
    await page.goto(pathToFileURL(htmlPath).href, {
      waitUntil: 'load',
      timeout: runOptions.browserTimeoutMs
    });

    const canvas = page.locator('canvas').first();
    await canvas.waitFor({ state: 'visible', timeout: runOptions.browserTimeoutMs });
    await page.waitForTimeout(300);

    const clip = await canvas.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return {
        x: rect.x + Number.parseFloat(style.borderLeftWidth || '0'),
        y: rect.y + Number.parseFloat(style.borderTopWidth || '0'),
        width: node.width,
        height: node.height
      };
    });

    const screenshotPath = path.join(resultDir, 'screenshots', `${item.fileBase}.png`);
    await ensureDir(path.dirname(screenshotPath));
    await page.screenshot({ path: screenshotPath, clip });

    item.status = errors.length > 0 ? 'rendered_with_errors' : 'rendered';
    item.screenshotPath = screenshotPath;
    item.renderErrors = errors;
  } catch (error) {
    item.status = 'render_failed';
    item.renderErrors = [error.stack ?? error.message];
  } finally {
    if (item.renderErrors?.length) {
      await writeText(errorPath, item.renderErrors.join('\n\n'));
    } else {
      await rm(errorPath, { force: true });
    }

    await context.close();
  }
}

async function createRenderHtml({ item, resultDir }) {
  if (item.kind === 'html') {
    const htmlPath = path.join(resultDir, 'renders', `${item.fileBase}.html`);
    await writeText(htmlPath, item.code);
    return htmlPath;
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
  </style>
</head>
<body>
  <script type="module">
${escapeScriptContent(item.code)}
  </script>
</body>
</html>
`;
  const htmlPath = path.join(resultDir, 'renders', `${item.fileBase}.html`);
  await writeText(htmlPath, html);
  return htmlPath;
}

function escapeScriptContent(code) {
  return code.replaceAll('</script', '<\\/script');
}
