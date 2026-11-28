import type { Bot } from 'mineflayer'
import navigation from 'mineflayer-pathfinder'
import { Vec3 } from 'vec3'
import type { Action } from './model.ts'

// Mineflayer sets the player's current eye height for standing and sneaking.
declare module 'prismarine-entity' { interface Entity { eyeHeight: number } }

const { goals, Movements } = navigation
const faces = {
  up: new Vec3(0, 1, 0), down: new Vec3(0, -1, 0),
  north: new Vec3(0, 0, -1), south: new Vec3(0, 0, 1),
  west: new Vec3(-1, 0, 0), east: new Vec3(1, 0, 0),
}

export function enableMovement(bot: Bot) {
  const movements = new Movements(bot)
  // 改动地形由模型明确选择 dig/place。
  movements.canDig = false
  movements.allow1by1towers = false
  movements.scafoldingBlocks = []
  bot.pathfinder.setMovements(movements)
}

function visibleEntity(bot: Bot, entity: Bot['entity']) {
  const eye = bot.entity.position.offset(0, bot.entity.eyeHeight, 0)
  const direction = entity.position.offset(0, entity.height / 2, 0).minus(eye)
  const distance = direction.norm()
  return distance <= 32 && (distance < 0.01 || !bot.world.raycast(eye, direction.normalize(), distance))
}

export function observe(bot: Bot) {
  const position = bot.entity.position
  const entities = Object.values(bot.entities)
    .filter(entity => entity !== bot.entity && entity.isValid && visibleEntity(bot, entity))
    .sort((a, b) => position.distanceTo(a.position) - position.distanceTo(b.position))
    .slice(0, 20)
    .map(e => ({ id: e.id, name: e.username ?? e.name, player: e.username, position: e.position.floored() }))
  const target = bot.blockAtCursor(16)
  return {
    position: position.floored(), dimension: bot.game.dimension, time: bot.time.timeOfDay,
    health: bot.health, hunger: bot.food, held: bot.heldItem?.name ?? null,
    inventory: bot.inventory.items().map(i => ({ name: i.name, count: i.count })),
    standing_on: bot.blockAt(position.offset(0, -0.1, 0))?.name,
    looking_at: target && { name: target.name, position: target.position },
    entities,
  }
}

function reachableBlock(bot: Bot, pos: Vec3) {
  const block = bot.blockAt(pos)
  if (!block || !bot.canSeeBlock(block) || bot.entity.position.offset(0, bot.entity.eyeHeight, 0).distanceTo(pos.offset(0.5, 0.5, 0.5)) > 4.5) {
    throw new Error('看不见或够不到该方块，请先靠近')
  }
  return block
}

export async function execute(bot: Bot, action: Action, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted()
  const pos = 'x' in action ? new Vec3(action.x, action.y, action.z) : null
  const registryItem = 'item' in action ? bot.registry.itemsByName[action.item] : undefined
  if ('item' in action && !registryItem) throw new Error('未知物品 ' + action.item)

  switch (action.type) {
    case 'wait': return '等待'
    case 'say':
      if (action.recipient) bot.whisper(action.recipient, action.text)
      else bot.chat(action.text)
      return '已发送消息：' + action.text
    case 'look':
      await bot.lookAt(pos!.offset(0.5, 0.5, 0.5))
      return '已转向 ' + pos
    case 'walk': {
      const goal = new goals.GoalNear(action.x, action.y, action.z, 1)
      const cancel = () => bot.pathfinder.setGoal(null)
      signal.addEventListener('abort', cancel, { once: true })
      try {
        await bot.pathfinder.goto(goal)
        signal.throwIfAborted()
        if (bot.entity.position.floored().distanceTo(pos!) > 1) throw new Error('未到达目的地')
        return '已到达 ' + bot.entity.position.floored()
      } finally {
        signal.removeEventListener('abort', cancel)
      }
    }
    case 'search': {
      const block = bot.registry.blocksByName[action.block]
      if (!block) throw new Error('未知方块 ' + action.block)
      const positions = bot.findBlocks({ matching: block.id, maxDistance: 24, count: 48 })
      const visible = positions.filter(p => bot.canSeeBlock(bot.blockAt(p)!)).slice(0, 6)
      return visible.length ? action.block + ': ' + visible.join(', ') : '附近没有看到 ' + action.block
    }
    case 'attack': {
      const target = bot.entities[action.entity_id]
      if (!target || !target.isValid || target === bot.entity || !visibleEntity(bot, target) ||
          bot.entity.position.distanceTo(target.position) > 3) throw new Error('目标不在可见近战范围内')
      await bot.lookAt(target.position.offset(0, target.height / 2, 0), true)
      signal.throwIfAborted()
      bot.attack(target)
      return '已向 ' + (target.username ?? target.name) + ' 挥击一次'
    }
    case 'dig': {
      const block = reachableBlock(bot, pos!)
      if (!bot.canDigBlock(block)) throw new Error('无法挖掘 ' + block.name)
      const stop = () => bot.stopDigging()
      signal.addEventListener('abort', stop, { once: true })
      try {
        await bot.dig(block, true, 'raycast')
        return '已挖掘 ' + block.name
      } finally {
        signal.removeEventListener('abort', stop)
      }
    }
    case 'place':
      if (!bot.heldItem) throw new Error('手中没有方块')
      await bot.placeBlock(reachableBlock(bot, pos!), faces[action.face])
      return '已放置方块'
    case 'equip':
      await bot.equip(registryItem!.id, action.slot)
      return '已装备 ' + action.item
    case 'drop':
      await bot.toss(registryItem!.id, null, action.count)
      return '已丢出 ' + action.count + ' ' + action.item
    case 'eat':
      await bot.consume()
      return '已食用'
    case 'use_block':
      await bot.activateBlock(reachableBlock(bot, pos!))
      return '已与方块交互'
    case 'craft': {
      const table = bot.findBlock({ matching: bot.registry.blocksByName.crafting_table.id, maxDistance: 4 })
      const usable = table && bot.canSeeBlock(table) ? table : null
      const recipe = bot.recipesFor(registryItem!.id, null, 1, usable)[0]
      if (!recipe) throw new Error('材料不足或缺少可用的工作台')
      await bot.craft(recipe, 1, usable ?? undefined)
      return '已合成一批 ' + action.item
    }
    case 'inspect_container':
    case 'deposit':
    case 'withdraw': {
      const block = reachableBlock(bot, pos!)
      if (!['chest','trapped_chest','barrel','ender_chest','shulker_box'].includes(block.name) &&
          !block.name.endsWith('_shulker_box')) throw new Error('目标不是储物容器')
      const window = await bot.openContainer(block)
      try {
        signal.throwIfAborted()
        if (action.type === 'inspect_container') return JSON.stringify(window.containerItems().map(i => [i.name, i.count]))
        await window[action.type](registryItem!.id, null, action.count)
        return action.type + ' ' + action.count + ' ' + action.item
      } finally {
        window.close()
      }
    }
  }
}
