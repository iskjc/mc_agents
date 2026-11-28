import { DatabaseSync } from 'node:sqlite'

export function openMemory(path: string, agentId: string) {
  const db = new DatabaseSync(path)
  db.exec(`
    CREATE TABLE IF NOT EXISTS memories (
      id INTEGER PRIMARY KEY, agent TEXT NOT NULL, kind TEXT NOT NULL,
      player TEXT COLLATE NOCASE, content TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS memories_by_agent ON memories(agent, id);
    CREATE TABLE IF NOT EXISTS goals (agent TEXT PRIMARY KEY, goal TEXT NOT NULL);
  `)
  const insert = db.prepare('INSERT INTO memories(agent, kind, player, content) VALUES (?, ?, ?, ?)')
  const recall = db.prepare(`
    SELECT id, kind, player, content FROM (
      SELECT * FROM (SELECT * FROM memories WHERE agent = ? ORDER BY id DESC LIMIT 14)
      UNION
      SELECT * FROM (SELECT * FROM memories WHERE agent = ? AND player IN
        (SELECT value FROM json_each(?)) ORDER BY id DESC LIMIT 12)
      UNION
      SELECT * FROM (SELECT * FROM memories WHERE agent = ? AND kind = '印象' AND player IN
        (SELECT value FROM json_each(?)) ORDER BY id DESC LIMIT 5)
    ) ORDER BY id
  `)
  const getGoal = db.prepare('SELECT goal FROM goals WHERE agent = ?')
  const setGoal = db.prepare('INSERT INTO goals VALUES (?, ?) ON CONFLICT(agent) DO UPDATE SET goal = excluded.goal')
  return {
    add(kind: string, content: string, player: string | null = null) { insert.run(agentId, kind, player, content) },
    recall(players: string[]) {
      const names = JSON.stringify(players)
      return recall.all(agentId, agentId, names, agentId, names)
    },
    goal() { return getGoal.get(agentId)?.goal ?? null },
    setGoal(goal: string) { setGoal.run(agentId, goal) },
    close() { db.close() },
  }
}
export type Memory = ReturnType<typeof openMemory>
