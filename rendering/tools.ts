import {execFile} from 'node:child_process';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';

const execute = promisify(execFile);

export async function runTool(tool: string, args: string[], maxBuffer = 8 * 1024 * 1024) {
  const env={...minimalEnvironment(tmpdir()),PATH:process.env.PATH};
  return execute(tool, args, {env,encoding: 'utf8', windowsHide: true, maxBuffer, timeout: 120000});
}

export function browserPath() {
  const configured = process.env.VEOX_CHROME_PATH ?? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  if (configured) {
    if (!existsSync(configured)) throw new Error('Configured Chromium executable does not exist.');
    return configured;
  }
  const installed = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ].find(candidate => existsSync(candidate));
  if (!installed) throw new Error('Install Chrome or set VEOX_CHROME_PATH.');
  return installed;
}

export function minimalEnvironment(scratch: string) {
  const clean: Record<string, string> = {TEMP: scratch, TMP: scratch, TMPDIR: scratch};
  for (const name of ['SystemRoot', 'WINDIR', 'LANG']) {
    const value = process.env[name];
    if (value) clean[name] = value;
  }
  return clean;
}

export async function mediaTool(name: 'ffmpeg' | 'ffprobe') {
  const variable = name === 'ffmpeg' ? 'VEOX_FFMPEG_PATH' : 'VEOX_FFPROBE_PATH';
  const configured = process.env[variable];
  if (configured) {
    if (!existsSync(configured)) throw new Error(variable + ' must name an existing executable.');
    return configured;
  }
  if (process.platform !== 'win32') return name;
  const root = process.env.SystemRoot;
  if (!root) throw new Error('Windows system root is unavailable.');
  try {
    const result = await runTool(join(root, 'System32', 'where.exe'), [name + '.exe']);
    const found = result.stdout.trim().split(/\r?\n/).find(candidate => existsSync(candidate));
    if (found) return found;
  } catch {
    // Present one setup error whether the command was absent or could not be located.
  }
  throw new Error('Install ' + name + ' or set ' + variable + '.');
}
