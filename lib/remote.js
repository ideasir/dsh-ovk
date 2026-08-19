/**
 * dsh-ovk Remote: 服务端 RPC 方法，供客户端设置面板调用
 *
 * 通过 Typert Remote 协议走 api-proxy 授权连接。
 * 不使用 TypeScript 装饰器，改用手动标记 Remote 方法。
 */
import { TypertRemoteService, Remote, remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import { readOvcli, readOvConfig } from './config.js'
import { ovkRequest, ovkHealth, DEFAULT_OVK_URL } from './ovk-client.js'
import { settingsNamespace } from '@deepseek-ai/dsh-settings'

/**
 * 在 plain JS 中手动标记 Remote 方法。
 * 等价于 TypeScript 的 @Remote 装饰器。
 * @param {typeof TypertRemoteService} cls
 * @param {string[]} methodNames — 要暴露为 Remote 的公共方法名
 */
function applyRemoteDecorators(cls, methodNames) {
  for (const name of methodNames) {
    const deco = typeof Remote === 'function' ? Remote(name) : null
    if (typeof deco !== 'function') continue
    const initializers = []
    deco(undefined, {
      kind: 'method',
      name,
      static: false,
      private: false,
      metadata: Symbol.metadata ? Object.create(null) : undefined,
      access: { has() { return true }, get(obj) { return obj[name] } },
      addInitializer(fn) { initializers.push(fn) },
    })
    // 运行 initializer 标记该方法的 prototype
    if (initializers.length) {
      const proto = cls.prototype
      const probe = Object.create(proto)
      for (const fn of initializers) fn.call(probe)
    }
  }
}

class OvkRemoteService extends TypertRemoteService {
  constructor(ctx) {
    super(ctx, 'ovkRemote', { namespace: 'ovk' })
  }

  /** 读取 ovk 设置命名空间（供客户端 settings panel 读取） */
  async describeSettings() {
    try {
      const settings = this.ctx.get('settings')
      if (settings === undefined) return { ok: false, error: '设置服务未就绪' }
      const namespaces = ['ovk'].map((ns) => ({
        ns,
        value: settings.get(settingsNamespace(ns)),
      }))
      return { ok: true, value: { namespaces } }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  /** 更新 ovk 设置命名空间 */
  async updateSettings(payload) {
    try {
      const settings = this.ctx.get('settings')
      if (settings === undefined) return { ok: false, error: '设置服务未就绪' }
      await settings.update(settingsNamespace(payload.ns), payload.patch)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  /** 检测服务器本机 OVK 是否安装运行，并返回 Root Key（仅展示用） */
  async checkLocal() {
    try {
      const health = await ovkHealth(DEFAULT_OVK_URL, { timeoutMs: 5000 })
      if (health) {
        const ovCfg = readOvConfig()
        const ovcli = readOvcli()
        return {
          ok: true,
          version: health.version || '?',
          status: '✅ OVK 已安装并运行',
          rootKey: ovCfg?.rootKey || '',
          modelInfo: ovCfg
            ? {
                embedding: `${ovCfg.embeddingModel} (${ovCfg.embeddingDimension}维)`,
                vlm: `${ovCfg.vlmModel} (${ovCfg.vlmProvider})`,
                rerank: ovCfg.rerankModel,
              }
            : null,
          account: ovcli?.account || 'main',
          user: ovcli?.user || 'default',
        }
      }
      return { ok: false, status: '⚠️ OVK 服务异常', error: 'health check 未返回 positive' }
    } catch (e) {
      return { ok: false, status: '❌ OVK 未安装或未运行', error: e.message }
    }
  }

  /** 测试用户填写的远程地址能否连通 OVK */
  async testRemote(url) {
    const base = (url || '').trim().replace(/\/+$/, '') || DEFAULT_OVK_URL
    try {
      const health = await ovkHealth(base, { timeoutMs: 8000 })
      if (health) {
        return { ok: true, text: `✅ 连接正常（${base}），版本 ${health.version || '?'}` }
      }
      return { ok: true, text: `✅ 地址可达（${base}），但响应异常` }
    } catch (e) {
      return { ok: false, text: `❌ 无法连接（${base}）：${e.message}` }
    }
  }

  /** 获取 DSH 登录凭据信息（读取 /root/.dsh/.credentials.yaml） */
  async describeDshCredentials() {
    try {
      const { readFileSync } = await import('node:fs')
      const raw = readFileSync('/root/.dsh/.credentials.yaml', 'utf-8')
      const entries = raw.split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const idx = line.indexOf(':')
          if (idx < 0) return null
          const key = line.slice(0, idx).trim()
          const value = line.slice(idx + 1).trim()
          return { key, value }
        })
        .filter(Boolean)
      return { ok: true, value: { keys: entries } }
    } catch (e) {
      return { ok: false, value: { keys: [] } }
    }
  }

  /** 一键安装 OVK（仅在未安装时可用） */
  async installOvk() {
    try {
      const health = await ovkHealth(DEFAULT_OVK_URL, { timeoutMs: 3000 })
      if (health) {
        return { ok: false, error: 'OVK 已安装，无需重复安装' }
      }
    } catch { /* 未安装，继续 */ }

    try {
      const { execSync } = await import('node:child_process')
      try {
        const which = execSync('which openviking 2>/dev/null', { encoding: 'utf-8' }).trim()
        if (which) {
          return { ok: false, error: 'openviking 二进制已存在，请检查服务是否启动' }
        }
      } catch { /* 二进制不存在，执行安装 */ }

      execSync('curl -fsSL https://openviking.com/install.sh | bash', { stdio: 'pipe', timeout: 120000 })
      return { ok: true, text: '✅ OVK 安装完成，请刷新页面查看状态' }
    } catch (e) {
      return { ok: false, error: `安装失败: ${e.message}` }
    }
  }

  /** 验证 Root Key 并列出所有账号（不持久化，用完即弃） */
  async validateRootKey(rootKey) {
    if (!rootKey || !rootKey.trim()) {
      return { ok: false, error: '请输入管理员密钥（Root Key）' }
    }
    const key = rootKey.trim()
    try {
      const { ovkRequest, normalizeBaseUrl } = await import('./ovk-client.js')
      const baseUrl = normalizeBaseUrl('http://127.0.0.1:1933')

      // 用 Root Key 验证管理权限（列出 accounts）
      const listRes = await ovkRequest(baseUrl, '/api/v1/admin/accounts', {
        method: 'GET',
        headers: { Authorization: `Bearer ${key}` },
        timeoutMs: 8000,
      })
      if (listRes.statusCode !== 200 || listRes.body?.status !== 'ok') {
        return { ok: false, error: '管理员密钥无效：' + (listRes.body?.error?.message || `HTTP ${listRes.statusCode}`) }
      }

      const accounts = (listRes.body?.result || []).map((a) => ({
        account_id: a.account_id,
        user_count: a.user_count || 0,
        created_at: a.created_at || '',
      }))
      return { ok: true, text: '✅ 管理密钥验证通过', accounts }
    } catch (e) {
      return { ok: false, error: `验证失败: ${e.message}` }
    }
  }

  /** 列出所有记忆库（需要本次传入的 Root Key，不持久化） */
  async listMemoryBanks(rootKey) {
    if (!rootKey || !rootKey.trim()) {
      return { ok: true, needRoot: true, accounts: [] }
    }
    try {
      const { ovkRequest, normalizeBaseUrl } = await import('./ovk-client.js')
      const { readDshOvkUser } = await import('./config.js')
      const baseUrl = normalizeBaseUrl('http://127.0.0.1:1933')

      const listRes = await ovkRequest(baseUrl, '/api/v1/admin/accounts', {
        method: 'GET',
        headers: { Authorization: `Bearer ${rootKey.trim()}` },
        timeoutMs: 8000,
      })
      if (listRes.statusCode !== 200 || listRes.body?.status !== 'ok') {
        return { ok: false, error: '管理密钥已失效，请重新输入：' + (listRes.body?.error?.message || `HTTP ${listRes.statusCode}`) }
      }
      const current = readDshOvkUser()
      const accounts = (listRes.body?.result || []).map((a) => ({
        account_id: a.account_id,
        user_count: a.user_count || 0,
        created_at: a.created_at || '',
        connected: !!(current && current.account === a.account_id),
      }))
      return { ok: true, accounts, current: current ? { account: current.account, user: current.user } : null }
    } catch (e) {
      return { ok: false, error: `获取列表失败: ${e.message}` }
    }
  }

  /** 新建记忆库：创建账号 + DSH 用户，返回 User Key（需要本次传入的 Root Key） */
  async createMemoryBank(name, rootKey) {
    const accountName = (name || '').trim()
    if (!accountName) return { ok: false, error: '请输入记忆库名称' }
    if (!/^[a-zA-Z0-9_-]+$/.test(accountName)) {
      return { ok: false, error: '记忆库名称只能包含字母、数字、下划线、连字符' }
    }
    if (!rootKey || !rootKey.trim()) return { ok: false, error: '请输入管理员密钥（Root Key）' }
    try {
      const { ovkRequest, normalizeBaseUrl } = await import('./ovk-client.js')
      const { writeDshOvkUser, DSH_USER } = await import('./config.js')
      const baseUrl = normalizeBaseUrl('http://127.0.0.1:1933')
      const adminHeaders = { Authorization: `Bearer ${rootKey.trim()}` }

      // 检查是否已存在
      const listRes = await ovkRequest(baseUrl, '/api/v1/admin/accounts', {
        method: 'GET', headers: adminHeaders, timeoutMs: 8000,
      })
      const accounts = (listRes.body?.result || []).map((a) => a.account_id)
      if (accounts.includes(accountName)) {
        return { ok: false, error: `记忆库 ${accountName} 已存在` }
      }

      // 创建账号（返回 admin user key）
      const createRes = await ovkRequest(baseUrl, '/api/v1/admin/accounts', {
        method: 'POST', headers: adminHeaders,
        body: { account_id: accountName, admin_user_id: `${DSH_USER}-admin` },
        timeoutMs: 8000,
      })
      if (createRes.statusCode !== 200 || !createRes.body?.result?.user_key) {
        return { ok: false, error: '创建失败：' + (createRes.body?.error?.message || `HTTP ${createRes.statusCode}`) }
      }
      const adminKey = createRes.body.result.user_key

      // 注册 DSH 用户（返回 user key）
      const regRes = await ovkRequest(baseUrl, `/api/v1/admin/accounts/${accountName}/users`, {
        method: 'POST', headers: adminHeaders,
        body: { user_id: DSH_USER, role: 'user' },
        timeoutMs: 8000,
      })
      const userKey = regRes.body?.result?.user_key || null
      if (!userKey) {
        return { ok: false, error: '账号已创建，但 DSH 用户注册失败' }
      }

      // 自动连接并持久化 User Key
      writeDshOvkUser({ url: baseUrl, account: accountName, user: DSH_USER, api_key: userKey, admin_key: adminKey })
      return { ok: true, text: `✅ 记忆库 ${accountName} 创建并连接成功`, account: accountName, user: DSH_USER, key: userKey }
    } catch (e) {
      return { ok: false, error: `创建失败: ${e.message}` }
    }
  }

  /** 连接已有记忆库：确保 DSH 用户存在，返回 User Key（需要本次传入的 Root Key） */
  async connectMemoryBank(accountName, rootKey) {
    const account = (accountName || '').trim()
    if (!account) return { ok: false, error: '请输入记忆库名称' }
    if (!rootKey || !rootKey.trim()) return { ok: false, error: '请输入管理员密钥（Root Key）' }
    try {
      const { ovkRequest, normalizeBaseUrl } = await import('./ovk-client.js')
      const { writeDshOvkUser, DSH_USER } = await import('./config.js')
      const baseUrl = normalizeBaseUrl('http://127.0.0.1:1933')
      const adminHeaders = { Authorization: `Bearer ${rootKey.trim()}` }

      // 检查账号存在
      const listRes = await ovkRequest(baseUrl, '/api/v1/admin/accounts', {
        method: 'GET', headers: adminHeaders, timeoutMs: 8000,
      })
      const accounts = (listRes.body?.result || []).map((a) => a.account_id)
      if (!accounts.includes(account)) {
        return { ok: false, error: `记忆库 ${account} 不存在` }
      }

      // 列出用户，确保 DSH 用户存在
      const usersRes = await ovkRequest(baseUrl, `/api/v1/admin/accounts/${account}/users`, {
        method: 'GET', headers: adminHeaders, timeoutMs: 8000,
      })
      let userKey = null
      const users = (usersRes.body?.result || []).filter(Boolean)
      const target = users.find((u) => u.user_id === DSH_USER)
      if (target?.api_key) {
        userKey = target.api_key
      } else {
        // 注册 DSH 用户
        const regRes = await ovkRequest(baseUrl, `/api/v1/admin/accounts/${account}/users`, {
          method: 'POST', headers: adminHeaders,
          body: { user_id: DSH_USER, role: 'user' },
          timeoutMs: 8000,
        })
        userKey = regRes.body?.result?.user_key || null
        if (!userKey) return { ok: false, error: 'DSH 用户注册失败' }
      }

      writeDshOvkUser({ url: baseUrl, account, user: DSH_USER, api_key: userKey })
      return { ok: true, text: `✅ 已连接到记忆库：${account}`, account, user: DSH_USER, key: userKey }
    } catch (e) {
      return { ok: false, error: `连接失败: ${e.message}` }
    }
  }

  /** 删除记忆库（需要本次传入的 Root Key） */
  async deleteMemoryBank(accountName, rootKey) {
    const account = (accountName || '').trim()
    if (!account) return { ok: false, error: '请输入记忆库名称' }
    if (!rootKey || !rootKey.trim()) return { ok: false, error: '请输入管理员密钥（Root Key）' }
    try {
      const { ovkRequest, normalizeBaseUrl } = await import('./ovk-client.js')
      const { readDshOvkUser } = await import('./config.js')
      const baseUrl = normalizeBaseUrl('http://127.0.0.1:1933')

      const delRes = await ovkRequest(baseUrl, `/api/v1/admin/accounts/${account}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${rootKey.trim()}` },
        timeoutMs: 8000,
      })
      if (delRes.statusCode !== 200 || delRes.body?.status !== 'ok') {
        return { ok: false, error: '删除失败：' + (delRes.body?.error?.message || `HTTP ${delRes.statusCode}`) }
      }

      // 如果删的是当前连接的库，断开连接
      const current = readDshOvkUser()
      if (current && current.account === account) {
        const { unlinkSync } = await import('node:fs')
        try { unlinkSync('/root/.dsh/ovk-user.conf') } catch {}
      }
      return { ok: true, text: `🗑️ 记忆库 ${account} 已删除`, deleted: account }
    } catch (e) {
      return { ok: false, error: `删除失败: ${e.message}` }
    }
  }

  /** 断开当前记忆库连接 */
  async disconnectMemoryBank() {
    try {
      const { unlinkSync } = await import('node:fs')
      try { unlinkSync('/root/.dsh/ovk-user.conf') } catch {}
      return { ok: true, text: '已断开记忆库连接' }
    } catch (e) {
      return { ok: false, error: `断开失败: ${e.message}` }
    }
  }

  /** 获取当前状态：当前记忆库连接（只反映 User Key 连接状态，与 Root Key 无关） */
  async getMemoryBankStatus() {
    try {
      const { readDshOvkUser } = await import('./config.js')
      const current = readDshOvkUser()
      return {
        ok: true,
        connected: !!(current && current.apiKey),
        account: current?.account || null,
        user: current?.user || null,
        apiKey: current?.apiKey || null,
      }
    } catch {
      return { ok: true, connected: false }
    }
  }

  /**
   * 为指定智能体创建独立 OVK 用户（隔离记忆空间）
   * @param {{ agentId: string, account?: string }} params
   * @param {string} rootKey - 管理员密钥（本次传入，不持久化）
   * 流程：检查用户是否存在 → 创建用户 → 返回 API Key
   */
  async provisionAgentUser(params, rootKey) {
    const { agentId, account } = params || {}
    if (!agentId) return { ok: false, error: '请提供智能体 ID（agentId）' }
    if (!rootKey || !rootKey.trim()) return { ok: false, error: '请输入管理员密钥（Root Key）' }

    try {
      const { ovkRequest, normalizeBaseUrl } = await import('./ovk-client.js')
      const { readDshOvkUser } = await import('./config.js')
      const baseUrl = normalizeBaseUrl('http://127.0.0.1:1933')
      const adminHeaders = { Authorization: `Bearer ${rootKey.trim()}` }

      // 使用当前连接的记忆库，或指定的 account
      const current = readDshOvkUser()
      const targetAccount = (account || current?.account || 'dsh').trim()

      // 检查账号是否存在
      const listRes = await ovkRequest(baseUrl, '/api/v1/admin/accounts', {
        method: 'GET', headers: adminHeaders, timeoutMs: 8000,
      })
      const accounts = (listRes.body?.result || []).map((a) => a.account_id)
      if (!accounts.includes(targetAccount)) {
        return { ok: false, error: `记忆库 ${targetAccount} 不存在，请先创建或连接` }
      }

      // 检查用户是否已存在
      const userId = `agent-${agentId}`
      const usersRes = await ovkRequest(baseUrl, `/api/v1/admin/accounts/${targetAccount}/users`, {
        method: 'GET', headers: adminHeaders, timeoutMs: 8000,
      })
      const users = (usersRes.body?.result || []).filter(Boolean)
      const existing = users.find((u) => u.user_id === userId)
      if (existing?.api_key) {
        return {
          ok: true,
          text: `✅ 智能体 ${agentId} 的 OVK 用户已存在`,
          agentId,
          account: targetAccount,
          user: userId,
          apiKey: existing.api_key,
        }
      }

      // 创建用户
      const regRes = await ovkRequest(baseUrl, `/api/v1/admin/accounts/${targetAccount}/users`, {
        method: 'POST', headers: adminHeaders,
        body: { user_id: userId, role: 'user' },
        timeoutMs: 8000,
      })
      const userKey = regRes.body?.result?.user_key || null
      if (!userKey) {
        return { ok: false, error: '用户创建失败：' + (regRes.body?.error?.message || `HTTP ${regRes.statusCode}`) }
      }

      return {
        ok: true,
        text: `✅ 已为智能体 ${agentId} 创建 OVK 用户`,
        agentId,
        account: targetAccount,
        user: userId,
        apiKey: userKey,
      }
    } catch (e) {
      return { ok: false, error: `创建失败: ${e.message}` }
    }
  }

  /**
   * 从 OVK 配置文件中读取 Root Key 并展示给用户（仅展示，不持久化）
   * 适合一键安装 OVK 后，用户还不知道 Root Key 的场景。
   * 读取 /root/.openviking/ov.conf 的 server.root_api_key
   */
  async showRootKey() {
    try {
      const { readFileSync, existsSync } = await import('node:fs')
      const ovConfPath = '/root/.openviking/ov.conf'
      if (!existsSync(ovConfPath)) {
        return { ok: false, error: '未找到 OVK 配置文件（/root/.openviking/ov.conf），请确认 OVK 已安装。' }
      }
      const raw = readFileSync(ovConfPath, 'utf-8')
      const cfg = JSON.parse(raw)
      const rootKey = cfg.server?.root_api_key
      if (!rootKey) {
        return { ok: false, error: '配置文件中未找到 Root Key，请检查 OVK 安装。' }
      }
      return { ok: true, rootKey }
    } catch (e) {
      return { ok: false, error: `读取失败: ${e.message}` }
    }
  }

  /**
   * 保存用户填写的 User Key 到 ovk-user.conf。
   * User Key 格式：base64(account).base64(user).random —— 自动解析 account/user。
   * 只做格式检查 + 轻量连通验证，不缓存 Root Key。
   * @param {string} apiKey
   */
  async saveUserKey(apiKey) {
    const key = (apiKey || '').trim()
    if (!key) return { ok: false, error: '请输入 User Key' }

    // 解析 account/user（OVK User Key 格式：b64(account).b64(user).random）
    let account = ''
    let user = ''
    const parts = key.split('.')
    if (parts.length >= 2) {
      try {
        account = Buffer.from(parts[0], 'base64').toString('utf-8')
        user = Buffer.from(parts[1], 'base64').toString('utf-8')
      } catch { /* 解析失败则回退空值 */ }
    }
    if (!account) account = 'dsh'
    if (!user) user = 'dsh-robot'

    // 轻量验证：用该 key 调一次 stats，确认有效
    try {
      const { ovkRequest, normalizeBaseUrl } = await import('./ovk-client.js')
      const baseUrl = normalizeBaseUrl('http://127.0.0.1:1933')
      const res = await ovkRequest(baseUrl, '/api/v1/stats/memories', {
        method: 'GET',
        apiKey: key,
        timeoutMs: 8000,
      })
      if (res.statusCode !== 200) {
        return { ok: false, error: 'User Key 验证失败：' + (res.body?.error?.message || `HTTP ${res.statusCode}`) }
      }
    } catch (e) {
      return { ok: false, error: `User Key 验证失败: ${e.message}` }
    }

    try {
      const { writeDshOvkUser } = await import('./config.js')
      writeDshOvkUser({
        url: 'http://127.0.0.1:1933',
        account,
        user,
        api_key: key,
      })
      return { ok: true, text: '✅ User Key 已保存', account, user }
    } catch (e) {
      return { ok: false, error: `保存失败: ${e.message}` }
    }
  }

  /**
   * 干净卸载 dsh-ovk 插件的所有 OVK 相关配置。
   * 删除：ovk-user.conf、settings.yaml 中的 ovk 配置
   * 注意：插件文件本身（dsh-ovk/ 目录）需要用户手动删除或重启后清理
   */
  async uninstallOvk() {
    try {
      const { existsSync, unlinkSync } = await import('node:fs')
      const { readFileSync, writeFileSync } = await import('node:fs')
      const results = []

      // 1. 删除 ovk-user.conf
      const userConfPath = '/root/.dsh/ovk-user.conf'
      if (existsSync(userConfPath)) {
        try { unlinkSync(userConfPath); results.push('ovk-user.conf') } catch {}
      }

      // 2. 清理 settings.yaml 中的 ovk 配置
      const settingsPath = '/root/.dsh/settings.yaml'
      if (existsSync(settingsPath)) {
        try {
          let raw = readFileSync(settingsPath, 'utf-8')
          // 移除 ovk: 开头的段落（从 ovk: 到下一个顶层段落或文件末尾）
          raw = raw.replace(/^ovk:\s*\n([\s\S]*?)(?=\n[a-zA-Z]|\n$)/m, '')
          writeFileSync(settingsPath, raw, 'utf-8')
          results.push('settings.yaml(ovk段)')
        } catch {}
      }

      // 3. 删除 ovk-root.conf（如果存在）
      const rootConfPath = '/root/.dsh/ovk-root.conf'
      if (existsSync(rootConfPath)) {
        try { unlinkSync(rootConfPath); results.push('ovk-root.conf') } catch {}
      }

      if (results.length > 0) {
        return { ok: true, text: `已清理: ${results.join(', ')}。请删除 dsh-ovk 插件目录并重启 DSH。` }
      }
      return { ok: true, text: '未发现 OVK 相关配置文件' }
    } catch (e) {
      return { ok: false, error: `卸载失败: ${e.message}` }
    }
  }
}

// 手动标记 Remote 方法（等价于 TypeScript 的 @Remote 装饰器）
applyRemoteDecorators(OvkRemoteService, [
  'describeSettings',
  'updateSettings',
  'checkLocal',
  'testRemote',
  'describeDshCredentials',
  'installOvk',
  'validateRootKey',
  'listMemoryBanks',
  'createMemoryBank',
  'connectMemoryBank',
  'deleteMemoryBank',
  'disconnectMemoryBank',
  'getMemoryBankStatus',
  'provisionAgentUser',
  'showRootKey',
  'saveUserKey',
  'uninstallOvk',
])

export { OvkRemoteService }