// The chat's answers. No model and no server: a message is scored against
// each topic's words, and the best topic answers with text written here.
// To change what the site says, edit TOPICS. Plain data, tested by
// test/brain.test.js.
//
//   say    what gets typed (one string per paragraph)
//   card   the block shown under the text (see cards.jsx)
//   face   Bob's face after he answers (names in FloatingBob.jsx)
//   next   follow-up questions offered below the answer
//   sea    changes the ocean: an hour of the day, 'storm', 'kraken' or 'live'

export const EMAIL = 'sloemodzn@gmail.com'

export const GREETING =
  "hey, I'm Nehal. I'm a design engineer, and I like building playful, tactile interfaces. Sometimes I play around with 3D in Three.js or Blender, and I do a little brand work. This portfolio is a chat, so ask me anything."

export const TOPICS = [
  {
    id: 'about', hash: 'about', ask: 'who are you?',
    words: { about: 3, who: 3, yourself: 4, nehal: 2, sloemo: 2, bio: 4, background: 3, story: 3, introduce: 4, person: 2, designer: 2, engineer: 2 },
    phrases: ['who are you', 'about you', 'about me', 'what do you do'],
    say: [
      "I'm Nehal Kanak, also known as sloemo. I'm a self-taught design engineer from Kerala, India. I design an interface, build it, and keep going until it feels right in your hand.",
      "I started freelancing in 2021 with branding and typography, including work with esports organizations. Now I take interfaces from Figma all the way to production, with WebGL and 3D. This portfolio is an example: the sea at the top is real 3D, drawn live while you read this.",
    ],
    card: 'about', face: 'wink', next: ['work', 'role', 'play'],
  },
  {
    id: 'role', ask: 'what does a design engineer do?',
    words: { engineer: 2, engineering: 3, handoff: 5, prototype: 4, prototypes: 4, prototyping: 4, role: 4 },
    phrases: ['design engineer', 'design engineering', 'design engineers'],
    say: ["Half designer, half engineer. I sketch in Figma, but I decide how something feels in real code, because a picture can't tell you how a button presses, how a drag slows down, or what happens when the network is slow.", "So there's no handoff. The prototype becomes the product, and the small things, like motion, speed, keyboard support and odd screen sizes, get done instead of ending up on a list."],
    card: null, face: 'idea', next: ['work', 'play', 'contact'],
  },
  {
    id: 'work', hash: 'work', ask: 'show me your work',
    words: { work: 3, works: 3, project: 4, projects: 4, built: 3, build: 2, made: 2, portfolio: 2, shipped: 3, repo: 3, repos: 3, github: 3, showcase: 4, case: 1, studies: 2 },
    phrases: ['your work', 'what have you made', 'what have you built', 'side projects', 'open source'],
    say: ["Six things I've built, and the last one is the page you're on. They're all on GitHub, so you can read the code too."],
    card: 'work', face: 'draw', next: ['harness', 'play', 'contact'],
  },
  {
    id: 'harness', ask: 'tell me about the harness', name: 'DeepSeek Harness GPUI',
    words: { deepseek: 6, harness: 6, gpui: 6, dsh: 6, agent: 2, native: 2 },
    phrases: ['deepseek harness'],
    say: ["DeepSeek Harness GPUI is my native Rust rewrite of DeepSeek Harness, the open source agent harness. The backend, the desktop app and a browser version are all Rust. It's still a work in progress, and it's the reason this portfolio is a chat."],
    card: 'work:harness', face: 'fix', next: ['work', 'stack', 'made'],
  },
  {
    id: 'diorama', ask: "what's Diorama?", name: 'Diorama',
    words: { diorama: 7, dioramas: 7, scene: 2, scenes: 2, voxel: 2 },
    say: ["Diorama is a playbook and code kit for tiny Three.js scenes on a slab, in pixel art, stroked toon, or a mix of both. Every scene is a pure function of time, so any frame can be rendered exactly."],
    card: 'work:diorama', face: 'idea', next: ['isometrics', 'work', 'play'],
  },
  {
    id: 'wakely', ask: "what's Wakely?", name: 'Wakely',
    words: { wakely: 7, wake: 3, awake: 4, lid: 4, menubar: 3, mac: 3, macos: 3, sleep: 2 },
    phrases: ['menu bar'],
    say: ["Wakely is a small menu bar app that keeps your Mac working with the lid closed, so downloads, builds and coding agents keep running while the screen is dark. It's written in Swift."],
    card: 'work:wakely', face: 'clock', next: ['work', 'harness', 'contact'],
  },
  {
    id: 'isometrics', ask: "what's isom3trics?", name: 'isom3trics',
    words: { isom3trics: 8, isometrics: 7, isometric: 6, mechanism: 3, mechanisms: 3, figure: 2, figures: 2 },
    say: ["isom3trics is a skill and a set of twenty examples for building Three.js figures of objects and mechanisms. Turn the handle and the jaw really moves. Each one is a single HTML file."],
    card: 'work:isometrics', face: 'fix', next: ['diorama', 'work', 'play'],
  },
  {
    id: 'bob', ask: 'who is Bob?', name: 'bob',
    words: { bob: 7, character: 3, mascot: 4, face: 2, faces: 3, eyes: 2, floating: 2, ball: 2 },
    phrases: ['who is bob', 'the little guy'],
    say: ["That's bob, my character with 24 faces. Every change of face is a real SVG shape morph. He designed this page when it loaded, he's typing this right now, and he's an npm package too. You can pick him up and throw him in the sea."],
    card: 'work:bob', face: 'blush', next: ['play', 'work', 'made'],
  },
  {
    id: 'stack', ask: "what's in your stack?",
    words: { stack: 5, tools: 4, tool: 3, tech: 3, technology: 3, technologies: 3, language: 4, languages: 4, code: 2, coding: 2, software: 3, skills: 4, skill: 3, rust: 5, python: 4, react: 4, javascript: 4, typescript: 4, java: 4, sql: 4, html: 3, css: 3, figma: 4, photoshop: 4, illustrator: 4, procreate: 4, swift: 2, apps: 2 },
    phrases: ['do you know', 'can you code', 'what do you use'],
    say: ["Figma is where most things start, and Rust is what I've been writing the most lately. Here's the whole kit."],
    card: 'stack', face: 'fix', next: ['work', 'harness', 'resume'],
  },
  {
    id: 'play', hash: 'play', ask: 'let me play with something',
    words: { play: 5, playground: 5, component: 5, components: 5, toy: 5, toys: 5, interactive: 4, interaction: 4, interactions: 4, button: 4, buttons: 4, slider: 4, cart: 4, fun: 3, bored: 4, ui: 2, microinteractions: 4, demo: 3, picker: 6, effort: 4 },
    phrases: ['something fun', 'model picker', 'add to cart', 'pen slider', 'water button'],
    say: ["Five things I built that feel alive. The big one is the model picker from my DeepSeek Harness, rebuilt from Rust for the web: switch models, turn on Fast or agent teamwork, then drag the effort all the way up. All of it is MIT licensed, so download whatever you like."],
    card: 'play', face: 'wink', next: ['bob', 'sea', 'work'],
  },
  {
    id: 'sea', ask: 'how does the sea work?',
    words: { sea: 5, ocean: 5, water: 3, waves: 4, wave: 4, cloud: 4, clouds: 4, sky: 4, webgl: 4, shader: 5, sun: 3, moon: 3, weather: 4, time: 1 },
    phrases: ['how does the sea', 'the sea thing'],
    say: ["It's one WebGL shader: thirteen layers of waves, two kinds of cloud and a sun that follows your clock. Bob floats on it with real buoyancy. Pick a time of day, or make it stormy."],
    card: 'sea', face: 'idea', next: ['made', 'bob', 'play'],
  },
  {
    id: 'made', ask: 'how did you make this site?',
    words: { site: 4, website: 4, page: 2, portfolio: 2, animation: 3, chat: 3, chatbox: 4, intro: 4 },
    phrases: ['how did you make', 'how was this made', 'how is this built', 'this site', 'this website', 'this portfolio'],
    say: ["Mostly in Figma, then React and hand-written WebGL. When the page loads, bob lays it out with a Figma cursor, and that isn't a video: he's resizing the real elements. The answers are ones I wrote, and bob has a small AI brain for the rest."],
    face: 'draw', next: ['source', 'sea', 'bob'],
  },
  {
    id: 'source', ask: 'is this site open source?',
    words: { source: 5, opensource: 7, mit: 6, license: 6, licence: 6, licensed: 5, fork: 5, clone: 5 },
    phrases: ['this open source', 'it open source', 'site open source', 'website open source', 'portfolio open source', 'source code', 'mit license', 'use your code', 'copy this site', 'copy this website'],
    say: ["Yes, all of it, under the MIT license. The chat, the sea, the ghost ship, the Kraken and bob are on GitHub. Copy it, change it, even sell what you make with it. Just keep the license note."],
    card: 'work:portfolio', face: 'wink', next: ['made', 'work', 'play'],
  },
  {
    id: 'ai', ask: 'are you an AI?',
    words: { ai: 5, bot: 5, robot: 5, gpt: 5, chatgpt: 6, llm: 5, claude: 4, human: 4, real: 3, automated: 4 },
    phrases: ['are you nehal', 'am i talking to', 'are you real', 'are you a bot', 'are you human', 'are you ai'],
    say: ["Mostly no. A small script matches your message to answers I wrote, and bob types them out. If there's a Brain button under the message box, bob can also try the questions I didn't think of with a small AI, and the button says where it runs. That's bob talking, not me, so for the real me, send an email."],
    card: 'contact', face: 'wink', next: ['made', 'about', 'bob'],
  },
  {
    id: 'experience', ask: 'what have you done before?',
    words: { experience: 5, experienced: 4, years: 4, freelance: 4, freelancer: 4, freelancing: 4, clients: 4, client: 4, job: 3, jobs: 3, career: 4, esports: 5, history: 3, worked: 3, study: 3, studied: 4, degree: 4, college: 4, education: 5, school: 4, university: 4 },
    phrases: ['how long have you', 'where did you study', 'have you worked'],
    say: ["I've freelanced since 2021: branding, typography and interface concepts, for clients, creative teams and esports organizations. I also have a Bachelor of Computer Applications."],
    card: 'resume', face: 'read', next: ['work', 'stack', 'contact'],
  },
  {
    id: 'graphics', ask: 'show me your branding and typography',
    words: { behance: 8, branding: 6, brand: 5, brands: 4, logo: 5, logos: 5, identity: 5, typography: 6, lettering: 6, font: 3, fonts: 3, graphic: 5, graphics: 5, poster: 5, posters: 5, illustration: 5, illustrations: 5, atom: 6 },
    phrases: ['graphic design', 'brand identity', 'brand work'],
    say: ["That side of me lives on Behance. Start with Atom, a full brand identity, then the typography page. The third one is this page itself, and you can change its weather."],
    card: 'crafts', face: 'draw', next: ['work', 'about', 'contact'],
  },
  {
    id: 'resume', ask: 'can I see your resume?',
    words: { resume: 7, cv: 7, pdf: 4, download: 2 },
    say: ["Here it is, one page."],
    card: 'resume', face: 'read', next: ['experience', 'work', 'contact'],
  },
  {
    id: 'where', ask: 'where are you based?',
    words: { where: 3, based: 4, live: 2, location: 5, located: 5, country: 4, city: 4, india: 5, kerala: 6, timezone: 5, remote: 5, relocate: 5 },
    phrases: ['where are you', 'where do you live', 'time zone'],
    say: ["I'm in Kerala, India, which is five and a half hours ahead of UTC."],
    face: 'look', next: ['contact', 'about', 'work'],
  },
  {
    id: 'rates', ask: 'what do you charge?',
    words: { price: 6, pricing: 6, cost: 6, costs: 6, rate: 5, rates: 6, charge: 6, budget: 6, expensive: 5, fee: 5, fees: 5, quote: 5, much: 3 },
    phrases: ['how much'],
    say: ["It depends on the project, so tell me what you have in mind and I'll give you a real number instead of a guess."],
    card: 'contact', face: 'idea', next: ['work', 'experience', 'resume'],
  },
  {
    id: 'contact', hash: 'contact', ask: 'how do I reach you?',
    words: { contact: 6, email: 6, mail: 5, reach: 5, hire: 6, hiring: 6, available: 5, availability: 5, dm: 5, message: 3, talk: 3, collaborate: 5, collab: 5, twitter: 5, x: 2, commission: 5, open: 1, call: 3 },
    phrases: ['work with you', 'work together', 'work with me', 'get in touch', 'open to work', 'are you available', 'hire you', 'talk to you'],
    say: ["I'm open to work. Got a project, an idea, or just want to say hi? Email is best, and my DMs on X are open too."],
    card: 'contact', face: 'heart', next: ['resume', 'work', 'where'],
  },

  // the ocean takes orders
  { id: 'sea-dawn', ask: 'make it sunrise', words: { sunrise: 8, dawn: 8, morning: 5 }, sea: 6.6, say: ["Good morning."], face: 'wink', next: ['sea-sunset', 'sea-storm', 'work'] },
  { id: 'sea-noon', ask: 'make it noon', words: { noon: 8, midday: 8, daytime: 7, sunny: 7, afternoon: 6 }, sea: 13, say: ["Clear skies."], face: 'done', next: ['sea-sunset', 'sea-night', 'work'] },
  { id: 'sea-sunset', ask: 'make it sunset', words: { sunset: 8, dusk: 8, evening: 6, golden: 5 }, sea: 18.35, say: ["Best part of the day."], face: 'heart', next: ['sea-night', 'sea-storm', 'work'] },
  { id: 'sea-night', ask: 'make it night', words: { night: 8, midnight: 8, stars: 6, dark: 4, nighttime: 8 }, sea: 23, say: ["Lights off. Bob gets sleepy around now."], face: 'sleep', next: ['sea-dawn', 'sea-storm', 'work'] },
  { id: 'sea-storm', ask: 'make it stormy', words: { storm: 8, stormy: 8, thunder: 8, lightning: 8, rain: 6, rough: 5 }, sea: 'storm', say: ["Hold on, bob."], face: 'sweat', next: ['sea-calm', 'sea-kraken', 'work'] },
  { id: 'sea-kraken', ask: 'release the kraken', words: { kraken: 9, octopus: 9, squid: 8, tentacles: 8, monster: 6, pirate: 6, ghost: 5, ship: 3, sink: 4 }, sea: 'kraken', say: ["Oh no. Watch the ghost ship."], face: 'sweat', next: ['sea-calm', 'sea-night', 'work'] },
  { id: 'sea-calm', ask: 'calm it down', words: { calm: 8, live: 1, reset: 5, normal: 4 }, phrases: ['back to normal', 'my time'], sea: 'live', say: ["Back to your own sky."], face: 'done', next: ['sea', 'work', 'about'] },

  // never offered, only given: questions a small AI shouldn't touch (mind.js)
  { id: 'private', words: {}, say: ["That one's personal, so I'd rather you ask me directly."], card: 'contact', face: 'blush', next: ['about', 'work', 'contact'] },
  { id: 'care', words: {}, say: ["I'm sorry, that sounds heavy. I'm only a portfolio, so please talk to someone close to you, or to a local helpline if it feels like too much. You're welcome to sit by the sea for a while."], face: 'heart', next: ['sea-calm', 'sea-sunset', 'play'] },

  // manners
  { id: 'hi', words: { hi: 5, hey: 5, hello: 5, hiya: 5, yo: 5, sup: 5, namaste: 5, hola: 5 }, phrases: ['good morning', 'good evening', 'how are you', 'whats up'], say: ["Hey, good to have you here. Ask me about my work, or tell the sea to make it night."], face: 'wink', next: ['about', 'work', 'play'] },
  { id: 'thanks', words: { thanks: 6, thank: 6, thx: 6, ty: 5, cool: 4, nice: 4, awesome: 5, amazing: 5, love: 4, great: 4, beautiful: 5, wow: 5, sick: 4 }, say: ["Thank you, that means a lot. Bob's blushing."], face: 'blush', next: ['contact', 'play', 'work'] },
  { id: 'bye', words: { bye: 6, goodbye: 6, later: 3, cya: 6 }, phrases: ['see you'], say: ["See you around. The sea stays open."], face: 'wink', next: ['contact', 'resume'] },
]

export const FALLBACK = {
  id: 'fallback', say: ["I don't have an answer for that one. You can send it to me and I'll reply myself."],
  card: 'forward', face: 'puzzled', next: ['about', 'work', 'contact'],
}

const BY_ID = Object.fromEntries(TOPICS.map((t) => [t.id, t]))
export const topic = (id) => BY_ID[id]

// old links from before the redesign still land somewhere sensible
const ALIASES = { components: 'play', projects: 'work', stack: 'stack', resume: 'resume' }
export const topicFromHash = (h) => TOPICS.find((t) => t.hash === h) || BY_ID[ALIASES[h]] || null

const STOP = new Set(['the', 'a', 'an', 'is', 'are', 'to', 'of', 'in', 'on', 'it', 'and', 'for', 'with', 'my', 'me', 'i', 'you', 'your', 'do', 'does', 'did', 'can', 'could', 'would', 'please', 'have', 'has', 'be', 'so', 'some', 'any'])

export const normalize = (s) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9+ ]+/g, ' ').replace(/\s+/g, ' ').trim()

// true when a and b differ by one typo: a wrong, missing, extra or swapped letter
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  if (a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)) return true
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
}

// "write me a python script" is a job for Bob's AI, not a question about the
// stack, however well one of its words fits. Anything with "you" or Nehal in it
// stays a question about Nehal.
const LEAD = /^(?:(?:hey|hi|ok|okay|so|bob|please|pls|can you|could you|will you|would you|i want you to|i need you to) )+/
const OWNER = /\b(you|your|yours|youre|nehal|nehals|sloemo)\b/
const JOB = /^(?:write|give|make|generate|create|code|build|i need (?:a|an|some)|i want (?:a|an|some))\b.*\b(?:scripts?|code|snippets?|functions?|programs?|algorithm|regex|query|loop|poem|haiku|limerick|story|song|joke|riddle|essay|email|letter|recipe|tricks?|tips?|examples?)\b/
const CODE = /\b(scripts?|code|snippets?|functions?|programs?|algorithm|regex|query|loop|css|html|sql)\b/
const IN_LANGUAGE = /^(?:write|give|make|generate|create|code|build|show|do)\b.* in (?:python|javascript|js|typescript|ts|c|c\+\+|cpp|csharp|java|rust|go|golang|html|css|sql|bash|shell|swift|kotlin|php|ruby|lua|glsl|react)(?= |$)/
const HIRE = /\b(website|site|web ?app|app|store|shop|dashboard|landing|logo)\b/        // that's work for Nehal
export const job = (text) => {
  const all = normalize(text), s = all.replace(LEAD, '')
  if (OWNER.test(s) || !(JOB.test(s) || (IN_LANGUAGE.test(s) && !HIRE.test(s)))) return false
  return !/\b(can|could) you\b/.test(all) || /^\w+ (me|us|a|an|some)\b/.test(s)      // "can you write rust code?" is about Nehal
}
export const wantsCode = (text) => job(text) && (CODE.test(normalize(text)) || IN_LANGUAGE.test(normalize(text).replace(LEAD, ''))) && !/\b(movie|film|video|email|poem|haiku|story|song|joke)\b/.test(normalize(text))

// the same for general questions: "what is a react hook?", "who won the world cup?"
const GENERAL = /^(who|what|whats|why|how|when|where|which|is|are|does|do|should|explain|translate|define|solve|summarize|teach me)\b/
const HERE = /\b(this|that|these|here|site|website|page|portfolio)\b/
const SPARE = {
  stack: /\b(stack|tools?|tech|technology|technologies|skills?|software|languages|apps)\b/,
  about: /\b(designer|developer|engineer|author|owner|creator|bio|background|yourself|about)\b/,
}
function general(clean, tokens, id) {
  if (!GENERAL.test(clean) || OWNER.test(clean) || HERE.test(clean)) return false
  if (id === 'sea') return /^why (is|are) the (sky|sea|ocean|sun|moon|water)\b/.test(clean)
  return !!SPARE[id] && tokens.length > 2 - (id === 'stack') && !SPARE[id].test(clean)
}

export function answer(text) {
  const clean = normalize(text)
  if (!clean || job(text)) return FALLBACK
  const tokens = clean.split(' ').filter((w) => !STOP.has(w))
  const padded = ` ${clean} `
  let best = null
  let top = 0
  for (const t of TOPICS) {
    let score = 0
    for (const w of tokens) {
      if (Object.hasOwn(t.words, w)) score += t.words[w]
      else if (w.length > 4) {
        const hit = Object.keys(t.words).find((k) => k.length > 4 && near(w, k))
        if (hit) score += t.words[hit] * 0.8
      }
    }
    for (const p of t.phrases || []) if (padded.includes(` ${p} `)) score += 5
    if (t.ask && normalize(t.ask) === clean) score += 50
    if (score > top) { top = score; best = t }
  }
  if (best && general(clean, tokens, best.id)) return FALLBACK
  // a long message that only brushes a topic is probably a real question
  // and a name on its own isn't a question about who someone is
  return top >= (tokens.length > 9 ? 5 : tokens.length > 1 ? 3 : 2) ? best : FALLBACK
}
