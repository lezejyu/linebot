/**
 * 樂澤居管委會系統 v2：GAS 後端（API）
 *
 * 部署：Apps Script 編輯器 → 部署 → 新增部署作業 → 網頁應用程式
 *   執行身分：我（社區公用 Google 帳號）／存取權：所有人
 *
 * 密鑰一律放在「專案設定 → 指令碼屬性」，不要寫進程式碼：
 *   LINE_LOGIN_CHANNEL_ID      LIFF 所在的 LINE Login channel ID（驗證 ID token 用）
 *   CHANNEL_ACCESS_TOKEN       Messaging API 的 channel access token（推播用）
 *   DEVELOPER_LINE_USER_ID     開發者的 userId（錯誤通知）
 */

const props = PropertiesService.getScriptProperties();

/** 前端用 text/plain 送 JSON：{ action, idToken, payload } */
function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, code: 'bad_request', message: '請求格式錯誤' });
  }

  try {
    const user = verifyIdToken_(body.idToken);
    const handler = ACTIONS[body.action];
    if (!handler) return json_({ ok: false, code: 'unknown_action', message: '未知的動作' });
    return json_({ ok: true, data: handler(user, body.payload || {}) });
  } catch (err) {
    if (err instanceof AppError) return json_({ ok: false, code: err.code, message: err.message });
    notifyError_(body.action, err);
    return json_({ ok: false, code: 'internal', message: '系統發生錯誤，已通知管理員' });
  }
}

/** 各功能在這裡註冊；每個 handler 收到的 user 都已經驗證過身分 */
const ACTIONS = {
  /** 測試用：回傳目前登入者的 LINE 身分 */
  whoami: (user) => ({ userId: user.userId, name: user.name }),
};

/** 向 LINE 驗證 LIFF ID token，回傳登入者的 userId */
function verifyIdToken_(idToken) {
  if (!idToken) throw new AppError('unauthenticated', '請從 LINE 開啟此頁面');
  const res = UrlFetchApp.fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'post',
    payload: { id_token: idToken, client_id: props.getProperty('LINE_LOGIN_CHANNEL_ID') },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new AppError('unauthenticated', '登入已過期，請重新開啟');
  const claims = JSON.parse(res.getContentText());
  return { userId: claims.sub, name: claims.name };
}

function notifyError_(action, err) {
  const to = props.getProperty('DEVELOPER_LINE_USER_ID');
  const token = props.getProperty('CHANNEL_ACCESS_TOKEN');
  console.error(action, err);
  if (!to || !token) return;
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({
      to: to,
      messages: [{ type: 'text', text: '系統錯誤\n動作：' + action + '\n' + String(err && err.stack || err).slice(0, 800) }],
    }),
    muteHttpExceptions: true,
  });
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
