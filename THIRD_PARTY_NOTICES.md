# Third-party notices

LocalFlow's original code is released under the [MIT license](LICENSE). This
does not replace the licenses of dependencies, fonts, model weights or voices.

## Adapted Niwa modules and skills

The local agent modules were adapted from the project owner's Niwa Code 0.3.1.
See [provenance](electron/niwa/PROVENANCE.md). Its upstream notices credit
[Hermes Agent](https://github.com/NousResearch/hermes-agent) and
[T3 Code](https://github.com/pingdotgg/t3code) for bounded adapted functionality.
Their MIT notices are preserved in [licenses](licenses/).

The bundled systematic-debugging, simplify-code and grounded-research skills
retain individual source URLs in `electron/niwa/profiles/niwa/skills.json`.
They adapt Hermes Agent revision `68518c1f9bca11d9f5dbdf59ecf7e024cce057ba`.
Systematic debugging also credits [obra/superpowers](https://github.com/obra/superpowers).
The upstream MIT notices are included. The remaining bundled skills are Niwa originals.
Neither Hermes' runtime nor Niwa Code's Pi execution loop is included.

## Account sync

Account sign-in and the computer-to-computer channel in `electron/sync` and
`src/account` follow Niwa Code's account linking (Clerk sign-in, account tickets,
signed sessions and sealed frames). The sync transport follows the transfer rules of
[T3 Code](https://github.com/pingdotgg/t3code): one writer per stream, snapshot then
cursor-resumed deltas, batched frames with an acknowledgement window, and compression
of large frames. No T3 Code source file is copied; its MIT notice is in
[licenses](licenses/t3code-MIT.txt).

The macOS and Windows installers include
[cloudflared](https://github.com/cloudflare/cloudflared) 2026.11.1 under the
[Apache License 2.0](licenses/cloudflared-Apache-2.0.txt), copyright Cloudflare, Inc.
It is used unmodified for Cloudflare quick tunnels when account sync is on. Its
version and SHA-256 are pinned in `scripts/stage-cloudflared.cjs`.

## Manrope

The Manrope fonts in `src/assets/fonts` and the design prototype retain the
[SIL Open Font License 1.1](licenses/manrope-OFL.txt), copyright 2018 The Manrope
Project Authors. They are not relicensed under MIT.

## Dependencies and optional model downloads

JavaScript dependency versions are pinned in `package-lock.json`; their licenses
remain in the installed packages. Python dependencies are listed in
`backend/requirements.txt`, `tts/requirements` and `build/windows-mcp-requirements.txt`.
Electron, Chromium, Codex, Windows MCP and local inference engines retain their
respective upstream notices. Preserve these when distributing a compiled application.

Model weights, reference recordings and third-party executables are not part of
this source release. Download and redistribution terms belong to their publishers;
in particular, do not treat the XTTS-v2 model as MIT-licensed. `tts/manifest.json`
records model sources and checksums, not a grant to redistribute them. Supply your
own authorized voice references when preparing a full offline distribution.

## Windows installer components

NVIDIA CUDA 12 and cuDNN 9 runtime libraries retain NVIDIA's proprietary terms;
they are not covered by LocalFlow's MIT license. See the
[CUDA license](https://docs.nvidia.com/cuda/eula/index.html) and
[cuDNN license](https://docs.nvidia.com/deeplearning/cudnn/backend/latest/reference/eula.html).
The graphics driver is provided by NVIDIA and must already be installed on the target PC.

The standard Windows installer and the full macOS release include the CTranslate2 conversion of
[Whisper large-v3](https://huggingface.co/Systran/faster-whisper-large-v3),
based on [OpenAI Whisper](https://github.com/openai/whisper), under MIT. Its
license is included in [licenses](licenses/whisper-MIT.txt).
The multilingual Base and Small CTranslate2 models are provided by
[SYSTRAN](https://huggingface.co/Systran), also under MIT.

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

The bundled en_US-kristin-medium voice was trained by Bryce Beattie using
LibriVox recordings. The publisher's [model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/kristin/medium/MODEL_CARD)
identifies the training dataset as public domain. Personal voice references and
XTTS/OmniVoice weights are excluded from the standard installer.
