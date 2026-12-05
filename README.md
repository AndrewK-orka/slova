# Слова на тарілці

Українська гра в складання слів для Telegram (Mini App). На розписній тарілці лежать букви:
проводиш пальцем по буквах і складаєш слова, які заповнюють кросворд.

- 315 рівнів від 4 до 8 букв, «Слово дня» з серією днів
- безкоштовні підказки без обмежень і реклами
- великі букви (три розміри), звуки, вібрація в Telegram
- прогрес зберігається в хмарі Telegram, поза Telegram — у браузері

## Файли

- `index.html`, `app.js` — гра
- `levels.json` — рівні, згенеровані скриптом
- `tools/build-levels.mjs` — генератор рівнів; `tools/blocklist.txt` — слова, вручну виключені з кросвордів

## Як перегенерувати рівні

Потрібні [dict_uk](https://github.com/brown-uk/dict_uk) (`data/dict/base.lst`, `data/sem/noun.csv`) і частоти
іменників з UberText 2.0 (`ubertext_freq.csv`, рядки `NOUN`, перетворені у формат `лема кількість`):

```
node tools/build-levels.mjs base.lst nouns_freq.txt noun.csv .
```

## Ліцензія та джерела

Слова взято зі словника [«Великий електронний словник української мови» (dict_uk)](https://github.com/brown-uk/dict_uk),
автори — Андрій Рисін, Василь Старко та команда BrUK. Дані словника поширюються за ліцензією
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), тому `levels.json` і `tools/blocklist.txt`
поширюються на тих самих умовах (лише некомерційне використання). Частоту слів визначено за корпусом
[UberText 2.0](https://lang.org.ua/en/ubertext/) (Chaplynskyi, 2023); сам файл частот у репозиторій не входить.
