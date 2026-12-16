<template>
<div>
  <!-- 4 KPI Utama Berbasis Aksi (Clickable) -->
  <div class="kpi-grid-4">
    <div
      class="kpi-card kpi-red dashboard-kpi-clickable"
      title="Buka Operasional Prioritas"
      @click="$emit('navigate', 'operasional')"
    >
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Perlu Prioritas (&le; 3 Hari)</div>
          <div class="kpi-value">{{ urgentCount }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">priority_high</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        <span v-if="overdueCount" style="color: var(--accent-danger); font-weight: 700;">
          {{ overdueCount }} lewat deadline
        </span>
        <span v-else>{{ unscheduledCount }} belum dijadwalkan</span>
      </div>
    </div>

    <div
      class="kpi-card kpi-amber dashboard-kpi-clickable"
      title="Buka Menu Operasional"
      @click="$emit('navigate', 'operasional')"
    >
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Pesanan Aktif</div>
          <div class="kpi-value">{{ activeOrdersCount }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">pending_actions</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        <span class="kpi-highlight">{{ activePcs }} pcs</span> dalam proses produksi
      </div>
    </div>

    <div
      class="kpi-card kpi-purple dashboard-kpi-clickable"
      title="Buka Manajemen Sablon"
      @click="$emit('navigate', 'sablon')"
    >
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Antrean Sablon</div>
          <div class="kpi-value">{{ activeSablonCount }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">print</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        <span class="kpi-highlight">{{ doneSablonCount }} batch</span> sudah selesai print
      </div>
    </div>

    <div
      class="kpi-card kpi-green dashboard-kpi-clickable"
      title="Buka Menu Pesanan"
      @click="$emit('navigate', 'pesanan')"
    >
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Pesanan Selesai</div>
          <div class="kpi-value">{{ doneOrdersCount }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">task_alt</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        <span class="kpi-highlight">{{ completionRate }}%</span> dari {{ totalOrdersCount }} total pesanan
      </div>
    </div>
  </div>

  <!-- Grid Utama: Prioritas Deadline Terdekat + Antrean Print & Ringkasan -->
  <div class="dashboard-bottom-grid">
    <!-- Kiri: Daftar Pesanan Prioritas Operasional -->
    <div class="card">
      <div class="card-header-simple">
        <div>
          <h2>Prioritas Deadline Terdekat</h2>
          <p>Pesanan aktif dengan batas waktu paling mendesak</p>
        </div>
        <button
          type="button"
          class="btn btn-primary btn-sm"
          @click="$emit('navigate', 'operasional')"
        >
          <span>Buka Operasional</span>
          <span class="material-symbols-rounded" style="font-size: 16px;">arrow_forward</span>
        </button>
      </div>

      <div v-if="loading" class="empty-state" style="padding: 36px;">
        <div class="spinner spinner-lg" style="margin-bottom: 10px;"></div>
        <p style="margin: 0;">Memuat pesanan prioritas...</p>
      </div>

      <div v-else-if="!priorityOrders.length" class="empty-state" style="padding: 36px 20px;">
        <div class="empty-state-icon">
          <span class="material-symbols-rounded">task_alt</span>
        </div>
        <h3>Semua pesanan aktif beres</h3>
        <p>Tidak ada pesanan aktif yang perlu diprioritaskan saat ini.</p>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          @click="$emit('navigate', 'pesanan')"
        >
          Lihat Daftar Pesanan
        </button>
      </div>

      <div v-else class="table-container">
        <table class="data-table responsive-table">
          <thead>
            <tr>
              <th>Pemesan &amp; Produk</th>
              <th>Qty</th>
              <th>Print</th>
              <th>Kontribusi</th>
              <th>Deadline</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="order in priorityOrders"
              :key="order.id"
              class="dashboard-priority-row"
              :class="deadlineRowClass(order)"
            >
              <td data-label="Pemesan & Produk">
                <div style="font-weight: 700;">{{ order.namaPemesan }}</div>
                <div class="form-hint" style="margin-top: 2px;">
                  {{ getCompactProductSummary(order) }}
                </div>
              </td>
              <td data-label="Qty">
                <span class="badge-count">{{ getOrderTotalQty(order) }} pcs</span>
              </td>
              <td data-label="Print">
                <span
                  class="print-count-badge"
                  :class="getOrderPrintCount(order) > 0 ? 'has-print' : 'no-print'"
                >
                  <span class="material-symbols-rounded" style="font-size: 13px;">print</span>
                  <span>{{ getOrderPrintCount(order) }}x</span>
                </span>
              </td>
              <td data-label="Kontribusi">
                <span
                  class="status-badge"
                  :class="isKontribusiComplete(order) ? 'done' : 'warn'"
                  style="font-size: 11.5px;"
                >
                  {{ getKontribusiTotal(order) }}/{{ getOrderTotalQty(order) }} pcs
                </span>
              </td>
              <td data-label="Deadline">
                <span class="status-badge" :class="deadlineBadgeMeta(order).cls">
                  <span class="material-symbols-rounded" style="font-size: 14px;">
                    {{ deadlineBadgeMeta(order).icon }}
                  </span>
                  <span>{{ deadlineBadgeMeta(order).text }}</span>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Kanan: Antrean Print Sablon + Top Produk & Aksi Cepat -->
    <div style="display: flex; flex-direction: column; gap: 18px;">
      <!-- Antrean Print Sablon -->
      <div class="card">
        <div class="card-header-simple">
          <div>
            <h2>Antrean Print Sablon</h2>
            <p>Batch sablon yang masih dalam proses cetak</p>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            @click="$emit('navigate', 'sablon')"
          >
            <span>Lihat Sablon</span>
            <span class="material-symbols-rounded" style="font-size: 16px;">arrow_forward</span>
          </button>
        </div>

        <div class="card-body">
          <div v-if="loadingSablon" class="empty-state" style="padding: 20px;">
            <div class="spinner spinner-sm" style="margin-bottom: 8px;"></div>
            <p style="margin: 0; font-size: 12.5px;">Memuat antrean sablon...</p>
          </div>

          <div v-else-if="!pendingSablonBatches.length" class="empty-state" style="padding: 20px 12px;">
            <span class="material-symbols-rounded" style="font-size: 28px; color: var(--accent-success);">verified</span>
            <p style="margin: 6px 0 0; font-weight: 600;">Semua batch sablon sudah selesai print.</p>
          </div>

          <div v-else style="display: flex; flex-direction: column; gap: 10px;">
            <div
              v-for="s in pendingSablonBatches"
              :key="s.id"
              class="dashboard-sablon-item"
            >
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <strong style="font-size: 13.5px; word-break: break-word;">{{ s.namaSablon }}</strong>
                <span class="badge-count" style="font-size: 11px; flex-shrink: 0;">
                  {{ sablonCheckedCount(s) }}/{{ s.jumlahPerulangan }} Print
                </span>
              </div>
              <div class="bar-track" style="height: 5px;">
                <div
                  class="bar-fill"
                  :style="{ width: Math.min(100, Math.round((sablonCheckedCount(s) / Math.max(1, s.jumlahPerulangan)) * 100)) + '%' }"
                ></div>
              </div>
              <div class="form-hint" style="font-size: 11.5px;">
                {{ (s.pesananItems || []).length ? (s.pesananItems || []).length + ' pesanan terhubung' : 'Tanpa pesanan terhubung' }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Produk Terbanyak Dalam Antrean & Aksi Cepat -->
      <div class="card">
        <div class="card-header-simple">
          <div>
            <h2>Fokus Produksi &amp; Aksi Cepat</h2>
            <p>Top produk pada antrean aktif saat ini</p>
          </div>
        </div>
        <div class="card-body">
          <div v-if="!topActiveProdukStats.length" class="form-hint" style="margin-bottom: 14px;">
            Belum ada pesanan aktif saat ini.
          </div>
          <div v-else class="bar-list" style="margin-bottom: 16px;">
            <div v-for="row in topActiveProdukStats" :key="row.name">
              <div class="bar-item-head">
                <span class="bar-item-name">{{ row.name }}</span>
                <span class="bar-item-meta">{{ row.pcs }} pcs ({{ row.count }} order)</span>
              </div>
              <div class="bar-track">
                <div
                  class="bar-fill"
                  style="background: linear-gradient(90deg, #10b981 0%, #0d9488 100%);"
                  :style="{ width: row.percent + '%' }"
                ></div>
              </div>
            </div>
          </div>

          <div class="quick-actions-grid">
            <button
              type="button"
              class="btn btn-primary btn-sm"
              @click="$emit('navigate', 'operasional')"
            >
              <span class="material-symbols-rounded" style="font-size: 17px;">event_note</span>
              <span>Operasional</span>
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              @click="$emit('navigate', 'sablon')"
            >
              <span class="material-symbols-rounded" style="font-size: 17px;">print</span>
              <span>Sablon</span>
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              @click="$emit('navigate', 'pesanan')"
            >
              <span class="material-symbols-rounded" style="font-size: 17px;">shopping_bag</span>
              <span>Pesanan</span>
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              @click="$emit('navigate', 'master-data')"
            >
              <span class="material-symbols-rounded" style="font-size: 17px;">database</span>
              <span>Master Data</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
</template>

<script>
import { ZcpPesananService } from '../services/pesananService.js';
import { isShopeeOrderShippedOrClosed } from '../services/shopeeMatchingUtils.js';

export default {
  name: 'DashboardView',
  props: {
    pesananList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    urgentOrders: {
      type: Array,
      default: function () {
        return [];
      }
    },
    produkList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    expedisiList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    sablonList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    sablonPrintCounts: {
      type: Object,
      default: function () {
        return {};
      }
    },
    stats: {
      type: Object,
      default: null
    },
    loading: { type: Boolean, default: false },
    loadingSablon: { type: Boolean, default: false },
    driveReady: { type: Boolean, default: false }
  },
  emits: ['navigate'],
  computed: {
    activeSablonCount: function () {
      if (this.stats && typeof this.stats.activeSablon === 'number') {
        return this.stats.activeSablon;
      }
      return this.sablonList.filter(function (s) {
        return !s.statusSelesai;
      }).length;
    },
    doneSablonCount: function () {
      if (this.stats && typeof this.stats.doneSablon === 'number') {
        return this.stats.doneSablon;
      }
      return this.sablonList.filter(function (s) {
        return s.statusSelesai;
      }).length;
    },
    activeOrders: function () {
      var src = this.urgentOrders && this.urgentOrders.length ? this.urgentOrders : this.pesananList;
      return src.filter(function (o) {
        return !o.statusSelesai;
      });
    },
    doneOrders: function () {
      return this.pesananList.filter(function (o) {
        return o.statusSelesai;
      });
    },
    activeOrdersCount: function () {
      if (this.stats && typeof this.stats.activePesanan === 'number') {
        return this.stats.activePesanan;
      }
      return this.activeOrders.length;
    },
    doneOrdersCount: function () {
      if (this.stats && typeof this.stats.donePesanan === 'number') {
        return this.stats.donePesanan;
      }
      return this.doneOrders.length;
    },
    totalOrdersCount: function () {
      if (this.stats && typeof this.stats.totalPesanan === 'number') {
        return this.stats.totalPesanan;
      }
      return this.pesananList.length;
    },
    activePcs: function () {
      if (this.stats && typeof this.stats.activePcs === 'number') {
        return this.stats.activePcs;
      }
      return this.activeOrders.reduce(function (sum, o) {
        return sum + (Number(o.jumlahProduk) || 0);
      }, 0);
    },
    urgentCount: function () {
      if (this.stats && typeof this.stats.urgentPesanan === 'number') {
        return this.stats.urgentPesanan;
      }
      return this.activeOrders.filter(function (o) {
        if (isShopeeOrderShippedOrClosed(o)) return false;
        var status = ZcpPesananService.getDeadlineStatus(o);
        return status === 'overdue' || status === 'soon';
      }).length;
    },
    overdueCount: function () {
      if (this.stats && typeof this.stats.overduePesanan === 'number') {
        return this.stats.overduePesanan;
      }
      return this.activeOrders.filter(function (o) {
        if (isShopeeOrderShippedOrClosed(o)) return false;
        return ZcpPesananService.getDeadlineStatus(o) === 'overdue';
      }).length;
    },
    unscheduledCount: function () {
      if (this.stats && typeof this.stats.unscheduledPesanan === 'number') {
        return this.stats.unscheduledPesanan;
      }
      return this.activeOrders.filter(function (o) {
        if (isShopeeOrderShippedOrClosed(o)) return false;
        return ZcpPesananService.getDeadlineStatus(o) === 'unscheduled';
      }).length;
    },
    completionRate: function () {
      if (!this.totalOrdersCount) return 0;
      return Math.round((this.doneOrdersCount / this.totalOrdersCount) * 100);
    },
    priorityOrders: function () {
      return this.activeOrders
        .filter(function (o) {
          return !isShopeeOrderShippedOrClosed(o);
        })
        .slice(0, 8);
    },
    pendingSablonBatches: function () {
      return (this.sablonList || [])
        .filter(function (s) {
          return s && !s.statusSelesai;
        })
        .slice(0, 5);
    },
    topActiveProdukStats: function () {
      var map = {};
      var getItems =
        ZcpPesananService && ZcpPesananService.getOrderProdukItems
          ? ZcpPesananService.getOrderProdukItems
          : null;
      this.activeOrders.forEach(function (o) {
        var items = getItems ? getItems(o) : [];
        if (!items.length) {
          var legacyName = (o && o.namaProduk) || 'Lainnya';
          if (!map[legacyName]) {
            map[legacyName] = { name: legacyName, count: 0, pcs: 0 };
          }
          map[legacyName].count += 1;
          map[legacyName].pcs += Number(o && o.jumlahProduk) || 0;
          return;
        }
        var seenInOrder = {};
        items.forEach(function (it) {
          var name = (it && it.namaProduk) || 'Lainnya';
          if (!map[name]) {
            map[name] = { name: name, count: 0, pcs: 0 };
          }
          if (!seenInOrder[name]) {
            seenInOrder[name] = true;
            map[name].count += 1;
          }
          map[name].pcs += Number(it && it.jumlahProduk) || 0;
        });
      });
      var rows = Object.keys(map)
        .map(function (k) {
          return map[k];
        })
        .sort(function (a, b) {
          return b.pcs - a.pcs || b.count - a.count;
        })
        .slice(0, 5);
      var maxPcs = rows.length ? Math.max(1, rows[0].pcs) : 1;
      return rows.map(function (r) {
        return Object.assign({}, r, {
          percent: Math.round((r.pcs / maxPcs) * 100)
        });
      });
    }
  },
  methods: {
    getOrderTotalQty: function (order) {
      if (ZcpPesananService && ZcpPesananService.getOrderTotalQty) {
        return ZcpPesananService.getOrderTotalQty(order);
      }
      return Number(order && order.jumlahProduk) || 0;
    },
    getCompactProductSummary: function (order) {
      if (ZcpPesananService && ZcpPesananService.getOrderCompactProductSummary) {
        return ZcpPesananService.getOrderCompactProductSummary(order);
      }
      return (order && order.namaProduk) || '-';
    },
    getOrderPrintCount: function (order) {
      var id = order && order.id ? String(order.id) : '';
      var map = this.sablonPrintCounts;
      if (id && map && map.__loaded) {
        return Math.max(0, Number(map[id]) || 0);
      }
      if (id && map && typeof map[id] === 'number') {
        return Math.max(0, map[id]);
      }
      return Math.max(0, Number(order && order.sablonPrintCount) || 0);
    },
    getKontribusiTotal: function (order) {
      return Number(order && order.kontribusiTotal) || 0;
    },
    isKontribusiComplete: function (order) {
      return this.getKontribusiTotal(order) === this.getOrderTotalQty(order);
    },
    sablonCheckedCount: function (sablon) {
      if (!sablon || !Array.isArray(sablon.perulanganChecks)) return 0;
      return sablon.perulanganChecks.filter(Boolean).length;
    },
    deadlineRowClass: function (order) {
      var st = ZcpPesananService.getDeadlineStatus(order);
      if (st === 'overdue') return 'is-overdue';
      if (st === 'soon') return 'is-soon';
      return '';
    },
    deadlineBadgeMeta: function (order) {
      if (order && order.statusSelesai) {
        return { cls: 'done', icon: 'check_circle', text: 'Selesai' };
      }
      var st = ZcpPesananService.getDeadlineStatus(order);
      var days = ZcpPesananService.getDaysUntilDeadline(order && order.tanggalDeadline);
      if (st === 'overdue') {
        return { cls: 'danger', icon: 'warning', text: 'Lewat ' + Math.abs(days) + ' hari' };
      }
      if (st === 'soon') {
        return {
          cls: 'warn',
          icon: 'schedule',
          text: days === 0 ? 'Hari Ini' : 'Sisa ' + days + ' hari'
        };
      }
      if (st === 'normal') {
        return {
          cls: 'active',
          icon: 'event',
          text: ZcpPesananService.formatDateString(order.tanggalDeadline)
        };
      }
      return { cls: 'neutral', icon: 'event_busy', text: 'Belum Dijadwalkan' };
    }
  }
};
</script>
