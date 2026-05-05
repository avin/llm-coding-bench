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
  await writeText(path.join(resultDir, 'report.json'), `${JSON.stringify(json, null, 2)}\n`);
  await writeText(path.join(resultDir, 'report.md'), markdown);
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

function relativeOrNull(baseDir, value) {
  return value ? path.relative(baseDir, value) : null;
}

function escapeCell(value) {
  return String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
}
