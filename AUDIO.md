# Озвучка

У Бублика голос aidar, у Уголька eugene. Реплики синтезированы локальной русскоязычной нейромоделью Silero v5_6_ru. Голоса записаны в отдельных MP3. В последних сценах темп и громкость снижены. Режиссёрские ремарки хранятся рядом с текстом и в синтез не передаются.

Авторы модели — Silero Team. Личные некоммерческие записи распространяются под CC BY-NC-SA 4.0. Атрибуция включена и в статическую сборку. [Silero Models](https://github.com/snakers4/silero-models) · [Лицензия модели](https://github.com/snakers4/silero-models/blob/master/LICENSE) · [Титры озвучки](public/audio/voice-credits.txt)

## Как перезаписать

Текст редактируется в `src/data/story.json`. Звук находится в `public/audio/voice/<id>.mp3`, измеренная длительность в секундах и амплитуда с шагом 50 мс — в `src/data/voices.json`. При ручной замене файла обновите также эти данные.

Следующие команды запускаются из корня проекта. Для генерации подойдёт Python 3.9–3.12. Для установки модели и окружения используйте отдельную рабочую директорию за пределами публикуемого проекта.

```sh
voice_work="$(mktemp -d)"
python3 -m venv "$voice_work/venv"
"$voice_work/venv/bin/python" -m pip install torch==2.8.0 numpy==2.0.2 imageio-ffmpeg==0.6.0
curl --fail --location https://models.silero.ai/models/tts/ru/v5_6_ru.pt -o "$voice_work/v5_6_ru.pt"
"$voice_work/venv/bin/python" scripts/generate_voice.py --model "$voice_work/v5_6_ru.pt" --line s01_l01 --line s01_l02
```

Прослушайте обе пробы. Для полного рендера выполните последнюю команду без аргументов `--line`. Скрипт проверяет контрольную сумму модели, декодирует каждый готовый MP3 и заново измеряет его длительность и огибающую. Секреты или доступ к TTS-сервису для запуска сайта и сборки не нужны.
