/**
 * نظام مصروفات العهد — الوسيط (Google Apps Script)
 * -------------------------------------------------
 * الملف ده هو Code.gs كامل (الإصدار 20). مفيش فيه أي مفتاح أو رابط خاص — المستودع عام.
 *
 * الإعدادات السرية في: Project Settings (⚙️) ← Script Properties
 *   GEMINI_KEY  = مفتاح Gemini لقراءة الفواتير (لو مش موجود: الفاتورة تُرفق كصورة بس)
 *   LEDGER_URL  = رابط شيت «عهد المشرفين 2026 - نسخة جوجل» (دفتر العهد) — اكتب - لو مفيش دفتر
 *   SECRET، FOLDER_ID، LAST_SYNC = بيعملهم السكريبت لوحده — ما تلمسهمش
 *
 * أول مرة بس (مشروع جديد): الصق الكود ← شغّل setup ← نشر (Deploy) كتطبيق ويب: التنفيذ باسم "أنا"، الوصول "أي شخص"
 * ← انسخ الرابط وحطه في index.html في API_URL.
 * تحديث مشروع موجود: Ctrl+A والصق الملف ده ← حفظ ← Deploy ← Manage deployments ← ✏️ ← Version: New version ← Deploy.
 *
 * التطبيق بيقرا من دفتر العهد بس — مفيش أي كتابة في الدفتر.
 */

const PROPS_ = PropertiesService.getScriptProperties();
// رابط أو معرّف دفتر العهد — من Script Properties
const LEDGER_URL = PROPS_.getProperty('LEDGER_URL') || '';
const LEDGER_SHEET = 'قائمة المشرفين';
// أرصدة الدفتر بتتحفظ مؤقتاً المدة دي (بالثواني) بدل فتح ملف الدفتر مع كل طلب
const LEDGER_CACHE_SEC = 120;

// مفتاح Gemini — من Script Properties. لو مش موجود: القراءة التلقائية مقفولة والفاتورة تُرفق كصورة بس
const GEMINI_KEY = PROPS_.getProperty('GEMINI_KEY') || '';

const SH_EMP = 'الموظفين';
const SH_EXP = 'المصروفات';
const SH_REIMB = 'الاستعاضات';
const SH_POST = 'الترحيل';
const SH_TOP = 'طلبات التعزيز';
const SH_BR = 'الفروع';
const SH_DEL = 'المصروفات المحذوفة';
const BR_H = ['الفرع', 'المشرف', 'المنطقة', 'نشط'];
const BR_K = ['name', 'sup', 'region', 'active'];
// عمود «المشرف»: اكتب اسم المشرف كما في شيت الموظفين (مع أو بدون كلمة «عهدة») أو رقم حسابه أو اسم المستخدم.
// لأكثر من مشرف على نفس الفرع افصل بينهم بفاصلة (،) أو (,)
// قائمة الفروع الأساسية (تُضاف تلقائياً لورقة «الفروع» عند إنشائها)
const BRANCHES_SEED = ["مستودع القصيم", "فرع جزلا", "بينك بيرد الرياض | Pink Bird Riadh", "مستودع الرياض", "ذا ويڤ", "بينك بيرد بريدة | Pink Bird BUR", "الكونتينر – طريق الملك فهد", "فرع الرس سلتى", "فرع الرشودى", "فرع جزلا 2", "Catch & Eat branch", "فرع الملك فهد", "فرع الجامعة ١", "فرع النغيمشى", "فرع البدائع", "فرع المونسية محطة ساسكو", "فرع الملك خالد", "فرع عنيزة الملك سلمان", "فرع الزلفي", "فرع الرس الواحة", "فرع سوق التمور", "فرع لتر", "فرع جامعة المستقبل", "فرع الملك فيصل", "فرع الزلفي 2", "فرع القادسية", "فرع الجديعي الخارجى", "فرع النسيم محطة بتروجين", "فرع الرس القديم", "فرع طويق", "فرع سلطانة", "فرع بساتين بريده", "فرع المعارض", "فرع الجامعة ٢", "فرع الصناعية", "فرع الدائري", "فرع عائشة", "عنيزه الملك سعود", "فرع البكيرية", "فرع المذنب", "فرع الحمرا", "فرع ظهرة لبن", "فرع حي النهضة", "فرع الجديعي مول", "فرع الريان الشرقي", "فرع الضاحى", "فرع الجوف الدريس", "فرع الارطاويه", "فرع ملهم الدريس", "فرع حائل 1 محطة قلف", "فرع الربيعية", "فرع الإمارات حي الحُمر", "فرع المجمعة", "فرع الحي الاخضر", "فرع الفيحاء 2 بنده", "فرع عيون الجواء", "فرع البصر", "فرع حوطة سدير", "فرع الفيحاء", "فرع طريق ديراب", "فرع الحمرا الرياض", "فرع الرس الحزم", "فرع حي السلام", "فرع اللسيب", "فرع الاسكان", "فرع الريان", "فرع حائل 2 محطة رانز", "العزيزية", "فرع عنيزه محطه الدريس", "فرع ساسكو الراشديات", "ساسكو الجزيرة", "فرع ساسكو فورد", "فرع محطة بترولات", "فرع اينوك طريق نجم الدين", "فرع الهدية", "فرع العارض 1", "فرع البساتين 2", "فرع رماح", "فرع الجوف 2", "فرع السلام الشرقي", "فرع السالميه", "فرع الياسمين", "المكتب", "فرع دومة الجندل", "فرع الاسياح", "الحويلان", "فرع جابر", "فرع عنيزة سوق الخضار", "فرع بريدة المركزي", "فرع حمزة", "فرع حي الرمال", "فرع القادسية الرياض", "فرع الخبرا", "فرع حائل 3 محطة رانز", "فرع العروبة", "فرع السلي", "فرع التخصصي الخارجي", "فرع شقراء", "فرع لبن محطة نجاحات"];
const TOP_H = ['رقم الطلب', 'التاريخ', 'المشرف', 'اسم المستخدم', 'المبلغ المطلوب', 'السبب', 'الرصيد وقت الطلب', 'الحالة', 'ملاحظة الإدارة', 'تاريخ الرد', 'الاستعجال', 'المرفق'];
const TOP_K = ['no', 'date', 'name', 'username', 'amount', 'reason', 'balance', 'status', 'note', 'doneAt', 'urgency', 'attach'];
// أول 8 أعمدة بنفس ترتيب شيت «الإدخال اليدوي» في دفتر العهد للنسخ المباشر
const POST_H = ['م', 'التاريخ', 'رقم السند / الفاتورة', 'البيان', 'المشرف', 'عهدة مستلمة', 'مرتجع للصندوق', 'فواتير مصروفة',
  'رقم الاستعاضة', 'رقم المصروف', 'الفرع', 'المورد', 'الرقم الضريبي', 'قبل الضريبة', 'الضريبة', 'نوع المصروف', 'صورة الفاتورة', 'تاريخ الترحيل', 'بواسطة'];

const EMP_H = ['المعرف', 'الاسم', 'اسم المستخدم', 'الرمز السري', 'الدور', 'الفرع', 'المشرف', 'قيمة العهدة', 'نشط', 'الجوال', 'تاريخ التسجيل', 'فروعي', 'الوظيفة', 'المدير المباشر', 'الوظيفة المعتمدة', 'القسم', 'سقف العهدة', 'البريد الإلكتروني', 'الصلاحيات الإدارية'];
const EMP_K = ['id', 'name', 'username', 'pin', 'role', 'branch', 'supervisor', 'custody', 'active', 'phone', 'regAt', 'myBranches', 'job', 'mgr', 'jobSet', 'dept', 'cap', 'email', 'perms'];
const ST_PENDING = 'بانتظار الموافقة';

const EXP_H = ['المعرف', 'تاريخ التسجيل', 'اسم المستخدم', 'اسم الموظف', 'الفرع', 'المشرف', 'تاريخ الفاتورة',
  'اسم المورد', 'الرقم الضريبي', 'قبل الضريبة', 'الضريبة', 'بعد الضريبة', 'البيان', 'صورة الفاتورة',
  'الحالة', 'رقم الاستعاضة', 'آخر تعديل', 'مصدر القراءة', 'رقم الفاتورة', 'نوع المصروف', 'حتى تاريخ', 'من تاريخ', 'البند', 'الحساب'];
const EXP_K = ['id', 'createdAt', 'username', 'empName', 'branch', 'supervisor', 'invDate',
  'vendor', 'vat', 'net', 'tax', 'total', 'desc', 'image',
  'status', 'reimbNo', 'updatedAt', 'source', 'invNo', 'kind', 'upTo', 'fromDate', 'cat', 'acc'];
// ورقة المحذوفات بتفضل بنفس أعمدتها القديمة
const DEL_H = EXP_H.slice(0, 23), DEL_K = EXP_K.slice(0, 23);

const REIMB_H = ['رقم الاستعاضة', 'التاريخ', 'المشرف', 'من تاريخ', 'إلى تاريخ', 'عدد الفواتير', 'الإجمالي', 'بواسطة', 'تاريخ الترحيل'];
const REIMB_K = ['no', 'date', 'supervisor', 'from', 'to', 'count', 'total', 'by', 'postedAt'];

const ST_NEW = 'جديد';
const ST_APPR = 'معتمد';   // معتمد ولم يُرحَّل بعد — لا يزال يُخصم من الرصيد
const ST_DONE = 'مستعاض';  // مُرحَّل لورقة الترحيل
const ROLE_ADMIN = 'أدمن';
const ROLE_OPS = 'مدير عمليات';
const ROLE_AREA = 'مدير منطقة';
const ROLE_EMP = 'موظف';
const ROLE_SUB = 'مستخدم إداري';
// صلاحيات المستخدم الإداري — يحددها الأدمن الرئيسي من الإعدادات
const PERMS = [
  ['exp', 'مراجعة المصروفات'], ['edit', 'تصحيح وحذف الفواتير'], ['settle', 'تصفية العهدة (اعتماد استعاضة)'],
  ['post', 'ترحيل الاستعاضات'], ['reimb', 'الاستعاضات والتصدير'], ['emps', 'الموظفين والحسابات'],
  ['br', 'ربط الفروع'], ['req', 'الطلبات'], ['cfg', 'الإعدادات']
];
const PERM_KEYS = PERMS.map(p => p[0]);
function permsOf_(u) {
  const role = String(u.role || '').trim();
  if (role === ROLE_ADMIN) return PERM_KEYS.slice();
  if (role !== ROLE_SUB) return [];
  return String(u.perms || '').split('|').map(x => x.trim()).filter(x => PERM_KEYS.indexOf(x) !== -1);
}
function can_(u, p) { const m = permsOf_(u); return [].concat(p).some(x => m.indexOf(x) !== -1); }
function isStaff_(u) { return [ROLE_ADMIN, ROLE_SUB].indexOf(String(u.role || '').trim()) !== -1; }
const TOKEN_DAYS = 30;

/* ============ الإعداد لأول مرة ============ */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const make = (name, headers, widths) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers])
        .setFontWeight('bold').setBackground('#0B6E4F').setFontColor('#FFFFFF');
      sh.setFrozenRows(1);
      sh.setRightToLeft(true);
      (widths || []).forEach((w, i) => sh.setColumnWidth(i + 1, w));
    }
    return sh;
  };
  const emp = make(SH_EMP, EMP_H, [70, 160, 120, 110, 80, 120, 140, 100, 60]);
  const exp = make(SH_EXP, EXP_H);
  make(SH_REIMB, REIMB_H);
  // أعمدة نصية حتى لا يحولها الشيت لتواريخ أو أرقام
  emp.getRange('C:D').setNumberFormat('@');
  exp.getRange('G:G').setNumberFormat('@');
  exp.getRange('I:I').setNumberFormat('@');

  if (emp.getLastRow() === 1) {
    // رمز مبدئي عشوائي للأدمن (الكود منشور في مستودع عام، فمفيش رمز ثابت)
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    emp.appendRow(['U1', 'المدير', 'admin', pin, ROLE_ADMIN, '', '', 0, 'نعم']);
    Logger.log('رمز الأدمن المبدئي: ' + pin + ' — غيّره بعد أول دخول.');
  }
  if (!PROPS_.getProperty('SECRET')) PROPS_.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  getFolder_();
  ['Sheet1', 'ورقة1', 'الورقة1'].forEach(n => {
    const def = ss.getSheetByName(n);
    if (def && ss.getSheets().length > 3 && def.getLastRow() === 0) ss.deleteSheet(def);
  });
  Logger.log('تم الإعداد. ادخل بـ admin والرمز اللي فوق، وضيف GEMINI_KEY و LEDGER_URL في Script Properties.');
}

/* ============ استقبال الطلبات ============ */
function doGet() {
  return json_({ ok: true, data: 'واجهة نظام العهد تعمل' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    const fn = ROUTES[req.action];
    if (!fn) throw new Error('طلب غير معروف');
    return json_({ ok: true, data: fn(req) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

const ROUTES = {
  login: login_,
  me: me_,
  addExpense: addExpenseRoute_,
  updateExpense: (r) => withLock_(() => updateExpense_(r)),
  adminData: adminData_,
  exportData: exportData_,
  reimburse: (r) => withLock_(() => reimburse_(r)),
  markPosted: (r) => withLock_(() => markPosted_(r)),
  syncBalances: (r) => withLock_(() => syncBalances_(r)),
  regList: regList_,
  requestTopup: (r) => withLock_(() => requestTopup_(r)),
  topupAction: (r) => withLock_(() => topupAction_(r)),
  changePin: (r) => withLock_(() => changePin_(r)),
  changePhone: (r) => withLock_(() => changePhone_(r)),
  setMyBranches: (r) => withLock_(() => setMyBranches_(r)),
  addBranch: (r) => withLock_(() => addBranch_(r)),
  register: (r) => withLock_(() => register_(r)),
  approve: (r) => withLock_(() => approve_(r)),
  readInvoice: readInvoice_,
  teamData: teamData_,
  expImage: expImage_,
  setAccess: (r) => withLock_(() => setAccess_(r)),
  deleteExpense: (r) => withLock_(() => deleteExpense_(r)),
  setSupBranches: (r) => withLock_(() => setSupBranches_(r)),
  setEmp: (r) => withLock_(() => setEmp_(r)),
  setMyEmail: (r) => withLock_(() => setMyEmail_(r)),
  cfgGet: (r) => { auth_(r); return { cfg: cfg_(), jobs: allJobs_() }; },
  cfgSet: (r) => withLock_(() => cfgSet_(r)),
  setExpAcc: (r) => withLock_(() => setExpAcc_(r)),
  deptRename: (r) => withLock_(() => deptRename_(r)),
  deptDel: (r) => withLock_(() => deptDel_(r)),
  reqAdd: (r) => withLock_(() => reqAdd_(r)),
  reqList: reqList_,
  reqDecide: (r) => withLock_(() => reqDecide_(r)),
  reqAttach: reqAttach_,
  topAttach: topAttach_,
  subSave: (r) => withLock_(() => subSave_(r))
};

/* ============ قراءة الفاتورة بالذكاء الاصطناعي (Gemini) ============ */
// ترتيب الموديلات: flash-lite الأول (مجاني وأسرع)، flash-latest احتياطي (بيرجّع 429 لما حصته المجانية تخلص).
// gemini-2.5-flash و gemini-2.0-flash اتشالوا (بيرجّعوا 404 — جوجل قفلتهم).
// تقدر تغيّر القايمة من غير كود: Script Property باسم GEMINI_MODELS، الأسماء مفصولة بفاصلة.
const GEMINI_MODELS = (PROPS_.getProperty('GEMINI_MODELS') || 'gemini-flash-lite-latest,gemini-flash-latest')
  .split(',').map(x => x.trim()).filter(Boolean);

// إعدادات التفكير حسب نوع الموديل: 2.5 ← thinkingBudget = 0 (إيقاف)، 2.0 ← لا شيء، 3 وما بعده والأسماء latest ← thinkingLevel = low
// THINK_: إعداد تفكير مؤقت لطلب معيّن (القراءة التانية) — غير كده بيتحدد حسب الموديل
let THINK_ = null;
function thinkingFor_(model) {
  if (THINK_) return THINK_;
  if (/gemini-2\.5/.test(model)) return { thinkingBudget: 0 };
  if (/gemini-2\.0|gemini-1\./.test(model)) return null;
  // الموديلات الـ lite: أقل تفكير = أسرع بكتير (حوالي ثانية) ودقتها كفاية لبيانات الفاتورة
  if (/lite/.test(model)) return { thinkingLevel: 'minimal' };
  return { thinkingLevel: 'low' };
}

function geminiReq_(model, m, prompt, schema, plain) {
  // الرد JSON صغير (~150 توكن): الحد 512 بيوقف الموديل بسرعة لو دخل في تكرار لا نهائي (\t\t\t…)
  const gen = { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 512 };
  if (!plain) {
    if (schema) gen.responseSchema = schema;
    const th = thinkingFor_(model); if (th) gen.thinkingConfig = th;
  }
  return {
    url: 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-goog-api-key': GEMINI_KEY },
    payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: m[1], data: m[2] } }] }], generationConfig: gen })
  };
}

function geminiParse_(res) {
  const j = JSON.parse(res.getContentText());
  const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
  const clean = parts.map(p => p.thought ? '' : (p.text || '')).join('').replace(/^```(json)?/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(clean); } catch (e) { }
  // رد مقطوع أو فيه تكرار (\t\t\t…): نشيل التكرار ونطلّع كل حقل لوحده
  const s = clean.replace(/(\\[tnr]|[\t\n\r])+/g, ' ');
  const o = {}; let n = 0;
  s.replace(/"(\w+)"\s*:\s*(null|-?\d+(?:\.\d+)?|"((?:[^"\\]|\\.)*)"?)/g, (all, k, v, str) => {
    o[k] = v === 'null' ? null : (str !== undefined ? str.replace(/\\(.)/g, '$1').trim() : Number(v)); n++; return all;
  });
  if (!n) throw new Error('json');
  return o;
}

function geminiJson_(m, prompt, schema, models) {
  const LIST = models || GEMINI_MODELS;
  let lastErr = '';
  const dead = {}, plain = {};
  // يجرب قائمة موديلات مع بعض في نفس الوقت، ويرجّع أول نتيجة سليمة حسب ترتيب الأولوية
  const tryModels = (models) => {
    let res;
    try { res = UrlFetchApp.fetchAll(models.map(md => geminiReq_(md, m, prompt, schema, plain[md]))); }
    catch (e) { lastErr = 'net'; return null; }
    for (let i = 0; i < models.length; i++) {
      const md = models[i], code = res[i].getResponseCode();
      if (code === 200) { try { return geminiParse_(res[i]); } catch (e) { lastErr = 'json'; continue; } }
      lastErr = code + '';
      // 400 غالباً معناها إن الموديل مش بيدعم إعدادات التفكير أو الـ schema: نعيد عليه من غيرهم مرة واحدة
      if (code === 400 && !plain[md]) { plain[md] = 1; continue; }
      if (code === 400 || code === 404 || code === 403) dead[md] = 1;
    }
    return null;
  };
  for (let round = 0; round < 2; round++) {
    if (round) Utilities.sleep(700);
    const alive = LIST.filter(md => !dead[md]);
    if (!alive.length) break;
    // الموديل الأساسي لوحده الأول (أرخص في الحصة)
    const first = alive[0], wasPlain = !!plain[first];
    let out = tryModels([first]);
    // لو رفض إعدادات التفكير/الـ schema (400) نعيد عليه هو بس من غيرها
    if (!out && !wasPlain && plain[first] && !dead[first]) out = tryModels([first]);
    if (out) return out;
    // ولو فشل: باقي الموديلات كلها مع بعض في نفس اللحظة
    const rest = LIST.filter(md => md !== first && !dead[md]);
    if (rest.length) { out = tryModels(rest); if (out) return out; }
  }
  throw new Error('خدمة القراءة مشغولة الآن (' + lastErr + ') — اضغط «إعادة القراءة» بعد قليل أو أدخل البيانات يدوياً');
}

const NUM_ = { type: 'NUMBER', nullable: true };
const STR_ = { type: 'STRING', nullable: true };

function readBranch_(m) {
  const schema = { type: 'OBJECT', properties: { branch: STR_, from_date: STR_, to_date: STR_, last_record_date: STR_, tax_value: NUM_, grand_total: NUM_, values_sum: NUM_ } };
  const d = geminiJson_(m, 'هذه صورة تقرير مصروفات فرع مطبوع من نظام الكاشير (عنوانه Expenses) وليست فاتورة. ' +
    'تحت العنوان اسم الفرع بالعربي، ثم From Date و To Date، ثم جدول أعمدته Number و Date و Type و Payments و Value، ثم Tax Value و Grand Total و Printing Date. ' +
    'أرجع JSON فقط: {"branch":"","from_date":"YYYY-MM-DD","to_date":"YYYY-MM-DD","last_record_date":"YYYY-MM-DD","tax_value":0,"grand_total":0,"values_sum":0}. ' +
    'last_record_date = تاريخ آخر سطر في الجدول. values_sum = مجموع عمود Value (فقط إذا لم يظهر Grand Total). ' +
    'التواريخ في التقرير بصيغة يوم/شهر/سنة. branch كما هو مكتوب بدون كلمة «فرع». حوّل الأرقام العربية الهندية إلى إنجليزية. أي قيمة غير مقروءة اجعلها null ولا تخمّن.', schema);
  const ok = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
  const n = v => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : round_(Number(v));
  let total = n(d.grand_total);
  if (total === null) total = n(d.values_sum);
  const last = ok(d.last_record_date);
  return { enabled: true, data: {
    branch: d.branch ? String(d.branch).replace(/^\s*فرع\s+/, '').trim() : '',
    from: ok(d.from_date), upTo: ok(d.to_date) || last,
    date: last || ok(d.to_date),
    total: total, tax: n(d.tax_value) || 0,
    numbers: '', types: []
  } };
}

// اسم المورد بس: Gemini أحياناً بيرجّع كل نص الفاتورة جوه خانة المورد — ناخد أول جزء ونقصّه لـ 60 حرف
function cleanVendor_(v) {
  let s = String(v || '').replace(/\r/g, '');
  s = s.split(/```|[{}\n]/)[0];
  s = s.split(/\s(?:total|net|vat)\s*:|\s(?:المجموع|الإجمالي|الاجمالي|العنوان|جوال|هاتف|الفاتورة|سند|التاريخ|تاريخ|الرقم|رقم)(?=\s|:|$)/i)[0];
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > 60) { const cut = s.slice(0, 60); const sp = cut.lastIndexOf(' '); s = (sp > 20 ? cut.slice(0, sp) : cut).trim(); }
  if ((s.match(/\d/g) || []).length > 6) s = s.replace(/[\d\s\-+()]{7,}.*/, '').trim();
  return s;
}

function readInvoice_(r) {
  auth_(r);
  if (!GEMINI_KEY || cfg_().readOn === false) return { enabled: false };
  const m = String(r.image || '').match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!m) throw new Error('لا توجد صورة');
  if (r.kind === 'br') return readBranch_(m);
  return readInvoiceData_(m);
}
function readInvoiceData_(m) {
  const schema = { type: 'OBJECT', properties: {
    date: STR_, invoice_no: STR_, vendor: STR_, vat_number: STR_, net: NUM_, vat: NUM_, total: NUM_
  } };
  const prompt = 'هذه صورة فاتورة مشتريات سعودية، قد تكون مطبوعة أو مكتوبة بخط اليد، بالعربية أو الإنجليزية. ' +
    'استخرج البيانات وأرجع JSON فقط بهذا الشكل: ' +
    '{"date":"YYYY-MM-DD","invoice_no":"","vendor":"","vat_number":"","net":0,"vat":0,"total":0}. ' +
    'القواعد: حوّل الأرقام العربية الهندية إلى أرقام إنجليزية. vat_number أرقام فقط. net = المبلغ قبل الضريبة، vat = قيمة الضريبة، total = الإجمالي بعد الضريبة. ' +
    'إذا لم تُذكر الضريبة في الفاتورة اجعل vat = 0 و net = total. لا تخمّن: أي قيمة غير موجودة أو غير مقروءة اجعلها null. ' +
    'لا تقرأ أصناف الفاتورة — البيان والبند يدخلهم الموظف بنفسه. ' +
    'vendor = اسم المورد أو المحل فقط في سطر واحد بحد أقصى 60 حرف، بدون عنوان أو جوال أو أرقام أو أي نص آخر من الفاتورة.';
  let d = geminiJson_(m, prompt, schema);
  // القراءة ناقصة (من غير مورد أو مبلغ)؟ نعيدها مرة على نفس الموديل السريع بتفكير أعلى شوية ونكمّل الناقص بس
  // (الموديل الكبير بطيء وغالباً بيرد «مشغول» 503 — بقى احتياطي بس لو السريع واقع)
  const weak = x => !x || !cleanVendor_(x.vendor) || x.total === null || x.total === undefined || x.total === 0;
  if (weak(d)) {
    try {
      THINK_ = { thinkingLevel: 'low' };
      let d2; try { d2 = geminiJson_(m, prompt, schema, GEMINI_MODELS); } finally { THINK_ = null; }
      if (d2) { const o = Object.assign({}, d || {}); Object.keys(d2).forEach(k => { const v = o[k]; if ((v === null || v === undefined || v === '' || (k === 'vendor' && !cleanVendor_(v)) || (k === 'total' && v === 0)) && d2[k] !== null && d2[k] !== undefined && d2[k] !== '') o[k] = d2[k]; }); d = o; }
    } catch (e) { }
  }
  const ar = v => String(v).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c));
  const n = v => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : round_(Number(v));
  const out = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : '',
    invNo: d.invoice_no ? ar(d.invoice_no).trim() : '',
    vendor: cleanVendor_(d.vendor),
    vat: d.vat_number ? ar(d.vat_number).replace(/\D/g, '') : '',
    net: n(d.net), tax: n(d.vat), total: n(d.total),
    items: []  // الأصناف مش بتتقري (البيان يدوي) — الحقل فاضي عشان شكل الرد يفضل زي ما هو
  };
  if (out.net === null && out.total !== null) out.net = round_(out.total - (out.tax || 0));
  if (out.tax === null && out.total !== null && out.net !== null) out.tax = round_(out.total - out.net);
  return { enabled: true, data: out };
}

// قياس سرعة قراءة الفواتير (للتجربة من المحرر فقط — ما بيكتبش أي حاجة)
function benchRead() {
  const rows = readTable_(SH_EXP, EXP_K).rows.filter(x => x.kind !== 'مصروفات فرع' && /[-\w]{25,}/.test(String(x.image || ''))).slice(-8);
  let tot = 0;
  rows.forEach(x => {
    const blob = DriveApp.getFileById(String(x.image).match(/[-\w]{25,}/)[0]).getBlob();
    const m = [null, blob.getContentType() || 'image/jpeg', Utilities.base64Encode(blob.getBytes())];
    const t = Date.now(); let o;
    try { o = JSON.stringify(readInvoiceData_(m).data); } catch (e) { o = 'ERR ' + e.message; }
    const ms = Date.now() - t; tot += ms;
    Logger.log(x.id + ' [' + x.vendor + ' | ' + x.total + '] ' + ms + 'ms → ' + o.slice(0, 200));
  });
  Logger.log('متوسط: ' + Math.round(tot / rows.length) + 'ms');
}

// شغّلها من المحرر: بتطلب صلاحية الاتصال بـ Gemini وبتجرب المفتاح على كل موديل في القايمة.
// 200 = شغال | 503/429 = الخدمة مزحومة (مؤقت) | 400/403 = مشكلة في المفتاح | 404 = الموديل متقفل
function authorizeGemini() {
  if (!GEMINI_KEY) throw new Error('ضيف GEMINI_KEY في Project Settings ← Script Properties الأول');
  const res = UrlFetchApp.fetchAll(GEMINI_MODELS.map(md => ({
    url: 'https://generativelanguage.googleapis.com/v1beta/models/' + md + ':generateContent',
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': GEMINI_KEY },
    payload: JSON.stringify({ contents: [{ parts: [{ text: 'reply OK' }] }] }) })));
  let okN = 0;
  res.forEach((r, i) => {
    const c = r.getResponseCode(); if (c === 200) okN++;
    let msg = ''; try { msg = ((JSON.parse(r.getContentText()).error) || {}).message || ''; } catch (e) { }
    Logger.log(GEMINI_MODELS[i] + ': ' + c + (c === 200 ? ' ✓' : ' — ' + String(msg).slice(0, 200)));
  });
  Logger.log(okN ? 'المفتاح شغال ✓ (' + okN + ' موديل متاح من ' + GEMINI_MODELS.length + ')' : 'ولا موديل اشتغل — ابعت السطور اللي فوق');
}

/* ============ قراءة الأرصدة من دفتر العهد (جوجل شيت) — قراءة فقط ============ */
// fresh = true: يقرا من الدفتر مباشرة (للاستيراد). غير كده: من الحفظ المؤقت لو عمره أقل من LEDGER_CACHE_SEC
let LEDGER_MEMO_ = null;
function ledgerRows_(fresh) {
  if (!LEDGER_URL) throw new Error('الإعداد ناقص: ضيف LEDGER_URL (رابط دفتر العهد) في Project Settings ← Script Properties');
  if (LEDGER_URL === '-') return null;
  if (!fresh && LEDGER_MEMO_) return LEDGER_MEMO_;
  const cache = CacheService.getScriptCache();
  if (!fresh) {
    const c = cache.get('ledger_v1');
    if (c) { try { LEDGER_MEMO_ = JSON.parse(c); return LEDGER_MEMO_; } catch (e) { } }
  }
  const m = String(LEDGER_URL).match(/[-\w]{25,}/);
  const sh = SpreadsheetApp.openById(m ? m[0] : LEDGER_URL).getSheetByName(LEDGER_SHEET);
  if (!sh) throw new Error('لم أجد شيت «' + LEDGER_SHEET + '» في دفتر العهد');
  const vals = sh.getDataRange().getValues();
  const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const hi = vals.findIndex(r => r.some(c => clean(c) === 'رقم الحساب') && r.some(c => clean(c) === 'الرصيد الحالي'));
  if (hi < 0) throw new Error('لم أجد أعمدة «رقم الحساب» و«الرصيد الحالي» في دفتر العهد');
  const h = vals[hi].map(clean);
  const c = { id: h.indexOf('رقم الحساب'), name: h.indexOf('اسم المشرف'), status: h.indexOf('الحالة'), balance: h.indexOf('الرصيد الحالي'), region: h.indexOf('المنطقة'), job: h.indexOf('الوظيفة') };
  const out = [];
  vals.slice(hi + 1).forEach(r => {
    const id = r[c.id];
    if (id === '' || id === null || isNaN(Number(id))) return;
    out.push({ id: String(Math.round(Number(id))), name: clean(r[c.name]), status: c.status >= 0 ? clean(r[c.status]) : 'نشط',
      balance: round_(num_(r[c.balance])), region: c.region >= 0 ? clean(r[c.region]) : '', job: c.job >= 0 ? normJob_(r[c.job]) : '' });
  });
  // الحفظ المؤقت حدّه حوالي 100 كيلوبايت — لو الدفتر أكبر من كده بيتقري مباشرة كل مرة
  try { const s = JSON.stringify(out); if (s.length < 45000) cache.put('ledger_v1', s, LEDGER_CACHE_SEC); } catch (e) { }
  LEDGER_MEMO_ = out;
  return out;
}

function ledgerMap_() {
  const rows = ledgerRows_();
  if (!rows) return null;
  const m = {};
  rows.forEach(x => { m[x.id] = x.balance; m['job:' + x.id] = x.job; });
  return m;
}

// توحيد مسميات الوظائف
const JOB_ADM = 'موظف إدارة', JOB_OPS = 'مدير عمليات', JOB_AREA = 'مدير منطقة', JOB_SUP = 'مشرف', JOB_DRV = 'سائق', JOB_TEC = 'فني';
const JOBS = [JOB_ADM, JOB_OPS, JOB_AREA, JOB_SUP, JOB_DRV, JOB_TEC];
function normJob_(v) {
  const t = String(v || '').replace(/\s+/g, ' ').trim().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  if (!t) return '';
  if (/عمليات/.test(t)) return JOB_OPS;
  if (/منطق/.test(t)) return JOB_AREA;
  if (/مشرف/.test(t)) return JOB_SUP;
  if (/سا[ئي]ق|سواق|driver/i.test(t)) return JOB_DRV;
  if (/فن[يى]|صيان|tech/i.test(t)) return JOB_TEC;
  if (/ادار|محاسب|مشتري|موارد|تقني|حرك|مكتب|موظف/.test(t)) return JOB_ADM;
  return String(v).trim();
}
// الوظيفة الفعلية: المعتمدة من الأدمن أولاً، ثم وظيفة الدفتر بعد التوحيد
function jobOf_(u, lm) {
  const set = String(u.jobSet || '').trim();
  if (set) return set;
  const own = normJob_(u.job);
  if (own) return own;
  return normJob_(lm && lm['job:' + String(u.id).trim()]) || '';
}

// رصيد العهدة للمستخدم: من دفتر العهد إن وُجد رقم حسابه فيه، وإلا من عمود قيمة العهدة
function custodyOf_(u, lm) {
  const id = String(u.id).trim();
  return lm && Object.prototype.hasOwnProperty.call(lm, id) ? lm[id] : num_(u.custody);
}

// الرصيد الحالي = رصيد الدفتر − المصروفات اللي لسه ما اترحّلتش لورقة الترحيل
function balanceOf_(u) {
  const spent = sum_(readTable_(SH_EXP, EXP_K).rows
    .filter(x => sameUser_(x.username, u.username) && (x.status || ST_NEW) !== ST_DONE).map(x => x.total));
  return round_(custodyOf_(u, ledgerMap_()) - spent);
}

/* ============ تحديث الأرصدة من ملف الإكسل (شيت قائمة المشرفين) ============ */
// rows: [{id: رقم الحساب, name: اسم المشرف, job: الوظيفة, status: الحالة, balance: الرصيد الحالي, region: المنطقة}]
function syncBalances_(r) {
  const admin = auth_(r, 'emps');
  const rows = (r.rows && r.rows.length) ? r.rows : (ledgerRows_(true) || []);
  if (!rows.length) throw new Error('لا يوجد مشرفين — اختر ملف الإكسل أو اربط دفتر العهد في LEDGER_URL');
  const t = readTable_(SH_EMP, EMP_K);
  ensureEmpHeader_(t.sh);
  const col = (k) => EMP_K.indexOf(k) + 1;
  let updated = 0, added = 0;
  rows.forEach(x => {
    const id = String(x.id).trim();
    const name = String(x.name || '').trim();
    if (!id || !name) return;
    const active = String(x.status).trim() === 'غير نشط' ? 'لا' : 'نعم';
    const bal = round_(num_(x.balance));
    const u = t.rows.find(e => String(e.id).trim() === id);
    if (u) {
      t.sh.getRange(u._row, col('custody')).setValue(bal);
      if (x.job) t.sh.getRange(u._row, col('job')).setValue(normJob_(x.job));
      // لا نعتمد طلبات التسجيل المعلقة تلقائياً عند التحديث من الدفتر
      const cur = String(u.active).trim();
      if (cur !== active && !(cur === ST_PENDING && active === 'نعم')) t.sh.getRange(u._row, col('active')).setValue(active);
      updated++;
    } else {
      t.sh.appendRow([id, name, '', '', 'موظف', String(x.region || '').trim(), name, bal, active, '', '', '', normJob_(x.job), '', '', '', '', '']);
      added++;
    }
  });
  const stamp = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm');
  PROPS_.setProperty('LAST_SYNC', stamp + ' بواسطة ' + admin.name);
  return { updated: updated, added: added, at: stamp };
}

/* ============ تسجيل المشرف بنفسه (بموافقة الأدمن) ============ */
function regList_() {
  const emps = readTable_(SH_EMP, EMP_K).rows;
  return emps.filter(x => !isStaff_(x) && !String(x.username || '').trim() && String(x.active).trim() !== 'لا' && String(x.id).trim())
    .map(x => ({ id: String(x.id), name: String(x.name).replace(/^\s*عهد[ةه]?\s+/, '').trim() }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

function register_(r) {
  const id = String(r.id || '').trim();
  const username = String(r.username || '').trim().toLowerCase();
  const pin = String(r.pin || '').trim();
  const phone = String(r.phone || '').replace(/[^\d+]/g, '');
  if (!id) throw new Error('اختر اسمك من القائمة');
  if (!/^[a-z0-9._]{3,30}$/.test(username)) throw new Error('اسم المستخدم بالإنجليزي من 3 أحرف على الأقل (حروف وأرقام بدون مسافات)');
  if (pin.length < 4) throw new Error('الرمز السري 4 أحرف/أرقام على الأقل');
  if (phone.length < 9) throw new Error('اكتب رقم الجوال');
  const t = readTable_(SH_EMP, EMP_K);
  ensureEmpHeader_(t.sh);
  if (t.rows.some(x => sameUser_(x.username, username))) throw new Error('اسم المستخدم مستخدم من قبل، اختر اسماً آخر');
  const u = t.rows.find(x => String(x.id).trim() === id);
  if (!u) throw new Error('الاسم غير موجود');
  if (String(u.username || '').trim()) throw new Error('هذا الاسم له حساب من قبل — راجع الإدارة');
  if (String(u.active).trim() === 'لا') throw new Error('هذا الحساب غير نشط — راجع الإدارة');
  const col = k => EMP_K.indexOf(k) + 1;
  t.sh.getRange(u._row, col('username')).setValue(username);
  t.sh.getRange(u._row, col('pin')).setValue('sha:' + hash_(username + '|' + pin));
  t.sh.getRange(u._row, col('role')).setValue(u.role || 'موظف');
  t.sh.getRange(u._row, col('active')).setValue(ST_PENDING);
  t.sh.getRange(u._row, col('phone')).setValue("'" + phone);
  t.sh.getRange(u._row, col('regAt')).setValue(new Date());
  return { ok: true };
}

function approve_(r) {
  auth_(r, 'emps');
  const t = readTable_(SH_EMP, EMP_K);
  const u = t.rows.find(x => String(x.id).trim() === String(r.id).trim());
  if (!u) throw new Error('المشرف غير موجود');
  const col = k => EMP_K.indexOf(k) + 1;
  if (r.ok) {
    t.sh.getRange(u._row, col('active')).setValue('نعم');
  } else {
    ['username', 'pin', 'phone', 'regAt'].forEach(k => t.sh.getRange(u._row, col(k)).setValue(''));
    t.sh.getRange(u._row, col('active')).setValue('نعم');
  }
  return { ok: true };
}

function ensureEmpHeader_(sh) {
  const hdr = sh.getRange(1, 1, 1, EMP_H.length).getValues()[0];
  EMP_H.forEach((h, i) => {
    if (String(hdr[i]).trim() !== h) sh.getRange(1, i + 1).setValue(h).setFontWeight('bold').setBackground('#0B6E4F').setFontColor('#FFFFFF');
  });
}

/* ============ المستخدمين الإداريين (يديرهم الأدمن الرئيسي فقط) ============ */
function subList_(emps) {
  return (emps || readTable_(SH_EMP, EMP_K).rows).filter(x => String(x.role).trim() === ROLE_SUB)
    .map(x => ({ id: String(x.id), name: x.name, username: x.username, phone: String(x.phone || '').replace(/^'/, ''), email: String(x.email || ''),
      perms: permsOf_(x), active: String(x.active).trim() !== 'لا' }));
}
function subSave_(r) {
  auth_(r, true);
  const t = readTable_(SH_EMP, EMP_K);
  ensureEmpHeader_(t.sh);
  const col = k => EMP_K.indexOf(k) + 1;
  const perms = uniq_((r.perms || []).map(x => String(x).trim()).filter(x => PERM_KEYS.indexOf(x) !== -1));
  const name = String(r.name || '').trim();
  const phone = String(r.phone || '').replace(/[^\d+]/g, '');
  const pin = String(r.pin || '').trim();
  if (!name) throw new Error('اكتب اسم المستخدم الكامل');
  if (pin && pin.length < 4) throw new Error('الرمز السري 4 أحرف/أرقام على الأقل');
  let u;
  if (r.id) {
    u = t.rows.find(x => String(x.id).trim() === String(r.id).trim());
    if (!u || String(u.role).trim() !== ROLE_SUB) throw new Error('المستخدم غير موجود');
  } else {
    const username = String(r.username || '').trim().toLowerCase();
    if (!/^[a-z0-9._]{3,30}$/.test(username)) throw new Error('اسم الدخول بالإنجليزي من 3 أحرف على الأقل (حروف وأرقام بدون مسافات)');
    if (t.rows.some(x => sameUser_(x.username, username))) throw new Error('اسم الدخول مستخدم من قبل، اختر اسماً آخر');
    if (!pin) throw new Error('اكتب رمز سري مبدئي للمستخدم');
    const n = t.rows.reduce((m, x) => { const k = String(x.id).match(/^A(\d+)$/); return Math.max(m, k ? +k[1] : 0); }, 0) + 1;
    const row = EMP_K.map(() => '');
    row[col('id') - 1] = 'A' + n; row[col('username') - 1] = username; row[col('role') - 1] = ROLE_SUB;
    row[col('pin') - 1] = 'sha:' + hash_(username + '|' + pin); row[col('custody') - 1] = 0; row[col('active') - 1] = 'نعم';
    row[col('regAt') - 1] = new Date();
    t.sh.appendRow(row);
    u = readTable_(SH_EMP, EMP_K).rows.find(x => sameUser_(x.username, username));
  }
  const set = (k, v) => t.sh.getRange(u._row, col(k)).setValue(v);
  set('name', name);
  set('phone', phone ? "'" + phone : '');
  set('email', cleanEmail_(r.email));
  set('perms', perms.join('|'));
  set('active', r.active === false ? 'لا' : 'نعم');
  if (r.id && pin) set('pin', 'sha:' + hash_(String(u.username).trim().toLowerCase() + '|' + pin));
  return { subs: subList_() };
}

/* ============ الدخول ============ */
function login_(r) {
  const username = String(r.username || '').trim().toLowerCase();
  const pin = String(r.pin || '').trim();
  if (!username || !pin) throw new Error('اكتب اسم المستخدم والرمز');
  const t = readTable_(SH_EMP, EMP_K);
  const u = t.rows.find(x => String(x.username).trim().toLowerCase() === username);
  if (u && String(u.active).trim() === ST_PENDING) throw new Error('حسابك بانتظار موافقة الإدارة');
  if (!u || !isActive_(u)) throw new Error('اسم المستخدم أو الرمز غير صحيح');
  if (!pinOk_(u, pin)) throw new Error('اسم المستخدم أو الرمز غير صحيح');
  if (String(u.pin).indexOf('sha:') !== 0) // تشفير الرمز بعد أول دخول ناجح
    t.sh.getRange(u._row, EMP_K.indexOf('pin') + 1).setValue('sha:' + hash_(username + '|' + pin));
  return { token: makeToken_(username), user: publicUser_(u) };
}

function pinOk_(u, pin) {
  const stored = String(u.pin);
  const username = String(u.username).trim().toLowerCase();
  return stored.indexOf('sha:') === 0 ? stored === 'sha:' + hash_(username + '|' + pin) : stored.trim() === pin;
}

function changePin_(r) {
  const u = auth_(r);
  const oldPin = String(r.oldPin || '').trim(), newPin = String(r.newPin || '').trim();
  if (!pinOk_(u, oldPin)) throw new Error('الرمز الحالي غير صحيح');
  if (newPin.length < 4) throw new Error('الرمز الجديد 4 أحرف/أرقام على الأقل');
  const t = readTable_(SH_EMP, EMP_K);
  const row = t.rows.find(x => sameUser_(x.username, u.username));
  t.sh.getRange(row._row, EMP_K.indexOf('pin') + 1).setValue('sha:' + hash_(String(u.username).trim().toLowerCase() + '|' + newPin));
  return { ok: true };
}

/* ============ الفروع وربطها بالمشرفين ============ */
function brSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SH_BR);
  if (!sh) {
    sh = ss.insertSheet(SH_BR); sh.setRightToLeft(true); sh.setFrozenRows(1);
    ensureHeader_(sh, BR_H);
    // تعبئة أولية من الفروع المستخدمة في المصروفات والموظفين
    const seen = uniq_(BRANCHES_SEED.concat(readTable_(SH_EXP, EXP_K).rows.map(x => String(x.branch || '').trim())).filter(Boolean));
    if (seen.length) sh.getRange(2, 1, seen.length, 4).setValues(seen.map(b => [b, '', '', 'نعم']));
  }
  return sh;
}
function brRows_() {
  brSheet_();
  return readTable_(SH_BR, BR_K).rows.filter(x => String(x.name).trim() && String(x.active).trim() !== 'لا');
}
function branches_() { return brRows_().map(x => String(x.name).trim()); }
const normName_ = s => String(s || '').replace(/^\s*عهد[ةه]?\s+/, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, '').trim().toLowerCase();
// الفروع المربوطة بالمشرف من عمود «المشرف» في ورقة الفروع
function assignedBranches_(u) {
  const keys = [String(u.id || '').trim(), String(u.username || '').trim().toLowerCase(), normName_(u.name)].filter(Boolean);
  return brRows_().filter(x => String(x.sup || '').split(/[،,]/).map(t => t.trim()).filter(Boolean)
    .some(t => keys.indexOf(t) !== -1 || keys.indexOf(t.toLowerCase()) !== -1 || keys.indexOf(normName_(t)) !== -1))
    .map(x => String(x.name).trim());
}
// الفروع المحجوزة عند مشرفين آخرين (القيد على المشرفين فقط): { اسم الفرع: اسم صاحبه }
function takenBranches_(u) {
  if (jobOf_(u, null) !== JOB_SUP) return {};
  const out = {};
  const keys = [String(u.id || '').trim(), String(u.username || '').trim().toLowerCase(), normName_(u.name)].filter(Boolean);
  const isMe = t => keys.indexOf(t) !== -1 || keys.indexOf(t.toLowerCase()) !== -1 || keys.indexOf(normName_(t)) !== -1;
  brRows_().forEach(x => {
    const others = String(x.sup || '').split(/[،,]/).map(t => t.trim()).filter(t => t && !isMe(t));
    if (others.length) out[String(x.name).trim()] = others.join('، ').replace(/^\s*عهد[ةه]?\s+/, '');
  });
  readTable_(SH_EMP, EMP_K).rows.forEach(e => {
    if (sameUser_(e.username, u.username) || !isActive_(e) || jobOf_(e, null) !== JOB_SUP) return;
    String(e.myBranches || '').split('|').map(x => x.trim()).filter(Boolean).forEach(b => { if (!out[b]) out[b] = String(e.name).replace(/^\s*عهد[ةه]?\s+/, '').trim(); });
  });
  return out;
}
// فروع المشرف = المربوطة من الإدارة + اللي اختارها بنفسه من الإعدادات
function myBranches_(u) {
  const own = String(u.myBranches || '').split('|').map(x => x.trim()).filter(Boolean);
  return uniq_(assignedBranches_(u).concat(own));
}
function setMyBranches_(r) {
  const u = auth_(r);
  const all = branches_();
  const fixed = assignedBranches_(u);
  const pick = uniq_((r.branches || []).map(x => String(x).trim()).filter(x => all.indexOf(x) !== -1 && fixed.indexOf(x) === -1));
  const taken = takenBranches_(u);
  const clash = pick.filter(b => taken[b]);
  if (clash.length) throw new Error('الفروع دي مختارة عند زملاء تانيين: ' + clash.map(b => b + ' (' + taken[b] + ')').join('، '));
  const t = readTable_(SH_EMP, EMP_K);
  ensureEmpHeader_(t.sh);
  const row = t.rows.find(x => sameUser_(x.username, u.username));
  t.sh.getRange(row._row, EMP_K.indexOf('myBranches') + 1).setValue(pick.join('|'));
  return { myBranches: uniq_(fixed.concat(pick)) };
}
function addBranch_(r) {
  auth_(r, 'br');
  const name = String(r.name || '').trim();
  if (!name) throw new Error('اكتب اسم الفرع');
  if (branches_().indexOf(name) !== -1) throw new Error('الفرع موجود من قبل');
  brSheet_().appendRow([name, String(r.sup || '').trim(), String(r.region || '').trim(), 'نعم']);
  return { branches: branches_() };
}

function changePhone_(r) {
  const u = auth_(r);
  const phone = String(r.phone || '').replace(/[^\d+]/g, '');
  if (phone.length < 9) throw new Error('رقم الجوال غير صحيح');
  const t = readTable_(SH_EMP, EMP_K);
  ensureEmpHeader_(t.sh);
  const row = t.rows.find(x => sameUser_(x.username, u.username));
  t.sh.getRange(row._row, EMP_K.indexOf('phone') + 1).setValue("'" + phone);
  return { phone: phone };
}

/* ============ طلبات تعزيز العهدة (لا تُكتب في دفتر العهد) ============ */
function topSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SH_TOP);
  if (!sh) { sh = ss.insertSheet(SH_TOP); sh.setRightToLeft(true); sh.setFrozenRows(1); }
  ensureHeader_(sh, TOP_H);
  return sh;
}
function topRows_() {
  topSheet_();
  return readTable_(SH_TOP, TOP_K).rows.map(x => ({ no: x.no, date: fmtDateTime_(x.date), name: x.name, username: String(x.username),
    amount: num_(x.amount), reason: x.reason, balance: num_(x.balance), status: x.status || 'جديد', note: x.note || '', doneAt: fmtDate_(x.doneAt),
    urgency: x.urgency || 'عادي', attach: String(x.attach || '') }));
}
function requestTopup_(r) {
  const u = auth_(r);
  const amount = round_(num_(r.amount));
  const reason = String(r.reason || '').trim();
  if (amount <= 0) throw new Error('اكتب المبلغ المطلوب');
  if (!reason) throw new Error('اكتب سبب الطلب');
  const sh = topSheet_();
  const rows = readTable_(SH_TOP, TOP_K).rows;
  if (rows.some(x => sameUser_(x.username, u.username) && (x.status || 'جديد') === 'جديد')) throw new Error('عندك طلب لسه تحت المراجعة');
  const nextNo = rows.reduce((m, x) => Math.max(m, parseInt(String(x.no).replace(/\D/g, ''), 10) || 0), 0) + 1;
  // الرصيد وقت الطلب — حساب مختصر بدل تشغيل me_ كاملة والسيرفر مقفول
  const balance = balanceOf_(u);
  const no = 'T-' + ('0000' + nextNo).slice(-4);
  const urg = ['عاجل', 'عادي'].indexOf(String(r.urgency)) !== -1 ? String(r.urgency) : 'عادي';
  const attach = r.image ? saveImage_(r.image, no, u) : '';
  ensureHeader_(sh, TOP_H);
  sh.appendRow([no, new Date(), u.name, u.username, amount, reason, balance, 'جديد', '', '', urg, attach]);
  return { no: no };
}
function topupAction_(r) {
  auth_(r, 'req');
  const st = r.ok ? 'تم الصرف' : 'مرفوض';
  topSheet_();
  const t = readTable_(SH_TOP, TOP_K);
  const x = t.rows.find(y => String(y.no) === String(r.no));
  if (!x) throw new Error('الطلب غير موجود');
  const c = k => TOP_K.indexOf(k) + 1;
  t.sh.getRange(x._row, c('status')).setValue(st);
  t.sh.getRange(x._row, c('note')).setValue(String(r.note || ''));
  t.sh.getRange(x._row, c('doneAt')).setValue(new Date());
  return { no: x.no, status: st };
}

function auth_(r, needAdmin) {
  const username = verifyToken_(r.token);
  const t = readTable_(SH_EMP, EMP_K);
  const u = t.rows.find(x => String(x.username).trim().toLowerCase() === username);
  if (!u || !isActive_(u)) throw new Error('انتهت الجلسة، سجّل الدخول من جديد');
  if (needAdmin === true && u.role !== ROLE_ADMIN) throw new Error('هذه العملية للأدمن الرئيسي فقط');
  if (needAdmin && needAdmin !== true && !can_(u, needAdmin)) throw new Error('ليس لديك صلاحية لهذه العملية');
  return u;
}

/* ============ بيانات الموظف ============ */
function me_(r) {
  const u = auth_(r);
  const exps = readTable_(SH_EXP, EXP_K).rows.map(cleanExp_);
  const mine = exps.filter(x => sameUser_(x.username, u.username));
  const spent = sum_(mine.filter(x => x.status !== ST_DONE).map(x => x.total));
  const custody = custodyOf_(u, ledgerMap_());
  const branches = branches_();
  mine.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const cfg = cfg_();
  const job = jobOf_(u, null);
  return {
    user: publicUser_(u),
    cap: capOf_(u, cfg, job),
    cats: (cfg.cats[job] || cfg.cats[JOB_SUP] || []),
    readOn: cfg.readOn !== false && !!GEMINI_KEY,
    canRet: canReturn_(u, cfg),
    reqCount: (function () { try { return reqPending_(u); } catch (e) { return 0; } })(),
    taken: takenBranches_(u),
    custody: custody,
    spent: round_(spent),
    balance: round_(custody - spent),
    expenses: mine.slice(0, 150),
    branches: branches,
    topups: (function () { try { return topRows_().filter(x => sameUser_(x.username, u.username)).reverse().slice(0, 10); } catch (e) { return []; } })(),
    lastSync: LEDGER_URL && LEDGER_URL !== '-' ? 'مباشر من دفتر العهد' : (PROPS_.getProperty('LAST_SYNC') || '').split(' بواسطة')[0]
  };
}

/* ============ تسجيل مصروف ============ */
// الصورة بتترفع لـ Drive قبل قفل السيرفر (أبطأ خطوة)، والقفل بياخد بس وقت كتابة الصف —
// فالمشرفين اللي بيسجلوا في نفس الوقت ما بيستنوش بعض. لو التسجيل فشل الصورة المؤقتة بتتمسح.
function addExpenseRoute_(r) {
  const u = auth_(r);
  const e = validate_(r.expense || {});
  if (e.kind === 'مصروفات فرع' && !r.image) throw new Error('مصروفات الفرع لازم يكون معاها مرفق (صورة الكشف أو الإيصالات)');
  const file = r.image ? saveImageFile_(r.image, 'مؤقت-' + u.username + '-' + Date.now(), u) : null;
  let res;
  try { res = withLock_(() => addExpense_(r, file ? file.getUrl() : '')); }
  catch (err) { if (file) { try { file.setTrashed(true); } catch (e2) { } } throw err; }
  if (file) { try { file.setName(res.id + '.jpg'); } catch (e3) { } }
  return res;
}

// imageUrl: رابط الصورة لو اترفعت قبل القفل (من addExpenseRoute_)
function addExpense_(r, imageUrl) {
  const u = auth_(r);
  const e = applyReturn_(validate_(r.expense || {}), r.expense && r.expense.ret, u);
  const t = readTable_(SH_EXP, EXP_K);
  if (!e.isRet) checkDuplicate_(t.rows, e, null, u.username);
  if (e.kind === 'مصروفات فرع' && !r.image) throw new Error('مصروفات الفرع لازم يكون معاها مرفق (صورة الكشف أو الإيصالات)');
  const delSh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_DEL);
  const delIds = delSh && delSh.getLastRow() > 1 ? delSh.getRange(2, 1, delSh.getLastRow() - 1, 1).getValues().map(v => v[0]) : [];
  const nextNo = t.rows.map(x => x.id).concat(delIds).reduce((m, x) => Math.max(m, parseInt(String(x).replace(/\D/g, ''), 10) || 0), 0) + 1;
  const id = 'EXP-' + ('00000' + nextNo).slice(-5);
  const image = imageUrl !== undefined ? imageUrl : (r.image ? saveImage_(r.image, id, u) : '');
  const now = new Date();
  const row = {
    id: id, createdAt: now, username: u.username, empName: u.name,
    branch: e.branch || u.branch, supervisor: u.supervisor,
    invDate: e.invDate, vendor: e.vendor, vat: e.vat,
    net: e.net, tax: e.tax, total: e.total, desc: e.desc,
    image: image, status: ST_NEW, reimbNo: '', updatedAt: now, source: e.source, invNo: e.invNo, kind: e.kind, upTo: e.upTo, fromDate: e.fromDate, cat: e.cat
  };
  ensureExpHeader_(t.sh);
  t.sh.appendRow(EXP_K.map(k => row[k]));
  return { id: id };
}

function updateExpense_(r) {
  const u = auth_(r);
  const t = readTable_(SH_EXP, EXP_K);
  const row = t.rows.find(x => x.id === r.id);
  if (!row) throw new Error('المصروف غير موجود');
  const isAdmin = can_(u, 'edit');
  if (!isAdmin && !sameUser_(row.username, u.username)) throw new Error('لا يمكنك تعديل مصروف موظف آخر');
  if (!isAdmin && row.status !== ST_NEW && row.status) throw new Error('لا يمكن تعديل مصروف تم اعتماده');
  if (row.status === ST_DONE) throw new Error('لا يمكن تعديل مصروف مسجل في الدفتر');
  const e = applyReturn_(validate_(r.expense || {}), r.expense && r.expense.ret, u);
  if (!e.isRet) checkDuplicate_(t.rows, e, row.id, row.username);
  if (e.kind === 'مصروفات فرع' && !r.image && !row.image) throw new Error('مصروفات الفرع لازم يكون معاها مرفق (صورة الكشف أو الإيصالات)');
  // validate_ بيضمن إن التاريخ والمورد والبيان موجودين والإجمالي أكبر من صفر — فنكتب القيم الجديدة زي ما هي،
  // حتى لو الضريبة 0 أو الرقم الضريبي فاضي. الفرع بس يفضل القديم لو اتساب فاضي (زي تسجيل المصروف).
  ['invDate', 'vendor', 'vat', 'net', 'tax', 'total', 'desc'].forEach(k => { row[k] = e[k]; });
  row.branch = e.branch || row.branch;
  row.invNo = e.invNo; row.kind = e.kind; row.upTo = e.upTo; row.fromDate = e.fromDate; row.cat = e.cat;
  ensureExpHeader_(t.sh);
  row.updatedAt = new Date();
  if (r.image) row.image = saveImage_(r.image, row.id + '-تعديل', { username: row.username, name: row.empName });
  t.sh.getRange(row._row, 1, 1, EXP_K.length).setValues([EXP_K.map(k => row[k])]);
  return { id: row.id };
}

// فحص لمرة واحدة (قراءة بس): المصروفات اللي فيها صافي + ضريبة ≠ الإجمالي، أو مصروفات فرع عليها ضريبة.
// النتيجة في Execution log — صحّحها من شاشة «تصحيح» في لوحة الأدمن (بعد نشر التصليح).
function checkExpenseTotals() {
  const rows = readTable_(SH_EXP, EXP_K).rows;
  const bad = rows.filter(x => {
    const net = num_(x.net), tax = num_(x.tax), total = num_(x.total);
    return Math.abs(round_(net + tax) - total) > 0.01 || (String(x.kind) === 'مصروفات فرع' && tax !== 0);
  });
  if (!bad.length) { Logger.log('كل المصروفات سليمة ✓ (' + rows.length + ' مصروف)'); return; }
  Logger.log(bad.length + ' مصروف محتاج مراجعة من ' + rows.length + ':');
  bad.forEach(x => Logger.log([x.id, x.empName, x.kind || 'فاتورة', 'صافي ' + num_(x.net), 'ضريبة ' + num_(x.tax), 'إجمالي ' + num_(x.total),
    'الحالة ' + (x.status || ST_NEW), x.reimbNo ? 'استعاضة ' + x.reimbNo : ''].filter(Boolean).join(' | ')));
}

/* ============ الأدمن ============ */
function adminData_(r) {
  const me = auth_(r, PERM_KEYS);
  const allEmps = readTable_(SH_EMP, EMP_K).rows;
  const pending = allEmps.filter(x => String(x.active).trim() === ST_PENDING)
    .map(x => ({ id: String(x.id), name: x.name, username: x.username, phone: String(x.phone || ''), regAt: fmtDateTime_(x.regAt), custody: num_(x.custody) }));
  const emps = allEmps.filter(isActive_);
  const exps = readTable_(SH_EXP, EXP_K).rows.map(cleanExp_);
  const lm = ledgerMap_();
  const cfg = cfg_();
  const list = emps.filter(x => !isStaff_(x)).map(x => {
    const cust = custodyOf_(x, lm);
    const open = exps.filter(e => sameUser_(e.username, x.username) && e.status !== ST_DONE);
    const spent = sum_(open.map(e => e.total));
    return {
      name: x.name, username: x.username, branch: x.branch, supervisor: x.supervisor,
      custody: cust, spent: round_(spent), balance: round_(cust - spent), openCount: open.length,
      hasLogin: !!String(x.username || '').trim(), job: jobOf_(x, lm),
      id: String(x.id || '').trim(), mgr: String(x.mgr || '').trim(), level: levelOf_(x, lm, allEmps),
      jobSet: String(x.jobSet || '').trim(), dept: String(x.dept || '').trim(), email: String(x.email || '').trim(),
      cap: capOf_(x, cfg, jobOf_(x, lm)), capOwn: x.cap === '' || x.cap === null ? '' : num_(x.cap), phone: String(x.phone || '')
    };
  });
  const reimbs = readTable_(SH_REIMB, REIMB_K).rows.map(x => ({
    no: x.no, date: fmtDate_(x.date), supervisor: x.supervisor, from: fmtDate_(x.from), to: fmtDate_(x.to), count: x.count, total: num_(x.total), postedAt: fmtDate_(x.postedAt)
  })).reverse().slice(0, 30);
  return {
    cfg: cfg, jobs: allJobs_(), reqs: reqRows_().reverse().slice(0, 300),
    perms: permsOf_(me), isMain: me.role === ROLE_ADMIN, permList: PERMS,
    subs: me.role === ROLE_ADMIN ? subList_(allEmps) : [],
    employees: list, supervisors: uniq_(list.map(x => x.supervisor).filter(Boolean)), reimbursements: reimbs,
    lastSync: PROPS_.getProperty('LAST_SYNC') || '',
    ledger: !!LEDGER_URL && LEDGER_URL !== '-',
    pending: pending,
    branches: branches_(),
    brMap: brRows_().map(x => ({ name: String(x.name).trim(), sup: String(x.sup || '').trim(), region: String(x.region || '').trim() })),
    topups: topRows_().reverse().slice(0, 60)
  };
}

function exportData_(r) {
  auth_(r, ['exp', 'settle', 'reimb']);
  const rows = filterExp_(r);
  return { rows: rows };
}

// حفظ الحساب المقابل لمصروف أو أكثر + تذكّره للمورد
function setExpAcc_(r) {
  auth_(r, ['settle', 'exp', 'edit', 'reimb']);
  const ids = [].concat(r.ids || r.id || []).map(String);
  const acc = String(r.acc || '').trim();
  if (!ids.length) throw new Error('لا توجد مصروفات');
  const t = readTable_(SH_EXP, EXP_K);
  ensureHeader_(t.sh, EXP_H);
  const col = EXP_K.indexOf('acc') + 1;
  const vAcc = cfg_().vAcc || {};
  let n = 0;
  t.rows.forEach(x => {
    if (ids.indexOf(String(x.id)) === -1) return;
    t.sh.getRange(x._row, col).setValue(acc ? "'" + acc : ''); n++;
    const v = String(x.vendor || '').trim();
    if (v && acc && String(x.kind || '') !== 'مصروفات فرع') vAcc[v] = acc;
  });
  if (!n) throw new Error('المصروف غير موجود');
  cfgPut_('vAcc', vAcc);
  return { count: n, vAcc: vAcc };
}

function reimburse_(r) {
  const admin = auth_(r, 'settle');
  const ids = r.ids || [];
  if (!ids.length) throw new Error('لا توجد مصروفات للاستعاضة');
  const t = readTable_(SH_EXP, EXP_K);
  const rt = readTable_(SH_REIMB, REIMB_K);
  const nextNo = rt.rows.reduce((m, x) => Math.max(m, parseInt(String(x.no).replace(/\D/g, ''), 10) || 0), 0) + 1;
  const no = 'R-' + ('0000' + nextNo).slice(-4);
  const col = EXP_K.indexOf('status') + 1;
  let total = 0, count = 0;
  t.rows.forEach(x => {
    if (ids.indexOf(x.id) !== -1 && (x.status === ST_NEW || !x.status)) {
      t.sh.getRange(x._row, col, 1, 2).setValues([[ST_APPR, no]]);
      total += num_(x.total); count++;
    }
  });
  if (!count) throw new Error('المصروفات المحددة معتمدة من قبل');
  ensureHeader_(rt.sh, REIMB_H);
  rt.sh.appendRow([no, new Date(), r.supervisor || 'الكل', r.from || '', r.to || '', count, round_(total), admin.name, '']);
  return { no: no, count: count, total: round_(total) };
}

// ترحيل استعاضة معتمدة: تُكتب فواتيرها في ورقة «الترحيل» (لا شيء يُكتب في دفتر العهد) وتُقفل نهائياً
function markPosted_(r) {
  const admin = auth_(r, 'post');
  const no = String(r.no || '').trim();
  if (!no) throw new Error('رقم الاستعاضة مطلوب');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let ps = ss.getSheetByName(SH_POST);
  if (!ps) { ps = ss.insertSheet(SH_POST); ps.setRightToLeft(true); ps.setFrozenRows(1); }
  ensureHeader_(ps, POST_H);
  const t = readTable_(SH_EXP, EXP_K);
  const col = EXP_K.indexOf('status') + 1;
  const rows = t.rows.filter(x => String(x.reimbNo) === no && x.status === ST_APPR);
  if (!rows.length) throw new Error('لا توجد مصروفات معتمدة لم تُرحَّل في هذه الاستعاضة');
  const start = Math.max(ps.getLastRow(), 1);
  const now = new Date();
  const out = rows.sort((a, b) => fmtDate_(a.invDate).localeCompare(fmtDate_(b.invDate))).map((x, i) => {
    const e = cleanExp_(x);
    const ref = e.invNo || (e.kind === 'مصروفات فرع' ? 'قيد آلي' : e.id);
    const desc = e.kind === 'مصروفات فرع' ? (e.desc || 'مصروفات الفرع' + (e.branch ? ' ' + e.branch : '')) : [e.desc || e.cat, e.vendor].filter(Boolean).join(' — ');
    return [start + i, e.invDate, ref, desc, e.empName, '', '', e.total,
      no, e.id, e.branch, e.vendor, e.vat, e.net, e.tax, e.kind, e.image, now, admin.name];
  });
  ps.getRange(start + 1, 1, out.length, POST_H.length).setValues(out);
  rows.forEach(x => t.sh.getRange(x._row, col).setValue(ST_DONE));
  const rt = readTable_(SH_REIMB, REIMB_K);
  ensureHeader_(rt.sh, REIMB_H);
  const rr = rt.rows.find(x => String(x.no) === no);
  if (rr) rt.sh.getRange(rr._row, REIMB_K.indexOf('postedAt') + 1).setValue(now);
  return { no: no, count: rows.length };
}

function ensureHeader_(sh, H) {
  const hdr = sh.getRange(1, 1, 1, H.length).getValues()[0];
  H.forEach((h, i) => { if (String(hdr[i]).trim() !== h) sh.getRange(1, i + 1).setValue(h).setFontWeight('bold').setBackground('#0B6E4F').setFontColor('#FFFFFF'); });
}

/* ============ أدوات مساعدة ============ */
function filterExp_(r) {
  const exps = readTable_(SH_EXP, EXP_K).rows.map(cleanExp_);
  return exps.filter(x =>
    (!r.supervisor || x.supervisor === r.supervisor) &&
    (!r.username || sameUser_(x.username, r.username)) &&
    (!r.from || x.invDate >= r.from) &&
    (!r.to || x.invDate <= r.to) &&
    (!r.onlyOpen || x.status === ST_NEW) &&
    (!r.reimbNo || String(x.reimbNo) === String(r.reimbNo))
  ).sort((a, b) => (a.supervisor + a.empName + a.invDate).localeCompare(b.supervisor + b.empName + b.invDate));
}

function validate_(e) {
  const out = {
    invDate: String(e.invDate || '').slice(0, 10),
    vendor: String(e.vendor || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    vat: String(e.vat || '').replace(/\s/g, ''),
    net: round_(num_(e.net)),
    tax: round_(num_(e.tax)),
    desc: String(e.desc || '').trim(),
    branch: String(e.branch || '').trim(),
    source: String(e.source || 'يدوي'),
    invNo: String(e.invNo || '').trim(),
    kind: String(e.kind || '') === 'مصروفات فرع' ? 'مصروفات فرع' : 'فاتورة',
    upTo: String(e.upTo || '').slice(0, 10),
    fromDate: String(e.fromDate || '').slice(0, 10),
    cat: String(e.cat || '').trim().slice(0, 60)
  };
  if (out.kind === 'مصروفات فرع') {
    out.vendor = 'مصروفات الفرع'; out.vat = ''; out.invNo = ''; out.tax = 0; out.upTo = out.invDate; out.fromDate = '';
    if (!out.branch) throw new Error('اكتب اسم الفرع');
  }
  out.total = round_(out.net + out.tax);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.invDate)) throw new Error('تاريخ الفاتورة غير صحيح');
  if (!out.vendor) throw new Error('اكتب اسم المورد');
  if (out.total <= 0) throw new Error('المبلغ غير صحيح');
  if (out.kind !== 'مصروفات فرع' && !out.cat) throw new Error('اختار البند (نوع المصروف)');
  if (out.vat && !/^3\d{13}3$/.test(out.vat)) throw new Error('الرقم الضريبي لازم يكون 15 رقم ويبدأ وينتهي بـ 3');
  return out;
}

// المرتجع: المبالغ بتتسجل بالسالب. مسموح للأدمن الرئيسي دايماً + الموظفين المختارين في الإعدادات (retUsers)
function canReturn_(u, cfg) {
  if (String(u.role || '').trim() === ROLE_ADMIN) return true;
  const list = ((cfg || cfg_()).retUsers || []).map(x => String(x).toLowerCase().trim());
  return list.indexOf(String(u.username || '').toLowerCase().trim()) !== -1;
}
function applyReturn_(e, ret, u) {
  if (!ret) return e;
  if (!canReturn_(u)) throw new Error('تسجيل المرتجع غير مسموح لحسابك — اطلب الصلاحية من الأدمن');
  if (e.kind === 'مصروفات فرع') throw new Error('المرتجع للفواتير بس');
  e.net = -Math.abs(e.net); e.tax = -Math.abs(e.tax); e.total = round_(e.net + e.tax);
  if (!/^مرتجع/.test(e.desc)) e.desc = ('مرتجع ' + e.desc).trim();
  e.isRet = true;
  return e;
}

// فحص التكرار:
// - الفواتير: ملغي حالياً (CHECK_INV_DUP = false) — المحاسب بيراجع التكرار بنفسه. لو اترجع true: برقم الفاتورة + نفس المورد على كل الموظفين
// - مصروفات الفرع: نفس الفرع والتاريخ والمبلغ لنفس الموظف
const CHECK_INV_DUP = false;
const invKey_ = v => String(v || '').replace(/^'/, '').replace(/[\s\-\/#]/g, '').replace(/^0+/, '').toUpperCase();
const vendKey_ = v => String(v || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, '').toLowerCase();
function checkDuplicate_(rows, e, exceptId, owner) {
  if (e.kind === 'مصروفات فرع') {
    const d = rows.find(x => x.id !== exceptId && (!owner || sameUser_(x.username, owner)) && x.kind === 'مصروفات فرع' && String(x.branch).trim() === e.branch &&
      fmtDate_(x.upTo) === e.upTo && Math.abs(num_(x.total) - e.total) < 0.01);
    if (d) throw new Error('مصروفات هذا الفرع لنفس التاريخ مسجلة من قبل برقم ' + d.id);
    return;
  }
  if (!CHECK_INV_DUP) return;
  const k = invKey_(e.invNo);
  if (!k) return;
  const dup = rows.find(x => x.id !== exceptId && x.kind !== 'مصروفات فرع' && invKey_(x.invNo) === k &&
    (e.vat && x.vat ? String(x.vat).replace(/^'/, '').trim() === e.vat : vendKey_(x.vendor) === vendKey_(e.vendor)));
  if (dup) throw new Error('فاتورة رقم ' + e.invNo + ' من نفس المورد مسجلة من قبل برقم ' + dup.id + ' باسم ' + dup.empName);
}

// بيحفظ الصورة في فولدر الموظف جوه «مصروفات العهدة» ويرجّع الملف (أو null لو الصورة مش صالحة)
// owner: الموظف صاحب المصروف/الطلب ({username, name}) — لو مش موجود بتتحفظ في الفولدر الرئيسي
function saveImageFile_(dataUrl, name, owner) {
  const m = String(dataUrl).match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!m) return null;
  const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], name + '.jpg');
  let folder;
  try { folder = owner && owner.username ? empFolder_(owner) : rootFolder_(); } catch (e) { folder = getFolder_(); }
  return folder.createFile(blob);
}
function saveImage_(dataUrl, name, owner) {
  const f = saveImageFile_(dataUrl, name, owner);
  return f ? f.getUrl() : '';
}

// الفولدر الرئيسي «مصروفات العهدة» على جوجل درايف
const ROOT_FOLDER_NAME = 'مصروفات العهدة';
function rootFolder_() {
  const id = PROPS_.getProperty('ROOT_FOLDER_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { } }
  const it = DriveApp.getRootFolder().getFoldersByName(ROOT_FOLDER_NAME);
  const f = it.hasNext() ? it.next() : DriveApp.createFolder(ROOT_FOLDER_NAME);
  PROPS_.setProperty('ROOT_FOLDER_ID', f.getId());
  return f;
}
// فولدر باسم الموظف — مربوط بالـ username عشان لو الاسم اتغيّر يفضل نفس الفولدر (وبيتغيّر اسمه)
function empFolder_(owner) {
  const key = String(owner.username || '').toLowerCase().trim();
  const name = String(owner.name || owner.username || 'بدون اسم').replace(/[\\/]/g, '-').trim();
  let map = {};
  try { map = JSON.parse(PROPS_.getProperty('EMP_FOLDERS') || '{}'); } catch (e) { map = {}; }
  if (map[key]) {
    try { const f = DriveApp.getFolderById(map[key]); if (!f.isTrashed()) { if (f.getName() !== name) f.setName(name); return f; } } catch (e) { }
  }
  const root = rootFolder_();
  const it = root.getFoldersByName(name);
  const f = it.hasNext() ? it.next() : root.createFolder(name);
  map[key] = f.getId();
  PROPS_.setProperty('EMP_FOLDERS', JSON.stringify(map));
  return f;
}
// شغّلها من المحرر: بتنقل الصور القديمة (فواتير، محذوفة، طلبات تعزيز، طلبات اعتماد) لفولدر صاحبها.
// نقل بس — الملف نفسه والرابط بتاعه ما بيتغيّروش. لو الوقت خلص شغّلها تاني وهتكمّل من مكان ما وقفت.
function moveOldImages() {
  const t0 = Date.now();
  const emps = {}; readTable_(SH_EMP, EMP_K).rows.forEach(x => { const k = String(x.username || '').toLowerCase().trim(); if (k) emps[k] = x; });
  const items = [];
  const add = (url, username, name) => { const m = String(url || '').match(/[-\w]{25,}/); const k = String(username || '').toLowerCase().trim(); if (m && k) items.push({ id: m[0], username: k, name: (emps[k] && emps[k].name) || name || k }); };
  const tbl = (sh, keys, img) => { try { readTable_(sh, keys).rows.forEach(x => add(x[img], x.username, x.empName || x.name)); } catch (e) { Logger.log('تخطّي ' + sh + ': ' + e.message); } };
  tbl(SH_EXP, EXP_K, 'image');
  if (typeof SH_DEL !== 'undefined' && typeof DEL_K !== 'undefined') tbl(SH_DEL, DEL_K, 'image');
  tbl(SH_TOP, TOP_K, 'attach');
  if (typeof SH_REQ !== 'undefined' && typeof REQ_K !== 'undefined') tbl(SH_REQ, REQ_K, 'attach');
  let moved = 0, already = 0, failed = 0, done = true;
  const fCache = {};
  for (const it of items) {
    if (Date.now() - t0 > 300000) { done = false; break; }
    try {
      const folder = fCache[it.username] || (fCache[it.username] = empFolder_({ username: it.username, name: it.name }));
      const file = DriveApp.getFileById(it.id);
      const ps = file.getParents(); let inside = false;
      while (ps.hasNext()) { if (ps.next().getId() === folder.getId()) { inside = true; break; } }
      if (inside) { already++; continue; }
      file.moveTo(folder); moved++;
    } catch (e) { failed++; Logger.log('فشل ' + it.id + ' (' + it.username + '): ' + e.message); }
  }
  Logger.log('ملفات: ' + items.length + ' — اتنقل: ' + moved + ' — كان في مكانه: ' + already + ' — فشل: ' + failed + (done ? ' — خلص ✓' : ' — الوقت خلص، شغّلها تاني'));
}

// شغّلها مرة من المحرر: بتعمل «مصروفات العهدة» وجواه فولدر لكل موظف
function setupEmpFolders() {
  const rows = readTable_(SH_EMP, EMP_K).rows.filter(x => String(x.username || '').trim() && String(x.name || '').trim());
  rows.forEach(x => empFolder_(x));
  Logger.log('الفولدر: ' + rootFolder_().getUrl() + ' — عدد فولدرات الموظفين: ' + rows.length);
}

function getFolder_() {
  const id = PROPS_.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } }
  const f = DriveApp.createFolder('صور فواتير العهد');
  PROPS_.setProperty('FOLDER_ID', f.getId());
  return f;
}

function ensureExpHeader_(sh) {
  const hdr = sh.getRange(1, 1, 1, EXP_H.length).getValues()[0];
  EXP_H.forEach((h, i) => {
    if (String(hdr[i]).trim() !== h) {
      sh.getRange(1, i + 1).setValue(h).setFontWeight('bold').setBackground('#0B6E4F').setFontColor('#FFFFFF');
      if (['رقم الفاتورة', 'حتى تاريخ', 'من تاريخ'].indexOf(h) !== -1) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    }
  });
}

// كل شيت بيتقري مرة واحدة في الطلب (بدل 4-5 مرات في فتح التطبيق).
// جوه القفل (أي عملية بتكتب) مفيش حفظ مؤقت خالص — القراءة دايماً من الشيت، فالبيانات اللي بتتكتب عمرها ما تبقى قديمة.
let TBL_CACHE_ = {};
let LOCKED_ = false;
function readTable_(name, keys) {
  const ck = name + '|' + keys.length;
  if (!LOCKED_ && TBL_CACHE_[ck]) return TBL_CACHE_[ck];
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('شيت "' + name + '" غير موجود — شغّل setup أولاً');
  const last = sh.getLastRow();
  const vals = last > 1 ? sh.getRange(2, 1, last - 1, keys.length).getValues() : [];
  const rows = [];
  vals.forEach((v, i) => {
    if (v.every(c => c === '' || c === null)) return;
    const o = { _row: i + 2 };
    keys.forEach((k, j) => { o[k] = v[j]; });
    rows.push(o);
  });
  const res = { sh: sh, rows: rows };
  if (!LOCKED_) TBL_CACHE_[ck] = res;
  return res;
}

function cleanExp_(x) {
  return {
    id: x.id, createdAt: fmtDateTime_(x.createdAt), username: String(x.username), empName: x.empName,
    branch: x.branch, supervisor: x.supervisor, invDate: fmtDate_(x.invDate), vendor: x.vendor,
    vat: String(x.vat || ''), net: num_(x.net), tax: num_(x.tax), total: num_(x.total), desc: x.desc,
    image: x.image, status: x.status || ST_NEW, reimbNo: x.reimbNo || '', invNo: String(x.invNo || ''),
    kind: x.kind || 'فاتورة', upTo: fmtDate_(x.upTo), fromDate: fmtDate_(x.fromDate), cat: String(x.cat || ''), acc: String(x.acc || '').replace(/^'/, '')
  };
}

function publicUser_(u) {
  return { name: u.name, username: u.username, role: u.role || 'موظف', branch: u.branch, supervisor: u.supervisor, phone: String(u.phone || ''), myBranches: myBranches_(u), assignedBranches: assignedBranches_(u), level: levelOf_(u),
    job: jobOf_(u, null), dept: String(u.dept || ''), email: String(u.email || ''), perms: permsOf_(u) };
}

function makeToken_(username) {
  const payload = username + '|' + (Date.now() + TOKEN_DAYS * 864e5);
  return b64_(payload) + '.' + sign_(payload);
}

function verifyToken_(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) throw new Error('سجّل الدخول أولاً');
  const payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
  if (sign_(payload) !== parts[1]) throw new Error('جلسة غير صالحة، سجّل الدخول من جديد');
  const bits = payload.split('|');
  if (Date.now() > Number(bits[1])) throw new Error('انتهت الجلسة، سجّل الدخول من جديد');
  return bits[0];
}

let SECRET_ = null;
function secret_() {
  if (!SECRET_) SECRET_ = PROPS_.getProperty('SECRET');
  if (!SECRET_) throw new Error('شغّل setup أولاً');
  return SECRET_;
}
function sign_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, secret_())).replace(/=+$/, '');
}

function hash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, secret_() + s, Utilities.Charset.UTF_8)
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}

function b64_(s) { return Utilities.base64EncodeWebSafe(s, Utilities.Charset.UTF_8); }
// القفل: لو السيرفر مشغول أكتر من 20 ثانية رسالة عربي واضحة بدل خطأ Lock timeout
function withLock_(fn) {
  const l = LockService.getScriptLock();
  if (!l.tryLock(20000)) throw new Error('السيرفر مشغول بعمليات تانية — حاول تاني بعد ثواني');
  LOCKED_ = true; TBL_CACHE_ = {};
  try { return fn(); } finally { LOCKED_ = false; TBL_CACHE_ = {}; l.releaseLock(); }
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function num_(v) { const n = parseFloat(String(v).replace(/,/g, '')); return isNaN(n) ? 0 : n; }
function round_(n) { return Math.round(n * 100) / 100; }
function sum_(a) { return a.reduce((s, v) => s + num_(v), 0); }
function uniq_(a) { return a.filter((v, i) => a.indexOf(v) === i); }
function sameUser_(a, b) { return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
function isActive_(u) { const a = String(u.active).trim(); return a !== 'لا' && a !== ST_PENDING; }
let TZ_ = null;
function tz_() { if (!TZ_) TZ_ = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(); return TZ_; }
function fmtDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  return String(v || '').slice(0, 10);
}
function fmtDateTime_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd HH:mm');
  return String(v || '');
}


/* ============ الصلاحيات: مدير عمليات ← مدير منطقة ← مشرف ============ */
// المستوى: admin | ops (يرى كل المصروفات) | area (يرى مصروفات المشرفين التابعين له) | emp
function levelOf_(u, lm, emps) {
  const role = String(u.role || '').trim();
  if (role === ROLE_ADMIN) return 'admin';
  if (role === ROLE_SUB) return can_(u, ['exp', 'edit']) ? 'admin' : 'emp';
  const job = jobOf_(u, lm === undefined ? null : lm);
  if (role === ROLE_OPS || job === JOB_OPS) return 'ops';
  if (role === ROLE_AREA || job === JOB_AREA) return 'area';
  const xl = job && JOBS.indexOf(job) === -1 ? jobLevelX_(job) : '';
  if (xl === 'ops' || xl === 'area') return xl;
  // أي حد له موظفين تحته (المدير المباشر) يشوف مصروفاتهم — مثل مدير الحركة
  const list = emps || readTable_(SH_EMP, EMP_K).rows;
  if (list.some(x => String(x.id).trim() !== String(u.id).trim() && isActive_(x) && underMgr_(x, u))) return 'area';
  return 'emp';
}
// هل الموظف e تابع لمدير المنطقة m؟ (عمود «مدير المنطقة» فيه اسم المدير أو رقم حسابه أو اسم المستخدم)
function underMgr_(e, m) {
  const v = String(e.mgr || '').trim();
  if (!v) return false;
  const keys = [String(m.id || '').trim(), String(m.username || '').trim().toLowerCase(), normName_(m.name)].filter(Boolean);
  return v.split(/[،,]/).map(t => t.trim()).filter(Boolean)
    .some(t => keys.indexOf(t) !== -1 || keys.indexOf(t.toLowerCase()) !== -1 || keys.indexOf(normName_(t)) !== -1);
}
// الموظفين اللي يقدر المستخدم يشوف مصروفاتهم (بدون الأدمن)
function teamOf_(u, emps, lm) {
  const lv = levelOf_(u, lm, emps);
  const others = emps.filter(x => !isStaff_(x) && isActive_(x));
  if (lv === 'admin' || lv === 'ops') return others;
  if (lv === 'area') {
    // المرؤوسين المباشرين ومن تحتهم
    const seen = {}; const out = []; let q = [u];
    while (q.length) {
      const m = q.shift();
      others.forEach(x => { const k = String(x.id).trim(); if (!seen[k] && underMgr_(x, m)) { seen[k] = 1; out.push(x); q.push(x); } });
    }
    const self = others.find(x => sameUser_(x.username, u.username));
    if (self && !seen[String(self.id).trim()]) out.push(self);
    return out;
  }
  return [];
}

function teamData_(r) {
  const u = auth_(r);
  const lm = ledgerMap_();
  const emps = readTable_(SH_EMP, EMP_K).rows;
  const lv = levelOf_(u, lm, emps);
  if (lv === 'emp') throw new Error('ليس لديك صلاحية عرض مصروفات الفريق');
  const team = teamOf_(u, emps, lm).filter(x => String(x.username || '').trim() || lv !== 'area');
  const users = {};
  team.forEach(x => { if (String(x.username || '').trim()) users[String(x.username).trim().toLowerCase()] = 1; });
  const exps = readTable_(SH_EXP, EXP_K).rows.map(cleanExp_).filter(e => users[String(e.username).trim().toLowerCase()]);
  const list = team.map(x => {
    const cust = custodyOf_(x, lm);
    const open = exps.filter(e => sameUser_(e.username, x.username) && e.status !== ST_DONE);
    const spent = sum_(open.map(e => e.total));
    return { name: x.name, username: String(x.username || ''), job: jobOf_(x, lm), branch: x.branch, mgr: String(x.mgr || ''),
      hasLogin: !!String(x.username || '').trim(), custody: cust, spent: round_(spent), balance: round_(cust - spent), openCount: open.length };
  });
  exps.sort((a, b) => String(b.invDate).localeCompare(String(a.invDate)) || String(b.id).localeCompare(String(a.id)));
  return { level: lv, employees: list, expenses: exps.slice(0, 3000).map(e => { e.hasImage = !!e.image; delete e.image; return e; }) };
}

// صورة الفاتورة — تُرسل فقط لمن له صلاحية على صاحب المصروف
function expImage_(r) {
  const u = auth_(r);
  const lm = ledgerMap_();
  const e = readTable_(SH_EXP, EXP_K).rows.find(x => String(x.id) === String(r.id));
  if (!e) throw new Error('المصروف غير موجود');
  const ok = sameUser_(e.username, u.username) ||
    teamOf_(u, readTable_(SH_EMP, EMP_K).rows, lm).some(x => sameUser_(x.username, e.username));
  if (!ok) throw new Error('ليس لديك صلاحية عرض هذه الفاتورة');
  const m = String(e.image || '').match(/[-\w]{25,}/);
  if (!m) throw new Error('لا توجد صورة لهذا المصروف');
  const blob = DriveApp.getFileById(m[0]).getBlob();
  return { url: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
}

// الأدمن يحدد الصلاحية ومدير المنطقة لكل موظف
function setAccess_(r) {
  auth_(r, 'emps');
  const t = readTable_(SH_EMP, EMP_K);
  ensureEmpHeader_(t.sh);
  const u = t.rows.find(x => String(x.id).trim() === String(r.id || '').trim());
  if (!u) throw new Error('الموظف غير موجود');
  if (isStaff_(u)) throw new Error('لا يمكن تعديل صلاحية حساب إداري من هنا');
  const col = k => EMP_K.indexOf(k) + 1;
  if (r.role !== undefined) {
    const role = String(r.role || '').trim() || ROLE_EMP;
    if ([ROLE_EMP, ROLE_AREA, ROLE_OPS].indexOf(role) === -1) throw new Error('صلاحية غير معروفة');
    t.sh.getRange(u._row, col('role')).setValue(role);
  }
  if (r.mgr !== undefined) {
    const mgr = String(r.mgr || '').trim();
    if (mgr) {
      const m = t.rows.find(x => String(x.id).trim() === mgr);
      if (!m) throw new Error('مدير المنطقة غير موجود');
      if (String(m.id).trim() === String(u.id).trim()) throw new Error('لا يمكن ربط الموظف بنفسه');
      t.sh.getRange(u._row, col('mgr')).setValue(String(m.name).trim());
    } else t.sh.getRange(u._row, col('mgr')).setValue('');
  }
  return { ok: true };
}

/* ============ حذف مصروف (يُنقل لورقة «المصروفات المحذوفة» ولا يضيع) ============ */
function deleteExpense_(r) {
  const u = auth_(r);
  const isAdmin = can_(u, 'edit');
  const t = readTable_(SH_EXP, EXP_K);
  const row = t.rows.find(x => String(x.id) === String(r.id));
  if (!row) throw new Error('المصروف غير موجود أو تم حذفه من قبل');
  if (!isAdmin && !sameUser_(row.username, u.username)) throw new Error('لا يمكنك حذف مصروف موظف آخر');
  if (row.status === ST_DONE) throw new Error('لا يمكن حذف مصروف مُرحّل لورقة الترحيل');
  if (row.status === ST_APPR) throw new Error('المصروف ضمن الاستعاضة ' + (row.reimbNo || '') + ' — لا يمكن حذفه');
  if (!isAdmin && row.status && row.status !== ST_NEW) throw new Error('لا يمكن حذف مصروف تم اعتماده');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SH_DEL);
  if (!sh) { sh = ss.insertSheet(SH_DEL); sh.setRightToLeft(true); sh.setFrozenRows(1); }
  ensureHeader_(sh, DEL_H.concat(['تاريخ الحذف', 'حذف بواسطة', 'سبب الحذف']));
  sh.appendRow(DEL_K.map(k => row[k]).concat([new Date(), u.name, String(r.reason || '').trim()]));
  t.sh.deleteRow(row._row);
  return { id: row.id };
}

/* ============ ربط المشرف بفروعه (من لوحة الأدمن) ============ */
// يكتب اسم المشرف في عمود «المشرف» بورقة «الفروع» للفروع المختارة ويشيله من الباقي — المشرفين الآخرين في نفس الخلية لا يتأثروا
function setSupBranches_(r) {
  auth_(r, 'br');
  const emp = readTable_(SH_EMP, EMP_K).rows.find(x => String(x.id).trim() === String(r.id || '').trim());
  if (!emp) throw new Error('المشرف غير موجود');
  const keys = [String(emp.id).trim(), String(emp.username || '').trim().toLowerCase(), normName_(emp.name)].filter(Boolean);
  const isMe = t => keys.indexOf(t) !== -1 || keys.indexOf(t.toLowerCase()) !== -1 || keys.indexOf(normName_(t)) !== -1;
  const want = {};
  (r.branches || []).forEach(b => { want[String(b).trim()] = 1; });
  brSheet_();
  const t = readTable_(SH_BR, BR_K);
  const col = BR_K.indexOf('sup') + 1;
  const label = String(emp.name).trim();
  let n = 0;
  t.rows.forEach(x => {
    const name = String(x.name || '').trim();
    if (!name) return;
    const parts = String(x.sup || '').split(/[،,]/).map(v => v.trim()).filter(Boolean);
    const others = parts.filter(v => !isMe(v));
    const next = want[name] ? others.concat([label]) : others;
    if (want[name]) n++;
    if (next.join('، ') !== parts.join('، ')) t.sh.getRange(x._row, col).setValue(next.join('، '));
  });
  return { count: n, branches: assignedBranches_(emp) };
}


/* ============ الإعدادات (ورقة «الإعدادات») ============ */
const SH_CFG = 'الإعدادات';
const CFG_DEF = {
  depts: ['المحاسبة', 'المشتريات', 'الموارد البشرية', 'تقنية المعلومات'],
  cats: {
    'مشرف': ['خامات', 'نظافة', 'صيانة فرع', 'مستلزمات تشغيل', 'نقل', 'أخرى'],
    'سائق': ['بنزين', 'صيانة سيارة', 'غسيل', 'رسوم طرق ومواقف', 'أخرى'],
    'فني': ['قطع غيار', 'أدوات', 'مواد صيانة', 'نقل', 'أخرى'],
    'مدير منطقة': ['ضيافة', 'نقل', 'مستلزمات', 'صيانة فرع', 'أخرى'],
    'مدير عمليات': ['ضيافة', 'نقل', 'مستلزمات', 'أخرى'],
    'موظف إدارة': ['مستلزمات مكتبية', 'ضيافة', 'بريد وشحن', 'نقل', 'أخرى']
  },
  caps: {},
  retUsers: ['khalid'],  // المسموح لهم بتسجيل المرتجع (الأدمن الرئيسي مسموح دايماً)
  readOn: true,
  coa: [],      // شجرة الحسابات المختصرة [[رقم, اسم], ...] — حسابات المصروفات والعهد
  catAcc: {},   // البند ← رقم الحساب
  vAcc: {},     // المورد ← آخر حساب اختاره المحاسب
  regAcc: {},   // المنطقة ← حساب عهدة مصروفات الفروع
  jobsX: [],    // وظائف مضافة من الإعدادات: [{ name, level: emp|area|ops, mgr }]
  brSys: ''     // أسماء الفروع كما في النظام: سطر لكل فرع «اسم البرنامج = اسم النظام»
};
const JOB_LEVELS = ['emp', 'area', 'ops'];
function allJobs_() { return JOBS.concat((cfg_().jobsX || []).map(j => j.name)); }
function jobLevelX_(job) { const j = (cfg_().jobsX || []).find(x => x.name === job); return j ? j.level : ''; }
function cfgSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SH_CFG);
  if (!sh) { sh = ss.insertSheet(SH_CFG); sh.setRightToLeft(true); sh.getRange(1, 1, 1, 2).setValues([['المفتاح', 'القيمة']]).setFontWeight('bold').setBackground('#0B6E4F').setFontColor('#FFFFFF'); sh.setFrozenRows(1); }
  return sh;
}
let CFG_CACHE_ = null;
function cfg_() {
  if (CFG_CACHE_) return JSON.parse(JSON.stringify(CFG_CACHE_));
  const out = JSON.parse(JSON.stringify(CFG_DEF));
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_CFG);
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(v => {
    const k = String(v[0]).trim(); if (!k || !(k in CFG_DEF)) return;
    try { out[k] = JSON.parse(v[1]); } catch (e) { }
  });
  CFG_CACHE_ = out;
  return JSON.parse(JSON.stringify(out));
}
function cfgPut_(key, val) {
  const sh = cfgSheet_();
  const last = sh.getLastRow();
  const keys = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(v => String(v[0]).trim()) : [];
  const i = keys.indexOf(key);
  const json = JSON.stringify(val);
  CFG_CACHE_ = null;
  if (i === -1) sh.appendRow([key, json]); else sh.getRange(i + 2, 2).setValue(json);
}
function cfgSet_(r) {
  auth_(r, 'cfg');
  const k = String(r.key || '');
  let v = r.value;
  if (k === 'readOn') v = !!v;
  else if (k === 'depts') { v = uniq_((v || []).map(x => String(x).trim()).filter(Boolean)); if (!v.length) throw new Error('لازم قسم واحد على الأقل'); }
  else if (k === 'cats') { const o = {}; allJobs_().forEach(j => { o[j] = uniq_(((v || {})[j] || []).map(x => String(x).trim()).filter(Boolean)); }); v = o; }
  else if (k === 'caps') { const o = {}; allJobs_().forEach(j => { const n = num_((v || {})[j]); if (n > 0) o[j] = round_(n); }); v = o; }
  else if (k === 'jobsX') {
    const seen = {};
    v = (v || []).map(j => ({ name: String(j.name || '').replace(/\s+/g, ' ').trim(), level: JOB_LEVELS.indexOf(j.level) !== -1 ? j.level : 'emp', mgr: String(j.mgr || '').trim() }))
      .filter(j => { if (!j.name) return false; if (JOBS.indexOf(j.name) !== -1) throw new Error('الوظيفة «' + j.name + '» موجودة أصلاً'); if (seen[j.name]) return false; seen[j.name] = 1; return true; });
    const keep = v.map(j => j.name);
    const removed = (cfg_().jobsX || []).map(j => j.name).filter(n => keep.indexOf(n) === -1);
    const used = readTable_(SH_EMP, EMP_K).rows.filter(e => removed.indexOf(String(e.jobSet || '').trim()) !== -1);
    if (used.length) throw new Error('الوظيفة «' + String(used[0].jobSet).trim() + '» مستخدمة لـ ' + used.length + ' موظف — غيّر وظيفتهم الأول');
  }
  else if (k === 'retUsers') { v = uniq_((v || []).map(x => String(x).trim().toLowerCase()).filter(Boolean)); }
  else if (k === 'brSys') { v = String(v || '').slice(0, 20000); }
  else if (k === 'coa') { v = (v || []).filter(a => a && String(a[0]).trim()).map(a => [String(a[0]).trim(), String(a[1] || '').trim()]).slice(0, 1500); }
  else if (k === 'catAcc' || k === 'regAcc') { const o = {}; Object.keys(v || {}).forEach(x => { const a = String(v[x] || '').trim(); if (String(x).trim() && a) o[String(x).trim()] = a; }); v = o; }
  else throw new Error('إعداد غير معروف');
  cfgPut_(k, v);
  return { cfg: cfg_() };
}
function deptRename_(r) {
  auth_(r, 'cfg');
  const from = String(r.from || '').trim(), to = String(r.to || '').trim();
  if (!from || !to) throw new Error('اكتب اسم القسم');
  const cfg = cfg_();
  const i = cfg.depts.indexOf(from);
  if (i === -1) throw new Error('القسم غير موجود');
  if (from !== to && cfg.depts.indexOf(to) !== -1) throw new Error('يوجد قسم بنفس الاسم');
  cfg.depts[i] = to;
  cfgPut_('depts', cfg.depts);
  const t = readTable_(SH_EMP, EMP_K);
  let n = 0;
  t.rows.forEach(x => { if (String(x.dept || '').trim() === from) { t.sh.getRange(x._row, EMP_K.indexOf('dept') + 1).setValue(to); n++; } });
  return { cfg: cfg_(), moved: n };
}
function deptDel_(r) {
  auth_(r, 'cfg');
  const name = String(r.name || '').trim();
  const used = readTable_(SH_EMP, EMP_K).rows.filter(x => String(x.dept || '').trim() === name).length;
  if (used) throw new Error('القسم مربوط بـ ' + used + ' موظف — انقلهم لقسم آخر أولاً');
  const cfg = cfg_();
  cfgPut_('depts', cfg.depts.filter(d => d !== name));
  return { cfg: cfg_() };
}
function capOf_(u, cfg, job) {
  const own = num_(u.cap);
  if (own > 0) return own;
  return num_((cfg.caps || {})[job]) || 0;
}

/* ============ بيانات الموظف (الأدمن): الوظيفة، المدير المباشر، القسم، السقف، الإيميل ============ */
function setEmp_(r) {
  auth_(r, 'emps');
  const t = readTable_(SH_EMP, EMP_K);
  ensureEmpHeader_(t.sh);
  const u = t.rows.find(x => String(x.id).trim() === String(r.id || '').trim());
  if (!u) throw new Error('الموظف غير موجود');
  if (isStaff_(u)) throw new Error('لا يمكن تعديل حساب إداري من هنا — من الإعدادات ← المستخدمين الإداريين');
  const col = k => EMP_K.indexOf(k) + 1;
  if (r.job !== undefined) {
    const j = String(r.job || '').trim();
    if (j && allJobs_().indexOf(j) === -1) throw new Error('وظيفة غير معروفة');
    t.sh.getRange(u._row, col('jobSet')).setValue(j);
    // الصلاحية تتبع الوظيفة الآن
    if ([ROLE_OPS, ROLE_AREA].indexOf(String(u.role).trim()) !== -1) t.sh.getRange(u._row, col('role')).setValue(ROLE_EMP);
  }
  if (r.mgr !== undefined) {
    const mgr = String(r.mgr || '').trim();
    if (mgr) {
      const m = t.rows.find(x => String(x.id).trim() === mgr);
      if (!m) throw new Error('المدير غير موجود');
      if (String(m.id).trim() === String(u.id).trim()) throw new Error('لا يمكن ربط الموظف بنفسه');
      if (underMgr_(m, u)) throw new Error('لا يمكن — ' + m.name + ' تابع لهذا الموظف');
      t.sh.getRange(u._row, col('mgr')).setValue(String(m.name).trim());
    } else t.sh.getRange(u._row, col('mgr')).setValue('');
  }
  if (r.dept !== undefined) {
    const d = String(r.dept || '').trim();
    if (d && cfg_().depts.indexOf(d) === -1) throw new Error('القسم غير موجود في الإعدادات');
    t.sh.getRange(u._row, col('dept')).setValue(d);
  }
  if (r.cap !== undefined) {
    const c = r.cap === '' || r.cap === null ? '' : round_(num_(r.cap));
    if (c !== '' && c < 0) throw new Error('السقف غير صحيح');
    t.sh.getRange(u._row, col('cap')).setValue(c === 0 ? '' : c);
  }
  if (r.email !== undefined) t.sh.getRange(u._row, col('email')).setValue(cleanEmail_(r.email));
  return { ok: true };
}
function setMyEmail_(r) {
  const u = auth_(r);
  const t = readTable_(SH_EMP, EMP_K);
  ensureEmpHeader_(t.sh);
  const row = t.rows.find(x => sameUser_(x.username, u.username));
  t.sh.getRange(row._row, EMP_K.indexOf('email') + 1).setValue(cleanEmail_(r.email));
  return { ok: true };
}
function cleanEmail_(v) {
  const e = String(v || '').trim();
  if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('البريد الإلكتروني غير صحيح');
  return e;
}

/* ============ طلبات الاعتماد (تُرفع لمدير العمليات) ============ */
const SH_REQ = 'طلبات الاعتماد';
const REQ_H = ['رقم الطلب', 'التاريخ', 'اسم المستخدم', 'الاسم', 'الوظيفة', 'الموضوع', 'التفاصيل', 'المبلغ', 'المرفق', 'الحالة', 'التوصية', 'تاريخ القرار', 'بواسطة'];
const REQ_K = ['no', 'date', 'username', 'name', 'job', 'subject', 'details', 'amount', 'attach', 'status', 'note', 'decidedAt', 'decidedBy'];
const RQ_WAIT = 'تحت الطلب', RQ_OK = 'معتمد', RQ_NO = 'مرفوض';
function reqSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SH_REQ);
  if (!sh) { sh = ss.insertSheet(SH_REQ); sh.setRightToLeft(true); sh.setFrozenRows(1); }
  ensureHeader_(sh, REQ_H);
  return sh;
}
function reqRows_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_REQ);
  if (!sh) return [];
  return readTable_(SH_REQ, REQ_K).rows.map(x => ({
    no: x.no, date: fmtDateTime_(x.date), username: String(x.username), name: x.name, job: x.job, subject: x.subject,
    details: x.details, amount: num_(x.amount), hasAttach: !!x.attach, status: x.status || RQ_WAIT, note: x.note || '',
    decidedAt: fmtDateTime_(x.decidedAt), decidedBy: x.decidedBy || ''
  }));
}
function opsUsers_() {
  const emps = readTable_(SH_EMP, EMP_K).rows;
  return emps.filter(x => isActive_(x) && String(x.username || '').trim() && levelOf_(x, null, emps) === 'ops');
}
function reqPending_(u) {
  const lv = can_(u, 'req') ? 'admin' : levelOf_(u, null);
  if (lv !== 'ops' && lv !== 'admin') return 0;
  return reqRows_().filter(x => x.status === RQ_WAIT).length;
}
function reqAdd_(r) {
  const u = auth_(r);
  const subject = String(r.subject || '').trim(), details = String(r.details || '').trim();
  if (!subject) throw new Error('اكتب موضوع الطلب');
  if (!details) throw new Error('اكتب تفاصيل الطلب');
  const amount = round_(num_(r.amount));
  const sh = reqSheet_();
  const rows = reqRows_();
  const no = 'REQ-' + ('0000' + (rows.reduce((m, x) => Math.max(m, parseInt(String(x.no).replace(/\D/g, ''), 10) || 0), 0) + 1)).slice(-4);
  const attach = r.image ? saveImage_(r.image, no, u) : '';
  sh.appendRow([no, new Date(), u.username, u.name, jobOf_(u, null), subject, details, amount || '', attach, RQ_WAIT, '', '', '']);
  const ops = opsUsers_();
  let mailed = 0;
  ops.forEach(o => {
    const to = String(o.email || '').trim(); if (!to) return;
    try {
      MailApp.sendEmail({ to: to, subject: 'طلب اعتماد جديد ' + no + ' — ' + subject,
        htmlBody: '<div dir="rtl" style="font-family:Tahoma,Arial">' +
          '<h3 style="color:#0B6E4F">طلب اعتماد جديد ' + no + '</h3>' +
          '<p><b>من:</b> ' + esc_(u.name) + ' (' + esc_(jobOf_(u, null)) + ')</p>' +
          '<p><b>الموضوع:</b> ' + esc_(subject) + '</p><p><b>التفاصيل:</b><br>' + esc_(details).replace(/\n/g, '<br>') + '</p>' +
          (amount ? '<p><b>المبلغ:</b> ' + amount.toFixed(2) + ' ر.س</p>' : '') +
          '<p><a href="' + APP_URL + '">افتح البرنامج للاعتماد أو الرفض</a></p></div>' });
      mailed++;
    } catch (e) { }
  });
  return { no: no, mailed: mailed, ops: ops.map(o => ({ name: o.name, phone: String(o.phone || '').replace(/^'/, '') })) };
}
function reqList_(r) {
  const u = auth_(r);
  const lv = can_(u, 'req') ? 'admin' : levelOf_(u, null);
  const all = reqRows_().reverse();
  const mine = all.filter(x => sameUser_(x.username, u.username));
  return { canDecide: lv === 'ops', seeAll: lv === 'ops' || lv === 'admin', mine: mine, all: (lv === 'ops' || lv === 'admin') ? all : [] };
}
function reqDecide_(r) {
  const u = auth_(r);
  if (levelOf_(u, null) !== 'ops') throw new Error('الاعتماد لمدير العمليات فقط');
  const ok = r.decision === 'ok';
  const t = readTable_(SH_REQ, REQ_K);
  const row = t.rows.find(x => String(x.no) === String(r.no));
  if (!row) throw new Error('الطلب غير موجود');
  if ((row.status || RQ_WAIT) !== RQ_WAIT) throw new Error('تم اتخاذ قرار في هذا الطلب من قبل');
  const note = String(r.note || '').trim();
  if (!ok && !note) throw new Error('اكتب سبب الرفض في خانة التوصية');
  const col = k => REQ_K.indexOf(k) + 1;
  t.sh.getRange(row._row, col('status')).setValue(ok ? RQ_OK : RQ_NO);
  t.sh.getRange(row._row, col('note')).setValue(note);
  t.sh.getRange(row._row, col('decidedAt')).setValue(new Date());
  t.sh.getRange(row._row, col('decidedBy')).setValue(u.name);
  const emp = readTable_(SH_EMP, EMP_K).rows.find(x => sameUser_(x.username, row.username)) || {};
  let mailed = 0;
  if (String(emp.email || '').trim()) {
    try {
      MailApp.sendEmail({ to: String(emp.email).trim(), subject: 'طلبك ' + row.no + ' — ' + (ok ? RQ_OK : RQ_NO),
        htmlBody: '<div dir="rtl" style="font-family:Tahoma,Arial"><h3 style="color:' + (ok ? '#0B6E4F' : '#B42318') + '">طلبك ' + row.no + ' ' + (ok ? 'تم اعتماده' : 'تم رفضه') + '</h3>' +
          '<p><b>الموضوع:</b> ' + esc_(row.subject) + '</p>' + (note ? '<p><b>توصية مدير العمليات:</b><br>' + esc_(note).replace(/\n/g, '<br>') + '</p>' : '') +
          '<p><a href="' + APP_URL + '">افتح البرنامج</a></p></div>' });
      mailed = 1;
    } catch (e) { }
  }
  return { no: row.no, status: ok ? RQ_OK : RQ_NO, mailed: mailed, emp: { name: emp.name || row.name, phone: String(emp.phone || '').replace(/^'/, '') } };
}
function reqAttach_(r) {
  const u = auth_(r);
  const row = readTable_(SH_REQ, REQ_K).rows.find(x => String(x.no) === String(r.no));
  if (!row) throw new Error('الطلب غير موجود');
  const lv = can_(u, 'req') ? 'admin' : levelOf_(u, null);
  if (!sameUser_(row.username, u.username) && lv !== 'ops' && lv !== 'admin') throw new Error('ليس لديك صلاحية');
  const m = String(row.attach || '').match(/[-\w]{25,}/);
  if (!m) throw new Error('لا يوجد مرفق');
  const blob = DriveApp.getFileById(m[0]).getBlob();
  return { url: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
}
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
const APP_URL = 'https://khedr2828-gif.github.io/ohda/';

// شغّلها مرة واحدة من المحرر للموافقة على إرسال الإيميلات
function authorizeMail() { Logger.log('الإيميلات المتاحة اليوم: ' + MailApp.getRemainingDailyQuota()); }

function topAttach_(r) {
  const u = auth_(r);
  const row = topRows_().find(x => String(x.no) === String(r.no));
  if (!row) throw new Error('الطلب غير موجود');
  if (!can_(u, 'req') && !sameUser_(row.username, u.username)) throw new Error('ليس لديك صلاحية');
  const m = String(row.attach || '').match(/[-\w]{25,}/);
  if (!m) throw new Error('لا يوجد مرفق');
  const blob = DriveApp.getFileById(m[0]).getBlob();
  return { url: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
}
