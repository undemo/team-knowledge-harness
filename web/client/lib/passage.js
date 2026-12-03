const MIN_SCORE = 0.35;

function grams(text) {
  const tokens = text.normalize('NFKC').toLowerCase()
    .replace(/(?<=\p{Script=Han})[\p{P}\p{S}\s]+(?=\p{Script=Han})/gu, '')
    .match(/\p{Script=Han}+|[a-z]+|\d+(?:\.\d+)?/gu) ?? [];
  const result = new Map();
  for (const token of tokens) {
    if (/^\p{Script=Han}/u.test(token)) {
      const chars = [...token];
      for (let i = 1; i < chars.length; i++) result.set(chars[i - 1] + chars[i], 1);
    } else {
      result.set(token, /^\d/.test(token) ? 3 : 1);
    }
  }
  return result;
}

function* candidates(root) {
  const source = root.firstElementChild;
  if (source?.matches('pre')) {
    const node = source.firstChild;
    if (!node) return;
    let offset = 0;
    for (const text of node.data.split('\n')) {
      const start = offset;
      offset += text.length + 1;
      yield {
        text,
        range() {
          const range = new Range();
          range.setStart(node, start);
          range.setEnd(node, start + text.length);
          return range;
        },
      };
    }
    return;
  }
  for (const element of root.querySelectorAll('p, li, tr, blockquote, h1, h2, h3')) {
    yield {
      text: element.textContent,
      range() {
        const range = new Range();
        range.selectNodeContents(element);
        return range;
      },
    };
  }
}

export function locatePassage(root, quote) {
  const query = grams(quote);
  const total = [...query.values()].reduce((sum, weight) => sum + weight, 0);
  if (!total) return null;
  let bestScore = 0;
  let best;
  for (const candidate of candidates(root)) {
    const tokens = grams(candidate.text);
    let covered = 0;
    for (const [gram, weight] of query) {
      if (tokens.has(gram)) covered += weight;
    }
    const score = covered / total;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return bestScore >= MIN_SCORE ? best.range() : null;
}
