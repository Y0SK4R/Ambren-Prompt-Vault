/* SF Symbols–inspired line icons (original drawings). */
(function () {
  'use strict';
  const wrap = (body, extra) =>
    `<svg class="icon${extra ? ' ' + extra : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  const flag = (body) => `<svg class="flag" viewBox="0 0 60 40" aria-hidden="true">${body}</svg>`;

  window.ICONS = {
    flags: {
      en: flag('<path fill="#012169" d="M0 0h60v40H0z"/><path stroke="#fff" stroke-width="8" d="m0 0 60 40M60 0 0 40"/><path fill="#c8102e" d="M0 0l22.500 15h-4.800L0 3.200zM60 0v0L37.500 15h-4.800L55.200 0zM60 40 37.500 25h4.800L60 36.800zM0 40l22.500-15h4.800L4.800 40z"/><path stroke="#fff" stroke-width="13" d="M30 0v40M0 20h60"/><path stroke="#c8102e" stroke-width="8" d="M30 0v40M0 20h60"/>'),
      es: flag('<path fill="#aa151b" d="M0 0h60v40H0z"/><path fill="#f1bf00" d="M0 10h60v20H0z"/>')
    },
    search: wrap('<circle cx="10.5" cy="10.5" r="6.25"/><path d="M15.2 15.2 20 20"/>'),
    compose: wrap(
      '<path d="M12 4.5H6.75A2.25 2.25 0 0 0 4.5 6.75v10.5a2.25 2.25 0 0 0 2.25 2.25h10.5a2.25 2.25 0 0 0 2.25-2.25V12"/><path d="M18.1 3.9a1.9 1.9 0 0 1 2.7 2.7l-8.1 8.1-3.4.7.7-3.4z"/>'
    ),
    sliders: wrap('<path d="M4 7.5h7.5M16.5 7.5H20M4 16.5h3.5M12.5 16.5H20"/><circle cx="14" cy="7.5" r="2.5"/><circle cx="10" cy="16.5" r="2.5"/>'),
    sparkle: wrap('<path d="M11 4.5c.9 4.2 2.3 5.6 6.5 6.5-4.2.9-5.6 2.3-6.5 6.5-.9-4.2-2.3-5.6-6.5-6.5 4.2-.9 5.6-2.3 6.5-6.5z"/><path d="M18.5 15.5v4M16.5 17.5h4"/>'),
    table: wrap('<rect x="4" y="5" width="16" height="14" rx="2.25"/><path d="M4 10h16M4 14.5h16M10 10v9"/>'),
    gauge: wrap('<path d="M5.4 17.75a8.500 8.500 0 1 1 13.200 0"/><path d="M12 13.500 15.500 9"/>'),
    crop: wrap('<path d="M7.500 3.500v11a2 2 0 0 0 2 2h11M3.500 7.500h11a2 2 0 0 1 2 2v11"/>'),
    phone: wrap('<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18.25h2"/>'),
    person: wrap('<circle cx="12" cy="8.5" r="3.75"/><path d="M4.75 19.5c.6-3.6 3.5-5.5 7.25-5.5s6.65 1.900 7.25 5.5"/>'),
    brush: wrap('<path d="M19.75 4.25c-3.900 1.600-7.600 4.700-9.750 8.250l1.900 1.900c3.550-2.150 6.450-6.050 7.850-10.150z"/><path d="M9.500 13.250c-2.350-.1-3.700 1.300-3.900 3.150-.15 1.350-.7 2.250-1.850 2.850 3.600 1.100 7.700.2 7.900-3.750"/>'),
    dock: wrap('<rect x="3.5" y="4.500" width="17" height="15" rx="2.500"/><path d="M7.500 15.500h9" stroke-width="2.750"/>'),
    speaker: wrap('<path d="M4.500 9.750v4.500h3l4.250 3.500V6.250L7.500 9.750z"/><path d="M15 9.250a4 4 0 0 1 0 5.500M17.500 6.750a7.500 7.500 0 0 1 0 10.500"/>'),
    linkPlus: wrap('<path d="M10 13.750a3.750 3.750 0 0 0 5.300 0l2.700-2.700a3.750 3.750 0 0 0-5.300-5.300l-1 1"/><path d="M13.250 10.250a3.750 3.750 0 0 0-5.300 0l-2.700 2.700a3.750 3.750 0 0 0 5.300 5.300l.6-.6M17.500 15.500v5M15 18h5"/>'),
    grip: wrap('<path d="M5 9h14M5 15h14"/>'),
    qr: wrap('<rect x="4.5" y="4.5" width="5.5" height="5.5" rx="1"/><rect x="14" y="4.5" width="5.5" height="5.5" rx="1"/><rect x="4.5" y="14" width="5.5" height="5.5" rx="1"/><path d="M14 14h2v2M19.5 14v2M14 19.5h2M19.5 19.5h-.8"/>'),
    keyboard: wrap('<rect x="3" y="6" width="18" height="12" rx="2.25"/><path d="M7 10h.01M10.4 10h.01M13.7 10h.01M17 10h.01M8.5 14.25h7"/>'),
    forward: wrap('<path d="M9.5 5.5 16 12l-6.5 6.5"/>'),
    code: wrap('<path d="M8.25 7.5 3.75 12l4.5 4.5M15.75 7.5l4.5 4.5-4.5 4.5M13.5 5.25l-3 13.5"/>'),
    book: wrap('<path d="M12 6.75C10.2 5.4 7.6 4.9 4 5v12.75c3.6-.1 6.2.4 8 1.75 1.8-1.35 4.4-1.85 8-1.75V5c-3.6-.1-6.2.4-8 1.75zM12 6.75V19.5"/>'),
    briefcase: wrap('<rect x="3.5" y="8" width="17" height="11.25" rx="2"/><path d="M9 8V6.25A1.75 1.75 0 0 1 10.75 4.5h2.5A1.75 1.75 0 0 1 15 6.25V8M3.5 13h17"/>'),
    camera: wrap('<path d="M4 8.75A1.75 1.75 0 0 1 5.75 7h1.9l1.3-2.1h6.1L16.35 7h1.9A1.75 1.75 0 0 1 20 8.75v8.5A1.75 1.75 0 0 1 18.25 19H5.75A1.75 1.75 0 0 1 4 17.25z"/><circle cx="12" cy="12.75" r="3.25"/>'),
    image: wrap('<rect x="3.75" y="4.75" width="16.5" height="14.5" rx="2.25"/><circle cx="8.75" cy="9.5" r="1.5"/><path d="m4.5 17 4.75-4.25 3.25 2.75 3.25-3.5L20 16"/>'),
    bulb: wrap('<path d="M9.25 17.25c0-2.4-2.75-3.6-2.75-7a5.5 5.5 0 0 1 11 0c0 3.4-2.75 4.6-2.75 7zM10 20.25h4"/>'),
    wand: wrap('<path d="m5 19 9.25-9.25M16.5 4.5v3M15 6h3M19.5 11v2M18.5 12h2M9.5 5.5v2M8.5 6.5h2"/>'),
    leaf: wrap('<path d="M5.5 18.5C4 10.5 9 5.5 19 5.25c.25 9.5-4.5 14.25-11.5 12.25M4.75 20c2-5 5-7.75 9-9.75"/>'),
    file: wrap('<path d="M13.25 3.75h-6A1.75 1.75 0 0 0 5.5 5.5v13a1.75 1.75 0 0 0 1.75 1.75h9.5a1.75 1.75 0 0 0 1.75-1.75V9zM13.25 3.75V9h5.25M9 13h6M9 16.25h4"/>'),
    bell: wrap('<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.25 1.25H5.25zM10.25 20.25h3.5"/>'),
    usb: wrap('<rect x="7.5" y="9" width="9" height="11.25" rx="2"/><path d="M9.25 9V4.25h5.5V9M11 6.5h.01M13 6.5h.01"/>'),
    left: wrap('<rect x="3.75" y="5" width="16.5" height="14" rx="2.25"/><path d="M10.5 5v14" /><path d="M6.25 8.25h1.75M6.25 11h1.75"/>'),
    right: wrap('<rect x="3.75" y="5" width="16.5" height="14" rx="2.25"/><path d="M13.5 5v14"/><path d="M16 8.25h1.75M16 11h1.75"/>'),
    sort: wrap('<path d="M7.5 4.5v15M4.5 16.5l3 3 3-3M16.5 19.5v-15M13.5 7.5l3-3 3 3"/>'),
    gear: wrap('<path d="M10.43 5.59L10.67 3.20L13.33 3.20L13.57 5.59L15.42 6.36L17.28 4.84L19.16 6.72L17.64 8.58L18.41 10.43L20.80 10.67L20.80 13.33L18.41 13.57L17.64 15.42L19.16 17.28L17.28 19.16L15.42 17.64L13.57 18.41L13.33 20.80L10.67 20.80L10.43 18.41L8.58 17.64L6.72 19.16L4.84 17.28L6.36 15.42L5.59 13.57L3.20 13.33L3.20 10.67L5.59 10.43L6.36 8.58L4.84 6.72L6.72 4.84L8.58 6.36z"/><circle cx="12" cy="12" r="2.75"/>'),
    mic: wrap('<rect x="9" y="3.25" width="6" height="11" rx="3"/><path d="M5.75 11.5a6.25 6.25 0 0 0 12.5 0M12 17.75v3M9 20.75h6"/>'),
    list: wrap(
      '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.75" cy="6.5" r=".6" fill="currentColor"/><circle cx="4.75" cy="12" r=".6" fill="currentColor"/><circle cx="4.75" cy="17.5" r=".6" fill="currentColor"/>'
    ),
    star: wrap('<path d="M12 3.6l2.55 5.2 5.7.82-4.12 4.03.97 5.68L12 16.64l-5.1 2.69.97-5.68L3.75 9.62l5.7-.82z"/>'),
    starFill: `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.6l2.55 5.2 5.7.82-4.12 4.03.97 5.68L12 16.64l-5.1 2.69.97-5.68L3.75 9.62l5.7-.82z"/></svg>`,
    info: wrap('<circle cx="12" cy="12" r="8.25"/><path d="M12 11v5M12 8h.01"/>'),
    clock: wrap('<circle cx="12" cy="12" r="8.25"/><path d="M12 7.5V12l3 2"/>'),
    folder: wrap(
      '<path d="M3.75 7.25A1.75 1.75 0 0 1 5.5 5.5h3.9l2 2h7.1a1.75 1.75 0 0 1 1.75 1.75v8A1.75 1.75 0 0 1 18.5 19h-13a1.75 1.75 0 0 1-1.75-1.75z"/>'
    ),
    tray: wrap(
      '<path d="M4 13.5 6.1 6.6A2 2 0 0 1 8 5.2h8a2 2 0 0 1 1.9 1.4L20 13.5v4a1.75 1.75 0 0 1-1.75 1.75H5.75A1.75 1.75 0 0 1 4 17.5z"/><path d="M4 13.5h4.25l1.25 2h5l1.25-2H20"/>'
    ),
    tag: wrap(
      '<path d="M3.75 12.1V5.25a1.5 1.5 0 0 1 1.5-1.5h6.85l8.15 8.15a1.5 1.5 0 0 1 0 2.12l-6.73 6.73a1.5 1.5 0 0 1-2.12 0z"/><circle cx="8.25" cy="8.25" r="1.25"/>'
    ),
    trash: wrap(
      '<path d="M4.5 6.75h15M9.5 6.75V5.25a1.5 1.5 0 0 1 1.5-1.5h2a1.5 1.5 0 0 1 1.5 1.5v1.5M6.5 6.75l.8 11.6a1.75 1.75 0 0 0 1.75 1.65h5.9a1.75 1.75 0 0 0 1.75-1.65l.8-11.6M10 10.5v5.75M14 10.5v5.75"/>'
    ),
    ellipsis: wrap(
      '<circle cx="5.5" cy="12" r="1.35" fill="currentColor"/><circle cx="12" cy="12" r="1.35" fill="currentColor"/><circle cx="18.5" cy="12" r="1.35" fill="currentColor"/>',
      'icon-ellipsis'
    ),
    copy: wrap(
      '<rect x="8.25" y="8.25" width="11.5" height="11.5" rx="2"/><path d="M15.75 8.25V6a1.75 1.75 0 0 0-1.75-1.75H6A1.75 1.75 0 0 0 4.25 6v8A1.75 1.75 0 0 0 6 15.75h2.25"/>'
    ),
    check: wrap('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    tick: '<svg class="icon tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>', // draws itself
    checkBig: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
    chevronDown: wrap('<path d="M7 10l5 5 5-5"/>'),
    back: wrap('<path d="M14 6.5 8.5 12l5.5 5.5"/>'),
    close: wrap('<path d="M7 7l10 10M17 7 7 17"/>'),
    clear: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="currentColor"/><path d="M9.25 9.25l5.5 5.5M14.75 9.25l-5.5 5.5" stroke="var(--clear-x)" stroke-width="1.75" stroke-linecap="round"/></svg>`,
    restore: wrap('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    home: wrap('<path d="M4 11.25 12 4.5l8 6.75"/><path d="M6 9.75v8a1.75 1.75 0 0 0 1.75 1.75h8.5A1.75 1.75 0 0 0 18 17.75v-8"/><path d="M10 19.25v-4.5h4v4.5"/>'),
    archive: wrap('<rect x="3.75" y="4.75" width="16.5" height="4.25" rx="1.25"/><path d="M5.25 9v8.5a1.75 1.75 0 0 0 1.75 1.75h10a1.75 1.75 0 0 0 1.75-1.75V9M10 12.75h4"/>'),
    marker: wrap('<path d="m9.25 13.25 7-8.5a1.9 1.9 0 0 1 2.7-.25l.6.5a1.9 1.9 0 0 1 .2 2.7l-7 8.3-3.25.5z"/><path d="M9.5 16.5 7.75 18.5H5l2.9-3.4M12 20h8"/>'),
    checklist: wrap('<path d="M3.9 6.9 5.3 8.3 8 5.4M3.9 14.9l1.4 1.4L8 13.4M11.5 7h8.75M11.5 15h8.75"/>'),
    window: wrap('<rect x="3.75" y="5.25" width="16.5" height="13.5" rx="2.25"/><path d="M3.75 9.25h16.5M6.5 7.25h.1M8.75 7.25h.1"/>'),
    pin: wrap('<path d="M9 4.5h6M10 4.5l-.5 6-2.75 2.75h10.5L14.5 10.5l-.5-6M12 13.25v6.25"/>'),
    minus: wrap('<path d="M5 12h14"/>'),
    undo: wrap('<path d="M8.5 13.5 4 9l4.5-4.5"/><path d="M4 9h9.5a6 6 0 0 1 0 12H9"/>'),
    dice: wrap('<rect x="4.25" y="4.25" width="15.5" height="15.5" rx="3.5"/><circle cx="8.75" cy="8.75" r=".9" fill="currentColor"/><circle cx="15.25" cy="8.75" r=".9" fill="currentColor"/><circle cx="12" cy="12" r=".9" fill="currentColor"/><circle cx="8.75" cy="15.25" r=".9" fill="currentColor"/><circle cx="15.25" cy="15.25" r=".9" fill="currentColor"/>'),
    eye: wrap('<path d="M2.75 12S6 5.75 12 5.75 21.25 12 21.25 12 18 18.25 12 18.25 2.75 12 2.75 12z"/><circle cx="12" cy="12" r="2.75"/>'),
    party: wrap('<path d="M4.25 19.75 8.5 8.5l7 7z"/><path d="M13 4.25c.6 1.6.2 2.9-1 4M19.75 11c-1.6-.6-2.9-.2-4 1M15.5 8.5l3.75-3.75"/><circle cx="17" cy="16.5" r=".6" fill="currentColor"/><circle cx="8" cy="4.75" r=".6" fill="currentColor"/>'),
    plus: wrap('<path d="M12 5v14M5 12h14"/>'),
    braces: wrap(
      '<path d="M8.5 4.5c-1.9 0-2.75.9-2.75 2.75v2c0 1.5-.75 2.5-2 2.75 1.25.25 2 1.25 2 2.75v2c0 1.85.85 2.75 2.75 2.75M15.5 4.5c1.9 0 2.75.9 2.75 2.75v2c0 1.5.75 2.5 2 2.75-1.25.25-2 1.25-2 2.75v2c0 1.85-.85 2.75-2.75 2.75"/>'
    ),
    warning: wrap('<path d="M12 4 2.75 19.5h18.5z"/><path d="M12 10v4.25M12 17.1v.1"/>'),
    duplicate: wrap(
      '<rect x="8.25" y="8.25" width="11.5" height="11.5" rx="2"/><path d="M15.75 8.25V6a1.75 1.75 0 0 0-1.75-1.75H6A1.75 1.75 0 0 0 4.25 6v8A1.75 1.75 0 0 0 6 15.75h2.25M14 11.5v5M11.5 14h5"/>'
    ),
    exportDoc: wrap(
      '<path d="M13.25 3.75H7.5A1.75 1.75 0 0 0 5.75 5.5v13a1.75 1.75 0 0 0 1.75 1.75h9a1.75 1.75 0 0 0 1.75-1.75V9.25z"/><path d="M13.25 3.75V8.5a.75.75 0 0 0 .75.75h4.25"/><path d="M12 11.75v5.5M9.6 14.9 12 17.3l2.4-2.4"/>'
    ),
    link: wrap(
      '<path d="M10.2 13.8a4 4 0 0 0 5.7 0l3.2-3.2a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M13.8 10.2a4 4 0 0 0-5.7 0l-3.2 3.2a4 4 0 0 0 5.7 5.7l1.2-1.2"/>'
    ),
    openOut: wrap('<path d="M13.5 4.5h6v6M19.5 4.5l-8.25 8.25"/><path d="M17.5 13.75v3.5a2.25 2.25 0 0 1-2.25 2.25h-8.5a2.25 2.25 0 0 1-2.25-2.25v-8.5A2.25 2.25 0 0 1 6.75 6.5h3.5"/>'),
    refresh: wrap('<path d="M19.25 12a7.25 7.25 0 1 1-2.1-5.1L19.5 9.2"/><path d="M19.5 4.75V9.2h-4.4"/>'),
    // one symbol per link type, shown when a site has no icon of its own
    type: {
      ui: wrap('<rect x="4" y="4" width="7" height="7" rx="1.75"/><rect x="13" y="4" width="7" height="7" rx="3.5"/><rect x="4" y="13" width="16" height="7" rx="1.75"/>'),
      animation: wrap('<path d="M4 18C9 18 8.5 6 20 6"/><circle cx="4.5" cy="18" r="1.25" fill="currentColor"/><circle cx="19.5" cy="6" r="1.25" fill="currentColor"/>'),
      design: wrap('<path d="M12 4a8 8 0 1 0 0 16c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.5-1-2.6 0-.9.7-1.5 1.7-1.5h2A3.5 3.5 0 0 0 20 10.7C20 6.9 16.4 4 12 4z"/><circle cx="8" cy="11" r=".9" fill="currentColor"/><circle cx="11.5" cy="7.9" r=".9" fill="currentColor"/><circle cx="15.5" cy="9.25" r=".9" fill="currentColor"/>'),
      icons: wrap('<path d="M3.75 18 8.5 6l4.75 12M5.4 14h6.2"/><circle cx="17.5" cy="15" r="2.9"/><path d="M20.4 12v6"/>'),
      repos: wrap('<circle cx="7" cy="6" r="2"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="8" r="2"/><path d="M7 8v8M17 10c0 3.5-10 2-10 6"/>'),
      ai: wrap('<path d="M11 4.5c.8 4 2.2 5.5 6.2 6.3-4 .8-5.4 2.3-6.2 6.3-.8-4-2.2-5.5-6.2-6.3 4-.8 5.4-2.3 6.2-6.3z"/><path d="M18 15.5v4M16 17.5h4"/>'),
      dev: wrap('<path d="M8 7.5 3.75 12 8 16.5M16 7.5 20.25 12 16 16.5M13.5 5.5l-3 13"/>'),
      learning: wrap('<path d="M12 6.75C10 5.25 7.25 4.9 4 5v12.5c3.25-.1 6 .25 8 1.75 2-1.5 4.75-1.85 8-1.75V5c-3.25-.1-6 .25-8 1.75zM12 6.75v12.5"/>'),
      other: wrap('<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.5 2.2 3.5 5 3.5 8s-1 5.8-3.5 8c-2.5-2.2-3.5-5-3.5-8s1-5.8 3.5-8z"/>')
    },
    pencil: wrap('<path d="M15.6 4.4a2 2 0 0 1 2.9 2.9L8.25 17.6l-3.9 1 1-3.9z"/>')
  };
})();
