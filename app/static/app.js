/* ==========================================================================
   AgentDesk AI — Enterprise Multi-Agent Support Console
   Zero-dependency frontend integrated strictly with existing FastAPI APIs.
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     1. Configuration & Storage Keys
     ------------------------------------------------------------------------ */
  const STORAGE_KEYS = {
    threads: 'agentdesk.threads.v1',
    activeThread: 'agentdesk.activeThread.v1',
    theme: 'agentdesk.theme.v1',
    prefs: 'agentdesk.prefs.v1',
    timestamps: 'agentdesk.msgTimestamps.v1',
  };

  const VIEW_META = {
    dashboard: { title: 'Dashboard', subtitle: 'Enterprise multi-agent orchestration overview' },
    chat: { title: 'Customer Chat', subtitle: 'Interactive LangGraph support console with live trace' },
    monitoring: { title: 'Agent Monitoring', subtitle: 'Real-time topology and execution telemetry' },
    orders: { title: 'Orders', subtitle: 'Live transactional records from PostgreSQL' },
    approvals: { title: 'Refund Approvals', subtitle: 'Human-in-the-Loop refund review queue & audit log' },
    settings: { title: 'Settings', subtitle: 'Backend diagnostics, preferences & session tools' },
  };

  const AGENT_DEFS = [
    {
      key: 'supervisor',
      name: 'Supervisor Agent',
      short: 'Supervisor',
      role: 'Intent routing & memory',
      desc: 'Classifies customer intent, extracts order IDs, loads known facts, and queries thread-isolated semantic memory.',
      eventKinds: ['supervisor'],
      tone: 'supervisor',
      badge: 'badge-indigo',
      icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="5.5" r="2.2"/><circle cx="5" cy="14.5" r="2"/><circle cx="15" cy="14.5" r="2"/><path d="M8.8 7.3L6 12.6M11.2 7.3l2.8 5.3" stroke-linecap="round"/></svg>`,
    },
    {
      key: 'order_agent',
      name: 'Order Agent',
      short: 'Order Agent',
      role: 'PostgreSQL lookup',
      desc: 'Queries live order status, amount, delivery progress, and refund eligibility directly from PostgreSQL.',
      eventKinds: ['order_agent'],
      tone: 'order',
      badge: 'badge-sky',
      icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3.5 6.5L10 3l6.5 3.5v7L10 17l-6.5-3.5v-7Z" stroke-linejoin="round"/><path d="M3.5 6.5L10 10l6.5-3.5M10 10v7" stroke-linejoin="round"/></svg>`,
    },
    {
      key: 'policy_agent',
      name: 'Policy Agent',
      short: 'Policy Agent',
      role: 'Pinecone RAG retrieval',
      desc: 'Retrieves grounded company return, refund, shipping, and cancellation passages from Pinecone serverless vectors.',
      eventKinds: ['policy_agent'],
      tone: 'policy',
      badge: 'badge-emerald',
      icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 3.5h7l3 3v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1Z" stroke-linejoin="round"/><path d="M12 3.5v3h3M7 10h6M7 13h4" stroke-linecap="round"/></svg>`,
    },
    {
      key: 'approval_agent',
      name: 'Approval Agent',
      short: 'Approval Agent',
      role: 'Human-in-the-Loop gate',
      desc: 'Pauses LangGraph execution via durable interrupt until a human reviewer approves or rejects the refund request.',
      eventKinds: ['approval_decision'],
      tone: 'approval',
      badge: 'badge-amber',
      icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 2.5l6.5 2.7v4.5c0 4-2.8 6.8-6.5 7.8-3.7-1-6.5-3.8-6.5-7.8V5.2L10 2.5Z" stroke-linejoin="round"/><path d="M7.2 10.2l1.9 1.9 3.7-4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    },
  ];

  /* ------------------------------------------------------------------------
     2. Application State
     ------------------------------------------------------------------------ */
  const state = {
    view: 'dashboard',
    health: null,
    healthLatencyMs: null,
    orders: [],
    ordersLoaded: false,
    knowledge: { documents: [], source: 'pinecone' },
    knowledgeLoaded: false,

    // Active thread state
    activeThreadId: null,
    messages: [],        // [{role, content, ts, isError}]
    events: [],          // from GET /api/events/{thread_id}
    memory: { facts: {}, namespace: 'customer-memory', index: '' },
    refundRequests: [],  // from GET /api/refund-requests/{thread_id}
    pendingApproval: null, // {thread_id, order_id, amount, reason, request_id}

    // Tracked threads registry (persisted locally — holds real backend thread IDs)
    threads: [],         // [{id, preview, status, updatedAt, messageCount, pendingApproval}]
    allRefunds: [],      // aggregated from GET /api/refund-requests/{id} across tracked threads
    pendingApprovalsByThread: {}, // { [threadId]: approvalObj }

    // UI Filters & states
    monitorThreadId: null,
    monitorEvents: [],
    orderFilter: 'all',
    orderSearch: '',
    orderSort: 'id-asc',
    threadSearch: '',
    eventKindFilter: 'all',
    eventSearch: '',
    isSending: false,
    isDeciding: false,
    prefs: { autoRefresh: true, autoSendOrder: true },
    theme: 'light',
  };

  /* ------------------------------------------------------------------------
     3. Storage Helpers
     ------------------------------------------------------------------------ */
  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota errors gracefully
    }
  }

  function loadLocalState() {
    state.threads = readJSON(STORAGE_KEYS.threads, []);
    state.activeThreadId = localStorage.getItem(STORAGE_KEYS.activeThread) || null;
    state.theme = localStorage.getItem(STORAGE_KEYS.theme) || 'light';
    const savedPrefs = readJSON(STORAGE_KEYS.prefs, null);
    if (savedPrefs && typeof savedPrefs === 'object') {
      state.prefs = { ...state.prefs, ...savedPrefs };
    }
    // Restore pendingApproval map from tracked thread metadata
    state.threads.forEach((t) => {
      if (t.pendingApproval) {
        state.pendingApprovalsByThread[t.id] = { ...t.pendingApproval, thread_id: t.id };
      }
    });
    if (state.activeThreadId && state.pendingApprovalsByThread[state.activeThreadId]) {
      state.pendingApproval = state.pendingApprovalsByThread[state.activeThreadId];
    }
  }

  function persistThreads() {
    writeJSON(STORAGE_KEYS.threads, state.threads);
  }

  function persistActiveThread() {
    if (state.activeThreadId) localStorage.setItem(STORAGE_KEYS.activeThread, state.activeThreadId);
    else localStorage.removeItem(STORAGE_KEYS.activeThread);
  }

  function getMsgTimestamp(threadId, idx) {
    const map = readJSON(STORAGE_KEYS.timestamps, {});
    return map[`${threadId}:${idx}`] || null;
  }

  function setMsgTimestamp(threadId, idx, iso) {
    const map = readJSON(STORAGE_KEYS.timestamps, {});
    map[`${threadId}:${idx}`] = iso;
    writeJSON(STORAGE_KEYS.timestamps, map);
  }

  function upsertThreadMeta(threadId, patch = {}) {
    if (!threadId) return;
    const now = new Date().toISOString();
    const existing = state.threads.find((t) => t.id === threadId);
    if (existing) {
      Object.assign(existing, patch, { updatedAt: patch.updatedAt || now });
    } else {
      state.threads.unshift({
        id: threadId,
        preview: patch.preview || 'New conversation',
        status: patch.status || 'completed',
        updatedAt: patch.updatedAt || now,
        messageCount: patch.messageCount || 0,
        pendingApproval: patch.pendingApproval || null,
      });
    }
    state.threads.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    persistThreads();
  }

  /* ------------------------------------------------------------------------
     4. Formatting & Security Utilities
     ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtCurrency(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) return '$0.00';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
  }

  function shortId(id, len = 8) {
    if (!id) return '—';
    return String(id).length > len ? `${String(id).slice(0, len)}…` : String(id);
  }

  function fmtTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function statusBadgeClass(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('delivered') || s === 'approved' || s === 'completed') return 'badge-emerald';
    if (s.includes('refund approved')) return 'badge-violet';
    if (s.includes('transit') && !s.includes('lost')) return 'badge-sky';
    if (s.includes('processing')) return 'badge-indigo';
    if (s.includes('delayed') || s === 'pending' || s.includes('review')) return 'badge-amber';
    if (s.includes('lost') || s === 'rejected' || s === 'error') return 'badge-rose';
    return 'badge-slate';
  }

  function statusColorHex(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('delivered')) return '#059669';
    if (s.includes('refund approved')) return '#7c3aed';
    if (s.includes('transit') && !s.includes('lost')) return '#0284c7';
    if (s.includes('processing')) return '#4f46e5';
    if (s.includes('delayed')) return '#d97706';
    if (s.includes('lost')) return '#e11d48';
    return '#64748b';
  }

  function toast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'all 180ms ease';
      setTimeout(() => el.remove(), 200);
    }, 3400);
  }

  function showGlobalAlert(msg) {
    const el = document.getElementById('globalAlert');
    document.getElementById('globalAlertText').textContent = msg;
    el.classList.remove('hidden');
  }

  function hideGlobalAlert() {
    document.getElementById('globalAlert').classList.add('hidden');
  }

  async function copyText(text, label = 'Copied to clipboard') {
    try {
      await navigator.clipboard.writeText(text);
      toast(label, 'success');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast(label, 'success');
    }
  }

  function downloadJSON(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /* ------------------------------------------------------------------------
     5. API Client (Preserves Exact Existing Backend Endpoints)
     ------------------------------------------------------------------------ */
  const api = {
    async request(url, options = {}) {
      const t0 = performance.now();
      const res = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
        ...options,
      });
      const latency = Math.round(performance.now() - t0);
      let data = null;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const txt = await res.text();
        data = { detail: txt || res.statusText };
      }
      if (!res.ok) {
        const msg = typeof data?.detail === 'string'
          ? data.detail
          : (Array.isArray(data?.detail) ? data.detail.map((d) => d.msg).join(', ') : `Request failed (${res.status})`);
        const err = new Error(msg);
        err.status = res.status;
        err.data = data;
        throw err;
      }
      return { data, latency };
    },

    health: () => api.request('/api/health'),
    knowledge: () => api.request('/api/knowledge'),
    orders: () => api.request('/api/orders'),
    events: (threadId) => api.request(`/api/events/${encodeURIComponent(threadId)}`),
    history: (threadId) => api.request(`/api/history/${encodeURIComponent(threadId)}`),
    memory: (threadId) => api.request(`/api/memory/${encodeURIComponent(threadId)}`),
    refundRequests: (threadId) => api.request(`/api/refund-requests/${encodeURIComponent(threadId)}`),
    chat: (question, threadId) =>
      api.request('/api/chat', {
        method: 'POST',
        body: JSON.stringify({ question, thread_id: threadId || null }),
      }),
    approve: (threadId, approved) =>
      api.request('/api/approve', {
        method: 'POST',
        body: JSON.stringify({ thread_id: threadId, approved: Boolean(approved) }),
      }),
  };

  /* ------------------------------------------------------------------------
     6. Data Sync & Actions
     ------------------------------------------------------------------------ */
  async function loadCoreData({ showToast = false } = {}) {
    try {
      const [healthRes, ordersRes, kbRes] = await Promise.allSettled([
        api.health(),
        api.orders(),
        api.knowledge(),
      ]);

      if (healthRes.status === 'fulfilled') {
        state.health = healthRes.value.data;
        state.healthLatencyMs = healthRes.value.latency;
        hideGlobalAlert();
      } else {
        state.health = { ok: false, error: healthRes.reason.message };
        state.healthLatencyMs = null;
        showGlobalAlert(`Backend health check failed: ${healthRes.reason.message}`);
      }

      if (ordersRes.status === 'fulfilled') {
        state.orders = Array.isArray(ordersRes.value.data?.orders) ? ordersRes.value.data.orders : [];
        state.ordersLoaded = true;
      } else {
        showGlobalAlert(`Could not load /api/orders: ${ordersRes.reason.message}`);
      }

      if (kbRes.status === 'fulfilled') {
        state.knowledge = kbRes.value.data || { documents: [], source: 'pinecone' };
        state.knowledgeLoaded = true;
      }

      if (showToast) toast('Live data refreshed from backend', 'success');
    } catch (err) {
      showGlobalAlert(`API sync error: ${err.message}`);
    }

    renderAll();
  }

  async function syncThreadDetails(threadId, { updateActive = true, updateMonitor = false } = {}) {
    if (!threadId) return;
    const [evRes, memRes, refRes] = await Promise.allSettled([
      api.events(threadId),
      api.memory(threadId),
      api.refundRequests(threadId),
    ]);

    const events = evRes.status === 'fulfilled' && Array.isArray(evRes.value.data) ? evRes.value.data : [];
    const memory = memRes.status === 'fulfilled' && memRes.value.data ? memRes.value.data : { facts: {}, namespace: 'customer-memory', index: '' };
    const refunds = refRes.status === 'fulfilled' && Array.isArray(refRes.value.data) ? refRes.value.data : [];

    // Reconcile pending approval state from backend refund_requests
    const pendingRow = refunds.find((r) => r.decision === 'pending');
    if (pendingRow) {
      const existing = state.pendingApprovalsByThread[threadId];
      state.pendingApprovalsByThread[threadId] = {
        thread_id: threadId,
        request_id: pendingRow.id,
        order_id: pendingRow.order_id,
        amount: pendingRow.amount,
        reason: existing?.reason || 'A human reviewer must approve this refund request.',
        created_at: pendingRow.created_at,
      };
      upsertThreadMeta(threadId, {
        status: 'approval_required',
        pendingApproval: state.pendingApprovalsByThread[threadId],
      });
    } else if (state.pendingApprovalsByThread[threadId]) {
      // Backend says no pending row anymore — clear stale local pending approval
      delete state.pendingApprovalsByThread[threadId];
      upsertThreadMeta(threadId, { status: 'completed', pendingApproval: null });
    }

    if (updateActive && threadId === state.activeThreadId) {
      state.events = events;
      state.memory = memory;
      state.refundRequests = refunds;
      state.pendingApproval = state.pendingApprovalsByThread[threadId] || null;
    }

    if (updateMonitor || state.monitorThreadId === threadId) {
      state.monitorThreadId = threadId;
      state.monitorEvents = events;
    }

    return { events, memory, refunds };
  }

  async function syncAllThreadsRefunds() {
    const ids = state.threads.map((t) => t.id);
    if (!ids.length) {
      state.allRefunds = [];
      renderApprovalsView();
      updateSidebarBadges();
      return;
    }

    const results = await Promise.allSettled(
      ids.map(async (id) => {
        const res = await api.refundRequests(id);
        return { threadId: id, rows: Array.isArray(res.data) ? res.data : [] };
      })
    );

    const combined = [];
    results.forEach((r) => {
      if (r.status === 'fulfilled') {
        const { threadId, rows } = r.value;
        rows.forEach((row) => {
          combined.push({ ...row, thread_id: threadId });
        });
        const pendingRow = rows.find((x) => x.decision === 'pending');
        if (pendingRow) {
          const prev = state.pendingApprovalsByThread[threadId];
          state.pendingApprovalsByThread[threadId] = {
            thread_id: threadId,
            request_id: pendingRow.id,
            order_id: pendingRow.order_id,
            amount: pendingRow.amount,
            reason: prev?.reason || 'A human reviewer must approve this refund request.',
            created_at: pendingRow.created_at,
          };
          upsertThreadMeta(threadId, { status: 'approval_required', pendingApproval: state.pendingApprovalsByThread[threadId] });
        } else if (state.pendingApprovalsByThread[threadId]) {
          delete state.pendingApprovalsByThread[threadId];
          upsertThreadMeta(threadId, { status: 'completed', pendingApproval: null });
        }
      }
    });

    combined.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    state.allRefunds = combined;
    if (state.activeThreadId) {
      state.pendingApproval = state.pendingApprovalsByThread[state.activeThreadId] || null;
    }
    updateSidebarBadges();
    renderDashboard();
    renderApprovalsView();
  }

  async function openThread(threadId, { navigateToChat = false } = {}) {
    if (!threadId) return;
    const cleanId = threadId.trim();
    if (!cleanId) return;

    try {
      const [histRes, evRes, memRes, refRes] = await Promise.allSettled([
        api.history(cleanId),
        api.events(cleanId),
        api.memory(cleanId),
        api.refundRequests(cleanId),
      ]);

      const histRows = histRes.status === 'fulfilled' && Array.isArray(histRes.value.data) ? histRes.value.data : [];
      const events = evRes.status === 'fulfilled' && Array.isArray(evRes.value.data) ? evRes.value.data : [];
      const memory = memRes.status === 'fulfilled' && memRes.value.data ? memRes.value.data : { facts: {}, namespace: 'customer-memory', index: '' };
      const refunds = refRes.status === 'fulfilled' && Array.isArray(refRes.value.data) ? refRes.value.data : [];

      if (histRows.length === 0 && events.length === 0 && refunds.length === 0 && Object.keys(memory.facts || {}).length === 0) {
        toast('No records found for that thread ID', 'warning');
      }

      state.activeThreadId = cleanId;
      state.monitorThreadId = cleanId;
      state.messages = histRows.map((m, idx) => ({
        role: m.role,
        content: m.content,
        ts: getMsgTimestamp(cleanId, idx),
      }));
      state.events = events;
      state.monitorEvents = events;
      state.memory = memory;
      state.refundRequests = refunds;

      const pendingRow = refunds.find((r) => r.decision === 'pending');
      if (pendingRow) {
        state.pendingApproval = {
          thread_id: cleanId,
          request_id: pendingRow.id,
          order_id: pendingRow.order_id,
          amount: pendingRow.amount,
          reason: state.pendingApprovalsByThread[cleanId]?.reason || 'A human reviewer must approve this refund request.',
          created_at: pendingRow.created_at,
        };
        state.pendingApprovalsByThread[cleanId] = state.pendingApproval;
      } else {
        state.pendingApproval = null;
        delete state.pendingApprovalsByThread[cleanId];
      }

      const lastUserOrAi = histRows.length ? histRows[histRows.length - 1].content : 'Loaded thread';
      upsertThreadMeta(cleanId, {
        preview: lastUserOrAi.slice(0, 72),
        messageCount: histRows.length,
        status: state.pendingApproval ? 'approval_required' : 'completed',
        pendingApproval: state.pendingApproval,
      });

      persistActiveThread();
      renderAll();
      if (navigateToChat) switchView('chat');
      await syncAllThreadsRefunds();
    } catch (err) {
      toast(`Failed to load thread: ${err.message}`, 'error');
    }
  }

  function startNewCase({ navigateToChat = true } = {}) {
    state.activeThreadId = null;
    state.messages = [];
    state.events = [];
    state.memory = { facts: {}, namespace: state.health?.semantic_memory_namespace || 'customer-memory', index: state.health?.index || '' };
    state.refundRequests = [];
    state.pendingApproval = null;
    persistActiveThread();
    hideChatError();
    renderAll();
    if (navigateToChat) {
      switchView('chat');
      setTimeout(() => document.getElementById('chatInput')?.focus(), 80);
    }
    toast('Started a new support case', 'info');
  }

  async function sendMessage(rawText) {
    const question = String(rawText || '').trim();
    if (!question || state.isSending) return;
    if (question.length > 2000) {
      showChatError('Message exceeds maximum length of 2,000 characters.');
      return;
    }
    if (state.pendingApproval) {
      showChatError('Resolve the pending human refund approval before sending another message.');
      return;
    }

    hideChatError();
    const input = document.getElementById('chatInput');
    if (input) {
      input.value = '';
      autoResizeTextarea(input);
      updateCharCounter();
    }

    // Optimistic user bubble
    const userTs = new Date().toISOString();
    const userIdx = state.messages.filter((m) => !m.isError).length;
    state.messages.push({ role: 'user', content: question, ts: userTs });
    state.isSending = true;
    renderChatMessages();
    setExecutionBusy(true, 'Routing request through LangGraph…', 'Guardrails → Supervisor → Order / Policy / Approval → Answer');

    try {
      const { data } = await api.chat(question, state.activeThreadId);
      const tid = data.thread_id;
      const isNewThread = !state.activeThreadId || state.activeThreadId !== tid;
      state.activeThreadId = tid;
      state.monitorThreadId = tid;
      persistActiveThread();
      setMsgTimestamp(tid, userIdx, userTs);

      const aiTs = new Date().toISOString();
      if (data.status === 'approval_required') {
        const approvalPayload = { ...data.approval, thread_id: tid };
        state.pendingApproval = approvalPayload;
        state.pendingApprovalsByThread[tid] = approvalPayload;
        const msgText = `Human review is required for refund request on order ${approvalPayload.order_id} (${fmtCurrency(approvalPayload.amount)}). Workflow execution is paused safely until you approve or reject below.`;
        setMsgTimestamp(tid, state.messages.filter((m) => !m.isError).length, aiTs);
        state.messages.push({ role: 'assistant', content: msgText, ts: aiTs });
        upsertThreadMeta(tid, {
          preview: `Approval needed: ${approvalPayload.order_id}`,
          status: 'approval_required',
          messageCount: state.messages.filter((m) => !m.isError).length,
          pendingApproval: approvalPayload,
        });
        toast(`Refund approval required for ${approvalPayload.order_id}`, 'warning');
      } else {
        state.pendingApproval = null;
        delete state.pendingApprovalsByThread[tid];
        const answer = data.answer || 'No response available.';
        setMsgTimestamp(tid, state.messages.filter((m) => !m.isError).length, aiTs);
        state.messages.push({ role: 'assistant', content: answer, ts: aiTs });
        upsertThreadMeta(tid, {
          preview: answer.slice(0, 72),
          status: 'completed',
          messageCount: state.messages.filter((m) => !m.isError).length,
          pendingApproval: null,
        });
      }

      if (state.prefs.autoRefresh || isNewThread) {
        await Promise.all([
          syncThreadDetails(tid, { updateActive: true, updateMonitor: true }),
          syncAllThreadsRefunds(),
        ]);
      }
    } catch (err) {
      const errMsg = err.message || 'Chat request failed.';
      showChatError(errMsg);
      state.messages.push({ role: 'assistant', content: `Error: ${errMsg}`, ts: new Date().toISOString(), isError: true });
      if (state.activeThreadId && state.prefs.autoRefresh) {
        await syncThreadDetails(state.activeThreadId, { updateActive: true, updateMonitor: true });
      }
      toast(errMsg, 'error');
    } finally {
      state.isSending = false;
      setExecutionBusy(false);
      renderAll();
    }
  }

  async function decideApproval(threadId, approved, triggerBtn = null) {
    if (!threadId || state.isDeciding) return;
    state.isDeciding = true;
    hideChatError();
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.dataset.origText = triggerBtn.innerHTML;
      triggerBtn.innerHTML = `<span class="spinner-sm"></span> Processing…`;
    }
    setExecutionBusy(true, approved ? 'Approving refund & resuming workflow…' : 'Rejecting refund & resuming workflow…', 'LangGraph Command(resume) → PostgreSQL transaction → Answer Agent');

    try {
      const { data } = await api.approve(threadId, approved);
      delete state.pendingApprovalsByThread[threadId];
      if (threadId === state.activeThreadId) {
        state.pendingApproval = null;
      }

      const answer = data.answer || (approved ? 'Refund approved.' : 'Refund rejected.');
      const aiTs = new Date().toISOString();

      if (threadId === state.activeThreadId) {
        setMsgTimestamp(threadId, state.messages.length, aiTs);
        state.messages.push({ role: 'assistant', content: answer, ts: aiTs });
      }

      upsertThreadMeta(threadId, {
        preview: answer.slice(0, 72),
        status: 'completed',
        pendingApproval: null,
      });

      toast(approved ? 'Refund approved and recorded in PostgreSQL' : 'Refund request rejected', approved ? 'success' : 'info');

      // Refresh orders (status/refunded may change!), thread trace & refund logs
      await Promise.all([
        api.orders().then((r) => {
          state.orders = Array.isArray(r.data?.orders) ? r.data.orders : state.orders;
          state.ordersLoaded = true;
        }).catch(() => {}),
        syncThreadDetails(threadId, { updateActive: threadId === state.activeThreadId, updateMonitor: true }),
        syncAllThreadsRefunds(),
      ]);
    } catch (err) {
      showChatError(err.message);
      toast(`Approval failed: ${err.message}`, 'error');
    } finally {
      state.isDeciding = false;
      if (triggerBtn && triggerBtn.dataset.origText) {
        triggerBtn.disabled = false;
        triggerBtn.innerHTML = triggerBtn.dataset.origText;
      }
      setExecutionBusy(false);
      renderAll();
    }
  }

  function showChatError(msg) {
    const el = document.getElementById('chatErrorBanner');
    document.getElementById('chatErrorText').textContent = msg;
    el.classList.remove('hidden');
  }

  function hideChatError() {
    document.getElementById('chatErrorBanner').classList.add('hidden');
  }

  function setExecutionBusy(busy, title = '', detail = '') {
    const strip = document.getElementById('chatExecutionStrip');
    const sendBtn = document.getElementById('chatSendBtn');
    if (busy) {
      document.getElementById('executionStripTitle').textContent = title;
      document.getElementById('executionStripDetail').textContent = detail;
      strip.classList.remove('hidden');
      if (sendBtn) sendBtn.disabled = true;
    } else {
      strip.classList.add('hidden');
      if (sendBtn) sendBtn.disabled = Boolean(state.pendingApproval);
    }
  }

  /* ------------------------------------------------------------------------
     7. Derive Real Agent Telemetry from Events
     ------------------------------------------------------------------------ */
  function deriveAgentStatus(agentDef, events, hasPendingInterrupt) {
    const matched = events.filter((e) => agentDef.eventKinds.includes(e.kind));
    const hasError = events.some((e) => e.kind === 'error');
    const latest = matched.length ? matched[matched.length - 1] : null;

    let status = 'idle';
    let label = 'Idle';
    let badge = 'badge-slate';

    if (agentDef.key === 'approval_agent' && hasPendingInterrupt) {
      status = 'pending';
      label = 'Awaiting HITL';
      badge = 'badge-amber';
    } else if (latest) {
      status = 'completed';
      label = 'Completed';
      badge = 'badge-emerald';
      if (agentDef.key === 'approval_agent' && latest.detail?.decision === 'rejected') {
        badge = 'badge-rose';
        label = 'Rejected';
      } else if (agentDef.key === 'order_agent' && latest.detail?.found === false) {
        badge = 'badge-amber';
        label = 'Not found';
      }
    } else if (hasError && matched.length === 0) {
      status = 'idle';
    }

    return { count: matched.length, latest, status, label, badge };
  }

  /* ------------------------------------------------------------------------
     8. Navigation & Theme
     ------------------------------------------------------------------------ */
  function switchView(viewName, { updateHash = true } = {}) {
    if (!VIEW_META[viewName]) viewName = 'dashboard';
    state.view = viewName;

    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.getElementById(`view-${viewName}`)?.classList.add('active');

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    document.getElementById('topbarTitle').textContent = VIEW_META[viewName].title;
    document.getElementById('topbarSubtitle').textContent = VIEW_META[viewName].subtitle;

    // Close mobile sidebar
    closeMobileSidebar();

    if (updateHash && window.location.hash !== `#${viewName}`) {
      history.replaceState(null, '', `#${viewName}`);
    }

    // Ensure view-specific content is fresh
    if (viewName === 'monitoring') renderMonitoringView();
    if (viewName === 'orders') renderOrdersView();
    if (viewName === 'approvals') renderApprovalsView();
    if (viewName === 'settings') renderSettingsView();
    if (viewName === 'chat') scrollChatToBottom();
  }

  function applyTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem(STORAGE_KEYS.theme, state.theme);

    const sun = document.getElementById('themeIconSun');
    const moon = document.getElementById('themeIconMoon');
    const label = document.getElementById('themeToggleLabel');
    const isDark = state.theme === 'dark';

    sun?.classList.toggle('hidden', isDark);
    moon?.classList.toggle('hidden', !isDark);
    if (label) label.textContent = isDark ? 'Light mode' : 'Dark mode';

    document.getElementById('themeLightOpt')?.classList.toggle('active', !isDark);
    document.getElementById('themeDarkOpt')?.classList.toggle('active', isDark);
  }

  function openMobileSidebar() {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebarBackdrop').classList.add('visible');
  }

  function closeMobileSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebarBackdrop').classList.remove('visible');
  }

  /* ------------------------------------------------------------------------
     9. Renderers
     ------------------------------------------------------------------------ */
  function renderAll() {
    updateSidebarBadges();
    renderTopbarThreadPill();
    renderDashboard();
    renderChatView();
    renderMonitoringView();
    renderOrdersView();
    renderApprovalsView();
    renderSettingsView();
  }

  function updateSidebarBadges() {
    // Health card in sidebar
    const dot = document.getElementById('sidebarHealthDot');
    const lbl = document.getElementById('sidebarHealthLabel');
    const idx = document.getElementById('sidebarIndexName');

    if (!state.health) {
      dot.className = 'status-dot checking';
      lbl.textContent = 'Checking API…';
    } else if (state.health.ok) {
      dot.className = 'status-dot ok';
      lbl.textContent = 'System Healthy';
      idx.textContent = state.health.index || 'pinecone index';
    } else {
      dot.className = 'status-dot error';
      lbl.textContent = 'API Unavailable';
      idx.textContent = 'Check server logs';
    }

    // Nav badges
    document.getElementById('navChatBadge')?.classList.toggle('hidden', !state.activeThreadId);

    const eventsBadge = document.getElementById('navEventsBadge');
    if (state.events.length > 0) {
      eventsBadge.textContent = state.events.length;
      eventsBadge.classList.remove('hidden');
    } else {
      eventsBadge.classList.add('hidden');
    }

    const ordersBadge = document.getElementById('navOrdersBadge');
    if (state.orders.length > 0) {
      ordersBadge.textContent = state.orders.length;
      ordersBadge.classList.remove('hidden');
    } else {
      ordersBadge.classList.add('hidden');
    }

    const pendingCount = Object.keys(state.pendingApprovalsByThread).length;
    const appBadge = document.getElementById('navApprovalsBadge');
    const heroPending = document.getElementById('heroPendingBadge');
    if (pendingCount > 0) {
      appBadge.textContent = pendingCount;
      appBadge.classList.remove('hidden');
      heroPending.textContent = pendingCount;
      heroPending.classList.remove('hidden');
    } else {
      appBadge.classList.add('hidden');
      heroPending.classList.add('hidden');
    }
  }

  function renderTopbarThreadPill() {
    const pill = document.getElementById('activeThreadPill');
    const code = document.getElementById('activeThreadCode');
    if (state.activeThreadId) {
      code.textContent = shortId(state.activeThreadId, 8);
      pill.classList.remove('hidden');
    } else {
      pill.classList.add('hidden');
    }
  }

  /* ---- VIEW 1: DASHBOARD ---- */
  function renderDashboard() {
    const totalOrders = state.orders.length;
    const totalValue = state.orders.reduce((acc, o) => acc + Number(o.amount || 0), 0);
    const attentionOrders = state.orders.filter((o) =>
      ['delayed', 'lost in transit', 'processing'].includes(String(o.status || '').toLowerCase())
    ).length;
    const refundedOrders = state.orders.filter((o) => o.refunded).length;
    const pendingList = Object.values(state.pendingApprovalsByThread);
    const pendingTotal = pendingList.reduce((acc, p) => acc + Number(p.amount || 0), 0);

    document.getElementById('statTotalOrders').textContent = state.ordersLoaded ? totalOrders : '—';
    document.getElementById('statOrdersValue').textContent = state.ordersLoaded
      ? `${fmtCurrency(totalValue)} total order value`
      : 'Connecting to /api/orders…';

    document.getElementById('statAttentionOrders').textContent = state.ordersLoaded ? attentionOrders : '—';
    document.getElementById('statAttentionMeta').textContent = state.ordersLoaded
      ? `${refundedOrders} refunded · Delayed, lost or processing`
      : 'Delayed, lost, or processing';

    document.getElementById('statPendingApprovals').textContent = pendingList.length;
    document.getElementById('statPendingMeta').textContent = pendingList.length
      ? `${fmtCurrency(pendingTotal)} awaiting human decision`
      : 'No refunds awaiting review';

    const docs = state.knowledge?.documents || [];
    document.getElementById('statKnowledgeDocs').textContent = state.knowledgeLoaded ? docs.length : '—';
    document.getElementById('statKnowledgeSource').textContent = state.knowledgeLoaded
      ? `Indexed in ${state.knowledge.source || 'pinecone'}`
      : 'Loading from /api/knowledge…';

    // Agent fleet overview cards
    const activePending = Boolean(state.pendingApproval);
    const fleetEl = document.getElementById('dashboardAgentGrid');
    fleetEl.innerHTML = AGENT_DEFS.map((a) => {
      const info = deriveAgentStatus(a, state.events, activePending);
      const meta = info.latest ? fmtTime(info.latest.created_at) : 'Ready';
      return `
        <article class="agent-card" data-goto-monitor="${a.key}">
          <div class="agent-card-top">
            <div class="agent-avatar ${a.tone}">${a.icon}</div>
            <span class="badge ${info.badge}">${escapeHtml(info.label)}</span>
          </div>
          <div>
            <h4>${escapeHtml(a.name)}</h4>
            <p>${escapeHtml(a.role)}</p>
          </div>
          <div class="agent-card-footer">
            <span>${info.count} invocation${info.count === 1 ? '' : 's'}</span>
            <span class="mono">${escapeHtml(meta)}</span>
          </div>
        </article>`;
    }).join('');

    fleetEl.querySelectorAll('[data-goto-monitor]').forEach((card) => {
      card.addEventListener('click', () => switchView('monitoring'));
    });

    // Order breakdown chart
    const breakdownEl = document.getElementById('orderBreakdownContainer');
    if (!state.ordersLoaded) {
      breakdownEl.innerHTML = `<div class="skeleton-block"></div>`;
    } else if (!state.orders.length) {
      breakdownEl.innerHTML = `<div class="empty-state compact"><h4>No orders found</h4><p>Seed data in PostgreSQL via data/orders.json.</p></div>`;
    } else {
      const counts = {};
      state.orders.forEach((o) => {
        const key = o.status || 'Unknown';
        counts[key] = (counts[key] || 0) + 1;
      });
      const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      breakdownEl.innerHTML = `<div class="breakdown-list">${sorted
        .map(([status, count]) => {
          const pct = Math.round((count / totalOrders) * 100);
          return `
            <div>
              <div class="breakdown-item-head">
                <span class="breakdown-label">
                  <span style="width:8px;height:8px;border-radius:50%;background:${statusColorHex(status)};display:inline-block"></span>
                  ${escapeHtml(status)}
                </span>
                <span class="breakdown-count">${count} (${pct}%)</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%;background:${statusColorHex(status)}"></div>
              </div>
            </div>`;
        })
        .join('')}</div>`;
    }

    // Recent agent activity
    const actEl = document.getElementById('dashboardActivityFeed');
    const actSub = document.getElementById('dashActivitySub');
    if (!state.events.length) {
      actSub.textContent = state.activeThreadId ? `Thread ${shortId(state.activeThreadId, 8)} · No events yet` : 'Start a chat to stream real LangGraph events';
      actEl.innerHTML = `
        <div class="empty-state compact">
          <div class="empty-state-icon"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 10h3l2-5.5 3.5 11 2-5.5h4.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
          <h4>No execution events yet</h4>
          <p>Ask about an order or policy in Customer Chat to trace Supervisor, Order, Policy, and Approval agents.</p>
          <button class="btn btn-primary btn-xs" type="button" data-goto="chat">Launch Customer Chat</button>
        </div>`;
      actEl.querySelector('[data-goto]')?.addEventListener('click', () => switchView('chat'));
    } else {
      actSub.textContent = `Latest events from thread ${shortId(state.activeThreadId, 8)}`;
      const recent = [...state.events].slice(-5).reverse();
      actEl.innerHTML = `<div class="trace-timeline">${recent.map(renderTraceItemHTML).join('')}</div>`;
    }

    // Recent conversations
    const thrEl = document.getElementById('dashboardRecentThreads');
    if (!state.threads.length) {
      thrEl.innerHTML = `
        <div class="empty-state compact">
          <h4>No tracked conversations</h4>
          <p>Start a new support case and it will appear here with durable thread checkpoints.</p>
          <button class="btn btn-secondary btn-xs" type="button" id="dashStartChatBtn">Start first case</button>
        </div>`;
      document.getElementById('dashStartChatBtn')?.addEventListener('click', () => startNewCase({ navigateToChat: true }));
    } else {
      thrEl.innerHTML = `<div class="compact-list">${state.threads
        .slice(0, 5)
        .map((t) => {
          const isPending = Boolean(state.pendingApprovalsByThread[t.id]);
          return `
            <button type="button" class="compact-row" data-open-thread="${escapeHtml(t.id)}">
              <div class="compact-row-main">
                <span class="compact-row-title">${escapeHtml(t.preview || 'Support conversation')}</span>
                <span class="compact-row-sub">
                  <span class="mono">${escapeHtml(shortId(t.id, 10))}</span>
                  <span>&middot;</span>
                  <span>${escapeHtml(fmtDateTime(t.updatedAt))}</span>
                </span>
              </div>
              <span class="badge ${isPending ? 'badge-amber' : 'badge-emerald'}">${isPending ? 'Approval' : 'Active'}</span>
            </button>`;
        })
        .join('')}</div>`;
      thrEl.querySelectorAll('[data-open-thread]').forEach((btn) => {
        btn.addEventListener('click', () => openThread(btn.dataset.openThread, { navigateToChat: true }));
      });
    }

    // Indexed knowledge documents
    const kbEl = document.getElementById('dashboardKnowledgeList');
    document.getElementById('dashKbSourceBadge').textContent = state.knowledge?.source || 'pinecone';
    document.getElementById('dashKbSub').textContent = `${docs.length} policy document${docs.length === 1 ? '' : 's'} embedded for semantic RAG`;
    if (!state.knowledgeLoaded) {
      kbEl.innerHTML = `<div class="skeleton-block"></div>`;
    } else if (!docs.length) {
      kbEl.innerHTML = `<div class="empty-state compact"><h4>No documents returned</h4></div>`;
    } else {
      kbEl.innerHTML = `<div class="kb-grid">${docs
        .map(
          (d) => `
          <div class="kb-chip" title="${escapeHtml(d.title)}">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 3.5h7l3 3v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1Z" stroke-linejoin="round"/><path d="M7 10h6M7 13h4" stroke-linecap="round"/></svg>
            <div class="kb-chip-text">
              <strong>${escapeHtml(d.title)}</strong>
              <span>${escapeHtml(d.id)}</span>
            </div>
          </div>`
        )
        .join('')}</div>`;
    }
  }

  /* ---- VIEW 2: CUSTOMER CHAT ---- */
  function renderChatView() {
    renderThreadList();
    renderChatHeader();
    renderChatMessages();
    renderChatApprovalCard();
    renderChatInspector();
  }

  function renderThreadList() {
    const el = document.getElementById('threadList');
    const q = state.threadSearch.toLowerCase();
    const filtered = state.threads.filter(
      (t) => !q || t.id.toLowerCase().includes(q) || (t.preview || '').toLowerCase().includes(q)
    );

    if (!filtered.length) {
      el.innerHTML = `<div class="empty-state compact" style="margin-top:8px"><p style="margin:0">${q ? 'No matching threads.' : 'No saved threads yet. Send a message to create your first case.'}</p></div>`;
      return;
    }

    el.innerHTML = filtered
      .map((t) => {
        const active = t.id === state.activeThreadId;
        const pending = Boolean(state.pendingApprovalsByThread[t.id]);
        return `
          <button type="button" class="thread-item ${active ? 'active' : ''}" data-thread-id="${escapeHtml(t.id)}">
            <div class="thread-item-top">
              <span class="thread-item-id">${escapeHtml(shortId(t.id, 10))}</span>
              <span class="thread-item-time">${pending ? '<span class="badge badge-amber" style="padding:1px 6px;font-size:10px">HITL</span>' : escapeHtml(fmtTime(t.updatedAt))}</span>
            </div>
            <div class="thread-item-preview">${escapeHtml(t.preview || 'New case')}</div>
          </button>`;
      })
      .join('');

    el.querySelectorAll('[data-thread-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openThread(btn.dataset.threadId, { navigateToChat: false });
        document.querySelector('.chat-workspace')?.classList.remove('show-history-drawer');
      });
    });
  }

  function renderChatHeader() {
    const badge = document.getElementById('chatCaseStatusBadge');
    const idDisp = document.getElementById('chatThreadIdDisplay');
    const copyBtn = document.getElementById('copyThreadBtn');
    const memPill = document.getElementById('chatMemoryPill');

    if (state.pendingApproval) {
      badge.className = 'badge badge-amber';
      badge.textContent = 'Approval required';
    } else if (state.activeThreadId) {
      badge.className = 'badge badge-emerald';
      badge.textContent = 'Active';
    } else {
      badge.className = 'badge badge-slate';
      badge.textContent = 'New case';
    }

    if (state.activeThreadId) {
      idDisp.textContent = state.activeThreadId;
      copyBtn.classList.remove('hidden');
    } else {
      idDisp.textContent = 'Start a message to create a durable thread';
      copyBtn.classList.add('hidden');
    }

    const factCount = Object.keys(state.memory?.facts || {}).length;
    if (factCount > 0) {
      memPill.textContent = `${factCount} memory fact${factCount === 1 ? '' : 's'}`;
      memPill.classList.remove('hidden');
    } else {
      memPill.classList.add('hidden');
    }

    // Lock composer when pending approval requires human action
    const chatInput = document.getElementById('chatInput');
    const sendBtn = document.getElementById('chatSendBtn');
    if (state.pendingApproval) {
      chatInput.disabled = true;
      chatInput.placeholder = 'Resolve the pending refund approval above to continue this thread…';
      sendBtn.disabled = true;
    } else {
      chatInput.disabled = false;
      chatInput.placeholder = 'Ask about an order (e.g. Where is ORD-1002?), policy, or request a refund…';
      sendBtn.disabled = state.isSending;
    }
  }

  function renderChatMessages() {
    const el = document.getElementById('chatMessages');
    if (!state.messages.length) {
      el.innerHTML = `
        <div class="chat-welcome">
          <div class="chat-welcome-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M12 3l7 4v10l-7 4-7-4V7l7-4Z" stroke-linejoin="round"/>
              <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/>
            </svg>
          </div>
          <h3>How can our AI agents help today?</h3>
          <p>Every message passes through NeMo &amp; deterministic guardrails before routing across Supervisor, Order, Policy, and Approval agents.</p>
          <div class="starter-grid">
            <button type="button" class="starter-card" data-starter="Where is ORD-1002?">
              <strong>Track delayed order</strong>
              <span>“Where is ORD-1002?”</span>
            </button>
            <button type="button" class="starter-card" data-starter="Refund ORD-1010">
              <strong>Trigger HITL refund</strong>
              <span>“Refund ORD-1010”</span>
            </button>
            <button type="button" class="starter-card" data-starter="What is the return window policy?">
              <strong>Query Pinecone RAG</strong>
              <span>“What is the return window policy?”</span>
            </button>
            <button type="button" class="starter-card" data-starter="My name is Alex and I prefer email notifications.">
              <strong>Test semantic memory</strong>
              <span>Save isolated customer facts</span>
            </button>
          </div>
        </div>`;
      el.querySelectorAll('[data-starter]').forEach((btn) => {
        btn.addEventListener('click', () => sendMessage(btn.dataset.starter));
      });
      return;
    }

    el.innerHTML = state.messages
      .map((m) => {
        const isUser = m.role === 'user';
        const isErr = Boolean(m.isError);
        const cls = isUser ? 'user' : (isErr ? 'error' : 'assistant');
        const avatarCls = isUser ? 'user' : (isErr ? 'error' : 'ai');
        const avatarContent = isUser
          ? 'You'
          : isErr
          ? `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 6v5M10 14h.01" stroke-linecap="round"/></svg>`
          : `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10 3l6 3.5v7L10 17l-6-3.5v-7L10 3Z" stroke-linejoin="round"/><circle cx="10" cy="10" r="1.8" fill="currentColor" stroke="none"/></svg>`;
        const timeStr = m.ts ? fmtTime(m.ts) : '';
        return `
          <div class="msg-row ${cls}">
            <div class="msg-avatar ${avatarCls}" aria-hidden="true">${avatarContent}</div>
            <div class="msg-col">
              <div class="msg-bubble">${escapeHtml(m.content)}</div>
              <div class="msg-meta">
                <span>${isUser ? 'Customer' : isErr ? 'System Error' : 'AI Support'}</span>
                ${timeStr ? `<span>&middot;</span><span>${escapeHtml(timeStr)}</span>` : ''}
              </div>
            </div>
          </div>`;
      })
      .join('');

    scrollChatToBottom();
  }

  function scrollChatToBottom() {
    const el = document.getElementById('chatMessages');
    if (el) el.scrollTop = el.scrollHeight;
  }

  function renderChatApprovalCard() {
    const card = document.getElementById('chatApprovalCard');
    const a = state.pendingApproval;
    if (!a) {
      card.classList.add('hidden');
      return;
    }
    document.getElementById('hitlOrderId').textContent = a.order_id || '—';
    document.getElementById('hitlAmount').textContent = fmtCurrency(a.amount);
    document.getElementById('hitlRequestId').textContent = shortId(a.request_id, 14);
    document.getElementById('hitlReason').textContent = a.reason || 'A human reviewer must approve this refund request.';
    card.classList.remove('hidden');
  }

  function renderTraceItemHTML(ev) {
    const detail = ev.detail || {};
    const pills = Object.entries(detail)
      .slice(0, 6)
      .map(([k, v]) => `<span class="trace-kv">${escapeHtml(k)}: ${escapeHtml(typeof v === 'object' ? JSON.stringify(v) : String(v))}</span>`)
      .join('');
    return `
      <div class="trace-item ${escapeHtml(ev.kind)}">
        <div class="trace-item-head">
          <span class="trace-kind">${escapeHtml(ev.kind)}</span>
          <span class="trace-time">${escapeHtml(fmtTime(ev.created_at))}</span>
        </div>
        <div class="trace-pills">${pills || '<span class="trace-kv">ok</span>'}</div>
        <details class="trace-json-details">
          <summary>Raw JSON</summary>
          <pre>${escapeHtml(JSON.stringify(detail, null, 2))}</pre>
        </details>
      </div>`;
  }

  function renderChatInspector() {
    document.getElementById('inspectorTraceCount').textContent = state.events.length;
    const factsObj = state.memory?.facts || {};
    const factEntries = Object.entries(factsObj);
    document.getElementById('inspectorMemoryCount').textContent = factEntries.length;
    document.getElementById('inspectorRefundCount').textContent = state.refundRequests.length;

    // Trace panel
    const traceEl = document.getElementById('inspectorTracePanel');
    if (!state.events.length) {
      traceEl.innerHTML = `<div class="empty-state compact"><h4>No trace events</h4><p>Send a message to inspect Supervisor, Order, Policy, and Approval events.</p></div>`;
    } else {
      traceEl.innerHTML = `<div class="trace-timeline">${state.events.map(renderTraceItemHTML).join('')}</div>`;
    }

    // Memory panel
    const memEl = document.getElementById('inspectorMemoryPanel');
    const ns = state.memory?.namespace || 'customer-memory';
    const idx = state.memory?.index || state.health?.index || 'pinecone';
    const memMeta = `<div class="memory-meta-box"><strong>Thread-Isolated Memory</strong><br><span class="mono">${escapeHtml(ns)}</span> &middot; <span class="mono">${escapeHtml(idx)}</span></div>`;
    if (!factEntries.length) {
      memEl.innerHTML = memMeta + `<div class="empty-state compact"><h4>No facts extracted</h4><p>Try saying: “My name is Alex” or “I prefer email notifications.”</p></div>`;
    } else {
      memEl.innerHTML =
        memMeta +
        factEntries
          .map(
            ([k, v]) => `
            <div class="fact-card">
              <div class="fact-key">${escapeHtml(k)}</div>
              <div class="fact-val">${escapeHtml(v)}</div>
            </div>`
          )
          .join('');
    }

    // Refunds panel
    const refEl = document.getElementById('inspectorRefundsPanel');
    if (!state.refundRequests.length) {
      refEl.innerHTML = `<div class="empty-state compact"><h4>No refund requests</h4><p>Refund records for this thread appear here when the Approval Agent triggers.</p></div>`;
    } else {
      refEl.innerHTML = state.refundRequests
        .map(
          (r) => `
          <div class="fact-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px">
              <strong class="mono">${escapeHtml(r.order_id)}</strong>
              <span class="badge ${statusBadgeClass(r.decision)}">${escapeHtml(r.decision)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted)">
              <span class="mono">${fmtCurrency(r.amount)}</span>
              <span>${escapeHtml(fmtTime(r.created_at))}</span>
            </div>
          </div>`
        )
        .join('');
    }
  }

  /* ---- VIEW 3: AGENT MONITORING ---- */
  function renderMonitoringView() {
    const sel = document.getElementById('monitorThreadSelect');
    const current = state.monitorThreadId || state.activeThreadId || '';
    const opts = [`<option value="">Select a conversation thread</option>`];
    state.threads.forEach((t) => {
      opts.push(`<option value="${escapeHtml(t.id)}" ${t.id === current ? 'selected' : ''}>${escapeHtml(shortId(t.id, 10))} — ${escapeHtml((t.preview || '').slice(0, 30))}</option>`);
    });
    if (current && !state.threads.some((t) => t.id === current)) {
      opts.push(`<option value="${escapeHtml(current)}" selected>${escapeHtml(shortId(current, 12))} (manual)</option>`);
    }
    sel.innerHTML = opts.join('');

    const events = state.monitorThreadId ? state.monitorEvents : state.events;
    const hasPending = Boolean(state.pendingApprovalsByThread[current]);
    const hasError = events.some((e) => e.kind === 'error');
    const hasGuardrail = events.some((e) => e.kind === 'guardrail_blocked');

    document.getElementById('monitorExportBtn').disabled = !current;

    const topoBadge = document.getElementById('topologyStatusBadge');
    if (hasPending) {
      topoBadge.className = 'badge badge-amber';
      topoBadge.textContent = 'Paused (HITL Interrupt)';
    } else if (hasError) {
      topoBadge.className = 'badge badge-rose';
      topoBadge.textContent = 'Error detected';
    } else if (hasGuardrail) {
      topoBadge.className = 'badge badge-rose';
      topoBadge.textContent = 'Guardrail blocked';
    } else if (events.length) {
      topoBadge.className = 'badge badge-emerald';
      topoBadge.textContent = `${events.length} event${events.length === 1 ? '' : 's'} traced`;
    } else {
      topoBadge.className = 'badge badge-slate';
      topoBadge.textContent = 'Idle';
    }

    // Interactive LangGraph Topology Pipeline
    const nodeData = [
      {
        title: 'Guardrails',
        sub: 'NeMo & Regex',
        tone: 'guardrail',
        stateCls: hasGuardrail ? 'error' : (events.length ? 'completed' : ''),
        label: hasGuardrail ? 'Blocked' : (events.length ? 'Passed' : 'Ready'),
        icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 2.5l6.5 2.7v4.5c0 4-2.8 6.8-6.5 7.8-3.7-1-6.5-3.8-6.5-7.8V5.2L10 2.5Z" stroke-linejoin="round"/></svg>`,
      },
      ...AGENT_DEFS.map((def) => {
        const info = deriveAgentStatus(def, events, hasPending);
        return {
          title: def.short,
          sub: def.role,
          tone: def.tone,
          stateCls: info.status === 'pending' ? 'pending' : (info.status === 'completed' ? 'completed' : ''),
          label: info.label,
          icon: def.icon,
        };
      }),
      {
        title: 'Answer Agent',
        sub: 'Bedrock Nova Lite',
        tone: 'answer',
        stateCls: events.some((e) => e.kind === 'answer_agent') ? 'completed' : '',
        label: events.some((e) => e.kind === 'answer_agent') ? 'Completed' : 'Idle',
        icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 5.5A2 2 0 0 1 6 3.5h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8.5L5 16.5v-3H6a2 2 0 0 1-2-2v-6Z" stroke-linejoin="round"/></svg>`,
      },
    ];

    const topoEl = document.getElementById('langgraphTopology');
    topoEl.innerHTML = `<div class="topology-flow">${nodeData
      .map((n, i) => {
        const arrowCls = n.stateCls === 'pending' ? 'warn' : (n.stateCls === 'completed' ? 'lit' : '');
        const arrow = i > 0
          ? `<div class="topo-arrow ${arrowCls}"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 10h11M11 6l4 4-4 4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`
          : '';
        return `
          ${arrow}
          <div class="topo-node ${n.stateCls}">
            <div class="topo-node-icon agent-avatar ${n.tone}">${n.icon}</div>
            <h4>${escapeHtml(n.title)}</h4>
            <p>${escapeHtml(n.sub)}</p>
            <span class="badge ${n.stateCls === 'pending' ? 'badge-amber' : n.stateCls === 'completed' ? 'badge-emerald' : n.stateCls === 'error' ? 'badge-rose' : 'badge-slate'}" style="font-size:10.5px">${escapeHtml(n.label)}</span>
          </div>`;
      })
      .join('')}</div>`;

    // Detailed 4-Agent Cards
    const cardsEl = document.getElementById('monitoringAgentCards');
    cardsEl.innerHTML = AGENT_DEFS.map((def) => {
      const info = deriveAgentStatus(def, events, hasPending);
      const d = info.latest?.detail || {};
      let metrics = [];
      if (def.key === 'supervisor') {
        metrics = [
          { label: 'Last Intent', value: d.intent || '—' },
          { label: 'Order ID', value: d.order_id || '—' },
          { label: 'Memories', value: d.memories_found ?? '—' },
        ];
      } else if (def.key === 'order_agent') {
        metrics = [
          { label: 'Calls', value: info.count },
          { label: 'Order ID', value: d.order_id || '—' },
          { label: 'Found', value: d.found === true ? 'Yes' : d.found === false ? 'No' : '—' },
        ];
      } else if (def.key === 'policy_agent') {
        metrics = [
          { label: 'Calls', value: info.count },
          { label: 'Source', value: d.source || 'pinecone' },
          { label: 'Matches', value: d.matches ?? '—' },
        ];
      } else {
        metrics = [
          { label: 'Decisions', value: info.count },
          { label: 'Last Order', value: d.order_id || state.pendingApprovalsByThread[current]?.order_id || '—' },
          { label: 'Outcome', value: hasPending ? 'pending' : (d.decision || '—') },
        ];
      }

      return `
        <article class="agent-detail-card">
          <div class="agent-detail-head">
            <div class="agent-detail-title">
              <div class="agent-avatar ${def.tone}">${def.icon}</div>
              <div>
                <h4>${escapeHtml(def.name)}</h4>
                <span>${escapeHtml(def.role)}</span>
              </div>
            </div>
            <span class="badge ${info.badge}">${escapeHtml(info.label)}</span>
          </div>
          <p class="text-muted text-sm" style="margin:0 0 12px">${escapeHtml(def.desc)}</p>
          <div class="agent-metrics-row">
            ${metrics.map((m) => `<div class="agent-mini-stat"><label>${escapeHtml(m.label)}</label><strong>${escapeHtml(m.value)}</strong></div>`).join('')}
          </div>
          <div class="agent-last-payload">${info.latest ? escapeHtml(JSON.stringify(info.latest.detail, null, 2)) : 'No execution payload recorded for this thread yet.'}</div>
        </article>`;
    }).join('');

    // Filterable Event Log Table
    const kindFilter = state.eventKindFilter;
    const search = state.eventSearch.toLowerCase();
    const filteredEvents = events.filter((ev) => {
      if (kindFilter !== 'all' && ev.kind !== kindFilter) return false;
      if (search && !`${ev.kind} ${JSON.stringify(ev.detail || {})}`.toLowerCase().includes(search)) return false;
      return true;
    });

    document.getElementById('monitorEventSummary').textContent = current
      ? `Showing ${filteredEvents.length} of ${events.length} event(s) for thread ${shortId(current, 12)}`
      : 'Select or inspect a thread ID to load /api/events/{thread_id}';

    const tbody = document.getElementById('monitorEventTableBody');
    if (!filteredEvents.length) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:28px;color:var(--text-muted)">No matching execution events.</td></tr>`;
    } else {
      tbody.innerHTML = [...filteredEvents]
        .reverse()
        .map((ev, i) => {
          const raw = JSON.stringify(ev.detail || {});
          return `
            <tr>
              <td><span class="badge ${ev.kind === 'error' || ev.kind === 'guardrail_blocked' ? 'badge-rose' : ev.kind === 'approval_decision' ? 'badge-amber' : ev.kind === 'policy_agent' ? 'badge-emerald' : ev.kind === 'order_agent' ? 'badge-sky' : 'badge-indigo'} mono">${escapeHtml(ev.kind)}</span></td>
              <td class="text-xs mono text-muted" style="white-space:nowrap">${escapeHtml(fmtDateTime(ev.created_at))}</td>
              <td class="mono text-xs" style="max-width:460px;overflow-wrap:anywhere">${escapeHtml(raw)}</td>
              <td class="text-right"><button type="button" class="btn btn-ghost btn-xs" data-copy-ev="${i}">Copy</button></td>
            </tr>`;
        })
        .join('');

      const reversed = [...filteredEvents].reverse();
      tbody.querySelectorAll('[data-copy-ev]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const row = reversed[Number(btn.dataset.copyEv)];
          copyText(JSON.stringify(row, null, 2), 'Event JSON copied');
        });
      });
    }
  }

  /* ---- VIEW 4: ORDERS ---- */
  function renderOrdersView() {
    const orders = state.orders;
    const totalVal = orders.reduce((s, o) => s + Number(o.amount || 0), 0);
    const refunded = orders.filter((o) => o.refunded).length;
    const issues = orders.filter((o) => ['delayed', 'lost in transit'].includes(String(o.status || '').toLowerCase())).length;

    document.getElementById('ordStatCount').textContent = state.ordersLoaded ? orders.length : '—';
    document.getElementById('ordStatValue').textContent = state.ordersLoaded ? fmtCurrency(totalVal) : '—';
    document.getElementById('ordStatRefunded').textContent = state.ordersLoaded ? refunded : '—';
    document.getElementById('ordStatIssues').textContent = state.ordersLoaded ? issues : '—';

    // Dynamic status filter pills
    const statuses = Array.from(new Set(orders.map((o) => o.status).filter(Boolean)));
    const pillsEl = document.getElementById('orderStatusFilters');
    const pillOptions = [{ key: 'all', label: `All (${orders.length})` }, ...statuses.map((s) => ({ key: s, label: s }))];
    if (orders.some((o) => o.refunded)) pillOptions.push({ key: '__refunded', label: 'Refunded' });

    pillsEl.innerHTML = pillOptions
      .map((p) => `<button type="button" class="pill-filter ${state.orderFilter === p.key ? 'active' : ''}" data-ord-filter="${escapeHtml(p.key)}">${escapeHtml(p.label)}</button>`)
      .join('');
    pillsEl.querySelectorAll('[data-ord-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.orderFilter = btn.dataset.ordFilter;
        renderOrdersView();
      });
    });

    // Filter & sort
    const q = state.orderSearch.toLowerCase();
    const list = orders.filter((o) => {
      if (state.orderFilter === '__refunded' && !o.refunded) return false;
      if (state.orderFilter !== 'all' && state.orderFilter !== '__refunded' && o.status !== state.orderFilter) return false;
      if (q && !`${o.id} ${o.status}`.toLowerCase().includes(q)) return false;
      return true;
    });

    list.sort((a, b) => {
      if (state.orderSort === 'amount-desc') return Number(b.amount) - Number(a.amount);
      if (state.orderSort === 'amount-asc') return Number(a.amount) - Number(b.amount);
      if (state.orderSort === 'status-asc') return String(a.status).localeCompare(String(b.status));
      return String(a.id).localeCompare(String(b.id));
    });

    const tbody = document.getElementById('ordersTableBody');
    if (!state.ordersLoaded) {
      tbody.innerHTML = `<tr><td colspan="5" style="padding:24px;text-align:center;color:var(--text-muted)">Loading live orders from /api/orders…</td></tr>`;
      return;
    }
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="padding:28px;text-align:center;color:var(--text-muted)">No orders match your current filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = list
      .map(
        (o) => `
        <tr>
          <td><strong class="mono">${escapeHtml(o.id)}</strong></td>
          <td><span class="badge ${statusBadgeClass(o.status)}">${escapeHtml(o.status)}</span></td>
          <td class="text-right amount-cell">${fmtCurrency(o.amount)}</td>
          <td><span class="badge ${o.refunded ? 'badge-violet' : 'badge-slate'}">${o.refunded ? 'Refunded' : 'Not refunded'}</span></td>
          <td class="text-right">
            <div class="row-actions">
              <button type="button" class="btn btn-secondary btn-xs" data-ask-order="Where is ${escapeHtml(o.id)}?">Ask AI</button>
              <button type="button" class="btn btn-ghost btn-xs" data-ask-order="Refund ${escapeHtml(o.id)}" ${o.refunded ? 'disabled' : ''}>Refund</button>
            </div>
          </td>
        </tr>`
      )
      .join('');

    tbody.querySelectorAll('[data-ask-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prompt = btn.dataset.askOrder;
        switchView('chat');
        if (state.prefs.autoSendOrder && !state.pendingApproval) {
          sendMessage(prompt);
        } else {
          const inp = document.getElementById('chatInput');
          inp.value = prompt;
          autoResizeTextarea(inp);
          updateCharCounter();
          inp.focus();
        }
      });
    });
  }

  /* ---- VIEW 5: REFUND APPROVALS ---- */
  function renderApprovalsView() {
    const pendingList = Object.values(state.pendingApprovalsByThread);
    const pendingAmt = pendingList.reduce((s, p) => s + Number(p.amount || 0), 0);

    const approvedRows = state.allRefunds.filter((r) => r.decision === 'approved');
    const approvedAmt = approvedRows.reduce((s, r) => s + Number(r.amount || 0), 0);
    const otherRows = state.allRefunds.filter((r) => !['pending', 'approved'].includes(r.decision));

    document.getElementById('appStatPending').textContent = pendingList.length;
    document.getElementById('appStatPendingAmount').textContent = `${fmtCurrency(pendingAmt)} queued`;
    document.getElementById('appStatApproved').textContent = approvedRows.length;
    document.getElementById('appStatApprovedAmount').textContent = `${fmtCurrency(approvedAmt)} approved`;
    document.getElementById('appStatRejected').textContent = otherRows.length;
    document.getElementById('appStatThreads').textContent = state.threads.length;

    const queueEl = document.getElementById('pendingApprovalsList');
    if (!pendingList.length) {
      queueEl.innerHTML = `
        <div class="empty-state" style="grid-column:1 / -1">
          <div class="empty-state-icon"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 2.5l6.5 2.7v4.5c0 4-2.8 6.8-6.5 7.8-3.7-1-6.5-3.8-6.5-7.8V5.2L10 2.5Z" stroke-linejoin="round"/><path d="M7.2 10.2l1.9 1.9 3.7-4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
          <h4>Approval queue is clear</h4>
          <p>No LangGraph refund workflows are currently paused. Trigger a refund request like “Refund ORD-1010” in Customer Chat to test the Human-in-the-Loop interrupt flow.</p>
          <button class="btn btn-primary btn-sm" type="button" id="queueLaunchChatBtn">Go to Customer Chat</button>
        </div>`;
      document.getElementById('queueLaunchChatBtn')?.addEventListener('click', () => switchView('chat'));
    } else {
      queueEl.innerHTML = pendingList
        .map((p) => {
          const orderObj = state.orders.find((o) => o.id === p.order_id);
          return `
            <article class="approval-queue-card">
              <div class="approval-card-head">
                <div>
                  <div class="approval-order-id">${escapeHtml(p.order_id)}</div>
                  ${orderObj ? `<span class="badge ${statusBadgeClass(orderObj.status)}" style="margin-top:4px">${escapeHtml(orderObj.status)}</span>` : ''}
                </div>
                <div class="text-right">
                  <div class="approval-price">${fmtCurrency(p.amount)}</div>
                  <span class="badge badge-amber" style="margin-top:4px">Pending review</span>
                </div>
              </div>
              <div class="approval-meta-grid">
                <div>
                  <span class="meta-label">Request ID</span>
                  <span class="mono text-xs">${escapeHtml(shortId(p.request_id, 14))}</span>
                </div>
                <div>
                  <span class="meta-label">Thread ID</span>
                  <button type="button" class="link-btn" data-jump-thread="${escapeHtml(p.thread_id)}">${escapeHtml(shortId(p.thread_id, 10))}</button>
                </div>
              </div>
              <p class="approval-reason-text">${escapeHtml(p.reason || 'A human reviewer must approve this refund request.')}</p>
              <div class="approval-actions">
                <button type="button" class="btn btn-success btn-sm" data-queue-approve="${escapeHtml(p.thread_id)}">Approve Refund</button>
                <button type="button" class="btn btn-danger-outline btn-sm" data-queue-reject="${escapeHtml(p.thread_id)}">Reject</button>
              </div>
            </article>`;
        })
        .join('');

      queueEl.querySelectorAll('[data-jump-thread]').forEach((btn) => {
        btn.addEventListener('click', () => openThread(btn.dataset.jumpThread, { navigateToChat: true }));
      });
      queueEl.querySelectorAll('[data-queue-approve]').forEach((btn) => {
        btn.addEventListener('click', () => decideApproval(btn.dataset.queueApprove, true, btn));
      });
      queueEl.querySelectorAll('[data-queue-reject]').forEach((btn) => {
        btn.addEventListener('click', () => decideApproval(btn.dataset.queueReject, false, btn));
      });
    }

    // Refund audit history table
    const tbody = document.getElementById('refundAuditTableBody');
    if (!state.allRefunds.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--text-muted)">No refund requests recorded across tracked threads. Lookup a thread UUID above to inspect historical requests.</td></tr>`;
    } else {
      tbody.innerHTML = state.allRefunds
        .map(
          (r) => `
          <tr>
            <td class="mono text-xs">${escapeHtml(shortId(r.id, 10))}</td>
            <td><strong class="mono">${escapeHtml(r.order_id)}</strong></td>
            <td><button type="button" class="link-btn" data-audit-thread="${escapeHtml(r.thread_id)}">${escapeHtml(shortId(r.thread_id, 10))}</button></td>
            <td class="text-right amount-cell">${fmtCurrency(r.amount)}</td>
            <td><span class="badge ${statusBadgeClass(r.decision)}">${escapeHtml(r.decision)}</span></td>
            <td class="text-xs text-muted mono">${escapeHtml(fmtDateTime(r.created_at))}</td>
            <td class="text-xs text-muted mono">${escapeHtml(fmtDateTime(r.decided_at))}</td>
          </tr>`
        )
        .join('');
      tbody.querySelectorAll('[data-audit-thread]').forEach((btn) => {
        btn.addEventListener('click', () => openThread(btn.dataset.auditThread, { navigateToChat: true }));
      });
    }
  }

  /* ---- VIEW 6: SETTINGS ---- */
  function renderSettingsView() {
    const hStatus = document.getElementById('setHealthStatus');
    if (!state.health) {
      hStatus.innerHTML = `<span class="badge badge-slate">Checking…</span>`;
    } else if (state.health.ok) {
      hStatus.innerHTML = `<span class="badge badge-emerald">Healthy</span>`;
    } else {
      hStatus.innerHTML = `<span class="badge badge-rose">Unreachable</span>`;
    }

    document.getElementById('setHealthLatency').textContent = state.healthLatencyMs != null ? `${state.healthLatencyMs} ms` : '—';
    document.getElementById('setPineconeIndex').textContent = state.health?.index || '—';
    document.getElementById('setMemoryNamespace').textContent = state.health?.semantic_memory_namespace || '—';
    document.getElementById('setKnowledgeSource').textContent = state.knowledge?.source || '—';
    document.getElementById('setKnowledgeCount').textContent = state.knowledgeLoaded ? `${(state.knowledge?.documents || []).length} documents` : '—';
    document.getElementById('setTrackedCount').textContent = state.threads.length;

    document.getElementById('prefAutoRefresh').checked = Boolean(state.prefs.autoRefresh);
    document.getElementById('prefAutoSendOrder').checked = Boolean(state.prefs.autoSendOrder);
    document.getElementById('exportActiveThreadBtn').disabled = !state.activeThreadId;
  }

  /* ------------------------------------------------------------------------
     10. Input Utilities & Event Binding
     ------------------------------------------------------------------------ */
  function autoResizeTextarea(ta) {
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`;
  }

  function updateCharCounter() {
    const ta = document.getElementById('chatInput');
    const counter = document.getElementById('charCounter');
    if (ta && counter) counter.textContent = `${ta.value.length} / 2000`;
  }

  function bindEvents() {
    // Sidebar navigation
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Global data-goto buttons
    document.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.goto));
    });

    // Mobile sidebar controls
    document.getElementById('sidebarOpenBtn').addEventListener('click', openMobileSidebar);
    document.getElementById('sidebarCloseBtn').addEventListener('click', closeMobileSidebar);
    document.getElementById('sidebarBackdrop').addEventListener('click', closeMobileSidebar);

    // Topbar actions
    document.getElementById('activeThreadPill').addEventListener('click', () => {
      if (state.activeThreadId) copyText(state.activeThreadId, 'Thread ID copied');
    });
    document.getElementById('globalRefreshBtn').addEventListener('click', async () => {
      await loadCoreData({ showToast: true });
      if (state.activeThreadId) await syncThreadDetails(state.activeThreadId, { updateActive: true, updateMonitor: true });
      await syncAllThreadsRefunds();
    });
    document.getElementById('globalNewCaseBtn').addEventListener('click', () => startNewCase({ navigateToChat: true }));
    document.getElementById('globalAlertDismiss').addEventListener('click', hideGlobalAlert);

    // Theme toggles
    document.getElementById('themeToggleBtn').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
    document.getElementById('themeLightOpt').addEventListener('click', () => applyTheme('light'));
    document.getElementById('themeDarkOpt').addEventListener('click', () => applyTheme('dark'));

    // Chat controls
    document.getElementById('chatNewThreadBtn').addEventListener('click', () => startNewCase({ navigateToChat: false }));
    document.getElementById('copyThreadBtn').addEventListener('click', () => {
      if (state.activeThreadId) copyText(state.activeThreadId, 'Thread ID copied');
    });
    document.getElementById('chatErrorClose').addEventListener('click', hideChatError);
    document.getElementById('threadSearchInput').addEventListener('input', (e) => {
      state.threadSearch = e.target.value;
      renderThreadList();
    });

    document.getElementById('loadThreadForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById('loadThreadInput');
      const id = inp.value.trim();
      if (!id) return;
      inp.value = '';
      openThread(id, { navigateToChat: false });
    });

    // Responsive pane toggles in Chat
    document.getElementById('toggleHistoryBtn').addEventListener('click', () => {
      const ws = document.querySelector('.chat-workspace');
      if (window.innerWidth <= 960) ws.classList.toggle('show-history-drawer');
      else ws.classList.toggle('hide-history');
    });
    document.getElementById('toggleInspectorBtn').addEventListener('click', () => {
      const ws = document.querySelector('.chat-workspace');
      if (window.innerWidth <= 1220) ws.classList.toggle('show-inspector-drawer');
      else ws.classList.toggle('hide-inspector');
    });

    // Quick prompt chips
    document.querySelectorAll('.prompt-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const inp = document.getElementById('chatInput');
        if (state.pendingApproval) return;
        inp.value = chip.dataset.prompt;
        autoResizeTextarea(inp);
        updateCharCounter();
        inp.focus();
      });
    });

    // Composer textarea & form
    const chatInput = document.getElementById('chatInput');
    chatInput.addEventListener('input', () => {
      autoResizeTextarea(chatInput);
      updateCharCounter();
    });
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        document.getElementById('chatForm').requestSubmit();
      }
    });
    document.getElementById('chatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      sendMessage(chatInput.value);
    });

    // Inline HITL approval buttons
    document.getElementById('hitlApproveBtn').addEventListener('click', (e) => {
      if (state.activeThreadId) decideApproval(state.activeThreadId, true, e.currentTarget);
    });
    document.getElementById('hitlRejectBtn').addEventListener('click', (e) => {
      if (state.activeThreadId) decideApproval(state.activeThreadId, false, e.currentTarget);
    });

    // Inspector tabs
    document.querySelectorAll('.inspector-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.inspector;
        document.querySelectorAll('.inspector-tab').forEach((t) => {
          const active = t.dataset.inspector === target;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        document.getElementById('inspectorTracePanel').classList.toggle('active', target === 'trace');
        document.getElementById('inspectorMemoryPanel').classList.toggle('active', target === 'memory');
        document.getElementById('inspectorRefundsPanel').classList.toggle('active', target === 'refunds');
      });
    });

    // Agent monitoring controls
    document.getElementById('monitorThreadSelect').addEventListener('change', async (e) => {
      const tid = e.target.value;
      if (!tid) return;
      await syncThreadDetails(tid, { updateActive: tid === state.activeThreadId, updateMonitor: true });
      renderMonitoringView();
    });
    document.getElementById('monitorLookupForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = document.getElementById('monitorThreadInput');
      const tid = inp.value.trim();
      if (!tid) return;
      inp.value = '';
      await syncThreadDetails(tid, { updateActive: tid === state.activeThreadId, updateMonitor: true });
      renderMonitoringView();
      toast(`Loaded trace for ${shortId(tid, 10)}`, 'info');
    });
    document.getElementById('monitorRefreshBtn').addEventListener('click', async () => {
      const tid = state.monitorThreadId || state.activeThreadId;
      if (!tid) {
        toast('Select a conversation thread first', 'warning');
        return;
      }
      await syncThreadDetails(tid, { updateActive: tid === state.activeThreadId, updateMonitor: true });
      renderMonitoringView();
      toast('Agent trace refreshed', 'success');
    });
    document.getElementById('monitorExportBtn').addEventListener('click', () => {
      const tid = state.monitorThreadId || state.activeThreadId;
      if (!tid) return;
      downloadJSON(`agent-trace-${shortId(tid, 8).replace('…', '')}.json`, {
        thread_id: tid,
        exported_at: new Date().toISOString(),
        events: state.monitorEvents,
      });
      toast('Trace JSON exported', 'success');
    });
    document.getElementById('eventKindFilter').addEventListener('change', (e) => {
      state.eventKindFilter = e.target.value;
      renderMonitoringView();
    });
    document.getElementById('eventSearchInput').addEventListener('input', (e) => {
      state.eventSearch = e.target.value;
      renderMonitoringView();
    });

    // Orders controls
    document.getElementById('orderSearchInput').addEventListener('input', (e) => {
      state.orderSearch = e.target.value;
      renderOrdersView();
    });
    document.getElementById('orderSortSelect').addEventListener('change', (e) => {
      state.orderSort = e.target.value;
      renderOrdersView();
    });

    // Approvals controls
    document.getElementById('approvalsRefreshBtn').addEventListener('click', async () => {
      await syncAllThreadsRefunds();
      toast('Refund approval queues synced', 'success');
    });
    document.getElementById('approvalLookupForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = document.getElementById('approvalThreadInput');
      const tid = inp.value.trim();
      if (!tid) return;
      inp.value = '';
      upsertThreadMeta(tid, { preview: 'Inspected refund thread' });
      await syncAllThreadsRefunds();
      toast(`Synced refund records for ${shortId(tid, 10)}`, 'info');
    });

    // Settings controls
    document.getElementById('runHealthCheckBtn').addEventListener('click', () => loadCoreData({ showToast: true }));
    document.getElementById('prefAutoRefresh').addEventListener('change', (e) => {
      state.prefs.autoRefresh = e.target.checked;
      writeJSON(STORAGE_KEYS.prefs, state.prefs);
    });
    document.getElementById('prefAutoSendOrder').addEventListener('change', (e) => {
      state.prefs.autoSendOrder = e.target.checked;
      writeJSON(STORAGE_KEYS.prefs, state.prefs);
    });
    document.getElementById('exportActiveThreadBtn').addEventListener('click', () => {
      if (!state.activeThreadId) return;
      downloadJSON(`case-${shortId(state.activeThreadId, 8).replace('…', '')}.json`, {
        thread_id: state.activeThreadId,
        exported_at: new Date().toISOString(),
        messages: state.messages,
        events: state.events,
        memory: state.memory,
        refund_requests: state.refundRequests,
      });
      toast('Active case exported as JSON', 'success');
    });
    document.getElementById('clearLocalCacheBtn').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEYS.threads);
      localStorage.removeItem(STORAGE_KEYS.activeThread);
      localStorage.removeItem(STORAGE_KEYS.timestamps);
      state.threads = [];
      state.activeThreadId = null;
      state.messages = [];
      state.events = [];
      state.monitorEvents = [];
      state.monitorThreadId = null;
      state.refundRequests = [];
      state.allRefunds = [];
      state.pendingApproval = null;
      state.pendingApprovalsByThread = {};
      state.memory = { facts: {}, namespace: state.health?.semantic_memory_namespace || 'customer-memory', index: state.health?.index || '' };
      renderAll();
      toast('Local browser session list cleared (database untouched)', 'info');
    });

    // Hash routing support
    window.addEventListener('hashchange', () => {
      const h = window.location.hash.replace('#', '');
      if (VIEW_META[h] && h !== state.view) switchView(h, { updateHash: false });
    });
  }

  /* ------------------------------------------------------------------------
     11. Initialization
     ------------------------------------------------------------------------ */
  async function init() {
    loadLocalState();
    applyTheme(state.theme);
    bindEvents();

    const initialHash = window.location.hash.replace('#', '');
    switchView(VIEW_META[initialHash] ? initialHash : 'dashboard', { updateHash: false });

    await loadCoreData();

    if (state.activeThreadId) {
      await openThread(state.activeThreadId, { navigateToChat: false });
    } else if (state.threads.length) {
      await syncAllThreadsRefunds();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
