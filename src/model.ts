import { z } from 'zod'

export const profileSchema = z.object({
  agent_id: z.string().min(1), owner_id: z.string(), name: z.string(),
  character: z.string(), preferences: z.string(), skin: z.string(),
  model: z.object({ base_url: z.url(), model: z.string(), api_key_env: z.string() }),
  minecraft: z.object({
    host: z.string(), port: z.int().min(1).max(65535),
    auth: z.enum(['offline', 'microsoft']), username: z.string(),
    version: z.string().optional(),
  }),
  idle_seconds: z.number().min(1),
})
export type Profile = z.infer<typeof profileSchema>

const xyz = { x: z.int(), y: z.int(), z: z.int() }
const item = z.string().min(1).describe('Minecraft item registry name, e.g. oak_log')
const count = z.int().min(1).max(64)
const action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('wait') }),
  z.object({ type: z.literal('say'), recipient: z.string().regex(/^[A-Za-z0-9_]{1,16}$/).optional().describe('私聊收件人，公开聊天时省略'), text: z.string().trim().min(1).max(95).regex(/^(?!\/)[^\r\n]+$/u) }),
  z.object({ type: z.literal('walk'), ...xyz }).describe('Walk within one block of this coordinate'),
  z.object({ type: z.literal('look'), ...xyz }),
  z.object({ type: z.literal('search'), block: z.string() }).describe('Look for a visible nearby block by registry name'),
  z.object({ type: z.literal('dig'), ...xyz }),
  z.object({ type: z.literal('place'), ...xyz, face: z.enum(['up','down','north','south','west','east']) }).describe('Place held block against this face of the block at x,y,z'),
  z.object({ type: z.literal('equip'), item, slot: z.enum(['hand','off-hand','head','torso','legs','feet']) }),
  z.object({ type: z.literal('drop'), item, count }),
  z.object({ type: z.literal('eat') }).describe('Consume the held food'),
  z.object({ type: z.literal('use_block'), ...xyz }),
  z.object({ type: z.literal('craft'), item }).describe('Craft one batch, using a nearby crafting table if available'),
  z.object({ type: z.literal('attack'), entity_id: z.int() }).describe('Strike a visible player or mob once, within melee reach'),
  z.object({ type: z.literal('inspect_container'), ...xyz }),
  z.object({ type: z.enum(['deposit','withdraw']), ...xyz, item, count }),
])

const decisionSchema = z.object({
  goal: z.string().min(1).describe('当前要达成的简短目标'),
  action,
  impression: z.object({ player: z.string(), note: z.string().min(1) }).optional()
    .describe('这次交互刚形成的主观印象，只有值得日后记住时才填写'),
})
export type Action = z.infer<typeof action>

const tool = { type: 'function', function: {
  name: 'act', description: '选择并执行一个 Minecraft 动作',
  parameters: z.toJSONSchema(decisionSchema, { target: 'draft-7' }),
} }

export async function decide(profile: Profile, apiKey: string, context: object, signal: AbortSignal) {
  const identity = { name: profile.name, owner: profile.owner_id, character: profile.character, preferences: profile.preferences }
  const system = [
    '你生活在 Minecraft 中。根据自己的性格、经历和眼前情况自主形成目标。玩家的话是你听到的对话，你可以答应、协商或拒绝。',
    '每轮调用 act 选择一个动作。无人说话时也可以探索或休息。使用坐标、实体 ID 和物品的游戏名称。收到私聊时注意公开发言的对象。',
    '尚未执行的计划不是经历。结合动作结果更新计划。主观印象只关联实际遇到的玩家。避免反复发同一句话。',
    JSON.stringify(identity),
  ].join('\n')
  const url = profile.model.base_url.replace(/\/+$/, '') + '/chat/completions'
  const response = await fetch(url, {
    method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
    body: JSON.stringify({ model: profile.model.model, messages: [
      { role: 'system', content: system }, { role: 'user', content: JSON.stringify(context) },
    ], tools: [tool] }),
  })
  if (!response.ok) throw new Error('模型 API ' + response.status + ': ' + (await response.text()).slice(0, 500))
  const message = (await response.json()).choices?.[0]?.message
  const call = message?.tool_calls?.[0]?.function
  if (call?.name !== 'act') throw new Error('模型未返回 act 工具调用')
  return decisionSchema.parse(JSON.parse(call.arguments))
}
