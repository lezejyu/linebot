/**
 * 樂澤居管委會系統 v2：GAS 後端（API 入口）
 *
 * 部署：Apps Script 編輯器 → 部署 → 新增部署作業 → 網頁應用程式
 *   執行身分：我（社區公用 Google 帳號）／存取權：所有人
 *
 * 「專案設定 → 指令碼屬性」（密鑰一律放這裡，不寫進程式碼）：
 *   LINE_LOGIN_CHANNEL_ID   LIFF 所在 LINE Login channel 的 Channel ID（驗證 ID token）
 *   CHANNEL_ACCESS_TOKEN    Messaging API 的 channel access token（推播）
 *   ADMIN_USER_IDS          系統管理員的 LINE userId，多位用逗號分隔
 *   DEVELOPER_LINE_USER_ID  開發者 userId（錯誤通知）
 *   SHEET_ID、CODE_SALT     由 setup() 自動建立，不需手動填
 *   RECEIPT_FOLDER_ID、MEETING_FOLDER_ID   收據與會議資料夾，同樣由 setup() 建立
 *   ARCHIVE_FOLDER_ID       年度歸檔資料夾，第一次歸檔時自動建立
 */

const props = {
  all: null,
  /** 一次讀完全部屬性，同一次請求不重複讀 */
  getProperty(key) {
    if (!this.all) this.all = PropertiesService.getScriptProperties().getProperties();
    return this.all[key] === undefined ? null : this.all[key];
  },
  setProperty(key, value) {
    PropertiesService.getScriptProperties().setProperty(key, value);
    this.all = null;
  },
};

/** 推播訊息裡的連結；後面加 ?go=頁面 可直接開到指定頁 */
const LIFF_URL = 'https://liff.line.me/2012895244-nfvw3XMn';

/** 前端用 text/plain 送 JSON：{ action, idToken, payload } */
function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, code: 'bad_request', message: '請求格式錯誤' });
  }

  beginRequest_();
  try {
    const user = verifyIdToken_(body.idToken);
    const handler = ACTIONS[body.action];
    if (!handler) throw new AppError('unknown_action', '未知的動作');
    return json_({ ok: true, data: handler(user, body.payload || {}) });
  } catch (err) {
    if (err instanceof AppError) return json_({ ok: false, code: err.code, message: err.message });
    notifyError_(body.action, err);
    return json_({ ok: false, code: 'internal', message: '系統發生錯誤，已通知管理員' });
  } finally {
    saveTableCache_();
  }
}

/** 可以放進 batch 的動作：只讀取，不寫入資料 */
const READ_ACTIONS = ['me', 'members', 'directory', 'adminHouseholds', 'financeHome', 'meetings', 'meeting', 'parking', 'info'];

/** 一次讀取多項資料，省下每個請求約 1 秒的固定等待；各項權限照樣由各自的 handler 檢查 */
function batch_(user, p) {
  const calls = Array.isArray(p.calls) ? p.calls : [];
  if (calls.length > 12 || calls.some((c) => !c || READ_ACTIONS.indexOf(c.action) < 0)) throw new AppError('bad_request', '請求格式錯誤');
  return calls.map((c) => {
    try {
      return { ok: true, data: ACTIONS[c.action](user, c.payload || {}) };
    } catch (err) {
      if (err instanceof AppError) return { ok: false, code: err.code, message: err.message };
      notifyError_('batch/' + c.action, err);
      return { ok: false, code: 'internal', message: '系統發生錯誤，已通知管理員' };
    }
  });
}

/** 所有 API。每個 handler 收到的 user 都已通過 LINE 驗證：{ userId, lineName } */
const ACTIONS = {
  // 身分
  me: (user) => getMe_(user),
  batch: (user, p) => batch_(user, p),

  // 住戶登記與成員
  register: (user, p) => register_(user, p),
  inviteInfo: (user, p) => inviteInfo_(user, p),
  createInvite: (user) => createInvite_(user),
  acceptInvite: (user, p) => acceptInvite_(user, p),
  members: (user) => listMembers_(user),
  removeMember: (user, p) => removeMember_(user, p),
  transferHead: (user, p) => transferHead_(user, p),
  setContact: (user, p) => setContact_(user, p),
  updateProfile: (user, p) => updateProfile_(user, p),
  directory: (user) => directory_(user),

  // 主委／系統管理員
  adminHouseholds: (user) => adminHouseholds_(user),
  adminIssueCodes: (user, p) => adminIssueCodes_(user, p),
  adminResetHousehold: (user, p) => adminResetHousehold_(user, p),
  adminPositions: (user) => adminPositions_(user),
  adminSetPosition: (user, p) => adminSetPosition_(user, p),
  adminArchive: (user) => adminArchive_(user),
  adminRunArchive: (user, p) => adminRunArchive_(user, p),

  // 財務
  financeHome: (user) => financeHome_(user),
  ledger: (user, p) => ledger_(user, p),
  entryDetail: (user, p) => entryDetail_(user, p),
  submitPayment: (user, p) => submitPayment_(user, p),
  submitExpense: (user, p) => submitExpense_(user, p),
  cancelEntry: (user, p) => cancelEntry_(user, p),
  decidePayment: (user, p) => decidePayment_(user, p),
  reviewExpense: (user, p) => reviewExpense_(user, p),
  payoutInfo: (user, p) => payoutInfo_(user, p),
  completePayout: (user, p) => completePayout_(user, p),
  receipt: (user, p) => receipt_(user, p),
  feeStatus: (user, p) => feeStatus_(user, p),
  setFee: (user, p) => setFee_(user, p),
  setOpening: (user, p) => setOpening_(user, p),

  // 會議
  meetings: (user) => meetings_(user),
  meetingPeople: (user) => meetingPeople_(user),
  meeting: (user, p) => meeting_(user, p),
  createMeeting: withMeeting_((user, p) => createMeeting_(user, p)),
  updateMeeting: withMeeting_((user, p) => updateMeeting_(user, p)),
  setNextMeeting: withMeeting_((user, p) => setNextMeeting_(user, p)),
  startMeeting: withMeeting_((user, p) => startMeeting_(user, p)),
  cancelMeeting: withMeeting_((user, p) => cancelMeeting_(user, p)),
  meetingQr: (user, p) => meetingQr_(user, p),
  checkIn: withMeeting_((user, p) => checkIn_(user, p)),
  setProxies: withMeeting_((user, p) => setProxies_(user, p)),
  setAttendance: withMeeting_((user, p) => setAttendance_(user, p)),
  saveMinute: withMeeting_((user, p) => saveMinute_(user, p)),
  deleteMinute: withMeeting_((user, p) => deleteMinute_(user, p)),
  addAttachment: withMeeting_((user, p) => addAttachment_(user, p)),
  removeAttachment: withMeeting_((user, p) => removeAttachment_(user, p)),
  meetingFile: (user, p) => meetingFile_(user, p),
  submitMeeting: withMeeting_((user, p) => submitMeeting_(user, p)),
  decideMeeting: withMeeting_((user, p) => decideMeeting_(user, p)),
  rebuildMeetingDoc: withMeeting_((user, p) => rebuildMeetingDoc_(user, p)),
  acceptPosition: (user, p) => acceptPosition_(user, p),
  adminVoidMeeting: withMeeting_((user, p) => adminVoidMeeting_(user, p)),

  // 機車格抽籤
  parking: (user, p) => parking_(user, p),
  startLottery: (user, p) => startLottery_(user, p),
  drawLot: (user, p) => drawLot_(user, p),
  closeLottery: (user, p) => closeLottery_(user, p),
  saveLotteryImage: (user, p) => saveLotteryImage_(user, p),
  enterLottery: (user, p) => enterLottery_(user, p),
  voidLottery: (user, p) => voidLottery_(user, p),
  requestSwap: (user, p) => requestSwap_(user, p),
  respondSwap: (user, p) => respondSwap_(user, p),
  cancelSwap: (user, p) => cancelSwap_(user, p),
  decideSwap: (user, p) => decideSwap_(user, p),
  setLot: (user, p) => setLot_(user, p),

  // 社區資訊
  info: (user) => info_(user),
  saveInfo: (user, p) => saveInfo_(user, p),
};

/** 會議的寫入動作：回應附上更新後的會議與列表，畫面不用再多讀一次 */
function withMeeting_(handler) {
  return (user, p) => {
    const out = handler(user, p);
    const id = out.id || p.id;
    try {
      const views = [
        { action: 'meeting', payload: { id: id }, data: meeting_(user, { id: id }) },
        { action: 'meetings', data: meetings_(user) },
      ];
      return Object.assign({}, out, { views: views });
    } catch (err) {
      if (!(err instanceof AppError)) console.error('附上會議內容失敗', err); // 資料已經寫入，畫面會自己重讀
      return out;
    }
  };
}

/** 向 LINE 驗證 LIFF ID token。驗證過的結果快取到 token 到期為止，快取的 key 是 token 的雜湊值 */
function verifyIdToken_(idToken) {
  if (!idToken) throw new AppError('unauthenticated', '請從 LINE 開啟此頁面');
  const cache = CacheService.getScriptCache();
  const key = 'token_' + hash_(idToken);
  const known = JSON.parse(cache.get(key) || 'null');
  if (known && known.exp > Date.now() / 1000) return { userId: known.userId, lineName: known.lineName };
  const res = UrlFetchApp.fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'post',
    payload: { id_token: idToken, client_id: props.getProperty('LINE_LOGIN_CHANNEL_ID') },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new AppError('unauthenticated', '登入已過期，請關閉後重新開啟');
  const claims = JSON.parse(res.getContentText());
  const user = { userId: claims.sub, lineName: claims.name || '' };
  const left = Math.floor(claims.exp - Date.now() / 1000);
  if (left > 0) cache.put(key, JSON.stringify(Object.assign({ exp: claims.exp }, user)), Math.min(left, 21600));
  return user;
}

function notifyError_(action, err) {
  console.error(action, err);
  const text = '系統錯誤\n動作：' + action + '\n' + String((err && err.stack) || err).slice(0, 800);
  const to = [props.getProperty('DEVELOPER_LINE_USER_ID')].concat(adminIds_());
  pushAll_(to, text);
}

function pushText_(to, text) {
  pushMany_([{ to: to, text: text }]);
}

/** 所有通知同時送出，不用一則一則等。通知失敗不影響已經完成的動作 */
function pushMany_(list) {
  const token = props.getProperty('CHANNEL_ACCESS_TOKEN');
  const requests = list
    .filter((x) => x.to)
    .map((x) => ({
      url: 'https://api.line.me/v2/bot/message/push',
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ to: x.to, messages: [{ type: 'text', text: x.text }] }),
      muteHttpExceptions: true,
    }));
  if (!token || !requests.length) return;
  try {
    UrlFetchApp.fetchAll(requests);
  } catch (err) {
    console.error('推播失敗', err);
  }
}

/** 同一則通知送給多人，每人只收一次 */
function pushAll_(userIds, text) {
  pushMany_([...new Set(userIds)].map((to) => ({ to: to, text: text })));
}

class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
