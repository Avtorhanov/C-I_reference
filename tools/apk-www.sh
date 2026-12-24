#!/usr/bin/env bash
# Веб-часть справочника → android/app/src/main/assets для сборки APK (запускает .github/workflows/apk.yml).
# www/  — index.html, css, fonts, js (с моделями распознавания и pdf.js), icons; pdfjs/ — копия js/pdfjs для моста /pdfjs/ (MainActivity).
# Запуск из корня репозитория: bash tools/apk-www.sh
set -euo pipefail
cd "$(dirname "$0")/.."
A=android/app/src/main/assets
rm -rf "$A/www" "$A/pdfjs"
mkdir -p "$A/www/js" "$A/pdfjs"
cp index.html manifest.webmanifest "$A/www/"
cp -r css icons fonts "$A/www/"
cp js/biblioteka.js js/spravochnik.js js/princip.js "$A/www/js/"
cp -r js/search js/ocr js/vendor js/pdfjs "$A/www/js/"
cp js/pdfjs/pdf.min.js js/pdfjs/pdf.worker.min.js "$A/pdfjs/"
du -sh "$A/www" "$A/pdfjs"
