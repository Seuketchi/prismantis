import { expect, test } from 'claude-code/testing'

import { namedSpeaker, skillKey, speakerOfBlock, speakerTurns, speakersOf } from '../hooks/speakers'
import { resolveStyle } from '../hooks/theme'

const cast = 'suits:donna=#f7768e, suits:harvey=#7aa2f7, suits:mike'
const speakers = resolveStyle({ speakers: cast }).speakers

const user = (text: string) => ({ role: 'user' as const, text, toolUses: [] })
const said = (text: string, skill?: string) => ({ role: 'assistant' as const, text, toolUses: skill ? [{ tool: 'Skill', input: { skill } }] : [] })
const result = () => ({ role: 'user' as const, text: '', toolUses: [], toolResults: [{}] })

test('speakers reads skill names, titles them and keeps only valid colors', async () => {
  expect([...speakersOf('suits:donna=#f7768e, suits:mike=nope, ,  bad name', () => false, c => c).entries()]).toEqual([
    ['suits:donna', { name: 'Donna' }],
    ['suits:mike', { name: 'Mike' }],
  ])
  expect(speakers.get('suits:donna')).toEqual({ name: 'Donna', color: '#f7768e' })
  expect(speakers.get('suits:mike')).toEqual({ name: 'Mike' })
  expect(resolveStyle({}).speakers.size).toBe(0)
  expect(skillKey('donna', 'suits')).toBe('suits:donna')
  expect(skillKey('/Suits:Donna')).toBe('suits:donna')
})

test('a reply takes the speaker its own turn loaded, and the next turn goes back to Claude', async () => {
  const map = speakerTurns([
    user('draft the memo'),
    said('Taking this as Donna.', 'suits:donna'),
    result(),
    said('The memo is ready.'),
    result(),
    said('Harvey says ship it.', 'suits:harvey'),
    user('thanks'),
    said('Anytime.'),
    user('<command-name>/suits:mike</command-name>'),
    user('skill body'),
    said('The code reads the zone from config.'),
  ], speakers)
  expect(map.get('Taking this as Donna.')).toBe('suits:donna')
  expect(map.get('The memo is ready.')).toBe('suits:donna')
  expect(map.get('Harvey says ship it.')).toBe('suits:harvey')
  expect(map.get('Anytime.')).toBe('')
  expect(map.get('The code reads the zone from config.')).toBe('suits:mike')
  expect(speakerOfBlock(map, '  The memo is ready.')).toBe('suits:donna')
  expect(speakerOfBlock(map, 'never said')).toBeUndefined()
  expect(speakerTurns([said('x', 'suits:tdd')], speakers).get('x')).toBe('')
  expect(speakerTurns([user('/suits:donna hi'), said('Already expected you.')], speakers).get('Already expected you.')).toBe('suits:donna')
  expect(speakerTurns([user('/suits:donnas hi'), said('y')], speakers).get('y')).toBe('')
})

test('a reply in a turn that loaded a speaker draws under its name in its color', { options: { speakers: cast, replyStyle: 'framed' } }, async ($, on) => {
  on('session.messages', () => ({ value: [user('draft it'), said('The memo is ready.', 'suits:donna'), user('ok'), said('Done here.')] as never }))
  for (const surface of ['terminal', 'desktop'] as const) {
    const voiced = await $.ui.mount({ plugin: 'prismantis', component: 'AssistantMessage' as const, props: { text: 'The memo is ready.', isFirstOfReply: true }, viewport: { columns: 80, rows: 20 }, surface })
    expect((await voiced.find({ type: 'Text', text: /^⬤ {2}Donna$/ }))?.props.color).toBe('#f7768e')
    expect((await voiced.findAll({ type: 'Box' })).find(b => b.props.borderStyle === 'round')?.props.borderColor).toBe('#f7768e')
    await voiced.unmount()
    const plain = await $.ui.mount({ plugin: 'prismantis', component: 'AssistantMessage' as const, props: { text: 'Done here.', isFirstOfReply: true }, viewport: { columns: 80, rows: 20 }, surface })
    expect(await plain.find({ type: 'Text', text: /^⬤ {2}Claude$/ })).toBeDefined()
    await plain.unmount()
  }
})

test('a reply that opens with a cast name and a colon is that character speaking', async () => {
  expect(namedSpeaker('**Donna:** The grant is under way.', speakers)).toEqual({ key: 'suits:donna', text: 'The grant is under way.' })
  expect(namedSpeaker('Harvey: ship it.\n\nMore.', speakers)).toEqual({ key: 'suits:harvey', text: 'ship it.\n\nMore.' })
  expect(namedSpeaker('**Donna**: done.', speakers)).toEqual({ key: 'suits:donna', text: 'done.' })
  expect(namedSpeaker('Note: nothing here.', speakers)).toBeUndefined()
  expect(namedSpeaker('**Donna:** handled.\n\n**Harvey:** we build it.', speakers)).toBeUndefined()
  expect(namedSpeaker('Donna:', speakers)).toBeUndefined()
  expect(namedSpeaker('**Donna: half bold', speakers)).toBeUndefined()
  expect(namedSpeaker('Donna: hi', resolveStyle({}).speakers)).toBeUndefined()
})

test('a labelled reply draws under that name with the label dropped from its text', { options: { speakers: cast, replyStyle: 'framed' } }, async ($, on) => {
  on('session.messages', () => ({ value: [] as never }))
  for (const surface of ['terminal', 'desktop'] as const) {
    const reply = await $.ui.mount({ plugin: 'prismantis', component: 'AssistantMessage' as const, props: { text: '**Donna:** The staging grant is under way.', isFirstOfReply: true }, viewport: { columns: 80, rows: 20 }, surface })
    expect((await reply.find({ type: 'Text', text: /^⬤ {2}Donna$/ }))?.props.color).toBe('#f7768e')
    expect(await reply.find({ type: 'Text', text: /Donna:/ })).toBeUndefined()
    expect(await reply.find({ type: 'Text', text: /staging grant/ })).toBeDefined()
    await reply.unmount()
  }
})
