'use strict';
// Anonymous progress always stays under the original local key. Authenticated
// mutations use a per-account outbox so a dropped response can be retried.
const Cloud = (() => {
  // Managed builds use their own identity, including XsenPlay's sync.js.
  const enabled = typeof dawnChannel === 'undefined' && !window.embedded &&
    /^https?:$/.test(location.protocol) && window.top === window;
  const errors = {
    price: 'Цена изменилась. Откройте лавку заново, чтобы проверить сумму.',
    unavailable: 'Сейчас покупка недоступна.',
    owned: 'Уже открыто. Обновите профиль.',
    email: 'Проверьте адрес для чека.',
    pending: 'Уже есть заказ. Проверьте его статус в лавке.',
    busy: 'Сервер занят. Повторим отправку автоматически.',
    confirm: 'Для подтверждения точно введите свой ник.',
    name: 'Ник должен содержать 3–20 букв, цифр, дефисов или знаков подчёркивания.',
    password: 'Пароль должен содержать от 10 до 128 символов.',
    taken: 'Этот ник уже занят. Выберите другой или войдите.',
    credentials: 'Проверьте ник и пароль или код восстановления.',
    login: 'Войдите снова в тот же профиль.',
    account: 'В другой вкладке открыт другой профиль. Обновите страницу.',
    changed: 'На другом устройстве есть изменения.',
    limit: 'Много запросов. Повторите через минуту.',
    replay: 'Не удалось подтвердить бой. Проверьте версию игры.',
    save: 'Проверьте данные сохранения.',
    invoiceDay: 'Новый счёт пока недоступен. Проверьте время в лавке.',
    checkoutLocked: 'Переход к оплате временно заблокирован в настройках профиля.',
    perOrder: 'Цена выше вашего лимита на одну покупку.',
    rolling: 'Недостаточно средств по лимиту за последние 30 дней.',
    budget: 'Лимит расходов не позволяет выставить новый счёт.',
    preferences: 'На другом устройстве изменены ограничения. Проверьте текущий выбор.',
    gold: 'На сервере недостаточно золота.',
    finished: 'Этот бой уже завершён.',
    network: 'Нет связи с сервером. Повторите позже.',
  };
  const uid = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, '0')).join('');
  async function request(url, body) {
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('/api/' + url, {
        method: body ? 'POST' : 'GET',
        headers: { 'X-Dawn': '1', 'Content-Type': 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await response.json();
      if (!response.ok)
        throw Object.assign(Error(errors[data.error] || 'Операция недоступна.'), {
          code: data.error,
          status: response.status,
        });
      return data;
    } catch (e) {
      if (e.status) throw e;
      throw Object.assign(Error(errors.network), { code: 'network' });
    } finally {
      clearTimeout(timeout);
    }
  }
  function client({ notify, adopt, report }) {
    let player = null,
      queue = [],
      inflight = null,
      issue = null,
      epoch = 0,
      localWarning = false;
    let retryTimer,
      retryMs = 2500;
    function scheduleRetry() {
      clearTimeout(retryTimer);
      if (!issue) {
        retryMs = 2500;
        return;
      }
      if (issue.code === 'network' || issue.status >= 500 || issue.status === 429) {
        retryTimer = setTimeout(flush, issue.status === 429 ? 61000 : retryMs);
        retryMs = Math.min(60000, retryMs * 2);
      }
    }
    const key = () => 'dawn.outbox.' + player.id;
    const status = () =>
      !player ? 'Гость' : issue ? issue.message : queue.length ? 'Синхронизация…' : 'Сохранено в облаке';
    function cache() {
      if (!player) return;
      try {
        if (queue.length) localStorage.setItem(key(), JSON.stringify(queue));
        else localStorage.removeItem(key());
      } catch {
        if (!localWarning) report('Нет места для очереди. Дождитесь синхронизации перед выходом.');
        localWarning = true;
      }
    }
    function attach(profile) {
      clearTimeout(retryTimer);
      epoch++;
      queue = [];
      inflight = null;
      issue = null;
      player = profile;
      if (player) {
        try {
          const saved = JSON.parse(localStorage.getItem(key()) || '[]');
          if (Array.isArray(saved) && saved.every((op) => op?.player === player.id)) queue = saved;
        } catch {}
      }
      notify();
    }
    async function connect(profile) {
      attach(profile);
      if (queue.length) await flush();
      adopt(player);
      notify();
    }
    function enqueue(action) {
      if (!player) return;
      const last = queue.at(-1);
      if (
        last &&
        last !== queue[0] &&
        action.type === 'checkpoint' &&
        last.type === 'checkpoint' &&
        last.run.id === action.run.id
      )
        queue.pop();
      const revision = queue.length ? queue.at(-1).revision + 1 : player.revision;
      queue.push({ id: uid(), ...structuredClone(action), revision, player: player.id });
      cache();
      notify();
      if (!issue) flush();
    }
    function flush() {
      if (inflight) return inflight;
      if (!player || !queue.length) return Promise.resolve();
      const turn = epoch;
      inflight = (async () => {
        issue = null;
        while (queue.length && turn === epoch) {
          const op = queue[0];
          try {
            const compact = op.type === 'checkpoint' && op.revision === player.revision;
            const { profile, ack } = await request('sync', compact ? { ...op, ack: true } : op);
            if (turn !== epoch) return;
            if (ack && (!compact || ack.revision !== op.revision + 1 || ack.id !== player.id))
              throw Object.assign(Error(errors.changed), { code: 'changed', status: 409 });
            const p = ack ? { ...player, ...ack, checkpoint: op.run } : profile;
            if (p.id !== player.id) throw Object.assign(Error(errors.account), { code: 'account' });
            player = p;
            queue.shift();
            cache();
            if (p.duplicate && (!queue.length || p.applied !== p.revision)) {
              if (queue.length) throw Object.assign(Error(errors.changed), { code: 'changed', status: 409 });
              adopt(player);
            }
          } catch (e) {
            if (turn !== epoch) return;
            issue = e;
            report(e.message);
            break;
          }
        }
      })().finally(() => {
        if (turn === epoch) {
          inflight = null;
          scheduleRetry();
          notify();
        }
      });
      return inflight;
    }
    async function reload() {
      await flush();
      if (issue || !player) return;
      const p = (await request('me')).profile;
      if (!p || p.id !== player.id) {
        issue = Object.assign(Error(errors.login), { code: 'login', status: 401 });
        notify();
        throw issue;
      }
      if (!queue.length && p.revision >= player.revision) {
        player = p;
        adopt(p);
        notify();
      }
    }
    async function reconcile(keep) {
      const p = (await request('me')).profile;
      if (!p || p.id !== player?.id) throw Error(errors.login);
      const original = queue.slice();
      if (keep) {
        // A stale autosave must never replace a different in-flight run.
        queue = queue.filter((o) => o.type !== 'checkpoint' && o.type !== 'discard');
        if (
          p.checkpoint &&
          queue.some((o) => o.type !== 'settings' && o.type !== 'banner' && o.run?.id !== p.checkpoint.id)
        ) {
          queue = original;
          throw Error('Сначала завершите начатый бой на другом устройстве.');
        }
        queue.forEach((op, i) => {
          op.revision = p.revision + i;
        });
      } else queue = [];
      issue = null;
      player = p;
      cache();
      if (queue.length) await flush();
      if (!issue) adopt(player);
      notify();
    }
    function forget() {
      if (player) {
        queue = [];
        cache();
      }
      return connect(null);
    }
    return {
      connect,
      forget,
      enqueue,
      flush,
      reload,
      reconcile,
      status,
      get player() {
        return player;
      },
      get issue() {
        return issue;
      },
      get count() {
        return queue.length;
      },
      get canMerge() {
        return queue.some((o) => !['checkpoint', 'discard'].includes(o.type));
      },
      get busy() {
        return !!inflight;
      },
    };
  }
  return { enabled, client, uid, request };
})();
