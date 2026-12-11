import { spawnSync } from 'node:child_process';

const result = spawnSync(process.execPath, ['node_modules/astro/astro.js', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, PRIVACY_PREVIEW: '1', PUBLIC_ORDER_INTAKE_ENABLED: 'false', PUBLIC_ORDER_DEMO: 'true' },
});
process.exitCode = result.status ?? 1;
