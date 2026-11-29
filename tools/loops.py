"""
Machine Deck · scene loops (29 Nov 2026)

Turns source footage into the short, seamless, silent loops a deck scene
plays, plus the poster the scene shows before (and instead of) the video.

For every clip and every size it writes, into media/:
  <name>-<size>.av1.webm   AV1, for browsers that decode it
  <name>-<size>.mp4        H.264, for everyone else (faststart)
  <name>-<size>.webp       the loop's first frame: the scene's photograph

What happens to each clip:
  - one segment is kept (start, length) and its end dissolves into its
    beginning (fade seconds), so the loop has no visible jump;
  - 24 fps, no audio track;
  - one grade for the whole site, so stock from different cameras looks
    like one shoot (and a stronger one where a clip fights the palette);
  - cropped to the shape of the frame it fills, around a focus point
    (sm: phones, lg: wide screens), so no pixels travel that are never seen.

Run:  python tools/loops.py [name ...]      (all clips when none given)
Needs ffmpeg with libx264, libaom-av1 and libwebp: set FFMPEG, or it uses
the copy from ffmpeg-static found below.
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "media" / "_source"
OUT = ROOT / "media"
FFMPEG = os.environ.get("FFMPEG") or shutil.which("ffmpeg") or r"C:\Trabalhos Serios\SpeedySilence\apresentacao\node_modules\ffmpeg-static\ffmpeg.exe"

FPS = 24
GRADES = {
    "none": "null",
    # a touch warmer and softer: the site's porcelain and polish palette
    "warm": "eq=saturation=0.92:contrast=1.03,colorbalance=rm=0.03:bm=-0.03:rh=0.02:bh=-0.03",
    # the studio clip is lit blue: pull it down to a quiet slate
    "slate": "eq=saturation=0.66:contrast=1.04,colorbalance=rs=0.10:gs=0.02:bs=-0.14:rm=0.08:bm=-0.12:rh=0.05:bh=-0.06",
}

# size: (width, height, (focus x, focus y)), focus as a fraction of the source frame
CLIPS = {
    "cover":     dict(src="cover.mp4",           start=0.0, length=6.0, fade=0.8, grade="warm",
                      sizes={"sm": (720, 720, (0.5, 0.52)), "lg": (1080, 1080, (0.5, 0.52))}),
    "nails":     dict(src="nails.mp4",           start=1.0, length=8.0, fade=0.8, grade="warm",
                      sizes={"sm": (720, 720, (0.5, 0.52)), "lg": (1080, 1080, (0.5, 0.52))}),
    "lashes":    dict(src="lashes-portrait.mp4", start=0.0, length=6.0, fade=0.8, grade="warm",
                      sizes={"sm": (720, 1200, (0.5, 0.32))}),
    # sunlit, grainy and always moving: smaller and a little more compressed
    "lashes-w":  dict(src="lashes-wide.mp4",     start=4.0, length=8.0, fade=0.8, grade="none",
                      sizes={"lg": (1600, 800, (0.5, 0.45))}, crf={"x264": 29, "av1": 41}),
    "studio":    dict(src="studio.mp4",          start=0.0, length=6.4, fade=0.8, grade="slate",
                      sizes={"sm": (720, 720, (0.40, 0.5)), "lg": (1080, 1080, (0.40, 0.5))}),
    "academy":   dict(src="academy.mp4",         start=2.0, length=8.0, fade=0.8, grade="warm",
                      sizes={"sm": (720, 720, (0.5, 0.56)), "lg": (1080, 1080, (0.5, 0.56))}),
}
CRF = {"sm": {"x264": 27, "av1": 38}, "lg": {"x264": 27, "av1": 36}}


def probe(path):
    """Width and height of the first video stream (ffmpeg -i, no ffprobe needed)."""
    info = subprocess.run([FFMPEG, "-hide_banner", "-i", str(path)], capture_output=True, text=True).stderr
    for line in info.splitlines():
        if "Video:" in line:
            for part in line.split(","):
                part = part.strip().split(" ")[0]
                if "x" in part and part.replace("x", "").isdigit():
                    w, h = part.split("x")
                    return int(w), int(h)
    raise SystemExit(f"could not read the size of {path}")


def graph(clip, w, h, focus, sw, sh):
    """Segment, grade, crop to the frame, and dissolve the end into the start."""
    # whole frames only: the dissolve must land exactly on the loop's last frame
    s = clip["start"]
    length = round(clip["length"] * FPS) / FPS
    fade = round(clip["fade"] * FPS) / FPS
    ramp = fade - 1 / FPS   # fully the start by the last frame, so the next frame continues it
    scale = max(w / sw, h / sh)
    cw, ch = round(sw * scale / 2) * 2, round(sh * scale / 2) * 2
    x = min(max(round(focus[0] * cw - w / 2), 0), cw - w)
    y = min(max(round(focus[1] * ch - h / 2), 0), ch - h)
    return (
        f"[0:v]trim=start={s}:end={s + length + fade},setpts=PTS-STARTPTS,fps={FPS},"
        f"{GRADES[clip['grade']]},scale={cw}:{ch}:flags=lanczos,crop={w}:{h}:{x}:{y},setsar=1,split[a][b];"
        f"[a]trim=start={fade}:end={length + fade},setpts=PTS-STARTPTS[main];"
        f"[b]trim=start=0:end={fade},setpts=PTS-STARTPTS,format=yuva420p,"
        f"fade=t=in:st=0:d={ramp:.5f}:alpha=1,tpad=stop_mode=clone:stop_duration=1,"
        f"setpts=PTS+{length - fade:.5f}/TB[tail];"
        f"[main][tail]overlay=eof_action=repeat,format=yuv420p[out]"
    )


def run(args):
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def build(name):
    clip = CLIPS[name]
    src = SRC / clip["src"]
    sw, sh = probe(src)
    base = name.split("-")[0]
    for size, (w, h, focus) in clip["sizes"].items():
        fg = graph(clip, w, h, focus, sw, sh)
        stem = OUT / f"{base}-{size}"
        common = ["-i", str(src), "-filter_complex", fg, "-map", "[out]", "-an", "-t", str(clip["length"])]
        crf = {**CRF[size], **clip.get("crf", {})}
        run([*common, "-c:v", "libx264", "-preset", "slow", "-crf", str(crf["x264"]), "-profile:v", "high",
             "-pix_fmt", "yuv420p", "-g", str(FPS * 2), "-movflags", "+faststart", f"{stem}.mp4"])
        run([*common, "-c:v", "libaom-av1", "-crf", str(crf["av1"]), "-b:v", "0", "-cpu-used", "5",
             "-row-mt", "1", "-tiles", "2x2", "-pix_fmt", "yuv420p", "-g", str(FPS * 4), f"{stem}.av1.webm"])
        run(["-i", f"{stem}.mp4", "-frames:v", "1", "-c:v", "libwebp", "-quality", "80", f"{stem}.webp"])
        sizes = ", ".join(f"{p.name} {p.stat().st_size // 1024} KB" for p in
                          (Path(f"{stem}.av1.webm"), Path(f"{stem}.mp4"), Path(f"{stem}.webp")))
        print(f"{base}-{size}: {w}x{h}, {clip['length']} s loop · {sizes}", flush=True)


if __name__ == "__main__":
    names = sys.argv[1:] or list(CLIPS)
    for n in names:
        build(n)
