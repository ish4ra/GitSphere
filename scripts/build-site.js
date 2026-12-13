#!/usr/bin/env node
// Builds the GitSphere Explorer static site into _site/ (or the directory
// given as the first argument) from the committed data. Zero dependencies.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeSite } from '../src/site/build.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(root, process.argv[2] || '_site');
const started = Date.now();
const { meta, files, bytes } = await writeSite(root, outDir);
console.log(
  `Built GitSphere Explorer ${meta.build} into ${path.relative(root, outDir) || '.'}: ` +
    `${meta.countries.length} countries, ${Object.entries(meta.totals).map(([mode, count]) => `${count} ${mode}`).join(', ')}; ` +
    `${files} data files, ${(bytes / 1048576).toFixed(1)} MiB, ${Date.now() - started} ms.`,
);
