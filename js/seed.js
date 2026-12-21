window.KV = window.KV || {};

KV.Seed = (() => {
  function buildSeedState() {
    const d = KV.Utils.daysAgoISO;
    const now = new Date().toISOString();

    const members = [
      { id: 'u_alex', name: 'Alex Morgan', shortName: 'Alex', phone: '9820111222', color: '#10b981', isPartner: true, roleLabel: 'Partner (You)' },
      { id: 'u_daniel', name: 'Daniel Brooks', shortName: 'Daniel', phone: '9820333444', color: '#0ea5e9', isPartner: true, roleLabel: 'Partner' },
      { id: 'u_ryan', name: 'Ryan Carter', shortName: 'Ryan', phone: '9820555666', color: '#6366f1', isPartner: true, roleLabel: 'Partner' },
      { id: 'u_lucas', name: 'Lucas Reed', shortName: 'Lucas', phone: '9811777888', color: '#f59e0b', isPartner: false, roleLabel: 'Friend' },
      { id: 'u_maya', name: 'Maya Lin', shortName: 'Maya', phone: '9811999000', color: '#ec4899', isPartner: false, roleLabel: 'Friend' }
    ];

    const entities = [
      {
        id: 'e_apex',
        name: 'Apex Traders',
        type: 'company',
        icon: '🏢',
        color: '#10b981',
        currency: 'INR',
        budgetPaise: 50000000,
        isSecret: false,
        isArchived: false,
        notes: 'Wholesale distribution & core trading unit',
        members: [
          { userId: 'u_alex', role: 'owner' },
          { userId: 'u_daniel', role: 'partner' },
          { userId: 'u_ryan', role: 'partner' }
        ],
        createdAt: d(90) + 'T10:00:00Z'
      },
      {
        id: 'e_skyline',
        name: 'Skyline Infra',
        type: 'company',
        icon: '🏗️',
        color: '#0ea5e9',
        currency: 'INR',
        budgetPaise: 120000000,
        isSecret: false,
        isArchived: false,
        notes: 'Construction & site contracting',
        members: [
          { userId: 'u_alex', role: 'partner' },
          { userId: 'u_daniel', role: 'owner' },
          { userId: 'u_ryan', role: 'partner' }
        ],
        createdAt: d(85) + 'T10:00:00Z'
      },
      {
        id: 'e_nova',
        name: 'Nova Digital',
        type: 'company',
        icon: '💻',
        color: '#6366f1',
        currency: 'INR',
        budgetPaise: 25000000,
        isSecret: false,
        isArchived: false,
        notes: 'Software, ads & digital marketing agency',
        members: [
          { userId: 'u_alex', role: 'owner' },
          { userId: 'u_daniel', role: 'partner' },
          { userId: 'u_ryan', role: 'partner' }
        ],
        createdAt: d(75) + 'T10:00:00Z'
      },
      {
        id: 'e_greenleaf',
        name: 'GreenLeaf Logistics',
        type: 'company',
        icon: '🚚',
        color: '#14b8a6',
        currency: 'INR',
        budgetPaise: 40000000,
        isSecret: false,
        isArchived: false,
        notes: 'Fleet operations & regional warehousing',
        members: [
          { userId: 'u_alex', role: 'partner' },
          { userId: 'u_daniel', role: 'partner' },
          { userId: 'u_ryan', role: 'owner' }
        ],
        createdAt: d(60) + 'T10:00:00Z'
      },
      {
        id: 'e_zenith',
        name: 'Zenith Ventures',
        type: 'company',
        icon: '📈',
        color: '#f97316',
        currency: 'INR',
        budgetPaise: 80000000,
        isSecret: false,
        isArchived: false,
        notes: 'Joint investments & short-term holdings',
        members: [
          { userId: 'u_alex', role: 'owner' },
          { userId: 'u_daniel', role: 'partner' },
          { userId: 'u_ryan', role: 'partner' }
        ],
        createdAt: d(45) + 'T10:00:00Z'
      },
      {
        id: 'e_coastal',
        name: 'Coastal Trip 2026',
        type: 'trip',
        icon: '🏖️',
        color: '#f59e0b',
        currency: 'INR',
        budgetPaise: 12000000,
        isSecret: false,
        isArchived: false,
        notes: '4N/5D beach getaway — Splitwise active',
        members: [
          { userId: 'u_alex', role: 'owner' },
          { userId: 'u_daniel', role: 'member' },
          { userId: 'u_ryan', role: 'member' },
          { userId: 'u_lucas', role: 'member' },
          { userId: 'u_maya', role: 'member' }
        ],
        createdAt: d(20) + 'T09:00:00Z'
      },
      {
        id: 'e_vault',
        name: 'Private Personal Vault',
        type: 'vault',
        icon: '🔒',
        color: '#f43f5e',
        currency: 'INR',
        budgetPaise: 0,
        isSecret: true,
        isArchived: false,
        notes: 'Hidden ledger unlocked only with Vault PIN / AES-256 passphrase',
        members: [
          { userId: 'u_alex', role: 'owner' }
        ],
        createdAt: d(50) + 'T09:00:00Z'
      }
    ];

    const transactions = [
      // --- Apex Traders ---
      {
        id: 'tx_1', entityId: 'e_apex', type: 'capital_in', title: 'Initial Cash Capital — Alex',
        amountPaise: 15000000, mode: 'cash', category: 'General', whereSpent: 'Apex Safe Locker',
        date: d(28), splitMode: 'equal',
        payers: [{ userId: 'u_alex', paise: 15000000 }],
        splits: [{ userId: 'u_alex', paise: 15000000 }],
        fromUserId: 'u_alex', toUserId: null,
        status: 'confirmed', confirmedBy: ['u_alex', 'u_daniel'],
        notes: 'Opening petty cash float', createdBy: 'u_alex', createdAt: d(28) + 'T11:00:00Z', isDeleted: false
      },
      {
        id: 'tx_2', entityId: 'e_apex', type: 'expense', title: 'Warehouse Rent (Monthly)',
        amountPaise: 6000000, mode: 'bank', category: 'Office Rent', whereSpent: 'Central Warehouse — Bank Wire',
        date: d(22), splitMode: 'equal',
        payers: [{ userId: 'u_alex', paise: 6000000 }],
        splits: [
          { userId: 'u_alex', paise: 2000000 },
          { userId: 'u_daniel', paise: 2000000 },
          { userId: 'u_ryan', paise: 2000000 }
        ],
        status: 'confirmed', confirmedBy: ['u_alex', 'u_daniel', 'u_ryan'],
        notes: 'Equally divided among 3 partners', createdBy: 'u_alex', createdAt: d(22) + 'T14:20:00Z', isDeleted: false
      },
      {
        id: 'tx_3', entityId: 'e_apex', type: 'cash_transfer', title: 'Cash advance given to Daniel',
        amountPaise: 5000000, mode: 'cash', category: 'Loan / Advance', whereSpent: 'Office handover',
        date: d(14), fromUserId: 'u_alex', toUserId: 'u_daniel',
        payers: [{ userId: 'u_alex', paise: 5000000 }],
        splits: [{ userId: 'u_daniel', paise: 5000000 }],
        status: 'confirmed', confirmedBy: ['u_alex', 'u_daniel'],
        notes: 'For supplier cash purchase & site expenses', createdBy: 'u_alex', createdAt: d(14) + 'T16:10:00Z', isDeleted: false
      },
      {
        id: 'tx_4', entityId: 'e_apex', type: 'expense', title: 'Packaging Material Bulk Order',
        amountPaise: 4200000, mode: 'upi', category: 'Raw Material', whereSpent: 'Prime Packaging Co.',
        date: d(9), splitMode: 'equal',
        payers: [{ userId: 'u_daniel', paise: 4200000 }],
        splits: [
          { userId: 'u_alex', paise: 1400000 },
          { userId: 'u_daniel', paise: 1400000 },
          { userId: 'u_ryan', paise: 1400000 }
        ],
        status: 'confirmed', confirmedBy: ['u_daniel', 'u_alex'],
        notes: 'Transfer ref #410988721', createdBy: 'u_daniel', createdAt: d(9) + 'T13:05:00Z', isDeleted: false
      },
      {
        id: 'tx_5', entityId: 'e_apex', type: 'repayment', title: 'Daniel returned partial cash',
        amountPaise: 2000000, mode: 'cash', category: 'Settlement', whereSpent: 'Returned at office',
        date: d(3), fromUserId: 'u_daniel', toUserId: 'u_alex',
        payers: [{ userId: 'u_daniel', paise: 2000000 }],
        splits: [{ userId: 'u_alex', paise: 2000000 }],
        status: 'pending', confirmedBy: ['u_daniel'],
        notes: 'Awaiting Alex handshake confirmation', createdBy: 'u_daniel', createdAt: d(3) + 'T18:30:00Z', isDeleted: false
      },

      // --- Skyline Infra ---
      {
        id: 'tx_6', entityId: 'e_skyline', type: 'expense', title: 'Cement & Steel Lot (Site B)',
        amountPaise: 13500000, mode: 'bank', category: 'Raw Material', whereSpent: 'Metro Steel Supply',
        date: d(16), splitMode: 'shares',
        payers: [{ userId: 'u_daniel', paise: 13500000 }],
        splits: [
          { userId: 'u_alex', paise: 4500000, meta: 1 },
          { userId: 'u_daniel', paise: 4500000, meta: 1 },
          { userId: 'u_ryan', paise: 4500000, meta: 1 }
        ],
        status: 'confirmed', confirmedBy: ['u_daniel', 'u_ryan'],
        notes: 'Equal shares 1:1:1', createdBy: 'u_daniel', createdAt: d(16) + 'T10:45:00Z', isDeleted: false
      },
      {
        id: 'tx_7', entityId: 'e_skyline', type: 'expense', title: 'Site Labor Cash Payout',
        amountPaise: 4800000, mode: 'cash', category: 'Salary & Staff', whereSpent: 'North Site Payroll',
        date: d(6), splitMode: 'equal',
        payers: [{ userId: 'u_ryan', paise: 4800000 }],
        splits: [
          { userId: 'u_alex', paise: 1600000 },
          { userId: 'u_daniel', paise: 1600000 },
          { userId: 'u_ryan', paise: 1600000 }
        ],
        status: 'pending', confirmedBy: ['u_ryan'],
        notes: 'Weekly crew wages', createdBy: 'u_ryan', createdAt: d(6) + 'T19:00:00Z', isDeleted: false
      },

      // --- Inter-Entity Linked Transfer (Apex -> Skyline) ---
      {
        id: 'tx_8a', entityId: 'e_apex', type: 'inter_entity', title: 'Transferred to Skyline Infra (Site bridge)',
        amountPaise: 3000000, mode: 'bank', category: 'Loan / Advance', whereSpent: 'Apex Bank → Skyline Bank',
        date: d(11), linkedEntityId: 'e_skyline', linkedTxId: 'tx_8b',
        fromUserId: 'u_alex', toUserId: 'u_daniel',
        payers: [{ userId: 'u_alex', paise: 3000000 }],
        splits: [{ userId: 'u_daniel', paise: 3000000 }],
        status: 'confirmed', confirmedBy: ['u_alex', 'u_daniel'],
        notes: 'Auto-linked inter-company transfer', createdBy: 'u_alex', createdAt: d(11) + 'T12:00:00Z', isDeleted: false
      },
      {
        id: 'tx_8b', entityId: 'e_skyline', type: 'inter_entity', title: 'Received from Apex Traders (Site bridge)',
        amountPaise: 3000000, mode: 'bank', category: 'Loan / Advance', whereSpent: 'Apex Bank → Skyline Bank',
        date: d(11), linkedEntityId: 'e_apex', linkedTxId: 'tx_8a', isMirror: true,
        fromUserId: 'u_alex', toUserId: 'u_daniel',
        payers: [{ userId: 'u_daniel', paise: 3000000 }],
        splits: [{ userId: 'u_alex', paise: 3000000 }],
        status: 'confirmed', confirmedBy: ['u_alex', 'u_daniel'],
        notes: 'Mirror entry from Apex Traders', createdBy: 'u_alex', createdAt: d(11) + 'T12:00:00Z', isDeleted: false
      },

      // --- Nova Digital ---
      {
        id: 'tx_9', entityId: 'e_nova', type: 'expense', title: 'Meta & Google Ads Spend',
        amountPaise: 3600000, mode: 'card', category: 'Marketing', whereSpent: 'Client Campaign Q4',
        date: d(8), splitMode: 'percent',
        payers: [{ userId: 'u_alex', paise: 3600000 }],
        splits: [
          { userId: 'u_alex', paise: 1800000, meta: 50 },
          { userId: 'u_daniel', paise: 900000, meta: 25 },
          { userId: 'u_ryan', paise: 900000, meta: 25 }
        ],
        status: 'confirmed', confirmedBy: ['u_alex', 'u_daniel', 'u_ryan'],
        notes: '50% Alex / 25% Daniel / 25% Ryan', createdBy: 'u_alex', createdAt: d(8) + 'T11:15:00Z', isDeleted: false
      },
      {
        id: 'tx_10', entityId: 'e_nova', type: 'income', title: 'Client Retainer — Studio K',
        amountPaise: 9500000, mode: 'bank', category: 'General', whereSpent: 'Business Checking A/c',
        date: d(5),
        payers: [{ userId: 'u_alex', paise: 9500000 }],
        splits: [{ userId: 'u_alex', paise: 9500000 }],
        status: 'confirmed', confirmedBy: ['u_alex', 'u_daniel'],
        notes: 'December retainer invoice #NV-104', createdBy: 'u_alex', createdAt: d(5) + 'T15:00:00Z', isDeleted: false
      },

      // --- GreenLeaf Logistics ---
      {
        id: 'tx_11', entityId: 'e_greenleaf', type: 'expense', title: 'Diesel & Toll Pass Fleet Topup',
        amountPaise: 5400000, mode: 'upi', category: 'Travel & Fuel', whereSpent: 'Highway Fuel Station',
        date: d(4), splitMode: 'equal',
        payers: [
          { userId: 'u_ryan', paise: 3400000 },
          { userId: 'u_daniel', paise: 2000000 }
        ],
        splits: [
          { userId: 'u_alex', paise: 1800000 },
          { userId: 'u_daniel', paise: 1800000 },
          { userId: 'u_ryan', paise: 1800000 }
        ],
        status: 'confirmed', confirmedBy: ['u_ryan', 'u_daniel'],
        notes: 'Multi-payer: Ryan 34k + Daniel 20k', createdBy: 'u_ryan', createdAt: d(4) + 'T20:10:00Z', isDeleted: false
      },

      // --- Zenith Ventures ---
      {
        id: 'tx_12', entityId: 'e_zenith', type: 'drawing', title: 'Personal Cash Drawing — Ryan',
        amountPaise: 2500000, mode: 'cash', category: 'Personal', whereSpent: 'Withdrawn from Zenith safe',
        date: d(2), fromUserId: 'u_alex', toUserId: 'u_ryan',
        payers: [{ userId: 'u_alex', paise: 2500000 }],
        splits: [{ userId: 'u_ryan', paise: 2500000 }],
        status: 'pending', confirmedBy: ['u_alex'],
        notes: 'To be adjusted in Q1 settlement', createdBy: 'u_alex', createdAt: d(2) + 'T17:40:00Z', isDeleted: false
      },

      // --- Coastal Friends Trip ---
      {
        id: 'tx_trip_1', entityId: 'e_coastal', type: 'expense', title: 'Beachfront Villa Booking (4 Nights)',
        amountPaise: 4500000, mode: 'card', category: 'Hotel & Stay', whereSpent: 'West Beachfront',
        date: d(12), splitMode: 'equal',
        payers: [{ userId: 'u_alex', paise: 4500000 }],
        splits: [
          { userId: 'u_alex', paise: 900000 },
          { userId: 'u_daniel', paise: 900000 },
          { userId: 'u_ryan', paise: 900000 },
          { userId: 'u_lucas', paise: 900000 },
          { userId: 'u_maya', paise: 900000 }
        ],
        status: 'confirmed', confirmedBy: ['u_alex', 'u_daniel', 'u_ryan', 'u_lucas', 'u_maya'],
        notes: 'Split equally among 5 friends', createdBy: 'u_alex', createdAt: d(12) + 'T10:00:00Z', isDeleted: false
      },
      {
        id: 'tx_trip_2', entityId: 'e_coastal', type: 'expense', title: 'Sunset Bistro Dinner & Drinks',
        amountPaise: 1450000, mode: 'upi', category: 'Food & Dining', whereSpent: 'Harbor District',
        date: d(10), splitMode: 'itemized',
        payers: [
          { userId: 'u_lucas', paise: 1000000 },
          { userId: 'u_maya', paise: 450000 }
        ],
        splits: [
          { userId: 'u_alex', paise: 320000 },
          { userId: 'u_daniel', paise: 320000 },
          { userId: 'u_ryan', paise: 320000 },
          { userId: 'u_lucas', paise: 290000 },
          { userId: 'u_maya', paise: 200000 }
        ],
        items: [
          { name: 'Starters & Wood-fired Pizza', paise: 600000, userIds: ['u_alex', 'u_daniel', 'u_ryan', 'u_lucas', 'u_maya'] },
          { name: 'Cocktails Round', paise: 680000, userIds: ['u_alex', 'u_daniel', 'u_ryan', 'u_lucas'] },
          { name: 'Mocktails & Desserts', paise: 170000, userIds: ['u_lucas', 'u_maya'] }
        ],
        status: 'confirmed', confirmedBy: ['u_lucas', 'u_maya', 'u_alex'],
        notes: 'Itemized bill: Maya skipped cocktails', createdBy: 'u_lucas', createdAt: d(10) + 'T22:45:00Z', isDeleted: false
      },
      {
        id: 'tx_trip_3', entityId: 'e_coastal', type: 'expense', title: 'Scooter Rentals & Fuel',
        amountPaise: 650000, mode: 'cash', category: 'Travel & Fuel', whereSpent: 'Bayview Rentals',
        date: d(9), splitMode: 'equal',
        payers: [{ userId: 'u_daniel', paise: 650000 }],
        splits: [
          { userId: 'u_alex', paise: 130000 },
          { userId: 'u_daniel', paise: 130000 },
          { userId: 'u_ryan', paise: 130000 },
          { userId: 'u_lucas', paise: 130000 },
          { userId: 'u_maya', paise: 130000 }
        ],
        status: 'confirmed', confirmedBy: ['u_daniel', 'u_alex'],
        notes: '3 scooters × 4 days + fuel', createdBy: 'u_daniel', createdAt: d(9) + 'T17:15:00Z', isDeleted: false
      },
      {
        id: 'tx_trip_4', entityId: 'e_coastal', type: 'repayment', title: 'Maya settled transfer to Alex',
        amountPaise: 500000, mode: 'upi', category: 'Settlement', whereSpent: 'Instant Pay transfer',
        date: d(7), fromUserId: 'u_maya', toUserId: 'u_alex',
        payers: [{ userId: 'u_maya', paise: 500000 }],
        splits: [{ userId: 'u_alex', paise: 500000 }],
        status: 'confirmed', confirmedBy: ['u_maya', 'u_alex'],
        notes: 'Partial trip settlement', createdBy: 'u_maya', createdAt: d(7) + 'T11:30:00Z', isDeleted: false
      },

      // --- Secret Private Vault ---
      {
        id: 'tx_vault_1', entityId: 'e_vault', type: 'cash_transfer', title: 'Personal Emergency Gold/Cash Reserve',
        amountPaise: 22500000, mode: 'cash', category: 'Personal', whereSpent: 'Home locker',
        date: d(15), fromUserId: 'u_alex', toUserId: null,
        payers: [{ userId: 'u_alex', paise: 22500000 }],
        splits: [{ userId: 'u_alex', paise: 22500000 }],
        status: 'confirmed', confirmedBy: ['u_alex'],
        notes: 'Visible only with Secret Vault unlock', createdBy: 'u_alex', createdAt: d(15) + 'T21:00:00Z', isDeleted: false
      }
    ];

    const auditLogs = [
      { id: 'al_1', entityId: 'e_apex', txId: 'tx_3', actorId: 'u_alex', action: 'create', summary: 'Created Cash Given/Taken: "Cash advance given to Daniel" (₹50,000)', diff: null, at: d(14) + 'T16:10:00Z' },
      { id: 'al_2', entityId: 'e_apex', txId: 'tx_8a', actorId: 'u_alex', action: 'create', summary: 'Inter-entity linked transfer Apex Traders → Skyline Infra (₹30,000)', diff: null, at: d(11) + 'T12:00:00Z' },
      { id: 'al_3', entityId: 'e_coastal', txId: 'tx_trip_2', actorId: 'u_lucas', action: 'create', summary: 'Added itemized bill "Sunset Bistro Dinner & Drinks" (₹14,500)', diff: null, at: d(10) + 'T22:45:00Z' },
      { id: 'al_4', entityId: 'e_apex', txId: 'tx_5', actorId: 'u_daniel', action: 'create', summary: 'Logged repayment "Daniel returned partial cash" (₹20,000) — Pending handshake', diff: null, at: d(3) + 'T18:30:00Z' },
      { id: 'al_5', entityId: 'e_zenith', txId: 'tx_12', actorId: 'u_alex', action: 'create', summary: 'Logged drawing "Personal Cash Drawing — Ryan" (₹25,000) — Pending handshake', diff: null, at: d(2) + 'T17:40:00Z' }
    ];

    return {
      version: 2,
      activeUserId: 'u_alex',
      settings: {
        theme: 'dark',
        stealthMode: false,
        pinEnabled: false,
        appPinHash: null,
        vaultPinHash: null,
        autoLockMinutes: 2,
        lockOnHide: true,
        vaultEncrypted: false,
        vaultHint: '',
        simplifyDebts: true,
        includeTripsInMaster: false,
        includePersonalInMaster: false,
        defaultCurrency: 'INR'
      },
      members,
      entities,
      transactions,
      auditLogs,
      cards: [],
      credentials: [],
      monthLocks: {},
      lastUpdated: now
    };
  }

  return { buildSeedState };
})();
