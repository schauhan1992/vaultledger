window.KV = window.KV || {};

KV.Crypto = (() => {
  const DEFAULT_ITERATIONS = 150000;
  const ENC = new TextEncoder();
  const DEC = new TextDecoder();

  function isAvailable() {
    return Boolean(window.crypto && window.crypto.subtle && window.crypto.getRandomValues);
  }

  function bytesToBase64(bytes) {
    let bin = '';
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const chunk = 0x8000;
    for (let i = 0; i < arr.length; i += chunk) {
      bin += String.fromCharCode.apply(null, arr.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function deriveKey(passphrase, saltBytes, iterations = DEFAULT_ITERATIONS) {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      ENC.encode(String(passphrase)),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptJSON(payload, passphrase) {
    if (!isAvailable()) {
      throw new Error('Web Crypto API unavailable. Open over http://localhost or https:// for AES-256 encryption.');
    }
    if (!passphrase || String(passphrase).length < 4) {
      throw new Error('Passphrase must be at least 4 characters long.');
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(passphrase, salt, DEFAULT_ITERATIONS);
    const plaintext = ENC.encode(JSON.stringify(payload));
    const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
    return {
      kvEncrypted: true,
      v: 1,
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iter: DEFAULT_ITERATIONS,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(cipherBuf)),
      updatedAt: new Date().toISOString()
    };
  }

  async function decryptJSON(envelope, passphrase) {
    if (!isAvailable()) {
      throw new Error('Web Crypto API unavailable. Open over http://localhost or https:// to decrypt.');
    }
    if (!isEncryptedEnvelope(envelope)) {
      throw new Error('Not a valid AES-256 encrypted envelope.');
    }
    const salt = base64ToBytes(envelope.salt);
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const key = await deriveKey(passphrase, salt, envelope.iter || DEFAULT_ITERATIONS);
    try {
      const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
      return JSON.parse(DEC.decode(plainBuf));
    } catch (_) {
      throw new Error('Wrong passphrase or corrupted encrypted data.');
    }
  }

  function isEncryptedEnvelope(obj) {
    return Boolean(obj && obj.kvEncrypted === true && obj.alg === 'AES-256-GCM' && obj.salt && obj.iv && obj.ct);
  }

  function scorePassphrase(pw) {
    const s = String(pw || '');
    let score = 0;
    if (s.length >= 6) score++;
    if (s.length >= 10) score++;
    if (/[A-Z]/.test(s) && /[a-z]/.test(s)) score++;
    if (/\d/.test(s)) score++;
    if (/[^A-Za-z0-9]/.test(s)) score++;
    if (score <= 1) return { label: 'Weak', color: 'var(--danger)', pct: 25 };
    if (score === 2) return { label: 'Fair', color: 'var(--warn)', pct: 50 };
    if (score === 3) return { label: 'Good', color: 'var(--sky)', pct: 75 };
    return { label: 'Strong', color: 'var(--brand)', pct: 100 };
  }

  return { isAvailable, encryptJSON, decryptJSON, isEncryptedEnvelope, scorePassphrase };
})();
