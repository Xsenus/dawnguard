// Included by scripts/channels.cjs only in the SDK and Android bundles.
// Keep the platform player's state separate from guests, XsenPlay and the website.
const DawnPortal = await (async function connect(channel) {
  const SAVE = 'dawn.guards.save.v1', RUN = SAVE + '.run';
  const ROOT = 'dawn_v1';
  const portal = { hidden: false, rights: [], prices: new Map(), ads: false, protectedSave: false };
  let sdk, player, bridge, payments, owner = 'local', remote, current = '', generation = 0;
  let notify, active = false;
  const visible = (hidden) => {
    portal.hidden = hidden;
    notify?.(hidden);
  };
  async function deadline(task, ms = 4000) {
    let timer;
    try {
      return await Promise.race([task, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('SDK timeout')), ms);
      })]);
    } finally { clearTimeout(timer); }
  }
  portal.ready = (callback) => {
    notify = callback;
    if (portal.hidden) notify(true);
    try { sdk?.features?.LoadingAPI?.ready(); } catch {}
  };
  portal.activity = (playing) => {
    playing = Boolean(playing && !portal.hidden);
    if (active === playing) return;
    active = playing;
    try { sdk?.features?.GameplayAPI?.[playing ? 'start' : 'stop'](); } catch {}
  };

  // One non-consumable purchase per item. Never grant rights from save data,
  // query parameters, the purchase UI closing, or an unconfirmed order.
  const products = ['map', 'arms', 'heroes', 'banners', 'hearts'];
  async function restore() {
    payments ??= await deadline(sdk.getPayments());
    const owned = await deadline(payments.getPurchases());
    if (!Array.isArray(owned)) throw Error('No purchase list');
    portal.rights = products.filter((id) => owned.some((item) => item.productID === id));
    portal.verified = true;
  }
  async function connectPayments() {
    if (!dawnPurchases || !sdk?.getPayments) return;
    portal.restore = restore;
    try {
      await restore();
      const catalog = await deadline(payments.getCatalog());
      for (const {id, price} of catalog) {
        if (products.includes(id) && typeof price === 'string' && price.trim()) portal.prices.set(id, price);
      }
      portal.purchase = async (id) => {
        if (!portal.prices.has(id) || portal.rights.includes(id)) return false;
        // Suppress repeat orders on network errors until a fresh inventory is read.
        const price = portal.prices.get(id);
        portal.prices.delete(id);
        try { await deadline(payments.purchase({id}), 120000); } catch {}
        await restore();
        portal.prices.set(id, price);
        return portal.rights.includes(id);
      };
    } catch { portal.prices.clear(); }
  }
  const call = (name, data, timeout) => deadline(bridge.send('VKWebApp' + name, data), timeout);
  function vkStorage() {
    // Publish a single value for small saves. Larger ones get immutable,
    // per-write chunk names. Two clients can never write the same chunk.
    const chunk = 3000, max = 32;
    const key = (slot, i) => ROOT + '_' + slot + '_' + i;
    async function read(keys) {
      const result = await call('StorageGet', {keys});
      if (!Array.isArray(result?.keys)) throw Error('No storage');
      return new Map(result.keys.map(({key, value}) => [key, value]));
    }
    async function write(key, value) {
      if ((await call('StorageSet', {key, value}))?.result !== true) throw Error('Storage rejected');
    }
    let pointer = '';
    const head = async () => {
      const values = await read([ROOT]);
      if (!values.has(ROOT)) throw Error('Missing pointer');
      return values.get(ROOT) || '';
    };
    function keys(value) {
      if (!value || /^[GJ]/.test(value)) return [];
      const {slot, n} = JSON.parse(value);
      // Numeric 0/1 are the original two slots from 1.30.1.
      if ((!([0, 1].includes(slot)) && !/^[0-9a-f]{24}$/.test(slot)) ||
          !Number.isInteger(n) || n < 1 || n > max) throw Error('Invalid slot');
      return Array.from({length:n}, (_, i) => key(slot, i));
    }
    async function discard(names) {
      for (const name of names) {
        try { await write(name, ''); } catch { break; }
      }
    }
    return {
      async load() {
        for (let attempt = 0; attempt < 3; attempt++) {
          pointer = await head();
          const names = keys(pointer);
          if (!names.length) return pointer;
          const parts = await read(names);
          if ((await head()) !== pointer) continue;
          if (names.some((name) => !parts.get(name))) throw Error('Missing snapshot');
          return names.map((name) => parts.get(name)).join('');
        }
        throw Error('Save changed during read');
      },
      async save(value) {
        const n = Math.ceil(value.length / chunk);
        if (n > max || (await head()) !== pointer) throw Error('Storage full or changed');
        const previous = keys(pointer);
        let next = value;
        if (n > 1) {
          const slot = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
            b.toString(16).padStart(2, '0')).join('');
          next = JSON.stringify({slot, n});
          try {
            for (let i = 0; i < n; i++) await write(key(slot, i), value.slice(i * chunk, (i + 1) * chunk));
            if ((await head()) !== pointer) throw Error('Concurrent save');
          } catch (error) {
            void discard(keys(next));
            throw error;
          }
        }
        await write(ROOT, next);
        pointer = next;
        void discard(previous);
      },
    };
  }
  async function initialize() {
    if (channel === 'yandex') {
      sdk = await deadline(window.YaGames.init());
      sdk.on?.('game_api_pause', () => visible(true));
      sdk.on?.('game_api_resume', () => visible(false));
      portal.ads = typeof sdk.adv?.showFullscreenAdv === 'function';
      const purchases = connectPayments();
      try {
        player = await deadline(sdk.getPlayer());
        const id = player.getUniqueID();
        if (!id) return;
        owner = id;
        const load = async () => (await deadline(player.getData([ROOT])))[ROOT] || '';
        remote = {
          load,
          async save(value) {
            if (value.length > 190000 || (await load()) !== current) throw Error('Storage full or changed');
            await deadline(player.setData({[ROOT]:value}, true));
          },
        };
      } finally { await purchases; }
    } else if (channel === 'vk' || channel === 'ok') {
      bridge = window.vkBridge;
      const args = new URLSearchParams(location.search);
      if (!bridge || !(bridge.isEmbedded() || window.ReactNativeWebView)) return;
      if ((await call('Init'))?.result !== true) return;
      bridge.subscribe(({detail}) => {
        if (detail?.type === 'VKWebAppViewHide') visible(true);
        if (detail?.type === 'VKWebAppViewRestore') visible(false);
      });
      const user = args.get('vk_user_id'), app = args.get('vk_app_id');
      if (![user, app].every((v) => /^[1-9][0-9]{0,19}$/.test(v))) return;
      if ((args.get('vk_client') === 'ok') !== (channel === 'ok')) return;
      owner = app + '-' + user;
      remote = vkStorage();
      try { portal.ads = await deadline(bridge.supportsAsync('VKWebAppShowNativeAds'), 1000) === true; } catch {}
    }
  }
  portal.interstitial = async () => {
    if (!portal.ads || portal.hidden || document.hidden) return;
    try {
      if (sdk) {
        await deadline(new Promise((done) => {
          sdk.adv.showFullscreenAdv({callbacks: {onClose: done, onError: done, onOffline: done}});
        }), 120000);
      } else {
        const args = {ad_format:'interstitial'};
        if ((await call('CheckNativeAds', args, 1800))?.result === true && !portal.hidden && !document.hidden)
          await call('ShowNativeAds', args, 120000);
      }
    } catch {}
  };
  try { await initialize(); } catch {}
  const prefix = 'dawn:' + channel + ':' + encodeURIComponent(owner) + ':';
  const memory = new Map();
  let local = true, synced = false;
  function get(key) {
    if (!memory.has(key) && local) {
      try { memory.set(key, localStorage.getItem(prefix + key)); } catch { local = false; }
    }
    return memory.get(key) ?? null;
  }
  function put(key, value) {
    memory.set(key, value);
    try {
      if (value === null) localStorage.removeItem(prefix + key);
      else localStorage.setItem(prefix + key, value);
    } catch { local = false; }
  }
  function snapshot() {
    return {v:1, ts:Number(get('ts')) || 0, save:get(SAVE), run:get(RUN)};
  }
  async function pack(data) {
    const text = JSON.stringify(data);
    if (!globalThis.CompressionStream) return 'J' + text;
    const compressed = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return 'G' + btoa(binary);
  }
  async function unpack(value) {
    let text = value.slice(1);
    if (value[0] === 'G') {
      const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      text = await new Response(stream).text();
    } else if (value[0] !== 'J') throw Error('Unknown format');
    const data = JSON.parse(text);
    if (data?.v !== 1 || !Number.isSafeInteger(data.ts) ||
        (data.save !== null && JSON.parse(data.save)?.version !== 1) ||
        (data.run !== null && !Number.isInteger(JSON.parse(data.run)?.v)))
      throw Error('Invalid save');
    return data;
  }
  let timer, running = false, lastWrite = 0, urgent = false;
  // Keep an exact base with the unacknowledged local state. A wall clock
  // cannot say whether another device completed a battle after this one loaded.
  let base = get('base');
  function journal() {
    put('pending', JSON.stringify({base, ...snapshot()}));
  }
  function schedule() {
    if (timer || running || !remote || !generation) return;
    timer = setTimeout(flush, Math.max(240, lastWrite + 5000 - Date.now()));
  }
  async function flush(force = false) {
    clearTimeout(timer);
    timer = null;
    if (!remote || !generation || portal.protectedSave) return;
    if (running) { urgent ||= force; return; }
    if (!force && Date.now() - lastWrite < 5000) return schedule();
    running = true;
    lastWrite = Date.now();
    const revision = generation;
    try {
      const value = await pack(snapshot());
      await remote.save(value);
      current = base = value;
      put('base', value);
      synced = true;
      if (generation === revision) {
        generation = 0;
        put('pending', null);
      } else journal();
    } catch {
      // A timeout, conflict or quota error is not permission to replace remote data.
      remote = null;
      synced = false;
    } finally {
      running = false;
      if (urgent) {
        urgent = false;
        void flush(true);
      } else schedule();
    }
  }
  if (remote) {
    try {
      current = await remote.load();
      const data = current ? await unpack(current) : null;
      const pending = JSON.parse(get('pending') || 'null');
      if (pending && pending.base === current) {
        put(SAVE, pending.save);
        put(RUN, pending.run);
        generation++;
      } else if (data || base) {
        if (pending) put('recovery', JSON.stringify(pending));
        put(SAVE, data?.save ?? null);
        put(RUN, data?.run ?? null);
        put('ts', String(data?.ts || 0));
        put('pending', null);
      } else if (snapshot().ts) generation++;
      base = current;
      put('base', current);
      if (generation) journal();
      synced = true;
      schedule();
    } catch { remote = null; }
  }
  const update = (key, value) => {
    if (portal.protectedSave && (key === SAVE || key === RUN)) return;
    if (get(key) === value) return;
    put(key, value);
    if (key !== SAVE && key !== RUN) return;
    put('ts', String(Date.now()));
    if (channel !== 'rustore') journal();
    generation++;
    schedule();
  };
  portal.storage = {
    getItem: get,
    setItem: (key, value) => update(key, String(value)),
    removeItem: (key) => update(key, null),
  };
  portal.status = () => portal.protectedSave ? 'Сохранение защищено. Проверьте покупки и перезапустите игру.'
    : synced ? 'Прогресс синхронизируется с площадкой.'
    : local ? 'Прогресс хранится на этом устройстве.' : 'Хранилище недоступно. Прогресс останется только до выхода.';
  portal.flush = () => flush(true);
  return portal;
})(dawnChannel);
