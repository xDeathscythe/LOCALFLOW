# Third-party notices

LocalFlow's original code is released under the [MIT license](LICENSE). This
does not replace the licenses of dependencies, fonts, model weights or voices.

## Meeting speaker separation

The Windows and macOS packages include the unmodified [WeSpeaker VoxCeleb ResNet34 ONNX model](https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34/tree/ff1ac5bca8ef11e90662b879aa923979e0bd277b)
from the WeSpeaker project under the [Apache License 2.0](licenses/wespeaker-Apache-2.0.txt).

## Adapted Niwa modules and skills

The local agent modules were adapted from the project owner's Niwa Code 0.3.1.
See [provenance](host/niwa/PROVENANCE.md). Its upstream notices credit
[Hermes Agent](https://github.com/NousResearch/hermes-agent) and
[T3 Code](https://github.com/pingdotgg/t3code) for bounded adapted functionality.
Their MIT notices are preserved in [licenses](licenses/).

The bundled systematic-debugging, simplify-code and grounded-research skills
retain individual source URLs in `host/niwa/profiles/niwa/skills.json`.
They adapt Hermes Agent revision `68518c1f9bca11d9f5dbdf59ecf7e024cce057ba`.
Systematic debugging also credits [obra/superpowers](https://github.com/obra/superpowers).
The upstream MIT notices are included. The remaining bundled skills are Niwa originals.
Neither Hermes' runtime nor Niwa Code's Pi execution loop is included.

## Hairline Riffle

The Notes folder illustration adapts [Hairline](https://github.com/lucasmarkes/hairline)
revision `846d9a32dfa0167da57b59ecd236b13457ae5195`, copyright 2026 Lucas Marques.
Its SVG geometry and animation core retain the [MIT license](licenses/hairline.txt).
LocalFlow adds real folder entries, captions, navigation and multiple trays.

## cloudflared

The packages for Windows and macOS include
[cloudflared](https://github.com/cloudflare/cloudflared) 2026.11.1 under the
[Apache License 2.0](licenses/cloudflared-Apache-2.0.txt), copyright Cloudflare, Inc.
It is used unmodified for the tunnel of Remote Notes and the sync between your own
computers, and runs only while one of them is on. Version and SHA-256 are pinned in
`scripts/stage-cloudflared.cjs`; the program itself is not part of this repository.

The springs of the notch follow the island of [Veylit](https://veylit.app), under the
[MIT license](licenses/veylit.txt).

## Code formatters

"Tidy code" in code blocks uses, only when a language is tidied for the first time and only on this computer:
[prettier](https://prettier.io) with [@prettier/plugin-php](https://github.com/prettier/plugin-php) and
[prettier-plugin-rust](https://github.com/jinxdash/prettier-plugin-rust) (with prettier 2.8.8 under the name
`prettier2`), [sql-formatter](https://github.com/sql-formatter-org/sql-formatter),
[xml-formatter](https://github.com/chrisbottin/xml-formatter) and the WebAssembly builds of clang-format, Ruff,
gofmt, shfmt and zig fmt by [wasm-fmt](https://github.com/wasm-fmt). Their npm notices travel with the packages
(`scripts/stage-dependency-notices.cjs`); the notices of the upstream projects inside the WebAssembly files are in
[licenses/code-formatters.txt](licenses/code-formatters.txt). clang-format is part of LLVM (Apache License 2.0 with
LLVM Exceptions). The grammars in `src/components/notes/blocks/code-grammars.ts` and the TOML formatter are LocalFlow's own.

## Manrope

The Manrope fonts in `src/assets/fonts` and the design prototype retain the
[SIL Open Font License 1.1](licenses/manrope-OFL.txt), copyright 2018 The Manrope
Project Authors. They are not relicensed under MIT.

## Dependencies and optional model downloads

JavaScript dependency versions are pinned in `package-lock.json`; Rust versions
are pinned in `src-tauri/Cargo.lock`. The portable package preserves collected
dependency notices under `licenses/dependencies`, including compiled UI and Rust
components. Installed Node/Python packages retain their own notices. Node 24.12.0's
complete upstream notice is in `licenses/node-24.12.0-LICENSE.txt`.
Python dependencies are listed in `backend/requirements.txt`, `tts/requirements`
and `build/windows-mcp-requirements.txt`. Codex, Windows MCP and local inference
engines retain their upstream terms. The system WebView2 runtime is provided by
Microsoft; Electron is not included.

Model weights, reference recordings and third-party executables are not part of
this source release. Download and redistribution terms belong to their publishers;
in particular, do not treat the XTTS-v2 model as MIT-licensed. `tts/manifest.json`
records model sources and checksums, not a grant to redistribute them. Supply your
own authorized voice references when preparing a full offline distribution.

## Portable Windows components

NVIDIA CUDA 12 and cuDNN 9 runtime libraries retain NVIDIA's proprietary terms;
they are not covered by LocalFlow's MIT license. See the
[CUDA license](https://docs.nvidia.com/cuda/eula/index.html) and
[cuDNN license](https://docs.nvidia.com/deeplearning/cudnn/backend/latest/reference/eula.html).
The graphics driver is provided by NVIDIA and must already be installed on the target PC.

The standard Windows package includes Whisper large-v3 in CTranslate2 format from
[SYSTRAN](https://huggingface.co/Systran/faster-whisper-large-v3), based on
[OpenAI Whisper](https://github.com/openai/whisper), under MIT. Other models are
optional downloads and retain their publishers' terms.

The official Microsoft Visual C++ x64 Redistributable is included under Microsoft's
terms. Its Microsoft signature is verified before packaging. Source, version and
SHA-256 are recorded in `runtime/prerequisites/vc-runtime.json`; see
[Microsoft's redistribution guidance](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files).

Piper 1.4.2 runs as a separate Python process under GPL-3.0-or-later. Its license
is included in the packaged `piper_tts-1.4.2.dist-info/licenses/COPYING`.
The corresponding source and build instructions are available at
[Piper v1.4.2](https://github.com/OHF-voice/piper1-gpl/tree/v1.4.2), including its
eSpeak NG build dependency. Source archive:
https://github.com/OHF-voice/piper1-gpl/archive/refs/tags/v1.4.2.tar.gz.

The optional en_US-kristin-medium voice was trained by Bryce Beattie using
LibriVox recordings. The publisher's [model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/kristin/medium/MODEL_CARD)
identifies the training dataset as public domain. Personal voice references and
XTTS/OmniVoice weights are excluded from the standard package.

The emoji names and search words in `src/assets/emoji.json` come from
[emojibase-data 18.0.0](https://github.com/milesj/emojibase), Copyright (c) 2017-2019 Miles Johnson, under MIT.

## Phone app

Icon paths in `mobile/src/ui/icon-paths.ts` come from [Lucide](https://lucide.dev/license)
(ISC). Manrope in `mobile/assets/fonts` is used under the SIL Open Font License
(`mobile/assets/fonts/OFL.txt`). The QR code on the Phone page is drawn with
[uqr](https://github.com/unjs/uqr) (MIT).
