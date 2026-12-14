#!/usr/bin/env bash
# Gera o vídeo do topo de Natal (desktop/tablet) e a imagem "poster" a partir do
# vídeo oficial da campanha (assets-src/hero/natal/video-natal-original.mp4, 1920x1080, 8 s).
#  - loop sem emenda: os últimos 0,75 s se fundem no início (o vídeo final tem 7,25 s)
#  - H.264 (MP4) toca em todos os navegadores (Safari iOS/macOS, Chrome, Edge, Firefox)
#    e o WebM/VP9 não ficou menor para este vídeo, então só o MP4 é publicado
#  - sem áudio, +faststart (começa a tocar antes de terminar de baixar)
#  - poster = primeiro quadro do vídeo final (sem "pulo" quando o vídeo começa)
# Uso: bash scripts/natal-video.sh
set -euo pipefail
SRC=assets-src/hero/natal/video-natal-original.mp4
OUT=public/hero/natal
mkdir -p "$OUT"
ffmpeg -v error -y -i "$SRC" -filter_complex \
  "[0:v]trim=0.75:8,setpts=PTS-STARTPTS[a];[0:v]trim=0:0.75,setpts=PTS-STARTPTS[b];[a][b]xfade=transition=fade:duration=0.75:offset=6.5,format=yuv420p[v]" \
  -map "[v]" -an -c:v libx264 -preset veryslow -crf 28 -tune film -profile:v high -level 4.1 \
  -pix_fmt yuv420p -movflags +faststart -r 24 "$OUT/video-1080.mp4"
TMP=$(mktemp -d)
ffmpeg -v error -y -i "$OUT/video-1080.mp4" -frames:v 1 "$TMP/poster.png"
python3 - "$TMP/poster.png" "$OUT" <<'PY'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
for w in (1920, 1280):
    x = im if w == 1920 else im.resize((w, w * 9 // 16), Image.LANCZOS)
    x.save(f"{sys.argv[2]}/poster-{w}.avif", "AVIF", quality=68)
    x.save(f"{sys.argv[2]}/poster-{w}.webp", "WEBP", quality=82, method=6)
PY
rm -rf "$TMP"
ls -la "$OUT"/video-1080.mp4 "$OUT"/poster-*
