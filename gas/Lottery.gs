/**
 * 機車格抽籤：每年在社區大會現場抽一次，12 戶各抽 1 支籤，每支籤對應 2 個機車格。
 *
 *   抽籤 open 進行中 → closed 已結束（void 作廢，只有系統管理員可以做）
 *   draws 只新增不修改：每一戶最後一筆就是目前的籤號，交換與主委修改也是新增一筆。
 *   交換 asked 等對方同意 → agreed 等主委核准 → approved（或 declined、rejected、cancelled）
 */

/** 籤號對應的機車格（沒有 4、14、24 號）。src/lib/lottery.ts 有同一份，用來畫車位圖 */
const LOTS = [[1, 18], [2, 3], [5, 6], [7, 8], [9, 10], [11, 12], [13, 15], [16, 17], [19, 20], [21, 22], [23, 25], [26, 27]];
const ACTIVE_SWAP = ['asked', 'agreed'];

/* ---------- 共用 ---------- */

/** 0 到 n-1 的均勻亂數 */
function randomInt_(n) {
  const limit = 65536 - (65536 % n); // 超過的值丟掉重抽，避免取餘數造成的偏差
  for (;;) {
    const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid());
    const v = (b[0] & 0xff) * 256 + (b[1] & 0xff);
    if (v < limit) return v % n;
  }
}

const lotteryName_ = (row) => Number(row.year) - 1911 + ' 年機車格抽籤';
const lotText_ = (lot) => '籤號 ' + lot + '（車位 ' + LOTS[lot - 1].join('、') + '）';
const parkingLink_ = () => '\n' + LIFF_URL + '?go=parking';
const unitMembers_ = (units) => table_('members').rows.filter((m) => !m.left_at && units.indexOf(m.unit) >= 0).map((m) => m.user_id);

function getLottery_(id, status, table) {
  const row = (table || table_('lotteries')).rows.find((l) => l.id === id);
  if (!row) throw new AppError('not_found', '找不到這次抽籤');
  if (status && row.status !== status) throw new AppError('conflict', status === 'open' ? '抽籤已經結束' : '抽籤還沒結束');
  return row;
}

/** 目前各戶的籤號：{ '2-1': 3 } */
function lotsOf_(lotteryId, draws) {
  const out = {};
  (draws || table_('draws')).rows.filter((d) => d.lottery_id === lotteryId).forEach((d) => (out[d.unit] = Number(d.lot)));
  return out;
}

/** 最新一次已結束的抽籤 */
function currentLottery_(rows) {
  return (rows || table_('lotteries').rows).filter((l) => l.status === 'closed').sort((a, b) => (a.year < b.year ? 1 : -1))[0] || null;
}

function requireCurrent_(id) {
  const current = currentLottery_();
  if (!current || current.id !== id) throw new AppError('conflict', '這不是最新的抽籤結果，請重新整理');
  return current;
}

function requireNoLottery_(rows, year) {
  if (rows.some((l) => l.year === year && l.status !== 'void')) throw new AppError('duplicate', Number(year) - 1911 + ' 年已經抽過籤');
}

function cleanYear_(v) {
  const now = Number(today_().slice(0, 4));
  if ([now - 1, now, now + 1].indexOf(Number(v)) < 0) throw new AppError('bad_request', '請選擇年度');
  return String(Number(v));
}

/** 我現在可以幫哪些戶抽：自己那一戶要親自出席，代理的戶要登記代理 */
function drawableUnits_(unit, meetingId) {
  return attendanceOf_(meetingId).filter((a) => (a.proxy_by || a.unit) === unit).map((a) => a.unit).sort();
}

/* ---------- 讀取 ---------- */

function parking_(user, p) {
  const me = requireMember_(user);
  const chair = activePositions_(user.userId).indexOf('主任委員') >= 0;
  const lotteries = table_('lotteries').rows;
  const draws = table_('draws');
  const view = (l) => {
    const lots = lotsOf_(l.id, draws);
    return { id: l.id, year: l.year, name: lotteryName_(l), meetingId: l.meeting_id, lots: Object.keys(lots).sort().map((unit) => ({ unit: unit, lot: lots[unit] })) };
  };
  const open = lotteries.find((l) => l.status === 'open');
  const current = currentLottery_(lotteries);
  const shown = p.id ? lotteries.find((l) => l.id === p.id && l.status === 'closed') : current;
  const swaps = current ? table_('swaps').rows.filter((s) => s.lottery_id === current.id && ACTIVE_SWAP.indexOf(s.status) >= 0) : [];
  const meeting = chair ? table_('meetings').rows.find((m) => m.type === 'general' && m.status === 'open') : null;
  return {
    unit: me.unit,
    open: open ? Object.assign(view(open), { drawable: drawableUnits_(me.unit, open.meeting_id) }) : null,
    result: shown ? Object.assign(view(shown), { isCurrent: shown === current, needsImage: chair && needsImage_(shown) }) : null,
    years: lotteries.filter((l) => l.status === 'closed').sort((a, b) => (a.year < b.year ? 1 : -1)).map((l) => ({ id: l.id, name: lotteryName_(l) })),
    // 交換後與主委修改的紀錄公開給所有住戶
    changes: shown
      ? draws.rows.filter((d) => d.lottery_id === shown.id && (d.method === 'swap' || d.method === 'manual')).map((d) => ({ unit: d.unit, lot: Number(d.lot), method: d.method, reason: d.reason, at: d.created_at })).reverse()
      : [],
    swaps: swaps
      .filter((s) => chair || s.from_unit === me.unit || s.to_unit === me.unit)
      .map((s) => ({
        id: s.id, from: s.from_unit, to: s.to_unit, fromLot: Number(s.from_lot), toLot: Number(s.to_lot), status: s.status,
        can: { respond: s.status === 'asked' && s.to_unit === me.unit, cancel: s.from_unit === me.unit, decide: s.status === 'agreed' && chair },
      })),
    can: { start: meeting && !lotteries.some((l) => l.meeting_id === meeting.id && l.status !== 'void') ? meeting.id : '', manage: chair, enter: chair || isAdmin_(user.userId), void: isAdmin_(user.userId) },
  };
}

/* ---------- 抽籤 ---------- */

function startLottery_(user, p) {
  requireChair_(user);
  const year = cleanYear_(p.year);
  const out = withLock_(() => {
    const meeting = getMeeting_(p.meetingId);
    if (meeting.type !== 'general') throw new AppError('bad_request', '抽籤要在社區大會進行');
    requireMeetingStatus_(meeting, ['open'], '會議進行中才能抽籤');
    const table = table_('lotteries');
    if (table.rows.some((l) => l.status === 'open')) throw new AppError('conflict', '已經有抽籤正在進行');
    requireNoLottery_(table.rows, year);
    const id = nextId_('LT');
    table.append({ id: id, year: year, meeting_id: meeting.id, status: 'open', opened_by: user.userId, opened_at: now_() });
    audit_(user.userId, 'start_lottery', id, { year: year, meeting: meeting.id });
    return { id: id };
  });
  const present = table_('attendance').rows.filter((a) => a.meeting_id === p.meetingId && !a.removed_at);
  pushAll_(present.map((a) => a.user_id), '機車格抽籤開始\n請打開連結抽籤' + parkingLink_());
  return out;
}

/** 從剩下的籤中均勻隨機抽一支。重複按只會拿到同一支 */
function drawLot_(user, p) {
  const me = requireMember_(user);
  return withLock_(() => {
    const lottery = getLottery_(p.id, 'open');
    const unit = oneOf_(p.unit, UNITS, '戶別不正確');
    if (drawableUnits_(me.unit, lottery.meeting_id).indexOf(unit) < 0) throw new AppError('forbidden', unit === me.unit ? '請先在會議現場簽到' : '你沒有代理這一戶');
    const draws = table_('draws');
    const lots = lotsOf_(lottery.id, draws);
    if (lots[unit]) return { unit: unit, lot: lots[unit], already: true };
    const lot = pickLot_(lots);
    draws.append({ lottery_id: lottery.id, unit: unit, lot: lot, method: unit === me.unit ? 'draw' : 'proxy', user_id: user.userId, name: me.name, created_at: now_() });
    audit_(user.userId, 'draw_lot', lottery.id, { unit: unit, lot: lot });
    return { unit: unit, lot: lot, already: false };
  });
}

function pickLot_(lots) {
  const used = Object.keys(lots).map((u) => lots[u]);
  const left = LOTS.map((_, i) => i + 1).filter((n) => used.indexOf(n) < 0);
  return left[randomInt_(left.length)];
}

/** 結束抽籤：沒抽的戶隨機分配，結果寫進會議紀錄並通知所有住戶 */
function closeLottery_(user, p) {
  const chair = requireChair_(user);
  const row = withLock_(() => {
    const table = table_('lotteries');
    const lottery = getLottery_(p.id, 'open', table);
    const draws = table_('draws');
    const lots = lotsOf_(lottery.id, draws);
    UNITS.filter((u) => !lots[u]).forEach((unit) => {
      lots[unit] = pickLot_(lots);
      draws.append({ lottery_id: lottery.id, unit: unit, lot: lots[unit], method: 'auto', user_id: 'system', name: '系統', created_at: now_() });
      audit_('system', 'draw_lot', lottery.id, { unit: unit, lot: lots[unit] });
    });
    table.update(lottery, { status: 'closed', closed_by: user.userId, closed_at: now_() });
    audit_(user.userId, 'close_lottery', lottery.id, {});
    table_('minutes').append({
      id: Utilities.getUuid(), meeting_id: lottery.meeting_id, section: '議題決議', topic: '', kind: 'lottery', data: lottery.id,
      content: lotteryName_(lottery) + '結果\n' + UNITS.map((u) => u + '：' + lotText_(lots[u])).join('\n'),
      author_id: 'system', author_name: chair.name, created_at: now_(), updated_at: now_(),
    });
    return lottery;
  });
  pushAll_(everyone_(), lotteryName_(row) + '結果出爐' + parkingLink_());
  return { id: row.id };
}

/** 結果圖還沒存、而且會議紀錄還能加附件 */
function needsImage_(lottery) {
  if (!lottery.meeting_id || lottery.image_id) return false;
  return getMeeting_(lottery.meeting_id).status === 'open';
}

/** 結果圖由主委的手機產生後上傳，成為會議紀錄的附件 */
function saveLotteryImage_(user, p) {
  requireChair_(user);
  const file = cleanReceipts_([p.file])[0];
  const check = () => {
    const lottery = getLottery_(p.id, 'closed');
    if (!needsImage_(lottery)) throw new AppError('conflict', '結果圖已經存好，或會議紀錄已經送審');
    return lottery;
  };
  const folder = withLock_(() => meetingFolder_(getMeeting_(check().meeting_id)));
  const name = lotteryName_(check()) + '結果.png';
  const saved = folder.createFile(Utilities.newBlob(Utilities.base64Decode(file.data), file.mime, name));
  return withLock_(() => {
    check();
    const table = table_('lotteries');
    const lottery = getLottery_(p.id, 'closed', table);
    table.update(lottery, { image_id: saved.getId() });
    table_('attachments').append({ id: Utilities.getUuid(), meeting_id: lottery.meeting_id, file_id: saved.getId(), name: name, mime: file.mime, user_id: 'system', created_at: now_() });
    audit_(user.userId, 'save_lottery_image', lottery.id, {});
    return { id: lottery.id };
  });
}

/** 登記系統上線前就有的結果，不用重抽 */
function enterLottery_(user, p) {
  const m = requireMember_(user);
  if (!isAdmin_(user.userId)) requireChair_(user);
  const year = cleanYear_(p.year);
  const lots = p.lots || {};
  const numbers = UNITS.map((u) => Number(lots[u]));
  if (numbers.some((n) => !(n >= 1 && n <= LOTS.length && n % 1 === 0)) || new Set(numbers).size !== UNITS.length) throw new AppError('bad_request', '12 戶都要填，而且籤號不能重複');
  return withLock_(() => {
    const table = table_('lotteries');
    requireNoLottery_(table.rows, year);
    const id = nextId_('LT');
    table.append({ id: id, year: year, status: 'closed', opened_by: user.userId, opened_at: now_(), closed_by: user.userId, closed_at: now_() });
    const draws = table_('draws');
    UNITS.forEach((u, i) => draws.append({ lottery_id: id, unit: u, lot: numbers[i], method: 'entered', user_id: user.userId, name: m.name, created_at: now_() }));
    audit_(user.userId, 'enter_lottery', id, { year: year, lots: lots });
    return { id: id };
  });
}

/** 作廢：只有系統管理員能做，會通知所有住戶。紀錄保留，同一年度可以重新抽 */
function voidLottery_(user, p) {
  if (!isAdmin_(user.userId)) throw new AppError('forbidden', '只有系統管理員可以作廢抽籤');
  const reason = cleanText_(p.reason, 200, '請填寫作廢理由');
  const row = withLock_(() => {
    const lottery = getLottery_(p.id);
    if (lottery.status === 'void') throw new AppError('conflict', '這次抽籤已經作廢');
    if (lottery.meeting_id && ['review', 'final'].indexOf(getMeeting_(lottery.meeting_id).status) >= 0) throw new AppError('conflict', '會議紀錄已經送審或定稿，不能作廢抽籤');
    voidLotteryRow_(user, lottery.id, reason);
    return lottery;
  });
  pushAll_(everyone_(), lotteryName_(row) + '已作廢\n理由：' + reason + parkingLink_());
  return { id: row.id };
}

/** 只能在 withLock_() 裡呼叫 */
function voidLotteryRow_(user, id, reason) {
  const table = table_('lotteries');
  const lottery = getLottery_(id, '', table);
  table.update(lottery, { status: 'void' });
  const minutes = table_('minutes');
  minutes.rows.filter((m) => m.kind === 'lottery' && m.data === id && !m.deleted_at).forEach((m) => minutes.update(m, { deleted_at: now_() }));
  const attachments = table_('attachments');
  attachments.rows.filter((a) => lottery.image_id && a.file_id === lottery.image_id && !a.removed_at).forEach((a) => attachments.update(a, { removed_at: now_() }));
  audit_(user.userId, 'void_lottery', id, { reason: reason });
}

/* ---------- 交換車位 ---------- */

function getSwap_(id, table, status) {
  const row = table.rows.find((s) => s.id === id);
  if (!row) throw new AppError('not_found', '找不到這筆交換');
  if (status.indexOf(row.status) < 0) throw new AppError('conflict', '交換狀態已經改變，請重新整理');
  requireCurrent_(row.lottery_id);
  return row;
}

function requestSwap_(user, p) {
  const me = requireMember_(user);
  const to = oneOf_(p.unit, UNITS, '請選擇要交換的戶');
  if (to === me.unit) throw new AppError('bad_request', '不能和自己交換');
  if (!unitMembers_([to]).length) throw new AppError('bad_request', to + ' 還沒有人登記，無法同意交換');
  const out = withLock_(() => {
    const lottery = requireCurrent_(p.id);
    const table = table_('swaps');
    const busy = table.rows.filter((s) => s.lottery_id === lottery.id && ACTIVE_SWAP.indexOf(s.status) >= 0);
    [me.unit, to].forEach((u) => {
      if (busy.some((s) => s.from_unit === u || s.to_unit === u)) throw new AppError('conflict', u + ' 有另一筆交換還沒完成');
    });
    const lots = lotsOf_(lottery.id);
    const id = nextId_('SW');
    table.append({ id: id, lottery_id: lottery.id, from_unit: me.unit, to_unit: to, from_lot: lots[me.unit], to_lot: lots[to], status: 'asked', requested_by: user.userId, created_at: now_(), updated_at: now_() });
    audit_(user.userId, 'request_swap', id, { from: me.unit, to: to });
    return { id: id };
  });
  pushAll_(unitMembers_([to]), me.unit + ' 想和你們交換機車格' + parkingLink_());
  return out;
}

/** 對方同意或拒絕 */
function respondSwap_(user, p) {
  const me = requireMember_(user);
  const row = moveSwap_(user, p.id, ['asked'], p.approve ? 'agreed' : 'declined', (s) => {
    if (s.to_unit !== me.unit) throw new AppError('forbidden', '只有 ' + s.to_unit + ' 可以回覆');
  });
  if (p.approve) pushAll_([holder_('主任委員')], '機車格交換待核准\n' + row.from_unit + ' ⇄ ' + row.to_unit + parkingLink_());
  else pushAll_(unitMembers_([row.from_unit]), row.to_unit + ' 沒有同意交換機車格' + parkingLink_());
  return { id: row.id };
}

function cancelSwap_(user, p) {
  const me = requireMember_(user);
  const row = moveSwap_(user, p.id, ACTIVE_SWAP, 'cancelled', (s) => {
    if (s.from_unit !== me.unit) throw new AppError('forbidden', '只有提出的那一戶可以撤回');
  });
  return { id: row.id };
}

/** 主委核准後立即生效 */
function decideSwap_(user, p) {
  const chair = requireChair_(user);
  const row = moveSwap_(user, p.id, ['agreed'], p.approve ? 'approved' : 'rejected', (s) => {
    if (!p.approve) return;
    exchange_(user, chair, s.lottery_id, s.from_unit, s.to_unit, 'swap', s.id);
  });
  pushAll_(unitMembers_([row.from_unit, row.to_unit]), '機車格交換' + (p.approve ? '已核准\n' + row.from_unit + '：' + lotText_(row.to_lot) + '\n' + row.to_unit + '：' + lotText_(row.from_lot) : '沒有核准') + parkingLink_());
  return { id: row.id };
}

function moveSwap_(user, id, from, to, check) {
  return withLock_(() => {
    const table = table_('swaps');
    const row = getSwap_(id, table, from);
    check(row);
    audit_(user.userId, 'swap_status', id, { before: row.status, after: to });
    table.update(row, { status: to, updated_at: now_() });
    return row;
  });
}

/** 兩戶對調籤號。只能在 withLock_() 裡呼叫 */
function exchange_(user, actor, lotteryId, a, b, method, reason) {
  const draws = table_('draws');
  const lots = lotsOf_(lotteryId, draws);
  [[a, lots[b]], [b, lots[a]]].forEach((x) => draws.append({ lottery_id: lotteryId, unit: x[0], lot: x[1], method: method, reason: reason, user_id: user.userId, name: actor.name, created_at: now_() }));
  audit_(user.userId, 'exchange_lots', lotteryId, { method: method, reason: reason, before: { [a]: lots[a], [b]: lots[b] }, after: { [a]: lots[b], [b]: lots[a] } });
}

/** 主委直接修改登記：和原本持有那支籤的戶對調 */
function setLot_(user, p) {
  const chair = requireChair_(user);
  const unit = oneOf_(p.unit, UNITS, '戶別不正確');
  const reason = cleanText_(p.reason, 200, '請填寫修改理由');
  const other = withLock_(() => {
    const lottery = requireCurrent_(p.id);
    const lots = lotsOf_(lottery.id);
    const holder = UNITS.find((u) => lots[u] === Number(p.lot));
    if (!holder) throw new AppError('bad_request', '籤號不正確');
    if (holder === unit) throw new AppError('bad_request', '這一戶已經是這支籤');
    // 籤號變了，這兩戶還沒完成的交換就不成立
    const swaps = table_('swaps');
    swaps.rows
      .filter((s) => s.lottery_id === lottery.id && ACTIVE_SWAP.indexOf(s.status) >= 0 && [s.from_unit, s.to_unit].some((u) => u === unit || u === holder))
      .forEach((s) => swaps.update(s, { status: 'cancelled', updated_at: now_() }));
    exchange_(user, chair, lottery.id, unit, holder, 'manual', reason);
    return holder;
  });
  pushAll_(unitMembers_([unit, other]), '主委修改了機車格登記\n' + unit + ' ⇄ ' + other + '\n理由：' + reason + parkingLink_());
  return { id: p.id };
}
