# ТОиР-справочник: правила работы с репозиторием

Офлайн-PWA для специалиста ТОиР и КИПиА: библиотека файлов, заметки, поиск фрагмента по вопросу своими словами. Отвечать на русском, терминология ТОиР и КИПиА.

## С чего начинать
- Текущее состояние и следующие шаги — `docs/peredacha-konteksta.md` (короткий).
- Как устроено то, что правишь, — нужный раздел `docs/ustrojstvo.md` (поисковик, распознавание, проверка, дизайн, экраны стенда). Целиком не читать.
- Курс и модель данных — `docs/instrukciya-proekta.md`. Предложение, которое меняет модель, называть прямо.
- Характеристики, коды ошибок и параметры настройки — только из загруженных документов, иначе «не проверено».

## Где что
```
poisk.html            прототип поиска по файлам (библиотека, распознавание, заметки, словарь)
js/search/engine.js   ядро поиска, без зависимостей; SYNONYMS_VERSION и стандартный словарь здесь
js/ocr/               распознавание: ocr.js, tess-worker.js, pp-worker.js; модели tesseract/, ppocr/
js/vendor/            ONNX Runtime Web 1.18.0 — без проверки на iPhone и в APK не менять
sw.js                 офлайн: VERSION (кэш приложения), OCR_CACHE (кэш моделей)
index.html, js/app.js, data/catalog.json, css/   каталог v1 (прежний курс)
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
- Проверка страницы в браузере в песочнице Claude: cdnjs закрыт, pdf.js подменять через Playwright route на pdfjs-dist 6.2 из /opt/npm-tools; service worker выключать (`serviceWorkers: 'block'`). Playwright: `PLAYWRIGHT=/opt/npm-tools/node_modules/playwright CHROME=/usr/bin/google-chrome`.
- Стенд распознавания: `node tools/ocr-stend/run.js --profiles scan200,photoHard --engines auto,tess,pp`.
- Код пользователю — целыми файлами с путём в репозитории.

## Ветки и PR
- Правки — в отдельной ветке `claude/<тема>` и PR в main. Вливает владелец: слияние из сессии Claude отклоняется. Удалять ветки и ставить теги из сессии нельзя (403) — ветки удаляет владелец.
- Документы при изменении обновлять в трёх местах: docs/ репозитория, проект Claude «C&I Reference», папка «ТОиР-справочник» на Google Диске.

## Артефакты
- Прототип поиска: slug 42acdce7-065e-4746-86a5-f980b7068afc. Пересборка: `node tools/artefakt.js > artefakt.html`, затем publish_files с одним файлом как index.html. Распознавание при сборке убирается (артефакт не отдаёт .onnx и .traineddata).
- Стенд экранов: slug f3f63ee5-fa44-4d4e-8552-680d19220ef6. Править, а не пересобирать: list_files / read_file, затем publish_files в режиме patch.
  - «Офлайн»: весь прототип в project/Lib.dc.html, остальные артборды — обёртки `<dc-import name="Lib" start="…">`. Стили только в атрибутах style; в `<helmet>` — лишь шрифт и `body{margin:0}`.
  - «Общая база»: Add*.dc.html — пять одинаковых файлов, кроме INIT и `<title>`; править Add.dc.html и размножать.
