export async function createAudioRecording(onStream: (stream: MediaStream) => void, forPaste: boolean, background = false) {
  const record = window.localflow.backgroundDictation;
  if (background && record) {
    const id = await record();
    if (typeof id !== "number") throw new Error("Could not start dictation.");
    let stop!: (discard?: boolean) => void;
    const complete = new Promise<string>((resolve, reject) => {
      let stopped = false;
      stop = (discard = false) => {
        if (stopped) return;
        stopped = true;
        void record(id, discard).then(path => {
          if (typeof path === "string") resolve(path);
          else reject(new Error("Dictation cancelled."));
        }, reject);
      };
    });
    void complete.catch(() => {});
    return { complete, stop };
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  try {
    // Windows browsers classify pasted .webm files as video, even with only an audio track.
    const mimeType = "audio/mp4;codecs=mp4a.40.2";
    const recorder = new MediaRecorder(stream, forPaste && MediaRecorder.isTypeSupported(mimeType) ? { mimeType } : {});
    const chunks: BlobPart[] = [];
    const complete = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { stream.getTracks().forEach((track) => track.stop()); reject(new Error("Audio recording failed")); };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        chunks.length = 0;
        if (blob.size) resolve(blob);
        else reject(new Error("Recording did not contain audio data. Check the selected microphone and system permissions."));
      };
    });
    // Cancellation may precede the caller awaiting the completed recording.
    void complete.catch(() => {});
    recorder.start(100);
    onStream(stream);
    return {
      complete,
      stop: () => { if (recorder.state !== "inactive") recorder.stop(); },
    };
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw error;
  }
}

export type AudioRecording = Awaited<ReturnType<typeof createAudioRecording>>;
