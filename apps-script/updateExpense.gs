// ===== الخطوة 2: تصليح تعديل المصروف (الضريبة والرقم الضريبي ما كانوش بيتصفّروا) =====
// المشكلة في النسخة القديمة:
//   ['invDate','vendor','vat','net','tax','total','desc','branch'].forEach(k => { row[k] = e[k] || row[k]; });
//   «||» بيعتبر الصفر والنص الفاضي "مفيش قيمة"، فلو اتعدّلت الضريبة لـ 0 (أو المصروف اتحوّل لمصروفات فرع)
//   كانت الضريبة القديمة تفضل في الشيت، والإجمالي يتحدّث ← صافي + ضريبة ≠ الإجمالي (ويدخل غلط في ملف القيد).
//   ونفس الكلام لو الرقم الضريبي اتمسح.
//
// طريقة التركيب في محرر Apps Script (Code.gs):
//   1) امسح الدالة القديمة updateExpense_ كلها (من «function updateExpense_(r) {» لحد القوس اللي بيقفلها).
//   2) الصق مكانها الدالتين اللي تحت (updateExpense_ و checkExpenseTotals) واحفظ.
//   3) اختار checkExpenseTotals واضغط Run: بتطبع في السجل المصروفات اللي اتسجلت غلط قبل التصليح (قراءة بس — ما بتعدّلش حاجة).
//   4) Deploy → Manage deployments → ✏️ → Version: New version → Deploy.

function updateExpense_(r) {
  const u = auth_(r);
  const t = readTable_(SH_EXP, EXP_K);
  const row = t.rows.find(x => x.id === r.id);
  if (!row) throw new Error('المصروف غير موجود');
  const isAdmin = can_(u, 'edit');
  if (!isAdmin && !sameUser_(row.username, u.username)) throw new Error('لا يمكنك تعديل مصروف موظف آخر');
  if (!isAdmin && row.status !== ST_NEW && row.status) throw new Error('لا يمكن تعديل مصروف تم اعتماده');
  if (row.status === ST_DONE) throw new Error('لا يمكن تعديل مصروف مسجل في الدفتر');
  const e = validate_(r.expense || {});
  checkDuplicate_(t.rows, e, row.id, row.username);
  if (e.kind === 'مصروفات فرع' && !r.image && !row.image) throw new Error('مصروفات الفرع لازم يكون معاها مرفق (صورة الكشف أو الإيصالات)');
  // validate_ بيضمن إن التاريخ والمورد والبيان موجودين والإجمالي أكبر من صفر — فنكتب القيم الجديدة زي ما هي،
  // حتى لو الضريبة 0 أو الرقم الضريبي فاضي. الفرع بس يفضل القديم لو اتساب فاضي (زي تسجيل المصروف).
  ['invDate', 'vendor', 'vat', 'net', 'tax', 'total', 'desc'].forEach(k => { row[k] = e[k]; });
  row.branch = e.branch || row.branch;
  row.invNo = e.invNo; row.kind = e.kind; row.upTo = e.upTo; row.fromDate = e.fromDate; row.cat = e.cat;
  ensureExpHeader_(t.sh);
  row.updatedAt = new Date();
  if (r.image) row.image = saveImage_(r.image, row.id + '-تعديل');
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
