/* U-Tapao PMIS Mobile — ⏱️ O/T 신청 (2026-12-10, 서버 Code_OT.js)
 * - 출결 탭 아래 '내 O/T 신청' 카드: OT 대상자이고 관리자가 ① 직원 신청 기능을 켠 경우에만 보인다
 * - 목록은 OT 정산 기간(전월 16일 ~ 당월 15일) 기준. 대기·승인 건은 취소, 당일 건은 변경 가능 (2026-12-21)
 * - 신청 시간은 예정이고 정산은 출퇴근 기록의 실제 O/T 시간
 * - 퇴근 응답에 otPrompt 가 오면(② 퇴근 안내 스위치) 사후 신청 창을 기본값으로 연다. 저장은 직원이 [신청]을 눌러야 한다
 * - 기능이 꺼져 있거나 서버가 옛 버전이면 카드를 숨긴 채 조용히 넘어간다 (출결 기능과 분리)
 */
(function (global) {
  const st = { data: null, busy: false, editId: '', preset: 'EVENING' };
  const $ = (id) => document.getElementById(id);
  function T(k) { return global.PMIS_I18N.t(k); }
  function TF(k, p) { return global.PMIS_I18N.tf(k, p); }
  function toast(m, c) { if (global.PMIS_APP) global.PMIS_APP.toast(m, c); }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function typeLabel(code) { const k = 'ot_type_' + code; const v = T(k); return v === k ? code : v; }
  function errText(res) {
    const code = res && res.code;
    if (code) {
      const v = T('ot_err_' + code);
      if (v !== 'ot_err_' + code) return v.replace('{days}', (res.params && res.params.days) || 31).replace('{date}', (res.params && res.params.date) || '');
    }
    return (res && (res.msg || res.error)) || T('ot_err_generic');
  }
  /** 그 날짜의 기본 시작 시각: 평일 18:00(적용일 전 17:00), 일요일은 비움 */
  function startFor(date) {
    const r = (st.data && st.data.rules) || {};
    if (!date || new Date(date + 'T00:00:00Z').getUTCDay() === 0) return '';
    return date >= (r.restFrom || '2026-12-16') ? (r.restStart || '18:00') : (r.baseStart || '17:00');
  }
  function onDateChange() {
    if (st.editId) return;
    const f = startFor($('otDateInput').value);
    if (st.preset === 'EARLY' && f) {   // 🌅 조기 근무 (12-23): 근무일만, 기본 06:00 ~ 정규 시작 08:00
      const r = (st.data && st.data.rules) || {};
      $('otFromInput').value = r.earlyDefault || '06:00';
      $('otToInput').value = r.regularStart || '08:00';
    } else {
      $('otFromInput').value = f;
      $('otToInput').value = f ? ('0' + (Number(f.slice(0, 2)) + 2)).slice(-2) + f.slice(2) : '';   // 기본 2시간
    }
    earlyWarn();
  }
  /** 조기 근무를 당일로 신청하려 하면 경고 (원칙: 전날까지 사전 신청, 12-23) */
  function earlyWarn() {
    const w = $('otEarlyWarn');
    if (!w) return;
    const date = $('otDateInput').value, from = $('otFromInput').value;
    const today = (st.data && st.data.today) || new Date().toISOString().slice(0, 10);
    const reg = (st.data && st.data.rules && st.data.rules.regularStart) || '08:00';
    w.classList.toggle('hidden', !(!st.editId && date && from && startFor(date) && from < reg && date <= today));
  }
  function setPreset(kind) {
    st.preset = kind === 'EARLY' ? 'EARLY' : 'EVENING';
    const ev = $('otPresetEvening'), ea = $('otPresetEarly');
    if (ev) ev.style.fontWeight = st.preset === 'EVENING' ? '700' : '';
    if (ea) ea.style.fontWeight = st.preset === 'EARLY' ? '700' : '';
    onDateChange();
  }
  function canRequest() { const d = st.data; return !!(d && d.eligible && d.features && d.features.REQUEST); }

  async function load() {
    const card = $('otCard');
    if (!card || !navigator.onLine || !global.PMIS_API.getAuthToken()) return;
    try {
      const res = await global.PMIS_API.call('getMyOtRequests', { periodMode: 'OT' });
      if (!res || !res.success) { card.classList.add('hidden'); return; }
      st.data = res;
      render();
    } catch (e) { /* 네트워크 오류: 지난 화면 유지 */ }
  }

  function render() {
    const card = $('otCard');
    if (!card) return;
    if (!canRequest()) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    const d = st.data, per = d.period || {};
    const pl = $('otPeriodLine');
    if (pl) pl.textContent = per.start ? TF('ot_period', { from: per.start, to: per.end }) : '';
    const list = $('otList');
    if (!list) return;
    const rows = d.requests || [];
    if (!rows.length) { list.innerHTML = '<div class="empty-box">' + escHtml(T('ot_empty')) + '</div>'; return; }
    const cls = { Pending: 'badge-amber', Approved: 'badge-green', Rejected: 'badge-red', Cancelled: 'badge-slate' };
    list.innerHTML = rows.map((r) => {
      const hrs = r.status === 'Approved' && r.approvedHours !== null && r.approvedHours !== '' ? TF('ot_approved_h', { h: r.approvedHours }) : '';
      return '<div class="ot-row">'
        + '<div class="ot-row-top"><strong>' + escHtml(r.date) + '</strong> '
        + '<span class="small-muted">' + escHtml(r.planFrom + '–' + r.planTo + ' (' + r.planHours + 'h)') + '</span>'
        + ' <span class="badge ' + (cls[r.status] || 'badge-slate') + '">' + escHtml(T('ot_st_' + r.status)) + '</span>'
        + (r.kind === 'POST' ? ' <span class="badge badge-slate">' + escHtml(T('ot_kind_POST')) + '</span>' : '') + '</div>'
        + '<div class="small-muted">' + escHtml(typeLabel(r.workType)) + (hrs ? ' · ' + escHtml(hrs) : '') + (r.actualHours !== null && r.actualHours !== undefined ? ' · <strong>' + escHtml(TF('ot_actual_h', { h: r.actualHours })) + '</strong>' : '') + '</div>'
        + '<div class="ot-desc">' + escHtml(r.description) + '</div>'
        + (r.status === 'Rejected' && r.rejectReason ? '<div class="ot-reject">' + escHtml(T('ot_reject_reason')) + ': ' + escHtml(r.rejectReason) + '</div>' : '')
        + (r.canChange ? '<button type="button" class="btn-outline-sm" data-ot-change="' + escHtml(r.otId) + '">' + escHtml(T('ot_btn_change')) + '</button> ' : '')
        + (r.canCancel || r.status === 'Pending' ? '<button type="button" class="btn-outline-sm" data-ot-cancel="' + escHtml(r.otId) + '">' + escHtml(T('ot_btn_cancel')) + '</button>' : '')
        + '</div>';
    }).join('');
  }

  function fillTypes() {
    const sel = $('otTypeSel');
    if (!sel) return;
    const cur = sel.value;
    const types = (st.data && st.data.workTypes) || ['RIT', 'DOC_REVIEW', 'LETTER', 'DAILY', 'REPORT', 'MEETING', 'SITE_URGENT', 'OTHER'];
    sel.innerHTML = '<option value="">' + escHtml(T('ot_type_choose')) + '</option>'
      + types.map((c) => '<option value="' + escHtml(c) + '">' + escHtml(typeLabel(c)) + '</option>').join('');
    if (cur) sel.value = cur;
  }

  /** prompt = 퇴근 응답의 otPrompt {date, from, to, otHours} 또는 없음 */
  function openModal(prompt, edit) {
    const m = $('otModal');
    if (!m) return;
    fillTypes();
    const today = (st.data && st.data.today) || new Date().toISOString().slice(0, 10);
    const sd = (st.data && st.data.rules && st.data.rules.startDate) || '';
    const first = sd && today < sd ? sd : today;   // 적용일(12-23 부터 2026-12-23, 서버 설정) 전에는 그날부터
    st.editId = edit ? edit.otId : '';
    $('otDateInput').disabled = !!edit;
    $('otDateInput').min = prompt || edit ? '' : first;
    $('otDateInput').value = edit ? edit.date : ((prompt && prompt.date) || first);
    const pr = $('otPresetRow');
    if (pr) pr.classList.toggle('hidden', !!(prompt || edit));   // 퇴근 안내·변경은 시간이 정해져 있음
    setPreset('EVENING');
    if (prompt) { $('otFromInput').value = prompt.from || $('otFromInput').value; $('otToInput').value = prompt.to || ''; }
    if (edit) { $('otFromInput').value = edit.planFrom; $('otToInput').value = edit.planTo; }
    earlyWarn();
    $('otTypeSel').value = edit ? edit.workType : '';
    $('otDescInput').value = edit ? edit.description : '';
    const sb = $('otSubmitBtn');
    if (sb) { sb.setAttribute('data-i18n', edit ? 'ot_btn_change' : 'ot_btn_submit'); sb.textContent = T(edit ? 'ot_btn_change' : 'ot_btn_submit'); }
    const note = $('otPromptNote');
    if (note) {
      note.textContent = prompt ? TF('ot_prompt_note', { h: prompt.otHours })
        : (edit ? T(edit.status === 'Approved' ? 'ot_change_note_approved' : 'ot_change_note') : (first !== today ? TF('ot_start_note', { date: sd }) : ''));
      note.classList.toggle('hidden', !note.textContent);
    }
    m.classList.remove('hidden');
  }
  function closeModal() { const m = $('otModal'); if (m) m.classList.add('hidden'); }

  async function submit() {
    if (st.busy) return;
    if (!navigator.onLine) { toast(T('att_offline_err'), 'danger'); return; }
    const payload = {
      date: $('otDateInput').value, from: $('otFromInput').value, to: $('otToInput').value,
      workType: $('otTypeSel').value, description: $('otDescInput').value.trim()
    };
    if (!payload.date || !payload.from || !payload.to) { toast(T('ot_err_OT_BAD_TIME'), 'warning'); return; }
    if (!payload.workType) { toast(T('ot_err_OT_BAD_TYPE'), 'warning'); return; }
    if (!payload.description) { toast(T('ot_err_OT_DESC_REQUIRED'), 'warning'); $('otDescInput').focus(); return; }
    st.busy = true;
    const btn = $('otSubmitBtn'); if (btn) btn.disabled = true;
    try {
      const editId = st.editId;
      const res = await global.PMIS_API.call(editId ? 'updateOtRequest' : 'submitOtRequest', editId ? Object.assign({ otId: editId }, payload) : payload);
      if (res && res.success) {
        if (!editId && res.earlySameDay) toast(T('ot_saved_early_sameday'), 'warning');   // 🌅 조기 근무 당일 신청
        else toast(editId ? T('ot_change_done') : TF(res.kind === 'POST' ? 'ot_saved_post' : 'ot_saved', { h: res.hours }), 'success');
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

  async function cancel(otId) {
    if (!otId || !global.confirm(T('ot_cancel_confirm'))) return;
    try {
      const res = await global.PMIS_API.call('cancelOtRequest', { otId: otId });
      if (res && res.success) { toast(T('ot_cancelled'), 'success'); load(); }
      else toast(errText(res), 'danger');
    } catch (e) { toast(e.message || 'Network error', 'danger'); }
  }

  /** 퇴근 직후 app.js 가 부른다. 서버가 otPrompt 를 줄 때만(스위치 ①② 켜짐·OT 대상·그날 OT 있음·신청 없음) 창을 연다 */
  async function afterClockOut(otPrompt) {
    if (!otPrompt) return;
    if (!st.data) await load();
    if (!canRequest()) return;
    openModal(otPrompt);
  }

  function bindEvents() {
    const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
    on('otNewBtn', 'click', () => openModal(null));
    on('otCloseBtn', 'click', closeModal);
    on('otLaterBtn', 'click', closeModal);
    on('otSubmitBtn', 'click', submit);
    on('otDateInput', 'change', onDateChange);
    on('otFromInput', 'change', earlyWarn);
    on('otPresetEvening', 'click', () => setPreset('EVENING'));
    on('otPresetEarly', 'click', () => setPreset('EARLY'));
    const list = $('otList');
    if (list) list.addEventListener('click', (ev) => {
      const c = ev.target.closest('[data-ot-change]');
      if (c) {
        const req = ((st.data && st.data.requests) || []).find((r) => r.otId === c.getAttribute('data-ot-change'));
        if (req) openModal(null, req);
        return;
      }
      const b = ev.target.closest('[data-ot-cancel]');
      if (b) cancel(b.getAttribute('data-ot-cancel'));
    });
  }

  global.PMIS_OT = { load, render, bindEvents, afterClockOut, rerender: () => { render(); fillTypes(); } };
})(window);
