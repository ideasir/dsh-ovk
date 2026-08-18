/**
 * dsh-ovk — 共享配置读取模块
 *
 * 从 /root/.openviking/ 中的配置文件中读取 OVK 连接参数。
 * 统一供 index.js 和 remote.js 使用，消除重复代码。
 *
 * DSH 使用独立的 OVK 用户（account=dsh, user=dsh-robot），
 * 与 yaoyaojiu 的默认用户数据隔离。
 *
 * Root Key 不持久化：用户每次管理操作时主动输入，用完即弃。
 * 仅持久化 User Key（通过 ovk-user.conf 文件），用于日常查/写。
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const OVCLI_DEFAULT = '/root/.openviking/ovcli.conf'
const OV_CONF_PATH = '/root/.openviking/ov.conf'
const DSH_OVK_USER_PATH = '/root/.dsh/ovk-user.conf'

export const DSH_ACCOUNT = 'dsh'
export const DSH_USER = 'dsh-robot'

export function readOvcli(path) {
  try {
    const raw = readFileSync(path || OVCLI_DEFAULT, 'utf-8')
    const cfg = JSON.parse(raw)
    return {
      baseUrl: cfg.url,
      apiKey: cfg.api_key,
      account: cfg.account,
      user: cfg.user,
    }
  } catch {
    return null
  }
}

export function readOvConfig() {
  try {
    const raw = readFileSync(OV_CONF_PATH, 'utf-8')
    const cfg = JSON.parse(raw)
    const ovcli = readOvcli()
    return {
      embeddingModel: cfg.embedding?.dense?.model || 'bge-m3',
      embeddingDimension: cfg.embedding?.dense?.dimension || 1024,
      vlmModel: cfg.vlm?.model || 'aplan',
      vlmProvider: cfg.vlm?.provider || 'openai',
      rerankModel: cfg.rerank?.model || 'bge-reranker-base',
      rootKey: cfg.server?.root_api_key || '',
      userKey: (ovcli && ovcli.apiKey) || '',
      account: (ovcli && ovcli.account) || 'main',
      user: (ovcli && ovcli.user) || 'default',
    }
  } catch {
    return null
  }
}

/**
 * 读取 DSH 专用 OVK 用户配置
 * 返回 { url, account, user, apiKey } 或 null
 */
export function readDshOvkUser() {
  try {
    if (!existsSync(DSH_OVK_USER_PATH)) return null
    const raw = readFileSync(DSH_OVK_USER_PATH, 'utf-8')
    const cfg = JSON.parse(raw)
    return {
      url: cfg.url,
      account: cfg.account,
      user: cfg.user,
      apiKey: cfg.api_key,
    }
  } catch {
    return null
  }
}

/**
 * 写入 DSH 专用 OVK 用户配置
 */
export function writeDshOvkUser(data) {
  const dir = dirname(DSH_OVK_USER_PATH)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(DSH_OVK_USER_PATH, JSON.stringify(data, null, 2), 'utf-8')
}