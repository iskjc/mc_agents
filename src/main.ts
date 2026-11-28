import { mkdirSync, readFileSync } from 'node:fs'
import mineflayer from 'mineflayer'
import navigation from 'mineflayer-pathfinder'
import { runAgent } from './agent.ts'
import { openMemory } from './memory.ts'
import { profileSchema } from './model.ts'

const profilePath = process.argv[2] ?? 'config/whale-girl.json'
const profile = profileSchema.parse(JSON.parse(readFileSync(profilePath, 'utf8')))
const key = process.env[profile.model.api_key_env]
if (!key) {
  console.error('请在项目目录的 .env 填写 ' + profile.model.api_key_env + ' 后运行 npm start。')
  process.exit(1)
}
mkdirSync('data', { recursive: true })
const memory = openMemory('data/memory.sqlite', profile.agent_id)
const bot = mineflayer.createBot({ ...profile.minecraft, profilesFolder: 'data/login' })
bot.loadPlugin(navigation.pathfinder)
runAgent(bot, profile, key, memory)
bot.on('error', error => { console.error('Minecraft 连接错误', error.message); process.exitCode = 1 })
bot.on('kicked', reason => { console.error('被服务器移出', reason); process.exitCode = 1 })
bot.once('end', reason => console.log('已离开服务器', reason))
process.once('SIGINT', () => bot.quit('退出'))
