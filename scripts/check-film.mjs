import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const json = name => JSON.parse(readFileSync(new URL('../src/data/' + name + '.json', import.meta.url)))
const file = path => readFileSync(new URL('../public/' + path, import.meta.url))
const { scenes, characters } = json('story')
const motion = json('motion')
const voices = json('voices')
const lines = scenes.flatMap(scene => [
  ...scene.lines, ...(scene.interaction?.choices ?? []).flatMap(choice => choice.lines),
  ...(scene.interaction?.completionLines ?? [])
])
assert.equal(scenes.length, 8)
assert.equal(lines.length, 61)
const ids = new Set(lines.map(line => line.id))
assert.equal(ids.size, lines.length)
assert.deepEqual(new Set(Object.keys(voices)), ids)
assert.deepEqual(new Set(readdirSync(new URL('../public/audio/voice/',import.meta.url))), new Set([...ids].map(id => id + '.mp3')))
for (const line of lines) {
  const voice = voices[line.id]
  assert(voice.duration > 0 && voice.envelope.length >= Math.floor(voice.duration * 20), line.id)
  assert(voice.envelope.some(value => value > .2), line.id)
  assert(file('audio/voice/' + line.id + '.mp3').length > 1024, line.id)
  assert(motion.scene_cues.some(cue => cue.line_id === line.id && cue.clip_id === 'talk' && cue.target === line.speaker), line.id)
}
const clips = new Set(motion.clips.map(clip => clip.id))
for (const cue of motion.scene_cues) assert(ids.has(cue.line_id) && clips.has(cue.clip_id), cue.line_id)
for (const name of ['cover-pugs','cozy-room','pugs-hug',...characters.flatMap(c => ['idle','talk','blink'].map(f => c.id + '-' + f))]) {
  assert.equal(file('art/'+name+'.webp').toString('ascii',8,12),'WEBP',name)
}
for (const name of ['warm-chime','soft-whoosh','soft-pop','final-warm-chord']) {
  assert.equal(file('audio/sfx/'+name+'.wav').toString('ascii',8,12),'WAVE',name)
}
console.log('8 scenes, 61 recordings, 9 images, 4 effects and '+motion.scene_cues.length+' motion cues verified.')
