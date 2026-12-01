// فلاتر متعددة الاختيار (النوع، المحفظة، الحساب، البند) بشكل قوايم صغيرة
// كل فلتر Set: فاضي = الكل
import { openSheet, icon } from './ui.js';
import { t, esc, catName, accName, walletName } from './util.js';
import { catIcon } from './icons.js';

export const newFilter = () => ({ type: new Set(), wallet: new Set(), account: new Set(), cat: new Set() });

const ALL_LABEL = { type: 'allTypes', wallet: 'allWallets', account: 'allAccounts', cat: 'allCats' };
const TITLE = { type: 'txType', wallet: 'wallet', account: 'account', cat: 'category' };
const TYPE_LABEL = { income: 'dir_in', expense: 'dir_out', transfer: 'transfer' };

function options(key, ix, f = null) {
  if (key === 'type') return ['income', 'expense', 'transfer'].map((v) => ({ value: v, label: t(TYPE_LABEL[v]) }));
  if (key === 'wallet') return ix.wallets.map((w) => ({ value: w.id, label: walletName(w), color: w.color }));
  if (key === 'account') return ix.accounts.map((a) => ({ value: a.id, label: accName(a) }));
  // البنود: متقسمة حسب المحفظة والنوع، والفرعي تحت الرئيسي
  const out = [];
  // لو فيه محفظة أو نوع متختار، نعرض بنودهم بس
  const wallets = ix.wallets.filter((w) => !f?.wallet.size || f.wallet.has(w.id));
  const kinds = ['expense', 'income'].filter((k) => !f?.type.size || f.type.has(k));
  for (const w of wallets) {
    for (const kind of kinds) {
      const mains = ix.categories.filter((c) => c.walletId === w.id && c.kind === kind && !c.parentId && !String(c.system || '').startsWith('adjust')).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      if (!mains.length) continue;
      out.push({ header: `${walletName(w)} · ${t(kind === 'expense' ? 'expenseCats' : 'incomeCats')}` });
      for (const m of mains) {
        out.push({ value: m.id, label: catName(m), icon: catIcon(m) });
        for (const sub of ix.categories.filter((c) => c.parentId === m.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
          out.push({ value: sub.id, label: catName(sub), icon: catIcon(sub), parent: m.id });
        }
      }
    }
  }
  return out;
}

export function matches(tx, f, ix) {
  if (f.type.size && !f.type.has(tx.type)) return false;
  if (f.wallet.size && !f.wallet.has(tx.walletId)) return false;
  if (f.account.size && !f.account.has(tx.accountId) && !f.account.has(tx.toAccountId)) return false;
  if (f.cat.size) {
    const c = ix.catById.get(tx.categoryId);
    if (!c || !(f.cat.has(c.id) || (c.parentId && f.cat.has(c.parentId)))) return false;
  }
  return true;
}

function pillLabel(key, f, ix) {
  const set = f[key];
  if (!set.size) return t(ALL_LABEL[key]);
  const first = options(key, ix).find((o) => o.value && set.has(o.value));
  return set.size === 1 ? first?.label : `${first?.label} +${set.size - 1}`;
}

export function pillsHtml(f, keys, ix) {
  return `<div class="mini-filters scroll">${keys.map((k) => `<button class="pill-select ${f[k].size ? 'active' : ''}" data-filter="${k}"><span>${esc(pillLabel(k, f, ix))}</span></button>`).join('')}</div>`;
}

export function bindPills(root, f, ix, rerender) {
  root.querySelectorAll('[data-filter]').forEach((b) => b.onclick = () => {
    const key = b.dataset.filter;
    const sel = new Set(f[key]);
    const opts = options(key, ix, key === 'cat' ? f : null);
    let term = '';
    const norm = (x) => String(x || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();
    openSheet((el, close) => {
      el.innerHTML = `<div class="row between"><h3>${t(TITLE[key])}</h3><button class="link-btn" data-clear>${t('clearAll')}</button></div>
        ${key === 'cat' ? `<div class="multi-search"><input id="ms" type="search" autocomplete="off" placeholder="${t('searchCats')}"></div>` : ''}
        <div class="multi-list" id="ml"></div>
        <div class="sheet-actions"><button class="btn primary grow" data-apply></button></div>`;
      const ml = el.querySelector('#ml');
      const draw = () => {
        // في البحث: البند الرئيسي بيظهر لو هو أو أي فرعي تحته فيه الكلمة
        const visible = (o) => {
          if (!term || o.header) return true;
          if (norm(o.label).includes(term)) return true;
          if (!o.parent) return opts.some((x) => x.parent === o.value && norm(x.label).includes(term));
          return norm(opts.find((x) => x.value === o.parent)?.label).includes(term);
        };
        const shown = opts.filter(visible);
        ml.innerHTML = shown.map((o, i) => {
          if (o.header) return shown[i + 1] && !shown[i + 1].header ? `<div class="group-label">${esc(o.header)}</div>` : '';
          const implied = o.parent && sel.has(o.parent);
          const on = sel.has(o.value) || implied;
          return `<button class="multi-opt ${on ? 'on' : ''} ${o.parent ? 'sub' : ''}" data-v="${o.value}" ${implied ? 'disabled' : ''}>
            <span class="check">${on ? '✓' : ''}</span>
            ${o.color ? `<span class="dot" style="--c:${o.color}"></span>` : ''}${o.icon ? `<span class="opt-ic">${o.icon}</span>` : ''}
            <span class="grow">${esc(o.label)}</span></button>`;
        }).join('') || `<p class="empty">—</p>`;
        el.querySelector('[data-apply]').textContent = t('apply') + (sel.size ? ` (${sel.size})` : '');
        ml.querySelectorAll('[data-v]').forEach((x) => x.onclick = () => {
          const v = x.dataset.v;
          if (sel.has(v)) sel.delete(v);
          else {
            sel.add(v);
            // لو اخترت بند رئيسي، الفرعي بتاعه داخل تلقائي
            opts.filter((o) => o.parent === v).forEach((o) => sel.delete(o.value));
          }
          draw();
        });
      };
      const ms = el.querySelector('#ms');
      if (ms) ms.oninput = () => { term = norm(ms.value.trim()); draw(); };
      el.querySelector('[data-clear]').onclick = () => { sel.clear(); draw(); };
      el.querySelector('[data-apply]').onclick = () => { f[key] = sel; close(); rerender(); };
      draw();
    }, { tall: key === 'cat' });
  });
}
