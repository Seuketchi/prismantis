export type Speaker = { name: string; color?: string }

export type Speakers = ReadonlyMap<string, Speaker>

export type TurnMessage = {
  role: 'user' | 'assistant'
  text: string
  toolUses?: readonly { tool: string; input?: Record<string, unknown> }[]
  toolResults?: readonly unknown[]
}

const titled = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1)

export const speakersOf = (value: unknown, isColor: (v: unknown) => boolean, longHex: (c: string) => string): Speakers => {
  const found = new Map<string, Speaker>()
  for (const entry of String(value ?? '').split(',')) {
    const [rawKey, rawColor] = entry.split('=')
    const key = rawKey?.trim().toLowerCase()
    if (!key) continue
    const word = key.slice(key.lastIndexOf(':') + 1)
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(word)) continue
    const color = rawColor?.trim()
    found.set(key, { name: titled(word), ...(color && isColor(color) ? { color: longHex(color) } : {}) })
  }
  return found
}

export const skillKey = (skill: string, pluginName?: string): string => {
  const name = skill.trim().toLowerCase().replace(/^\//, '')
  return name.includes(':') || !pluginName ? name : `${pluginName.toLowerCase()}:${name}`
}

const COMMAND = /<command-name>\/?([^<\s]+)<\/command-name>/g
const TYPED = /^\s*\/([a-z0-9_-]+(?::[a-z0-9_-]+)?)(?=\s|$)/i

const loadsOf = (message: TurnMessage, speakers: Speakers): string[] => {
  if (message.role === 'user') {
    const typed = TYPED.exec(message.text)?.[1]
    return [...[...message.text.matchAll(COMMAND)].map(m => m[1]!), ...(typed ? [typed] : [])].map(k => skillKey(k)).filter(k => speakers.has(k))
  }
  return (message.toolUses ?? [])
    .filter(use => use.tool === 'Skill' && typeof use.input?.skill === 'string')
    .map(use => skillKey(String(use.input!.skill)))
    .filter(k => speakers.has(k))
}

const startsTurn = (message: TurnMessage, previous: TurnMessage | undefined): boolean =>
  message.role === 'user' && !(message.toolResults?.length) && previous?.role !== 'user'

export const speakerTurns = (messages: readonly TurnMessage[], speakers: Speakers): Map<string, string> => {
  const said = new Map<string, string>()
  if (speakers.size === 0) return said
  let turn: TurnMessage[] = []
  const settle = () => {
    const loads = turn.map(m => loadsOf(m, speakers))
    const first = loads.flat()[0] ?? ''
    let current = ''
    turn.forEach((message, i) => {
      current = loads[i]!.at(-1) ?? current
      if (message.role === 'assistant' && message.text.trim()) said.set(message.text, current || first)
    })
    turn = []
  }
  messages.forEach((message, i) => {
    if (startsTurn(message, messages[i - 1])) settle()
    turn.push(message)
  })
  settle()
  return said
}

const probeOf = (block: string): string => block.trim().slice(0, 160)

export const speakerOfBlock = (said: ReadonlyMap<string, string>, block: string): string | undefined => {
  const probe = probeOf(block)
  if (!probe) return undefined
  let found: string | undefined
  for (const [text, key] of said) if (text.includes(probe)) found = key
  return found
}
