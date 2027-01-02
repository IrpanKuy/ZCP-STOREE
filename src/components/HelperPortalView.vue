<template>
<div>
  <!-- Kartu Check-In Masuk Kerja (Helper) -->
  <div class="card checkin-hero-card" :class="{ 'is-checked-in': hasCheckedInToday }">
    <div class="checkin-hero-left">
      <div class="checkin-hero-icon">
        <span class="material-symbols-rounded">{{ hasCheckedInToday ? 'task_alt' : 'alarm_on' }}</span>
      </div>
      <div>
        <div class="checkin-hero-title">Check-In Masuk Kerja</div>
        <div class="checkin-hero-date">{{ todayDateLabel }}</div>
      </div>
    </div>

    <div class="checkin-hero-right">
      <div class="checkin-live-clock" aria-live="polite">{{ liveClockText }}</div>
      <div v-if="hasCheckedInToday" class="checkin-done-badge">
        <span class="material-symbols-rounded" style="font-size: 18px;">check_circle</span>
        <span>Sudah Check-In &bull; Masuk pukul {{ todayCheckInTimeLabel }}</span>
      </div>
      <button
        v-else
        type="button"
        class="btn btn-success checkin-hero-btn"
        :disabled="checkingIn"
        @click="$emit('check-in')"
      >
        <span v-if="checkingIn" class="spinner spinner-sm"></span>
        <span v-else class="material-symbols-rounded" style="font-size: 19px;">login</span>
        <span>{{ checkingIn ? 'Mencatat...' : 'Check-In Masuk Kerja' }}</span>
      </button>
    </div>
  </div>

  <!-- 3 KPI Total Bayaran Helper -->
  <div class="kpi-grid">
    <div class="kpi-card kpi-blue">
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Total Bayaran Minggu Ini</div>
          <div class="kpi-value" style="font-size: 24px;">{{ formatRupiah(weeklyTotalBayaran) }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">date_range</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        <span class="kpi-highlight">{{ weeklyTaskCount }} tugas</span> &bull; {{ currentWeekLabel }}
      </div>
    </div>

    <div class="kpi-card kpi-amber">
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Total Bayaran Bulan Ini</div>
          <div class="kpi-value" style="font-size: 24px;">{{ formatRupiah(monthlyTotalBayaran) }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">calendar_month</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        <span class="kpi-highlight">{{ monthlyTaskCount }} tugas</span> bulan berjalan
      </div>
    </div>

    <div class="kpi-card kpi-green">
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Total Bayaran Keseluruhan</div>
          <div class="kpi-value" style="font-size: 24px;">{{ formatRupiah(allTimeTotalBayaran) }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">payments</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        Total <span class="kpi-highlight">{{ myLogs.length }} tugas</span> tercatat
      </div>
    </div>
  </div>

  <!-- Form Isi Data Tugas Helper (Hanya Pilih Tugas) -->
  <div class="card" style="margin-bottom: 16px;">
    <div class="panel-toolbar">
      <div class="panel-heading">
        <h2>Isi Data Tugas Helper</h2>
        <p>Pilih tugas yang sudah dikerjakan. Data dan bayaran otomatis tercatat ke menu Gaji &gt; Tugas Helper.</p>
      </div>
      <div class="panel-actions">
        <span class="role-badge helper">{{ (user && (user.nama || user.email)) || 'Helper' }}</span>
      </div>
    </div>

    <div v-if="loadingTugas" class="empty-state" style="padding: 28px 16px;">
      <div class="spinner spinner-lg" style="margin-bottom: 10px;"></div>
      <p>Memuat daftar tugas helper...</p>
    </div>

    <div
      v-else-if="!tugasHelperList.length"
      class="alert alert-warning"
      style="margin: 16px 20px 20px;"
    >
      <span class="material-symbols-rounded">info</span>
      <div>
        Daftar tugas pada <strong>Master Tugas Helper</strong> belum tersedia. Hubungi Superadmin untuk menambahkan daftar tugas terlebih dahulu.
      </div>
    </div>

    <form v-else class="helper-record-form" @submit.prevent="submitTask">
      <div class="helper-form-grid helper-portal-form-grid">
        <div class="form-group" style="margin-bottom: 0;">
          <label class="form-label" for="helper-portal-select-task">
            Pilih Tugas <span class="required">*</span>
          </label>
          <select
            id="helper-portal-select-task"
            v-model="selectedTugasId"
            class="form-select"
            :disabled="saving"
            required
          >
            <option value="" disabled>-- Pilih Tugas dari Master Tugas Helper --</option>
            <option v-for="t in tugasHelperList" :key="t.id" :value="t.id">
              {{ t.namaTugas }} — {{ formatRupiah(t.bayaran) }}
            </option>
          </select>
        </div>

        <div
          v-if="selectedTugas"
          style="padding: 8px 14px; border-radius: var(--radius-sm); background: var(--bg-surface-2); border: 1px solid var(--border-color);"
        >
          <div class="form-hint" style="font-size: 11px; margin: 0;">Bayaran Tugas</div>
          <div class="gaji-amount" style="font-size: 15px;">{{ formatRupiah(selectedTugas.bayaran) }}</div>
        </div>

        <div class="helper-submit-col">
          <button
            type="submit"
            class="btn btn-primary"
            :disabled="saving || !selectedTugasId"
          >
            <span v-if="saving" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 18px;">add_task</span>
            <span>{{ saving ? 'Menyimpan...' : 'Simpan Tugas' }}</span>
          </button>
        </div>
      </div>
    </form>
  </div>

  <!-- Riwayat Tugas Saya & Total Bayaran Sesuai Filter -->
  <div class="card">
    <div class="panel-toolbar">
      <div class="panel-heading">
        <h2>Riwayat Tugas Saya</h2>
        <p>
          Periode: <strong>{{ periodLabel }}</strong> &bull; Total Bayaran:
          <strong class="gaji-amount">{{ formatRupiah(periodTotalBayaran) }}</strong>
          ({{ periodFilteredLogs.length }} tugas)
        </p>
      </div>

      <div class="panel-actions">
        <select v-model="periodFilter" class="filter-select" aria-label="Filter periode tugas">
          <option value="week">Minggu Ini</option>
          <option value="today">Hari Ini</option>
          <option value="month">Bulan Ini</option>
          <option value="all">Semua Waktu</option>
        </select>
      </div>
    </div>

    <div v-if="loading" class="empty-state">
      <div class="spinner spinner-lg" style="margin-bottom: 12px;"></div>
      <p>Memuat riwayat tugas...</p>
    </div>

    <div v-else-if="!periodFilteredLogs.length" class="empty-state">
      <div class="empty-state-icon">
        <span class="material-symbols-rounded">assignment</span>
      </div>
      <h3>Belum ada data tugas pada periode {{ periodLabel }}</h3>
      <p>Pilih tugas di atas lalu klik Simpan Tugas untuk mencatat pekerjaan Anda.</p>
    </div>

    <div v-else class="table-container">
      <table class="data-table responsive-table">
        <thead>
          <tr>
            <th class="col-no">No</th>
            <th>Tanggal &amp; Waktu</th>
            <th>Nama Tugas</th>
            <th>Bayaran</th>
            <th class="col-actions">Aksi</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(log, idx) in paginatedLogs" :key="log.id">
            <td class="col-no" data-label="No">
              {{ (localPageSize === 'all' ? 0 : (currentPage - 1) * Number(localPageSize)) + idx + 1 }}
            </td>
            <td data-label="Tanggal & Waktu" style="white-space: nowrap;">
              {{ formatDateTime(log.createdAt, log.tanggal) }}
            </td>
            <td data-label="Nama Tugas">
              <strong>{{ log.namaTugas }}</strong>
            </td>
            <td data-label="Bayaran">
              <span class="gaji-amount">{{ formatRupiah(log.bayaran) }}</span>
            </td>
            <td class="col-actions" data-label="Aksi">
              <button
                v-if="canDeleteLog(log)"
                type="button"
                class="btn btn-danger btn-sm"
                @click="confirmDelete(log)"
              >
                <span class="material-symbols-rounded" style="font-size: 15px;">delete</span>
                <span>Hapus</span>
              </button>
              <span v-else class="form-hint">-</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <table-pagination
      v-if="!loading && periodFilteredLogs.length"
      :total-items="periodFilteredLogs.length"
      :current-page="currentPage"
      :page-size="localPageSize"
      @update:current-page="currentPage = $event"
      @update:page-size="localPageSize = $event"
    ></table-pagination>
  </div>
</div>
</template>

<script>
import { ZcpHelperTaskService } from '../services/helperTaskService.js';
import { ZcpAttendanceService } from '../services/attendanceService.js';

function extractJsDate(ts, fallbackYmd) {
  if (ts) {
    if (typeof ts.toDate === 'function') {
      var td = ts.toDate();
      if (td && !isNaN(td.getTime())) return td;
    }
    if (typeof ts === 'object' && typeof ts.seconds === 'number') {
      var sd = new Date(ts.seconds * 1000);
      if (!isNaN(sd.getTime())) return sd;
    }
    var d = ts instanceof Date ? ts : new Date(ts);
    if (!isNaN(d.getTime())) return d;
  }
  return fallbackYmd ? ZcpAttendanceService.parseYmdLocal(fallbackYmd) : null;
}

export default {
  name: 'HelperPortalView',
  props: {
    user: {
      type: Object,
      default: function () {
        return { uid: '', nama: '', email: '', role: 'helper' };
      }
    },
    tugasHelperList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    helperTaskLogs: {
      type: Array,
      default: function () {
        return [];
      }
    },
    loading: { type: Boolean, default: false },
    loadingTugas: { type: Boolean, default: false },
    todayCheckIn: { type: Object, default: null },
    checkingIn: { type: Boolean, default: false },
    defaultPageSize: {
      type: [Number, String],
      default: 10
    }
  },
  emits: ['notify', 'request-confirm', 'check-in'],
  data: function () {
    return {
      selectedTugasId: '',
      saving: false,
      periodFilter: 'week',
      currentPage: 1,
      localPageSize: this.defaultPageSize,
      liveNow: new Date(),
      liveClockTimer: null
    };
  },
  mounted: function () {
    var self = this;
    this.liveClockTimer = setInterval(function () {
      self.liveNow = new Date();
    }, 1000);
  },
  beforeUnmount: function () {
    if (this.liveClockTimer) {
      clearInterval(this.liveClockTimer);
      this.liveClockTimer = null;
    }
  },
  watch: {
    defaultPageSize: function (val) {
      this.localPageSize = val;
      this.currentPage = 1;
    },
    periodFilter: function () {
      this.currentPage = 1;
    }
  },
  computed: {
    currentUid: function () {
      return (this.user && this.user.uid) || '';
    },
    hasCheckedInToday: function () {
      return Boolean(
        this.todayCheckIn &&
          (this.todayCheckIn.checkedIn ||
            this.todayCheckIn.checkInAt ||
            this.todayCheckIn.checkInTime)
      );
    },
    todayCheckInTimeLabel: function () {
      if (!this.hasCheckedInToday) return '';
      return ZcpAttendanceService.formatCheckInTime(this.todayCheckIn, false) || '-';
    },
    liveClockText: function () {
      return ZcpAttendanceService.formatTimeHHmm(this.liveNow, true);
    },
    todayDateLabel: function () {
      var d = this.liveNow instanceof Date ? this.liveNow : new Date();
      return d.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
    },
    selectedTugas: function () {
      var tid = this.selectedTugasId;
      if (!tid) return null;
      return (
        (this.tugasHelperList || []).find(function (t) {
          return t && t.id === tid;
        }) || null
      );
    },
    currentWeekRange: function () {
      var wk = ZcpAttendanceService.toIsoWeekString(new Date());
      return ZcpAttendanceService.getIsoWeekRange(wk);
    },
    currentWeekLabel: function () {
      var r = this.currentWeekRange;
      if (!r) return 'Minggu ini';
      return (
        'Minggu ke-' +
        r.week +
        ' (' +
        ZcpAttendanceService.formatShortDate(r.start) +
        ' – ' +
        ZcpAttendanceService.formatShortDate(r.end) +
        ')'
      );
    },
    myLogs: function () {
      var uid = this.currentUid;
      if (!uid) return [];
      var accHelperId = 'user_' + uid;
      return (this.helperTaskLogs || []).filter(function (log) {
        if (!log) return false;
        return (
          log.helperUid === uid ||
          log.helperId === accHelperId ||
          log.recordedByUid === uid
        );
      });
    },
    weeklyLogs: function () {
      var r = this.currentWeekRange;
      if (!r || !r.start || !r.end) return this.myLogs;
      var sMs = r.start.getTime();
      var eMs = r.end.getTime();
      return this.myLogs.filter(function (log) {
        var dt = extractJsDate(log.createdAt, log.tanggal);
        if (!dt) return false;
        var ms = dt.getTime();
        return ms >= sMs && ms <= eMs;
      });
    },
    monthlyLogs: function () {
      var now = new Date();
      var sMs = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
      var eMs = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
      return this.myLogs.filter(function (log) {
        var dt = extractJsDate(log.createdAt, log.tanggal);
        if (!dt) return false;
        var ms = dt.getTime();
        return ms >= sMs && ms <= eMs;
      });
    },
    todayLogs: function () {
      var now = new Date();
      var sMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      var eMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
      return this.myLogs.filter(function (log) {
        var dt = extractJsDate(log.createdAt, log.tanggal);
        if (!dt) return false;
        var ms = dt.getTime();
        return ms >= sMs && ms <= eMs;
      });
    },
    weeklyTaskCount: function () {
      return this.weeklyLogs.length;
    },
    weeklyTotalBayaran: function () {
      return this.sumBayaran(this.weeklyLogs);
    },
    monthlyTaskCount: function () {
      return this.monthlyLogs.length;
    },
    monthlyTotalBayaran: function () {
      return this.sumBayaran(this.monthlyLogs);
    },
    allTimeTotalBayaran: function () {
      return this.sumBayaran(this.myLogs);
    },
    periodLabel: function () {
      if (this.periodFilter === 'today') return 'Hari Ini';
      if (this.periodFilter === 'week') return this.currentWeekLabel;
      if (this.periodFilter === 'month') return 'Bulan Ini';
      return 'Semua Waktu';
    },
    periodFilteredLogs: function () {
      if (this.periodFilter === 'today') return this.todayLogs;
      if (this.periodFilter === 'week') return this.weeklyLogs;
      if (this.periodFilter === 'month') return this.monthlyLogs;
      return this.myLogs;
    },
    periodTotalBayaran: function () {
      return this.sumBayaran(this.periodFilteredLogs);
    },
    paginatedLogs: function () {
      if (this.localPageSize === 'all') return this.periodFilteredLogs;
      var size = Number(this.localPageSize) || 10;
      var start = (this.currentPage - 1) * size;
      return this.periodFilteredLogs.slice(start, start + size);
    }
  },
  methods: {
    sumBayaran: function (list) {
      return (list || []).reduce(function (sum, l) {
        return sum + (Number(l && l.bayaran) || 0);
      }, 0);
    },
    formatRupiah: function (amount) {
      var num = Math.max(0, Math.round(Number(amount) || 0));
      return 'Rp ' + num.toLocaleString('id-ID');
    },
    formatDateTime: function (ts, fallbackYmd) {
      var d = extractJsDate(ts, fallbackYmd);
      if (!d) return fallbackYmd || 'Baru saja';
      return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    },
    canDeleteLog: function (log) {
      return Boolean(this.currentUid && log && log.recordedByUid === this.currentUid);
    },
    submitTask: async function () {
      if (this.saving || !this.selectedTugas || !this.currentUid) return;
      var myName = String((this.user && (this.user.nama || this.user.email)) || 'Helper').trim();
      var tugas = this.selectedTugas;
      this.saving = true;
      try {
        await ZcpHelperTaskService.addHelperTaskLog({
          helper: {
            id: 'user_' + this.currentUid,
            helperUid: this.currentUid,
            namaHelper: myName
          },
          helperUid: this.currentUid,
          tugas: tugas
        });
        this.$emit('notify', {
          type: 'success',
          message:
            'Tugas "' +
            tugas.namaTugas +
            '" (' +
            this.formatRupiah(tugas.bayaran) +
            ') berhasil disimpan.'
        });
        this.selectedTugasId = '';
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan data tugas.'
        });
      } finally {
        this.saving = false;
      }
    },
    confirmDelete: function (log) {
      var self = this;
      this.$emit('request-confirm', {
        title: 'Hapus Catatan Tugas',
        message:
          'Hapus catatan tugas "' +
          log.namaTugas +
          '" (' +
          this.formatRupiah(log.bayaran) +
          ')?',
        confirmText: 'Hapus',
        variant: 'danger',
        onConfirm: async function () {
          await ZcpHelperTaskService.deleteHelperTaskLog(
            log.id,
            log.namaHelper + ' — ' + log.namaTugas
          );
          self.$emit('notify', {
            type: 'success',
            message: 'Catatan tugas berhasil dihapus.'
          });
        }
      });
    }
  }
};
</script>
