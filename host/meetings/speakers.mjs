import { execFile } from 'node:child_process';
import { join } from 'node:path';
import runtime from '../runtime-config.cjs';

// Separate from the hot transcription worker. No names, microphone samples or transcript text are needed.
export function separateSpeakers(files, signal) {
  const python = runtime.resolvePython(), cwd = runtime.resourcesRoot();
  return new Promise((resolve, reject) => {
    const child = execFile(python.command, [...python.args, join(cwd, 'backend/meeting_speakers.py')], {
      cwd, signal, windowsHide: true, maxBuffer: 16 * 1024 * 1024, timeout: 60 * 60_000,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', OPENBLAS_NUM_THREADS: '1', VECLIB_MAXIMUM_THREADS: '1' },
    }, (error, output) => {
      if (error) return reject(new Error('Could not separate speakers. Check the local speech installation and the saved audio.'));
      try { resolve(JSON.parse(output)); } catch { reject(new Error('Could not read the speaker times.')); }
    });
    child.stdin.on('error', () => {}); // An early exit is reported by the callback.
    child.stdin.end(JSON.stringify(files));
  });
}

export function remoteFiles(session) {
  const paths = new Set(), files = [];
  for (const { source, path, startMs, imported } of session.chunks) {
    if (source !== 'remote' || paths.has(path)) continue;
    paths.add(path);
    files.push({ path, startMs: imported ? 0 : startMs });
  }
  return files;
}

// Match before stitching paragraphs. One recognizer segment can cover several voices. Without
// word times, keep its exact words and mark an ambiguous attribution instead of inventing a split.
export function labelSpeakers(segments, session) {
  const { speakerTurns, speakerNames, speakerMerges } = session;
  if (!speakerTurns) return segments;
  let first = 0;
  return segments.map(segment => {
    if (segment.source !== 'remote') return segment;
    while (first < speakerTurns.length && speakerTurns[first][1] <= segment.startMs) first++;
    const amounts = new Map();
    let total = 0;
    for (let i = first; i < speakerTurns.length && speakerTurns[i][0] < segment.endMs; i++) {
      const [start, end, number] = speakerTurns[i];
      const ms = Math.max(0, Math.min(end, segment.endMs) - Math.max(start, segment.startMs));
      total += ms;
      if (number) amounts.set(number, (amounts.get(number) || 0) + ms);
    }
    const [number, ms] = [...amounts].sort((a, b) => b[1] - a[1])[0] || [];
    if (!number || ms < 200 || ms < total * 0.75) return { ...segment, speakerUncertain: true };
    const speakerId = speakerMerges?.[number] || number;
    return { ...segment, speakerId, speaker: speakerNames?.[speakerId] || `Speaker ${speakerId}`, originalSpeaker: number };
  });
}

export function editSpeaker(session, { speakerId, name, mergeInto }) {
  const known = number => Number.isInteger(number) && !session.speakerMerges?.[number] && session.speakerTurns?.some(turn => turn[2] === number);
  if (!known(speakerId)) throw new Error('Choose an existing speaker.');
  if (mergeInto !== undefined) {
    if (!known(mergeInto) || mergeInto === speakerId) throw new Error('Choose a different speaker.');
    const merges = session.speakerMerges ||= {};
    for (const key of Object.keys(merges)) if (merges[key] === speakerId) merges[key] = mergeInto;
    merges[speakerId] = mergeInto;
    if (session.speakerNames) delete session.speakerNames[speakerId];
  } else {
    if (typeof name !== 'string' || name.length > 80 || /[\r\n]/.test(name)) throw new Error('Use a name of up to 80 characters.');
    session.speakerNames = { ...session.speakerNames, [speakerId]: name.trim() };
  }
}

// Resolve references each time the summary is read. A rename or a merge needs no account,
// network round trip or rewrite of the original evidence and supporting quotes.
export function renderSpeakerReferences(summary, session) {
  if (!summary || !session?.speakerTurns) return summary;
  const known = new Set(session.speakerTurns.map(turn => turn[2]));
  const render = text => text.replace(/\[\[voice-(\d+)\]\]/g, (_, digits) => {
    const number = Number(digits);
    if (!known.has(number)) return 'Speaker unclear';
    const speaker = session.speakerMerges?.[number] || number;
    return session.speakerNames?.[speaker] || `Speaker ${speaker}`;
  });
  for (const section of ['overview', 'keyPoints', 'decisions', 'actions', 'openQuestions', 'nextSteps']) {
    for (const point of summary[section] || []) {
      const text = render(point.text);
      if (section === 'actions' && text !== point.text) point.templateText = point.text;
      point.text = text;
    }
  }
  for (const topic of summary.topics || []) {
    topic.title = render(topic.title);
    for (const point of topic.points) point.text = render(point.text);
  }
  return summary;
}
