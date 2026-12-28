/** 住戶登記、成員邀請與管理 */

const INVITE_DAYS = 7;
const REGISTER_MAX_FAILS = 5;

/* ---------- 查詢 ---------- */

function activeMember_(userId, members) {
  return (members || table_('members').rows).find((m) => m.user_id === userId && !m.left_at) || null;
}

function activePositions_(userId) {
  return table_('positions')
    .rows.filter((p) => p.user_id === userId && !p.until)
    .map((p) => p.position);
}

function isChair_(userId) {
  return activePositions_(userId).indexOf('主任委員') >= 0;
}

function isAdmin_(userId) {
  return adminIds_().indexOf(userId) >= 0;
}

function requireMember_(user) {
  const m = activeMember_(user.userId);
  if (!m) throw new AppError('not_registered', '請先完成住戶登記');
  return m;
}

function requireHead_(user) {
  const m = requireMember_(user);
  const h = table_('households').rows.find((r) => r.unit === m.unit);
  if (!h || h.head_user_id !== user.userId) throw new AppError('forbidden', '只有戶長可以進行這個操作');
  return { member: m, household: h };
}

function requireChairOrAdmin_(user) {
  if (!isChair_(user.userId) && !isAdmin_(user.userId)) throw new AppError('forbidden', '只有主任委員或系統管理員可以進行這個操作');
}

function memberView_(m, household) {
  return {
    userId: m.user_id,
    name: m.name,
    phone: m.phone,
    relation: m.relation,
    isHead: household.head_user_id === m.user_id,
    isContact: household.contact_user_id === m.user_id,
    joinedAt: m.joined_at,
  };
}

function getMe_(user) {
  const m = activeMember_(user.userId);
  const h = m ? table_('households').rows.find((r) => r.unit === m.unit) : null;
  return {
    userId: user.userId,
    lineName: user.lineName,
    member: m && h ? Object.assign({ unit: m.unit }, memberView_(m, h)) : null,
    positions: activePositions_(user.userId),
    isAdmin: isAdmin_(user.userId),
  };
}

/* ---------- 戶長第一次登記 ---------- */

function register_(user, p) {
  const name = cleanName_(p.name);
  const phone = cleanPhone_(p.phone);
  const code = String(p.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  const cache = CacheService.getScriptCache();
  const failKey = 'regfail_' + user.userId;
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= REGISTER_MAX_FAILS) throw new AppError('too_many_attempts', '錯誤次數過多，請一小時後再試，或聯絡主委');

  return withLock_(() => {
    if (activeMember_(user.userId)) throw new AppError('already_registered', '你已經是住戶成員');
    const households = table_('households');
    const codeHash = code ? hash_(code) : '';
    const h = households.rows.find((r) => r.code_hash && r.code_hash === codeHash);
    if (!h) {
      cache.put(failKey, String(fails + 1), 3600);
      throw new AppError('invalid_code', '登記碼不正確，請確認後再輸入');
    }
    if (h.head_user_id) throw new AppError('invalid_code', '此戶已有戶長，請由戶長邀請你加入');

    table_('members').append({ user_id: user.userId, unit: h.unit, name: name, phone: phone, relation: 'owner', joined_at: now_() });
    households.update(h, { head_user_id: user.userId, contact_user_id: user.userId, code_hash: '', updated_at: now_() });
    audit_(user.userId, 'register', h.unit, { name: name });
    cache.remove(failKey);
    return getMe_(user);
  });
}

/* ---------- 邀請家人或租客 ---------- */

function createInvite_(user) {
  const ctx = requireHead_(user);
  return withLock_(() => {
    const token = randomCode_(16);
    const expires = new Date(Date.now() + INVITE_DAYS * 864e5).toISOString();
    table_('invites').append({ token_hash: hash_(token), unit: ctx.member.unit, created_by: user.userId, created_at: now_(), expires_at: expires });
    audit_(user.userId, 'create_invite', ctx.member.unit);
    return { token: token, unit: ctx.member.unit, expiresAt: expires };
  });
}

function findInvite_(token, invites) {
  const t = String(token || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!t) return null;
  const hash = hash_(t);
  const inv = (invites || table_('invites').rows).find((r) => r.token_hash === hash);
  if (!inv || inv.used_at || new Date(inv.expires_at).getTime() < Date.now()) return null;
  return inv;
}

function inviteInfo_(user, p) {
  const inv = findInvite_(p.token);
  if (!inv) throw new AppError('invalid_invite', '邀請已失效，請戶長重新產生邀請');
  const h = table_('households').rows.find((r) => r.unit === inv.unit);
  const head = activeMember_(h.head_user_id);
  return { unit: inv.unit, headName: head ? head.name : '', expiresAt: inv.expires_at, alreadyMember: !!activeMember_(user.userId) };
}

function acceptInvite_(user, p) {
  const name = cleanName_(p.name);
  const phone = cleanPhone_(p.phone, true);
  const relation = p.relation === 'tenant' ? 'tenant' : 'family';
  return withLock_(() => {
    if (activeMember_(user.userId)) throw new AppError('already_registered', '你已經是住戶成員');
    const invites = table_('invites');
    const inv = findInvite_(p.token, invites.rows);
    if (!inv) throw new AppError('invalid_invite', '邀請已失效，請戶長重新產生邀請');
    table_('members').append({ user_id: user.userId, unit: inv.unit, name: name, phone: phone, relation: relation, joined_at: now_() });
    invites.update(inv, { used_by: user.userId, used_at: now_() });
    audit_(user.userId, 'accept_invite', inv.unit, { name: name, relation: relation });
    return getMe_(user);
  });
}

/* ---------- 成員管理 ---------- */

function listMembers_(user) {
  const m = requireMember_(user);
  const h = table_('households').rows.find((r) => r.unit === m.unit);
  const members = table_('members').rows.filter((r) => r.unit === m.unit && !r.left_at);
  return { unit: m.unit, members: members.map((r) => memberView_(r, h)) };
}

function removeMember_(user, p) {
  return withLock_(() => {
    const ctx = requireHead_(user);
    if (p.userId === user.userId) throw new AppError('bad_request', '戶長不能移除自己，請先轉移戶長');
    const members = table_('members');
    const target = members.rows.find((r) => r.user_id === p.userId && r.unit === ctx.member.unit && !r.left_at);
    if (!target) throw new AppError('not_found', '找不到這位成員');
    members.update(target, { left_at: now_() });
    if (ctx.household.contact_user_id === target.user_id) {
      table_('households').update(ctx.household, { contact_user_id: user.userId, updated_at: now_() });
    }
    audit_(user.userId, 'remove_member', ctx.member.unit, { userId: target.user_id, name: target.name });
    return listMembers_(user);
  });
}

function transferHead_(user, p) {
  return withLock_(() => {
    const ctx = requireHead_(user);
    const target = activeMember_(p.userId);
    if (!target || target.unit !== ctx.member.unit) throw new AppError('not_found', '找不到這位成員');
    const households = table_('households');
    const h = households.rows.find((r) => r.unit === ctx.member.unit);
    households.update(h, { head_user_id: target.user_id, updated_at: now_() });
    audit_(user.userId, 'transfer_head', ctx.member.unit, { to: target.user_id, name: target.name });
    return listMembers_(user);
  });
}

function setContact_(user, p) {
  return withLock_(() => {
    const ctx = requireHead_(user);
    const target = activeMember_(p.userId);
    if (!target || target.unit !== ctx.member.unit) throw new AppError('not_found', '找不到這位成員');
    if (!target.phone) throw new AppError('bad_request', '這位成員沒有留電話，無法設為通訊錄聯絡人');
    const households = table_('households');
    const h = households.rows.find((r) => r.unit === ctx.member.unit);
    households.update(h, { contact_user_id: target.user_id, updated_at: now_() });
    audit_(user.userId, 'set_contact', ctx.member.unit, { to: target.user_id });
    return listMembers_(user);
  });
}

function updateProfile_(user, p) {
  return withLock_(() => {
    const members = table_('members');
    const m = activeMember_(user.userId, members.rows);
    if (!m) throw new AppError('not_registered', '請先完成住戶登記');
    const h = table_('households').rows.find((r) => r.unit === m.unit);
    const optional = h.head_user_id !== m.user_id && h.contact_user_id !== m.user_id;
    members.update(m, { name: cleanName_(p.name), phone: cleanPhone_(p.phone, optional) });
    return getMe_(user);
  });
}

/** 住戶通訊錄：每戶只顯示通訊錄聯絡人（預設為戶長） */
function directory_(user) {
  requireMember_(user);
  const members = table_('members').rows;
  return table_('households').rows.map((h) => {
    const c = h.contact_user_id ? activeMember_(h.contact_user_id, members) : null;
    return { unit: h.unit, name: c ? c.name : '', phone: c ? c.phone : '', relation: c ? c.relation : '' };
  });
}

/* ---------- 主委／系統管理員 ---------- */

function adminHouseholds_(user) {
  requireChairOrAdmin_(user);
  const members = table_('members').rows;
  return table_('households').rows.map((h) => {
    const head = h.head_user_id ? activeMember_(h.head_user_id, members) : null;
    return {
      unit: h.unit,
      headName: head ? head.name : '',
      memberCount: members.filter((m) => m.unit === h.unit && !m.left_at).length,
      codePending: !!h.code_hash,
      codeIssuedAt: h.code_issued_at,
    };
  });
}

/** 為尚未有戶長的戶產生登記碼。明碼只在這次回傳，系統只保存雜湊值。 */
function adminIssueCodes_(user, p) {
  requireChairOrAdmin_(user);
  const units = Array.isArray(p.units) ? p.units : [];
  return withLock_(() => {
    const households = table_('households');
    const issued = [];
    units.forEach((unit) => {
      const h = households.rows.find((r) => r.unit === unit);
      if (!h || h.head_user_id) return;
      const code = randomCode_(6);
      households.update(h, { code_hash: hash_(code), code_issued_at: now_(), code_issued_by: user.userId, updated_at: now_() });
      issued.push({ unit: unit, code: code.slice(0, 3) + '-' + code.slice(3) });
    });
    audit_(user.userId, 'issue_codes', issued.map((i) => i.unit).join(','));
    return { issued: issued };
  });
}

/** 房屋買賣：移除此戶所有成員並產生新的登記碼 */
function adminResetHousehold_(user, p) {
  requireChairOrAdmin_(user);
  if (p.confirm !== p.unit) throw new AppError('bad_request', '請輸入戶別確認');
  return withLock_(() => {
    const households = table_('households');
    const h = households.rows.find((r) => r.unit === p.unit);
    if (!h) throw new AppError('not_found', '找不到這一戶');
    const members = table_('members');
    const removed = members.rows.filter((m) => m.unit === p.unit && !m.left_at);
    removed.forEach((m) => members.update(m, { left_at: now_() }));
    const code = randomCode_(6);
    households.update(h, { head_user_id: '', contact_user_id: '', code_hash: hash_(code), code_issued_at: now_(), code_issued_by: user.userId, updated_at: now_() });
    audit_(user.userId, 'reset_household', p.unit, { removed: removed.map((m) => m.name) });
    return { unit: p.unit, code: code.slice(0, 3) + '-' + code.slice(3), removedCount: removed.length };
  });
}

/** 職位設定頁：目前的委員與可以選的住戶 */
function adminPositions_(user) {
  if (!isAdmin_(user.userId)) throw new AppError('forbidden', '只有系統管理員可以設定職位');
  const members = table_('members').rows.filter((m) => !m.left_at);
  const active = table_('positions').rows.filter((r) => !r.until);
  return {
    positions: POSITIONS.map((position) => {
      const row = active.find((r) => r.position === position);
      return { position: position, userId: row ? row.user_id : '', since: row ? row.since : '' };
    }),
    members: members.map((m) => ({ userId: m.user_id, unit: m.unit, name: m.name })).sort((a, b) => (a.unit < b.unit ? -1 : 1)),
  };
}

/** 指定委員職位。正式流程會由會議紀錄的「管委會輪替」觸發；在那之前由系統管理員手動設定。 */
function adminSetPosition_(user, p) {
  if (!isAdmin_(user.userId)) throw new AppError('forbidden', '只有系統管理員可以設定職位');
  if (POSITIONS.indexOf(p.position) < 0) throw new AppError('bad_request', '職位不正確');
  return withLock_(() => {
    const target = activeMember_(p.userId);
    if (!target) throw new AppError('not_found', '這位使用者尚未登記為住戶');
    assignPosition_(user.userId, p.position, target, 'set_position');
    return { position: p.position, name: target.name, unit: target.unit };
  });
}

/** 換人擔任職位：前一任同時卸任。只能在 withLock_() 裡呼叫 */
function assignPosition_(actor, position, target, action) {
  const positions = table_('positions');
  positions.rows.filter((r) => r.position === position && !r.until).forEach((r) => positions.update(r, { until: now_() }));
  positions.append({ position: position, user_id: target.user_id, since: now_() });
  audit_(actor, action, position, { to: target.user_id, name: target.name });
}

/* ---------- 輸入檢查 ---------- */

function cleanName_(v) {
  const s = String(v || '').trim().replace(/^[=+\s]+/, '');
  if (!s || s.length > 30) throw new AppError('bad_request', '請輸入姓名（30 字以內）');
  return s;
}

function cleanPhone_(v, optional) {
  const s = String(v || '').replace(/[\s-]/g, '');
  if (!s && optional) return '';
  if (!/^09\d{8}$/.test(s)) throw new AppError('bad_request', '請輸入 09 開頭的 10 碼手機號碼');
  return s;
}
