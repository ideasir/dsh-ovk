/**
 * dsh-ovk — Client 侧：侧边栏按钮 + OVK Studio 弹窗 + 设置面板
 *
 * 架构：
 *   - settings：通过 connection.api.describe() / update() 读写 settings 命名空间
 *   - RPC：通过 ctx.get("remote.ovk") 调用服务端方法
 *   - 不使用 localStorage，所有持久化走 settings 命名空间
 */
window.__ModuleLoader__.load({
  id: "dsh-ovk",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;

    var react = require("react");

    // ── 常量 ──
    var DEFAULT_OVK_URL = "http://127.0.0.1:1933";
    var DEFAULT_EMBEDDING_MODEL = "bge-m3";
    var DEFAULT_VLM_MODEL = "aplan";

    // 由 apply() 注入的 ctx
    var _ctx = null;

    // ── helpers ──

    // ── OVK 管理：所有操作走服务端 Remote RPC，不直连 OVK ──

    // ── OVK settings helpers ──
    /** 通过 DSH 官方 connection.api.settings 读取 ovk 命名空间的 settings */
    function loadOvkSettings() {
      try {
        var conn = _ctx && _ctx.get("connection");
        if (!conn || !conn.api || !conn.api.settings) return Promise.resolve(null);
        return conn.api.settings.describe({}).then(function (resp) {
          if (!resp || !resp.result || !resp.result.ok) return null;
          var namespaces = (resp.result.value && resp.result.value.namespaces) || [];
          for (var i = 0; i < namespaces.length; i++) {
            if (namespaces[i] && namespaces[i].ns === "ovk") {
              return namespaces[i].value || {};
            }
          }
          return null;
        }).catch(function () { return null; });
      } catch (e) {
        return Promise.resolve(null);
      }
    }

    /** 通过 connection.api.settings 写入 ovk 命名空间的 settings */
    function updateOvkSettings(patch) {
      try {
        var conn = _ctx && _ctx.get("connection");
        if (!conn || !conn.api || !conn.api.settings) return Promise.resolve(null);
        // mutate 用 ops 模式（path-based operations）
        var ops = Object.keys(patch).map(function (key) {
          return { op: "set", path: [key], value: patch[key] };
        });
        return conn.api.settings.mutate({ ns: "ovk", ops: ops });
      } catch (e) {
        return Promise.resolve(null);
      }
    }

    /** 通过 remote 服务调用服务端方法（testRemote / describeCredentials 等） */
    function getRemote() {
      if (!_ctx) return null;
      return _ctx.get("remote.ovk") || null;
    }

    // ── CSS 注入 ──
    function injectStyles() {
      if (document.getElementById("dsh-ovk-styles")) return;
      var css = document.createElement("style");
      css.id = "dsh-ovk-styles";
      css.textContent = [
        ".dsh-ovk-btn { display:flex; align-items:center; justify-content:center; gap:3px; min-width:36px; border:none; border-radius:8px; background:transparent; color:var(--dsw-alias-label-primary, #c9d1d9); cursor:pointer; font-size:14px; font-weight:400; line-height:22px; padding:6px 8px; transition:background .15s; }",
        ".dsh-ovk-btn:hover { background:var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.08)); }",
        ".dsh-ovk-btn svg { flex:none; width:16px; height:16px; }",
        ".dsh-ovk-btn-label { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:14px; font-weight:400; line-height:22px; }",
        ".dsh-ovk-btn-hidden { display:none !important; }",
        ".dsh-ovk-overlay { position:fixed; inset:0; z-index:9999; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,0.6); }",
        ".dsh-ovk-modal { position:relative; width:95vw; height:92vh; max-width:1600px; border-radius:12px; overflow:hidden; background:var(--dsw-specific-surface-fill, #0d1117); box-shadow:0 8px 40px rgba(0,0,0,0.5); display:flex; flex-direction:column; }",
        ".dsh-ovk-modal-header { display:flex; align-items:center; justify-content:space-between; padding:8px 16px; border-bottom:1px solid var(--dsw-alias-border-l2, #30363d); flex:none; }",
        ".dsh-ovk-modal-title { font-size:14px; font-weight:600; color:var(--dsw-alias-label-primary, #c9d1d9); }",
        ".dsh-ovk-modal-close { width:28px; height:28px; border:none; border-radius:6px; background:transparent; color:var(--dsw-alias-label-secondary, #8b949e); cursor:pointer; font-size:16px; display:flex; align-items:center; justify-content:center; }",
        ".dsh-ovk-modal-close:hover { background:var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.08)); color:var(--dsw-alias-label-primary, #c9d1d9); }",
        ".dsh-ovk-modal iframe { flex:1; width:100%; border:none; background:#fff; }",
        ".dsh-ovk-settings { padding:4px 0; }",
        ".dsh-ovk-settings label { display:block; margin-bottom:4px; font-size:13px; color:var(--dsw-alias-label-secondary, #8b949e); }",
        ".dsh-ovk-settings input[type=text] { width:100%; padding:8px 12px; border:1px solid var(--dsw-alias-border-l2, #30363d); border-radius:6px; background:var(--dsw-specific-input-bg, #161b22); color:var(--dsw-alias-label-primary, #c9d1d9); font-size:13px; box-sizing:border-box; margin-bottom:8px; }",
        ".dsh-ovk-settings input:focus { outline:none; border-color:var(--dsw-brand-primary, #58a6ff); }",
        ".dsh-ovk-settings .status { display:flex; align-items:center; gap:6px; padding:6px 10px; border-radius:6px; font-size:12px; margin:8px 0; }",
        ".dsh-ovk-settings .status.ok { background:rgba(35,134,54,0.15); color:#3fb950; }",
        ".dsh-ovk-settings .status.err { background:rgba(248,81,73,0.15); color:#f85149; }",
        ".dsh-ovk-settings .status.info { background:rgba(88,166,255,0.15); color:#58a6ff; }",
        ".dsh-ovk-settings .row { margin-bottom:12px; }",
        ".dsh-ovk-settings .info { font-size:12px; color:var(--dsw-alias-label-tertiary, #484f58); margin-top:2px; }",
        ".dsh-ovk-settings .flex-row { display:flex; align-items:center; gap:8px; }",
        ".dsh-ovk-settings .flex-row input { flex:1; min-width:0; margin-bottom:0 !important; }",
        ".dsh-ovk-settings .actions { display:flex; gap:8px; }",
        ".dsh-ovk-settings .btn { padding:6px 16px; border:none; border-radius:6px; cursor:pointer; font-size:13px; font-weight:500; transition:background .15s; }",
        ".dsh-ovk-settings .btn.primary { background:#238636; color:#fff; }",
        ".dsh-ovk-settings .btn.primary:hover { background:#2ea043; }",
        ".dsh-ovk-settings .btn.primary:disabled { opacity:0.5; cursor:default; }",
        /* 侧边栏底部区域：OVK 按钮和 Settings 按钮并排 */
        ".hHd-Xa_footArea { display:flex !important; flex-direction:row !important; align-items:center; justify-content:space-between; padding:4px 8px; gap:4px; }",
        ".hHd-Xa_footerActions { flex:1 1 50% !important; width:auto !important; order:2; }",
        ".hHd-Xa_settingsArea { flex:1 1 50% !important; width:auto !important; order:1; }",
        ".dsh-ovk-settings .btn.secondary { background:var(--dsw-alias-button-elevated-fill, #21262d); color:var(--dsw-alias-label-primary, #c9d1d9); }",
        ".dsh-ovk-settings .btn.secondary:hover { background:var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.08)); }",
        ".dsh-ovk-settings .toggle-row { display:flex; align-items:center; justify-content:space-between; padding:8px 0; }",
        ".dsh-ovk-settings .toggle-label { font-size:13px; color:var(--dsw-alias-label-primary, #c9d1d9); }",
        ".dsh-ovk-settings .toggle-switch { position:relative; width:36px; height:20px; border-radius:10px; border:none; cursor:pointer; transition:background .2s; }",
        ".dsh-ovk-settings .toggle-switch[data-on=true] { background:#238636; }",
        ".dsh-ovk-settings .toggle-switch[data-on=false] { background:var(--dsw-alias-border-l2, #30363d); }",
        ".dsh-ovk-settings .toggle-switch::after { content:''; position:absolute; top:2px; left:2px; width:16px; height:16px; border-radius:8px; background:#fff; transition:transform .2s; }",
        ".dsh-ovk-settings .toggle-switch[data-on=true]::after { transform:translateX(16px); }",
        ".dsh-ovk-badge { font-size:10px; font-weight:600; padding:0px 5px; border-radius:4px; line-height:14px; letter-spacing:0.5px; text-decoration:none; cursor:pointer; transition:all .15s; }",
        ".dsh-ovk-badge:hover { background:rgba(255,255,255,0.15); }",
        ".dsh-ovk-uninstall { font-size:10px; padding:1px 5px; border-radius:4px; cursor:pointer; line-height:14px; transition:all .15s; }",
        ".dsh-ovk-uninstall:hover { background:rgba(248,81,73,0.2); }",
        ".dsh-ovk-settings .model-row { display:flex; align-items:center; gap:8px; padding:6px 0; }",
        ".dsh-ovk-settings .model-row .model-label { font-size:12px; color:var(--dsw-alias-label-secondary, #8b949e); min-width:80px; }",
        ".dsh-ovk-settings .model-row .model-value { font-size:13px; color:var(--dsw-alias-label-primary, #c9d1d9); font-family:monospace; }",
      ].join("");
      document.head.appendChild(css);
    }

    // ── OVK 图标 SVG ──
    function OvkIcon() {
      return react.createElement("svg", {
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 2,
        strokeLinecap: "round",
        strokeLinejoin: "round",
      },
        react.createElement("circle", { cx: "12", cy: "12", r: "10" }),
        react.createElement("path", { d: "M12 6v6l4 2" })
      );
    }

    // ── 弹窗组件（iframe 直连 OVK Studio）──
    function OvkModal({ src, onClose }) {
      react.useEffect(function () {
        function handleKey(e) { if (e.key === "Escape") onClose(); }
        window.addEventListener("keydown", handleKey);
        return function () { window.removeEventListener("keydown", handleKey); };
      }, [onClose]);
      return react.createElement("div", {
        className: "dsh-ovk-overlay",
        onClick: function (e) { if (e.target === e.currentTarget) onClose(); },
      },
        react.createElement("div", { className: "dsh-ovk-modal" },
          react.createElement("div", { className: "dsh-ovk-modal-header" },
            react.createElement("span", { className: "dsh-ovk-modal-title" }, "\uD83E\uDDE0 OVK \u8BB0\u5FC6\u7CFB\u7EDF"),
            react.createElement("button", {
              className: "dsh-ovk-modal-close",
              onClick: onClose,
              title: "\u5173\u95ED",
            }, "\u2715"),
          ),
          react.createElement("iframe", {
            src: src,
            title: "OpenViking Studio",
            allow: "clipboard-read; clipboard-write",
          }),
        ),
      );
    }

    // ── 设置面板卡片 ──
    function OvkSettingsCard() {
      var _sOpen = react.useState(false);
      var open = _sOpen[0], setOpen = _sOpen[1];

      var _sUrl = react.useState("");
      var urlInput = _sUrl[0], setUrlInput = _sUrl[1];

      var _sStatus = react.useState(null);
      var status = _sStatus[0], setStatus = _sStatus[1];

      var _sShowBtn = react.useState(true);
      var showBtn = _sShowBtn[0], setShowBtn = _sShowBtn[1];

      var _sOvkStatus = react.useState(null);
      var ovkStatus = _sOvkStatus[0], setOvkStatus = _sOvkStatus[1];

      // rootKey 来自 checkLocal（仅展示，不持久化）
      var _sRootKey = react.useState("");
      var rootKey = _sRootKey[0], setRootKey = _sRootKey[1];

      var _sModel = react.useState(null);
      var modelInfo = _sModel[0], setModelInfo = _sModel[1];

      var _sAutoCtx = react.useState(false);
      var autoContext = _sAutoCtx[0], setAutoContext = _sAutoCtx[1];

      var _sRetry = react.useState(0);
      var retryCount = _sRetry[0], setRetryCount = _sRetry[1];

      var _sMemBank = react.useState(null);
      var memBank = _sMemBank[0], setMemBank = _sMemBank[1];

      // User Key 输入（保存后变灰色只读）
      var _sUserKeyInput = react.useState("");
      var userKeyInput = _sUserKeyInput[0], setUserKeyInput = _sUserKeyInput[1];
      var _sUserKeySaved = react.useState(false);
      var userKeySaved = _sUserKeySaved[0], setUserKeySaved = _sUserKeySaved[1];

      // 尝试从 settings 读配置
      function tryLoadSettings(attempt) {
        loadOvkSettings().then(function (val) {
          if (!val) {
            if (attempt < 5) {
              setRetryCount(attempt + 1);
              setTimeout(function () { tryLoadSettings(attempt + 1); }, 1500 * (attempt + 1));
            } else {
              setOvkStatus({ kind: "err", text: "⚠️ 无法读取 OVK 配置" });
            }
            return;
          }
          setRetryCount(0);
          if (val.ovkRemoteUrl !== undefined) setUrlInput(val.ovkRemoteUrl);
          if (val.showSidebarBtn !== undefined) setShowBtn(val.showSidebarBtn !== false);
          if (val.autoContext !== undefined) setAutoContext(!!val.autoContext);
          if (val.ovkInstalled && val.ovkVersion) {
            setOvkStatus({ kind: "ok", text: "✅ OVK 已安装并运行（" + val.ovkVersion + "）" });
            setModelInfo({
              embeddingModel: val.embeddingModel || DEFAULT_EMBEDDING_MODEL,
              vlmModel: val.vlmModel || DEFAULT_VLM_MODEL,
            });
          } else if (val.ovkStatusText) {
            setOvkStatus({ kind: val.ovkInstalled ? "ok" : "err", text: val.ovkStatusText });
          } else {
            setOvkStatus({ kind: "err", text: "❌ OVK 未安装或未运行" });
          }
        }).catch(function () {
          if (attempt < 5) {
            setRetryCount(attempt + 1);
            setTimeout(function () { tryLoadSettings(attempt + 1); }, 1500 * (attempt + 1));
          } else {
            setOvkStatus({ kind: "err", text: "⚠️ 读取 OVK 配置失败" });
          }
        });
      }

      // 初始载入
      react.useEffect(function () {
        setOvkStatus({ kind: "loading", text: "检测 OVK 服务状态..." });
        tryLoadSettings(0);
        setTimeout(handleMemBankStatus, 500);
      }, []);

      // 加载记忆库状态（判断 User Key 是否已保存）
      function handleMemBankStatus() {
        var remote = getRemote();
        if (!remote) return;
        remote.getMemoryBankStatus().then(function(env) {
          var r = env && env.ok ? env.value : env;
          if (r && r.ok) {
            setMemBank(r);
            setUserKeySaved(r.connected === true);
          }
        }).catch(function() {});
      }

      // 检测 OVK 服务 + 显示 Root Key
      function handleCheckService() {
        setOvkStatus({ kind: "loading", text: "检测中..." });
        setRootKey("");
        var remote = getRemote();
        if (!remote || !remote.checkLocal) {
          setOvkStatus({ kind: "err", text: "Remote 服务未就绪" });
          return;
        }
        remote.checkLocal().then(function(envelope) {
          var r = envelope && envelope.ok ? envelope.value : envelope;
          if (r && r.ok) {
            setOvkStatus({ kind: "ok", text: "🟢 OVK 正常运行（" + r.version + "）" });
            if (r.rootKey) setRootKey(r.rootKey);
            setModelInfo(r.modelInfo ? { embeddingModel: r.modelInfo.embedding, vlmModel: r.modelInfo.vlm } : null);
          } else {
            setOvkStatus({ kind: "err", text: "🔴 OVK 未运行或异常" });
          }
        }).catch(function(err) {
          setOvkStatus({ kind: "err", text: "🔴 OVK 未运行或异常: " + (err.message || "未知错误") });
        });
      }

      // 保存 User Key
      function handleSaveUserKey() {
        var key = userKeyInput.trim();
        if (!key) { setStatus({ kind: "err", text: "请输入 User Key" }); return; }
        var remote = getRemote();
        if (!remote || !remote.saveUserKey) {
          setStatus({ kind: "err", text: "Remote 服务未就绪" });
          return;
        }
        setStatus({ kind: "info", text: "验证中..." });
        remote.saveUserKey(key).then(function(envelope) {
          var r = envelope && envelope.ok ? envelope.value : envelope;
          if (r && r.ok) {
            setStatus({ kind: "ok", text: "✅ User Key 已保存" });
            setUserKeyInput("");
            setUserKeySaved(true);
            handleMemBankStatus();
          } else {
            setStatus({ kind: "err", text: (r && r.error) || "保存失败" });
          }
        }).catch(function(err) {
          setStatus({ kind: "err", text: "保存失败: " + (err.message || "未知错误") });
        });
      }

      // 断开连接
      function handleDisconnectBank() {
        var remote = getRemote();
        if (!remote || !remote.disconnectMemoryBank) {
          setStatus({ kind: "err", text: "Remote 服务未就绪" });
          return;
        }
        remote.disconnectMemoryBank().then(function(envelope) {
          setStatus({ kind: "ok", text: "已断开连接" });
          setUserKeySaved(false);
          setMemBank(null);
        }).catch(function() {});
      }

      function toggleSidebarBtn() {
        var next = !showBtn;
        setShowBtn(next);
        updateOvkSettings({ showSidebarBtn: next }).catch(function () {});
      }

      function toggleAutoContext() {
        var next = !autoContext;
        setAutoContext(next);
        updateOvkSettings({ autoContext: next }).catch(function () {});
      }

      function handleSave() {
        setStatus({ kind: "info", text: "保存中..." });
        updateOvkSettings({ ovkRemoteUrl: urlInput.trim() }).then(function () {
          setStatus({ kind: "ok", text: "已保存" });
        }).catch(function (e) {
          setStatus({ kind: "err", text: "保存失败: " + (e.message || e) });
        });
      }

      function handleTest() {
        setStatus({ kind: "info", text: "测试中..." });
        var remote = getRemote();
        var testUrl = urlInput.trim() || DEFAULT_OVK_URL;
        if (remote && remote.testRemote) {
          remote.testRemote(testUrl).then(function (envelope) {
            var body = (envelope && envelope.ok) ? (envelope.value || {}) : (envelope || {});
            setStatus({ kind: body.ok ? "ok" : "err", text: body.text || body.error || "未知错误" });
          }).catch(function (e) {
            setStatus({ kind: "err", text: "测试失败: " + (e.message || e) });
          });
        } else {
          var url = testUrl.replace(/\/+$/, "") + "/health";
          fetch(url, { mode: "cors" })
            .then(function (r) { return r.json(); })
            .then(function (d) {
              if (d && d.healthy === true) {
                setStatus({ kind: "ok", text: "✅ 连接正常（" + (d.version || "?") + "）" });
              } else {
                setStatus({ kind: "ok", text: "✅ 地址可达，但响应异常" });
              }
            })
            .catch(function (err) {
              setStatus({ kind: "err", text: "❌ 无法连接：" + (err.message || "未知错误") });
            });
        }
      }

      // 复制到剪贴板
      function copyToClipboard(text) {
        navigator.clipboard.writeText(text).catch(function () {
          var ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        });
        setStatus({ kind: "ok", text: "已复制" });
      }

      var OVK_VERSION = "0819-rc.7";

      var body = react.createElement("div", { className: "dsh-ovk-settings" },

        // ---- OVK 服务状态指示灯 ----
        react.createElement("div", {
          style: { marginBottom: "10px", padding: "10px 12px", borderRadius: "8px", background: ovkStatus && ovkStatus.kind === "ok" ? "rgba(35,134,54,0.12)" : (ovkStatus && ovkStatus.kind === "err" ? "rgba(248,81,73,0.12)" : "rgba(88,166,255,0.08)"), display: "flex", alignItems: "center", justifyContent: "space-between" },
        },
          react.createElement("div", { style: { display: "flex", alignItems: "center", gap: "8px" } },
            react.createElement("span", { style: { fontSize: "16px" } },
              ovkStatus && ovkStatus.kind === "ok" ? "🟢" : (ovkStatus && ovkStatus.kind === "err" ? "🔴" : "⚪")
            ),
            react.createElement("span", { style: { fontSize: "13px", color: "var(--dsw-alias-label-primary, #c9d1d9)" } },
              ovkStatus ? ovkStatus.text : "未检测"
            ),
          ),
          react.createElement("button", {
            onClick: handleCheckService,
            style: { fontSize: "12px", padding: "4px 12px", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "6px", background: "transparent", color: "var(--dsw-alias-label-primary, #c9d1d9)", cursor: "pointer" },
          }, "检测 OVK 服务"),
        ),

        // ---- 一键安装按钮（OVK 未运行时显示）----
        ovkStatus && ovkStatus.kind === "err" ? react.createElement("div", {
          className: "row",
          style: { marginBottom: "8px" },
        },
          react.createElement("button", {
            className: "btn primary",
            onClick: function () {
              var remote = getRemote();
              if (remote && remote.installOvk) {
                setStatus({ kind: "info", text: "正在安装 OVK..." });
                remote.installOvk().then(function (result) {
                  if (result && result.ok) {
                    setStatus({ kind: "ok", text: result.text });
                    setOvkStatus({ kind: "ok", text: "🟢 OVK 安装完成" });
                  } else {
                    setStatus({ kind: "err", text: (result && result.error) || "安装失败" });
                  }
                }).catch(function (err) {
                  setStatus({ kind: "err", text: "安装失败: " + (err.message || "未知错误") });
                });
              } else {
                setStatus({ kind: "err", text: "Remote 服务未就绪，请手动安装" });
              }
            },
          }, "一键安装 OVK"),
        ) : null,

        // ---- Root Key 展示（仅展示，不缓存）----
        rootKey ? react.createElement("div", {
          style: { marginBottom: "10px", padding: "8px 12px", background: "rgba(88,166,255,0.08)", borderRadius: "6px", border: "1px solid rgba(88,166,255,0.15)" },
        },
          react.createElement("div", { style: { fontSize: "12px", color: "var(--dsw-alias-label-secondary, #8b949e)", marginBottom: "4px" } }, "Root Key（仅展示，不保存）"),
          react.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px" } },
            react.createElement("span", { style: { fontSize: "13px", color: "var(--dsw-alias-label-primary, #c9d1d9)", fontFamily: "monospace", wordBreak: "break-all" } }, rootKey),
            react.createElement("button", {
              onClick: function () { copyToClipboard(rootKey); },
              style: { fontSize: "11px", padding: "2px 8px", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "4px", background: "transparent", color: "rgb(173,178,184)", cursor: "pointer", flexShrink: 0 },
            }, "复制"),
          ),
        ) : null,

        // ---- 分隔 ----
        react.createElement("div", { style: { borderTop: "1px solid var(--dsw-alias-border-l2, #30363d)", margin: "8px 0" } }),

        // ---- User Key 区域（输入/保存/展示）----
        react.createElement("div", { className: "row", style: { marginBottom: "8px" } },
          react.createElement("label", null, "记忆库连接"),
          userKeySaved && memBank && memBank.connected
            ? react.createElement("div", {
                style: { padding: "8px 10px", background: "rgba(35,134,54,0.08)", borderRadius: "6px", border: "1px solid rgba(35,134,54,0.2)", color: "rgb(139, 148, 158)", fontSize: "13px", fontFamily: "monospace", marginBottom: "6px" },
              },
                "✅ 已连接：", memBank.account, "/", memBank.user,
                memBank.apiKey ? react.createElement("div", {
                  style: { marginTop: "6px", fontSize: "11px", wordBreak: "break-all", display: "flex", alignItems: "center", gap: "4px" },
                },
                  "User Key: ", memBank.apiKey,
                  react.createElement("button", {
                    onClick: function () { copyToClipboard(memBank.apiKey); },
                    style: { fontSize: "11px", padding: "2px 6px", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "4px", background: "transparent", color: "rgb(173,178,184)", cursor: "pointer", flexShrink: 0 },
                  }, "复制"),
                ) : null,
              )
            : null,
          userKeySaved
            ? null
            : react.createElement(react.Fragment, null,
                react.createElement("div", { className: "flex-row" },
                  react.createElement("input", {
                    type: "text",
                    value: userKeyInput,
                    placeholder: "在 OVK Studio 创建记忆库后，粘贴 User Key",
                    onChange: function (e) { setUserKeyInput(e.target.value); },
                    onKeyDown: function (e) { if (e.key === "Enter") handleSaveUserKey(); },
                    style: { flex: 1, minWidth: 0, marginBottom: 0 },
                  }),
                  react.createElement("button", { className: "btn primary", onClick: handleSaveUserKey, style: { flexShrink: 0, height: "32px" } }, "保存"),
                ),
                react.createElement("div", { className: "info" },
                  "在 OVK Studio（Web UI）中创建记忆库后，可获取到 User Key。粘贴到此处保存即完成连接。",
                ),
              ),
          userKeySaved
            ? react.createElement("button", {
                onClick: handleDisconnectBank,
                style: { fontSize: "12px", padding: "4px 12px", border: "1px solid rgba(248,81,73,0.3)", borderRadius: "6px", background: "transparent", color: "rgb(248,81,73)", cursor: "pointer" },
              }, "断开连接")
            : null,
        ),

        // ---- 分隔 ----
        react.createElement("div", { style: { borderTop: "1px solid var(--dsw-alias-border-l2, #30363d)", margin: "4px 0 8px" } }),

        // ---- 侧边栏按钮开关 ----
        react.createElement("div", { className: "toggle-row" },
          react.createElement("span", { className: "toggle-label" }, "侧边栏 OVK 记忆体按钮"),
          react.createElement("button", {
            className: "toggle-switch",
            "data-on": showBtn,
            onClick: toggleSidebarBtn,
            "aria-label": showBtn ? "隐藏侧边栏按钮" : "显示侧边栏按钮",
          }),
        ),

        // ---- 自动上下文开关 ----
        react.createElement("div", { className: "toggle-row" },
          react.createElement("span", { className: "toggle-label" }, "自动注入近期记忆到上下文"),
          react.createElement("button", {
            className: "toggle-switch",
            "data-on": autoContext,
            onClick: toggleAutoContext,
            "aria-label": autoContext ? "关闭自动注入" : "开启自动注入",
          }),
        ),

        // ---- 分隔 ----
        react.createElement("div", { style: { borderTop: "1px solid var(--dsw-alias-border-l2, #30363d)", margin: "12px 0 8px" } }),

        // ---- 模型配置信息 ----
        react.createElement("div", { style: { marginBottom: "8px" } },
          react.createElement("div", { style: { fontSize: "13px", fontWeight: 600, color: "var(--dsw-alias-label-primary, #c9d1d9)", marginBottom: "8px" } }, "模型配置"),
          react.createElement("div", { className: "model-row" },
            react.createElement("span", { className: "model-label" }, "限量模型"),
            react.createElement("span", { className: "model-value" }, (modelInfo && modelInfo.embeddingModel) || DEFAULT_EMBEDDING_MODEL),
          ),
          react.createElement("div", { className: "model-row" },
            react.createElement("span", { className: "model-label" }, "记忆提取模型"),
            react.createElement("span", { className: "model-value" }, (modelInfo && modelInfo.vlmModel) || DEFAULT_VLM_MODEL),
          ),
          react.createElement("div", { className: "info", style: { marginTop: "4px" } },
            "以上配置来自 /root/.openviking/ov.conf，修改后需重启 OVK 生效。",
          ),
        ),
      );

      var card = react.createElement("li", {
        style: {
          listStyle: "none",
          background: "rgb(53, 54, 56)",
          border: "1px solid rgba(255, 255, 255, 0.12)",
          borderRadius: "12px",
          overflow: "hidden",
          minWidth: 0,
        },
      },
        react.createElement("button", {
          type: "button",
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            position: "relative",
            width: "100%",
            padding: "14px 16px",
            border: "0px none",
            background: "transparent",
            cursor: "pointer",
            color: "inherit",
            font: "inherit",
            textAlign: "left",
          },
          "aria-expanded": open,
          "aria-label": "Expand: OVK 记忆系统",
          onClick: function () { setOpen(!open); },
        },
          react.createElement("span", {
            style: { display: "flex", flexDirection: "column", gap: "4px" },
          },
            react.createElement("span", {
              style: { display: "flex", alignItems: "baseline", gap: "6px", fontSize: "15px", fontWeight: 600, lineHeight: "21px", color: "rgb(249, 250, 251)" },
            },
              "🧠 OVK 记忆系统",
              react.createElement("span", {
                className: "dsh-ovk-badge",
                style: { color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.2)", cursor: "default", fontSize: "9px", lineHeight: "12px", padding: "0px 4px" },
              }, OVK_VERSION),
            ),
            react.createElement("span", {
              style: { fontSize: "13px", color: "rgb(173, 178, 184)", lineHeight: "19.5px" },
            }, "OpenViking 长期记忆管理系统"),
          ),
          react.createElement("span", {
            style: {
              position: "absolute",
              top: "8px",
              right: "12px",
              display: "flex",
              alignItems: "center",
              gap: "4px",
            },
          },
            react.createElement("a", {
              href: "https://github.com/ideasir/dsh-ovk",
              target: "_blank",
              onClick: function (e) { e.stopPropagation(); },
              className: "dsh-ovk-badge",
              style: { color: "rgba(255,255,255,0.8)", border: "1px solid rgba(255,255,255,0.3)" },
            }, "ideasir"),
            react.createElement("button", {
              onClick: function (e) {
                e.stopPropagation();
                if (!confirm("确定要卸载 dsh-ovk 插件吗？\n\n将删除所有 OVK 配置（ovk-user.conf）。\n删除后需要重启 DSH 生效。")) return;
                var remote = getRemote();
                if (remote && remote.uninstallOvk) {
                  setStatus({ kind: "info", text: "正在卸载..." });
                  remote.uninstallOvk().then(function (r) {
                    if (r && r.ok) {
                      setStatus({ kind: "ok", text: "✅ " + r.text });
                    } else {
                      setStatus({ kind: "err", text: (r && r.error) || "卸载失败" });
                    }
                  }).catch(function (err) {
                    setStatus({ kind: "err", text: "卸载失败: " + err.message });
                  });
                } else {
                  setStatus({ kind: "err", text: "卸载服务未就绪" });
                }
              },
              className: "dsh-ovk-uninstall",
              style: { border: "1px solid rgba(248,81,73,0.4)", background: "transparent", color: "rgba(248,81,73,0.9)" },
            }, "卸载"),
          ),
          react.createElement("svg", {
            width: 14,
            height: 14,
            style: { flex: "none", transform: open ? "rotate(180deg)" : "none", transition: "transform .14s ease-in-out", color: "rgb(173, 178, 184)" },
            viewBox: "0 0 14 14",
            fill: "none",
          },
            react.createElement("path", {
              d: "M3.5 5.25L7 8.75L10.5 5.25",
              stroke: "currentColor",
              strokeWidth: 1.5,
              strokeLinecap: "round",
              strokeLinejoin: "round",
            }),
          ),
        ),
        open ? react.createElement("div", {
          style: { padding: "0 16px 16px", borderTop: "1px solid rgba(255, 255, 255, 0.08)" },
        }, body) : null,
      );
      return card;
    }

    // ── 插件 apply ──
    // exports.inject 确保 slots/connection/remote 在 apply 调用前已就绪
    function apply(ctx) {
      injectStyles();
      _ctx = ctx;

      // 0. 注册客户端 Remote 代理（使 ctx.get("remote.ovk") 可用）
      ctx.effect(function () {
        var parseAsIs = function (v) { return v; };
        return ctx.remote.$mount({
          package: "dsh-ovk",
          descriptors: [
            { id: "dsh-ovk#ovk/describeSettings", service: "ovkRemote", namespace: "ovk", method: "describeSettings", invocation: { kind: "direct" }, parameters: [], result: { mode: "strict", typeSymbol: "OvkSettingsResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/updateSettings", service: "ovkRemote", namespace: "ovk", method: "updateSettings", invocation: { kind: "direct" }, parameters: [{ name: "payload", wire: "payload", source: "json", codec: { mode: "strict", typeSymbol: "OvkSettingsUpdate", schema: { parse: parseAsIs } } }], result: { mode: "strict", typeSymbol: "OvkSettingsUpdateResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/checkLocal", service: "ovkRemote", namespace: "ovk", method: "checkLocal", invocation: { kind: "direct" }, parameters: [], result: { mode: "strict", typeSymbol: "OvkCheckLocalResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/testRemote", service: "ovkRemote", namespace: "ovk", method: "testRemote", invocation: { kind: "direct" }, parameters: [{ name: "url", wire: "url", source: "json", codec: { mode: "strict", typeSymbol: "OvkTestUrl", schema: { parse: parseAsIs } } }], result: { mode: "strict", typeSymbol: "OvkTestRemoteResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/describeDshCredentials", service: "ovkRemote", namespace: "ovk", method: "describeDshCredentials", invocation: { kind: "direct" }, parameters: [], result: { mode: "strict", typeSymbol: "OvkDshCreds", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/installOvk", service: "ovkRemote", namespace: "ovk", method: "installOvk", invocation: { kind: "direct" }, parameters: [], result: { mode: "strict", typeSymbol: "OvkInstallResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/validateRootKey", service: "ovkRemote", namespace: "ovk", method: "validateRootKey", invocation: { kind: "direct" }, parameters: [{ name: "rootKey", wire: "rootKey", source: "json", codec: { mode: "strict", typeSymbol: "OvkRootKey", schema: { parse: parseAsIs } } }], result: { mode: "strict", typeSymbol: "OvkConnectResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/listMemoryBanks", service: "ovkRemote", namespace: "ovk", method: "listMemoryBanks", invocation: { kind: "direct" }, parameters: [{ name: "rootKey", wire: "rootKey", source: "json", codec: { mode: "strict", typeSymbol: "OvkRootKey", schema: { parse: parseAsIs } } }], result: { mode: "strict", typeSymbol: "OvkMemoryBanksResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/createMemoryBank", service: "ovkRemote", namespace: "ovk", method: "createMemoryBank", invocation: { kind: "direct" }, parameters: [{ name: "name", wire: "name", source: "json", codec: { mode: "strict", typeSymbol: "OvkBankName", schema: { parse: parseAsIs } } }, { name: "rootKey", wire: "rootKey", source: "json", codec: { mode: "strict", typeSymbol: "OvkRootKey", schema: { parse: parseAsIs } } }], result: { mode: "strict", typeSymbol: "OvkCreateBankResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/connectMemoryBank", service: "ovkRemote", namespace: "ovk", method: "connectMemoryBank", invocation: { kind: "direct" }, parameters: [{ name: "accountName", wire: "accountName", source: "json", codec: { mode: "strict", typeSymbol: "OvkAccountName", schema: { parse: parseAsIs } } }, { name: "rootKey", wire: "rootKey", source: "json", codec: { mode: "strict", typeSymbol: "OvkRootKey", schema: { parse: parseAsIs } } }], result: { mode: "strict", typeSymbol: "OvkConnectBankResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/deleteMemoryBank", service: "ovkRemote", namespace: "ovk", method: "deleteMemoryBank", invocation: { kind: "direct" }, parameters: [{ name: "accountName", wire: "accountName", source: "json", codec: { mode: "strict", typeSymbol: "OvkAccountName", schema: { parse: parseAsIs } } }, { name: "rootKey", wire: "rootKey", source: "json", codec: { mode: "strict", typeSymbol: "OvkRootKey", schema: { parse: parseAsIs } } }], result: { mode: "strict", typeSymbol: "OvkDeleteBankResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/disconnectMemoryBank", service: "ovkRemote", namespace: "ovk", method: "disconnectMemoryBank", invocation: { kind: "direct" }, parameters: [], result: { mode: "strict", typeSymbol: "OvkDisconnectResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/getMemoryBankStatus", service: "ovkRemote", namespace: "ovk", method: "getMemoryBankStatus", invocation: { kind: "direct" }, parameters: [], result: { mode: "strict", typeSymbol: "OvkStatusResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/provisionAgentUser", service: "ovkRemote", namespace: "ovk", method: "provisionAgentUser", invocation: { kind: "direct" }, parameters: [{ name: "params", wire: "params", source: "json", codec: { mode: "strict", typeSymbol: "OvkProvisionAgentUserParams", schema: { parse: parseAsIs } } }, { name: "rootKey", wire: "rootKey", source: "json", codec: { mode: "strict", typeSymbol: "OvkRootKey", schema: { parse: parseAsIs } } }], result: { mode: "strict", typeSymbol: "OvkProvisionAgentUserResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/showRootKey", service: "ovkRemote", namespace: "ovk", method: "showRootKey", invocation: { kind: "direct" }, parameters: [], result: { mode: "strict", typeSymbol: "OvkRootKeyResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/saveUserKey", service: "ovkRemote", namespace: "ovk", method: "saveUserKey", invocation: { kind: "direct" }, parameters: [{ name: "apiKey", wire: "apiKey", source: "json", codec: { mode: "strict", typeSymbol: "OvkApiKey", schema: { parse: parseAsIs } } }], result: { mode: "strict", typeSymbol: "OvkSaveUserKeyResult", schema: { parse: parseAsIs } } },
            { id: "dsh-ovk#ovk/uninstallOvk", service: "ovkRemote", namespace: "ovk", method: "uninstallOvk", invocation: { kind: "direct" }, parameters: [], result: { mode: "strict", typeSymbol: "OvkUninstallResult", schema: { parse: parseAsIs } } },
          ],
        });
      });

      // 1. 侧边栏按钮（与 Settings 并排）
      ctx.slots.inject("sidebar.footer.action", function () {
        return ctx.slots.register(
          { name: "sidebar.footer.action", id: "ovk", priority: 50 },
          function (props) {
            var _sModal = react.useState(false);
            var modalOpen = _sModal[0], setModalOpen = _sModal[1];

            var _sVis = react.useState(true);
            var btnVisible = _sVis[0], setBtnVisible = _sVis[1];

            var _sStudioUrl = react.useState("");
            var studioUrl = _sStudioUrl[0], setStudioUrl = _sStudioUrl[1];

            react.useEffect(function () {
              var listener = null;
              function refresh() {
                loadOvkSettings().then(function (val) {
                  if (val) {
                    setBtnVisible(val.showSidebarBtn !== false);
                    var base = (val.ovkRemoteUrl || "").trim().replace(/\/+$/, "") || DEFAULT_OVK_URL;
                    setStudioUrl(base + "/studio/");
                  }
                });
              }
              // 初始读取
              refresh();
              // 监听设置变化（设置面板切换开关时实时联动）
              try {
                if (_ctx && _ctx.remote && _ctx.remote.$on) {
                  listener = _ctx.remote.$on("settings/document-updated", refresh);
                }
              } catch (e) { /* 监听失败不影响按钮 */ }
              return function () {
                try { if (listener) listener(); } catch (e) { /* ignore */ }
              };
            }, []);

            // 根据 showBtn 状态动态设置 className
            var btnClass = "dsh-ovk-btn" + (btnVisible ? "" : " dsh-ovk-btn-hidden");
            var modalSrc = window.location.origin + "/ovk/studio/";

            return react.createElement(react.Fragment, null,
              react.createElement("button", {
                className: btnClass,
                onClick: function () { setModalOpen(true); },
                title: "OVK 记忆体",
              },
                react.createElement(OvkIcon, null),
                props.wide ? react.createElement("span", { className: "dsh-ovk-btn-label" }, "OVK记忆体") : null,
              ),
              modalOpen ? react.createElement(OvkModal, {
                src: modalSrc,
                onClose: function () { setModalOpen(false); },
              }) : null,
            );
          }
        );
      });

      // 2. 设置面板折叠卡片
      ctx.slots.inject("settings.plugin.item", function () {
        return ctx.slots.register({
          name: "settings.plugin.item",
          key: "ovk",
          priority: 50,
          inject: function () { return {}; },
        }, OvkSettingsCard);
      });
    }

    exports.apply = apply;
    exports.inject = ["slots", "connection", "remote"];
    return module.exports;
  }
});