import path from 'node:path';
import { writeText } from './fs-utils.js';

export async function writeReport({ taskConfig, resultDir, items, startedAt, finishedAt }) {
  const json = {
    task: {
      name: taskConfig.name ?? path.basename(path.dirname(resultDir)),
      description: taskConfig.description ?? null
    },
    startedAt,
    finishedAt,
    models: items.map((item) => ({
      model: item.modelId,
      status: item.status,
      files: {
        raw: relativeOrNull(resultDir, item.rawPath),
        code: relativeOrNull(resultDir, item.codePath),
        screenshot: relativeOrNull(resultDir, item.screenshotPath)
      },
      usage: item.usage ?? null,
      errors: item.error ? [item.error] : item.renderErrors ?? []
    }))
  };

  const markdown = buildMarkdownReport(json);
  const html = buildHtmlReport(json);
  await writeText(path.join(resultDir, 'report.json'), `${JSON.stringify(json, null, 2)}\n`);
  await writeText(path.join(resultDir, 'report.md'), markdown);
  await writeText(path.join(resultDir, 'report.html'), html);
}

function buildMarkdownReport(report) {
  const lines = [
    `# ${report.task.name}`,
    '',
    report.task.description ? `${report.task.description}` : '',
    '',
    `Started: ${report.startedAt}`,
    `Finished: ${report.finishedAt}`,
    '',
    '| Model | Status | Usage | Screenshot |',
    '| --- | --- | --- | --- |'
  ];

  for (const item of report.models) {
    const usage = item.usage ? formatUsage(item.usage) : '';
    const screenshot = item.files.screenshot ? `![${item.model}](${item.files.screenshot.replaceAll('\\', '/')})` : '';
    lines.push(`| ${escapeCell(item.model)} | ${item.status} | ${escapeCell(usage)} | ${screenshot} |`);
  }

  const failed = report.models.filter((item) => item.errors.length > 0);
  if (failed.length > 0) {
    lines.push('', '## Errors', '');

    for (const item of failed) {
      lines.push(`### ${item.model}`, '', '```text', item.errors.join('\n\n'), '```', '');
    }
  }

  return `${lines.filter((line, index) => line !== '' || lines[index - 1] !== '').join('\n')}\n`;
}

function formatUsage(usage) {
  const prompt = usage.prompt_tokens ?? usage.promptTokens ?? '?';
  const completion = usage.completion_tokens ?? usage.completionTokens ?? '?';
  const total = usage.total_tokens ?? usage.totalTokens ?? '?';
  return `prompt ${prompt}, completion ${completion}, total ${total}`;
}

function buildHtmlReport(report) {
  const rows = report.models.map((item) => {
    const usage = item.usage ? formatUsage(item.usage) : '';
    const screenshot = item.files.screenshot
      ? `<a href="${escapeAttr(toUrlPath(item.files.screenshot))}"><img src="${escapeAttr(toUrlPath(item.files.screenshot))}" alt="${escapeAttr(item.model)}"></a>`
      : '<span class="empty">No screenshot</span>';

    return `<tr>
      <td><code>${escapeHtml(item.model)}</code></td>
      <td><span class="status ${escapeAttr(statusClass(item.status))}">${escapeHtml(item.status)}</span></td>
      <td>${escapeHtml(usage)}</td>
      <td>${screenshot}</td>
    </tr>`;
  }).join('\n');

  const errors = report.models
    .filter((item) => item.errors.length > 0)
    .map((item) => `<section class="error-block">
      <h2>${escapeHtml(item.model)}</h2>
      <pre>${escapeHtml(item.errors.join('\n\n'))}</pre>
    </section>`)
    .join('\n');

  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(report.task.name)} report</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f6f7f9;
      --panel: #ffffff;
      --text: #1f2937;
      --muted: #667085;
      --border: #d9dee7;
      --ok: #0f7b45;
      --warn: #9a5b00;
      --bad: #b42318;
    }

    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: Arial, sans-serif;
      font-size: 14px;
      line-height: 1.5;
    }

    main {
      width: min(1200px, calc(100% - 48px));
      margin: 32px auto;
    }

    header, .table-wrap, .error-block {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 20px;
    }

    header {
      margin-bottom: 20px;
    }

    h1 {
      margin: 0 0 8px;
      font-size: 28px;
    }

    .description, .meta, .empty {
      color: var(--muted);
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th, td {
      border-bottom: 1px solid var(--border);
      padding: 12px;
      text-align: left;
      vertical-align: top;
    }

    th {
      color: var(--muted);
      font-weight: 600;
    }

    td img {
      display: block;
      width: min(100%, 400px);
      height: auto;
      border: 1px solid var(--border);
      background: #ffffff;
    }

    code, pre {
      font-family: Consolas, Monaco, monospace;
    }

    .status {
      display: inline-block;
      border-radius: 999px;
      padding: 2px 8px;
      font-weight: 600;
      background: #eef2f6;
    }

    .status.ok {
      color: var(--ok);
      background: #e8f5ee;
    }

    .status.warn {
      color: var(--warn);
      background: #fff2d6;
    }

    .status.bad {
      color: var(--bad);
      background: #fee4e2;
    }

    .error-block {
      margin-top: 20px;
    }

    .error-block h2 {
      margin: 0 0 12px;
      font-size: 18px;
    }

    pre {
      overflow: auto;
      margin: 0;
      white-space: pre-wrap;
    }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>${escapeHtml(report.task.name)}</h1>
      ${report.task.description ? `<p class="description">${escapeHtml(report.task.description)}</p>` : ''}
      <p class="meta">Started: ${escapeHtml(report.startedAt)}<br>Finished: ${escapeHtml(report.finishedAt)}</p>
    </header>
    <section class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Model</th>
            <th>Status</th>
            <th>Usage</th>
            <th>Screenshot</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </section>
    ${errors}
  </main>
</body>
</html>
`;
}

function relativeOrNull(baseDir, value) {
  return value ? path.relative(baseDir, value) : null;
}

function escapeCell(value) {
  return String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
}

function toUrlPath(value) {
  return value.replaceAll('\\', '/');
}

function statusClass(status) {
  if (status === 'rendered') {
    return 'ok';
  }

  if (status === 'generated' || status === 'rendered_with_errors') {
    return 'warn';
  }

  return 'bad';
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value);
}
