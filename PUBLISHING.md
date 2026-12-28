# Стражи Рассвета · сборка 1.32.10

[Открыть игру](https://dawn.xsenplay.ru/) · [Видео, 20 с](docs/publishing/media/gameplay-16x9.mp4) · [Результаты проверок](docs/publishing/qa/README.md) · [Материалы по каналам](docs/publishing/inventory.tsv) · [Текст карточки](docs/publishing/card.md)

Русская фэнтезийная аркада с одиночной кампанией. 126 земель, 12 600 битв, 120 героев и 128 видов оружия. В 1.32.10 удерживайте движение одним пальцем и вторым откройте паузу. После продолжения проверьте кнопку звука в горизонтальном режиме. На карте переключите два соседних уровня в конце главы и поверните планшет. Убедитесь, что выбранная ячейка осталась на экране. Затем выберите режим «По касанию». Проверьте, что на поле указатель встаёт под пальцем, а в горизонтальном режиме на паузе полностью видна кнопка «Сохранить и выйти». Во время перезарядки умения начните движение на его кнопке. Убедитесь, что срабатывает горизонтальный жест, а короткое касание не сдвигает отряд. Выключите текстовые подсказки, оставьте звуковые и проверьте парирование. Доступны три режима перемещения, выбор стороны и размера боевых кнопок. В коллекциях есть анимированный предпросмотр ранга. У разных видов поддержки появились свои движения и стереозвуки. Уровень кампании и сила оружия определяют ранг оформления. После загрузки на площадку откройте «Звук и графика» и сверьте номер версии. Каталоги и магазины пока не проходили модерацию.

Сборка 1.32.10 сохраняет исходную версию облачного снимка вместе с локальными изменениями. При расхождении приоритет получает актуальный ответ площадки. Для ВК и ОК крупные снимки используют отдельные ключи каждой записи. Прерванная загрузка не меняет части опубликованного снимка.

![Выбор ворот и звёздный залп](docs/publishing/media/desktop-stars.jpg)

## Где хранится игра

| Выпуск | Профиль и сохранения | Проверка перед выпуском |
| --- | --- | --- |
| [XsenPlay](https://dawn.xsenplay.ru/) | Статические файлы. Портал вставляет `/xplay/sync.js` и управляет входом. В аккаунт попадают только `dawn.guards.save.v1` и `dawn.guards.save.v1.run`. У гостя локальная копия | Проверить перенос начатого боя с ПК на телефон и восстановление базы аккаунтов из S3 в изолированную среду |
| [Самостоятельный сайт](docs/publishing/web.md) | Собственный профиль, таблица лидеров, проверка боя на сервере, SQLite. Вариант `Dawn.html` хранит только локального гостя | Развернуть клиент и закрытый сервер вместе. Защитить резервные копии, проверить восстановление |
| Яндекс Игры | `/sdk.js`, LoadingAPI, GameplayAPI, пауза, `getPlayer`, `getData`, `setData`. Состояние и бой хранятся одним снимком | Загрузить ZIP в черновик. Проверить игрока, скрытие вкладки, паузу SDK, межстраничные показы и восстановление на другом устройстве |
| ВК | VK Bridge из npm, запуск, события сворачивания, отдельные ключи пользователя и приложения. Снимок разбивается на части и публикуется после последней записи | Зарегистрировать приложение и URL, проверить запуск в веб-клиенте и приложениях ВК |
| ОК через VK Games | Отдельный ZIP, `vk_client=ok`, отдельное локальное пространство данных. Хранилище и объявления зависят от возможностей Bridge | Связать ID, проверить запуск из ОК и разделение профилей |
| RuStore | Android WebView с ресурсами внутри APK. Локальное сохранение, нет сетевых разрешений. Удаление приложения удаляет данные | Подтвердить идентификатор `ru.xsenplay.dawn`, проверить запуск на устройствах, подписать ключом издателя |

Сторона и размер кнопок хранятся в браузере отдельно от профиля. При проверке облака сравнивайте игровой прогресс. Профили разных каналов не объединяются. Сервер сайта и аккаунты XsenPlay используют разные базы. В поставке нет ключей кассы, файла SQLite, токенов S3 и ключей подписи. Для проверки S3 в базе аккаунтов ищите запись тестового игрока по коду игры `dawn`. В изолированном восстановлении сравните обе строки сохранения с контрольным снимком и проверьте продолжение боя. Для закрытого сайта используйте инструкцию по [SQLite](docs/publishing/web.md).

## Оплата и реклама

- Во всех распространяемых сборках оплата выключена. [Восемь товаров Robokassa](docs/publishing/commerce.md) и закрываемая карточка спонсора относятся только к самостоятельному серверу. В тестах приложение работает с временной базой, деньги не списываются.
- В Яндекс Играх доступны разовые товары `map`, `arms`, `heroes`, `banners`, `hearts`. В исходном коде их покупка защищена флагом сборки `DAWN_YANDEX_IAP=1`. Для проверки в кабинете нужен отдельный черновик с тестовыми товарами. Цена берётся из `getCatalog()`, право выдаётся только при наличии товара в `getPurchases()`. Постоянные покупки не расходуются. До проверки и отдельного решения издателя не включать оплату в сборке для игроков.
- Яндекс Игры и поддерживающие канал клиенты ВК/ОК могут показать межстраничное объявление в предусмотренной правилами игры паузе между боями. При показе звук выключается. При отказе SDK игра продолжается. Контракт проверен локально, показ со стороны рекламной сети не подтверждён.
- У XsenPlay, ВК, ОК и RuStore нет подключённой кассы. Для ВК/ОК потребуются ID приложений и обработчик подтверждённых заказов на сервере. Параметры запуска не используются как доказательство оплаты. Android-вариант работает без сети и без рекламы. Для покупок потребуется отдельная сетевая интеграция.

## Повторная сборка

Использованы Node.js 24, Python 3.11+, установленный Chromium и точные версии npm-пакетов из файла блокировки. Для альтернативного пути к браузеру задайте `CHROMIUM`. В среде с командой `python3` обеспечьте доступность Python 3 по имени `python`.

```sh
npm ci
npm test
npm run test:browser
npm run test:checkout
npm run test:collections
npm run test:arsenal
npm run test:reaction
npm run package
npm run build:channels
npm run test:experience
npm run test:mobile -- portable
npm run test:mobile -- xsenplay
npm run test:mobile -- rustore
npm run test:channels
npm run build:android
npm run build:publication
```

Для проверки смены ориентации и форм с имитацией экранной клавиатуры в WebKit установите движок командой `npx playwright install --with-deps webkit` и выполните `npm run test:webkit`. Для проверки боевой графики в этом движке выполните `npm run test:visual -- --webkit`, `npm run test:hero -- --webkit`, `npm run test:flock -- --webkit`, `npm run test:finale -- --webkit` и `npm run test:defence -- --webkit`. Ворота, вражеские атаки и союзников в WebKit проверяют команды `node tests/loot.cjs --webkit`, `node tests/enemy-art.cjs --webkit` и `node tests/allied-art.cjs --webkit`. [Результаты и план проверки на телефоне](docs/publishing/qa/1.32.10.md).

Для Android нужны JDK 21, `ANDROID_HOME`, платформа Android 36 и Build Tools 36.0.0. Сборщик проверяет `zipalign`, манифест и совпадение каждого файла в APK с веб-сборкой. Получается **неподписанный** APK с minSdk 26 и targetSdk 36. Подпись и финальную проверку проводят [apksigner](https://developer.android.com/tools/apksigner) после [выравнивания](https://developer.android.com/tools/zipalign). Повторно собранный APK может иметь другую контрольную сумму.

Публичные архивы лежат в `dist/channels/`, наборы карточек и графики в `dist/publication/`. Для XsenPlay достаточно `npm run build:xsenplay`. Хостингу портала нужен только архив `dawn-xsenplay-1.32.10.zip`, обложка `dawn.webp` имеет размер 800 × 470. Отдельная поставка сайта описана в [web.md](docs/publishing/web.md). Архив `dawn-server-1.32.10.zip` содержит закрытый серверный код, его нельзя размещать в публичном каталоге.

[Запись защиты и парирования 1.32.10](docs/publishing/qa/13210-defence.mp4) можно повторить с FFmpeg командой `REEL_DIR=dist/qa node scripts/defence-reel.cjs`. Сравните последнюю пластину с обычной, проверьте готовность Рубежа и парирование. При уменьшении движения должен остаться неподвижный знак защиты. В кузнице поверните экран на надетой реликвии. Откройте описание гравировки, проверьте «Испытать» и «К списку».

[Запись прорывов и падений 1.32.9](docs/publishing/qa/1329-finale.mp4) можно повторить с FFmpeg командой `REEL_DIR=dist/qa node scripts/finale-reel.cjs`. Сравните силу 0 и 70 у одного лука. Проверьте два удара щита и исчезновение счётчика при поражении. На телефоне поверните экран в середине списка героев и при просмотре описания оружия. Карточка и кнопка возврата должны оставаться доступны.

[Запись ворот и уклонений 1.32.8](docs/publishing/qa/1328-gates.mp4) воспроизводится командой `node scripts/gate-reel.cjs` с установленным FFmpeg. В наушниках проверьте направление звука от выбранной стороны. Сравните прибавку лучников и множитель, затем корону и дождь стрел. С выключенным звуком проверьте, что четыре источника урона различаются до попадания. На телефоне уменьшите высоту окна панелями браузера и проверьте карту через название уровня. В позднем бою проверьте «Прилив» с крупными кнопками под обе руки.

Для записи [семи сцен с наградами](docs/publishing/qa/1327-loot.mp4) установите FFmpeg и выполните `node scripts/loot-reel.cjs` из корня проекта. Сравните золото I и IV рангов. Убедитесь, что у шести типов наград различимы значки и звуки, при подборе растут здоровье, золото или численность отряда. Для проверки компактного окна измените размер до 414 × 375 и проверьте доступ к «Приливу» и «Рубежу» по обе стороны поля.

[Демонстрацию эффектов 1.32.6](docs/publishing/qa/1326-effects.mp4) можно повторить командой `node scripts/effects-reel.cjs`. При повторной записи имя файла и надпись в кадре будут соответствовать текущей версии. Скрипт запускает изолированный сервер и Chromium. В 33-секундном ролике десять постановочных сцен. Первые шесть замедлены вдвое для сравнения рангов, полёта и повторных ударов. Затем в обычном темпе показаны удар без защиты, блок, расход пластин и ответ купола. Звуки игры записаны без фоновой музыки. В карточки площадок входит отдельная 20-секундная запись прохождения.

Для пересъёмки прохождения установите FFmpeg и запустите `python -m http.server 18196 --bind 127.0.0.1 --directory dist/channels`. В другом терминале задайте `DAWN_PREVIEW=http://127.0.0.1:18196/xsenplay/`, при необходимости `FFMPEG`, затем `npm run record`. Запись использует реальные кнопки и игровой цикл. FFmpeg создаёт MP4 H.264 без звукового потока. Скриншоты получены при ширине окна 1280, 720 и 1200 пикселей.

## Проверка XsenPlay

[Сборки 1.32.10](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.10) · [ZIP для XsenPlay 1.32.10](https://github.com/Xsenus/dawnguard/blob/5990b352620899bbd3b2ad02b1ce1866e2fa3e5e/dawn-xsenplay-1.32.10.zip) · [SHA256SUMS 1.32.10](https://github.com/Xsenus/dawnguard/blob/5990b352620899bbd3b2ad02b1ce1866e2fa3e5e/SHA256SUMS)

В архиве XsenPlay загружаются `dawn-83e6a683.js` и `style-14b84a56.css`. После публикации сверьте оба имени и номер версии в настройках.

[Архив 1.32.9](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.9) · [ZIP для XsenPlay 1.32.9](https://github.com/Xsenus/dawnguard/blob/d7d235d38773a011c61c317288a3e9ae74239461/dawn-xsenplay-1.32.9.zip) · [SHA256SUMS 1.32.9](https://github.com/Xsenus/dawnguard/blob/d7d235d38773a011c61c317288a3e9ae74239461/SHA256SUMS)

[Архив 1.32.8](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.8) · [ZIP для XsenPlay 1.32.8](https://github.com/Xsenus/dawnguard/blob/11b9ffc6e940c16976c31e40430e3a0bfc77924b/dawn-xsenplay-1.32.8.zip) · [SHA256SUMS 1.32.8](https://github.com/Xsenus/dawnguard/blob/11b9ffc6e940c16976c31e40430e3a0bfc77924b/SHA256SUMS)

[Архив 1.32.7](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.7) · [ZIP для XsenPlay 1.32.7](https://github.com/Xsenus/dawnguard/blob/b76ced45c6e9b10ba64934ec6e13d9326179ee51/dawn-xsenplay-1.32.7.zip) · [SHA256SUMS 1.32.7](https://github.com/Xsenus/dawnguard/blob/b76ced45c6e9b10ba64934ec6e13d9326179ee51/SHA256SUMS)

[Архив 1.32.6](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.6) · [ZIP для XsenPlay 1.32.6](https://github.com/Xsenus/dawnguard/blob/b0e743580022bdd9541e4eb3f766bd03c1d07706/dawn-xsenplay-1.32.6.zip) · [SHA256SUMS 1.32.6](https://github.com/Xsenus/dawnguard/blob/b0e743580022bdd9541e4eb3f766bd03c1d07706/SHA256SUMS)

[Архив 1.32.5](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.5) · [ZIP для XsenPlay 1.32.5](https://github.com/Xsenus/dawnguard/blob/056e8a14680a15141515f8b504833edcb9d53d06/dawn-xsenplay-1.32.5.zip) · [SHA256SUMS 1.32.5](https://github.com/Xsenus/dawnguard/blob/056e8a14680a15141515f8b504833edcb9d53d06/SHA256SUMS)

[Архив 1.32.4](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.4) · [ZIP для XsenPlay 1.32.4](https://github.com/Xsenus/dawnguard/blob/c5264f128030c3c7f52f4e5be4c195c8c056460d/dawn-xsenplay-1.32.4.zip) · [SHA256SUMS 1.32.4](https://github.com/Xsenus/dawnguard/blob/c5264f128030c3c7f52f4e5be4c195c8c056460d/SHA256SUMS)

[Архив 1.32.3](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.3) · [ZIP для XsenPlay 1.32.3](https://github.com/Xsenus/dawnguard/blob/cd7b5284bcfb40bdfe55cb97d8faf37d3396f8bf/dawn-xsenplay-1.32.3.zip) · [SHA256SUMS 1.32.3](https://github.com/Xsenus/dawnguard/blob/cd7b5284bcfb40bdfe55cb97d8faf37d3396f8bf/SHA256SUMS)

[Архив 1.32.2](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.2) · [ZIP для XsenPlay 1.32.2](https://github.com/Xsenus/dawnguard/blob/10d471c1be4d0b340f4c6b8c4bba0c43fec1184f/dawn-xsenplay-1.32.2.zip) · [SHA256SUMS 1.32.2](https://github.com/Xsenus/dawnguard/blob/10d471c1be4d0b340f4c6b8c4bba0c43fec1184f/SHA256SUMS)

[Архив 1.32.1](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.1) · [ZIP для XsenPlay 1.32.1](https://github.com/Xsenus/dawnguard/blob/fb89516439f415791e003ebf75eeddf1dfc5e610/dawn-xsenplay-1.32.1.zip) · [SHA256SUMS 1.32.1](https://github.com/Xsenus/dawnguard/blob/fb89516439f415791e003ebf75eeddf1dfc5e610/SHA256SUMS)

[Архив 1.32.0](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.32.0) · [ZIP для XsenPlay 1.32.0](https://github.com/Xsenus/dawnguard/blob/e76bad604d12d29c34915f0830c603d65ce32fa5/dawn-xsenplay-1.32.0.zip) · [SHA256SUMS 1.32.0](https://github.com/Xsenus/dawnguard/blob/e76bad604d12d29c34915f0830c603d65ce32fa5/SHA256SUMS)

[Архив 1.31.0](https://github.com/Xsenus/dawnguard/tree/dist/builds-1.31.0) · [ZIP для XsenPlay 1.31.0](https://github.com/Xsenus/dawnguard/blob/093481a3c7cd8c605355a11db447818f30c5fb94/dawn-xsenplay-1.31.0.zip) · [SHA256SUMS](https://github.com/Xsenus/dawnguard/blob/8c2ac104cf45700f3af43a6d2be96f1aba7516cf/SHA256SUMS)

После обновления на хостинге выполните из корня проекта с установленными зависимостями и Chromium

```sh
npm run build:xsenplay
npm run test:xsenplay:live
```

Команда открывает [публичный сайт](https://dawn.xsenplay.ru/) в трёх новых гостевых профилях Chromium. Она сверяет загруженные JS и CSS с локальными файлами, проверяет подключение загрузчика портала, число битв и кнопку залпа. Затем она проверяет движение, умение вторым пальцем, паузу после потери фокуса, намеренный выход и продолжение того же боя после повторной загрузки страницы. При расхождении возвращается ненулевой код. Тест не публикует игру и блокирует отправку прогресса на сервер.

Для проверки облака используйте отдельный тестовый аккаунт. Сохраните бой на первом устройстве, дождитесь сообщения «Сохранено в XsenPlay», войдите в тот же аккаунт в другом браузере и продолжите бой. Сверьте номер уровня, волну, здоровье и награды. После повторного сохранения проверьте результат на первом устройстве. Не добавляйте пароли, коды входа или профиль браузера в репозиторий.

## Материалы издателя

Подтвердите имя издателя, контакт поддержки, права на [графику, шрифты и звук](README.md#ресурсы), возрастную категорию, обработку данных и [правила игры](docs/publishing/data.md). Проверьте фактические размеры и ограничения форм в аккаунтах площадок. Файлы `card.md` содержат русские тексты для соответствующего канала. Статус каждого материала отражён в [таблице](docs/publishing/inventory.tsv).

Структура поставки следует [примеру realm-guardians](https://github.com/Xsenus/realm-guardians/blob/main/PUBLISHING.md). Для проверки SDK используйте руководства Яндекс Игр по [профилям](https://yandex.ru/dev/games/doc/ru/sdk/sdk-player), [покупкам](https://yandex.ru/dev/games/doc/ru/sdk/sdk-purchases) и [рекламе](https://yandex.ru/dev/games/doc/ru/sdk/sdk-adv), [VK Bridge](https://github.com/VKCOM/vk-bridge) и рекомендации [Android WebView](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content).
