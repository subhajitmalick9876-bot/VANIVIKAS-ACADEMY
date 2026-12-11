const DB_NAME = 'VanivikasAcademyDB';
const DB_VERSION = 1;

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

class AcademyDB {
  constructor() {
    this.db = null;
  }

  async init() {
    if (this.db) return this.db;
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        if (!db.objectStoreNames.contains('students')) {
          const store = db.createObjectStore('students', { keyPath: 'id' });
          store.createIndex('name', 'fullName', { unique: false });
          store.createIndex('class', 'studentClass', { unique: false });
          store.createIndex('status', 'status', { unique: false });
        }

        if (!db.objectStoreNames.contains('fees')) {
          const store = db.createObjectStore('fees', { keyPath: 'id' });
          store.createIndex('studentId', 'studentId', { unique: false });
          store.createIndex('year', 'year', { unique: false });
          store.createIndex('status', 'status', { unique: false });
        }

        if (!db.objectStoreNames.contains('payments')) {
          const store = db.createObjectStore('payments', { keyPath: 'receiptNo' });
          store.createIndex('studentId', 'studentId', { unique: false });
          store.createIndex('paymentDate', 'paymentDate', { unique: false });
          store.createIndex('year', 'year', { unique: false });
        }

        if (!db.objectStoreNames.contains('attendance')) {
          const store = db.createObjectStore('attendance', { keyPath: 'id' });
          store.createIndex('date', 'date', { unique: false });
          store.createIndex('studentId', 'studentId', { unique: false });
        }

        if (!db.objectStoreNames.contains('remarks')) {
          const store = db.createObjectStore('remarks', { keyPath: 'id', autoIncrement: true });
          store.createIndex('studentId', 'studentId', { unique: false });
        }

        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
      };

      request.onsuccess = (event) => {
        this.db = event.target.result;
        resolve(this.db);
      };
      request.onerror = (event) => reject(event.target.error);
    });
  }

  async getAll(storeName) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async get(storeName, key) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async put(storeName, item) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).put(item);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async delete(storeName, key) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async clearStore(storeName) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async getSetting(key, defaultValue = null) {
    const record = await this.get('settings', key);
    return record ? record.value : defaultValue;
  }

  async setSetting(key, value) {
    return this.put('settings', { key, value });
  }

  async ensureStudentYearLedger(student, year) {
    const existingAll = await this.getAll('fees');
    const studentYearFees = existingAll.filter(
      (f) => f.studentId === student.id && Number(f.year) === Number(year)
    );

    const mapByMonth = {};
    studentYearFees.forEach((f) => { mapByMonth[f.monthIndex] = f; });

    const result = [];
    for (let m = 0; m < 12; m++) {
      if (mapByMonth[m]) {
        result.push(mapByMonth[m]);
      } else {
        const feeAmount = Number(student.monthlyFee) || 0;
        const entry = {
          id: `${student.id}_${year}_${m}`,
          studentId: student.id,
          year: Number(year),
          monthIndex: m,
          monthName: MONTHS[m],
          monthlyFee: feeAmount,
          amountPaid: 0,
          remainingBalance: feeAmount,
          status: 'UNPAID',
          lastPaymentDate: '',
          lastPaymentMethod: '',
          remarks: ''
        };
        await this.put('fees', entry);
        result.push(entry);
      }
    }
    return result.sort((a, b) => a.monthIndex - b.monthIndex);
  }

  async recordPayment({
    student,
    year,
    monthIndex,
    amountReceived,
    paymentDate,
    paymentMethod,
    remarks,
    customMonthlyFee
  }) {
    await this.ensureStudentYearLedger(student, year);
    const feeId = `${student.id}_${year}_${monthIndex}`;
    const feeRecord = await this.get('fees', feeId);

    const effectiveMonthlyFee =
      customMonthlyFee !== undefined && customMonthlyFee !== null && customMonthlyFee !== ''
        ? Number(customMonthlyFee)
        : Number(feeRecord.monthlyFee);

    const paidNow = Number(amountReceived);
    if (isNaN(paidNow) || paidNow <= 0) {
      throw new Error('Amount received must be greater than zero.');
    }

    const newTotalPaid = Number(feeRecord.amountPaid || 0) + paidNow;
    const newRemaining = Math.max(0, effectiveMonthlyFee - newTotalPaid);

    let newStatus = 'UNPAID';
    if (newTotalPaid >= effectiveMonthlyFee && effectiveMonthlyFee > 0) {
      newStatus = 'PAID';
    } else if (newTotalPaid > 0) {
      newStatus = 'PARTIALLY PAID';
    }

    const updatedFee = {
      ...feeRecord,
      monthlyFee: effectiveMonthlyFee,
      amountPaid: newTotalPaid,
      remainingBalance: newRemaining,
      status: newStatus,
      lastPaymentDate: paymentDate,
      lastPaymentMethod: paymentMethod,
      remarks: remarks || feeRecord.remarks || ''
    };
    await this.put('fees', updatedFee);

    const allPayments = await this.getAll('payments');
    const receiptSeq = String(allPayments.length + 1).padStart(4, '0');
    const yearShort = String(year).slice(-2);
    const receiptNo = `VVA-${yearShort}-${receiptSeq}-${Date.now().toString().slice(-3)}`;

    const paymentTx = {
      receiptNo,
      studentId: student.id,
      studentName: student.fullName,
      fatherName: student.fatherName,
      studentClass: student.studentClass,
      mobile: student.mobile,
      year: Number(year),
      monthIndex: Number(monthIndex),
      monthName: MONTHS[monthIndex],
      monthlyFee: effectiveMonthlyFee,
      amountReceived: paidNow,
      cumulativePaidForMonth: newTotalPaid,
      remainingBalance: newRemaining,
      statusAfterPayment: newStatus,
      paymentDate,
      paymentMethod,
      remarks: remarks || '',
      createdAt: new Date().toISOString()
    };

    await this.put('payments', paymentTx);
    return { updatedFee, paymentTx };
  }

  async deleteStudentCascade(studentId) {
    await this.delete('students', studentId);
    const fees = await this.getAll('fees');
    for (const f of fees.filter((x) => x.studentId === studentId)) await this.delete('fees', f.id);
    const attendance = await this.getAll('attendance');
    for (const a of attendance.filter((x) => x.studentId === studentId)) await this.delete('attendance', a.id);
    const remarks = await this.getAll('remarks');
    for (const r of remarks.filter((x) => x.studentId === studentId)) await this.delete('remarks', r.id);
  }

  async exportBackup() {
    const [students, fees, payments, attendance, remarks, settings] = await Promise.all([
      this.getAll('students'),
      this.getAll('fees'),
      this.getAll('payments'),
      this.getAll('attendance'),
      this.getAll('remarks'),
      this.getAll('settings')
    ]);
    return {
      appName: 'VANIVIKAS ACADEMY',
      tagline: 'LEARN NOT JUST FOR MARKS BUT FOR LIFE.',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data: { students, fees, payments, attendance, remarks, settings }
    };
  }

  async restoreBackup(payload) {
    if (!payload || !payload.data || !Array.isArray(payload.data.students)) {
      throw new Error('Invalid VANIVIKAS ACADEMY backup file.');
    }
    const stores = ['students', 'fees', 'payments', 'attendance', 'remarks', 'settings'];
    for (const storeName of stores) {
      await this.clearStore(storeName);
      const items = payload.data[storeName] || [];
      for (const item of items) await this.put(storeName, item);
    }
    return true;
  }
}

window.academyDB = new AcademyDB();
window.MONTHS = MONTHS;