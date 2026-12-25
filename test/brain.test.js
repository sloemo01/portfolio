import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { answer, TOPICS, FALLBACK, topic, topicFromHash } from '../src/chat/brain.js'

const cases = {
  about: ['who are you?', 'tell me about yourself', 'who is nehal', 'what do you do'],
  work: ['show me your projects', 'what have you built', 'your work', 'porjects', 'can i see your github'],
  harness: ['what is deepseek harness gpui', 'dsh', 'tell me about the harnes'],
  diorama: ['diorama', 'what is dioramma'], wakely: ['wakely', 'the app that keeps my mac awake'],
  isometrics: ['isometrics', 'isom3trics', 'the isometric thing'],
  bob: ['who is bob', 'whos that floating ball'],
  stack: ['do you know rust?', 'what languages do you use', 'tech stack', 'can you code in c++ or python'],
  play: ['components', 'i want to play', 'show me the pen slider', 'something fun'],
  sea: ['how does the ocean work', 'the clouds are cool, webgl?'],
  made: ['how did you make this website', 'how was this made'], ai: ['are you a bot', 'is this chatgpt'],
  experience: ['how many years of experience', 'where did you study'], resume: ['resume', 'cv?', 'can i see your resume'],
  where: ['where are you based', 'where do you live'], rates: ['how much do you charge', 'pricing'],
  contact: ['how do i contact you', 'are you available for work', 'can we work together', 'i want to hire you', 'emial'],
  'sea-night': ['make it night'], 'sea-storm': ['make it stormy', 'storm'], 'sea-sunset': ['sunset please'], 'sea-calm': ['calm it down'],
  hi: ['hi', 'hello!', 'yo'], thanks: ['thanks', 'wow this is awesome'],
  fallback: ['what is the capital of france', 'asdfgh', '???', 'constructor', 'do you like pineapple pizza'],
}
cases.fallback.push('write me a random python script for a random thingy', 'can you write a haiku about react', 'give me a css trick', 'write me an email',
  'what is a react hook?', 'who won the world cup in 2022?', 'why is the sky blue?', 'explain rust to me', 'is python slow?', 'write me smth in c++', 'write me a random c code', 'whats 2+2')
cases.stack.push('do you know python?', 'what languages do you know', 'what tools', 'can you write rust code?')
cases.source = ['is this site open source?', 'is this open source', 'what license is it', 'can i use your code', 'where is the source code', 'mit license?']
cases.work.push('open source projects', 'give me an example of your work', 'show me your code on github')
cases.graphics = ['show me your behance', 'do you do branding?', 'typography', 'can you design a logo for me', 'what is atom']
cases.about.push('who is this', 'who is the designer')
for (const [id, list] of Object.entries(cases)) {
  for (const q of list) test(`"${q}" -> ${id}`, () => assert.equal(answer(q).id, id))
}
test('every suggested question leads to its own topic', () => {
  for (const t of TOPICS) if (t.ask) assert.equal(answer(t.ask).id, t.id, t.ask)
})
test('every follow-up exists and can be asked', () => {
  for (const t of [...TOPICS, FALLBACK]) for (const n of t.next) assert.ok(topic(n)?.ask, `${t.id} -> ${n}`)
})
test('old links still work', () => {
  assert.equal(topicFromHash('components').id, 'play')
  assert.equal(topicFromHash('projects').id, 'work')
  assert.equal(topicFromHash('nope'), null)
})
test('the chat never gives out the phone number', () => {
  assert.doesNotMatch(readFileSync(new URL('../src/chat/brain.js', import.meta.url), 'utf8'), /\d{7,}/)
})

test('the new questions find their answers', () => {
  for (const [q, id] of [['do you know typescript?', 'stack'], ['what is a design engineer?', 'role'], ['what does a design engineer do?', 'role'], ['show me the model picker', 'play'], ['let me play with something', 'play'], ['who are you?', 'about'], ['show me your work', 'work'], ['how do I reach you?', 'contact']]) assert.equal(answer(q).id, id, q)
})
