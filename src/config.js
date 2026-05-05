import path from 'node:path';
import YAML from 'yaml';
import { readText } from './fs-utils.js';

const DEFAULT_CONFIG = {
  openrouter: {
    apiKey: '',
    baseUrl: 'https://openrouter.ai/api/v1',
    appName: 'LLM Coding Bench',
    siteUrl: 'http://localhost'
  },
  defaults: {
    temperature: 0,
    maxTokens: 4096,
    maxParallelModels: 3,
    requestTimeoutMs: 120000,
    browserTimeoutMs: 15000,
    resultDirName: 'results',
    canvas: {
      width: 800,
      height: 600
    }
  }
};

export async function loadGlobalConfig(configPath) {
  if (!configPath) {
    return DEFAULT_CONFIG;
  }

  const parsed = YAML.parse(await readText(configPath)) ?? {};
  return mergeConfig(DEFAULT_CONFIG, parsed);
}

export async function loadTaskConfig(taskDir) {
  const taskPath = path.join(taskDir, 'task.yaml');
  const parsed = YAML.parse(await readText(taskPath));

  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Task config is empty or invalid: ${taskPath}`);
  }

  if (!parsed.prompt || typeof parsed.prompt !== 'string') {
    throw new Error(`Task config must contain a multiline "prompt" string: ${taskPath}`);
  }

  if (!Array.isArray(parsed.models) || parsed.models.length === 0) {
    throw new Error(`Task config must contain a non-empty "models" array: ${taskPath}`);
  }

  return {
    ...parsed,
    models: parsed.models.map(normalizeModel)
  };
}

export function resolveConfigPath(cliConfigPath, cwd) {
  if (cliConfigPath) {
    return path.resolve(cwd, cliConfigPath);
  }

  return path.resolve(cwd, 'sandbox.config.yaml');
}

export function mergeRunOptions(globalConfig, taskConfig) {
  const defaults = globalConfig.defaults;
  return {
    temperature: defaults.temperature,
    maxTokens: defaults.maxTokens,
    maxParallelModels: normalizePositiveInteger(defaults.maxParallelModels, 3),
    requestTimeoutMs: defaults.requestTimeoutMs,
    browserTimeoutMs: defaults.browserTimeoutMs,
    resultDirName: taskConfig.resultDirName ?? defaults.resultDirName,
    canvas: {
      ...defaults.canvas,
      ...(taskConfig.canvas ?? {})
    }
  };
}

function normalizeModel(model) {
  if (typeof model !== 'string' || model.trim().length === 0) {
    throw new Error('Each model must be a non-empty string with the original OpenRouter model id.');
  }

  return {
    id: model.trim()
  };
}

function normalizePositiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function mergeConfig(base, override) {
  return {
    ...base,
    ...override,
    openrouter: {
      ...base.openrouter,
      ...(override.openrouter ?? {})
    },
    defaults: {
      ...base.defaults,
      ...(override.defaults ?? {}),
      canvas: {
        ...base.defaults.canvas,
        ...(override.defaults?.canvas ?? {})
      }
    }
  };
}
