/*
 * The bridge to the native part of the app (src-tauri). Everything the page can ask of the
 * computer is listed here. Without it (in an ordinary browser) app.js uses a stand-in.
 */
(function () {
  'use strict';

  const T = window.__TAURI__;
  if (!T) return;
  // What goes wrong on the native side comes in English.
  const invoke = (...a) => T.core.invoke(...a).catch((err) => Promise.reject(typeof err === 'string' ? tr(err) : err));
  const EVENTS = ['focus-search', 'new-prompt', 'window-focus', 'flush', 'voice-progress', 'own', 'asked', 'update-progress', 'bar', 'note', 'save-copied', 'phones', 'reading'];
  const phone = !!window.PVMobile && window.PVMobile.on; // the small windows are without it
  const nothing = async () => null;

  const win = {
    minimize: () => invoke('win_minimize'),
    toggleMaximize: () => invoke('win_toggle_maximize'),
    close: () => invoke('win_close'),
    show: () => invoke('win_show'),
    keepOnTop: (on) => invoke('win_keep_on_top', { on }),
    snap: (side) => invoke('win_snap', { side })
  };

  /** What the page keeps about each connected device, see exchange.js. */
  const peers = { load: (id) => invoke('peer_load', { id }), save: (id, value) => invoke('peer_save', { id, value }) };

  window.PVApi = {
    info: () => invoke('app_info'),
    showWindow: () => invoke('app_show_window'),
    load: () => invoke('data_load'),
    save: (data) => invoke('data_save', { data }),
    // The native side can't be waited for here. Quitting asks for a proper save first (the 'flush' event).
    saveSync: (data) => {
      invoke('data_save', { data }).catch(console.error);
      return true;
    },
    // What has a file of its own: 'history' and 'backdrop'. Null when there's nothing.
    kept: {
      load: (name) => invoke('kept_load', { name }),
      save: (name, value) => invoke('kept_save', { name, value })
    },
    // `folder` is '' for the one next to the library.
    backup: {
      make: (folder, name, data) => invoke('backup_make', { folder, name, data }),
      list: (folder) => invoke('backup_list', { folder }),
      read: (folder, name) => invoke('backup_read', { folder, name }),
      pick: () => invoke('backup_pick'),
      chooseFolder: () => invoke('backup_folder')
    },
    peers,
    // On the computer. Phones ask with the event 'phones': { what: 'ask', n } or { what: 'devices', new }.
    phones: {
      list: () => invoke('phones_list'),
      /** A new code to scan: { code, seconds }, or null when there's no room for another device. */
      offer: () => invoke('phones_offer'),
      endOffer: () => invoke('phones_end_offer'),
      drop: (id, lost) => invoke('phones_drop', { id, lost: !!lost }),
      take: (n) => invoke('phones_take', { n }),
      answer: (n, answer) => invoke('phones_answer', { n, answer })
    },
    flushed: () => invoke('app_flushed'),
    /** `html` is the same with its formatting, for apps that can use it. */
    copy: (text, html) => (html && phone ? invoke('phone_copy', { text, html }) : invoke('clipboard_write', { text, html })),
    applySettings: (settings) => invoke('settings_apply', { settings }),
    exportFile: (data) => invoke('data_export', { data }),
    importFile: () => invoke('data_import'),
    exportMarkdown: (fileName, text) => invoke('prompt_export_md', { fileName, text }),
    openLink: (url) => invoke('link_open', { url }),
    previewLink: async (url) => {
      const page = await invoke('link_page', { url });
      if (!page) return null;
      const { title, description, iconUrl } = window.PVPage.parsePreview(page.html, page.url);
      const icon = iconUrl ? await invoke('link_icon', { url: iconUrl }) : '';
      return { title, description, icon };
    },
    voice: {
      status: () => invoke('voice_status'),
      download: () => invoke('voice_download'),
      cancelDownload: () => invoke('voice_cancel_download'),
      delete: () => invoke('voice_delete'),
      prepare: () => invoke('voice_prepare'),
      /** `live`: only for a look while someone still speaks. It gives up as soon as another sound comes. */
      transcribe: (sound, language, live) => invoke('voice_transcribe', sound, { headers: { 'x-language': language, 'x-live': live ? '1' : '0' } })
    },
    // Prompts in windows of their own. Messages have a `to`: 'main' or the prompt's id.
    own: {
      open: (id, title) => invoke('own_open', { id, title }),
      post: (message) => invoke('own_post', { message }),
      leftOpen: () => invoke('own_left_open')
    },
    bar: {
      open: (id) => invoke('bar_open', { id: id || null }),
      ready: () => invoke('bar_ready'),
      hide: () => invoke('bar_hide'),
      /** Pastes what was copied into the program that was used before: 'pasted', 'none', 'admin' (Windows doesn't allow it there) or 'failed'. */
      paste: () => invoke('bar_paste')
    },
    // A short message on top of other programs: { text, detail, color, id, undo, look }.
    note: {
      show: (what) => invoke('note_show', { what }),
      ready: () => invoke('note_ready'),
      hide: () => invoke('note_hide')
    },
    desk: { fit: (width, height) => invoke('desk_fit', { width, height }) },
    /** Brings up the main window; `what` is { do: 'new' | 'find' | 'copy' | 'open' | 'settings', id }. */
    showMain: (what) => invoke('main_show', { what: what || null }),
    chooseTexts: () => invoke('texts_import'),
    packForTravel: () => invoke('travel_pack'),
    update: {
      check: () => invoke('update_check'),
      download: () => invoke('update_download'),
      install: (hidden) => invoke('update_install', { hidden })
    },
    taskbar: (latest) => invoke('taskbar_latest', { latest }),
    notify: (title, body) => invoke('notify', { title, body }),
    openDataFolder: () => invoke('data_open_folder'),
    window: win,
    on: (event, callback) => {
      if (EVENTS.includes(event)) T.event.listen(event, (e) => callback(e.payload));
    }
  };

  if (phone) {
    // What a phone doesn't have, or has in another way.
    Object.assign(window.PVApi, {
      showWindow: nothing,
      flushed: nothing,
      showMain: nothing,
      taskbar: nothing,
      notify: nothing, // Ambren only speaks while it's open there
      voice: { status: async () => ({ supported: false, installed: false, size: 0 }), cancelDownload: nothing },
      own: { open: nothing, post() {}, leftOpen: async () => [] },
      bar: null,
      note: null,
      desk: null,
      phones: null,
      phone: {
        ready: () => invoke('phone_ready'),
        shared: () => invoke('phone_shared'),
        buzz: (kind, how) => invoke('phone_buzz', { kind, how }),
        language: (language) => invoke('phone_language', { language }),
        /** The bubble over other apps. Resolves to { on }; `ask` opens Android's page for that when it isn't allowed. */
        float: (on, ask) => invoke('phone_float', { on, ask }),
        /** Android asks whether the tile may be added. Resolves to { there }. */
        tile: () => invoke('phone_tile'),
        bars: (dark) => invoke('phone_bars', { dark }),
        /** Changes the fingerprint lock. Resolves to how it is after that: { on, after, able }. */
        lock: (on, after) => invoke('phone_lock', { on, after }),
        /** The prompts for the widget as text, or null to show none. */
        widget: (list) => invoke('phone_widget', { list }),
        used: () => invoke('phone_used'),
        /** The text in a picture from the 'camera', the 'gallery' or another app ('shared'). Null without one. */
        picture: (from) => invoke('picture_text', { from }),
        erase: () => invoke('phone_erase')
      },
      computer: {
        join: (code, name) => invoke('computer_join', { code, name }),
        ask: (message) => invoke('computer_ask', { message }),
        leave: () => invoke('computer_leave')
      }
    });
    return;
  }

  // The window has no system title bar: toolbars move it, and double-clicking one maximizes it.
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !e.target.closest('.drag') || e.target.closest('button, input, label, .no-drag')) return;
    e.preventDefault();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (e.detail === 2 && !document.documentElement.classList.contains('small')) win.toggleMaximize();
    else if (e.detail === 1) invoke('win_start_drag');
  });

  // Browser shortcuts that make no sense in an app: reload, print, find next, caret browsing.
  window.addEventListener(
    'keydown',
    (e) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (['f3', 'f5', 'f7'].includes(k) || (mod && ['r', 'p', 'g', 'j', 'u', 's'].includes(k))) e.preventDefault();
    },
    true
  );
})();
