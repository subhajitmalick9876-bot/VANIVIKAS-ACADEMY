const CLASSES = [
  'Class I', 'Class II', 'Class III', 'Class IV', 'Class V', 'Class VI',
  'Class VII', 'Class VIII', 'Class IX', 'Class X', 'Class XI', 'Class XII', 'Other'
];

const state = {
  currentView: 'dashboard',
  selectedYear: new Date().getFullYear(),
  students: [],
  fees: [],
  payments: [],
  attendance: [],
  remarks: [],
  config: {
    currency: '₹',
    currencyCode: 'INR ',
    adminName: 'Administrator',
    academyPhone: '',
    academyAddress: ''
  },
  editingStudentId: null,
  activeReceipt: null
};

function $(id) { return document.getElementById(id); }

function toast(message, isError = false) {
  const container = $('toastContainer');
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function fmtMoney(val) {
  return `${state.config.currency}${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

async function hashPassword(plain) {
  if (window.crypto && window.crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(plain));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return btoa(plain);
}

document.addEventListener('DOMContentLoaded', async () => {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  updateOnlineStatus();
  window.addEventListener('online', updateOnlineStatus);
  window.addEventListener('offline', updateOnlineStatus);

  await academyDB.init();
  await initSecurityGate();
  populateStaticDropdowns();
  bindEvents();
});

function updateOnlineStatus() {
  const dot = $('netDot');
  const lbl = $('netLabel');
  if (!dot || !lbl) return;
  if (navigator.onLine) {
    dot.classList.remove('offline');
    lbl.textContent = 'Offline Ready (Online)';
  } else {
    dot.classList.add('offline');
    lbl.textContent = 'Offline Mode Active';
  }
}

async function initSecurityGate() {
  const savedHash = await academyDB.getSetting('adminPasswordHash', null);
  const authScreen = $('authScreen');
  const setupBox = $('authSetupBox');
  const loginBox = $('authLoginBox');

  if (!savedHash) {
    setupBox.style.display = 'block';
    loginBox.style.display = 'none';
  } else {
    setupBox.style.display = 'none';
    loginBox.style.display = 'block';
  }

  $('setupPasswordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const p1 = $('newAdminPass').value.trim();
    const p2 = $('confirmAdminPass').value.trim();
    if (p1.length < 4) return toast('Password must be at least 4 characters.', true);
    if (p1 !== p2) return toast('Passwords do not match.', true);

    const hash = await hashPassword(p1);
    await academyDB.setSetting('adminPasswordHash', hash);
    authScreen.classList.add('hidden');
    await bootApplication();
    toast('Administrator password configured securely.');
  });

  $('loginPasswordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const entered = $('loginAdminPass').value.trim();
    const hash = await hashPassword(entered);
    const stored = await academyDB.getSetting('adminPasswordHash', '');
    if (hash === stored) {
      $('loginAdminPass').value = '';
      authScreen.classList.add('hidden');
      await bootApplication();
    } else {
      toast('Incorrect Administrator Password.', true);
    }
  });
}

async function bootApplication() {
  const savedConfig = await academyDB.getSetting('academyConfig', null);
  if (savedConfig) state.config = { ...state.config, ...savedConfig };

  await reloadAllData();
  checkBackupReminder();
  switchView('dashboard');
}

async function reloadAllData() {
  const [students, fees, payments, attendance, remarks] = await Promise.all([
    academyDB.getAll('students'),
    academyDB.getAll('fees'),
    academyDB.getAll('payments'),
    academyDB.getAll('attendance'),
    academyDB.getAll('remarks')
  ]);

  state.students = students.sort((a, b) => a.id.localeCompare(b.id));
  state.fees = fees;
  state.payments = payments.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  state.attendance = attendance;
  state.remarks = remarks.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  for (const st of state.students) {
    await academyDB.ensureStudentYearLedger(st, state.selectedYear);
  }
  state.fees = await academyDB.getAll('fees');
}

function checkBackupReminder() {
  academyDB.getSetting('lastBackupAt', null).then((last) => {
    const alertEl = $('backupReminderBanner');
    if (!alertEl) return;
    if (!last) {
      alertEl.style.display = 'flex';
      $('backupReminderText').textContent =
        'Backup Reminder: You have not downloaded a database backup yet. Download a backup file to keep student records safe.';
      return;
    }
    const days = (Date.now() - new Date(last).getTime()) / (1000 * 60 * 60 * 24);
    if (days >= 7) {
      alertEl.style.display = 'flex';
      $('backupReminderText').textContent =
        `Backup Reminder: Last backup was ${Math.floor(days)} days ago. Please download a fresh backup.`;
    } else {
      alertEl.style.display = 'none';
    }
  });
}

function populateStaticDropdowns() {
  const classSelectors = ['regClass', 'filterStudentClass', 'attClassFilter'];
  classSelectors.forEach((id) => {
    const el = $(id);
    if (!el) return;
    const keepFirst = id !== 'regClass';
    el.innerHTML = keepFirst ? '<option value="">All Classes</option>' : '';
    CLASSES.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      el.appendChild(opt);
    });
  });

  const curYear = new Date().getFullYear();
  const years = [curYear - 2, curYear - 1, curYear, curYear + 1];
  ['globalYearSelect', 'payYear', 'ledgerYearSelect', 'reportYearSelect'].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.innerHTML = '';
    years.forEach((y) => {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y;
      if (y === state.selectedYear) opt.selected = true;
      el.appendChild(opt);
    });
  });

  const payMonth = $('payMonth');
  if (payMonth) {
    payMonth.innerHTML = '';
    MONTHS.forEach((m, i) => {
      const opt = document.createElement('option');
      opt.value = i;
      opt.textContent = m;
      if (i === new Date().getMonth()) opt.selected = true;
      payMonth.appendChild(opt);
    });
  }

  if ($('regAdmissionDate')) $('regAdmissionDate').value = todayISO();
  if ($('payDate')) $('payDate').value = todayISO();
  if ($('attDate')) $('attDate').value = todayISO();
  if ($('remarkDate')) $('remarkDate').value = todayISO();
}

function switchView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll('.view-section').forEach((sec) => sec.classList.remove('active'));
  const target = $(`view-${viewName}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  const titles = {
    dashboard: ['Dashboard', 'Academy Overview & Live Fee Analytics'],
    'add-student': ['Add New Student', 'Student Registration & Admission Form'],
    students: ['All Students', 'Search, Filter, Edit & Manage Student Profiles'],
    'monthly-fees': ['Monthly Fees', '12-Month Individual Tuition Fee Register'],
    'collect-fee': ['Payment Collection', 'Record Tuition Fee Payments & Generate Receipts'],
    receipts: ['Payment Receipts', 'Complete Receipt History, PDF, Print & WhatsApp'],
    attendance: ['Attendance', 'Daily Student Attendance Register'],
    remarks: ['Academic Remarks', 'Student Progress Notes & Teacher Remarks'],
    reports: ['Financial Reports', 'Daily, Monthly, Annual, Class-wise & Pending Reports'],
    backup: ['Backup & Restore', 'Export Complete Database & Transfer Across Devices'],
    settings: ['Settings', 'Academy Profile, Currency & Security Password'],
    about: ['About VANIVIKAS ACADEMY', 'Mission, Philosophy & System Information']
  };

  if (titles[viewName]) {
    $('topbarTitle').textContent = titles[viewName][0];
    $('topbarSubtitle').textContent = titles[viewName][1];
  }

  $('sidebar').classList.remove('open');
  $('sidebarBackdrop').classList.remove('open');

  renderCurrentView();
}

async function renderCurrentView() {
  switch (state.currentView) {
    case 'dashboard': renderDashboard(); break;
    case 'add-student': prepareStudentForm(); break;
    case 'students': renderStudentsTable(); break;
    case 'monthly-fees': await renderMonthlyFeeRegister(); break;
    case 'collect-fee': renderPaymentCollectionForm(); break;
    case 'receipts': renderReceiptsTable(); break;
    case 'attendance': renderAttendanceSection(); break;
    case 'remarks': renderRemarksSection(); break;
    case 'reports': renderReportsSection(); break;
    case 'backup': renderBackupSection(); break;
    case 'settings': renderSettingsSection(); break;
  }
}

function renderDashboard() {
  const activeStudents = state.students.filter((s) => s.status === 'ACTIVE');
  const inactiveStudents = state.students.filter((s) => s.status !== 'ACTIVE');

  const curMonth = new Date().getMonth();
  const curYear = Number(state.selectedYear);

  const monthFees = state.fees.filter(
    (f) => Number(f.year) === curYear && Number(f.monthIndex) === curMonth
  );

  const expectedMonthly = activeStudents.reduce((sum, s) => sum + Number(s.monthlyFee || 0), 0);
  const yearFees = state.fees.filter((f) => Number(f.year) === curYear);
  const totalCollectedYear = yearFees.reduce((sum, f) => sum + Number(f.amountPaid || 0), 0);
  const totalPendingYear = yearFees.reduce((sum, f) => sum + Number(f.remainingBalance || 0), 0);

  const today = todayISO();
  const todaysCollection = state.payments
    .filter((p) => p.paymentDate === today)
    .reduce((sum, p) => sum + Number(p.amountReceived || 0), 0);

  $('statTotalStudents').textContent = state.students.length;
  $('statActiveStudents').textContent = activeStudents.length;
  $('statInactiveStudents').textContent = inactiveStudents.length;
  $('statExpectedMonthly').textContent = fmtMoney(expectedMonthly);
  $('statCollectedTotal').textContent = fmtMoney(totalCollectedYear);
  $('statPendingTotal').textContent = fmtMoney(totalPendingYear);
  $('statTodayCollection').textContent = fmtMoney(todaysCollection);

  const tbody = $('recentPaymentsBody');
  const recent = state.payments.slice(0, 8);
  if (recent.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#64748B;">No fee payments recorded yet.</td></tr>';
  } else {
    tbody.innerHTML = recent
      .map(
        (p) => `
      <tr>
        <td><strong>${p.receiptNo}</strong></td>
        <td>${p.studentName} <small style="color:#64748B;">(${p.studentId})</small></td>
        <td>${p.monthName} ${p.year}</td>
        <td><strong>${fmtMoney(p.amountReceived)}</strong></td>
        <td>${p.paymentDate}</td>
        <td><button class="btn btn-outline btn-sm" onclick="openReceiptModal('${p.receiptNo}')">Receipt</button></td>
      </tr>`
      )
      .join('');
  }

  const shortMonths = MONTHS.map((m) => m.slice(0, 3));
  const collectedByMonth = MONTHS.map((_, idx) =>
    yearFees.filter((f) => f.monthIndex === idx).reduce((s, f) => s + Number(f.amountPaid || 0), 0)
  );
  const expectedByMonth = MONTHS.map((_, idx) =>
    yearFees.filter((f) => f.monthIndex === idx).reduce((s, f) => s + Number(f.monthlyFee || 0), 0)
  );

  AcademyCharts.drawMonthlyBarChart(
    $('monthlyIncomeChart'),
    shortMonths,
    collectedByMonth,
    expectedByMonth,
    state.config.currency
  );

  const paidCount = monthFees.filter((f) => f.status === 'PAID').length;
  const partialCount = monthFees.filter((f) => f.status === 'PARTIALLY PAID').length;
  const unpaidCount = monthFees.filter((f) => f.status === 'UNPAID').length;
  AcademyCharts.drawStatusDonutChart($('feeStatusDonutChart'), paidCount, partialCount, unpaidCount);
}

function generateNextStudentId() {
  const yearShort = String(new Date().getFullYear()).slice(-2);
  let maxNum = 0;
  state.students.forEach((s) => {
    const match = String(s.id).match(/(\d+)$/);
    if (match) maxNum = Math.max(maxNum, parseInt(match[1], 10));
  });
  return `VVA${yearShort}${String(maxNum + 1).padStart(3, '0')}`;
}

function prepareStudentForm() {
  if (!state.editingStudentId) {
    $('studentFormTitle').textContent = 'New Student Registration';
    $('studentRegistrationForm').reset();
    $('regStudentId').value = generateNextStudentId();
    $('regAdmissionDate').value = todayISO();
    $('regStatus').value = 'ACTIVE';
    $('saveStudentBtn').textContent = 'Register Student';
  }
}

function startEditStudent(studentId) {
  const st = state.students.find((s) => s.id === studentId);
  if (!st) return;
  state.editingStudentId = studentId;
  switchView('add-student');
  $('studentFormTitle').textContent = `Edit Student: ${st.fullName}`;
  $('regStudentId').value = st.id;
  $('regFullName').value = st.fullName;
  $('regFatherName').value = st.fatherName;
  $('regMotherName').value = st.motherName;
  $('regGender').value = st.gender || '';
  $('regMobile').value = st.mobile;
  $('regClass').value = st.studentClass;
  $('regSubjects').value = st.subjects;
  $('regAdmissionDate').value = st.admissionDate;
  $('regMonthlyFee').value = st.monthlyFee;
  $('regStatus').value = st.status || 'ACTIVE';
  $('regNotes').value = st.personalNotes || '';
  $('saveStudentBtn').textContent = 'Update Student Record';
}

function renderStudentsTable() {
  const q = ($('searchStudentInput').value || '').toLowerCase().trim();
  const cls = $('filterStudentClass').value;
  const stFilter = $('filterStudentStatus').value;
  const feeFilter = $('filterStudentFeeStatus').value;
  const curMonth = new Date().getMonth();

  const filtered = state.students.filter((st) => {
    const matchesSearch =
      !q ||
      st.fullName.toLowerCase().includes(q) ||
      st.id.toLowerCase().includes(q) ||
      st.mobile.toLowerCase().includes(q) ||
      st.studentClass.toLowerCase().includes(q);

    const matchesClass = !cls || st.studentClass === cls;
    const matchesStatus = !stFilter || st.status === stFilter;

    let matchesFee = true;
    if (feeFilter) {
      const mRec = state.fees.find(
        (f) => f.studentId === st.id && Number(f.year) === Number(state.selectedYear) && f.monthIndex === curMonth
      );
      const currentStatus = mRec ? mRec.status : 'UNPAID';
      matchesFee = currentStatus === feeFilter;
    }

    return matchesSearch && matchesClass && matchesStatus && matchesFee;
  });

  const tbody = $('studentsTableBody');
  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#64748B;">No matching students found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((st) => {
      const stYearFees = state.fees.filter(
        (f) => f.studentId === st.id && Number(f.year) === Number(state.selectedYear)
      );
      const totalDue = stYearFees.reduce((s, f) => s + Number(f.remainingBalance || 0), 0);
      const badgeCls = st.status === 'ACTIVE' ? 'badge-active' : 'badge-inactive';

      return `
      <tr>
        <td><strong>${st.id}</strong></td>
        <td>
          <strong>${st.fullName}</strong><br>
          <small style="color:#64748B;">Guardian: ${st.fatherName}</small>
        </td>
        <td><span class="badge badge-navy">${st.studentClass}</span></td>
        <td>${st.mobile}</td>
        <td>${fmtMoney(st.monthlyFee)}</td>
        <td><strong style="color:${totalDue > 0 ? '#991B1B' : '#166534'};">${fmtMoney(totalDue)}</strong></td>
        <td><span class="badge ${badgeCls}">${st.status}</span></td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" onclick="openStudentProfile('${st.id}')">Profile</button>
            <button class="btn btn-gold btn-sm" onclick="quickCollectForStudent('${st.id}')">Pay Fee</button>
            <button class="btn btn-outline btn-sm" onclick="startEditStudent('${st.id}')">Edit</button>
            <button class="btn btn-outline btn-sm" onclick="toggleStudentStatus('${st.id}')">${st.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button>
            <button class="btn btn-danger btn-sm" onclick="confirmDeleteStudent('${st.id}')">Delete</button>
          </div>
        </td>
      </tr>`;
    })
    .join('');
}

async function toggleStudentStatus(studentId) {
  const st = state.students.find((s) => s.id === studentId);
  if (!st) return;
  st.status = st.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
  await academyDB.put('students', st);
  await reloadAllData();
  renderStudentsTable();
  toast(`${st.fullName} marked as ${st.status}.`);
}

async function confirmDeleteStudent(studentId) {
  const st = state.students.find((s) => s.id === studentId);
  if (!st) return;
  const ok = confirm(
    `CRITICAL CONFIRMATION:\n\nAre you sure you want to permanently delete student "${st.fullName}" (${st.id}) and their fee ledger? This cannot be undone.`
  );
  if (!ok) return;
  await academyDB.deleteStudentCascade(studentId);
  await reloadAllData();
  renderStudentsTable();
  toast(`Student ${st.fullName} deleted.`);
}

function openStudentProfile(studentId) {
  const st = state.students.find((s) => s.id === studentId);
  if (!st) return;

  const yearFees = state.fees
    .filter((f) => f.studentId === studentId && Number(f.year) === Number(state.selectedYear))
    .sort((a, b) => a.monthIndex - b.monthIndex);

  const studentPayments = state.payments.filter((p) => p.studentId === studentId);
  const studentRemarks = state.remarks.filter((r) => r.studentId === studentId);

  const totalPaid = yearFees.reduce((s, f) => s + Number(f.amountPaid || 0), 0);
  const totalOutstanding = yearFees.reduce((s, f) => s + Number(f.remainingBalance || 0), 0);

  $('profileModalTitle').textContent = `${st.fullName} — Digital Student Profile (${st.id})`;
  $('profileModalBody').innerHTML = `
    <div class="grid-3" style="margin-bottom:16px;">
      <div class="stat-card">
        <div class="stat-label">Monthly Tuition Fee</div>
        <div class="stat-value" style="font-size:1.25rem;">${fmtMoney(st.monthlyFee)}</div>
      </div>
      <div class="stat-card success">
        <div class="stat-label">Total Paid (${state.selectedYear})</div>
        <div class="stat-value" style="font-size:1.25rem;color:#166534;">${fmtMoney(totalPaid)}</div>
      </div>
      <div class="stat-card danger">
        <div class="stat-label">Total Outstanding (${state.selectedYear})</div>
        <div class="stat-value" style="font-size:1.25rem;color:#991B1B;">${fmtMoney(totalOutstanding)}</div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:16px;">
      <div style="background:#F8FAFC;padding:14px;border-radius:10px;border:1px solid #E2E8F0;">
        <h4 style="color:#0B192C;margin-bottom:8px;">Personal & Guardian Details</h4>
        <p><strong>Student ID:</strong> ${st.id}</p>
        <p><strong>Full Name:</strong> ${st.fullName}</p>
        <p><strong>Father's Name:</strong> ${st.fatherName}</p>
        <p><strong>Mother's Name:</strong> ${st.motherName}</p>
        <p><strong>Gender:</strong> ${st.gender || 'Not specified'}</p>
        <p><strong>Mobile:</strong> ${st.mobile}</p>
      </div>
      <div style="background:#F8FAFC;padding:14px;border-radius:10px;border:1px solid #E2E8F0;">
        <h4 style="color:#0B192C;margin-bottom:8px;">Academic Details</h4>
        <p><strong>Class:</strong> ${st.studentClass}</p>
        <p><strong>Subjects Enrolled:</strong> ${st.subjects}</p>
        <p><strong>Admission Date:</strong> ${st.admissionDate}</p>
        <p><strong>Status:</strong> <span class="badge ${st.status === 'ACTIVE' ? 'badge-active' : 'badge-inactive'}">${st.status}</span></p>
      </div>
    </div>

    <div style="margin-bottom:16px;">
      <label for="profilePersonalNotes"><strong>Dedicated Personal Notes & Writing Space</strong></label>
      <textarea id="profilePersonalNotes" placeholder="Write private tutor notes, learning goals, parent feedback...">${st.personalNotes || ''}</textarea>
      <button class="btn btn-primary btn-sm" style="margin-top:8px;" onclick="saveProfileNotes('${st.id}')">Save Personal Notes</button>
    </div>

    <h4 style="color:#0B192C;margin-bottom:8px;">12-Month Fee Ledger (${state.selectedYear})</h4>
    <div class="table-responsive" style="margin-bottom:16px;">
      <table>
        <thead>
          <tr><th>Month</th><th>Fee</th><th>Paid</th><th>Balance</th><th>Status</th><th>Date</th></tr>
        </thead>
        <tbody>
          ${yearFees
            .map((f) => {
              const bCls = f.status === 'PAID' ? 'badge-paid' : f.status === 'PARTIALLY PAID' ? 'badge-partial' : 'badge-unpaid';
              return `<tr>
                <td><strong>${f.monthName}</strong></td>
                <td>${fmtMoney(f.monthlyFee)}</td>
                <td>${fmtMoney(f.amountPaid)}</td>
                <td>${fmtMoney(f.remainingBalance)}</td>
                <td><span class="badge ${bCls}">${f.status}</span></td>
                <td>${f.lastPaymentDate || '-'}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>

    <h4 style="color:#0B192C;margin-bottom:8px;">Payment Receipt History (${studentPayments.length})</h4>
    <div class="table-responsive" style="margin-bottom:16px;">
      <table>
        <thead><tr><th>Receipt No</th><th>Month</th><th>Received</th><th>Method</th><th>Date</th><th>Action</th></tr></thead>
        <tbody>
          ${
            studentPayments.length === 0
              ? '<tr><td colspan="6" style="text-align:center;color:#64748B;">No receipts yet.</td></tr>'
              : studentPayments
                  .map(
                    (p) => `<tr>
                    <td><strong>${p.receiptNo}</strong></td>
                    <td>${p.monthName} ${p.year}</td>
                    <td>${fmtMoney(p.amountReceived)}</td>
                    <td>${p.paymentMethod}</td>
                    <td>${p.paymentDate}</td>
                    <td><button class="btn btn-outline btn-sm" onclick="openReceiptModal('${p.receiptNo}')">View</button></td>
                  </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
    </div>

    <h4 style="color:#0B192C;margin-bottom:8px;">Teacher's Academic Remarks</h4>
    <div>
      ${
        studentRemarks.length === 0
          ? '<p style="color:#64748B;font-size:0.86rem;">No academic remarks added yet.</p>'
          : studentRemarks
              .map(
                (r) => `<div style="padding:8px 12px;border-left:3px solid #D4AF37;background:#FCF8E8;margin-bottom:8px;border-radius:6px;">
                <strong>${r.date} — ${r.subject || 'General'}</strong><br>${r.note}
              </div>`
              )
              .join('')
      }
    </div>
  `;

  $('studentProfileModal').classList.add('open');
}

async function saveProfileNotes(studentId) {
  const st = state.students.find((s) => s.id === studentId);
  if (!st) return;
  st.personalNotes = $('profilePersonalNotes').value;
  await academyDB.put('students', st);
  toast('Personal notes saved to student profile.');
}

async function renderMonthlyFeeRegister() {
  const select = $('feeLedgerStudentSelect');
  const year = Number($('ledgerYearSelect').value || state.selectedYear);

  if (state.students.length === 0) {
    $('monthlyLedgerBody').innerHTML =
      '<tr><td colspan="8" style="text-align:center;color:#64748B;">Register a student first to view their 12-month fee register.</td></tr>';
    return;
  }

  const prevVal = select.value;
  select.innerHTML = state.students
    .map((s) => `<option value="${s.id}">${s.fullName} (${s.id} - ${s.studentClass})</option>`)
    .join('');
  if (prevVal && state.students.some((s) => s.id === prevVal)) {
    select.value = prevVal;
  }

  const student = state.students.find((s) => s.id === select.value) || state.students[0];
  const ledger = await academyDB.ensureStudentYearLedger(student, year);

  const annualTotal = ledger.reduce((s, f) => s + Number(f.monthlyFee || 0), 0);
  const annualPaid = ledger.reduce((s, f) => s + Number(f.amountPaid || 0), 0);
  const annualBalance = ledger.reduce((s, f) => s + Number(f.remainingBalance || 0), 0);

  $('ledgerAnnualTotal').textContent = fmtMoney(annualTotal);
  $('ledgerAnnualPaid').textContent = fmtMoney(annualPaid);
  $('ledgerAnnualBalance').textContent = fmtMoney(annualBalance);

  $('monthlyLedgerBody').innerHTML = ledger
    .map((row) => {
      const bCls =
        row.status === 'PAID'
          ? 'badge-paid'
          : row.status === 'PARTIALLY PAID'
          ? 'badge-partial'
          : 'badge-unpaid';
      return `
      <tr>
        <td><strong>${row.monthName} ${row.year}</strong></td>
        <td>${fmtMoney(row.monthlyFee)}</td>
        <td style="color:#166534;font-weight:700;">${fmtMoney(row.amountPaid)}</td>
        <td style="color:${row.remainingBalance > 0 ? '#991B1B' : '#166534'};font-weight:700;">${fmtMoney(row.remainingBalance)}</td>
        <td><span class="badge ${bCls}">${row.status}</span></td>
        <td>${row.lastPaymentDate || '-'}</td>
        <td>${row.lastPaymentMethod || '-'}</td>
        <td>
          <button class="btn btn-gold btn-sm" onclick="jumpToCollectFee('${student.id}', ${row.year}, ${row.monthIndex})">
            Record Payment
          </button>
        </td>
      </tr>`;
    })
    .join('');
}

function jumpToCollectFee(studentId, year, monthIndex) {
  switchView('collect-fee');
  $('payStudentSelect').value = studentId;
  $('payYear').value = year;
  $('payMonth').value = monthIndex;
  updatePaymentFormBalancePreview();
}

function quickCollectForStudent(studentId) {
  jumpToCollectFee(studentId, state.selectedYear, new Date().getMonth());
}

function renderPaymentCollectionForm() {
  const select = $('payStudentSelect');
  const prev = select.value;
  select.innerHTML = state.students
    .map((s) => `<option value="${s.id}">${s.fullName} (${s.id} - ${s.studentClass})</option>`)
    .join('');
  if (prev && state.students.some((s) => s.id === prev)) select.value = prev;
  updatePaymentFormBalancePreview();
}

async function updatePaymentFormBalancePreview() {
  const studentId = $('payStudentSelect').value;
  const year = Number($('payYear').value);
  const monthIndex = Number($('payMonth').value);
  const student = state.students.find((s) => s.id === studentId);
  if (!student) return;

  const ledger = await academyDB.ensureStudentYearLedger(student, year);
  const feeRec = ledger[monthIndex];
  $('payMonthlyFee').value = feeRec.monthlyFee;
  $('payAlreadyPaid').value = feeRec.amountPaid;
  $('payCurrentDue').value = feeRec.remainingBalance;
  if (!$('payAmountReceived').value) {
    $('payAmountReceived').value = feeRec.remainingBalance > 0 ? feeRec.remainingBalance : feeRec.monthlyFee;
  }
}

function renderReceiptsTable() {
  const q = ($('searchReceiptInput').value || '').toLowerCase().trim();
  const list = state.payments.filter(
    (p) =>
      !q ||
      p.receiptNo.toLowerCase().includes(q) ||
      p.studentName.toLowerCase().includes(q) ||
      p.studentId.toLowerCase().includes(q)
  );

  const tbody = $('receiptsTableBody');
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#64748B;">No payment receipts found.</td></tr>';
    return;
  }

  tbody.innerHTML = list
    .map(
      (p) => `
    <tr>
      <td><strong>${p.receiptNo}</strong></td>
      <td>${p.studentName} <small>(${p.studentId})</small></td>
      <td>${p.studentClass}</td>
      <td>${p.monthName} ${p.year}</td>
      <td><strong style="color:#166534;">${fmtMoney(p.amountReceived)}</strong></td>
      <td>${fmtMoney(p.remainingBalance)}</td>
      <td>${p.paymentDate} (${p.paymentMethod})</td>
      <td>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" onclick="openReceiptModal('${p.receiptNo}')">View / Print</button>
          <button class="btn btn-outline btn-sm" onclick="downloadReceiptByNo('${p.receiptNo}')">PDF</button>
          <button class="btn btn-whatsapp btn-sm" onclick="shareReceiptWhatsApp('${p.receiptNo}')">WhatsApp</button>
        </div>
      </td>
    </tr>`
    )
    .join('');
}

function openReceiptModal(receiptNo) {
  const p = state.payments.find((x) => x.receiptNo === receiptNo);
  if (!p) return;
  state.activeReceipt = p;

  $('receiptPreviewContainer').innerHTML = `
    <div id="printArea" class="receipt-paper">
      <div class="receipt-top">
        <h2>VANIVIKAS ACADEMY</h2>
        <div class="sub">Student & Tuition Fee Management System</div>
        <div class="tag">LEARN NOT JUST FOR MARKS BUT FOR LIFE.</div>
      </div>

      <div class="receipt-meta">
        <span>Receipt No: <strong>${p.receiptNo}</strong></span>
        <span>Date: <strong>${p.paymentDate}</strong></span>
      </div>

      <table class="receipt-table">
        <tr><td class="lbl">Student ID</td><td><strong>${p.studentId}</strong></td></tr>
        <tr><td class="lbl">Student Name</td><td><strong>${p.studentName}</strong></td></tr>
        <tr><td class="lbl">Father's Name</td><td>${p.fatherName}</td></tr>
        <tr><td class="lbl">Class</td><td>${p.studentClass}</td></tr>
        <tr><td class="lbl">Payment Month & Year</td><td><strong>${p.monthName} ${p.year}</strong></td></tr>
        <tr><td class="lbl">Monthly Tuition Fee</td><td>${fmtMoney(p.monthlyFee)}</td></tr>
        <tr><td class="lbl">Amount Received</td><td><strong style="color:#166534;font-size:1.05rem;">${fmtMoney(p.amountReceived)}</strong></td></tr>
        <tr><td class="lbl">Total Paid for Month</td><td>${fmtMoney(p.cumulativePaidForMonth)}</td></tr>
        <tr><td class="lbl">Remaining Balance</td><td><strong style="color:${p.remainingBalance > 0 ? '#991B1B' : '#166534'};">${fmtMoney(p.remainingBalance)}</strong></td></tr>
        <tr><td class="lbl">Payment Method</td><td>${p.paymentMethod}</td></tr>
        <tr><td class="lbl">Payment Status</td><td><strong>${p.statusAfterPayment}</strong></td></tr>
        ${p.remarks ? `<tr><td class="lbl">Remarks</td><td>${p.remarks}</td></tr>` : ''}
      </table>

      <div class="receipt-footer">
        <div style="font-size:0.78rem;color:#475569;">
          Generated by VANIVIKAS ACADEMY Digital Register
        </div>
        <div class="sig-box">
          <div class="sig-line">Administrator's Signature</div>
        </div>
      </div>
    </div>
  `;

  $('receiptModal').classList.add('open');
}

function downloadReceiptByNo(receiptNo) {
  const p = state.payments.find((x) => x.receiptNo === receiptNo);
  if (!p) return;
  AcademyPDF.downloadReceiptPDF(p, state.config);
}

function shareReceiptWhatsApp(receiptNo) {
  const p = state.payments.find((x) => x.receiptNo === receiptNo);
  if (!p) return;

  const msg = [
    `*VANIVIKAS ACADEMY*`,
    `_LEARN NOT JUST FOR MARKS BUT FOR LIFE._`,
    `--------------------------------`,
    `*OFFICIAL FEE RECEIPT*`,
    `Receipt No: *${p.receiptNo}*`,
    `Date: ${p.paymentDate}`,
    `Student ID: ${p.studentId}`,
    `Student Name: *${p.studentName}*`,
    `Father's Name: ${p.fatherName}`,
    `Class: ${p.studentClass}`,
    `Fee Month: *${p.monthName} ${p.year}*`,
    `Amount Received: *${fmtMoney(p.amountReceived)}*`,
    `Remaining Balance: *${fmtMoney(p.remainingBalance)}*`,
    `Payment Mode: ${p.paymentMethod}`,
    `Status: *${p.statusAfterPayment}*`,
    `--------------------------------`,
    `Thank you!`
  ].join('\n');

  const phone = String(p.mobile || '').replace(/\D/g, '');
  const formattedPhone = phone.length === 10 ? `91${phone}` : phone;
  const url = formattedPhone
    ? `https://wa.me/${formattedPhone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank');
}

function renderAttendanceSection() {
  const date = $('attDate').value || todayISO();
  const cls = $('attClassFilter').value;
  const active = state.students.filter((s) => s.status === 'ACTIVE' && (!cls || s.studentClass === cls));

  const tbody = $('attendanceTableBody');
  if (active.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748B;">No active students in this selection.</td></tr>';
    return;
  }

  tbody.innerHTML = active
    .map((st) => {
      const rec = state.attendance.find((a) => a.id === `${date}_${st.id}`);
      const status = rec ? rec.status : 'PRESENT';
      return `
      <tr>
        <td><strong>${st.id}</strong></td>
        <td>${st.fullName}</td>
        <td>${st.studentClass}</td>
        <td>
          <select class="att-status-select" data-student-id="${st.id}" style="max-width:160px;">
            <option value="PRESENT" ${status === 'PRESENT' ? 'selected' : ''}>PRESENT</option>
            <option value="ABSENT" ${status === 'ABSENT' ? 'selected' : ''}>ABSENT</option>
            <option value="LATE" ${status === 'LATE' ? 'selected' : ''}>LATE</option>
          </select>
        </td>
        <td><span class="badge ${status === 'PRESENT' ? 'badge-present' : status === 'LATE' ? 'badge-late' : 'badge-absent'}">${status}</span></td>
      </tr>`;
    })
    .join('');
}

async function saveAttendanceBatch() {
  const date = $('attDate').value || todayISO();
  const selects = document.querySelectorAll('.att-status-select');
  for (const sel of selects) {
    const studentId = sel.dataset.studentId;
    await academyDB.put('attendance', {
      id: `${date}_${studentId}`,
      date,
      studentId,
      status: sel.value
    });
  }
  await reloadAllData();
  renderAttendanceSection();
  toast(`Attendance saved for ${date}.`);
}

function renderRemarksSection() {
  const select = $('remarkStudentSelect');
  select.innerHTML = state.students
    .map((s) => `<option value="${s.id}">${s.fullName} (${s.id} - ${s.studentClass})</option>`)
    .join('');

  const tbody = $('remarksTableBody');
  if (state.remarks.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748B;">No academic remarks recorded yet.</td></tr>';
    return;
  }

  tbody.innerHTML = state.remarks
    .map(
      (r) => `
    <tr>
      <td>${r.date}</td>
      <td><strong>${r.studentName}</strong> (${r.studentId})</td>
      <td>${r.subject || 'General'}</td>
      <td>${r.note}</td>
      <td><button class="btn btn-danger btn-sm" onclick="deleteRemark(${r.id})">Delete</button></td>
    </tr>`
    )
    .join('');
}

async function deleteRemark(id) {
  await academyDB.delete('remarks', id);
  await reloadAllData();
  renderRemarksSection();
  toast('Remark removed.');
}

function getReportDataset(type) {
  const year = Number($('reportYearSelect').value || state.selectedYear);
  const today = todayISO();
  const curMonth = new Date().getMonth();

  if (type === 'daily') {
    const rows = state.payments
      .filter((p) => p.paymentDate === today)
      .map((p) => [p.receiptNo, p.studentId, p.studentName, p.studentClass, `${p.monthName} ${p.year}`, p.amountReceived, p.paymentMethod]);
    return {
      title: `Daily Collection Report (${today})`,
      headers: ['Receipt No', 'Student ID', 'Student Name', 'Class', 'Fee Month', 'Amount Received', 'Method'],
      rows
    };
  }

  if (type === 'monthly') {
    const rows = state.payments
      .filter((p) => Number(p.year) === year && Number(p.monthIndex) === curMonth)
      .map((p) => [p.receiptNo, p.paymentDate, p.studentName, p.studentClass, p.amountReceived, p.paymentMethod]);
    return {
      title: `Monthly Collection Report (${MONTHS[curMonth]} ${year})`,
      headers: ['Receipt No', 'Date', 'Student Name', 'Class', 'Amount Received', 'Method'],
      rows
    };
  }

  if (type === 'annual') {
    const rows = MONTHS.map((m, idx) => {
      const mFees = state.fees.filter((f) => Number(f.year) === year && f.monthIndex === idx);
      const exp = mFees.reduce((s, f) => s + Number(f.monthlyFee || 0), 0);
      const col = mFees.reduce((s, f) => s + Number(f.amountPaid || 0), 0);
      const pen = mFees.reduce((s, f) => s + Number(f.remainingBalance || 0), 0);
      return [m, year, exp, col, pen];
    });
    return {
      title: `Annual Collection Report (${year})`,
      headers: ['Month', 'Year', 'Expected Fees', 'Collected Fees', 'Pending Fees'],
      rows
    };
  }

  if (type === 'student-wise') {
    const rows = state.students.map((st) => {
      const sFees = state.fees.filter((f) => f.studentId === st.id && Number(f.year) === year);
      const exp = sFees.reduce((s, f) => s + Number(f.monthlyFee || 0), 0);
      const col = sFees.reduce((s, f) => s + Number(f.amountPaid || 0), 0);
      const pen = sFees.reduce((s, f) => s + Number(f.remainingBalance || 0), 0);
      return [st.id, st.fullName, st.studentClass, exp, col, pen];
    });
    return {
      title: `Student-wise Fee Report (${year})`,
      headers: ['Student ID', 'Student Name', 'Class', 'Annual Fee', 'Total Paid', 'Outstanding'],
      rows
    };
  }

  if (type === 'outstanding') {
    const rows = state.fees
      .filter((f) => Number(f.year) === year && Number(f.remainingBalance) > 0)
      .map((f) => {
        const st = state.students.find((s) => s.id === f.studentId) || {};
        return [f.studentId, st.fullName || f.studentId, st.studentClass || '-', `${f.monthName} ${f.year}`, f.monthlyFee, f.amountPaid, f.remainingBalance, f.status];
      });
    return {
      title: `Outstanding Fee Report (${year})`,
      headers: ['Student ID', 'Student Name', 'Class', 'Month', 'Monthly Fee', 'Paid', 'Pending Balance', 'Status'],
      rows
    };
  }

  if (type === 'class-wise') {
    const rows = CLASSES.map((cls) => {
      const clsStudents = state.students.filter((s) => s.studentClass === cls);
      const ids = new Set(clsStudents.map((s) => s.id));
      const cFees = state.fees.filter((f) => Number(f.year) === year && ids.has(f.studentId));
      const col = cFees.reduce((s, f) => s + Number(f.amountPaid || 0), 0);
      const pen = cFees.reduce((s, f) => s + Number(f.remainingBalance || 0), 0);
      return [cls, clsStudents.length, col, pen];
    }).filter((r) => r[1] > 0);
    return {
      title: `Class-wise Collection Report (${year})`,
      headers: ['Class', 'Students', 'Total Collected', 'Total Pending'],
      rows
    };
  }

  const rows = state.payments.map((p) => [
    p.receiptNo, p.paymentDate, p.studentId, p.studentName, p.studentClass, `${p.monthName} ${p.year}`, p.amountReceived, p.paymentMethod
  ]);
  return {
    title: 'Complete Payment History Report',
    headers: ['Receipt No', 'Date', 'Student ID', 'Student Name', 'Class', 'Month', 'Amount Received', 'Method'],
    rows
  };
}

function renderReportsSection() {
  const type = $('reportTypeSelect').value;
  const { title, headers, rows } = getReportDataset(type);
  $('reportActiveTitle').textContent = title;
  $('reportTableHead').innerHTML = `<tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr>`;
  $('reportTableBody').innerHTML =
    rows.length === 0
      ? `<tr><td colspan="${headers.length}" style="text-align:center;color:#64748B;">No records for this report period.</td></tr>`
      : rows.map((r) => `<tr>${r.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('');
}

function exportCurrentReportCSV() {
  const type = $('reportTypeSelect').value;
  const { title, headers, rows } = getReportDataset(type);
  const csvLines = [headers.join(',')];
  rows.forEach((r) => {
    csvLines.push(r.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(','));
  });
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[^a-zA-Z0-9]+/g, '_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportCurrentReportPDF() {
  const type = $('reportTypeSelect').value;
  const { title, headers, rows } = getReportDataset(type);
  AcademyPDF.downloadReportPDF(title, headers, rows, `${title.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`);
}

function renderBackupSection() {
  $('backupStatStudents').textContent = state.students.length;
  $('backupStatPayments').textContent = state.payments.length;
  academyDB.getSetting('lastBackupAt', null).then((last) => {
    $('backupLastTimestamp').textContent = last ? new Date(last).toLocaleString() : 'Never';
  });
}

async function handleDownloadBackup() {
  const snapshot = await academyDB.exportBackup();
  const nowIso = new Date().toISOString();
  await academyDB.setSetting('lastBackupAt', nowIso);

  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `VANIVIKAS_ACADEMY_BACKUP_${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);

  checkBackupReminder();
  renderBackupSection();
  toast('Complete database backup downloaded successfully.');
}

function renderSettingsSection() {
  $('setCurrency').value = state.config.currency;
  $('setAdminName').value = state.config.adminName;
  $('setAcademyPhone').value = state.config.academyPhone;
  $('setAcademyAddress').value = state.config.academyAddress;
}

function bindEvents() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  $('menuToggleBtn').addEventListener('click', () => {
    $('sidebar').classList.toggle('open');
    $('sidebarBackdrop').classList.toggle('open');
  });

  $('sidebarBackdrop').addEventListener('click', () => {
    $('sidebar').classList.remove('open');
    $('sidebarBackdrop').classList.remove('open');
  });

  $('lockAppBtn').addEventListener('click', () => {
    $('authScreen').classList.remove('hidden');
  });

  $('globalYearSelect').addEventListener('change', async (e) => {
    state.selectedYear = Number(e.target.value);
    await reloadAllData();
    renderCurrentView();
  });

  $('studentRegistrationForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('regStudentId').value.trim();
    const studentObj = {
      id,
      fullName: $('regFullName').value.trim(),
      fatherName: $('regFatherName').value.trim(),
      motherName: $('regMotherName').value.trim(),
      gender: $('regGender').value,
      mobile: $('regMobile').value.trim(),
      studentClass: $('regClass').value,
      subjects: $('regSubjects').value.trim(),
      admissionDate: $('regAdmissionDate').value,
      monthlyFee: Number($('regMonthlyFee').value),
      status: $('regStatus').value,
      personalNotes: $('regNotes').value.trim(),
      updatedAt: new Date().toISOString()
    };

    await academyDB.put('students', studentObj);
    await academyDB.ensureStudentYearLedger(studentObj, state.selectedYear);

    const wasEdit = Boolean(state.editingStudentId);
    state.editingStudentId = null;
    await reloadAllData();
    toast(wasEdit ? 'Student details updated.' : `Student ${studentObj.fullName} registered (${id}).`);
    switchView('students');
  });

  $('cancelStudentEditBtn').addEventListener('click', () => {
    state.editingStudentId = null;
    switchView('students');
  });

  ['searchStudentInput', 'filterStudentClass', 'filterStudentStatus', 'filterStudentFeeStatus'].forEach((id) => {
    $(id).addEventListener('input', renderStudentsTable);
    $(id).addEventListener('change', renderStudentsTable);
  });

  $('feeLedgerStudentSelect').addEventListener('change', renderMonthlyFeeRegister);
  $('ledgerYearSelect').addEventListener('change', renderMonthlyFeeRegister);

  ['payStudentSelect', 'payYear', 'payMonth'].forEach((id) => {
    $(id).addEventListener('change', () => {
      $('payAmountReceived').value = '';
      updatePaymentFormBalancePreview();
    });
  });

  $('collectPaymentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const studentId = $('payStudentSelect').value;
    const student = state.students.find((s) => s.id === studentId);
    if (!student) return toast('Please select a valid student.', true);

    try {
      const { paymentTx } = await academyDB.recordPayment({
        student,
        year: Number($('payYear').value),
        monthIndex: Number($('payMonth').value),
        amountReceived: Number($('payAmountReceived').value),
        paymentDate: $('payDate').value,
        paymentMethod: $('payMethod').value,
        remarks: $('payRemarks').value.trim(),
        customMonthlyFee: Number($('payMonthlyFee').value)
      });

      $('payAmountReceived').value = '';
      $('payRemarks').value = '';
      await reloadAllData();
      updatePaymentFormBalancePreview();
      toast(`Payment recorded! Receipt: ${paymentTx.receiptNo}`);
      openReceiptModal(paymentTx.receiptNo);
    } catch (err) {
      toast(err.message || 'Error recording payment.', true);
    }
  });

  $('searchReceiptInput').addEventListener('input', renderReceiptsTable);
  $('modalPrintReceiptBtn').addEventListener('click', () => window.print());
  $('modalDownloadPdfBtn').addEventListener('click', () => {
    if (state.activeReceipt) AcademyPDF.downloadReceiptPDF(state.activeReceipt, state.config);
  });
  $('modalWhatsAppBtn').addEventListener('click', () => {
    if (state.activeReceipt) shareReceiptWhatsApp(state.activeReceipt.receiptNo);
  });

  $('attDate').addEventListener('change', renderAttendanceSection);
  $('attClassFilter').addEventListener('change', renderAttendanceSection);
  $('saveAttendanceBtn').addEventListener('click', saveAttendanceBatch);

  $('addRemarkForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const studentId = $('remarkStudentSelect').value;
    const st = state.students.find((s) => s.id === studentId);
    if (!st) return;

    await academyDB.put('remarks', {
      studentId: st.id,
      studentName: st.fullName,
      date: $('remarkDate').value || todayISO(),
      subject: $('remarkSubject').value.trim(),
      note: $('remarkNote').value.trim()
    });

    $('remarkSubject').value = '';
    $('remarkNote').value = '';
    await reloadAllData();
    renderRemarksSection();
    toast('Academic remark saved.');
  });

  $('reportTypeSelect').addEventListener('change', renderReportsSection);
  $('reportYearSelect').addEventListener('change', renderReportsSection);
  $('exportReportCsvBtn').addEventListener('click', exportCurrentReportCSV);
  $('exportReportPdfBtn').addEventListener('click', exportCurrentReportPDF);

  $('downloadBackupBtn').addEventListener('click', handleDownloadBackup);
  $('heroBackupBtn').addEventListener('click', handleDownloadBackup);

  $('restoreBackupInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const ok = confirm(
      'RESTORE DATABASE CONFIRMATION:\n\nRestoring from a backup file will replace current records on this device with the backup data. Continue?'
    );
    if (!ok) {
      e.target.value = '';
      return;
    }

    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await academyDB.restoreBackup(json);
      await reloadAllData();
      renderCurrentView();
      toast('Database restored successfully from backup!');
    } catch (err) {
      toast('Failed to restore backup: ' + err.message, true);
    }
    e.target.value = '';
  });

  $('academySettingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const cur = $('setCurrency').value.trim() || '₹';
    state.config = {
      currency: cur,
      currencyCode: cur === '₹' ? 'INR ' : cur + ' ',
      adminName: $('setAdminName').value.trim() || 'Administrator',
      academyPhone: $('setAcademyPhone').value.trim(),
      academyAddress: $('setAcademyAddress').value.trim()
    };
    await academyDB.setSetting('academyConfig', state.config);
    toast('Academy settings saved.');
  });

  $('changePasswordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const oldPass = $('oldAdminPass').value.trim();
    const newPass = $('updatedAdminPass').value.trim();
    const oldHash = await hashPassword(oldPass);
    const stored = await academyDB.getSetting('adminPasswordHash', '');
    if (oldHash !== stored) return toast('Current password is incorrect.', true);
    if (newPass.length < 4) return toast('New password must be at least 4 characters.', true);

    await academyDB.setSetting('adminPasswordHash', await hashPassword(newPass));
    $('changePasswordForm').reset();
    toast('Administrator password updated.');
  });
}