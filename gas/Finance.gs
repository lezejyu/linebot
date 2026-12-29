/**
 * 財務：繳款（RM）、請款（CR）、出帳（RE）
 *
 *   繳款：pending 待確認 → confirmed 已入帳／returned 已退回（財委）
 *   請款、出帳：review 待審核 → paying 待撥款／rejected 已駁回（監委）→ closed 已結案（財委撥款）
 *   待確認、待審核時，同一戶可以自行撤回（cancelled）
 *
 * 公基金餘額 = 起始餘額 + 已入帳 − 已結案。還沒設定起始餘額前，不開放送單。
 */

const PAY_ITEMS = ['管理費', '其他'];
const EXPENSE_ITEMS = ['清潔費', '維修費', '耗材費', '電梯保養費', '垃圾清運費', '其他'];
const PERIOD_NAMES = ['第一期（1–4 月）', '第二期（5–8 月）', '第三期（9–12 月）'];
const RECEIPT_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
const MAX_RECEIPTS = 3;
const MAX_RECEIPT_CHARS = 5.6e6; // base64 長度，約 4 MB

/** 每期（4 個月）管理費預設值：60 元/坪，取整到百元。寫入 fees 表後以表內金額為準 */
function defaultFee_(unit) {
  return /-3$/.test(unit) ? 7600 : 8800;
}

/* ---------- 日期與期別 ---------- */

/** 台灣日期 yyyy-MM-dd */
function today_() {
  return new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10);
}

/** 期別代碼，例如 2027-01-10 → 2027-1 */
function periodOf_(date) {
  return date.slice(0, 4) + '-' + Math.ceil(Number(date.slice(5, 7)) / 4);
}

function periodLabel_(key) {
  const parts = key.split('-');
  return parts[0] + ' 年' + PERIOD_NAMES[Number(parts[1]) - 1];
}

/** 可以繳的期別：從啟用那一期到今年底；12 月起可以預繳明年第一期 */
function openPeriods_(openingDate) {
  const today = today_();
  const year = Number(today.slice(0, 4));
  const last = today.slice(5, 7) === '12' ? year + 1 + '-1' : year + '-3';
  const out = [];
  let key = periodOf_(openingDate);
  while (key <= last) {
    out.push(key);
    const y = Number(key.slice(0, 4));
    const n = Number(key.slice(5));
    key = n === 3 ? y + 1 + '-1' : y + '-' + (n + 1);
  }
  return out;
}

/* ---------- 設定 ---------- */

function getSetting_(key) {
  const row = table_('settings').rows.find((r) => r.key === key);
  return row ? row.value : '';
}

function putSetting_(key, value) {
  const settings = table_('settings');
  const row = settings.rows.find((r) => r.key === key);
  if (row) settings.update(row, { value: value });
  else settings.append({ key: key, value: value });
}

function opening_() {
  const date = getSetting_('opening_date');
  return date ? { date: date, amount: Number(getSetting_('opening_balance')) } : null;
}

function requireOpening_() {
  const o = opening_();
  if (!o) throw new AppError('not_open', '財務功能尚未啟用，請等管委會設定公基金起始餘額');
  return o;
}

function fees_() {
  const rows = table_('fees').rows;
  const out = {};
  UNITS.forEach((unit) => {
    const row = rows.find((r) => r.unit === unit);
    out[unit] = row ? Number(row.amount) : defaultFee_(unit);
  });
  return out;
}

/** 單號：每年從 001 開始，計數器存在 settings。只能在 withLock_() 裡呼叫 */
function nextId_(prefix) {
  const year = today_().slice(0, 4);
  const key = 'seq_' + prefix + year;
  const n = Number(getSetting_(key) || 0) + 1;
  putSetting_(key, n);
  return prefix + year + '-' + ('00' + n).slice(-Math.max(3, String(n).length));
}

/* ---------- 權限 ---------- */

function requireCommittee_(user) {
  const m = requireMember_(user);
  if (!activePositions_(user.userId).length) throw new AppError('forbidden', '只有委員可以查看');
  return m;
}

function requirePosition_(user, allowed) {
  const m = requireMember_(user);
  const mine = activePositions_(user.userId);
  if (!allowed.some((p) => mine.indexOf(p) >= 0)) throw new AppError('forbidden', '只有' + allowed.join('或') + '可以進行這個操作');
  return m;
}

function holder_(position) {
  const row = table_('positions').rows.find((r) => r.position === position && !r.until);
  return row ? row.user_id : '';
}

/** 監委審核；監委自己的申請改由主委審核，任何人都不能審核自己的申請 */
function canReview_(userId, row, mine) {
  if (row.user_id === userId) return false;
  if (mine.indexOf('監察委員') >= 0) return true;
  return mine.indexOf('主任委員') >= 0 && holder_('監察委員') === row.user_id;
}

/* ---------- 讀取 ---------- */

/** 單號開頭決定在哪張表 */
function entryTable_(id) {
  const t = table_(/^RM/.test(String(id)) ? 'payments' : 'expenses');
  const row = t.rows.find((r) => r.id === id);
  if (!row) throw new AppError('not_found', '找不到這筆資料');
  return { table: t, row: row };
}

function entryView_(row) {
  const isPayment = /^RM/.test(row.id);
  return {
    id: row.id,
    kind: row.id.slice(0, 2),
    unit: row.unit,
    name: row.name,
    item: row.item,
    periods: isPayment && row.periods ? row.periods.split(',').map((k) => ({ key: k, label: periodLabel_(k) })) : [],
    detail: row.detail,
    amount: Number(row.amount),
    date: isPayment ? row.paid_on : row.spent_on,
    status: row.status,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

const newestFirst_ = (a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0);

function balance_(opening, payments, expenses) {
  if (!opening) return null;
  const sum = (rows, status) => rows.filter((r) => r.status === status).reduce((n, r) => n + Number(r.amount), 0);
  return opening.amount + sum(payments, 'confirmed') - sum(expenses, 'closed');
}

/** 某戶某期的管理費狀態 */
function feeState_(payments, unit, period) {
  const rows = payments.filter((r) => r.unit === unit && r.periods.split(',').indexOf(period) >= 0);
  if (rows.some((r) => r.status === 'confirmed')) return 'confirmed';
  return rows.some((r) => r.status === 'pending') ? 'pending' : 'none';
}

/** 目前輪到這個人處理的單 */
function todo_(userId, mine, payments, expenses) {
  const isFinance = mine.indexOf('財務委員') >= 0;
  return {
    confirm: isFinance ? payments.filter((r) => r.status === 'pending') : [],
    review: expenses.filter((r) => r.status === 'review' && canReview_(userId, r, mine)),
    pay: isFinance ? expenses.filter((r) => r.status === 'paying') : [],
  };
}

/** 首頁與財務頁共用的摘要 */
function financeHome_(user) {
  const m = requireMember_(user);
  const mine = activePositions_(user.userId);
  const opening = opening_();
  const payments = table_('payments').rows;
  const expenses = table_('expenses').rows;
  const current = periodOf_(today_());
  const todo = todo_(user.userId, mine, payments, expenses);
  return {
    open: !!opening,
    openingDate: opening ? opening.date : '',
    balance: balance_(opening, payments, expenses),
    fee: fees_()[m.unit],
    currentPeriod: current,
    periods: opening ? openPeriods_(opening.date).map((k) => ({ key: k, label: periodLabel_(k), state: feeState_(payments, m.unit, k) })) : [],
    mine: payments.concat(expenses).filter((r) => r.unit === m.unit).sort(newestFirst_).slice(0, 30).map(entryView_),
    todo: {
      confirm: todo.confirm.map(entryView_),
      review: todo.review.map(entryView_),
      pay: todo.pay.map(entryView_),
    },
  };
}

/** 收支明細：所有住戶都能看，只列已入帳與已結案，不含姓名與帳號 */
function ledger_(user, p) {
  requireMember_(user);
  const opening = requireOpening_();
  const year = /^\d{4}$/.test(String(p.year)) ? String(p.year) : today_().slice(0, 4);
  const done = table_('payments').rows.filter((r) => r.status === 'confirmed').concat(table_('expenses').rows.filter((r) => r.status === 'closed'));
  const years = [...new Set([opening.date.slice(0, 4), today_().slice(0, 4)].concat(done.map((r) => settledOn_(r).slice(0, 4))))].sort().reverse();
  const rows = done
    .filter((r) => settledOn_(r).slice(0, 4) === year)
    .sort((a, b) => (settledOn_(a) < settledOn_(b) ? 1 : -1))
    .map((r) => {
      const v = entryView_(r);
      return { id: v.id, kind: v.kind, unit: v.unit, item: v.item, periods: v.periods, detail: v.detail, amount: v.amount, date: settledOn_(r) };
    });
  return { year: year, years: years, opening: opening, rows: rows };
}

/** 入帳或結案的台灣日期 */
function settledOn_(row) {
  const ts = /^RM/.test(row.id) ? row.decided_at : row.paid_at;
  return new Date(new Date(ts).getTime() + 8 * 36e5).toISOString().slice(0, 10);
}

/** 單筆明細：同一戶或委員可以看。完整匯款帳號不在這裡回傳 */
function entryDetail_(user, p) {
  const m = requireMember_(user);
  const mine = activePositions_(user.userId);
  const row = entryTable_(p.id).row;
  if (row.unit !== m.unit && !mine.length) throw new AppError('forbidden', '你沒有權限查看這筆資料');
  const isPayment = /^RM/.test(row.id);
  const isFinance = mine.indexOf('財務委員') >= 0;
  return Object.assign(entryView_(row), {
    last5: isPayment && (row.unit === m.unit || isFinance) ? row.last5 : '',
    accountHint: !isPayment && row.account ? '末四碼 ' + row.account.slice(-4) : '',
    receipts: isPayment ? [] : receiptsOf_(row).map((f) => ({ name: f.name, mime: f.mime })),
    can: {
      confirm: isPayment && row.status === 'pending' && isFinance,
      review: !isPayment && row.status === 'review' && canReview_(user.userId, row, mine),
      pay: !isPayment && row.status === 'paying' && isFinance,
      cancel: row.unit === m.unit && (row.status === 'pending' || row.status === 'review'),
    },
  });
}

/* ---------- 送單 ---------- */

/** 同一張表單因網路重送時，回傳第一次建立的單號，不重複建立也不重複通知 */
function requestKey_(user, requestId) {
  return requestId ? 'req_' + user.userId + '_' + String(requestId).slice(0, 60) : '';
}

function sentBefore_(key) {
  return key ? CacheService.getScriptCache().get(key) : null;
}

function markSent_(key, id) {
  if (key) CacheService.getScriptCache().put(key, id, 21600);
}

function submitPayment_(user, p) {
  const m = requireMember_(user);
  const opening = requireOpening_();
  const item = oneOf_(p.item, PAY_ITEMS, '請選擇繳款項目');
  const amount = cleanAmount_(p.amount);
  const paidOn = cleanDate_(p.paidOn);
  const last5 = String(p.last5 || '').trim();
  if (!/^\d{5}$/.test(last5)) throw new AppError('bad_request', '請輸入匯款帳號末五碼');
  const isFee = item === '管理費';
  const detail = cleanText_(p.detail, 100, isFee ? '' : '請填寫繳款內容');
  const open = openPeriods_(opening.date);
  const periods = isFee ? [...new Set(Array.isArray(p.periods) ? p.periods : [])].filter((k) => open.indexOf(k) >= 0).sort() : [];
  if (isFee && !periods.length) throw new AppError('bad_request', '請選擇繳費期別');

  const key = requestKey_(user, p.requestId);
  const out = withLock_(() => {
    const done = sentBefore_(key);
    if (done) return { id: done, repeated: true };
    const payments = table_('payments');
    const dup = periods.find((k) => feeState_(payments.rows, m.unit, k) !== 'none');
    if (dup) throw new AppError('duplicate', m.unit + ' 的' + periodLabel_(dup) + '管理費已經回報過了');
    const id = nextId_('RM');
    payments.append({
      id: id, unit: m.unit, user_id: user.userId, name: m.name, item: item, periods: periods.join(','), detail: detail,
      amount: amount, paid_on: paidOn, last5: last5, status: 'pending', created_at: now_(),
    });
    audit_(user.userId, 'submit_payment', id, { unit: m.unit, item: item, periods: periods, amount: amount });
    markSent_(key, id);
    return { id: id };
  });
  if (!out.repeated) notify_([holder_('財務委員')], '繳款待確認', out.id, item, amount);
  return { id: out.id };
}

/** kind：CR 住戶請款／RE 財委出帳 */
function submitExpense_(user, p) {
  const kind = p.kind === 'RE' ? 'RE' : 'CR';
  const m = kind === 'RE' ? requirePosition_(user, ['財務委員']) : requireMember_(user);
  requireOpening_();
  const item = oneOf_(p.item, EXPENSE_ITEMS, '請選擇項目');
  const amount = cleanAmount_(p.amount);
  const spentOn = cleanDate_(p.spentOn);
  const detail = cleanText_(p.detail, 200, '請填寫內容');
  const bank = { bank_name: '', bank_code: '', account: '', account_name: '' };
  if (kind === 'CR') {
    bank.bank_name = cleanText_(p.bankName, 40, '請填寫銀行名稱');
    bank.bank_code = String(p.bankCode || '').replace(/[\s-]/g, '');
    bank.account = String(p.account || '').replace(/[\s-]/g, '');
    bank.account_name = cleanText_(p.accountName, 30, '請填寫戶名');
    if (!/^\d{3,7}$/.test(bank.bank_code)) throw new AppError('bad_request', '銀行代號是 3 到 7 位數字');
    if (!/^\d{8,16}$/.test(bank.account)) throw new AppError('bad_request', '匯款帳號是 8 到 16 位數字');
  }
  const files = cleanReceipts_(p.receipts);

  // 先在鎖裡取得單號並記下這次送單；上傳 Drive 較慢，放在鎖外面
  const key = requestKey_(user, p.requestId);
  const got = withLock_(() => {
    const done = sentBefore_(key);
    if (done) return { id: done, repeated: true };
    const id = nextId_(kind);
    markSent_(key, id);
    return { id: id };
  });
  if (got.repeated) return { id: got.id };

  const id = got.id;
  try {
    const receipts = saveReceipts_(id, files);
    withLock_(() => {
      table_('expenses').append(
        Object.assign({
          id: id, unit: m.unit, user_id: user.userId, name: m.name, item: item, detail: detail, amount: amount, spent_on: spentOn,
          receipts: receipts.length ? JSON.stringify(receipts) : '', status: 'review', created_at: now_(),
        }, bank),
      );
      audit_(user.userId, 'submit_expense', id, { unit: m.unit, item: item, amount: amount, receipts: receipts.length });
    });
  } catch (err) {
    if (key) CacheService.getScriptCache().remove(key); // 沒寫成功，讓使用者可以再送一次
    throw err;
  }
  const supervisor = holder_('監察委員');
  notify_([supervisor === user.userId ? holder_('主任委員') : supervisor], (kind === 'RE' ? '出帳' : '請款') + '待審核', id, item, amount);
  return { id: id };
}

function cancelEntry_(user, p) {
  return withLock_(() => {
    const m = requireMember_(user);
    const e = entryTable_(p.id);
    if (e.row.unit !== m.unit) throw new AppError('forbidden', '只能撤回自己這一戶的申請');
    requireStatus_(e.row, ['pending', 'review']);
    return changeStatus_(user, e, 'cancelled', {});
  });
}

/* ---------- 委員處理 ---------- */

function requireStatus_(row, allowed) {
  if (allowed.indexOf(row.status) < 0) throw new AppError('conflict', '這筆資料已經處理過了，請重新整理');
}

function changeStatus_(user, e, status, extra) {
  const before = e.row.status;
  e.table.update(e.row, Object.assign({ status: status }, extra));
  audit_(user.userId, 'finance_status', e.row.id, { before: before, after: status, reason: extra.reason || undefined });
  return { id: e.row.id, status: status };
}

/** 財委確認入帳或退回 */
function decidePayment_(user, p) {
  requirePosition_(user, ['財務委員']);
  const reason = p.approve ? '' : cleanText_(p.reason, 200, '請填寫退回理由');
  let row;
  const out = withLock_(() => {
    const e = entryTable_(p.id);
    if (!/^RM/.test(e.row.id)) throw new AppError('bad_request', '這不是繳款資料');
    requireStatus_(e.row, ['pending']);
    row = e.row;
    return changeStatus_(user, e, p.approve ? 'confirmed' : 'returned', { reason: reason, decided_by: user.userId, decided_at: now_() });
  });
  notify_([row.user_id], p.approve ? '繳款已入帳' : '繳款已退回，請查看理由', row.id, row.item, row.amount);
  return out;
}

/** 監委審核請款、出帳 */
function reviewExpense_(user, p) {
  requireCommittee_(user);
  const reason = p.approve ? '' : cleanText_(p.reason, 200, '請填寫駁回理由');
  let row;
  const out = withLock_(() => {
    const e = entryTable_(p.id);
    if (/^RM/.test(e.row.id)) throw new AppError('bad_request', '這不是請款或出帳資料');
    if (!canReview_(user.userId, e.row, activePositions_(user.userId))) throw new AppError('forbidden', '你不能審核這筆申請');
    requireStatus_(e.row, ['review']);
    row = e.row;
    return changeStatus_(user, e, p.approve ? 'paying' : 'rejected', { reason: reason, reviewed_by: user.userId, reviewed_at: now_() });
  });
  notify_([row.user_id], p.approve ? '審核通過，等待撥款' : '申請被駁回，請查看理由', row.id, row.item, row.amount);
  if (p.approve && holder_('財務委員') !== row.user_id) notify_([holder_('財務委員')], '待撥款', row.id, row.item, row.amount);
  return out;
}

/** 完整匯款帳號：只有財委、只在待撥款時看得到，每次查看都留紀錄 */
function payoutInfo_(user, p) {
  requirePosition_(user, ['財務委員']);
  const row = entryTable_(p.id).row;
  requireStatus_(row, ['paying']);
  withLock_(() => audit_(user.userId, 'view_account', row.id));
  return { bankName: row.bank_name, bankCode: row.bank_code, account: row.account, accountName: row.account_name };
}

function completePayout_(user, p) {
  requirePosition_(user, ['財務委員']);
  let row;
  const out = withLock_(() => {
    const e = entryTable_(p.id);
    requireStatus_(e.row, ['paying']);
    row = e.row;
    return changeStatus_(user, e, 'closed', { paid_by: user.userId, paid_at: now_() });
  });
  if (row.user_id !== user.userId) notify_([row.user_id], '撥款完成', row.id, row.item, row.amount);
  return out;
}

/* ---------- 繳費狀況與設定 ---------- */

function feeStatus_(user, p) {
  requireCommittee_(user);
  const opening = opening_();
  const periods = opening ? openPeriods_(opening.date) : [];
  const current = periodOf_(today_());
  const period = periods.indexOf(p.period) >= 0 ? p.period : periods.indexOf(current) >= 0 ? current : periods[0] || '';
  const payments = table_('payments').rows;
  const fees = fees_();
  return {
    opening: opening,
    period: period,
    periods: periods.map((k) => ({ key: k, label: periodLabel_(k) })),
    units: UNITS.map((unit) => ({ unit: unit, fee: fees[unit], state: period ? feeState_(payments, unit, period) : 'none' })),
  };
}

function setFee_(user, p) {
  requirePosition_(user, ['財務委員', '主任委員']);
  const unit = oneOf_(p.unit, UNITS, '戶別不正確');
  const amount = cleanAmount_(p.amount);
  return withLock_(() => {
    const fees = table_('fees');
    const row = fees.rows.find((r) => r.unit === unit);
    const before = fees_()[unit];
    if (row) fees.update(row, { amount: amount, updated_at: now_() });
    else fees.append({ unit: unit, amount: amount, updated_at: now_() });
    audit_(user.userId, 'set_fee', unit, { before: before, after: amount });
    return { unit: unit, amount: amount };
  });
}

/** 公基金起始餘額；設定後財務功能才啟用。金額可以是 0 */
function setOpening_(user, p) {
  requirePosition_(user, ['財務委員', '主任委員']);
  const raw = String(p.amount === undefined ? '' : p.amount).replace(/,/g, '').trim();
  if (!/^\d{1,9}$/.test(raw)) throw new AppError('bad_request', '請輸入起始餘額（整數）');
  const date = cleanDate_(p.date);
  return withLock_(() => {
    const before = opening_();
    const used = table_('payments').rows.length + table_('expenses').rows.length;
    if (before && used && before.date !== date) throw new AppError('conflict', '已經有財務資料，不能再改起算日期');
    putSetting_('opening_balance', Number(raw));
    putSetting_('opening_date', date);
    audit_(user.userId, 'set_opening', date, { before: before, after: { date: date, amount: Number(raw) } });
    return opening_();
  });
}

/* ---------- 收據 ---------- */

function cleanReceipts_(list) {
  const files = Array.isArray(list) ? list : [];
  if (files.length > MAX_RECEIPTS) throw new AppError('bad_request', '收據最多 ' + MAX_RECEIPTS + ' 個檔案');
  files.forEach((f) => {
    if (!f || !RECEIPT_TYPES[f.mime] || typeof f.data !== 'string' || !f.data) throw new AppError('bad_request', '收據只能是圖片或 PDF');
    if (f.data.length > MAX_RECEIPT_CHARS) throw new AppError('bad_request', '單一收據檔案不能超過 4 MB');
  });
  return files;
}

/** 收據資料夾只有社區帳號看得到，由系統代為讀取，不分享連結 */
function saveReceipts_(id, files) {
  if (!files.length) return [];
  const folder = DriveApp.getFolderById(props.getProperty('RECEIPT_FOLDER_ID')).createFolder(id);
  return files.map((f, i) => {
    const name = id + '-' + (i + 1) + '.' + RECEIPT_TYPES[f.mime];
    const file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(f.data), f.mime, name));
    return { fileId: file.getId(), name: name, mime: f.mime };
  });
}

function receiptsOf_(row) {
  return row.receipts ? JSON.parse(row.receipts) : [];
}

function receipt_(user, p) {
  const m = requireMember_(user);
  const row = entryTable_(p.id).row;
  if (row.unit !== m.unit && !activePositions_(user.userId).length) throw new AppError('forbidden', '你沒有權限查看這筆資料');
  const f = receiptsOf_(row)[Number(p.index)];
  if (!f) throw new AppError('not_found', '找不到這個檔案');
  const blob = DriveApp.getFileById(f.fileId).getBlob();
  return { name: f.name, mime: f.mime, data: Utilities.base64Encode(blob.getBytes()) };
}

/* ---------- 通知 ---------- */

/** 推播只寫單號、項目、金額和連結。通知失敗不影響已完成的動作 */
function notify_(userIds, title, id, item, amount) {
  const text = title + '\n' + id + '｜' + item + '｜NT$ ' + Number(amount).toLocaleString('en-US') + '\n' + LIFF_URL + '?go=finance/entry/' + id;
  [...new Set(userIds.filter(Boolean))].forEach((uid) => {
    try {
      pushText_(uid, text);
    } catch (err) {
      console.error('推播失敗', id, err);
    }
  });
}

/** 每天早上由觸發器執行。兩種提醒互不影響 */
function dailyJob() {
  beginRequest_();
  [feeReminders_, meetingReminders_].forEach((job) => {
    try {
      job();
    } catch (err) {
      notifyError_(job.name, err);
    }
  });
}

/** 管理費：1、5、9 月的 10 日提醒、20 日催繳 */
function feeReminders_() {
  const today = today_();
  const day = today.slice(8);
  if (['01', '05', '09'].indexOf(today.slice(5, 7)) < 0 || (day !== '10' && day !== '20')) return;
  const opening = opening_();
  if (!opening || opening.date > today) return;
  const period = periodOf_(today);
  const label = periodLabel_(period);
  const payments = table_('payments').rows;
  const link = '\n' + LIFF_URL + '?go=finance';
  const unpaid = table_('households').rows.filter((h) => feeState_(payments, h.unit, period) !== 'confirmed');
  unpaid.forEach((h) => {
    const state = feeState_(payments, h.unit, period);
    if (!h.head_user_id || state === 'pending') return;
    pushText_(h.head_user_id, (day === '10' ? '管理費繳費提醒\n' : '管理費尚未入帳\n') + h.unit + '　' + label + link);
  });
  if (day === '20' && unpaid.length) {
    const text = label + '管理費尚未入帳：\n' + unpaid.map((h) => h.unit).join('、') + link;
    [...new Set(POSITIONS.map(holder_).filter(Boolean))].forEach((uid) => pushText_(uid, text));
  }
}

/* ---------- 輸入檢查 ---------- */

function oneOf_(v, list, message) {
  if (list.indexOf(v) < 0) throw new AppError('bad_request', message);
  return v;
}

function cleanAmount_(v) {
  const s = String(v === undefined || v === null ? '' : v).replace(/,/g, '').trim();
  if (!/^[1-9]\d{0,6}$/.test(s)) throw new AppError('bad_request', '金額只能是正整數');
  return Number(s);
}

/** yyyy-MM-dd，不能是未來 */
function cleanDate_(v) {
  const s = String(v || '');
  const d = new Date(s + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new AppError('bad_request', '日期不正確');
  if (s > today_()) throw new AppError('bad_request', '日期不能是未來');
  return s;
}

/** 去掉開頭的 = 和 +，避免試算表當成公式。requiredMessage 空白代表選填 */
function cleanText_(v, max, requiredMessage) {
  const s = String(v || '').trim().replace(/^[=+\s]+/, '');
  if (!s && requiredMessage) throw new AppError('bad_request', requiredMessage);
  if (s.length > max) throw new AppError('bad_request', '內容不能超過 ' + max + ' 字');
  return s;
}
