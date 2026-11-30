import { createAgent } from './index.mjs';

try {
  const prompt = process.argv.slice(2).join(' ').trim();
  if (!prompt) throw new Error('用法：npm run agent -- "你的问题"');
  const agent = createAgent();
  await agent.prompt(prompt);
  const reply = agent.state.messages.at(-1);
  if (agent.state.errorMessage || reply?.role !== 'assistant' || reply.stopReason !== 'stop') {
    throw new Error(agent.state.errorMessage || reply?.errorMessage || '模型未完成回答。');
  }
  console.log(reply.content.filter(part => part.type === 'text').map(part => part.text).join(''));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
