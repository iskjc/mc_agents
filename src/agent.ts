import type { Bot } from 'mineflayer'
import { decide, type Profile } from './model.ts'
import { enableMovement, execute, observe } from './minecraft.ts'
import type { Memory } from './memory.ts'

export function runAgent(bot: Bot, profile: Profile, key: string, memory: Memory) {
  let active = false
  let ended = false
  let timer: NodeJS.Timeout | undefined
  let current: AbortController | undefined
  let trigger = '出生'
  let speakers = new Set<string>()
  let previous = ''

  function schedule(delay: number) {
    clearTimeout(timer)
    if (active && !current) timer = setTimeout(turn, delay)
  }

  function wake(reason: string) {
    trigger = reason
    current?.abort()
    schedule(250)
  }

  async function turn() {
    if (!active || current) return
    const controller = new AbortController()
    current = controller
    let delay = profile.idle_seconds * 1000
    const reason = trigger
    trigger = '空闲'
    const participants = speakers
    speakers = new Set()
    try {
      const world = observe(bot)
      const players = [...participants, ...world.entities.flatMap(e => e.player ? [e.player] : [])]
      const decision = await decide(profile, key, {
        trigger: reason, goal: memory.goal(), previous_result: previous, world, memories: memory.recall(players),
      }, controller.signal)
      controller.signal.throwIfAborted()
      memory.setGoal(decision.goal)
      const { action, impression } = decision
      if (impression && players.includes(impression.player)) memory.add('印象', impression.note, impression.player)
      console.log('目标', decision.goal, '动作', JSON.stringify(action))
      if (action.type === 'wait') {
        previous = '已选择等待'
        return
      }
      const peer = action.type === 'say' ? action.recipient ?? (participants.size === 1 ? [...participants][0] : null) : null
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)])
        const result = await execute(bot, action, signal)
        previous = JSON.stringify(action) + ' → ' + result
        memory.add('行动', previous, peer)
      } catch (error) {
        previous = JSON.stringify(action) + ' → ' + String(error)
        memory.add('行动反馈', previous, peer)
      }
      console.log(previous)
      if (!controller.signal.aborted) trigger = '动作已有反馈'
      delay = action.type === 'say' ? profile.idle_seconds * 1000 : 2000
    } catch (error) {
      if (!controller.signal.aborted) console.error('决策失败', String(error))
    } finally {
      current = undefined
      if (ended) memory.close()
      else schedule(controller.signal.aborted ? 250 : delay)
    }
  }

  function hear(player: string, message: string, channel: string) {
    if (!active || player === bot.username) return
    memory.add(channel, message, player)
    speakers.add(player)
    wake(player + (channel === '私聊' ? ' 发来私聊' : ' 在聊天'))
  }

  bot.on('spawn', () => {
    enableMovement(bot)
    active = true
    console.log(profile.name + ' 已进入游戏：' + bot.username)
    wake('出生')
  })
  bot.on('chat', (player, message) => hear(player, message, '公开聊天'))
  bot.on('whisper', (player, message) => hear(player, message, '私聊'))
  bot.on('entityHurt', (entity, source) => {
    if (active && entity === bot.entity) {
      memory.add('受伤', source ? '伤害来源：' + (source.username ?? source.name) : '感到受伤', source?.username)
      wake('受伤')
    }
  })
  bot.on('death', () => {
    active = false
    memory.add('经历', '在游戏中死亡')
    wake('死亡')
  })
  bot.once('end', () => {
    ended = true
    active = false
    clearTimeout(timer)
    if (current) current.abort()
    else memory.close()
  })
}
