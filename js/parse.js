// فهم جملة زي "صرفت 50 جنيه بنزين من الكاش" وتحويلها لعملية
// كل حاجة بتحصل على الجهاز، من غير نت ومن غير أي خدمة بره.

// ---------- تنضيف النص العربي ----------
const AR_DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };

export function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[٠-٩۰-۹]/g, (d) => AR_DIGITS[d])
    .replace(/[ً-ْٰـ]/g, '') // تشكيل وتطويل
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/٫/g, '.')
    .replace(/[،,؛;:!?؟"'()\[\]{}«»\-–—_/\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const stripAl = (w) => (w.length > 4 && w.startsWith('ال') ? w.slice(2) : w);
// "للبنك" ← "البنك" و"بالكاش" ← "الكاش": بيشيل حروف الجر اللازقة في الكلمة
function core(w) {
  if (w.startsWith('لل') && w.length > 4) return 'ال' + w.slice(2);
  if (/^[وبفك]ال/.test(w) && w.length > 5) return w.slice(1);
  return w;
}
const attachedTo = (w) => w.length > 4 && w.startsWith('ل') && !w.startsWith('ال');

// ---------- الأرقام بالحروف (مصري + فصحى) ----------
const UNITS = {
  واحد: 1, واحده: 1, اتنين: 2, اثنين: 2, اثنان: 2, تلاته: 3, ثلاثه: 3, تلات: 3, ثلاث: 3, تلت: 3,
  اربعه: 4, اربع: 4, خمسه: 5, خمس: 5, سته: 6, ست: 6, سبعه: 7, سبع: 7, تمنيه: 8, تمانيه: 8, ثمانيه: 8, تمن: 8, تمان: 8, ثمان: 8,
  تسعه: 9, تسع: 9, عشره: 10, عشر: 10,
  حداشر: 11, احداشر: 11, اتناشر: 12, اطناشر: 12, تلتاشر: 13, تلاتاشر: 13, اربعتاشر: 14, اربعطاشر: 14, خمستاشر: 15, خمسطاشر: 15,
  ستاشر: 16, سطاشر: 16, سبعتاشر: 17, سبعطاشر: 17, تمنتاشر: 18, تمنطاشر: 18, تسعتاشر: 19, تسعطاشر: 19,
  عشرين: 20, عشرون: 20, تلاتين: 30, ثلاثين: 30, اربعين: 40, خمسين: 50, ستين: 60, سبعين: 70, تمانين: 80, ثمانين: 80, تسعين: 90,
  ميه: 100, مائه: 100, مايه: 100, مئه: 100, ميت: 100, ميتين: 200, مئتين: 200, مايتين: 200, متين: 200,
  تلتميه: 300, تلاتميه: 300, ثلاثمائه: 300, ثلثمائه: 300, ربعميه: 400, اربعميه: 400, اربعمائه: 400, خمسميه: 500, خمسمائه: 500,
  ستميه: 600, ستمائه: 600, سبعميه: 700, سبعمائه: 700, تمنميه: 800, تمانميه: 800, ثمانمائه: 800, تسعميه: 900, تسعمائه: 900,
};
const THOUSAND = new Set(['الف', 'الاف', 'تلاف', 'الفات', 'ك']);
const TWO_THOUSAND = new Set(['الفين', 'الفان']);
const FRACTIONS = { نص: 0.5, نصف: 0.5, ربع: 0.25, الا: null };

// بيرجع قيمة الكلمة لو هي رقم، مع شيل "و" أو "ب" من أولها
function numWord(w) {
  if (UNITS[w] != null || THOUSAND.has(w) || TWO_THOUSAND.has(w)) return w;
  for (const p of ['و', 'ب', 'بال']) {
    if (w.startsWith(p)) {
      const r = w.slice(p.length);
      if (UNITS[r] != null || THOUSAND.has(r) || TWO_THOUSAND.has(r)) return r;
    }
  }
  return null;
}
const isDigits = (w) => /^[وب]?\d+(\.\d+)?$/.test(w);
const digitVal = (w) => Number(w.replace(/^[وب]/, ''));

// بيدوّر على أول مبلغ في الكلام ويرجع قيمته ومكان الكلمات اللي اتاخدت
function findAmount(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    if (!isDigits(w) && !numWord(w)) continue;
    let total = 0, current = 0, lastScale = 1, j = i;
    for (; j < tokens.length; j++) {
      const tk = tokens[j];
      if (tk === 'و') continue;
      if (isDigits(tk)) {
        if (j > i && (current || total)) break; // رقمين ورا بعض = مبلغين، ناخد الأول
        current += digitVal(tk); lastScale = 1;
        continue;
      }
      const nw = numWord(tk);
      if (nw) {
        if (TWO_THOUSAND.has(nw)) { total += 2000; current = 0; lastScale = 1000; }
        else if (THOUSAND.has(nw)) { total += (current || 1) * 1000; current = 0; lastScale = 1000; }
        else if (UNITS[nw] === 100 && current > 0 && current < 10) { current *= 100; lastScale = 100; } // "تلات مية"
        else { const v = UNITS[nw]; current += v; lastScale = v >= 100 ? 100 : 1; }
        continue;
      }
      const fr = tk.replace(/^و/, '');
      if ((FRACTIONS[fr] != null) && (current || total)) {
        // "ألف ونص" = 1500، "مية ونص" = 150، "عشرة ونص" = 10.5
        const add = FRACTIONS[fr] * lastScale;
        current += add;
        j++;
      }
      break;
    }
    // آخر "و" لو مالهاش رقم بعدها ما نشيلهاش
    let end = j;
    while (end > i && tokens[end - 1] === 'و') end--;
    const amount = Math.round((total + current) * 100) / 100;
    if (amount > 0) return { amount, from: i, to: end };
  }
  return null;
}

// ---------- كلمات بتحدد النوع والمحفظة ----------
const INCOME_WORDS = ['قبضت', 'استلمت', 'جالي', 'جاتلي', 'جالى', 'وصلني', 'وصلتني', 'دخلي', 'ايراد', 'دخل', 'اخدت', 'خدت', 'حصلت', 'كسبت', 'رجعلي', 'رجعولي'];
const EXPENSE_WORDS = ['صرفت', 'دفعت', 'اشتريت', 'جبت', 'مصروف', 'دافع', 'سددت', 'شريت', 'ادفع', 'صرف'];
const TRANSFER_WORDS = ['حولت', 'تحويل', 'حول', 'نقلت', 'سحبت', 'ايداع', 'اودعت'];
const CUSTODY_WORDS = ['عهده', 'العهده', 'شركه', 'الشركه', 'الشغل', 'شغل'];
const PERSONAL_WORDS = ['شخصي', 'الشخصي', 'بتاعي', 'فلوسي'];
const YESTERDAY = ['امبارح', 'امس', 'مبارح'];
const FILLER = new Set(['من', 'في', 'على', 'علي', 'الى', 'الي', 'ل', 'لل', 'ب', 'و', 'عشان', 'علشان', 'بتاع', 'بتاعه', 'جنيه', 'جنيهات', 'ج', 'جم', 'ج.م', 'egp', 'le', 'النهارده', 'انهارده', 'دلوقتي', 'سجل', 'سجلي', 'حطيت', 'حط', 'ضيف', 'اضف', 'يا', 'حساباتي', 'فلوس', 'مبلغ', 'بمبلغ', 'حساب', 'الحساب']);
const ACCOUNT_STOP = new Set(['جنيه', 'جنيهات', 'ج', 'دولار', 'usd', 'egp']);
const CAT_STOP = new Set(['مصروفات', 'مصروف', 'ايرادات', 'ايراد', 'دخل', 'اخري', 'اخر', 'تكلفه', 'و', 'من', 'المالك', 'عام', 'عموميه']);

// كلمات شائعة بتودّي لبنود معينة (بالاسم الإنجليزي للبنود الافتراضية)
const SYNONYMS = {
  'Eating out': ['غدا', 'غداء', 'عشا', 'عشاء', 'فطار', 'سندوتشات', 'مطعم', 'كافيه', 'قهوه', 'بيتزا', 'كشري', 'فول'],
  Delivery: ['طلبات', 'دليفري', 'ديليفري'],
  Groceries: ['سوبرماركت', 'بقاله', 'بقالة', 'كارفور', 'هايبر'],
  Fuel: ['بنزين', 'بانزين', 'سولار', 'تفويل'],
  'Uber/Taxi': ['اوبر', 'تاكسي', 'كريم', 'ديدي', 'اندرايفر'],
  'Public transport': ['مترو', 'ميكروباص', 'اتوبيس', 'مواصلات'],
  'Mobile credit': ['رصيد', 'باقه', 'كارت شحن', 'شحن موبايل'],
  Medicine: ['دوا', 'دواء', 'صيدليه', 'علاج'],
  Doctor: ['دكتور', 'كشف', 'عياده'],
  Electricity: ['كهربا', 'الكهربا'],
  Donation: ['تبرع', 'تبرعت', 'صدقه', 'زكاه'],
  Advances: ['سلف', 'سلفه', 'سلفت', 'سلفني'],
  'Road expenses': ['طريق', 'كارته', 'بوابه', 'بوابات'],
  'Cleaning supplies': ['منظفات', 'كلور', 'صابون', 'ديتول', 'مسحوق'],
  Clothes: ['لبس', 'هدوم', 'قميص', 'بنطلون', 'جزمه'],
  Salary: ['مرتب', 'المرتب', 'راتب'],
  'Daily revenue': ['ايراد اليوم', 'يوميه', 'ايراد يومي'],
};

// ---------- مطابقة الأسماء ----------
function nameTokens(name, stop) {
  return normalize(name).split(' ').map(stripAl).filter((w) => w.length >= 2 && !stop.has(w));
}

// درجة تطابق اسم مع كلام المستخدم، وبيرجع مكان الكلمات اللي اتطابقت
function scoreName(name, tokens, used, stop) {
  const nt = nameTokens(name, stop);
  if (!nt.length) return { score: 0, hits: [] };
  let score = 0; const hits = [];
  for (const n of nt) {
    // لو الكلمة متكررة، ناخد الأقرب لباقي كلمات الاسم ("من الكاش لفودافون كاش")
    let pick = null;
    for (let i = 0; i < tokens.length; i++) {
      if (used.has(i) || hits.includes(i)) continue;
      // "لفودافون" = "ل" + "فودافون"
      const forms = [stripAl(core(tokens[i]))];
      if (tokens[i].startsWith('ل') && !tokens[i].startsWith('لل') && tokens[i].length >= 5) forms.push(stripAl(tokens[i].slice(1)));
      let got = 0;
      for (const w of forms) {
        if (w === n) { got = n.length * 2; break; }
        if (n.length >= 4 && w.length >= 4 && (n.startsWith(w) || w.startsWith(n))) got = Math.max(got, Math.min(n.length, w.length));
      }
      if (!got) continue;
      const prev = hits[hits.length - 1];
      const dist = hits.length ? (i > prev ? i - prev : prev - i + 0.5) : 0; // اللي بعدها أولى من اللي قبلها
      if (!pick || got > pick.got || (got === pick.got && dist < pick.dist)) pick = { i, got, dist };
    }
    if (pick) { score += pick.got; hits.push(pick.i); }
  }
  // كل كلمات الاسم موجودة = تطابق كامل، ليه أولوية
  if (hits.length === nt.length) score += 5 * nt.length;
  return { score, hits };
}

function bestMatch(items, nameOf, tokens, used, stop) {
  let best = null;
  for (const it of items) {
    let top = { score: 0, hits: [] };
    for (const name of nameOf(it)) {
      const r = scoreName(name, tokens, used, stop);
      if (r.score > top.score) top = r;
    }
    if (top.score > 0 && (!best || top.score + (it.bonus || 0) > best.score)) best = { item: it, score: top.score + (it.bonus || 0), hits: top.hits };
  }
  return best;
}

// ---------- الدالة الأساسية ----------
// بترجع: { type, amount, walletId, categoryId, accountId, toAccountId, note, yesterday }
// أي حاجة ما اتفهمتش بترجع null، والشيت بيسيب قيمتها الافتراضية.
// options: lastWalletId، و walletId/kind/catIds لو عايزين ندوّر في بنود معينة بس (لما المساعد يسأل "على أنهي بند؟")
export function parseEntry(text, ix, { lastWalletId = null, walletId = null, kind = null, catIds = null } = {}) {
  const original = String(text || '').trim();
  const norm = normalize(original);
  const tokens = norm.split(' ').filter(Boolean);
  const origTokens = original.replace(/[،,؛;:!?؟"'()\[\]{}«»\-–—_/\\|]+/g, ' ').split(/\s+/).filter(Boolean);
  const sameShape = origTokens.length === tokens.length;
  const used = new Set();
  const out = { walletExplicit: false, walletAmbiguous: false, type: null, amount: null, walletId: null, categoryId: null, accountId: null, toAccountId: null, note: '', yesterday: false };

  const markWord = (list) => { let hit = false; tokens.forEach((w, i) => { if (list.includes(w)) { used.add(i); hit = true; } }); return hit; };

  // المبلغ
  const amt = findAmount(tokens);
  if (amt) { out.amount = amt.amount; for (let i = amt.from; i < amt.to; i++) used.add(i); }

  // التاريخ
  if (markWord(YESTERDAY)) out.yesterday = true;

  // النوع من الأفعال
  if (markWord(TRANSFER_WORDS)) out.type = 'transfer';
  else if (markWord(INCOME_WORDS)) out.type = 'income';
  else if (markWord(EXPENSE_WORDS)) out.type = 'expense';

  // المحفظة
  const wallets = ix.wallets.filter((w) => !w.archived);
  const custody = wallets.filter((w) => w.type === 'custody');
  const personal = wallets.find((w) => w.type === 'personal');
  // اسم عهدة معينة (لو فيه أكتر من عهدة)
  const namedCustody = custody.length ? bestMatch(custody, (w) => [w.name], tokens, used, new Set(['عهده', 'شركه'])) : null;
  if (namedCustody && namedCustody.score >= 8) { out.walletId = namedCustody.item.id; namedCustody.hits.forEach((i) => used.add(i)); markWord(CUSTODY_WORDS); }
  else if (markWord(CUSTODY_WORDS) && custody.length) out.walletId = (custody.find((w) => w.id === lastWalletId) || custody[0]).id;
  else if (markWord(PERSONAL_WORDS) && personal) out.walletId = personal.id;
  out.walletExplicit = !!out.walletId;
  if (walletId) out.walletId = walletId;
  if (kind) out.type = kind;

  // الحسابات
  const accounts = ix.accounts.filter((a) => !a.archived);
  const accNames = (a) => [a.name, a.nameEn].filter(Boolean);
  const matchAccount = () => {
    const m = bestMatch(accounts, accNames, tokens, used, ACCOUNT_STOP);
    if (m) m.hits.forEach((i) => used.add(i));
    return m;
  };
  const a1 = matchAccount();
  const a2 = a1 ? matchAccount() : null;
  if (out.type === 'transfer' || (a1 && a2)) {
    if (a1 && a2) {
      // الحساب اللي قبله "ل" أو "على" أو "الى" هو اللي بيستقبل
      const first = Math.min(...a1.hits), second = Math.min(...a2.hits);
      const [x, y] = first < second ? [a1, a2] : [a2, a1];
      const toWords = ['ل', 'لل', 'الى', 'الي', 'على', 'علي', 'في'];
      const isTo = (m) => { const i = Math.min(...m.hits); return toWords.includes(tokens[i - 1]) || attachedTo(tokens[i]); };
      if (isTo(x) && !isTo(y)) { out.accountId = y.item.id; out.toAccountId = x.item.id; }
      else { out.accountId = x.item.id; out.toAccountId = y.item.id; }
      out.type = 'transfer';
    } else if (a1) {
      const i = Math.min(...a1.hits);
      if (['ل', 'لل', 'الى', 'الي', 'على', 'علي'].includes(tokens[i - 1]) || attachedTo(tokens[i])) out.toAccountId = a1.item.id;
      else out.accountId = a1.item.id;
    }
  } else if (a1) out.accountId = a1.item.id;

  // البند
  if (out.type !== 'transfer') {
    const kinds = out.type ? [out.type] : ['expense', 'income'];
    const cats = ix.categories.filter((c) => !c.archived && kinds.includes(c.kind) && !String(c.system || '').startsWith('adjust')
      && (!out.walletId || c.walletId === out.walletId) && (!catIds || catIds.includes(c.id)));
    const prefWallet = out.walletId || lastWalletId || personal?.id;
    const scored = cats.map((c) => ({ ...c, bonus: (c.walletId === prefWallet ? 1 : 0) + (c.kind === 'expense' ? 0.5 : 0) + (c.parentId ? 0.25 : 0) }));
    const names = (c) => {
      const list = [c.nameAr, c.nameEn].filter(Boolean);
      if (c.nameEn && SYNONYMS[c.nameEn]) list.push(...SYNONYMS[c.nameEn]);
      return list;
    };
    const m = bestMatch(scored, names, tokens, used, CAT_STOP);
    if (m) {
      out.categoryId = m.item.id;
      m.hits.forEach((i) => used.add(i));
      // باقي كلمات نفس البند (مثلاً "مصروفات طريق ... كارتة") ما تروحش للوصف
      for (const name of names(m.item)) scoreName(name, tokens, used, CAT_STOP).hits.forEach((i) => used.add(i));
      // نفس البند موجود في محفظة تانية وانت ما قلتش شخصي ولا عهدة؟ المساعد يسألك
      if (!out.walletId) {
        const same = (c) => c.id !== m.item.id && c.kind === m.item.kind && !c.archived && (c.nameAr === m.item.nameAr || (c.nameEn && c.nameEn === m.item.nameEn));
        out.walletAmbiguous = ix.categories.some((c) => same(c) && c.walletId !== m.item.walletId && wallets.some((w) => w.id === c.walletId));
        out.walletId = m.item.walletId;
      }
      if (!out.type) out.type = m.item.kind;
    }
  }

  if (!out.type) out.type = 'expense';

  // الباقي يبقى وصف
  const rest = [];
  tokens.forEach((w, i) => {
    if (used.has(i) || FILLER.has(w) || CAT_STOP.has(w)) return;
    rest.push(sameShape ? origTokens[i] : w);
  });
  out.note = rest.join(' ');
  return out;
}

// للمساعد: "ايوه احفظ" / "لا"
const YES = ['ايوه', 'ايوا', 'اه', 'ايه', 'تمام', 'احفظ', 'حفظ', 'ماشي', 'اوكي', 'اوك', 'نعم', 'صح', 'سجل', 'سجلها', 'خلاص', 'yes', 'ok', 'okay', 'save'];
const NO = ['لا', 'لأ', 'لاء', 'مش', 'غلط', 'الغي', 'الغاء', 'استني', 'no', 'cancel'];
export function yesNo(text) {
  const tk = normalize(text).split(' ');
  if (tk.some((w) => NO.map(normalize).includes(w))) return false;
  if (tk.some((w) => YES.map(normalize).includes(w))) return true;
  return null;
}
