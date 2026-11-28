# Phase 10B: Local transcription setup

Aether uses the official [whisper.cpp](https://github.com/ggml-org/whisper.cpp) command-line program and its English `base.en` model. Speech recognition runs locally on the CPU; no cloud service or GPU is required. Aether does not download the executable or model.

## 1. Build whisper.cpp

Install CMake and Visual Studio Build Tools with the **Desktop development with C++** workload. In PowerShell, clone and build the official whisper.cpp source:

```powershell
git clone https://github.com/ggml-org/whisper.cpp.git
Set-Location whisper.cpp
cmake -B build
cmake --build build --config Release
```

Find the resulting `whisper-cli.exe` (commonly under `build\bin\Release` or `build\bin`). Copy it and any runtime DLLs produced alongside it into Aether's Whisper setup folder.

## 2. Add the model

Download `ggml-base.en.bin` from the official [whisper.cpp model repository](https://huggingface.co/ggerganov/whisper.cpp/tree/main). It is about 142 MiB. The upstream SHA-1 for this file is:

```text
137c40403d78fd54d454da0f9bd998f78703390c
```

You can check the downloaded file in PowerShell with:

```powershell
Get-FileHash .\ggml-base.en.bin -Algorithm SHA1
```

Copy the file into the same Aether Whisper setup folder as `whisper-cli.exe`. Use **Open setup folder** in the transcription error shown after a recording; Aether creates and opens the fixed folder under its application data directory.

## Notes

- `base.en` is English-only. Its model file is about 142 MiB and its upstream CPU memory estimate is about 388 MiB.
- Recordings are converted to 16 kHz mono PCM WAV in memory, then written to a randomly named temporary directory only for the duration of transcription. Aether removes that directory after success, failure, or cancellation.
- Aether keeps the model and CLI in its app-data setup folder. It does not keep audio recordings or transcriptions there.
