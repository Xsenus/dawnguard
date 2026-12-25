'use strict';
const World = (() => {
  const regions = [
    [
      'Изумрудный перевал',
      'Гордан, князь орков',
      'bridge',
      0,
      'Дозорные увидели знамёна орков у водопадов. Удержите первый мост на пути к столице.',
    ],
    [
      'Золотые кроны',
      'Корнегнев',
      'regions',
      0,
      'В сердце рощи пробудился древний страж. Освободите его от проклятия орков.',
    ],
    [
      'Грохочущий пролив',
      'Крагор, царь глубин',
      'regions',
      1,
      'Корабли орды разбиты о скалы. За выжившими на берег вышло нечто из глубин.',
    ],
    [
      'Туманные топи',
      'Ткачиха яда',
      'regions',
      3,
      'Светляки выводят отряд к логову Ткачихи. Спасите от яда речные истоки.',
    ],
    [
      'Ледяной предел',
      'Каменное сердце',
      'ice',
      0,
      'Ледяной исполин запечатал северный тракт. Разбейте его кристаллическую броню.',
    ],
    [
      'Врата солнца',
      'Страж песков',
      'regions2',
      0,
      'За львиными вратами ждут воины давно исчезнувшей империи.',
    ],
    [
      'Аметистовые недра',
      'Осколок бездны',
      'regions',
      2,
      'Под горой орки нашли живой кристалл. Каждый его удар дробит скалы.',
    ],
    [
      'Пепельная цитадель',
      'Костяной змей',
      'regions2',
      1,
      'Зелёный огонь разбудил дракона из мёртвых. Займите крепость до рассвета.',
    ],
    [
      'Огненная расселина',
      'Багровое крыло',
      'fire',
      0,
      'Армия орков отступает к огненным рекам. Над переправой кружит последний дракон.',
    ],
    [
      'Край вечной ночи',
      'Владыка затмения',
      'regions2',
      3,
      'Здесь начинается ночь, поглотившая десять земель. Свергните Владыку и верните рассвет.',
    ],
    [
      'Дворцы прилива',
      'Нарха, мать глубин',
      'regions3',
      0,
      'Город под водой пробудился. Избегайте встречных волн, пока кракен не сомкнул щупальца.',
    ],
    [
      'Багровые пики',
      'Харг, ледяной таран',
      'regions3',
      1,
      'Под знамёнами горных кланов идёт мамонт в ледяной броне. Уходите в сторону от его разгона.',
    ],
    [
      'Сады полудня',
      'Хепри, пожиратель солнца',
      'regions3',
      2,
      'Древние зеркала собирают солнечный свет. Найдите просвет между лучами золотого скарабея.',
    ],
    [
      'Обсерватория звёзд',
      'Астреон, последний страж',
      'regions3',
      3,
      'Осколки небесного свода падают на мост. Пройдите сквозь созвездие ударов и зажгите маяк.',
    ],
    [
      'Лес светляков',
      'Терновый исполин',
      'regions4',
      0,
      'Светляки привели вас в рощу древних. Пройдите между корнями и освободите сердце леса.',
    ],
    [
      'Алый собор',
      'Гаргулья Веспера',
      'regions4',
      1,
      'Над облаками звенят витражи. Уходите с дорожек света, пока стёкла не рассыпались в пыль.',
    ],
    [
      'Кузни глубин',
      'Бронзовый колосс',
      'regions4',
      2,
      'Горные мастера заперты в литейной. Проскочите между ударами паровых молотов.',
    ],
    [
      'Полярный трон',
      'Ирвальд, ледяной змей',
      'regions4',
      3,
      'Последний мост уходит за край мира. Найдите просвет между ледяными волнами и верните северное сияние.',
    ],
    [
      'Пески Сафира',
      'Скорпион Ушар',
      'regions5',
      0,
      'Стражи караванов потеряли след в песчаной буре. После взмаха клешней уходите от жала.',
    ],
    [
      'Цитадель грома',
      'Грозовая сова',
      'regions5',
      1,
      'Поднимитесь к замку над облаками. Между разрядами меняйте сторону моста.',
    ],
    [
      'Горнило титанов',
      'Краг, владыка лавы',
      'regions5',
      2,
      'За раскалёнными воротами ждёт хозяин вулкана. Найдите просвет между потоками лавы.',
    ],
    [
      'Небесный сад',
      'Аурон, судья небес',
      'regions5',
      3,
      'Четыре печати держат последние врата закрытыми. Переживите суд солнца и верните миру рассвет.',
    ],
  ];
  const heroes = [
    [
      'Эйра',
      'Следопыт',
      1,
      'Звездопад',
      'Град стрел по всему мосту. На 5 секунд скорость стрельбы удваивается.',
      0,
      9,
      '#95ffcd',
    ],
    [
      'Рован',
      'Паладин',
      5,
      'Оплот',
      'Сокрушает передние ряды, восстанавливает 35% здоровья и ставит щит на 6 с.',
      5,
      14,
      '#ffd978',
    ],
    [
      'Лиора',
      'Чародейка',
      12,
      'Стужа',
      'Ледяной взрыв останавливает орду на 5 с. Боссы застывают на 2 с.',
      4,
      10,
      '#c7acff',
    ],
    [
      'Бранн',
      'Берсерк',
      25,
      'Пламя феникса',
      'Огненная волна обжигает всех врагов ещё 6 с. Особенно сильна против боссов.',
      7,
      11,
      '#ff9945',
    ],
    [
      'Нерисса',
      'Владычица моря',
      40,
      'Девятый вал',
      'Отбрасывает орду, замедляет врагов на 4 с и дарует 3 с защиты.',
      0,
      16,
      '#65fff1',
    ],
    [
      'Каэл',
      'Белый тигр',
      80,
      'Клык бури',
      'Наносит тройной удар, добивает раненых орков и на 5 с усиливает залпы на 55%.',
      0,
      17,
      '#ff746f',
    ],
    [
      'Солара',
      'Жрица света',
      160,
      'Солнечный круг',
      'Семь секунд исцеляет отряд и каждую секунду обжигает всех врагов.',
      0,
      18,
      '#ffda67',
    ],
    [
      'Орион',
      'Страж звёзд',
      300,
      'Звёздный узел',
      'Стягивает врагов к центру, на 3 с останавливает время для орды и вызывает 48 звёздных стрел.',
      0,
      19,
      '#cf9aff',
    ],
    [
      'Ильва',
      'Друид',
      60,
      'Терновая роща',
      'Корни удерживают орков 4 с. В течение 6 с каждый пятый поверженный враг лечит отряд на 2% здоровья.',
      0,
      20,
      '#81ff94',
    ],
    [
      'Веста',
      'Валькирия',
      120,
      'Крылья зари',
      'Отражает каждую опасную полосу в залп из 12 стрел. Даёт щит на 4 с и выпускает ещё 24 стрелы.',
      0,
      21,
      '#ffb171',
    ],
    [
      'Борин',
      'Механик',
      240,
      'Осадная башня',
      'Ставит на 8 с турель. Она раз в полсекунды стреляет парой взрывных ядер.',
      0,
      22,
      '#ffba51',
    ],
    [
      'Сильван',
      'Криомант',
      480,
      'Ледяное зеркало',
      'На 6 с удваивает залпы ледяными осколками. Замораживает орду на 2 с.',
      0,
      23,
      '#79daff',
    ],
    [
      'Найра',
      'Хранительница песков',
      15,
      'Песочные часы',
      'Замедляет орду, включая подкрепления, на 7 с. Притягивает добычу с любой стороны моста.',
      0,
      24,
      '#54ffcc',
    ],
    [
      'Элдар',
      'Громовержец',
      95,
      'Грозовой фронт',
      'Вызывает 5 разрядов. Каждый разряд поражает до пяти целей цепной молнией.',
      0,
      25,
      '#d796ff',
    ],
    [
      'Рагор',
      'Вождь изгнанников',
      320,
      'Кровная клятва',
      'На 7 с усиливает залпы на 40%. Каждые 8 поверженных врагов за это время приносят лучника.',
      0,
      26,
      '#ff815a',
    ],
    [
      'Аурия',
      'Серафим',
      640,
      'Солнечный купол',
      'Восстанавливает 20% здоровья. На 7 с обращает каждый удар по щиту в 12 звёздных стрел.',
      0,
      27,
      '#ffe68a',
    ],
  ];
  // name, unlock level, effect, attacks/second, simultaneous bolts, tint, effect type
  const weapons = [
    [
      'Лук рассвета',
      1,
      'Быстрые стрелы. Каждый четвёртый залп наносит двойной урон.',
      4.5,
      1,
      '#ffdf84',
      'bow',
    ],
    ['Арбалет дозора', 2, 'Тяжёлые болты пробивают ряды и разбивают щиты.', 2.6, 1, '#ffaf72', 'pierce'],
    ['Секиры бури', 4, 'Парные топоры рикошетят в соседние цели.', 3.1, 2, '#ff967a', 'bounce'],
    ['Копьё стужи', 7, 'Ледяной осколок замедляет врагов вокруг цели.', 3.4, 1, '#75e4ff', 'ice'],
    ['Посох вулкана', 10, 'Огненные шары взрываются в толпе.', 2.3, 1, '#ff7b32', 'blast'],
    ['Глас грома', 14, 'Цепная молния бьёт до пяти врагов.', 3.2, 1, '#d7a0ff', 'chain'],
    ['Змеиные клыки', 19, 'Частые удары отравляют врагов, яд накапливается.', 6, 2, '#a4f858', 'venom'],
    ['Молот зари', 26, 'Ударная волна оглушает орков и пробивает броню.', 1.9, 1, '#ffd47b', 'stun'],
    [
      'Лунный серп',
      35,
      'Клинки отскакивают от врагов и повторно бьют первую цель.',
      3.8,
      2,
      '#a5cbff',
      'moon',
    ],
    ['Солнцеворот', 50, 'Пять лучей. Поражённая цель воспламеняется.', 3.4, 5, '#fff78c', 'sun'],
    ['Том разлома', 75, 'Вихрь стягивает орков к центру взрыва.', 2.7, 1, '#f28fff', 'rift'],
    [
      'Перо феникса',
      100,
      'Три огненные птицы поджигают площадь и восстанавливают здоровье.',
      3.6,
      3,
      '#ffab54',
      'flame',
    ],
    [
      'Зов глубин',
      150,
      'Три водяных копья. Волна отбрасывает и замедляет ближайших врагов.',
      3.1,
      3,
      '#40fff1',
      'tide',
    ],
    [
      'Алый клык',
      250,
      'Взмах рассекает ряды. Враги с запасом здоровья ниже 40% получают двойной урон.',
      2.6,
      2,
      '#ff7165',
      'fang',
    ],
    [
      'Диск полудня',
      450,
      'Пылающий диск перескакивает между врагами и лечит героя при попадании.',
      3.4,
      2,
      '#ffe173',
      'halo',
    ],
    [
      'Глефа ночи',
      750,
      'Пять осколков оставляют метки. Третья метка взрывается, поражая соседей.',
      3.6,
      5,
      '#c69bff',
      'nova',
    ],
    [
      'Лук чащи',
      900,
      'Шипы отравляют цель и на секунду замедляют ближайших врагов.',
      4.6,
      4,
      '#80fc90',
      'thorn',
    ],
    [
      'Перо зари',
      1050,
      'Золотые копья пробивают броню щитоносцев. Каждый третий залп бьёт вдвое сильнее.',
      4.1,
      3,
      '#ffcc6a',
      'lance',
    ],
    [
      'Громобой',
      1200,
      'Паровые ядра разлетаются на 12 осколков и отбрасывают орков.',
      2.6,
      3,
      '#ff9952',
      'mortar',
    ],
    [
      'Коса зимы',
      1350,
      'Клинки замедляют врагов. Повторный удар по замедленной цели наносит двойной урон.',
      4.2,
      5,
      '#81edff',
      'sickle',
    ],
    [
      'Зуб пустыни',
      1450,
      'Клинки притягивают орков к центру моста и раскалывают щиты.',
      4.5,
      4,
      '#67ffcb',
      'khopesh',
    ],
    [
      'Жезл бури',
      1550,
      'Разряд перескакивает между восемью врагами и оглушает их на 0,4 с.',
      4.3,
      4,
      '#d2a0ff',
      'tempest',
    ],
    [
      'Раскол',
      1650,
      'Секиры бьют по площади. Удар втрое сильнее, если у основной цели осталось не больше половины здоровья.',
      3.1,
      3,
      '#ff7850',
      'cleaver',
    ],
    [
      'Венец солнца',
      1750,
      'Каждый пятый залп выпускает двойной луч. Диски обжигают ближайших врагов на 2 с.',
      4.4,
      5,
      '#ffcf55',
      'corona',
    ],
  ];
  const troops = [
    ['Орк', 1, 1, 1],
    ['Щитоносец', 1.65, 0.78, 1.3],
    ['Лучник', 0.82, 0.86, 1],
    ['Шаман', 1.25, 0.78, 1],
    ['Волколак', 0.66, 1.55, 1],
    ['Крушитель', 2.2, 0.65, 2],
    ['Берсерк', 1.05, 1.32, 1.2],
    ['Подрывник', 0.77, 1.1, 1.8],
    ['Тролль', 2.8, 0.61, 2.4],
  ];
  const relics = [
    ['Штандарт дозора', '+4 лучника', 0],
    ['Золотая ветвь', '+1 рыцарь', 14],
    ['Жемчужина шторма', 'Щит на первые 9 с', 13],
    ['Глаз Ткачихи', '+1 маг', 6],
    ['Ледяное сердце', '+40 здоровья', 3],
    ['Пески времени', 'Умение готово на 1,5 с быстрее', 9],
    ['Кристалл эха', '+20% к скорости стрельбы', 5],
    ['Перья змея', '+2 орла', 11],
    ['Кровь дракона', '+2 гнома и +14% урона', 15],
    ['Венец рассвета', 'Щит на 12 с, +3 орла и +3 мага', 10],
    ['Слеза океана', 'Щит на 8 с и +5 магов', 16],
    ['Сердце тигра', '+80 здоровья и +3 рыцаря', 17],
    ['Око дня', '+25% урона и +4 орла', 18],
    ['Звезда маяка', '+35% к скорости и 100 звёздных стрел', 19],
    ['Семя рассвета', '+100 здоровья и +3 мага', 20],
    ['Крыло Весперы', '+5 орлов и 8 с защиты', 21],
    ['Искра кузни', '+5 гномов и +25% урона', 22],
    ['Корона севера', '+35% урона и ледяное зеркало на первые 8 с', 23],
    ['Сердце пустыни', 'Притягивает добычу весь бой', 24],
    ['Грозовое перо', 'Каждые 8 залпов вызывают молнию', 25],
    ['Клятва клана', '+8 лучников и +25% урона', 26],
    ['Печать солнца', 'Щит на 12 с, возвращающий удары звёздными стрелами', 27],
  ];
  const upgrades = [
    ['Сила оружия', '+7% к урону отряда', 0, 80, 60, 55],
    ['Быстрая тетива', '+2% к скорости стрельбы', 1, 30, 90, 90],
    ['Клятва стражей', '+1 лучник в начале боя', 14, 25, 95, 80],
    ['Латы героя', '+8 к здоровью', 7, 45, 65, 58],
    ['Древняя магия', '−0,4 с. ожидания умения', 10, 10, 250, 180],
  ];
  const limit = regions.length * 100;
  const runes = [
    ['Без руны', 1, 'Исходные свойства оружия'],
    ['Прилив', 3, 'Каждый пятый залп восстанавливает 3% здоровья.'],
    ['Ярость', 9, 'Каждый четвёртый залп наносит на 65% больше урона.'],
    ['Сияние', 20, 'Каждые 30 убийств подряд дают щит на 1,5 с.'],
    ['Эхо', 45, 'Каждый шестой залп вызывает 8 звёздных стрел.'],
    [
      'Оберег',
      90,
      'При падении здоровья ниже 40% один раз за бой восстанавливает 25% здоровья и ставит щит на 4 с.',
    ],
    ['Разряд', 180, 'Каждый пятый залп выпускает дополнительную цепную молнию.'],
  ];
  // Engravings stack with a rune and apply even after passing through a weapon gate.
  const engravings = [
    ['Без гравировки', 1, 'Базовое оружие без дополнительного эффекта.'],
    ['Клин', 6, 'При стрельбе точно по своей полосе урон увеличивается на 20%.'],
    ['Ритм', 18, 'Каждый шестой залп сокращает ожидание умения на 0,5 с.'],
    ['Бастион', 36, 'Каждые третьи ворота дают 2 с защиты, независимо от выбора стороны.'],
    ['Резонанс', 72, 'После применения умения залпы наносят на 35% больше урона в течение 5 с.'],
  ];
  const adPolicy = { wins: 4, interval: 180000 };
  const dueAd = (stats, now) => stats.wins >= adPolicy.wins && now - stats.last >= adPolicy.interval;
  const adBreak = (n) => n > 0 && n < limit && n % 10 !== 0 && (n + 1) % 10 !== 0;
  const products = [
    ['ads', 'Тихий поход', 'Отключить рекламные паузы', 99, 150],
    ['map', 'Вольный путь', 'Экспедиции на любой из 2 200 уровней', 199, 100],
    ['arms', 'Арсенал', '24 вида оружия, 6 рун и 4 гравировки', 149, 0],
    ['heroes', 'Совет героев', 'Все 16 героев и их умения', 129, 0],
  ];
  const training = (s, slot, id) => {
    const kit = { ...s, [slot]: id };
    return {
      ...fresh(),
      hero: kit.hero,
      rune: kit.rune,
      engraving: kit.engraving,
      weapon: kit.weapon,
      next: 50,
      levels: [12, 7, 5, 8, 4],
    };
  };
  const starsOf = (s) => s.stars.reduce((sum, x) => sum + x, 0);
  function access(s, rights, sku) {
    if (rights?.includes(sku)) return true;
    if (sku === 'heroes') return s.next >= heroes.at(-1)[2];
    if (sku === 'arms') return s.next >= weapons.at(-1)[1];
    const gate = products.find((p) => p[0] === sku);
    return !!gate && starsOf(s) >= gate[4];
  }
  // An expedition borrows what a player can afford with guaranteed first-win
  // gold only. No account purchases, random drops or retries enter this table.
  const loans = [[0, 0, 0, 0, 0]];
  let balance = 0;
  function expedition(n, version = 3) {
    while (loans.length < n) {
      const prev = loans.length;
      const levels = loans[prev - 1].slice(),
        weights = [2, 1.3, 1.1, 1.25, 1];
      balance += stage(prev).gold;
      for (;;) {
        let choice = -1;
        for (let i = 0; i < levels.length; i++) {
          if (levels[i] >= upgrades[i][3] || cost(i, levels[i]) > balance) continue;
          if (choice < 0 || levels[i] / weights[i] < levels[choice] / weights[choice]) choice = i;
        }
        if (choice < 0) break;
        balance -= cost(choice, levels[choice]++);
      }
      loans.push(levels);
    }
    return {
      levels: loans[n - 1].slice(),
      weapon: weapons.findLastIndex(
        (w, i) => w[1] <= n && (version === 1 ? i < 16 : version === 2 ? i < 20 : true),
      ),
    };
  }
  const modes = [
    'Натиск',
    'Охота стаи',
    'Сомкнутый строй',
    'Грозовой фронт',
    'Кровавая луна',
    'Осада',
    'Засада',
    'Чёрный ритуал',
  ];
  const bosses = ['Вождь клана', 'Шаман теней', 'Огненный исполин', 'Костяной рыцарь'];
  const cost = (i, lv) => upgrades[i][4] + upgrades[i][5] * lv;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  function random(seed) {
    let value = seed >>> 0;
    return () => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }
  function stage(n) {
    if (!Number.isInteger(n) || n < 1 || n > limit) throw RangeError('1…' + limit);
    const chapter = Math.floor((n - 1) / 100),
      region = regions[chapter];
    const tier = n % 100 === 0 ? 3 : n % 10 === 0 ? 2 : 1,
      mask = (Math.floor(n / 10) + chapter) % 4;
    const mode = n <= 3 ? 0 : (n * 5 + Math.floor(n / 8) + chapter) % modes.length;
    return {
      n,
      chapter,
      region,
      tier,
      mode,
      seed: Math.imul(n, 37201913) + 61,
      boss:
        tier === 3 ? region[1] : tier === 2 ? bosses[mask] : ['Громила', 'Кровавый клык', 'Камнелом'][n % 3],
      bossSprite:
        tier === 1
          ? [8, 9, 11][n % 3]
          : tier === 2
            ? 12 + mask
            : chapter >= 18
              ? chapter - 6
              : chapter >= 10
                ? chapter - 2
                : chapter === 9
                  ? 15
                  : chapter,
      hazard:
        chapter < 10
          ? null
          : [
              'Прилив',
              'Лавина',
              'Зной',
              'Звездопад',
              'Корни',
              'Витражи',
              'Молоты',
              'Метель',
              'Песчаная буря',
              'Грозовой разлом',
              'Лава',
              'Лучи суда',
            ][chapter - 10],
      count: 75 + n,
      seconds: 24 + Math.sqrt(n) * 1.03,
      speed: 0.129 + n * 0.000054,
      bossHP: 470 + n * 11,
      hp: 8.6 + n * 0.103,
      gold: 60 + Math.floor(n * 0.68) + [0, 0, 90, 500][tier],
      rank: Math.floor((n - 1) / 5) + 1,
    };
  }
  function army(l) {
    const rand = random(l.seed),
      timeline = [];
    let sum = 0;
    const rows = Math.ceil(l.count / (7 + Math.floor(Math.sqrt(l.n) / 8)));
    for (let i = 0; i < l.count; i++) {
      const row = Math.floor((i * rows) / l.count);
      const first = Math.ceil((row * l.count) / rows),
        last = Math.ceil(((row + 1) * l.count) / rows);
      let type = rand() < 0.48 ? 0 : 1 + Math.floor(rand() * Math.min(8, Math.ceil(l.n / 2)));
      if (l.mode === 1 && i % 4 === 0) type = 4;
      if (l.mode === 2 && i % 5 === 0) type = 1;
      if (l.mode === 5 && i % 7 === 0) type = 7;
      if (l.mode === 7 && i % 6 === 0) type = 3;
      const shape = (l.n + Math.floor(row / 3)) % 5;
      const s = ((i - first + 0.5) / (last - first) - 0.5) * 1.8;
      let x =
        shape === 0
          ? 0.52 * s + Math.sin(row * 0.85) * 0.41
          : shape === 2
            ? s * 0.52 + (row % 2 ? 0.42 : -0.42)
            : s;
      if (l.mode === 6) x = 0.35 * s + (row % 2 ? 0.54 : -0.54);
      const t =
        row < 2
          ? -1.65 + row * 0.88 + rand() * 0.16
          : 0.25 +
            ((row - 2) / (rows - 3)) * (l.seconds - 0.25) +
            (shape === 1 ? Math.abs(s) * 0.7 : shape === 3 ? (0.95 + s) * 0.38 : rand() * 0.28);
      timeline.push({
        id: i,
        t,
        x: clamp((row < 2 ? s + (row === 1 ? 0.06 : 0) : x) + (rand() - 0.5) * 0.06, -0.91, 0.91),
        type,
        life: troops[type][1],
      });
      sum += troops[type][1];
    }
    // Preserve the rising health budget even when the unit composition changes.
    for (const unit of timeline) unit.life *= (l.hp * l.count) / sum;
    return timeline.sort((a, b) => a.t - b.t);
  }
  // The rating is derived from the best clear on each level, never the number of retries.
  const ranks = [
    [0, 'Новобранец'],
    [500, 'Дозорный'],
    [2500, 'Страж'],
    [10000, 'Рыцарь'],
    [30000, 'Капитан'],
    [60000, 'Защитник'],
    [120000, 'Полководец'],
    [220000, 'Маршал'],
    [340000, 'Хранитель'],
    [475000, 'Легенда Рассвета'],
    [600000, 'Страж небес'],
    [710000, 'Хранитель маяка'],
    [805000, 'Звёздный маршал'],
    [910000, 'Владыка севера'],
    [990000, 'Страж небесных врат'],
    [1110000, 'Вестник рассвета'],
  ];
  function baseScore(n, stars) {
    return stars ? 100 + stars * 100 + (n % 100 === 0 ? 300 : n % 10 === 0 ? 100 : 0) : 0;
  }
  function bestScore(save, n) {
    return save.records[n]?.[0] ?? baseScore(n, save.stars[n - 1]);
  }
  function rating(save) {
    let score = 0;
    for (let n = 1; n <= save.stars.length; n++) score += bestScore(save, n);
    const index = ranks.findLastIndex(([min]) => score >= min);
    const [floor, name] = ranks[index],
      next = ranks[index + 1];
    return { score, name, index, next, progress: next ? (score - floor) / (next[0] - floor) : 1 };
  }
  const fresh = () => ({
    version: 1,
    next: 1,
    stars: [],
    gold: 0,
    levels: [0, 0, 0, 0, 0],
    hero: 0,
    weapon: 0,
    relic: -1,
    rune: 0,
    engraving: 0,
    expeditions: {},
    music: true,
    fx: true,
    shake: true,
    tips: true,
    kills: 0,
    records: {},
    muted: false,
    volumes: { music: 55, fx: 75, menu: 70, ambient: 42 },
    quality: 'auto',
  });
  const ranked = (s) =>
    heroes[s.hero][2] <= s.next &&
    weapons[s.weapon][1] <= s.next &&
    runes[s.rune || 0][1] <= s.next &&
    engravings[s.engraving || 0][1] <= s.next;
  function rankedKit(s) {
    const kit = portable(s);
    if (kit.weapon !== s.weapon) kit.weapon = weapons.findLastIndex((w) => w[1] <= s.next);
    return kit;
  }
  function portable(s, rights = []) {
    const data = { ...s };
    if (!rights.includes('heroes') && heroes[s.hero]?.[2] > s.next) data.hero = 0;
    if (rights.includes('arms')) return data;
    if (engravings[s.engraving]?.[1] > s.next) data.engraving = 0;
    if (weapons[s.weapon]?.[1] > s.next) data.weapon = 0;
    if (runes[s.rune]?.[1] > s.next) data.rune = 0;
    return data;
  }
  function read(o, rights = []) {
    if (!o || o.version !== 1 || !Array.isArray(o.stars) || !Array.isArray(o.levels))
      throw Error('Неверный формат');
    const data = fresh();
    const valid = (n, max, min = 0) => {
      if (!Number.isInteger(n) || n < min || n > max) throw Error('Повреждённое сохранение');
      return n;
    };
    data.stars = Array.from(o.stars, (s) => valid(s, 3, 1));
    data.next = Math.min(limit, valid(data.stars.length, limit) + 1);
    data.levels = upgrades.map((u, i) => valid(o.levels[i], u[3]));
    data.relic = valid(o.relic ?? -1, Math.floor(data.stars.length / 100) - 1, -1);
    data.gold = valid(o.gold, 1e12);
    data.kills = valid(o.kills, 1e12);
    data.hero = valid(o.hero, heroes.length - 1);
    data.weapon = valid(o.weapon, weapons.length - 1);
    data.engraving = valid(o.engraving ?? 0, engravings.length - 1);
    data.rune = valid(o.rune ?? 0, runes.length - 1);
    for (const [key, val] of Object.entries(o.expeditions ?? {})) {
      const n = valid(Number(key), limit, 1);
      if (String(n) !== key) throw Error('Экспедиция');
      data.expeditions[n] = valid(val, 3, 1);
    }
    if (
      (heroes[data.hero][2] > data.next && !access(data, rights, 'heroes')) ||
      (!access(data, rights, 'arms') &&
        (weapons[data.weapon][1] > data.next ||
          runes[data.rune][1] > data.next ||
          engravings[data.engraving][1] > data.next))
    )
      throw Error('Недоступный предмет');
    for (let k of ['music', 'fx', 'shake', 'tips']) data[k] = o[k] !== false;
    data.muted = o.muted === true;
    if (o.quality !== undefined) {
      if (!['auto', 'high', 'low'].includes(o.quality)) throw Error('Качество графики');
      data.quality = o.quality;
    }
    if (o.volumes !== undefined)
      for (const key of Object.keys(data.volumes)) data.volumes[key] = valid(o.volumes?.[key], 100);
    if (o.records !== undefined) {
      if (!o.records || typeof o.records !== 'object' || Array.isArray(o.records)) throw Error('Рекорды');
      for (const [key, r] of Object.entries(o.records)) {
        const n = valid(Number(key), data.stars.length, 1);
        if (String(n) !== key || !Array.isArray(r) || r.length !== 5) throw Error('Рекорд');
        const base = baseScore(n, data.stars[n - 1]);
        data.records[n] = [
          valid(r[0], base + 100, base),
          valid(r[1], heroes.length - 1),
          valid(r[2], weapons.length - 1),
          valid(r[3], 1e9, 1),
          valid(r[4], 1e7),
        ];
      }
    }
    // Convert pre-mixer sound switches without losing the user's choice.
    if (!data.music && !data.fx) data.muted = true;
    else if (!data.music) data.volumes.music = 0;
    else if (!data.fx) data.volumes.menu = data.volumes.fx = data.volumes.ambient = 0;
    data.music = data.fx = true;
    return data;
  }
  return {
    limit,
    training,
    adPolicy,
    adBreak,
    engravings,
    dueAd,
    runes,
    products,
    ranked,
    rankedKit,
    starsOf,
    access,
    portable,
    expedition,
    ranks,
    baseScore,
    bestScore,
    rating,
    regions,
    heroes,
    weapons,
    relics,
    upgrades,
    modes,
    cost,
    stage,
    army,
    random,
    clamp,
    troops,
    fresh,
    read,
  };
})();
if (typeof module !== 'undefined') module.exports = World;
