#!/usr/bin/env bash
# Веб-часть справочника → android/app/src/main/assets для сборки APK (запускает .github/workflows/apk.yml).
# www/  — index.html, css, js (с моделями распознавания), icons; pdfjs/ — pdf.js 3.11.174 с cdnjs, чтобы APK работал без сети.
# Запуск из корня репозитория: bash tools/apk-www.sh
set -euo pipefail
cd "$(dirname "$0")/.."
A=android/app/src/main/assets
rm -rf "$A/www" "$A/pdfjs"
mkdir -p "$A/www/js" "$A/pdfjs"
cp index.html 3d.html manifest.webmanifest "$A/www/"
cp -r css icons "$A/www/"
cp js/biblioteka.js js/spravochnik.js "$A/www/js/"
cp -r js/search js/ocr js/vendor js/model3d "$A/www/js/"
PDFJS=https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174
curl -fsSL --retry 3 -o "$A/pdfjs/pdf.min.js" "$PDFJS/pdf.min.js"
curl -fsSL --retry 3 -o "$A/pdfjs/pdf.worker.min.js" "$PDFJS/pdf.worker.min.js"
du -sh "$A/www" "$A/pdfjs"
