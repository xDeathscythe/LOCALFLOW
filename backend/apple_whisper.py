"""Greedy Whisper on Metal. Keep faster-whisper's audio, prompts, VAD and segment logic.

The tensors are the selected model.bin's fused CTranslate2 projections. Reading them
in place avoids a conversion cache or a second download. See ctranslate2/specs/
model_spec.py::_serialize. Unknown formats go through the regular runtime.
"""
from dataclasses import dataclass, field
import json
import logging
import math
import struct
from pathlib import Path
from types import SimpleNamespace

import mlx.core as mx
import mlx.nn as nn
import numpy as np
import tokenizers
from faster_whisper import WhisperModel
from faster_whisper.feature_extractor import FeatureExtractor
from faster_whisper.tokenizer import Tokenizer

from host_cleanup import check_cancelled
from whisper_runtime import MetalError


def weights(path):
    result = {}
    with path.open("rb") as stream:
        def number(fmt):
            return struct.unpack("<" + fmt, stream.read(struct.calcsize("<" + fmt)))[0]

        def name():
            return stream.read(number("H"))[:-1].decode()

        if number("I") != 6 or name() != "WhisperSpec" or number("I") != 3:
            raise ValueError("Unknown Whisper format")
        for _ in range(number("I")):
            key = name()
            shape = tuple(number("I") for _ in range(number("B")))
            kind, size = number("B"), number("I")
            if not shape:
                stream.seek(size, 1)
                continue
            dtype = {0: np.float32, 4: np.float16}[kind]
            if math.prod(shape) * np.dtype(dtype).itemsize != size:
                raise ValueError("Invalid tensor length")
            data = np.fromfile(stream, dtype=dtype, count=math.prod(shape)).reshape(shape)
            result[key] = mx.array(data, dtype=mx.float16)
        for _ in range(number("I")):
            alias, key = name(), name()
            if key in result:
                result[alias] = result[key]
    return result


def metal_operation(operation):
    def run(*args, **kwargs):
        try:
            return operation(*args, **kwargs)
        except Exception as error:
            check_cancelled()
            raise MetalError(operation.__name__) from error
    return run


class AppleWhisper(WhisperModel):
    def __init__(self, source):
        # Set up the same front end as faster-whisper 1.2.1 without loading CPU weights.
        self.logger = logging.getLogger("faster_whisper")
        self.hf_tokenizer = tokenizers.Tokenizer.from_file(str(Path(source) / "tokenizer.json"))
        self.feat_kwargs = self._get_feature_kwargs(source)
        self.feature_extractor = FeatureExtractor(**self.feat_kwargs)
        self.input_stride = 2
        self.num_samples_per_token = self.feature_extractor.hop_length * self.input_stride
        self.frames_per_second = self.feature_extractor.sampling_rate // self.feature_extractor.hop_length
        self.tokens_per_second = self.frames_per_second // self.input_stride
        self.time_precision = 1 / self.tokens_per_second
        self.max_length = 448
        self.model = MetalModel(Path(source), self.hf_tokenizer)

    def encode(self, features):
        return self.model.encode(features)


@dataclass
class Encoded:
    # Audio keys and values are identical for language detection and transcription.
    # The window owns them, so neither they nor the recording survive the request.
    features: mx.array
    projections: dict = field(default_factory=dict)


class MetalModel:
    device = "metal"
    compute_type = "float16"
    is_multilingual = True

    def __init__(self, source, tokenizer):
        if not mx.metal.is_available():
            raise RuntimeError("Metal is unavailable")
        mx.set_cache_limit(256 * 1024**2)
        self.w = weights(source / "model.bin")
        self.layers = {}
        for side in ("encoder", "decoder"):
            count = sum(key.startswith(side + "/layer_") and key.endswith("/ffn/linear_0/weight") for key in self.w)
            if count == 0:
                raise ValueError("Missing Whisper layers")
            self.layers[side] = [f"{side}/layer_{i}" for i in range(count)]
        self.tokenizer = Tokenizer(tokenizer, True, task="transcribe", language="en")
        config = json.loads((source / "config.json").read_text())
        self.languages = config.get("lang_ids") or list(range(self.tokenizer.sot + 1, self.tokenizer.translate))
        self.language_tokens = [tokenizer.id_to_token(i) for i in self.languages]

    def norm(self, x, path):
        return mx.fast.layer_norm(x, self.w[path + "/layer_norm/gamma"], self.w[path + "/layer_norm/beta"], 1e-5)

    def linear(self, x, path):
        return mx.addmm(self.w[path + "/bias"], x, self.w[path + "/weight"].T)

    def attention(self, x, path, cache=None, audio=None):
        y = self.norm(x, path)
        if audio is None:
            q, k, v = mx.split(self.linear(y, path + "/linear_0"), 3, axis=-1)
            if cache is not None and path in cache:
                old_k, old_v = cache[path]
                k, v = mx.concatenate([old_k, k], 1), mx.concatenate([old_v, v], 1)
            out = path + "/linear_1"
        else:
            q = self.linear(y, path + "/linear_0")
            if path not in audio.projections:
                audio.projections[path] = mx.split(self.linear(audio.features, path + "/linear_1"), 2, axis=-1)
            k, v = audio.projections[path]
            out = path + "/linear_2"
        if cache is not None and audio is None:
            cache[path] = k, v
        mask = "causal" if cache is not None and audio is None and q.shape[1] > 1 else None

        def heads(a):
            return a.reshape(*a.shape[:2], -1, 64).transpose(0, 2, 1, 3)

        attended = mx.fast.scaled_dot_product_attention(heads(q), heads(k), heads(v), scale=0.125, mask=mask)
        return x + self.linear(attended.transpose(0, 2, 1, 3).reshape(x.shape), out)

    def block(self, x, path, cache=None, audio=None):
        x = self.attention(x, path + "/self_attention", cache)
        if audio is not None:
            x = self.attention(x, path + "/attention", cache, audio)
        path += "/ffn"
        y = nn.gelu(self.linear(self.norm(x, path), path + "/linear_0"))
        return x + self.linear(y, path + "/linear_1")

    @metal_operation
    def encode(self, features):
        x = mx.array(features[None] if features.ndim == 2 else features, dtype=mx.float16)
        x = x.transpose(0, 2, 1)
        for stride in (1, 2):
            path = f"encoder/conv{stride}"
            kernel = self.w[path + "/weight"].transpose(0, 2, 1)
            x = nn.gelu(mx.conv1d(x, kernel, stride=stride, padding=1) + self.w[path + "/bias"])
        x = x + self.w["encoder/position_encodings/encodings"][:x.shape[1]]
        for path in self.layers["encoder"]:
            x = self.block(x, path)
        return Encoded(self.norm(x, "encoder"))

    def decode(self, audio, tokens, offset, cache):
        x = self.w["decoder/embeddings/weight"][mx.array(tokens)]
        x = x + self.w["decoder/position_encodings/encodings"][offset:offset + x.shape[1]]
        for path in self.layers["decoder"]:
            x = self.block(x, path, cache, audio)
        return (self.norm(x, "decoder") @ self.w["decoder/projection/weight"].T).astype(mx.float32)

    @metal_operation
    def detect_language(self, audio):
        logits = self.decode(audio, [[self.tokenizer.sot]] * audio.features.shape[0], 0, {})
        probs = mx.softmax(logits[:, 0, self.languages], axis=-1).tolist()
        return [sorted(zip(self.language_tokens, row), key=lambda p: -p[1]) for row in probs]

    @metal_operation
    def generate(self, audio, prompts, *, max_length, suppress_tokens, max_initial_timestamp_index,
                 beam_size, no_repeat_ngram_size=0, repetition_penalty=1, **options):
        if len(prompts) != 1 or beam_size != 1:
            raise ValueError("Expected one greedy decode")
        tokenizer = self.tokenizer
        prompt = prompts[0]
        cache, tokens, score = {}, [], 0.0
        logits = self.decode(audio, prompts, 0, cache)
        silence = mx.softmax(logits[0, prompt.index(tokenizer.sot)])[tokenizer.no_speech].item()
        while len(prompt) + len(tokens) < max_length:
            check_cancelled()
            scores = np.array(logits[0, -1], copy=True)
            scores[list(suppress_tokens)] = -np.inf
            if tokens and repetition_penalty != 1:
                seen = scores[tokens]
                scores[tokens] = np.where(seen < 0, seen * repetition_penalty, seen / repetition_penalty)
            if no_repeat_ngram_size == 3 and len(tokens) >= 2:
                for i in range(2, len(tokens)):
                    if tokens[i-2:i] == tokens[-2:]:
                        scores[tokens[i]] = -np.inf
            apply_timestamps(scores, tokens, tokenizer, max_initial_timestamp_index)
            token = int(scores.argmax())
            score -= math.log(float(np.exp(scores - scores[token]).sum()))
            if token == tokenizer.eot:
                break
            tokens.append(token)
            if len(prompt) + len(tokens) < max_length:
                logits = self.decode(audio, [[token]], len(prompt) + len(tokens) - 1, cache)
        return [SimpleNamespace(sequences_ids=[tokens], scores=[score / max(1, len(tokens))], no_speech_prob=silence)]


def apply_timestamps(scores, tokens, tokenizer, limit):
    """Whisper timestamp pairs, monotonic boundaries and total timestamp probability."""
    first = tokenizer.timestamp_begin
    scores[tokenizer.no_timestamps] = -np.inf
    if not tokens:
        scores[:first] = -np.inf
        scores[first + limit + 1:] = -np.inf
        return
    previous = next((t for t in reversed(tokens) if t >= first), None)
    if tokens[-1] >= first and len(tokens) > 1 and tokens[-2] < first:
        scores[:tokenizer.eot] = -np.inf
        scores[first:tokens[-1]] = -np.inf
    elif tokens[-1] >= first:
        scores[first:] = -np.inf
        return
    elif previous is not None:
        scores[first:previous + 1] = -np.inf
    best = scores.max()
    if np.exp(scores[first:] - best).sum() > np.exp(scores[:first].max() - best):
        scores[:first] = -np.inf
