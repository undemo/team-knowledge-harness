export async function request(path, { body, headers, ...options } = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }).catch((error) => {
    if (error.name === 'AbortError') throw error;
    throw new Error('网络连接中断，请重试。', { cause: error });
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) {
    const detail = result?.error;
    const error = new Error(detail?.message ?? (typeof detail === 'string' ? detail : result?.message)
      ?? '暂时无法访问工作区，请重试。');
    error.status = response.status;
    error.code = detail?.code ?? result?.code;
    throw error;
  }
  return result;
}
