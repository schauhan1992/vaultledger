(async function bootstrap() {
  KV.Store.load();
  await KV.Store.ensureDefaultPins();
  KV.UI.bindLockEvents();

  // Desktop Sidebar + Mobile Bottom Nav
  document.querySelectorAll('.nav-item, .bnav-item').forEach((btn) => {
    btn.addEventListener('click', () => KV.UI.navigate(btn.dataset.view));
  });

  // Mobile Menu Drawer
  const openDrawer = () => {
    document.getElementById('sidebar')?.classList.add('open');
    document.getElementById('sidebar-backdrop')?.classList.remove('hidden');
  };
  document.getElementById('btn-menu')?.addEventListener('click', openDrawer);
  document.getElementById('sidebar-backdrop')?.addEventListener('click', KV.UI.closeDrawer);

  // Add Entry buttons
  document.getElementById('btn-add-tx')?.addEventListener('click', () => KV.Modals.openTxModal());
  document.getElementById('btn-fab-add')?.addEventListener('click', () => KV.Modals.openTxModal());
  document.getElementById('btn-quick-new-entity')?.addEventListener('click', () => KV.Modals.openEntityModal());

  // User Switcher (handy to simulate Partner A / B / C handshake confirmations!)
  document.getElementById('active-user-select')?.addEventListener('change', (e) => {
    KV.Store.setActiveUser(e.target.value);
    KV.Utils.toast(`Viewing as ${KV.Store.memberName(e.target.value)}`);
    KV.UI.render();
  });

  // Stealth (Blur Balances) toggle
  const toggleStealth = () => {
    const cur = !!KV.Store.get().settings.stealthMode;
    KV.Store.updateSettings({ stealthMode: !cur });
    KV.UI.applyThemeAndStealth();
    KV.Utils.toast(!cur ? 'Stealth mode ON (balances hidden)' : 'Balances visible');
  };
  document.getElementById('btn-stealth')?.addEventListener('click', toggleStealth);
  document.getElementById('btn-stealth-mobile')?.addEventListener('click', toggleStealth);

  // Dark / Light Theme toggle
  document.getElementById('btn-theme')?.addEventListener('click', () => {
    const cur = KV.Store.get().settings.theme || 'dark';
    KV.Store.updateSettings({ theme: cur === 'dark' ? 'light' : 'dark' });
    KV.UI.applyThemeAndStealth();
  });

  // Manual Lock App button
  const lockNow = () => {
    KV.Store.lockVaultMemory();
    KV.UI.ctx.vaultUnlocked = false;
    KV.UI.showLock('app');
  };
  document.getElementById('btn-lock-app')?.addEventListener('click', lockNow);
  document.getElementById('btn-lock-mobile')?.addEventListener('click', lockNow);

  // Settings
  document.getElementById('btn-settings')?.addEventListener('click', () => KV.Modals.openSettingsModal());

  // Modal backdrop close
  document.getElementById('modal-backdrop')?.addEventListener('click', KV.UI.closeModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.getElementById('modal-root').classList.contains('hidden')) {
      KV.UI.closeModal();
    }
  });

  // Smart Natural-Language Quick Add Bar
  document.getElementById('quick-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = document.getElementById('quick-add-input');
    const parsed = KV.Parser.parse(inp.value, KV.Store.get());
    if (!parsed) return;
    inp.value = '';
    KV.Modals.openTxModal(parsed);
  });

  // Register Service Worker for offline PWA when served over http(s)
  if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  KV.UI.render();
  KV.UI.bindAutoLock();
  if (KV.Store.get().settings.pinEnabled) {
    KV.UI.showLock('app');
  }
})();
