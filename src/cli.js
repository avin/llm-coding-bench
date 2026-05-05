#!/usr/bin/env node
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runWithConcurrency } from './concurrency.js';
import { extractRunnableCode } from './code-extract.js';
import { loadGlobalConfig, loadTaskConfig, mergeRunOptions, resolveConfigPath } from './config.js';
import { ensureDir, listDirectories, readText, sanitizeName, writeText } from './fs-utils.js';
import { OpenRouterClient } from './openrouter.js';
import { writeReport } from './report.js';
import { renderResults } from './render.js';

const cwd = process.cwd();

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exitCode = 1;
});

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help || !args.command) {
    printHelp();
    return;
  }

  if (args.command !== 'run') {
    throw new Error(`Unknown command: ${args.command}`);
  }

  if (!args.positionals[0]) {
    throw new Error('Task directory is required.');
  }

  await runTask(args);
}

async function runTask(args) {
  const taskDir = path.resolve(cwd, args.positionals[0]);
  const configPath = resolveConfigPath(args.config, cwd);
  const globalConfig = await loadConfigIfExists(configPath);
  const taskConfig = await loadTaskConfig(taskDir);
  const runOptions = mergeRunOptions(globalConfig, taskConfig);
  const startedAt = new Date().toISOString();
  const resultDir = args.skipLlm
    ? await findLatestResultDir(path.join(taskDir, runOptions.resultDirName))
    : path.join(taskDir, runOptions.resultDirName, startedAt.replace(/[:.]/g, '-'));

  await ensureResultDirs(resultDir);

  const items = args.skipLlm
    ? await loadExistingItems({ taskConfig, resultDir })
    : await generateResponses({ taskConfig, globalConfig, runOptions, resultDir });

  if (!args.skipRender) {
    await renderResults({ items, resultDir, runOptions });
  }

  const finishedAt = new Date().toISOString();
  await writeReport({ taskConfig, resultDir, items, startedAt, finishedAt });

  console.log(`Result directory: ${resultDir}`);
  console.log(`Report: ${path.join(resultDir, 'report.md')}`);
  console.log(`HTML report: ${path.join(resultDir, 'report.html')}`);
}

async function generateResponses({ taskConfig, globalConfig, runOptions, resultDir }) {
  const client = new OpenRouterClient(globalConfig.openrouter);
  const usedNames = new Set();

  const items = taskConfig.models.map((model) => ({
    model,
    item: {
      modelId: model.id,
      fileBase: uniqueFileBase(model.id, usedNames),
      status: 'pending'
    }
  }));

  await runWithConcurrency(items, runOptions.maxParallelModels, async ({ model, item }) => {
    const fileBase = item.fileBase;
    console.log(`Requesting ${model.id}...`);

    try {
      const response = await client.complete({
        model,
        prompt: taskConfig.prompt,
        defaults: runOptions
      });
      const extracted = extractRunnableCode(response.content);
      const extension = extracted.kind === 'html' ? 'html' : 'js';

      item.status = 'generated';
      item.kind = extracted.kind;
      item.code = extracted.code;
      item.usage = response.usage;
      item.rawPath = path.join(resultDir, 'responses', `${fileBase}.raw.txt`);
      item.codePath = path.join(resultDir, 'responses', `${fileBase}.${extension}`);

      await writeText(item.rawPath, response.content);
      await writeText(item.codePath, extracted.code);
      await writeText(path.join(resultDir, 'responses', `${fileBase}.meta.json`), `${JSON.stringify({
        modelId: model.id,
        responseId: response.id,
        responseModel: response.model,
        usage: response.usage,
        kind: extracted.kind
      }, null, 2)}\n`);
    } catch (error) {
      item.status = 'llm_failed';
      item.error = error.stack ?? error.message;
      await writeText(path.join(resultDir, 'errors', `${fileBase}.txt`), item.error);
    }
  });

  return items.map(({ item }) => item);
}

async function loadExistingItems({ taskConfig, resultDir }) {
  const usedNames = new Set();

  return Promise.all(taskConfig.models.map(async (model) => {
    const fileBase = uniqueFileBase(model.id, usedNames);
    const jsPath = path.join(resultDir, 'responses', `${fileBase}.js`);
    const htmlPath = path.join(resultDir, 'responses', `${fileBase}.html`);
    const existing = await firstExisting([jsPath, htmlPath]);

    if (!existing) {
      return {
        modelId: model.id,
        fileBase,
        status: 'missing_response',
        error: `No response file found for ${fileBase}. Expected ${jsPath} or ${htmlPath}.`
      };
    }

    const code = await readText(existing);
    return {
      modelId: model.id,
      fileBase,
      status: 'generated',
      kind: existing.endsWith('.html') ? 'html' : 'js',
      code,
      codePath: existing,
      rawPath: path.join(resultDir, 'responses', `${fileBase}.raw.txt`)
    };
  }));
}

async function loadConfigIfExists(configPath) {
  try {
    await access(configPath);
    return loadGlobalConfig(configPath);
  } catch {
    return loadGlobalConfig(null);
  }
}

async function ensureResultDirs(resultDir) {
  await Promise.all([
    ensureDir(path.join(resultDir, 'responses')),
    ensureDir(path.join(resultDir, 'renders')),
    ensureDir(path.join(resultDir, 'screenshots')),
    ensureDir(path.join(resultDir, 'errors'))
  ]);
}

async function findLatestResultDir(resultsRoot) {
  const dirs = await listDirectories(resultsRoot);
  if (dirs.length === 0) {
    throw new Error(`No previous results found in ${resultsRoot}. Run without --skip-llm first.`);
  }

  return path.join(resultsRoot, dirs.at(-1));
}

async function firstExisting(paths) {
  for (const candidate of paths) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      continue;
    }
  }

  return null;
}

function uniqueFileBase(modelId, usedNames) {
  const base = sanitizeName(modelId);
  let candidate = base;
  let index = 2;

  while (usedNames.has(candidate)) {
    candidate = `${base}-${index}`;
    index += 1;
  }

  usedNames.add(candidate);
  return candidate;
}

function parseArgs(argv) {
  const parsed = {
    command: argv[0],
    positionals: [],
    help: false,
    config: null,
    skipLlm: false,
    skipRender: false
  };

  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
    } else if (arg === '--config') {
      parsed.config = argv[++index];
    } else if (arg === '--skip-llm') {
      parsed.skipLlm = true;
    } else if (arg === '--skip-render') {
      parsed.skipRender = true;
    } else {
      parsed.positionals.push(arg);
    }
  }

  if (argv[0] === '--help' || argv[0] === '-h') {
    parsed.help = true;
    parsed.command = null;
  }

  return parsed;
}

function printHelp() {
  const entry = path.relative(cwd, fileURLToPath(import.meta.url)).replaceAll(path.sep, '/');
  console.log(`Usage:
  node ${entry} run <task-dir> [--config sandbox.config.yaml] [--skip-llm] [--skip-render]

Examples:
  npm run run-task -- tasks/dollar-sign
  node ${entry} run tasks/dollar-sign --config sandbox.config.yaml
`);
}
