# ТОиР-справочник: правила работы с репозиторием

Офлайн-PWA для специалиста ТОиР и КИПиА: библиотека файлов, заметки, поиск фрагмента по вопросу своими словами. Отвечать на русском, терминология ТОиР и КИПиА.

## С чего начинать
- Текущее состояние и следующие шаги — `docs/peredacha-konteksta.md` (короткий).
- Как устроено то, что правишь, — нужный раздел `docs/ustrojstvo.md` (поисковик, распознавание, проверка, дизайн, экраны стенда). Целиком не читать.
- Курс и модель данных — `docs/instrukciya-proekta.md`. Предложение, которое меняет модель, называть прямо.
- Характеристики, коды ошибок и параметры настройки — только из загруженных документов, иначе «не проверено».

## Где что
```
index.html            справочник — одно приложение: разделы, приборы, материалы, поиск с подсказками, просмотр, страница на весь экран
js/biblioteka.js      ядро библиотеки без интерфейса: IndexedDB toir-poisk, чтение PDF/фото/текста, очередь распознавания, словарь, выгрузка
js/spravochnik.js     интерфейс справочника; css/app.css — его оформление
poisk.html            стенд поиска одной страницей (та же база); на нём tools/vygruzka.js и tools/artefakt.js — DOM не ломать
android/              APK: WebView + мост window.ToirAndroid (файлы и папки без копии, /saf?u=…); ключ android/toir.keystore не менять
.github/workflows/apk.yml, tools/apk-www.sh   сборка APK в GitHub Actions → выпуск apk-<ветка>
3d.html               3D-стенд: прибор по шаблону формы (js/model3d/: viewer.js, signal.js, stend.js, shablony/*.json — перепадчик, датчик давления, УЗ, вихревой и тепловой расходомеры, газоанализатор, pribory/*.json; sim/ — расчёт и панель «Работа» для не-перепадчиков); вид, конструкция, подписи к рисункам и числа по документу — js/model3d/analiz.js (localStorage toir-3d-modeli, 3d.html?model=<id>; рисунки — toir-3d-pics-<id>, Biblioteka.docPictures); three.js r170 — js/vendor/three; проверка расчёта — node tests/model3d.mjs
js/search/engine.js   ядро поиска, без зависимостей; SYNONYMS_VERSION и стандартный словарь здесь
js/ocr/               распознавание: ocr.js, tess-worker.js, pp-worker.js; модели tesseract/, ppocr/
js/vendor/            ONNX Runtime Web 1.18.0 — без проверки на iPhone и в APK не менять
js/pdfjs/, fonts/     pdf.js 3.11.174 и шрифты IBM Plex — локально, без сети
sw.js                 офлайн: VERSION (кэш приложения), OCR_CACHE (кэш моделей)
proverka-fajlov.html  тестовая страница доступа к файлам
tests/                наборы вопросов, библиотеки, check.js, vse.js, эталон itog/
tools/artefakt.js     сборка одностраничного артефакта поиска
tools/vygruzka.js     выгрузка библиотеки из poisk.html без телефона (Playwright), слияние выгрузок
tools/ocr-stend/      стенд распознавания (Playwright)
docs/                 документы проекта, карточки приборов
```
Тяжёлые файлы (~38 МБ моделей в js/ocr и js/vendor) не открывать и не грепать: `grep -r --exclude-dir=tesseract --exclude-dir=ppocr --exclude-dir=vendor`.

## Проверка поиска
- После любой правки движка или словаря: `node tests/vse.js` — итоги по наборам и что стало лучше/хуже против `tests/itog/`. Код выхода 1, если что-то ухудшилось. Наборы по реальным руководствам (газоанализаторы, «Библиотека ТОиР» и её контрольный) идут, если выгрузки лежат в `tests/vygruzki/` (в .gitignore), иначе пропускаются.
- Правка принята → `node tests/vse.js --save` и закоммитить `tests/itog/` вместе с правкой.
- Разобрать промахи набора: `node tests/check.js --lib <библиотека> --q <вопросы> -v`. Три уровня: раздел (строка «Итого»), страница, абзац; `--engine` — другой движок, `--syn` — свой словарь.
- Выгрузка без телефона: `node tools/vygruzka.js --out файл.json <папка с PDF>` (`--bez-ocr`, `--slit a.json b.json [tests/fixtures/obekt.js]`, `--imya`). PDF и выгрузки — только вне репозитория.
- Газоанализаторы, «Библиотека ТОиР» и FNIRSI — только по выгрузке библиотеки (руководств в репозитории нет): `node tests/check.js --lib vygruzka.json --q tests/voprosy-gazoanalizatory.json`. Отчёт — docs/proverka-poiska-biblioteka-toir.md.
- Словарь не подгонять под контрольные наборы (`*-kontrol.json`). Стандартный словарь: старые строки не менять, только дописывать новые и повышать `SYNONYMS_VERSION`.

## Изменения приложения
- Изменил файлы приложения — увеличить `VERSION` в sw.js; заменил модели — ещё `OCR_CACHE`.
- Без сети: pdf.js 3.11.174 — js/pdfjs/, шрифты IBM Plex — fonts/ + css/fonts.css (с 17.12, toir-v17). Внешних CDN и Google Fonts в приложении нет — не добавлять.
- Проверка страницы в браузере в песочнице Claude: pdf.js берётся из js/pdfjs, подмена не нужна; service worker выключать (`serviceWorkers: 'block'`). Playwright: `/opt/node-tools/node_modules/playwright` (или `PLAYWRIGHT=…`), `chromium.launch()` без параметров.
- Стенд распознавания: `node tools/ocr-stend/run.js --profiles scan200,photoHard --engines auto,tess,pp`.
- Чтение PDF и очередь распознавания есть в двух местах: js/biblioteka.js (приложение) и poisk.html (стенд). Правишь одно — перенеси в другое.
- Проверка приложения в Playwright: те же правила; окно 390×844, isMobile, hasTouch. tools/vygruzka.js по-прежнему подставляет pdfjs-dist 6.2 (PDFJS=<папка>), если он есть.
- APK локально не собрать (нет Android SDK и сети): пушить ветку и смотреть сборку через `gh api repos/Avtorhanov/C-I_reference/actions/runs?branch=<ветка>`; скачать APK — `gh api -H "Accept: application/octet-stream" repos/…/releases/assets/<id>` (gh release download не работает). Мост ToirAndroid в Playwright имитируется через addInitScript, /saf — своим сервером.
- Код пользователю — целыми файлами с путём в репозитории.

## Ветки и PR
- Правки — в отдельной ветке `claude/<тема>` и PR в main. Вливает владелец: слияние из сессии Claude отклоняется. Удалять ветки и ставить теги из сессии нельзя (403) — ветки удаляет владелец.
- Документы при изменении обновлять в трёх местах: docs/ репозитория, проект Claude «C&I Reference», папка «ТОиР-справочник» на Google Диске.

## Артефакты
- Прототип поиска: slug 42acdce7-065e-4746-86a5-f980b7068afc. Пересборка с распознаванием: `node tools/artefakt.js --ocr <папка>`, затем publish_files всех файлов папки (13 шт., ~45 МБ) с их путями. Модели (.onnx, .traineddata) артефакт не отдаёт — сборщик кладёт их текстом base64 (*.b64.txt). Без `--ocr` — одна страница без распознавания.
- Стенд экранов: slug f3f63ee5-fa44-4d4e-8552-680d19220ef6. Править, а не пересобирать: list_files / read_file, затем publish_files в режиме patch.
  - «Офлайн»: весь прототип в project/Lib.dc.html, остальные артборды — обёртки `<dc-import name="Lib" start="…">`. Стили только в атрибутах style; в `<helmet>` — лишь шрифт и `body{margin:0}`.
  - «Общая база»: Add*.dc.html — пять одинаковых файлов, кроме INIT и `<title>`; править Add.dc.html и размножать.
