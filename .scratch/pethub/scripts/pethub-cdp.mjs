const DEBUG_PORT = process.env.PETHUB_CDP_PORT ?? '9222'

export async function listTargets() {
  const response = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)
  return response.json()
}

export function targetUrl(target) {
  return target.url ?? ''
}

export async function connect(target) {
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  let nextId = 1
  const pending = new Map()
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id !== undefined && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) reject(new Error(JSON.stringify(message.error)))
      else resolve(message.result)
    }
  })
  socket.addEventListener('close', () => {
    for (const { reject } of pending.values()) reject(new Error('CDP 连接已关闭'))
    pending.clear()
  })
  return {
    socket,
    send(method, params = {}) {
      const id = nextId++
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })
        socket.send(JSON.stringify({ id, method, params }))
      })
    },
    async evaluate(expression) {
      const result = await this.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      })
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description ?? 'evaluate failed')
      }
      return result.result.value
    },
    close() {
      socket.close()
    },
  }
}

export async function evaluateOnTarget(predicate, expression) {
  const targets = await listTargets()
  const target = targets.find((item) => item.type === 'page' && predicate(item))
  if (!target) throw new Error(`未找到目标窗口：${targets.map((t) => t.url).join(' | ')}`)
  const client = await connect(target)
  try {
    return await client.evaluate(expression)
  } finally {
    client.close()
  }
}

export const petTarget = (item) => !targetUrl(item).includes('window=panel')
export const panelTarget = (item) => targetUrl(item).includes('window=panel')
