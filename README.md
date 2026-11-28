# MC Agents · 鲸鱼娘

一个由模型自主行动的 Minecraft Java 版角色。模型根据角色档案、附近环境和 SQLite 中的个人经历，每次选择一个游戏动作。默认使用 DeepSeek 的 OpenAI 兼容接口。

## 启动

使用 Node.js 24.12 或更高版本。当前目录已配好本地依赖，新检出项目时运行 `npm ci`，并把 `.env.example` 复制为 `.env`。

1. 在 `.env` 的 `DEEPSEEK_API_KEY=` 后填写密钥。
2. 在 `config/whale-girl.json` 中填写 Minecraft Java 服务器的 `host` 和 `port`。默认配置连接本机 `127.0.0.1:25565`，以 `offline` 身份登录开发用离线服务器。连接开启正版验证的服务器时，改为 `"auth": "microsoft"`，给 `username` 填一个固定的账号标识，首次启动按终端提示为角色登录有 Java 版游戏资格的微软账号。真人和角色同时进正版服需要各自的游戏身份。
3. 在项目目录运行 `npm start`。玩家加入同一个世界即可和角色聊天。终端会显示当前目标、选择的动作和执行结果。用 Ctrl+C 退出。

## 角色与模型

在角色档案中编辑 `character` 和 `preferences`，可自由填写中文。可选的 `owner_id` 填玩家在游戏里的名字，供角色辨认主人。修改后重启生效。每次出生、听到玩家聊天、受伤或空闲到 `idle_seconds` 时，角色会重新考虑下一步。移动和挖掘可以被新事件打断。

`model.base_url` 填兼容 Chat Completions 的服务根地址，可包含服务所需的 `/v1`。程序会追加 `/chat/completions`。模型需支持函数调用。密钥从 `model.api_key_env` 指定的环境变量读取。

初版动作包括公开聊天、私聊、观察、寻路、搜寻方块、挖掘、放置、装备、丢物、进食、合成、使用方块、查看和存取容器，以及对可见且在近战范围内的玩家或生物挥击。实际交互取决于服务器规则。

经历、主观印象和当前目标保存在 `data/memory.sqlite`，按 `agent_id` 区分。重启时沿用同一 ID 会接续之前的记忆。未来要同时带入第二个角色，可以复制角色档案，为新角色指定独立的 `agent_id` 和游戏身份，在另一个终端运行 `npm start -- config/第二个角色.json`。

## 游戏皮肤

`assets/whale-girl.png` 是 64×64 的苗条手臂（Alex / Slim）皮肤「deepseek大肥鱼」，来自 [LittleSkin 材质库 #912113](https://littleskin.cn/skinlib/show/912113)。在角色使用的 Minecraft Java 账号上导入这张 PNG，选择 Slim。原版正版服从账号档案显示皮肤。离线服若要让其他玩家也看到这张皮肤，需要由该服的皮肤插件或客户端皮肤系统绑定；档案中的本地 PNG 路径仅标明角色素材。[Minecraft 官方皮肤说明](https://www.minecraft.net/en-us/article/what-is-minecraft-skin)

类型检查使用 `npm run check`。
