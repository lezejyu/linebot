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
const store = {}; const cache = {}; const files = {}; const pushed = []; const triggers = [];
// 可以指定「現在」的時鐘，用來測試期別與每日提醒
let clock = null;
class FakeDate extends Date { constructor(...a){ if(a.length) super(...a); else super(FakeDate.now()) } static now(){ return clock ?? Date.now() } }
const folder = () => ({ getId:()=>'FOLDER', createFolder:()=>folder(), createFile:b=>{ const id='F'+(Object.keys(files).length+1); files[id]=b; return { getId:()=>id } } });
const trigger = { timeBased(){return this}, everyDays(){return this}, atHour(){return this}, inTimezone(){return this}, create(){ triggers.push({ getHandlerFunction:()=>'dailyJob' }) } };
const ctx = {
  console, Date: FakeDate, isNaN, JSON, Math, Set, Error, String, Number, Array, Object,
  PropertiesService:{ getScriptProperties:()=>({ getProperty:k=>store[k]??null, setProperty:(k,v)=>{store[k]=v} }) },
  SpreadsheetApp:{ create:()=>ss, openById:()=>ss },
  CacheService:{ getScriptCache:()=>({ get:k=>cache[k]??null, put:(k,v)=>{cache[k]=v}, remove:k=>{delete cache[k]} }) },
  LockService:{ getScriptLock:()=>({ tryLock:()=>true, releaseLock(){} }) },
  DriveApp:{ createFolder:folder, getFolderById:folder, getFileById:id=>({ getBlob:()=>files[id] }) },
  ScriptApp:{ getProjectTriggers:()=>triggers, newTrigger:()=>trigger },
  Utilities:{ base64Decode:s=>[...Buffer.from(s,'base64')], base64Encode:b=>Buffer.from(b).toString('base64'), newBlob:(bytes,mime,name)=>({ name, mime, getBytes:()=>bytes }), getUuid:()=>crypto.randomUUID(), DigestAlgorithm:{SHA_256:'s'}, Charset:{UTF_8:'u'},
    computeDigest:(a,v)=>[...crypto.createHash('sha256').update(String(v)).digest()].map(b=>b>127?b-256:b) },
  UrlFetchApp:{ fetch:(url,o)=>(/push$/.test(url) && pushed.push(JSON.parse(o.payload)), { getResponseCode:()=>200, getContentText:()=>'{}' }) },
  ContentService:{ createTextOutput:t=>({ setMimeType(){ return t } }), MimeType:{JSON:'j'} },
};
vm.createContext(ctx);
const src = ['Code.gs','Db.gs','Households.gs','Finance.gs'].map(f=>fs.readFileSync(dir+'/'+f,'utf8')).join('\n');
vm.runInContext(src + '\n;globalThis.__A = ACTIONS; globalThis.__setup = setup; globalThis.__daily = dailyJob; globalThis.__AppError = AppError;', ctx);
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

/* ---------- 財務 ---------- */
clock = Date.parse('2027-01-05T02:00:00Z');
store.CHANNEL_ACCESS_TOKEN = 'test';
const join = (uid, unit, name) => { const c = call('Uadmin','adminIssueCodes',{units:[unit]}).issued[0].code; return call(uid,'register',{code:c,name,phone:'0912345678'}) };
join('Uchair','5-3','主委'); join('Ufin','5-1','財委'); join('Usup','5-2','監委'); join('Ures','4-3','住戶');
assert(call('Ures','adminPositions').ERR==='forbidden', '一般住戶不能看職位設定');
[['主任委員','Uchair'],['財務委員','Ufin'],['監察委員','Usup']].forEach(([position,userId])=>call('Uadmin','adminSetPosition',{position,userId}));
assert(call('Uadmin','adminPositions').positions.map(p=>p.userId).join()==='Uchair,Ufin,Usup', '職位設定頁列出現任委員');

const fee = (o={}) => ({item:'管理費',periods:['2027-1'],amount:'7600',paidOn:'2027-01-05',last5:'12345',...o});
assert(call('Ures','financeHome').open===false && call('Ures','financeHome').balance===null, '未設定起始餘額時尚未啟用');
assert(call('Ures','submitPayment',fee()).ERR==='not_open', '未啟用時不能送單');
assert(call('Ures','setOpening',{amount:'1',date:'2027-01-01'}).ERR==='forbidden', '住戶不能設定起始餘額');
assert(call('Ufin','setOpening',{amount:'1.5',date:'2027-01-01'}).ERR==='bad_request', '起始餘額只收整數');
call('Ufin','setOpening',{amount:'100,000',date:'2027-01-01'});
assert(call('Ures','financeHome').balance===100000, '設定起始餘額');
assert(call('Ures','financeHome').fee===7600 && call('Usup','financeHome').fee===8800, '各戶管理費預設金額');
assert(call('Ures','financeHome').periods.map(p=>p.key).join()==='2027-1,2027-2,2027-3', '可繳期別');

for (const amount of ['0','-5','1.5','12000+4000','7600元','']) assert(call('Ures','submitPayment',fee({amount})).ERR==='bad_request', '金額不接受「'+amount+'」');
assert(call('Ures','submitPayment',fee({paidOn:'2027-01-06'})).ERR==='bad_request', '日期不能是未來');
assert(call('Ures','submitPayment',fee({paidOn:'2027-02-30'})).ERR==='bad_request', '日期要存在');
assert(call('Ures','submitPayment',fee({periods:['2026-3']})).ERR==='bad_request', '不能選啟用前的期別');
const p1 = call('Ures','submitPayment',fee({requestId:'r1'}));
assert(p1.id==='RM2027-001', '繳款單號');
const pushes = pushed.length;
assert(call('Ures','submitPayment',fee({requestId:'r1'})).id===p1.id && sheets.payments.data.length===2 && pushed.length===pushes, '重送不重複建立、不重複通知');
assert(pushed.at(-1).to==='Ufin' && !/12345/.test(pushed.at(-1).messages[0].text), '通知財委且不含帳號');
assert(call('Ures','submitPayment',fee()).ERR==='duplicate', '同一期不能重複回報');
assert(call('Ures','financeHome').balance===100000, '待確認不計入餘額');
assert(call('Uchair','decidePayment',{id:p1.id,approve:true}).ERR==='forbidden', '主委不能確認入帳');
assert(call('Ufin','decidePayment',{id:p1.id,approve:false}).ERR==='bad_request', '退回必須填理由');
call('Ufin','decidePayment',{id:p1.id,approve:false,reason:'金額不符'});
assert(call('Ures','entryDetail',{id:p1.id}).reason==='金額不符', '住戶看得到退回理由');
const p2 = call('Ures','submitPayment',fee({periods:['2027-2','2027-1','2027-1'],amount:15200}));
assert(p2.id==='RM2027-002' && call('Ures','entryDetail',{id:p2.id}).periods.length===2, '退回後可重送，一次可繳兩期');
call('Ufin','decidePayment',{id:p2.id,approve:true});
assert(call('Ures','financeHome').balance===115200, '入帳後計入餘額');
assert(call('Ufin','decidePayment',{id:p2.id,approve:false,reason:'x'}).ERR==='conflict', '已入帳不能再改');
assert(call('Ures','cancelEntry',{id:p2.id}).ERR==='conflict', '已入帳不能撤回');

const pdf = Buffer.from('%PDF-1').toString('base64');
const claim = (o={}) => ({kind:'CR',item:'耗材費',detail:'垃圾袋',amount:'1,400',spentOn:'2027-01-04',bankName:'測試銀行',bankCode:'000',account:'0000-1111-2222',accountName:'住戶',receipts:[{mime:'application/pdf',data:pdf}],...o});
assert(call('Ures','submitExpense',claim({receipts:[{mime:'text/html',data:'x'}]})).ERR==='bad_request', '收據只收圖片或 PDF');
assert(call('Ures','submitExpense',claim({account:'12'})).ERR==='bad_request', '帳號格式檢查');
assert(call('Ures','submitExpense',claim({kind:'RE'})).ERR==='forbidden', '住戶不能出帳');
const c1 = call('Ures','submitExpense',claim({detail:'=垃圾袋'}));
assert(c1.id==='CR2027-001' && pushed.at(-1).to==='Usup', '請款送出並通知監委');
const d1 = call('Ures','entryDetail',{id:c1.id});
assert(d1.detail==='垃圾袋', '開頭的等號會去掉');
assert(d1.accountHint==='末四碼 2222' && !JSON.stringify(d1).includes('000011112222'), '明細不回傳完整帳號');
assert(call('Ures','receipt',{id:c1.id,index:0}).data===pdf, '可以讀回收據');
join('Uother2','3-1','鄰居');
assert(call('Uother2','entryDetail',{id:c1.id}).ERR==='forbidden' && call('Uother2','receipt',{id:c1.id,index:0}).ERR==='forbidden', '別戶看不到明細與收據');
assert(call('Uother2','cancelEntry',{id:c1.id}).ERR==='forbidden', '別戶不能撤回');
assert(call('Ufin','reviewExpense',{id:c1.id,approve:true}).ERR==='forbidden' && call('Uchair','reviewExpense',{id:c1.id,approve:true}).ERR==='forbidden', '只有監委能審核');
assert(call('Ufin','completePayout',{id:c1.id}).ERR==='conflict', '沒審核不能撥款');
assert(call('Usup','financeHome').todo.review.length===1 && call('Ures','financeHome').todo.review.length===0, '待審核只出現在監委');
call('Usup','reviewExpense',{id:c1.id,approve:true});
assert(call('Usup','payoutInfo',{id:c1.id}).ERR==='forbidden', '監委看不到完整帳號');
assert(call('Ufin','payoutInfo',{id:c1.id}).account==='000011112222', '財委撥款時看得到完整帳號');
assert(sheets.audit.data.some(r=>r[2]==='view_account' && r[3]===c1.id), '查看帳號留下紀錄');
assert(call('Ures','financeHome').balance===115200, '待撥款不扣餘額');
call('Ufin','completePayout',{id:c1.id});
assert(call('Ures','financeHome').balance===113800, '結案後扣除餘額');
assert(call('Ufin','payoutInfo',{id:c1.id}).ERR==='conflict', '結案後不再顯示完整帳號');

const s1 = call('Usup','submitExpense',claim());
assert(pushed.at(-1).to==='Uchair', '監委的請款通知主委審核');
assert(call('Usup','reviewExpense',{id:s1.id,approve:true}).ERR==='forbidden', '監委不能審核自己的請款');
assert(call('Uchair','reviewExpense',{id:s1.id,approve:false,reason:'重複'}).status==='rejected', '主委代審監委的請款');
const e1 = call('Ufin','submitExpense',{kind:'RE',item:'清潔費',detail:'1 月清潔',amount:4000,spentOn:'2027-01-05'});
assert(e1.id==='RE2027-001', '財委出帳不需帳號與收據');
assert(call('Ufin','cancelEntry',{id:e1.id}).status==='cancelled', '待審核可以撤回');

const lg = call('Uother2','ledger');
assert(lg.rows.length===2 && !JSON.stringify(lg).match(/住戶|2222|12345/), '收支明細只有已入帳與已結案，不含姓名與帳號');
const fs1 = call('Usup','feeStatus',{period:'2027-1'});
assert(fs1.units.find(u=>u.unit==='4-3').state==='confirmed' && fs1.units.filter(u=>u.state==='none').length===11, '各戶繳費狀況');
assert(call('Ures','feeStatus').ERR==='forbidden', '住戶不能看各戶繳費狀況');
call('Ufin','setFee',{unit:'4-2',amount:10800});
assert(call('Ufin','feeStatus').units.find(u=>u.unit==='4-2').fee===10800, '修改單戶管理費');
assert(call('Ufin','setOpening',{amount:'1',date:'2027-01-02'}).ERR==='conflict', '有資料後不能改起算日期');

const daily = day => { clock = Date.parse(day+'T01:00:00Z'); const n = pushed.length; ctx.__daily(); return pushed.slice(n) };
const d10 = daily('2027-01-10');
assert(d10.map(m=>m.to).sort().join()==='Uchair,Ufin,Uother2,Usup', '10 日只提醒還沒繳的戶');
assert(daily('2027-01-11').length===0 && daily('2027-02-10').length===0, '其他日子不提醒');
assert(daily('2027-01-20').length===7, '20 日催繳並通知三位委員');
clock = Date.parse('2027-12-02T01:00:00Z');
assert(call('Ures','financeHome').periods.at(-1).key==='2028-1', '12 月起可預繳明年第一期');
