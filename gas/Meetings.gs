/**
 * 會議：社區大會（general）與管委會內部會議（committee）
 *
 *   scheduled 已排定 → open 進行中（簽到、紀錄）→ review 定稿審核（鎖定編輯）→ final 已定稿
 *   三位委員都通過才定稿；任一位退回就回到 open，重新送審時全部重新表決。
 *   定稿後推播給所有住戶，並在背景產生 Google 文件與 PDF（約 1 分鐘）。
 */

const MEETING_TYPES = { general: '社區大會', committee: '管委會內部會議' };
const SECTIONS = { general: ['主席致詞', '議題決議', '臨時動議'], committee: ['討論', '結論'] };
const VOTE_SECTIONS = ['議題決議', '臨時動議'];
const QR_SECONDS = 30;
const QR_GRACE = 2; // 掃描後 LINE 開啟頁面需要時間，往前多接受 2 個時段（最長約 90 秒）
const MAX_ATTACHMENTS = 10;

/* ---------- 共用 ---------- */

function chineseNumber_(n) {
  const d = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (n < 10) return d[n];
  return (n < 20 ? '' : d[Math.floor(n / 10)]) + '十' + d[n % 10];
}

/** 社區大會每年自動編次數，已取消的次數可以再用 */
function meetingTitle_(type, date, meetings) {
  const roc = Number(date.slice(0, 4)) - 1911 + ' 年';
  if (type === 'committee') return roc + '管委會會議';
  const used = meetings.filter((m) => m.status !== 'cancelled').map((m) => m.title);
  const title = (n) => roc + '第' + chineseNumber_(n) + '次社區會議';
  let n = 1;
  while (used.indexOf(title(n)) >= 0) n++;
  return title(n);
}

function getMeeting_(id, table) {
  const row = (table || table_('meetings')).rows.find((m) => m.id === id);
  if (!row) throw new AppError('not_found', '找不到這場會議');
  return row;
}

const recordersOf_ = (row) => row.recorders.split(',').filter(Boolean);

/** 這個人在這場會議能做什麼 */
function meetingRole_(user, row) {
  const mine = activePositions_(user.userId);
  const chair = mine.indexOf('主任委員') >= 0;
  return { chair: chair, committee: mine.length > 0, positions: mine, recorder: chair || recordersOf_(row).indexOf(user.userId) >= 0 };
}

function requireChair_(user) {
  return requirePosition_(user, ['主任委員']);
}

function requireRecorder_(user, row) {
  const m = requireMember_(user);
  if (!meetingRole_(user, row).recorder) throw new AppError('forbidden', '只有主委或這場會議的紀錄人可以進行這個操作');
  return m;
}

function requireMeetingStatus_(row, allowed, message) {
  if (allowed.indexOf(row.status) < 0) throw new AppError('conflict', message || '會議狀態已經改變，請重新整理');
}

function cleanMeetingDate_(v) {
  const s = String(v || '');
  const d = new Date(s + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new AppError('bad_request', '請選擇會議日期');
  return s;
}

function cleanTime_(v) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''))) throw new AppError('bad_request', '請選擇會議時間');
  return String(v);
}

function cleanRecorders_(list, members) {
  const ids = [...new Set(Array.isArray(list) ? list.map(String) : [])];
  if (ids.some((id) => !activeMember_(id, members))) throw new AppError('bad_request', '紀錄人必須是已登記的住戶');
  return ids.join(',');
}

const everyone_ = () => table_('members').rows.filter((m) => !m.left_at).map((m) => m.user_id);
const committee_ = () => POSITIONS.map(holder_);
const meetingLink_ = (id) => '\n' + LIFF_URL + '?go=meetings/' + id;

/** 社區大會通知所有住戶，內部會議只通知委員與紀錄人 */
const meetingAudience_ = (row) => (row.type === 'general' ? everyone_() : committee_().concat(recordersOf_(row)));
const meetingWhen_ = (row) => row.title + '\n' + row.date.replace(/-/g, '/') + ' ' + row.time + '\n' + row.place;

/* ---------- 讀取 ---------- */

function attendanceOf_(id) {
  return table_('attendance').rows.filter((a) => a.meeting_id === id && !a.removed_at);
}

/** 目前這一輪審核中，每個職位的決定 */
function approvalsOf_(row) {
  const rows = table_('approvals').rows.filter((a) => a.meeting_id === row.id && a.round === row.round);
  return POSITIONS.map((position) => {
    const a = rows.find((r) => r.position === position);
    return { position: position, decision: a ? a.decision : '', name: a ? a.name : '', reason: a ? a.reason : '' };
  });
}

/** 已定稿但還沒就任的職位 */
function pendingOffices_(userId) {
  const minutes = table_('minutes').rows.filter((m) => m.kind === 'rotation' && !m.deleted_at);
  const finals = table_('meetings').rows.filter((m) => m.status === 'final').sort((a, b) => (a.finalized_at < b.finalized_at ? 1 : -1));
  const latest = finals.find((m) => minutes.some((x) => x.meeting_id === m.id));
  if (!latest) return [];
  const data = JSON.parse(minutes.find((x) => x.meeting_id === latest.id).data);
  // 定稿後已經有人就任（或管理員改派）的職位不再出現
  const settled = table_('positions').rows.filter((p) => p.since > latest.finalized_at).map((p) => p.position);
  return POSITIONS.filter((p) => data[p] === userId && settled.indexOf(p) < 0 && holder_(p) !== userId).map((p) => ({ meetingId: latest.id, position: p }));
}

function meetingSummary_(row) {
  return { id: row.id, type: row.type, title: row.title, date: row.date, time: row.time, place: row.place, status: row.status };
}

function meetings_(user) {
  requireMember_(user);
  const mine = activePositions_(user.userId);
  const rows = table_('meetings').rows.filter((m) => m.status !== 'cancelled');
  const waiting = (m) => m.status === 'review' && approvalsOf_(m).some((a) => mine.indexOf(a.position) >= 0 && !a.decision);
  return {
    canCreate: mine.indexOf('主任委員') >= 0,
    offices: pendingOffices_(user.userId),
    rows: rows
      .sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1))
      .map((m) => Object.assign(meetingSummary_(m), { needsMe: waiting(m) })),
  };
}

function meeting_(user, p) {
  const me = requireMember_(user);
  const row = getMeeting_(p.id);
  const role = meetingRole_(user, row);
  // 定稿前只有委員和紀錄人看得到紀錄內容
  const canRead = row.status === 'final' || role.committee || role.recorder;
  const members = table_('members').rows;
  const nameOf = (id) => {
    const m = members.filter((x) => x.user_id === id).pop();
    return m ? { userId: id, unit: m.unit, name: m.name } : null;
  };
  const attendance = attendanceOf_(row.id);
  const approvals = row.status === 'review' || row.status === 'final' ? approvalsOf_(row) : [];
  const lastReturn = table_('approvals').rows.filter((a) => a.meeting_id === row.id && a.decision === 'returned').pop();
  const editable = role.recorder && row.status === 'open';
  return Object.assign(meetingSummary_(row), {
    agenda: row.agenda,
    nextMeeting: canRead ? row.next_meeting : '',
    sections: SECTIONS[row.type],
    recorders: recordersOf_(row).map(nameOf).filter(Boolean),
    attendance: attendance.map((a) => ({ unit: a.unit, userId: a.user_id, name: a.name, proxyBy: a.proxy_by, method: a.method })),
    minutes: canRead
      ? table_('minutes')
          .rows.filter((m) => m.meeting_id === row.id && !m.deleted_at)
          .map((m) => ({
            id: m.id, section: m.section, group: m.topic, content: m.content, kind: m.kind,
            yes: m.yes === '' ? null : Number(m.yes), no: m.no === '' ? null : Number(m.no),
            author: m.author_name, canEdit: editable && m.kind !== 'lottery' && (role.chair || m.author_id === user.userId),
            rotation: m.kind === 'rotation' ? rotationView_(m, nameOf) : [],
          }))
      : [],
    attachments: canRead ? attachmentsOf_(row.id).map((a) => ({ id: a.id, name: a.name, mime: a.mime, canRemove: editable && (role.chair || a.user_id === user.userId) })) : [],
    approvals: role.committee || row.status === 'final' ? approvals : [],
    returned: row.status === 'open' && lastReturn && (role.committee || role.recorder) ? { position: lastReturn.position, reason: lastReturn.reason } : null,
    lottery: (table_('lotteries').rows.find((l) => l.meeting_id === row.id && l.status !== 'void') || {}).status || '',
    hasPdf: row.status === 'final' && !!row.pdf_id,
    pdfPending: docPending_(row),
    // 給主委選紀錄人、給紀錄人代勾出席用
    people: role.recorder ? members.filter((m) => !m.left_at).map((m) => ({ userId: m.user_id, unit: m.unit, name: m.name })).sort((a, b) => (a.unit < b.unit ? -1 : 1)) : [],
    me: { unit: me.unit, checkedIn: attendance.some((a) => a.user_id === user.userId && !a.proxy_by) },
    can: {
      manage: role.chair && ['scheduled', 'open'].indexOf(row.status) >= 0,
      record: editable,
      decide: approvals.some((a) => role.positions.indexOf(a.position) >= 0 && !a.decision) && row.status === 'review',
      rebuild: role.chair && row.status === 'final' && !row.pdf_id && !docPending_(row),
      void: isAdmin_(user.userId),
    },
  });
}

/** 剛定稿的 5 分鐘內，文件還在背景產生 */
function docPending_(row) {
  return row.status === 'final' && !row.pdf_id && Date.now() - Date.parse(row.finalized_at) < 3e5;
}

function rotationView_(minute, nameOf) {
  const data = JSON.parse(minute.data);
  return POSITIONS.map((position) => {
    const m = nameOf(data[position]);
    return { position: position, userId: data[position], unit: m ? m.unit : '', name: m ? m.name : '' };
  });
}

/* ---------- 建立與進行 ---------- */

/** 主委選紀錄人用的住戶名單 */
function meetingPeople_(user) {
  requireChair_(user);
  return table_('members').rows.filter((m) => !m.left_at).map((m) => ({ userId: m.user_id, unit: m.unit, name: m.name })).sort((a, b) => (a.unit < b.unit ? -1 : 1));
}

function meetingInput_(p) {
  return {
    date: cleanMeetingDate_(p.date),
    time: cleanTime_(p.time),
    place: cleanText_(p.place, 60, '請填寫會議地點'),
    agenda: cleanText_(p.agenda, 1000, ''),
    recorders: cleanRecorders_(p.recorders),
  };
}

function createMeeting_(user, p) {
  requireChair_(user);
  if (!MEETING_TYPES[p.type]) throw new AppError('bad_request', '請選擇會議類型');
  const input = meetingInput_(p);
  if (input.date < today_()) throw new AppError('bad_request', '會議日期不能是過去');
  const key = requestKey_(user, p.requestId);
  const out = withLock_(() => {
    const done = sentBefore_(key);
    if (done) return { id: done, repeated: true };
    const meetings = table_('meetings');
    const id = nextId_('MT');
    const title = meetingTitle_(p.type, input.date, meetings.rows);
    meetings.append(Object.assign({ id: id, type: p.type, title: title, status: 'scheduled', round: '1', qr_secret: randomCode_(24), created_by: user.userId, created_at: now_() }, input));
    audit_(user.userId, 'create_meeting', id, { title: title, date: input.date });
    markSent_(key, id);
    return { id: id, title: title };
  });
  if (!out.repeated) {
    const row = getMeeting_(out.id);
    pushAll_(meetingAudience_(row), '開會通知\n' + meetingWhen_(row) + meetingLink_(out.id));
  }
  return { id: out.id };
}

/** 開始前可改全部，改時間或地點會再通知一次；進行中只能改紀錄人 */
function updateMeeting_(user, p) {
  let notice = null;
  const out = withLock_(() => {
    const meetings = table_('meetings');
    const row = getMeeting_(p.id, meetings);
    requireChair_(user);
    requireMeetingStatus_(row, ['scheduled', 'open']);
    const changes = row.status === 'scheduled' ? meetingInput_(p) : { recorders: cleanRecorders_(p.recorders) };
    const before = { date: row.date, time: row.time, place: row.place, recorders: row.recorders };
    if (changes.date) {
      if (changes.date !== row.date && changes.date < today_()) throw new AppError('bad_request', '會議日期不能是過去');
      if (changes.date.slice(0, 4) !== row.date.slice(0, 4)) changes.title = meetingTitle_(row.type, changes.date, meetings.rows);
      if (['date', 'time', 'place'].some((k) => changes[k] !== row[k])) notice = row;
    }
    meetings.update(row, changes);
    audit_(user.userId, 'update_meeting', row.id, { before: before, after: changes });
    return { id: row.id };
  });
  if (notice) pushAll_(meetingAudience_(notice), '開會時間或地點變更\n' + meetingWhen_(notice) + meetingLink_(notice.id));
  return out;
}

function setNextMeeting_(user, p) {
  const text = cleanText_(p.text, 100, '');
  return withLock_(() => {
    const meetings = table_('meetings');
    const row = getMeeting_(p.id, meetings);
    requireRecorder_(user, row);
    requireMeetingStatus_(row, ['open']);
    meetings.update(row, { next_meeting: text });
    return { id: row.id };
  });
}

function startMeeting_(user, p) {
  requireChair_(user);
  return moveMeeting_(user, p.id, ['scheduled'], 'open', {});
}

function cancelMeeting_(user, p) {
  requireChair_(user);
  const out = moveMeeting_(user, p.id, ['scheduled'], 'cancelled', {});
  const row = getMeeting_(p.id);
  const text = '會議取消\n' + row.title + '\n原訂 ' + row.date.replace(/-/g, '/') + ' ' + row.time;
  pushAll_(meetingAudience_(row), text);
  return out;
}

/** 系統管理員清除測試會議：整場隱藏，連同當場的抽籤作廢。資料與稽核紀錄保留，不發通知 */
function adminVoidMeeting_(user, p) {
  if (!isAdmin_(user.userId)) throw new AppError('forbidden', '只有系統管理員可以刪除會議');
  const reason = cleanText_(p.reason, 200, '請填寫刪除理由');
  return withLock_(() => {
    const meetings = table_('meetings');
    const row = getMeeting_(p.id, meetings);
    table_('lotteries').rows.filter((l) => l.meeting_id === row.id && l.status !== 'void').forEach((l) => voidLotteryRow_(user, l.id, reason));
    audit_(user.userId, 'void_meeting', row.id, { before: row.status, reason: reason });
    meetings.update(row, { status: 'cancelled' });
    return { id: row.id };
  });
}

function moveMeeting_(user, id, from, to, extra) {
  return withLock_(() => {
    const meetings = table_('meetings');
    const row = getMeeting_(id, meetings);
    requireMeetingStatus_(row, from);
    const before = row.status;
    meetings.update(row, Object.assign({ status: to }, extra));
    audit_(user.userId, 'meeting_status', id, { before: before, after: to });
    return { id: id, status: to };
  });
}

/* ---------- 簽到 ---------- */

function qrToken_(row, step) {
  return hash_(row.qr_secret + '|' + step).slice(0, 12);
}

/** 投影用的 QR Code，每 30 秒更換 */
function meetingQr_(user, p) {
  const row = getMeeting_(p.id);
  requireRecorder_(user, row);
  requireMeetingStatus_(row, ['open'], '會議開始後才能簽到');
  const step = Math.floor(Date.now() / 1000 / QR_SECONDS);
  return { url: LIFF_URL + '?go=meetings/' + row.id + '/checkin/' + qrToken_(row, step), refreshIn: (step + 1) * QR_SECONDS - Math.floor(Date.now() / 1000), present: attendanceOf_(row.id).length };
}

/** 社區大會每戶一筆；內部會議每人一筆 */
function putAttendance_(table, row, entry) {
  const same = (a) => a.meeting_id === row.id && !a.removed_at && (row.type === 'general' ? a.unit === entry.unit : a.user_id === entry.user_id);
  table.rows.filter(same).forEach((a) => table.update(a, { removed_at: now_() }));
  table.append(Object.assign({ meeting_id: row.id, created_at: now_() }, entry));
}

function checkIn_(user, p) {
  const m = requireMember_(user);
  return withLock_(() => {
    const row = getMeeting_(p.id);
    requireMeetingStatus_(row, ['open'], '目前不是簽到時間');
    if (row.type === 'committee' && !meetingRole_(user, row).committee && !meetingRole_(user, row).recorder) throw new AppError('forbidden', '這是管委會內部會議');
    const step = Math.floor(Date.now() / 1000 / QR_SECONDS);
    let valid = false;
    for (let i = 0; i <= QR_GRACE; i++) valid = valid || qrToken_(row, step - i) === p.token;
    if (!valid) throw new AppError('expired', 'QR Code 已過期，請重新掃描現場的 QR Code');
    const table = table_('attendance');
    // 同一戶已有人親自簽到時不重複計算；原本由別戶代理的，改為親自出席
    const here = table.rows.find((a) => a.meeting_id === row.id && !a.removed_at && !a.proxy_by && (row.type === 'general' ? a.unit === m.unit : a.user_id === user.userId));
    if (!here) {
      putAttendance_(table, row, { unit: m.unit, user_id: user.userId, name: m.name, method: 'qr' });
      audit_(user.userId, 'check_in', row.id, { unit: m.unit });
    }
    return { id: row.id, unit: m.unit, already: !!here };
  });
}

/** 已簽到的人登記代理哪些戶；傳入完整清單，沒列到的就取消代理 */
function setProxies_(user, p) {
  const m = requireMember_(user);
  const units = [...new Set(Array.isArray(p.units) ? p.units : [])].filter((u) => UNITS.indexOf(u) >= 0 && u !== m.unit);
  return withLock_(() => {
    const row = getMeeting_(p.id);
    requireMeetingStatus_(row, ['open'], '目前不是簽到時間');
    if (row.type !== 'general') throw new AppError('bad_request', '內部會議不能代理');
    const table = table_('attendance');
    const active = table.rows.filter((a) => a.meeting_id === row.id && !a.removed_at);
    if (!active.some((a) => a.unit === m.unit && !a.proxy_by)) throw new AppError('forbidden', '請先掃描 QR Code 簽到');
    const taken = units.filter((u) => active.some((a) => a.unit === u && a.proxy_by !== m.unit));
    if (taken.length) throw new AppError('conflict', taken.join('、') + ' 已經出席或由其他戶代理');
    active.filter((a) => a.proxy_by === m.unit && units.indexOf(a.unit) < 0).forEach((a) => table.update(a, { removed_at: now_() }));
    units.filter((u) => !active.some((a) => a.unit === u)).forEach((u) => putAttendance_(table, row, { unit: u, user_id: user.userId, name: m.name, proxy_by: m.unit, method: 'qr' }));
    audit_(user.userId, 'set_proxies', row.id, { unit: m.unit, proxies: units });
    return { units: units };
  });
}

/** 紀錄人代為勾選或取消。社區大會用 unit（可附 proxyBy），內部會議用 userId */
function setAttendance_(user, p) {
  return withLock_(() => {
    const row = getMeeting_(p.id);
    requireRecorder_(user, row);
    requireMeetingStatus_(row, ['open']);
    const table = table_('attendance');
    const target = row.type === 'committee' ? activeMember_(p.userId) : null;
    if (row.type === 'committee' && !target) throw new AppError('bad_request', '找不到這位住戶');
    const unit = target ? target.unit : oneOf_(p.unit, UNITS, '戶別不正確');
    const active = table.rows.filter((a) => a.meeting_id === row.id && !a.removed_at);
    if (p.present) {
      const proxyBy = row.type === 'general' && p.proxyBy ? oneOf_(p.proxyBy, UNITS, '戶別不正確') : '';
      if (proxyBy && !active.some((a) => a.unit === proxyBy && !a.proxy_by)) throw new AppError('bad_request', '代理的那一戶必須親自出席');
      if (proxyBy && active.some((a) => a.proxy_by === unit)) throw new AppError('bad_request', unit + ' 正在代理其他戶，請先取消');
      const head = target || activeMember_((table_('households').rows.find((h) => h.unit === unit) || {}).head_user_id);
      putAttendance_(table, row, { unit: unit, user_id: head ? head.user_id : '', name: head ? head.name : '', proxy_by: proxyBy, method: 'manual' });
    } else {
      // 取消某戶時，它代理的戶也一起取消
      active.filter((a) => (target ? a.user_id === target.user_id : a.unit === unit || a.proxy_by === unit)).forEach((a) => table.update(a, { removed_at: now_() }));
    }
    audit_(user.userId, 'set_attendance', row.id, { unit: unit, present: !!p.present, proxyBy: p.proxyBy || undefined });
    return { id: row.id };
  });
}

/* ---------- 紀錄與附件 ---------- */

function saveMinute_(user, p) {
  return withLock_(() => {
    const row = getMeeting_(p.id);
    const m = requireRecorder_(user, row);
    requireMeetingStatus_(row, ['open'], '會議不在進行中，不能修改紀錄');
    const table = table_('minutes');
    const old = p.minuteId ? editableMinute_(user, row, table, p.minuteId) : null;
    const rotation = p.rotation ? cleanRotation_(row, p.rotation) : null;
    if (rotation && table.rows.some((x) => x.meeting_id === row.id && x.kind === 'rotation' && !x.deleted_at && x !== old)) throw new AppError('duplicate', '這場會議已經有「管委會輪替」項目');
    const section = rotation ? '議題決議' : oneOf_(p.section, SECTIONS[row.type], '請選擇程序');
    const votes = (v) => {
      if (row.type !== 'general' || VOTE_SECTIONS.indexOf(section) < 0 || v === null || v === undefined || v === '') return '';
      if (!/^\d{1,2}$/.test(String(v)) || Number(v) > UNITS.length) throw new AppError('bad_request', '票數必須是 0 到 ' + UNITS.length);
      return Number(v);
    };
    const yes = votes(p.yes);
    const no = votes(p.no);
    if (Number(yes) + Number(no) > UNITS.length) throw new AppError('bad_request', '同意加不同意不能超過 ' + UNITS.length + ' 票');
    const values = {
      section: section, topic: cleanText_(p.group, 40, ''), content: cleanText_(p.content, 2000, rotation ? '' : '請填寫內容'),
      yes: yes, no: no, kind: rotation ? 'rotation' : '', data: rotation ? JSON.stringify(rotation) : '', updated_at: now_(),
    };
    if (old) table.update(old, values);
    else table.append(Object.assign({ id: Utilities.getUuid(), meeting_id: row.id, author_id: user.userId, author_name: m.name, created_at: now_() }, values));
    audit_(user.userId, old ? 'edit_minute' : 'add_minute', row.id, { minute: old ? old.id : undefined, section: section });
    return { id: row.id };
  });
}

/** 紀錄人只能改自己寫的，主委可以改全部 */
function editableMinute_(user, row, table, minuteId) {
  const x = table.rows.find((r) => r.id === minuteId && r.meeting_id === row.id && !r.deleted_at);
  if (!x) throw new AppError('not_found', '找不到這一條紀錄');
  if (x.kind === 'lottery') throw new AppError('forbidden', '抽籤結果由系統產生，不能修改');
  if (x.author_id !== user.userId && !meetingRole_(user, row).chair) throw new AppError('forbidden', '只能修改自己寫的紀錄');
  return x;
}

function deleteMinute_(user, p) {
  return withLock_(() => {
    const row = getMeeting_(p.id);
    requireRecorder_(user, row);
    requireMeetingStatus_(row, ['open'], '會議不在進行中，不能修改紀錄');
    const table = table_('minutes');
    table.update(editableMinute_(user, row, table, p.minuteId), { deleted_at: now_() });
    audit_(user.userId, 'delete_minute', row.id, { minute: p.minuteId });
    return { id: row.id };
  });
}

function cleanRotation_(row, input) {
  if (row.type !== 'general') throw new AppError('bad_request', '管委會輪替只能在社區大會進行');
  const out = {};
  POSITIONS.forEach((p) => {
    if (!activeMember_(input[p])) throw new AppError('bad_request', '請為' + p + '選擇已登記的住戶');
    out[p] = input[p];
  });
  if (new Set(Object.values(out)).size < POSITIONS.length) throw new AppError('bad_request', '三個職位要由不同的人擔任');
  return out;
}

const attachmentsOf_ = (id) => table_('attachments').rows.filter((a) => a.meeting_id === id && !a.removed_at);

function addAttachment_(user, p) {
  const files = cleanReceipts_([p.file]);
  const name = cleanText_(p.name, 80, '附件');
  const check = () => {
    const row = getMeeting_(p.id);
    requireRecorder_(user, row);
    requireMeetingStatus_(row, ['open'], '會議不在進行中，不能新增附件');
    if (attachmentsOf_(row.id).length >= MAX_ATTACHMENTS) throw new AppError('bad_request', '附件最多 ' + MAX_ATTACHMENTS + ' 個');
    return row;
  };
  const folder = withLock_(() => meetingFolder_(check()));
  const file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(files[0].data), files[0].mime, name));
  return withLock_(() => {
    const row = check();
    table_('attachments').append({ id: Utilities.getUuid(), meeting_id: row.id, file_id: file.getId(), name: name, mime: files[0].mime, user_id: user.userId, created_at: now_() });
    audit_(user.userId, 'add_attachment', row.id, { name: name });
    return { id: row.id };
  });
}

function removeAttachment_(user, p) {
  return withLock_(() => {
    const row = getMeeting_(p.id);
    requireRecorder_(user, row);
    requireMeetingStatus_(row, ['open'], '會議不在進行中，不能修改附件');
    const table = table_('attachments');
    const a = table.rows.find((x) => x.id === p.attachmentId && x.meeting_id === row.id && !x.removed_at);
    if (!a) throw new AppError('not_found', '找不到這個附件');
    if (a.user_id !== user.userId && !meetingRole_(user, row).chair) throw new AppError('forbidden', '只能移除自己上傳的附件');
    table.update(a, { removed_at: now_() });
    audit_(user.userId, 'remove_attachment', row.id, { name: a.name });
    return { id: row.id };
  });
}

/** 下載附件；attachmentId 為 pdf 時下載定稿的會議紀錄 */
function meetingFile_(user, p) {
  requireMember_(user);
  const row = getMeeting_(p.id);
  const role = meetingRole_(user, row);
  if (row.status !== 'final' && !role.committee && !role.recorder) throw new AppError('forbidden', '會議紀錄定稿後才會公開');
  const f = p.attachmentId === 'pdf' ? row.status === 'final' && row.pdf_id && { file_id: row.pdf_id, name: row.title + '.pdf', mime: 'application/pdf' } : attachmentsOf_(row.id).find((a) => a.id === p.attachmentId);
  if (!f) throw new AppError('not_found', '找不到這個檔案');
  return { name: f.name, mime: f.mime, data: Utilities.base64Encode(DriveApp.getFileById(f.file_id).getBlob().getBytes()) };
}

/** 每場會議一個資料夾，只有社區帳號看得到 */
function meetingFolder_(row) {
  if (row.folder_id) return DriveApp.getFolderById(row.folder_id);
  const folder = DriveApp.getFolderById(props.getProperty('MEETING_FOLDER_ID')).createFolder(row.date + ' ' + row.title);
  const meetings = table_('meetings');
  meetings.update(getMeeting_(row.id, meetings), { folder_id: folder.getId() });
  return folder;
}

/* ---------- 定稿 ---------- */

function submitMeeting_(user, p) {
  requireChair_(user);
  const vacant = POSITIONS.filter((x) => !activeMember_(holder_(x)));
  if (vacant.length) throw new AppError('conflict', '尚未指定' + vacant.join('、') + '，無法送出審核');
  const row = getMeeting_(p.id);
  if (!table_('minutes').rows.some((m) => m.meeting_id === row.id && !m.deleted_at)) throw new AppError('bad_request', '還沒有任何會議紀錄');
  if (table_('lotteries').rows.some((l) => l.meeting_id === row.id && l.status === 'open')) throw new AppError('conflict', '機車格抽籤還沒結束');
  if (!attendanceOf_(row.id).length) throw new AppError('bad_request', '還沒有出席紀錄');
  const out = moveMeeting_(user, p.id, ['open'], 'review', { submitted_at: now_() });
  pushAll_(committee_(), '會議紀錄待審核\n' + row.title + meetingLink_(row.id));
  return out;
}

/** 以職位表決；同一人兼任時一次代表所有職位 */
function decideMeeting_(user, p) {
  const m = requireCommittee_(user);
  const reason = p.approve ? '' : cleanText_(p.reason, 200, '請填寫退回理由');
  const result = withLock_(() => {
    const meetings = table_('meetings');
    const row = getMeeting_(p.id, meetings);
    requireMeetingStatus_(row, ['review']);
    const mine = activePositions_(user.userId);
    const open = approvalsOf_(row).filter((a) => !a.decision && mine.indexOf(a.position) >= 0);
    if (!open.length) throw new AppError('conflict', '你已經審核過了');
    const table = table_('approvals');
    open.forEach((a) => table.append({ meeting_id: row.id, round: row.round, position: a.position, user_id: user.userId, name: m.name, decision: p.approve ? 'approved' : 'returned', reason: reason, created_at: now_() }));
    audit_(user.userId, 'decide_meeting', row.id, { approve: !!p.approve, reason: reason || undefined });
    let status = 'review';
    if (!p.approve) status = 'open';
    else if (approvalsOf_(row).every((a) => a.decision === 'approved')) status = 'final';
    if (status === 'open') meetings.update(row, { status: 'open', round: Number(row.round) + 1, submitted_at: '' });
    if (status === 'final') meetings.update(row, { status: 'final', finalized_at: now_() });
    return { row: row, status: status };
  });
  const row = result.row;
  if (result.status === 'open') pushAll_(committee_().concat(recordersOf_(row)), '會議紀錄被退回，請查看理由\n' + row.title + meetingLink_(row.id));
  if (result.status === 'final') {
    const notices = [...new Set(everyone_())].map((to) => ({ to: to, text: '會議紀錄已定稿\n' + row.title + meetingLink_(row.id) }));
    const minute = table_('minutes').rows.find((x) => x.meeting_id === row.id && x.kind === 'rotation' && !x.deleted_at);
    if (minute) {
      const data = JSON.parse(minute.data);
      POSITIONS.filter((x) => holder_(x) !== data[x]).forEach((x) => notices.push({ to: data[x], text: '你已當選' + x + '，請開啟連結按「就任」' + meetingLink_(row.id) }));
    }
    pushMany_(notices);
    scheduleDocs_();
  }
  return { id: row.id, status: result.status };
}

/** 新任委員就任：前一任的權限同時移除 */
function acceptPosition_(user, p) {
  requireMember_(user);
  return withLock_(() => {
    if (!pendingOffices_(user.userId).some((o) => o.meetingId === p.id && o.position === p.position)) throw new AppError('conflict', '沒有待就任的職位，請重新整理');
    assignPosition_(user.userId, p.position, activeMember_(user.userId), 'accept_position');
    return getMe_(user);
  });
}

/* ---------- 產生文件 ---------- */

/** 產生文件要十幾秒，改由觸發器在背景執行，審核的人不用等 */
function scheduleDocs_() {
  try {
    ScriptApp.newTrigger('buildPendingDocs').timeBased().after(1000).create();
  } catch (err) {
    notifyError_('scheduleDocs', err);
    buildPendingDocs();
  }
}

/** 由觸發器執行：替已定稿但還沒有文件的會議產生文件。失敗時每日工作會再試，主委也能手動重新產生 */
function buildPendingDocs() {
  beginRequest_();
  // 先移除觸發器再讀資料，這段期間新定稿的會議會有自己的觸發器
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'buildPendingDocs').forEach((t) => ScriptApp.deleteTrigger(t));
  const recent = new Date(Date.now() - 7 * 864e5).toISOString();
  table_('meetings').rows.filter((m) => m.status === 'final' && !m.pdf_id && m.finalized_at > recent).forEach((m) => {
    try {
      buildMeetingDoc_(m.id);
    } catch (err) {
      notifyError_('buildMeetingDoc', err);
    }
  });
}

function rebuildMeetingDoc_(user, p) {
  requireChair_(user);
  requireMeetingStatus_(getMeeting_(p.id), ['final']);
  buildMeetingDoc_(p.id);
  return { id: p.id };
}

/** 出席文字：社區大會「2-3（代 5-2、5-3）」，內部會議「姓名（戶別）」 */
function attendanceText_(row, attendance) {
  if (row.type === 'committee') {
    const recorders = recordersOf_(row);
    return attendance.map((a) => a.name + '（' + a.unit + '）' + (recorders.indexOf(a.user_id) >= 0 ? '（紀錄）' : '')).join('、');
  }
  return attendance
    .filter((a) => !a.proxy_by)
    .sort((a, b) => (a.unit < b.unit ? -1 : 1))
    .map((a) => {
      const proxies = attendance.filter((x) => x.proxy_by === a.unit).map((x) => x.unit).sort();
      return a.unit + (proxies.length ? '（代 ' + proxies.join('、') + '）' : '');
    })
    .join('、');
}

function buildMeetingDoc_(id) {
  const row = getMeeting_(id);
  const members = table_('members').rows;
  const nameOf = (uid) => {
    const m = members.filter((x) => x.user_id === uid).pop();
    return m ? { unit: m.unit, name: m.name } : null;
  };
  const label = (uid) => {
    const m = nameOf(uid);
    return m ? m.name + '（' + m.unit + '）' : '';
  };
  const attendance = attendanceOf_(id);
  const minutes = table_('minutes').rows.filter((m) => m.meeting_id === id && !m.deleted_at);
  const attachments = attachmentsOf_(id);
  const approvals = approvalsOf_(row);

  const doc = DocumentApp.create(row.title);
  const body = doc.getBody();
  const H = DocumentApp.ParagraphHeading;
  body.appendParagraph(row.title).setHeading(H.TITLE);
  body.appendParagraph('時間：' + row.date.replace(/-/g, '/') + ' ' + row.time);
  body.appendParagraph('地點：' + row.place);
  const chair = approvals.find((a) => a.position === '主任委員');
  body.appendParagraph('主席：' + (chair ? chair.name : ''));
  if (row.recorders) body.appendParagraph('紀錄：' + recordersOf_(row).map(label).join('、'));
  body.appendParagraph('出席：' + attendanceText_(row, attendance) + (row.type === 'general' ? '，共 ' + attendance.length + ' 戶' : ''));
  SECTIONS[row.type].forEach((section) => {
    const rows = minutes.filter((m) => m.section === section);
    body.appendParagraph(section).setHeading(H.HEADING1);
    if (!rows.length) body.appendParagraph('無');
    [...new Set(rows.map((m) => m.topic))].forEach((topic) => {
      if (topic) body.appendParagraph(topic).setHeading(H.HEADING2);
      rows
        .filter((m) => m.topic === topic)
        .forEach((m, i) => {
          const parts = [m.content];
          if (m.kind === 'rotation') parts.unshift('管委會輪替：' + rotationView_(m, nameOf).map((r) => r.position + ' ' + r.name + '（' + r.unit + '）').join('、'));
          if (m.yes !== '' || m.no !== '') parts.push('表決：同意 ' + (m.yes || 0) + ' 票、不同意 ' + (m.no || 0) + ' 票');
          body.appendParagraph(i + 1 + '. ' + parts.filter(Boolean).join('\n'));
        });
    });
  });
  if (row.type === 'general') {
    body.appendParagraph('下次會議時間').setHeading(H.HEADING1);
    body.appendParagraph(row.next_meeting || '另行通知');
  }
  body.appendParagraph('定稿').setHeading(H.HEADING1);
  body.appendParagraph(approvals.map((a) => a.position + ' ' + a.name + ' 已通過').join('、'));
  if (attachments.length) {
    body.appendParagraph('附件').setHeading(H.HEADING1);
    attachments.forEach((a, i) => {
      body.appendParagraph('附件 ' + (i + 1) + '：' + a.name);
      if (!/^image\/(jpeg|png)$/.test(a.mime)) return; // PDF 無法嵌入，留在同一個資料夾
      const image = body.appendImage(DriveApp.getFileById(a.file_id).getBlob());
      const scale = Math.min(1, 450 / image.getWidth(), 600 / image.getHeight());
      image.setWidth(Math.round(image.getWidth() * scale)).setHeight(Math.round(image.getHeight() * scale));
    });
  }
  doc.saveAndClose();

  const folder = withLock_(() => meetingFolder_(row));
  const docFile = DriveApp.getFileById(doc.getId());
  docFile.moveTo(folder);
  const pdf = folder.createFile(docFile.getAs('application/pdf').setName(row.title + '.pdf'));
  withLock_(() => {
    const meetings = table_('meetings');
    meetings.update(getMeeting_(id, meetings), { doc_id: doc.getId(), pdf_id: pdf.getId() });
    audit_('system', 'build_meeting_doc', id, { doc: doc.getId(), pdf: pdf.getId() });
  });
}

/* ---------- 每日提醒 ---------- */

/** 送審超過 3 天，每天提醒還沒審核的委員；會後第 10 天仍未定稿，通知主委 */
function meetingReminders_() {
  const today = today_();
  const daysSince = (date) => Math.round((Date.parse(today) - Date.parse(date)) / 864e5);
  table_('meetings').rows.filter((m) => m.status === 'open' || m.status === 'review').forEach((m) => {
    if (m.status === 'review' && daysSince(m.submitted_at.slice(0, 10)) > 3) {
      pushAll_(approvalsOf_(m).filter((a) => !a.decision).map((a) => holder_(a.position)), '提醒：會議紀錄還沒審核\n' + m.title + meetingLink_(m.id));
    }
    if (daysSince(m.date) === 10) {
      pushAll_([holder_('主任委員')], '會議紀錄尚未定稿\n' + m.title + '\n會後 15 天內要送達住戶，還剩 5 天。' + meetingLink_(m.id));
    }
  });
}
