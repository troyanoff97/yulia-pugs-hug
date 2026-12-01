#!/usr/bin/env python3
"""Render Silero speech for the film. Only the finished MP3s are served."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

import imageio_ffmpeg
import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[1]
VOICE_DIR = ROOT / "public/audio/voice"
MANIFEST = ROOT / "src/data/voices.json"
RATE = 24000
MODEL_SHA256 = "04cc9b1d08ce38bcaa9d02c488d80d3e6806d17f7eaa7c95982f36a3cbf50b2e"
SPEAKERS = {"bublik": "aidar", "ugolyok": "eugene"}
# TTS-only marks select Russian stress and disambiguate words from the film.
STRESSES = {
    "Юленька": "+Юленька", "зая": "з+ая", "Пуська": "П+уська",
    "писька": "п+иська", "скучает": "скуч+ает", "охренительно": "охрен+ительно",
    "подстрахую": "подстрах+ую", "обхожусь": "обхож+усь",
    "далеко": "далек+о", "дорога.": "дорог+а.", "Ей первой": "Ей п+ервой",
    "хвост запятой": "хвост запят+ой", "выдали": "в+ыдали",
    "проветриваешь": "пров+етриваешь", "подержим": "под+ержим",
    "издалека": "издалек+а", "жопа": "ж+опа", "мы пришли поржать": "мы пришл+и порж+ать",
    "большое сердце": "больш+ое с+ердце",
}


def dialogue(story):
    for scene in story["scenes"]:
        yield from scene["lines"]
        interaction = scene.get("interaction", {})
        for choice in interaction.get("choices", []):
            yield from choice["lines"]
        yield from interaction.get("completionLines", [])


def prepare(model, line):
    text = line["text"]
    for word, accented in STRESSES.items():
        text = text.replace(word, accented)
    torch.manual_seed(int(hashlib.sha256(line["id"].encode()).hexdigest()[:8], 16))
    samples = model.apply_tts(text=text, speaker=SPEAKERS[line["speaker"]], sample_rate=RATE)
    audio = samples.detach().cpu().numpy().copy()
    active = np.flatnonzero(np.abs(audio) > 0.007)
    if not len(active):
        raise ValueError(f"Silent generation for {line['id']}")
    audio = audio[max(0, active[0] - 960):min(len(audio), active[-1] + 1930)]

    quiet_scene = line["id"].startswith(("s06", "s07", "s08", "s04_quiet"))
    grumpy = line["speaker"] == "ugolyok"
    pitch = 0.954 if grumpy else 1.016
    pace = (0.94 if grumpy else 0.93) if quiet_scene else (1.035 if grumpy else 1.01)
    # Keep the warm ending intelligible on a small speaker.
    voiced = audio[np.abs(audio) > 0.019]
    rms = max(0.002, float(np.sqrt(np.mean(voiced ** 2))))
    audio *= min((0.123 if quiet_scene else 0.143) / rms, 0.86 / np.max(np.abs(audio)))
    filt = f"highpass=f=60,asetrate={round(RATE*pitch)},aresample={RATE},atempo={pace/pitch:.4f}"
    return audio.astype("<f4").tobytes(), filt


def encode(model, line):
    path = VOICE_DIR / (line["id"] + ".mp3")
    ffmpeg = [imageio_ffmpeg.get_ffmpeg_exe(), "-nostdin", "-hide_banner", "-loglevel", "error"]
    audio, filters = prepare(model, line)
    with tempfile.TemporaryDirectory(dir=VOICE_DIR) as tmp:
        output = Path(tmp) / path.name
        subprocess.run(ffmpeg + ["-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "pipe:0",
                                 "-af", filters, "-c:a", "libmp3lame", "-b:a", "80k", str(output)],
                       input=audio, check=True)
        pcm = subprocess.check_output(ffmpeg + ["-i", str(output), "-f", "f32le", "-ar", str(RATE),
                                                "-ac", "1", "pipe:1"])
        decoded = np.frombuffer(pcm, dtype="<f4")
        block = RATE // 20
        padded = np.pad(decoded, (0, (-len(decoded)) % block))
        rms = np.sqrt(np.mean(padded.reshape(-1, block)**2, axis=1))
        full = max(float(np.percentile(rms, 93)), 0.02)
        envelope = np.round(np.clip(rms / full, 0, 1), 2).tolist()
        if not len(decoded) or not np.all(np.isfinite(decoded)) or max(envelope) < 0.2:
            raise ValueError(f"Invalid decoded MP3 for {line['id']}")
        output.replace(path)
    return {"duration": round(len(decoded)/RATE, 4), "envelope": [round(x, 2) for x in envelope]}


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--model", type=Path, required=True, help="Official v5_6_ru.pt, see AUDIO.md")
    args.add_argument("--line", action="append", default=[], help="Render one ID (repeatable)")
    options = args.parse_args()
    if hashlib.sha256(options.model.read_bytes()).hexdigest() != MODEL_SHA256:
        args.error("The supplied model must match the published v5_6_ru snapshot used for this film.")
    story = json.loads((ROOT / "src/data/story.json").read_text())
    lines = list(dialogue(story))
    ids = {line["id"] for line in lines}
    if not set(options.line) <= ids or len(lines) != len(ids):
        args.error("Unknown or duplicated line IDs")
    torch.set_num_threads(2)
    torch.set_num_interop_threads(1)
    model = torch.package.PackageImporter(str(options.model)).load_pickle("tts_models", "model")
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    VOICE_DIR.mkdir(parents=True, exist_ok=True)
    for line in lines:
        if options.line and line["id"] not in options.line:
            continue
        with torch.inference_mode():
            manifest[line["id"]] = encode(model, line)
        print(line["id"], manifest[line["id"]]["duration"], flush=True)
    temp = MANIFEST.with_suffix(".json.tmp")
    temp.write_text(json.dumps({k:v for k,v in manifest.items() if k in ids}, separators=(",", ":"))+"\n")
    temp.replace(MANIFEST)


if __name__ == "__main__":
    main()
