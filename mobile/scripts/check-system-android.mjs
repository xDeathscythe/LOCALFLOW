// Run after prebuild in the Android job. This task also compiles XML resources.
import { spawnSync } from 'node:child_process';
const windows = process.platform === 'win32';
const result = spawnSync(windows ? 'gradlew.bat' : './gradlew', [':localflow-system:assembleDebug', '--max-workers=2'], {
  cwd: new URL('../android/', import.meta.url), stdio: 'inherit', shell: windows,
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
