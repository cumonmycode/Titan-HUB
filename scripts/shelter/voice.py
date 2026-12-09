"""Озвучка катастроф «Убежища»: текст для ведущего → живой голос (F5-TTS по образцу) + эффекты.

Всё окружение — на внешнем SSD (/Volumes/SSD/tts, см. env.sh там же):
    source /Volumes/SSD/tts/env.sh && source /Volumes/SSD/tts/venv/bin/activate
    python scripts/shelter/voice.py ref  /path/to/запись.m4a     # подготовить образец голоса
    python scripts/shelter/voice.py one  standard 0               # пробная катастрофа
    python scripts/shelter/voice.py all                            # все 300 (уже готовые пропускает)
    python scripts/shelter/voice.py fx   input.wav out.mp3         # только эффекты (подбор звука)

Готовые mp3 — /Volumes/SSD/tts/out/<колода>/<номер>.mp3; на сервер их кладут в
nginx/mafboard/site/voice/ (адрес и метку версии строит apps/api/.../shelter/voice.ts).
"""
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DECKS = ROOT / "apps/api/src/modules/mafboard/shelter/decks"
TTS = Path("/Volumes/SSD/tts")
OUT = TTS / "out"
REF_WAV = TTS / "ref/ref.wav"
MODEL = TTS / "models/F5TTS_v1_Base_v2/model_last_inference.safetensors"
VOCAB = TTS / "models/F5TTS_v1_Base/vocab.txt"

# Ровно этот текст ведущий читает в образце — модель сверяет запись с ним.
REF_TEXT = ("Внимание. Это не учебная тревога. Связь с внешним миром потеряна, запасы на исходе, "
            "а двери убежища закроются через несколько минут. Решайте быстро — места хватит не всем.")

INTRO_SEC = 2.2   # сирена и гул до первого слова
TAIL_SEC = 3.0    # хвост эха и гула после последнего
SPEED = 0.93      # чуть медленнее обычной речи — дикторская подача


def run(*args: str) -> None:
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def duration(path: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         check=True, capture_output=True, text=True).stdout
    return float(out.strip())


# ─── Образец голоса ─────────────────────────────────────────────────────────

def prepare_ref(src: str) -> None:
    """Запись с iPhone → моно 24 кГц, без гула и тишины по краям, не длиннее 15 с."""
    REF_WAV.parent.mkdir(parents=True, exist_ok=True)
    run("ffmpeg", "-y", "-i", src, "-ac", "1", "-ar", "24000",
        "-af", "highpass=f=70,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,"
               "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.3,areverse,"
               "loudnorm=I=-18:TP=-2,atrim=0:15",
        str(REF_WAV))
    print(f"образец: {REF_WAV} ({duration(REF_WAV):.1f} с)")


# ─── Текст ──────────────────────────────────────────────────────────────────

_accent = None


def stressed(text: str) -> str:
    """Ударения знаком + перед гласной: модель v2 обучена на такой разметке."""
    global _accent
    if _accent is None:
        from ruaccent import RUAccent
        _accent = RUAccent()
        _accent.load(omograph_model_size="turbo3.1", use_dictionary=True, tiny_mode=False)
    return _accent.process_all(text)


def script_of(card: dict) -> str:
    host = card["host"].strip()
    return f"{card['title']}. {host}"


# ─── Голос ──────────────────────────────────────────────────────────────────

_tts = None


def speak(text: str, wav: Path) -> None:
    global _tts
    if _tts is None:
        from f5_tts.api import F5TTS
        _tts = F5TTS(model="F5TTS_v1_Base", ckpt_file=str(MODEL), vocab_file=str(VOCAB), device="mps")
    _tts.infer(ref_file=str(REF_WAV), ref_text=stressed(REF_TEXT), gen_text=stressed(text),
               file_wave=str(wav), speed=SPEED, nfe_step=32, seed=7, remove_silence=False)


# ─── Эффекты ────────────────────────────────────────────────────────────────

def effects(voice: Path, mp3: Path) -> None:
    """Голос в бетонном бункере поверх низкого гула, ветра и далёкой сирены в начале."""
    total = INTRO_SEC + duration(voice) + TAIL_SEC
    t = f"{total:.2f}"
    graph = ";".join([
        # Голос: убрать низ, собрать динамику, эхо бетонного помещения.
        f"[0:a]aresample=44100,highpass=f=85,acompressor=threshold=-20dB:ratio=3:attack=8:release=120,"
        f"aecho=0.85:0.55:38|83|139:0.22|0.13|0.07,loudnorm=I=-16:TP=-1.5,adelay={int(INTRO_SEC * 1000)},"
        f"apad,atrim=0:{t},asplit=2[v][vkey]",
        # Гул: низкий тон с медленным «дыханием» и бурый шум под ним.
        f"aevalsrc='0.22*sin(2*PI*41*t)*(0.75+0.25*sin(2*PI*0.06*t))':s=44100:d={t}[drone]",
        f"anoisesrc=c=brown:a=0.6:r=44100:d={t},lowpass=f=120,volume=0.45[rumble]",
        # Ветер снаружи: розовый шум в узкой полосе, громкость гуляет.
        f"anoisesrc=c=pink:a=0.5:r=44100:d={t},bandpass=f=480:width_type=h:w=380,"
        f"volume='0.10+0.07*sin(2*PI*0.09*t)':eval=frame[wind]",
        # Сирена вдали: плавный вой, глухая и с длинным эхом, стихает к первым словам.
        f"aevalsrc='0.5*sin(2*PI*(640*t-(230/(2*PI*0.23))*cos(2*PI*0.23*t)))':s=44100:d=7,"
        f"highpass=f=350,lowpass=f=1800,aecho=0.8:0.7:220|470:0.35|0.2,"
        f"afade=t=in:d=0.8,afade=t=out:st=3.2:d=3.6,volume=0.16,apad,atrim=0:{t}[siren]",
        "[drone][rumble][wind][siren]amix=inputs=4:normalize=0,volume=0.55[bed]",
        # Под голосом фон приглушается сам.
        "[bed][vkey]sidechaincompress=threshold=0.04:ratio=6:attack=30:release=600[ducked]",
        f"[v][ducked]amix=inputs=2:normalize=0,afade=t=in:d=0.7,afade=t=out:st={total - 2.2:.2f}:d=2.2,"
        f"alimiter=limit=0.93[out]",
    ])
    mp3.parent.mkdir(parents=True, exist_ok=True)
    run("ffmpeg", "-y", "-i", str(voice), "-filter_complex", graph, "-map", "[out]",
        "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "96k", str(mp3))


# ─── Колоды ─────────────────────────────────────────────────────────────────

def catastrophes(deck: str) -> list:
    return json.loads((DECKS / f"{deck}.json").read_text(encoding="utf-8"))["cards"]["CATASTROPHE"]


def render(deck: str, index: int, force: bool = False) -> Path:
    mp3 = OUT / deck / f"{index}.mp3"
    if mp3.exists() and not force:
        return mp3
    card = catastrophes(deck)[index]
    wav = TTS / "tmp" / f"{deck}-{index}.wav"
    wav.parent.mkdir(parents=True, exist_ok=True)
    speak(script_of(card), wav)
    effects(wav, mp3)
    wav.unlink(missing_ok=True)
    return mp3


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else "all"
    if cmd == "ref":
        prepare_ref(sys.argv[2])
    elif cmd == "fx":
        effects(Path(sys.argv[2]), Path(sys.argv[3]))
    elif cmd == "one":
        print(render(sys.argv[2], int(sys.argv[3]), force=True))
    elif cmd == "all":
        if not REF_WAV.exists():
            sys.exit("нет образца голоса: сначала  voice.py ref <запись>")
        for deck in ("standard", "adult"):
            cards = catastrophes(deck)
            for i in range(len(cards)):
                mp3 = render(deck, i)
                print(f"{deck} {i + 1}/{len(cards)} {mp3.name}", flush=True)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
    main()
