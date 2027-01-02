// @ts-check
/** Thin fetch wrappers for the Kent Repertory API. */

export class ApiError extends Error {
  /**
   * @param {string} code
   * @param {{ status?: number, cause?: unknown }} [options]
   */
  constructor(code, options = {}) {
    super(code, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'ApiError';
    this.code = code;
    this.status = options.status ?? 0;
  }
}

/**
 * @param {string} path
 * @param {{ signal?: AbortSignal }} [options]
 */
async function requestJson(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      signal: options.signal,
    });
  } catch (err) {
    if (err && typeof err === 'object' && /** @type {any} */ (err).name === 'AbortError') throw err;
    throw new ApiError('network_error', { cause: err });
  }

  /** @type {any} */
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const code = data && typeof data.error === 'string' ? data.error : 'http_error';
    throw new ApiError(code, { status: response.status });
  }
  if (!data || typeof data !== 'object') {
    throw new ApiError('invalid_response', { status: response.status });
  }
  return data;
}

/**
 * @param {{ query: string, chapter?: string, limit?: number, signal?: AbortSignal }} options
 */
export function searchRubrics(options) {
  const params = new URLSearchParams();
  params.set('q', options.query);
  params.set('limit', String(options.limit ?? 20));
  if (options.chapter && options.chapter !== 'all') params.set('chapter', options.chapter);
  return requestJson(`/api/search?${params.toString()}`, { signal: options.signal });
}

/** @param {{ signal?: AbortSignal }} [options] */
export function fetchChapters(options = {}) {
  return requestJson('/api/chapters', { signal: options.signal });
}

/**
 * @param {string} id
 * @param {{ signal?: AbortSignal, childrenLimit?: number, childrenOffset?: number }} [options]
 */
export function fetchRubric(id, options = {}) {
  const params = new URLSearchParams();
  if (options.childrenLimit !== undefined) params.set('childrenLimit', String(options.childrenLimit));
  if (options.childrenOffset !== undefined) params.set('childrenOffset', String(options.childrenOffset));
  const query = params.toString();
  return requestJson(`/api/rubric/${encodeURIComponent(id)}${query ? `?${query}` : ''}`, {
    signal: options.signal,
  });
}

/**
 * Fetch a batch of rubrics by deterministic id. When `score` is true the
 * server also returns the deterministic Case Matrix scoring result.
 * @param {string[]} ids
 * @param {{ score?: boolean, signal?: AbortSignal }} [options]
 */
export function fetchRubrics(ids, options = {}) {
  const params = new URLSearchParams();
  params.set('ids', ids.join(','));
  if (options.score) params.set('score', '1');
  return requestJson(`/api/rubrics?${params.toString()}`, { signal: options.signal });
}
