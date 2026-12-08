// ===== قراءة الفواتير (Gemini) — مفتاح من Script Properties + قراءة أسرع =====
// طريقة التركيب في محرر Apps Script (Code.gs):
//   1) Project Settings (⚙️) ← Script Properties ← Add script property:
//        Property: GEMINI_KEY      Value: مفتاح Gemini (الجديد بعد إلغاء القديم)  ← Save
//   2) في Code.gs امسح:
//        - سطر  const GEMINI_KEY = '...';   (والتعليقين اللي فوقه)
//        - سطر  const GEMINI_MODELS = [...];  (أو الأسطر بتاعته)
//        - الدوال: geminiJson_ و readBranch_ و readInvoice_ و authorizeGemini
//   3) الصق محتوى هذا الملف في آخر Code.gs واحفظ.
//   4) شغّل authorizeGemini من القائمة مرة واحدة: لازم يطبع 200 في السجل (Execution log).
//   5) Deploy → Manage deployments → Edit (✏️) → Version: New version → Deploy.
//
// المفتاح مش مكتوب في الكود خالص — بيتقري من Script Properties، فالكود ده آمن في المستودع العام.
//
// إيه اللي اتغيّر عشان السرعة:
//   - إيقاف/تقليل "التفكير" (thinking) في موديلات Gemini — هو أكبر سبب للبطء في الموديلات الحديثة.
//   - responseSchema: الموديل بيرجّع JSON بالشكل المطلوب بالظبط، فمفيش ردود طويلة ولا أخطاء JSON تستدعي إعادة.
//   - تقرير مصروفات الفرع: مبقاش يطلب كل سطور الجدول (التطبيق ما بيستخدمهاش) — بس الفرع والتواريخ والإجمالي.
//   - الأصناف في الفاتورة: أول 6 بس (التطبيق بيستخدم أول 4 للاقتراحات).
//   - لو الموديل الأساسي فشل: باقي الموديلات بتتجرب مع بعض في نفس اللحظة (fetchAll) بدل واحد ورا التاني،
//     وانتظار أقل بين المحاولات.
//   - المفتاح بيتبعت في الهيدر بدل الرابط.
// شكل الرد للتطبيق (index.html) زي ما هو بالظبط — مفيش تعديل مطلوب في الواجهة.

// لو الخاصية مش موجودة: القراءة التلقائية تتقفل والفاتورة تُرفق كصورة بس (زي ما كان لما المفتاح فاضي)
const GEMINI_KEY = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY') || '';
// ترتيب الموديلات: flash-lite الأول (مجاني وأسرع)، flash-latest احتياطي (بيرجّع 429 لما حصته المجانية تخلص).
// gemini-2.5-flash و gemini-2.0-flash اتشالوا (بيرجّعوا 404 — جوجل قفلتهم).
// تقدر تغيّر القايمة من غير كود: Script Property باسم GEMINI_MODELS، الأسماء مفصولة بفاصلة.
const GEMINI_MODELS = (PropertiesService.getScriptProperties().getProperty('GEMINI_MODELS') || 'gemini-flash-lite-latest,gemini-flash-latest')
  .split(',').map(x => x.trim()).filter(Boolean);

// إعدادات التفكير حسب نوع الموديل: 2.5 ← thinkingBudget = 0 (إيقاف)، 2.0 ← لا شيء، 3 وما بعده والأسماء latest ← thinkingLevel = low
function thinkingFor_(model) {
  if (/gemini-2\.5/.test(model)) return { thinkingBudget: 0 };
  if (/gemini-2\.0|gemini-1\./.test(model)) return null;
  return { thinkingLevel: 'low' };
}

function geminiReq_(model, m, prompt, schema, plain) {
  const gen = { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 4096 };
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
  return JSON.parse(clean);
}

function geminiJson_(m, prompt, schema) {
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
  for (let round = 0; round < 3; round++) {
    if (round) Utilities.sleep(1000 * round);
    const alive = GEMINI_MODELS.filter(md => !dead[md]);
    if (!alive.length) break;
    // الموديل الأساسي لوحده الأول (أرخص في الحصة)
    const first = alive[0], wasPlain = !!plain[first];
    let out = tryModels([first]);
    // لو رفض إعدادات التفكير/الـ schema (400) نعيد عليه هو بس من غيرها
    if (!out && !wasPlain && plain[first] && !dead[first]) out = tryModels([first]);
    if (out) return out;
    // ولو فشل: باقي الموديلات كلها مع بعض في نفس اللحظة
    const rest = GEMINI_MODELS.filter(md => md !== first && !dead[md]);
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

function readInvoice_(r) {
  auth_(r);
  if (!GEMINI_KEY || cfg_().readOn === false) return { enabled: false };
  const m = String(r.image || '').match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!m) throw new Error('لا توجد صورة');
  if (r.kind === 'br') return readBranch_(m);
  const schema = { type: 'OBJECT', properties: {
    date: STR_, invoice_no: STR_, vendor: STR_, vat_number: STR_, net: NUM_, vat: NUM_, total: NUM_,
    items: { type: 'ARRAY', nullable: true, items: { type: 'OBJECT', properties: { name: STR_, qty: NUM_, amount: NUM_ } } }
  } };
  const prompt = 'هذه صورة فاتورة مشتريات سعودية، قد تكون مطبوعة أو مكتوبة بخط اليد، بالعربية أو الإنجليزية. ' +
    'استخرج البيانات وأرجع JSON فقط بهذا الشكل: ' +
    '{"date":"YYYY-MM-DD","invoice_no":"","vendor":"","vat_number":"","net":0,"vat":0,"total":0,"items":[{"name":"","qty":0,"amount":0}]}. ' +
    'القواعد: حوّل الأرقام العربية الهندية إلى أرقام إنجليزية. vat_number أرقام فقط. net = المبلغ قبل الضريبة، vat = قيمة الضريبة، total = الإجمالي بعد الضريبة. ' +
    'إذا لم تُذكر الضريبة في الفاتورة اجعل vat = 0 و net = total. لا تخمّن: أي قيمة غير موجودة أو غير مقروءة اجعلها null. ' +
    'items: أول 6 أصناف فقط، بأسمائها كما هي في الفاتورة باختصار.';
  const d = geminiJson_(m, prompt, schema);
  const ar = v => String(v).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c));
  const n = v => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : round_(Number(v));
  const out = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : '',
    invNo: d.invoice_no ? ar(d.invoice_no).trim() : '',
    vendor: d.vendor ? String(d.vendor).trim() : '',
    vat: d.vat_number ? ar(d.vat_number).replace(/\D/g, '') : '',
    net: n(d.net), tax: n(d.vat), total: n(d.total),
    items: (d.items || []).filter(x => x && x.name).slice(0, 6).map(x => ({ name: String(x.name).trim(), qty: n(x.qty), amount: n(x.amount) }))
  };
  if (out.net === null && out.total !== null) out.net = round_(out.total - (out.tax || 0));
  if (out.tax === null && out.total !== null && out.net !== null) out.tax = round_(out.total - out.net);
  return { enabled: true, data: out };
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
