/*
 * Ambren — link addresses and automatic sorting. Pure logic, no network.
 * Loaded as a plain <script> in the renderer (exposes window.PVLinks)
 * and via require() in Node.
 */
if (typeof module === 'object' && module.exports) require('./tongue');
(function (root, factory) {
  const links = factory();
  if (typeof module === 'object' && module.exports) module.exports = links;
  else root.PVLinks = links;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LINK_TYPES = [
    { id: 'ui', name: tr('UI & Components'), color: 'purple' },
    { id: 'animation', name: tr('Animation'), color: 'pink' },
    { id: 'design', name: tr('Design & Inspiration'), color: 'orange' },
    { id: 'icons', name: tr('Icons & Fonts'), color: 'yellow' },
    { id: 'repos', name: tr('Repositories'), color: 'indigo' },
    { id: 'ai', name: tr('AI Tools'), color: 'teal' },
    { id: 'dev', name: tr('Developer Tools'), color: 'blue' },
    { id: 'learning', name: tr('Learning'), color: 'green' },
    { id: 'other', name: tr('Other'), color: 'gray' }
  ];

  /* ---------- addresses ---------- */

  const IP4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

  /** A clean http(s) address, or null. Accepts addresses typed without "https://". */
  function normalizeUrl(text) {
    let s = typeof text === 'string' ? text.trim() : '';
    if (!s || s.length > 4000 || /\s/.test(s)) return null;
    if (!/^https?:\/\//i.test(s)) {
      // Another scheme (javascript:, file:, mailto:…). "localhost:3000" is a host and a port.
      if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) || s.startsWith('/')) return null;
      s = (/^(localhost|\d{1,3}(\.\d{1,3}){3})([:/?#]|$)/i.test(s) ? 'http://' : 'https://') + s;
    }
    let u;
    try {
      u = new URL(s);
    } catch {
      return null;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    const h = u.hostname;
    if (h !== 'localhost' && !h.startsWith('[') && !/[^.]\.[^.]/.test(h)) return null;
    return u.href;
  }

  /** Stricter than normalizeUrl: ordinary pasted text such as "notes.txt" isn't a link. */
  function pastedUrl(text) {
    const s = typeof text === 'string' ? text.trim() : '';
    return /^(https?:\/\/|www\.)/i.test(s) ? normalizeUrl(s) : null;
  }

  /**
   * Every address in a pasted list. When `loose`, words such as "lucide.dev" count too, as long as
   * nothing but addresses was pasted.
   */
  function findUrls(text, loose) {
    const s = typeof text === 'string' ? text.slice(0, 400000) : '';
    const words = s.split(/[\s,;]+/).filter(Boolean);
    let found = loose ? words.map(normalizeUrl) : [];
    if (!found.length || found.includes(null)) {
      found = (s.match(/(?:https?:\/\/|www\.)[^\s<>"'`|]+/gi) || []).map((u) => {
        let url = u.replace(/[.,;:!?\]}*_]+$/, '');
        // "(see https://a.dev)" ends with a bracket that isn't part of the address.
        let extra = url.split(')').length - url.split('(').length;
        let end = url.length;
        for (; extra > 0 && url[end - 1] === ')'; extra--) for (end--; '.,;:!?]'.includes(url[end - 1]); ) end--;
        url = url.slice(0, end);
        return normalizeUrl(url);
      });
    }
    const seen = new Set();
    return found.filter((u) => u && !seen.has(linkKey(u)) && seen.add(linkKey(u)));
  }

  /** The addresses when a list of links was pasted: two or more, and one on every line. */
  function pastedList(text) {
    const lines = (typeof text === 'string' ? text : '').split(/\r?\n/).filter((l) => l.trim());
    if (!lines.every((l) => /(https?:\/\/|www\.)\S/i.test(l))) return [];
    const urls = findUrls(text);
    return urls.length > 1 ? urls : [];
  }

  function parse(url) {
    try {
      return new URL(url);
    } catch {
      return null;
    }
  }

  function hostOf(url) {
    const u = parse(url);
    return u ? u.host.replace(/^www\./, '') : '';
  }

  /** Two addresses with the same key are the same page. */
  function linkKey(url) {
    const u = parse(url);
    return u ? hostOf(url) + u.pathname.replace(/\/+$/, '') + u.search + u.hash : '';
  }

  /** False for this computer and private networks, which the app never visits by itself. */
  function isPublicUrl(url) {
    const u = parse(url);
    if (!u || (u.protocol !== 'http:' && u.protocol !== 'https:')) return false;
    const h = u.hostname.toLowerCase().replace(/\.$/, '');
    if (h.startsWith('[')) return false; // literal IPv6 addresses are never ordinary websites
    if (h === 'localhost' || /\.(localhost|local|internal|lan|home|arpa)$/.test(h) || !h.includes('.')) return false;
    if (IP4_RE.test(h)) {
      const [a, b] = h.split('.').map(Number);
      if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
      if ((a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168)) return false;
    }
    return true;
  }

  const REPO_HOSTS = ['github.com', 'gitlab.com', 'bitbucket.org', 'codeberg.org'];
  const NOT_OWNERS = /^(about|apps|blog|collections|customer-stories|docs|enterprise|explore|features|login|marketplace|orgs|pricing|search|settings|signup|solutions|sponsors|topics|trending|users)$/i;

  function repoName(url) {
    const u = parse(url);
    if (!u || !REPO_HOSTS.includes(hostOf(url))) return '';
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length < 2 || NOT_OWNERS.test(parts[0])) return '';
    return `${parts[0]}/${parts[1].replace(/\.git$/, '')}`;
  }

  function isRepoUrl(url) {
    return !!repoName(url);
  }

  const GENERIC_TITLE = /^(home|home ?page|index|welcome|untitled|main)$/i;

  /** A page's own title, tidied. Homepages often append a slogan: "Uiverse | The Largest Library…". */
  function pageTitle(title, url) {
    const s = (typeof title === 'string' ? title : '').trim();
    const parts = s.split(/\s+[|\-–—·•»:]\s+/).filter((x) => x && !GENERIC_TITLE.test(x));
    if (!parts.length) return '';
    const u = parse(url);
    const isHome = !!u && u.pathname === '/';
    return (isHome ? parts[0] : s).slice(0, 200);
  }

  /** The best title an address alone can give: "owner/repo", "Uiverse", or the address itself. */
  function titleFromUrl(url) {
    const repo = repoName(url);
    if (repo) return repo;
    const host = hostOf(url);
    const path = parse(url) ? parse(url).pathname.replace(/\/+$/, '') : '';
    if (path) return (host + path).slice(0, 80);
    const labels = host.split('.');
    if (labels.length !== 2) return host;
    return labels[0][0].toUpperCase() + labels[0].slice(1);
  }

  /* ---------- sorting ---------- */

  const KNOWN = {
    ui: 'uiverse.io ui.shadcn.com shadcn.com 21st.dev magicui.design ui.aceternity.com aceternity.com reactbits.dev daisyui.com flowbite.com headlessui.com radix-ui.com mui.com chakra-ui.com mantine.dev ant.design heroui.com nextui.org tailwindui.com hyperui.dev preline.co park-ui.com ark-ui.com originui.com cult-ui.com kokonutui.com primereact.org getbootstrap.com storybook.js.org component.gallery',
    animation: 'gsap.com greensock.com motion.dev framer.com/motion animejs.com lottiefiles.com rive.app animista.net animate.style threejs.org spline.design theatrejs.com lenis.dev barba.js.org easings.net',
    design: 'dribbble.com behance.net awwwards.com mobbin.com godly.website land-book.com lapa.ninja siteinspire.com pinterest.com figma.com framer.com refero.design saaslandingpage.com screenlane.com pageflows.com httpster.net minimal.gallery coolors.co colorhunt.co realtimecolors.com color.adobe.com unsplash.com pexels.com canva.com cosmos.so',
    icons: 'fonts.google.com lucide.dev heroicons.com fontawesome.com phosphoricons.com tabler.io/icons iconify.design icones.js.org flaticon.com simpleicons.org feathericons.com iconoir.com svgrepo.com fontshare.com dafont.com fontsquirrel.com fontsource.org rsms.me/inter icons8.com thenounproject.com fonts.adobe.com',
    ai: 'chatgpt.com openai.com claude.ai anthropic.com gemini.google.com aistudio.google.com perplexity.ai huggingface.co midjourney.com replicate.com ollama.com v0.dev v0.app lovable.dev bolt.new cursor.com runwayml.com elevenlabs.io suno.com openrouter.ai langchain.com civitai.com poe.com grok.com mistral.ai',
    dev: 'vercel.com netlify.com supabase.com firebase.google.com npmjs.com pypi.org codepen.io codesandbox.io stackblitz.com jsfiddle.net regex101.com caniuse.com postman.com docker.com cloudflare.com railway.app render.com stackoverflow.com vite.dev bundlephobia.com transform.tools jsonformatter.org electronjs.org nodejs.org tailwindcss.com react.dev nextjs.org',
    learning: 'developer.mozilla.org w3schools.com freecodecamp.org udemy.com coursera.org khanacademy.org css-tricks.com web.dev javascript.info roadmap.sh frontendmentor.io egghead.io scrimba.com edx.org codecademy.com youtube.com youtu.be dev.to medium.com smashingmagazine.com wikipedia.org theodinproject.com'
  };
  const KNOWN_LIST = [];
  for (const type of Object.keys(KNOWN)) {
    for (const entry of KNOWN[type].split(' ')) {
      const i = entry.indexOf('/');
      KNOWN_LIST.push({ type, host: i < 0 ? entry : entry.slice(0, i), path: i < 0 ? '' : entry.slice(i) });
    }
  }
  // The most specific entry wins: fonts.google.com before google.com, framer.com/motion before framer.com.
  KNOWN_LIST.sort((a, b) => b.host.length + b.path.length - (a.host.length + a.path.length));

  function knownType(url) {
    const u = parse(url);
    const host = hostOf(url);
    const hit = KNOWN_LIST.find(
      (k) =>
        (host === k.host || host.endsWith('.' + k.host)) &&
        (!k.path || u.pathname === k.path || u.pathname.startsWith(k.path + '/'))
    );
    return hit ? hit.type : null;
  }

  // Sites where one page says nothing about the next, so a choice made for one isn't reused.
  const SHARED = REPO_HOSTS.concat(
    'youtube.com youtu.be medium.com dev.to reddit.com x.com twitter.com huggingface.co codepen.io npmjs.com docs.google.com drive.google.com notion.so notion.site figma.com producthunt.com vercel.app netlify.app github.io pages.dev linkedin.com gist.github.com'.split(' ')
  );

  function isSharedHost(host) {
    return SHARED.some((h) => host === h || host.endsWith('.' + h));
  }

  // [pattern, weight]. Checked against the title (x3), address (x2) and description (x1).
  const WORDS = {
    ui: [
      [/\b(ui|user interface) (components?|elements?|kits?|library|blocks?)\b/, 3],
      [/\bcomponents?\b/, 2],
      [/\b(design system|component library|tailwind|shadcn|buttons?|templates?)\b/, 1],
      [/\bui\b/, 1]
    ],
    animation: [
      [/\b(animations?|animated|animate|animating)\b/, 2],
      [/\b(motion|transitions?|easing|lottie|webgl|shaders?|parallax|gsap|3d)\b/, 1]
    ],
    design: [
      [/\b(inspiration|showcase|mood ?boards?|colou?r palettes?|palettes?|gradients?|landing pages?)\b/, 2],
      [/\b(design|designers?|designs|ux|gallery|mockups?|colou?rs?|illustrations?|photos?|wallpapers?)\b/, 1]
    ],
    icons: [
      [/\b(icons?|fonts?|typefaces?|typography|iconography|glyphs?)\b/, 2],
      [/\b(svgs?|emojis?|logos?)\b/, 1]
    ],
    repos: [[/\b(git repository|source code repository)\b/, 2]],
    ai: [
      [/\b(ai|a\.i\.|artificial intelligence|llms?|gpt|chatbots?|machine learning|prompts?)\b/, 2],
      [/\b(agents?|models?|neural|generative)\b/, 1]
    ],
    dev: [
      [/\b(api|apis|sdk|cli|developers?|framework|hosting|database|deploy(ment)?|debug(ger)?|devtools?|backend)\b/, 1.5],
      [/\b(code|coding|javascript|typescript|python|css|html|json|regex|libraries|library|converter|formatter|generator|open.source|tools?)\b/, 1]
    ],
    learning: [
      [/\b(tutorials?|courses?|learn|learning|lessons?|guides?|bootcamp)\b/, 2],
      [/\b(documentation|docs|how to|blog|articles?|handbook|cheat ?sheets?)\b/, 1]
    ]
  };

  /**
   * Picks a type for a link. A type the user chose for another page of the same site wins,
   * then repositories, then well-known sites, then the words on the page.
   */
  function classifyLink(info, links) {
    const url = info.url;
    const host = hostOf(url);
    if (!isSharedHost(host)) {
      const taught = (links || [])
        .filter((l) => l.kind === 'link' && l.typeLocked && !l.deletedAt && l.url !== url && hostOf(l.url) === host)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (taught) return taught.linkType;
    }
    if (isRepoUrl(url)) return 'repos';
    const known = knownType(url);
    if (known) return known;

    const u = parse(url);
    const texts = [
      [String(info.title || '').toLowerCase(), 3],
      [u ? (host + ' ' + u.pathname).toLowerCase().replace(/[-_./]+/g, ' ') : '', 2],
      [String(info.description || '').toLowerCase(), 1]
    ];
    let best = 'other';
    let bestScore = 1.5; // one weak word in a description isn't enough
    for (const t of LINK_TYPES) {
      let score = 0;
      for (const [re, weight] of WORDS[t.id] || []) {
        for (const [text, factor] of texts) if (re.test(text)) score += weight * factor;
      }
      if (score > bestScore) {
        best = t.id;
        bestScore = score;
      }
    }
    return best;
  }

  return { LINK_TYPES, normalizeUrl, pastedUrl, pastedList, findUrls, hostOf, linkKey, isPublicUrl, isRepoUrl, pageTitle, titleFromUrl, classifyLink };
});
