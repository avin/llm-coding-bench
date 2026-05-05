const FENCE_RE = /```([a-zA-Z0-9_-]*)\s*\n([\s\S]*?)```/g;

export function extractRunnableCode(responseText) {
  const text = responseText.trim();
  const fenced = [...text.matchAll(FENCE_RE)].map((match) => ({
    language: match[1].toLowerCase(),
    code: match[2].trim()
  }));

  const preferred = findPreferredFence(fenced);
  const code = preferred?.code ?? text;
  const kind = looksLikeHtml(code) ? 'html' : 'js';

  return {
    code,
    kind
  };
}

function findPreferredFence(fenced) {
  return fenced.find((item) => ['javascript', 'js', 'ts', 'typescript', 'html'].includes(item.language))
    ?? fenced[0];
}

function looksLikeHtml(code) {
  return /<!doctype html/i.test(code)
    || /<html[\s>]/i.test(code)
    || /<script[\s>]/i.test(code)
    || /<canvas[\s>]/i.test(code);
}
