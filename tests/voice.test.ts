import {signIn} from './sign-in.ts';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {browserPath} from '../rendering/tools.ts';
import {readConfig} from '../server/config.ts';
import type {Project} from '../shared/projects.ts';

test('Windows synthetic voice through Chrome recording and correction into a 360-frame project',
  {skip:process.platform !== 'win32',timeout:75000}, async () => {
    const folder = await mkdtemp(join(tmpdir(),'veox-speech-'));
    const file = join(folder,'voice.wav');
    try {
      const wav = execFileSync('powershell.exe',['-NoProfile','-Command',`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$audio = New-Object System.IO.MemoryStream
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SetOutputToWaveStream($audio)
$s.Speak("Create a video about the water cycle for children.")
$s.SetOutputToNull()
$audio.WriteTo([Console]::OpenStandardOutput())
$s.Dispose()`],{windowsHide:true,maxBuffer:2000000});
      await writeFile(file,wav);
      const browser = await chromium.launch({executablePath:browserPath(),chromiumSandbox:true,
        args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+file+'%noloop']});
      try {
        const page = await browser.newPage({viewport:{width:1150,height:760}});
        const origin = readConfig().origin;
        const button = (name: string) => page.getByRole('button',{name,exact:true});
        await signIn(page.request);
        await page.goto(origin+'/#classic');
        await button('Record a voice prompt').click();
        await button('Start recording').click();
        await button('Stop recording').waitFor();
        // Include the full synthetic phrase and trailing silence.
        await page.waitForTimeout(4800);
        await button('Stop recording').click();
        await button('Transcribe').click();
        const field = page.getByLabel('Review transcript');
        const heard = await field.inputValue();
        assert.match(heard,/water cycle/i);
        console.log('Synthetic speech recognized:',heard);
        const captures = process.env.VEOX_CREATIVE_SHOTS;
        if (captures) await page.screenshot({path:join(captures,'stage-05-voice.png')});
        const corrected = 'Explain the water cycle for children in 12 seconds.';
        await field.fill(corrected);
        const saved = page.waitForResponse(r => r.url().endsWith('/api/storyboards'));
        await button('Create storyboard').click();
        const res = await saved;
        assert.equal(res.status(),201);
        const project = await res.json() as Project;
        try {
          assert.deepEqual(project.creative?.instruction,{prompt:corrected,source:'voice'});
          assert.equal(project.creative?.timeline.totalFrames,360);
        } finally {
          await page.request.delete(origin+'/api/projects/'+project.id,{headers:{'X-VeoX-Request':'1'}});
        }
      } finally {await browser.close();}
    } finally {await rm(folder,{recursive:true,force:true,maxRetries:2});}
  });
