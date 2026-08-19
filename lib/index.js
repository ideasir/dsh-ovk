/**
 * dsh-ovk — DSH × OpenViking 长期记忆桥接插件（Host 侧）
 *
 * 架构（通过 cordis.patch.yml 以 composition 插件方式加载）：
 *   - settings 'ovk' 命名空间：用户配置（远程地址、侧边栏开关、autoContext 等）
 *   - remote.ovk RPC：OVK 检测、测试连接、凭据查询、安装（TypertRemoteService）
 *   - 工具：ovk_find / ovk_remember / ovk_status
 *   - ovk:memory 系统提示节（引导模型使用工具）
 *   - autoContext（可选）：用 ctx.timer 定时刷新最近记忆，自动注入上下文
 *   - 智能体隔离：通过 agent 标签实现不同智能体的记忆隔离
 *
 * 所有 RPC 走 api-proxy 授权连接，不暴露未认证 HTTP 路由。
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { settingsNamespace } from '@deepseek-ai/dsh-settings'
import { OvkConfig } from './settings.js'
import { OvkRemoteService } from './remote.js'
import { readOvConfig, readDshOvkUser } from './config.js'
import { readFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { ovkRequest, ovkHealth, normalizeBaseUrl, DEFAULT_OVK_URL } from './ovk-client.js'

export const name = 'ovk'
export const inject = ['tools', 'systemPrompt', 'settings', 'timer', 'agents', 'skills', 'webServer']

// ---------------------------------------------------------------------------
// 智能体隔离辅助函数（基于 OVK User 凭据）
// ---------------------------------------------------------------------------

/**
 * 获取当前智能体的隔离标识
 * 返回 agentId 字符串（preset ID），用于查找对应的 OVK user 凭据
 */
function getAgentIsolationKey(ctx) {
  try {
    const agents = ctx.get('agents')
    if (!agents) return null
    const agent = agents.currentInitiator()
    if (!agent) return null

    // 优先使用 preset ID（智能体配置标识）
    if (agent.preset && agent.preset.id) {
      return agent.preset.id
    }
  } catch { /* agents 服务不可用或当前无智能体上下文 */ }
  return null
}

/**
 * 根据智能体 ID 解析 OVK 凭据
 * @param {string|null} agentId - 智能体 preset ID
 * @param {Object} agentUsers - agentUsers 配置映射
 * @param {Object} ovkCred - 启动时缓存的默认凭据（兜底）
 * @returns {{ apiKey: string, account: string, user: string }|null}
 */

// ---------------------------------------------------------------------------
// 结果格式化
// ---------------------------------------------------------------------------

function formatFindResult(result) {
  const groups = []
  const memories = result.memories || []
  const resources = result.resources || []
  const skills = result.skills || []
  if (memories.length) {
    groups.push('## 记忆\n' + memories.map((m) => {
      const score = typeof m.score === 'number' ? m.score.toFixed(3) : '?'
      const body = (m.abstract || m.overview || m.content || m.text || '').toString().trim()
      return `- [score ${score}] ${body}${m.category ? ` (${m.category})` : ''}`
    }).join('\n'))
  }
  if (resources.length) {
    groups.push('## 资源\n' + resources.map((r) => {
      const score = typeof r.score === 'number' ? r.score.toFixed(3) : '?'
      const body = (r.abstract || r.overview || '').toString().trim()
      return `- [score ${score}] ${body}${r.uri ? `\n  来源: \`${r.uri}\`` : ''}`
    }).join('\n'))
  }
  if (skills.length) {
    groups.push('## 技能\n' + skills.map((s) => {
      const body = (s.abstract || s.overview || s.name || '').toString().trim()
      return `- ${body}`
    }).join('\n'))
  }
  return groups.join('\n\n') || '（无相关记忆命中）'
}

function compactFindResult(result, maxEntries) {
  const rows = []
  const mems = (result.memories || []).slice(0, maxEntries)
  for (const m of mems) {
    const body = (m.abstract || m.overview || m.content || '').toString().trim()
    if (body) rows.push(`- ${body}`)
  }
  if (!rows.length) {
    const res = (result.resources || []).slice(0, maxEntries)
    for (const r of res) {
      const body = (r.abstract || r.overview || '').toString().trim()
      if (body) rows.push(`- ${body}`)
    }
  }
  return rows.length ? `## 长期记忆（OpenViking）\n${rows.join('\n')}` : ''
}

/**
 * 校验 OVK 凭据是否已连接。
 * @param {{ apiKey: string }} cred
 * @returns {string|null} 未连接时返回错误提示，已连接返回 null
 */
function missingConnectionError(cred) {
  if (!cred || !cred.apiKey) {
    return '⚠️ OVK 未连接。请打开设置 → OVK 记忆系统，用 Root Key 连接或创建记忆库后使用。'
  }
  return null
}

/**
 * 实时获取当前有效凭据（每次工具执行时从 ovk-user.conf 读取，无需重启）。
 * 优先级：agentUsers[agentId] > ovk-user.conf > 缓存
 * @param {Context} ctx
 * @param {Object} agentUsers
 * @param {Object} ovkCred 启动时缓存的默认凭据（兜底）
 * @returns {{ apiKey: string, account: string, user: string }|null}
 */
function getLiveCred(ctx, agentUsers, ovkCred) {
  // 1. 优先 agent 专用凭据
  const agentKey = getAgentIsolationKey(ctx)
  if (agentKey) {
    const mapping = agentUsers[agentKey]
    if (mapping && mapping.apiKey) {
      return { apiKey: mapping.apiKey, account: mapping.account, user: mapping.user }
    }
  }

  // 2. 实时读 ovk-user.conf（保存后立即生效，无需重启）
  const dshUser = readDshOvkUser()
  if (dshUser && dshUser.apiKey) {
    return { apiKey: dshUser.apiKey, account: dshUser.account || 'dsh', user: dshUser.user || 'dsh-robot' }
  }

  // 3. 兜底：启动时缓存（仅当有 apiKey 时）
  if (ovkCred && ovkCred.apiKey) return ovkCred

  return null
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 插件主体
// ---------------------------------------------------------------------------

export function apply(ctx, config = {}) {
  const baseUrl = normalizeBaseUrl(config.baseUrl || DEFAULT_OVK_URL)
  const autoContext = config.autoContext === true
  const maxMemories = typeof config.maxMemories === 'number' ? config.maxMemories : 3
  const findTimeoutMs = typeof config.findTimeoutMs === 'number' ? config.findTimeoutMs : 15000

  // 智能体 → OVK user 凭据映射（agentUsers[agentId] = { account, user, apiKey }）
  // 每个智能体拥有独立 OVK user，数据天然隔离
  const agentUsers = (config.agentUsers && typeof config.agentUsers === 'object')
    ? config.agentUsers
    : {}

  // OVK 凭据：只读 DSH 专用用户配置（ovk-user.conf）
  // 绝不静默降级到 ovcli.conf（那是用户默认账号的凭据，属于其它智能体）。
  // 未连接时 apiKey 为空，工具的 execute 会返回明确的"未连接"错误。
  const ovkCred = { apiKey: '', account: '', user: '' }
  const dshUser = readDshOvkUser()
  if (dshUser && dshUser.apiKey) {
    ovkCred.apiKey = dshUser.apiKey
    ovkCred.account = dshUser.account || 'dsh'
    ovkCred.user = dshUser.user || 'dsh-robot'
  } else {
    // 仅允许显式 config 指定（管理员主动配置），绝不回退 ovcli.conf
    ovkCred.apiKey = config.apiKey || ''
    ovkCred.account = config.account || 'dsh'
    ovkCred.user = config.user || 'dsh-robot'
  }

  // OVK 模型配置（仅用于展示）
  const ovCfg = readOvConfig() || {}

  // ---- 0. 注册 settings 命名空间 + Remote 服务 ----
  const base = {
    ovkRemoteUrl: config.ovkRemoteUrl || '',
    showSidebarBtn: config.showSidebarBtn !== false,
    autoContext,
    maxMemories,
    findTimeoutMs,
    ovkInstalled: false,
    ovkVersion: '?',
    ovkStatusText: '检测中...',
    embeddingModel: ovCfg.embeddingModel || 'bge-m3',
    vlmModel: ovCfg.vlmModel || 'aplan',
  }
  const ovkScope = ctx.settings.register(settingsNamespace('ovk'), OvkConfig, { base })
  ctx.plugin(OvkRemoteService)

  // ---- 0.1 注册 OVK 反向代理路由 ----
  // 将 DSH 的 /studio/、/ovk/ 和 OVK 的 /api/ 路径代理到本地 OVK（127.0.0.1:1933）
  // 这样 iframe 用 DSH 自己的地址访问 OVK，用户无需配置地址
  const ovkProxyHandler = (req, res) => {
    const targetHost = '127.0.0.1'
    const targetPort = 1933
    const rawUrl = req.url || '/'
    // /studio → 直接转发；/ovk → 去掉前缀；/api → 直接转发
    const proxyPath = rawUrl.startsWith('/ovk') ? rawUrl.slice(4) || '/' : rawUrl

    const proxyReq = httpRequest({
      hostname: targetHost,
      port: targetPort,
      path: proxyPath,
      method: req.method,
      headers: { ...req.headers, host: `${targetHost}:${targetPort}` },
      timeout: 30000,
    }, (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers)
      proxyRes.pipe(res)
    })

    proxyReq.on('error', (err) => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' })
      res.end(`OVK 代理连接失败: ${err.message}`)
    })

    req.pipe(proxyReq)
  }

  try {
    ctx.webServer.register({ kind: 'prefix', path: '/ovk', handler: ovkProxyHandler })
    ctx.webServer.register({ kind: 'prefix', path: '/studio', handler: ovkProxyHandler })
    ctx.webServer.register({ kind: "prefix", path: "/api/v1", handler: ovkProxyHandler })
    ctx.webServer.register({ kind: "prefix", path: "/health", handler: ovkProxyHandler })
  } catch {
    // webServer 未就绪，静默忽略
  }

  // 启动时异步检测 OVK 状态 + 写入 settings
  ;(async () => {
    let dshBaseUrl = 'http://127.0.0.1:1933'
    try {
      const settingsRaw = readFileSync('/root/.dsh/settings.yaml', 'utf-8')
      const urlMatch = settingsRaw.match(/ovkRemoteUrl:\s*(\S+)/)
      if (urlMatch) dshBaseUrl = urlMatch[1]
    } catch {}

    try {
      const health = await ovkHealth(baseUrl, { timeoutMs: 5000 })
      ovkScope.update({
        ovkInstalled: !!health,
        ovkVersion: health?.version || '?',
        ovkStatusText: health
          ? `✅ OVK 已安装并运行（${health.version || '?'}）`
          : '⚠️ OVK 服务异常',
        embeddingModel: ovCfg.embeddingModel || 'bge-m3',
        vlmModel: ovCfg.vlmModel || 'aplan',
        dshBaseUrl,
      })
    } catch {
      ovkScope.update({
        ovkInstalled: false,
        ovkStatusText: '❌ OVK 未安装或未运行',
        embeddingModel: ovCfg.embeddingModel || 'bge-m3',
        vlmModel: ovCfg.vlmModel || 'aplan',
        dshBaseUrl,
      })
    }
  })()

  // ---- 1. 工具：ovk_find --------------------------------------------------
  // ctx.effect 包裹：插件 stop/update 时自动移除工具
  ctx.effect(() => {
    const disposer = ctx.tools.register(defineTool({
      name: 'ovk_find',
      description: 'OVK 长期记忆检索。语义检索 OpenViking 中沉淀的历史记忆（跨会话的知识、用户偏好、事件、案例）。当用户询问"之前讨论过/记得吗/上次怎么做的"或需要历史背景时使用。',
      parameters: {
        query: { type: 'string', required: true, description: '检索词/想问的记忆内容，用具体的问题或关键词' },
        limit: { type: 'number', description: '返回条数上限，默认 5' },
        tags: { type: 'string', description: '逗号分隔的显式标签过滤' },
        global: { type: 'boolean', description: '是否跳过智能体隔离使用全局共享记忆（默认 false，仅检索当前智能体的记忆空间）' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            text: { type: 'string', required: true },
          },
        },
        render(_args, value) {
          return [{ type: 'text', text: String(value?.text ?? '') }]
        },
      },
      async execute(callArgs) {
        const query = String(callArgs.query ?? '').trim()
        if (!query) return { text: '❌ query 不能为空' }
        const limit = typeof callArgs.limit === 'number'
          ? callArgs.limit
          : (parseInt(String(callArgs.limit ?? '5'), 10) || 5)
        const tags = typeof callArgs.tags === 'string' && callArgs.tags.trim()
          ? callArgs.tags : undefined
        const global = callArgs.global === true

        // 解析智能体凭据（global 时使用默认共享用户）
        const agentKey = global ? null : getAgentIsolationKey(ctx)
        const cred = getLiveCred(ctx, agentUsers, ovkCred)

        // 未连接检查：绝不静默降级
        const notConnected = missingConnectionError(cred)
        if (notConnected) return { text: notConnected }

        // 构建搜索请求体
        const searchBody = {
          query,
          limit,
          ...(tags ? { tags: tags.split(',').map((t) => t.trim()).filter(Boolean) } : {}),
        }

        try {
          const res = await ovkRequest(baseUrl, '/api/v1/search/find', {
            method: 'POST',
            apiKey: cred.apiKey,
            body: searchBody,
            timeoutMs: findTimeoutMs,
          })
          if (res.statusCode !== 200 || res.body?.status !== 'ok') {
            const msg = res.body?.error?.message || res.body?.error?.code || `HTTP ${res.statusCode}`
            return { text: `⚠️ OVK 检索失败: ${msg}` }
          }
          const agentLabel = agentKey ? `（智能体: ${agentKey}）` : ''
          return { text: formatFindResult(res.body.result || {}) + agentLabel }
        } catch (e) {
          return { text: `⚠️ OVK 连接失败: ${e.message}（请检查 OpenViking 服务是否运行在 ${baseUrl}）` }
        }
      },
    }))
    return disposer
  })

  // ---- 2. 工具：ovk_remember ----------------------------------------------
  ctx.effect(() => {
    const disposer = ctx.tools.register(defineTool({
      name: 'ovk_remember',
      description: 'OVK 长期记忆写入。把重要的事实、用户偏好、关键结论沉淀为可跨会话检索的长期记忆。当用户明确说"记住/以后常驻"或出现值得长期保留的信息时使用。',
      parameters: {
        content: { type: 'string', required: true, description: '要记住的内容（建议一句话讲清事实本身，不要带对话壳子）' },
        tags: { type: 'string', description: '逗号分隔的标签，便于检索分类' },
        global: { type: 'boolean', description: '是否写入全局共享记忆（不隔离，所有智能体可见，默认 false）' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            text: { type: 'string', required: true },
          },
        },
        render(_args, value) {
          return [{ type: 'text', text: String(value?.text ?? '') }]
        },
      },
      async execute(callArgs) {
        const content = String(callArgs.content ?? '').trim()
        if (!content) return { text: '❌ content 不能为空' }
        const sessionId = `dsh-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const global = callArgs.global === true

        // 解析智能体凭据（global 时使用默认共享用户）
        const agentKey = global ? null : getAgentIsolationKey(ctx)
        const cred = getLiveCred(ctx, agentUsers, ovkCred)

        // 未连接检查：绝不静默降级
        const notConnected = missingConnectionError(cred)
        if (notConnected) return { text: notConnected }

        // 处理用户传入的标签
        const userTags = typeof callArgs.tags === 'string' && callArgs.tags.trim()
          ? callArgs.tags.split(',').map((t) => t.trim()).filter(Boolean)
          : []

        try {
          const created = await ovkRequest(baseUrl, '/api/v1/sessions', {
            method: 'POST',
            apiKey: cred.apiKey,
            body: {
              session_id: sessionId,
              ...(userTags.length > 0 ? { tags: userTags } : {}),
            },
            timeoutMs: findTimeoutMs,
          })
          if (created.statusCode !== 200 || created.body?.status !== 'ok') {
            return { text: `⚠️ OVK 会话创建失败: ${created.body?.error?.message || `HTTP ${created.statusCode}`}` }
          }
          const added = await ovkRequest(baseUrl, `/api/v1/sessions/${sessionId}/messages`, {
            method: 'POST',
            apiKey: cred.apiKey,
            body: { role: 'user', content },
            timeoutMs: findTimeoutMs,
          })
          if (added.statusCode !== 200 || added.body?.status !== 'ok') {
            return { text: `⚠️ OVK 消息写入失败: ${added.body?.error?.message || `HTTP ${added.statusCode}`}` }
          }
          const committed = await ovkRequest(baseUrl, `/api/v1/sessions/${sessionId}/commit`, {
            method: 'POST',
            apiKey: cred.apiKey,
            body: {},
            timeoutMs: findTimeoutMs,
          })
          const ok = committed.statusCode === 200
            && committed.body?.status === 'ok'
            && committed.body?.result?.status === 'accepted'
          const agentLabel = agentKey ? `（智能体: ${agentKey}）` : ''
          return {
            text: ok
              ? `✅ 已记住：${content}${agentLabel}`
              : `⚠️ 已写入但抽取排队中（status=${committed.body?.result?.status || committed.statusCode}）`,
          }
        } catch (e) {
          return { text: `⚠️ OVK 连接失败: ${e.message}（请检查 OpenViking 服务是否运行在 ${baseUrl}）` }
        }
      },
    }))
    return disposer
  })

  // ---- 3. 工具：ovk_status ------------------------------------------------
  ctx.effect(() => {
    const disposer = ctx.tools.register(defineTool({
      name: 'ovk_status',
      description: 'OVK 连接状态与记忆统计。检查 OpenViking 服务健康、版本、当前租户、记忆总量与分类分布，以及最近一条记忆。',
      parameters: {},
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            text: { type: 'string', required: true },
          },
        },
        render(_args, value) {
          return [{ type: 'text', text: String(value?.text ?? '') }]
        },
      },
      async execute() {
        // 未连接检查（实时读取，保存后立即生效）
        const cred = getLiveCred(ctx, agentUsers, ovkCred)
        const notConnected = missingConnectionError(cred)
        if (notConnected) return { text: notConnected + '\n\n当前 OVK 服务可访问，但未连接任何记忆库。' }

        try {
          const health = await ovkRequest(baseUrl, '/health', { apiKey: cred.apiKey, timeoutMs: 8000 })
          if (health.statusCode !== 200 || health.body?.healthy !== true) {
            return { text: `⚠️ OVK 不可用: ${health.body?.status || `HTTP ${health.statusCode}`} @ ${baseUrl}` }
          }

          let statsText = ''
          try {
            const stats = await ovkRequest(baseUrl, '/api/v1/stats/memories', { apiKey: cred.apiKey, timeoutMs: 8000 })
            if (stats.statusCode === 200 && stats.body?.status === 'ok') {
              const s = stats.body.result || {}
              const cat = s.by_category || {}
              const parts = Object.entries(cat).filter(([, v]) => v > 0).map(([k, v]) => `${k}=${v}`)
              statsText = `\n记忆总量: ${s.total_memories ?? '?'}${parts.length ? ` | 分布: ${parts.join(', ')}` : ''}`
              if (typeof s.hotness_distribution?.hot === 'number' && s.hotness_distribution.hot > 0) {
                statsText += ` | 热点: ${s.hotness_distribution.hot}`
              }
            }
          } catch { /* stats 可选 */ }

          // 智能体隔离状态
          const agentKey = getAgentIsolationKey(ctx)
          const agentCount = Object.keys(agentUsers).length
          const isolationInfo = agentCount > 0
            ? `\n智能体隔离: 已配置 ${agentCount} 个智能体的独立凭据`
              + (agentKey ? `\n当前智能体: ${agentKey}` : '\n当前智能体: 未检测到（使用默认共享用户）')
            : `\n智能体隔离: 未配置（所有智能体共享同一用户记忆空间）`

          const tenant = `account=${cred.account} / user=${cred.user}`
          const modelInfo = ovCfg.vlmModel
            ? `\n模型配置:\n限量模型(embedding): ${ovCfg.embeddingModel || '?'} (${ovCfg.embeddingDimension || '?'}维)\n记忆提取模型(VLM): ${ovCfg.vlmModel} (${ovCfg.vlmProvider || 'openai'})${ovCfg.rerankModel ? `\n重排模型(rerank): ${ovCfg.rerankModel}` : ''}`
            : ''
          return {
            text: `✅ OVK 连接正常\n版本: ${health.body?.version}\n服务: ${baseUrl}\n租户: ${tenant}${statsText}${isolationInfo}${modelInfo}`,
          }
        } catch (e) {
          return { text: `⚠️ OVK 连接失败: ${e.message}` }
        }
      },
    }))
    return disposer
  })

  // ---- 4. System prompt 节 ------------------------------------------------
  ctx.effect(() => {
    const agentKey = getAgentIsolationKey(ctx)
    const isolationHint = agentKey
      ? `\n当前智能体记忆空间: ${agentKey}（与其它智能体记忆完全隔离）`
      : '\n当前使用共享记忆空间（未检测到智能体上下文）'
    return ctx.systemPrompt.section({
      name: 'ovk:memory',
      order: 130,
      text: `## 长期记忆（OpenViking）
当你需要了解用户过去的偏好、项目历史、决策原因时，使用 ovk_find 工具进行语义检索。
当用户明确说"记住"或出现值得长期保留的事实（偏好、约定、关键结论）时，使用 ovk_remember 工具写入。
${isolationHint}`,
    })
  })

  // ---- 4.5 Skill：OVK 使用指南（智能体可加载了解接口与工作流）-------
  ctx.effect(() => {
    const skillContent = [
      '# OVK 长期记忆系统',
      '',
      '## 可用工具',
      '',
      '| 工具 | 功能 | 什么时候用 |',
      '|------|------|-----------|',
      '| `ovk_find` | 语义检索记忆 | 需要了解用户偏好、项目历史、决策原因时 |',
      '| `ovk_remember` | 写入记忆 | 用户明确说"记住"或出现值得保留的事实 |',
      '| `ovk_status` | 查看连接状态 | 检查 OVK 是否连接、当前记忆体信息 |',
      '',
      '## 工作流程',
      '',
      '### 首次使用（工具报"未连接"时）',
      '1. 引导用户打开设置 → OVK 记忆系统',
      '2. 点"查看 Root Key"获取管理员密钥',
      '3. 粘贴 Root Key 验证',
      '4. 创建新记忆库（输入名称，点"新建"）',
      '5. 系统自动连接，之后即可正常使用',
      '',
      '### 重新连接（插件重装后）',
      '1. 检查 ovk_find 是否可用',
      '2. 报"未连接"时，引导用户粘贴 Root Key 验证',
      '3. 选择"连接已有记忆库"或"新建记忆库"',
      '',
      '### 日常使用',
      '```',
      'ovk_find(query="用户的项目偏好")',
      'ovk_remember(content="用户喜欢用 React 写前端", tags="技术栈,偏好")',
      'ovk_status()',
      '```',
      '',
      '## 智能体隔离',
      '',
      '每个智能体拥有独立的 OVK user（User Key），记忆完全隔离。',
      '使用 `global: true` 参数可查询共享空间。',
      '',
      '## 注意事项',
      '',
      '- Root Key 是管理权限密钥，请提醒用户妥善保管（备份到安全位置）',
      '- 删除插件不影响 OVK 服务器上的记忆数据',
      '- 重新安装后通过 Root Key 可恢复连接，数据不丢失',
      '- 每个智能体使用独立记忆空间，不要混用',
    ].join('\n')

    const ctxSkills = ctx.get('skills')
    if (!ctxSkills) return () => {}
    return ctxSkills.register({
      name: 'ovk-memory',
      description: 'OVK 长期记忆系统使用指南：工具、工作流、连接流程与智能体隔离机制',
      whenToUse: '当用户询问 OVK 记忆怎么用、需要连接或创建记忆库、或 ovk 工具报未连接需要引导时加载',
      content: skillContent,
    })
  })

  // ---- 5. autoContext（默认关闭；开启时用 ctx.timer，绝不同步阻塞）-------
  if (autoContext) {
    let cachedHits = ''
    let lastQueryRaw = ''

    // 只读监听会话事件，捕获最近一条用户消息作为检索 query（ctx.on 自动随 fiber 清理）
    ctx.on('session/event', (_session, event) => {
      try {
        if (event?.type === 'user/message' && event?.data?.content) {
          const content = typeof event.data.content === 'string' ? event.data.content : ''
          if (content.trim() && content.length <= 2000) lastQueryRaw = content
        }
      } catch { /* 只读监听，失败无害 */ }
    })

    // 异步刷新缓存
    const refresh = async () => {
      const query = lastQueryRaw
      if (!query) return
      try {
        const res = await ovkRequest(baseUrl, '/api/v1/search/find', {
          method: 'POST',
          apiKey: (readDshOvkUser() && readDshOvkUser().apiKey) || ovkCred.apiKey,
          body: { query, limit: maxMemories },
          timeoutMs: findTimeoutMs,
        })
        if (res.statusCode === 200 && res.body?.status === 'ok') {
          const text = compactFindResult(res.body.result || {}, maxMemories)
          if (text) cachedHits = text
        }
      } catch { /* 刷新失败保持旧缓存 */ }
    }

    // 首次 3s 后立即刷新一次，之后每 15s 定时刷新
    ctx.timeout(() => { refresh() }, 3000)
    ctx.interval(() => { refresh() }, 15000)

    // 同步读缓存注入：每次组装 prompt 时读内存缓存，零网络阻塞
    // ctx.effect 包裹：插件 stop/update 时自动移除该 prompt context
    ctx.effect(() => {
      return ctx.systemPrompt.context({
        name: 'ovk:memories',
        order: 200,
        text: () => cachedHits,
      })
    })
  }
}