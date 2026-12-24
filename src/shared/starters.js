/*
 * Ready-made categories with a few example prompts, for what someone is going to use the app for.
 * Loaded as a plain <script> in the renderer (exposes window.PVStarters) and via require() in Node.
 */
if (typeof module === 'object' && module.exports) require('./tongue');
(function (root, starters) {
  if (typeof module === 'object' && module.exports) module.exports = starters;
  else root.PVStarters = starters;
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  const PACKS = {
    writing: {
      name: tr('Writing'), about: tr('Texts, stories, posts'), color: 'orange', icon: 'pencil',
      prompts: [
        [tr('Rewrite in my voice'), 'editing', tr('Rewrite the text below so it sounds {{tone | friendly, formal, playful}}. Keep my meaning and any facts exactly the same, keep it about the same length, and do not add new claims.\n\n{{text | paste your text here}}')],
        [tr('Find a better opening'), 'editing', tr('Here is the start of my text:\n\n{{opening}}\n\nGive me five different first sentences that make people want to read on. Say in a few words what each one does.')]
      ]
    },
    coding: {
      name: tr('Coding'), about: tr('Code, bugs, reviews'), color: 'green', icon: 'code',
      prompts: [
        [tr('Senior code reviewer'), 'review', tr('You are a senior {{language}} engineer reviewing a pull request.\n\nReview the code below for bugs, security problems and readability. List the most serious issues first. For each one, quote the line, explain the problem in one sentence and show the fix.\n\n```\n{{code | paste your code here}}\n```')],
        [tr('Find this bug'), 'debug', tr('Something goes wrong in this code.\n\nWhat I expect: {{expected}}\nWhat happens: {{result}}\n\nFind the most likely cause first, explain it simply, then show the smallest fix.\n\n```\n{{code | paste your code here}}\n```')]
      ]
    },
    school: {
      name: tr('School'), about: tr('Studying and learning'), color: 'blue', icon: 'book',
      prompts: [
        [tr('Explain it simply'), 'learning', tr('Explain {{topic}} to me like I am a smart beginner.\n\n- Start with a one-sentence summary.\n- Use one everyday example.\n- Then go one level deeper.\n- End with the three things I should remember.')],
        [tr('Quiz me'), 'learning', tr('Quiz me about {{subject}}. Ask one question at a time and wait for my answer. Tell me what was right, explain what was wrong, and make the next question a little harder. Stop after {{questions: number | how many?}} questions.')]
      ]
    },
    work: {
      name: tr('Work'), about: tr('Emails, meetings, plans'), color: 'indigo', icon: 'briefcase',
      prompts: [
        [tr('Polish my email'), 'email', tr('Make this email shorter and warmer. Keep every date, number and name.\n\n{{email | paste your email here}}')],
        [tr('Notes to action points'), 'meetings', tr('Turn these meeting notes into:\n\n1. A summary of three sentences\n2. What was decided\n3. Who does what, and by when\n\nIf something is unclear, ask me instead of guessing.\n\n{{notes | paste your notes here}}')]
      ]
    },
    images: {
      name: tr('Images'), about: tr('Prompts for AI pictures'), color: 'pink', icon: 'image',
      prompts: [
        [tr('Photo in soft light'), 'photo', tr('A photo of {{subject}}, {{place | where is it?}}, soft morning light, shallow depth of field, natural colors, calm mood')],
        [tr('Describe a style'), 'style', tr('Look at the picture I add. Describe its style so that I can use it for other pictures: colors, light, composition, texture and mood. Then write it as one image prompt of at most 40 words, without naming what is in the picture.')]
      ]
    },
    ideas: {
      name: tr('Ideas'), about: tr('Brainstorming and names'), color: 'yellow', icon: 'bulb',
      prompts: [
        [tr('Brainstorm partner'), 'thinking', tr('For this conversation, act as my brainstorming partner.\n\nRules:\n1. Ask me one question at a time.\n2. Build on my answers instead of changing the subject.\n3. When I say "summarize", give me the best ideas so far as a short list.\n\nThe topic is: {{topic}}')]
      ]
    },
    skills: {
      name: tr('Skills'), about: tr('Roles for your chatbot'), color: 'purple', icon: 'wand',
      prompts: [
        [tr('Honest advisor'), 'role', tr('For this conversation, be my honest advisor. Tell me what you really think, also when I seem sure of myself. Point out the weakest part of my plan first, then suggest one way to make it stronger. Keep your answers short.')]
      ]
    },
    life: {
      name: tr('Everyday Life'), about: tr('Food, travel, hobbies'), color: 'teal', icon: 'leaf',
      prompts: [
        [tr('Dinner from what I have'), 'food', tr('I have {{ingredients}} at home and {{minutes: number | how long may it take?}} minutes. Suggest three dinners I can make, from easy to special. Then ask me which one I want and give me the recipe.')],
        [tr('Plan a day out'), 'travel', tr('Plan a relaxed day in {{city}} on {{day: date}}. I like {{interests}}. Not more than three things, with time to eat and to walk around.')]
      ]
    }
  };

  /** A category that means the same as this pack's, if there is one. */
  const same = (lib, pack) => lib.categories.find((c) => tr.all(pack.name).some((name) => name && c.name.toLowerCase() === name.toLowerCase()));

  /**
   * Adds the categories and examples for these packs to a library. They take the place of the
   * examples in `instead`, a set of ids, as far as nobody touched those. Returns the ids of what was added.
   */
  function apply(PV, lib, ids, { instead = new Set(), now = Date.now() } = {}) {
    const packs = ids.filter((id) => Object.hasOwn(PACKS, id)).map((id) => PACKS[id]);
    if (!packs.length) return [];
    const old = lib.prompts.filter((p) => instead.has(p.id) && p.createdAt === p.updatedAt && !p.useCount && p.categoryId);
    lib.prompts = lib.prompts.filter((p) => !old.includes(p));
    lib.categories = lib.categories.filter((c) => !old.some((p) => p.categoryId === c.id) || lib.prompts.some((p) => p.categoryId === c.id));
    const added = [];
    packs.forEach((pack) => {
      let cat = same(lib, pack);
      if (!cat) lib.categories.push((cat = PV.normalizeCategory({ name: pack.name, color: pack.color })));
      pack.prompts.forEach(([title, tag, content]) => {
        if (lib.prompts.some((p) => tr.all(title).includes(p.title) || tr.all(content).includes(p.content))) return;
        const p = PV.newPrompt({ title, content, tags: [tag], categoryId: cat.id }, now - (added.length + 1) * 60000);
        lib.prompts.push(p);
        added.push(p.id);
      });
    });
    return added;
  }

  return { PACKS, apply };
})());
