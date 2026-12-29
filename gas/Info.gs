/**
 * 社區資訊：柵門密碼、廠商窗口、匯款帳戶、坪數、電子鎖說明、汽車車位。
 * 內容以 JSON 存在 settings 工作表（key 為 info_ 開頭），由委員在頁面上更新，不寫進程式碼。
 */

const VENDOR_TYPES = ['清潔', '電梯保養', '營造', '水電', '弱電', '其他'];
const MAX_VENDORS = 30;

/** 各戶坪數的預設值；委員更新後以 settings 的內容為準 */
function defaultAreas_() {
  const out = {};
  UNITS.forEach((u) => (out[u] = String((u[0] === '5' ? [36.4, 36.49, 30.45] : [36.64, 36.74, 31.75])[Number(u[2]) - 1])));
  return out;
}

/** 每一類的空白內容與輸入檢查 */
const INFO_SECTIONS = {
  gate: {
    empty: () => ({ code: '', note: '' }),
    clean: (v) => ({ code: cleanText_(v.code, 60, '請輸入柵門密碼'), note: cleanText_(v.note, 200) }),
  },
  vendors: {
    empty: () => [],
    clean: (v) => {
      if (!Array.isArray(v) || v.length > MAX_VENDORS) throw new AppError('bad_request', '廠商最多 ' + MAX_VENDORS + ' 筆');
      return v.map((x) => ({
        type: oneOf_(x && x.type, VENDOR_TYPES, '請選擇廠商類別'),
        name: cleanText_(x.name, 40, '請輸入廠商名稱'),
        contact: cleanText_(x.contact, 30),
        phone: cleanTel_(x.phone),
        note: cleanText_(x.note, 200),
      }));
    },
  },
  bank: {
    empty: () => ({ bankName: '', bankCode: '', account: '', accountName: '', note: '' }),
    clean: (v) => {
      const code = String(v.bankCode || '').trim();
      const account = String(v.account || '').replace(/[\s-]/g, '');
      if (!/^\d{3}$/.test(code)) throw new AppError('bad_request', '銀行代碼是 3 碼數字');
      if (!/^\d{8,16}$/.test(account)) throw new AppError('bad_request', '帳號是 8 到 16 碼數字');
      return { bankName: cleanText_(v.bankName, 30, '請輸入銀行名稱'), bankCode: code, account: account, accountName: cleanText_(v.accountName, 50, '請輸入戶名'), note: cleanText_(v.note, 200) };
    },
  },
  areas: {
    empty: defaultAreas_,
    clean: (v) =>
      perUnit_(v, (s, unit) => {
        if (!/^\d{1,3}(\.\d{1,2})?$/.test(s) || Number(s) <= 0) throw new AppError('bad_request', unit + ' 的坪數不正確');
        return s;
      }),
  },
  lock: {
    empty: () => ({ text: '', url: '' }),
    clean: (v) => {
      const url = String(v.url || '').trim();
      if (url && !/^https:\/\/[^\s"'<>]{4,500}$/.test(url)) throw new AppError('bad_request', '連結要以 https:// 開頭');
      const text = cleanText_(v.text, 2000);
      if (!text && !url) throw new AppError('bad_request', '請輸入說明或連結');
      return { text: text, url: url };
    },
  },
  cars: {
    empty: () => perUnit_({}, () => ''),
    clean: (v) => {
      const used = {};
      return perUnit_(v, (s, unit) => {
        const space = cleanText_(s, 10);
        if (space && used[space]) throw new AppError('bad_request', unit + ' 和 ' + used[space] + ' 的車位重複');
        if (space) used[space] = unit;
        return space;
      });
    },
  },
};

function perUnit_(v, clean) {
  const out = {};
  UNITS.forEach((u) => (out[u] = clean(String((v && v[u]) || '').trim(), u)));
  return out;
}

/** 市話、手機、分機都可以，例如 02-1234-5678#12 */
function cleanTel_(v) {
  const s = String(v || '').trim();
  if (s && !/^[0-9(][0-9()#\- ]{2,29}$/.test(s)) throw new AppError('bad_request', '電話只能有數字、-、# 和括號');
  return s;
}

function infoOf_(section, settings) {
  const row = settings.find((r) => r.key === 'info_' + section);
  return row && row.value ? JSON.parse(row.value) : INFO_SECTIONS[section].empty();
}

/** 匯款帳戶改錯會讓住戶匯錯錢，所以只有主委和財委能改；其他內容委員與系統管理員都能改 */
function canEditInfo_(user, section) {
  const mine = activePositions_(user.userId);
  if (section === 'bank') return mine.indexOf('主任委員') >= 0 || mine.indexOf('財務委員') >= 0;
  return mine.length > 0 || isAdmin_(user.userId);
}

function info_(user) {
  requireMember_(user);
  const settings = table_('settings').rows;
  const members = table_('members').rows;
  const positions = table_('positions').rows.filter((r) => !r.until);
  const out = {
    officers: POSITIONS.map((position) => {
      const row = positions.find((r) => r.position === position);
      const m = row ? activeMember_(row.user_id, members) : null;
      return { position: position, name: m ? m.name : '', unit: m ? m.unit : '', phone: m ? m.phone : '' };
    }),
    can: { edit: canEditInfo_(user, ''), bank: canEditInfo_(user, 'bank') },
  };
  Object.keys(INFO_SECTIONS).forEach((s) => (out[s] = infoOf_(s, settings)));
  return out;
}

function saveInfo_(user, p) {
  requireMember_(user);
  const section = oneOf_(p.section, Object.keys(INFO_SECTIONS), '沒有這個項目');
  if (!canEditInfo_(user, section)) throw new AppError('forbidden', section === 'bank' ? '只有主委和財委可以更新匯款帳戶' : '只有委員可以更新社區資訊');
  const value = INFO_SECTIONS[section].clean(p.value || {});
  return withLock_(() => {
    const before = infoOf_(section, table_('settings').rows);
    putSetting_('info_' + section, JSON.stringify(value));
    // 柵門密碼不留在稽核紀錄裡，只記錄有更新過
    audit_(user.userId, 'save_info', section, section === 'gate' ? null : { before: before, after: value });
    return { section: section };
  });
}
