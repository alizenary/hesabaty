// شيت تسجيل/تعديل عملية: مصروف، دخل، أو تحويل بين حسابات
import { save, softDelete } from './db.js';
import { parseEntry, yesNo } from './parse.js';
import { getIndex, changed } from './store.js';
import { categoryUsage, catPath } from './calc.js';
import { catIcon } from './icons.js';
import { openSheet, confirmBox, toast, icon } from './ui.js';
import { t, esc, toMinor, fromMinor, toLocalInput, catName, accName, walletName, state } from './util.js';

const LAST_KEY = 'hesabaty.last';
const readLast = () => { try { return JSON.parse(localStorage.getItem(LAST_KEY)) || {}; } catch { return {}; } };
const writeLast = (v) => { try { localStorage.setItem(LAST_KEY, JSON.stringify({ ...readLast(), ...v })); } catch { /* تجاهل */ } };

export async function openTxForm({ tx = null, preset = {} } = {}) {
  const ix = await getIndex();
  const last = readLast();
  const activeWallets = ix.wallets.filter((w) => !w.archived);
  const activeAccounts = ix.accounts.filter((a) => !a.archived);

  const s = tx
    ? { ...tx, amountText: String(fromMinor(tx.amount)), toAmountText: tx.toAmount != null ? String(fromMinor(tx.toAmount)) : '', dateText: toLocalInput(tx.date) }
    : {
        type: preset.type || 'expense',
        walletId: preset.walletId || (activeWallets.find((w) => w.id === last.walletId) || activeWallets[0])?.id,
        categoryId: preset.categoryId || null,
        accountId: (activeAccounts.find((a) => a.id === last.accountId) || activeAccounts[0])?.id,
        toAccountId: null,
        amountText: '', toAmountText: '', note: '', place: '',
        dateText: toLocalInput(new Date().toISOString()),
      };
  const editing = !!tx?.id;
  const initialDateText = s.dateText;
  // سلسلة البنود المختارة من الرئيسي للفرعي
  let chain = [];
  const usage = categoryUsage(ix);
  const resetChain = () => { chain = s.categoryId ? catPath(ix, s.categoryId).map((c) => c.id) : []; };

  resetChain();
  openSheet((el, close) => {
    el.innerHTML = `
      ${editing ? '' : `<div class="quick">
        <input id="quick" enterkeyhint="done" autocomplete="off" placeholder="${t('quickPh')}" aria-label="${t('quickPh')}">
        <button class="quick-mic" id="mic" type="button" aria-label="${t('voice')}">${icon('mic')}</button>
      </div><div class="asst" id="asst" hidden></div>`}
      <div class="seg" role="tablist">
        ${['expense', 'income', 'transfer'].map((ty) => `<button class="seg-btn ${s.type === ty ? 'on ' + ty : ''}" data-type="${ty}">${t(ty)}</button>`).join('')}
      </div>
      <div class="amount-box">
        <input id="amt" class="amount-input" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(s.amountText)}" aria-label="${t('amount')}">
        <span class="amount-cur" id="amtCur"></span>
      </div>
      <div id="dyn"></div>
      <div class="sheet-actions">
        <button class="btn primary grow" id="saveBtn">${t('save')}</button>
        ${editing ? `<button class="btn ghost icon-btn" id="dupBtn" title="${t('duplicate')}">${icon('copy')}</button><button class="btn ghost icon-btn danger-text" id="delBtn" title="${t('delete')}">${icon('trash')}</button>` : ''}
      </div>`;

    const amt = el.querySelector('#amt');
    amt.addEventListener('input', () => { s.amountText = amt.value; });
    if (!editing && !preset.quickText && !preset.voice) setTimeout(() => amt.focus(), 250);

    el.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => {
      if (s.type === b.dataset.type) return;
      s.type = b.dataset.type;
      s.categoryId = null; chain = [];
      el.querySelectorAll('[data-type]').forEach((x) => { x.className = 'seg-btn' + (x.dataset.type === s.type ? ' on ' + s.type : ''); });
      draw();
    }));

    function chip(label, on, attrs, color) {
      return `<button class="chip ${on ? 'on' : ''}" ${attrs} ${color ? `style="--c:${color}"` : ''}>${esc(label)}</button>`;
    }

    // ---------- اختيار البند: البنود الرئيسية الأول، وبعدها اللي تحتها ----------
    const visibleCats = () => ix.categories.filter((c) => c.walletId === s.walletId && c.kind === s.type && !c.archived && !String(c.system || '').startsWith('adjust'));
    const childrenOf = (pid) => visibleCats().filter((c) => (c.parentId || null) === pid).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const hasKids = (c) => visibleCats().some((x) => x.parentId === c.id);
    const sep = state.lang === 'ar' ? ' ‹ ' : ' › ';

    function picked(label, value, attr, ic) {
      return `<button class="picked" ${attr}><span class="picked-label">${esc(label)}</span>${ic ? `<span class="picked-ic">${ic}</span>` : ''}<span class="picked-value">${esc(value)}</span><span class="picked-change">${t('change')}</span></button>`;
    }
    const tile = (c, attrs, extra = '') => `<button class="cat-tile ${extra}" ${attrs}><span class="cat-ic">${catIcon(c)}</span><span class="cat-name">${esc(catName(c))}</span></button>`;

    // البنود مستويين: سلايدر كروت للرئيسي، وتحته سلايدر أصغر للفرعي
    function catSection() {
      let html = `<div class="field-label">${t('category')}</div>`;
      const roots = childrenOf(null);
      if (!roots.length) return html + `<p class="muted small">${t('noCategories')}</p>`;
      const main = chain[0];
      html += `<div class="cat-slider main">${roots.map((c) => `<button class="cat-card ${main === c.id ? 'on' : ''}" data-level="0" data-node="${c.id}"><span class="cat-ic">${catIcon(c)}</span><span class="cat-name">${esc(catName(c))}</span></button>`).join('')}</div>`;
      if (main && hasKids(ix.catById.get(main))) {
        html += `<div class="cat-slider sub">${childrenOf(main).map((c) => `<button class="sub-chip ${s.categoryId === c.id ? 'on' : ''}" data-level="1" data-node="${c.id}"><span>${catIcon(c)}</span>${esc(catName(c))}</button>`).join('')}</div>`;
      }
      return html;
    }

    function accSection(label, selectedId, id, exclude) {
      const opts = activeAccounts.filter((x) => x.id !== exclude);
      return `<label class="field"><span>${label}</span><select id="${id}" class="select">
        ${selectedId ? '' : `<option value="" selected disabled>${t('chooseAccount')}</option>`}
        ${opts.map((x) => `<option value="${x.id}" ${x.id === selectedId ? 'selected' : ''}>${esc(accName(x))}</option>`).join('')}
      </select></label>`;
    }

    function draw() {
      const dyn = el.querySelector('#dyn');
      const acc = ix.accountById.get(s.accountId);
      el.querySelector('#amtCur').textContent = acc ? (acc.currency === 'USD' ? '$' : t('egp')) : '';
      if (s.type === 'transfer') {
        const toAcc = ix.accountById.get(s.toAccountId);
        const diffCur = acc && toAcc && acc.currency !== toAcc.currency;
        dyn.innerHTML = `
          <div class="row gap two">${accSection(t('fromAccount'), s.accountId, 'accSel', null)}${accSection(t('toAccount'), s.toAccountId, 'toAccSel', s.accountId)}</div>
          ${diffCur ? `<label class="field"><span>${t('receivedAmount')} (${toAcc.currency === 'USD' ? '$' : t('egp')})</span><input id="toAmt" inputmode="decimal" value="${esc(s.toAmountText)}"></label>
                       <p class="muted small" id="rateHint"></p>` : ''}
          ${moreFields()}`;
      } else {
        dyn.innerHTML = `
          <div class="seg wallets">${activeWallets.map((w) => `<button class="seg-btn ${w.id === s.walletId ? 'on' : ''}" data-wallet="${w.id}" style="--c:${w.color}">${esc(walletName(w))}</button>`).join('')}</div>
          ${catSection()}
          ${accSection(s.type === 'income' ? t('intoAccount') : t('fromAccount'), s.accountId, 'accSel', null)}
          ${moreFields()}`;
      }
      bind(dyn);
    }

    function moreFields() {
      return `<label class="field"><span>${t('note')}</span><input id="note" value="${esc(s.note || '')}" placeholder="${t('notePh')}"></label>
        <div class="row gap two">
          <label class="field"><span>${t('dateTime')}</span><input type="datetime-local" id="date" value="${esc(s.dateText)}"></label>
          <label class="field"><span>${t('place')}</span><input id="place" value="${esc(s.place || '')}" placeholder="${t('notePh')}"></label>
        </div>`;
    }

    function bind(dyn) {
      dyn.querySelectorAll('[data-wallet]').forEach((b) => b.onclick = () => { if (s.walletId === b.dataset.wallet) return; s.walletId = b.dataset.wallet; s.categoryId = null; chain = []; draw(); });
      dyn.querySelectorAll('[data-node]').forEach((b) => b.onclick = () => {
        const level = Number(b.dataset.level), id = b.dataset.node;
        chain = [...chain.slice(0, level), id];
        s.categoryId = hasKids(ix.catById.get(id)) ? null : id;
        // نحافظ على مكان السكرول في كل سلايدر بعد إعادة الرسم
        const scrolls = [...dyn.querySelectorAll('.cat-slider')].map((x) => x.scrollLeft);
        draw();
        dyn.querySelectorAll('.cat-slider').forEach((x, i) => { if (scrolls[i] != null) x.scrollLeft = scrolls[i]; });
        const rows = dyn.querySelectorAll('.cat-slider');
        if (rows.length > level + 1) rows[level + 1].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      const accSel = dyn.querySelector('#accSel');
      if (accSel) accSel.onchange = () => { s.accountId = accSel.value; if (s.toAccountId === s.accountId) s.toAccountId = null; draw(); };
      const toAccSel = dyn.querySelector('#toAccSel');
      if (toAccSel) toAccSel.onchange = () => { s.toAccountId = toAccSel.value; draw(); };
      const bindVal = (id, key) => { const i = dyn.querySelector('#' + id); if (i) i.oninput = () => { s[key] = i.value; if (id === 'toAmt') rate(); }; };
      bindVal('date', 'dateText'); bindVal('note', 'note'); bindVal('place', 'place'); bindVal('toAmt', 'toAmountText');
      rate();
    }

    function rate() {
      const hint = el.querySelector('#rateHint');
      if (!hint) return;
      const a = toMinor(s.amountText), b = toMinor(s.toAmountText);
      if (a > 0 && b > 0) {
        const r = Math.max(a, b) / Math.min(a, b);
        hint.textContent = `${t('rate')}: ${r.toFixed(2)}`;
      } else hint.textContent = '';
    }

    draw();

    // ---------- المساعد: بيفهم الجملة، ولو فيه حاجة ناقصة بيسألك عليها ----------
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const quick = el.querySelector('#quick');
    const mic = el.querySelector('#mic');
    const asstBox = el.querySelector('#asst');
    const asst = { on: false, voice: false, slot: null, said: {}, ambiguous: false };
    let rec = null, recWanted = false, silenceTimer = null, finalText = '', interimText = '';

    const alive = () => el.isConnected;
    const stopAll = () => { recWanted = false; clearTimeout(silenceTimer); try { rec?.stop(); } catch { /* */ } try { speechSynthesis.cancel(); } catch { /* */ } };
    const watchdog = setInterval(() => { if (!alive()) { stopAll(); clearInterval(watchdog); } }, 500);

    // ----- الكلام بصوت (لو الموبايل فيه صوت عربي) -----
    function speak(text) {
      return new Promise((res) => {
        if (!asst.voice || !window.speechSynthesis) return res();
        try {
          speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(text);
          const voices = speechSynthesis.getVoices();
          const v = voices.find((x) => /^ar[-_]EG/i.test(x.lang)) || voices.find((x) => /^ar/i.test(x.lang));
          if (v) u.voice = v;
          u.lang = v?.lang || 'ar-EG'; u.rate = 1.05;
          u.onend = () => res(); u.onerror = () => res();
          speechSynthesis.speak(u);
          setTimeout(res, 6000); // احتياطي لو onend ما اشتغلش
        } catch { res(); }
      });
    }

    // ----- السماع: بيكمّل لحد ما تسكت ثانيتين ونص، أو تدوس على المايك -----
    let session = 0, currentFinish = null;
    function listen(onDone) {
      if (!SR) { quick.focus(); toast(t('voiceKeyboard')); return; }
      stopAll();
      const my = ++session; // أي جلسة سماع قديمة بتتجاهل نفسها
      finalText = ''; interimText = '';
      recWanted = true;
      mic.classList.add('on');
      const finish = () => {
        if (my !== session || !recWanted) return;
        recWanted = false; currentFinish = null; clearTimeout(silenceTimer);
        try { rec?.stop(); } catch { /* */ }
        mic.classList.remove('on');
        const text = (finalText + ' ' + interimText).trim();
        if (text && alive()) onDone(text);
      };
      currentFinish = finish;
      const armSilence = (ms) => { clearTimeout(silenceTimer); silenceTimer = setTimeout(finish, ms); };
      const start = (base) => {
        try {
          const r = new SR();
          rec = r;
          r.lang = 'ar-EG'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
          r.onresult = (e) => {
            if (my !== session) return;
            let fin = '', inter = '';
            for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript + ' ') : (inter += e.results[i][0].transcript + ' '));
            // لو السماع اتقفل واتفتح تاني، الكلام الجديد بيتضاف على اللي قبله
            interimText = inter.trim();
            if (fin.trim()) finalText = (base + ' ' + fin.trim()).trim();
            quick.value = (finalText + ' ' + interimText).trim();
            armSilence(2500);
          };
          r.onerror = (e) => {
            if (my !== session) return;
            if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { recWanted = false; currentFinish = null; mic.classList.remove('on'); toast(t('voiceDenied')); }
          };
          // بعض الموبايلات بتقفل السماع لوحدها بعد شوية: نفتحه تاني طول ما انت لسه بتتكلم
          r.onend = () => {
            if (my !== session) return;
            if (recWanted && alive()) { if (interimText) { finalText = (finalText + ' ' + interimText).trim(); interimText = ''; } start(finalText); }
            else mic.classList.remove('on');
          };
          r.start();
        } catch { recWanted = false; currentFinish = null; mic.classList.remove('on'); quick.focus(); toast(t('voiceKeyboard')); }
      };
      start('');
      armSilence(7000); // لو ما قلتش حاجة خالص
    }

    // ----- دمج اللي اتفهم في الشيت -----
    function applyParsed(p, { only = null } = {}) {
      const want = (k) => !only || only.includes(k);
      if (want('type') && p.type && (!only || p.type !== 'expense')) s.type = p.type;
      if (want('amount') && p.amount) { s.amountText = String(p.amount); amt.value = s.amountText; }
      if (s.type === 'transfer') {
        if (want('account') && p.accountId) { s.accountId = p.accountId; asst.said.account = true; }
        if (want('account') && p.toAccountId) { s.toAccountId = p.toAccountId; asst.said.to = true; }
        s.categoryId = null; chain = [];
      } else {
        if (want('wallet') && p.walletExplicit) { s.walletId = p.walletId; asst.said.wallet = true; }
        if (want('account') && p.accountId) { s.accountId = p.accountId; asst.said.account = true; }
        const cat = want('cat') && p.categoryId && ix.catById.get(p.categoryId);
        if (cat) {
          if (s.walletId !== cat.walletId) s.walletId = cat.walletId;
          if (hasKids(cat)) { s.categoryId = null; chain = [cat.id]; } else { s.categoryId = cat.id; resetChain(); }
          asst.ambiguous = !!p.walletAmbiguous && !asst.said.wallet;
        }
      }
      if (want('note') && p.note && !only) s.note = p.note;
      if (want('date') && p.yesterday) s.dateText = toLocalInput(new Date(Date.now() - 864e5).toISOString());
      el.querySelectorAll('[data-type]').forEach((x) => { x.className = 'seg-btn' + (x.dataset.type === s.type ? ' on ' + s.type : ''); });
      draw();
      el.querySelectorAll('.cat-card.on, .sub-chip.on').forEach((c) => c.scrollIntoView({ inline: 'center', block: 'nearest' }));
    }

    // ----- الأسئلة -----
    const accChips = (exclude) => activeAccounts.filter((a) => a.id !== exclude).map((a) => ({ v: a.id, label: accName(a) }));
    function topCats() {
      const roots = childrenOf(null);
      const score = (c) => (usage.get(c.id) || 0) + visibleCats().filter((x) => x.parentId === c.id).reduce((n, x) => n + (usage.get(x.id) || 0), 0);
      return [...roots].sort((a, b) => score(b) - score(a)).slice(0, 8).map((c) => ({ v: c.id, label: `${catIcon(c)} ${catName(c)}` }));
    }
    function summaryLine() {
      const a = ix.accountById.get(s.accountId);
      if (s.type === 'transfer') return t('asstSumTransfer', { amt: s.amountText, from: accName(a), to: accName(ix.accountById.get(s.toAccountId)) });
      const c = ix.catById.get(s.categoryId);
      return t(s.type === 'income' ? 'asstSumIncome' : 'asstSumExpense', { amt: s.amountText, cat: catName(c), acc: accName(a), wallet: walletName(ix.walletById.get(s.walletId)) });
    }

    function nextQuestion() {
      if (!alive() || !asst.on) return;
      if (!(toMinor(s.amountText) > 0)) return ask('amount', t('askAmount'), []);
      if (s.type === 'transfer') {
        if (!s.accountId || !asst.said.account) return ask('from', t('askFrom'), accChips(s.toAccountId));
        if (!s.toAccountId) return ask('to', t('askTo'), accChips(s.accountId));
      } else {
        if (asst.ambiguous) return ask('wallet', t('askWallet'), activeWallets.map((w) => ({ v: w.id, label: walletName(w), color: w.color })));
        if (!s.categoryId && chain[0]) {
          const main = ix.catById.get(chain[0]);
          return ask('sub', t('askSub', { cat: catName(main) }), childrenOf(main.id).map((c) => ({ v: c.id, label: `${catIcon(c)} ${catName(c)}` })));
        }
        if (!s.categoryId) return ask('cat', t('askCat'), topCats());
        if (!asst.said.account) return ask('account', t(s.type === 'income' ? 'askAccountIn' : 'askAccount'), [...accChips(null)].sort((a, b) => (b.v === s.accountId) - (a.v === s.accountId)));
      }
      return ask('confirm', summaryLine() + ' ' + t('askSave'), [{ v: 'yes', label: '✓ ' + t('save'), primary: true }, { v: 'no', label: t('asstEdit') }]);
    }

    function ask(slot, text, chips) {
      asst.slot = slot;
      asstBox.hidden = false;
      asstBox.innerHTML = `<div class="asst-q"><span class="asst-ic">🤖</span><span>${esc(text)}</span><button class="asst-x" aria-label="close">✕</button></div>
        ${chips.length ? `<div class="asst-chips">${chips.map((c) => `<button class="chip small ${c.primary ? 'primary-chip' : ''}" data-av="${c.v}" ${c.color ? `style="--c:${c.color}"` : ''}>${esc(c.label)}</button>`).join('')}</div>` : ''}`;
      asstBox.querySelectorAll('[data-av]').forEach((b) => b.onclick = () => { stopAll(); answer(slot, null, b.dataset.av); });
      asstBox.querySelector('.asst-x').onclick = endAssistant;
      if (slot === 'amount') setTimeout(() => amt.focus(), 50);
      speak(text).then(() => { if (asst.voice && alive() && asst.slot === slot) listen((said) => answer(slot, said, null)); });
    }

    function endAssistant() { asst.on = false; asst.slot = null; stopAll(); asstBox.hidden = true; asstBox.innerHTML = ''; }

    function answer(slot, text, value) {
      if (!alive()) return;
      const retry = (msg) => { toast(msg); nextQuestion(); };
      if (slot === 'confirm') {
        if (value) { endAssistant(); if (value === 'yes') el.querySelector('#saveBtn').click(); return; }
        // "لا من البنك" أو "خليها 300": تصحيح، مش رفض
        const p = parseEntry(text, ix, { lastWalletId: last.walletId });
        if (p.amount || p.accountId || p.toAccountId || p.categoryId || p.walletExplicit) {
          applyParsed(p, { only: ['amount', 'account', 'cat', 'wallet'] });
          return nextQuestion();
        }
        const yes = yesNo(text);
        if (yes === true) { endAssistant(); el.querySelector('#saveBtn').click(); return; }
        if (yes === false) { endAssistant(); return; }
        return nextQuestion();
      }
      if (value) {
        if (slot === 'from' || slot === 'account') { s.accountId = value; asst.said.account = true; }
        else if (slot === 'to') s.toAccountId = value;
        else if (slot === 'wallet') {
          // نفس البند بس في المحفظة التانية
          const cur = ix.catById.get(s.categoryId || chain[0]);
          s.walletId = value; asst.said.wallet = true; asst.ambiguous = false;
          const twin = cur && visibleCats().find((c) => c.nameAr === cur.nameAr);
          if (twin) { if (hasKids(twin)) { s.categoryId = null; chain = [twin.id]; } else { s.categoryId = twin.id; resetChain(); } } else { s.categoryId = null; chain = []; }
        } else if (slot === 'cat' || slot === 'sub') {
          const c = ix.catById.get(value);
          if (hasKids(c)) { s.categoryId = null; chain = [c.id]; } else { s.categoryId = c.id; resetChain(); }
        }
        draw();
        return nextQuestion();
      }
      // إجابة بالكلام
      if (slot === 'amount') {
        const p = parseEntry(text, ix, { lastWalletId: last.walletId });
        if (!p.amount) return retry(t('asstNoAmount'));
        applyParsed(p, { only: ['amount', 'account', 'cat'] });
      } else if (slot === 'from' || slot === 'to' || slot === 'account') {
        const p = parseEntry(text, ix);
        const id = p.accountId || p.toAccountId;
        if (!id) return retry(t('asstNoAccount'));
        if (slot === 'to') s.toAccountId = id; else { s.accountId = id; asst.said.account = true; }
        draw();
      } else if (slot === 'wallet') {
        const p = parseEntry(text, ix);
        if (!p.walletExplicit) return retry(t('askWallet'));
        return answer('wallet', null, p.walletId);
      } else if (slot === 'cat' || slot === 'sub') {
        const ids = slot === 'sub' ? childrenOf(chain[0]).map((c) => c.id) : null;
        const p = parseEntry(text, ix, { walletId: s.walletId, kind: s.type, catIds: ids });
        if (!p.categoryId) return retry(t('asstNoCat'));
        return answer(slot, null, p.categoryId);
      }
      nextQuestion();
    }

    function startFrom(text, { voice }) {
      asst.on = true; asst.voice = voice; asst.said = {};
      applyParsed(parseEntry(text, ix, { lastWalletId: last.walletId }));
      nextQuestion();
    }

    if (quick) {
      quick.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); quick.blur(); } });
      quick.addEventListener('change', () => { const v = quick.value.trim(); if (v && !recWanted) startFrom(v, { voice: false }); });
      mic.onclick = () => {
        // أول ضغطة على الآيفون لازم تشغّل الصوت عشان يسمح للمساعد يتكلم بعدين
        try { speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch { /* */ }
        if (recWanted && currentFinish) return currentFinish(); // دوست وانت بتتكلم = خلصت
        if (asst.on && asst.slot) { asst.voice = true; const slot = asst.slot; return listen((text) => answer(slot, text, null)); }
        listen((text) => startFrom(text, { voice: true }));
      };
      if (preset.quickText) { quick.value = preset.quickText; startFrom(preset.quickText, { voice: false }); }
      else if (preset.voice) setTimeout(() => mic.click(), 300);
    }

    el.querySelector('#saveBtn').onclick = async () => {
      const amount = toMinor(s.amountText);
      if (amount <= 0) return toast(t('errAmount'));
      if (!s.accountId) return toast(t('errAccount'));
      // لو التاريخ ما اتغيرش نحتفظ بالثواني عشان ترتيب العمليات يفضل صح
      const date = s.dateText && s.dateText !== initialDateText ? new Date(s.dateText).toISOString() : editing ? tx.date : new Date().toISOString();
      let row;
      if (s.type === 'transfer') {
        if (!s.toAccountId) return toast(t('errToAccount'));
        const fromCur = ix.accountById.get(s.accountId).currency;
        const toCur = ix.accountById.get(s.toAccountId).currency;
        let toAmount = null;
        if (fromCur !== toCur) {
          toAmount = toMinor(s.toAmountText);
          if (toAmount <= 0) return toast(t('errToAmount'));
        }
        row = { id: tx?.id, type: 'transfer', amount, toAmount, accountId: s.accountId, toAccountId: s.toAccountId, walletId: null, categoryId: null, date, note: s.note || '', place: s.place || '' };
      } else {
        if (!s.walletId) return toast(t('errWallet'));
        if (!s.categoryId) return toast(t('errCategory'));
        row = { id: tx?.id, type: s.type, amount, accountId: s.accountId, walletId: s.walletId, categoryId: s.categoryId, toAccountId: null, toAmount: null, date, note: s.note || '', place: s.place || '' };
        writeLast({ walletId: s.walletId });
      }
      writeLast({ accountId: s.accountId });
      await save('transactions', row);
      try { stopAll(); } catch { /* */ }
      close();
      toast(editing ? t('updated') : t('saved'));
      await changed();
    };

    const del = el.querySelector('#delBtn');
    if (del) del.onclick = async () => {
      if (!(await confirmBox(t('confirmDeleteTx'), { danger: true, okText: t('delete') }))) return;
      await softDelete('transactions', tx.id);
      close(); toast(t('deleted')); await changed();
    };
    const dup = el.querySelector('#dupBtn');
    if (dup) dup.onclick = () => {
      close();
      const { id, updatedAt, deletedAt, ...rest } = tx;
      setTimeout(() => openTxForm({ tx: { ...rest, date: new Date().toISOString() } }), 220);
    };
  }, { tall: true });
}
