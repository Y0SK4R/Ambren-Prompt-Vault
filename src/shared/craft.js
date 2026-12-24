/*
 * Help with writing a good prompt: what could be better in it, texts to insert, tags that fit, and the
 * text in other forms for copying. Ordinary rules, nothing leaves the device.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lib'), require('./writing'));
  else root.PVCraft = factory(root.PV, root.PVWriting);
})(typeof self !== 'undefined' ? self : this, function (PV, W) {
  'use strict';

  /* ---------- texts to insert ---------- */

  const ROLES = [
    'You are an experienced editor who makes texts clear and lively without changing their meaning.',
    'You are a patient teacher who explains things step by step, with everyday examples.',
    'You are a senior software engineer who writes simple, well-tested code.',
    'You are a marketing expert who knows what makes people stop and read.',
    'You are a careful researcher who separates facts from opinions and says when you aren’t sure.',
    'You are a critical reviewer who points out weak spots, the most important first.',
    'You are a creative partner who comes up with surprising ideas.',
    'You are a translator who keeps the tone and meaning of the original.'
  ].map((text) => ({ name: /who/.test(text) ? text.slice(8, text.indexOf(' who')).replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase()) : text, text }));

  const FORMATS = [
    ['Five bullets', 'Answer in 5 short bullet points.'],
    ['Table', 'Answer as a table.'],
    ['Steps', 'Answer as numbered steps, one action per step.'],
    ['One paragraph', 'Answer in one paragraph of at most 100 words.'],
    ['Short, then more', 'Start with a one-sentence answer, then explain it.'],
    ['Pros and cons', 'Answer with a list of pros, a list of cons, and your advice.'],
    ['Only the result', 'Give only the result, without an introduction or explanation.'],
    ['JSON', 'Answer with valid JSON only.']
  ].map(([name, text]) => ({ name, text }));

  const DO_DONT = 'Do:\n✓ \n✓ \n\nDon’t:\n✗ \n✗ ';
  const SYMBOLS = ['→', '←', '↑', '↓', '⇒', '•', '–', '—', '…', '✓', '✗', '★', '×', '÷', '±', '≈', '≠', '≤', '≥', '°', '€', '£', '©', '™'];

  /* ---------- what could be better ---------- */

  const hidden = (s) => s.replace(/[^\n]/g, '\0');
  /** Without code, private comments and blanks: the same length, so that places stay the same. */
  function wordsOf(text) {
    let at = 0;
    const open = PV.splitComments(text).map((c) => (c.comment ? hidden(c.text) : c.text)).join('');
    return W.mask(open).replace(/\{\{[^{}\n]+\}\}/g, (m) => ((at += m.length), hidden(m)));
  }

  // "Don't just list them" and "the very first" mean something else without that word.
  const FILLER = /(?<!\b(?:not|no|never|cannot|the|a|an|this|that)\s)(?<!n['’]t\s)\b(?:very|really|just|basically|actually|simply|quite|literally|totally|absolutely|definitely|certainly|honestly|obviously|in order to)\b(?! as\b)/gi;
  const TWICE = /(?<![\p{L}\p{N}'’-])([\p{L}'’]+)([ \t]+)\1(?![\p{L}\p{N}'’-])/giu;
  const TWICE_IS_FINE = /^(?:that|had|is|bye|no|ha|so|very|really)$/i;
  const VAGUE = {
    'good|great|nice|better|best': 'In what way? Say what makes it good.',
    'interesting|cool|amazing|awesome': 'Interesting for whom, and why?',
    'something|stuff|things?|anything': 'What exactly? Name it.',
    'some|several|various|many|a few|a lot of': 'How many?',
    'short|brief|long|detailed': 'How long? Give a number of words or sentences.',
    'soon|recent|recently': 'Since or until when?',
    'etc|and so on': 'What else belongs to it?',
    'professional|modern|engaging': 'What does that look like? Add an example.'
  };
  const VAGUE_ALL = new RegExp(`\\b(?:${Object.keys(VAGUE).join('|')})\\b`, 'gi');
  const askAbout = (word) => VAGUE[Object.keys(VAGUE).find((k) => new RegExp(`^(?:${k})$`, 'i').test(word))];

  /** `leave` are words to leave alone. What the check panel underlines: [{ kind: 'filler' | 'twice' | 'vague', from, to, word, ask }], in order. */
  function weak(text, leave = []) {
    const s = wordsOf(text);
    const all = [];
    for (const m of s.matchAll(FILLER)) all.push({ kind: 'filler', from: m.index, to: m.index + m[0].length, word: m[0] });
    for (const m of s.matchAll(TWICE)) if (!TWICE_IS_FINE.test(m[1])) all.push({ kind: 'twice', from: m.index + m[1].length + m[2].length, to: m.index + m[0].length, word: m[1] });
    for (const m of s.matchAll(VAGUE_ALL)) all.push({ kind: 'vague', from: m.index, to: m.index + m[0].length, word: m[0], ask: askAbout(m[0]) });
    all.sort((a, b) => a.from - b.from || b.to - a.to);
    let end = 0;
    return all.filter((x) => x.from >= end && !(x.kind !== 'twice' && leave.includes(x.word.toLowerCase())) && (end = x.to));
  }

  /** The text without the words of one kind. Sentences keep their capital letter, and spaces don't double. */
  function takeOut(text, kind, leave) {
    let out = '';
    let last = 0;
    let raise = false;
    const add = (part) => {
      if (raise && part) {
        part = part[0].toUpperCase() + part.slice(1);
        raise = false;
      }
      out += part;
    };
    for (const w of weak(text, leave).filter((x) => x.kind === kind)) {
      add(text.slice(last, w.from));
      last = w.to;
      if (/^in order to$/i.test(w.word)) {
        add(w.word[0] === 'I' ? 'To' : 'to');
        continue;
      }
      if (/^[A-Z]/.test(text.slice(w.from, w.to)) && kind === 'filler') raise = true;
      if (text[last] === ',' && /(?:^|[\s\0])$/.test(out)) last++; // "Honestly, …"
      if (/[ \t]/.test(text[last] || '') && (!out || /\s$/.test(out))) last++;
      else if (/[ \t]$/.test(out) && !/[\p{L}\p{N}{]/u.test(text[last] || '')) out = out.replace(/,?[ \t]$/, ''); // "…, really."
    }
    add(text.slice(last));
    return out;
  }

  const COMMON = new Set('about above after again also always another answer because been before being below between both could does doing down each every from give have having here into like list make more most must need only other over prompt same should show some such text than that their them then there these they this those through under until using very want were what when where which while will with without word words would write your yours'.split(' '));

  /** Words used so often that another one may read better: [{ word, n }]. */
  function often(text) {
    const words = wordsOf(text).toLowerCase().match(/(?<![\p{L}\p{N}])\p{L}{4,}/gu) || [];
    const counts = new Map();
    words.forEach((w) => COMMON.has(w) || counts.set(w, (counts.get(w) || 0) + 1));
    return [...counts].filter(([, n]) => n >= 5 && n / words.length > 0.02).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([word, n]) => ({ word, n }));
  }

  const PARTS = [
    { id: 'role', name: 'A role', about: 'Who should the chatbot be?', line: 'You are an experienced {{role}}.', top: true, has: /\b(?:you are|you['’]re|you will be|act as|behave as|pretend to be|imagine you)\b|^#* *role\b/im },
    { id: 'task', name: 'A task', about: 'What should it do?', line: 'Your task is to {{task}}.', has: /\b(?:your (?:task|job|goal)|i (?:want|need|would like)|i['’]d like|help me|can you|could you)\b|(?:^|[.!?:]\s+|^[-*#\d.) ]+)(?:please )?(?:write|explain|summari[sz]e|rewrite|create|make|list|review|translate|compare|describe|analy[sz]e|find|give|turn|generate|draft|plan|suggest|improve|fix|check|brainstorm|design|build|answer|ask|tell|show|convert|extract|outline|edit|use)\b/im },
    { id: 'context', name: 'Context', about: 'What should it know?', line: 'Context: {{context | who it’s for and what it’s about}}', has: /\b(?:context|background|audience|because|i['’]m|i am|we['’]re|we are|my|our)\b|\{\{|below\b/i },
    { id: 'format', name: 'A format', about: 'What should the answer look like?', line: 'Answer in {{format}}.', has: /\b(?:format|bullets?|table|lists?|json|csv|markdown|html|paragraphs?|sentences?|words|steps?|headings?|lines?|one[- ]liner)\b/i },
    { id: 'example', name: 'An example', about: 'What does a good answer look like?', line: 'Example: {{example}}', has: /\b(?:examples?|e\.g\.|for instance|such as|like this|sample)\b/i }
  ];
  /** The parts of a strong prompt: [{ id, name, about, line, top, there }]. */
  const strong = (text) => {
    const plain = PV.stripComments(text);
    return PARTS.map(({ has, ...p }) => ({ ...p, there: has.test(plain) }));
  };

  /** Is it longer than its goal? `limit` is { n, by }. */
  const tooLong = (text, limit) => !!limit && PV.textStats(text)[limit.by] > limit.n;

  /* ---------- tags ---------- */

  /** Tags that may fit: first those in use whose words are in the text, then words it comes back to. */
  function tagIdeas(lib, p, most = 4) {
    const text = PV.plainText([p.title, PV.pageText(p)].join('\n')).toLowerCase();
    if (text.trim().length < 30) return [];
    const has = new Set(p.tags.map((t) => t.toLowerCase()));
    const safe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const inUse = PV.allTags(lib)
      .filter((t) => !has.has(t.name.toLowerCase()) && text.includes(t.name.toLowerCase()) && new RegExp(`(?<![\\p{L}\\p{N}])${safe(t.name.toLowerCase())}(?![\\p{L}\\p{N}])`, 'u').test(text))
      .sort((a, b) => b.count - a.count)
      .map((t) => t.name);
    const counts = new Map();
    (wordsOf(text).match(/(?<![\p{L}\p{N}])\p{L}{5,20}(?![\p{L}\p{N}])/gu) || []).forEach((w) => COMMON.has(w) || counts.set(w, (counts.get(w) || 0) + 1));
    const words = [...counts].filter(([w, n]) => n >= 3 && !has.has(w)).sort((a, b) => b[1] - a[1]).map(([w]) => w);
    return [...new Set([...inUse, ...words])].slice(0, most);
  }

  /* ---------- the text in other forms ---------- */

  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const ITEM = /^([ \t]*)(?:([-*+•✓✗])|(\d{1,3})[.)])[ \t]+(?:\[([ xX])\] )?(.*)$/;

  function inline(text) {
    const kept = [];
    const keep = (html) => `\u0001${kept.push(html) - 1}\u0001`;
    return esc(text)
      .replace(/`([^`]+)`/g, (_, c) => keep(`<code>${c}</code>`))
      .replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, (_, t, url) => keep(`<a href="${url}">`) + t + keep('</a>'))
      .replace(/\*\*(?=\S)([^*]+?)(?<=\S)\*\*/g, '<strong>$1</strong>')
      .replace(/(?<![\w*])\*(?=[^\s*])([^*]+?)(?<=[^\s*])\*(?![\w*])/g, '<em>$1</em>')
      .replace(/(?<!\w)_(?=[^\s_])([^_]+?)(?<=[^\s_])_(?!\w)/g, '<em>$1</em>')
      .replace(/\u0001(\d+)\u0001/g, (_, i) => kept[i]);
  }

  /** Markdown as simple HTML, so that headings and lists stay when it's pasted into a document or an email. */
  function toHtml(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    let html = '';
    let plain = [];
    const lists = []; // the ones that are open: { tag, indent }
    const flush = () => {
      if (plain.length) html += `<p>${plain.map(inline).join('<br>')}</p>`;
      plain = [];
    };
    const closeLists = (until = -1) => {
      while (lists.length && lists[lists.length - 1].indent > until) html += `</li></${lists.pop().tag}>`;
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const fence = /^\s{0,3}(```|~~~)/.exec(line);
      const head = /^(#{1,6})[ \t]+(.+?)[ \t#]*$/.exec(line);
      const item = ITEM.exec(line);
      if (fence) {
        flush();
        closeLists();
        const code = [];
        while (++i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i]);
        html += `<pre><code>${esc(code.join('\n'))}</code></pre>`;
      } else if (W.isRow(line) && W.isRule(lines[i + 1] || '')) {
        flush();
        closeLists();
        html += `<table border="1"><thead><tr>${W.cells(line).map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>`;
        for (i += 2; i < lines.length && W.isRow(lines[i]); i++) html += `<tr>${W.cells(lines[i]).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`;
        html += '</tbody></table>';
        i--;
      } else if (head) {
        flush();
        closeLists();
        html += `<h${head[1].length}>${inline(head[2])}</h${head[1].length}>`;
      } else if (item) {
        flush();
        const indent = item[1].replace(/\t/g, '    ').length;
        const tag = item[3] ? 'ol' : 'ul';
        closeLists(indent);
        const last = lists[lists.length - 1];
        if (last && last.indent === indent && last.tag === tag) html += '</li><li>';
        else {
          if (last && last.indent === indent) closeLists(indent - 1);
          html += `<${tag}${item[3] && item[3] !== '1' ? ` start="${Number(item[3])}"` : ''}><li>`;
          lists.push({ tag, indent });
        }
        const sign = item[4] ? (item[4] === ' ' ? '☐ ' : '☑ ') : /[✓✗]/.test(item[2] || '') ? `${item[2]} ` : '';
        html += sign + inline(item[5]);
      } else if (!line.trim()) {
        flush();
        if (!ITEM.test(lines[i + 1] || '')) closeLists();
      } else if (lists.length && /^\s/.test(line)) html += `<br>${inline(line.trim())}`;
      else {
        closeLists();
        plain.push(line.replace(/^> ?/, ''));
      }
    }
    flush();
    closeLists();
    return html;
  }

  /** Without the signs of Markdown. */
  function toPlain(text) {
    let fence = '';
    const out = [];
    text.replace(/\r\n?/g, '\n').split('\n').forEach((line) => {
      const f = /^\s{0,3}(```|~~~)/.exec(line);
      if (f && (!fence || fence === f[1])) {
        fence = fence ? '' : f[1];
        return;
      }
      if (fence) out.push(line);
      else if (W.isRule(line)) return;
      else {
        const s = W.isRow(line) ? W.cells(line).join('\t') : line.replace(/^#{1,6}[ \t]+/, '').replace(/^([ \t]*)[-*+] \[([ xX])\] /, (_, lead, x) => `${lead}${x === ' ' ? '☐' : '☑'} `).replace(/^([ \t]*)[-*+] /, '$1• ').replace(/^> ?/, '');
        out.push(
          s
            .replace(/`([^`]+)`/g, '$1')
            .replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, '$1 ($2)')
            .replace(/\*\*(?=\S)([^*]+?)(?<=\S)\*\*/g, '$1')
            .replace(/(?<![\w*])\*(?=[^\s*])([^*]+?)(?<=[^\s*])\*(?![\w*])/g, '$1')
            .replace(/(?<!\w)_(?=[^\s_])([^_]+?)(?<=[^\s_])_(?!\w)/g, '$1')
        );
      }
    });
    return out.join('\n');
  }

  return { ROLES, FORMATS, DO_DONT, SYMBOLS, weak, takeOut, often, strong, tooLong, tagIdeas, toHtml, toPlain };
});
