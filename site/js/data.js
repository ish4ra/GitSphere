// Data access for the explorer. Every data URL carries the build id so a new
// deploy never mixes with cached files from an older one.
import { fold } from './lib.js';

let build = '';
const cache = new Map();

async function getJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  return response.json();
}

/** Always revalidated, so the app learns about new deploys. */
export async function loadMeta() {
  const meta = await getJson(`data/meta.json?t=${Date.now()}`, { cache: 'no-store' });
  build = meta.build;
  return meta;
}

/** Re-checks meta.json and returns the live build id (or null on failure). */
export async function latestBuild() {
  try {
    const meta = await getJson(`data/meta.json?t=${Date.now()}`, { cache: 'no-store' });
    return meta.build || null;
  } catch {
    return null;
  }
}

function cached(key, url) {
  if (!cache.has(key)) {
    const promise = getJson(`${url}?v=${encodeURIComponent(build)}`).catch((error) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, promise);
  }
  return cache.get(key);
}

export const loadList = (mode, code) => cached(`list:${mode}:${code}`, `data/${mode}/${code}.json`);
export const loadTop = (mode) => cached(`top:${mode}`, `data/top/${mode}.json`);

/**
 * Global search indexes, with folded keys precomputed once per session.
 * Row shapes are documented in src/site/build.js.
 */
export function loadIndex(mode) {
  const key = `index:${mode}`;
  if (!cache.has(key)) {
    const promise = getJson(`data/index/${mode}.json?v=${encodeURIComponent(build)}`)
      .then((rows) =>
        rows.map((row) => {
          const keys =
            mode === 'repositories'
              ? [fold(row[0]), fold(row[0].split('/')[1]), fold(row[1])]
              : [fold(row[0]), fold(row[1])];
          return { row, keys };
        }),
      )
      .catch((error) => {
        cache.delete(key);
        throw error;
      });
    cache.set(key, promise);
  }
  return cache.get(key);
}
