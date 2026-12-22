/*
 * The bridge to the native part of the app (src-tauri). Everything the page can ask of the
 * computer is listed here. Without it (in an ordinary browser) app.js uses a stand-in.
 */
(function () {
  'use strict';

  const T = window.__TAURI__;
  if (!T) return;
  const invoke = T.core.invoke;
  const EVENTS = ['focus-search', 'new-prompt', 'window-focus', 'flush', 'voice-progress', 'own'];

  const win = {
    minimize: () => invoke('win_minimize'),
    toggleMaximize: () => invoke('win_toggle_maximize'),
    close: () => invoke('win_close'),
    show: () => invoke('win_show'),
    keepOnTop: (on) => invoke('win_keep_on_top', { on })
  };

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
    flushed: () => invoke('app_flushed'),
    copy: (text) => invoke('clipboard_write', { text }),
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
      transcribe: (sound, language) => invoke('voice_transcribe', sound, { headers: { 'x-language': language } })
    },
    // Prompts in windows of their own. Messages have a `to`: 'main' or the prompt's id.
    own: {
      open: (id, title) => invoke('own_open', { id, title }),
      post: (message) => invoke('own_post', { message })
    },
    openDataFolder: () => invoke('data_open_folder'),
    window: win,
    on: (event, callback) => {
      if (EVENTS.includes(event)) T.event.listen(event, (e) => callback(e.payload));
    }
  };

  // The window has no system title bar: toolbars move it, and double-clicking one maximizes it.
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !e.target.closest('.drag') || e.target.closest('button, input, label, .no-drag')) return;
    e.preventDefault();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (e.detail === 2) win.toggleMaximize();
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
