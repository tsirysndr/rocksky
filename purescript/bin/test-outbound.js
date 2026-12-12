import {spawnSync} from 'node:child_process';
const result = spawnSync(process.execPath, ['--test', 'api/test/outbound.test.js'], {stdio: 'inherit'});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
