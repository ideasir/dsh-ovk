/**
 * dsh-ovk — OVK HTTP 客户端（共享）
 *
 * 支持 http/https，统一超时与错误处理，供 index.js（模型工具）和
 * remote.js（设置面板 RPC）共用。
 */
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'

export const DEFAULT_OVK_URL = 'http://127.0.0.1:1933'

export class OvkHttpError extends Error {
  constructor(message, { statusCode, path, method } = {}) {
    super(message)
    this.name = 'OvkHttpError'
    this.statusCode = statusCode
    this.path = path
    this.method = method
  }
}

export function normalizeBaseUrl(baseUrl) {
  const url = (baseUrl || DEFAULT_OVK_URL).trim().replace(/\/+$/, '')
  if (!/^https?:\/\//i.test(url)) {
    throw new OvkHttpError(`OVK 地址无效: "${baseUrl}"（需要 http(s):// 开头）`)
  }
  return url
}

/**
 * 发一次 OVK JSON 请求。
 * @param {string} baseUrl
 * @param {string} path
 * @param {{ method?: string; apiKey?: string; body?: unknown; headers?: Record<string,string>; timeoutMs?: number }} [options]
 * @returns {Promise<{ statusCode: number; body: any }>}
 */
export function ovkRequest(baseUrl, path, {
  method = 'GET',
  apiKey,
  body,
  headers = {},
  timeoutMs = 15000,
} = {}) {
  return new Promise((resolve, reject) => {
    let url
    try {
      url = new URL(normalizeBaseUrl(baseUrl))
    } catch (e) {
      return reject(e instanceof OvkHttpError ? e : new OvkHttpError(`OVK baseUrl 无效: ${baseUrl}`))
    }

    const payload = body === undefined ? undefined : JSON.stringify(body)
    const reqHeaders = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...headers,
    }
    if (apiKey) reqHeaders['X-API-Key'] = apiKey

    const requestFn = url.protocol === 'https:' ? httpsRequest : httpRequest
    const req = requestFn(
      {
        hostname: url.hostname,
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: path.startsWith('/') ? path : `/${path}`,
        method,
        headers: reqHeaders,
        timeout: timeoutMs,
      },
      (res) => {
        let data = ''
        res.setEncoding('utf-8')
        res.on('data', (chunk) => { data += chunk })
        res.on('end', () => {
          let parsed = null
          if (data) {
            try { parsed = JSON.parse(data) } catch { parsed = { raw: data } }
          }
          resolve({ statusCode: res.statusCode, body: parsed })
        })
      },
    )
    req.on('timeout', () => {
      req.destroy(new OvkHttpError(
        `OVK 请求超时（${timeoutMs}ms）: ${method} ${path} @ ${url.host}`,
        { method, path },
      ))
    })
    req.on('error', (err) => {
      reject(err instanceof OvkHttpError ? err : new OvkHttpError(`OVK 连接失败: ${err.message} @ ${url.host}`))
    })
    if (payload !== undefined) req.write(payload)
    req.end()
  })
}

/** 健康检查快捷方式：返回 { healthy, version, ... } 或 null */
export async function ovkHealth(baseUrl, { apiKey, timeoutMs = 5000 } = {}) {
  try {
    const res = await ovkRequest(baseUrl, '/health', { apiKey, timeoutMs })
    if (res.statusCode === 200 && res.body?.healthy === true) {
      return { ...res.body, _statusCode: 200 }
    }
    return null
  } catch {
    return null
  }
}