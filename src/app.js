'use strict';
(() => {
  const $ = (s) => document.querySelector(s),
    all = (s) => [...document.querySelectorAll(s)];
  const { heroes, weapons, relics, upgrades, cost, regions, stage, clamp } = World;
  const KEY = 'dawn.guards.save.v1';
  const portal = typeof DawnPortal === 'undefined' ? null : DawnPortal;
  const storage = () => portal?.storage ?? window.localStorage;
  let platformDialog = false;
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
  const position = (i, cols, rows = cols) =>
    'style="--px:' +
    ((i % cols) * 100) / (cols - 1) +
    '%;--py:' +
    (Math.floor(i / cols) * 100) / (rows - 1) +
    '%"';
  const sprite = (i, s = '') =>
    '<i aria-hidden="true" class="sprite ' +
    (s || 'armory') +
    '" ' +
    position(i, 4, s === 'lobby' ? 2 : s ? 4 : (World.weapons.length + 8) / 4) +
    '></i>';
  // The battle already decoded these two atlases. Do not fetch a whole
  // collection to show the first two portraits or starter equipment.
  const combatSprite = (i) => (i < 16 ? sprite(i, 'relics') : sprite(i));
  const combatFace = (i) =>
    i < 2 ? '<span class="face lobby" ' + position(i + 6, 4, 2) + '></span>' : face(i);
  const face = (i) =>
    '<span class="face roster' +
    (i >= 8 ? ' medal' : '') +
    '" ' +
    position(i, 4, World.heroes.length / 4) +
    '></span>';
  const btn = (act, txt, cls = 'action', extra = '') =>
    '<button class="' + cls + '" data-act="' + act + '" ' + extra + '>' + txt + '</button>';
  const numberFormat = new Intl.NumberFormat('ru-RU');
  const amount = (n) => numberFormat.format(n);
  const star = '<i class="star" aria-hidden="true">★</i>';
  const coin = sprite(4, 'lobby');
  const el = {
    home: $('#home'),
    arena: $('#arena'),
    paper: $('#paper'),
    modal: $('#modal'),
    field: $('#field'),
    cast: $('#cast'),
    dawn: $('#dawn'),
    air: $('#air'),
    tide: $('#tide'),
    wall: $('#wall'),
  };
  const prefersTouch = () =>
    navigator.maxTouchPoints > 0 || innerWidth < 600 || matchMedia('(pointer: coarse)').matches;
  // Keep the thumb layout local to this screen. A cloud restore, a different
  // account or an exported save must never change this device preference.
  const layoutKey = 'dawn.controls.v1';
  const movementKey = 'dawn.movement.v1';
  const soundHintsKey = 'dawn.soundHints.v1';
  // Follow the existing tips setting until the player chooses a different
  // audio preference on this device. Never overwrite a cloud profile.
  let soundHints;

  const movementLabels = ['По касанию', 'Сдвиг', 'Быстрый сдвиг'];
  let movement = 0;
  let previousFingerX = null;
  let cooldownX = null;
  let leftHand = false,
    largeButtons = false;
  function setLayout() {
    el.arena.classList.toggle('left-hand', leftHand);
    el.arena.classList.toggle('large-buttons', largeButtons);
  }
  try {
    const stored = window.localStorage.getItem(layoutKey);
    leftHand = stored === 'left' || stored === 'left-large';
    largeButtons = stored === 'right-large' || stored === 'left-large';
    const hints = window.localStorage.getItem(soundHintsKey);
    if (hints === '1' || hints === '0') soundHints = hints === '1';
    const mode = window.localStorage.getItem(movementKey);
    if (mode === '1' || mode === '2') movement = Number(mode);
  } catch {}
  setLayout();
  function storeLayout() {
    setLayout();
    try {
      window.localStorage.setItem(layoutKey, (leftHand ? 'left' : 'right') + (largeButtons ? '-large' : ''));
    } catch {
      toast('Расположение кнопок сохранится до закрытия страницы.');
    }
  }
  let touch = prefersTouch();
  window.addEventListener('resize', () => {
    touch = prefersTouch();
    previousFingerX = null;
    if (screen === 'map' && followMapChoice) {
      const grid = el.paper.querySelector('.mapgrid');
      if (grid) revealMapChoice(grid, grid.querySelector('.chosen'), grid.scrollTop);
    }
  });
  let save = World.fresh(),
    level = 1,
    match = null,
    practice = null,
    lesson = null,
    screen = 'home',
    currentChapter = 0,
    focusId = 0;
  let settlement,
    readyTime = 0,
    finishDelay = 0,
    paused = false,
    pressed = new Set(),
    back = null,
    pending = false;
  let toastId,
    lootId,
    prevCounter = '',
    steering = null,
    hudPress = null,
    lastTouch = -Infinity,
    skillButton = el.cast.querySelector('b');
  // Only short-lived success messages from the menu can be superseded by a
  // new battle. Network errors and saving warnings keep their normal lifetime.
  let menuNotice = false;
  function toast(msg, transient = false) {
    menuNotice = transient;
    const t = $('#toast');
    t.style.display = 'block';
    t.textContent = msg;
    clearTimeout(toastId);
    toastId = setTimeout(() => {
      t.style.display = 'none';
    }, 3000);
  }
  const escapeHtml = (value) =>
    String(value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const guestRunKey = KEY + '.run';
  let resumeRun = null,
    run = null,
    airNext = false,
    tideNext = false,
    dawnNext = false,
    wallNext = false,
    castNext = false,
    loadingAccount = Cloud.enabled,
    accountOffline = false;
  const cloud = Cloud.client({ notify: paintCloud, adopt, report: toast });
  function readGuest() {
    save = World.fresh();
    resumeRun = null;
    try {
      const data = storage().getItem(KEY);
      if (data) {
        const parsed = JSON.parse(data);
        try {
          save = World.read(parsed, portal?.rights);
        } catch (error) {
          if (!portal) throw error;
          // Unverified paid gear must neither unlock nor reset the campaign.
          // Use free equipment in memory until the inventory can be checked.
          save = World.read(
            {
              ...parsed,
              hero: 0,
              weapon: 0,
              engraving: 0,
              rune: 0,
              banner: 0,
              heart: 0,
            },
            portal.rights,
          );
          if (!portal.verified) throw error;
        }
      }
      resumeRun = JSON.parse(storage().getItem(guestRunKey) || 'null');
      if (resumeRun && Replay.restore(resumeRun, save, undefined, portal?.rights).status !== 'battle')
        resumeRun = null;
    } catch {
      resumeRun = null;
      if (portal && !portal.verified) {
        portal.protectedSave = true;
        toast('Запись приостановлена. Проверьте покупки в лавке или перезапустите игру.');
        return;
      }
      toast('Проверьте локальное сохранение в настройках.');
    }
  }
  function adopt(p) {
    if (match) return;
    if (p) {
      save = World.read(p.state, p.rights);
      resumeRun = p.checkpoint;
    } else readGuest();
    level = resumeRun?.n || save.next;
    Paint.quality(save.quality);
    refresh();
  }
  function paintCloud() {
    const node = $('#profile');
    node.hidden = !Cloud.enabled;
    if (!Cloud.enabled) return;
    const label = cloud.player?.name || 'Войти';
    node.querySelector('span').textContent = loadingAccount ? 'Вход…' : label;
    node.title = cloud.status();
    node.dataset.state =
      cloud.issue || accountOffline ? 'error' : cloud.count ? 'pending' : cloud.player ? 'online' : 'guest';
    node.setAttribute('aria-label', 'Профиль · ' + label + ' · ' + node.title);
    if ($('#syncStatus')) $('#syncStatus').textContent = cloud.status();
    if ($('#resultSync')) $('#resultSync').textContent = cloud.status();
    const notice = $('#nextAd');
    if (notice && screen === 'results' && cloud.player)
      notice.hidden = !cloud.player.adDue || quietHere() || access('ads');
    if (screen === 'account' && cloud.player && !pending) account();
  }
  function store(action) {
    if (cloud.player) {
      const { volumes, muted, quality, tips, shake } = save;
      cloud.enqueue(action || { type: 'settings', prefs: { volumes, muted, quality, tips, shake } });
    } else {
      try {
        storage().setItem(KEY, JSON.stringify(save));
      } catch {
        toast('Память браузера недоступна. Экспортируйте прогресс в настройках.');
      }
    }
  }
  function checkpoint() {
    if (practice || !run || match?.status !== 'battle' || !run.steps) return;
    if (resumeRun?.id === run.id && resumeRun.steps === run.steps) return;
    resumeRun = structuredClone(run);
    if (cloud.player) cloud.enqueue({ type: 'checkpoint', run });
    else
      try {
        storage().setItem(guestRunKey, JSON.stringify(run));
      } catch {
        toast('Не удалось сохранить бой.');
      }
  }
  function clearRun() {
    resumeRun = null;
    if (!cloud.player)
      try {
        storage().removeItem(guestRunKey);
      } catch {}
  }
  const rights = () => cloud.player?.rights || portal?.rights || [];
  const access = (sku) => World.access(save, rights(), sku);
  const available = (hero, req) => req <= save.next || access(hero ? 'heroes' : 'arms');
  const weaponIcon = (i) =>
    i < 12 ? sprite(i) : i < 16 ? sprite(World.weapons.length + 4 + i - 12) : sprite(i + 4);
  const jewel = (i) => (i > 3 ? sprite(i === 4 ? 13 : 5) : sprite(16 + i));
  // The first six engravings run consecutively, then two per row.
  const seal = (i) => sprite(!i ? 14 : i + 23 + Math.max(0, Math.floor((i - 5) / 2)) * 2);
  let commerce = null,
    adAction = null;
  const adKey = () => 'dawn.ads.v1.guest';
  const styles = ['Без знамени', 'Лесной венец', 'Сердце огня', 'Лунный волк'];
  const pennant = (id) =>
    '<span class="pennant f' + id + '" aria-hidden="true">' + ['', '✥', '✦', '☾'][id] + '</span>';
  function banners(id = save.banner || 1) {
    if (!styles[id]) return;
    const can = World.bannerOpen(save, rights(), id);
    modal(
      'banners',
      'Знамёна рассвета',
      '<p class="hint">Знамя и светящийся след украшают отряд. Сила и место в рейтинге сохраняются.</p><div class="flag-row">' +
        styles
          .map((name, i) =>
            btn(
              'inspectBanner',
              pennant(i) +
                '<span>' +
                name +
                (World.bannerOpen(save, rights(), i) ? '' : ' · ' + World.bannerGoals[i] + ' ★') +
                '</span>',
              'flag-choice',
              'data-id="' + i + '" aria-pressed="' + (i === id) + '"',
            ),
          )
          .join('') +
        '</div><p>' +
        (can
          ? save.banner === id
            ? 'Выбрано · ' + styles[id]
            : styles[id]
          : styles[id] + ' · собрано ' + World.starsOf(save) + ' / ' + World.bannerGoals[id] + ' ★') +
        '</p><div class="actions">' +
        (id ? btn('train', 'Испытать', 'action trial', 'data-slot="banner" data-id="' + id + '"') : '') +
        (can && id !== save.banner
          ? btn('setBanner', 'Выбрать', 'action primary', 'data-id="' + id + '"')
          : '') +
        btn('shop', 'В лавку', 'link') +
        '</div>',
      true,
    );
  }
  function adSchedule() {
    const stats = cloud.player ? commerce.adStats : readAds();
    if (!stats) return '';
    const now = Date.now(),
      stars = World.starsOf(save);
    const cap = World.dailyAds(stars, cloud.player ? commerce.limits?.oneAd : stats.oneAd);
    const shown = World.adDay(stats.last) === World.adDay(now) ? stats.shown || 0 : 0;
    const wins = Math.max(0, World.adWins(stars) - stats.wins);
    const seconds = Math.ceil((stats.last + World.adInterval(stars) - now) / 1000);
    // The quota is counted by UTC day. Show that same boundary in the
    // player's local time, including on daylight-saving transitions.
    const next =
      shown >= cap
        ? 'Лимит показов исчерпан. Сброс ' +
          new Date((World.adDay(now) + 1) * 86400000).toLocaleString('ru-RU', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }) +
          ' по местному времени'
        : wins
          ? 'До паузы ещё побед · ' + wins + (seconds > 0 ? ' · не раньше чем через ' + seconds + ' с' : '')
          : seconds > 0
            ? 'Следующая пауза не раньше чем через ' + seconds + ' с'
            : 'Пауза возможна после победы';
    return (
      '<p class="hint">Показов сегодня · ' +
      shown +
      ' / ' +
      cap +
      ' · ' +
      next +
      (autoDays() ? ' · После показа реклама отключится на ' + autoDays() + ' дней' : '') +
      '</p>'
    );
  }
  const guestWeek = 'dawn.ads.week.guest';
  function autoDays() {
    if (cloud.player) return commerce?.limits?.autoDays ?? (commerce?.limits?.weekly ? 7 : 0);
    try {
      const opt = storage().getItem(guestWeek);
      return opt === '30' ? 30 : opt === '1' ? 7 : 0;
    } catch {
      return 0;
    }
  }
  const guestAdCap = 'dawn.ads.one.guest';
  function oneGuestAd(key = guestAdCap) {
    try {
      return storage().getItem(key) === '1';
    } catch {
      return false;
    }
  }
  function invoiceCooling() {
    return !!cloud.player && commerce?.limits?.newOrderAfter > Date.now();
  }
  function invoiceMessage() {
    const until = new Date(commerce.limits.newOrderAfter).toLocaleString('ru-RU', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    return (
      '<p id="invoiceDay" class="notice" role="status">Новый счёт можно открыть с ' +
      until +
      ' по местному времени. Существующие счета доступны в истории покупок.</p>'
    );
  }
  function checkoutPaused() {
    return !!cloud.player && commerce?.limits?.lockedUntil > Date.now();
  }
  function pauseMessage() {
    const until = new Date(commerce.limits.lockedUntil).toLocaleString('ru-RU', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    return (
      '<p class="notice" role="status" id="lockedPayments">Оплата заблокирована до ' +
      until +
      ' по местному времени. Полученные покупки доступны.</p>'
    );
  }
  function limitsButton() {
    if (!Cloud.enabled || !commerce || (!commerce.ad && !commerce.enabled)) return '';
    const p = commerce.limits;
    if ((!cloud.player || !commerce.enabled) && (!commerce.ad || access('ads'))) return '';
    const remaining = Math.min(p?.available ?? Infinity, p?.rollingAvailable ?? Infinity);
    const label = Number.isFinite(remaining)
      ? 'Осталось по лимиту · ' + amount(remaining) + ' ₽'
      : cloud.player && commerce.enabled
        ? 'Расходы и реклама'
        : 'Частота рекламы';
    return (
      (checkoutPaused() ? pauseMessage() : invoiceCooling() ? invoiceMessage() : '') +
      '<div class="actions">' +
      btn('limits', label, 'action trial') +
      '</div>'
    );
  }
  function showLimits() {
    const p = commerce.limits;
    const purchase = cloud.player && p && commerce.enabled;
    const one = cloud.player ? p?.oneAd : oneGuestAd();
    const ad = commerce.ad && !access('ads');
    modal(
      'limits',
      'Мои ограничения',
      '<form class="login-form" id="limitsForm" data-revision="' +
        (p?.revision || 0) +
        '" data-player="' +
        escapeHtml(cloud.player?.id || '') +
        '">' +
        (purchase
          ? '<div class="spend-summary"><div>Оплачено<b>' +
            amount(p.spent) +
            ' ₽</b></div><div>В ожидании<b>' +
            amount(p.reserved) +
            ' ₽</b></div></div>' +
            '<label class="one-ad"><input type="checkbox" name="oneInvoice" ' +
            (p.oneInvoice ? 'checked' : '') +
            '> Один новый счёт за 24 часа</label>' +
            '<p class="hint">Срок идёт с момента создания последнего счёта на любом устройстве профиля. Повторное открытие, оплата и возврат срок не меняют.</p>' +
            '<label>На одну покупку, ₽<input name="perOrder" type="number" inputmode="numeric" min="0" max="9999" step="1" value="' +
            (p.perOrder ?? '') +
            '" placeholder="Без лимита"></label>' +
            '<p class="hint">Действует и при повторном открытии счёта. Уже открытая страница кассы останется активной.</p>' +
            '<label>За последние 30 дней, ₽<input name="rolling" type="number" inputmode="numeric" min="0" max="9999" step="1" value="' +
            (p.rolling ?? '') +
            '" placeholder="Без лимита"></label>' +
            '<p class="hint" id="recentSpend">Оплачено за 30 дней · ' +
            amount(p.recent ?? 0) +
            ' ₽. Неоплаченные счета занимают лимит независимо от даты.' +
            (p.nextRelease
              ? ' Ближайшая покупка выйдет из расчёта ' +
                new Date(p.nextRelease).toLocaleString('ru-RU', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                }) +
                '.'
              : '') +
            '</p>' +
            '<label>Лимит за всё время, ₽<input name="budget" type="number" inputmode="numeric" min="0" max="9999" step="1" value="' +
            (p.budget ?? '') +
            '" placeholder="Без лимита"></label>' +
            '<p class="hint">0 запретит новые счета. Пустое поле снимает лимит. Учитываются покупки и неоплаченные счета. Возвраты не учитываются. Ранее выставленные счета остаются в силе.</p>'
          : '') +
        (purchase
          ? checkoutPaused()
            ? pauseMessage()
            : '<label>Пауза в покупках<select name="lockDays"><option value="0">Без паузы</option><option value="1">На 24 часа</option><option value="7">На 7 дней</option><option value="30">На 30 дней</option></select></label>' +
              (ad
                ? '<p class="hint">На время паузы отключим рекламу бесплатно. Если она уже отключена дольше, сохраним срок.</p>'
                : '') +
              '<p class="hint">После сохранения игра не даст перейти к оплате новых и старых счетов на всех устройствах профиля. Снять блокировку досрочно нельзя. Уже открытые страницы кассы останутся активными.</p>'
          : '') +
        (ad
          ? '<label class="one-ad"><input type="checkbox" name="oneAd" ' +
            (one ? 'checked' : '') +
            '> Не больше одной рекламы в день</label><p class="hint">Новый день начинается в 00:00 UTC. Паузы без рекламы и награды за звёзды сохраняются.</p>' +
            '<label>Пауза после каждой рекламы<select name="autoDays">' +
            [0, 7, 30]
              .map(
                (days) =>
                  '<option value="' +
                  days +
                  '" ' +
                  (days === autoDays() ? 'selected' : '') +
                  '>' +
                  (days ? days + ' дней без рекламы' : 'Обычная частота') +
                  '</option>',
              )
              .join('') +
            '</select></label>'
          : '') +
        '<p class="hint">' +
        (cloud.player
          ? 'Для всех устройств профиля ' + escapeHtml(cloud.player.name)
          : 'Для гостя в этом браузере') +
        '</p>' +
        '<div role="alert" id="authError" class="notice"></div><button class="action primary" type="submit">Сохранить</button></form>' +
        '<div class="actions">' +
        btn('shop', 'Отмена', 'link') +
        '</div>',
      true,
    );
  }
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'limitsForm') return;
    e.preventDefault();
    const form = e.target;
    work(async () => {
      const player = form.dataset.player;
      if (player !== (cloud.player?.id || '')) throw Error('Профиль изменился. Откройте лавку заново.');
      const oneAd = form.elements.oneAd?.checked ?? commerce.limits?.oneAd ?? false;
      const days = Number(form.elements.autoDays?.value ?? autoDays());
      if (!player) {
        storage().setItem(guestWeek, days === 7 ? '1' : String(days));
        storage().setItem(guestAdCap, oneAd ? '1' : '0');
      } else {
        const order = form.elements.perOrder?.value;
        const perOrder = order === undefined ? commerce.limits.perOrder : order === '' ? null : Number(order);
        const value = form.elements.budget?.value;
        const budget = value === undefined ? commerce.limits.budget : value === '' ? null : Number(value);
        try {
          commerce = await Cloud.request('shop/limits', {
            player,
            revision: Number(form.dataset.revision),
            oneAd,
            autoDays: days,
            oneInvoice: form.elements.oneInvoice?.checked,
            rolling: form.elements.rolling
              ? form.elements.rolling.value === ''
                ? null
                : Number(form.elements.rolling.value)
              : undefined,
            perOrder,
            lockDays: Number(form.elements.lockDays?.value || 0),
            budget,
          });
        } catch (error) {
          if (error.code !== 'preferences') throw error;
          commerce = await Cloud.request('shop');
          showLimits();
          $('#authError').textContent = error.message;
          return;
        }
      }
      offers();
      watchPayment();
      toast('Ограничения сохранены.');
    });
  });
  // Keep the advertised free route in sync with progression when a chapter ships.
  const lastHero = amount(Math.max(...heroes.map((h) => h[2])));
  const lastWeapon = amount(Math.max(...weapons.map((w) => w[1])));
  const lastEngraving = amount(Math.max(...World.engravings.map((e) => e[1])));
  const lastRune = amount(Math.max(...World.runes.map((r) => r[1])));
  // A packaged client can offer ads without a store. Keep the account site's own rules intact.
  const freeEdition = () => !Cloud.enabled && !portal?.restore;
  const showAdReward = () => !freeEdition() || portal?.ads;
  function offers() {
    const stars = World.starsOf(save);
    const enabled = commerce?.enabled,
      demo = commerce?.mode === 'demo',
      test = commerce?.mode === 'test';
    const catalog = commerce?.products || World.products;
    const caption = portal?.restore
      ? 'Разовые покупки привязаны к Яндекс Играм. Все награды можно получить за прохождение.'
      : !Cloud.enabled
        ? 'В автономной игре все награды открываются за прохождение.'
        : !enabled
          ? 'Сейчас покупки отключены. Все возможности открываются за прохождение.'
          : demo
            ? 'Демонстрация магазина. Деньги не списываются.'
            : test
              ? 'Тестовый магазин Robokassa. Используйте только тестовые данные.'
              : 'Разовые покупки привязаны к профилю сайта. Подписки нет. За ранее купленную часть комплекта действует скидка.';
    const bundleOf = (sku) => Object.keys(World.bundles).find((key) => World.bundles[key].includes(sku));
    const pendingPrice = (credit) =>
      credit?.currentPrice != null
        ? 'Сейчас в лавке дешевле · ' + credit.currentPrice + ' ₽'
        : 'Сумма уже выставленного счёта сохранена';
    const pendingOrder = (sku) => commerce?.history?.some((o) => o.sku === sku && o.status === 'pending');
    const items = catalog
      .map(([sku, name, note, price, goal, credit], i) => {
        // Keep the catalog indices used by the map, hero, gear and purchase buttons.
        if (sku === 'ads' && !showAdReward()) return '';
        const bundle = bundleOf(sku);
        const paid = rights().includes(sku) || (bundle && rights().includes(bundle)),
          ready = access(sku);
        const parts = World.bundles[sku];
        if (parts) {
          const travel = sku === 'journey';
          if (!enabled || (travel && !commerce.ad) || parts.some((key) => access(key) || pendingOrder(key)))
            return '';
          const saving = catalog.filter(([k]) => parts.includes(k)).reduce((n, p) => n + p[3], 0) - price;
          return (
            '<article class="bundle ' +
            sku +
            '">' +
            (travel ? jewel(3) : face(63)) +
            '<div><h3>' +
            escapeHtml(name) +
            '</h3><p>' +
            escapeHtml(note) +
            (pendingOrder(sku)
              ? ' · ' + pendingPrice(credit)
              : (credit?.completed
                  ? ' · скидка за прохождение ' + credit.levelDiscount + ' ₽'
                  : credit?.milestone
                    ? ' · скидка за звёзды ' + credit.starsDiscount + ' ₽'
                    : '') +
                ' · вместе дешевле на ' +
                saving +
                ' ₽') +
            '</p><small>' +
            (travel
              ? 'За игру · экспедиции за 100 ★, без рекламы за 150 ★'
              : `За игру · все герои к ур. ${lastHero}, оружие к ур. ${lastWeapon}`) +
            '</small></div>' +
            (cloud.player
              ? btn(
                  'order',
                  (checkoutPaused() || (invoiceCooling() && !pendingOrder(sku))
                    ? 'Условия'
                    : demo
                      ? 'Проба'
                      : pendingOrder(sku)
                        ? 'Продолжить'
                        : 'Открыть') +
                    ' · ' +
                    price +
                    ' ₽',
                  'action primary',
                  'data-id="' + i + '"',
                )
              : btn('account', 'Войти · ' + price + ' ₽')) +
            '</article>'
          );
        }
        const relatedPending = World.bundles[bundle]?.some((k) => k !== sku && pendingOrder(k));
        const canBuy = enabled && (sku !== 'ads' || commerce.ad) && !pendingOrder(bundle) && !relatedPending;
        const threshold = goal || (sku === 'heroes' ? heroes.at(-1)[2] : weapons.at(-1)[1]);
        const progress = Math.min(threshold, goal ? stars : save.next);
        const free = goal
          ? 'Наберите ' + goal + ' звёзд'
          : (sku === 'heroes' ? 'Все герои с уровня ' : 'Весь арсенал с уровня ') + amount(threshold);
        const awaiting = pendingOrder(sku);
        const flags = sku === 'banners',
          gems = sku === 'hearts';
        const priceLabel = portal?.prices.get(sku);
        const button =
          priceLabel && !ready
            ? btn(
                'platformBuy',
                'Купить · ' + escapeHtml(priceLabel),
                'action primary',
                'data-id="' + i + '"',
              )
            : gems && ready
              ? btn('hearts', 'Выбрать сердце', 'action primary')
              : flags && ready
                ? btn('banners', 'Выбрать знамя', 'action primary')
                : (flags || gems) && !canBuy
                  ? ''
                  : ready
                    ? btn(
                        ['perks', 'map', 'weapons', 'heroes'][i],
                        ['Условия', 'Выбрать уровень', 'К оружию', 'К героям'][i],
                        'action primary',
                      )
                    : !canBuy
                      ? btn(
                          ['map', 'map', 'weapons', 'heroes'][i],
                          ['В кампанию', 'В кампанию', 'К оружию', 'К героям'][i],
                        )
                      : !cloud.player
                        ? btn('account', 'Войти для покупки')
                        : btn(
                            'order',
                            (checkoutPaused() || (invoiceCooling() && !awaiting)
                              ? 'Условия · '
                              : demo
                                ? 'Проба · '
                                : awaiting
                                  ? 'Продолжить · '
                                  : credit?.bundle
                                    ? 'Доплатить · '
                                    : 'Открыть · ') +
                              price +
                              ' ₽',
                            'action primary',
                            'data-id="' + i + '"',
                          );
        return (
          (gems
            ? '<article class="offer flag-offer heart-offer">' + heartIcon(save.heart || 4)
            : flags
              ? '<article class="offer flag-offer">' + pennant(save.banner || 3)
              : '<article class="offer">') +
          (flags || gems ? '' : sku === 'heroes' ? face(62) : jewel([2, 0, 1][i])) +
          '<h3>' +
          escapeHtml(name) +
          '</h3><p>' +
          escapeHtml(note) +
          (!ready && canBuy && awaiting
            ? '<br><span class="discount">' + pendingPrice(credit) + '</span>'
            : credit?.earned && !ready && canBuy
              ? '<br><span class="discount">Открыто за игру · ' +
                credit.earned +
                ' из ' +
                (flags ? 3 : 4) +
                '. Скидка ' +
                credit.discount +
                ' ₽</span>'
              : credit?.completed && !ready && canBuy
                ? '<br><span class="discount">Пройдено ' +
                  amount(credit.completed) +
                  ' ур. · скидка ' +
                  credit.levelDiscount +
                  ' ₽' +
                  (credit.bundle ? ' · за комплект ещё ' + credit.discount + ' ₽' : '') +
                  '</span>'
                : credit?.milestone && !ready && canBuy
                  ? '<br><span class="discount">Скидка за ' +
                    credit.milestone +
                    ' ★ · ' +
                    credit.starsDiscount +
                    ' ₽' +
                    (credit.bundle ? ' · за комплект ещё ' + credit.discount + ' ₽' : '') +
                    '</span>'
                  : credit && !ready && canBuy
                    ? '<br><span class="discount">До комплекта «' +
                      escapeHtml(credit.bundle) +
                      '» · скидка ' +
                      credit.discount +
                      ' ₽</span>'
                    : '') +
          (!ready && canBuy && !cloud.player ? ' · ' + price + ' ₽' : '') +
          '</p><div class="earning">' +
          '<small>' +
          (paid ? 'В профиле' : ready ? 'Открыто за игру' : free) +
          '</small><div class="bar"><i style="width:' +
          (paid ? 100 : (progress / threshold) * 100) +
          '%"></i></div><small>' +
          (paid ? 'Доступ активен' : amount(progress) + ' / ' + amount(threshold) + (goal ? ' ★' : ' ур.')) +
          '</small></div>' +
          (gems && !ready
            ? '<div class="actions">' + btn('hearts', 'Испытать', 'action trial') + button + '</div>'
            : flags && !ready
              ? '<div class="actions">' + btn('banners', 'Примерить', 'action trial') + button + '</div>'
              : button) +
          '</article>'
        );
      })
      .join('');
    modal(
      'shop',
      'Лавка рассвета',
      '<p class="hint">' +
        caption +
        '</p>' +
        ((commerce?.ad || portal?.ads) && !access('ads')
          ? '<div class="ad-control">' +
            (quietHere()
              ? '<span>' +
                quietLabel() +
                '</span>' +
                (quietDeadline() < Date.now() + 23 * 3600000
                  ? btn('quietToday', 'Продлить до 24 часов · бесплатно', 'action trial')
                  : '')
              : adSchedule() + btn('quietToday', 'Без рекламы на 24 часа · бесплатно', 'action trial')) +
            (stars < World.adWeekStars && quietDeadline() < Date.now() + 86400000 * 6
              ? '<small>До бесплатной паузы на неделю · ещё ' + (World.adWeekStars - stars) + ' ★</small>'
              : stars >= World.adWeekStars && quietDeadline() < Date.now() + 86400000 * 6
                ? btn('quietWeek', 'Без рекламы на 7 дней · бесплатно', 'action trial')
                : '') +
            (stars >= World.adFortnightStars &&
            stars < World.adMonthStars &&
            quietDeadline() < Date.now() + 86400000 * 13
              ? btn('quietFortnight', 'Без рекламы на 14 дней · бесплатно', 'action trial')
              : stars >= World.adWeekStars && stars < World.adFortnightStars
                ? '<small>До паузы на 14 дней · ещё ' + (World.adFortnightStars - stars) + ' ★</small>'
                : '') +
            (stars >= World.adMonthStars && quietDeadline() < Date.now() + 86400000 * 29
              ? btn('quietMonth', 'Без рекламы на 30 дней · бесплатно', 'action trial')
              : stars >= World.adFortnightStars && stars < World.adMonthStars
                ? '<small>До паузы на 30 дней · ещё ' + (World.adMonthStars - stars) + ' ★</small>'
                : '') +
            '<details class="ad-rules"><summary>Все условия пауз без рекламы</summary>' +
            '<small>Реклама отключается автоматически за звёзды. За 25 ★ — на 7 дней, за 50 ★ — на 14 дней, за 75 ★ — на 30 дней. Повторные бои проходят без рекламных пауз. За первую победу с одной звездой вы получите 20 минут без рекламы. Всегда действует самая длинная пауза. Первая победа на уровнях 5, 15, 25 и далее даёт 15 минут без рекламы. На каждом 10-м уровне — час, на каждом 100-м — сутки. Улучшите результат пройденного уровня и получите 10 минут без рекламы за каждую новую звезду.</small></details>' +
            '</div>'
          : '') +
        limitsButton() +
        '<div class="offers">' +
        items +
        '</div>' +
        '<p class="hint">В экспедициях доступны все битвы с временным снаряжением. Золото, звёзды кампании и рейтинг за них не начисляются. С досрочным героем, оружием, гравировкой, сердцем или руной очки идут только в личный рейтинг.</p>' +
        '<div class="actions">' +
        btn('perks', showAdReward() ? 'Реклама и награды' : 'Как открыть награды', 'link') +
        (portal?.restore ? btn('platformRestore', 'Проверить покупки', 'link') : '') +
        (Cloud.enabled && cloud.player ? btn('restoreBuys', 'Проверить покупки', 'link') : '') +
        '</div>' +
        (commerce?.history?.some((o) => o.status === 'pending')
          ? '<p class="notice" role="status">Ожидает оплаты. Если деньги уже списаны, дождитесь подтверждения кассы. Не оплачивайте счёт повторно.</p>'
          : '') +
        (commerce?.history?.length && cloud.player ? btn('orders', 'История покупок', 'action trial') : '') +
        seller(),
    );
  }
  const orderFilters = [
    ['all', 'Все'],
    ['pending', 'Ожидают'],
    ['paid', 'Оплачены'],
    ['revoked', 'Возвраты'],
  ];
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'invoiceSearch') return;
    e.preventDefault();
    const input = e.target.elements.invoice;
    const value = Number(input.value);
    if (!Number.isSafeInteger(value) || value < 1) {
      input.setCustomValidity('Введите положительный номер счёта.');
      input.reportValidity();
      return;
    }
    orderBook(null, 'all', value);
  });
  document.addEventListener('input', (e) => {
    if (e.target.form?.id === 'invoiceSearch') e.target.setCustomValidity('');
  });
  const currentProduct = () => $('#orderProduct')?.value || null;
  const currentDays = () => Number($('#orderPeriod')?.value || 0);
  document.addEventListener('change', (e) => {
    if (!['orderProduct', 'orderPeriod'].includes(e.target.id) || screen !== 'orders') return;
    orderBook(null, $('#orderProduct').dataset.status, null, currentProduct(), currentDays());
  });
  function orderBook(before = null, status = 'all', invoice = null, sku = null, days = 0, refresh = false) {
    const player = cloud.player?.id;
    if (!player) return;
    work(async () => {
      const { orders, next, totals } = await Cloud.request('shop/orders', {
        player,
        before,
        status,
        invoice,
        sku,
        days,
      });
      // Re-read entitlements after the ledger, so a newly paid invoice
      // unlocks its reward even if the player closes the history directly.
      if (refresh && cloud.player?.id === player) await cloud.reload();
      if (cloud.player?.id !== player || !['shop', 'orders'].includes(screen)) return;
      const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
      const cards = orders
        .map((o) => {
          const title = World.products.find((p) => p[0] === o.sku)?.[1] || o.sku;
          const status = { pending: 'Ожидает оплаты', paid: 'Оплачен', revoked: 'Возврат' }[o.status];
          return (
            '<article class="order-row"><strong>' +
            escapeHtml(title) +
            '</strong><b>' +
            amount(o.price) +
            ' ₽</b><span>Счёт № ' +
            o.invoice +
            ' · ' +
            date.format(o.created) +
            '</span><span class="order-' +
            o.status +
            '">' +
            status +
            (o.status === 'pending'
              ? '</span><span>Сумма учтена в лимитах. Если деньги списаны, не платите повторно.'
              : ' · ' + date.format(o.updated)) +
            '</span></article>'
          );
        })
        .join('');
      modal(
        'orders',
        'История покупок',
        (commerce.mode === 'demo'
          ? '<p class="notice">Демонстрация без оплаты</p>'
          : commerce.mode === 'test'
            ? '<p class="notice">Тестовый режим Robokassa</p>'
            : '') +
          '<p class="hint">' +
          escapeHtml(cloud.player.name) +
          ' · время этого устройства</p>' +
          '<label class="order-product">Покупки<select id="orderProduct" data-status="' +
          status +
          '"><option value="">Все товары</option>' +
          World.products
            .map(
              ([key, title]) =>
                '<option value="' +
                key +
                '"' +
                (key === sku ? ' selected' : '') +
                '>' +
                escapeHtml(title) +
                '</option>',
            )
            .join('') +
          '</select></label>' +
          '<label class="order-product">Период<select id="orderPeriod">' +
          [0, 7, 30, 90]
            .map(
              (d) =>
                '<option value="' +
                d +
                '"' +
                (days === d ? ' selected' : '') +
                '>' +
                (d ? 'Последние ' + d + ' дней' : 'Всё время') +
                '</option>',
            )
            .join('') +
          '</select></label>' +
          (days
            ? '<p class="hint" id="periodNote">За последние ' +
              days +
              ' дней по дате оплаты, возврата или выставления неоплаченного счёта. Лимиты покупок не меняются.</p>'
            : '') +
          (totals
            ? '<div class="order-summary" aria-label="' +
              (sku ? 'Суммы по товару' : 'Все заказы профиля') +
              '">' +
              '<div>Оплачено ' +
              (days ? 'за период' : 'за всё время') +
              '<b>' +
              amount(totals.paid) +
              ' ₽</b></div>' +
              (days && days <= 30
                ? ''
                : '<div>Из них за 30 дней<b>' + amount(totals.recent) + ' ₽</b></div>') +
              '<div>Ожидает оплаты<b>' +
              amount(totals.pending) +
              ' ₽</b></div>' +
              '<div>Возвраты<b>' +
              amount(totals.returned) +
              ' ₽</b></div></div>'
            : '') +
          '<form class="login-form" id="invoiceSearch"><label>Номер счёта<input inputmode="numeric" name="invoice" pattern="[0-9]+" maxlength="16" placeholder="Поиск по всем товарам" required value="' +
          (invoice ?? '') +
          '"></label><button class="action trial" type="submit">Найти</button></form>' +
          (invoice ? '<p class="hint" role="status">Поиск по всем заказам · № ' + invoice + '</p>' : '') +
          '<div class="filter-kit order-filters" role="group" aria-label="Статус заказа">' +
          orderFilters
            .map(([value, label], i) =>
              btn(
                'orderFilter',
                label,
                '',
                'data-id="' + i + '" aria-pressed="' + (!invoice && value === status) + '"',
              ),
            )
            .join('') +
          '</div>' +
          '<div class="actions"><button type="button" class="action trial" id="refreshOrders">Обновить историю</button></div>' +
          (refresh
            ? '<p class="hint" role="status">История обновлена · ' + date.format(Date.now()) + '</p>'
            : '') +
          (cards ||
            '<p class="hint" role="status">' +
              (invoice
                ? 'Счёт в этом профиле не найден'
                : status === 'all'
                  ? sku
                    ? days
                      ? 'За этот период нет заказов по товару'
                      : 'По этому товару нет заказов'
                    : days
                      ? 'За этот период нет заказов'
                      : 'Заказов пока нет'
                  : 'Нет заказов с таким статусом') +
              '</p>') +
          '<div class="actions">' +
          (before
            ? btn(
                'orderFilter',
                'К последним',
                'link',
                'data-id="' + orderFilters.findIndex((f) => f[0] === status) + '"',
              )
            : '') +
          (next
            ? btn(
                'olderOrders',
                'Более ранние',
                'action trial',
                'data-filter="' + status + '" data-id="' + next + '"',
              )
            : '') +
          btn('restoreBuys', 'Проверить покупки и вернуться', 'action primary') +
          '</div>' +
          seller(),
        true,
      );
      // Refresh exactly the displayed page. Never submit the search input
      // again or resume a checkout when a payment notification is delayed.
      const update = $('#refreshOrders');
      update.onclick = () => orderBook(before, status, invoice, sku, days, true);
      if (refresh) update.focus({ preventScroll: true });
    });
  }
  function seller() {
    if (!commerce?.operator) return '';
    return (
      '<p class="hint">' +
      escapeHtml(commerce.operator) +
      ' · ' +
      escapeHtml(commerce.support || '') +
      '</p>' +
      [
        ['terms', 'Условия покупки'],
        ['privacy', 'Данные'],
      ]
        .map(([key, title]) =>
          commerce[key]
            ? '<a class="policy" target="_blank" rel="noopener noreferrer" href="' +
              escapeHtml(commerce[key]) +
              '">' +
              title +
              '</a>'
            : '',
        )
        .join('')
    );
  }
  let shopPoll;
  function watchPayment(round = 0) {
    clearTimeout(shopPoll);
    const player = cloud.player?.id;
    if (!player || round >= 12 || !commerce?.history?.some((o) => o.status === 'pending')) return;
    shopPoll = setTimeout(
      async () => {
        const active = () =>
          screen === 'shop' && !pending && cloud.player?.id === player && !cloud.count && !cloud.issue;
        if (!active()) return;
        try {
          const data = await Cloud.request('shop');
          if (!active()) return;
          if (data.history.some((o) => o.status === 'paid' && !rights().includes(o.sku))) {
            const profile = (await Cloud.request('me')).profile;
            if (!active() || profile?.id !== player) return;
            await cloud.connect(profile);
            commerce = data;
            offers();
            watchPayment(round + 1);
            toast('Оплата подтверждена. Покупка доступна на всех устройствах.');
            return;
          }
        } catch {}
        if (active()) watchPayment(round + 1);
      },
      round === 0 ? 1800 : 5000,
    );
  }
  function platformOrder(index) {
    if (!portal?.restore) return;
    work(async () => {
      platformDialog = true;
      syncMusic();
      try {
        if (index === undefined) {
          await portal.restore();
          if (portal.protectedSave) {
            portal.protectedSave = false;
            readGuest();
            level = resumeRun?.n || save.next;
            Paint.quality(save.quality);
            refresh();
          } else save = World.read(save, rights());
          toast('Покупки проверены.');
        } else {
          const sku = World.products[index]?.[0];
          if (!sku || access(sku) || !portal.prices.has(sku)) return;
          const confirmed = await portal.purchase(sku);
          toast(confirmed ? 'Награда доступна.' : 'Покупка не подтверждена.');
        }
      } catch {
        toast('Нет ответа от площадки. Проверьте покупки перед повторной оплатой.');
      } finally {
        platformDialog = false;
        syncMusic();
        offers();
      }
    });
  }
  function loadShop(refresh = false) {
    if (!Cloud.enabled) {
      offers();
      return;
    }
    work(async () => {
      if (refresh && cloud.player) await cloud.reload();
      try {
        commerce = await Cloud.request('shop');
      } catch {
        commerce = null;
        toast('Магазин недоступен. Прогресс за игру сохраняется.');
      }
      offers();
      watchPayment();
    });
  }
  function cartSummary(sku, price, invoice) {
    if (invoice)
      return (
        '<aside class="next-price" role="status">Счёт № ' +
        invoice.invoice +
        ' · ' +
        price +
        ' ₽<br>Выставлен ' +
        new Date(invoice.created).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) +
        ' по местному времени. Если вы уже заплатили, проверьте статус. Повторно платить не нужно.</aside><div class="actions">' +
        btn('restoreBuys', 'Проверить оплату', 'action trial') +
        '</div>'
      );
    const key = Object.keys(World.bundles).find((k) => World.bundles[k].includes(sku));
    if (!key || (key === 'journey' && !commerce.ad)) return '';
    const parts = World.bundles[key];
    if (
      parts.some(access) ||
      commerce.history.some((o) => o.status === 'pending' && (o.sku === key || parts.includes(o.sku)))
    )
      return '';
    const i = commerce.products.findIndex((row) => row[0] === key);
    if (i < 0) return '';
    const bundle = commerce.products[i];
    const other = commerce.products.find((row) => parts.includes(row[0]) && row[0] !== sku);
    if (
      checkoutPaused() ||
      invoiceCooling() ||
      bundle[3] >
        Math.min(
          commerce.limits?.available ?? Infinity,
          commerce.limits?.perOrder ?? Infinity,
          commerce.limits?.rollingAvailable ?? Infinity,
        )
    )
      return '';
    const extra = bundle[3] - price;
    if (!other || extra <= 0 || extra >= other[3]) return '';
    return (
      '<aside class="order-choice">Ещё за ' +
      extra +
      ' ₽ в комплект входит «' +
      escapeHtml(other[1]) +
      '». ' +
      btn(
        'order',
        'Сравнить · ' + escapeHtml(bundle[1]) + ' за ' + bundle[3] + ' ₽',
        'link',
        'data-id="' + i + '"',
      ) +
      '</aside>'
    );
  }
  function nextDiscount(sku) {
    const next = commerce?.upcoming?.[sku];
    if (!next) return '';
    const label = next.byLevel ? 'До цели осталось пройти уровней · ' : 'Осталось набрать звёзд · ';
    const target = next.withinLimit;
    const freePart = target?.free && World.products.find((p) => p[0] === target.free);
    const plan = target
      ? '<aside id="withinLimit" class="next-price">' +
        (freePart
          ? '«' + escapeHtml(freePart[1]) + '» откроется бесплатно'
          : 'В пределах вашего лимита · ' + amount(target.price) + ' ₽') +
        '<br>' +
        label +
        amount(target.remaining) +
        '</aside>'
      : '';
    const unlock = next.free && World.products.find((p) => p[0] === next.free);
    const reward = unlock
      ? '«' + unlock[1] + '» откроется бесплатно'
      : 'Цена снизится до ' + next.price + ' ₽';
    return (
      '<aside class="next-price">' +
      label +
      amount(next.remaining) +
      '<br><b>' +
      reward +
      '</b></aside>' +
      plan
    );
  }
  function confirmOrder(id) {
    clearTimeout(toastId);
    $('#toast').style.display = 'none';
    if (!cloud.player || !commerce?.enabled) return;
    const [sku, name, note, price, goal, credit] = commerce.products[id],
      demo = commerce.mode === 'demo',
      invoice = commerce.history.find((o) => o.status === 'pending' && o.sku === sku);
    const currentPrice = invoice && credit?.currentPrice;
    const budget = commerce.limits?.available;
    const locked = checkoutPaused(),
      waiting = !invoice && invoiceCooling();
    const perOrder = commerce.limits?.perOrder;
    const over = perOrder != null && price > perOrder;
    const recentLeft = commerce.limits?.rollingAvailable;
    const release = !invoice && commerce.rollingDates?.[sku];
    // Round up to a full minute so the label never promises an early checkout.
    const limitDate =
      release &&
      new Date(Math.ceil(release / 60000) * 60000).toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    const blocked =
      waiting ||
      over ||
      (!invoice && ((budget != null && budget < price) || (recentLeft != null && recentLeft < price)));
    const terms =
      sku === 'hearts'
        ? 'Сердца открываются по одному за 9, 24, 45 и 75 звёзд. До получения нужных звёзд с выбранным сердцем доступен только личный зачёт. В Арсенал и Союз стражей сердца не входят.'
        : sku === 'banners'
          ? 'Знамёна открываются за 20, 40 и 60 звёзд. Покупка сразу открывает оставшиеся стили.'
          : sku === 'journey'
            ? 'Экспедиции без наград кампании доступны за 100 звёзд. Рекламные паузы исчезнут за 150 звёзд.'
            : goal
              ? 'Бесплатно за ' + goal + ' звёзд.'
              : sku === 'guild'
                ? `Оба набора входят в стоимость. Все герои доступны с уровня ${lastHero}, арсенал с уровня ${lastWeapon}. Карта и отключение рекламы продаются отдельно.`
                : sku === 'heroes'
                  ? `Последний герой откроется на уровне ${lastHero}.`
                  : `Гравировки открываются к уровню ${lastEngraving}, руны к уровню ${lastRune}, оружие к уровню ${lastWeapon}.`;
    modal(
      'order',
      escapeHtml(name),
      '<div class="product">' +
        (sku === 'hearts'
          ? heartIcon(4)
          : sku === 'banners'
            ? pennant(3)
            : sku === 'journey'
              ? jewel(3)
              : sku === 'guild'
                ? face(63)
                : sku === 'heroes'
                  ? face(62)
                  : jewel([2, 0, 1][id])) +
        '</div><p>' +
        escapeHtml(note) +
        '. ' +
        terms +
        (credit?.earned
          ? '</p><p class="discount">За игру открыто ' +
            credit.earned +
            ' из ' +
            (sku === 'banners' ? 3 : 4) +
            '. Осталось открыть ' +
            credit.remaining +
            '. Скидка ' +
            credit.discount +
            ' ₽. К оплате ' +
            price +
            ' ₽.'
          : credit?.completed
            ? '</p><p class="discount">За прохождение ' +
              amount(credit.completed) +
              ' уровней скидка ' +
              credit.levelDiscount +
              ' ₽.' +
              (credit.bundle ? ' За первую покупку ещё −' + credit.discount + ' ₽.' : '') +
              ' К оплате ' +
              price +
              ' ₽.'
            : credit?.milestone
              ? '</p><p class="discount">Скидка за ' +
                credit.milestone +
                ' ★ — ' +
                credit.starsDiscount +
                ' ₽.' +
                (credit.bundle ? ' За первую покупку ещё −' + credit.discount + ' ₽.' : '') +
                ' К оплате ' +
                price +
                ' ₽. Звёзды сохраняются.'
              : commerce.history.some((o) => o.sku === sku && o.status === 'pending')
                ? '</p><p class="discount">Открыт ранее выставленный счёт на ' +
                  price +
                  ' ₽. Сумма зафиксирована при создании заказа.'
                : credit
                  ? '</p><p class="discount">Учли прошлую покупку. Доплата до комплекта «' +
                    escapeHtml(credit.bundle) +
                    '» составляет ' +
                    price +
                    ' ₽. Экономия ' +
                    credit.discount +
                    ' ₽.'
                  : '') +
        '</p>' +
        nextDiscount(sku) +
        (currentPrice != null
          ? '<aside id="lowerPrice" class="next-price" role="status"><b>Цена снизилась до ' +
            currentPrice +
            ' ₽</b><br>Счёт № ' +
            invoice.invoice +
            ' остался на ' +
            price +
            ' ₽. Разница — ' +
            (price - currentPrice) +
            ' ₽. Сумму выставленного счёта изменить нельзя. Вы можете продолжать игру и открыть награду бесплатно.</aside>'
          : '') +
        cartSummary(sku, price, invoice) +
        (perOrder != null
          ? '<aside id="orderLimit" class="next-price">Лимит на покупку · ' +
            amount(perOrder) +
            ' ₽' +
            (over ? ' · Цена выше на ' + amount(price - perOrder) + ' ₽' : '') +
            '</aside>'
          : '') +
        (recentLeft != null
          ? '<aside id="rollingLeft" class="next-price">За 30 дней · ' +
            (invoice
              ? 'этот счёт уже учтён'
              : price > recentLeft
                ? 'не хватает ' + amount(price - recentLeft) + ' ₽'
                : 'после покупки останется ' + amount(recentLeft - price) + ' ₽') +
            '</aside>'
          : '') +
        (release
          ? '<aside id="rollingDate" class="next-price" role="status">' +
            (release > Date.now()
              ? 'При текущей цене сумма впишется в лимиты с ' +
                limitDate +
                ' по местному времени, если расходы не изменятся.'
              : 'Срок расчёта прошёл. Обновите лавку для проверки цены и лимитов.') +
            '</aside>'
          : '') +
        (budget != null
          ? '<aside id="budgetLeft" class="next-price">' +
            (invoice
              ? 'Сумма уже учтена в лимите.'
              : price > budget
                ? 'Лимит расходов · не хватает ' + amount(price - budget) + ' ₽'
                : 'После покупки останется ' + amount(budget - price) + ' ₽ по лимиту') +
            '</aside>'
          : '') +
        (locked ? pauseMessage() : waiting ? invoiceMessage() : '') +
        (blocked || locked ? btn('limits', 'Мои ограничения', 'action trial') : '') +
        (commerce.ad && !access('ads') && !['ads', 'journey'].includes(sku)
          ? '<p class="hint">После подтверждения покупки реклама отключится минимум на 7 дней. Более долгую паузу сохраним.</p>'
          : '') +
        '<p class="hint">Разовая покупка для профиля ' +
        escapeHtml(cloud.player.name) +
        '. Доступ сохраняется при входе на другом устройстве. Подписок нет.</p>' +
        (demo
          ? '<p class="notice">Демонстрация без оплаты</p>'
          : commerce.mode === 'test'
            ? '<p class="notice">Тестовый режим Robokassa</p>'
            : '') +
        seller() +
        (blocked || locked
          ? ''
          : '<form class="login-form" id="purchase" data-player="' +
            escapeHtml(cloud.player.id) +
            '" data-invoice="' +
            (invoice?.invoice || '') +
            '" data-price="' +
            price +
            '" data-review="' +
            (currentPrice ?? '') +
            '" data-sku="' +
            sku +
            '" method="post">' +
            (demo
              ? ''
              : '<label>Почта для чека<input type="email" name="email" required maxlength="254" autocomplete="email"></label><p class="hint">Почту передадим Robokassa. Реквизиты карты вводятся на стороне платёжной системы.</p>') +
            (invoice
              ? '<label class="transfer"><input type="checkbox" name="unpaid" required>Я проверил статус. Списания по этому счёту не было.</label>'
              : '') +
            (currentPrice != null
              ? '<label class="transfer"><input type="checkbox" name="review" required>Я выбираю прежний счёт на ' +
                price +
                ' ₽. Текущая цена — ' +
                currentPrice +
                ' ₽.</label>'
              : '') +
            '<div role="alert" id="authError" class="notice"></div><button class="action primary" type="submit">' +
            (demo
              ? 'Подтвердить без списания'
              : (invoice ? 'К счёту № ' + invoice.invoice + ' · ' : 'Перейти к оплате · ') + price + ' ₽') +
            '</button></form>') +
        '<div class="actions">' +
        btn('shop', 'Отмена', 'link') +
        '</div>',
      true,
    );
  }
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'purchase') return;
    e.preventDefault();
    const form = e.target;
    work(async () => {
      await cloud.flush();
      if (cloud.issue) throw Error('Сначала завершите синхронизацию профиля.');
      if (!cloud.player || String(cloud.player.id) !== form.dataset.player)
        throw Error('Профиль сменился. Откройте лавку заново.');
      const player = cloud.player.id,
        sku = form.dataset.sku;
      const price = Number(form.dataset.price);
      let result;
      try {
        result = await Cloud.request('checkout', {
          player,
          sku,
          price,
          invoice: form.dataset.invoice ? Number(form.dataset.invoice) : null,
          reviewedPrice: form.elements.review?.checked ? Number(form.dataset.review) : undefined,
          email: new FormData(form).get('email'),
        });
      } catch (err) {
        if (
          ![
            'price',
            'owned',
            'changed',
            'pending',
            'budget',
            'rolling',
            'perOrder',
            'invoiceDay',
            'checkoutLocked',
          ].includes(err.code)
        )
          throw err;
        // A second device may have unlocked this item. Never resubmit at a changed price.
        await cloud.reload();
        if (cloud.issue || cloud.player?.id !== player) throw err;
        commerce = await Cloud.request('shop');
        offers();
        watchPayment();
        toast(
          err.code === 'rolling' ||
            err.code === 'perOrder' ||
            err.code === 'budget' ||
            err.code === 'invoiceDay' ||
            err.code === 'checkoutLocked'
            ? err.message
            : access(sku)
              ? 'Уже открыто. Новая оплата не нужна.'
              : 'Лавка обновлена. Проверьте сумму перед подтверждением.',
        );
        return;
      }
      if (result.demo) {
        const { profile } = await Cloud.request('demo', { player, ref: result.ref });
        await cloud.connect(profile);
        commerce = await Cloud.request('shop');
        offers();
        toast('Демонстрация завершена. Деньги не списаны.', true);
      } else {
        const pay = document.createElement('form');
        pay.method = 'POST';
        pay.action = 'https://auth.robokassa.ru/Merchant/Index.aspx';
        for (const [name, value] of Object.entries(result.fields)) {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = name;
          input.value = value;
          pay.append(input);
        }
        document.body.append(pay);
        pay.submit();
        pay.remove();
      }
    });
  });
  function perks() {
    modal(
      'perks',
      'Правила лавки',
      '<div class="guidetext"><p><strong>Сердца стихий.</strong> За 9, 24, 45 и 75 звёзд открываются четыре сердца оружия. В тренировке можно проверить каждое из них. В общий зачёт идут победы с заработанными сердцами.</p>' +
        (freeEdition()
          ? (portal?.ads ? '<p><strong>Тихий поход.</strong> Реклама отключается за 150 звёзд.</p>' : '') +
            '<p><strong>Знамёна рассвета.</strong> Лесной венец открывается за 20 звёзд, Сердце огня за 40, Лунный волк за 60. В лавке можно примерить каждое в тренировке. Выбор сохраняется в профиле и не меняет боевые характеристики.</p>' +
            '<p><strong>Вольный путь.</strong> За 100 звёзд можно сразу отправиться в любой регион. Значок ◆ показывает лучший результат экспедиции. Победы кампании отмечены звёздами.</p>' +
            '<p><strong>Герои и арсенал.</strong> Новые герои, оружие, гравировки и руны открываются по мере прохождения кампании.</p>'
          : '<p><strong>Скидки за игру.</strong> За 100, 500, 1 000 и 1 500 пройденных уровней дешевеют герои и арсенал. Арсенал также дешевеет за 2 000, 3 500, 4 500 и 5 350 пройденных уровней, герои за 2 050. За каждые 25 звёзд до открытия награды снижается цена карты и отключения рекламы. Звёзды не расходуются. В комплекте дополнительная скидка до 59 ₽. Уже выставленные счета сохраняют прежнюю сумму.</p><p><strong>Тихий поход.</strong> Рекламу можно отключить за 150 звёзд. Если есть рекламодатель, карточка может появиться при переходе к следующему бою после четырёх побед и не чаще раза в три минуты. До 50 звёзд за сутки по UTC возможны три показа. С 50 звёзд нужно шесть побед и пять минут между показами, не более двух за день. Со 100 звёзд нужно восемь побед и восемь минут, не более одного показа за день. Со 150 звёзд реклама отключается навсегда. До и после каждого десятого уровня паузы нет. Для профиля это ограничение общее на всех устройствах. Карточку можно закрыть сразу. Бесплатная кнопка в лавке и на карточке отключает показы на 24 часа. С 25 звёзд в лавке доступна пауза на 7 дней, с 75 звёзд на 30 дней. При создании нового счёта реклама отключается на 30 минут. Подтверждённая покупка даёт минимум семь дней без рекламы. В разделе «Мои ограничения» можно на сутки заблокировать переход из игры к оплате. Звёзды остаются у вас. После паузы победы до следующей карточки нужно набрать заново.</p><p><strong>Дальний поход.</strong> Даёт все экспедиции и отключает рекламу навсегда. Комплект доступен при подключённой рекламе, пока обе награды закрыты и не ожидают оплаты.</p><p><strong>Знамёна рассвета.</strong> Лесной венец открывается за 20 звёзд, Сердце огня за 40, Лунный волк за 60. За каждый открытый стиль цена набора снижается. В лавке можно примерить каждое в тренировке. Выбор сохраняется в профиле и не меняет боевые характеристики.</p><p><strong>Вольный путь.</strong> За 100 звёзд можно сразу отправиться в любой регион. Значок ◆ показывает лучший результат экспедиции. Победы кампании отмечены звёздами.</p><p><strong>Арсенал.</strong> Оружие, гравировки и руны открываются раньше срока.</p><p><strong>Совет героев.</strong> Все герои доступны сразу.</p><p><strong>Союз стражей.</strong> Объединяет героев и арсенал. Доступен для покупки, пока оба набора не открыты полностью и по ним нет ожидающих оплаты заказов. Если вы уже купили одну часть комплекта, лавка учтёт оплату в цене второй. В общий зачёт идут победы с героем и снаряжением, уже открытыми по уровню.</p>') +
        '</div><div class="column">' +
        btn('shop', 'К наградам', 'action primary') +
        (Cloud.enabled ? btn('previewAd', 'Пример рекламной паузы', 'link') : '') +
        '</div>',
      true,
    );
  }
  function readAds() {
    try {
      const data = JSON.parse(storage().getItem(adKey()));
      if (
        Number.isSafeInteger(data?.wins) &&
        data.wins >= 0 &&
        Number.isSafeInteger(data.last) &&
        data.last >= 0 &&
        (data.shown === undefined || (Number.isSafeInteger(data.shown) && data.shown >= 0))
      )
        return { ...data, oneAd: oneGuestAd() };
    } catch {}
    return { wins: 0, last: 0, oneAd: oneGuestAd() };
  }
  function writeAds(state) {
    try {
      storage().setItem(adKey(), JSON.stringify(state));
    } catch {}
  }
  // A local fallback also prevents a second ad after a lost connection.
  const quietKey = () => 'dawn.quiet.' + (cloud.player?.id || 'guest');
  function quietDeadline() {
    let local = 0;
    try {
      local = Number(storage().getItem(quietKey())) || 0;
    } catch {}
    return Math.max(local, commerce?.quietUntil || 0);
  }
  function quietLabel() {
    const date = new Date(quietDeadline());
    return (
      'Реклама отключена до ' +
      date.toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) +
      ' по местному времени'
    );
  }
  function quietHere() {
    return quietDeadline() > Date.now();
  }
  // Offer the longest earned free break directly on the results and ad card.
  function freeBreak() {
    const stars = World.starsOf(save);
    if (stars >= World.adMonthStars) return [720, '30 дней'];
    if (stars >= World.adFortnightStars) return [336, '14 дней'];
    if (stars >= World.adWeekStars) return [168, '7 дней'];
    return [24, '24 часа'];
  }
  function quietToday(hours = 24) {
    const inShop = screen === 'shop',
      afterWin = screen === 'results';
    if (!inShop && !afterWin && (screen !== 'ad' || !adAction)) return;
    if (hours === 168 && World.starsOf(save) < World.adWeekStars) return;
    if (hours === 336 && World.starsOf(save) < World.adFortnightStars) return;
    if (hours === 720 && World.starsOf(save) < World.adMonthStars) return;
    const duration =
      hours === 720 ? '30 дней' : hours === 336 ? '14 дней' : hours === 168 ? '7 дней' : '24 часа';
    const until = Math.max(quietDeadline(), Date.now() + hours * 3600000);
    let stored = false;
    try {
      storage().setItem(quietKey(), String(until));
      stored = true;
    } catch {}
    const player = cloud.player?.id;
    if (!player) writeAds({ ...readAds(), wins: 0 });
    if (inShop) offers();
    else if (afterWin) {
      const item = $('#nextAd');
      if (item) item.hidden = true;
    } else endAd();
    if (player)
      Cloud.request('ad/quiet', { player, hours })
        .then(({ until }) => {
          if (cloud.player?.id !== player) return;
          if (commerce) commerce.quietUntil = Math.max(commerce.quietUntil || 0, until);
          if (inShop && screen === 'shop') offers();
          if (screen !== 'order') toast('Реклама отключена на ' + duration + ' на всех устройствах.');
        })
        .catch(() =>
          toast(
            stored ? 'Показы отключены на ' + duration + ' только здесь.' : 'Не удалось сохранить выбор.',
          ),
        );
    else toast(stored ? 'Реклама отключена на ' + duration + '.' : 'Браузер не сохранил выбор.');
  }
  function showAd(ad, next) {
    adAction = next;
    modal(
      'ad',
      !next ? 'Пример паузы' : 'Реклама',
      '<div class="product">' +
        jewel(3) +
        '</div><h3>' +
        escapeHtml(ad.title) +
        '</h3><p>' +
        escapeHtml(ad.copy) +
        '</p><p class="hint">' +
        escapeHtml(ad.label) +
        '</p>' +
        (ad.url
          ? '<a class="policy" target="_blank" rel="noopener noreferrer sponsored" href="' +
            escapeHtml(ad.url) +
            '">Подробнее</a>'
          : '') +
        '<div class="column">' +
        btn('skipAd', next ? 'Закрыть и продолжить' : 'Вернуться', 'action primary') +
        (next
          ? quietDeadline() >= Date.now() + (freeBreak()[0] - 1) * 3600000
            ? '<small>' + quietLabel() + '</small>'
            : btn('bestBreak', 'Без рекламы на ' + freeBreak()[1], 'link') +
              '<small>Бесплатно · звёзды сохраняются</small>'
          : '') +
        '</div>',
      true,
      false,
    );
    Sound.update({ ...save, muted: true }, 'pause');
  }
  function endAd() {
    const next = adAction;
    adAction = null;
    if (next) {
      home();
      next();
    } else {
      perks();
      syncMusic();
    }
  }
  async function nextBattle() {
    const target = level + 1,
      next = () => start(target);
    if (
      // A late cloud acknowledgement must not insert a surprise ad after navigation.
      !$('#nextAd:not([hidden])') ||
      !World.adBreak(level) ||
      quietHere() ||
      match.away ||
      (!portal?.ads && (!Cloud.enabled || !commerce?.ad)) ||
      access('ads') ||
      cloud.issue ||
      !navigator.onLine
    )
      return next();
    if (!cloud.player) {
      if (!World.dueAd(readAds(), Date.now(), World.starsOf(save))) return next();
      writeAds(World.adShown(readAds(), Date.now()));
      const days = autoDays();
      if (days) {
        try {
          storage().setItem(quietKey(), String(Date.now() + days * 86400000));
        } catch {}
      }
      if (portal?.ads) {
        pending = platformDialog = true;
        syncMusic();
        try {
          await portal.interstitial();
        } finally {
          pending = platformDialog = false;
          syncMusic();
        }
        if (screen === 'results' && !document.hidden && !portal.hidden) return next();
        return;
      }
      return showAd(commerce.ad, next);
    }
    // Never block a new round on a slow ad or a dropped connection.
    const owner = cloud.player.id;
    let timer,
      expired = false;
    pending = true;
    try {
      const material = await Promise.race([
        new Promise((resolve) => {
          timer = setTimeout(() => {
            expired = true;
            resolve(null);
          }, 850);
        }),
        (async () => {
          await cloud.flush();
          if (
            expired ||
            screen !== 'results' ||
            document.hidden ||
            !cloud.player?.adDue ||
            cloud.issue ||
            cloud.player.id !== owner ||
            access('ads')
          )
            return null;
          const grant = await Cloud.request('ad', { player: owner, level });
          if (grant.quietUntil && cloud.player?.id === owner && commerce)
            commerce.quietUntil = grant.quietUntil;
          return grant.ad;
        })(),
      ]);
      if (material && !document.hidden && screen === 'results') return showAd(material, next);
    } catch {
    } finally {
      pending = false;
      clearTimeout(timer);
    }
    if (screen === 'results') next();
  }
  function heartIcon(id) {
    return (
      '<i aria-hidden="true" class="heart-icon h' +
      id +
      '"><svg viewBox="0 0 64 72"><path fill="currentColor" fill-opacity=".29" stroke="#fdd790" stroke-width="2" d="M32 2L58 23 48 52 32 70 16 52 6 23Z"/><path fill="currentColor" d="M32 9 50 26 32 59 14 26Z"/><path fill="#fff" opacity=".8" d="M32 9 29 24 14 26Z"/><path fill="#001125" opacity=".6" d="M50 26 29 24 32 59Z"/><path stroke="#fff" opacity=".8" fill="none" d="M14 26 29 24 50 26M29 24 32 59"/><path fill="#fff" d="m29 13 2 9 9 2-9 2-2 9-2-9-9-2 9-2Z"/></svg></i>'
    );
  }
  function heartBook(selected = save.heart || 1) {
    const records = World.hearts;
    if (!records[selected]) return;
    const earned = World.starsOf(save),
      [name, req, desc] = records[selected];
    const can = World.heartOpen(save, rights(), selected);
    const tabs = records
      .map(([title, stars], i) =>
        btn(
          'inspectHeart',
          heartIcon(i) +
            '<b>' +
            title +
            '</b><small>' +
            (save.heart === i ? 'Выбрано' : World.heartOpen(save, rights(), i) ? 'Доступно' : stars + ' ★') +
            '</small>',
          i === selected ? 'chosen' : '',
          'data-id="' + i + '"',
        ),
      )
      .join('');
    modal(
      'hearts',
      'Сердца стихий',
      '<p>После каждых вторых ворот на другой стороне моста появляется кристалл. Успейте собрать его за 2,2 с.</p><div class="heart-list">' +
        tabs +
        '</div><div class="details"><h3>' +
        name +
        '</h3><p>' +
        desc +
        '</p>' +
        (!can
          ? '<p class="hint">Собрано ' + earned + ' из ' + req + ' ★ · звёзды сохраняются</p>'
          : earned < req
            ? '<p class="notice">До ' + req + ' ★ доступен только личный зачёт.</p>'
            : '') +
        '<div class="actions">' +
        (selected
          ? btn('train', 'Испытать', 'action trial', 'data-slot="heart" data-id="' + selected + '"')
          : '') +
        (can
          ? btn(
              'heart',
              save.heart === selected ? 'К оружию' : selected ? 'Установить' : 'Снять',
              'action primary',
              'data-id="' + selected + '"',
            )
          : btn('shop', 'В лавку')) +
        btn('weapons', 'Назад') +
        '</div></div><p class="hint">Можно сочетать с руной и гравировкой. Открывается за звёзды или отдельно в лавке.</p>',
    );
  }
  function modBook(slot, id) {
    const selected = id ?? save[slot];
    const engraving = slot === 'engraving',
      list = engraving ? World.engravings : World.runes;
    const mark = (i) => (engraving ? seal(i) : i ? jewel(i - 1) : sprite(13));
    const choices = list
      .map(([name, req], i) => {
        const locked = !available(false, req);
        return btn(
          engraving ? 'inspectSeal' : 'inspectRune',
          mark(i) +
            '<b>' +
            name +
            '</b><small>' +
            (i === save[slot] ? 'Активно' : locked ? 'Ур. ' + req : 'Доступно') +
            '</small>',
          (i === selected ? 'chosen ' : '') + (locked ? 'locked' : ''),
          'data-id="' + i + '" aria-pressed="' + (i === selected) + '"',
        );
      })
      .join('');
    modal(
      engraving ? 'seals' : 'runes',
      engraving ? 'Гравировки' : 'Руны оружия',
      '<p>Одна гравировка и одна руна работают вместе. Эффекты сохраняются при смене оружия в воротах.</p>' +
        '<div class="collection runes ' +
        (engraving ? 'seals' : '') +
        '">' +
        choices +
        '</div><div class="details">' +
        modDetails(slot, selected) +
        '</div>',
    );
    openKit(id !== undefined);
  }
  function modDetails(slot, selected) {
    const engraving = slot === 'engraving';
    const [name, req, desc] = (engraving ? World.engravings : World.runes)[selected];
    const canEquip = available(false, req);
    return (
      '<div class="mod-heading"><h3>' +
        name +
        '</h3>' +
        btn('kitBack', 'К списку', 'kit-back') +
        '</div><p>' +
        desc +
        (engraving && selected >= 55
          ? '<br>Нажмите «Огонь» или F, когда дирижабль окажется над врагами. Если пропустите залп, получите броню.'
          : engraving && selected >= 53
            ? '<br>Идите за бумажным журавлём через три кольца от одного края моста до другого. Время на весь путь общее.'
            : engraving && selected >= 51
              ? '<br>Замрите, пока лист не станет золотым. Затем уйдите за стрелки, чтобы корни ударили в прежней полосе и замедлили орков.'
              : engraving && selected >= 49
                ? '<br>Подберите перо справа. Несите его в центр ради щита и трёх магов или оставайтесь на фланге ради огненного удара. Следующее перо появится слева.'
                : engraving && selected >= 47
                  ? '<br>Ведите отряд за бирюзовым кольцом. Время в потоке складывается, даже если вышли из него. Новый поток каждые 8 с в тренировке.'
                  : engraving && selected >= 45
                    ? '<br>Примените умение героя. Проведите отряд через три кристалла в любом порядке. В тренировке умение вернётся через 7 с.'
                    : engraving && selected >= 43
                      ? '<br>Нажмите E или Залп рассвета. Останьтесь в золотом круге для удара или добегите до снежинки для заморозки. Заряд вернётся через 4 с.'
                      : engraving && selected >= 41
                        ? '<br>Поднимите Рубеж клавишей Q или кнопкой со щитом. Коснитесь любого колокола, затем другого. Заряд вернётся через 6 с.'
                        : engraving && selected >= 39
                          ? '<br>Уйдите от последнего удара босса. Вернитесь на золотой знак, чтобы получить 18 стрел, трёх магов и щит на 1,5 с.'
                          : engraving && selected >= 37
                            ? '<br>За воротами нажмите R или барабан, когда кольца совпадут. Любой удар даёт 12 стрел. Точный удар добавляет магов и щит.'
                            : engraving && selected >= 35
                              ? '<br>За воротами задержитесь слева для натиска или справа для защиты. В центре выбор сбросится.'
                              : engraving && selected >= 33
                                ? '<br>Отойдите от метки до вспышки стрел и вернитесь к ней за две секунды. За петлю получите щит и 20% заряда.'
                                : engraving && selected >= 31
                                  ? '<br>Нажмите R или кнопку прилива после ворот. Дождитесь гребня, чтобы ударить сильнее.'
                                  : engraving && selected >= 21
                                    ? ''
                                    : engraving && selected >= 19
                                      ? '<br>Поставьте щит, смените полосу и нажмите Залп в течение 6 секунд. В тренировке обе способности заряжаются каждые 7 секунд.'
                                      : engraving && selected >= 17
                                        ? '<br>Нажмите Рубеж за 0,4 с до попадания. Успех даёт 30% заряда и три усиленных залпа. В тренировке щит пополняется перед ударом.'
                                        : engraving && selected >= 15
                                          ? '<br>Испытание начнётся с босса. Наведите залп и стреляйте, когда прицел станет бирюзовым. В тренировке перед каждой атакой залп заряжается бесплатно.'
                                          : '') +
        '</p><div class="actions">' +
        (canEquip
          ? btn(
              slot,
              selected === save[slot] ? 'К оружию' : selected ? 'Установить' : 'Снять',
              'action primary',
              'data-id="' + selected + '"',
            )
          : btn('shop', 'Ур. ' + req + ' или Арсенал')) +
        btn('train', 'Испытать', 'action trial', 'data-slot="' + slot + '" data-id="' + selected + '"') +
        btn('weapons', 'Назад') +
        '</div>'
    );
  }
  function account() {
    const p = cloud.player;
    if (!p) {
      modal(
        'account',
        'Профиль игрока',
        '<div class="sigil">' +
          badge +
          '</div><h3>Играете как гость</h3><p>На этом устройстве пройдено уровней — ' +
          save.stars.length +
          '. Войдите, чтобы продолжить на другом устройстве и попасть в общий рейтинг.</p>' +
          (accountOffline
            ? '<p class="notice">Сервер недоступен. Гостевой прогресс останется здесь.</p>'
            : '') +
          '<div class="column">' +
          btn('login', 'Войти', 'action primary') +
          btn('register', 'Создать профиль') +
          btn('recover', 'Восстановить доступ', 'link') +
          '</div><p class="hint">Для гостевой игры закройте это окно.</p>',
        true,
      );
      return;
    }
    const error = cloud.issue;
    const conflict = error?.status === 409 || error?.status === 422 || error?.code === 'save';
    modal(
      'account',
      'Профиль игрока',
      '<div class="sigil">' +
        badge +
        '</div><h3>' +
        escapeHtml(p.name) +
        '</h3><p id="syncStatus" class="' +
        (error ? 'notice' : 'oktext') +
        '">' +
        escapeHtml(cloud.status()) +
        '</p>' +
        '<div class="medals"><div>' +
        p.state.stars.length +
        '<small>Уровни</small></div><div>' +
        amount(p.score) +
        '<small>Общий счёт</small></div><div>' +
        p.victories +
        '<small>Зачтено</small></div></div>' +
        (p.checkpoint
          ? '<p>Бой на уровне ' + p.checkpoint.n + ' · ' + Math.floor(p.checkpoint.steps / 60) + ' с</p>'
          : '') +
        '<p class="hint">Обновлено ' +
        new Date(p.modified).toLocaleString('ru-RU') +
        ' · Версия ' +
        p.revision +
        '</p>' +
        (error
          ? '<p>Ожидают отправки — ' + cloud.count + '. Скачайте личную копию перед сменой данных.</p>'
          : '') +
        '<div class="column">' +
        (conflict
          ? '<p class="hint">При переносе учитываются завершённые бои, покупки и настройки. Незавершённый бой будет взят с сервера.</p>' +
            (cloud.canMerge ? btn('retryMerge', 'Перенести завершённые действия', 'action primary') : '') +
            btn('remote', 'Выбрать версию сервера')
          : error?.status === 401
            ? btn('login', 'Войти снова', 'action primary')
            : btn('sync', cloud.count ? 'Повторить отправку' : 'Обновить с сервера', 'action primary')) +
        btn('board', 'Общий рейтинг') +
        btn('shop', 'Лавка и покупки') +
        btn('backup', 'Скачать копию') +
        btn('logout', 'Выйти из профиля') +
        btn('security', 'Управление доступом', 'link') +
        '</div><p class="hint">Для входа на другом устройстве используйте этот же ник и пароль. Гостевая игра хранится отдельно.</p>',
      true,
    );
  }
  function security(remove = false) {
    const name = escapeHtml(cloud.player.name);
    modal(
      'security',
      remove ? 'Удаление профиля' : 'Управление доступом',
      '<p><strong>' +
        name +
        '</strong></p>' +
        (remove
          ? '<p class="notice">Профиль, облачный прогресс и место в рейтинге будут удалены без возможности отменить действие. Связанные с профилем покупки станут недоступны. Гостевой прогресс сохранится.</p>'
          : '<p>Завершите все другие сеансы, если вы играли на чужом устройстве. Ваш текущий сеанс останется активным.</p>') +
        '<form class="login-form" id="manage" method="post" data-remove="' +
        remove +
        '">' +
        (remove
          ? '<label>Введите ник в точности как выше<input name="confirm" required autocomplete="off"></label>'
          : '') +
        '<label>Текущий пароль<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label><div role="alert" class="notice" id="authError"></div><button class="action ' +
        (remove ? 'danger' : 'primary') +
        '" type="submit">' +
        (remove ? 'Удалить навсегда' : 'Выйти на других устройствах') +
        '</button></form><div class="column">' +
        btn('account', 'Назад к профилю') +
        (remove ? btn('backup', 'Скачать копию', 'link') : btn('delete', 'Удалить профиль…', 'link')) +
        '</div>',
      true,
    );
  }
  function authForm(mode) {
    const signup = mode === 'register',
      reset = mode === 'recover',
      title = signup ? 'Новый профиль' : reset ? 'Возврат доступа' : 'Вход в игру';
    modal(
      'auth',
      title,
      '<form id="auth" data-mode="' +
        mode +
        '" class="login-form" method="post"><label>Игровой ник<input required name="name" autocomplete="username" minlength="3" maxlength="20" placeholder="Например, Сокол" autocapitalize="none" spellcheck="false"></label>' +
        (reset
          ? '<label>Личный код восстановления<input required name="code" autocomplete="off" type="password" maxlength="64"></label>'
          : '') +
        '<label>' +
        (reset ? 'Новый пароль' : 'Пароль') +
        '<input required type="password" name="password" minlength="10" maxlength="128" placeholder="От 10 символов" autocomplete="' +
        (signup || reset ? 'new' : 'current') +
        '-password"></label>' +
        (signup
          ? '<p class="hint">Ник виден всем. Начните с буквы или цифры. Допустимы русские и латинские буквы, цифры, дефис и подчёркивание. Не указывайте настоящее имя.</p>' +
            '<label class="transfer"><input type="checkbox" name="transfer" checked>Перенести прогресс гостя (' +
            save.stars.length +
            ' / 12 600)</label><p class="hint">Перенесутся завершённые уровни, снаряжение и золото. В общий зачёт идут победы после входа.</p>'
          : reset
            ? '<p class="hint">Старый код перестанет действовать. На других устройствах понадобится снова войти.</p>'
            : '<p class="hint">Загрузится облачное сохранение. Гостевой прогресс на этом устройстве останется отдельно.</p>') +
        '<div role="alert" class="notice" id="authError"></div><button class="action primary" type="submit">' +
        (signup ? 'Зарегистрироваться' : reset ? 'Сменить пароль' : 'Войти') +
        '</button></form><div class="actions">' +
        (signup || reset
          ? btn('login', 'Уже есть профиль', 'link')
          : btn('register', 'Регистрация', 'link') + btn('recover', 'Забыли пароль?', 'link')) +
        '</div>',
      true,
    );
    // Login, recovery and registration all reuse the auth dialog. Starting
    // a different form must not keep the previous form's bottom scroll.
    el.paper.scrollTop = 0;
    if (cloud.player) $('#auth input').value = cloud.player.name;
    $('#auth input').focus({ preventScroll: true });
  }
  async function work(fn) {
    if (pending) return;
    pending = true;
    el.paper.setAttribute('aria-busy', 'true');
    try {
      await fn();
    } catch (e) {
      if ($('#authError')) $('#authError').textContent = e.message;
      else toast(e.message);
    } finally {
      pending = false;
      el.paper.removeAttribute('aria-busy');
      paintCloud();
    }
  }
  document.addEventListener('submit', (e) => {
    if (e.target.id === 'manage') {
      e.preventDefault();
      const form = e.target,
        remove = form.dataset.remove === 'true';
      work(async () => {
        if (cloud.busy) await cloud.flush();
        if (remove && cloud.count) throw Error('Сначала завершите синхронизацию в профиле.');
        $('#authError').textContent = 'Проверка…';
        const payload = Object.fromEntries(new FormData(form));
        payload.player = cloud.player.id;
        await Cloud.request(remove ? 'delete' : 'close-others', payload);
        if (remove) {
          await cloud.forget();
          commerce = null;
          Cloud.request('shop')
            .then((data) => (commerce = data))
            .catch(() => {});
          home();
          toast('Профиль удалён');
        } else {
          account();
          toast('Другие сеансы завершены');
        }
      });
      return;
    }
    if (e.target.id !== 'auth') return;
    e.preventDefault();
    const form = e.target,
      mode = form.dataset.mode,
      data = new FormData(form);
    work(async () => {
      const payload = { name: data.get('name'), password: data.get('password') };
      if (mode === 'recover') payload.code = data.get('code');
      if (mode === 'register' && data.has('transfer') && !cloud.player) payload.guest = save;
      $('#authError').textContent = 'Подключение…';
      const { profile, code } = await Cloud.request(mode, payload);
      accountOffline = false;
      await cloud.connect(profile);
      Cloud.request('shop')
        .then((data) => (commerce = data))
        .catch(() => {});
      home();
      if (code) {
        modal(
          'recovery',
          'Код восстановления',
          '<p>Профиль <strong>' +
            escapeHtml(profile.name) +
            '</strong> готов. Сохраните этот код отдельно. Он показывается один раз и позволяет сменить пароль.</p><code id="recoveryCode"></code><div class="column">' +
            btn('copy', 'Скопировать код') +
            btn('close', 'Код сохранён', 'action primary') +
            '</div><p class="hint">Не передавайте код другим людям. На другом устройстве войдите по нику и паролю.</p>',
          true,
          false,
        );
        $('#recoveryCode').textContent = code;
      } else toast(cloud.issue ? cloud.status() : 'Профиль загружен');
    });
  });
  async function board() {
    modal('board', 'Общий рейтинг', '<p>Загружаем результаты…</p>');
    try {
      if (!cloud.issue) await cloud.flush();
      const { top, me, place } = await Cloud.request('leaderboard');
      if (screen !== 'board') return;
      const rows = top
        .map(
          (p, i) =>
            '<div class="leader ' +
            (p.name === me?.name ? 'mine' : '') +
            '"><b>' +
            (i + 1) +
            '</b><span>' +
            escapeHtml(p.name) +
            '</span><span>' +
            p.victories +
            '</span><strong>' +
            amount(p.score) +
            '</strong></div>',
        )
        .join('');
      modal(
        'board',
        'Общий рейтинг',
        '<div class="sort">' +
          btn('ranks', 'Личный', '', '') +
          btn('board', 'Все игроки', 'selected') +
          '</div>' +
          (me
            ? '<p class="place">' +
              escapeHtml(me.name) +
              ' · ' +
              (place
                ? 'Место ' + place + ' · ' + amount(me.score) + ' очк.'
                : 'Победите в первом бою после входа') +
              '</p>'
            : '<p>Войдите и победите в бою, чтобы занять место.</p>') +
          '<p class="hint">Топ-50 сервера. Учитывается лучшая подтверждённая победа на уровне кампании с героем и снаряжением, доступными по уровню. При равных очках места определяет ник.</p>' +
          (rows
            ? '<div class="leader heading"><b>№</b><span>Игрок</span><span>Победы</span><span>Очки</span></div>' +
              rows
            : '<div class="empty-board">' +
              badge +
              '<h3>Пока нет побед</h3><p>Первое место свободно.</p></div>') +
          '<div class="actions">' +
          (!me ? btn('account', 'Профиль', 'action primary') : '') +
          btn('board', 'Обновить') +
          '</div>',
      );
    } catch (e) {
      if (screen === 'board')
        modal(
          'board',
          'Общий рейтинг',
          '<p>' +
            escapeHtml(e.message) +
            '</p><div class="actions">' +
            btn('board', 'Повторить') +
            btn('ranks', 'Личные рекорды') +
            '</div>',
          true,
        );
    }
  }
  function initCloud() {
    if (!Cloud.enabled) return;
    pending = true;
    const unlock = setTimeout(() => {
      if (loadingAccount) {
        loadingAccount = false;
        pending = false;
        accountOffline = true;
        paintCloud();
        toast('Игра доступна гостем. Войдите для загрузки профиля.');
      }
    }, 4000);
    Cloud.request('shop')
      .then((data) => (commerce = data))
      .catch(() => {});
    Cloud.request('me')
      .then(async (data) => {
        if (!loadingAccount) return;
        clearTimeout(unlock);
        if (data.profile) await cloud.connect(data.profile);
      })
      .catch(() => {
        accountOffline = true;
      })
      .finally(() => {
        if (loadingAccount) {
          const payment = new URLSearchParams(location.search).get('payment');
          if (['return', 'cancel'].includes(payment)) {
            history.replaceState(null, '', location.pathname);
            toast(
              payment === 'cancel'
                ? 'Оплата отменена. Статус заказа можно проверить в лавке.'
                : 'Статус заказа доступен в лавке. Доступ появится после подтверждения платежа.',
            );
            setTimeout(() => {
              if (screen === 'home') loadShop(true);
            }, 500);
          }
          clearTimeout(unlock);
          loadingAccount = false;
          pending = false;
          paintCloud();
        }
      });
    const check = async () => {
      if (screen !== 'home' || pending || !cloud.player || cloud.count || cloud.busy) return;
      const current = cloud.player;
      try {
        const { profile: p } = await Cloud.request('revision');
        const ready = () => screen === 'home' && !pending && current === cloud.player && !cloud.count;
        if (!ready()) return;
        if (!p || p.id !== current.id) {
          await cloud.connect(null);
          toast('Сеанс завершён. Открыта гостевая игра.');
        } else if (p.revision > current.revision) {
          const { profile: full } = await Cloud.request('me');
          if (ready() && full?.id === current.id) {
            await cloud.connect(full);
            toast('Загружен прогресс с другого устройства.');
          }
        }
      } catch {}
    };
    window.addEventListener('focus', check);
    window.addEventListener('online', () => {
      if (cloud.issue?.code === 'network') cloud.flush();
      else check();
    });
    setInterval(() => {
      if (!document.hidden) check();
    }, 30000);
  }
  readGuest();
  level = resumeRun?.n || save.next;
  const badge =
    '<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><path fill="#f3d288" stroke="#ad712f" d="M8 3h16v3h6c0 7-3 10-9 10l-3 3v4l6 3v2H8v-2l6-3v-4l-3-3C5 16 2 13 2 6h6zM8 8H5q0 4 4 5zm16 0-1 5q4-1 4-5z" fill-rule="evenodd"/><path fill="#66411f" d="m16 5 1.5 3.2 3.5.4-2.5 2.5.6 3.5-3.1-1.7-3.1 1.7.6-3.5L11 8.6l3.5-.4z"/></svg>';
  let pageAway = false;
  function syncMusic() {
    portal?.activity(screen === 'battle' && !paused && !document.hidden && !platformDialog && !pageAway);
    for (const e of all('[data-act="sound"]')) {
      e.innerHTML = icon(save.muted ? 'mute' : 'volume');
      e.setAttribute('aria-label', save.muted ? 'Включить звук' : 'Выключить звук');
    }
    Sound.update(
      screen === 'ad' || platformDialog || portal?.hidden || pageAway ? { ...save, muted: true } : save,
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
  window.addEventListener('online', () => {
    if (initialized) Sound.init(true);
  });
  function enableAudio() {
    initialized = true;
    Sound.init();
    syncMusic();
  }
  function refresh() {
    $('#persona').innerHTML =
      combatFace(save.hero) +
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
    const continuation = resumeRun?.n === level;
    $('.fight span').textContent = continuation ? 'Продолжить' : 'В бой';
    $('.fight').classList.toggle('continue', continuation);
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
    .map(([id, t], i) => btn(id, sprite(i, 'lobby') + t, ''))
    .join('');
  $('#links').insertAdjacentHTML('beforeend', btn('shop', sprite(5, 'lobby') + 'Лавка', ''));
  // Some browsers only resize the visual viewport when the keyboard opens.
  // Limit the dialog itself, keeping the canvas and any paused run untouched.
  const viewport = window.visualViewport;
  function fitForm() {
    if (!viewport || el.modal.hidden) return;
    const field = document.activeElement;
    const editing = el.paper.contains(field) && field.matches('.login-form input:not([type="checkbox"])');
    if (!editing && !el.modal.style.height) return;
    const height = el.modal.parentElement.clientHeight;
    const compact = viewport.scale === 1 && height - viewport.height > 64;
    if (compact && (editing || (el.modal.style.height && el.paper.querySelector('.login-form')))) {
      el.modal.style.height = Math.floor(viewport.height) + 'px';
      el.modal.style.top = Math.max(0, Math.round(viewport.offsetTop)) + 'px';
      if (editing) field.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    } else if (el.modal.style.height) {
      el.modal.style.height = el.modal.style.top = '';
    }
  }
  viewport?.addEventListener('resize', fitForm);
  viewport?.addEventListener('scroll', fitForm);
  el.paper.addEventListener('focusin', fitForm);
  function hideModal() {
    stopKitTracking();
    el.modal.style.height = el.modal.style.top = '';
    if (['auth', 'recovery', 'security', 'order', 'orders', 'shop'].includes(screen))
      el.paper.replaceChildren();
    el.modal.hidden = true;
    el.home.inert = el.arena.inert = false;
    screen = match ? 'battle' : 'home';
    scheduleFrame();
    back = null;
  }
  function modal(key, title, html, small = false, close = true) {
    stopKitTracking();
    stopIdleTimer();
    el.paper.dataset.screen = key;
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
    if (el.modal.style.height) fitForm();
  }
  function home() {
    lesson = null;
    readyTime = 0;
    if (practice) {
      level = practice.previous;
      practice = null;
    }
    if (match && cloud.player && !cloud.count && !cloud.issue) {
      // A retry or a second device can have settled this exact fight first.
      save = World.read(cloud.player.state, rights());
      resumeRun = cloud.player.checkpoint;
      level = resumeRun?.n || save.next;
    }
    run = null;
    airNext = tideNext = dawnNext = wallNext = castNext = false;
    match = null;
    paused = false;
    steering = null;
    hudPress = null;
    pressed.clear();
    el.arena.hidden = true;
    el.home.hidden = false;
    hideModal();
    refresh();
  }
  function jumpToChapter(index) {
    currentChapter = index;
    if (index * 100 < save.next) level = Math.min(save.next, (index + 1) * 100);
    else if (access('map')) level = index * 100 + 1;
    map();
  }
  const ranksOfFoes = { guard: 'Босс', chief: 'Вождь', champion: 'Чемпион', lord: 'Супербосс' };
  function map(keepPosition = false) {
    // Replacing the list used to jump from the chosen row to the last row.
    const previous = keepPosition ? el.paper.querySelector('.mapgrid')?.scrollTop : null;
    const restoreFocus = keepPosition && document.activeElement?.dataset.act === 'pickLevel';
    const chapter = regions[currentChapter],
      freeMap = access('map');
    let cells = '';
    for (let i = 1; i <= 100; i++) {
      const n = currentChapter * 100 + i;
      const stars = save.stars[n - 1] || 0;
      cells += btn(
        'pickLevel',
        n +
          (stars
            ? '<small>' + '★'.repeat(stars) + '</small>'
            : save.expeditions[n]
              ? '<small class="expedition">' + '◆'.repeat(save.expeditions[n]) + '</small>'
              : ''),
        (i % 10 ? '' : 'elite ') + (n === level ? 'chosen' : ''),
        (n === level ? 'aria-current="true" ' : '') + 'data-id="' +
          n +
          '" aria-label="Уровень ' +
          n +
          (i === 100 ? ' · супербосс' : i === 50 ? ' · чемпион' : i % 10 ? '' : ' · вождь') +
          '" ' +
          (n > save.next && !freeMap ? 'disabled' : ''),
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
        ranksOfFoes[l.foe.kind] +
        ' — ' +
        l.boss +
        '</strong> · ' + l.foe.skill +
        (l.hazard ? ' · ' + l.hazard : '') +
        (level > save.next
          ? '<br><span class="expedition">Экспедиция · ' +
            weapons[World.expedition(level).weapon][0] +
            ' и временные улучшения. Без золота и рейтинга.</span>'
          : '') +
        (World.bestScore(save, level) ? '<br>Личный рекорд · ' + World.bestScore(save, level) + ' очк.' : '')
      : 'Победите в битве ' + currentChapter * 100 + ', чтобы открыть рубеж';
    modal(
      'map',
      'Кампания',
      '<div class="maphead">' +
        btn('prev', icon('left'), 'round', 'aria-label="Назад" ' + (currentChapter === 0 ? 'disabled' : '')) +
        '<div><select id="regionJump" aria-label="Перейти к рубежу">' +
        regions
          .map(
            ([title], i) =>
              '<option value="' +
              i +
              '" ' +
              (i === currentChapter ? 'selected' : '') +
              '>' +
              (i + 1) +
              ' · ' +
              title +
              '</option>',
          )
          .join('') +
        '</select><p class="hint">' +
        save.stars.length +
        ' / 12 600 битв пройдено</p></div>' +
        btn(
          'nextChapter',
          icon('right'),
          'round',
          'aria-label="Вперёд" ' + (currentChapter === regions.length - 1 ? 'disabled' : ''),
        ) +
        '</div><p>' +
        chapter[4] +
        '</p><div class="mapgrid">' +
        cells +
        '</div><p class="details">' +
        info +
        '</p><div class="actions">' +
        btn('front', 'К текущему уровню') +
        (!same && !freeMap ? btn('shop', 'Все уровни · 100 ★') : '') +
        (same
          ? btn('start', (resumeRun?.n === level ? 'Продолжить · ' : 'В бой · ') + level, 'action primary')
          : '') +
        '</div>',
    );
    const grid = el.paper.querySelector('.mapgrid');
    const chosen = grid.querySelector('.chosen');
    followMapChoice = true;
    revealMapChoice(grid, chosen, previous);
    // Keep an on-screen selection visible when the grid changes shape, but
    // do not pull players back after they scrolled to browse another row.
    if (chosen) grid.addEventListener('scroll', () => {
      followMapChoice = chosen.offsetTop + chosen.offsetHeight > grid.scrollTop &&
        chosen.offsetTop < grid.scrollTop + grid.clientHeight;
    });
    if (restoreFocus) chosen?.focus({ preventScroll: true });
  }
  let followMapChoice = true;
  function revealMapChoice(grid, chosen, previous) {
    if (!chosen || grid.scrollHeight <= grid.clientHeight) return;
    const top = chosen.offsetTop, h = chosen.offsetHeight;
    grid.scrollTop = previous != null && top >= previous && top + h <= previous + grid.clientHeight
      ? previous : top - (grid.clientHeight - h) / 2;
  }
  // Grid columns change with orientation, safe insets and reading size. A
  // pixel scroll offset can then point dozens of cards away from the player.
  let kitObserver, kitAnchor, readingKit, kitTop;
  function stopKitTracking() {
    kitObserver?.disconnect();
    kitObserver = kitAnchor = null;
  }
  function trackKit(card) {
    kitAnchor = card;
    readingKit = false;
    if (typeof ResizeObserver === 'undefined') return;
    const list = card.parentElement;
    let width = list.clientWidth, height = list.clientHeight, content = list.scrollHeight;
    list.addEventListener('scroll', () => {
      // Ignore the browser clamping the old scroll position during reflow.
      if (
        kitAnchor?.parentElement !== list || list.scrollTop === kitTop ||
        width !== list.clientWidth || height !== list.clientHeight || content !== list.scrollHeight
      ) return;
      kitTop = list.scrollTop;
      const frame = list.getBoundingClientRect();
      const top = Math.max(frame.top, el.paper.querySelector('h2').getBoundingClientRect().bottom);
      const bottom = Math.min(frame.bottom, el.paper.getBoundingClientRect().bottom);
      if (bottom <= top) return;
      const anchor = kitAnchor.getBoundingClientRect();
      if (anchor.top >= top && anchor.bottom <= bottom) return;
      // Track the row being browsed even if the player has not selected it.
      // The midpoint can land in a gap. Find the row by its lower edge
      // without scanning 128 rectangles or relying on a fixed row height.
      const middle = (top + bottom) / 2;
      const cards = list.children;
      let lo = 0, hi = cards.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cards[mid].getBoundingClientRect().bottom < middle) lo = mid + 1;
        else hi = mid;
      }
      kitAnchor = cards[lo];
      readingKit = false;
    }, { passive: true });
    kitObserver = new ResizeObserver(() => {
      if (kitAnchor?.parentElement !== list || !list.clientHeight) return;
      if (width === list.clientWidth && height === list.clientHeight && content === list.scrollHeight) return;
      width = list.clientWidth;
      height = list.clientHeight;
      content = list.scrollHeight;
      kitAnchor.scrollIntoView({ block: 'center', behavior: 'instant' });
      kitTop = list.scrollTop;
      if (readingKit) revealKit();
    });
    kitObserver.observe(list);
    kitObserver.observe(card);
  }
  let collectionFilter = 0;
  // Only for the collection and its isolated trials. Never persist an override in a save or replay.
  let previewTier = null;
  const tierNames = ['I', 'II', 'III', 'IV'];
  function campaignTier() {
    const power = level > save.next ? World.expedition(level).levels[0] : save.levels[0];
    return World.effectTier(level, 1 + power * 0.07);
  }
  function previewControls() {
    return (
      '<div class="effect-choice"><label>Эффекты <select id="effectTier" aria-label="Эффекты для прослушивания и тренировки">' +
      '<option value="">Как в бою · ' +
      tierNames[campaignTier()] +
      '</option>' +
      tierNames
        .map(
          (name, i) =>
            '<option value="' +
            i +
            '"' +
            (previewTier === i ? ' selected' : '') +
            '>Ранг ' +
            name +
            '</option>',
        )
        .join('') +
      '</select></label>' +
      btn('kitBack', 'К списку', 'kit-back') +
      '</div>'
    );
  }
  function select(kind, id, filter = 0) {
    const hero = kind === 'heroes',
      items = hero ? heroes : weapons,
      current = hero ? save.hero : save.weapon,
      hasAll = access(hero ? 'heroes' : 'arms');
    const unlocked = (i) => hasAll || items[i][hero ? 2 : 1] <= save.next;
    collectionFilter = filter;
    const filters = ['Все', 'Доступные', 'Новые'];
    const entries = items.map((_, i) => i);
    const visible =
      filter === 1
        ? entries.filter(unlocked).sort((a, b) => items[b][hero ? 2 : 1] - items[a][hero ? 2 : 1])
        : filter === 2
          ? entries.slice(-4)
          : entries;
    focusId = visible.includes(id ?? current) ? (id ?? current) : visible[0];
    const tabs =
      '<div class="filter-kit" role="group" aria-label="Показать">' +
      filters
        .map((label, i) =>
          btn('kitFilter', label, '', 'data-id="' + i + '" aria-pressed="' + (filter === i) + '"'),
        )
        .join('') +
      '</div>';
    const html = visible
      .map((i) => {
        const it = items[i];
        const req = it[hero ? 2 : 1],
          locked = !unlocked(i);
        return btn(
          'inspect',
          (hero ? face(i) : weaponIcon(i)) +
            '<b>' +
            it[0] +
            '</b><small>' +
            (locked ? 'Ур. ' + req : i === current ? '✓ Выбрано' : hero ? it[1] : 'Доступно') +
            '</small>',
          (locked ? 'locked ' : '') + (i === focusId ? 'chosen' : ''),
          'data-id="' + i + '" aria-pressed="' + (i === focusId) + '"',
        );
      })
      .join('');
    modal(
      kind,
      hero ? 'Герои' : 'Оружие',
      (!hero
        ? '<div class="enchant">' +
          btn(
            'hearts',
            heartIcon(save.heart) +
              (save.heart ? ' ' + World.hearts[save.heart][0] : ' Сердца') +
              icon('right'),
          ) +
          btn(
            'runes',
            (save.rune ? jewel(save.rune - 1) : sprite(13)) +
              ' Руны · ' +
              World.runes[save.rune][0] +
              ' ' +
              icon('right'),
          ) +
          btn(
            'seals',
            seal(save.engraving) +
              ' Гравировка · ' +
              (save.engraving ? World.engravings[save.engraving][0] : 'нет') +
              ' ' +
              icon('right'),
          ) +
          '</div>'
        : '') +
        tabs +
        '<div class="collection ' +
        kind +
        (filter === 2 ? ' latest' : '') +
        '">' +
        html +
        '</div><div class="details" aria-live="polite">' +
        kitDetails(hero) +
        '</div>' +
        (!World.ranked(save)
          ? '<p class="notice">Сейчас доступен только личный зачёт.</p>' +
            btn('rankedKit', 'Снарядиться для общего рейтинга', 'action trial')
          : ''),
    );
    showInsignia();
    openKit(id !== undefined);
  }

  function openKit(read = false) {
    const list = el.paper.querySelector('.collection');
    const card = list.querySelector('.chosen') || list.firstElementChild;
    trackKit(card);
    card.scrollIntoView({ block: 'nearest' });
    kitTop = list.scrollTop;
    if (read) revealKit();
    else el.paper.scrollTop = 0;
  }

  function showInsignia() {
    const canvas = el.paper.querySelector('.kit-emblem canvas');
    Paint.insignia(canvas, screen === 'heroes', focusId, previewTier ?? campaignTier());
  }

  function revealKit() {
    readingKit = true;
    // Tall descriptions can exceed an entire landscape viewport. Keep their
    // beginning and the action controls reachable in one short swipe.
    const details = el.paper.querySelector('.details');
    const room = el.paper.clientHeight - el.paper.querySelector('h2').offsetHeight;
    details.scrollIntoView({ block: details.offsetHeight > room ? 'start' : 'nearest' });
  }

  function kitDetails(hero) {
    const items = hero ? heroes : weapons,
      current = hero ? save.hero : save.weapon;
    const it = items[focusId],
      req = it[hero ? 2 : 1],
      allowed = available(hero, req);
    return (
      '<h3 class="kit-heading"><span class="kit-emblem" aria-hidden="true">' +
      '<canvas width="160" height="160"></canvas>' +
      (hero ? face(focusId) : weaponIcon(focusId)) +
      '</span><span>' +
      it[0] +
      (hero ? ' · ' + it[3] + (req > save.next && allowed ? ' · Личный зачёт' : '') : '') +
      '</span></h3><p>' +
      (hero ? it[4] : it[2]) +
      (!hero && current !== focusId
        ? '<br><span class="compare">Текущее оружие · ' +
          weapons[current][0] +
          ' · ×' +
          (1 + 0.04 * Math.max(current, World.weaponFloor(save.next))).toFixed(2).replace('.', ',') +
          ' · ' +
          String(weapons[current][3]).replace('.', ',') +
          ' залпов/с</span>'
        : '') +
      (!hero
        ? '</p><p class="hint">Сила ×' +
          (1 + Math.max(focusId, World.weaponFloor(save.next)) * 0.04).toFixed(2).replace('.', ',') +
          ' · ' +
          String(it[3]).replace('.', ',') +
          ' залпов/с · Снаряды ×' +
          it[4] +
          (focusId < World.weaponFloor(save.next) && save.next > 2600 ? ' · Силу повысили союзники' : '') +
          (focusId < 16 && save.next > 2200 ? ' · Дальний бой с ур. 2 201' : '') +
          (req > save.next && allowed ? ' · Личный зачёт' : '')
        : '') +
      '</p>' +
      previewControls() +
      '<div class="actions">' +
      btn(
        'audition',
        icon('volume') + 'Послушать',
        'action audition',
        'aria-label="Послушать ' + (hero ? it[3] : it[0]) + '"',
      ) +
      btn(
        'train',
        'Испытать',
        'action trial',
        'data-slot="' + (hero ? 'hero' : 'weapon') + '" data-id="' + focusId + '"',
      ) +
      (allowed
        ? btn('equip', current === focusId ? 'Вернуться' : 'Выбрать', 'action primary')
        : hero
          ? btn('shop', 'Ур. ' + req + ' или Совет героев')
          : btn('shop', 'Ур. ' + req + ' или Арсенал')) +
      '</div>'
    );
  }
  // Keep the grid and its decoded images when comparing adjacent items.
  function chooseCard(node, selected = true) {
    const old = el.paper.querySelector('.collection .chosen');
    old?.classList.remove('chosen');
    old?.setAttribute('aria-pressed', 'false');
    if (selected) {
      node.classList.add('chosen');
      node.setAttribute('aria-pressed', 'true');
    }
    kitAnchor = node;
    kitTop = node.parentElement.scrollTop;
    return old;
  }
  function inspectKit(node, id) {
    chooseCard(node);
    focusId = id;
    const details = el.paper.querySelector('.details');
    details.innerHTML = kitDetails(screen === 'heroes');
    showInsignia();
    if (!touch) details.querySelector('select').focus({ preventScroll: true });
    revealKit();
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
        btn(
          'treasury',
          sprite(13) + 'Реликвии · ' + Math.floor(save.stars.length / 100) + ' / ' + relics.length,
        ) +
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
          'data-id="' + i + '" aria-pressed="' + (i === save.relic) + '" ' + (i >= total ? 'disabled' : ''),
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
    openKit();
  }
  function setSoundHints(value) {
    soundHints = value;
    try {
      window.localStorage.setItem(soundHintsKey, value ? '1' : '0');
    } catch {
      toast('Звуковые подсказки настроены до закрытия страницы.');
    }
  }
  function settings() {
    const list = [
      ['muted', 'Без звука'],
      ['shake', 'Тряска камеры'],
      ['tips', 'Подсказки на экране'],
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
        '<label class="quality">Умение героя<select id="handControls">' +
        '<option value="right">Справа</option><option value="left"' +
        (leftHand ? ' selected' : '') +
        '>Слева</option></select></label>' +
        '<label class="quality">Движение<select id="moveControls" aria-label="Движение пальцем">' +
        movementLabels
          .map(
            (label, index) =>
              '<option value="' +
              index +
              '"' +
              (movement === index ? ' selected' : '') +
              '>' +
              label +
              '</option>',
          )
          .join('') +
        '</select></label>' +
        btn(
          'sizeControls',
          'Крупные кнопки боя<i></i>',
          'setting',
          'role="switch" aria-checked="' + largeButtons + '"',
        ) +
        list +
        btn(
          'soundHints',
          'Звуковые подсказки<i></i>',
          'setting',
          'role="switch" aria-checked="' + (soundHints ?? save.tips) + '"',
        ) +
        '</div>' +
        (paused
          ? '<div class="actions">' + btn('close', 'К паузе', 'action primary') + '</div>'
          : '<div class="rule" style="margin:22px auto"></div><p><strong>Сохранение</strong><br>Побед — ' +
            save.stars.length +
            ' · Врагов побеждено — ' +
            amount(save.kills) +
            '</p><p class="hint">' +
            (portal
              ? portal.status()
              : cloud.player
                ? escapeHtml(cloud.status()) + '. Файл можно загрузить в гостевой игре.'
                : 'Прогресс хранится в этом браузере. Скачайте копию для переноса на другое устройство.') +
            '</p><div class="actions">' +
            (portal
              ? ''
              : btn('backup', 'Скачать копию') +
                (cloud.player ? btn('account', 'Профиль') : btn('load', 'Загрузить'))) +
            '</div>') +
        '<p class="version">Версия ' +
        $('meta[name="application-version"]').content +
        '</p>',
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
    } else if (e.target.id === 'effectTier') {
      previewTier = e.target.value === '' ? null : Number(e.target.value);
      showInsignia();
      Sound.ui('tier', e.target.selectedIndex);
    } else if (e.target.id === 'moveControls') {
      movement = e.target.selectedIndex;
      Sound.ui('movement', movement);
      try {
        window.localStorage.setItem(movementKey, String(movement));
      } catch {
        toast('Управление сохранится до закрытия страницы.');
      }
    } else if (e.target.id === 'handControls') {
      leftHand = e.target.value === 'left';
      storeLayout();
      Sound.ui('hand', Number(leftHand));
    } else if (e.target.id === 'regionJump') {
      jumpToChapter(Number(e.target.value));
    } else if (e.target.id === 'quality') {
      save.quality = e.target.value;
      store();
      Paint.quality(save.quality);
      redrawPaused();
      Sound.ui('toggle');
    }
  });
  // Only the selected portrait is decoded. The journal and its practice
  // fights share IDs, but only a verified campaign result updates trophies.
  const hunt = { filter: 'rating', query: '', id: null, page: 0 };
  const bookSize = 6;
  function bossBook(id = null) {
    if (id !== null) Object.assign(hunt, { filter: 'order', query: '', id });
    const total = Object.keys(save.trophies).length;
    modal('bestiary', 'Боссы',
      '<div class="huntTools"><label>Побеждено <strong>' + total + ' / ' + World.bestiary.length +
      '</strong></label><select id="huntFilter" aria-label="Список боссов">' +
      [['rating', 'По победам'], ['order', 'По уровню'], ['won', 'Побеждены'], ['unbeaten', 'Не побеждены'],
        ['champion','Чемпионы'], ['lord','Супербоссы']].map(([value,label]) =>
        '<option value="' + value + '">' + label + '</option>').join('') +
      '</select><input id="huntQuery" aria-label="Имя босса или уровень" type="search" placeholder="Имя или уровень" maxlength="60"></div>' +
      '<div class="huntLayout"><section id="huntDetail"></section><div id="huntList"></div></div>' +
      '<p class="hint">В зачёт идут победы в кампании. Тренировки и экспедиции не меняют рейтинг.</p>');
    $('#huntFilter').value = hunt.filter;
    $('#huntQuery').value = hunt.query;
    $('#huntFilter').onchange = e => {
      Object.assign(hunt, { filter: e.target.value, id: null });
      showBoss();
    };
    $('#huntQuery').oninput = e => {
      Object.assign(hunt, { query: e.target.value, id: null });
      showBoss();
    };
    showBoss();
  }
  // Only for the selected lord. Derive a safe opening from the actual
  // attack, including aimed shots. A centered start makes the tip reproducible.
  function lordTip(n) {
    const duel = new Battle(n, { ...World.fresh(), next: n });
    duel.spawnBoss();
    duel.bossAttack(duel.boss);
    const first = Math.min(...duel.threats.map(a => a.life));
    const hits = duel.threats.filter(a => a.life - first < 0.001);
    let safest = 0, gap = -Infinity;
    for (let i = -20; i <= 20; i++) {
      const x = i / 25;
      const margin = Math.min(...hits.map(a => Math.abs(x - a.x) - a.radius));
      if (margin > gap) {
        safest = x;
        gap = margin;
      }
    }
    const direction = Math.abs(safest) > 0.63 ? (safest > 0 ? 'к правому краю' : 'к левому краю') :
      (safest > 0 ? 'на полпути вправо' : 'на полпути влево');
    return Math.abs(safest) < 0.14 ? 'Встретьте первый удар в центре между полосами.' :
      'Начните в центре. При первом замахе сместитесь ' + direction + '.';
  }
  function showBoss(page) {
    const wins = save.trophies;
    const search = hunt.query.trim().toLowerCase().replaceAll('ё', 'е');
    const exact = /^\d+$/.test(search) && +search > 0 && +search <= World.limit ? +search : 0;
    const list = World.bestiary.filter(f => {
      if (hunt.filter === 'won' && !wins[f.id]) return false;
      if (hunt.filter === 'unbeaten' && wins[f.id]) return false;
      if (['champion','lord'].includes(hunt.filter) && f.kind !== hunt.filter) return false;
      return exact ? f.id === World.bossId(exact) :
        (f.name + ' ' + f.skill).toLowerCase().replaceAll('ё', 'е').includes(search);
    });
    const byWins = hunt.filter === 'rating' || hunt.filter === 'won';
    list.sort((a,b) => (byWins && ((wins[b.id]?.[0] || 0) - (wins[a.id]?.[0] || 0) ||
      (wins[b.id]?.[1] || 0) - (wins[a.id]?.[1] || 0))) || a.first - b.first);
    const detail = $('#huntDetail');
    if (!list.length) {
      detail.innerHTML = '';
      $('#huntList').innerHTML = '<p>Подходящих боссов пока нет.</p>' + btn('allBosses','Показать всех');
      return;
    }
    const last = Math.ceil(list.length / bookSize) - 1;
    const index = page === undefined ? Math.max(0, list.findIndex(f=>f.id === hunt.id)) :
      clamp(page, 0, last) * bookSize;
    const foe = list[index];
    hunt.page = Math.floor(index / bookSize);
    hunt.id = foe.id;
    const from = hunt.page * bookSize;
    const record = wins[foe.id];
    const n = exact || foe.first;
    const l = stage(n);
    const status = record ? '★'.repeat(record[2]) + ' · Побед ' + amount(record[0]) +
      ' · Макс. уровень ' + record[1] : 'Ещё не побеждён';
    detail.innerHTML =
      '<div class="huntArt"><canvas id="foeImage" width="384" height="384" aria-hidden="true"></canvas>' +
      '<div><small>' + ranksOfFoes[foe.kind] + ' · Уровень ' + n + '</small><h3>' + foe.name +
      '</h3><span>' + status + '</span></div></div>' +
      '<div class="huntSkill"><b>' + foe.skill + '</b><p>' + (foe.tip || lordTip(n) + ' Против свиты используйте «Рубеж».') + '</p></div>' +
      btn('sparBoss', 'Тренировка с боссом', 'action primary', 'data-id="' + n + '"') +
      (n <= save.next ? btn('pickRecord', 'К уровню ' + l.n, 'link', 'data-id="' + n + '"') : '');
    const portrait = $('#foeImage');
    Paint.portrait(portrait,n).catch(()=>{ portrait.hidden = true; });
    $('#huntList').innerHTML = list.slice(from, from + bookSize).map((f,i)=>{
      const r = wins[f.id];
      return btn('chooseBoss',
        '<i>' + (from+i+1) + '</i><span>' + f.name + '<small>' + ranksOfFoes[f.kind] +
        ' · Уровень ' + (exact || f.first) + '</small></span><strong>' +
        (r ? amount(r[0]) + '<small>' + '★'.repeat(r[2]) + '</small>' : '—') + '</strong>',
        'huntRow', 'data-id="' + f.id + '" aria-pressed="' + (f.id === hunt.id) + '"');
    }).join('') + '<div class="huntNav">' +
      btn('huntPage', icon('left'), 'round', 'aria-label="Предыдущие боссы" data-id="-1" '+(!from?'disabled':'')) +
      '<span>' + (hunt.page+1) + ' / ' + (last+1) + '</span>' +
      btn('huntPage', icon('right'), 'round', 'aria-label="Следующие боссы" data-id="1" '+
        (hunt.page === last?'disabled':'')) + '</div>';
  }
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
      (Cloud.enabled
        ? '<div class="sort">' +
          btn('ranks', 'Личный', 'selected') +
          btn('board', 'Все игроки', '') +
          '</div>'
        : '') +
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
        btn('bestiary','Боссы · ' + Object.keys(save.trophies).length + ' / ' + World.bestiary.length) +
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
        '<details><summary>Как растёт рейтинг</summary><p>В зачёт идёт лучший результат каждого уровня. За победу вы получаете 100 очков, за каждую звезду ещё 100, за вождя или чемпиона 100, за супербосса 300. Остаток здоровья и лучшая серия без урона и прорывов дают до 40 очков каждый. Ещё 20 вы получаете за бой без прорывов.</p><p>При равном счёте сохраняется более быстрая победа. Уровни из старых сохранений дают базовые очки до переигрывания. Таблица хранится в вашем сохранении.</p></details>',
      false,
    );
  }
  function guide() {
    const controls = touch
      ? '<p><strong>Ведите отряд пальцем.</strong> Двигайтесь влево и вправо по полю. Не отпуская первый палец, вторым нажмите на готовое умение. Для паузы коснитесь кнопки вверху справа.</p>'
      : '<p><strong>Ведите отряд мышью, стрелками или клавишами A и D.</strong> Пробел активирует умение героя. Esc или P ставит бой на паузу, M переключает звук.</p>';
    const section = (name, body) =>
      '<details name="lessons"><summary>' + name + '</summary>' + body + '</details>';
    modal(
      'guide',
      'Как играть',
      '<div class="guidetext lessons">' +
        (!match ? btn('lesson', 'Пройти обучение', 'action primary') +
          '<p>Шесть упражнений на мосту. Можно повторять без потери прогресса.</p>' : '') +
        controls +
        '<p>Отряд стреляет сам. Смещайтесь влево или вправо, чтобы держать цель прямо перед собой и наносить больше урона. Пропущенные орки отнимают здоровье.</p>' +
        '<p><strong>Звуковые подсказки.</strong> Прислушайтесь к сигналу для парирования, срыва атаки босса, удара в барабан и прилива. На этом устройстве их можно отключить в настройках отдельно от подсказок на экране.</p>' +
        '<p><strong>Выйдите из красной полосы</strong> до удара. Чтобы применить умение, нажмите на значок героя ' +
        (leftHand ? 'слева' : 'справа') +
        ' внизу. В настройках можно поменять сторону и увеличить кнопки боя на этом устройстве.</p>' +
        (touch
          ? '<p><strong>Движение.</strong> «По касанию» ведёт отряд к пальцу. В режиме «Сдвиг» коснитесь поля в любом месте и двигайте палец. Можно отпустить его и начать с другой точки. «Быстрый сдвиг» удваивает отклик. Пока отряд догоняет палец, золотой ромб отмечает цель. Красный треугольник предупреждает об ударе в этой точке. Значки можно убрать в настройках вместе с подсказками.</p>'
          : '') +
        section(
          'С чего начать',
          '<p><strong>Выбирайте ворота.</strong> Встаньте слева или справа до того, как ворота дойдут до отряда. Золотой указатель отмечает выбор. Каждые три залпа повышают бонус лучников или уменьшают штраф выбранных красных ворот. По золотым точкам следите за зарядом. Чтобы усилить нужные ворота, держите отряд на их стороне. Множитель действует на лучников. В каждой десятой битве последние ворота дают выбор между умножением числа лучников в 100 раз с градом стрел и щитом на 12 секунд.</p>' +
            '<p><strong>Собирайте союзников.</strong> Маги бьют цепной молнией, гномы стреляют взрывными снарядами, орлы поражают несколько целей, рыцари снижают урон. Ловите награды, которые выпадают из врагов.</p>' +
            '<p>Босс встречает вас на каждом уровне. Каждые десять уровней выходит вождь, в середине главы — чемпион, в конце — супербосс. В разделе «Боссы» можно потренироваться и посмотреть свои победы. Сохраните 40% здоровья для двух звёзд и 80% для трёх. За золото усиливайте армию в кузнице.</p>',
        ) +
        section(
          'Оружие, звук и тренировки',
          '<p>В меню героя, оружия, гравировок и рун нажмите «Испытать». Пробный бой длится до 25 секунд и не меняет ваш прогресс.</p>' +
            '<p><strong>Эффекты.</strong> Откройте «Герои» или «Оружие». Выберите ранг от I до IV и нажмите «Послушать» или «Испытать». Можно пробовать даже закрытые предметы. Ранг меняет только вид и звучание атаки.</p>' +
            '<p>В кампании ранг растёт автоматически. Ранги II, III и IV открываются при силе оружия 20, 45 и 70 или на уровнях 2 101, 6 301 и 10 501. Достаточно выполнить одно из условий для каждого ранга.</p>' +
            '<p><strong>Громкость.</strong> На паузе откройте «Звук и графика». Громкость музыки, боя, меню и окружения можно менять по отдельности.</p>' +
            '<p><strong>Сердца стихий.</strong> Выберите сердце в меню оружия. После каждых вторых ворот на противоположной стороне моста появится кристалл. За 2,2 секунды подведите отряд к нему, чтобы получить усиление. Пропущенный кристалл не сбрасывает серию.</p>',
        ) +
        section(
          'Ворота и бонусы',
          '<p>С уровня 6 трижды подряд меняйте сторону при выборе ворот. Например, слева, справа, слева и справа. Манёвр даёт +25% урона на 5 с. Метки подскажут следующую сторону.</p>' +
            '<p><strong>Волна прилива с уровня 9.</strong> Пройдите через ворота с бирюзовой волной. В течение двух секунд нажмите кнопку с волной или R. Быстрая волна отбрасывает орков, а через секунду заряженная волна наносит больше урона и замедляет врагов. Потренируйтесь в разделе «Оружие → Гравировки → Морская пена».</p>' +
            '<p><strong>Петля сна с уровня 11.</strong> Пройдите ворота со знаком бесконечности. Отойдите от метки до вспышки, чтобы выпустить 12 стрел. Вернитесь к метке за две секунды с момента прохода и получите щит на 2 секунды и 20% заряда Залпа рассвета. При угрозе уклоняйтесь. Тренировка доступна в гравировке «Шёлковая нить».</p>' +
            '<p><strong>Соколиный дозор с уровня 12.</strong> Пройдите через ворота с золотыми крыльями. У вас есть 1,75 с, чтобы удержать середину моста 0,6 с. Сокол приведёт орла и выпустит 14 стрел. В опасной зоне лучше уклониться.</p>' +
            '<p>С уровня 12 можно попасть в золотой ромб у основания ворот. Каждые два точных прохода дают щит на 3 с и 18 звёздных стрел. Можно выбирать любую сторону.</p>' +
            '<p><strong>Печати с уровня 13.</strong> Пройдите ворота со знаком меча и щита. На выбор есть 1,75 с. Задержитесь слева на 0,4 с для натиска (3 орла и 18 стрел) или справа для защиты (2 секунды щита и 10% здоровья). Если нужно уклониться, пропустите обе печати. Для тренировки откройте гравировку «Быстрый выбор».</p>' +
            '<p><strong>Боевой барабан с уровня 15.</strong> Пройдите ворота со знаком барабана. В течение двух секунд нажмите на барабан или R, чтобы получить 12 стрел. Ударьте, когда два круга совпадут, и получите ещё трёх магов и щит на 2 секунды. Для тренировки откройте гравировку «Чуткий слух».</p>' +
            '<p><strong>Двойные врата с уровня 36.</strong> На некоторых воротах появится зелёный ромб. Встаньте точно посередине и получите обе награды слева направо. По краям награды остаются прежними. Если центр под ударом, сначала уклонитесь. Для тренировки откройте гравировку «Слияние» и нажмите «Испытать».</p>',
        ) +
        section(
          'Уклонение, щит и атаки боссов',
          '<p><strong>Точное уклонение.</strong> Пройдите вдоль края красной зоны в момент удара. Два следующих залпа получат +60% урона. С уровня 1 401 оружие из ворот сохраняет как минимум силу стартового оружия.</p>' +
            '<p><strong>Залп рассвета с уровня 3.</strong> Каждая четверть побеждённой армии заряжает удар по полосе перед отрядом. Направьте героя на цель и нажмите E или кнопку со стрелой. Полный заряд можно сохранить до босса. В тренировке залп готов сразу.</p>' +
            '<p><strong>Срыв атаки с уровня 10.</strong> Сохраните залп до босса. Когда босс приготовится ударить, наведите на него полосу. Как только прицел станет бирюзовым, нажмите E или кнопку залпа. Удары босса отменятся, он замрёт на 1,5 с. Другие угрозы сохранятся.</p>' +
            '<p><strong>Знак возврата с уровня 16.</strong> Уйдите из красной зоны последнего удара босса. После удара на её месте останется золотой знак на 1,6 с. Вернитесь на него за тремя магами, 18 стрелами и щитом на 1,5 с. Если начался следующий удар, сначала уклонитесь. Для тренировки выберите гравировку «Долгий след» и нажмите «Испытать».</p>' +
            '<p><strong>Рубеж с уровня 18.</strong> Пройдите через ворота три раза. Кнопка со щитом или Q отбрасывает орков и защищает на 2,5 секунды. Заряд можно сохранить до босса. В тренировке Рубеж уже готов.</p>' +
            '<p><strong>Парирование с уровня 18.</strong> Дождитесь золотой подсветки щита за 0,4 с до попадания. Нажмите Q или коснитесь Рубежа. Три следующих залпа наносят на 60% больше урона, а Залп рассвета получает 30% заряда. Для тренировки откройте гравировку «Рикошет» и нажмите «Испытать».</p>' +
            '<p><strong>Двойной звон с уровня 20.</strong> Поднимите Рубеж клавишей Q или кнопкой со щитом. На мосту на 2,5 с появятся два колокола. Коснитесь любого, чтобы вернуть 8% здоровья. Доберитесь до второго за двумя орлами и 24 стрелами. Для тренировки выберите гравировку «Долгое эхо» и нажмите «Испытать».</p>' +
            '<p><strong>Двойной залп с уровня 30.</strong> Рубеж оставляет голубую метку на 6 секунд. Отойдите в другую полосу. Когда кнопка Залпа рассвета станет голубой, нажмите на неё или на клавишу E. Второй луч ударит из метки с силой 75%. Сорвать удар босса можно основным лучом. Для тренировки откройте гравировку «Двойник» и нажмите «Испытать».</p>',
        ) +
        section(
          'Огни, ветер и кристаллы',
          '<p><strong>Два фонаря с уровня 16.</strong> Дождитесь вспышки в одном из кругов. Слева вы получите щит на 2 секунды, справа — 10 звёздных стрел и 20% заряда Залпа рассвета. На второй вспышке можно остаться или сменить сторону. Тренировка доступна в гравировке «Бумажный свет».</p>' +
            '<p><strong>Сигнальные огни с уровня 24.</strong> Каждые 11 с у края моста вспыхивает маяк. Успейте коснуться его, пока светится кольцо. Первый огонь даёт двух орлов, второй — двух магов и щит на 2 с. Затем награды чередуются. Пропущенный огонь не прерывает серию.</p>' +
            '<p><strong>Солнечные часы с уровня 24.</strong> Нажмите E или Залп рассвета. Останьтесь в золотом круге на секунду для второго удара по полосе. Или добегите до снежинки за 2,4 с, чтобы заморозить всех обычных врагов на 2 с и получить две пластины брони. За один залп можно получить одну награду. Попробуйте оба приёма в тренировке гравировки «Короткая тень».</p>' +
            '<p><strong>Грани света с уровня 26.</strong> Примените умение героя. За 4 с соберите кристаллы слева, в центре и справа. Они дают броню, заряд и стрелы. Все три вместе наносят тройной урон по всему мосту. Можно взять один и уклониться от атаки.</p>' +
            '<p><strong>Попутный ветер с уровня 28.</strong> Двигайтесь за бирюзовым кольцом. За три секунды проведите в кольце суммарно 1,2 секунды, чтобы стрелять на 50% быстрее пять секунд. Можно выйти из потока ради уклонения и вернуться. Попробуйте гравировку «Парус» в тренировке.</p>' +
            '<p><strong>Перо симурга с уровня 32.</strong> Подберите золотое перо на фланге. За 0,8 секунды вернитесь в центр ради щита на три секунды и трёх магов. Если останетесь на фланге, огненная волна ударит по всем врагам. Проверьте оба варианта в тренировке «Пух».</p>' +
            '<p><strong>Росток с уровня 34.</strong> Замрите на полсекунды, пока лист не станет золотым. Отойдите за стрелки, чтобы корни ударили по прежней полосе и на три секунды замедлили армию. Время на оба действия — 3,5 секунды. В красной зоне сначала уклоняйтесь. Потренируйтесь с гравировкой «Росток».</p>',
        ) +
        section(
          'Журавль, дирижабль и звёзды',
          '<p><strong>Бумажный журавль с уровня 38.</strong> Через десять секунд от начала боя на краю моста появится журавль. Ведите отряд через три кольца по порядку за четыре секунды. За каждое получите четыре звёздные стрелы, за все три — удар по всей армии. Если путь перекрыт, пропустите кольца и уклонитесь. Следующий полёт начнётся с другой стороны через 22 секунды после старта. Для тренировки выберите гравировку «Журавль».</p>' +
            '<p><strong>Дирижабль с уровня 40.</strong> Через 14 секунд над мостом появится дирижабль. Четыре секунды он летит с одного края на другой. Нажмите «Огонь» или F, чтобы ударить с восьмикратной силой по светлой полосе. Если сберечь снаряды, экипаж сбросит три пластины брони. Следующий рейс начнётся через 24 секунды после старта. Для тренировки выберите гравировку «Дирижабль».</p>' +
            '<p><strong>Падающие звёзды с уровня 42.</strong> Следуйте за звездой в золотом кольце 0,9 с. Получите 2 с защиты и 20% заряда Залпа рассвета. При угрозе уйдите с пути удара. Для тренировки откройте «Оружие», выберите гравировку «Звездолов» и нажмите «Испытать».</p>' +
            '<p><strong>Жемчужины с уровня 48.</strong> Подберите жемчужину и за 2,1 с дойдите до второй на другом краю моста. За пару вы получите щит на 2 с и 25% заряда Залпа рассвета. Если путь перекрыт, пропустите пару без штрафа. Испытайте «Нить жемчуга» в разделе гравировок.</p>',
        ) +
        section(
          'Подкрепление в дальних землях',
          '<p>С уровня 2 201 старт с одним из первых 16 видов оружия увеличивает дальность стрельбы на 12% длины поля.</p>' +
            '<p>С уровня 2 201 вас поддерживают дополнительные лучники. С уровня 2 601 союзники повышают минимальную силу оружия до ×1,96, затем ещё на 0,16 каждые 400 уровней. В коллекции виден множитель с учётом этого бонуса.</p>' +
            '<p>С уровня 7 001 вы начинаете бой под щитом как минимум на 2,2 секунды. В Небесном архипелаге защита длится не меньше 3,55 секунды.</p>',
        ) +
        '</div><div class="actions">' +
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
      if (f.size > World.saveBytes) throw Error();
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
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(World.portable(save))], { type: 'application/json' }),
    );
    a.download = 'dawn-level-' + save.next + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  function showLoot(t, ms = 1200) {
    clearTimeout(lootId);
    panel.loot.textContent = t;
    panel.loot.classList.toggle('live', !!t);
    lootId = setTimeout(() => {
      panel.loot.textContent = '';
      panel.loot.classList.remove('live');
    }, ms);
  }
  function event(k, v) {
    Paint.fx(k, v, match, save.shake);
    Sound.battle(k, v, match);
    if (lesson && k !== 'boss') return;
    // Hits, deaths and individual projectiles never produce a text notification.
    if (k === 'impact' || k === 'shot' || k === 'death' || k === 'ally' || k === 'chain') return;
    if (k === 'gem')
      showLoot(
        [
          '',
          'Вода · лечение и отлив',
          'Янтарь · щит и два рыцаря',
          'Тень · 24 стрелы и два орла',
          'Жизнь · скорость +30%',
        ][v],
        950,
      );
    if (k === 'plate') showLoot('Броня · осталось пластин ' + match.plates, 780);
    if (k === 'beacon') showLoot(v % 2 ? 'Сигнал · +2 орла' : 'Сигнал · +2 мага и щит на 2 с', 1100);
    if (k === 'thunder') showLoot('Громовой шаг · осталось ударов ' + match.arcs, 650);
    if (k === 'airStrike') showLoot('Залп дирижабля · целей ' + v, 1000);
    if (k === 'cargo') showLoot('Груз доставлен · броня +' + v, 1000);
    if (k === 'flock') showLoot('Три метки · удар по всей армии', 1050);
    if (k === 'awaken') showLoot('Корни · замедление ' + (match.engraving === 52 ? 5 : 3) + ' с', 950);
    if (k === 'plumeGuard') showLoot('Перо · щит 3 с · маги +3', 1100);
    if (k === 'plumeFire') showLoot('Перо · огонь по всему мосту', 1100);
    if (k === 'gale') showLoot('Попутный ветер · темп +50% · ' + v + ' с', 950);
    if (k === 'facet')
      showLoot(['Лазурь · броня +2', 'Янтарь · заряд +20%', 'Аметист · стрелы +30'][v + 1], 650);
    if (k === 'spectrum') showLoot('Три грани · удар по всей армии', 1050);
    if (k === 'sunFocus') showLoot('Солнечный луч · удар по полосе', 850);
    if (k === 'sunFrost') showLoot('Морозная волна · 2 с · броня +' + (match.relic === 100 ? 5 : 2), 850);
    if (k === 'chime') showLoot('Первый звон · +' + (match.relic === 95 ? 20 : 8) + '% здоровья', 700);
    if (k === 'peal') showLoot('Двойной звон · +2 орла · +24 стрелы', 1050);
    if (k === 'reclaim')
      showLoot(
        'Знак возврата · +18 стрел · +' + (match.relic === 92 ? '7 магов' : '3 мага') + ' · щит',
        1080,
      );
    if (k === 'downbeat') showLoot('В такт! Маги +' + (match.relic === 88 ? 7 : 3) + ' · щит +2 с', 900);
    if (k === 'drum') showLoot('Барабан · +12 стрел', 750);
    if (k === 'assault') {
      const birds = match.engraving === 36 ? '5 орлов' : '3 орла';
      showLoot('Натиск · +' + birds + ' · +' + (match.relic === 83 ? 30 : 18) + ' стрел', 740);
    }
    if (k === 'refuge') showLoot('Защита · щит и лечение', 740);
    if (k === 'thread') showLoot('Нить натянута · 12 стрел', 700);
    if (k === 'loop') showLoot('Петля сна · щит и заряд', 880);
    if (k === 'unwind') showLoot('Часовой откат · орки отброшены', 820);
    if (k === 'tide' || k === 'ebb')
      showLoot(k === 'tide' ? 'Прилив · урон и замедление' : 'Прилив · отброс', 850);
    if (k === 'soar')
      showLoot(
        'Дозор · +' + (match.relic === 70 ? 3 : 1) + (match.relic === 70 ? ' орла' : ' орёл') + ' и 14 стрел',
        950,
      );
    if (k === 'lantern')
      showLoot(
        v === 0
          ? 'Оба огня · щит и стрелы'
          : v < 0
            ? 'Фонарь · щит ' + (match.engraving === 27 ? 3 : 2) + ' с'
            : 'Фонарь · 10 стрел и +20%',
        950,
      );
    if (k === 'pearl' && v === 2)
      showLoot('Пара жемчужин · щит ' + (match.engraving === 25 ? 5 : 2) + ' с · +25%', 1000);
    if (k === 'starCatch')
      showLoot('Звезда · щит 2 с · +' + (match.engraving === 23 ? 40 : 20) + '% заряда', 1050);
    if (k === 'union') showLoot('Двойные врата · обе награды', 1200);
    if (k === 'forged') showLoot('Удар кузнеца · щит на 2 с', 800);
    if (k === 'crossbolt') showLoot('Разряд · +15% заряда', 810);
    if (k === 'twin') showLoot('Двойной залп', 1100);
    if (k === 'pounce') showLoot('Прыжок ягуара · +20% заряда', 810);
    if (k === 'parry') showLoot('Парирование · +30% заряда · 3 залпа ×1,6', 1120);
    if (k === 'interrupt') showLoot('Атака сорвана · оглушение 1,5 с', 1200);
    if (k === 'rewind') showLoot('Обратный ход · исцеление', 830);
    if (k === 'slash') showLoot('Танец ветра · осталось ударов ' + match.slashes, 620);
    if (k === 'dawn') showLoot('Залп рассвета', 820);
    if (k === 'dawnReady' && !match.threats.length) showLoot('Залп готов', 950);
    if (k === 'rebirth') showLoot('Возрождение · щит на 3 с', 1150);
    if (k === 'copy') showLoot('Двойная печать', 880);
    if (k === 'wall') showLoot('Рубеж · щит на 2,5 с', 950);
    if (k === 'wallReady' && save.tips && level < 31)
      showLoot(touch ? 'Рубеж готов · нажмите на щит' : 'Рубеж готов · Q или кнопка со щитом');
    if (k === 'precision') showLoot(v % 2 ? 'Точный проход · 1 из 2' : 'Щит на 3 с и 18 стрел', 950);
    if (k === 'rally') showLoot('Манёвр · урон +25% на 5 с', 1100);
    if (k === 'engrave') showLoot('Бастион · щит на 2 с', 900);
    if (k === 'dodge') showLoot('Точное уклонение · два залпа +60%', 900);
    if (k === 'rune' && v === 5) showLoot('Оберег · исцеление и щит', 950);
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
    if (k === 'coin' && !match.away && !practice) {
      showLoot('+' + v.v + ' золота');
    }
    if (k === 'hazard') showLoot(v + ' · уйдите с красной полосы', 1100);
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
    paintElapsed = 0,
    acc = 0;
  function canReplaceRun() {
    return (
      !resumeRun ||
      window.confirm(
        'Выйти из сохранённого боя на уровне ' + resumeRun.n + '? Этот бой придётся начать заново.',
      )
    );
  }
  function trainingTitle() {
    if (practice?.slot === 'boss') return match.level.boss + ' · ' + match.level.foe.skill;
    if (practice?.slot === 'banner') return styles[match.banner];
    return [
      heroes[match.hero][0],
      weapons[match.startWeapon][0],
      World.runes[match.rune][0],
      World.engravings[match.engraving][0],
      ...(match.heart ? [World.hearts[match.heart][0]] : []),
    ].join(' · ');
  }
  function returnToKit() {
    const { slot, id } = practice;
    home();
    if (slot === 'boss') bossBook();
    else if (slot === 'heart') heartBook(id);
    else if (slot === 'banner') banners(id);
    else if (slot === 'rune' || slot === 'engraving') modBook(slot, id);
    else select(slot === 'hero' ? 'heroes' : 'weapons', id, collectionFilter);
  }
  async function start(target = level, restart = false, trial = null) {
    if (pending) return;
    if (!trial && (target > World.limit || target < 1 || (target > save.next && !access('map'))))
      return toast('Уровень пока закрыт');
    const continuing = !trial && !restart && resumeRun?.n === target;
    if (!trial && !continuing && !restart && !canReplaceRun()) return;
    pending = true;
    const wait = setTimeout(() => toast('Загрузка поля боя…'), 400);
    try {
      await Paint.prepare(target, trial?.kit || save, continuing ? resumeRun.v : World.combatVersion, !!trial);
    } catch {
      clearTimeout(wait);
      toast('Не удалось загрузить графику. Повторите запуск боя.');
      pending = false;
      return;
    }
    clearTimeout(wait);
    if (menuNotice || $('#toast').textContent === 'Загрузка поля боя…') {
      clearTimeout(toastId);
      $('#toast').style.display = 'none';
      menuNotice = false;
    }
    pending = false;
    practice = trial;
    level = target;
    airNext = tideNext = dawnNext = wallNext = castNext = false;
    if (continuing) {
      try {
        run = structuredClone(resumeRun);
        match = Replay.restore(run, save, event, rights());
        if (match.status !== 'battle') throw Error();
      } catch {
        match = run = null;
        if (!window.confirm('Не удалось продолжить сохранённый бой. Начать этот уровень заново?')) return;
      }
    }
    lesson = null;
    if (trial?.slot === 'lesson') {
      match = new Battle(target, trial.kit, event);
      lesson = new Lesson(match);
      run = null;
    } else if (trial?.slot === 'boss') {
      match = new Battle(target, trial.kit, event);
      match.startBossPractice();
      run = Replay.create(target, trial.kit, Cloud.uid());
    } else if (trial) {
      match = new Battle(target, trial.kit, event);
      if (trial.slot === 'hero' || trial.slot === 'weapon') match.previewTier = trial.presentation;
      // A regular 25-second sparring session ends before the boss arrives.
      // Each tactical engraving has a dedicated exercise, isolated from campaign progress.
      trial.twin = trial.slot === 'engraving' && (trial.id === 19 || trial.id === 20);
      trial.sundial = trial.slot === 'engraving' && (trial.id === 43 || trial.id === 44);
      trial.glass = trial.slot === 'engraving' && (trial.id === 45 || trial.id === 46);
      trial.wind = trial.slot === 'engraving' && (trial.id === 47 || trial.id === 48);
      match.nextGust = trial.wind ? 0.5 : Infinity;
      trial.plume = trial.slot === 'engraving' && (trial.id === 49 || trial.id === 50);
      match.nextPlume = trial.plume ? 0.5 : Infinity;
      if (trial.plume) match.plumeX = -0.62;
      trial.seed = trial.slot === 'engraving' && (trial.id === 51 || trial.id === 52);
      match.nextSeed = trial.seed ? 0.5 : Infinity;
      trial.crane = trial.slot === 'engraving' && (trial.id === 53 || trial.id === 54);
      match.nextCrane = trial.crane ? 0.5 : Infinity;
      trial.air = trial.slot === 'engraving' && (trial.id === 55 || trial.id === 56);
      match.nextFlight = trial.air ? 0.5 : Infinity;
      if (
        trial.air ||
        trial.crane ||
        trial.seed ||
        trial.plume ||
        trial.wind ||
        trial.sundial ||
        trial.glass
      ) {
        match.nextBeacon = match.waveTimer = match.hazardTimer = Infinity;
        match.warn = () => {};
        match.choices = [];
      }
      trial.bells = trial.slot === 'engraving' && (trial.id === 41 || trial.id === 42);
      trial.trace = trial.slot === 'engraving' && (trial.id === 39 || trial.id === 40);
      if (trial.bells) {
        match.nextBeacon = match.waveTimer = match.hazardTimer = Infinity;
        match.warn = () => {};
        match.hp = match.maxHP * 0.7;
      }
      trial.drum = trial.slot === 'engraving' && (trial.id === 37 || trial.id === 38);
      trial.pact = trial.slot === 'engraving' && (trial.id === 35 || trial.id === 36);
      trial.thread = trial.slot === 'engraving' && (trial.id === 33 || trial.id === 34);
      trial.tidal = trial.slot === 'engraving' && (trial.id === 31 || trial.id === 32);
      trial.perch = trial.slot === 'engraving' && (trial.id === 29 || trial.id === 30);
      trial.lantern = trial.slot === 'engraving' && (trial.id === 27 || trial.id === 28);
      match.nextLantern = trial.lantern ? 0.45 : Infinity;
      trial.pearl = trial.slot === 'engraving' && (trial.id === 25 || trial.id === 26);
      match.nextPearl = trial.pearl ? 0.55 : Infinity;
      trial.star = trial.slot === 'engraving' && (trial.id === 23 || trial.id === 24);
      match.nextStar = trial.star ? 0.6 : Infinity;
      trial.union = trial.slot === 'engraving' && (trial.id === 21 || trial.id === 22);
      trial.parry = trial.slot === 'engraving' && (trial.id === 17 || trial.id === 18);
      if (trial.twin) match.waveTimer = match.nextBeacon = Infinity;
      trial.duel = trial.slot === 'engraving' && (trial.id === 15 || trial.id === 16);
      if (trial.parry) {
        trial.nextStrike = 30;
        match.waveTimer = match.nextBeacon = Infinity;
      }
      if (trial.duel || trial.trace) match.startDrill();
      if (trial.trace) {
        // A single, repeatable telegraph demonstrates the step out and return.
        match.boss.attack = Infinity;
        match.waveTimer = Infinity;
        trial.nextStrike = 12;
      }
      match.choices = [];
      if (trial.pearl || trial.lantern) {
        match.nextBeacon = match.waveTimer = match.hazardTimer = Infinity;
        match.warn = () => {};
        match.x = match.target = 0;
      }
      if (trial.star) {
        match.nextBeacon = match.waveTimer = match.hazardTimer = Infinity;
        match.warn = () => {};
        match.x = match.target = -0.57;
      }
      if (trial.drum || trial.pact || trial.thread || trial.union || trial.perch || trial.tidal) {
        match.nextBeacon = match.waveTimer = match.hazardTimer = Infinity;
        // Keep ranged enemies quiet during this isolated gate lesson.
        match.warn = () => {};
        match.choices = Array.from({ length: 6 }, (_, i) => ({
          t: i * 4 - 1,
          paired: trial.union,
          perch: trial.perch,
          tidal: trial.tidal,
          thread: trial.thread,
          pact: trial.pact,
          drum: trial.drum,
          y: 0,
          options: [
            { kind: 'mage', v: 2, charge: 0 },
            { kind: 'eagle', v: 2, charge: 0 },
          ],
        }));
        match.x = match.target = -0.55;
      }
      if (trial.drum || trial.pact) match.x = match.target = 0;
      match.cells = trial.trace || trial.drum || trial.pact || trial.thread || trial.perch ? 0 : 3;
      match.light =
        trial.bells ||
        trial.trace ||
        trial.drum ||
        trial.pact ||
        trial.thread ||
        trial.tidal ||
        trial.perch ||
        trial.lantern ||
        trial.parry ||
        trial.star ||
        trial.pearl
          ? 0
          : 100;
      match.gate = null;
      match.skill = 0;
      if (
        match.heart &&
        !trial.air &&
        !trial.crane &&
        !trial.seed &&
        !trial.plume &&
        !trial.wind &&
        !trial.glass &&
        !trial.sundial &&
        !trial.bells &&
        !trial.trace &&
        !trial.drum &&
        !trial.pact &&
        !trial.thread &&
        !trial.tidal &&
        !trial.perch &&
        !trial.lantern &&
        !trial.pearl &&
        !trial.star &&
        !trial.union &&
        !trial.duel &&
        !trial.parry &&
        !trial.twin
      ) {
        practice.nextCrystal = 240;
        match.dropCrystal(0);
      }
      run = Replay.create(target, trial.kit, Cloud.uid());
    } else if (!continuing || !match) {
      if (resumeRun) {
        clearRun();
        store({ type: 'discard' });
      }
      match = new Battle(level, save, event);
      run = Replay.create(target, save, Cloud.uid());
    }
    match.early = !World.ranked(save);
    steering = null;
    hudPress = null;
    pressed.clear();
    paused = false;
    prevCounter = '';
    finishDelay = 0;
    readyTime = practice?.slot === 'boss' ? 2 : practice ? 0 : run.steps ? 2 : 3;
    panel.interlude.hidden = panel.lesson.hidden = true;
    delete el.arena.dataset.phase;
    delete el.arena.dataset.lesson;
    el.cast.hidden = false;
    Paint.quality(save.quality);
    Paint.clear();
    hideModal();
    el.arena.hidden = false;
    el.home.hidden = true;
    const h = heroes[match.hero];
    skillButton.textContent = '';
    el.air.hidden = el.tide.hidden = true;
    el.cast.disabled = false;
    delete el.dawn.dataset.charge;
    delete el.wall.dataset.cells;
    el.arena.classList.remove('duel');
    $('#vitals').innerHTML =
      combatFace(match.hero) + '<div><b id="hp"></b><div class="bar"><i id="life"></i></div></div>';
    panel.hp = $('#hp');
    panel.life = $('#life');
    el.cast.querySelector('i').outerHTML = combatSprite(h[6]);
    el.cast.querySelector('small').textContent = h[3];
    el.cast.title = h[4];
    el.wall.title = 'Рубеж · Q · отбрасывает орков и даёт щит на 2,5 с';
    $('#titleLevel').textContent = lesson ? 'Обучение' : practice
      ? 'Тренировка'
      : (match.away ? 'Экспедиция ' : 'Уровень ') + level;
    panel.bossHp.hidden = true;
    clearTimeout(lootId);
    panel.loot.textContent = '';
    panel.loot.classList.remove('live');
    syncMusic();
    frameTime = performance.now();
    paintElapsed = 0;
    acc = 0;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    hud();
    if (readyTime) {
      const l = match.level;
      if (practice) interlude('ready', 'Тренировка · Уровень ' + level, l.boss, l.foe.skill);
      else interlude('ready', (run.steps ? 'Продолжение' : World.modes[l.mode]) + '  ·  ' + panel.titleLevel.textContent,
        l.region[0], (match.boss ? 'В бою' : 'Босс') + '  ·  ' + l.boss);
      countDown(0);
    }
    paintStill();
    if (document.hidden) pause();
  }
  // These nodes survive updates. Only hp and life are recreated at battle start.
  const panel = Object.fromEntries([...el.arena.querySelectorAll('[id]')].map((node) => [node.id, node]));
  function write(id, value) {
    const node = panel[id];
    if (node.textContent !== value) node.textContent = value;
  }
  function width(id, v) {
    const style = panel[id].style,
      value = Math.round(v * 100) + '%';
    if (style.width !== value) style.width = value;
  }
  // Both pauses use the presentation clock. No waiting time or queued
  // ability belongs in a checkpoint, score or verified replay.
  function interlude(phase, label, title, detail) {
    el.arena.dataset.phase = phase;
    write('phaseLabel', label);
    write('phaseTitle', title);
    write('phaseDetail', detail);
    write('countdown', '');
    panel.begin.hidden = phase !== 'ready';
    panel.interlude.hidden = false;
  }
  function begin(now = performance.now()) {
    if (!readyTime || screen !== 'battle') return;
    readyTime = 0;
    panel.interlude.hidden = true;
    delete el.arena.dataset.phase;
    frameTime = now;
    Sound.ui('resume');
  }
  function countDown(dt, now) {
    if (readyTime <= dt + 1e-8) return begin(now);
    readyTime -= dt;
    const seconds = Math.ceil(readyTime - 1e-8);
    write('countdown', String(seconds));
    panel.interlude.style.setProperty('--elapsed', String((seconds - readyTime) * 100));
  }
  function lessonHud() {
    if (match.status !== 'battle') return;
    const { step, feedback } = lesson;
    if (panel.lesson.hidden) panel.lesson.hidden = false;
    if (el.arena.dataset.lesson !== String(step)) el.arena.dataset.lesson = String(step);
    panel.lesson.classList.toggle('success', !!feedback);
    const number = 'Шаг ' + step + ' из ' + Lesson.names.length;
    write('lessonName', (feedback ? '✓  ' : step === 6 ? number + ' · ' : '') + Lesson.names[step - 1]);
    write('lessonTask', lesson.task(touch, movement));
    write('subLevel', number);
    width('progress', (step - (feedback ? 0 : 1)) / Lesson.names.length);
    const parry = match.parryWindow(), aligned = lesson.aligned;
    if (el.cast.hidden !== (step !== 3)) el.cast.hidden = step !== 3;
    if (el.wall.disabled !== !parry) el.wall.disabled = !parry;
    if (el.dawn.disabled !== !aligned) el.dawn.disabled = !aligned;
    el.dawn.classList.toggle('interrupt', aligned);
    el.wall.classList.toggle('parry', parry);
    write('hint', '');
  }
  function hud() {
    // When a gate crosses the message band, lift the caption above its rewards.
    const clearGate = !!match.gate && match.gate.y > 0.2 && match.gate.y < 0.56;
    el.arena.classList.toggle('gate-message', clearGate);
    const b = match,
      l = b.level;
    const hp = Math.ceil(b.hp);
    write('hp', hp + ' / ' + b.maxHP);
    width('life', b.hp / b.maxHP);
    if (!lesson) width('progress', b.next / l.count);
    if (!lesson) write(
      'subLevel',
      practice && practice.slot !== 'boss'
        ? 'Осталось ' + Math.max(0, Math.ceil(25 - b.time)) + ' с'
        : b.boss
          ? 'Финальная битва'
          : World.modes[l.mode] + ' · ' + b.next + ' / ' + l.count,
    );
    if (b.boss) {
      if (panel.bossHp.hidden !== b.boss.hp <= 0) panel.bossHp.hidden = b.boss.hp <= 0;
      el.arena.classList.toggle('duel', b.boss.hp > 0);
      const health = Math.max(0, b.boss.hp / b.boss.max);
      const state = b.boss.freeze > 0 ? 'stunned' : health < 0.48 ? 'angry' : 'normal';
      if (panel.bossHp.dataset.state !== state) panel.bossHp.dataset.state = state;
      const title = state === 'stunned' ? 'Оглушение' : state === 'angry' ? 'Ярость' :
        ranksOfFoes[l.foe.kind];
      write('bossTitle', title + ' · ' + l.boss);
      const casting = !lesson && state !== 'stunned' && b.boss.phase % (l.tier === 3 ? 3 : 2) === 1 &&
        (b.version >= 30 || l.tier === 3) && b.threats.some(a => a.source === b.boss);
      write('bossMove', casting ? l.foe.skill : '');
      write('bossPercent', Math.ceil(100 * health) + '%');
      width('bossBar', health);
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
    const squad = panel.squad;
    if (!prevCounter) {
      squad.innerHTML =
        '<span></span>' +
        ['Лучники', 'Маги', 'Орлы', 'Рыцари', 'Гномы', 'Щит', 'Град стрел']
          .map(
            (title, i) =>
              '<span title="' +
              title +
              '">' +
              (i > 4
                ? combatSprite(i === 5 ? 14 : 9)
                : sprite([0, 4, 9, 5, 7][i], i === 2 ? 'guard eagle' : 'guard')) +
              '<b></b></span>',
          )
          .join('');
    }
    if (!prevCounter || prevCounter[0] !== b.weapon) {
      const icon = squad.firstElementChild;
      icon.title = weapons[b.weapon][0];
      icon.innerHTML =
        (b.weapon < 12 ? combatSprite(b.weapon) : weaponIcon(b.weapon)) +
        (b.rune ? jewel(b.rune - 1) : '') +
        (b.engraving ? seal(b.engraving) : '');
    }
    for (let i = 1; i < totals.length; i++)
      if (!prevCounter || totals[i] !== prevCounter[i]) {
        const cell = squad.children[i];
        if (cell.hidden !== !totals[i]) cell.hidden = !totals[i];
        if (totals[i]) {
          const full = amount(totals[i]);
          const compact = i === 1 && totals[i] >= 1000000;
          cell.lastElementChild.textContent = compact
            ? World.squadSize(totals[i])
            : full + (i === 6 ? ' с' : '');
          if (i === 1) cell.title = 'Лучники · ' + full;
        }
      }
    prevCounter = totals;
    const dawn = el.dawn;
    if (dawn.hidden !== !b.dawnEnabled) dawn.hidden = !b.dawnEnabled;
    if (b.dawnEnabled && dawn.dataset.charge !== String(Math.floor(b.light))) {
      const n = Math.floor(b.light);
      dawn.dataset.charge = String(n);
      dawn.style.setProperty('--charge', n + '%');
      dawn.disabled = !b.canDawn();
      dawn.setAttribute('aria-label', 'Залп рассвета · ' + (dawn.disabled ? n + '%' : 'готов'));
      write('dawnText', dawn.disabled ? n + '%' : 'Залп');
    }
    const wall = el.wall;
    if (wall.hidden !== !b.wallEnabled) wall.hidden = !b.wallEnabled;
    if (b.wallEnabled && wall.dataset.cells !== String(b.cells)) {
      wall.dataset.cells = String(b.cells);
      wall.disabled = !b.canWall();
      wall.setAttribute('aria-label', 'Рубеж · ' + (wall.disabled ? 'заряд ' + b.cells + ' из 3' : 'готов'));
      write('wallText', wall.disabled ? b.cells + ' / 3' : 'Рубеж');
    }
    const val = b.skill > 0 ? String(Math.ceil(b.skill)) : '';
    if (skillButton.textContent !== val) {
      skillButton.textContent = val;
      el.cast.disabled = !!val;
    }
    if (lesson) return lessonHud();
    let hint = '';
    if (save.tips && level <= 3) {
      if (b.time < 3.6) hint = '←  Выберите ворота  →';
      else if (b.time < 7.8)
        hint = touch
          ? movement
            ? 'Сдвигайте палец по полю'
            : 'Ведите отряд пальцем влево и вправо'
          : 'Ведите отряд мышью, пальцем или стрелками';
      else if (b.time < 12 && b.skill <= 0)
        hint =
          (touch ? 'Нажмите на умение героя ' : 'Умение героя · Пробел или кнопка ') +
          (leftHand ? 'слева' : 'справа');
      if (b.threats.length) hint = 'Выйдите из красной зоны!';
    }
    if (
      b.wallEnabled &&
      level <= 21 &&
      save.tips &&
      b.walls === 0 &&
      !b.threats.length &&
      !practice &&
      b.time < 18
    )
      hint = b.canWall()
        ? touch
          ? 'Рубеж готов · нажмите на щит'
          : 'Рубеж готов · Q или кнопка со щитом'
        : 'Три прохода через ворота заряжают Рубеж';
    if (save.tips && b.canDawn() && !b.dawns && !b.threats.length && ((level >= 3 && level <= 5) || practice))
      hint = touch ? 'Для залпа нажмите на стрелу' : 'Залп вперёд · E или кнопка со стрелой';
    if (save.tips && b.beacon && !b.threats.length && (level < 31 || practice))
      hint = (b.beacon.x < 0 ? '← ' : '') + 'Коснитесь сигнального огня' + (b.beacon.x > 0 ? ' →' : '');
    if (b.thunder > 0 && b.arcs && !b.threats.length && save.tips)
      hint = b.bank === 1 ? '← К левому краю за молнией' : 'К правому краю за молнией →';
    if (practice && b.time < 4 && !b.interrupts)
      hint = practice.duel ? 'Дождитесь прицела на боссе' : 'Пробный бой · без наград';
    if (b.crystal && save.tips && (practice || !b.gems) && !b.threats.length)
      hint = b.crystal.x < 0 ? '← Кристалл слева' : 'Кристалл справа →';
    const interrupt = b.canDawn() && b.interruptWindow();
    const aligned = interrupt && Math.abs(b.x - b.boss.x) <= b.dawnWidth;
    dawn.classList.toggle('interrupt', !!aligned);
    if (interrupt && save.tips)
      hint = aligned
        ? 'Сорвите атаку · Залп!'
        : b.boss.x < b.x
          ? '← Наведите залп на босса'
          : 'Наведите залп на босса →';
    else if (save.tips && b.dance > 0 && b.slashes && !b.threats.length)
      hint = b.edge === 1 ? '← Рассеките строй слева' : 'Рассеките строй справа →';
    const twin = b.echoReady() && b.canDawn();
    dawn.classList.toggle('twin', twin);
    if (save.tips && !interrupt && !b.threats.length) {
      if (b.hunt > 0)
        hint =
          b.huntSide === 1
            ? '← К левому краю'
            : b.huntSide === -1
              ? 'К правому краю →'
              : 'Доберитесь до края';
      if (b.echoLife > 0 && b.canDawn())
        hint = twin
          ? touch
            ? 'Двойной залп · нажмите на стрелу'
            : 'Двойной залп · E или стрела'
          : b.echoX > 0
            ? '← Отойдите от метки'
            : 'Отойдите от метки →';
      else if (practice?.twin && !b.twins)
        hint = touch ? 'Поставьте метку кнопкой щита' : 'Поставьте метку · Q или щит';
      else if (!practice && level >= 30 && level < 34 && b.canWall() && b.canDawn() && !b.twins)
        hint = 'Двойной залп · сначала щит';
    }
    if (save.tips && !interrupt) {
      const danger = b.threats.some((a) => a.life < 0.83 && Math.abs(a.x - b.x) <= a.radius);
      if (danger && (b.gate?.paired || b.spellLife > 0 || b.star || b.pearl || b.lantern || b.perch))
        hint = 'Выйдите из красной зоны!';
      else if (
        b.gate?.paired &&
        !b.threats.some((a) => a.life < 0.75 && Math.abs(a.x) <= a.radius + b.unionWidth)
      )
        hint = b.atUnion()
          ? 'Держите центр · обе награды'
          : b.x < 0
            ? 'Обе награды в центре →'
            : '← Обе награды в центре';
      else if (!b.threats.length && b.spellLife > 0 && b.hero === 49)
        hint =
          Math.abs(b.x - b.anvilX) < 0.23
            ? 'Стойте у наковальни · ' + b.spellHits + ' / 3'
            : 'Вернитесь к наковальне';
      else if (!b.threats.length && b.spellLife > 0 && b.hero === 50)
        hint = b.sailSide
          ? b.sailSide === 1
            ? '← Пересеките середину'
            : 'Пересеките середину →'
          : 'Разгонитесь у края';
    }
    if (
      (save.tips || practice?.perch) &&
      !interrupt &&
      !b.threats.some((q) => q.life < 0.84) &&
      !b.gate?.paired
    ) {
      if (b.gate?.perch && !b.perch) hint = 'После ворот удержите центр';
      if (b.perch && !b.threats.some((q) => q.life < 1.1 && Math.abs(q.x) <= q.radius + b.perchWidth)) {
        hint =
          (b.perch.held
            ? 'Дозор · ' + Math.floor((b.perch.held / b.perchHold) * 100) + '%'
            : b.x < 0
              ? 'Дозор · к центру →'
              : '← Дозор · к центру') +
          ' · ' +
          b.perch.life.toFixed(1).replace('.', ',') +
          ' с';
      } else if (b.lantern) {
        hint =
          (b.engraving === 28 && b.lantern.pulse === 2 ? 'Любой огонь · обе награды' : '← Щит · Стрелы →') +
          ' · ' +
          b.lantern.life.toFixed(1).replace('.', ',') +
          ' с';
      } else if (b.pearl) {
        const label = b.pearl.second ? 'Вторая жемчужина' : 'Первая жемчужина';
        hint =
          (b.x < b.pearl.x ? label + ' →' : '← ' + label) +
          ' · ' +
          b.pearl.life.toFixed(1).replace('.', ',') +
          ' с';
      } else if (b.star)
        hint =
          Math.abs(b.star.x - b.x) <= 0.19
            ? 'Ведите звезду · ' + Math.floor((b.star.held / b.starGoal) * 100) + '%'
            : b.x < b.star.x
              ? 'Догоните звезду →'
              : '← Догоните звезду';
      else if (b.spellLife > 0) {
        if (b.hero === 116) hint = 'Смените фланг · виражей ' + b.sigilBonus;
        if (b.hero === 117)
          hint =
            Math.abs(b.x - b.sigilX) >= 0.86 ? 'Якоря разведены · броня +3' : 'Разведите якоря на полмоста';
        if (b.hero === 118) hint = 'Соберите шесть целей · гроз ' + b.sigilBonus;
        if (b.hero === 119) hint = 'Держитесь у звезды · стрел +' + 4 * b.sigilBonus;
        if (b.hero === 112) hint = 'Смещайтесь · широких взмахов ' + b.sigilBonus;
        if (b.hero === 113) hint = 'Меняйте полосы · заросли ' + b.sigilBonus + '/3';
        if (b.hero === 114)
          hint = (b.spellHits % 2 ? 'На край' : 'В центр') + ' · стрел +' + 6 * b.sigilBonus;
        if (b.hero === 115)
          hint = Math.abs(b.x - b.sigilX) >= 0.84 ? 'Длинный след · урон ×2' : 'Растяните след на полмоста';
        if (b.hero === 108) hint = 'Меняйте фланг · усилено ударов ' + b.sigilBonus;
        if (b.hero === 109) hint = 'Котёл · лечение ' + b.sigilBonus + '%';
        if (b.hero === 110) hint = 'Сведите отражения · получено брони ' + b.sigilBonus;
        if (b.hero === 111) hint = 'Ветви ' + b.sigilBonus + '/6 · отойдите для удара';
        if (b.hero === 104) hint = 'Идите к большему отряду врагов · +8% заряда';
        if (b.hero === 105)
          hint =
            Math.abs(b.x - b.sigilX) >= 0.5 ? 'Источник · двойной урон и лечение' : 'Отойдите от источника';
        if (b.hero === 106)
          hint = b.spellHits < 3 ? 'Запишите путь · ' + b.spellHits + '/3' : 'Вернитесь к звезде · урон ×3';
        if (b.hero === 107) hint = 'Держите врагов с обеих сторон · удар ×' + (3 + b.sigilBonus);
        if (b.hero === 100) hint = 'Смените борт · двойных ударов ' + b.sigilBonus;
        if (b.hero === 101) hint = 'Встаньте у наковальни · удар ' + (b.spellHits + 1) + '/3';
        if (b.hero === 102) hint = 'Фазы луны · волна ' + (b.spellHits + 1) + '/6';
        if (b.hero === 103) hint = 'Встаньте напротив врага · рык ×' + (2 + b.sigilBonus);
        if (b.hero === 96) hint = 'Смените полосу для лечения · волн ' + b.sigilBonus;
        if (b.hero === 97) hint = 'Сведите клинки в центре или поразите оба края';
        if (b.hero === 98) hint = 'Удары по одной цели · ' + b.sigilBonus + ' / 3';
        if (b.hero === 99) hint = 'Метки · ' + b.shards.length + ' / 3 · выберите полосу';
        if (b.hero === 92)
          hint = 'Пересеките центр · взмах через ' + b.spellTick.toFixed(1).replace('.', ',') + ' с';
        if (b.hero === 93) hint = 'Завод стража · ' + b.springCharge + ' · отойдите для выстрела';
        if (b.hero === 94) hint = 'Встаньте перед врагами · лечение ×' + b.sigilBonus;
        if (b.hero === 95)
          hint =
            (Math.abs(b.x - b.sigilX) <= 0.24 ? 'В круге' : b.x < b.sigilX ? 'К солнцу →' : '← К солнцу') +
            ' · попаданий ' +
            b.sigilBonus;
        if (b.hero === 88)
          hint = Math.abs(b.x - b.sigilX) <= 0.32 ? 'В улье · маги +' + b.sigilBonus : 'Вне улья · урон ×2';
        if (b.hero === 89) hint = 'Ледяное копьё · ' + b.spellHits + ' / 3';
        if (b.hero === 90) hint = 'Выберите полосу · кристаллы ' + b.spellHits + ' / 4';
        if (b.hero === 91) hint = 'Смените сторону · усилений ' + b.sigilBonus;
        if (b.hero === 84) hint = 'Двигайтесь · шквалы ' + b.spellHits + ' / 6';
        if (b.hero === 85) hint = 'Расширьте взмах · ' + Math.ceil(b.spellTick * 10) / 10 + ' с';
        if (b.hero === 86) hint = 'Держитесь рядом с орками · лечение ×' + b.sigilBonus;
        if (b.hero === 87)
          hint = 'Запас времени · ' + Math.ceil(b.spellLife) + ' с · ' + Math.ceil(b.hourHP) + ' здоровья';
        if (b.hero === 80) hint = 'Роща · корни стягивают врагов';
        if (b.hero === 81)
          hint =
            (b.spellDir < 0 ? '← На левый край' : 'На правый край →') +
            ' · ' +
            b.spellTick.toFixed(1).replace('.', ',') +
            ' с';
        if (b.hero === 82)
          hint =
            Math.abs(b.x - b.sigilX) >= 0.84
              ? 'Третий удар!'
              : b.sigilX > 0
                ? '← Отойдите от тени'
                : 'Отойдите от тени →';
        if (b.hero === 83) hint = 'Перья · ' + b.plumes() + ' / 3';
        if (b.hero === 76)
          hint =
            (b.spellDir < 0 ? '← Ветер влево' : 'Ветер вправо →') +
            ' · ' +
            b.spellTick.toFixed(1).replace('.', ',') +
            ' с';
        if (b.hero === 77) hint = 'Раскалённая сталь · ' + Math.min(3, b.volley - b.spellOrigin) + ' / 3';
        if (b.hero === 78) hint = 'Ледяные шипы · ' + b.spikes.length + ' / 3';
        if (b.hero === 79)
          hint =
            b.stormCharge >= 1 - 1e-8
              ? 'Двигайтесь · молния ×3'
              : 'Стойте · заряд ' + Math.floor(b.stormCharge * 100) + '%';
        if (b.hero === 72 && b.spellHits < 6)
          hint =
            (b.sigilX < 0 ? '← К левому крылу' : 'К правому крылу →') +
            ' · ' +
            b.spellTick.toFixed(1).replace('.', ',') +
            ' с';
        if (b.hero === 73)
          hint = b.spellHits
            ? 'Время отмотано'
            : 'Откат · ' + b.spellTick.toFixed(1).replace('.', ',') + ' с';
        if (b.hero === 74)
          hint =
            (Math.abs(b.x - b.sigilX) <= 0.27 ? 'Лотос · лечение' : 'Лотос · урон ×2') +
            ' · ' +
            b.spellTick.toFixed(1).replace('.', ',') +
            ' с';
        if (b.hero === 75) hint = Math.abs(b.x) < 0.24 ? 'Сведите лучи на цели · ×3' : 'Луч и отражение';
        if (b.hero === 68)
          hint = Math.abs(b.x - b.sigilX) >= 0.48 ? 'Цепь натянута · ×2' : 'Отойдите от якоря';
        if (b.hero === 69) hint = b.bellEcho ? 'Набат · ×3' : 'Щит набата · ' + Math.ceil(b.spellLife) + ' с';
        if (b.hero === 70)
          hint =
            b.coral.length === 3
              ? 'Рифы замедляют орков'
              : 'Следующий риф · ' +
                (2 - (b.spellHits % 5) * 0.4 - 0.4 + b.spellTick).toFixed(1).replace('.', ',') +
                ' с';
        if (b.hero === 71)
          hint =
            (Math.abs(b.x) <= 0.2 ? 'Затмение · ×3' : 'Встаньте между лунами') +
            ' · ' +
            Math.max(0, b.spellTick).toFixed(1).replace('.', ',') +
            ' с';
        if (b.hero === 64) hint = b.sigilX < 0 ? 'Ведите сокола вправо →' : '← Ведите сокола влево';
        if (b.hero === 65)
          hint = Math.abs(Math.abs(b.x) - 0.55) <= 0.21 ? 'Кузня · щит и заморозка' : 'К ледяному столпу';
        if (b.hero === 66)
          hint =
            b.danceSide === -1
              ? 'Вихрь · направо →'
              : b.danceSide === 1
                ? '← Вихрь · налево'
                : 'К краю моста';
        if (b.hero === 67)
          hint =
            b.spellHits >= 5
              ? 'Парад планет завершён'
              : Math.abs(b.x - b.sigilX) <= 0.23
                ? 'Под звездой · урон ×3'
                : b.x < b.sigilX
                  ? 'К звезде →'
                  : '← К звезде';
        if (b.hero === 60)
          hint = Math.abs(b.x) < 0.17 ? 'Журавли · двойной удар' : 'Сведите журавлей в центре';
        if (b.hero === 61) hint = 'Стоя на месте · ×' + (1 + 2 * b.focusTime).toFixed(1).replace('.', ',');
        if (b.hero === 62)
          hint =
            b.spellHits % 2
              ? 'Выберите точку встречи'
              : Math.abs(b.x - b.sigilX) <= 0.22
                ? 'Встречайте рой в круге'
                : b.x < b.sigilX
                  ? 'Вернитесь к рою →'
                  : '← Вернитесь к рою';
        if (b.hero === 63)
          hint = b.rings ? 'Кольца · ' + b.rings + ' / 5 · Стойте для удара' : 'Двигайтесь для заряда';
        if (b.hero === 56) hint = 'Девятый вал · ' + b.spellHits + ' / 3';
        if (b.hero === 57) hint = 'Ведите огненный след по мосту';
        if (b.hero === 58)
          hint = Math.abs(Math.abs(b.x) - 0.56) <= 0.21 ? 'Цветок лечит · второй бьёт' : 'Встаньте у цветка';
        if (b.hero === 59)
          hint =
            b.boltSide > 0
              ? '← Отойдите к левому краю'
              : b.boltSide < 0
                ? 'Смените край →'
                : 'Отойдите от обелиска';
        if (b.hero === 53) hint = 'Следуйте за змеёй · ' + b.sigilBonus + ' усилений';
        if (b.hero === 54) hint = 'Задержка ударов · ' + Math.ceil(b.spellLife) + ' с';
        if (b.hero === 55) hint = b.sigilWidth > 0.28 ? 'Двойной радиус' : 'Отойдите от воронки';
      }
    }
    const parry = b.parryWindow();
    wall.classList.toggle('parry', parry);
    if (parry && save.tips) hint = touch ? 'Парируйте · нажмите на щит' : 'Парируйте · Q или щит';
    else if (practice?.parry && !b.parries && save.tips) hint = 'Дождитесь золотого щита';
    const cue = panel.maneuver;
    const on = b.lastGate !== -1 && !b.boss && (b.gate || b.rally > 0);
    if (cue.hidden !== !on) cue.hidden = !on;
    if (on) {
      const power = b.rally > 0;
      cue.classList.toggle('boost', power);
      const arrow = power
        ? 'Урон +25% · ' + Math.ceil(b.rally) + ' с'
        : (b.lastGate === 1 ? '← ' : '') +
          '◆'.repeat(b.switches) +
          '◇'.repeat(3 - b.switches) +
          (b.lastGate === 0 ? ' →' : '');
      write('maneuver', arrow + (b.seals && !power ? '  ·  ' + (b.precision % 2 ? '◆◇' : '◇◇') : ''));
      if (level <= 9 && save.tips && b.gateIndex < 4 && !hint)
        hint = 'Меняйте сторону ворот три раза подряд для усиления';
    }
    if (b.seals && level <= 15 && save.tips && b.gate && b.gateIndex < 2)
      hint = 'Попадите в золотой ромб дважды для щита и стрел';
    const tide = el.tide,
      drum = b.canDrum(),
      available = drum || b.canTide();
    if (available) tide.classList.toggle('drum', drum);
    if (tide.hidden === available) tide.hidden = !available;
    // A telegraph takes priority over all optional mechanic prompts.
    const safeToGuide = !parry && !interrupt && !b.threats.some((q) => q.life < 1.1);
    const guide = (save.tips || practice?.tidal) && safeToGuide;
    if (drum) {
      const on = b.inTime(),
        time = b.drumLife;
      tide.classList.toggle('crest', on);
      write('tideName', on ? 'Бейте!' : 'Барабан');
      write('tideTime', (Math.ceil(time * 10 - 1e-8) / 10).toFixed(1).replace('.', ',') + ' с');
      tide.style.setProperty('--remaining', Math.round(time * 50) + '%');
      const action = on ? 'Удар в такт · маги и щит' : 'Удар в барабан · 12 стрел';
      if (tide.title !== action) tide.title = action;
      if ((save.tips || practice?.drum) && safeToGuide)
        hint = on
          ? touch
            ? 'Нажмите на барабан!'
            : 'R · Ударьте в такт!'
          : time > 1
            ? 'Дождитесь совпадения колец'
            : touch
              ? 'Барабан · +12 стрел'
              : 'R · Заберите 12 стрел';
    } else if (available) {
      const full = b.fullTide();
      tide.classList.toggle('crest', full);
      const text = full ? 'Прилив' : 'Отброс';
      write('tideName', text);
      write('tideTime', (Math.ceil(b.tideLife * 10 - 1e-8) / 10).toFixed(1).replace('.', ',') + ' с');
      tide.style.setProperty('--remaining', Math.round(b.tideLife * 50) + '%');
      const action = full ? 'Урон и замедление' : 'Отбросить орков';
      if (tide.title !== action) tide.title = action;
      if (guide && (practice?.tidal || !b.surges))
        hint = touch
          ? full
            ? 'Ударьте волной!'
            : 'Отбросьте врагов или ждите прилив'
          : full
            ? 'R · Ударьте волной!'
            : 'R · Отброс или ждите прилив';
    } else if (guide && b.gate?.tidal && (practice?.tidal || (level === 9 && !b.surges)))
      hint = touch ? 'После ворот нажмите на волну' : 'После ворот нажмите волну или R';
    if ((save.tips || practice?.thread) && safeToGuide) {
      if (b.thread) {
        const t = b.thread,
          dir = t.stretched ? t.x - b.x : t.x > 0 ? -1 : 1;
        const label = t.stretched ? 'К метке' : 'Натяните нить';
        hint =
          (dir < 0 ? '← ' + label : label + ' →') +
          ' · ' +
          (Math.ceil(t.life * 10) / 10).toFixed(1).replace('.', ',') +
          ' с';
      } else if (b.gate?.thread && (practice?.thread || !b.loops)) hint = 'После ворот отойдите и вернитесь';
    }
    if ((save.tips || practice?.pact) && safeToGuide) {
      if (b.pact) {
        const t = b.pact;
        hint = t.side
          ? (t.side < 0 ? 'Натиск' : 'Защита') + ' · ' + Math.floor((100 * t.held) / b.sealHold) + '%'
          : '← Орлы и стрелы    Щит и лечение →';
      } else if (b.gate?.pact && (practice?.pact || !(b.assaults + b.refuges))) hint = '← Натиск    Защита →';
    }
    if (!available && b.gate?.drum && (practice?.drum || (save.tips && !b.beats)) && safeToGuide)
      hint = touch ? 'После ворот нажмите на барабан' : 'После ворот · барабан или R';
    if (practice?.trace && b.threats.length)
      hint = b.threats.some((q) => Math.abs(q.x - b.x) < q.radius)
        ? 'Уйдите из красной зоны'
        : 'Дождитесь золотого знака';
    if (b.traceLife > 0 && (practice?.trace || save.tips) && safeToGuide)
      hint = b.x < b.traceX ? 'На золотой знак →' : '← На золотой знак';
    if (practice?.bells && !b.chimeLife && !b.chimeFlash)
      hint = b.canWall()
        ? touch
          ? 'Поднимите Рубеж кнопкой щита'
          : 'Поднимите Рубеж · Q или щит'
        : 'Рубеж скоро зарядится';
    if (b.chimeLife > 0 && (practice?.bells || save.tips) && safeToGuide)
      hint =
        (b.chimeMask === 1
          ? 'Второй колокол →'
          : b.chimeMask === 2
            ? '← Второй колокол'
            : '← К любому колоколу →') +
        ' · ' +
        b.chimeLife.toFixed(1).replace('.', ',') +
        ' с';
    if (practice?.sundial && !b.sunLife)
      hint = b.canDawn()
        ? touch
          ? 'Нажмите на стрелу залпа'
          : 'Залп рассвета · E или кнопка луча'
        : 'Залп скоро зарядится';
    if (b.sunLife > 0 && (practice?.sundial || save.tips) && safeToGuide)
      hint =
        (b.sunFocus > 0 ? 'Луч · ' + Math.ceil((b.sunFocus / b.sunHold) * 100) + '%' : 'Вернитесь в круг') +
        ' · ' +
        (b.dialX > 0 ? '← К снежинке' : 'К снежинке →') +
        ' · ' +
        b.sunLife.toFixed(1).replace('.', ',') +
        ' с';
    if (practice?.glass && !b.facetLife)
      hint =
        b.skill <= 0
          ? touch
            ? 'Грани света · нажмите на умение героя'
            : 'Грани света · умение героя или пробел'
          : 'До умения · ' + Math.ceil(b.skill) + ' с';
    if (b.facetLife > 0 && (practice?.glass || save.tips) && safeToGuide)
      hint =
        'Грани · ' +
        b.facetCount() +
        '/3 · ' +
        (!(b.facetMask & 1) ? '← броня' : !(b.facetMask & 2) ? 'в центр · заряд' : 'стрелы →') +
        ' · ' +
        b.facetLife.toFixed(1).replace('.', ',') +
        ' с';
    if ((practice?.wind || save.tips) && safeToGuide) {
      if (b.gustLife > 0)
        hint =
          (b.gustDir > 0 ? 'За ветром →' : '← За ветром') +
          ' · ' +
          Math.floor((b.gustHeld / b.gustNeed) * 100) +
          '% · ' +
          b.gustLife.toFixed(1).replace('.', ',') +
          ' с';
      else if (practice?.wind)
        hint =
          b.tailwind > 0
            ? 'Попутный ветер · темп +50% · ' + Math.ceil(b.tailwind) + ' с'
            : 'До потока · ' + Math.ceil(b.nextGust - b.time) + ' с';
    }
    if ((practice?.plume || save.tips) && safeToGuide) {
      if (b.carry > 0) hint = 'Центр · щит / Край · огонь · ' + b.carry.toFixed(1).replace('.', ',') + ' с';
      else if (b.plumeLife > 0)
        hint =
          (b.plumeX > 0 ? 'Перо справа →' : '← Перо слева') +
          ' · ' +
          b.plumeLife.toFixed(1).replace('.', ',') +
          ' с';
      else if (practice?.plume)
        hint =
          'Щит · ' +
          b.wards +
          '  Огонь · ' +
          b.flares +
          '  До пера · ' +
          Math.ceil(b.nextPlume - b.time) +
          ' с';
    }
    if ((practice?.seed || save.tips) && safeToGuide) {
      if (b.seedLife > 0)
        hint =
          (b.planted
            ? 'Отойдите от ростка'
            : 'Замрите · росток ' + Math.floor((b.seedCharge / b.seedHold) * 100) + '%') +
          ' · ' +
          b.seedLife.toFixed(1).replace('.', ',') +
          ' с';
      else if (practice?.seed)
        hint = 'Корни · ' + b.awakenings + '  До ростка · ' + Math.ceil(b.nextSeed - b.time) + ' с';
    }
    if ((practice?.crane || save.tips) && safeToGuide) {
      if (b.craneLife > 0)
        hint =
          'Журавль ' +
          b.craneStep +
          '/3 · ' +
          (b.craneX === 0 ? 'в центр' : b.craneX < 0 ? 'влево' : 'вправо') +
          ' · ' +
          b.craneLife.toFixed(1).replace('.', ',') +
          ' с';
      else if (practice?.crane)
        hint =
          'Метки · ' +
          b.marks +
          '  Тройки · ' +
          b.flocks +
          '  До старта · ' +
          Math.ceil(b.nextCrane - b.time) +
          ' с';
    }
    const air = b.canBombard();
    if (el.air.hidden === air) el.air.hidden = !air;
    if (air) {
      const seconds = (Math.ceil(b.airLife * 10 - 1e-8) / 10).toFixed(1).replace('.', ',');
      write('airTime', seconds + ' с');
      const progress = Math.ceil(b.airLife * 25) + '%';
      if (el.air.style.getPropertyValue('--flight') !== progress)
        el.air.style.setProperty('--flight', progress);
    }
    if ((practice?.air || save.tips) && safeToGuide) {
      if (air) hint = touch ? 'Жмите «Огонь» или ждите броню' : 'F · Огонь или ждите броню';
      else if (practice?.air)
        hint =
          'Залпов · ' +
          b.airShots +
          '  Грузов · ' +
          b.cargo +
          '  До старта · ' +
          Math.ceil(b.nextFlight - b.time) +
          ' с';
    }
    const streak = panel.streak;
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
    checkpoint();
    airNext = tideNext = dawnNext = wallNext = castNext = false;
    paused = true;
    steering = null;
    hudPress = null;
    pressed.clear();
    modal(
      'pause',
      'Пауза',
      lesson
        ? '<h3>Обучение · ' + Lesson.names[lesson.step - 1] + '</h3>' +
          '<p>Ваш прогресс в кампании сохранится.</p><div class="column">' +
          btn('resume', 'Продолжить', 'action primary') +
          btn('retry', 'Начать обучение заново') +
          btn('settings', 'Звук и графика') +
          btn('home', 'В главное меню') + '</div>'
        : practice
        ? '<h3>Тренировка</h3><p>' +
            trainingTitle() +
            '</p><p>Бой не затрагивает сохранение и рейтинг.</p><div class="column">' +
            btn('resume', 'Продолжить', 'action primary') +
            btn('retry', 'Повторить') +
            btn('settings', 'Звук и графика') +
            btn('returnKit', 'К выбору') +
            btn('home', 'В главное меню') +
            '</div>'
        : '<h3>' +
            match.level.region[0] +
            '</h3><p>Уровень ' +
            level +
            ' · ' +
            World.modes[match.level.mode] +
            '</p><p>' +
            weapons[match.weapon][0] +
            ' · ' +
            heroes[match.hero][3] +
            '<br>' +
            World.runes[match.rune][0] +
            ' · ' +
            World.engravings[match.engraving][0] +
            (match.heart
              ? '<br>Сердце «' + World.hearts[match.heart][0] + '» · кристаллов ' + match.gems
              : '') +
            '</p><div class="column">' +
            btn('resume', 'Продолжить', 'action primary') +
            btn('retry', 'Начать заново') +
            btn('guide', 'Как играть') +
            btn('settings', 'Звук и графика') +
            btn('home', run?.steps ? 'Сохранить и выйти' : 'В главное меню') +
            (cloud.player ? '<p class="hint" id="syncStatus">' + escapeHtml(cloud.status()) + '</p>' : '') +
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
    paintElapsed = 0;
    syncMusic();
  }
  function results() {
    const b = match,
      a = settlement;
    settlement = null;
    if (!a) return;
    syncMusic();
    panel.interlude.hidden = true;
    if (lesson) {
      modal(
        'lessonDone',
        'Обучение пройдено',
        '<div class="trainingSummary">' + combatFace(b.hero) + combatSprite(heroes[b.hero][6]) +
          '</div><h3>Все шесть упражнений выполнены</h3>' +
          '<p>Залп рассвета откроется на уровне 3. С уровня 10 им можно срывать атаки боссов. ' +
          'На уровне 18 появится Рубеж. Его заряжают три прохода через ворота.</p>' +
          '<p class="hint">Кампания и сохранённый бой не изменились.</p><div class="column">' +
          btn('campaign', (resumeRun?.n === practice.previous ? 'Продолжить' : 'В бой') +
            ' · Уровень ' + practice.previous, 'action primary') +
          btn('retry', 'Повторить обучение') + btn('home', 'В главное меню') + '</div>',
        true, false,
      );
      return;
    }
    if (practice?.slot === 'boss') {
      modal('training', b.status === 'won' ? 'Победа в тренировке' : 'Поражение в тренировке',
        '<h3>' + b.level.boss + '</h3><p>' + b.level.foe.skill + ' · ' + b.time.toFixed(1).replace('.', ',') +
        ' с<br>Сорвано атак — ' + b.interrupts + ' · Уклонений — ' + b.dodges + '</p>' +
        '<p class="hint">Кампания и рейтинг не изменились.</p><div class="column">' +
        btn('retry','Ещё раз','action primary') + btn('returnKit','К боссам') + btn('home','В главное меню') +
        '</div>', true, false);
      return;
    }
    if (practice) {
      modal(
        'training',
        'Тренировка завершена',
        '<div class="trainingSummary">' +
          combatFace(b.hero) +
          (b.startWeapon < 12 ? combatSprite(b.startWeapon) : weaponIcon(b.startWeapon)) +
          (b.rune ? jewel(b.rune - 1) : '') +
          (b.engraving ? seal(b.engraving) : '') +
          (b.heart ? heartIcon(b.heart) : '') +
          '</div><h3>' +
          trainingTitle() +
          '</h3><p>Побеждено врагов — ' +
          b.kills +
          '<br>Лучшая серия — ' +
          b.longest +
          '<br>Точных уклонений — ' +
          b.dodges +
          (practice.air ? '<br>Дирижабль · залпов ' + b.airShots + ' · грузов ' + b.cargo : '') +
          (practice.crane ? '<br>Метки журавля · ' + b.marks + ' · Тройки · ' + b.flocks : '') +
          (practice.seed ? '<br>Пробуждений корней · ' + b.awakenings : '') +
          (practice.plume ? '<br>Перо · щит ' + b.wards + ' · огонь ' + b.flares : '') +
          (practice.wind ? '<br>Попутный ветер · ' + b.gusts : '') +
          (practice.glass ? '<br>Грани · ' + b.collectedFacets + ' · Спектры · ' + b.spectra : '') +
          (practice.sundial ? '<br>Лучи · ' + b.sunBeams + ' · Заморозки · ' + b.sunWaves : '') +
          (practice.bells ? '<br>Двойной звон · ' + b.peals + ' из ' + b.walls : '') +
          (practice.trace ? '<br>Знаков возврата · ' + b.reclaims : '') +
          (practice.drum ? '<br>Ударов в такт · ' + b.perfectBeats + ' из ' + b.beats : '') +
          (practice.pact ? '<br>Натиск · ' + b.assaults + '<br>Защита · ' + b.refuges : '') +
          (practice.thread ? '<br>Натянуто нитей · ' + b.threads + '<br>Замкнуто петель · ' + b.loops : '') +
          (practice.tidal ? '<br>Волн прилива · ' + b.surges + ' из них полных · ' + b.crests : '') +
          (practice.perch ? '<br>Призывов сокола · ' + b.summons : '') +
          (practice.lantern ? '<br>Поймано вспышек · ' + b.lit : '') +
          (practice.pearl ? '<br>Пар жемчужин · ' + b.pearls : '') +
          (practice.star ? '<br>Поймано звёзд · ' + b.catches : '') +
          (practice.union ? '<br>Двойных врат пройдено · ' + b.unions : '') +
          (practice.twin ? '<br>Двойных залпов — ' + b.twins : '') +
          (practice.parry ? '<br>Парирований — ' + b.parries : '') +
          (practice.duel ? '<br>Сорвано атак — ' + b.interrupts : '') +
          (b.heart ? '<br>Кристаллов собрано — ' + b.gems : '') +
          '</p><p class="hint">Ваша кампания и сохранённый бой не изменились.</p><div class="column">' +
          btn('returnKit', 'К выбору', 'action primary') +
          btn('retry', 'Повторить') +
          btn('home', 'В главное меню') +
          '</div>',
        true,
        false,
      );
      return;
    }
    const final = level === World.limit && a.won && !a.away;
    const quietMinutes = a.won
      ? World.victoryQuietMinutes(level, a.first, a.gainedStars, World.starsOf(save))
      : World.retryQuietMinutes(level, save.stars.length);
    const advertising = portal?.ads || (Cloud.enabled && commerce?.ad);
    const earnedBreak = quietMinutes && advertising && !access('ads') && !a.away;
    if (earnedBreak) {
      try {
        storage().setItem(quietKey(), String(Math.max(quietDeadline(), Date.now() + quietMinutes * 60000)));
      } catch {}
    }
    if (advertising && !cloud.player && (a.won || earnedBreak) && !a.away && !access('ads')) {
      const stat = readAds();
      if (quietHere()) stat.wins = 0;
      else if (a.first) stat.wins++;
      else if (stat.wins >= World.adWins(World.starsOf(save))) stat.wins = 0;
      writeAds(stat);
    }
    const earnedStars = World.starsOf(save);
    const newFlag =
      a.won &&
      !a.away &&
      World.bannerGoals.findIndex((goal, i) => i > 0 && i < 3 && goal <= earnedStars && goal > a.starsBefore);
    const newHeart =
      a.won &&
      !a.away &&
      World.hearts.findIndex((h, i) => i > 0 && h[1] <= earnedStars && h[1] > a.starsBefore);
    const rewards = a.first
      ? [
          ...heroes.filter((h) => h[2] === level + 1),
          ...weapons.filter((w) => w[1] === level + 1),
          ...World.runes.filter((r) => r[1] === level + 1),
          ...World.engravings.filter((r) => r[1] === level + 1),
        ]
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
      (a.won && !a.away
        ? '<div class="rating" role="img" aria-label="Звёзды за бой · ' +
          a.stars +
          ' из 3"><span>' +
          '★'.repeat(a.stars) +
          '</span>' +
          '☆'.repeat(3 - a.stars) +
          '</div>'
        : a.won
          ? ''
          : '<p>Уклоняйтесь от атак и усиливайте отряд в кузнице.</p>') +
      '<p>Побеждено врагов — ' +
      b.kills +
      '<br>Прорывов — ' +
      b.escapes +
      (b.precision ? '<br>Точных проходов — ' + b.precision : '') +
      (b.beacons ? '<br>Сигнальных огней · ' + b.beacons : '') +
      (b.dawns ? '<br>Залпов рассвета · ' + b.dawns : '') +
      (b.airShots || b.cargo ? '<br>Дирижабль · залпов ' + b.airShots + ' · грузов ' + b.cargo : '') +
      (b.marks ? '<br>Метки журавля · ' + b.marks + ' · Тройки · ' + b.flocks : '') +
      (b.awakenings ? '<br>Пробуждений корней · ' + b.awakenings : '') +
      (b.wards || b.flares ? '<br>Перо · щит ' + b.wards + ' · огонь ' + b.flares : '') +
      (b.gusts ? '<br>Попутный ветер · ' + b.gusts : '') +
      (b.collectedFacets ? '<br>Грани · ' + b.collectedFacets + ' · Спектры · ' + b.spectra : '') +
      (b.sunBeams || b.sunWaves ? '<br>Лучи · ' + b.sunBeams + ' · Заморозки · ' + b.sunWaves : '') +
      (b.chimes ? '<br>Колокола · пар ' + b.peals + ' из ' + b.chimes : '') +
      (b.reclaims ? '<br>Знаков возврата · ' + b.reclaims : '') +
      (b.beats ? '<br>Ударов в такт · ' + b.perfectBeats + ' из ' + b.beats : '') +
      (b.assaults + b.refuges ? '<br>Печати · натиск ' + b.assaults + ' · защита ' + b.refuges : '') +
      (b.threads ? '<br>Петель сна · ' + b.loops + ' из ' + b.threads : '') +
      (b.surges ? '<br>Волн прилива · ' + b.surges + ' · Полных · ' + b.crests : '') +
      (b.summons ? '<br>Призывов сокола · ' + b.summons : '') +
      (b.lit ? '<br>Поймано вспышек · ' + b.lit : '') +
      (b.pearls ? '<br>Пар жемчужин · ' + b.pearls : '') +
      (b.catches ? '<br>Поймано звёзд · ' + b.catches : '') +
      (b.unions ? '<br>Двойных врат · ' + b.unions : '') +
      (b.twins ? '<br>Двойных залпов · ' + b.twins : '') +
      (b.parries ? '<br>Парирований · ' + b.parries : '') +
      (b.interrupts ? '<br>Сорвано атак · ' + b.interrupts : '') +
      (b.walls ? '<br>Рубеж применён · ' + b.walls : '') +
      (b.dodges ? '<br>Точных уклонений — ' + b.dodges : '') +
      '</p>' +
      (a.away
        ? '<p class="expedition">Экспедиция' +
          (a.stars ? ' · ' + '◆'.repeat(a.stars) : '') +
          '<br>Без наград и общего зачёта</p>'
        : '<div class="inline rewards">' + coin + ' +' + a.gold + '</div>') +
      rewards +
      (newFlag > 0 ? '<p>Знамя за звёзды · <strong>' + styles[newFlag] + '</strong></p>' : '') +
      a.perks
        .filter(([sku]) => sku !== 'ads' || showAdReward())
        .map(
          ([sku, name]) =>
            '<p>Открыто за звёзды · <strong>' +
            name +
            '</strong><br>' +
            (sku === 'hearts'
              ? 'Доступны все четыре сердца.'
              : sku === 'banners'
                ? 'Выберите знамя в лавке.'
                : sku === 'ads'
                  ? 'Рекламных пауз больше не будет.'
                  : 'Теперь можно отправиться в экспедицию на любой уровень.') +
            '</p>',
        )
        .join('');
    const prize =
      a.first && level % 100 === 0
        ? '<p>' +
          sprite(relics[b.level.chapter][2]) +
          ' Получена реликвия <strong>' +
          relics[b.level.chapter][0] +
          '</strong></p>'
        : '';
    const canPause =
      a.first &&
      a.won &&
      !a.away &&
      !earnedBreak &&
      World.adBreak(level) &&
      advertising &&
      !access('ads') &&
      !quietHere();
    const pausePossible =
      canPause &&
      (cloud.player ? cloud.player.adDue : World.dueAd(readAds(), Date.now(), World.starsOf(save)));
    const story = final
      ? '<p>Проклятие снято! Все сто двадцать шесть земель свободны. Вы завершили все 12 600 битв!</p>'
      : '';
    modal(
      'results',
      title,
      story +
        stats +
        (a.won && !a.away
          ? '<div class="battle-score"><strong>' +
            amount(a.score) +
            ' очк. · ' +
            b.time.toFixed(1).replace('.', ',') +
            ' с · Серия ×' +
            b.longest +
            '</strong><br>' +
            (a.gain ? 'Рейтинг +' + a.gain : 'Рекорд уровня · ' + World.bestScore(save, level)) +
            '<br>' + b.level.boss + ' · Побед ' + amount(save.trophies[b.level.foe.id]?.[0] || 1) +
            (a.promoted ? '<br>Новое звание · ' + World.rating(save).name : '') +
            '</div>'
          : '') +
        prize +
        (earnedBreak
          ? '<p class="hint">' +
            (quietMinutes >= 7 * 1440
              ? 'Собрано ' +
                (quietMinutes === 7 * 1440
                  ? World.adWeekStars
                  : quietMinutes === 14 * 1440
                    ? World.adFortnightStars
                    : World.adMonthStars) +
                ' ★'
              : !a.won
                ? 'Попробуйте ещё раз'
                : a.first
                  ? a.gainedStars === 1 && quietMinutes === 20
                    ? 'Победа с одной звездой'
                    : 'Первая победа'
                  : 'Новые звёзды · +' + a.gainedStars + ' ★') +
            ' · без рекламы ' +
            (quietMinutes >= 7 * 1440
              ? quietMinutes / 1440 + ' дней'
              : quietMinutes < 60
                ? quietMinutes + ' минут'
                : quietMinutes === 1440
                  ? '24 часа'
                  : '1 час') +
            '. Более долгая пауза сохраняется.</p>'
          : '') +
        (newHeart > 0
          ? '<p>Сердце «' +
            World.hearts[newHeart][0] +
            '» · доступно в общем рейтинге</p>' +
            btn('hearts', 'Выбрать сердце', 'action trial')
          : '') +
        (b.gems ? '<p class="hint">Собрано кристаллов · ' + b.gems + '</p>' : '') +
        (b.early && !a.away ? '<p class="hint">Только личный зачёт · досрочный доступ</p>' : '') +
        (cloud.player ? '<p class="hint" id="resultSync">' + escapeHtml(cloud.status()) + '</p>' : '') +
        '<div class="column">' +
        (a.won && level < World.limit
          ? btn('advance', 'Дальше · Уровень ' + (level + 1), 'action primary')
          : '') +
        (canPause
          ? '<div id="nextAd"' +
            (pausePossible ? '' : ' hidden') +
            (portal?.ads ? '>Возможна реклама площадки.' : '>Возможна реклама. Можно закрыть сразу.') +
            btn('bestBreak', 'Без рекламы на ' + freeBreak()[1] + ' · бесплатно', 'link') +
            '</div>'
          : '') +
        btn('retry', 'Ещё раз', a.won ? 'action' : 'action primary') +
        btn('forge', 'Кузница') +
        btn('home', 'Главное меню') +
        '</div>',
      true,
      false,
    );
  }
  function close() {
    if (screen === 'lessonDone') return home();
    if (screen === 'training') return returnToKit();
    if (screen === 'ad') return endAd();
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
  // These actions can be declined or fail an affordability check. Play the
  // equipment cue only once the player has accepted the change.
  const confirmedCues = new Set(['buy', 'relic', 'heart', 'engraving', 'rune', 'setBanner', 'soundHints']);
  document.addEventListener('click', (e) => {
    const node = e.target.closest('button');
    if (!node || node.disabled || pending || screen === 'ending') return;
    if (readyTime && screen === 'battle' && instant.has(node)) return;
    if (!initialized) enableAudio();
    else Sound.init();
    const act = node.dataset.act,
      id = Number(node.dataset.id);
    if (!confirmedCues.has(act) && act !== 'begin')
      Sound.ui(
        act === 'inspect' &&
          !available(screen === 'heroes', screen === 'heroes' ? heroes[id][2] : weapons[id][1])
          ? 'locked'
          : act,
        id,
      );
    switch (act) {
      case 'banners':
        banners();
        break;
      case 'inspectBanner':
        banners(id);
        break;
      case 'setBanner':
        if (!styles[id] || !World.bannerOpen(save, rights(), id)) break;
        save.banner = id;
        store({ type: 'banner', value: id });
        Sound.ui(act, id);
        home();
        toast('Выбрано · ' + styles[id], true);
        break;
      case 'shop':
        loadShop();
        break;
      case 'limits':
        showLimits();
        break;
      case 'orders':
        orderBook();
        break;
      case 'orderFilter':
        orderBook(null, orderFilters[id][0], null, currentProduct(), currentDays());
        break;
      case 'olderOrders':
        orderBook(id, node.dataset.filter, null, currentProduct(), currentDays());
        break;
      case 'platformBuy':
        platformOrder(id);
        break;
      case 'platformRestore':
        platformOrder();
        break;
      case 'restoreBuys':
        loadShop(true);
        break;
      case 'order':
        confirmOrder(id);
        break;
      case 'perks':
        perks();
        break;
      case 'previewAd':
        showAd({
          title: 'Ваш поход продолжается',
          copy: 'Здесь может быть короткое предложение партнёра. Можно сразу вернуться в игру.',
          label: 'Демонстрационный пример · без рекламы',
        });
        break;
      case 'bestBreak':
        quietToday(freeBreak()[0]);
        break;
      case 'quietMonth':
        quietToday(720);
        break;
      case 'quietFortnight':
        quietToday(336);
        break;
      case 'quietWeek':
        quietToday(168);
        break;
      case 'quietToday':
        quietToday();
        break;
      case 'skipAd':
        endAd();
        break;
      case 'rankedKit':
        if (!canReplaceRun()) return;
        save = World.rankedKit(save);
        clearRun();
        store({ type: 'rankedKit' });
        home();
        toast('Для общего рейтинга выбраны доступные герой и снаряжение.');
        break;
      case 'seals':
        modBook('engraving');
        break;
      case 'runes':
        modBook('rune');
        break;
      case 'inspectSeal':
      case 'inspectRune': {
        chooseCard(node);
        const details = el.paper.querySelector('.details');
        details.innerHTML = modDetails(act === 'inspectSeal' ? 'engraving' : 'rune', id);
        if (!touch) details.querySelector('.kit-back').focus({ preventScroll: true });
        revealKit();
        break;
      }
      case 'hearts':
        if (screen === 'results') {
          level = save.next;
          home();
        }
        heartBook();
        break;
      case 'inspectHeart':
        heartBook(id);
        break;
      case 'heart':
      case 'engraving':
      case 'rune':
        if (
          act === 'heart'
            ? !World.heartOpen(save, rights(), id)
            : !available(false, (act === 'rune' ? World.runes : World.engravings)[id][1])
        )
          return;
        if (save[act] !== id) {
          if (!canReplaceRun()) return;
          save[act] = id;
          clearRun();
          store({ type: 'equip', slot: act, value: id });
          Sound.ui(act, id);
        } else Sound.ui('close');
        select('weapons');
        break;
      case 'account':
        account();
        break;
      case 'security':
        security();
        break;
      case 'delete':
        security(true);
        break;
      case 'login':
      case 'register':
      case 'recover':
        authForm(act);
        break;
      case 'board':
        board();
        break;
      case 'copy': {
        const code = $('#recoveryCode');
        work(async () => {
          try {
            await navigator.clipboard.writeText(code.textContent);
            toast('Код скопирован');
          } catch {
            window.getSelection().selectAllChildren(code);
            toast('Скопируйте выделенный код');
          }
        });
        break;
      }
      case 'sync':
        work(async () => {
          await cloud.reload();
          if (!cloud.issue) toast('Сохранение обновлено', true);
        });
        break;
      case 'remote':
        modal(
          'resolve',
          'Версия сервера',
          '<p>Загрузить прогресс с сервера? Все неотправленные изменения этого устройства будут потеряны.</p><div class="column">' +
            btn('backup', 'Скачать копию') +
            btn('account', 'Отмена', 'action primary') +
            btn('useRemote', 'Загрузить версию сервера') +
            '</div>',
          true,
        );
        break;
      case 'useRemote':
      case 'retryMerge':
        work(async () => {
          await cloud.reconcile(act === 'retryMerge');
          if (!cloud.issue) {
            home();
            toast('Прогресс обновлён');
          } else account();
        });
        break;
      case 'logout':
        work(async () => {
          if (cloud.count && !cloud.issue) await cloud.flush();
          if (
            cloud.count &&
            !window.confirm(
              'На этом устройстве остались неотправленные действия. Они будут отправлены при следующем входе в этот профиль. Выйти?',
            )
          )
            return;
          await Cloud.request('logout', {});
          await cloud.connect(null);
          Cloud.request('shop')
            .then((data) => (commerce = data))
            .catch(() => {});
          home();
          toast('Открыта гостевая игра');
        });
        break;
      case 'bestiary':
        bossBook();
        break;
      case 'allBosses':
        bossBook(World.bossId(1));
        break;
      case 'chooseBoss':
        hunt.id = id;
        showBoss();
        el.paper.querySelector('[data-act=chooseBoss][aria-pressed=true]')?.focus({preventScroll:true});
        $('#huntDetail').scrollIntoView({block:'nearest'});
        break;
      case 'huntPage':
        showBoss(hunt.page + id);
        $('#huntList').scrollIntoView({block:'nearest'});
        break;
      case 'sparBoss':
        start(id, true, { slot: 'boss', previous: level, id: hunt.id,
          kit: { ...World.fresh(), ...World.expedition(id), next:id } });
        break;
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
      case 'begin':
        begin();
        break;
      case 'lesson':
        start(Lesson.level, true, {
          slot: 'lesson', previous: level, kit: { ...World.fresh(), next: Lesson.level },
        });
        break;
      case 'campaign':
        home();
        start();
        break;
      case 'train': {
        const slot = node.dataset.slot;
        const kit = World.training(save, slot, id);
        const presentation =
          slot === 'hero' || slot === 'weapon' ? (previewTier ?? campaignTier()) : undefined;
        start(50, true, { slot, id, kit, previous: level, presentation });
        break;
      }
      case 'returnKit':
        returnToKit();
        break;
      case 'start':
      case 'retry':
        start(level, act === 'retry', practice);
        break;
      case 'advance':
        nextBattle();
        break;
      case 'close':
        close();
        break;
      case 'home':
        level = resumeRun?.n || save.next;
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
      case 'air':
        if (screen === 'battle' && match.canBombard()) airNext = true;
        break;
      case 'tide':
        if (screen === 'battle' && (match.canTide() || match.canDrum())) tideNext = true;
        break;
      case 'dawn':
        if (screen === 'battle' && match.canDawn()) dawnNext = true;
        break;
      case 'wall':
        if (screen === 'battle' && match.canWall()) wallNext = true;
        break;
      case 'cast':
        if (screen === 'battle') castNext = true;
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
      case 'soundHints':
        setSoundHints(!(soundHints ?? save.tips));
        node.setAttribute('aria-checked', String(soundHints));
        Sound.ui('soundHints', Number(soundHints));
        break;
      case 'sizeControls':
        largeButtons = !largeButtons;
        node.setAttribute('aria-checked', String(largeButtons));
        storeLayout();
        break;
      case 'toggle': {
        const key = node.dataset.key;
        // A visible switch must not silently change a second one. Detach
        // the defaults the first time either setting is edited.
        if (key === 'tips' && soundHints === undefined) setSoundHints(save.tips);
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
        if (cloud.player) break;
        clearRun();
        save = importData;
        Paint.quality(save.quality);
        level = save.next;

        store();
        home();
        toast('Прогресс восстановлен', true);
        break;
      case 'map':
        currentChapter = stage(level).chapter;
        map();
        break;
      case 'front':
      case 'pickLevel':
        level = act === 'front' ? save.next : id;
        currentChapter = stage(level).chapter;
        map(act === 'pickLevel');
        el.paper.querySelector('.actions').scrollIntoView({ block: 'nearest' });
        break;
      case 'prev':
      case 'nextChapter':
        jumpToChapter(currentChapter + (act === 'prev' ? -1 : 1));
        break;
      case 'weapons':
      case 'heroes':
        previewTier = null;
        select(act);
        break;
      case 'audition': {
        showInsignia();
        if (save.muted || !save.fx || save.volumes.fx === 0) {
          toast('Звуки боя отключены в настройках');
          break;
        }
        Sound.preview(
          screen === 'heroes' ? 'hero' : 'weapon',
          focusId,
          save,
          level,
          previewTier ?? campaignTier(),
        );
        break;
      }
      case 'kitFilter':
        select(screen, undefined, id);
        el.paper.querySelector('.filter-kit [aria-pressed=true]')?.focus({ preventScroll: true });
        break;
      case 'inspect':
        inspectKit(node, id);
        break;
      case 'kitBack': {
        const card = el.paper.querySelector('.collection .chosen');
        kitAnchor = card;
        readingKit = false;
        card.focus({ preventScroll: true });
        card.scrollIntoView({ block: 'center' });
        kitTop = card.parentElement.scrollTop;
        break;
      }
      case 'equip': {
        const slot = screen === 'heroes' ? 'hero' : 'weapon';
        if (!available(slot === 'hero', slot === 'hero' ? heroes[focusId][2] : weapons[focusId][1])) return;
        if (save[slot] !== focusId) {
          if (!canReplaceRun()) return;
          save[slot] = focusId;
          clearRun();
          store({ type: 'equip', slot, value: focusId });
          Sound.ui(slot === 'hero' ? 'equipHero' : 'equipWeapon', focusId);
        } else Sound.ui('close');
        home();
        break;
      }
      case 'treasury':
        treasury();
        break;
      case 'relic': {
        if (id >= Math.floor(save.stars.length / 100)) break;
        if (!canReplaceRun()) return;
        save.relic = id === save.relic ? -1 : id;
        clearRun();
        store({ type: 'equip', slot: 'relic', value: save.relic });
        Sound.ui(act, save.relic);
        const old = chooseCard(node, save.relic === id);
        if (old) old.querySelector('small').textContent = 'Надеть';
        if (save.relic === id) node.querySelector('small').textContent = '✓ Надето';
        break;
      }
      case 'forge':
        if (screen === 'results' && match.status === 'settled')
          back = () => {
            if (match.hp > 0) level = Math.min(level + 1, World.limit);
            home();
          };
        forge();
        break;
      case 'buy': {
        const lv = save.levels[id],
          price = cost(id, lv);
        if (lv >= upgrades[id][3] || price > save.gold) return;
        if (!canReplaceRun()) return;
        save.levels[id]++;
        save.gold -= price;
        clearRun();
        store({ type: 'buy', index: id });
        Sound.ui(act, id);

        refresh();
        forge();
        break;
      }
    }
  });
  el.modal.addEventListener('click', (e) => {
    if (!pending && e.target === el.modal && !['pause', 'results', 'recovery'].includes(screen)) {
      Sound.ui('close');
      close();
    }
  });
  // Keep the first steering contact until release. A second thumb can use
  // an ability without becoming the new movement target.
  const instant = new Set([el.cast, el.wall, el.dawn, el.tide, el.air]);
  const isTouch = (e) => e.pointerType === 'touch' || e.pointerType === 'pen';
  function pointer(e) {
    if (screen !== 'battle' || readyTime) return;
    if (isTouch(e)) {
      if (e.pointerId !== steering) return;
      // Waiting for a skill must not pull the squad sideways. Only a
      // deliberate horizontal drag on a cooling-down control starts steering.
      if (cooldownX !== null) {
        if (Math.abs(e.clientX - cooldownX) < 7) return;
        cooldownX = null;
      }
      touch = true;
      lastTouch = performance.now();
      if (movement) {
        // Increment from the previous point, so dragging back from either
        // clamp responds immediately. Keep absolute targets in the replay.
        if (previousFingerX !== null)
          match.move(match.target + (Paint.aim(e.clientX) - Paint.aim(previousFingerX)) * movement);
        previousFingerX = e.clientX;
        return;
      }
    } else if (steering !== null || performance.now() - lastTouch < 350 ||
      (e.type === 'pointermove' && !e.buttons && lesson?.holdAim)) return;
    match.move(Paint.aim(e.clientX));
  }
  function beginSteering(e, cooldown) {
    if (screen !== 'battle' || readyTime || steering !== null) return;
    if (initialized) Sound.init();
    if (isTouch(e)) {
      steering = e.pointerId;
      previousFingerX = cooldownX = cooldown ? e.clientX : null;
      lastTouch = performance.now();
    }
    if (e.isTrusted && !el.field.hasPointerCapture?.(e.pointerId)) {
      // A WebView may already have cancelled a contact while gaining focus.
      try {
        el.field.setPointerCapture?.(e.pointerId);
      } catch {}
    }
    if (!cooldown) pointer(e);
  }
  el.field.addEventListener('pointerdown', (e) => beginSteering(e, false));
  // Capture before the disabled control can swallow the pointer. The field
  // takes the drag even if the ability becomes available before release.
  el.arena.addEventListener('pointerdown', (e) => {
    if (isTouch(e) && instant.has(e.target.closest('button:disabled'))) beginSteering(e, true);
  }, true);
  // A second finger can tap pause or sound while the first is steering.
  // Implicit touch capture keeps e.target on the original button even
  // outside its bounds. A slide off or cancellation must abandon the tap.
  const overButton = (e, button) => button.contains(document.elementFromPoint(e.clientX, e.clientY));
  el.arena.addEventListener('pointermove', (e) => {
    if (e.target === el.field || e.pointerId === steering) pointer(e);
    if (e.pointerId === hudPress?.id && !overButton(e, hudPress.button)) hudPress = null;
  }, true);
  const release = (e) => {
    if (e.pointerId === steering) steering = null;
    if (e.pointerId !== hudPress?.id) return;
    const { button } = hudPress;
    hudPress = null;
    if (e.type === 'pointerup' && screen === 'battle' && overButton(e, button)) button.click();
  };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    el.arena.addEventListener(name, release, true);

  // A mobile browser can synthesize a click on the pause dialog after the
  // field has become inert, even if it delivered pointerup to the canvas.
  // Stop compatibility mouse events at their source. Keep scrolling and
  // native clicks for single-finger taps on the pause and sound buttons.
  const preventTap = (e) => {
    if (e.cancelable) e.preventDefault();
  };
  el.field.addEventListener('touchstart', preventTap, { passive: false });
  el.field.addEventListener('contextmenu', preventTap);
  const hudButtons = new Set(el.arena.querySelectorAll('[data-act=pause], [data-act=sound]'));
  for (const button of hudButtons) {
    button.addEventListener(
      'touchstart',
      (e) => {
        if (hudPress?.button === button) preventTap(e);
      },
      { passive: false },
    );
  }
  for (const button of instant) {
    button.addEventListener('touchstart', preventTap, { passive: false });
    button.addEventListener('pointerdown', (e) => {
      // Multitouch sequences need not produce a click at all.
      if (isTouch(e) && screen === 'battle' && !button.disabled) button.click();
    });
  }
  // Also cover browsers that dispatch a compatibility click despite a
  // cancelled touch. Keyboard, accessibility and programmatic clicks stay native.
  let arenaPress = null;
  document.addEventListener(
    'pointerdown',
    (e) => {
      arenaPress = isTouch(e) && el.arena.contains(e.target) ? e.target.closest('button') || el.field : null;
      if (steering !== null && screen === 'battle' && hudButtons.has(arenaPress)) {
        hudPress = { id: e.pointerId, button: arenaPress };
        // The release handler owns this tap. As for field drags, never let
        // a follow-up compatibility click toggle sound or enter a dialog.
        arenaPress = el.field;
      }
    },
    true,
  );
  document.addEventListener(
    'click',
    (e) => {
      if (!arenaPress || !e.detail) return;
      const target = e.target.closest('button');
      if (target !== arenaPress || instant.has(target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      arenaPress = null;
    },
    true,
  );
  window.addEventListener('keydown', (e) => {
    if (screen === 'ending' || (e.repeat && (screen === 'results' || screen === 'lessonDone'))) {
      if (e.code === 'Space' || e.code === 'Enter') e.preventDefault();
      return;
    }
    if (pending) return;
    if (e.code === 'Escape') {
      if (screen === 'recovery') return;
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
    if (readyTime && e.code !== 'KeyP') {
      if (e.code === 'Enter' && !e.repeat && (e.target === document.body || e.target === panel.begin)) {
        e.preventDefault();
        begin();
      }
      if (e.code === 'Space' && e.target === document.body) e.preventDefault();
      return;
    }
    if (
      ['ArrowRight', 'ArrowLeft', 'KeyA', 'KeyD', 'Space', 'KeyE', 'KeyQ', 'KeyR', 'KeyF', 'KeyP'].includes(
        e.code,
      )
    ) {
      e.preventDefault();
      touch = false;
      pressed.add(e.code);
      if (e.code === 'KeyF' && !e.repeat && match.canBombard()) airNext = true;
      if (e.code === 'KeyR' && !e.repeat && (match.canTide() || match.canDrum())) tideNext = true;
      if (e.code === 'KeyE' && !e.repeat && match.canDawn()) dawnNext = true;
      if (e.code === 'KeyQ' && !e.repeat && match.canWall()) wallNext = true;
      if (e.code === 'Space' && !e.repeat) castNext = true;
      if (e.code === 'KeyP' && !e.repeat) {
        Sound.ui('pause');
        pause();
      }
    }
  });
  window.addEventListener('keyup', (e) => pressed.delete(e.code));
  window.addEventListener('blur', (e) => {
    pressed.clear();
    if (screen !== 'battle') return;
    // Some mobile browser chrome briefly takes and returns focus during
    // a drag. A real tab switch or an Android lifecycle pause is immediate.
    if (e.isTrusted && steering !== null && !document.hidden) {
      const current = match;
      setTimeout(() => {
        if (screen === 'battle' && match === current && !document.hasFocus()) pause();
      }, 120);
    } else pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'battle') pause();
    if (document.hidden) {
      stopIdleTimer();
      portal?.flush();
    } else {
      redrawPaused();
      scheduleFrame();
    }
    syncMusic();
  });
  // Static dialogs should let the display sleep. All paths back to the field
  // or lobby go through hideModal(). Never queue two simultaneous game clocks.
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let framePending = false;
  let idleTimer;
  function stopIdleTimer() {
    if (idleTimer === undefined) return;
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }
  function scheduleFrame() {
    stopIdleTimer();
    if (framePending || pageAway || document.hidden) return;
    if (screen !== 'battle' && screen !== 'ending' && (screen !== 'home' || reducedMotion.matches)) return;
    framePending = true;
    requestAnimationFrame(loop);
  }
  function paintStill() {
    Paint.paint(match, 0, false, readyTime && !run.steps ? { preparing: true } : lesson);
  }
  function redrawPaused() {
    // Resizing a canvas erases the entire action layer, including the paused army.
    if ((paused || readyTime) && match && !pending && !document.hidden) paintStill();
  }
  window.addEventListener('resize', redrawPaused);
  reducedMotion.addEventListener('change', scheduleFrame);
  function loop(now) {
    framePending = false;
    if (pageAway || document.hidden) return;
    const elapsed = Math.min(0.09, Math.max(0, (now - frameTime) * 0.001));
    frameTime = now;
    if (screen === 'ending') {
      if (!document.hidden) {
        Paint.paint(match, elapsed);
        finishDelay -= elapsed;
        if (!practice && finishDelay <= 1.8 && panel.interlude.hidden) {
          interlude(settlement.won ? 'won' : 'lost', panel.titleLevel.textContent,
            settlement.won ? 'Победа' : 'Поражение',
            settlement.won ? match.level.region[0] + '  ·  ' + '★'.repeat(settlement.stars) :
              'Врагов побеждено  ·  ' + amount(match.kills));
        }
        if (finishDelay <= 0) results();
      }
    } else if (screen === 'battle' && readyTime) {
      countDown(elapsed, now);
    } else if (screen === 'battle' && match) {
      acc += elapsed;
      const dt = 1 / 60;
      // Input and replays are fixed at 60 Hz. Keep sub-step time for the next visible
      // frame instead of redrawing the same army on every 120/144 Hz callback.
      paintElapsed += elapsed;
      if (acc < dt && match.status === 'battle') {
        scheduleFrame();
        return;
      }
      while (acc >= dt && match.status === 'battle') {
        const dir =
          Number(pressed.has('KeyD') || pressed.has('ArrowRight')) -
          Number(pressed.has('KeyA') || pressed.has('ArrowLeft'));
        if (dir) match.move(match.x + dir * dt * 2.35);
        if (lesson) {
          lesson.tick(dt, castNext, wallNext, dawnNext);
          castNext = wallNext = dawnNext = false;
          acc -= dt;
          continue;
        }
        Replay.step(match, run, castNext, wallNext, dawnNext, tideNext, airNext);
        if (practice?.twin && run.steps && run.steps % 420 === 0) {
          match.chargeWall(3);
          match.addLight(100);
        }
        if (practice?.air && !match.airLife && match.nextFlight > match.time + 2)
          match.nextFlight = match.time + 2;
        if (practice?.crane && !match.craneLife && match.nextCrane > match.time + 2)
          match.nextCrane = match.time + 2;
        if (practice?.seed && match.nextSeed > match.time + 5) match.nextSeed = match.time + 5;
        if (practice?.plume && match.nextPlume > match.time + 6) match.nextPlume = match.time + 6;
        if (practice?.wind && match.nextGust > match.time + 8) match.nextGust = match.time + 8;
        if (practice?.glass && match.skill > 7) match.skill = 7;
        if (practice?.sundial && run.steps % 240 === 0) match.addLight(100);
        if (practice?.bells && run.steps % 360 === 0) match.chargeWall(3);
        if (practice?.trace && run.steps === practice.nextStrike && match.boss?.hp > 0) {
          practice.nextStrike += 300;
          match.warn(match.x, 0.42, 1.8, 5, match.boss);
        }
        if (practice?.parry && run.steps === practice.nextStrike) {
          practice.nextStrike += 210;
          match.chargeWall(3);
          match.warn(match.x, 0.46, 1.5, 8, null);
        }
        if (practice?.duel && match.boss.attack < 0.65 && !match.threats.length && !match.canDawn())
          match.addLight(100);
        if (practice && match.heart && run.steps === practice.nextCrystal && run.steps < 1320) {
          practice.nextCrystal += 300;
          match.dropCrystal(Number(match.x >= 0));
        }
        if (practice && practice.slot !== 'boss' && run.steps >= 1500 && match.status === 'battle') match.status = 'trained';
        airNext = tideNext = dawnNext = wallNext = castNext = false;
        if (match.status === 'battle' && run.steps % 600 === 0) checkpoint();
        acc -= dt;
      }
      Sound.cues(match, soundHints);
      Paint.paint(match, paintElapsed, steering !== null && cooldownX === null && save.tips, lesson);
      paintElapsed = 0;
      if (match.status !== 'battle' || now - lastHud >= 32) {
        hud();
        lastHud = now;
      }
      if (match.status !== 'battle') {
        if (practice) settlement = { won: false };
        else {
          const starsBefore = World.starsOf(save);
          const stageBest = save.stars[level - 1] || 0;
          settlement = match.finish(save);
          settlement.starsBefore = starsBefore;
          settlement.gainedStars = (save.stars[level - 1] || 0) - stageBest;
          settlement.perks = World.products.filter(
            ([sku, , , , goal]) =>
              goal > starsBefore &&
              World.starsOf(save) >= goal &&
              !rights().includes(sku) &&
              (!['ads', 'map'].includes(sku) || !rights().includes('journey')),
          );
          clearRun();
          store({ type: 'fight', id: run.id, run });
        }
        screen = 'ending';
        el.arena.dataset.phase = 'ending';
        panel.lesson.hidden = true;
        el.dawn.disabled = el.cast.disabled = el.wall.disabled = true;
        finishDelay = practice ? 0.65 : settlement.won ? 2.7 : 2.5;
        syncMusic();
      }
    } else if (screen === 'home') {
      const delay = Paint.idle(now * 0.001);
      if (delay > 0) idleTimer = setTimeout(scheduleFrame, delay);
      return;
    }
    scheduleFrame();
  }
  Paint.quality(save.quality);
  refresh();
  window.addEventListener('pagehide', () => {
    pageAway = true;
    document.documentElement.inert = true;
    if (screen === 'battle' && !paused) pause();
    else checkpoint();
    stopIdleTimer();
    syncMusic();
    portal?.flush();
  });
  window.addEventListener('pageshow', () => {
    if (!pageAway) return;
    pageAway = false;
    document.documentElement.inert = false;
    syncMusic();
    redrawPaused();
    scheduleFrame();
  });
  paintCloud();
  initCloud();
  portal?.ready((hidden) => {
    if (hidden && screen === 'battle') pause();
    syncMusic();
  });
  scheduleFrame();
})();
