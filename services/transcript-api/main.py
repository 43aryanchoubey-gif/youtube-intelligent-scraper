import re
import subprocess
import json
import glob
import os
from fastapi import FastAPI, HTTPException, Header
from youtube_transcript_api import YouTubeTranscriptApi

app = FastAPI()
API_SECRET = os.environ.get("API_SECRET", "")


def _clean(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def _via_transcript_api(video_id: str) -> dict:
    transcript_list = YouTubeTranscriptApi.list_transcripts(video_id)

    # Prefer English; fall back to first available then auto-translate
    try:
        transcript = transcript_list.find_transcript(["en", "en-US", "en-GB"])
    except Exception:
        transcripts = list(transcript_list)
        if not transcripts:
            raise RuntimeError("No transcripts available")
        transcript = transcripts[0]

    entries = transcript.fetch()
    text = _clean(" ".join(e["text"] for e in entries))
    return {"text": text, "language": transcript.language_code}


def _via_ytdlp(video_id: str) -> dict:
    tmp_prefix = f"/tmp/{video_id}"
    cmd = [
        "yt-dlp",
        "--skip-download",
        "--write-auto-subs",
        "--write-subs",
        "--sub-lang", "en.*,en",
        "--sub-format", "json3",
        "--no-playlist",
        "-o", tmp_prefix,
        f"https://www.youtube.com/watch?v={video_id}",
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=60)

    files = glob.glob(f"{tmp_prefix}*.json3")
    if not files:
        raise RuntimeError(
            f"yt-dlp produced no subtitle file.\nstdout: {result.stdout[-500:]}\nstderr: {result.stderr[-500:]}"
        )

    with open(files[0]) as f:
        data = json.load(f)

    segments: list[str] = []
    for event in data.get("events", []):
        for seg in event.get("segs", []):
            chunk = seg.get("utf8", "").replace("\n", " ").strip()
            if chunk:
                segments.append(chunk)

    # Clean up temp files
    for fp in files:
        try:
            os.remove(fp)
        except OSError:
            pass

    text = _clean(" ".join(segments))
    if not text:
        raise RuntimeError("yt-dlp downloaded subtitles but text was empty")
    return {"text": text, "language": "en"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/transcript/{video_id}")
def get_transcript(video_id: str, x_api_secret: str = Header(default="")):
    if API_SECRET and x_api_secret != API_SECRET:
        raise HTTPException(status_code=401, detail="Unauthorised")

    error_log: list[str] = []

    # 1. Try youtube-transcript-api (fast, no subprocess)
    try:
        result = _via_transcript_api(video_id)
        result["word_count"] = len(result["text"].split())
        result["source"] = "transcript-api"
        return result
    except Exception as e:
        error_log.append(f"transcript-api: {e}")

    # 2. Fallback: yt-dlp (handles PO tokens, slower but very reliable)
    try:
        result = _via_ytdlp(video_id)
        result["word_count"] = len(result["text"].split())
        result["source"] = "yt-dlp"
        return result
    except Exception as e:
        error_log.append(f"yt-dlp: {e}")

    raise HTTPException(
        status_code=404,
        detail=f"Could not fetch transcript. Errors: {'; '.join(error_log)}",
    )
