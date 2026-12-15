import {execFile} from 'node:child_process';
import {join} from 'node:path';
import {rootDir} from '../config.ts';

export interface SpeechProvider {
  name: string;
  transcribe(pcm: Buffer): Promise<string>;
}

// Only bounded mono 16-bit PCM goes to stdin. No command line contains user text or audio.
export const windowsSpeech: SpeechProvider = {
  name: 'Windows Speech · en-US',
  async transcribe(pcm) {
    const root = process.env.SystemRoot;
    if (process.platform !== 'win32' || !root) throw new Error('Windows speech unavailable.');
    const exe = join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    return new Promise<string>((resolve, reject) => {
      const child = execFile(exe, ['-NoProfile','-NonInteractive','-File',join(rootDir,'scripts/transcribe.ps1')], {
        windowsHide: true, timeout: 40000, maxBuffer: 32768, encoding: 'utf8',
        env: {SystemRoot: root, WINDIR: root, USERPROFILE: process.env.USERPROFILE,
          TEMP: process.env.TEMP, TMP: process.env.TMP, APPDATA: process.env.APPDATA, LOCALAPPDATA: process.env.LOCALAPPDATA},
      }, (error, stdout) => error ? reject(error) : resolve(stdout.trim()));
      child.stdin!.on('error', reject);
      child.stdin!.end(pcm);
    });
  },
};
