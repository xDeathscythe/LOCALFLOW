import { spawn } from 'node:child_process';
import { detectAll } from 'tinyld';

// Only fixed commands run. The notice travels over stdin as plain text, including quotes and newlines.
function run(file, args, input, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { windowsHide: true, signal, stdio: ['pipe', 'pipe', 'ignore'] });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', data => { output += data; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(output) : reject(new Error('System speech failed.')));
    child.stdin.on('error', reject);
    child.stdin.end(input);
  });
}

const windowsSpeech = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $request = [Console]::In.ReadToEnd() | ConvertFrom-Json
  $voice = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq $request.language } | Select-Object -First 1
  if ($voice) { $s.SelectVoice($voice.VoiceInfo.Name) }
  $s.Speak([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($request.text)))
} finally { $s.Dispose() }`;

export async function systemSpeech(text, language, signal, platform = process.platform, execute = run) {
  if (platform === 'win32') {
    return execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', windowsSpeech],
      JSON.stringify({ language, text: Buffer.from(text).toString('base64') }), signal);
  }
  const voices = await execute('/usr/bin/say', ['-v', '?'], '', signal);
  signal.throwIfAborted();
  const voice = voices.split('\n').map(line => line.match(/^(.+?)\s+([a-z]{2,3})[_-]\S+\s+#/i)).find(match => match && match[2] === language);
  return execute('/usr/bin/say', [...(voice ? ['-v', voice[1]] : []), '-f', '-'], text, signal);
}

const xtts = new Set('en es fr de it pt pl tr ru nl cs ar zh ja hu ko hi'.split(' '));
export async function speakNotice(text, signal, model, createVoice, fallback = systemSpeech) {
  signal.throwIfAborted();
  const [guess] = detectAll(text);
  // Short English notices such as “Recording in progress” have very little statistical evidence.
  const language = !guess || (guess.accuracy < 0.15 && /\b(recording|recorded|transcribing)\b/i.test(text)) ? 'en' : guess.lang;
  const voice = createVoice(language);
  const available = voice.inspect().options.filter(option => option.available).map(option => option.id);
  const engine = [model, 'piper', 'omnivoice', 'xtts'].find(id => available.includes(id) &&
    (id === 'omnivoice' || (id === 'xtts' ? xtts.has(language) : language === 'en')));
  if (engine) {
    const cancel = () => voice.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try { await voice.speak(engine, text); return; }
    catch { signal.throwIfAborted(); }
    finally { signal.removeEventListener('abort', cancel); voice.stop(); }
  }
  signal.throwIfAborted();
  await fallback(text, language, signal);
}
