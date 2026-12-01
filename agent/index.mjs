import { Agent } from '@earendil-works/pi-agent-core';
import { createModels } from '@earendil-works/pi-ai';
import { openrouterProvider } from '@earendil-works/pi-ai/providers/openrouter';

const models = createModels();
models.setProvider(openrouterProvider());

export const model = {
  id: 'deepseek/deepseek-v4.1-flash-1017',
  name: 'DeepSeek V4.1 Flash 1017',
  provider: 'openrouter',
  api: 'openai-completions',
  baseUrl: 'https://openrouter.ai/api/v1',
  reasoning: true,
  input: ['text'],
  contextWindow: 1048576,
  maxTokens: 943718,
  cost: { input: 0.05, output: 0.30, cacheRead: 0.003, cacheWrite: 0 },
  compat: {
    thinkingFormat: 'openrouter',
    openRouterRouting: { only: ['pearl-research'], allow_fallbacks: false },
  },
};

export function createAgent({ systemPrompt = '你是团队知识助手。', tools = [] } = {}) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('请设置 OPENROUTER_API_KEY。');
  return new Agent({
    initialState: { model, systemPrompt, tools },
    getApiKey: () => apiKey,
    streamFn: models.streamSimple.bind(models),
  });
}
