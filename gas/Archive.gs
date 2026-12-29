/**
 * 年度歸檔：每年 1 月由每日工作自動整理前一年的資料，也可以由主委或系統管理員手動執行。
 *
 *   樂澤居歸檔/116 年/
 *     01-住戶請款收據、02-廠商請款資料、03-會議紀錄   從原本的資料夾移過來
 *     04-機車格抽籤                                   抽籤紀錄表與結果圖副本
 *     116 年帳務總表、116 年稽核紀錄                   從資料試算表整理出來的副本
 *
 * 只移動檔案、另存副本，不修改也不刪除資料試算表的內容；檔案移動後 ID 不變，系統裡照樣能開。
 * 重複執行會更新同一份，不會產生第二份。執行狀態存在 settings（archive_年度）。
 */

/** 正式使用的第一年；更早的年度只有測試資料，不自動歸檔 */
const FIRST_AUTO_ARCHIVE_YEAR = 2027;
const FIRST_DATA_YEAR = 2026;
const ARCHIVE_STALE_MS = 10 * 60e3; // Apps Script 單次最多跑 6 分鐘，超過就是中斷了

const rocYear_ = (year) => Number(year) - 1911 + ' 年';
/** ISO 時間 → 台灣日期 yyyy-MM-dd */
const taiwanDate_ = (ts) => (ts ? new Date(new Date(ts).getTime() + 8 * 36e5).toISOString().slice(0, 10) : '');
const taiwanTime_ = (ts) => (ts ? new Date(new Date(ts).getTime() + 8 * 36e5).toISOString().slice(0, 16).replace('T', ' ') : '');

/* ---------- 狀態 ---------- */

function archiveState_(year) {
  const text = getSetting_('archive_' + year);
  return text ? JSON.parse(text) : null;
}

function saveArchiveState_(year, changes) {
  withLock_(() => putSetting_('archive_' + year, JSON.stringify(Object.assign({}, archiveState_(year), changes))));
}

const archiveBusy_ = (s) => !!s && (s.status === 'queued' || s.status === 'running') && Date.now() - Date.parse(s.startedAt) < ARCHIVE_STALE_MS;

function adminArchive_(user) {
  requireChairOrAdmin_(user);
  const now = Number(today_().slice(0, 4));
  const years = [];
  for (let y = now; y >= FIRST_DATA_YEAR; y--) years.push(y);
  return {
    firstAutoYear: FIRST_AUTO_ARCHIVE_YEAR,
    years: years.map((y) => {
      const s = archiveState_(y);
      if (!s) return { year: String(y), status: 'none', finishedAt: '', url: '', counts: null, waiting: [], errors: [] };
      const interrupted = !archiveBusy_(s) && (s.status === 'queued' || s.status === 'running');
      return {
        year: String(y),
        status: interrupted ? 'failed' : s.status === 'queued' ? 'running' : s.status,
        finishedAt: s.finishedAt || '',
        url: s.folderId ? 'https://drive.google.com/drive/folders/' + s.folderId : '',
        counts: s.counts || null,
        waiting: s.waiting || [],
        errors: interrupted ? ['執行中斷'] : s.errors || [],
      };
    }),
  };
}

function adminRunArchive_(user, p) {
  requireChairOrAdmin_(user);
  const year = Number(p.year);
  if (!(year >= FIRST_DATA_YEAR && year <= Number(today_().slice(0, 4)) && year % 1 === 0)) throw new AppError('bad_request', '請選擇年度');
  queueArchive_(year, user.userId);
  return adminArchive_(user);
}

/** 歸檔可能要幾分鐘，排進背景執行，畫面不用等 */
function queueArchive_(year, by) {
  withLock_(() => {
    const before = archiveState_(year);
    if (archiveBusy_(before)) throw new AppError('conflict', rocYear_(year) + '正在歸檔，請稍候');
    putSetting_('archive_' + year, JSON.stringify(Object.assign({}, before, { status: 'queued', startedAt: now_(), by: by })));
    audit_(by, 'archive_year', String(year), {});
  });
  try {
    ScriptApp.newTrigger('runArchives').timeBased().after(1000).create();
  } catch (err) {
    saveArchiveState_(year, { status: 'failed', errors: ['無法排入背景執行'] });
    throw err;
  }
}

/** 每日工作：1 月整理前一年。年底後還沒完整跑過、上次失敗、或還有會議沒定稿時，隔天再整理一次 */
function yearlyArchive_() {
  const today = today_();
  const year = Number(today.slice(0, 4)) - 1;
  if (today.slice(5, 7) !== '01' || year < FIRST_AUTO_ARCHIVE_YEAR) return;
  const s = archiveState_(year);
  if (archiveBusy_(s)) return;
  const complete = s && s.status === 'done' && !s.waiting.length && taiwanDate_(s.startedAt).slice(0, 4) > String(year);
  if (!complete) queueArchive_(year, 'system');
}

/** 由觸發器執行 */
function runArchives() {
  beginRequest_();
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'runArchives').forEach((t) => ScriptApp.deleteTrigger(t));
  table_('settings').rows
    .filter((r) => /^archive_\d{4}$/.test(r.key) && JSON.parse(r.value).status === 'queued')
    .map((r) => r.key.slice(8))
    .forEach((year) => archiveYear_(year));
}

/* ---------- 歸檔 ---------- */

/** 各部分互不影響：一項失敗時其他照做，最後記下哪一項要重跑 */
function archiveYear_(year) {
  saveArchiveState_(year, { status: 'running' });
  const errors = [];
  const counts = {};
  const step = (name, fn) => {
    try {
      return fn();
    } catch (err) {
      errors.push(name);
      notifyError_('年度歸檔 ' + rocYear_(year) + '／' + name, err);
    }
  };
  let folder = null;
  let waiting = [];
  step('建立資料夾', () => {
    folder = subfolder_(archiveRoot_(), rocYear_(year));
    saveArchiveState_(year, { folderId: folder.getId() });
  });
  if (folder) {
    step('收據', () => Object.assign(counts, archiveReceipts_(year, folder)));
    step('會議紀錄', () => {
      const out = archiveMeetings_(year, folder);
      counts.meetings = out.moved;
      waiting = out.waiting;
    });
    step('機車格抽籤', () => (counts.lotteries = archiveLottery_(year, folder)));
    step('帳務總表', () => Object.assign(counts, archiveLedger_(year, folder)));
    step('稽核紀錄', () => (counts.audit = archiveAudit_(year, folder)));
  }
  const before = archiveState_(year) || {};
  const done = !errors.length;
  const notify = done && before.by === 'system' && !before.notified;
  saveArchiveState_(year, { status: done ? 'done' : 'failed', finishedAt: now_(), counts: counts, waiting: waiting, errors: errors, notified: notify || !!before.notified });
  if (notify) {
    pushAll_(committee_(), rocYear_(year) + '的帳務、收據、會議與抽籤紀錄已歸檔完成' + (waiting.length ? '\n還有 ' + waiting.length + ' 場會議沒有定稿或文件，完成後會補上' : ''));
  }
}

function archiveRoot_() {
  const id = props.getProperty('ARCHIVE_FOLDER_ID');
  const old = id ? DriveApp.getFolderById(id) : null;
  if (old && !old.isTrashed()) return old;
  const folder = DriveApp.createFolder('樂澤居歸檔');
  props.setProperty('ARCHIVE_FOLDER_ID', folder.getId());
  return folder;
}

/** 收據依結案日期歸年度，和帳務總表一致；駁回或撤回的依申請日期 */
function archiveReceipts_(year, folder) {
  const rows = table_('expenses').rows.filter((r) => {
    if (!r.receipts) return false;
    if (r.status === 'closed') return settledOn_(r).slice(0, 4) === year;
    return (r.status === 'rejected' || r.status === 'cancelled') && taiwanDate_(r.created_at).slice(0, 4) === year;
  });
  const claims = subfolder_(folder, '01-住戶請款收據');
  const vendors = subfolder_(folder, '02-廠商請款資料');
  const target = {};
  rows.forEach((r) => (target[r.id] = /^CR/.test(r.id) ? claims : vendors));
  each_(DriveApp.getFolderById(props.getProperty('RECEIPT_FOLDER_ID')).getFolders(), (f) => {
    const to = target[f.getName()];
    if (to) f.moveTo(to);
  });
  return { claims: rows.filter((r) => /^CR/.test(r.id)).length, vendors: rows.filter((r) => /^RE/.test(r.id)).length };
}

/** 只移已定稿且有文件的會議，缺文件的先補產生；其他的列在 waiting，1 月裡每天會再看一次 */
function archiveMeetings_(year, folder) {
  const list = () => table_('meetings').rows.filter((m) => m.date.slice(0, 4) === year && m.status !== 'cancelled');
  list().filter((m) => m.status === 'final' && !m.pdf_id && !docPending_(m)).forEach((m) => {
    try {
      buildMeetingDoc_(m.id);
    } catch (err) {
      notifyError_('buildMeetingDoc', err);
    }
  });
  const rows = list();
  const ready = rows.filter((m) => m.status === 'final' && m.pdf_id && m.folder_id);
  const ids = ready.map((m) => m.folder_id);
  const to = subfolder_(folder, '03-會議紀錄');
  each_(DriveApp.getFolderById(props.getProperty('MEETING_FOLDER_ID')).getFolders(), (f) => {
    if (ids.indexOf(f.getId()) >= 0) f.moveTo(to);
  });
  return { moved: ready.length, waiting: rows.filter((m) => ready.indexOf(m) < 0).map((m) => m.title) };
}

const DRAW_METHOD = { draw: '自己抽', proxy: '代理抽', auto: '系統分配', swap: '交換', manual: '主委修改', entered: '登記現有結果' };
const SWAP_STATUS = { asked: '等對方同意', agreed: '等主委核准', approved: '已核准', declined: '對方不同意', rejected: '主委未核准', cancelled: '已取消' };

/** 該年度使用的抽籤結果、每一次抽籤與交換 */
function archiveLottery_(year, folder) {
  const lottery = table_('lotteries').rows.find((l) => l.year === year && l.status === 'closed');
  if (!lottery) return 0;
  const to = subfolder_(folder, '04-機車格抽籤');
  const spaces = (lot) => LOTS[Number(lot) - 1].join('、');
  const lots = lotsOf_(lottery.id);
  const nameOf = nameLookup_();
  writeReport_(to, rocYear_(year) + '機車格抽籤紀錄', [
    { name: '目前結果', header: ['戶別', '籤號', '車位'], rows: UNITS.map((u) => [u, lots[u] || '', lots[u] ? spaces(lots[u]) : '']) },
    {
      name: '抽籤與異動',
      header: ['時間', '戶別', '籤號', '車位', '方式', '操作者', '說明'],
      rows: table_('draws').rows.filter((d) => d.lottery_id === lottery.id).map((d) => [taiwanTime_(d.created_at), d.unit, d.lot, spaces(d.lot), DRAW_METHOD[d.method] || d.method, d.name, d.reason]),
    },
    {
      name: '交換申請',
      header: ['單號', '提出時間', '提出戶', '對方戶', '提出戶原籤號', '對方原籤號', '結果', '更新時間', '提出人'],
      rows: table_('swaps').rows.filter((s) => s.lottery_id === lottery.id).map((s) => [s.id, taiwanTime_(s.created_at), s.from_unit, s.to_unit, s.from_lot, s.to_lot, SWAP_STATUS[s.status] || s.status, taiwanTime_(s.updated_at), nameOf(s.requested_by)]),
    },
  ]);
  const image = lotteryName_(lottery) + '結果.png';
  if (lottery.image_id && !firstOf_(to.getFilesByName(image))) DriveApp.getFileById(lottery.image_id).makeCopy(image, to);
  return 1;
}

/** 帳務總表：以入帳日與結案日歸年度，和收支明細頁一致。收款帳號只留末四碼 */
function archiveLedger_(year, folder) {
  const opening = opening_();
  const inYear = (r) => settledOn_(r).slice(0, 4) === year;
  const payments = table_('payments').rows;
  const income = payments.filter((r) => r.status === 'confirmed');
  const cost = table_('expenses').rows.filter((r) => r.status === 'closed');
  const byDate = (a, b) => (settledOn_(a) < settledOn_(b) ? -1 : settledOn_(a) > settledOn_(b) ? 1 : 0);
  const paid = income.filter(inYear).sort(byDate);
  const spent = cost.filter(inYear).sort(byDate);
  const out = { payments: paid.length, expenses: spent.length };
  if (!opening || opening.date.slice(0, 4) > year) return out; // 財務在這一年還沒啟用

  const sum = (rows) => rows.reduce((n, r) => n + Number(r.amount), 0);
  const isFirst = opening.date.slice(0, 4) === year;
  const before = (r) => settledOn_(r).slice(0, 4) < year;
  const start = opening.amount + sum(income.filter(before)) - sum(cost.filter(before));
  const group = (rows) => [...new Set(rows.map((r) => r.item))].map((item) => [item, sum(rows.filter((r) => r.item === item))]);
  const summary = [[isFirst ? '起始餘額（' + opening.date + '）' : '年初餘額', start]]
    .concat(group(paid).map((x) => ['收入：' + x[0], x[1]]), [['收入合計', sum(paid)]])
    .concat(group(spent).map((x) => ['支出：' + x[0], x[1]]), [['支出合計', sum(spent)], ['年底餘額', start + sum(paid) - sum(spent)]]);
  const periods = [1, 2, 3].map((n) => year + '-' + n);
  const state = { confirmed: '已入帳', pending: '待確認', none: '未繳' };
  writeReport_(folder, rocYear_(year) + '帳務總表', [
    { name: '總表', header: ['項目', '金額'], rows: summary, amounts: [2] },
    {
      name: '收入',
      header: ['單號', '入帳日期', '戶別', '姓名', '項目', '期別', '說明', '金額', '匯款日期', '帳號末五碼'],
      rows: paid.map((r) => [r.id, settledOn_(r), r.unit, r.name, r.item, r.periods ? r.periods.split(',').map(periodLabel_).join('、') : '', r.detail, Number(r.amount), r.paid_on, r.last5]),
      amounts: [8],
    },
    {
      name: '支出',
      header: ['單號', '結案日期', '類別', '戶別', '姓名', '項目', '說明', '金額', '支出日期', '收款銀行', '收款戶名', '帳號末四碼'],
      rows: spent.map((r) => [r.id, settledOn_(r), /^CR/.test(r.id) ? '住戶請款' : '廠商出帳', r.unit, r.name, r.item, r.detail, Number(r.amount), r.spent_on, r.bank_name, r.account_name, r.account.slice(-4)]),
      amounts: [8],
    },
    {
      name: '管理費',
      header: ['戶別'].concat(periods.map(periodLabel_)),
      rows: UNITS.map((u) => [u].concat(periods.map((k) => (k < periodOf_(opening.date) ? '未啟用' : state[feeState_(payments, u, k)])))),
    },
  ]);
  return out;
}

function archiveAudit_(year, folder) {
  const nameOf = nameLookup_();
  const rows = table_('audit').rows.filter((r) => taiwanDate_(r.ts).slice(0, 4) === year);
  writeReport_(folder, rocYear_(year) + '稽核紀錄', [
    { name: '稽核紀錄', header: ['時間', '操作者', '操作者 ID', '動作', '對象', '內容'], rows: rows.map((r) => [taiwanTime_(r.ts), nameOf(r.actor), r.actor, r.action, r.target, r.detail]) },
  ]);
  return rows.length;
}

/* ---------- 共用 ---------- */

function nameLookup_() {
  const names = { system: '系統' };
  table_('members').rows.forEach((m) => (names[m.user_id] = m.unit + ' ' + m.name));
  return (id) => names[id] || '';
}

function each_(iterator, fn) {
  const list = []; // 先列完再移動，避免邊走邊改
  while (iterator.hasNext()) list.push(iterator.next());
  list.forEach(fn);
}

/** 第一個沒有丟到垃圾桶的檔案或資料夾 */
function firstOf_(iterator) {
  while (iterator.hasNext()) {
    const x = iterator.next();
    if (!x.isTrashed()) return x;
  }
  return null;
}

function subfolder_(parent, name) {
  return firstOf_(parent.getFoldersByName(name)) || parent.createFolder(name);
}

/** 把整理好的表寫進資料夾裡的試算表；已經有同名的就更新同一份 */
function writeReport_(folder, name, tabs) {
  const old = firstOf_(folder.getFilesByName(name));
  const ss = old ? SpreadsheetApp.openById(old.getId()) : SpreadsheetApp.create(name);
  if (!old) DriveApp.getFileById(ss.getId()).moveTo(folder);
  tabs.forEach((tab) => {
    const sh = ss.getSheetByName(tab.name) || ss.insertSheet(tab.name);
    sh.clear();
    const lines = [tab.header].concat(tab.rows);
    if (sh.getMaxRows() < lines.length) sh.insertRowsAfter(sh.getMaxRows(), lines.length - sh.getMaxRows());
    sh.getRange(1, 1, lines.length, tab.header.length).setNumberFormat('@'); // 避免「2-1」變成日期
    (tab.amounts || []).forEach((col) => sh.getRange(1, col, lines.length, 1).setNumberFormat('#,##0'));
    sh.getRange(1, 1, lines.length, tab.header.length).setValues(lines);
    sh.getRange(1, 1, 1, tab.header.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  const blank = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (blank) ss.deleteSheet(blank);
}
