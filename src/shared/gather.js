/*
 * Turns text files into tidy prompts and links: finds out how many prompts are in a file, gives each
 * a title, a category and tags, and cleans up the text. Everything happens on this computer, with
 * rules, so the user checks the result before it's added.
 * Loaded as a plain <script> in the renderer (exposes window.PVGather) and via require() in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lib'), require('./links'));
  else root.PVGather = factory(root.PV, root.PVLinks);
})(typeof self !== 'undefined' ? self : this, function (PV, Links) {
  'use strict';

  const MOST = 500; // from one file

  /* What each ready-made category is about. Words count once each; longer matches say more. */
  const TOPICS = {
    coding: /(?<![\p{L}\p{N}_])(code|coding|bugs?|debug|function|api|sql|python|javascript|typescript|react|css|html|regex|refactor|unit tests?|pull request|commit|repository|database|developer|software|engineer|programming|script|terminal|docker|backend|frontend|compile|stack trace|código|programa(?:r|ción)|depurar|función|base de datos)(?![\p{L}\p{N}_])/giu,
    writing: /(?<![\p{L}\p{N}_])(write|rewrite|essay|blog|article|story|tone|paragraph|grammar|proofread|edit(?:or)?|draft|headline|newsletter|copywriter|copywriting|novel|poem|caption|script for|summarize|voice|escrib[ea]|escribir|reescrib[ea]|artículo|historia|cuento|tono|párrafos?|gramática|corrige|borrador|titular|poema)(?![\p{L}\p{N}_])/giu,
    school: /(?<![\p{L}\p{N}_])(study|student|teacher|exam|homework|lesson|flashcards?|quiz|explain|learn(?:ing)?|course|essay question|math|physics|chemistry|biology|history|thesis|professor|tutor|estudi(?:o|ar|ante)|profesora?|examen|deberes|lección|tarjetas|explica(?:me)?|explíca(?:me|lo)|aprend(?:er|o)|curso|matemáticas|física|química|biología|tesis)(?![\p{L}\p{N}_])/giu,
    work: /(?<![\p{L}\p{N}_])(email|meeting|client|customer|manager|project plan|report|presentation|slides|agenda|stakeholders?|budget|marketing|sales|strategy|business|proposal|invoice|resume|cover letter|linkedin|interview|correo|reunión|clientes?|informe|presentación|presupuesto|ventas|estrategia|negocio|empresa|propuesta|factura|currículum|entrevista)(?![\p{L}\p{N}_])/giu,
    images: /(?<![\p{L}\p{N}_])(photo(?:graph|realistic)?|illustration|midjourney|dall-?e|stable diffusion|render|cinematic|lighting|lens|bokeh|portrait of|4k|8k|aspect ratio|--ar|watercolor|concept art|logo|aesthetic|camera angle|image of|foto(?:grafía)?|ilustración|acuarela|iluminación|imagen de|retrato de)(?![\p{L}\p{N}_])/giu,
    ideas: /(?<![\p{L}\p{N}_])(brainstorm|ideas?|creative|imagine|what if|name(?:s)? for|inspiration|invent|lluvia de ideas|creativ[oa]s?|imagina|nombres? para|inspiración|inventa)(?![\p{L}\p{N}_])/giu,
    skills: /(?<![\p{L}\p{N}_])(for this conversation|act as|you are an?|your role|always respond|from now on|system prompt|persona|skill|en esta conversación|actúa como|eres una?|tu rol|responde siempre|a partir de ahora)(?![\p{L}\p{N}_])/giu,
    life: /(?<![\p{L}\p{N}_])(recipe|meal|workout|exercise|travel|trip|itinerary|gift|habit|routine|health|sleep|garden|shopping|receta|comida|cena|ejercicio|viaj(?:e|ar)|regalo|hábito|rutina|salud|dormir|jardín|compras)(?![\p{L}\p{N}_])/giu
  };
  // What a category may be called when it isn't one of the ready-made ones.
  const NAMES = { coding: /cod(e|ing)|program|dev|script|código/i, writing: /writ|blog|content|copy|escrib|escrit/i, school: /school|study|learn|university|college|estudi|aprend|escuela|universidad/i, work: /work|business|job|office|client|trabajo|negocio|empresa|oficina/i, images: /image|photo|art|design|midjourney|picture|imagen|imágenes|diseño/i, ideas: /idea|brainstorm|creativ/i, skills: /skill|role|persona|agent|habilidad/i, life: /life|personal|home|private|vida|casa/i };

  /** The topics a text is about, best first: [{ id, score }]. */
  function topicsOf(text) {
    return Object.entries(TOPICS)
      .map(([id, re]) => ({ id, score: new Set((text.match(re) || []).map((w) => w.toLowerCase())).size }))
      .filter((t) => t.score)
      .sort((a, b) => b.score - a.score);
  }

  /** The category that fits best, or null. The words of a category's own name count too. */
  function categoryFor(text, categories) {
    const topics = topicsOf(text);
    const lower = text.toLowerCase();
    const score = (c) => {
      const topic = topics.find((t) => NAMES[t.id].test(c.name));
      const named = c.name.length > 2 && new RegExp(`(?<![\\p{L}\\p{N}])${c.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(lower);
      return (topic ? topic.score : 0) + (named ? 1.5 : 0);
    };
    const best = categories.map((c) => ({ c, n: score(c) })).sort((a, b) => b.n - a.n)[0];
    return best && best.n > 0 ? best.c : null;
  }

  /* ---------- cleaning ---------- */

  /** Even line ends, no stray spaces, no towers of empty lines. Code keeps its own. */
  function tidy(text, gap = 1) {
    const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[\u200B\u2060]/g, '').replace(/\u00A0/g, ' ').split('\n');
    let code = false;
    let empty = 0;
    const out = [];
    for (const line of lines) {
      if (/^\s*(```|~~~)/.test(line)) code = !code;
      const l = code ? line : line.replace(/\s+$/, '');
      empty = l.trim() ? 0 : empty + 1;
      if (code || empty <= gap) out.push(l);
    }
    return out.join('\n').trim();
  }

  /** "[INSERT TOPIC]", "[your name]" and "<TOPIC>" become blanks that the app asks for. */
  function makeBlanks(text) {
    const name = (s) => s.replace(/^(?:insert|enter|add|put|type|paste|fill in|your|the)\s+(?:your\s+|the\s+|a\s+)?/i, '').replace(/\s+here$/i, '').replace(/[_\s]+/g, ' ').trim().toLowerCase();
    return text
      .split(/(```[\s\S]*?```|`[^`\n]*`)/)
      .map((part, i) => {
        if (i % 2) return part;
        return part.replace(/\[([^\][\n{}]{2,40})\](?![(\[:])|<([A-Z][A-Z0-9 _-]{2,40})>/g, (all, a, b) => {
          const words = a || b;
          const meant = /^(?:insert|enter|add|put|type|paste|fill in|your)\s/i.test(words) || (/^[A-Z][A-Z0-9 _/-]+$/.test(words) && /[A-Z]{3}/.test(words));
          return meant && name(words) ? `{{${name(words)}}}` : all;
        });
      })
      .join('');
  }

  /* ---------- taking a file apart ---------- */

  // Headings such as these are parts of one prompt, not prompts of their own.
  const PART = /^(?:the\s+)?(?:role|persona|task|tasks|goal|goals|objective|context|background|instructions?|rules?|constraints?|format|output|output format|input|inputs|examples?|steps?|process|tone|style|audience|requirements?|notes?|response|guidelines|what to|how to|before you|after|do|don.?t|code|text|variables|overview|introduction|summary|usage|when to use.*|checklist)\b/i;

  const heading = (line) => {
    const m = /^(#{1,4})\s+(.+?)\s*#*$/.exec(line);
    return m ? { level: m[1].length, name: m[2].replace(/[*_`]/g, '').trim() } : null;
  };

  function front(text) {
    const m = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text);
    if (!m || !/^[\w-]+:/m.test(m[1])) return null;
    const get = (key) => {
      const v = new RegExp(`^${key}:[ \\t]*(.+)$`, 'mi').exec(m[1]);
      return v ? v[1].trim().replace(/^["'[]+|["'\]]+$/g, '') : '';
    };
    return { title: get('title') || get('name'), tags: get('tags').split(/[,\s]+/).map((t) => t.replace(/["'#]/g, '')).filter(Boolean), body: text.slice(m[0].length), all: text };
  }

  /** Cuts a text where a line does; the lines that cut are returned by cut() as { title, keep }. */
  function cutAt(text, cut) {
    const parts = [];
    let now = { title: '', lines: [] };
    let code = false;
    for (const line of text.split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) code = !code;
      const c = !code && cut(line);
      if (c) {
        parts.push(now);
        now = { title: c.title || '', lines: [], started: true };
      } else now.lines.push(line);
    }
    parts.push(now);
    return parts.map((p) => ({ title: p.title, text: p.lines.join('\n').trim(), started: !!p.started })).filter((p) => p.text);
  }

  const START = /^(?:you are|act as|write|rewrite|create|generate|explain|summari[sz]e|give me|help me|i want you|i need|can you|please|make|analy[sz]e|translate|list|imagine|pretend|review|suggest|describe|design|turn|plan|brainstorm|compare|find|teach|draft|improve|fix)\b/i;

  /** The prompts in a text: [{ title, text }]. One prompt with several headings stays one. */
  function split(text) {
    // Lines of dashes between them
    const ruled = cutAt(text, (l) => /^\s*(?:-{3,}|={3,}|\*{3,}|_{3,}|#{5,}|~{4,})\s*$/.test(l) && {});
    if (ruled.length > 1) return ruled.flatMap((p) => { const inner = split(p.text); return inner.length > 1 ? inner : [named(p)]; });

    // "Prompt 1: …"
    const numbered = cutAt(text, (l) => {
      const m = /^[\s#*]*prompt\s*(?:#|no\.?)?\s*\d+\s*[:.)\-–—]*\s*\**\s*(.*?)\**\s*$/i.exec(l);
      return m && { title: m[1] };
    });
    if (numbered.filter((p) => p.started).length > 1) return numbered.map(named);

    // A heading above each
    const heads = [];
    cutAt(text, (l) => { const h = heading(l); if (h) heads.push(h); return null; });
    for (const level of [1, 2, 3, 4]) {
      const own = heads.filter((h) => h.level === level);
      if (own.length < 2) continue;
      if (own.filter((h) => PART.test(h.name)).length * 3 >= own.length) break;
      const parts = cutAt(text, (l) => { const h = heading(l); return h && h.level === level && { title: h.name }; });
      // What's above the first one belongs to the file, when it's only its name.
      const all = parts.filter((p) => p.started || (p.text.length > 60 && !heading(p.text.split('\n')[0])));
      if (all.length > 1) return all.map(named);
      break;
    }

    // A numbered list of whole prompts
    const lines = text.split('\n').filter((l) => l.trim());
    const items = lines.map((l) => /^\s*(?:\d{1,3}[.)]|[-*•])\s+["“]?(.+?)["”]?\s*$/.exec(l));
    if (lines.length > 2 && items.every(Boolean) && items.filter((m) => START.test(m[1]) && m[1].length > 25).length >= items.length * 0.7) return items.map((m) => ({ title: '', text: m[1] }));

    // Two or more empty lines between them
    const far = text.split(/\n{3,}/).map((t) => t.trim()).filter(Boolean);
    if (far.length > 1 && far.filter((t) => t.length > 25).length >= far.length * 0.8 && far.filter((t) => START.test(t.split('\n').find((l) => !heading(l)) || '')).length >= far.length * 0.5) return far.map((t) => named({ title: '', text: t }));

    return [named({ title: '', text })];
  }

  /** A short first line above the rest is the name of a prompt. */
  function named({ title, text }) {
    if (title) return { title, text };
    const [first, ...rest] = text.split('\n');
    const below = rest.join('\n').trim();
    const h = heading(first);
    if (h && below && !PART.test(h.name)) return { title: h.name, text: below };
    const plain = first.replace(/^\*\*(.+?)\*\*:?$/, '$1').replace(/^title:\s*/i, '').trim();
    const looks = plain.length <= 60 && plain.split(/\s+/).length <= 9 && !/[.!?,;{]$|\{\{/.test(plain) && !START.test(plain) && !PART.test(plain) && !/^[-*•\d]/.test(plain);
    if (below.length > 30 && looks && (rest[0].trim() === '' || plain !== first || /:$/.test(plain))) return { title: plain.replace(/:$/, ''), text: below };
    return { title: '', text };
  }

  const nameOf = (file) => file.replace(/^.*[\\/]/, '').replace(/\.(md|markdown|txt|text|prompt)$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const vague = /^(?:untitled|new text document|notes?|prompts?|text|readme|skill|my prompts?|document|file|temp|test|links?|bookmarks?)\s*\(?\d*\)?$/i;
  const same = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();

  /**
   * files: [{ name, text, whole }]; `whole` keeps a file as one prompt. Returns what could be added:
   * [{ file, kind: 'prompt', title, content, tags, categoryId, topic, known }] and { file, kind: 'link', url, known }.
   * `known` means the library has it already. `topic` is the ready-made category that would fit when
   * none of yours does.
   */
  function gather(files, lib) {
    const seen = new Set(lib.prompts.filter((p) => !p.deletedAt && !PV.isLink(p)).map((p) => same(p.content)));
    const links = new Set(lib.prompts.filter((p) => !p.deletedAt && PV.isLink(p)).map((p) => Links.linkKey(p.url)));
    const out = [];
    files.forEach((file, n) => {
      const text = tidy(String(file.text || '').slice(0, 2e6), 2); // wide gaps may separate prompts
      if (!text) return;
      const head = front(text);
      const lines = text.split('\n').filter((l) => l.trim());
      const urls = lines.every((l) => /(?:https?:\/\/|www\.)\S/i.test(l) && l.replace(/\S*(?:https?:\/\/|www\.)\S+/gi, '').trim().length < 90) ? Links.findUrls(text) : [];
      if (urls.length && !file.whole) {
        urls.slice(0, MOST).forEach((url) => {
          out.push({ file: n, kind: 'link', url, known: links.has(Links.linkKey(url)) });
          links.add(Links.linkKey(url));
        });
        return;
      }
      const parts = file.whole || head ? [head ? { title: head.title, text: head.all } : named({ title: '', text })] : split(text);
      const called = nameOf(file.name || '');
      parts.slice(0, MOST).forEach((p) => {
        const content = head ? p.text : makeBlanks(tidy(p.text));
        const good = called && !vague.test(called);
        const title = (p.title || (parts.length === 1 && good ? called : '') || PV.suggestTitle(content) || called).replace(/[*_`#]/g, '').trim().slice(0, 80);
        const cat = categoryFor(`${title}\n${parts.length > 1 && good ? called : ''}\n${content}`, lib.categories);
        out.push({ file: n, kind: 'prompt', title: title && title[0].toUpperCase() + title.slice(1), content, tags: head ? PV.uniqueTags(head.tags) : [], categoryId: cat ? cat.id : null, topic: cat ? null : (topicsOf(`${title}\n${content}`)[0] || { id: null }).id, known: seen.has(same(content)) });
        seen.add(same(content));
      });
    });
    return out;
  }

  return { gather, split, tidy, makeBlanks, categoryFor, topicsOf };
});
