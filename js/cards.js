window.KV = window.KV || {};

KV.Cards = (() => {
  const BRANDS = {
    visa: { label: 'Visa', color: '#1a1f71', grad: 'linear-gradient(135deg, #1e3a8a, #0f172a 75%)' },
    mastercard: { label: 'Mastercard', color: '#eb001b', grad: 'linear-gradient(135deg, #7f1d1d, #1f2937 78%)' },
    amex: { label: 'Amex', color: '#006fcf', grad: 'linear-gradient(135deg, #0369a1, #0c4a6e 78%)' },
    rupay: { label: 'RuPay', color: '#059669', grad: 'linear-gradient(135deg, #065f46, #0f172a 78%)' },
    discover: { label: 'Discover', color: '#f97316', grad: 'linear-gradient(135deg, #9a3412, #111827 78%)' },
    other: { label: 'Card', color: '#475569', grad: 'linear-gradient(135deg, #334155, #0f172a 78%)' }
  };

  function digitsOnly(num) {
    return String(num || '').replace(/\D/g, '');
  }

  function detectBrand(number) {
    const d = digitsOnly(number);
    if (/^4/.test(d)) return 'visa';
    if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(d)) return 'mastercard';
    if (/^3[47]/.test(d)) return 'amex';
    if (/^(60|6521|6522|81|82|508)/.test(d)) return 'rupay';
    if (/^(6011|65|64[4-9])/.test(d)) return 'discover';
    return 'other';
  }

  function luhnCheck(number) {
    const d = digitsOnly(number);
    if (d.length < 13 || d.length > 19) return false;
    let sum = 0;
    let alt = false;
    for (let i = d.length - 1; i >= 0; i--) {
      let n = parseInt(d[i], 10);
      if (alt) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }

  function formatNumber(number) {
    const d = digitsOnly(number).slice(0, 19);
    const brand = detectBrand(d);
    if (brand === 'amex') {
      return [d.slice(0, 4), d.slice(4, 10), d.slice(10, 15)].filter(Boolean).join(' ');
    }
    return d.replace(/(\d{4})(?=\d)/g, '$1 ');
  }

  function maskNumber(number) {
    const d = digitsOnly(number);
    if (!d) return '•••• •••• •••• ••••';
    const last4 = d.slice(-4);
    const brand = detectBrand(d);
    if (brand === 'amex') return `•••• •••••• •${last4}`;
    return `•••• •••• •••• ${last4}`;
  }

  function last4(number) {
    const d = digitsOnly(number);
    return d.slice(-4) || '----';
  }

  function formatExpiry(val) {
    const d = digitsOnly(val).slice(0, 4);
    if (d.length <= 2) return d;
    return `${d.slice(0, 2)}/${d.slice(2)}`;
  }

  function expiryStatus(exp) {
    const m = String(exp || '').match(/^(\d{2})\/(\d{2})$/);
    if (!m) return { state: 'unknown', label: '' };
    const month = parseInt(m[1], 10);
    const year = 2000 + parseInt(m[2], 10);
    if (month < 1 || month > 12) return { state: 'invalid', label: 'Invalid' };
    const now = new Date();
    const expEnd = new Date(year, month, 0, 23, 59, 59);
    if (expEnd < now) return { state: 'expired', label: 'Expired' };
    const diffDays = (expEnd - now) / (1000 * 60 * 60 * 24);
    if (diffDays <= 60) return { state: 'soon', label: 'Expiring Soon' };
    return { state: 'ok', label: '' };
  }

  let clearClipboardTimer = null;
  async function copySensitive(value, label = 'Field', clearSeconds = 30) {
    const ok = await KV.Utils.copyText(String(value || ''));
    if (!ok) {
      KV.Utils.toast(`Could not copy ${label}`, 'error');
      return;
    }
    KV.Utils.toast(`${label} copied (auto-clears in ${clearSeconds}s)`);
    if (clearClipboardTimer) clearTimeout(clearClipboardTimer);
    clearClipboardTimer = setTimeout(async () => {
      try {
        if (navigator.clipboard && window.isSecureContext && document.hasFocus()) {
          await navigator.clipboard.writeText('');
        }
      } catch (_) {}
    }, clearSeconds * 1000);
  }

  return {
    BRANDS, digitsOnly, detectBrand, luhnCheck,
    formatNumber, maskNumber, last4, formatExpiry, expiryStatus, copySensitive
  };
})();
