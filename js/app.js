// =============================================
// LT FINANZAS — Lógica principal
// Firebase Auth + Firestore
// =============================================

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

// ── FIREBASE CONFIG ──────────────────────────
// REEMPLAZAR con tu configuración de Firebase
const firebaseConfig = {
  apiKey: "AIzaSyDc-yzZd1HOtWsfyD_pjVBnidQ7L9ccDiA",
  authDomain: "lt-finanzas.firebaseapp.com",
  projectId: "lt-finanzas",
  storageBucket: "lt-finanzas.firebasestorage.app",
  messagingSenderId: "831017656552",
  appId: "1:831017656552:web:45ddd7673e9ca75dcf295d",
  measurementId: "G-TEV7B218XZ"
};

const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db   = getFirestore(app);

// ── ESTADO ───────────────────────────────────
let currentUser   = null;
let currentYear   = new Date().getFullYear();
let currentMonth  = new Date().getMonth() + 1; // 1-12
let currentTab    = 'todos';
let editingTxId   = null;
let editingIsRecurring = false;

const MONTHS_ES = [
  'Enero','Febrero','Marzo','Abril','Mayo','Junio',
  'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'
];

// ── UTILS ─────────────────────────────────────
function padZero(n) { return String(n).padStart(2, '0'); }
function currentMonthStr() { return `${currentYear}-${padZero(currentMonth)}`; }
function formatCurrency(n) {
  return '$' + Number(n).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
function monthLabel(ym) {
  const [y, m] = ym.split('-');
  return `${MONTHS_ES[parseInt(m)-1]} ${y}`;
}
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}
function setLoading(v) {
  document.getElementById('loading-overlay').classList.toggle('hidden', !v);
}

// ── AUTH ──────────────────────────────────────
onAuthStateChanged(auth, user => {
  setLoading(false);
  if (user) {
    currentUser = user;
    showScreen('app-screen');
    renderMonthLabel();
    loadMonth();
  } else {
    currentUser = null;
    showScreen('login-screen');
  }
});

// Login
document.getElementById('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const pass  = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  errEl.classList.add('hidden');
  try {
    await signInWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    errEl.textContent = friendlyAuthError(err.code);
    errEl.classList.remove('hidden');
  }
});

// Register
document.getElementById('register-form').addEventListener('submit', async e => {
  e.preventDefault();
  const email = document.getElementById('reg-email').value.trim();
  const pass  = document.getElementById('reg-password').value;
  const errEl = document.getElementById('register-error');
  errEl.classList.add('hidden');
  try {
    await createUserWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    errEl.textContent = friendlyAuthError(err.code);
    errEl.classList.remove('hidden');
  }
});

document.getElementById('register-btn').addEventListener('click', () => showScreen('register-screen'));
document.getElementById('back-login-btn').addEventListener('click', () => showScreen('login-screen'));
document.getElementById('logout-btn').addEventListener('click', () => signOut(auth));

function friendlyAuthError(code) {
  const map = {
    'auth/invalid-email':        'Email inválido.',
    'auth/user-not-found':       'No existe una cuenta con ese email.',
    'auth/wrong-password':       'Contraseña incorrecta.',
    'auth/email-already-in-use': 'Ese email ya está registrado.',
    'auth/weak-password':        'La contraseña debe tener al menos 6 caracteres.',
    'auth/invalid-credential':   'Email o contraseña incorrectos.',
    'auth/too-many-requests':    'Demasiados intentos. Intentá más tarde.',
    'auth/configuration-not-found': '⚠️ App no configurada. Seguí las instrucciones en setup.md.',
  };
  return map[code] || `Error: ${code}`;
}

// ── MONTH NAVIGATION ─────────────────────────
document.getElementById('prev-month').addEventListener('click', () => {
  currentMonth--;
  if (currentMonth < 1) { currentMonth = 12; currentYear--; }
  renderMonthLabel();
  loadMonth();
});

document.getElementById('next-month').addEventListener('click', () => {
  currentMonth++;
  if (currentMonth > 12) { currentMonth = 1; currentYear++; }
  renderMonthLabel();
  loadMonth();
});

function renderMonthLabel() {
  document.getElementById('month-label').textContent =
    `${MONTHS_ES[currentMonth-1]} ${currentYear}`;
}

// ── TABS ──────────────────────────────────────
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentTab = tab.dataset.tab;
    if (currentTab === 'recurrentes') {
      openRecurringModal();
    } else {
      renderTransactions(lastTransactions);
    }
  });
});

// ── FIRESTORE HELPERS ─────────────────────────
function txCol()         { return collection(db, 'users', currentUser.uid, 'transactions'); }
function recurringCol()  { return collection(db, 'users', currentUser.uid, 'recurring'); }

// ── LOAD MONTH ────────────────────────────────
let lastTransactions = [];

async function loadMonth() {
  if (!currentUser) return;
  const month = currentMonthStr();

  // 1. Get one-time transactions for this month
  const q1 = query(txCol(), where('month', '==', month));
  const snap1 = await getDocs(q1);
  const onetime = snap1.docs.map(d => ({ id: d.id, ...d.data() }));

  // 2. Get recurring templates active this month
  const snapR = await getDocs(recurringCol());
  const templates = snapR.docs.map(d => ({ id: d.id, ...d.data() }));

  // For each active template, check if an instance exists this month
  const recurringInstances = [];
  for (const tpl of templates) {
    if (!isTemplateActiveInMonth(tpl, month)) continue;
    // Check if instance already exists
    const existing = onetime.find(t => t.recurringId === tpl.id);
    if (!existing) {
      // Create the instance automatically
      const instance = await createRecurringInstance(tpl, month);
      recurringInstances.push(instance);
    }
  }

  // Reload one-time after auto-creating instances
  const snap2 = await getDocs(query(txCol(), where('month', '==', month)));
  lastTransactions = snap2.docs.map(d => ({ id: d.id, ...d.data() }));
  lastTransactions.sort((a, b) => (a.dueDay || 1) - (b.dueDay || 1));

  renderTransactions(lastTransactions);
  renderSummary(lastTransactions);
}

function isTemplateActiveInMonth(tpl, month) {
  if (tpl.startMonth && month < tpl.startMonth) return false;
  if (tpl.endMonth   && month > tpl.endMonth)   return false;
  return true;
}

async function createRecurringInstance(tpl, month) {
  const data = {
    type:        tpl.type,
    description: tpl.description,
    amount:      tpl.amount,
    category:    tpl.category || '',
    dueDay:      tpl.dueDay || 1,
    month:       month,
    isPaid:      false,
    isRecurring: true,
    recurringId: tpl.id,
    createdAt:   serverTimestamp()
  };
  const ref = await addDoc(txCol(), data);
  return { id: ref.id, ...data };
}

// ── RENDER TRANSACTIONS ───────────────────────
function renderTransactions(txs) {
  const container = document.getElementById('transactions-list');
  container.innerHTML = '';

  let filtered = txs;
  if (currentTab === 'ingresos')    filtered = txs.filter(t => t.type === 'ingreso');
  if (currentTab === 'egresos')     filtered = txs.filter(t => t.type === 'egreso');
  if (currentTab === 'recurrentes') return; // handled by modal

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">💼</div>
        <p>No hay movimientos este mes</p>
        <p class="empty-sub">Tocá + para agregar uno</p>
      </div>`;
    return;
  }

  // Group unpaid / paid
  const unpaid = filtered.filter(t => !t.isPaid);
  const paid   = filtered.filter(t => t.isPaid);

  if (unpaid.length > 0) {
    const label = document.createElement('div');
    label.className = 'section-title';
    label.textContent = 'Pendientes';
    container.appendChild(label);
    unpaid.forEach(t => container.appendChild(buildTxItem(t)));
  }

  if (paid.length > 0) {
    const label = document.createElement('div');
    label.className = 'section-title';
    label.textContent = 'Pagados / Cobrados';
    container.appendChild(label);
    paid.forEach(t => container.appendChild(buildTxItem(t)));
  }
}

function buildTxItem(tx) {
  const div = document.createElement('div');
  div.className = `tx-item ${tx.type} ${tx.isPaid ? 'paid' : ''}`;

  const check = document.createElement('div');
  check.className = 'tx-check';
  check.title = tx.isPaid ? 'Marcar como pendiente' : 'Marcar como pagado';
  check.addEventListener('click', e => {
    e.stopPropagation();
    togglePaid(tx);
  });

  const content = document.createElement('div');
  content.className = 'tx-content';

  const desc = document.createElement('div');
  desc.className = 'tx-description';
  desc.textContent = tx.description;

  const meta = document.createElement('div');
  meta.className = 'tx-meta';

  const day = document.createElement('span');
  day.className = 'tx-day';
  day.textContent = `Día ${tx.dueDay || 1}`;
  meta.appendChild(day);

  if (tx.category) {
    const cat = document.createElement('span');
    cat.className = 'tx-category';
    cat.textContent = tx.category;
    meta.appendChild(cat);
  }

  if (tx.isRecurring) {
    const badge = document.createElement('span');
    badge.className = 'tx-recurring-badge';
    badge.textContent = '↻ Recurrente';
    meta.appendChild(badge);
  }

  content.appendChild(desc);
  content.appendChild(meta);

  const amount = document.createElement('div');
  amount.className = 'tx-amount';
  amount.textContent = formatCurrency(tx.amount);

  div.appendChild(check);
  div.appendChild(content);
  div.appendChild(amount);

  div.addEventListener('click', () => openEditModal(tx));

  return div;
}

// ── RENDER SUMMARY ────────────────────────────
function renderSummary(txs) {
  const ingresos = txs.filter(t => t.type === 'ingreso').reduce((s, t) => s + Number(t.amount), 0);
  const egresos  = txs.filter(t => t.type === 'egreso' ).reduce((s, t) => s + Number(t.amount), 0);
  const balance  = ingresos - egresos;

  document.getElementById('total-ingresos').textContent = formatCurrency(ingresos);
  document.getElementById('total-egresos').textContent  = formatCurrency(egresos);

  const balEl = document.getElementById('total-balance');
  balEl.textContent = formatCurrency(balance);
  balEl.style.color = balance >= 0 ? 'var(--green)' : 'var(--red)';
}

// ── TOGGLE PAID ───────────────────────────────
async function togglePaid(tx) {
  const ref = doc(db, 'users', currentUser.uid, 'transactions', tx.id);
  await setDoc(ref, { isPaid: !tx.isPaid }, { merge: true });
  tx.isPaid = !tx.isPaid;
  renderTransactions(lastTransactions);
  renderSummary(lastTransactions);
}

// ── MODAL: ADD/EDIT ───────────────────────────
document.getElementById('fab-btn').addEventListener('click', openAddModal);
document.getElementById('modal-close').addEventListener('click', closeModal);
document.getElementById('btn-cancel-modal').addEventListener('click', closeModal);
document.getElementById('modal-overlay').addEventListener('click', e => {
  if (e.target === e.currentTarget) closeModal();
});

document.querySelectorAll('.type-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

document.getElementById('tx-recurring').addEventListener('change', e => {
  document.getElementById('recurring-options').classList.toggle('hidden', !e.target.checked);
});

function openAddModal() {
  editingTxId = null;
  editingIsRecurring = false;
  document.getElementById('modal-title').textContent = 'Nuevo movimiento';
  document.getElementById('edit-id').value = '';
  document.getElementById('edit-recurring-template-id').value = '';
  document.getElementById('btn-delete-tx').style.display = 'none';

  // Reset form
  document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('.type-btn[data-type="egreso"]').classList.add('active');
  document.getElementById('tx-description').value = '';
  document.getElementById('tx-amount').value = '';
  document.getElementById('tx-day').value = '1';
  document.getElementById('tx-category').value = '';
  document.getElementById('tx-recurring').checked = false;
  document.getElementById('recurring-options').classList.add('hidden');
  document.getElementById('tx-start-month').value = currentMonthStr();
  document.getElementById('tx-end-month').value = '';

  document.getElementById('modal-overlay').classList.remove('hidden');
}

function openEditModal(tx) {
  editingTxId = tx.id;
  editingIsRecurring = tx.isRecurring || false;

  document.getElementById('modal-title').textContent = 'Editar movimiento';
  document.getElementById('edit-id').value = tx.id;
  document.getElementById('edit-recurring-template-id').value = tx.recurringId || '';
  document.getElementById('btn-delete-tx').style.display = 'block';

  document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
  document.querySelector(`.type-btn[data-type="${tx.type}"]`).classList.add('active');

  document.getElementById('tx-description').value = tx.description;
  document.getElementById('tx-amount').value = tx.amount;
  document.getElementById('tx-day').value = tx.dueDay || 1;
  document.getElementById('tx-category').value = tx.category || '';
  document.getElementById('tx-recurring').checked = false;
  document.getElementById('recurring-options').classList.add('hidden');

  document.getElementById('modal-overlay').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}

// Save
document.getElementById('btn-save-tx').addEventListener('click', async () => {
  const type        = document.querySelector('.type-btn.active').dataset.type;
  const description = document.getElementById('tx-description').value.trim();
  const amount      = parseFloat(document.getElementById('tx-amount').value);
  const dueDay      = parseInt(document.getElementById('tx-day').value) || 1;
  const category    = document.getElementById('tx-category').value;
  const isRecurring = document.getElementById('tx-recurring').checked;
  const startMonth  = document.getElementById('tx-start-month').value;
  const endMonth    = document.getElementById('tx-end-month').value || null;

  if (!description) { alert('Ingresá una descripción.'); return; }
  if (isNaN(amount) || amount <= 0) { alert('Ingresá un monto válido.'); return; }

  const txId = document.getElementById('edit-id').value;

  if (isRecurring && !txId) {
    // Create recurring template + instance for current month
    const tplData = {
      type, description, amount, category, dueDay,
      startMonth: startMonth || currentMonthStr(),
      endMonth,
      createdAt: serverTimestamp()
    };
    const tplRef = await addDoc(recurringCol(), tplData);

    await addDoc(txCol(), {
      type, description, amount, category, dueDay,
      month:       currentMonthStr(),
      isPaid:      false,
      isRecurring: true,
      recurringId: tplRef.id,
      createdAt:   serverTimestamp()
    });
  } else if (txId) {
    // Update existing one-time tx
    await setDoc(
      doc(db, 'users', currentUser.uid, 'transactions', txId),
      { type, description, amount, category, dueDay },
      { merge: true }
    );
    // If it has a recurring template, update that too
    const recurringId = document.getElementById('edit-recurring-template-id').value;
    if (recurringId) {
      await setDoc(
        doc(db, 'users', currentUser.uid, 'recurring', recurringId),
        { type, description, amount, category, dueDay },
        { merge: true }
      );
    }
  } else {
    // Create one-time tx
    await addDoc(txCol(), {
      type, description, amount, category, dueDay,
      month:       currentMonthStr(),
      isPaid:      false,
      isRecurring: false,
      recurringId: null,
      createdAt:   serverTimestamp()
    });
  }

  closeModal();
  loadMonth();
});

// Delete
document.getElementById('btn-delete-tx').addEventListener('click', async () => {
  const txId = document.getElementById('edit-id').value;
  const recurringId = document.getElementById('edit-recurring-template-id').value;
  if (!txId) return;

  if (recurringId) {
    const choice = confirm(
      '¿Qué querés eliminar?\n\n' +
      'Aceptar = eliminar TODO (este mes y los futuros)\n' +
      'Cancelar = eliminar solo este mes'
    );
    if (choice) {
      // Delete template (future months won't be created)
      await deleteDoc(doc(db, 'users', currentUser.uid, 'recurring', recurringId));
      // Delete all instances of this template
      const q = query(txCol(), where('recurringId', '==', recurringId));
      const snap = await getDocs(q);
      for (const d of snap.docs) await deleteDoc(d.ref);
    } else {
      await deleteDoc(doc(db, 'users', currentUser.uid, 'transactions', txId));
    }
  } else {
    if (!confirm('¿Eliminar este movimiento?')) return;
    await deleteDoc(doc(db, 'users', currentUser.uid, 'transactions', txId));
  }

  closeModal();
  loadMonth();
});

// ── RECURRING TEMPLATES MODAL ─────────────────
document.getElementById('recurring-modal-close').addEventListener('click', () => {
  document.getElementById('recurring-modal-overlay').classList.add('hidden');
  // Reset tab
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelector('.tab[data-tab="todos"]').classList.add('active');
  currentTab = 'todos';
  renderTransactions(lastTransactions);
});

document.getElementById('recurring-modal-overlay').addEventListener('click', e => {
  if (e.target === e.currentTarget) {
    document.getElementById('recurring-modal-overlay').classList.add('hidden');
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelector('.tab[data-tab="todos"]').classList.add('active');
    currentTab = 'todos';
    renderTransactions(lastTransactions);
  }
});

document.getElementById('btn-add-recurring').addEventListener('click', () => {
  document.getElementById('recurring-modal-overlay').classList.add('hidden');
  openAddModal();
  document.getElementById('tx-recurring').checked = true;
  document.getElementById('recurring-options').classList.remove('hidden');
  document.getElementById('tx-start-month').value = currentMonthStr();
});

async function openRecurringModal() {
  const snapR = await getDocs(recurringCol());
  const templates = snapR.docs.map(d => ({ id: d.id, ...d.data() }));

  const list = document.getElementById('recurring-templates-list');
  list.innerHTML = '';

  if (templates.length === 0) {
    list.innerHTML = `<div class="empty-state"><p>No hay movimientos recurrentes</p></div>`;
  } else {
    templates.sort((a, b) => a.type.localeCompare(b.type));
    templates.forEach(tpl => {
      const div = document.createElement('div');
      div.className = `recurring-item ${tpl.type}`;

      const dot = document.createElement('div');
      dot.className = 'recurring-dot';

      const info = document.createElement('div');
      info.className = 'recurring-info';

      const desc = document.createElement('div');
      desc.className = 'recurring-desc';
      desc.textContent = tpl.description;

      const period = document.createElement('div');
      period.className = 'recurring-period';
      const end = tpl.endMonth ? `hasta ${monthLabel(tpl.endMonth)}` : 'indefinido';
      period.textContent = `Desde ${monthLabel(tpl.startMonth)} · ${end} · Día ${tpl.dueDay}`;

      info.appendChild(desc);
      info.appendChild(period);

      const amount = document.createElement('div');
      amount.className = 'recurring-amount';
      amount.textContent = formatCurrency(tpl.amount);

      const delBtn = document.createElement('button');
      delBtn.className = 'btn-icon';
      delBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>`;
      delBtn.style.color = 'var(--red)';
      delBtn.title = 'Eliminar recurrente';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`¿Eliminar "${tpl.description}" y todas sus instancias?`)) return;
        await deleteDoc(doc(db, 'users', currentUser.uid, 'recurring', tpl.id));
        const q = query(txCol(), where('recurringId', '==', tpl.id));
        const snap = await getDocs(q);
        for (const d of snap.docs) await deleteDoc(d.ref);
        await openRecurringModal();
        await loadMonth();
      });

      div.appendChild(dot);
      div.appendChild(info);
      div.appendChild(amount);
      div.appendChild(delBtn);
      list.appendChild(div);
    });
  }

  document.getElementById('recurring-modal-overlay').classList.remove('hidden');
}
