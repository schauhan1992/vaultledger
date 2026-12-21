window.KV = window.KV || {};

KV.Utils = (() => {
  const CURRENCIES = {
    INR: { symbol: '₹', locale: 'en-IN', name: 'Indian Rupee' },
    USD: { symbol: '$', locale: 'en-US', name: 'US Dollar' },
    EUR: { symbol: '€', locale: 'de-DE', name: 'Euro' },
    AED: { symbol: 'AED ', locale: 'en-AE', name: 'UAE Dirham' },
    GBP: { symbol: '£', locale: 'en-GB', name: 'British Pound' }
  };

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function toPaise(val) {
    const num = typeof val === 'string' ? parseFloat(val.replace(/[,₹$€£\s]/g, '')) : Number(val);
    if (!Number.isFinite(num)) return 0;
    return Math.round(num * 100);
  }

  function fromPaise(paise) {
    return (Number(paise || 0) / 100);
  }

  function formatMoney(paise, currency = 'INR', opts = {}) {
    const cur = CURRENCIES[currency] || CURRENCIES.INR;
    const p = Number(paise || 0);
    const absVal = Math.abs(p) / 100;
    const showDecimals = opts.decimals !== undefined ? opts.decimals : (Math.abs(p) % 100 !== 0);
    const formatted = absVal.toLocaleString(cur.locale, {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0
    });
    const sign = p < 0 ? '-' : (opts.plus && p > 0 ? '+' : '');
    return `${sign}${cur.symbol}${formatted}`;
  }

  function moneySpan(paise, currency = 'INR', opts = {}) {
    const cls = ['money', 'num'];
    if (opts.colored) {
      if (paise > 0) cls.push('pos');
      else if (paise < 0) cls.push('neg');
    }
    return `<span class="${cls.join(' ')}" title="Tap/hover to reveal">${esc(formatMoney(paise, currency, opts))}</span>`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function daysAgoISO(days) {
    const d = new Date();
    d.setDate(d.getDate() - days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function monthKey(iso) {
    return String(iso || todayISO()).slice(0, 7);
  }

  function monthLabel(key) {
    if (!key || key.length < 7) return key;
    const [y, m] = key.split('-');
    const d = new Date(Number(y), Number(m) - 1, 1);
    return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  }

  function initials(name) {
    return String(name || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || '?';
  }

  // Deterministic lightweight hash fallback (works on file:// where crypto.subtle may be disabled)
  async function hashPin(pin) {
    const salted = `kv_v1_salt::${String(pin)}`;
    if (window.crypto && window.crypto.subtle) {
      try {
        const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted));
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch (_) {}
    }
    let h1 = 0xdeadbeef ^ salted.length;
    let h2 = 0x41c6ce57 ^ salted.length;
    for (let i = 0; i < salted.length; i++) {
      const ch = salted.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  function toast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 180ms ease';
      setTimeout(() => el.remove(), 200);
    }, 3200);
  }

  function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csvEscape(v) {
    const s = String(v ?? '');
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }

  function compressImage(file, maxWidth = 900, quality = 0.72) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image'));
        img.onload = () => {
          const scale = Math.min(1, maxWidth / img.width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  const TX_META = {
    expense: { label: 'Expense', icon: '🧾', badge: 'badge-danger', color: '#f43f5e' },
    cash_transfer: { label: 'Cash Given/Taken', icon: '💵', badge: 'badge-warn', color: '#f59e0b' },
    repayment: { label: 'Repayment / Settle', icon: '🤝', badge: 'badge-brand', color: '#10b981' },
    income: { label: 'Income / Receipt', icon: '💰', badge: 'badge-brand', color: '#10b981' },
    capital_in: { label: 'Capital Put In', icon: '🏦', badge: 'badge-sky', color: '#0ea5e9' },
    drawing: { label: 'Partner Drawing', icon: '💸', badge: 'badge-danger', color: '#f43f5e' },
    inter_entity: { label: 'Inter-Entity Transfer', icon: '⇄', badge: 'badge-info', color: '#6366f1' }
  };

  const MODE_LABELS = {
    cash: 'Cash',
    bank: 'Bank Transfer',
    upi: 'UPI',
    card: 'Card',
    petty_cash: 'Petty Cash'
  };

  const ENTITY_TYPES = {
    company: { label: 'Company', icon: '🏢' },
    trip: { label: 'Trip / Group', icon: '✈️' },
    personal: { label: 'Personal Ledger', icon: '📒' },
    vault: { label: 'Secret Vault', icon: '🔒' }
  };

  const CATEGORIES = [
    'General', 'Office Rent', 'Salary & Staff', 'Raw Material', 'Travel & Fuel',
    'Food & Dining', 'Hotel & Stay', 'Marketing', 'Logistics', 'Utilities',
    'Software & Tools', 'Client Entertainment', 'Medical', 'Personal', 'Loan / Advance', 'Settlement'
  ];

  const PALETTE = [
    '#10b981', '#0ea5e9', '#6366f1', '#f59e0b', '#f43f5e',
    '#8b5cf6', '#14b8a6', '#ec4899', '#84cc16', '#f97316'
  ];

  return {
    CURRENCIES, TX_META, MODE_LABELS, ENTITY_TYPES, CATEGORIES, PALETTE,
    uid, toPaise, fromPaise, formatMoney, moneySpan, esc,
    todayISO, daysAgoISO, formatDate, formatDateTime, monthKey, monthLabel,
    initials, hashPin, toast, downloadFile, csvEscape, copyText, compressImage
  };
})();
