"""Downloads are explicit; unavailable or failed choices never change the saved model."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import sys, os
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import model_downloads as downloads
import worker
from huggingface_hub.errors import LocalEntryNotFoundError

with TemporaryDirectory() as folder, patch('faster_whisper.utils.download_model') as fetch:
    fetch.side_effect = LocalEntryNotFoundError('not cached')
    assert not downloads.model_available('small', folder, folder)
    assert fetch.call_args.kwargs['local_files_only'] is True
    fetch.reset_mock(); fetch.side_effect = None
    fetch.return_value = folder
    assert not downloads.model_available('small', folder, folder), 'Incomplete cached models must not trigger implicit tokenizer downloads'
    fetch.reset_mock()
    downloads.resolve_model('small', folder, folder, download=True)
    assert fetch.call_args.kwargs == {'output_dir': str(Path(folder)/'small')}
    fetch.reset_mock()
    model=Path(folder)/'large-v3'; model.mkdir()
    for name in ('model.bin','config.json','tokenizer.json'): (model/name).touch()
    assert downloads.model_available('large-v3',folder,folder)
    fetch.assert_not_called()
    try: downloads.resolve_model('auto',folder,folder,download=True)
    except ValueError: pass
    else: raise AssertionError('Automatic model selection must be removed')

with patch.dict(os.environ, {'LOCALFLOW_WHISPER_MODEL':'large-v3'}), patch.object(worker,'warmup_model',side_effect=RuntimeError('load failed')):
    try: worker.configure_model('test',{'model':'small'})
    except RuntimeError: pass
    else: raise AssertionError('failure ignored')
    assert os.environ['LOCALFLOW_WHISPER_MODEL']=='large-v3'
print('EXPLICIT_DOWNLOAD_OFFLINE_CACHE_AND_FAILED_SELECTION_OK')

# Check both the call and the options read later by the lazy decoder.
from types import SimpleNamespace
from unittest.mock import Mock

for setting, expected in (("", 150), ("250", 250)):
    with patch.dict(os.environ, {"LOCALFLOW_WHISPER_VAD_SPEECH_PAD_MS": setting,
                                 "LOCALFLOW_WHISPER_VAD_FILTER": "true"}), patch.object(worker, "emit"):
        model = Mock()
        model.transcribe.return_value = (iter([]), None)
        worker.run_whisper_transcription("test", model, Path(__file__), "auto")
        assert model.transcribe.call_args.kwargs["vad_parameters"]["speech_pad_ms"] == expected
        with patch("bilingual.transcribe", return_value=([], None)) as mixed:
            worker.run_whisper_transcription("test", model, Path(__file__), "sr-en")
            assert mixed.call_args.args[-1] == expected

for detected in ('sr', 'en', 'ja'):
    for language in ('auto', detected):
        options = SimpleNamespace(initial_prompt=None)
        info = SimpleNamespace(language=detected, transcription_options=options)
        model = Mock()
        model.transcribe.return_value = ((options.initial_prompt for _ in range(1)), info)
        with patch.object(worker, 'emit'), patch.dict(os.environ, {'LOCALFLOW_WHISPER_VAD_FILTER':'false'}):
            segments, _, _ = worker.run_whisper_transcription('test', model, Path('speech.wav'), language)
        model.transcribe.assert_called_once()
        args = model.transcribe.call_args.kwargs
        assert args['language'] == (None if language == 'auto' else language)
        assert args.get('initial_prompt') is None and next(segments) is None
        assert args['task'] == 'transcribe' and not args['condition_on_previous_text']
        assert args['vad_filter'] is False
        assert args['no_repeat_ngram_size'] > 0 and args['repetition_penalty'] > 1
assert worker.normalize_transcript_text('Ђак чита.', 'auto', 'sr') == 'Đak čita.'
assert worker.normalize_transcript_text('Ђак чита.', 'sr') == 'Đak čita.'
print('PROMPT_FREE_TRANSCRIPTION_OK: dictation and files, manual and detected languages, Serbian Latin')


# A weak first guess must not determine the whole recording or select a third language.
import numpy as np
import bilingual

model = Mock()
model.detect_language.side_effect = [
    ("hr", .36, [("hr", .36), ("en", .21), ("sr", .01)]),
    ("hr", .90, [("hr", .90), ("sr", .08), ("en", .01)]),
    ("en", .98, [("en", .98)]),
    ("sr", .99, [("sr", .99)]),
]
calls = []
def decode(audio, **kwargs):
    calls.append(kwargs["language"])
    assert kwargs["task"] == "transcribe" and kwargs["beam_size"] >= 3
    assert not kwargs["condition_on_previous_text"] and not kwargs.get("initial_prompt")
    text, score = next(readings)
    return iter([SimpleNamespace(start=0, end=1, text=text, tokens=[1, 2], avg_logprob=score)]), None

readings = iter([("wrong", -.9), ("One", -.2), ("Ђак", -.1), ("bad", -.8), ("again", -.2), ("чита", -.1)])
model.transcribe.side_effect = decode
rate = bilingual.RATE
with patch.object(worker, "load_whisper_model", return_value=model), patch.object(worker, "emit"), \
     patch("faster_whisper.audio.decode_audio", return_value=np.zeros(20 * rate)), \
     patch("faster_whisper.vad.get_speech_timestamps", return_value=[
         {"start": i * rate, "end": (i + 4) * rate} for i in (0, 5, 10, 15)]):
    result = worker.transcribe_audio("mixed", __file__, "sr-en")
    assert result["text"] == "One Đak again čita" and result["language"] == "sr-en"
    assert [s["start"] for s in result["segments"]] == [0, 5, 10, 15]
    assert result["duration"] == 20 and calls == ["sr", "en", "sr", "en", "sr", "sr"]
    with patch("faster_whisper.vad.get_speech_timestamps", return_value=[]):
        assert worker.transcribe_audio("silent", __file__, "sr-en")["text"] == ""
print("BILINGUAL_DICTATION_OK: language changes, weak guesses, scores, timestamps and silence")
