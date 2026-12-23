/* U-Tapao PMIS Mobile — 🌴 휴가 통지 (2026-12-11, 서버 Code_Leave.js)
 * - 출퇴근 탭 '내 휴가' 카드: 올해 휴가 목록 + 도화 직원 연차 잔여 / 타사 직원 종류별 합계
 * - 승인 없이 통지. 병가는 당일·지난 날짜 사후 등록 가능, 나머지는 휴가 전날까지. 반차(0.5일) 포함
 * - 개인 용무(사유 필수, 연 3일)와 적용일(12-23 부터 2026-12-23, 서버 설정)·공휴일은 서버 rules 를 따른다 (2026-12-21)
 * - 병가 3근무일 이상이면 진단서 제출 안내만 (첨부 없음)
 * - 서버가 옛 버전이거나 실패하면 카드를 숨긴 채 조용히 넘어간다 (출결 기능과 분리)
 */
(function (global) {
  const st = { data: null, busy: false };
  const $ = (id) => document.getElementById(id);
  const TYPES = ['ANNUAL', 'PERSONAL', 'SICK', 'OTHER'];
  function rules() { return (st.data && st.data.rules) || { startDate: '', reasonTypes: ['PERSONAL', 'OTHER'], personalDays: 3, holidays: [] }; }
  function isWorkDay(d) { return new Date(d + 'T00:00:00Z').getUTCDay() !== 0 && (rules().holidays || []).indexOf(d) === -1; }
  function needsReason(type) { return (rules().reasonTypes || []).indexOf(type) !== -1; }
  function T(k) { return global.PMIS_I18N.t(k); }
  function TF(k, p) { return global.PMIS_I18N.tf(k, p); }
  function toast(m, c) { if (global.PMIS_APP) global.PMIS_APP.toast(m, c); }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmt(n) { return String(Math.round(Number(n || 0) * 10) / 10); }
  function addDays(ymd, n) { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function bkkToday() {
    const d = new Date(Date.now() + 7 * 3600000);
    return d.toISOString().slice(0, 10);
  }
  function today() { return (st.data && st.data.today) || bkkToday(); }
  function periodText(r) { return r.half ? r.start + ' ' + T('lv_half_' + r.half) : (r.start === r.end ? r.start : r.start + ' ~ ' + r.end); }
  function errText(res) {
    const code = res && res.code;
    if (code) {
      let v = T('lv_err_' + code);
      if (v !== 'lv_err_' + code) {
        const p = res.params || {};
        Object.keys(p).forEach((k) => { v = v.replace(new RegExp('\\{' + k + '\\}', 'g'), p[k]); });
        return v;
      }
    }
    return (res && (res.msg || res.error)) || T('lv_err_generic');
  }

  async function load() {
    const card = $('lvCard');
    if (!card || !navigator.onLine || !global.PMIS_API.getAuthToken()) return;
    try {
      const res = await global.PMIS_API.call('getMyLeave', {});
      if (!res || !res.success) { card.classList.add('hidden'); return; }
      st.data = res;
      render();
    } catch (e) { /* 네트워크 오류: 지난 화면 유지 */ }
  }

  function render() {
    const card = $('lvCard');
    if (!card) return;
    const d = st.data;
    if (!d) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    const sum = $('lvSummary');
    if (sum) {
      const chips = [];
      if (d.balanceUser) {
        const a = d.annual || {};
        chips.push(a.entitled === null || a.entitled === undefined
          ? '<span class="badge badge-slate">' + escHtml(TF('lv_annual_unset', { used: fmt(a.used) })) + '</span>'
          : '<span class="badge badge-green">' + escHtml(TF('lv_annual_left', { left: fmt(a.remaining), total: fmt(a.entitled) })) + '</span>');
        const ps = d.personal;
        if (ps) chips.push('<span class="badge badge-blue">' + escHtml(TF('lv_personal_left', { left: fmt(ps.remaining), total: fmt(ps.entitled) })) + '</span>');
      }
      (d.types || TYPES).forEach((k) => {
        if (d.balanceUser && (k === 'ANNUAL' || (k === 'PERSONAL' && d.personal))) return;
        chips.push('<span class="badge badge-slate">' + escHtml(T('lv_type_' + k) + ' ' + TF('lv_days_n', { n: fmt((d.totals || {})[k]) })) + '</span>');
      });
      sum.innerHTML = chips.join(' ');
    }
    const list = $('lvList');
    if (!list) return;
    const rows = (d.leaves || []).filter((r) => r.status === 'Notified' || r.end >= addDays(today(), -31));
    if (!rows.length) { list.innerHTML = '<div class="empty-box">' + escHtml(T('lv_empty')) + '</div>'; return; }
    const cls = { ANNUAL: 'badge-green', PERSONAL: 'badge-blue', SICK: 'badge-red', OTHER: 'badge-blue' };
    list.innerHTML = rows.map((r) => {
      const cancelled = r.status === 'Cancelled';
      return '<div class="ot-row' + (cancelled ? ' lv-cancelled' : '') + '">'
        + '<div class="ot-row-top"><strong>' + escHtml(periodText(r)) + '</strong> '
        + '<span class="badge ' + (cls[r.type] || 'badge-slate') + '">' + escHtml(T('lv_type_' + r.type)) + '</span>'
        + ' <span class="small-muted">' + escHtml(TF('lv_days_n', { n: fmt(r.days) })) + '</span>'
        + (cancelled ? ' <span class="badge badge-slate">' + escHtml(T('lv_st_Cancelled')) + '</span>' : '')
        + (r.kind === 'POST' && !cancelled ? ' <span class="badge badge-amber">' + escHtml(T('lv_kind_POST')) + '</span>' : '') + '</div>'
        + (r.reason ? '<div class="ot-desc">' + escHtml(r.reason) + '</div>' : '')
        + (cancelled && r.cancelReason ? '<div class="ot-reject">' + escHtml(r.cancelReason) + '</div>' : '')
        + (!cancelled && r.start > today() ? '<button type="button" class="btn-outline-sm" data-lv-cancel="' + escHtml(r.leaveId) + '">' + escHtml(T('lv_btn_cancel')) + '</button>' : '')
        + '</div>';
    }).join('');
  }

  function fillTypes() {
    const sel = $('lvTypeSel');
    if (!sel) return;
    const cur = sel.value;
    sel.innerHTML = ((st.data && st.data.types) || TYPES).map((c) => '<option value="' + escHtml(c) + '">' + escHtml(T('lv_type_' + c)) + '</option>').join('');
    if (cur) sel.value = cur;
  }

  /** 종류·날짜·단위가 바뀔 때: 반차는 하루, 예상 일수, 안내, 병가 진단서 고지 */
  function onFormChange() {
    const type = $('lvTypeSel').value, half = $('lvHalfSel').value;
    const s = $('lvStartInput'), e = $('lvEndInput');
    if (s.value && (!e.value || e.value < s.value)) e.value = s.value;
    if (half) e.value = s.value;
    e.disabled = !!half;
    let est = 0;
    if (s.value && e.value && e.value >= s.value) {
      if (half) est = isWorkDay(s.value) ? 0.5 : 0;
      else for (let d = s.value, g = 0; d <= e.value && g < 400; d = addDays(d, 1), g++) { if (isWorkDay(d)) est++; }
    }
    $('lvDaysHint').textContent = TF('lv_days_hint', { n: fmt(est) });
    const sd = rules().startDate;
    $('lvRuleNote').textContent = (sd && today() < sd ? TF('lv_start_note', { date: sd }) + ' ' : '')
      + (type === 'SICK' ? T('lv_rule_sick') : T('lv_rule_notice'))
      + (type === 'PERSONAL' ? ' ' + TF('lv_rule_personal', { n: rules().personalDays || 3 }) : '');
    const certDays = (st.data && st.data.sickCertDays) || 3;
    const cert = $('lvCertNote');
    cert.textContent = TF('lv_cert_notice', { days: certDays });
    cert.classList.toggle('hidden', !(type === 'SICK' && est >= certDays));
  }

  function openModal() {
    const m = $('lvModal');
    if (!m) return;
    fillTypes();
    let tomorrow = addDays(today(), 1);
    if (rules().startDate && tomorrow < rules().startDate) tomorrow = rules().startDate;   // 적용일 전에는 그날부터
    $('lvStartInput').min = $('lvEndInput').min = rules().startDate || '';
    $('lvStartInput').value = tomorrow;
    $('lvEndInput').value = tomorrow;
    $('lvHalfSel').value = '';
    $('lvReasonInput').value = '';
    onFormChange();
    m.classList.remove('hidden');
  }
  function closeModal() { const m = $('lvModal'); if (m) m.classList.add('hidden'); }

  async function submit() {
    if (st.busy) return;
    if (!navigator.onLine) { toast(T('att_offline_err'), 'danger'); return; }
    const payload = {
      type: $('lvTypeSel').value, start: $('lvStartInput').value, end: $('lvEndInput').value,
      half: $('lvHalfSel').value, reason: $('lvReasonInput').value.trim()
    };
    if (!payload.start || !payload.end) { toast(T('lv_err_LV_BAD_DATE'), 'warning'); return; }
    if (needsReason(payload.type) && !payload.reason) { toast(T('lv_err_LV_REASON_REQUIRED'), 'warning'); $('lvReasonInput').focus(); return; }
    st.busy = true;
    const btn = $('lvSubmitBtn'); if (btn) btn.disabled = true;
    try {
      const res = await global.PMIS_API.call('submitLeave', payload);
      if (res && res.success) {
        toast(TF('lv_done', { n: fmt(res.days) }), 'success');
        if (res.certNotice) setTimeout(() => toast(TF('lv_cert_notice', { days: (st.data && st.data.sickCertDays) || 3 }), 'warning'), 800);
        closeModal();
        load();
      } else {
        toast(errText(res), 'danger');
      }
    } catch (e) {
      toast(e.message || 'Network error', 'danger');
    } finally {
      st.busy = false;
      if (btn) btn.disabled = false;
    }
  }

  async function cancel(leaveId) {
    if (!leaveId || !global.confirm(T('lv_cancel_confirm'))) return;
    try {
      const res = await global.PMIS_API.call('cancelLeave', { leaveId: leaveId });
      if (res && res.success) { toast(T('lv_cancelled'), 'success'); load(); }
      else toast(errText(res), 'danger');
    } catch (e) { toast(e.message || 'Network error', 'danger'); }
  }

  function bindEvents() {
    const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
    on('lvNewBtn', 'click', openModal);
    on('lvCloseBtn', 'click', closeModal);
    on('lvLaterBtn', 'click', closeModal);
    on('lvSubmitBtn', 'click', submit);
    ['lvTypeSel', 'lvStartInput', 'lvEndInput', 'lvHalfSel'].forEach((id) => on(id, 'change', onFormChange));
    const list = $('lvList');
    if (list) list.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-lv-cancel]');
      if (b) cancel(b.getAttribute('data-lv-cancel'));
    });
  }

  global.PMIS_LEAVE = { load, render, bindEvents, rerender: () => { render(); fillTypes(); if ($('lvModal') && !$('lvModal').classList.contains('hidden')) onFormChange(); } };
})(window);
