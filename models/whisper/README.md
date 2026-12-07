# Bundled Whisper models

Run `npm run models:stage` before creating an offline Windows build. It validates the `large-v3` snapshot in `models/whisper/large-v3`. Its
weights occupy about 3.1 GB and stay outside Git. The Windows installer and the
full macOS release ship this model. On a Mac, `scripts/build-macos.sh` stages it
automatically: it reuses the copy an installed LocalFlow downloaded, otherwise
downloads it, and verifies the files against Hugging Face.

Each folder needs `config.json`, `model.bin`, `preprocessor_config.json`,
`tokenizer.json` and `vocabulary.json`. After `npm run setup:python`, a
Windows build machine can download the public snapshot from the repository root:

```powershell
.\.venv\Scripts\python.exe -c "from faster_whisper.utils import download_model; download_model('large-v3', output_dir='models/whisper/large-v3')"
```

If the files already exist
elsewhere, `scripts/stage-whisper-models.ps1 -SourceRoot <directory>` copies and
validates this folder layout. Source development can instead download models on
first use into `runtime/models/whisper`; that cache is not the offline bundle layout.
