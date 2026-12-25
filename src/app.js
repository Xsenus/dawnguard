'use strict';
(() => {
  const $ = (s) => document.querySelector(s),
    all = (s) => [...document.querySelectorAll(s)];
  const { heroes, weapons, relics, upgrades, cost, regions, stage, clamp } = World;
  const KEY = 'dawn.guards.save.v1';
  const icons = {
    volume: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14"/>',
    mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
    gear: '<path d="m10 2 4 0 .6 2.4 2 .9 2.35-1.08 2.1 3.5-1.82 1.82.3 2.12 2.3 1.36-1.4 3.85-2.52-.1-1.53 1.7.12 2.22-4.1 1.1L11 19.8l-2.14-.54-1.87 1.27-3.04-2.74.96-2.18-.96-2.2L2 12.5l.47-3.89 2.18-.4 1.1-1.86-.48-2.07L8.7 2.9z"/><circle cx="12" cy="12" r="3.5"/>',
    help: '<path d="M8 8a4.1 4.1 0 1 1 6 3.6Q12 13 12 15M12 18v1"/>',
    close: '<path d="m5 5 14 14m0-14L5 19"/>',
    pause: '<path stroke-width="4" d="M8 5v14m8-14v14"/>',
    left: '<path d="m15 5-7 7 7 7"/>',
    right: '<path d="m9 5 7 7-7 7"/>',
  };
  const icon = (k) =>
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    icons[k] +
    '</svg>';
  const position = (i, n) =>
    'style="--px:' + ((i % n) * 100) / (n - 1) + '%;--py:' + (Math.floor(i / n) * 100) / (n - 1) + '%"';
  const sprite = (i, s = '') =>
    '<i aria-hidden="true" class="sprite ' + s + '" ' + position(i, s === 'nav' ? 2 : 4) + '></i>';
  const face = (i) => '<span class="face" ' + position(i, 2) + '></span>';
  const btn = (act, txt, cls = 'action', extra = '') =>
    '<button class="' + cls + '" data-act="' + act + '" ' + extra + '>' + txt + '</button>';
  const numberFormat = new Intl.NumberFormat('ru-RU');
  const amount = (n) => numberFormat.format(n);
  const star = '<i class="star" aria-hidden="true">★</i>';
  const coin = sprite(12);
  const el = {
    home: $('#home'),
    arena: $('#arena'),
    paper: $('#paper'),
    modal: $('#modal'),
    field: $('#field'),
    cast: $('#cast'),
  };
  let save = World.fresh(),
    level = 1,
    match = null,
    screen = 'home',
    currentChapter = 0,
    focusId = 0;
  let settlement,
    finishDelay = 0,
    paused = false,
    pressed = new Set(),
    back = null,
    pending = false;
  let toastId,
    lootId,
    prevCounter = '',
    lastTouch = 0,
    skillButton = el.cast.querySelector('b');
  function toast(msg) {
    const t = $('#toast');
    t.style.display = 'block';
    t.textContent = msg;
    clearTimeout(toastId);
    toastId = setTimeout(() => {
      t.style.display = 'none';
    }, 3000);
  }
  try {
    const old = localStorage.getItem(KEY);
    if (old) save = World.read(JSON.parse(old));
  } catch {
    toast('Не удалось прочитать прогресс. Проверьте разрешения браузера или загрузите копию.');
  }
  function store() {
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
    } catch {
      toast('Память браузера недоступна. Экспортируйте прогресс в настройках.');
    }
  }
  level = save.next;
  const badge =
    '<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><path fill="#f3d288" stroke="#ad712f" d="M8 3h16v3h6c0 7-3 10-9 10l-3 3v4l6 3v2H8v-2l6-3v-4l-3-3C5 16 2 13 2 6h6zM8 8H5q0 4 4 5zm16 0-1 5q4-1 4-5z" fill-rule="evenodd"/><path fill="#66411f" d="m16 5 1.5 3.2 3.5.4-2.5 2.5.6 3.5-3.1-1.7-3.1 1.7.6-3.5L11 8.6l3.5-.4z"/></svg>';
  function syncMusic() {
    for (const e of all('[data-act="sound"]')) {
      e.innerHTML = icon(save.muted ? 'mute' : 'volume');
      e.setAttribute('aria-label', save.muted ? 'Включить звук' : 'Выключить звук');
    }
    Sound.update(
      save,
      paused
        ? screen === 'settings'
          ? 'mixer'
          : 'pause'
        : !match
          ? 'menu'
          : match.status !== 'battle'
            ? 'end'
            : match.boss
              ? 'boss'
              : 'army',
    );
  }
  let initialized = false;
  function enableAudio() {
    initialized = true;
    Sound.init();
    syncMusic();
  }
  function refresh() {
    $('#persona').innerHTML =
      face(save.hero) +
      '<div><b>' +
      heroes[save.hero][0] +
      ' ' +
      icon('right') +
      '</b><small>' +
      heroes[save.hero][1] +
      '</small></div>';
    const rating = World.rating(save);
    $('#rank').innerHTML = badge + '<span>Рейтинг</span><strong>' + amount(rating.score) + '</strong>';
    $('#rank').title = rating.name + ' · ' + amount(rating.score);
    $('#coins').innerHTML = coin + amount(save.gold);
    $('#stars').innerHTML = star + amount(save.stars.reduce((sum, n) => sum + n, 0));
    $('#stageName').textContent = 'Уровень ' + level + '  ·  ' + stage(level).region[0];
    syncMusic();
  }
  for (const e of all('[data-icon]')) e.innerHTML = icon(e.dataset.icon);
  $('#links').innerHTML = [
    ['map', 'Кампания'],
    ['heroes', 'Герои'],
    ['weapons', 'Оружие'],
    ['forge', 'Кузница'],
  ]
    .map(([id, t], i) => btn(id, sprite(i, 'nav') + t, ''))
    .join('');
  function hideModal() {
    el.modal.hidden = true;
    el.home.inert = el.arena.inert = false;
    screen = match ? 'battle' : 'home';
    back = null;
  }
  function modal(key, title, html, small = false, close = true) {
    el.paper.className = small ? 'thin' : '';
    el.paper.innerHTML =
      (close ? btn('close', icon('close'), 'round close', 'aria-label="Закрыть"') : '') +
      '<h2 id="modalTitle">' +
      title +
      '</h2><div class="rule"><i></i></div>' +
      html;
    el.modal.hidden = false;
    el.home.inert = el.arena.inert = true;
    if (screen !== key) el.paper.scrollTop = 0;
    screen = key;
    const target = el.paper.querySelector('.primary:not([disabled]),.close');
    target?.focus({ preventScroll: true });
  }
  function home() {
    match = null;
    paused = false;
    pressed.clear();
    el.arena.hidden = true;
    el.home.hidden = false;
    hideModal();
    refresh();
  }
  function map() {
    const chapter = regions[currentChapter];
    let cells = '';
    for (let i = 1; i <= 100; i++) {
      const n = currentChapter * 100 + i;
      const stars = save.stars[n - 1] || 0;
      cells += btn(
        'pickLevel',
        n + (stars ? '<small>' + '★'.repeat(stars) + '</small>' : ''),
        (i % 10 ? '' : 'elite ') + (n === level ? 'chosen' : ''),
        'data-id="' +
          n +
          '" aria-label="Уровень ' +
          n +
          (i === 100 ? ' · супербосс' : i % 10 ? '' : ' · вождь') +
          '" ' +
          (n > save.next ? 'disabled' : ''),
      );
    }
    const l = stage(level),
      same = l.chapter === currentChapter;
    const info = same
      ? 'Уровень ' +
        level +
        ' · ' +
        World.modes[l.mode] +
        ' · Враги — ' +
        l.count +
        '<br><strong>' +
        ['', 'Босс', 'Вождь', 'Супербосс'][l.tier] +
        ' — ' +
        l.boss +
        '</strong>' +
        (World.bestScore(save, level) ? '<br>Личный рекорд · ' + World.bestScore(save, level) + ' очк.' : '')
      : 'Победите в битве ' + currentChapter * 100 + ', чтобы открыть рубеж';
    modal(
      'map',
      'Кампания',
      '<div class="maphead">' +
        btn('prev', icon('left'), 'round', 'aria-label="Назад" ' + (currentChapter === 0 ? 'disabled' : '')) +
        '<div><h3>' +
        (currentChapter + 1) +
        ' · ' +
        chapter[0] +
        '</h3><p class="hint">' +
        save.stars.length +
        ' / 1 000 битв пройдено</p></div>' +
        btn(
          'nextChapter',
          icon('right'),
          'round',
          'aria-label="Вперёд" ' + (currentChapter === 9 ? 'disabled' : ''),
        ) +
        '</div><p>' +
        chapter[4] +
        '</p><div class="mapgrid">' +
        cells +
        '</div><p class="details">' +
        info +
        '</p><div class="actions">' +
        btn('front', 'К текущему уровню') +
        (same ? btn('start', 'В бой · ' + level, 'action primary') : '') +
        '</div>',
    );
  }
  function select(kind, id) {
    const hero = kind === 'heroes',
      items = hero ? heroes : weapons,
      current = hero ? save.hero : save.weapon;
    focusId = id ?? current;
    const html = items
      .map((it, i) => {
        const req = it[hero ? 2 : 1],
          locked = req > save.next;
        return btn(
          'inspect',
          (hero ? face(i) : sprite(i)) +
            '<b>' +
            it[0] +
            '</b><small>' +
            (locked ? 'Ур. ' + req : i === current ? '✓ Выбрано' : hero ? it[1] : 'Доступно') +
            '</small>',
          (locked ? 'locked ' : '') + (i === focusId ? 'chosen' : ''),
          'data-id="' + i + '"',
        );
      })
      .join('');
    const it = items[focusId],
      req = it[hero ? 2 : 1],
      allowed = req <= save.next;
    modal(
      kind,
      hero ? 'Герои' : 'Оружие',
      '<div class="collection ' +
        kind +
        '">' +
        html +
        '</div><div class="details"><h3>' +
        it[0] +
        (hero ? ' · ' + it[3] : '') +
        '</h3><p>' +
        (hero ? it[4] : it[2]) +
        '</p><div class="actions">' +
        btn(
          'audition',
          icon('volume') + 'Послушать',
          'action audition',
          'aria-label="Послушать ' + (hero ? it[3] : it[0]) + '"',
        ) +
        (allowed
          ? btn('equip', current === focusId ? 'Вернуться' : 'Выбрать', 'action primary')
          : '<strong>Откроется на уровне ' + req + '</strong>') +
        '</div></div>',
    );
  }
  function forge() {
    const list = upgrades
      .map(([name, note, art, max], i) => {
        const lv = save.levels[i],
          price = cost(i, lv);
        return (
          '<div class="lineitem">' +
          sprite(art) +
          '<div>' +
          name +
          ' · ' +
          lv +
          '<small>' +
          note +
          '</small></div>' +
          btn(
            'buy',
            lv === max ? 'Макс.' : coin + amount(price),
            'action primary',
            'aria-label="Улучшить ' +
              name +
              '" data-id="' +
              i +
              '" ' +
              (lv === max || price > save.gold ? 'disabled' : ''),
          ) +
          '</div>'
        );
      })
      .join('');
    modal(
      'forge',
      'Кузница',
      '<div class="inline">' +
        coin +
        amount(save.gold) +
        '</div><p>Улучшения действуют на всех героев во всех битвах.</p><div class="column">' +
        list +
        '</div><div class="actions">' +
        btn('treasury', sprite(13) + 'Реликвии · ' + Math.floor(save.stars.length / 100) + ' / 10') +
        '</div>',
    );
  }
  function treasury() {
    const total = Math.floor(save.stars.length / 100);
    const html = relics
      .map(([name, desc, art], i) =>
        btn(
          'relic',
          sprite(art) +
            '<b>' +
            name +
            '</b><small>' +
            (i >= total ? 'За уровень ' + (i + 1) * 100 : save.relic === i ? '✓ Надето' : 'Надеть') +
            '</small><small>' +
            desc +
            '</small>',
          i === save.relic ? 'chosen' : '',
          'data-id="' + i + '" ' + (i >= total ? 'disabled' : ''),
        ),
      )
      .join('');
    modal(
      'treasury',
      'Реликвии',
      '<p>Побеждайте супербоссов в конце каждого рубежа. В бой можно взять одну реликвию.</p><div class="collection treasures">' +
        html +
        '</div><div class="actions">' +
        btn('forge', 'К улучшениям') +
        '</div>',
    );
  }
  function settings() {
    const list = [
      ['muted', 'Без звука'],
      ['shake', 'Тряска камеры'],
      ['tips', 'Подсказки в бою'],
    ]
      .map(([k, t]) =>
        btn(
          'toggle',
          t + '<i></i>',
          'setting',
          'role="switch" aria-checked="' + save[k] + '" data-key="' + k + '"',
        ),
      )
      .join('');
    modal(
      'settings',
      'Настройки',
      '<div class="column">' +
        Object.entries({ music: 'Музыка', fx: 'Бой', menu: 'Меню', ambient: 'Окружение' })
          .map(
            ([k, t]) =>
              '<label class="volume">' +
              t +
              '<input type="range" aria-label="' +
              t +
              '" min="0" max="100" step="1" value="' +
              save.volumes[k] +
              '" data-volume="' +
              k +
              '"><output>' +
              save.volumes[k] +
              '%</output></label>',
          )
          .join('') +
        '<label class="quality">Графика<select id="quality">' +
        ['Авто', 'Высокая', 'Экономная']
          .map(
            (t, i) =>
              '<option value="' +
              ['auto', 'high', 'low'][i] +
              '" ' +
              (save.quality === ['auto', 'high', 'low'][i] ? 'selected' : '') +
              '>' +
              t +
              '</option>',
          )
          .join('') +
        '</select></label>' +
        list +
        '</div>' +
        (paused
          ? '<div class="actions">' + btn('close', 'К паузе', 'action primary') + '</div>'
          : '<div class="rule" style="margin:22px auto"></div><p><strong>Сохранение</strong><br>Побед — ' +
            save.stars.length +
            ' · Врагов побеждено — ' +
            amount(save.kills) +
            '</p><p class="hint">Прогресс хранится в этом браузере. Скачайте копию для переноса на другое устройство.</p><div class="actions">' +
            btn('backup', 'Скачать копию') +
            btn('load', 'Загрузить') +
            '</div>'),
      true,
    );
  }
  el.paper.addEventListener('input', (e) => {
    const key = e.target.dataset.volume;
    if (!key) return;
    const value = Number(e.target.value);
    save.volumes[key] = value;
    e.target.nextElementSibling.textContent = value + '%';
    if (value > 0) {
      save.muted = false;
      el.paper.querySelector('[data-key="muted"]').setAttribute('aria-checked', 'false');
    }
    syncMusic();
  });
  el.paper.addEventListener('change', (e) => {
    const key = e.target.dataset.volume;
    if (key) {
      store();
      if (key !== 'music')
        Sound.play({ fx: 'bow', menu: 'open', ambient: 'march' }[key], 0.36, 0, 0.2, 'test', 1, key, true);
    } else if (e.target.id === 'quality') {
      save.quality = e.target.value;
      store();
      Paint.quality(save.quality);
      Sound.ui('toggle');
    }
  });
  function ranks(sort = 'best') {
    const rank = World.rating(save),
      total = save.stars.length,
      perfect = save.stars.filter((i) => i === 3).length;
    const list = Object.entries(save.records).map(([n, r]) => ({
      n: Number(n),
      score: r[0],
      hero: r[1],
      weapon: r[2],
      ms: r[3],
      chain: r[4],
    }));
    list.sort((a, b) =>
      sort === 'chain'
        ? b.chain - a.chain || b.score - a.score
        : sort === 'speed'
          ? a.ms - b.ms
          : b.score - a.score || a.ms - b.ms,
    );
    const rows = list
      .slice(0, 10)
      .map((r, i) =>
        btn(
          'pickRecord',
          '<b>' +
            (i + 1) +
            '</b>' +
            face(r.hero) +
            '<div>Уровень ' +
            r.n +
            '<small>' +
            heroes[r.hero][0] +
            ' · ' +
            weapons[r.weapon][0] +
            '</small></div><strong>' +
            amount(r.score) +
            '<small>' +
            (r.ms / 1000).toFixed(1).replace('.', ',') +
            ' с · ×' +
            r.chain +
            '</small></strong>',
          'rankrow',
          'data-id="' + r.n + '"',
        ),
      )
      .join('');
    modal(
      'ranks',
      'Зал славы',
      '<div class="banner">' +
        badge +
        '<div><h3>' +
        rank.name +
        '</h3><div class="bar"><i style="width:' +
        rank.progress * 100 +
        '%"></i></div><small>' +
        (rank.next
          ? 'До звания «' + rank.next[1] + '» ещё ' + amount(rank.next[0] - rank.score) + ' очк.'
          : 'Высшее звание') +
        '</small></div><strong>' +
        amount(rank.score) +
        '<small>Рейтинг</small></strong></div>' +
        '<div class="medals"><div>' +
        total +
        '<small>Победы</small></div><div>' +
        perfect +
        '<small>На 3 звезды</small></div><div>' +
        Math.floor(total / 100) +
        '<small>Супербоссы</small></div></div>' +
        '<h3>Личные рекорды</h3><div class="sort">' +
        [
          ['best', 'Очки'],
          ['chain', 'Серия'],
          ['speed', 'Время'],
        ]
          .map(([key, title]) =>
            btn(
              'sort',
              title,
              key === sort ? 'selected' : '',
              'data-sort="' + key + '" aria-pressed="' + (key === sort) + '"',
            ),
          )
          .join('') +
        '</div>' +
        (rows
          ? '<p class="hint">Нажмите на запись, чтобы переиграть уровень.</p>' + rows
          : '<p>Здесь появятся десять лучших боёв. Пройдите уровень, чтобы записать свой результат.</p>') +
        '<details><summary>Как растёт рейтинг</summary><p>В зачёт идёт лучший результат каждого уровня. За победу вы получаете 100 очков, за каждую звезду ещё 100, за вождя 100, за супербосса 300. Остаток здоровья и лучшая серия без урона и прорывов дают до 40 очков каждый. Ещё 20 вы получаете за бой без прорывов.</p><p>При равном счёте сохраняется более быстрая победа. Уровни из старых сохранений дают базовые очки до переигрывания. Таблица хранится в вашем сохранении.</p></details>',
      false,
    );
  }
  function guide() {
    modal(
      'guide',
      'Как играть',
      '<div class="guidetext"><p><strong>Защищайте мост.</strong> Ведите отряд мышью, пальцем, клавишами A и D или стрелками. Отряд стреляет сам, точнее всего прямо перед собой. Прорыв орков к нижнему краю отнимает здоровье.</p><p><strong>Выбирайте ворота.</strong> Встаньте слева или справа до того, как ворота дойдут до отряда. Золотой указатель отмечает выбор. Попадания повышают бонус лучников и уменьшают штраф красных ворот. Множитель действует на лучников. В каждой десятой битве последние ворота дают выбор между умножением числа лучников в 100 раз с градом стрел и щитом на 12 секунд.</p><p><strong>Собирайте союзников.</strong> Маги бьют цепной молнией, гномы стреляют взрывными снарядами, орлы поражают несколько целей, рыцари снижают урон. Ловите награды, которые выпадают из врагов.</p><p><strong>Уклоняйтесь</strong> от красных полос. Нажмите пробел или значок справа внизу, чтобы применить умение. Пауза — Esc или P, звук — M.</p><p>В каждой битве есть босс, в каждой десятой — вождь, в каждой сотой — супербосс. Сохраните 40% здоровья для двух звёзд и 80% для трёх. За золото усиливайте армию в кузнице.</p></div><div class="actions">' +
        btn('close', 'Понятно', 'action primary') +
        '</div>',
    );
  }
  let importData;
  $('#restore').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      if (f.size > 100000) throw Error();
      importData = World.read(JSON.parse(await f.text()));
      modal(
        'load',
        'Восстановить игру?',
        '<p>Копия содержит ' +
          importData.stars.length +
          ' побед и ' +
          amount(importData.gold) +
          ' золота. Она заменит текущий прогресс.</p><div class="actions">' +
          btn('settings', 'Отмена') +
          btn('accept', 'Восстановить', 'action primary') +
          '</div>',
        true,
      );
    } catch {
      toast('Не удалось прочитать файл сохранения');
    }
  });
  function backup() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(save)], { type: 'application/json' }));
    a.download = 'dawn-level-' + save.next + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  function showLoot(t, ms = 1200) {
    clearTimeout(lootId);
    $('#loot').textContent = t;
    $('#loot').classList.toggle('live', !!t);
    lootId = setTimeout(() => {
      $('#loot').textContent = '';
      $('#loot').classList.remove('live');
    }, ms);
  }
  function event(k, v) {
    Paint.fx(k, v, match, save.shake);
    Sound.battle(k, v, match);
    if (k === 'gate') {
      const [val, key] = Battle.label(v);
      showLoot(
        v.kind === 'weapon'
          ? key + ' · +18% урона'
          : v.kind === 'mul' && v.v === 100
            ? 'Лучники ×100 · Град стрел'
            : key + ' ' + val,
      );
    }
    if (k === 'coin') {
      showLoot('+' + v.v + ' золота');
    }
    if (k === 'skill') {
      showLoot(v[3]);
    }
    if (k === 'boss') {
      syncMusic();
      showLoot('');
    }
  }
  let lastHud = 0,
    frameTime = 0,
    acc = 0;
  async function start(target = level) {
    if (pending) return;
    pending = true;
    const wait = setTimeout(() => toast('Загрузка поля боя…'), 400);
    try {
      await Paint.prepare(target);
    } catch {
      clearTimeout(wait);
      toast('Не удалось загрузить графику. Повторите запуск боя.');
      pending = false;
      return;
    }
    clearTimeout(wait);
    if ($('#toast').textContent === 'Загрузка поля боя…') $('#toast').style.display = 'none';
    pending = false;
    level = target;
    match = new Battle(level, save, event);
    pressed.clear();
    paused = false;
    prevCounter = '';
    finishDelay = 0;
    Paint.quality(save.quality);
    Paint.clear();
    hideModal();
    el.arena.hidden = false;
    el.home.hidden = true;
    const h = heroes[save.hero];
    skillButton.textContent = '';
    el.cast.disabled = false;
    $('#arena').classList.remove('duel');
    $('#vitals').innerHTML =
      face(save.hero) + '<div><b id="hp"></b><div class="bar"><i id="life"></i></div></div>';
    el.cast.querySelector('i').outerHTML = sprite(h[6]);
    el.cast.querySelector('small').textContent = h[3];
    el.cast.title = h[4];
    $('#titleLevel').textContent = 'Уровень ' + level;
    $('#bossHp').hidden = true;
    $('#loot').textContent = '';
    syncMusic();
    frameTime = performance.now();
    acc = 0;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    hud();
    Paint.paint(match, 0);
    if (document.hidden) pause();
  }
  function hud() {
    const b = match,
      l = b.level;
    const write = (id, value) => {
      const node = document.getElementById(id);
      if (node.textContent !== value) node.textContent = value;
    };
    const width = (id, v) => {
      const s = document.getElementById(id).style,
        n = Math.round(v * 100) + '%';
      if (s.width !== n) s.width = n;
    };
    const hp = Math.ceil(b.hp);
    write('hp', hp + ' / ' + b.maxHP);
    width('life', b.hp / b.maxHP);
    width('progress', b.next / l.count);
    write('subLevel', b.boss ? 'Финальная битва' : World.modes[l.mode] + ' · ' + b.next + ' / ' + l.count);
    if (b.boss) {
      if ($('#bossHp').hidden !== b.boss.hp <= 0) $('#bossHp').hidden = b.boss.hp <= 0;
      $('#arena').classList.toggle('duel', b.boss.hp > 0);
      write('bossTitle', ['', 'Босс', 'Вождь', 'Супербосс'][l.tier] + ' · ' + l.boss);
      width('bossBar', Math.max(0, b.boss.hp / b.boss.max));
    }
    const totals = [
      b.weapon,
      b.followers,
      b.mage,
      b.eagle,
      b.guard,
      b.dwarf,
      Math.ceil(b.shield),
      b.rainCount,
    ];
    const counter = totals.join();
    if (counter !== prevCounter) {
      $('#squad').innerHTML =
        '<span title="' +
        weapons[b.weapon][0] +
        '">' +
        sprite(b.weapon) +
        '</span>' +
        totals
          .slice(1)
          .map((count, i) =>
            !count
              ? ''
              : '<span title="' +
                ['Лучники', 'Маги', 'Орлы', 'Рыцари', 'Гномы', 'Щит', 'Град стрел'][i] +
                '">' +
                (i > 4
                  ? sprite(i === 5 ? 14 : 9)
                  : sprite([0, 4, 9, 5, 7][i], i === 2 ? 'guard eagle' : 'guard')) +
                amount(count) +
                (i === 5 ? ' с' : '') +
                '</span>',
          )
          .join('');
      prevCounter = counter;
    }
    const val = b.skill > 0 ? String(Math.ceil(b.skill)) : '';
    if (skillButton.textContent !== val) {
      skillButton.textContent = val;
      el.cast.disabled = !!val;
    }
    let hint = '';
    if (save.tips && level <= 3) {
      if (b.time < 3.6) hint = '←  Выберите ворота  →';
      else if (b.time < 7.8) hint = 'Ведите отряд мышью, пальцем или стрелками';
      else if (b.time < 12 && b.skill <= 0) hint = 'Умение героя · Пробел или кнопка справа';
      if (b.threats.length) hint = 'Выйдите из красной зоны!';
    }
    const streak = $('#streak');
    const milestones = Math.floor(b.streak / 10);
    if (b.streak >= 10) {
      const label = 'Серия ×' + b.streak;
      if (streak.textContent !== label) streak.textContent = label;
      if (String(milestones) !== streak.dataset.num) {
        streak.dataset.num = milestones + '';
        streak.classList.toggle('hot', b.streak >= 50);
      }
    }
    if (streak.hidden !== b.streak < 10) streak.hidden = b.streak < 10;
    write('hint', hint);
  }
  function pause() {
    if (!match || match.status !== 'battle' || paused) return;
    paused = true;
    pressed.clear();
    modal(
      'pause',
      'Пауза',
      '<h3>' +
        match.level.region[0] +
        '</h3><p>Уровень ' +
        level +
        ' · ' +
        World.modes[match.level.mode] +
        '</p><p>' +
        weapons[match.weapon][0] +
        ' · ' +
        heroes[match.hero][3] +
        '</p><div class="column">' +
        btn('resume', 'Продолжить', 'action primary') +
        btn('retry', 'Начать заново') +
        btn('guide', 'Как играть') +
        btn('settings', 'Звук и графика') +
        btn('home', 'В главное меню') +
        '</div>',
      true,
      false,
    );
    syncMusic();
  }
  function resume() {
    paused = false;
    hideModal();
    frameTime = performance.now();
    syncMusic();
  }
  function results() {
    const b = match,
      a = settlement;
    settlement = null;
    if (!a) return;
    syncMusic();
    const final = level === 1000 && a.won;
    const rewards = a.first
      ? [...heroes.filter((h) => h[2] === level + 1), ...weapons.filter((w) => w[1] === level + 1)]
          .map((h) => '<p>Награда · <strong>' + h[0] + '</strong></p>')
          .join('')
      : '';
    Sound.finish(a.won);
    const title = final
      ? 'Рассвет вернулся'
      : a.won
        ? level % 100 === 0
          ? 'Рубеж спасён'
          : 'Победа'
        : 'Рубеж пал';
    const stats =
      '<p>Уровень ' +
      level +
      ' · ' +
      b.level.region[0] +
      '</p>' +
      (a.won
        ? '<div class="rating"><span>' + '★'.repeat(a.stars) + '</span>' + '★'.repeat(3 - a.stars) + '</div>'
        : '<p>Уклоняйтесь от атак и усиливайте отряд в кузнице.</p>') +
      '<p>Побеждено врагов — ' +
      b.kills +
      '<br>Прорывов — ' +
      b.escapes +
      '</p><div class="inline rewards">' +
      coin +
      ' +' +
      a.gold +
      '</div>' +
      rewards;
    const prize =
      a.first && level % 100 === 0
        ? '<p>' +
          sprite(relics[b.level.chapter][2]) +
          ' Получена реликвия <strong>' +
          relics[b.level.chapter][0] +
          '</strong></p>'
        : '';
    const story = final
      ? '<p>Пали цепи вечной ночи. Десять земель свободны, и над Изумрудным перевалом взошло солнце. Вы завершили все 1 000 битв!</p>'
      : '';
    modal(
      'results',
      title,
      story +
        stats +
        (a.won
          ? '<div class="battle-score"><strong>' +
            amount(a.score) +
            ' очк. · ' +
            b.time.toFixed(1).replace('.', ',') +
            ' с · Серия ×' +
            b.longest +
            '</strong><br>' +
            (a.gain ? 'Рейтинг +' + a.gain : 'Рекорд уровня · ' + World.bestScore(save, level)) +
            (a.promoted ? '<br>Новое звание · ' + World.rating(save).name : '') +
            '</div>'
          : '') +
        prize +
        '<div class="column">' +
        (a.won && !final ? btn('advance', 'Дальше · Уровень ' + (level + 1), 'action primary') : '') +
        btn('retry', 'Ещё раз', a.won ? 'action' : 'action primary') +
        btn('forge', 'Кузница') +
        btn('home', 'Главное меню') +
        '</div>',
      true,
      false,
    );
  }
  function close() {
    if (screen === 'pause') resume();
    else if (screen === 'results') {
      level = save.next;
      home();
    } else if (back) {
      const f = back;
      back = null;
      f();
    } else {
      hideModal();
      refresh();
    }
  }
  document.addEventListener('click', (e) => {
    const node = e.target.closest('button');
    if (!node || node.disabled || pending || screen === 'ending') return;
    if (!initialized) enableAudio();
    else Sound.init();
    const act = node.dataset.act,
      id = Number(node.dataset.id);
    Sound.ui(
      act === 'inspect' && (screen === 'heroes' ? heroes[id][2] : weapons[id][1]) > save.next
        ? 'locked'
        : act,
    );
    switch (act) {
      case 'ranks':
        ranks();
        break;
      case 'sort':
        ranks(node.dataset.sort);
        break;
      case 'pickRecord':
        level = id;
        currentChapter = stage(level).chapter;
        map();
        break;
      case 'start':
      case 'retry':
        start();
        break;
      case 'advance':
        start(level + 1);
        break;
      case 'close':
        close();
        break;
      case 'home':
        level = save.next;
        home();
        break;
      case 'guide':
        if (screen === 'pause')
          back = () => {
            paused = false;
            pause();
          };
        guide();
        break;
      case 'cast':
        if (screen === 'battle') match.skillCast();
        break;
      case 'pause':
        pause();
        break;
      case 'resume':
        resume();
        break;
      case 'sound':
        save.muted = !save.muted;
        store();
        syncMusic();
        break;
      case 'settings':
        if (screen === 'pause')
          back = () => {
            paused = false;
            pause();
          };
        settings();
        syncMusic();
        break;
      case 'toggle': {
        const key = node.dataset.key;
        save[key] = !save[key];

        node.setAttribute('aria-checked', String(save[key]));
        store();
        syncMusic();
        break;
      }
      case 'backup':
        backup();
        break;
      case 'load':
        $('#restore').click();
        break;
      case 'accept':
        save = importData;
        Paint.quality(save.quality);
        level = save.next;

        store();
        home();
        toast('Прогресс восстановлен');
        break;
      case 'map':
        currentChapter = stage(level).chapter;
        map();
        break;
      case 'front':
        level = save.next;
        currentChapter = stage(level).chapter;
        map();
        break;
      case 'pickLevel':
        level = id;
        map();
        break;
      case 'prev':
      case 'nextChapter':
        currentChapter += act === 'prev' ? -1 : 1;
        if (currentChapter * 100 < save.next) level = Math.min(save.next, (currentChapter + 1) * 100);
        map();
        break;
      case 'weapons':
      case 'heroes':
        select(act);
        break;
      case 'audition': {
        if (save.muted || save.volumes.fx === 0) {
          toast('Звуки боя отключены в настройках');
          break;
        }
        const hero = screen === 'heroes';
        const sound = hero ? ['arrows', 'stun', 'ice', 'quake'][focusId] : weapons[focusId][6];
        Sound.play(sound, 0.39, 0, 0.24, 'test', hero ? 0.86 : 1, 'fx', true);
        break;
      }
      case 'inspect':
        select(screen, id);
        break;
      case 'equip':
        if (screen === 'heroes') save.hero = focusId;
        else save.weapon = focusId;
        store();
        home();
        break;
      case 'treasury':
        treasury();
        break;
      case 'relic':
        if (id >= Math.floor(save.stars.length / 100)) break;
        save.relic = id === save.relic ? -1 : id;
        store();
        treasury();

        break;
      case 'forge':
        if (screen === 'results' && match.status === 'settled')
          back = () => {
            if (match.hp > 0) level = Math.min(level + 1, 1000);
            home();
          };
        forge();
        break;
      case 'buy': {
        const lv = save.levels[id],
          price = cost(id, lv);
        if (lv >= upgrades[id][3] || price > save.gold) return;
        save.levels[id]++;
        save.gold -= price;
        store();

        refresh();
        forge();
        break;
      }
    }
  });
  el.modal.addEventListener('click', (e) => {
    if (!pending && e.target === el.modal && !['pause', 'results'].includes(screen)) {
      Sound.ui('close');
      close();
    }
  });
  function pointer(e) {
    if (screen !== 'battle') return;
    if (e.pointerType === 'touch') lastTouch = performance.now();
    if (e.pointerType === 'mouse' && performance.now() - lastTouch < 350) return;
    match.move(Paint.aim(e.clientX));
  }
  el.field.addEventListener('pointerdown', (e) => {
    el.field.setPointerCapture(e.pointerId);
    pointer(e);
  });
  el.field.addEventListener('pointermove', pointer);
  // Button taps must not drag the hero when a second finger casts a spell.
  el.cast.addEventListener('pointerdown', (e) => e.stopPropagation());
  window.addEventListener('keydown', (e) => {
    if (screen === 'ending') return;
    if (pending) return;
    if (e.code === 'Escape') {
      if (e.repeat) return;
      if (screen !== 'home') Sound.ui(screen === 'battle' ? 'pause' : 'close');
      if (screen === 'battle') pause();
      else if (screen !== 'home') close();
      return;
    }
    if (screen === 'home' && e.code === 'Space' && !e.repeat && e.target === document.body) {
      e.preventDefault();
      enableAudio();
      Sound.ui('start');
      start();
      return;
    }
    if (e.code === 'KeyP' && screen === 'pause' && !e.repeat) {
      Sound.ui('resume');
      resume();
      return;
    }
    if (e.code === 'KeyM' && !e.repeat && ['home', 'battle', 'pause'].includes(screen)) {
      save.muted = !save.muted;
      store();
      enableAudio();
      toast(save.muted ? 'Звук выключен' : 'Звук включён');
      return;
    }
    if (screen !== 'battle') return;
    if (['ArrowRight', 'ArrowLeft', 'KeyA', 'KeyD', 'Space', 'KeyP'].includes(e.code)) {
      e.preventDefault();
      pressed.add(e.code);
      if (e.code === 'Space' && !e.repeat) match.skillCast();
      if (e.code === 'KeyP' && !e.repeat) {
        Sound.ui('pause');
        pause();
      }
    }
  });
  window.addEventListener('keyup', (e) => pressed.delete(e.code));
  window.addEventListener('blur', () => {
    pressed.clear();
    if (screen === 'battle') pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'battle') pause();
    syncMusic();
  });
  function loop(now) {
    const elapsed = Math.min(0.09, Math.max(0, (now - frameTime) * 0.001));
    frameTime = now;
    if (screen === 'ending') {
      if (!document.hidden) {
        Paint.paint(match, elapsed);
        finishDelay -= elapsed;
        if (finishDelay <= 0) results();
      }
    } else if (screen === 'battle' && match) {
      acc += elapsed;
      const dt = 1 / 60;
      while (acc >= dt && match.status === 'battle') {
        const dir =
          Number(pressed.has('KeyD') || pressed.has('ArrowRight')) -
          Number(pressed.has('KeyA') || pressed.has('ArrowLeft'));
        if (dir) match.move(match.x + dir * dt * 2.35);
        match.tick(dt);
        acc -= dt;
      }
      Paint.paint(match, elapsed);
      if (match.status !== 'battle' || now - lastHud >= 32) {
        hud();
        lastHud = now;
      }
      if (match.status !== 'battle') {
        settlement = match.finish(save);
        store();
        screen = 'ending';
        el.cast.disabled = true;
        finishDelay = match.status === 'won' ? 0.87 : 0.65;
        syncMusic();
      }
    } else if (screen === 'home') Paint.idle(now * 0.001);
    requestAnimationFrame(loop);
  }
  Paint.quality(save.quality);
  refresh();
  requestAnimationFrame(loop);
})();
