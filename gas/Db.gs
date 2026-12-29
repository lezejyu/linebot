/**
 * 資料表：每張工作表第一列是欄位名稱，其餘每列一筆資料，全部以文字格式儲存
 * （避免 Google Sheet 把「2-1」自動轉成日期）。
 */

const UNITS = ['2-1', '2-2', '2-3', '3-1', '3-2', '3-3', '4-1', '4-2', '4-3', '5-1', '5-2', '5-3'];
const POSITIONS = ['主任委員', '財務委員', '監察委員'];

const SCHEMA = {
  households: ['unit', 'head_user_id', 'contact_user_id', 'code_hash', 'code_issued_at', 'code_issued_by', 'updated_at'],
  members: ['user_id', 'unit', 'name', 'phone', 'relation', 'joined_at', 'left_at'],
  invites: ['token_hash', 'unit', 'created_by', 'created_at', 'expires_at', 'used_by', 'used_at'],
  positions: ['position', 'user_id', 'since', 'until'],
  payments: ['id', 'unit', 'user_id', 'name', 'item', 'periods', 'detail', 'amount', 'paid_on', 'last5', 'status', 'reason', 'created_at', 'decided_by', 'decided_at'],
  expenses: [
    'id', 'unit', 'user_id', 'name', 'item', 'detail', 'amount', 'spent_on', 'bank_name', 'bank_code', 'account', 'account_name', 'receipts',
    'status', 'reason', 'created_at', 'reviewed_by', 'reviewed_at', 'paid_by', 'paid_at',
  ],
  fees: ['unit', 'amount', 'updated_at'],
  settings: ['key', 'value'],
  meetings: [
    'id', 'type', 'title', 'date', 'time', 'place', 'agenda', 'recorders', 'status', 'round', 'next_meeting', 'qr_secret', 'folder_id',
    'doc_id', 'pdf_id', 'created_by', 'created_at', 'submitted_at', 'finalized_at',
  ],
  attendance: ['meeting_id', 'unit', 'user_id', 'name', 'proxy_by', 'method', 'created_at', 'removed_at'],
  minutes: ['id', 'meeting_id', 'section', 'topic', 'content', 'yes', 'no', 'kind', 'data', 'author_id', 'author_name', 'created_at', 'updated_at', 'deleted_at'],
  approvals: ['meeting_id', 'round', 'position', 'user_id', 'name', 'decision', 'reason', 'created_at'],
  attachments: ['id', 'meeting_id', 'file_id', 'name', 'mime', 'user_id', 'created_at', 'removed_at'],
  lotteries: ['id', 'year', 'meeting_id', 'status', 'image_id', 'opened_by', 'opened_at', 'closed_by', 'closed_at'],
  draws: ['lottery_id', 'unit', 'lot', 'method', 'reason', 'user_id', 'name', 'created_at'],
  swaps: ['id', 'lottery_id', 'from_unit', 'to_unit', 'from_lot', 'to_lot', 'status', 'requested_by', 'created_at', 'updated_at'],
  audit: ['ts', 'actor', 'action', 'target', 'detail'],
};

/**
 * 第一次部署、或新增工作表與權限後，在 Apps Script 編輯器手動執行一次。重複執行不會動到既有資料。
 * 會建立資料試算表、收據與會議資料夾、登記碼雜湊用的 salt、每日提醒的觸發器，並寫入 12 戶。
 */
function setup() {
  let ss;
  const existing = props.getProperty('SHEET_ID');
  if (existing) {
    ss = SpreadsheetApp.openById(existing);
  } else {
    ss = SpreadsheetApp.create('樂澤居系統資料');
    props.setProperty('SHEET_ID', ss.getId());
  }
  if (!props.getProperty('CODE_SALT')) props.setProperty('CODE_SALT', Utilities.getUuid() + Utilities.getUuid());

  if (!props.getProperty('RECEIPT_FOLDER_ID')) props.setProperty('RECEIPT_FOLDER_ID', DriveApp.createFolder('樂澤居收據').getId());
  if (!props.getProperty('MEETING_FOLDER_ID')) props.setProperty('MEETING_FOLDER_ID', DriveApp.createFolder('樂澤居會議紀錄').getId());
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'dailyJob')) {
    ScriptApp.newTrigger('dailyJob').timeBased().everyDays(1).atHour(9).inTimezone('Asia/Taipei').create();
  }

  Object.keys(SCHEMA).forEach((name) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).setNumberFormat('@');
    sh.getRange(1, 1, 1, SCHEMA[name].length).setValues([SCHEMA[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  const blank = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (blank && ss.getSheets().length > 1) ss.deleteSheet(blank);

  const households = table_('households');
  const have = new Set(households.rows.map((r) => r.unit));
  UNITS.filter((u) => !have.has(u)).forEach((unit) => households.append({ unit: unit, updated_at: now_() }));

  console.log('完成。資料試算表：' + ss.getUrl());
}

/* ---------- 讀取加速 ----------
 * 同一次請求裡，試算表只開一次、每張表只讀一次（tables）。
 * 跨請求用 CacheService 保存整張表，key 帶版本號；寫入後換版本，舊快取就不會再被讀到。
 * 在 withLock_() 裡一律直接讀試算表，寫入的判斷不依賴快取。
 * 手動改試算表時，最多 TABLE_CACHE_SECONDS 秒後畫面才會更新。
 */
const TABLE_CACHE_SECONDS = 600;
const NOT_CACHED = ['audit'];
let request = null;

function beginRequest_() {
  props.all = null;
  request = { ss: null, tables: {}, cached: null, versions: {}, fresh: {}, dirty: {}, locked: false };
}

function request_() {
  if (!request) beginRequest_();
  return request;
}

/** 第一次讀表時，把所有表的快取一次取回 */
function cachedValues_(name) {
  const r = request_();
  if (r.locked || NOT_CACHED.indexOf(name) >= 0) return null;
  if (!r.cached) {
    const cache = CacheService.getScriptCache();
    const names = Object.keys(SCHEMA).filter((n) => NOT_CACHED.indexOf(n) < 0);
    const versions = cache.getAll(names.map((n) => 'ver_' + n));
    names.forEach((n) => (r.versions[n] = versions['ver_' + n] || ''));
    const known = names.filter((n) => r.versions[n]);
    r.cached = known.length ? cache.getAll(known.map((n) => tableKey_(n))) : {};
  }
  if (!r.versions[name]) {
    // 版本號要在讀試算表之前寫入，這段期間若有人寫入資料，會換成別的版本
    r.versions[name] = Utilities.getUuid();
    CacheService.getScriptCache().put('ver_' + name, r.versions[name], 21600);
    return null;
  }
  const hit = r.cached[tableKey_(name)];
  return hit ? JSON.parse(hit) : null;
}

function tableKey_(name) {
  return 'table_' + name + '_' + request_().versions[name];
}

/** 請求結束時，把這次從試算表讀到的內容存進快取 */
function saveTableCache_() {
  const fresh = request_().fresh;
  const cache = CacheService.getScriptCache();
  Object.keys(fresh).forEach((key) => {
    try {
      cache.put(key, fresh[key], TABLE_CACHE_SECONDS);
    } catch (err) {
      console.warn('快取失敗，下次直接讀試算表', key, err); // 例如超過單筆 100 KB 上限
    }
  });
  request_().fresh = {};
}

/** 寫入試算表後呼叫：先確定寫入完成，再讓舊快取失效 */
function commit_() {
  const r = request_();
  const names = Object.keys(r.dirty);
  if (!names.length) return;
  SpreadsheetApp.flush();
  const cache = CacheService.getScriptCache();
  names.forEach((n) => {
    r.versions[n] = Utilities.getUuid();
    cache.put('ver_' + n, r.versions[n], 21600);
  });
  r.dirty = {};
}

/** 鎖裡讀到、加上這次寫入的內容就是最新的，存進快取，下一個人不用再讀試算表。只在還握著鎖時呼叫 */
function keepLockedTables_() {
  const r = request_();
  Object.keys(r.tables).forEach((n) => {
    if (r.versions[n] && NOT_CACHED.indexOf(n) < 0) r.fresh[tableKey_(n)] = JSON.stringify(r.tables[n].rows.map((o) => SCHEMA[n].map((h) => o[h])));
  });
}

function touched_(name) {
  const r = request_();
  r.dirty[name] = true;
  if (!r.locked) commit_();
}

function ss_() {
  const r = request_();
  if (r.ss) return r.ss;
  const id = props.getProperty('SHEET_ID');
  if (!id) throw new Error('尚未執行 setup()');
  return (r.ss = SpreadsheetApp.openById(id));
}

/** 讀取整張表，回傳列物件；每列帶 _row（試算表列號）供更新用。同一次請求重複呼叫會拿到同一份 */
function table_(name) {
  const r = request_();
  return r.tables[name] || (r.tables[name] = loadTable_(name));
}

function readSheet_(name) {
  const sh = ss_().getSheetByName(name);
  const lines = sh.getDataRange().getValues().slice(1); // 一次讀完，不另外查最後一列
  return lines.map((line) => SCHEMA[name].map((_, i) => (line[i] === null || line[i] === undefined ? '' : String(line[i]))));
}

function loadTable_(name) {
  const header = SCHEMA[name];
  let values = cachedValues_(name);
  if (!values) {
    values = readSheet_(name);
    const r = request_();
    if (!r.locked && r.versions[name]) r.fresh[tableKey_(name)] = JSON.stringify(values);
  }
  const rows = values.map((r, i) => {
    const o = { _row: i + 2 };
    header.forEach((h, j) => (o[h] = r[j]));
    return o;
  });
  const text = (v) => (v === null || v === undefined ? '' : String(v)); // 和重新讀取時一樣都是文字
  const self = {
    rows: rows,
    append(obj) {
      // 在鎖裡讀到的表就是最新的，可以直接算出下一列
      const r = request_();
      const o = { _row: appendRow_(name, obj, r.locked && r.tables[name] === self ? rows.length + 2 : 0) };
      header.forEach((h) => (o[h] = text(obj[h])));
      rows.push(o);
      return o;
    },
    update(rowObj, changes) {
      Object.keys(changes).forEach((k) => (rowObj[k] = text(changes[k])));
      const line = header.map((h) => text(rowObj[h]));
      ss_().getSheetByName(name).getRange(rowObj._row, 1, 1, header.length).setNumberFormat('@').setValues([line]);
      touched_(name);
      return rowObj;
    },
  };
  return self;
}

/** 加在表的最後一列，回傳列號；不需要先讀整張表。已經知道列號時傳入 at */
function appendRow_(name, obj, at) {
  const sh = ss_().getSheetByName(name);
  const line = SCHEMA[name].map((h) => (obj[h] === undefined ? '' : String(obj[h])));
  const row = at || sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, line.length).setNumberFormat('@').setValues([line]);
  touched_(name);
  return row;
}

/** 寫入資料時一律包在鎖裡，避免兩個人同時操作造成重複或覆蓋 */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new AppError('busy', '系統忙碌中，請稍後再試');
  const r = request_();
  r.locked = true;
  r.tables = {}; // 取得鎖之後重新讀取，才看得到別人剛寫入的資料
  try {
    const out = fn();
    commit_();
    keepLockedTables_();
    return out;
  } finally {
    try {
      commit_(); // 寫入完成後才放開鎖
    } finally {
      r.locked = false;
      lock.releaseLock();
    }
  }
}

function audit_(actor, action, target, detail) {
  appendRow_('audit', { ts: now_(), actor: actor, action: action, target: target || '', detail: detail ? JSON.stringify(detail) : '' });
}

function now_() {
  return new Date().toISOString();
}

function hash_(value) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, props.getProperty('CODE_SALT') + value, Utilities.Charset.UTF_8);
  return bytes.map((b) => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

/** 隨機碼：去掉容易看錯的 0/O、1/I/L */
function randomCode_(length) {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let out = '';
  while (out.length < length) {
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid());
    for (let i = 0; i < bytes.length && out.length < length; i++) {
      const v = bytes[i] & 0xff;
      if (v < 248) out += alphabet[v % alphabet.length]; // 248 = 31 × 8，避免取餘數造成的偏差
    }
  }
  return out;
}

function adminIds_() {
  return String(props.getProperty('ADMIN_USER_IDS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
