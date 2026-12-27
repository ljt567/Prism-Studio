/* Prism Studio front-end — no external dependencies. */
(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmtWeight = (v) => Number(v).toFixed(2).replace(/0$/, '');
  const safeUrl = (u) => /^https?:\/\//i.test(String(u || '')) ? String(u) : '#';
  const ACTIVE = new Set(['starting', 'translating', 'preparing', 'submitting', 'queued', 'running']);
  const state = {
    config: null, cp: null, char: null, styles: new Set(), weights: {},
    currentRecord: null, history: [], jobId: null, pollTimer: null, pollFails: 0,
    previewBusy: false, initialized: false, jobViewActive: false,
    picking: false, services: null, healthTimer: null, restarting: false, pollHealth: null,
    savedStyles: [], activeStyleId: null, activeStyle: null,
    reverseFile: null, reverseResult: null, reverseBusy: false, llm: null,
    showAllLoras: false, historyPage: 0, currentImageIndex: 0,
    promptLibrary: null, libraryCategory: 'all', librarySearch: '',
    libraryDraft: new Map(), librarySelected: new Map(), libraryBusy: false,
    expandBusy: false, expandSource: '', libraryLimit: 240,
    viewerMode: 'record', stylePreviewId: null, loraManageId: null,
    envInfo: null, envJobId: null, envJobTimer: null, envAutoAnima: ''
  };
  const HISTORY_PAGE_SIZE = 6;
  const examples = [
    {tag:'🐱 Gemini · 沙发掌机', lora:'gemini_cat', text:'Gemini猫娘半身构图，窝在柔软的沙发上双手拿着掌上游戏机打游戏，温柔微笑着看向镜头，温馨客厅的暖色台灯灯光，普通非NSFW'},
    {tag:'🐳 鲸鱼娘 · 宫廷逆光', lora:'deepseek_whale', text:'DeepSeek鲸鱼娘，穿短款女仆装，坐在欧式华丽宫廷大厅的石质窗台上，身体微侧后仰、单手撑着、双腿交叠，稍微低头歪头看镜头，暖金色阳光从高窗斜射成光束，高端细腻的半厚涂插画质感，普通非NSFW'},
    {tag:'🎤 爱弥斯 · 夜晚演唱会', lora:'aemeath', text:'爱弥斯穿v2.0默认华丽舞台服装，在夜晚演唱会的巨大舞台上拿着麦克风唱歌，聚光灯打在身上，彩色应援光棒如星海，动态全身，普通非NSFW'},
    {tag:'♟️ 刻德律菈 · 宫廷棋局', lora:'cerydra', text:'刻德律菈穿默认蓝色礼服，坐在华丽宫廷棋室的棋盘前，一手优雅地拈起蓝色国际象棋棋子，侧头微笑看向镜头，暖色灯光与精致背景，普通非NSFW'},
    {tag:'⚡ Kay · 微风草原', lora:'kay', text:'小刻Kay在金绿色草原上旅行，穿作者默认服装，回头望向镜头露出小虎牙，长发和尾巴随风飘动，傍晚金色阳光，半身近景插画，普通非NSFW'}
  ];

  async function api(path, options = {}) {
    const res = await fetch(path, options);
    let data = null;
    const txt = await res.text();
    try { data = txt ? JSON.parse(txt) : {}; } catch { data = { error: txt.slice(0, 300) }; }
    if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
    return data;
  }
  let toastTimer = null;
  function toast(message, error = false) {
    const el = $('#toast');
    el.textContent = message;
    el.className = 'toast show' + (error ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, error ? 5200 : 3200);
  }
  const loraById = (id) => state.config?.loras.find((l) => l.id === id);
  const cpById = (id) => state.config?.checkpoints.find((c) => c.id === id);
  const selectedLoras = () => {
    const ids = [];
    if (state.char) ids.push(state.char);
    for (const id of state.styles) ids.push(id);
    return ids.map(loraById).filter(Boolean);
  };

  function updateHealth(h) {
    h = h || {};
    const svc = h.services || state.services || {};
    if (h.services) state.services = h.services;
    const comfy = h.comfy ?? svc.comfy ?? false;
    const anima = h.anima ?? svc.anima ?? false;
    const starting = svc.state === 'starting' || (!!svc.pid && !comfy);
    const badge = $('#comfyBadge');
    if (comfy && anima) {
      badge.className = 'status-pill online';
      $('#comfyText').textContent = 'AnimaTool 已连接 · GPU 就绪';
    } else if (comfy) {
      badge.className = 'status-pill warn';
      $('#comfyText').textContent = 'ComfyUI 已连接 · AnimaTool 加载中…';
    } else if (starting) {
      badge.className = 'status-pill checking';
      $('#comfyText').textContent = '正在后台启动 AnimaTool…';
    } else {
      badge.className = 'status-pill offline';
      $('#comfyText').textContent = 'AnimaTool 离线 · 点击重试';
    }
    if (state.config) { state.config.comfyOnline = comfy; state.config.animaOnline = anima; }
    if (state.restarting) {
      if (svc.state === 'running' && comfy && anima) {
        state.restarting = false; resetRestartButton();
        toast('✓ ComfyUI 已重启完成并释放了模型缓存，现在可以切换底模继续生图');
      } else if (svc.state === 'failed') {
        state.restarting = false; resetRestartButton();
        toast('ComfyUI 重启失败：' + (svc.message || '未知错误'), true);
      }
    }
  }

  function resetRestartButton() {
    const btn = $('#btnRestartComfy'); if (!btn) return;
    btn.disabled = false; btn.textContent = '⟳ 重启 ComfyUI';
  }

  async function restartComfyUI() {
    if (state.restarting) return;
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再重启 ComfyUI'); return; }
    if (!window.confirm('重启 ComfyUI 会清空已缓存的底模 / LoRA 与显存占用，约 30–45 秒恢复。\n切换 Anima ↔ SDXL 底模前重启可以释放内存。确定现在重启吗？')) return;
    state.restarting = true;
    const btn = $('#btnRestartComfy'); btn.disabled = true; btn.textContent = '◌ 正在重启…';
    try {
      const r = await api('/api/services/restart', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
      state.services = r.services || state.services;
      if (state.config) { state.config.comfyOnline = false; state.config.animaOnline = false; }
      updateHealth({comfy: false, anima: false, services: r.services || {state: 'starting'}});
      toast('ComfyUI 正在后台重启（约 30–45 秒），完成后会自动提示');
      if (typeof state.pollHealth === 'function') { clearTimeout(state.healthTimer); state.healthTimer = setTimeout(state.pollHealth, 600); }
    } catch (e) { state.restarting = false; resetRestartButton(); toast(e.message, true); }
  }

  async function ensureServices(force = false) {
    try {
      const r = await api('/api/ensure-services', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({force})});
      if (r.services) {
        state.services = r.services;
        if (state.config) { state.config.comfyOnline = r.services.comfy; state.config.animaOnline = r.services.anima; }
        if (!state.jobId) updateHealth({comfy: r.services.comfy, anima: r.services.anima, services: r.services});
      }
      return r.services || null;
    } catch (e) { return null; }
  }

  /* ---------- AI endpoint settings ---------- */
  function updateAITopStatus(cfg) {
    const btn = $('#btnToggleAISettings'); if (!btn) return;
    const host = String(cfg?.apiHost || '').trim();
    const model = String(cfg?.model || '').trim();
    const hasKey = !!cfg?.hasKey;
    const ready = !!(host && model && hasKey);
    btn.classList.toggle('ai-ready', ready);
    btn.classList.toggle('ai-missing', !ready);
    const st = $('#aiTopStatus');
    if (st) st.textContent = ready ? '已配置' : (!hasKey ? '待配置 Key' : (!model ? '待选模型' : '待填地址'));
    btn.title = ready
      ? `AI 接口与模型：${model} · Key 已配置（${cfg.source === 'relay.json' ? '默认 relay.json' : '已自定义'}）— 点击修改接口地址、API Key 或模型`
      : 'AI 接口尚未配置完整：点击这里填写接口地址、API Key 并选择模型（新手建议先完成这一步）';
  }

  async function loadLLMConfig() {
    try {
      const cfg = await api('/api/llm/config');
      state.llm = cfg;
      $('#llmHost').value = cfg.apiHost || '';
      $('#llmModel').value = cfg.model || '';
      $('#llmVisionModel').value = cfg.visionModel || '';
      $('#llmKey').value = '';
      $('#llmKeyHint').textContent = cfg.hasKey ? `（已保存 ${cfg.keyHint}，留空保持不变）` : '（尚未保存 Key）';
      $('#webSearch').checked = !!cfg.webSearch;
      $('#aiSummary').textContent = `${cfg.model || '未选模型'} · ${cfg.hasKey ? 'Key 已配置' : '未配置 Key'}${cfg.source === 'relay.json' ? ' · 默认 relay.json' : ' · 已自定义'}`;
      updateAITopStatus(cfg);
    } catch (e) {
      $('#llmStatus').textContent = '读取 AI 设置失败：' + e.message;
      updateAITopStatus(null);
      const st = $('#aiTopStatus'); if (st) st.textContent = '读取失败';
    }
  }

  async function saveLLMConfig() {
    const btn = $('#btnSaveLLM'); if (!btn) return;
    btn.disabled = true; $('#llmStatus').textContent = '正在保存…';
    try {
      const r = await api('/api/llm/config', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({
        apiHost: $('#llmHost').value.trim(), apiKey: $('#llmKey').value.trim(), model: $('#llmModel').value.trim(),
        visionModel: $('#llmVisionModel').value.trim(), webSearch: $('#webSearch').checked
      })});
      state.llm = r.config;
      await loadLLMConfig();
      $('#llmStatus').textContent = '✓ 已保存';
      toast('AI 接口设置已保存');
    } catch (e) { $('#llmStatus').textContent = '保存失败：' + e.message; toast(e.message, true); }
    finally { btn.disabled = false; }
  }

  async function fetchLLMModels() {
    const btn = $('#btnFetchModels'); if (!btn) return;
    btn.disabled = true; $('#llmStatus').textContent = '正在获取模型列表…';
    try {
      const r = await api('/api/llm/models', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({apiHost: $('#llmHost').value.trim(), apiKey: $('#llmKey').value.trim()})});
      const list = $('#llmModelList'); list.innerHTML = (r.models || []).map((m) => `<option value="${esc(m)}"></option>`).join('');
      $('#llmStatus').textContent = `✓ 获取到 ${(r.models || []).length} 个模型，可在输入框下拉选择`;
      if ((r.models || []).length) {
        if (!$('#llmModel').value.trim()) $('#llmModel').value = r.models[0];
        toast(`已获取 ${r.models.length} 个模型，选好后点「保存 AI 设置」`);
      } else toast('接口返回了空的模型列表，可手动输入模型名', true);
    } catch (e) { $('#llmStatus').textContent = '获取失败：' + e.message; toast(e.message, true); }
    finally { btn.disabled = false; }
  }

  function openDialogEl(sel) {
    const d = $(sel); if (!d) return;
    if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); }
    else d.setAttribute('open', '');
  }
  function closeDialogEl(sel) {
    const d = $(sel); if (!d) return;
    if (typeof d.close === 'function') { if (d.open) d.close(); }
    else d.removeAttribute('open');
  }
  const openAISettingsDialog = () => openDialogEl('#aiSettings');
  const closeAISettingsDialog = () => closeDialogEl('#aiSettings');
  const openReverseDialog = () => openDialogEl('#reverseTool');
  const closeReverseDialog = () => closeDialogEl('#reverseTool');
  const openExpandDialogEl = () => openDialogEl('#expandDialog');
  const closeExpandDialogEl = () => closeDialogEl('#expandDialog');
  const openLibraryDialogEl = () => openDialogEl('#libraryDialog');
  const closeLibraryDialogEl = () => closeDialogEl('#libraryDialog');

  /* ---------- environment paths & one-click component downloads ---------- */
  function envJoin(base, tail) {
    return String(base || '').replace(/[\\/]+$/, '') + '\\' + String(tail || '').replace(/^[\\/]+/, '');
  }

  function syncEnvAnimaFromComfy() {
    const cp = $('#envComfyPath').value.trim();
    if (!cp) return;
    const auto = envJoin(cp, 'ComfyUI\\custom_nodes\\ComfyUI-AnimaTool');
    const cur = $('#envAnimaPath').value.trim();
    if (!cur || cur === state.envAutoAnima) {
      $('#envAnimaPath').value = auto;
      state.envAutoAnima = auto;
    }
  }

  function setEnvButtons(active) {
    ['#btnDownloadComfy', '#btnDownloadAnima', '#btnEnvSave', '#btnPickComfy', '#btnPickAnima'].forEach((sel) => {
      const b = $(sel); if (b) b.disabled = !!active;
    });
    const cancel = $('#btnEnvCancel'); if (cancel) cancel.hidden = !active;
  }

  function renderEnvInfo(r) {
    const box = $('#envCurrentInfo'); if (!box) return;
    const comfyOk = r.comfyValid ? '<span class="ok">✓ 有效</span>' : '<span class="warn">✗ 未找到 ComfyUI\\main.py</span>';
    const animaOk = r.animaToolExists ? '<span class="ok">✓ 已检测到</span>' : '<span class="warn">未检测到（可选）</span>';
    box.innerHTML = `<b>当前运行中的位置：</b><br>ComfyUI：<code>${esc(r.comfyPortable)}</code> ${comfyOk}<br>AnimaTool：<code>${esc(r.animaToolDir)}</code> ${animaOk}<br><b>配置文件：</b>${esc(r.configFile)}${r.configExists ? '' : '（尚未创建，保存时生成）'}。修改路径并保存后，需要重启 Prism Studio 才会按新位置启动。`;
  }

  async function loadEnvInfo(fillInputs = true) {
    try {
      const r = await api('/api/environment');
      state.envInfo = r;
      if (fillInputs) {
        $('#envComfyPath').value = r.comfyPortable || '';
        $('#envAnimaPath').value = r.animaToolDir || '';
        const defaultFromComfy = envJoin(r.comfyPortable || '', 'ComfyUI\\custom_nodes\\ComfyUI-AnimaTool');
        state.envAutoAnima = (r.animaToolDir && r.animaToolDir === defaultFromComfy) ? r.animaToolDir : '';
      }
      renderEnvInfo(r);
    } catch (e) {
      const box = $('#envCurrentInfo'); if (box) box.textContent = '读取当前环境失败：' + e.message;
    }
  }

  function openEnvDialog() {
    const dlg = $('#envDialog'); if (!dlg) return;
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    $('#envStatus').textContent = '';
    loadEnvInfo(true);
    if (state.envJobId) {
      setEnvButtons(true);
      $('#envJobBox').hidden = false;
    } else {
      setEnvButtons(false);
      $('#envJobBox').hidden = true;
    }
  }

  function closeEnvDialog() {
    const dlg = $('#envDialog'); if (!dlg) return;
    if (typeof dlg.close === 'function') { if (dlg.open) dlg.close(); } else dlg.removeAttribute('open');
  }

  async function pickEnvFolder(target) {
    const btn = target === 'comfy' ? $('#btnPickComfy') : $('#btnPickAnima');
    const old = btn.textContent; btn.disabled = true; btn.textContent = '◌ 选择中…';
    try {
      const r = await api('/api/environment/pick', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({target})});
      if (!r.cancelled && r.path) {
        if (target === 'comfy') { $('#envComfyPath').value = r.path; syncEnvAnimaFromComfy(); }
        else { $('#envAnimaPath').value = r.path; state.envAutoAnima = ''; }
      }
    } catch (e) { $('#envStatus').textContent = e.message; toast(e.message, true); }
    finally { btn.disabled = false; btn.textContent = old; }
  }

  async function saveEnvSettings() {
    const btn = $('#btnEnvSave'); btn.disabled = true; $('#envStatus').textContent = '正在保存组件位置…';
    try {
      const r = await api('/api/environment/save', {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({comfyPortable: $('#envComfyPath').value.trim(), animaToolDir: $('#envAnimaPath').value.trim()})});
      $('#envComfyPath').value = r.comfyPortable; $('#envAnimaPath').value = r.animaToolDir; state.envAutoAnima = '';
      const lines = [r.restartRequired ? '✓ 已保存到 ' + r.configFile + '；请重启 Prism Studio（关闭后重新双击启动脚本）使新路径生效。' : '✓ 已保存（与当前运行路径一致，无需重启）。'];
      for (const w of (r.warnings || [])) lines.push('⚠ ' + w);
      $('#envStatus').textContent = lines.join('\n');
      toast(r.restartRequired ? '组件位置已保存，重启 Prism Studio 后生效' : '组件位置已保存');
      loadEnvInfo(false);
    } catch (e) { $('#envStatus').textContent = e.message; toast(e.message, true); }
    finally { btn.disabled = !!state.envJobId; }
  }

  function updateEnvJobUI(j) {
    const box = $('#envJobBox'); if (!box) return;
    if (!j) { box.hidden = true; return; }
    box.hidden = false;
    const kindName = j.kind === 'comfy' ? 'ComfyUI 安装' : 'AnimaTool 安装';
    const stName = {queued: '排队中', running: '进行中', done: '完成', error: '失败', cancelled: '已取消'}[j.status] || j.status || '';
    $('#envJobTitle').textContent = kindName + ' · ' + stName;
    const pct = Number(j.percent || 0);
    $('#envJobPct').textContent = (j.percent >= 100 || j.status === 'done') ? '100%' : (j.total > 0 ? Math.min(99, Math.round(pct)) + '%' : '…');
    $('#envJobBar').style.width = Math.max(0, Math.min(100, (j.status === 'done' ? 100 : pct))) + '%';
    let msg = j.message || '';
    if (j.stage === 'downloading' && j.received) {
      msg = `已下载 ${(j.received / 1048576).toFixed(1)} MB` + (j.total > 0 ? ` / ${(j.total / 1048576).toFixed(1)} MB` : '');
    }
    $('#envJobMsg').textContent = msg;
    const active = j.status === 'queued' || j.status === 'running';
    $('#btnEnvCancel').hidden = !active;
  }

  async function pollEnvJob(jid) {
    if (state.envJobId !== jid) return;
    try {
      const j = await api('/api/environment/job/' + encodeURIComponent(jid));
      if (state.envJobId !== jid) return;
      updateEnvJobUI(j);
      const active = j.status === 'queued' || j.status === 'running';
      setEnvButtons(active);
      if (j.status === 'done') {
        state.envJobId = null;
        if (j.targetDir) {
          if (j.kind === 'comfy') {
            $('#envComfyPath').value = j.targetDir;
            $('#envAnimaPath').value = envJoin(j.targetDir, 'ComfyUI\\custom_nodes\\ComfyUI-AnimaTool');
            state.envAutoAnima = $('#envAnimaPath').value;
          }
          else { $('#envAnimaPath').value = j.targetDir; state.envAutoAnima = ''; }
        }
        const doneMsg = String(j.message || '安装完成');
        $('#envStatus').textContent = '✓ ' + doneMsg + (doneMsg.includes('保存位置') ? '' : '\n请点击「保存位置」，然后重启 Prism Studio 生效。');
        toast('✓ ' + (j.kind === 'comfy' ? 'ComfyUI' : 'AnimaTool') + ' 安装完成');
        return;
      }
      if (j.status === 'error' || j.status === 'cancelled') {
        state.envJobId = null;
        $('#envStatus').textContent = (j.status === 'error' ? '✗ ' : '') + (j.message || '');
        toast(j.message || '下载失败', j.status === 'error');
        return;
      }
    } catch (e) { /* transient; retry below */ }
    state.envJobTimer = setTimeout(() => pollEnvJob(jid), 1000);
  }

  async function startEnvDownload(kind) {
    if (state.envJobId) { toast('已有组件下载/安装任务正在进行，请等待完成或取消'); return; }
    let payload;
    if (kind === 'comfy') {
      const target = $('#envComfyPath').value.trim();
      if (!target) { toast('请先填写或选择 ComfyUI 安装路径', true); return; }
      const variant = $('#envComfyVariant').value || 'nvidia';
      if (!window.confirm(`将从 ComfyUI 官方 GitHub 下载最新 Windows 便携版并解压到：\n${target}\n\n目标文件夹必须不存在或为空；NVIDIA 版约 1.8 GB，下载可能需要几分钟。确定继续吗？`)) return;
      payload = {kind: 'comfy', targetDir: target, variant};
    } else {
      const cp = $('#envComfyPath').value.trim();
      if (!cp) { toast('请先填写 ComfyUI 路径', true); return; }
      let target = $('#envAnimaPath').value.trim();
      if (!target) { target = envJoin(cp, 'ComfyUI\\custom_nodes\\ComfyUI-AnimaTool'); $('#envAnimaPath').value = target; }
      if (!window.confirm(`将从 Moeblack/ComfyUI-AnimaTool 官方 GitHub 仓库下载并解压到：\n${target}\n\n确定继续吗？`)) return;
      payload = {kind: 'anima', comfyPortable: cp, targetDir: target};
    }
    try {
      $('#envStatus').textContent = '正在提交下载任务…';
      const r = await api('/api/environment/download', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
      state.envJobId = r.jobId;
      setEnvButtons(true);
      updateEnvJobUI({kind, status: 'queued', stage: 'starting', message: '任务已创建…', percent: 0, total: 0});
      $('#envStatus').textContent = '';
      pollEnvJob(r.jobId);
      toast(kind === 'comfy' ? 'ComfyUI 下载安装任务已开始' : 'AnimaTool 下载安装任务已开始');
    } catch (e) { $('#envStatus').textContent = e.message; toast(e.message, true); }
  }

  async function cancelEnvDownload() {
    const jid = state.envJobId; if (!jid) return;
    try {
      await api('/api/environment/cancel', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({jobId: jid})});
      $('#envJobMsg').textContent = '正在取消…';
    } catch (e) { toast(e.message, true); }
  }

  /* ---------- saved style library ---------- */
  function hideStyleHover() {
    const el = $('#styleHoverPreview'); if (el) el.hidden = true;
  }

  function showStyleHover(style, anchor) {
    if (!style || !anchor) return;
    const box = $('#styleHoverPreview'); const img = $('#styleHoverImg'); const empty = $('#styleHoverEmpty');
    if (!box || !img || !empty) return;
    const r = style.recipe || {};
    $('#styleHoverName').textContent = style.name || '未命名风格';
    const bits = [];
    if (r.checkpointLabel || r.checkpoint) bits.push(r.checkpointLabel || r.checkpoint);
    bits.push((r.loras || []).length ? `${(r.loras || []).length} 个 LoRA` : '无 LoRA');
    if (style.note) bits.push(style.note.length > 30 ? style.note.slice(0, 30) + '…' : style.note);
    $('#styleHoverMeta').textContent = bits.join(' · ');
    if (style.hasImage && style.imageUrl) {
      img.src = style.imageUrl; img.hidden = false; empty.hidden = true;
    } else {
      img.hidden = true; img.removeAttribute('src'); empty.hidden = false;
    }
    box.hidden = false;
    const rect = anchor.getBoundingClientRect();
    const bw = 286; const gap = 10;
    let left = rect.right + gap;
    if (left + bw > window.innerWidth - 8) left = Math.max(8, rect.left - bw - gap);
    const height = box.offsetHeight || 260;
    let top = rect.top - 18;
    top = Math.max(8, Math.min(top, window.innerHeight - height - 8));
    box.style.left = Math.round(left) + 'px';
    box.style.top = Math.round(top) + 'px';
  }

  function showStylePreview(style) {
    if (!style) return;
    state.viewerMode = 'style'; state.stylePreviewId = style.id;
    hideStyleHover();
    const img = $('#previewImage'); const r = style.recipe || {};
    $('#viewer').classList.remove('empty');
    $('#viewerLoading').hidden = true;
    const normalEmpty = $('.viewer-empty:not(.style-viewer-empty)'); if (normalEmpty) normalEmpty.hidden = true;
    const styleEmpty = $('#styleViewerEmpty'); if (styleEmpty) styleEmpty.hidden = !!style.hasImage;
    if (style.hasImage && style.imageUrl) {
      img.src = style.imageUrl; img.alt = '我的风格：' + style.name; img.hidden = false;
    } else {
      img.hidden = true; img.removeAttribute('src');
    }
    $('#viewerThumbs').hidden = true; $('#viewerThumbs').innerHTML = '';
    $('#btnDownload').hidden = true; $('#btnShowPrompt').hidden = true; $('#btnSaveStyle').hidden = true;
    $('#btnBackToRecord').hidden = false;
    const pills = [];
    pills.push(`<span class="meta-pill" style="color:#ffe2a0;border-color:rgba(255,213,136,.25);background:rgba(255,208,112,.1)">✦ 我的风格 <b>${esc(style.name)}</b></span>`);
    pills.push(`<span class="meta-pill">底模 <b>${esc(r.checkpointLabel || r.checkpoint || '未指定')}</b></span>`);
    const ls = r.loras || [];
    if (ls.length) {
      for (const l of ls.slice(0, 3)) pills.push(`<span class="meta-pill lora">${esc(l.label || l.file || 'LoRA')}${l.weight !== undefined ? ` <b>× ${fmtWeight(l.weight)}</b>` : ''}</span>`);
    } else pills.push('<span class="meta-pill">无 LoRA</span>');
    if (ls.length > 3) pills.push(`<span class="meta-pill">+${ls.length - 3} LoRA</span>`);
    if (r.width && r.height) pills.push(`<span class="meta-pill">${r.width}×${r.height}</span>`);
    if (r.steps) pills.push(`<span class="meta-pill">${r.steps} 步${r.cfg !== undefined ? ` · CFG ${r.cfg}` : ''}</span>`);
    if (r.quality) pills.push(`<span class="meta-pill">${esc(r.quality)}</span>`);
    if (style.note) {
      const note = style.note.length > 30 ? style.note.slice(0, 30) + '…' : style.note;
      pills.push(`<span class="meta-pill" title="${esc(style.note)}">备注 <b>${esc(note)}</b></span>`);
    }
    $('#resultMeta').innerHTML = pills.join(''); $('#resultMeta').hidden = false;
    const rp = $('#resultPrompt'); rp.hidden = true; rp.open = false;
  }

  function returnToRecordView() {
    state.viewerMode = 'record'; state.stylePreviewId = null;
    const back = $('#btnBackToRecord'); if (back) back.hidden = true;
    const se = $('#styleViewerEmpty'); if (se) se.hidden = true;
    if (state.currentRecord) showRecord(state.currentRecord);
    else { clearViewer(); renderHistory(); }
  }

  function renderSavedStyles() {
    hideStyleHover();
    const list = $('#savedStyleList'); const rows = state.savedStyles || [];
    $('#savedStyleCount').textContent = `${rows.length} 个`;
    $('#savedStyleEmpty').hidden = rows.length > 0;
    if (!rows.length) { list.innerHTML = ''; return; }
    list.innerHTML = rows.map((s) => {
      const active = state.activeStyleId === s.id ? ' active' : '';
      const r = s.recipe || {};
      const loraCount = (r.loras || []).length;
      return `<div class="style-preset-card${active}" data-style-id="${esc(s.id)}" role="button" tabindex="0" aria-pressed="${!!active}" title="${esc(s.name + (s.note ? ' — ' + s.note : ''))}">
        ${s.hasImage ? `<img class="style-preset-thumb" src="${esc(s.imageUrl)}" alt="" loading="lazy">` : '<div class="style-preset-thumb placeholder">✦</div>'}
        <div class="style-preset-info"><strong>${esc(s.name)}</strong><small>${esc(r.checkpointLabel || r.checkpoint || '未知底模')} · ${loraCount ? loraCount + ' 个 LoRA' : '无 LoRA'}</small></div>
        <div class="style-preset-actions"><button type="button" class="style-mini-btn" data-style-edit title="编辑名称/备注">✎</button><button type="button" class="style-mini-btn danger" data-style-delete title="删除这个风格">×</button></div>
      </div>`;
    }).join('');
  }

  async function loadSavedStyles() {
    try {
      const r = await api('/api/styles');
      state.savedStyles = r.styles || [];
      if (state.activeStyleId) {
        const still = state.savedStyles.find((s) => s.id === state.activeStyleId);
        if (still) { state.activeStyle = still; $('#activeStyleName').textContent = still.name; $('#activeStyleNote').textContent = still.note ? '备注：' + still.note : ''; $('#activeStyleNote').hidden = !still.note; }
        else { state.activeStyleId = null; state.activeStyle = null; updateActiveStyleUI(); }
      }
      renderSavedStyles();
      if (state.viewerMode === 'style' && state.stylePreviewId) {
        const shown = state.savedStyles.find((s) => s.id === state.stylePreviewId);
        if (shown) showStylePreview(shown); else returnToRecordView();
      }
    } catch (e) { /* style library optional */ }
  }

  function updateActiveStyleUI() {
    const s = state.activeStyle; const bar = $('#activeStyleBar');
    if (!s) {
      bar.hidden = true;
      $('#promptInput').placeholder = '例如：Gemini 猫娘半身构图，窝在沙发上双手拿着掌上游戏机打游戏，温柔微笑看向镜头，温馨客厅的暖色台灯灯光，普通非NSFW竖屏。';
      return;
    }
    bar.hidden = false;
    $('#activeStyleName').textContent = s.name;
    $('#activeStyleNote').textContent = s.note ? '备注：' + s.note : '';
    $('#activeStyleNote').hidden = !s.note;
    const hasImg = !!s.hasImage;
    $('#styleRefLabel').hidden = !hasImg;
    $('#styleUseRef').disabled = !hasImg;
    $('#styleUseRef').checked = hasImg;
    $('#styleDenoiseWrap').hidden = !hasImg || !$('#styleUseRef').checked;
    $('#styleDenoise').value = '0.6'; $('#styleDenoiseVal').textContent = '0.60';
    $('#promptInput').placeholder = '描述想在这个风格基础上修改的地方，例如「把背景改成下雪的冬夜」「换成白色礼服，保持暖光」…';
  }

  function deactivateStyle(silent = false) {
    state.activeStyleId = null; state.activeStyle = null;
    updateActiveStyleUI(); renderSavedStyles(); renderSelectedStrip(); updateSummary();
    if (state.viewerMode === 'style') returnToRecordView();
    if (!silent) toast('已退出风格，可自由换其他底模/LoRA 或重新选择风格');
  }

  function applySavedStyle(style) {
    if (!style) return;
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再切换风格'); return; }
    if (state.activeStyleId === style.id) {
      showStylePreview(style);
      toast(`已显示风格「${style.name}」的图片；要退出风格请点上方「退出风格」`);
      return;
    }
    const r = style.recipe || {}; const notes = [];
    if (r.checkpoint && cpById(r.checkpoint)) state.cp = r.checkpoint;
    else if (r.checkpoint) notes.push('该风格原底模未安装，保留当前底模');
    const cpArch = (cpById(state.cp)?.architecture) || 'anima';
    state.char = null; state.styles = new Set();
    for (const l of (r.loras || [])) {
      const cur = state.config?.loras.find((x) => x.file === l.file || x.id === l.id);
      if (!cur) { notes.push(`缺少 LoRA：${l.label || l.file}`); continue; }
      if ((cur.arch || 'anima') !== cpArch) { notes.push(`LoRA 架构不匹配已跳过：${cur.label}`); continue; }
      const w = Number(l.weight ?? cur.weight);
      state.weights[cur.id] = Math.max(cur.min, Math.min(cur.max, Number.isFinite(w) ? w : cur.weight));
      if (cur.kind === 'character') { if (!state.char) state.char = cur.id; else notes.push(`只保留一个角色 LoRA，跳过 ${cur.label}`); }
      else state.styles.add(cur.id);
    }
    const numSet = (id, v) => { if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))) $('#' + id).value = v; };
    numSet('inWidth', r.width); numSet('inHeight', r.height); numSet('inSteps', r.steps); numSet('inCfg', r.cfg);
    if (r.sampler_name && [...$('#inSampler').options].some((o) => o.value === r.sampler_name)) $('#inSampler').value = r.sampler_name;
    if (r.scheduler && [...$('#inScheduler').options].some((o) => o.value === r.scheduler)) $('#inScheduler').value = r.scheduler;
    $('#inSeed').value = ''; $('#inNegativeExtra').value = '';
    if (['safe','nsfw','explicit'].includes(r.quality)) { const radio = $(`input[name=quality][value="${r.quality}"]`); if (radio) radio.checked = true; }
    state.activeStyleId = style.id; state.activeStyle = style;
    renderCheckpoints(); renderLoras(); renderSavedStyles(); updateActiveStyleUI(); renderSelectedStrip(); updateSummary();
    showStylePreview(style);
    if (notes.length) toast('已套用风格，但有提醒：' + notes.join('；'), true);
    else toast(`✦ 已套用风格「${style.name}」——在下方写你想修改的地方`);
  }

  async function deleteSavedStyle(id) {
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再删除风格'); return; }
    const s = state.savedStyles.find((x) => x.id === id); if (!s) return;
    if (!window.confirm(`确定删除风格「${s.name}」吗？\n只删除保存的风格配方与参考图副本，不会删除历史作品。`)) return;
    try {
      await api('/api/styles/' + encodeURIComponent(id), {method:'DELETE'});
      if (state.activeStyleId === id) deactivateStyle(true);
      await loadSavedStyles(); toast('风格已删除');
    } catch (e) { toast(e.message, true); }
  }

  async function editSavedStyle(id) {
    const s = state.savedStyles.find((x) => x.id === id); if (!s) return;
    const name = window.prompt('风格名称（最多 60 字）', s.name);
    if (name === null) return;
    const note = window.prompt('风格备注（最多 1200 字，可留空）', s.note || '');
    if (note === null) return;
    try {
      await api('/api/styles/' + encodeURIComponent(id), {method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({name: name.trim(), note: note.trim()})});
      await loadSavedStyles(); toast('风格名称/备注已更新');
    } catch (e) { toast(e.message, true); }
  }

  function openStyleDialog() {
    if (!state.currentRecord || !(state.currentRecord.images || []).length) { toast('请先在作品预览里选中一张已生成的图'); return; }
    const r = state.currentRecord; const loraNames = (r.loras || []).map((l) => l.label).slice(0, 2).join(' + ');
    const dlg = $('#styleDialog');
    $('#styleNameInput').value = `${r.checkpointLabel || '我的风格'}${loraNames ? ' · ' + loraNames : ' · 原创'}`.slice(0, 60);
    $('#styleNoteInput').value = '';
    $('#styleKeepRefInput').checked = true;
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    setTimeout(() => { $('#styleNameInput').focus(); $('#styleNameInput').select(); }, 50);
  }

  function closeStyleDialog() { const dlg = $('#styleDialog'); if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open'); }

  async function confirmSaveStyle() {
    if (!state.currentRecord) { toast('没有可保存的作品', true); return; }
    const name = $('#styleNameInput').value.trim();
    if (!name) { toast('请先填写风格名称', true); $('#styleNameInput').focus(); return; }
    const btn = $('#btnStyleConfirm'); btn.disabled = true; btn.textContent = '保存中…';
    try {
      const r = await api('/api/styles', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({name, note: $('#styleNoteInput').value.trim(), recordId: state.currentRecord.id, keepReference: $('#styleKeepRefInput').checked})});
      closeStyleDialog(); await loadSavedStyles();
      toast(`✦ 风格「${r.style.name}」已保存，可在左侧「我的风格」里点击套用`);
    } catch (e) { toast(e.message, true); }
    finally { btn.disabled = false; btn.textContent = '保存风格'; }
  }

  /* ---------- reverse prompt from an image ---------- */
  function setReverseFile(file) {
    if (!file) return;
    if (!/^image\//i.test(file.type || '') && !/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name || '')) { toast('请选择图片文件（PNG/JPEG/WebP 等）', true); return; }
    if (file.size > 30 * 1024 * 1024) { toast('图片过大，上限约 30MB', true); return; }
    state.reverseFile = file; state.reverseResult = null;
    try { if (state.reverseObjectUrl) URL.revokeObjectURL(state.reverseObjectUrl); state.reverseObjectUrl = URL.createObjectURL(file); $('#reverseThumb').src = state.reverseObjectUrl; } catch {}
    $('#reverseThumb').hidden = false; $('#reverseDropHint').hidden = true;
    $('#reverseFileName').textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;
    $('#btnRunReverse').disabled = false;
    $('#reverseResult').hidden = true;
    $('#reverseStatus').textContent = '图片已添加。点击「开始反推」：有元数据会直接精确读取，否则按设置调用视觉模型。';
    openReverseDialog();
  }

  function clearReverse() {
    state.reverseFile = null; state.reverseResult = null;
    if (state.reverseObjectUrl) { try { URL.revokeObjectURL(state.reverseObjectUrl); } catch {} state.reverseObjectUrl = null; }
    $('#reverseFile').value = '';
    $('#reverseThumb').hidden = true; $('#reverseDropHint').hidden = false;
    $('#reverseFileName').textContent = '还没有选择图片（也可以把图片拖到这里）';
    $('#btnRunReverse').disabled = true; $('#reverseResult').hidden = true;
    $('#reverseStatus').textContent = '添加一张想反推的图片，然后点「开始反推」。有元数据的图可以直接精确恢复；没有元数据时可交给视觉模型推测。';
  }

  function renderReverseResult(r) {
    const box = $('#reverseResult'); box.hidden = false;
    const src = $('#reverseSource'); src.textContent = r.source || '反推结果';
    src.className = 'reverse-source' + (r.exact ? '' : ' guess');
    $('#reverseConfidence').textContent = r.exact ? '精确元数据' : (r.confidence ? '推测·' + r.confidence : '推测');
    $('#reversePositive').value = r.positive || '';
    $('#reverseNegative').value = r.negative || '';
    const pills = [];
    if (r.checkpoint) {
      const ok = !!r.checkpoint.available;
      pills.push(`<span class="reverse-model-pill ${ok ? 'ok' : 'missing'}">底模${r.exact ? '' : '（推测）'}：${esc(ok ? r.checkpoint.file : (r.checkpoint.raw || r.checkpoint.file))} ${ok ? '✓ 已安装' : '· 未安装'}</span>`);
    }
    for (const l of (r.loras || [])) {
      const ok = !!l.available;
      const shown = ok ? l.file : (l.name || l.file);
      pills.push(`<span class="reverse-model-pill ${ok ? 'ok' : 'missing'}">LoRA${r.exact ? '' : '（推测）'}：${esc(shown)} × ${fmtWeight(l.weight)} ${ok ? '✓ ' + (l.kind === 'style' ? '风格/辅助' : '角色') : '· 未安装'}</span>`);
    }
    if (!pills.length) pills.push('<span class="reverse-model-pill">未识别到底模或 LoRA</span>');
    $('#reverseModels').innerHTML = pills.join('');
    const p = r.params || {}; const bits = [];
    if (p.width && p.height) bits.push(`${p.width}×${p.height}`);
    if (p.steps) bits.push(`${p.steps} 步`);
    if (p.cfg !== undefined) bits.push(`CFG ${p.cfg}`);
    if (p.sampler_name) bits.push(p.sampler_name);
    if (p.scheduler) bits.push(p.scheduler);
    if (p.seed !== undefined && p.seed !== null) bits.push(`seed ${p.seed}`);
    $('#reverseParams').textContent = bits.length ? '可恢复参数：' + bits.join(' · ') : '';
    const notes = [];
    if (r.metaNote) notes.push(r.metaNote);
    if (r.notes) notes.push(r.notes);
    if (!r.exact) notes.push('提示：没有元数据的图片无法确切知道原始底模、LoRA 与提示词，以上底模/LoRA 仅为推测，可手动调整后再生成。');
    $('#reverseNotes').textContent = notes.join(' ');
    $('#reverseNotes').hidden = !notes.length;
  }

  async function runReverse() {
    if (state.reverseBusy) return;
    const file = state.reverseFile; if (!file) { toast('请先添加一张图片'); return; }
    state.reverseBusy = true;
    const btn = $('#btnRunReverse'); const old = btn.textContent; btn.disabled = true; btn.textContent = '◌ 正在反推…';
    $('#reverseStatus').textContent = '正在分析图片：先读取本地元数据，若无元数据再按设置调用视觉模型…';
    $('#reverseResult').hidden = true;
    const sw = Date.now();
    try {
      const useVision = $('#reverseUseVision').checked ? '1' : '0';
      const res = await fetch('/api/reverse?filename=' + encodeURIComponent(file.name) + '&useVision=' + useVision, {method:'POST', headers:{'Content-Type': file.type || 'image/png'}, body: file});
      let data = null; const txt = await res.text(); try { data = txt ? JSON.parse(txt) : {}; } catch { data = { error: txt.slice(0, 300) }; }
      if (!res.ok) throw new Error(data.error || `反推失败 (${res.status})`);
      if (data.found === false || data.ok === false) {
        state.reverseResult = null;
        $('#reverseStatus').textContent = data.error || '没有反推出可用提示词';
        toast(data.error || '没有反推出可用提示词', true); return;
      }
      state.reverseResult = data;
      renderReverseResult(data);
      $('#reverseStatus').textContent = `反推完成，用时 ${((Date.now() - sw) / 1000).toFixed(1)} 秒。可以修改上方文本后点「填入创作台」。`;
    } catch (e) { $('#reverseStatus').textContent = '反推失败：' + e.message; toast(e.message, true); }
    finally { state.reverseBusy = false; btn.textContent = old; btn.disabled = !state.reverseFile; }
  }

  function applyReverse(applyModels = true) {
    const r = state.reverseResult; if (!r) { toast('还没有反推结果'); return; }
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再填入'); return; }
    const pos = $('#reversePositive').value.trim();
    if (!pos) { toast('反推正向提示词为空', true); return; }
    if (state.activeStyleId) deactivateStyle(true);
    $('#promptInput').value = pos;
    const notes = [];
    if (applyModels) {
      if (r.checkpoint && r.checkpoint.available && cpById(r.checkpoint.file)) state.cp = r.checkpoint.file;
      else if (r.checkpoint) notes.push('底模未安装，保留当前底模');
      const cpArch = (cpById(state.cp)?.architecture) || 'anima';
      state.char = null; state.styles = new Set();
      for (const l of (r.loras || [])) {
        if (!l.available) { notes.push(`LoRA 未安装：${l.file || l.name}`); continue; }
        const cur = state.config?.loras.find((x) => x.file === l.file || x.id === l.id);
        if (!cur) { notes.push(`LoRA 未找到：${l.file}`); continue; }
        if ((cur.arch || 'anima') !== cpArch) { notes.push(`LoRA 架构不匹配已跳过：${cur.label}`); continue; }
        const w = Number(l.weight ?? cur.weight);
        state.weights[cur.id] = Math.max(cur.min, Math.min(cur.max, Number.isFinite(w) ? w : cur.weight));
        if (cur.kind === 'character') { if (!state.char) state.char = cur.id; else notes.push(`只保留一个角色 LoRA，跳过 ${cur.label}`); }
        else state.styles.add(cur.id);
      }
      const p = r.params || {};
      const numSet = (id, v) => { if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))) $('#' + id).value = v; };
      numSet('inWidth', p.width); numSet('inHeight', p.height); numSet('inSteps', p.steps); numSet('inCfg', p.cfg);
      if (p.sampler_name && [...$('#inSampler').options].some((o) => o.value === p.sampler_name)) $('#inSampler').value = p.sampler_name;
      if (p.scheduler && [...$('#inScheduler').options].some((o) => o.value === p.scheduler)) $('#inScheduler').value = p.scheduler;
      $('#inSeed').value = (p.seed !== undefined && p.seed !== null) ? String(p.seed) : '';
      $('#inNegativeExtra').value = '';
      if (['safe','nsfw','explicit'].includes(r.quality)) { const radio = $(`input[name=quality][value="${r.quality}"]`); if (radio) radio.checked = true; }
      renderCheckpoints(); renderLoras(); renderSelectedStrip(); updateSummary();
    }
    $('#promptInput').focus();
    if (notes.length) toast('已填入创作台，但请注意：' + notes.join('；'), true);
    else toast(applyModels ? '已把反推提示词与可用的底模/LoRA/参数填入创作台' : '已把反推提示词填入创作台');
  }

  function renderCheckpoints() {
    const list = $('#checkpointList');
    $('#checkpointCount').textContent = `${state.config.checkpoints.length} 个可用`;
    list.innerHTML = state.config.checkpoints.map((c) => `
      <div class="cp-card ${state.cp === c.id ? 'selected' : ''}" data-cp="${esc(c.id)}" data-arch="${esc(c.architecture || 'anima')}" role="button" tabindex="0" aria-pressed="${state.cp === c.id}" style="--accent:${esc(c.accent)}" title="${esc(c.desc)}">
        <div class="cp-top"><span class="cp-radio"></span><span class="cp-badge">${esc(c.badge || '本地底模')}</span></div>
        <strong>${esc(c.label)}</strong>
        <div class="cp-meta">${c.recommended.width}×${c.recommended.height} <i></i> ${c.recommended.steps} 步 <i></i> CFG ${c.recommended.cfg}</div>
      </div>`).join('');
  }

  function weightHtml(l) {
    const w = state.weights[l.id] ?? l.weight;
    return `<div class="weight-row" title="拖动调节该 LoRA 权重"><input type="range" min="${l.min}" max="${l.max}" step="0.05" value="${w}" aria-label="${esc(l.label)} 权重"><span class="weight-val">${fmtWeight(w)}</span></div>`;
  }

  function loraCardHtml(l, isStyle = false) {
    const selected = isStyle ? state.styles.has(l.id) : state.char === l.id;
    const cpArch = cpById(state.cp)?.architecture || 'anima';
    const loraArch = l.arch || 'anima';
    const mismatch = loraArch !== cpArch;
    const trigs = (l.triggers || []).filter(Boolean);
    const trig = trigs.length ? trigs[0] : '无固定触发词';
    const archNote = mismatch
      ? `<div class="arch-note">架构不匹配（需 ${loraArch === 'sdxl' ? 'SDXL' : 'Anima'}）</div>`
      : '';
    const title = `${l.sub || l.label} · ${loraArch === 'sdxl' ? 'SDXL' : 'Anima'} ${isStyle ? '风格/辅助' : '角色'} · 触发词：${trigs.join(', ') || '无'}`;
    return `
      <div class="lora-card lora-chip ${isStyle ? 'style-card' : ''} ${l.custom ? 'custom' : ''} ${mismatch ? 'arch-mismatch' : ''} ${selected ? 'selected' : ''}" data-id="${esc(l.id)}" data-kind="${isStyle ? 'style' : 'character'}" data-arch="${esc(loraArch)}" role="button" tabindex="0" aria-pressed="${selected}" style="--accent:${esc(l.accent || '#8ca2ff')}" title="${esc(title)}">
        <button type="button" class="lora-more-btn" data-lora-manage="${esc(l.id)}" title="管理此 LoRA：触发词 / 归类 / 架构 / 删除（当前触发词：${esc(trigs.join(', ') || '无')}）" aria-label="管理 ${esc(l.label)}">⋯</button>
        <div class="lora-main">
          <span class="lora-emoji">${esc(l.emoji || '🧩')}</span>
          <div class="lora-info"><strong>${esc(l.label)}</strong><small>${loraArch === 'sdxl' ? 'SDXL · ' : ''}${isStyle ? '风格/辅助' : '角色'}${trigs.length ? ' · ' + esc(trig) : ''}</small></div>
          <span class="lora-check">${isStyle ? '◆' : '✓'}</span>
        </div>
        ${selected ? weightHtml(l) : ''}
        ${archNote}
      </div>`;
  }

  function renderLoras() {
    const all = state.config.loras || [];
    const arch = currentArch();
    const visible = state.showAllLoras ? all : all.filter((l) => (l.arch || 'anima') === arch);
    const chars = visible.filter((l) => l.kind === 'character');
    const styles = visible.filter((l) => l.kind === 'style');
    $('#characterList').innerHTML = chars.map((l) => loraCardHtml(l, false)).join('') || `<div class="lora-empty">当前${arch === 'sdxl' ? ' SDXL ' : ' Anima '}架构没有角色 LoRA</div>`;
    $('#styleList').innerHTML = styles.map((l) => loraCardHtml(l, true)).join('');
    $('#styleEmpty').hidden = styles.length !== 0;
    if (!styles.length) {
      const otherStyles = all.filter((l) => l.kind === 'style' && (l.arch || 'anima') !== arch).length;
      $('#styleEmpty').textContent = otherStyles && !state.showAllLoras
        ? `当前${arch === 'sdxl' ? ' SDXL ' : ' Anima '}架构没有风格/辅助 LoRA（另有 ${otherStyles} 个其他架构，可点下方管理按钮查看）。`
        : '还没有风格 / 辅助 LoRA。点击上方「＋ 添加 LoRA」加入。';
    }
    const toggle = $('#btnToggleAllLoras');
    if (toggle) {
      const others = all.filter((l) => (l.arch || 'anima') !== arch).length;
      toggle.hidden = !others;
      toggle.textContent = state.showAllLoras ? '↺ 只显示当前架构 LoRA' : `↔ 管理其他架构 LoRA（${others} 个）`;
    }
  }

  function renderSelectedStrip() {
    const chips = [];
    if (state.activeStyle) chips.push(`<span class="sel-chip" style="color:#ffe6b0;border-color:rgba(255,207,122,.36);background:rgba(255,190,95,.12)">✦ 风格：${esc(state.activeStyle.name)}</span>`);
    const cp = cpById(state.cp);
    if (cp) chips.push(`<span class="sel-chip">🎛 ${esc(cp.label)}</span>`);
    const ls = selectedLoras();
    for (const l of ls) chips.push(`<span class="sel-chip ${l.kind === 'style' ? 'gold' : ''}">${esc(l.emoji)} ${esc(l.label)} <b>× ${fmtWeight(state.weights[l.id] ?? l.weight)}</b></span>`);
    if (!ls.length) chips.push('<span class="sel-chip none">未选角色/风格 LoRA · 直接按描述生成原创画面</span>');
    $('#selectedStrip').innerHTML = chips.join('');
  }

  function updateSummary() {
    const cp = cpById(state.cp);
    if (!cp) return;
    const ls = selectedLoras();
    const styleNote = state.activeStyle ? ` · 风格「${state.activeStyle.name}」${(state.activeStyle.hasImage && $('#styleUseRef')?.checked) ? '·参考图重绘' : ''}` : '';
    const batch = Number($('#inBatch')?.value || 1);
    const batchNote = batch > 1 ? ` · 批量 ${batch} 张` : '';
    $('#genSub').textContent = `${cp.short} · ${$('#inWidth').value}×${$('#inHeight').value} · ${$('#inSteps').value} 步${batchNote}${ls.length ? ' · ' + ls.map((l) => l.label).join(' + ') : ' · 无 LoRA'}${styleNote}`;
    $('#footerModel').textContent = `${cp.label}  ·  ${ls.length ? ls.map((l) => l.label).join(' + ') : '无 LoRA'}${state.activeStyle ? '  ·  风格：' + state.activeStyle.name : ''}`;
  }

  function applyCheckpointDefaults() {
    const cp = cpById(state.cp);
    if (!cp) return;
    const r = cp.recommended;
    $('#inWidth').value = r.width; $('#inHeight').value = r.height; $('#inSteps').value = r.steps;
    $('#inCfg').value = r.cfg; $('#inSampler').value = r.sampler_name; $('#inScheduler').value = r.scheduler;
    updateSummary();
  }

  function currentArch() { return cpById(state.cp)?.architecture || 'anima'; }

  function setCheckpoint(id, silent = false) {
    const cp = cpById(id); if (!cp) return;
    const arch = cp.architecture || 'anima';
    state.cp = id;
    const removed = [];
    if (state.char) {
      const l = loraById(state.char);
      if (l && (l.arch || 'anima') !== arch) { removed.push(l.label); state.char = null; }
    }
    for (const sid of [...state.styles]) {
      const l = loraById(sid);
      if (l && (l.arch || 'anima') !== arch) { removed.push(l.label); state.styles.delete(sid); }
    }
    if (state.activeStyle) {
      const stCp = cpById(state.activeStyle.recipe?.checkpoint);
      if (stCp && (stCp.architecture || 'anima') !== arch) { state.activeStyleId = null; state.activeStyle = null; updateActiveStyleUI(); renderSavedStyles(); if (state.viewerMode === 'style') returnToRecordView(); }
    }
    renderCheckpoints(); applyCheckpointDefaults(); renderLoras(); renderSelectedStrip();
    if (!silent && removed.length) toast(`已切换为 ${arch === 'sdxl' ? 'SDXL' : 'Anima'} 底模，架构不兼容的 LoRA 已取消：${[...new Set(removed)].join('、')}`, true);
    if (!silent && arch === 'sdxl' && !(state.config?.loras || []).some((l) => (l.arch || 'anima') === 'sdxl')) {
      toast('已切换到 SDXL 底模：当前还没有 SDXL LoRA。请把 SDXL LoRA 放到 models\\loras\\_SDXL，或添加后在卡片上把架构改为 SDXL', true);
    }
  }

  function selectCharacter(id, force = false) {
    const l = loraById(id); if (!l) return;
    if ((l.arch || 'anima') !== currentArch()) { toast(`「${l.label}」是 ${(l.arch || 'anima').toUpperCase()} 架构 LoRA，与当前底模不匹配`); return; }
    if (!force && state.char === id) state.char = null; else state.char = id;
    // 风格/辅助 LoRA 不限定角色：切换角色时全部保留。
    renderLoras(); renderSelectedStrip(); updateSummary();
  }

  async function setLoraKind(id, to) {
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再调整 LoRA'); return; }
    const l = loraById(id); if (!l || !['character', 'style'].includes(to) || l.kind === to) return;
    const oldKind = l.kind;
    try {
      await api('/api/lora-kind', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({file: l.file, kind: to})});
      // 保持已选状态：角色→风格直接转为叠加附件；风格→角色在无其他角色时接任角色位
      if (oldKind === 'character' && state.char === id) {
        state.char = null;
        if (to === 'style') state.styles.add(id);
      } else if (oldKind === 'style' && state.styles.has(id)) {
        state.styles.delete(id);
        if (to === 'character' && !state.char) state.char = id;
        else if (to === 'character' && state.char && state.char !== id) toast(`「${l.label}」已改为角色 LoRA；当前已有角色，已取消它的选中`);
      }
      await loadConfig(true);
      if (state.loraManageId === id) syncLoraManagerOptions();
      if (to === 'style') toast(`「${l.label}」已归类为风格 / 辅助 LoRA，可自由叠加或单独使用`);
      else toast(`「${l.label}」已归类为角色 LoRA（同时只选一个角色）`);
    } catch (e) { toast(e.message, true); }
  }

  async function toggleLoraKind(id) {
    const l = loraById(id); if (l) return setLoraKind(id, l.kind === 'style' ? 'character' : 'style');
  }

  async function setLoraArch(id, to) {
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再调整 LoRA'); return; }
    const l = loraById(id); if (!l || !l.custom || !['anima', 'sdxl'].includes(to) || (l.arch || 'anima') === to) return;
    try {
      await api('/api/lora-arch', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({file: l.file, arch: to})});
      if (state.char === id) state.char = null;
      state.styles.delete(id);
      await loadConfig(true);
      const cpArch = currentArch();
      if (state.loraManageId === id) closeLoraManager();
      toast(`「${l.label}」已标记为 ${to === 'sdxl' ? 'SDXL' : 'Anima'} 架构 LoRA${to === cpArch ? '，现在可用于当前底模' : '；当前底模是 ' + (cpArch === 'sdxl' ? 'SDXL' : 'Anima') + '，切到对应架构底模即可使用'}`);
    } catch (e) { toast(e.message, true); }
  }

  async function toggleLoraArch(id) {
    const l = loraById(id); if (l) return setLoraArch(id, (l.arch || 'anima') === 'sdxl' ? 'anima' : 'sdxl');
  }

  async function addModel(kind) {
    if (state.picking) return;
    if (state.jobId) { toast('正在生成中，请等待完成或先停止后再添加模型'); return; }
    state.picking = true;
    const btns = $$('.js-add-model');
    btns.forEach((b) => {
      if (b.dataset.kind !== kind) return;
      b.dataset.label = b.textContent;
      b.disabled = true; b.classList.add('loading'); b.textContent = '◌ 请在弹出的窗口中选择…';
    });
    try {
      const r = await api('/api/models/add', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({kind})});
      if (r.cancelled) { toast('已取消选择'); return; }
      await loadConfig(true);
      const added = r.added || [], skipped = r.skipped || [], errors = r.errors || [];
      if (kind === 'checkpoint' && added.length) {
        const newId = added[0].name; // checkpoint id 即文件名
        if (cpById(newId)) { setCheckpoint(newId, true); }
      }
      const parts = [];
      if (added.length) parts.push(`✦ 已添加 ${kind === 'checkpoint' ? 'Checkpoint' : 'LoRA'}：${added.map((a) => a.name).join('、')}`);
      if (skipped.length) parts.push(skipped.map((s) => `${s.name}：${s.message}`).join('；'));
      if (errors.length) parts.push(errors.join('；'));
      if (kind === 'lora' && added.length) parts.push('新 LoRA 已出现在列表中，点击卡片即可选用');
      if (parts.length) toast(parts.join(' ｜ '), errors.length > 0 && !added.length);
    } catch (e) { toast(e.message, true); }
    finally {
      state.picking = false;
      btns.forEach((b) => { if (b.dataset.label) { b.textContent = b.dataset.label; delete b.dataset.label; } b.disabled = false; b.classList.remove('loading'); });
    }
  }

  async function deleteModel(kind, id) {
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再删除模型'); return; }
    const isCp = kind === 'checkpoint';
    const item = isCp ? cpById(id) : loraById(id);
    if (!item) { toast('找不到该模型，可能已经被删除', true); return; }
    if (!window.confirm(`确定从 Studio 删除${isCp ? ' Checkpoint' : ' LoRA'}「${item.label}」吗？\n将删除模型文件，无法恢复。${isCp ? '\n正在使用该底模的已保存风格以后需要重新选择底模。' : '\n已保存风格里引用它的条目套用时会跳过该 LoRA。'}\n如果刚使用过这个模型，可稍后点「重启 ComfyUI」释放缓存。`)) return;
    try {
      const wasCurrentCp = isCp && state.cp === id;
      const r = await api('/api/models/delete', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({kind, id, file: item.file || id})});
      if (wasCurrentCp) {
        state.cp = null;
        if (state.activeStyle && state.activeStyle.recipe?.checkpoint === id) {
          state.activeStyleId = null; state.activeStyle = null; updateActiveStyleUI(); renderSavedStyles(); if (state.viewerMode === 'style') returnToRecordView();
        }
      }
      if (!isCp) {
        if (state.char === id) state.char = null;
        state.styles.delete(id);
      }
      await loadConfig(true);
      if (wasCurrentCp) { applyCheckpointDefaults(); renderLoras(); renderSelectedStrip(); updateSummary(); }
      if (!isCp && state.loraManageId === id) closeLoraManager();
      if (isCp) renderCheckpointManagerList();
      toast('🗑 ' + (r.message || ('已删除「' + item.label + '」')));
    } catch (e) { toast(e.message, true); }
  }

  function parseTriggerWords(text) {
    const out = []; const seen = new Set();
    for (const raw of String(text || '').split(/[\n,，;；]+/)) {
      const t = raw.replace(/[ \t\r\f\v]+/g, ' ').trim().replace(/^,+|,+$/g, '').trim();
      if (!t) continue;
      const clipped = t.slice(0, 160);
      const key = clipped.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key); out.push(clipped);
      if (out.length >= 20) break;
    }
    return out;
  }

  function syncLoraManagerOptions() {
    const l = loraById(state.loraManageId); if (!l) return;
    $('#loraMgrEmoji').textContent = l.emoji || '🧩';
    $('#loraMgrTitle').textContent = l.label || l.file;
    $('#loraMgrFile').textContent = `${l.file} · ${l.custom ? '本地添加' : '原库内置'}`;
    $('#loraMgrDefaultName').textContent = l.defaultLabel || l.label || l.file;
    const trigs = (l.triggers || []).filter(Boolean);
    $('#loraMgrTriggerSource').textContent = l.triggersCustom
      ? `生效中：自定义触发词（${trigs.length} 个）`
      : `生效中：${trigs.length ? '自动识别 / 原库触发词（' + trigs.length + ' 个）' : '无自动触发词'}`;
    $('#loraMgrDeleteFile').textContent = l.file;
    $$('#loraMgrKindOptions .manage-option').forEach((b) => {
      const active = b.dataset.loraKindSet === l.kind;
      b.classList.toggle('active', active); b.setAttribute('aria-pressed', active ? 'true' : 'false'); b.disabled = !!state.jobId;
    });
    const arch = l.arch || 'anima';
    $$('#loraMgrArchOptions .manage-option').forEach((b) => {
      const active = b.dataset.loraArchSet === arch;
      b.classList.toggle('active', active); b.setAttribute('aria-pressed', active ? 'true' : 'false'); b.disabled = !l.custom || !!state.jobId;
    });
    $('#loraMgrArchNote').textContent = l.custom ? '本地 LoRA 可切换架构标记' : '原库内置架构，不可修改';
    $('#btnLoraMgrDelete').disabled = false;
  }

  function openLoraManager(id) {
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再管理 LoRA'); return; }
    const l = loraById(id); if (!l) { toast('找不到该 LoRA', true); return; }
    state.loraManageId = id;
    $('#loraMgrNameInput').value = l.label || '';
    $('#loraMgrNameStatus').textContent = '';
    $('#btnLoraMgrNameSave').disabled = false; $('#btnLoraMgrNameReset').disabled = false;
    $('#loraMgrTriggerInput').value = (l.triggers || []).filter(Boolean).join('\n');
    $('#loraMgrTriggerStatus').textContent = '';
    $('#btnLoraMgrTriggerSave').disabled = false; $('#btnLoraMgrTriggerReset').disabled = false;
    syncLoraManagerOptions();
    const dlg = $('#loraManageDialog');
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }

  function closeLoraManager() {
    const dlg = $('#loraManageDialog'); if (!dlg) return;
    if (typeof dlg.close === 'function') { if (dlg.open) dlg.close(); } else dlg.removeAttribute('open');
    state.loraManageId = null;
  }

  async function saveLoraTriggers(reset = false) {
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再调整触发词'); return; }
    const id = state.loraManageId; const l = loraById(id);
    if (!l) { toast('找不到该 LoRA', true); return; }
    if (reset && !window.confirm(`恢复「${l.label}」的自动触发词？\n将删除你为它保存的自定义触发词。`)) return;
    const triggers = reset ? null : parseTriggerWords($('#loraMgrTriggerInput').value);
    const btnSave = $('#btnLoraMgrTriggerSave'), btnReset = $('#btnLoraMgrTriggerReset');
    btnSave.disabled = true; btnReset.disabled = true;
    $('#loraMgrTriggerStatus').textContent = reset ? '正在恢复自动触发词…' : '正在保存…';
    try {
      const r = await api('/api/lora-triggers', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(reset ? {file: l.file, reset: true} : {file: l.file, triggers})});
      await loadConfig(true);
      const after = r.triggers || [];
      const currentLora = loraById(id) || l;
      if (state.loraManageId === id) {
        $('#loraMgrTriggerInput').value = after.join('\n');
        syncLoraManagerOptions();
        $('#loraMgrTriggerStatus').textContent = reset ? '✓ 已恢复自动触发词' : `✓ 已保存 ${after.length} 个触发词`;
      }
      if (reset) toast(`已恢复「${currentLora.label}」的自动触发词：${after.join('、') || '无'}`);
      else if (after.length) toast(`✓ 已保存「${currentLora.label}」的自定义触发词：${after.join('、')}`);
      else toast(`✓ 已保存：不再为「${currentLora.label}」自动注入触发词`);
    } catch (e) {
      $('#loraMgrTriggerStatus').textContent = '保存失败：' + e.message;
      toast(e.message, true);
    } finally { btnSave.disabled = false; btnReset.disabled = false; }
  }

  async function saveLoraName(reset = false) {
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再改显示名称'); return; }
    const id = state.loraManageId; const l = loraById(id);
    if (!l) { toast('找不到该 LoRA', true); return; }
    const raw = reset ? '' : $('#loraMgrNameInput').value.trim().replace(/\s+/g, ' ');
    if (!reset && !raw) { $('#loraMgrNameStatus').textContent = '请输入显示名称；想恢复默认请点「恢复默认」。'; toast('显示名称不能为空', true); return; }
    const btnSave = $('#btnLoraMgrNameSave'), btnReset = $('#btnLoraMgrNameReset');
    btnSave.disabled = true; btnReset.disabled = true;
    $('#loraMgrNameStatus').textContent = reset ? '正在恢复默认名称…' : '正在保存显示名称…';
    try {
      const r = await api('/api/lora-name', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(reset ? {file: l.file, reset: true} : {file: l.file, name: raw})});
      await loadConfig(true);
      const after = loraById(id) || l;
      if (state.loraManageId === id) {
        $('#loraMgrNameInput').value = after.label || l.label;
        syncLoraManagerOptions();
        $('#loraMgrNameStatus').textContent = reset ? '✓ 已恢复默认名称' : '✓ 已保存显示名称';
      }
      toast(reset ? `已恢复「${r.label}」的默认名称` : `✓ 显示名称已改为「${r.label}」`);
    } catch (e) {
      $('#loraMgrNameStatus').textContent = '保存失败：' + e.message;
      toast(e.message, true);
    } finally { btnSave.disabled = false; btnReset.disabled = false; }
  }

  function renderCheckpointManagerList() {
    const list = $('#checkpointManageList'); if (!list) return;
    const cps = state.config?.checkpoints || [];
    const cnt = $('#checkpointMgrCount'); if (cnt) cnt.textContent = `当前共 ${cps.length} 个底模`;
    if (!cps.length) { list.innerHTML = '<div class="model-manage-empty">还没有已安装的 Checkpoint。点击左侧「＋ 添加」加入底模。</div>'; return; }
    list.innerHTML = cps.map((c) => `<div class="model-manage-row ${state.cp === c.id ? 'current' : ''}">
      <span class="cp-radio"></span>
      <div class="model-manage-info"><strong>${esc(c.label)}</strong><small>${esc(c.badge || '')} · ${esc(c.file || c.id)}${c.recommended ? ` · ${c.recommended.width}×${c.recommended.height} · ${c.recommended.steps}步` : ''}</small></div>
      ${state.cp === c.id ? '<span class="model-current-tag">当前</span>' : ''}
      <button type="button" class="mini-ghost danger-ghost model-remove-btn" data-cp-remove="${esc(c.id)}">删除…</button>
    </div>`).join('');
  }

  function openCheckpointManager() {
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再管理底模'); return; }
    renderCheckpointManagerList();
    const dlg = $('#checkpointManageDialog');
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }

  function closeCheckpointManager() {
    const dlg = $('#checkpointManageDialog'); if (!dlg) return;
    if (typeof dlg.close === 'function') { if (dlg.open) dlg.close(); } else dlg.removeAttribute('open');
  }

  function renderExamples() {
    $('#exampleChips').innerHTML = examples.map((e, i) => `<button type="button" class="example-chip" data-example="${i}" title="${esc(e.text)}">${esc(e.tag)}</button>`).join('');
  }

  /* ---------- AI expansion of a short idea into editable natural-language prose ---------- */
  async function runExpansion(source) {
    if (state.expandBusy) return;
    const src = String(source || '').trim();
    if (!src) { toast('请先写一句简短描述，例如“生成庄方宜图片”', true); return; }
    const payload = collectPayload(); payload.userText = src;
    state.expandBusy = true; state.expandSource = src;
    const ta = $('#expandText');
    ta.disabled = true; ta.placeholder = 'AI 正在组织语言，请稍候…';
    $('#expandStatus').textContent = '◌ AI 正在扩写人物、服装、姿态、镜头、场景与光影…';
    $('#btnExpandRegenerate').disabled = true; $('#btnExpandApply').disabled = true; $('#btnExpandApplyGenerate').disabled = true;
    try {
      const r = await api('/api/expand', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
      ta.value = r.expanded || '';
      ta.disabled = false; ta.placeholder = '扩写结果会显示在这里，也可以直接手动输入…';
      $('#expandStatus').textContent = `✓ 扩写完成（${ta.value.length} 字）。可以直接在文本框里继续修改；满意后点「填入创作台」或「填入并生成」。`;
      $('#btnExpandApply').disabled = !ta.value.trim();
      $('#btnExpandApplyGenerate').disabled = !ta.value.trim();
      ta.focus(); try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch {}
    } catch (e) {
      ta.disabled = false; ta.placeholder = '扩写失败，可以修改原始描述后点「重新扩写」…';
      $('#expandStatus').textContent = (ta.value.trim() ? '扩写失败：' + e.message + '（仍可使用上面已编辑的内容）' : '扩写失败：' + e.message);
      $('#btnExpandApply').disabled = !ta.value.trim();
      $('#btnExpandApplyGenerate').disabled = !ta.value.trim();
      toast('AI 扩写失败：' + e.message, true);
    } finally {
      state.expandBusy = false; $('#btnExpandRegenerate').disabled = false;
    }
  }

  async function openAiExpand() {
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再扩写'); return; }
    if (state.previewBusy) { toast('AI 导演正在工作，请稍候再试'); return; }
    const src = $('#promptInput').value.trim();
    if (!src) { toast('先写一句简短描述，例如“生成庄方宜图片”，再点 AI 扩写'); $('#promptInput').focus(); return; }
    state.expandSource = src;
    const cp = cpById(state.cp); const ls = selectedLoras(); const payload = collectPayload();
    $('#expandSummary').textContent = `${cp?.short || '未选底模'} · ${ls.map((l) => l.label).join(' + ') || '无 LoRA'} · ${payload.quality} · 批量 ${payload.batchCount} 张`;
    $('#expandSourceBox').textContent = '原始简短需求：' + src;
    $('#expandText').value = ''; $('#expandText').disabled = false; $('#expandStatus').textContent = '';
    $('#btnExpandApply').disabled = true; $('#btnExpandApplyGenerate').disabled = true;
    openExpandDialogEl();
    await runExpansion(src);
  }

  function applyExpansion(generateAfter) {
    const txt = $('#expandText').value.trim();
    if (!txt) { toast('扩写内容为空，请先重新扩写或手动填写', true); return; }
    if (state.jobId) { toast('正在生成中，请等待完成'); return; }
    $('#promptInput').value = txt;
    closeExpandDialogEl();
    toast('已把扩写内容填入创作台，可继续编辑或直接生成');
    if (generateAfter) generate();
  }

  /* ---------- prompt library ---------- */
  async function loadPromptLibrary(force = false) {
    if (state.promptLibrary && !force) return state.promptLibrary;
    const data = await api('/api/prompt-library');
    state.promptLibrary = data;
    return data;
  }

  function libraryItemById(id) {
    for (const c of state.promptLibrary?.categories || []) {
      const it = (c.items || []).find((x) => x.id === id);
      if (it) return { ...it, category: it.category || c.id };
    }
    return null;
  }

  function updateLibrarySelectedBar() {
    const items = [...state.librarySelected.values()];
    const bar = $('#librarySelectedBar');
    if (!items.length) { bar.hidden = true; $('#librarySelectedChips').innerHTML = ''; $('#librarySelectedCount').textContent = '0'; return; }
    bar.hidden = false;
    $('#librarySelectedCount').textContent = items.length;
    const max = 8;
    $('#librarySelectedChips').innerHTML = items.slice(0, max).map((it) => `<span class="lib-sel-chip ${it.category === 'negative' ? 'neg' : ''}" title="${esc(it.prompt)}">${it.category === 'negative' ? '🚫 ' : ''}${esc(it.label)}</span>`).join('') + (items.length > max ? `<span class="lib-sel-chip more">+${items.length - max}</span>` : '');
  }

  function renderLibraryCategories() {
    const cats = state.promptLibrary?.categories || [];
    const allCount = cats.reduce((n, c) => n + (c.items || []).length, 0);
    let html = `<button type="button" class="lib-cat-btn ${state.libraryCategory === 'all' ? 'active' : ''}" data-lib-cat="all"><span>🗂</span><span>全部</span><span class="cnt">${allCount}</span></button>`;
    html += cats.map((c) => `<button type="button" class="lib-cat-btn ${state.libraryCategory === c.id ? 'active' : ''}" data-lib-cat="${esc(c.id)}"><span>${esc(c.icon || '•')}</span><span>${esc(c.name)}</span><span class="cnt">${(c.items || []).length}</span></button>`).join('');
    $('#libraryCategories').innerHTML = html;
  }

  function renderLibraryItems() {
    const cats = state.promptLibrary?.categories || [];
    const q = state.librarySearch.trim().toLowerCase();
    const selectedCat = cats.find((c) => c.id === state.libraryCategory);
    let pool = [];
    if (state.libraryCategory === 'all') {
      for (const c of cats) for (const it of (c.items || [])) pool.push({ ...it, category: it.category || c.id });
    } else if (selectedCat) {
      pool = (selectedCat.items || []).map((it) => ({ ...it, category: it.category || selectedCat.id }));
    }
    if (q) pool = pool.filter((it) => `${it.label || ''} ${it.prompt || ''} ${it.sub || ''} ${selectedCat?.name || ''} ${it.category || ''}`.toLowerCase().includes(q));
    $('#libraryCategoryTitle').textContent = state.libraryCategory === 'all' ? (q ? `全部 · 搜索“${state.librarySearch.trim()}”` : '全部') : `${selectedCat?.icon || ''} ${selectedCat?.name || ''}${q ? ` · 搜索“${state.librarySearch.trim()}”` : ''}`;
    $('#libraryCustomAdd').hidden = state.libraryCategory !== 'custom';
    if (!pool.length) {
      $('#libraryVisibleCount').textContent = '0 个';
      $('#libraryItems').innerHTML = `<div class="library-empty">${state.libraryCategory === 'custom' && !q ? '还没有自定义提示词。在上方输入名称与英文提示词，点「添加自定义」即可加入。' : '没有匹配的词条，换个关键词或分类试试。'}</div>`;
      return;
    }
    const limit = Math.max(60, Number(state.libraryLimit) || 240);
    const shown = pool.slice(0, limit);
    $('#libraryVisibleCount').textContent = shown.length < pool.length ? `${shown.length} / ${pool.length} 个` : `${pool.length} 个`;
    $('#libraryItems').innerHTML = shown.map((it) => {
      const sel = state.libraryDraft.has(it.id);
      const meta = [it.sub && it.sub !== '全部' ? it.sub : '', it.nsfw ? '18+' : ''].filter(Boolean).join(' · ');
      const title = [it.label, it.prompt, meta].filter(Boolean).join(' — ');
      return `<div class="lib-item ${sel ? 'selected' : ''}" data-lib-id="${esc(it.id)}" role="button" tabindex="0" aria-pressed="${sel}" title="${esc(title)}">
        <span class="lib-item-check">${sel ? '✓' : '+'}</span>
        <span class="lib-item-text"><strong>${esc(it.label)}</strong><small>${esc(it.prompt)}${meta ? ` · ${esc(meta)}` : ''}</small></span>
        ${it.custom ? `<button type="button" class="lib-custom-del" data-lib-custom-del="${esc(it.id)}" title="删除这个自定义词条" aria-label="删除自定义词条">×</button>` : ''}
      </div>`;
    }).join('') + (pool.length > shown.length ? `<div class="library-more"><button type="button" id="btnLibraryMore">显示更多（已显示 ${shown.length} / 共 ${pool.length} 条）</button></div>` : '');
  }

  function renderLibraryDraft() {
    const items = [...state.libraryDraft.values()];
    $('#libraryDraftCount').textContent = items.length;
    $('#btnLibraryApply').textContent = items.length ? `✓ 应用所选（${items.length}）` : '✓ 应用所选';
    $('#btnLibraryClear').disabled = !items.length;
    $('#libraryDraftPreview').innerHTML = items.slice(0, 12).map((it) => `<span class="lib-sel-chip ${it.category === 'negative' ? 'neg' : ''}" title="${esc(it.prompt)}">${it.category === 'negative' ? '🚫 ' : ''}${esc(it.label)}</span>`).join('') + (items.length > 12 ? `<span class="lib-sel-chip more">+${items.length - 12}</span>` : '');
  }

  async function openPromptLibrary() {
    if (state.jobId) { toast('正在生成中，请等待完成或先停止再调整词条'); return; }
    try { await loadPromptLibrary(); } catch (e) { toast('加载提示词库失败：' + e.message, true); return; }
    state.libraryDraft = new Map(state.librarySelected);
    state.librarySearch = '';
    state.libraryLimit = 240;
    $('#librarySearch').value = '';
    if (!state.promptLibrary.categories.some((c) => c.id === state.libraryCategory)) state.libraryCategory = 'all';
    openLibraryDialogEl();
    renderLibraryCategories(); renderLibraryItems(); renderLibraryDraft();
    setTimeout(() => { try { $('#librarySearch').focus(); } catch {} }, 40);
  }

  function toggleLibraryItem(id) {
    const it = libraryItemById(id); if (!it) return;
    if (state.libraryDraft.has(id)) state.libraryDraft.delete(id);
    else state.libraryDraft.set(id, it);
    const sc = $('#libraryItems').scrollTop;
    renderLibraryItems();
    $('#libraryItems').scrollTop = sc;
    renderLibraryDraft();
  }

  function applyLibrarySelection() {
    state.librarySelected = new Map(state.libraryDraft);
    updateLibrarySelectedBar();
    closeLibraryDialogEl();
    const n = state.librarySelected.size;
    toast(n ? `已应用 ${n} 个词条，生成时会自动追加到提示词` : '已清空已选词条');
  }

  async function addCustomPromptFromLibrary() {
    const label = $('#libCustomLabel').value.trim();
    const prompt = $('#libCustomPrompt').value.trim();
    if (!prompt) { toast('请填写提示词内容（建议使用英文标签）', true); $('#libCustomPrompt').focus(); return; }
    const btn = $('#btnLibAddCustom'); btn.disabled = true;
    try {
      const r = await api('/api/prompt-library/custom', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({label, prompt})});
      state.promptLibrary = r.library;
      const it = r.item;
      if (it && it.id) state.libraryDraft.set(it.id, { ...it, category: 'custom' });
      $('#libCustomLabel').value = ''; $('#libCustomPrompt').value = '';
      state.libraryCategory = 'custom';
      renderLibraryCategories(); renderLibraryItems(); renderLibraryDraft();
      toast(r.duplicate ? '相同提示词已存在，已为你选中' : `已添加自定义词条「${it.label}」并选中`);
    } catch (e) { toast(e.message, true); }
    finally { btn.disabled = false; }
  }

  async function deleteCustomPromptItem(id) {
    const it = libraryItemById(id); if (!it) return;
    if (!window.confirm(`删除自定义词条「${it.label}」吗？`)) return;
    try {
      await api('/api/prompt-library/custom/' + encodeURIComponent(id), {method: 'DELETE'});
      state.libraryDraft.delete(id); state.librarySelected.delete(id);
      await loadPromptLibrary(true);
      updateLibrarySelectedBar();
      renderLibraryCategories(); renderLibraryItems(); renderLibraryDraft();
      toast('自定义词条已删除');
    } catch (e) { toast(e.message, true); }
  }

  async function saveCurrentRecordAs() {
    const r = state.currentRecord; const im = r && r.images && r.images[state.currentImageIndex || 0];
    if (!im) { toast('还没有可下载的作品', true); return; }
    const downloadUrl = (im.url || '').replace('/api/image?', '/api/download?');
    const suggestedName = im.filename || 'AnimaGUI.png';
    let handle = null;
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        handle = await window.showSaveFilePicker({
          suggestedName,
          types: [{ description: 'PNG 图片', accept: { 'image/png': ['.png'] } }],
        });
      } catch (e) {
        if (e && e.name === 'AbortError') { toast('已取消保存'); return; }
        handle = null; // 其他错误则退回浏览器普通下载
      }
    }
    if (handle) {
      try {
        const res = await fetch(downloadUrl);
        if (!res.ok) throw new Error(`读取图片失败 (HTTP ${res.status})`);
        const blob = await res.blob();
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        toast(`✓ PNG 已保存到所选位置：${handle.name || suggestedName}`);
        return;
      } catch (e) {
        toast('保存到所选位置失败：' + (e && e.message ? e.message : e), true);
        return;
      }
    }
    // 浏览器不支持文件选择器（例如非 localhost 的普通 HTTP 局域网访问）时退回默认下载
    const a = document.createElement('a');
    a.href = downloadUrl; a.download = suggestedName; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    if (!window.isSecureContext) toast('当前是局域网 HTTP 页面，浏览器不允许网页指定保存路径，已保存到默认下载文件夹（可在浏览器设置中开启“下载前询问保存位置”）');
    else toast('浏览器未开启保存位置选择，已下载到默认下载文件夹');
  }

  function bindEvents() {
    $('#checkpointList').addEventListener('click', (e) => {
      const del = e.target.closest('[data-cp-del]');
      if (del) { e.preventDefault(); e.stopPropagation(); deleteModel('checkpoint', del.dataset.cpDel); return; }
      const card = e.target.closest('[data-cp]'); if (!card) return;
      if (state.jobId) { toast('正在生成中，请等待完成或先停止再切换底模'); return; }
      setCheckpoint(card.dataset.cp);
    });
    $('#checkpointList').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('[data-cp-del]')) return;
      const card = e.target.closest('[data-cp]'); if (!card) return;
      e.preventDefault();
      if (state.jobId) { toast('正在生成中，请等待完成或先停止再切换底模'); return; }
      setCheckpoint(card.dataset.cp);
    });
    $('#savedStyleList').addEventListener('click', (e) => {
      const card = e.target.closest('[data-style-id]'); if (!card) return;
      const id = card.dataset.styleId;
      if (e.target.closest('[data-style-delete]')) { e.preventDefault(); e.stopPropagation(); deleteSavedStyle(id); return; }
      if (e.target.closest('[data-style-edit]')) { e.preventDefault(); e.stopPropagation(); editSavedStyle(id); return; }
      const style = state.savedStyles.find((s) => s.id === id); if (style) applySavedStyle(style);
    });
    $('#savedStyleList').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('button')) return;
      const card = e.target.closest('[data-style-id]'); if (!card) return;
      e.preventDefault(); const style = state.savedStyles.find((s) => s.id === card.dataset.styleId); if (style) applySavedStyle(style);
    });
    const styleList = $('#savedStyleList');
    styleList.addEventListener('mouseover', (e) => {
      const card = e.target.closest('[data-style-id]'); if (!card || card.contains(e.relatedTarget)) return;
      const style = state.savedStyles.find((s) => s.id === card.dataset.styleId); if (style) showStyleHover(style, card);
    });
    styleList.addEventListener('mouseout', (e) => {
      const card = e.target.closest('[data-style-id]'); if (!card || card.contains(e.relatedTarget)) return;
      hideStyleHover();
    });
    styleList.addEventListener('focusin', (e) => {
      const card = e.target.closest('[data-style-id]'); if (!card) return;
      const style = state.savedStyles.find((s) => s.id === card.dataset.styleId); if (style) showStyleHover(style, card);
    });
    styleList.addEventListener('focusout', (e) => { if (!styleList.contains(e.relatedTarget)) hideStyleHover(); });
    window.addEventListener('resize', hideStyleHover);
    document.querySelector('.models-panel')?.addEventListener('scroll', hideStyleHover);
    const loraClick = (e, isStyle) => {
      const card = e.target.closest('.lora-card'); if (!card) return;
      if (e.target.closest('[data-lora-manage]')) { e.preventDefault(); e.stopPropagation(); openLoraManager(e.target.closest('[data-lora-manage]').dataset.loraManage); return; }
      if (e.target.closest('.weight-row')) return;
      if (card.classList.contains('arch-mismatch')) { toast('该 LoRA 的架构与当前底模不匹配：Anima 底模只能配 Anima LoRA，SDXL / Illustrious 底模只能配 SDXL LoRA'); return; }
      if (state.jobId) { toast('正在生成中，请等待完成或先停止再调整 LoRA'); return; }
      const id = card.dataset.id;
      if (isStyle) {
        // 风格 / 辅助 LoRA 不限定角色，可与任意角色或其他风格自由叠加
        if (state.styles.has(id)) state.styles.delete(id); else state.styles.add(id);
        renderLoras(); renderSelectedStrip(); updateSummary();
      } else selectCharacter(id);
    };
    $('#characterList').addEventListener('click', (e) => loraClick(e, false));
    $('#styleList').addEventListener('click', (e) => loraClick(e, true));
    const keyActivate = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest('.lora-card'); if (!card || e.target.closest('.weight-row') || e.target.closest('.lora-more-btn')) return;
      e.preventDefault(); card.click();
    };
    $('#characterList').addEventListener('keydown', keyActivate);
    $('#styleList').addEventListener('keydown', keyActivate);
    const onRangeInput = (e) => {
      if (!e.target.matches('input[type=range]')) return;
      const card = e.target.closest('.lora-card'); if (!card) return;
      const id = card.dataset.id; state.weights[id] = parseFloat(e.target.value);
      e.target.nextElementSibling.textContent = fmtWeight(state.weights[id]);
      renderSelectedStrip(); updateSummary();
    };
    $('#characterList').addEventListener('input', onRangeInput);
    $('#styleList').addEventListener('input', onRangeInput);
    $('#exampleChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-example]'); if (!b || state.jobId) return;
      const ex = examples[Number(b.dataset.example)];
      if (state.activeStyleId) deactivateStyle(true);
      $('#promptInput').value = ex.text;
      if (ex.lora && loraById(ex.lora)) {
        const exLora = loraById(ex.lora);
        if ((exLora.arch || 'anima') !== currentArch()) {
          const animaCp = (state.config?.checkpoints || []).find((c) => (c.architecture || 'anima') === 'anima' && c.is_default) || (state.config?.checkpoints || []).find((c) => (c.architecture || 'anima') === 'anima');
          if (animaCp) setCheckpoint(animaCp.id, true);
        }
        selectCharacter(ex.lora, true);
      }
      $('#promptInput').focus();
      toast('示例已填入，可继续修改文字或调整 LoRA');
    });
    $('#btnClearPrompt').addEventListener('click', () => { $('#promptInput').value = ''; $('#promptInput').focus(); });
    $('#promptInput').addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); generate(); } });
    $('#inBatch').addEventListener('change', updateSummary);
    $('#btnToggleAllLoras').addEventListener('click', () => {
      state.showAllLoras = !state.showAllLoras;
      renderLoras(); renderSelectedStrip();
      toast(state.showAllLoras ? '已显示全部架构 LoRA：不匹配的卡片会变暗并标注原因，可在卡片上切换架构标记' : '只显示与当前底模架构匹配的 LoRA');
    });
    $$('.preset-btn').forEach((b) => b.addEventListener('click', () => {
      $('#inWidth').value = b.dataset.w; $('#inHeight').value = b.dataset.h; updateSummary();
    }));
    ['inWidth', 'inHeight', 'inSteps', 'inCfg'].forEach((id) => $('#' + id).addEventListener('input', updateSummary));
    $('#btnGenerate').addEventListener('click', generate);
    $('#btnPreviewPrompt').addEventListener('click', previewPrompt);
    $('#btnExpandPrompt').addEventListener('click', openAiExpand);
    $('#btnCloseExpand').addEventListener('click', closeExpandDialogEl);
    $('#btnExpandCancel').addEventListener('click', closeExpandDialogEl);
    $('#expandDialog').addEventListener('click', (e) => { if (e.target === $('#expandDialog')) closeExpandDialogEl(); });
    $('#btnExpandRegenerate').addEventListener('click', () => runExpansion(state.expandSource || $('#promptInput').value.trim()));
    $('#btnExpandApply').addEventListener('click', () => applyExpansion(false));
    $('#btnExpandApplyGenerate').addEventListener('click', () => applyExpansion(true));
    $('#expandText').addEventListener('input', () => {
      const ok = !!$('#expandText').value.trim() && !state.expandBusy;
      $('#btnExpandApply').disabled = !ok; $('#btnExpandApplyGenerate').disabled = !ok;
    });
    $('#btnOpenLibrary').addEventListener('click', openPromptLibrary);
    $('#btnCloseLibrary').addEventListener('click', closeLibraryDialogEl);
    $('#btnLibraryCancel').addEventListener('click', closeLibraryDialogEl);
    $('#libraryDialog').addEventListener('click', (e) => { if (e.target === $('#libraryDialog')) closeLibraryDialogEl(); });
    $('#btnLibraryApply').addEventListener('click', applyLibrarySelection);
    $('#btnLibraryClear').addEventListener('click', () => { state.libraryDraft.clear(); renderLibraryItems(); renderLibraryDraft(); });
    $('#librarySearch').addEventListener('input', (e) => { state.librarySearch = e.target.value || ''; state.libraryLimit = 240; renderLibraryItems(); $('#libraryItems').scrollTop = 0; });
    $('#libraryCategories').addEventListener('click', (e) => {
      const b = e.target.closest('[data-lib-cat]'); if (!b) return;
      state.libraryCategory = b.dataset.libCat; state.librarySearch = ''; $('#librarySearch').value = '';
      state.libraryLimit = 240;
      renderLibraryCategories(); renderLibraryItems(); $('#libraryItems').scrollTop = 0;
    });
    $('#libraryItems').addEventListener('click', (e) => {
      if (e.target.closest('#btnLibraryMore')) {
        const sc = $('#libraryItems').scrollTop;
        state.libraryLimit = (Number(state.libraryLimit) || 240) + 240;
        renderLibraryItems(); $('#libraryItems').scrollTop = sc;
        return;
      }
      const del = e.target.closest('[data-lib-custom-del]');
      if (del) { e.preventDefault(); e.stopPropagation(); deleteCustomPromptItem(del.dataset.libCustomDel); return; }
      const it = e.target.closest('[data-lib-id]'); if (!it) return;
      toggleLibraryItem(it.dataset.libId);
    });
    $('#libraryItems').addEventListener('keydown', (e) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || e.target.closest('.lib-custom-del')) return;
      const it = e.target.closest('[data-lib-id]'); if (!it) return;
      e.preventDefault(); toggleLibraryItem(it.dataset.libId);
    });
    $('#btnLibAddCustom').addEventListener('click', addCustomPromptFromLibrary);
    $('#librarySelectedBar').addEventListener('click', (e) => {
      if (e.target.closest('#btnClearLibrary')) {
        state.librarySelected.clear(); updateLibrarySelectedBar(); toast('已清空已选提示词词条'); return;
      }
      openPromptLibrary();
    });
    $('#btnCancel').addEventListener('click', cancelJob);
    $$('.js-add-model').forEach((b) => b.addEventListener('click', () => addModel(b.dataset.kind)));
    const retryServices = async () => { toast('正在检查并在后台启动 AnimaTool…'); await ensureServices(true); };
    $('#comfyBadge').addEventListener('click', retryServices);
    $('#comfyBadge').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); retryServices(); } });
    $('#btnRefresh').addEventListener('click', async () => { await ensureServices(); await loadConfig(true); await loadLLMConfig(); await loadSavedStyles(); toast('模型、AI 设置与风格列表已刷新'); });
    $('#btnRestartComfy').addEventListener('click', restartComfyUI);
    $('#btnOpenFolder').addEventListener('click', () => api('/api/open-output', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'}).catch((e) => toast(e.message, true)));
    $('#btnExportKit').addEventListener('click', async () => {
      const btn = $('#btnExportKit'); btn.disabled = true; const old = btn.textContent; btn.textContent = '◌ 正在打包…';
      try {
        const r = await api('/api/portable/export', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
        toast(`📦 迁移包已生成：${r.path}（${(r.size / 1024 / 1024).toFixed(1)} MB，不含模型与 API Key）`, false);
      } catch (e) { toast(e.message, true); }
      finally { btn.textContent = old; btn.disabled = false; }
    });
    $('#btnShowPrompt').addEventListener('click', () => {
      const d = $('#resultPrompt'); d.hidden = false; d.open = true; d.scrollIntoView({behavior:'smooth', block:'nearest'});
    });
    $('#btnDownload').addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return; // 保留 Ctrl+点击等原生行为
      e.preventDefault();
      saveCurrentRecordAs();
    });
    $('#btnSaveStyle').addEventListener('click', openStyleDialog);
    $('#btnBackToRecord').addEventListener('click', returnToRecordView);
    $('#btnStyleCancel').addEventListener('click', closeStyleDialog);
    $('#btnStyleConfirm').addEventListener('click', confirmSaveStyle);
    $('#styleForm').addEventListener('submit', (e) => { e.preventDefault(); confirmSaveStyle(); });
    $('#styleDialog').addEventListener('click', (e) => { if (e.target === $('#styleDialog')) closeStyleDialog(); });
    $('#btnLoraMgrClose').addEventListener('click', closeLoraManager);
    $('#btnLoraMgrDone').addEventListener('click', closeLoraManager);
    $('#loraManageDialog').addEventListener('click', (e) => { if (e.target === $('#loraManageDialog')) closeLoraManager(); });
    $('#btnLoraMgrTriggerSave').addEventListener('click', () => saveLoraTriggers(false));
    $('#btnLoraMgrTriggerReset').addEventListener('click', () => saveLoraTriggers(true));
    $('#btnLoraMgrNameSave').addEventListener('click', () => saveLoraName(false));
    $('#btnLoraMgrNameReset').addEventListener('click', () => saveLoraName(true));
    $('#loraMgrNameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveLoraName(false); } });
    $('#loraMgrKindOptions').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-lora-kind-set]'); if (!b || b.disabled) return;
      const id = state.loraManageId; const l = loraById(id); if (!l) return;
      if (b.dataset.loraKindSet === l.kind) return;
      await setLoraKind(id, b.dataset.loraKindSet);
    });
    $('#loraMgrArchOptions').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-lora-arch-set]'); if (!b || b.disabled) return;
      const id = state.loraManageId; const l = loraById(id); if (!l || !l.custom) return;
      if (b.dataset.loraArchSet === (l.arch || 'anima')) return;
      await setLoraArch(id, b.dataset.loraArchSet);
    });
    $('#btnLoraMgrDelete').addEventListener('click', async () => { const id = state.loraManageId; if (id) await deleteModel('lora', id); });
    $('#btnManageCheckpoints').addEventListener('click', openCheckpointManager);
    $('#btnCheckpointMgrClose').addEventListener('click', closeCheckpointManager);
    $('#btnCheckpointMgrDone').addEventListener('click', closeCheckpointManager);
    $('#checkpointManageDialog').addEventListener('click', (e) => { if (e.target === $('#checkpointManageDialog')) closeCheckpointManager(); });
    $('#checkpointManageList').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-cp-remove]'); if (!b) return;
      await deleteModel('checkpoint', b.dataset.cpRemove);
    });
    $('#btnExitStyle').addEventListener('click', () => { if (state.jobId) { toast('正在生成中，请等待完成或先停止再退出风格'); return; } deactivateStyle(); });
    $('#styleUseRef').addEventListener('change', () => { $('#styleDenoiseWrap').hidden = !$('#styleUseRef').checked || !state.activeStyle?.hasImage; updateSummary(); });
    $('#styleDenoise').addEventListener('input', () => { $('#styleDenoiseVal').textContent = Number($('#styleDenoise').value).toFixed(2); });
    $('#btnToggleAISettings').addEventListener('click', openAISettingsDialog);
    $('#btnEnvSettings').addEventListener('click', openEnvDialog);
    $('#btnEnvClose').addEventListener('click', closeEnvDialog);
    $('#btnEnvClose2').addEventListener('click', closeEnvDialog);
    $('#envDialog').addEventListener('click', (e) => { if (e.target === $('#envDialog')) closeEnvDialog(); });
    $('#btnPickComfy').addEventListener('click', () => pickEnvFolder('comfy'));
    $('#btnPickAnima').addEventListener('click', () => pickEnvFolder('anima'));
    $('#envComfyPath').addEventListener('input', syncEnvAnimaFromComfy);
    $('#btnEnvSave').addEventListener('click', saveEnvSettings);
    $('#btnDownloadComfy').addEventListener('click', () => startEnvDownload('comfy'));
    $('#btnDownloadAnima').addEventListener('click', () => startEnvDownload('anima'));
    $('#btnEnvCancel').addEventListener('click', cancelEnvDownload);
    $('#btnCloseAISettings').addEventListener('click', closeAISettingsDialog);
    $('#aiSettings').addEventListener('click', (e) => { if (e.target === $('#aiSettings')) closeAISettingsDialog(); });
    $('#btnOpenReverse').addEventListener('click', openReverseDialog);
    $('#btnCloseReverse').addEventListener('click', closeReverseDialog);
    $('#reverseTool').addEventListener('click', (e) => { if (e.target === $('#reverseTool')) closeReverseDialog(); });
    $('#viewerThumbs').addEventListener('click', (e) => { const b = e.target.closest('[data-img-index]'); if (b) showRecordImage(Number(b.dataset.imgIndex)); });
    $('#btnHistPrev').addEventListener('click', () => { if (state.historyPage > 0) { state.historyPage--; renderHistory(); } });
    $('#btnHistNext').addEventListener('click', () => { if (state.historyPage < Math.max(1, Math.ceil(state.history.length / HISTORY_PAGE_SIZE)) - 1) { state.historyPage++; renderHistory(); } });
    $('#btnFetchModels').addEventListener('click', fetchLLMModels);
    $('#btnSaveLLM').addEventListener('click', saveLLMConfig);
    $('#webSearch').addEventListener('change', () => { $('#aiSummary').textContent = `${$('#llmModel').value.trim() || '未选模型'} · ${$('#webSearch').checked ? '联网查证已开（未保存）' : '联网查证已关（未保存）'}`; });
    $('#btnPickReverseImage').addEventListener('click', () => $('#reverseFile').click());
    $('#reverseFile').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) setReverseFile(f); });
    $('#btnRunReverse').addEventListener('click', runReverse);
    $('#btnApplyReverse').addEventListener('click', () => applyReverse(true));
    $('#btnApplyReversePromptOnly').addEventListener('click', () => applyReverse(false));
    $('#btnReverseClear').addEventListener('click', clearReverse);
    $('#btnCopyReversePos').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText($('#reversePositive').value); toast('已复制正向提示词'); } catch { toast('复制失败，请手动选择文本', true); }
    });
    const rt = $('#reverseTool');
    ['dragenter', 'dragover'].forEach((evt) => rt.addEventListener(evt, (e) => { if (!e.dataTransfer || ![...(e.dataTransfer.types || [])].includes('Files')) return; e.preventDefault(); rt.classList.add('drag-over'); }));
    ['dragleave', 'drop'].forEach((evt) => rt.addEventListener(evt, (e) => { if (evt === 'drop') e.preventDefault(); rt.classList.remove('drag-over'); }));
    rt.addEventListener('drop', (e) => { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) setReverseFile(f); });
  }

  function setBusy(busy) {
    state.jobActive = busy;
    $('#btnGenerate').disabled = busy || state.previewBusy;
    $('#btnPreviewPrompt').disabled = busy || state.previewBusy || !$('#useAI').checked;
    $('#btnCancel').hidden = !busy;
    $('#viewerLoading').hidden = !busy;
    $('#btnGenerate .gen-copy strong').textContent = busy ? '正在生成…' : '开始生成';
    $('#btnRefresh').disabled = busy;
    $('#inBatch').disabled = busy;
  }

  function collectPayload() {
    const loras = [];
    if (state.char) {
      const l = loraById(state.char);
      if (l) loras.push({file: l.file, weight: state.weights[l.id] ?? l.weight});
    }
    for (const sid of state.styles) {
      const l = loraById(sid);
      if (l) loras.push({file: l.file, weight: state.weights[l.id] ?? l.weight});
    }
    const libItems = [...state.librarySelected.values()];
    return {
      checkpoint: state.cp, loras, userText: $('#promptInput').value.trim(),
      quality: $('input[name=quality]:checked').value, useAI: $('#useAI').checked,
      width: Number($('#inWidth').value), height: Number($('#inHeight').value),
      steps: Number($('#inSteps').value), cfg: Number($('#inCfg').value),
      sampler_name: $('#inSampler').value, scheduler: $('#inScheduler').value,
      seed: $('#inSeed').value.trim() || null, negativeExtra: $('#inNegativeExtra').value.trim(),
      webSearch: $('#webSearch').checked,
      batchCount: Math.max(1, Math.min(8, Number($('#inBatch')?.value || 1) || 1)),
      libraryPositive: libItems.filter((it) => it.category !== 'negative').map((it) => it.prompt),
      libraryNegative: libItems.filter((it) => it.category === 'negative').map((it) => it.prompt),
      styleId: state.activeStyleId || '',
      styleUseReference: !!(state.activeStyle && state.activeStyle.hasImage && $('#styleUseRef').checked),
      styleDenoise: Number($('#styleDenoise').value) || 0.6
    };
  }

  function fmtElapsed(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  }

  function renderJob(j) {
    const card = $('#jobCard');
    const status = j.status || 'queued';
    const stage = j.stage || 'starting';
    const active = ACTIVE.has(status) || ACTIVE.has(stage);
    let cls = 'idle';
    if (active) cls = 'active'; else if (status === 'done') cls = 'done'; else if (status === 'error') cls = 'error'; else if (status === 'cancelled') cls = 'cancelled';
    card.className = 'job-card ' + cls;
    const titles = {starting:'创建任务', preparing:'整理提示词', translating:'AI 导演思考中', submitting:'提交 ComfyUI', queued:'排队等待 GPU', running:'正在采样绘制', done:'绘制完成', error:'生成失败', cancelled:'已停止'};
    $('#jobTitle').textContent = j.previewMode ? '提示词预览已准备好' : (titles[stage] || titles[status] || '创作台就绪');
    $('#jobMessage').textContent = j.message || '';
    $('#jobTime').textContent = active || status === 'done' ? fmtElapsed(j.elapsedSec) : '';
    const widths = {starting:4, preparing:12, translating:18, submitting:28, queued:34, running:72, done:100, error:100, cancelled:100};
    $('#jobBar').style.width = (widths[stage] || widths[status] || 0) + '%';
    const warn = $('#jobWarning');
    if (j.warning) { warn.hidden = false; warn.textContent = '⚠ ' + j.warning; } else { warn.hidden = true; warn.textContent = ''; }
    const prompt = j.prompt || j.result?.positive;
    const negative = j.negative || j.result?.negative;
    const details = $('#promptDetails');
    if (prompt) { details.hidden = false; $('#actualPositive').textContent = prompt; $('#actualNegative').textContent = negative || ''; } else { details.hidden = true; details.open = false; }
    const variants = j.variants || j.result?.variants || [];
    const vp = $('#variantsPreview');
    if (vp) {
      if (variants.length > 1) {
        vp.hidden = false;
        vp.innerHTML = `<div class="prompt-label">批量提示词变体（共 ${variants.length} 张）</div>` + variants.map((p, i) => `<div class="variant-item"><b>第 ${i + 1} 张</b><pre>${esc(p)}</pre></div>`).join('');
      } else { vp.hidden = true; vp.innerHTML = ''; }
    }
    const research = j.research || j.result?.research;
    const rd = $('#researchDetails');
    if (research && research.enabled) {
      rd.hidden = false;
      $('#researchSummary').textContent = research.used ? `🌐 联网查证来源（${(research.sources || []).length} 条）· 查询：${research.query || ''}` : `🌐 联网查证未成功：${research.error || '没有结果'}`;
      $('#researchMeta').textContent = research.used ? `已把以下检索摘要交给 AI 导演核对（摘要仅作参考，可能含网页噪声）：` : '已使用模型自身知识生成提示词。';
      $('#researchSources').innerHTML = (research.sources || []).map((s) => `<li><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.title || s.url)}</a><small>${esc(s.source || '')}</small></li>`).join('');
    } else { rd.hidden = true; rd.open = false; $('#researchSources').innerHTML = ''; }
    if (active) {
      $('#comfyBadge').className = 'status-pill checking';
      $('#comfyText').textContent = stage === 'running' ? 'GPU 正在绘制 · 请稍候' : 'AnimaTool 正在工作…';
    } else updateHealth(state.config || {});
  }

  async function generate() {
    if (state.jobId) return;
    const payload = collectPayload();
    if (!payload.userText) { toast(state.activeStyle ? '请写下你想在这个风格基础上修改什么，例如「把背景改成下雪的冬夜」' : '先写下你想要的画面描述吧'); $('#promptInput').focus(); return; }
    if (!payload.checkpoint) { toast('没有可用 checkpoint，请刷新模型', true); return; }
    if (!Number.isFinite(payload.width) || !Number.isFinite(payload.height) || payload.width < 256 || payload.height < 256) { toast('宽度和高度至少 256 像素', true); return; }
    setBusy(true);
    renderJob({stage:'starting', message:'正在创建任务…', elapsedSec:0});
    $('#promptDetails').open = false;
    try {
      const r = await api('/api/generate', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)});
      state.jobId = r.jobId; state.pollFails = 0; pollJob(r.jobId);
    } catch (e) {
      setBusy(false); renderJob({status:'error', stage:'error', message:e.message, elapsedSec:0});
      toast(e.message, true);
    }
  }

  async function pollJob(jid) {
    if (state.jobId !== jid) return;
    try {
      const j = await api('/api/job/' + encodeURIComponent(jid));
      if (state.jobId !== jid) return;
      state.pollFails = 0; renderJob(j);
      if (j.status === 'done') {
        state.jobId = null; setBusy(false); state.currentRecord = j.result; state.historyPage = 0; showRecord(j.result); await loadHistory();
        const count = (j.result.images || []).length;
        toast(count > 1 ? `✦ 绘制完成，共 ${count} 张新作品已保存` : '✦ 绘制完成，新作品已保存');
        return;
      }
      if (j.status === 'error') { state.jobId = null; setBusy(false); toast(j.message || '生成失败', true); return; }
      if (j.status === 'cancelled') { state.jobId = null; setBusy(false); toast('已停止生成'); return; }
    } catch (e) {
      state.pollFails++;
      if (state.pollFails > 6) { state.jobId = null; setBusy(false); renderJob({status:'error', stage:'error', message:'与本地服务的连接中断：' + e.message}); toast('无法读取任务状态', true); return; }
    }
    state.pollTimer = setTimeout(() => pollJob(jid), 1300);
  }

  async function cancelJob() {
    if (!state.jobId) return;
    $('#btnCancel').disabled = true;
    try { await api('/api/cancel', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'}); toast('已发送停止指令'); } catch (e) { toast(e.message, true); }
    finally { setTimeout(() => { $('#btnCancel').disabled = false; }, 1300); }
  }

  async function previewPrompt() {
    if (state.jobId || state.previewBusy) return;
    const payload = collectPayload();
    if (!payload.userText) { toast('先写下你想要的画面描述吧'); $('#promptInput').focus(); return; }
    if (!payload.useAI) { toast('当前是原文直出模式；开启 AI 提示词导演后可预览翻译结果'); return; }
    state.previewBusy = true; const btn = $('#btnPreviewPrompt'); const old = btn.textContent; btn.disabled = true; btn.textContent = '◌ AI 导演思考中…';
    $('#jobCard').className = 'job-card active'; $('#jobTitle').textContent = '正在预览提示词…'; $('#jobMessage').textContent = '只翻译提示词，不会提交生图任务。'; $('#jobTime').textContent = '';
    $('#jobBar').style.width = '32%'; $('#jobWarning').hidden = true; $('#promptDetails').hidden = true; $('#researchDetails').hidden = true;
    try {
      const r = await api('/api/translate', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)});
      renderJob({status:'done', stage:'done', previewMode:true, message: r.warning || `确认下方 ${r.variants?.length || 1} 张图的提示词后，点击「开始生成」即可出图。`, elapsedSec:0, prompt:r.positive, negative:r.negative, warning:r.warning, research:r.research, variants:r.variants, batchCount:r.batchCount});
      $('#promptDetails').hidden = false; $('#promptDetails').open = true;
    } catch (e) {
      renderJob({status:'error', stage:'error', message:e.message, elapsedSec:0}); toast(e.message, true);
    } finally {
      state.previewBusy = false; btn.textContent = old; btn.disabled = !$('#useAI').checked || !!state.jobId;
    }
  }

  function clearViewer() {
    hideStyleHover();
    state.viewerMode = 'record'; state.stylePreviewId = null;
    const img = $('#previewImage'); img.hidden = true; img.removeAttribute('src');
    $('#viewer').classList.add('empty');
    const ve = $('.viewer-empty:not(.style-viewer-empty)'); if (ve) ve.hidden = false;
    const se = $('#styleViewerEmpty'); if (se) se.hidden = true;
    const thumbs = $('#viewerThumbs'); if (thumbs) { thumbs.hidden = true; thumbs.innerHTML = ''; }
    for (const sel of ['#btnDownload', '#btnShowPrompt', '#btnSaveStyle', '#btnBackToRecord']) { const b = $(sel); if (b) b.hidden = true; }
    const rm = $('#resultMeta'); if (rm) { rm.hidden = true; rm.innerHTML = ''; }
    const rp = $('#resultPrompt'); if (rp) { rp.hidden = true; rp.open = false; }
    state.currentImageIndex = 0;
  }

  function renderViewerThumbs(r) {
    const box = $('#viewerThumbs'); if (!box) return;
    const imgs = r.images || [];
    if (imgs.length <= 1) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = imgs.map((im, i) => `<button type="button" class="viewer-thumb${i === state.currentImageIndex ? ' active' : ''}" data-img-index="${i}" title="第 ${i + 1} 张 · seed ${esc(im.seed ?? r.seed ?? '')}"><img src="${esc(im.url)}" alt="第 ${i + 1} 张"></button>`).join('');
  }

  function showRecordImage(i) {
    const r = state.currentRecord; if (!r || !(r.images || []).length) return;
    state.viewerMode = 'record'; state.stylePreviewId = null;
    const imgs = r.images;
    const idx = Math.max(0, Math.min(imgs.length - 1, Number(i) || 0));
    state.currentImageIndex = idx;
    const im = imgs[idx];
    const img = $('#previewImage');
    img.src = im.url; img.hidden = false;
    img.alt = `${r.checkpointLabel || ''} 生成作品 第 ${idx + 1} 张`;
    $('#viewer').classList.remove('empty');
    const ve = $('.viewer-empty:not(.style-viewer-empty)'); if (ve) ve.hidden = true;
    const se = $('#styleViewerEmpty'); if (se) se.hidden = true;
    const back = $('#btnBackToRecord'); if (back) back.hidden = true;
    const dl = $('#btnDownload'); const dlUrl = im.url.replace('/api/image?', '/api/download?');
    dl.href = dlUrl; dl.dataset.downloadUrl = dlUrl; dl.dataset.suggestedName = im.filename || 'AnimaGUI.png'; dl.hidden = false;
    renderViewerThumbs(r);
    const seed = im.seed ?? r.seed;
    const seedEl = $('#metaSeed b'); if (seedEl) seedEl.textContent = String(seed);
    const idxEl = $('#metaImageIndex b'); if (idxEl) idxEl.textContent = `${idx + 1}/${imgs.length}`;
    const detail = (r.imageDetails || [])[idx];
    $('#resultPositive').textContent = im.positive || detail?.positive || r.positive || '';
    $('#resultNegative').textContent = r.negative || '';
  }

  function showRecord(r) {
    if (!r || !(r.images || []).length) { clearViewer(); return; }
    hideStyleHover();
    state.viewerMode = 'record'; state.stylePreviewId = null;
    const se = $('#styleViewerEmpty'); if (se) se.hidden = true;
    const back = $('#btnBackToRecord'); if (back) back.hidden = true;
    state.currentRecord = r; state.currentImageIndex = 0;
    const imgs = r.images || [];
    $('#btnShowPrompt').hidden = false;
    $('#btnSaveStyle').hidden = false;
    const pills = [];
    pills.push(`<span class="meta-pill">底模 <b>${esc(r.checkpointLabel || r.checkpoint)}</b></span>`);
    for (const l of (r.loras || [])) pills.push(`<span class="meta-pill lora">${esc(l.label)} <b>× ${fmtWeight(l.weight)}</b></span>`);
    if (!(r.loras || []).length) pills.push('<span class="meta-pill">无 LoRA</span>');
    pills.push(`<span class="meta-pill">${r.width}×${r.height}</span>`);
    pills.push(`<span class="meta-pill">${r.steps} 步 · CFG ${r.cfg}</span>`);
    pills.push(`<span class="meta-pill">${esc(r.sampler_name)} · ${esc(r.scheduler)}</span>`);
    if (imgs.length > 1) pills.push(`<span class="meta-pill" id="metaImageIndex">批次 ${imgs.length} 张 · 第 <b>1/${imgs.length}</b> 张</span>`);
    pills.push(`<span class="meta-pill" id="metaSeed">seed <b>${esc(imgs[0].seed ?? r.seed)}</b></span>`);
    if (r.styleName) pills.push(`<span class="meta-pill" style="color:#ffe2a0;border-color:rgba(255,213,136,.25);background:rgba(255,208,112,.1)">✦ 风格 <b>${esc(r.styleName)}</b>${r.styleRefUsed ? ` · 参考图重绘 × ${fmtWeight(r.styleDenoise ?? 0.6)}` : ' · 配方重生成'}</span>`);
    if (r.elapsedSec) pills.push(`<span class="meta-pill">耗时 ${fmtElapsed(r.elapsedSec)}</span>`);
    $('#resultMeta').innerHTML = pills.join(''); $('#resultMeta').hidden = false;
    const rp = $('#resultPrompt'); rp.hidden = false; rp.open = false;
    showRecordImage(0);
    renderHistory();
  }

  function renderHistory() {
    const grid = $('#historyGrid');
    const rows = state.history || [];
    const pages = Math.max(1, Math.ceil(rows.length / HISTORY_PAGE_SIZE));
    if (state.historyPage >= pages) state.historyPage = pages - 1;
    if (state.historyPage < 0) state.historyPage = 0;
    const start = state.historyPage * HISTORY_PAGE_SIZE;
    const pageRows = rows.slice(start, start + HISTORY_PAGE_SIZE);
    $('#historyCount').textContent = rows.length ? `${rows.length} 张 · ${state.historyPage + 1}/${pages}` : '';
    const prev = $('#btnHistPrev'), next = $('#btnHistNext');
    if (prev) { prev.hidden = rows.length <= HISTORY_PAGE_SIZE; prev.disabled = state.historyPage <= 0; }
    if (next) { next.hidden = rows.length <= HISTORY_PAGE_SIZE; next.disabled = state.historyPage >= pages - 1; }
    if (!rows.length) { grid.innerHTML = '<div class="history-empty">还没有生成记录，第一幅作品从这里开始。</div>'; return; }
    grid.innerHTML = pageRows.map((r) => {
      const current = state.currentRecord && r.id === state.currentRecord.id ? ' current' : '';
      const count = (r.images || []).length;
      return `<div class="history-item${current}" data-rid="${esc(r.id)}" role="button" tabindex="0" title="${esc((r.userText || r.positive || '').slice(0, 180))}">
        <img src="${esc(r.images[0].url)}" alt="${esc(r.checkpointLabel || '')} 生成作品" loading="lazy">
        ${count > 1 ? `<span class="hist-count" title="这一条记录包含 ${count} 张图片">×${count}</span>` : ''}
        <button type="button" class="hist-del" data-hist-del="${esc(r.id)}" title="删除这条作品及输出图片" aria-label="删除作品">×</button>
      </div>`;
    }).join('');
  }

  async function deleteHistoryRecord(id) {
    const r = state.history.find((x) => x.id === id); if (!r) return;
    const count = (r.images || []).length;
    if (!window.confirm(`确定删除这件作品吗？\n将同时删除 ${count} 个输出图片文件，不可恢复。`)) return;
    try {
      await api('/api/history/' + encodeURIComponent(id), {method: 'DELETE'});
      if (state.currentRecord && state.currentRecord.id === id) { state.currentRecord = null; state.historyPage = 0; }
      await loadHistory();
      toast(count > 1 ? `已删除作品记录及 ${count} 张输出图片` : '已删除作品记录及输出图片');
    } catch (e) { toast(e.message, true); }
  }

  async function loadHistory() {
    try {
      const data = await api('/api/history');
      state.history = data.items || [];
      if (state.currentRecord) {
        const still = state.history.find((r) => r.id === state.currentRecord.id);
        state.currentRecord = still || null;
      }
      if (!state.currentRecord && state.history.length) state.currentRecord = state.history[0];
      if (state.currentRecord) showRecord(state.currentRecord);
      else { renderHistory(); clearViewer(); }
    } catch (e) { /* gallery is optional */ }
  }

  async function loadConfig(notice = false) {
    try {
      const data = await api('/api/config');
      state.config = data;
      if (!state.cp || !cpById(state.cp)) state.cp = data.checkpoints.find((c) => c.is_default)?.id || data.checkpoints[0]?.id || null;
      const cfgArch = cpById(state.cp)?.architecture || 'anima';
      if (state.char) { const cl = data.loras.find((l) => l.id === state.char); if (!cl || (cl.arch || 'anima') !== cfgArch) state.char = null; }
      for (const id of [...state.styles]) { const sl = data.loras.find((l) => l.id === id); if (!sl || (sl.arch || 'anima') !== cfgArch) state.styles.delete(id); }
      for (const l of data.loras) if (state.weights[l.id] === undefined) state.weights[l.id] = l.weight;
      state.services = data.services || state.services;
      renderCheckpoints(); renderLoras(); renderSelectedStrip(); updateHealth({comfy: data.comfyOnline, anima: data.animaOnline, services: data.services});
      if (!state.initialized) { applyCheckpointDefaults(); state.initialized = true; }
      updateSummary();
      if (notice) {
        // refresh may add/remove LoRAs; keep selections already validated above
        renderCheckpoints(); renderLoras(); renderSelectedStrip(); updateSummary();
      }
    } catch (e) { toast('加载配置失败：' + e.message, true); }
  }

  async function init() {
    renderExamples(); bindEvents(); setBusy(false);
    ensureServices(); // 打开页面即检查并让后台启动 AnimaTool 等绘画工具
    await Promise.all([loadConfig(), loadLLMConfig(), loadSavedStyles(), loadPromptLibrary().catch(() => null)]);
    updateLibrarySelectedBar();
    await loadHistory();
    if (state.history.length) { $('#jobMessage').textContent = '已载入历史作品。挑好模型和画面描述，就可以开始新的创作。'; }
    $('#useAI').addEventListener('change', () => { if (!state.jobId && !state.previewBusy) $('#btnPreviewPrompt').disabled = !$('#useAI').checked; });
    $('#historyGrid').addEventListener('click', (e) => {
      const del = e.target.closest('[data-hist-del]');
      if (del) { e.preventDefault(); e.stopPropagation(); deleteHistoryRecord(del.dataset.histDel); return; }
      const b = e.target.closest('[data-rid]'); if (!b) return;
      const r = state.history.find((x) => x.id === b.dataset.rid); if (r) showRecord(r);
    });
    $('#historyGrid').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('[data-hist-del]')) return;
      const b = e.target.closest('[data-rid]'); if (!b) return;
      e.preventDefault(); const r = state.history.find((x) => x.id === b.dataset.rid); if (r) showRecord(r);
    });
    const pollHealth = async () => {
      let delay = 10000;
      try {
        if (state.jobId) {
          delay = 3000;
        } else {
          const h = await api('/api/health');
          const wasOnline = !!state.config?.comfyOnline;
          if (state.config) { state.config.comfyOnline = h.comfy; state.config.animaOnline = h.anima; }
          state.services = h.services || state.services;
          updateHealth(h);
          const svc = h.services || {};
          const starting = svc.state === 'starting' || (!!svc.pid && !h.comfy);
          if (starting) delay = 2500;
          if (!wasOnline && h.comfy) await loadConfig(true);
        }
      } catch { delay = 5000; }
      state.healthTimer = setTimeout(pollHealth, delay);
    };
    state.pollHealth = pollHealth;
    state.healthTimer = setTimeout(pollHealth, 2500);
  }
  document.addEventListener('DOMContentLoaded', init);
})();
