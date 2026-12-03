import fs from 'node:fs';
import path from 'node:path';

export async function decideWithOpenAI(input, questions, { root, purpose }) {
  const response = await fetch('https://api.openai.com/v1/decisions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model: 'gpt-6-luna', input, questions }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`Decisions API returned HTTP ${response.status}`);

  const { answers, usage } = await response.json();
  const tokens = usage.total_tokens;
  const file = path.join(root, 'logs/decisions.jsonl');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify({
    ts: new Date().toISOString(), purpose, input, questions, answers, tokens,
  }) + '\n', 'utf8');

  return { answers: new Map(answers.map((answer) => [answer.name, answer])), tokens };
}

export const defaultDecide = process.env.OPENAI_API_KEY ? decideWithOpenAI : null;
