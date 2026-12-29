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
  getDataRange(){ return this.getRange(1,1,data.length,Math.max(...data.map(r=>r.length))) },
  clear(){ data.length=0 }, insertRowsAfter(){}, setFrozenRows(){} } }
const ss = { getId:()=>'SS', getUrl:()=>'url', getSheets:()=>Object.values(sheets),
  getSheetByName:n=>sheets[n]||null, insertSheet:n=>(sheets[n]=mkSheet(n)), deleteSheet(){} };
const store = {}; const cache = {}; const files = {}; const pushed = []; const triggers = [];
// 可以指定「現在」的時鐘，用來測試期別與每日提醒
let clock = null;
class FakeDate extends Date { constructor(...a){ if(a.length) super(...a); else super(FakeDate.now()) } static now(){ return clock ?? Date.now() } }
const put = b => { const id='F'+(Object.keys(files).length+1); files[id]=b; return id };
const docs = [];
// Drive：每個項目記住自己在哪個資料夾，moveTo 才驗得到
const drive = {}; const reports = {};
const iter = list => { let i=0; return { hasNext:()=>i<list.length, next:()=>list[i++] } };
const item = (id, name, parent, isFolder) => drive[id] = { id, name, parent, isFolder, trashed:false, getId:()=>id, getName:()=>drive[id].name, isTrashed:()=>drive[id].trashed, moveTo:f=>{ drive[id].parent=f.getId() },
  getBlob:()=>files[id], getAs:()=>({ setName(n){ return { name:n, getBytes:()=>[...Buffer.from('PDF')] } } }), makeCopy:(n,f)=>item(put(files[id]), n, f.getId()),
  createFolder:n=>item('D'+(Object.keys(drive).length+1), n, id, true), createFile:b=>item(put(b), b.name, id),
  getFolders:()=>iter(kids(id,true)), getFoldersByName:n=>iter(kids(id,true).filter(x=>x.name===n)), getFilesByName:n=>iter(kids(id,false).filter(x=>x.name===n)) };
const kids = (id, isFolder) => Object.values(drive).filter(x=>x.parent===id && !!x.isFolder===isFolder);
const tree = id => Object.fromEntries(Object.values(drive).filter(x=>x.parent===id).map(x=>[x.name, x.isFolder ? tree(x.id) : 1]));
const report = name => { const tabs={ Sheet1:mkSheet('Sheet1') }; const x=item(put({}), name, 'ROOT'); return reports[x.id] = { tabs, getId:()=>x.id, getSheetByName:n=>tabs[n]||null, insertSheet:n=>(tabs[n]=mkSheet(n)), deleteSheet:t=>{ delete tabs[t.name] } } };
const trigger = name => ({ timeBased(){return this}, everyDays(){return this}, atHour(){return this}, inTimezone(){return this}, after(){return this}, create(){ triggers.push({ getHandlerFunction:()=>name }) } });
let batches = 0;
const ctx = {
  console, Date: FakeDate, isNaN, JSON, Math, Set, Error, String, Number, Array, Object,
  PropertiesService:{ getScriptProperties:()=>({ getProperties:()=>({...store}), setProperty:(k,v)=>{store[k]=v} }) },
  SpreadsheetApp:{ create:n=>n==='樂澤居系統資料'?ss:report(n), openById:id=>reports[id]||ss, flush:()=>{} },
  CacheService:{ getScriptCache:()=>({ get:k=>cache[k]??null, getAll:ks=>Object.fromEntries(ks.filter(k=>k in cache).map(k=>[k,cache[k]])), put:(k,v)=>{ if(v.length>1e5) throw new Error('太大'); cache[k]=v }, remove:k=>{delete cache[k]} }) },
  LockService:{ getScriptLock:()=>({ tryLock:()=>true, releaseLock(){} }) },
  DriveApp:{ createFolder:n=>item('D'+(Object.keys(drive).length+1), n, 'ROOT', true), getFolderById:id=>drive[id], getFileById:id=>drive[id] },
  DocumentApp:{ ParagraphHeading:{TITLE:'t',HEADING1:'1',HEADING2:'2'}, create:()=>{ const lines=[]; const id=put({}); item(id,'doc','ROOT'); docs.push(lines); const img={ getWidth:()=>900, getHeight:()=>600, setWidth(){return img}, setHeight(){return img} };
    return { getId:()=>id, saveAndClose(){}, getBody:()=>({ appendParagraph:t=>{ lines.push(t); return { setHeading(){} } }, appendImage:()=>{ lines.push('[圖片]'); return img } }) } } },
  ScriptApp:{ getProjectTriggers:()=>[...triggers], newTrigger:trigger, deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1) },
  Utilities:{ base64Decode:s=>[...Buffer.from(s,'base64')], base64Encode:b=>Buffer.from(b).toString('base64'), newBlob:(bytes,mime,name)=>({ name, mime, getBytes:()=>bytes }), getUuid:()=>crypto.randomUUID(), DigestAlgorithm:{SHA_256:'s'}, Charset:{UTF_8:'u'},
    computeDigest:(a,v)=>[...crypto.createHash('sha256').update(String(v)).digest()].map(b=>b>127?b-256:b) },
  UrlFetchApp:{ fetch:(url,o)=>(/push$/.test(url) && pushed.push(JSON.parse(o.payload)), { getResponseCode:()=>200, getContentText:()=>'{}' }), fetchAll:list=>{ batches++; list.forEach(o=>ctx.UrlFetchApp.fetch(o.url,o)) } },
  ContentService:{ createTextOutput:t=>({ setMimeType(){ return t } }), MimeType:{JSON:'j'} },
};
vm.createContext(ctx);
const src = ['Code.gs','Db.gs','Households.gs','Finance.gs','Meetings.gs','Lottery.gs','Info.gs','Archive.gs'].map(f=>fs.readFileSync(dir+'/'+f,'utf8')).join('\n');
vm.runInContext(src + '\n;globalThis.__A = ACTIONS; globalThis.__setup = setup; globalThis.__begin = beginRequest_; globalThis.__save = saveTableCache_; globalThis.__post = doPost; globalThis.__docs = buildPendingDocs; globalThis.__archive = runArchives; globalThis.__daily = dailyJob; globalThis.__pick = pickLot_; globalThis.__AppError = AppError;', ctx);
const A = ctx.__A;
store.ADMIN_USER_IDS = 'Uadmin';
ctx.__setup();
const call = (uid, action, p={}) => { ctx.__begin(); try { return A[action]({userId:uid, lineName:'x'}, p) } catch(e){ return { ERR: e.code||e.message } } finally { ctx.__save() } };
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

/* ---------- 會議 ---------- */
clock = Date.parse('2027-12-10T10:00:00Z');
const mt = (o={}) => ({type:'general',date:'2027-12-20',time:'19:30',place:'一樓大廳',agenda:'年度報告',recorders:['Ures'],...o});
assert(call('Ures','createMeeting',mt()).ERR==='forbidden', '只有主委能建立會議');
assert(call('Uchair','createMeeting',mt({date:'2027-12-09'})).ERR==='bad_request', '會議日期不能是過去');
let n0 = pushed.length;
const g = call('Uchair','createMeeting',mt({requestId:'m1'})).id;
assert(call('Uchair','createMeeting',mt({requestId:'m1'})).id===g && pushed.length-n0===sheets.members.data.slice(1).filter(r=>!r[6]).length, '建立會議通知全體住戶，重送不重複');
assert(call('Ures','meeting',{id:g}).title==='116 年第一次社區會議', '標題自動編號');
const g2 = call('Uchair','createMeeting',mt()).id;
assert(call('Ures','meeting',{id:g2}).title==='116 年第二次社區會議', '次數遞增');
assert(call('Uchair','cancelMeeting',{id:g2}).status==='cancelled' && call('Ures','meetings').rows.length===1, '取消會議');
assert(call('Ures','saveMinute',{id:g,section:'主席致詞',content:'x'}).ERR==='conflict', '開始前不能寫紀錄');
n0 = pushed.length; call('Uchair','updateMeeting',mt({id:g,agenda:'改議程'})); assert(pushed.length===n0, '只改議程不再通知');
call('Uchair','updateMeeting',mt({id:g,time:'20:00'})); assert(pushed.length>n0 && /變更/.test(pushed.at(-1).messages[0].text), '改時間會通知住戶');
assert(call('Uchair','updateMeeting',mt({id:g,date:'2027-12-01'})).ERR==='bad_request', '不能改到過去');
const g3 = call('Uchair','createMeeting',mt()).id, g4 = call('Uchair','createMeeting',mt()).id; call('Uchair','cancelMeeting',{id:g3});
const g5 = call('Uchair','createMeeting',mt()).id; assert(new Set([g,g4,g5].map(id=>call('Ures','meeting',{id}).title)).size===3, '取消後次數不會重複');
[g4,g5].forEach(id=>call('Uchair','cancelMeeting',{id}));
clock = Date.parse('2027-12-20T11:30:00Z');
call('Uchair','startMeeting',{id:g});
assert(call('Uother2','meetingQr',{id:g}).ERR==='forbidden', '一般住戶拿不到簽到碼');
const token = () => call('Ures','meetingQr',{id:g}).url.split('/').pop();
const t1 = token();
assert(/^[a-z0-9]{12}$/.test(t1), '簽到碼格式');
assert(call('Uother2','checkIn',{id:g,token:'bad'}).ERR==='expired', '錯的簽到碼被拒');
clock += 60e3; assert(token()!==t1 && call('Uother2','checkIn',{id:g,token:t1}).unit==='3-1', '60 秒內的簽到碼仍可用');
clock += 60e3; assert(call('Ufin','checkIn',{id:g,token:t1}).ERR==='expired', '過期的簽到碼被拒');
assert(call('Ufin','setProxies',{id:g,units:['2-2']}).ERR==='forbidden', '沒簽到不能代理');
call('Uother2','setProxies',{id:g,units:['5-1','2-2','3-1']});
assert(call('Ures','meeting',{id:g}).attendance.length===3, '一人可代理多戶，每戶計一次');
call('Ures','checkIn',{id:g,token:token()});
assert(call('Ures','setProxies',{id:g,units:['2-2']}).ERR==='conflict', '已被代理的戶不能重複代理');
call('Ufin','checkIn',{id:g,token:token()});
assert(call('Ures','meeting',{id:g}).attendance.find(a=>a.unit==='5-1').proxyBy==='', '本人到場後取代代理');
assert(call('Ures','setAttendance',{id:g,unit:'2-3',present:true,proxyBy:'4-1'}).ERR==='bad_request', '代理的戶必須在場');
call('Ures','setAttendance',{id:g,unit:'5-3',present:true}); call('Ures','setAttendance',{id:g,unit:'2-3',present:true,proxyBy:'5-3'});
call('Ures','setAttendance',{id:g,unit:'5-3',present:false});
assert(!call('Ures','meeting',{id:g}).attendance.some(a=>['5-3','2-3'].includes(a.unit)), '取消出席時一併取消代理');
assert(call('Uother2','setAttendance',{id:g,unit:'5-3',present:true}).ERR==='forbidden', '一般住戶不能代勾');

assert(call('Uchair','submitMeeting',{id:g}).ERR==='bad_request', '沒有紀錄不能送審');
call('Ures','saveMinute',{id:g,section:'議題決議',group:'向建商提議事項',content:'修繕外牆',yes:4,no:1});
assert(call('Ures','saveMinute',{id:g,section:'議題決議',content:'x',yes:10,no:5}).ERR==='bad_request', '票數不能超過戶數');
assert(call('Ures','saveMinute',{id:g,section:'討論',content:'x'}).ERR==='bad_request', '程序要符合會議類型');
call('Uchair','saveMinute',{id:g,section:'主席致詞',content:'感謝大家'});
const chairMin = call('Ures','meeting',{id:g}).minutes.find(m=>m.section==='主席致詞');
assert(!chairMin.canEdit && call('Ures','deleteMinute',{id:g,minuteId:chairMin.id}).ERR==='forbidden', '紀錄人不能改別人的條目');
assert(call('Uother2','meeting',{id:g}).minutes.length===0, '定稿前一般住戶看不到內容');
const rot = {主任委員:'Ures',財務委員:'Uother2',監察委員:'Usup'};
assert(call('Ures','saveMinute',{id:g,rotation:{...rot,財務委員:'Ures'}}).ERR==='bad_request', '三個職位要不同人');
call('Ures','saveMinute',{id:g,rotation:rot,content:'自 117 年起'});
assert(call('Uchair','saveMinute',{id:g,rotation:rot}).ERR==='duplicate', '輪替項目只能有一個');
call('Ures','addAttachment',{id:g,name:'現場照片.jpg',file:{mime:'image/jpeg',data:'QUJD'}});
const att = call('Ures','meeting',{id:g}).attachments[0];
assert(call('Uother2','meetingFile',{id:g,attachmentId:att.id}).ERR==='forbidden' && call('Ufin','meetingFile',{id:g,attachmentId:att.id}).data==='QUJD', '定稿前附件只有委員與紀錄人可看');
call('Ures','setNextMeeting',{id:g,text:'117 年 6 月'});

assert(call('Ures','submitMeeting',{id:g}).ERR==='forbidden', '只有主委能送審');
call('Uchair','submitMeeting',{id:g});
assert(call('Ures','saveMinute',{id:g,section:'主席致詞',content:'x'}).ERR==='conflict', '審核中鎖定編輯');
assert(call('Ures','decideMeeting',{id:g,approve:true}).ERR==='forbidden', '非委員不能審核');
call('Uchair','decideMeeting',{id:g,approve:true});
assert(call('Uchair','decideMeeting',{id:g,approve:true}).ERR==='conflict', '不能重複審核');
assert(call('Ufin','meetings').rows[0].needsMe && !call('Uchair','meetings').rows[0].needsMe, '列表標示輪到誰審核');
assert(call('Ufin','decideMeeting',{id:g,approve:false}).ERR==='bad_request', '退回要寫理由');
assert(call('Ufin','decideMeeting',{id:g,approve:false,reason:'票數有誤'}).status==='open', '退回後回到編輯');
assert(call('Ures','meeting',{id:g}).returned.reason==='票數有誤', '紀錄人看得到退回理由');
call('Uchair','submitMeeting',{id:g});
assert(call('Uchair','meeting',{id:g}).approvals.every(a=>!a.decision), '重新送審後全部重新表決');
const at = day => { clock = Date.parse(day+'T01:00:00Z'); const n = pushed.length; ctx.__daily(); return pushed.slice(n) };
assert(at('2027-12-23').length===0, '3 天內不催');
call('Usup','decideMeeting',{id:g,approve:true});
assert(at('2027-12-24').map(m=>m.to).sort().join()==='Uchair,Ufin', '超過 3 天每日提醒還沒審核的委員');
assert(at('2027-12-30').filter(m=>/尚未定稿/.test(m.messages[0].text)).map(m=>m.to).join()==='Uchair', '第 10 天通知主委');
assert(call('Ures','meetings').offices.length===0, '定稿前不能就任');
call('Uchair','decideMeeting',{id:g,approve:true});
const docs0 = docs.length, sends0 = batches;
const fin = call('Ufin','decideMeeting',{id:g,approve:true});
assert(fin.status==='final', '全數通過後定稿');
assert(docs.length===docs0 && batches===sends0+1 && fin.views[0].data.pdfPending && !fin.views[0].data.hasPdf && triggers.some(t=>t.getHandlerFunction()==='buildPendingDocs'), '定稿時不等文件產生，通知一次送出');
ctx.__docs(); assert(docs.length===docs0+1 && !triggers.some(t=>t.getHandlerFunction()==='buildPendingDocs') && triggers.length===1, '背景產生文件後移除觸發器');
ctx.__docs(); assert(docs.length===docs0+1, '已有文件不重複產生');
const text = docs.at(-1).join('\n');
assert(/出席：3-1（代 2-2）、4-3、5-1，共 4 戶/.test(text), '文件出席格式');
assert(/表決：同意 4 票、不同意 1 票/.test(text) && /主任委員 住戶（4-3）/.test(text) && /\[圖片\]/.test(text) && /117 年 6 月/.test(text), '文件包含票數、輪替、圖片、下次會議');
assert(call('Uother2','meeting',{id:g}).minutes.length===3 && call('Uother2','meetingFile',{id:g,attachmentId:'pdf'}).mime==='application/pdf', '定稿後公開紀錄與 PDF');
assert(call('Ures','meetings').offices.map(o=>o.position).join()==='主任委員' && call('Usup','meetings').offices.length===0, '新任委員待就任，連任者不用');
clock += 1000;
assert(call('Uother2','acceptPosition',{id:g,position:'主任委員'}).ERR==='conflict', '不能就任別人的職位');
assert(call('Ures','acceptPosition',{id:g,position:'主任委員'}).positions.join()==='主任委員' && call('Uchair','me').positions.length===0, '就任後前任權限移除');
assert(call('Ures','meetings').offices.length===0, '就任後不再提示');
clock = Date.parse('2028-01-03T01:00:00Z');
const c2 = call('Ures','createMeeting',mt({type:'committee',date:'2028-01-05',recorders:[]})).id;
assert(pushed.at(-1).messages[0].text.includes('117 年管委會會議'), '內部會議標題');
call('Ures','startMeeting',{id:c2});
const ct = call('Ures','meetingQr',{id:c2}).url.split('/').pop();
assert(call('Uchair','checkIn',{id:c2,token:ct}).ERR==='forbidden', '非委員不能簽到內部會議');
call('Usup','checkIn',{id:c2,token:ct});
assert(call('Usup','setProxies',{id:c2,units:['2-1']}).ERR==='bad_request', '內部會議不能代理');

/* 開發期間由兩個人測完整流程：管理員把三個職位指定給兩人 */
clock += 1000;
const [t1p, t2p] = ['Ures','Uother2'];
[['主任委員',t1p],['財務委員',t1p],['監察委員',t2p]].forEach(([position,userId])=>call('Uadmin','adminSetPosition',{position,userId}));
const c3 = call(t1p,'createMeeting',mt({type:'committee',date:'2028-01-05',recorders:[]})).id;
call(t1p,'startMeeting',{id:c3}); call(t2p,'checkIn',{id:c3,token:call(t1p,'meetingQr',{id:c3}).url.split('/').pop()});
call(t1p,'saveMinute',{id:c3,section:'討論',content:'測試'}); call(t1p,'submitMeeting',{id:c3});
assert(call(t1p,'decideMeeting',{id:c3,approve:true}).status==='review' && call(t2p,'decideMeeting',{id:c3,approve:true}).status==='final', '兩個人兼任三個職位可以走完定稿');

{
/* ---------- 抽籤（主委 4-3 Ures、監委 3-1 Uother2） ---------- */
clock = Date.parse('2028-12-20T11:00:00Z');
const g9 = call('Ures','createMeeting',mt({date:'2028-12-20',recorders:[]})).id;
assert(call('Ures','startLottery',{meetingId:g9,year:'2029'}).ERR==='conflict', '會議開始前不能抽籤');
call('Ures','startMeeting',{id:g9});
const chk = u => call(u,'checkIn',{id:g9,token:call('Ures','meetingQr',{id:g9}).url.split('/').pop()});
assert(call('Uother2','startLottery',{meetingId:g9,year:'2029'}).ERR==='forbidden', '只有主委能開始抽籤');
chk('Ures');
assert(call('Ures','parking',{}).can.start===g9, '主委看到可以開始抽籤');
const lt = call('Ures','startLottery',{meetingId:g9,year:'2029'}).id;
assert(call('Ures','startLottery',{meetingId:g9,year:'2029'}).ERR==='conflict', '不能同時開兩次');
assert(call('Uother2','drawLot',{id:lt,unit:'3-1'}).ERR==='forbidden', '沒簽到不能抽');
chk('Uother2'); call('Uother2','setProxies',{id:g9,units:['2-2']});
const d1 = call('Uother2','drawLot',{id:lt,unit:'3-1'}), d2 = call('Uother2','drawLot',{id:lt,unit:'2-2'});
assert(d1.lot>=1 && d1.lot<=12 && d2.lot!==d1.lot, '自己與代理的戶各抽一支，不重複');
assert(call('Uother2','drawLot',{id:lt,unit:'3-1'}).lot===d1.lot && call('Uother2','drawLot',{id:lt,unit:'3-1'}).already, '重複抽還是同一支');
assert(call('Ures','drawLot',{id:lt,unit:'2-2'}).ERR==='forbidden', '不能替沒代理的戶抽');
assert(call('Ures','submitMeeting',{id:g9}).ERR, '抽籤中不能送審');
assert(call('Uother2','closeLottery',{id:lt}).ERR==='forbidden', '只有主委能結束抽籤');
call('Ures','closeLottery',{id:lt});
let pk = call('Ures','parking',{});
assert(pk.open===null && pk.result.lots.length===12 && new Set(pk.result.lots.map(x=>x.lot)).size===12, '結束後 12 戶都有不同的籤');
assert(pk.result.lots.find(x=>x.unit==='3-1').lot===d1.lot, '已抽的籤不變');
assert(call('Uother2','drawLot',{id:lt,unit:'3-1'}).ERR==='conflict', '結束後不能再抽');
const lm = call('Ures','meeting',{id:g9}).minutes.find(m=>m.kind==='lottery');
assert(/118 年機車格抽籤結果/.test(lm.content) && !lm.canEdit && call('Ures','deleteMinute',{id:g9,minuteId:lm.id}).ERR==='forbidden', '結果寫進會議紀錄且不能修改');
assert(pk.result.needsImage && call('Ures','saveLotteryImage',{id:lt,file:{mime:'image/png',data:'QUJD'}}).id===lt, '結果圖存成附件');
assert(call('Ures','meeting',{id:g9}).attachments.length===1 && !call('Ures','parking',{}).result.needsImage && call('Ures','saveLotteryImage',{id:lt,file:{mime:'image/png',data:'QUJD'}}).ERR==='conflict', '結果圖只存一次');
const lotOf = u => call('Ures','parking',{}).result.lots.find(x=>x.unit===u).lot;
const [a0,b0] = [lotOf('3-1'),lotOf('4-3')];
assert(call('Uother2','requestSwap',{id:lt,unit:'3-1'}).ERR==='bad_request', '不能和自己交換');
const sw = call('Uother2','requestSwap',{id:lt,unit:'4-3'}).id;
assert(call('Uother2','requestSwap',{id:lt,unit:'4-3'}).ERR==='conflict', '同時只能有一筆交換');
assert(call('Ures','decideSwap',{id:sw,approve:true}).ERR==='conflict', '對方同意前不能核准');
assert(call('Uother2','respondSwap',{id:sw,approve:true}).ERR==='forbidden', '不能替對方同意');
call('Ures','respondSwap',{id:sw,approve:true});
assert(lotOf('3-1')===a0, '核准前不生效');
assert(call('Uother2','decideSwap',{id:sw,approve:true}).ERR==='forbidden', '只有主委能核准');
call('Ures','decideSwap',{id:sw,approve:true});
assert(lotOf('3-1')===b0 && lotOf('4-3')===a0, '核准後對調');
assert(call('Ures','setLot',{id:lt,unit:'3-1',lot:a0}).ERR==='bad_request', '主委修改要寫理由');
const sw2 = call('Uother2','requestSwap',{id:lt,unit:'4-3'}).id;
call('Ures','setLot',{id:lt,unit:'3-1',lot:a0,reason:'登記錯誤'});
assert(lotOf('3-1')===a0 && lotOf('4-3')===b0 && new Set(call('Ures','parking',{}).result.lots.map(x=>x.lot)).size===12, '主委修改後仍一戶一籤');
assert(call('Ures','respondSwap',{id:sw2,approve:true}).ERR==='conflict', '主委修改後，舊的交換失效');
assert(sheets.draws.data.length-1===12+2+2, '抽籤紀錄只新增不覆蓋');
assert(call('Uother2','parking',{}).changes[0].reason==='登記錯誤', '修改理由公開');
assert(call('Ures','voidLottery',{id:lt,reason:'x'}).ERR==='forbidden', '主委不能作廢重抽');
assert(call('Uadmin','voidLottery',{id:lt}).ERR==='bad_request', '作廢要寫理由');
call('Uadmin','voidLottery',{id:lt,reason:'測試'});
assert(call('Ures','parking',{}).result===null && call('Ures','meeting',{id:g9}).minutes.length===0 && call('Ures','meeting',{id:g9}).attachments.length===0, '作廢後清空結果與紀錄');
const all12 = Object.fromEntries(['2','3','4','5'].flatMap(f=>['1','2','3'].map(n=>f+'-'+n)).map((u,i)=>[u,i+1]));
assert(call('Ures','enterLottery',{year:'2028',lots:{...all12,'2-1':2}}).ERR==='bad_request', '登記既有結果不能重複籤號');
assert(call('Uother2','enterLottery',{year:'2028',lots:all12}).ERR==='forbidden', '一般委員不能登記既有結果');
call('Ures','enterLottery',{year:'2028',lots:all12});
assert(call('Uother2','parking',{}).result.name==='117 年機車格抽籤' && lotOf('5-3')===12, '登記既有結果');
assert(call('Ures','enterLottery',{year:'2028',lots:all12}).ERR==='duplicate', '同一年只能有一份');
const lt2 = call('Ures','startLottery',{meetingId:g9,year:'2029'}).id;
assert(call('Ures','adminVoidMeeting',{id:g9,reason:'x'}).ERR==='forbidden', '主委不能刪除會議');
call('Uadmin','adminVoidMeeting',{id:g9,reason:'測試會議'});
assert(!call('Ures','meetings').rows.some(m=>m.id===g9) && call('Ures','parking',{}).open===null, '清除測試會議時一併作廢抽籤');
const freq = Array(12).fill(0); for(let i=0;i<24000;i++) freq[ctx.__pick({})-1]++;
assert(Math.max(...freq)<2300 && Math.min(...freq)>1700, '每支籤機率相同（'+Math.min(...freq)+'–'+Math.max(...freq)+'／24000）');
}
/* ---------- 社區資訊 ---------- */
{
[['主任委員','Uchair'],['財務委員','Ufin'],['監察委員','Usup']].forEach(([position,userId])=>call('Uadmin','adminSetPosition',{position,userId}));
const save = (u, section, value) => call(u,'saveInfo',{section,value});
let inf = call('Ures','info');
assert(call('Ustranger','info').ERR==='not_registered' && call('Ustranger','saveInfo',{section:'gate',value:{code:'1'}}).ERR==='not_registered', '沒登記看不到也不能改社區資訊');
assert(inf.gate.code==='' && inf.vendors.length===0 && inf.areas['5-3']==='30.45' && !inf.can.edit && !inf.can.bank, '預設內容');
assert(inf.officers.length===3 && inf.officers[1].name==='財委' && inf.officers[1].unit==='5-1', '委員聯絡資訊來自目前職位');
assert(save('Ures','gate',{code:'0000'}).ERR==='forbidden', '一般住戶不能改');
save('Usup','gate',{code:'*0000#',note:'側門'});
assert(call('Ures','info').gate.code==='*0000#', '委員更新柵門密碼，住戶看得到');
assert(!sheets.audit.data.some(r=>r.join().includes('*0000#')), '柵門密碼不寫進稽核紀錄');
const bank = {bankName:'測試銀行',bankCode:'000',account:'0000-0000-0000',accountName:'測試戶名'};
assert(save('Usup','bank',bank).ERR==='forbidden', '監委不能改匯款帳戶');
assert(save('Ufin','bank',{...bank,account:'12'}).ERR==='bad_request', '帳號格式要正確');
save('Ufin','bank',bank);
assert(call('Ures','info').bank.account==='000000000000' && call('Ufin','info').can.bank && !call('Usup','info').can.bank, '財委更新匯款帳戶，保留開頭的 0');
const v1 = {type:'水電',name:'測試水電',phone:'02-0000-0000#12'};
assert(save('Usup','vendors',[{...v1,type:'x'}]).ERR==='bad_request' && save('Usup','vendors',[{...v1,phone:'javascript:1'}]).ERR==='bad_request', '廠商類別與電話檢查');
save('Usup','vendors',[v1]); assert(call('Ures','info').vendors[0].name==='測試水電', '更新廠商');
assert(save('Usup','lock',{text:'a',url:'http://x.com'}).ERR==='bad_request' && save('Usup','lock',{text:'a',url:'javascript:alert(1)'}).ERR==='bad_request', '連結只收 https');
save('Usup','lock',{text:'步驟一\n步驟二',url:'https://example.com/a'}); assert(call('Ures','info').lock.text.includes('\n'), '電子鎖說明');
assert(save('Usup','cars',{'2-1':'5'}).ERR==='bad_request', '汽車車位固定，不能更新');
const cars = call('Ures','info').cars;
assert(Object.keys(cars).length===12 && new Set(Object.values(cars)).size===12 && cars['4-2']==='9' && cars['2-2']==='3a' && cars['5-3']==='10', '12 戶各有一個汽車車位');
assert(save('Usup','areas',{...inf.areas,'2-1':'abc'}).ERR==='bad_request', '坪數要是數字');
save('Usup','areas',{...inf.areas,'2-1':'40.5'}); assert(call('Ures','info').areas['2-1']==='40.5', '更新坪數');
assert(save('Usup','seq_RM2027','1').ERR==='bad_request' && save('Usup','constructor',{}).ERR==='bad_request', '不能寫入其他設定');
}
/* ---------- 讀取加速 ---------- */
{
let verified = 0, reads = 0, exp = Math.floor(ctx.Date.now()/1000)+600;
ctx.UrlFetchApp.fetch = url => { if(/verify$/.test(url)) verified++; return { getResponseCode:()=>200, getContentText:()=>JSON.stringify({sub:'Ures',name:'住戶',exp}) } };
const post = (action, payload, idToken='tok1') => JSON.parse(ctx.__post({postData:{contents:JSON.stringify({action,payload,idToken})}}));
assert(post('me').data.userId==='Ures' && post('me').ok && verified===1, '同一個 token 只向 LINE 驗證一次');
post('me',{},'tok2'); assert(verified===2, '不同 token 要重新驗證');
assert(!Object.keys(cache).some(k=>k.includes('tok1')), '快取的 key 不含 token 原文');
const now = ctx.Date.now(); clock = now + 601e3; post('me'); assert(verified===3, 'token 到期後不再使用快取'); clock = now;
exp = Math.floor(now/1000)+600;
for (const n of Object.keys(sheets)) { const get = sheets[n].getRange; sheets[n].getRange = (...a) => { const r = get(...a), v = r.getValues; r.getValues = () => { reads++; return v.call(r) }; return r } }
const b = post('batch',{calls:[{action:'me'},{action:'meetings'},{action:'info'},{action:'adminHouseholds'}]});
assert(b.data[0].data.userId==='Ures' && b.data[2].data.areas && b.data[3].code==='forbidden', 'batch 一次讀多項，權限各自檢查');
reads = 0; post('batch',{calls:[{action:'me'},{action:'meetings'},{action:'info'}]}); assert(reads===0, '沒有新資料時不必再讀試算表');
assert(post('batch',{calls:[{action:'updateProfile',payload:{name:'駭'}}]}).code==='bad_request' && post('batch',{calls:[{action:'batch',payload:{calls:[]}}]}).code==='bad_request', 'batch 不接受寫入動作');
post('updateProfile',{name:'新名字',phone:'0911222333'});
assert(post('me').data.member.name==='新名字', '寫入後立刻讀到新資料');
// 讀取途中有人寫入：讀到的舊內容不能蓋掉新的
ctx.__begin(); Object.keys(cache).filter(k=>k.startsWith('table_')).forEach(k=>delete cache[k]);
const slow = A.me({userId:'Ures',lineName:''}); const pending = vm.runInContext('request', ctx);
post('updateProfile',{name:'更新的名字',phone:'0911222333'});
vm.runInContext('(r)=>{ request = r }', ctx)(pending); ctx.__save();
assert(slow.member.name==='新名字' && post('me').data.member.name==='更新的名字', '同時讀寫時不會留下舊快取');
// 寫入的判斷直接讀試算表，不看快取
const row = sheets.members.data.find(r=>r[0]==='Ures' && !r[6]); row[6] = 'x';
assert(post('updateProfile',{name:'甲',phone:'0911222333'}).ok===false, '寫入前以試算表的內容為準'); row[6] = '';
// 會議寫入的回應直接附上最新內容，且和重新讀取的一樣
exp = 4e12; const as = (uid, action, payload) => { ctx.UrlFetchApp.fetch = url => ({ getResponseCode:()=>200, getContentText:()=>JSON.stringify({sub:uid,name:'x',exp}) }); return post(action,payload,'t-'+uid) };
call('Uadmin','adminSetPosition',{position:'主任委員',userId:'Uchair'});
const day = new Date(ctx.Date.now()+9*36e5).toISOString().slice(0,10);
const same = (w, uid) => { const id = w.data.views[0].payload.id; return JSON.stringify(w.data.views[0].data)===JSON.stringify(as(uid,'meeting',{id}).data) && JSON.stringify(w.data.views[1].data)===JSON.stringify(as(uid,'meetings').data) };
let w = as('Uchair','createMeeting',{type:'general',date:day,time:'19:30',place:'大廳',agenda:'',recorders:[]}); const mid = w.data.id;
assert(same(w,'Uchair'), '建立會議的回應附上會議與列表');
const steps = [['startMeeting',{}],['setAttendance',{unit:'4-2',present:true}],['setAttendance',{unit:'2-2',present:true,proxyBy:'4-2'}],['saveMinute',{section:'議題決議',group:'',content:'甲',yes:'3',no:'0'}],['setNextMeeting',{text:'明年'}],['setAttendance',{unit:'4-2',present:false}],['adminVoidMeeting',{reason:'測試'}]];
for (const [action,p] of steps) { const who = action==='adminVoidMeeting' ? 'Uadmin' : 'Uchair'; w = as(who,action,{id:mid,...p}); assert(w.ok && (action==='adminVoidMeeting' || same(w,who)), action+' 的回應和重新讀取的一致'); }
reads = 0; as('Uchair','meetings'); assert(reads===0, '寫入後的下一次讀取可以用快取');
}

{
// 年度歸檔
const arc = () => Object.values(drive).find(x=>x.name==='樂澤居歸檔');
const rep = name => Object.values(drive).filter(x=>x.name===name).map(x=>reports[x.id]);
const rows = (name, tab) => rep(name)[0].tabs[tab].data;
const bumpAll = () => Object.keys(cache).forEach(k=>delete cache[k]);
const runs = () => triggers.filter(t=>t.getHandlerFunction()==='runArchives').length;
const day = d => { clock = Date.parse(d+'T01:00:00Z'); const n = pushed.length; ctx.__daily(); if (runs()) ctx.__archive(); return pushed.slice(n) };
ctx.UrlFetchApp.fetch = (url,o) => { pushed.push(JSON.parse(o.payload)) };
call('Uadmin','adminSetPosition',{position:'主任委員',userId:'Uchair'});
clock = Date.parse('2028-01-05T01:00:00Z'); ctx.__docs(); // 先補完前面測試留下的會議文件
const main = JSON.stringify(Object.keys(sheets).filter(n=>!['settings','audit'].includes(n)).map(n=>sheets[n].data));
clock = Date.parse('2027-12-31T01:00:00Z');
assert(call('Uother2','adminArchive').ERR==='forbidden' && call('Uother2','adminRunArchive',{year:'2027'}).ERR==='forbidden', '一般住戶不能看或執行歸檔');
assert(call('Uchair','adminRunArchive',{year:'2028'}).ERR==='bad_request' && call('Uchair','adminRunArchive',{year:'x'}).ERR==='bad_request', '不能歸檔未來的年度');
day('2027-12-31'); assert(!arc(), '年底當天不會自動執行');
call('Uchair','adminRunArchive',{year:'2027'});
assert(call('Uchair','adminArchive').years.find(y=>y.year==='2027').status==='running' && call('Uadmin','adminRunArchive',{year:'2027'}).ERR==='conflict', '執行中不能重複排入');
let n = pushed.length; ctx.__archive();
const y27 = () => call('Uchair','adminArchive').years.find(y=>y.year==='2027');
assert(y27().status==='done' && pushed.length===n && !runs(), '手動歸檔完成，不發通知，觸發器移除');
const t = tree(arc().id)['116 年'];
assert(Object.keys(t['01-住戶請款收據']).some(k=>/^CR2027/.test(k)) && Object.keys(t['03-會議紀錄']).length===1 && t['116 年帳務總表'] && t['116 年稽核紀錄'], '收據、會議、總表、稽核紀錄都在年度資料夾');
const sum = Object.fromEntries(rows('116 年帳務總表','總表').slice(1));
const val = f => rows('116 年帳務總表',f).slice(1).reduce((a,r)=>a+r[7],0);
assert(sum['年底餘額']===100000+val('收入')-val('支出') && sum['收入合計']===val('收入') && val('收入')>0 && val('支出')>0, '總表餘額和收支明細相符');
assert(sum['年底餘額']===call('Uchair','financeHome').balance, '年底餘額和系統顯示的公基金餘額相同');
assert(!Object.values(rep('116 年帳務總表')[0].tabs).some(x=>x.data.some(r=>r.some(c=>/^\d{10,}$/.test(String(c))))), '總表不含完整帳號');
const cr = sheets.expenses.data.slice(1).find(r=>/^CR/.test(r[0]) && r[12] && r[13]==='closed');
assert(!!cr && !call('Uchair','receipt',{id:cr[0],index:0}).ERR, '歸檔後系統裡仍能看收據');
assert(day('2028-01-01').some(m=>/116 年.*歸檔完成/.test(m.messages[0].text)), '隔年 1 月自動再整理並通知委員');
assert(day('2028-01-02').length===0 && !runs(), '完成後不再重跑');
assert(rep('116 年帳務總表').length===1 && Object.values(drive).filter(x=>x.name==='116 年').length===1, '重複執行更新同一份');
{ const m = sheets.meetings.data.slice(1).find(r=>r[3].startsWith('2027') && r[8]==='final'), keep = m.slice(13,15); m[13]=m[14]=''; bumpAll();
call('Uchair','adminRunArchive',{year:'2027'}); ctx.__archive(); assert(m[14] && y27().waiting.length===0, '定稿但缺文件的會議會先補產生'); m[13]=keep[0]; m[14]=keep[1]; bumpAll(); }
const last = sheets.lotteries.data.slice(1).find(r=>r[3]==='closed');
clock = Date.parse(last[1]+'-12-31T01:00:00Z'); call('Uchair','adminRunArchive',{year:last[1]}); ctx.__archive();
const roc = last[1]-1911+' 年', lt = tree(arc().id)[roc]['04-機車格抽籤'];
assert(lt[roc+'機車格抽籤紀錄'] && rows(roc+'機車格抽籤紀錄','目前結果').length===13 && rows(roc+'機車格抽籤紀錄','抽籤與異動').length>12, '抽籤結果與過程');
const get = ctx.DriveApp.getFolderById; ctx.DriveApp.getFolderById = id => { if(id===store.MEETING_FOLDER_ID) throw new Error('Drive 錯誤'); return get(id) };
n = pushed.length; call('Uchair','adminRunArchive',{year:'2027'}); ctx.__archive();
assert(y27().status==='failed' && y27().errors.join()==='會議紀錄' && y27().counts.payments>0 && pushed.slice(n).some(m=>/系統錯誤/.test(m.messages[0].text)), '單項失敗時其他照做並通知管理員');
ctx.DriveApp.getFolderById = get;
call('Uchair','adminRunArchive',{year:'2027'}); clock += 11*60e3; assert(y27().status==='failed' && y27().errors[0]==='執行中斷', '中斷後可以重跑');
call('Uchair','adminRunArchive',{year:'2027'}); ctx.__archive(); assert(y27().status==='done', '重跑後完成');
assert(main===JSON.stringify(Object.keys(sheets).filter(n=>!['settings','audit'].includes(n)).map(n=>sheets[n].data)), '歸檔不改動資料試算表的內容');
}
