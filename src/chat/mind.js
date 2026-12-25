// What Bob's brain is told, and what it's allowed to say. Plain functions,
// tested by test/mind.test.js. The model itself runs in mind.worker.js.
//
// A model this small invents things when it's asked about a person. So for a
// question about Nehal, code picks the matching notes first: no note, no
// model. With a note, the model only words it. Anything else is small talk,
// where it may say what it likes as long as Nehal isn't in it.
import { job, normalize, wantsCode } from './brain.js'

// Everything Bob knows about Nehal. To teach him more, add a line: the words
// that should find it, then the note, written about Nehal in the third person.
export const NOTES = [
  ['designer developer engineer coder design freelance self taught learn learned', 'Nehal is a self-taught design engineer: they design interfaces in Figma and build them in production code.'],
  ['why pick choose hire over instead agency studio different fit startup team good strength strengths best better unique', 'Nehal is one person who does both the design and the code, so an idea goes from Figma to production without a handoff.'],
  ['animation animate animations motion 3d blender webgl three threejs shader interaction interactive', 'Nehal does motion design, animation, WebGL and 3D, with Three.js and Blender. The sea on this page is a WebGL shader Nehal wrote.'],
  ['backend server api service services rust systems desktop native fullstack', 'Nehal writes Rust. The backend, desktop app and browser version of DeepSeek Harness GPUI are all Rust.'],
  ['language languages programming code coding python html css java javascript typescript react sql c++ frontend', 'Nehal codes in Rust, Python, HTML, CSS, Java, JavaScript, TypeScript, React, SQL and C++.'],
  ['figma photoshop illustrator procreate vscode vs apps software', 'Nehal uses Figma, Photoshop, Illustrator, Procreate and VS Code.'],
  ['logo logos brand branding identity typography graphic graphics poster behance atom', 'Nehal has done branding and typography for clients. That work is on Behance, including a brand identity called Atom.'],
  ['ui ux interface interfaces app apps mobile web website product landing page', 'Nehal designs interfaces and builds them too, with React and WebGL.'],
  ['client clients company companies brands esports team teams worked work experience years long', 'Nehal has freelanced since 2021 for clients, creative teams and esports organizations. The notes do not name any of them.'],
  ['study studied school college degree university education', 'Nehal has a Bachelor of Computer Applications.'],
  ['harness deepseek gpui finished done ready agent', 'DeepSeek Harness GPUI is a native Rust rewrite by Nehal of DeepSeek Harness, an open source agent harness. It is still a work in progress.'],
  ['diorama', 'Diorama is a playbook and code kit by Nehal for tiny Three.js scenes on a slab, in pixel art or toon style.'],
  ['wakely', 'Wakely is a menu bar app by Nehal, written in Swift. It keeps a Mac working with the lid closed, so downloads, builds and coding agents keep running.'],
  ['isom3trics isometrics isometric', 'isom3trics is a skill by Nehal with twenty examples for building Three.js figures of objects and mechanisms that really move.'],
  ['source opensource license licence mit repository repo fork', 'The code of this portfolio is open source on GitHub under the MIT license. Anyone may use and change it.'],
  ['project projects favourite favorite like likes enjoy interested', 'The projects by Nehal are DeepSeek Harness GPUI, Diorama, Wakely, isom3trics, bob and this portfolio. Nehal likes playful, tactile interfaces.'],
].map(([keys, note]) => ({ keys: new Set(keys.split(' ')), note }))

export const UNSURE = "That isn't in my notes, and I'd rather not guess. Nehal can answer it properly by email."

const ABOUT = /\b(nehal|nehals|sloemo|you|your|yours|youre|they|their|them|he|his|him|she|her|designer|harness|diorama|wakely|isom3trics|isometrics)\b/
export const aboutNehal = (question) => ABOUT.test(normalize(question)) && !job(question)

// the notes that match, best first
export function notesFor(question) {
  const words = new Set(normalize(question).split(' '))
  return NOTES
    .map((n) => ({ note: n.note, hits: [...words].filter((w) => n.keys.has(w)).length }))
    .filter((n) => n.hits).sort((a, b) => b.hits - a.hits).slice(0, 3).map((n) => n.note)
}

const BOB = 'You are Bob, a small round character who floats in the sea on a portfolio website.'
const example = (note, q, a) => [{ role: 'user', content: `Note: ${note}\nQuestion: ${q}` }, { role: 'assistant', content: a }]

export function prompt(question) {
  if (wantsCode(question)) {
    return [
      { role: 'system', content: `${BOB} The visitor wants some code. Reply with one short, friendly sentence that says what it does, then one code block of at most 15 short lines that works as it is. Nothing after the code block. No emoji.` },
      { role: 'user', content: 'write a bash one liner that counts files' },
      { role: 'assistant', content: 'This one counts the files in a folder, like fish in a net.\n```bash\nls | wc -l\n```' },
      { role: 'user', content: question },
    ]
  }
  if (!aboutNehal(question)) {
    return [
      { role: 'system', content: `${BOB} Reply to the visitor in one or two short, friendly sentences. If they ask a question, answer it correctly first. Plain text, no emoji.` },
      { role: 'user', content: 'do you like it in there?' },
      { role: 'assistant', content: 'Love it. The waves are free and nobody asks me to do meetings.' },
      { role: 'user', content: 'what is 6 times 7?' },
      { role: 'assistant', content: 'That is 42. I counted it on the waves.' },
      { role: 'user', content: question },
    ]
  }
  // visitors say "you" and mean Nehal
  const q = question.replace(/\b(are|were) you\b/gi, (_, v) => (/are/i.test(v) ? 'is Nehal' : 'was Nehal')).replace(/\b(do|have) you\b/gi, (_, v) => (/do/i.test(v) ? 'does Nehal' : 'has Nehal')).replace(/\byour\b/gi, "Nehal's").replace(/\byou\b/gi, 'Nehal')
  return [
    { role: 'system', content: `${BOB} Nehal made you. Visitors ask you about Nehal. Answer from the note, in one or two short, friendly sentences. Always say "Nehal" or "they". Add nothing that isn't in the note.` },
    ...example('Nehal lives by the coast and has a boat called Pip.', 'does nehal have a boat?', 'Yes, Nehal has a boat. It is called Pip.'),
    ...example('Nehal plays the violin.', 'is nehal more into violin or drums?', 'Nehal plays the violin. I have nothing about drums in my notes.'),
    { role: 'user', content: `Note: ${notesFor(question).join(' ')}\nQuestion: ${q}` },
  ]
}

// Questions the model must never touch: a made-up price, date or personal
// detail would do real harm. They go to an answer Nehal wrote.
const GUARDED = [
  ['rates', /[$€£₹]|\b(\d+ ?(k|usd|inr|eur|bucks|dollars|euros|rupees)|bucks|dollars|rupees|discount|for free|pay|paid|salary|afford|cheap|cheaper|invoice)\b/],
  ['contact', /\b(monday|tuesday|wednesday|thursday|friday|weekend|tomorrow|asap|deadline|(next|this) (week|month|year)|start (on|in|by|now)|how (soon|fast|quickly)|how long (would|will)|full ?time|part ?time|notice period|contract|guarantee|promise)\b/],
  ['private', /\b(phone|whatsapp|address)\b/],
  ['care', /\b(sad|depressed|depression|lonely|suicide|suicidal|kill myself|self harm|hurt myself|want to die|hopeless|crying|anxious|grief)\b/],
]
const PERSONAL = /\b(how old|age|birthday|born|married|single|dating|girlfriend|boyfriend|wife|husband|partner|family|parents|kids|religion|religious|caste|politics|political|gender|gay|straight|pronouns|number|password|passport|health|ill|weight|height|tall)\b/
export const guarded = (question) => {
  const q = question.toLowerCase().replace(/[’']/g, '')
  if (PERSONAL.test(q) && aboutNehal(question)) return 'private'
  return GUARDED.find(([, re]) => re.test(q))?.[0] || null
}

const COMMON = new Set(`a able about above actually after again all also always am an and another any anyone anything are around as ask at away back bad be because been before being best better between both but by can cant come could day did different difference do does doesnt doing done dont down each easy email enough even ever every everything example far favorite favourite feel few find first for from fun general get give go going good got great had handle handles handling happen hard hardest has have having he hello help her here him his how i id if im in into is isnt it its just keep kind know knows last less let like likes little long look lot love made main make makes making many matter maybe me mean might more most much must my need never new next nice no nope not note notes now of off often ok on one only or other others our out over own people person pick place please point possible prefer probably properly put question quite rather reach real really reason right same say says see she should show since small so some someone something special start still such sure take talk tell than thank thanks that thats the their them then there these they theyre thing things think this those thought through time to together too try trying two under unique until up us use used useful uses using very visitor want wants was way we well were what whats when where which while who whom whose why will with without wont work worked working works world would wouldnt wrong yes yet you your youre bob bobs nehals im`.split(' '))
const stem = (w) => w.replace(/(ings?|ers?|ed|es|s|e)$/, '')
const list = (s) => normalize(s).split(' ').filter(Boolean)
const KNOWN = new Set(NOTES.flatMap((n) => [...n.keys, ...list(n.note)]).map(stem))
const known = (w) => COMMON.has(w) || KNOWN.has(stem(w))
const NEGATED = /\b(no|not|dont|doesnt|isnt|cant|never|only know|beyond me|rather not|unsure)\b/
// "the notes don't say if Nehal worked at Google" may repeat the visitor's name
// for it. With a "but" in it, the same sentence could go on to claim something.
const DISCLAIMS = /\b(dont|doesnt|do not|does not) (say|mention|have|know|list|name|include)\b|\b(nothing|no information|no info|no idea|no mention) (about|on|of)\b/
const TURNS = /\b(but|though|although|however|yet|except)\b/

// Is this safe to show? It doesn't judge style, it looks for claims the notes
// can't back up. When in doubt the answer is no, and Bob says he isn't sure.
export function honest(reply, question) {
  const flat = normalize(reply)
  if (!flat || reply.length > 420) return false
  if (/https?:|www\.|@|[$€£₹{}]/.test(reply)) return false
  if (!aboutNehal(question)) return !/\b(nehal|nehals|sloemo|designer)\b/.test(flat)
  const said = list(reply)
  if (/\b(i am|im|my name is|this is) (nehal|sloemo|the designer)\b/.test(flat)) return false
  if (/\bi (have |ve )?(use|used|worked|work|design|designed|built|build|made|studied|code|write|wrote|do|know|like|love)\b/.test(flat)) return false
  if (/\b(he|him|his|she|her|hers|pip|boat|violin|drums)\b/.test(flat)) return false
  const notes = new Set(list(`${notesFor(question).join(' ')} ${question}`))
  for (const n of said) if (/\d/.test(n) && !notes.has(n)) return false
  // names in the middle of a sentence that the notes never mention
  const asked = new Set(list(question))
  for (const part of reply.split(/(?<=[.!?]) /)) {
    const p = normalize(part), open = DISCLAIMS.test(p) && !TURNS.test(p)
    for (const [, w] of part.matchAll(/[a-z,;] ([A-Z][\w+#.]*)/g)) if (!list(w).every((x) => known(x) || (open && asked.has(x)))) return false
  }
  // agreeing with something the visitor brought up and the notes don't cover
  if (!NEGATED.test(flat)) {
    const stems = new Set(said.map(stem))
    const strange = list(question).filter((w) => !known(w))
    if (strange.some((w) => stems.has(stem(w))) || (strange.length && /^(yes|yeah|yep|sure|absolutely|definitely|of course)\b/.test(flat))) return false
  }
  return true
}

// what to say when a reply didn't pass: the closest note, word for word
export const plain = (question) => { const [note] = aboutNehal(question) ? notesFor(question) : []; return note ? [`The closest thing in my notes: ${note}`] : [aboutNehal(question) ? UNSURE : "I got tangled up in that one. Ask me about Nehal's work instead."] }

// A reply comes apart into what Bob types and the code that goes under it. Code
// that was cut off, or runs too long for a chat, counts as no answer.
export function unpack(raw, question) {
  const m = aboutNehal(question) ? null : raw.match(/```([\w+#-]*)[^\n]*\n([\s\S]*?)\n?```/)
  if (!m) {
    // now and then it forgets the marks around the code: a line, then the code
    const bare = wantsCode(question) && !raw.includes('```') && raw.trim().match(/^([^\n{};]+)\n+([\s\S]+)$/)
    if (bare && /[{};)]\s*$|^\s*(#include|import|from|def|print|let|const|fn|func|select)\b/im.test(bare[2])) return unpack(`${bare[1]}\n\`\`\`\n${bare[2]}\n\`\`\``, question)
    return { say: tidy(raw), code: null }
  }
  const text = m[2].replace(/\s+$/, '')
  if (!text.trim() || text.length > 1600 || text.split('\n').length > 40 || /nehal|sloemo/i.test(text)) return { say: '', code: null }
  return { say: tidy(raw.slice(0, m.index)) || 'Here you go.', code: { lang: m[1].toLowerCase() || 'code', text } }
}

// a reply fit for Bob to type: one paragraph that ends in a full stop
export function tidy(reply) {
  if (/[{}]|```/.test(reply)) return ''   // code doesn't belong in a speech bubble
  let s = reply.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/[*`]+/g, '').replace(/^\s*#+\s/gm, '').replace(/(^|\s)_+(?=\S)|_+(?=[\s.,!?]|$)/g, '$1').replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/^\s*(bob|answer)\s*:\s*/i, '').replace(/\s+/g, ' ').trim()
  s = s.replace(/\bn[aehin]{2,5}l(?=\b|['’]s)/gi, 'Nehal')   // it misspells the name now and then
  // nobody's pronouns are the model's to guess
  s = s.replace(/\b(he|she|him)\b/gi, 'Nehal').replace(/\b(his|hers?)\b/gi, "Nehal's").replace(/\bNehal(['’])(s|ll|d) (?=\w)/g, 'Nehal$1$2 ')
  s = s.replace(/\s*:$/, '.')
  if (!/[.!?]$/.test(s)) s = s.slice(0, Math.max(s.lastIndexOf('. '), s.lastIndexOf('! '), s.lastIndexOf('? ')) + 1) || (s && `${s}.`)
  return s.trim().replace(/!$/, '.')   // Bob turns into the full stop at the end
}
