import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

export function buildEditor(outdir) {
  return build({
    entryPoints: [fileURLToPath(new URL('../public/editor-module/src/main.js', import.meta.url))],
    outdir,
    bundle: true,
    splitting: true,
    chunkNames: '[name]-[hash]',
    minify: true,
    format: 'esm',
    target: 'es2022',
  });
}

export function editorBundle() {
  return {
    name: 'editor-bundle',
    hooks: {
      'astro:build:done': ({ dir }) => buildEditor(fileURLToPath(new URL('editor-module/src/', dir))),
    },
  };
}
