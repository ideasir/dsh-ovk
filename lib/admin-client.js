// DSH-OVK Admin: Client-side management functions (bypass Remote RPCs)
// These call the OVK admin API directly from the browser.
// OVK server URL is read from settings (ovkRemoteUrl).
// Root Key 不持久化，每次管理操作由调用方传入。

const OVK_USER_STORAGE_KEY = 'dsh-ovk-user';

function getOvkBaseUrl() {
  try {
    const el = document.querySelector('[placeholder="http://127.0.0.1:1933"]');
    if (el && el.value) return el.value.trim().replace(/\/+$/, '');
  } catch {}
  return 'http://10.10.100.10:1933';
}

function getSavedUser() {
  try { return JSON.parse(localStorage.getItem(OVK_USER_STORAGE_KEY) || 'null'); } catch { return null; }
}

function saveUser(data) {
  try { localStorage.setItem(OVK_USER_STORAGE_KEY, JSON.stringify(data)); } catch {}
}

function clearUser() {
  try { localStorage.removeItem(OVK_USER_STORAGE_KEY); } catch {}
}

async function ovkAdminApi(path, method, body, rootKey) {
  const baseUrl = getOvkBaseUrl();
  const headers = { 'Authorization': 'Bearer ' + rootKey, 'Content-Type': 'application/json' };
  const res = await fetch(baseUrl + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return data;
}

// 验证 Root Key（不持久化）
export async function validateRootKey(rootKey) {
  if (!rootKey || !rootKey.trim()) {
    return { ok: false, error: '请输入管理员密钥（Root Key）' };
  }
  const key = rootKey.trim();
  try {
    const data = await ovkAdminApi('/api/v1/admin/accounts', 'GET', null, key);
    if (data.status !== 'ok') {
      return { ok: false, error: '管理员密钥无效：' + (data.error?.message || '未知错误') };
    }
    const accounts = (data.result || []).map(a => ({
      account_id: a.account_id,
      user_count: a.user_count || 0,
      created_at: a.created_at || '',
    }));
    return { ok: true, text: '✅ 管理密钥验证通过', accounts };
  } catch (e) {
    return { ok: false, error: '验证失败: ' + e.message };
  }
}

// 列出所有记忆库（需要 rootKey 参数，不持久化）
export async function listMemoryBanks(rootKey) {
  if (!rootKey || !rootKey.trim()) return { ok: true, needRoot: true, accounts: [] };
  try {
    const data = await ovkAdminApi('/api/v1/admin/accounts', 'GET', null, rootKey.trim());
    if (data.status !== 'ok') {
      return { ok: false, error: '管理密钥已失效，请重新输入：' + (data.error?.message || '未知错误') };
    }
    const currentUser = getSavedUser();
    const accounts = (data.result || []).map(a => ({
      account_id: a.account_id,
      user_count: a.user_count || 0,
      created_at: a.created_at || '',
      connected: !!(currentUser && currentUser.account === a.account_id),
    }));
    return { ok: true, accounts, current: currentUser ? { account: currentUser.account, user: currentUser.user } : null };
  } catch (e) {
    return { ok: false, error: '获取列表失败: ' + e.message };
  }
}

// 新建记忆库（需要 rootKey 参数，不持久化）
export async function createMemoryBank(name, rootKey) {
  const accountName = (name || '').trim();
  if (!accountName) return { ok: false, error: '请输入记忆库名称' };
  if (!/^[a-zA-Z0-9_-]+$/.test(accountName)) {
    return { ok: false, error: '记忆库名称只能包含字母、数字、下划线、连字符' };
  }
  if (!rootKey || !rootKey.trim()) return { ok: false, error: '请输入管理员密钥（Root Key）' };
  const DSH_USER = 'dsh-robot';
  try {
    const list = await ovkAdminApi('/api/v1/admin/accounts', 'GET', null, rootKey.trim());
    if (list.status === 'ok') {
      const exists = (list.result || []).map(a => a.account_id);
      if (exists.includes(accountName)) {
        return { ok: false, error: '记忆库 ' + accountName + ' 已存在' };
      }
    }
    const createRes = await ovkAdminApi('/api/v1/admin/accounts', 'POST', {
      account_id: accountName, admin_user_id: DSH_USER + '-admin'
    }, rootKey.trim());
    if (createRes.status !== 'ok' || !createRes.result?.user_key) {
      return { ok: false, error: '创建失败：' + (createRes.error?.message || '未知错误') };
    }
    const regRes = await ovkAdminApi('/api/v1/admin/accounts/' + accountName + '/users', 'POST', {
      user_id: DSH_USER, role: 'user'
    }, rootKey.trim());
    const userKey = regRes.result?.user_key;
    if (!userKey) return { ok: false, error: '账号已创建，但 DSH 用户注册失败' };
    const user = { account: accountName, user: DSH_USER, api_key: userKey };
    saveUser(user);
    return { ok: true, text: '✅ 记忆库 ' + accountName + ' 创建并连接成功', account: accountName, user: DSH_USER, key: userKey };
  } catch (e) {
    return { ok: false, error: '创建失败: ' + e.message };
  }
}

// 连接已有记忆库（需要 rootKey 参数，不持久化）
export async function connectMemoryBank(accountName, rootKey) {
  const account = (accountName || '').trim();
  if (!account) return { ok: false, error: '请输入记忆库名称' };
  if (!rootKey || !rootKey.trim()) return { ok: false, error: '请输入管理员密钥（Root Key）' };
  const DSH_USER = 'dsh-robot';
  try {
    const list = await ovkAdminApi('/api/v1/admin/accounts', 'GET', null, rootKey.trim());
    if (list.status === 'ok') {
      const exists = (list.result || []).map(a => a.account_id);
      if (!exists.includes(account)) {
        return { ok: false, error: '记忆库 ' + account + ' 不存在' };
      }
    }
    const usersRes = await ovkAdminApi('/api/v1/admin/accounts/' + account + '/users', 'GET', null, rootKey.trim());
    let userKey = null;
    if (usersRes.status === 'ok') {
      const target = (usersRes.result || []).find(u => u.user_id === DSH_USER);
      if (target?.api_key) userKey = target.api_key;
    }
    if (!userKey) {
      const regRes = await ovkAdminApi('/api/v1/admin/accounts/' + account + '/users', 'POST', {
        user_id: DSH_USER, role: 'user'
      }, rootKey.trim());
      userKey = regRes.result?.user_key;
      if (!userKey) return { ok: false, error: 'DSH 用户注册失败' };
    }
    const user = { account, user: DSH_USER, api_key: userKey };
    saveUser(user);
    return { ok: true, text: '✅ 已连接到记忆库：' + account, account, user: DSH_USER, key: userKey };
  } catch (e) {
    return { ok: false, error: '连接失败: ' + e.message };
  }
}

// 删除记忆库（需要 rootKey 参数，不持久化）
export async function deleteMemoryBank(accountName, rootKey) {
  const account = (accountName || '').trim();
  if (!account) return { ok: false, error: '请输入记忆库名称' };
  if (!rootKey || !rootKey.trim()) return { ok: false, error: '请输入管理员密钥（Root Key）' };
  try {
    const delRes = await ovkAdminApi('/api/v1/admin/accounts/' + account, 'DELETE', null, rootKey.trim());
    if (delRes.status !== 'ok') {
      return { ok: false, error: '删除失败：' + (delRes.error?.message || '未知错误') };
    }
    const current = getSavedUser();
    if (current && current.account === account) clearUser();
    return { ok: true, text: '🗑️ 记忆库 ' + account + ' 已删除', deleted: account };
  } catch (e) {
    return { ok: false, error: '删除失败: ' + e.message };
  }
}

// 断开连接
export async function disconnectMemoryBank() {
  clearUser();
  return { ok: true, text: '已断开记忆库连接' };
}

// 获取当前状态（只反映 User Key 连接状态）
export async function getMemoryBankStatus() {
  const current = getSavedUser();
  return {
    ok: true,
    connected: !!(current && current.api_key),
    account: current?.account || null,
    user: current?.user || null,
    apiKey: current?.api_key || null,
  };
}