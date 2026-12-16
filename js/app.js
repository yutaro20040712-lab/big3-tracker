import {
  FORMULA_LABELS,
  LIFT_LABELS,
  buildTotalTimeline,
  calculateEstimated1RM,
  calculateIPFGL,
  getDefaultFormulaForLift,
} from './calculations.js';
import {
  adminListAllLogs,
  adminListAllProfiles,
  adminSignIn,
  adminSignOut,
  deleteLog,
  getActiveUserId,
  getAdminSession,
  getProfile,
  getSupabaseConfig,
  insertLog,
  isSupabaseMode,
  listLogsForUser,
  saveSupabaseConfig,
  setActiveUserId,
  upsertProfile,
} from './storage.js';

const state = {
  profile: null,
  logs: [],
  chartLift: 'squat',
  progressChart: null,
  adminChart: null,
  adminAllProfiles: [],
  adminAllLogs: [],
  adminSelectedUserId: null,
  adminSelectedLift: 'squat',
};

const els = {
  modeBadge: document.getElementById('mode-badge'),
  userPill: document.getElementById('user-pill'),
  userPillText: document.getElementById('user-pill-text'),
  toast: document.getElementById('toast'),
  onboardingPanel: document.getElementById('onboarding-panel'),
  onboardingForm: document.getElementById('onboarding-form'),
  onboardUserId: document.getElementById('onboard-user-id'),
  onboardSex: document.getElementById('onboard-sex'),
  onboardBw: document.getElementById('onboard-bw'),

  navBtns: document.querySelectorAll('.nav-btn'),
  tabPanels: document.querySelectorAll('.tab-panel'),

  // Log tab
  logForm: document.getElementById('log-form'),
  logDate: document.getElementById('log-date'),
  logBw: document.getElementById('log-bw'),
  logLift: document.getElementById('log-lift'),
  liftBtns: document.querySelectorAll('#log-form .lift-btn'),
  formulaBadge: document.getElementById('formula-badge'),
  set1Weight: document.getElementById('set1-weight'),
  set1Reps: document.getElementById('set1-reps'),
  set1Rpe: document.getElementById('set1-rpe'),
  addSetBtn: document.getElementById('add-set-btn'),
  extraSetsContainer: document.getElementById('extra-sets-container'),
  logActual1rm: document.getElementById('log-actual-1rm'),
  logNotes: document.getElementById('log-notes'),
  previewEst1rm: document.getElementById('preview-est-1rm'),
  previewIpfGl: document.getElementById('preview-ipf-gl'),

  // Chart tab
  chartLiftBtns: document.querySelectorAll('#chart-lift-selector .lift-btn'),
  statLatestEst: document.getElementById('stat-latest-est'),
  statBestActual: document.getElementById('stat-best-actual'),
  statBestIpf: document.getElementById('stat-best-ipf'),
  statDiff: document.getElementById('stat-diff'),
  progressCanvas: document.getElementById('progress-chart'),
  historyCount: document.getElementById('history-count'),
  historyThead: document.getElementById('history-thead'),
  historyTbody: document.getElementById('history-tbody'),

  // Admin tab
  adminLoginCard: document.getElementById('admin-login-card'),
  adminDemoHint: document.getElementById('admin-demo-hint'),
  adminLoginForm: document.getElementById('admin-login-form'),
  adminEmail: document.getElementById('admin-email'),
  adminPassword: document.getElementById('admin-password'),
  adminDashboard: document.getElementById('admin-dashboard'),
  adminEmailDisplay: document.getElementById('admin-email-display'),
  adminRefreshBtn: document.getElementById('admin-refresh-btn'),
  adminExportCsvBtn: document.getElementById('admin-export-csv-btn'),
  adminLogoutBtn: document.getElementById('admin-logout-btn'),
  adminUsersTbody: document.getElementById('admin-users-tbody'),
  adminUserDetail: document.getElementById('admin-user-detail'),
  adminDetailTitle: document.getElementById('admin-detail-title'),
  adminLiftBtns: document.querySelectorAll('#admin-lift-selector .lift-btn'),
  adminCanvas: document.getElementById('admin-chart'),
  adminDetailTbody: document.getElementById('admin-detail-tbody'),

  // Settings tab
  profileForm: document.getElementById('profile-form'),
  settingUserId: document.getElementById('setting-user-id'),
  settingSex: document.getElementById('setting-sex'),
  settingBw: document.getElementById('setting-bw'),
  seedDemoBtn: document.getElementById('seed-demo-btn'),
  supabaseLockedNote: document.getElementById('supabase-locked-note'),
  supabaseManualDesc: document.getElementById('supabase-manual-desc'),
  supabaseForm: document.getElementById('supabase-form'),
  sbUrl: document.getElementById('sb-url'),
  sbKey: document.getElementById('sb-key'),
  sbClearBtn: document.getElementById('sb-clear-btn'),
};

let toastTimer = null;
function showToast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle('error', isError);
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 3200);
}

function todayStr() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function updateModeBadge() {
  const sb = isSupabaseMode();
  els.modeBadge.textContent = sb ? 'Supabase接続中' : 'ローカルデモ';
  els.modeBadge.className = `badge ${sb ? 'badge-supabase' : 'badge-demo'}`;
  els.adminDemoHint.classList.toggle('hidden', sb);
}

function switchTab(tabName) {
  els.navBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tabName));
  els.tabPanels.forEach((panel) => panel.classList.toggle('active', panel.id === `tab-${tabName}`));
  if (tabName === 'chart') {
    renderChartAndHistory();
  } else if (tabName === 'admin') {
    refreshAdminView();
  }
}

async function loadActiveUser() {
  const userId = getActiveUserId();
  if (!userId) {
    state.profile = null;
    state.logs = [];
    els.userPill.classList.add('hidden');
    els.onboardingPanel.classList.remove('hidden');
    return;
  }

  try {
    const profile = await getProfile(userId);
    if (!profile) {
      els.onboardUserId.value = userId;
      els.onboardingPanel.classList.remove('hidden');
      return;
    }
    state.profile = profile;
    els.onboardingPanel.classList.add('hidden');
    els.userPill.classList.remove('hidden');
    els.userPillText.textContent = `ID: ${profile.user_id} (${profile.sex === 'female' ? '女' : '男'} / ${profile.default_bodyweight}kg)`;

    // Sync form defaults
    els.logBw.value = profile.default_bodyweight;
    els.settingUserId.value = profile.user_id;
    els.settingSex.value = profile.sex;
    els.settingBw.value = profile.default_bodyweight;

    state.logs = await listLogsForUser(profile.user_id);
    updatePreview();
    renderChartAndHistory();
  } catch (err) {
    showToast(`ユーザー読込エラー: ${err.message}`, true);
  }
}

function updatePreview() {
  const lift = els.logLift.value;
  const formula = getDefaultFormulaForLift(lift);
  els.formulaBadge.textContent = FORMULA_LABELS[formula];

  const weight = Number(els.set1Weight.value);
  const reps = Number(els.set1Reps.value);
  const rpe = els.set1Rpe.value ? Number(els.set1Rpe.value) : null;
  const bw = Number(els.logBw.value) || state.profile?.default_bodyweight || 0;
  const sex = state.profile?.sex || 'male';

  if (weight > 0 && reps >= 1) {
    const est1rm = calculateEstimated1RM(weight, reps, formula, rpe);
    const ipf = bw > 0 ? calculateIPFGL(est1rm, bw, sex, lift) : 0;
    els.previewEst1rm.textContent = `${est1rm.toFixed(1)} kg`;
    els.previewIpfGl.textContent = ipf > 0 ? `${ipf.toFixed(2)} pt` : '-- pt';
  } else {
    els.previewEst1rm.textContent = '-- kg';
    els.previewIpfGl.textContent = '-- pt';
  }
}

function addExtraSetRow(weight = '', reps = '') {
  const index = els.extraSetsContainer.children.length + 2;
  const row = document.createElement('div');
  row.className = 'extra-set-row';
  row.innerHTML = `
    <span class="muted small">第${index}セット</span>
    <input type="number" class="extra-w" step="0.5" min="1" max="600" placeholder="重量 (kg)" value="${weight}" required />
    <input type="number" class="extra-r" step="1" min="1" max="50" placeholder="回数" value="${reps}" required />
    <button type="button" class="btn btn-danger btn-sm remove-set-btn">削除</button>
  `;
  row.querySelector('.remove-set-btn').addEventListener('click', () => {
    row.remove();
    Array.from(els.extraSetsContainer.children).forEach((child, idx) => {
      child.querySelector('span').textContent = `第${idx + 2}セット`;
    });
  });
  els.extraSetsContainer.appendChild(row);
}

function buildDualAxisChart(canvas, existingChart, logs) {
  if (existingChart) {
    existingChart.destroy();
  }
  const labels = logs.map((l) => l.workout_date);
  const estData = logs.map((l) => Number(l.estimated_1rm));
  const actualData = logs.map((l) => (l.actual_1rm != null ? Number(l.actual_1rm) : null));
  const ipfData = logs.map((l) => Number(l.ipf_points));

  return new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: '推定1RM (kg)',
          data: estData,
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.15)',
          yAxisID: 'y',
          tension: 0.25,
          pointRadius: 4,
        },
        {
          label: '実測1RM (kg)',
          data: actualData,
          borderColor: '#f59e0b',
          backgroundColor: '#f59e0b',
          borderDash: [5, 4],
          spanGaps: true,
          yAxisID: 'y',
          pointRadius: 6,
          pointStyle: 'rectRot',
        },
        {
          label: 'IPF GL ポイント',
          data: ipfData,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.15)',
          yAxisID: 'y1',
          tension: 0.25,
          pointRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { color: '#cbd5e1' } },
      },
      scales: {
        x: {
          ticks: { color: '#94a3b8' },
          grid: { color: 'rgba(148, 163, 184, 0.12)' },
        },
        y: {
          type: 'linear',
          position: 'left',
          title: { display: true, text: '重量 (kg)', color: '#93c5fd' },
          ticks: { color: '#93c5fd' },
          grid: { color: 'rgba(148, 163, 184, 0.12)' },
        },
        y1: {
          type: 'linear',
          position: 'right',
          title: { display: true, text: 'IPF GL (pt)', color: '#34d399' },
          ticks: { color: '#34d399' },
          grid: { drawOnChartArea: false },
        },
      },
    },
  });
}

function renderChartAndHistory() {
  const isTotal = state.chartLift === 'total';
  const series = isTotal
    ? buildTotalTimeline(
        state.logs,
        state.profile?.sex || 'male',
        state.profile?.default_bodyweight || 70
      )
    : state.logs.filter((l) => l.lift === state.chartLift);

  els.historyCount.textContent = `${series.length}件`;

  // KPIs
  const latest = series[series.length - 1];
  els.statLatestEst.textContent = latest ? `${Number(latest.estimated_1rm).toFixed(1)} kg` : '--';

  const actuals = series.filter((l) => l.actual_1rm != null);
  const bestActual = actuals.length ? Math.max(...actuals.map((l) => Number(l.actual_1rm))) : null;
  els.statBestActual.textContent = bestActual != null ? `${bestActual.toFixed(1)} kg` : '--';

  const bestIpf = series.length ? Math.max(...series.map((l) => Number(l.ipf_points))) : null;
  els.statBestIpf.textContent = bestIpf != null ? `${bestIpf.toFixed(2)} pt` : '--';

  const latestActualLog = actuals[actuals.length - 1];
  if (latestActualLog) {
    const diff = Number(latestActualLog.actual_1rm) - Number(latestActualLog.estimated_1rm);
    const sign = diff >= 0 ? '+' : '';
    els.statDiff.textContent = `${sign}${diff.toFixed(1)} kg`;
  } else {
    els.statDiff.textContent = '--';
  }

  state.progressChart = buildDualAxisChart(els.progressCanvas, state.progressChart, series);

  // History table (newest first)
  const reversed = [...series].reverse();
  els.historyTbody.innerHTML = '';

  if (isTotal) {
    els.historyThead.innerHTML = `
      <tr>
        <th>日付</th>
        <th>SQ (推定)</th>
        <th>BP (推定)</th>
        <th>DL (推定)</th>
        <th>推定トータル</th>
        <th>実測トータル</th>
        <th>SBD IPF GL</th>
        <th>体重</th>
      </tr>
    `;
    if (!reversed.length) {
      els.historyTbody.innerHTML = `<tr><td colspan="8" class="muted">SQ・BP・DLの3種目が揃うとSBDトータルが表示されます。</td></tr>`;
      return;
    }
    for (const row of reversed) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${row.workout_date}</td>
        <td>${Number(row.squat_est).toFixed(1)} kg</td>
        <td>${Number(row.bench_est).toFixed(1)} kg</td>
        <td>${Number(row.deadlift_est).toFixed(1)} kg</td>
        <td><strong>${Number(row.estimated_1rm).toFixed(1)} kg</strong></td>
        <td>${row.actual_1rm != null ? `${Number(row.actual_1rm).toFixed(1)} kg` : '-'}</td>
        <td>${Number(row.ipf_points).toFixed(2)} pt</td>
        <td>${Number(row.bodyweight).toFixed(1)} kg</td>
      `;
      els.historyTbody.appendChild(tr);
    }
    return;
  }

  els.historyThead.innerHTML = `
    <tr>
      <th>日付</th>
      <th>第1セット</th>
      <th>総セット数</th>
      <th>推定1RM</th>
      <th>実測1RM</th>
      <th>IPF GL</th>
      <th>体重</th>
      <th>メモ</th>
      <th>操作</th>
    </tr>
  `;
  if (!reversed.length) {
    els.historyTbody.innerHTML = `<tr><td colspan="9" class="muted">まだ記録がありません。</td></tr>`;
    return;
  }

  for (const row of reversed) {
    const tr = document.createElement('tr');
    const setsCount = Array.isArray(row.sets) ? row.sets.length : 1;
    const rpeText = row.first_set_rpe != null ? ` @RPE${row.first_set_rpe}` : '';
    tr.innerHTML = `
      <td>${row.workout_date}</td>
      <td>${row.first_set_weight}kg × ${row.first_set_reps}${rpeText}</td>
      <td>${setsCount}</td>
      <td><strong>${Number(row.estimated_1rm).toFixed(1)} kg</strong></td>
      <td>${row.actual_1rm != null ? `${Number(row.actual_1rm).toFixed(1)} kg` : '-'}</td>
      <td>${Number(row.ipf_points).toFixed(2)} pt</td>
      <td>${Number(row.bodyweight).toFixed(1)} kg</td>
      <td class="muted">${escapeHtml(row.notes || '')}</td>
      <td><button type="button" class="btn btn-danger btn-sm del-log-btn">削除</button></td>
    `;
    tr.querySelector('.del-log-btn').addEventListener('click', async () => {
      if (!confirm(`${row.workout_date} の記録を削除しますか？`)) return;
      try {
        await deleteLog(row.id);
        state.logs = state.logs.filter((l) => l.id !== row.id);
        renderChartAndHistory();
        showToast('記録を削除しました');
      } catch (err) {
        showToast(`削除エラー: ${err.message}`, true);
      }
    });
    els.historyTbody.appendChild(tr);
  }
}

// --- Admin Dashboard ---
async function refreshAdminView() {
  try {
    const session = await getAdminSession();
    if (!session) {
      els.adminLoginCard.classList.remove('hidden');
      els.adminDashboard.classList.add('hidden');
      return;
    }
    els.adminLoginCard.classList.add('hidden');
    els.adminDashboard.classList.remove('hidden');
    els.adminEmailDisplay.textContent = session.email;

    const [profiles, logs] = await Promise.all([adminListAllProfiles(), adminListAllLogs()]);
    state.adminAllProfiles = profiles;
    state.adminAllLogs = logs;
    renderAdminUsersTable();
    if (state.adminSelectedUserId) {
      renderAdminUserDetail(state.adminSelectedUserId);
    }
  } catch (err) {
    showToast(`管理者データ取得エラー: ${err.message}`, true);
  }
}

function renderAdminUsersTable() {
  els.adminUsersTbody.innerHTML = '';
  if (!state.adminAllProfiles.length) {
    els.adminUsersTbody.innerHTML = `<tr><td colspan="9" class="muted">登録ユーザーがいません。</td></tr>`;
    return;
  }

  for (const p of state.adminAllProfiles) {
    const uLogs = state.adminAllLogs.filter((l) => l.user_id === p.user_id);
    const latestOf = (lift) => {
      const list = uLogs.filter((l) => l.lift === lift);
      return list.length ? `${Number(list[list.length - 1].estimated_1rm).toFixed(1)} kg` : '-';
    };
    const bestIpf = uLogs.length
      ? `${Math.max(...uLogs.map((l) => Number(l.ipf_points))).toFixed(2)} pt`
      : '-';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escapeHtml(p.user_id)}</strong></td>
      <td>${p.sex === 'female' ? '女性' : '男性'}</td>
      <td>${Number(p.default_bodyweight).toFixed(1)} kg</td>
      <td>${uLogs.length}</td>
      <td>${latestOf('squat')}</td>
      <td>${latestOf('bench')}</td>
      <td>${latestOf('deadlift')}</td>
      <td>${bestIpf}</td>
      <td><button type="button" class="btn btn-secondary btn-sm view-user-btn">表示</button></td>
    `;
    tr.querySelector('.view-user-btn').addEventListener('click', () => {
      state.adminSelectedUserId = p.user_id;
      renderAdminUserDetail(p.user_id);
    });
    els.adminUsersTbody.appendChild(tr);
  }
}

function renderAdminUserDetail(userId) {
  els.adminUserDetail.classList.remove('hidden');
  els.adminDetailTitle.textContent = `ユーザー詳細: ${userId}`;

  const profile = state.adminAllProfiles.find((p) => p.user_id === userId);
  const uLogs = state.adminAllLogs.filter((l) => l.user_id === userId);
  const liftLogs =
    state.adminSelectedLift === 'total'
      ? buildTotalTimeline(uLogs, profile?.sex || 'male', profile?.default_bodyweight || 70)
      : uLogs.filter((l) => l.lift === state.adminSelectedLift);
  state.adminChart = buildDualAxisChart(els.adminCanvas, state.adminChart, liftLogs);

  els.adminDetailTbody.innerHTML = '';
  const reversed = [...uLogs].reverse();
  for (const row of reversed) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${row.workout_date}</td>
      <td>${LIFT_LABELS[row.lift] || row.lift}</td>
      <td>${row.first_set_weight}kg × ${row.first_set_reps}</td>
      <td>${Number(row.estimated_1rm).toFixed(1)} kg</td>
      <td>${row.actual_1rm != null ? `${Number(row.actual_1rm).toFixed(1)} kg` : '-'}</td>
      <td>${Number(row.ipf_points).toFixed(2)} pt</td>
      <td>${Number(row.bodyweight).toFixed(1)} kg</td>
      <td class="muted">${escapeHtml(row.notes || '')}</td>
    `;
    els.adminDetailTbody.appendChild(tr);
  }
}

function exportAllLogsCsv() {
  if (!state.adminAllLogs.length) {
    showToast('出力するデータがありません', true);
    return;
  }
  const headers = [
    'user_id',
    'workout_date',
    'lift',
    'formula_used',
    'bodyweight',
    'first_set_weight',
    'first_set_reps',
    'first_set_rpe',
    'estimated_1rm',
    'actual_1rm',
    'ipf_points',
    'notes',
  ];
  const lines = [headers.join(',')];
  for (const row of state.adminAllLogs) {
    const vals = headers.map((h) => {
      const v = row[h] ?? '';
      return `"${String(v).replace(/"/g, '""')}"`;
    });
    lines.push(vals.join(','));
  }
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `big3_logs_${todayStr()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- Event Bindings ---
function initEvents() {
  els.navBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  els.userPill.addEventListener('click', () => switchTab('settings'));

  // Onboarding
  els.onboardingForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userId = els.onboardUserId.value.trim();
    const sex = els.onboardSex.value;
    const bw = Number(els.onboardBw.value);
    try {
      const existing = await getProfile(userId);
      if (!existing) {
        await upsertProfile({ user_id: userId, sex, default_bodyweight: bw });
        showToast(`ID「${userId}」を作成しました`);
      } else {
        showToast(`ID「${userId}」のデータを読み込みました`);
      }
      setActiveUserId(userId);
      await loadActiveUser();
    } catch (err) {
      showToast(`登録エラー: ${err.message}`, true);
    }
  });

  // Lift selector on Log tab
  els.liftBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      els.liftBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      els.logLift.value = btn.dataset.lift;
      updatePreview();
    });
  });

  [els.set1Weight, els.set1Reps, els.set1Rpe, els.logBw].forEach((input) => {
    input.addEventListener('input', updatePreview);
  });

  els.addSetBtn.addEventListener('click', () => addExtraSetRow());

  els.logForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.profile) {
      showToast('先にユーザーIDを設定してください', true);
      els.onboardingPanel.classList.remove('hidden');
      return;
    }

    const lift = els.logLift.value;
    const formula = getDefaultFormulaForLift(lift);
    const weight = Number(els.set1Weight.value);
    const reps = Number(els.set1Reps.value);
    const rpe = els.set1Rpe.value ? Number(els.set1Rpe.value) : null;
    const bw = Number(els.logBw.value);
    const actual1rm = els.logActual1rm.value ? Number(els.logActual1rm.value) : null;

    const extraSets = Array.from(els.extraSetsContainer.children).map((row) => ({
      weight: Number(row.querySelector('.extra-w').value),
      reps: Number(row.querySelector('.extra-r').value),
    }));

    const sets = [{ weight, reps, rpe }, ...extraSets];
    const estimated1rm = calculateEstimated1RM(weight, reps, formula, rpe);
    const ipfPoints = calculateIPFGL(estimated1rm, bw, state.profile.sex, lift);

    try {
      const saved = await insertLog({
        user_id: state.profile.user_id,
        workout_date: els.logDate.value,
        lift,
        bodyweight: bw,
        sets,
        first_set_weight: weight,
        first_set_reps: reps,
        first_set_rpe: rpe,
        estimated_1rm: estimated1rm,
        actual_1rm: actual1rm,
        ipf_points: ipfPoints,
        formula_used: formula,
        notes: els.logNotes.value.trim() || null,
      });
      state.logs.push(saved);
      state.logs.sort((a, b) => a.workout_date.localeCompare(b.workout_date));

      els.extraSetsContainer.innerHTML = '';
      els.logActual1rm.value = '';
      els.logNotes.value = '';
      showToast(`${LIFT_LABELS[lift]} を記録しました（推定1RM: ${estimated1rm}kg / IPF: ${ipfPoints}pt）`);
    } catch (err) {
      showToast(`保存エラー: ${err.message}`, true);
    }
  });

  // Chart lift selector
  els.chartLiftBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      els.chartLiftBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.chartLift = btn.dataset.lift;
      renderChartAndHistory();
    });
  });

  // Admin
  els.adminLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await adminSignIn(els.adminEmail.value.trim(), els.adminPassword.value);
      els.adminPassword.value = '';
      showToast('管理者としてログインしました');
      await refreshAdminView();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.adminLogoutBtn.addEventListener('click', async () => {
    await adminSignOut();
    showToast('ログアウトしました');
    await refreshAdminView();
  });

  els.adminRefreshBtn.addEventListener('click', refreshAdminView);
  els.adminExportCsvBtn.addEventListener('click', exportAllLogsCsv);

  els.adminLiftBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      els.adminLiftBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.adminSelectedLift = btn.dataset.lift;
      if (state.adminSelectedUserId) {
        renderAdminUserDetail(state.adminSelectedUserId);
      }
    });
  });

  // Settings: Profile
  els.profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userId = els.settingUserId.value.trim();
    const sex = els.settingSex.value;
    const bw = Number(els.settingBw.value);
    try {
      await upsertProfile({ user_id: userId, sex, default_bodyweight: bw });
      setActiveUserId(userId);
      await loadActiveUser();
      showToast(`プロフィール (${userId}) を保存しました`);
    } catch (err) {
      showToast(`更新エラー: ${err.message}`, true);
    }
  });

  // Settings: Supabase
  const hasStaticConfig = Boolean(window.SUPABASE_CONFIG?.url && window.SUPABASE_CONFIG?.anonKey);
  if (hasStaticConfig) {
    els.supabaseLockedNote.classList.remove('hidden');
    els.supabaseManualDesc.classList.add('hidden');
    els.supabaseForm.classList.add('hidden');
  } else {
    const cfg = getSupabaseConfig();
    els.sbUrl.value = cfg.url;
    els.sbKey.value = cfg.anonKey;
  }

  els.supabaseForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    saveSupabaseConfig(els.sbUrl.value, els.sbKey.value);
    updateModeBadge();
    showToast('Supabase接続設定を保存しました');
    await loadActiveUser();
  });

  els.sbClearBtn.addEventListener('click', async () => {
    saveSupabaseConfig('', '');
    els.sbUrl.value = '';
    els.sbKey.value = '';
    updateModeBadge();
    showToast('ローカルデモモードに切り替えました');
    await loadActiveUser();
  });

  // Seed demo data
  els.seedDemoBtn.addEventListener('click', async () => {
    try {
      const uid = state.profile?.user_id || 'demo_lifter';
      const sex = state.profile?.sex || 'male';
      const bw = state.profile?.default_bodyweight || 74;
      await upsertProfile({ user_id: uid, sex, default_bodyweight: bw });
      setActiveUserId(uid);

      const samples = [
        { date: '2026-11-01', lift: 'squat', w: 120, r: 5, actual: null },
        { date: '2026-11-10', lift: 'squat', w: 125, r: 5, actual: 145 },
        { date: '2026-11-20', lift: 'squat', w: 130, r: 5, actual: null },
        { date: '2026-12-01', lift: 'squat', w: 135, r: 5, actual: 155 },
        { date: '2026-11-03', lift: 'bench', w: 85, r: 6, actual: null },
        { date: '2026-11-15', lift: 'bench', w: 90, r: 5, actual: 100 },
        { date: '2026-12-02', lift: 'bench', w: 92.5, r: 5, actual: 105 },
        { date: '2026-11-05', lift: 'deadlift', w: 150, r: 5, actual: null },
        { date: '2026-11-22', lift: 'deadlift', w: 160, r: 5, actual: 185 },
        { date: '2026-12-05', lift: 'deadlift', w: 165, r: 5, actual: null },
      ];

      for (const s of samples) {
        const formula = getDefaultFormulaForLift(s.lift);
        const est = calculateEstimated1RM(s.w, s.r, formula);
        const ipf = calculateIPFGL(est, bw, sex, s.lift);
        await insertLog({
          user_id: uid,
          workout_date: s.date,
          lift: s.lift,
          bodyweight: bw,
          sets: [{ weight: s.w, reps: s.r }],
          first_set_weight: s.w,
          first_set_reps: s.r,
          first_set_rpe: null,
          estimated_1rm: est,
          actual_1rm: s.actual,
          ipf_points: ipf,
          formula_used: formula,
          notes: 'サンプル記録',
        });
      }
      await loadActiveUser();
      showToast('サンプルデータを追加しました');
    } catch (err) {
      showToast(`サンプル追加エラー: ${err.message}`, true);
    }
  });
}

// --- Boot ---
els.logDate.value = todayStr();
updateModeBadge();
initEvents();
loadActiveUser();
