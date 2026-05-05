export class OpenRouterClient {
  constructor(config) {
    this.config = config;
    this.apiKey = config.apiKey;

    if (!this.apiKey) {
      throw new Error('OpenRouter apiKey is not set in sandbox.config.yaml.');
    }
  }

  async complete({ model, prompt, defaults }) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), model.requestTimeoutMs ?? defaults.requestTimeoutMs);

    try {
      const body = {
        model: model.id,
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ],
        temperature: model.temperature ?? defaults.temperature,
        max_tokens: model.maxTokens ?? defaults.maxTokens
      };

      if (model.extra && typeof model.extra === 'object') {
        Object.assign(body, model.extra);
      }

      const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify(body),
        signal: controller.signal
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const message = payload?.error?.message ?? response.statusText;
        throw new Error(`OpenRouter ${response.status}: ${message}`);
      }

      const content = payload?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || content.length === 0) {
        throw new Error(`OpenRouter returned an empty response for ${model.id}.`);
      }

      return {
        content,
        usage: payload.usage ?? null,
        id: payload.id ?? null,
        model: payload.model ?? model.id
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  buildHeaders() {
    const headers = {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json'
    };

    if (this.config.siteUrl) {
      headers['HTTP-Referer'] = this.config.siteUrl;
    }

    if (this.config.appName) {
      headers['X-Title'] = this.config.appName;
    }

    return headers;
  }
}
