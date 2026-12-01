// 以記憶體模擬 GAS 服務，測試登記與邀請流程
const fs = require('fs'), crypto = require('crypto'), vm = require('vm');
const dir = require('path').join(__dirname, '..', 'gas');
const sheets = {};
function mkSheet(name){ const data=[]; return { data, name,
  getMaxRows:()=>1000, getMaxColumns:()=>26, getLastRow:()=>data.length,
  getRange(r,c,nr,nc){ nr=nr||1; nc=nc||1; return {
    setNumberFormat(){return this}, setFontWeight(){return this},
    setValues(v){ for(let i=0;i<nr;i++){ data[r-1+i]=data[r-1+i]||[]; for(let j=0;j<nc;j++) data[r-1+i][c-1+j]=v[i][j]; } return this },
    getValues(){ const out=[]; for(let i=0;i<nr;i++){ const row=[]; for(let j=0;j<nc;j++) row.push((data[r-1+i]||[])[c-1+j] ?? ''); out.push(row);} return out } } },
  setFrozenRows(){} } }
const ss = { getId:()=>'SS', getUrl:()=>'url', getSheets:()=>Object.values(sheets),
  getSheetByName:n=>sheets[n]||null, insertSheet:n=>(sheets[n]=mkSheet(n)), deleteSheet(){} };
const store = {}; const cache = {};
const ctx = {
  console, Date, JSON, Math, Set, Error, String, Number, Array, Object,
  PropertiesService:{ getScriptProperties:()=>({ getProperty:k=>store[k]??null, setProperty:(k,v)=>{store[k]=v} }) },
  SpreadsheetApp:{ create:()=>ss, openById:()=>ss },
  CacheService:{ getScriptCache:()=>({ get:k=>cache[k]??null, put:(k,v)=>{cache[k]=v}, remove:k=>{delete cache[k]} }) },
  LockService:{ getScriptLock:()=>({ tryLock:()=>true, releaseLock(){} }) },
  Utilities:{ getUuid:()=>crypto.randomUUID(), DigestAlgorithm:{SHA_256:'s'}, Charset:{UTF_8:'u'},
    computeDigest:(a,v)=>[...crypto.createHash('sha256').update(String(v)).digest()].map(b=>b>127?b-256:b) },
  UrlFetchApp:{ fetch:()=>({ getResponseCode:()=>200, getContentText:()=>'{}' }) },
  ContentService:{ createTextOutput:t=>({ setMimeType(){ return t } }), MimeType:{JSON:'j'} },
};
vm.createContext(ctx);
const src = ['Code.gs','Db.gs','Households.gs'].map(f=>fs.readFileSync(dir+'/'+f,'utf8')).join('\n');
vm.runInContext(src + '\n;globalThis.__A = ACTIONS; globalThis.__setup = setup; globalThis.__AppError = AppError;', ctx);
const A = ctx.__A;
store.ADMIN_USER_IDS = 'Uadmin';
ctx.__setup();
const call = (uid, action, p={}) => { try { return A[action]({userId:uid, lineName:'x'}, p) } catch(e){ return { ERR: e.code||e.message } } };
const assert = (c, m) => { if(!c) { console.error('FAIL', m); process.exitCode=1 } else console.log('ok ', m) };

assert(call('Uowner','me').member===null, '未登記時 member 為 null');
assert(call('Uowner','adminHouseholds').ERR==='forbidden', '一般人不能看管理頁');
const hs = call('Uadmin','adminHouseholds'); assert(hs.length===12 && hs[0].unit==='2-1', '12 戶');
const iss = call('Uadmin','adminIssueCodes',{units:['2-1','2-2']}); assert(iss.issued.length===2 && /^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(iss.issued[0].code), '產生登記碼');
assert(call('Uowner','register',{code:'AAA-AAA',name:'王',phone:'0912345678'}).ERR==='invalid_code', '錯的碼被拒');
const r = call('Uowner','register',{code:iss.issued[0].code.toLowerCase(),name:'王大明',phone:'0912-345-678'});
assert(r.member && r.member.unit==='2-1' && r.member.isHead, '戶長登記成功（大小寫與連字號不影響）');
assert(call('Uother','register',{code:iss.issued[0].code,name:'李',phone:'0912345678'}).ERR==='invalid_code', '登記碼只能用一次');
assert(call('Uowner','adminIssueCodes',{units:['2-1']}).ERR==='forbidden', '戶長不是主委不能發碼');
const inv = call('Uowner','createInvite'); assert(inv.token && inv.unit==='2-1', '戶長產生邀請');
assert(call('Utenant','inviteInfo',{token:inv.token}).headName==='王大明', '邀請資訊顯示戶長');
const acc = call('Utenant','acceptInvite',{token:inv.token,name:'租客小陳',phone:'',relation:'tenant'});
assert(acc.member && acc.member.unit==='2-1' && !acc.member.isHead && acc.member.relation==='tenant', '租客加入（電話選填）');
assert(call('Ux','acceptInvite',{token:inv.token,name:'x'}).ERR==='invalid_invite', '邀請只能用一次');
assert(call('Utenant','createInvite').ERR==='forbidden', '成員不能邀請');
assert(call('Uowner','setContact',{userId:'Utenant'}).ERR==='bad_request', '沒電話不能設為聯絡人');
call('Utenant','updateProfile',{name:'租客小陳',phone:'0987654321'});
assert(call('Uowner','setContact',{userId:'Utenant'}).members.find(m=>m.userId==='Utenant').isContact, '設定聯絡人');
const dirx = call('Utenant','directory'); assert(dirx.find(d=>d.unit==='2-1').name==='租客小陳' && dirx.find(d=>d.unit==='2-2').name==='', '通訊錄顯示聯絡人');
assert(call('Uowner','removeMember',{userId:'Uowner'}).ERR==='bad_request', '戶長不能移除自己');
call('Uowner','transferHead',{userId:'Utenant'});
assert(call('Utenant','members').members.find(m=>m.userId==='Utenant').isHead, '轉移戶長');
assert(call('Uowner','adminSetPosition',{position:'主任委員',userId:'Uowner'}).ERR==='forbidden', '非管理員不能設職位');
assert(call('Uadmin','adminSetPosition',{position:'主任委員',userId:'Uowner'}).name==='王大明', '管理員設定主委');
assert(call('Uowner','me').positions[0]==='主任委員', 'me 回傳職位');
assert(call('Uowner','adminResetHousehold',{unit:'2-1',confirm:'2-2'}).ERR==='bad_request', '重設需輸入戶別確認');
const rs = call('Uowner','adminResetHousehold',{unit:'2-1',confirm:'2-1'}); assert(rs.removedCount===2 && rs.code, '主委重設此戶');
assert(call('Utenant','me').member===null, '重設後舊成員失去身分');
for (let i=0;i<5;i++) call('Ubad','register',{code:'ZZZ-ZZZ',name:'a',phone:'0912345678'});
assert(call('Ubad','register',{code:iss.issued[1].code,name:'a',phone:'0912345678'}).ERR==='too_many_attempts', '錯誤 5 次後鎖定');
assert(sheets.households.data[1][0]==='2-1', '戶別以文字儲存');
