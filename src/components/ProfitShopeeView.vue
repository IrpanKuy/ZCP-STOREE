<template>
<div>
  <!-- 4 Kartu KPI Keuangan Shopee -->
  <div class="kpi-grid kpi-grid-4">
    <div class="kpi-card kpi-blue">
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Omzet Bruto Shopee</div>
          <div class="kpi-value" style="font-size: 21px;">{{ formatRupiah(summaryMetrics.totalGrossSales) }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">storefront</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        {{ summaryMetrics.validOrderCount }} pesanan aktif/selesai &bull; {{ summaryMetrics.totalPcs.toLocaleString('id-ID') }} pcs
      </div>
    </div>

    <div class="kpi-card kpi-rose">
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Total Potongan Shopee</div>
          <div class="kpi-value" style="font-size: 21px; color: var(--accent-danger);">
            -{{ formatRupiah(summaryMetrics.totalShopeeDeductions) }}
          </div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">receipt_long</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        Rata-rata {{ summaryMetrics.avgDeductionPercent }}% dari omzet bruto
      </div>
    </div>

    <div class="kpi-card kpi-teal">
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Total Dana Cair</div>
          <div class="kpi-value" style="font-size: 21px;">{{ formatRupiah(summaryMetrics.totalEscrow) }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">account_balance_wallet</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        {{ summaryMetrics.escrowPercent }}% dari omzet bruto &bull; {{ summaryMetrics.finalEscrowCount }} escrow final
      </div>
    </div>

    <div class="kpi-card kpi-green">
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Total Profit Bersih</div>
          <div
            class="kpi-value"
            style="font-size: 21px;"
            :style="{ color: summaryMetrics.totalProfit >= 0 ? 'var(--accent-success)' : 'var(--accent-danger)' }"
          >
            {{ formatRupiah(summaryMetrics.totalProfit) }}
          </div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">trending_up</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        Margin {{ summaryMetrics.avgMarginPercent }}% &bull; HPP {{ formatRupiah(summaryMetrics.totalHppAndExtra) }}
        <span v-if="summaryMetrics.missingHppCount > 0" style="color: var(--accent-warning); font-weight: 600;">
          ({{ summaryMetrics.missingHppCount }} blm HPP)
        </span>
      </div>
    </div>
  </div>

  <!-- Bar Filter Waktu (Harian / Mingguan / Bulanan / Rentang / Semua) -->
  <div class="card borongan-time-bar">
    <div class="borongan-time-top">
      <div class="time-mode-pills" role="group" aria-label="Filter waktu profit Shopee">
        <button
          type="button"
          class="time-pill"
          :class="{ active: timeFilterMode === 'all' }"
          @click="timeFilterMode = 'all'"
        >
          Semua Waktu
        </button>
        <button
          type="button"
          class="time-pill"
          :class="{ active: timeFilterMode === 'day' }"
          @click="timeFilterMode = 'day'"
        >
          Harian
        </button>
        <button
          type="button"
          class="time-pill"
          :class="{ active: timeFilterMode === 'week' }"
          @click="timeFilterMode = 'week'"
        >
          Mingguan
        </button>
        <button
          type="button"
          class="time-pill"
          :class="{ active: timeFilterMode === 'month' }"
          @click="timeFilterMode = 'month'"
        >
          Bulanan
        </button>
        <button
          type="button"
          class="time-pill"
          :class="{ active: timeFilterMode === 'range' }"
          @click="timeFilterMode = 'range'"
        >
          Rentang Tanggal
        </button>
      </div>

      <div v-if="timeFilterMode !== 'all'" class="borongan-time-inputs">
        <input
          v-if="timeFilterMode === 'day'"
          v-model="filterDay"
          type="date"
          class="form-control"
          aria-label="Pilih tanggal"
        />
        <input
          v-else-if="timeFilterMode === 'week'"
          v-model="filterWeek"
          type="week"
          class="form-control"
          aria-label="Pilih minggu"
        />
        <input
          v-else-if="timeFilterMode === 'month'"
          v-model="filterMonth"
          type="month"
          class="form-control"
          aria-label="Pilih bulan"
        />
        <template v-else-if="timeFilterMode === 'range'">
          <input v-model="filterRangeStart" type="date" class="form-control" aria-label="Tanggal mulai" />
          <span style="color: var(--text-muted); font-size: 13px;">s/d</span>
          <input v-model="filterRangeEnd" type="date" class="form-control" aria-label="Tanggal akhir" />
        </template>
      </div>
    </div>

    <div class="form-hint" style="margin-top: 8px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
      <span>
        Periode aktif: <strong>{{ activeTimeLabel }}</strong> &bull;
        Rumus: <code>Profit = Dana Cair Bersih Shopee (Escrow) - HPP Produk - Biaya Tambahan</code>
      </span>
      <span v-if="shopeeSyncState && shopeeSyncState.lastSyncSummary">
        Sync terakhir: {{ shopeeSyncState.lastSyncSummary }}
      </span>
    </div>
  </div>

  <!-- Tabel Rincian Profit per Pesanan Shopee -->
  <div class="card">
    <div class="panel-toolbar">
      <div class="panel-heading">
        <h2>Laporan Total Profit Shopee</h2>
        <p>Otomatis terhitung dari potongan Shopee API (komisi, layanan, transaksi, voucher, affiliate) dikurangi HPP Master Produk.</p>
      </div>

      <div class="panel-actions">
        <div class="search-box">
          <span class="material-symbols-rounded input-icon">search</span>
          <input
            v-model="searchQuery"
            type="text"
            class="form-control"
            placeholder="Cari Order SN, pemesan, produk..."
            aria-label="Cari pesanan Shopee"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="input-action-btn"
            aria-label="Hapus pencarian"
            @click="searchQuery = ''"
          >
            <span class="material-symbols-rounded" style="font-size: 18px;">close</span>
          </button>
        </div>

        <select v-model="escrowFilter" class="filter-select" aria-label="Filter status escrow">
          <option value="">Semua Status Dana</option>
          <option value="final">Escrow Final (Selesai)</option>
          <option value="estimated">Escrow Estimasi</option>
          <option value="missing_hpp">Belum Ada HPP</option>
        </select>

        <button
          type="button"
          class="btn btn-secondary"
          :disabled="recalculatingHpp"
          title="Hitung ulang profit pesanan yang tampil menggunakan HPP terbaru di Master Produk"
          @click="handleRecalculateHpp"
        >
          <span v-if="recalculatingHpp" class="spinner spinner-sm"></span>
          <span v-else class="material-symbols-rounded" style="font-size: 18px;">calculate</span>
          <span>{{ recalculatingHpp ? 'Menghitung...' : 'Hitung Ulang HPP' }}</span>
        </button>
      </div>
    </div>

    <!-- Tab Filter Status Pesanan (Mirip Menu Pesanan) -->
    <div class="shopee-tabs-bar" role="tablist" aria-label="Filter status pesanan profit Shopee">
      <button
        v-for="tab in statusTabs"
        :key="tab.value"
        type="button"
        role="tab"
        class="shopee-tab-btn"
        :class="{ active: statusTab === tab.value }"
        :aria-selected="statusTab === tab.value"
        @click="statusTab = tab.value"
      >
        <span>{{ tab.label }}</span>
        <span class="shopee-tab-count">{{ statusTabCounts[tab.value] || 0 }}</span>
      </button>
    </div>

    <div v-if="loading" class="empty-state">
      <div class="spinner spinner-lg" style="margin-bottom: 12px;"></div>
      <p>Memuat data pesanan &amp; profit Shopee...</p>
    </div>

    <div v-else-if="!filteredOrders.length" class="empty-state">
      <div class="empty-state-icon">
        <span class="material-symbols-rounded">trending_up</span>
      </div>
      <h3>
        {{
          statusTab !== 'all' && statusTabCounts.all > 0
            ? 'Tidak ada pesanan pada tab ' + activeStatusTabLabel
            : 'Belum ada data profit pesanan Shopee'
        }}
      </h3>
      <p v-if="statusTab !== 'all' && statusTabCounts.all > 0">
        Terdapat <strong>{{ statusTabCounts.all }}</strong> pesanan Shopee lainnya yang sesuai filter saat ini. Pilih tab <strong>Semua</strong> untuk melihat seluruh pesanan.
      </p>
      <p v-else>
        Ambil pesanan Shopee melalui menu <strong>Pengaturan &gt; Shopee API &amp; Sync</strong> agar pesanan dan rincian potongan biaya tercatat otomatis.
      </p>
      <div class="action-group" style="justify-content: center;">
        <button
          v-if="statusTab !== 'all' && statusTabCounts.all > 0"
          type="button"
          class="btn btn-primary"
          @click="statusTab = 'all'"
        >
          Lihat Semua Pesanan
        </button>
        <button
          type="button"
          class="btn btn-secondary"
          @click="$emit('go-settings')"
        >
          Buka Pengaturan Shopee
        </button>
      </div>
    </div>

    <div v-else class="table-container">
      <table class="data-table responsive-table profit-table">
        <thead>
          <tr>
            <th class="col-no">No</th>
            <th style="min-width: 270px;">Pesanan &amp; Status</th>
            <th class="profit-num-col">Omzet Bruto</th>
            <th class="profit-num-col">Potongan</th>
            <th class="profit-num-col">Dana Cair</th>
            <th class="profit-num-col">HPP + Tamb.</th>
            <th class="profit-num-col">Total Profit</th>
            <th class="col-actions">Aksi</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="(order, index) in paginatedOrders" :key="order.id">
            <tr
              class="profit-main-row"
              :class="{ 'is-expanded': isOrderExpanded(order.id) }"
            >
              <td class="col-no" data-label="No">
                {{ (localPageSize === 'all' ? 0 : (currentPage - 1) * Number(localPageSize)) + index + 1 }}
              </td>
              <td class="profit-order-cell" data-label="Pesanan & Status">
                <div class="profit-order-top">
                  <span class="profit-order-buyer">{{ order.namaPemesan || 'Tanpa Nama' }}</span>
                  <span class="shopee-status-badge">
                    {{ resolveOrderStatusLabel(order) || 'Shopee' }}
                  </span>
                  <span
                    class="status-badge"
                    :class="getEscrowBadgeClass(order)"
                    style="font-size: 11px;"
                  >
                    {{ getEscrowStatusLabel(order) }}
                  </span>
                </div>
                <div class="profit-order-meta">
                  <span class="profit-order-sn">{{ order.shopeeOrderSn || '-' }}</span>
                  <span>&bull;</span>
                  <span>{{ formatOrderDateTime(order) }}</span>
                </div>
                <div class="profit-order-toggle-row">
                  <button
                    type="button"
                    class="profit-items-toggle-btn"
                    :class="{ 'is-expanded': isOrderExpanded(order.id) }"
                    :aria-expanded="isOrderExpanded(order.id)"
                    @click="toggleOrderExpanded(order.id)"
                  >
                    <span class="material-symbols-rounded">
                      {{ isOrderExpanded(order.id) ? 'expand_less' : 'expand_more' }}
                    </span>
                    <span>
                      {{ isOrderExpanded(order.id) ? 'Sembunyikan Pesanan' : 'Lihat Pesanan' }}
                      ({{ getOrderProdukItems(order).length }} produk &bull; {{ getOrderTotalQty(order) }} pcs)
                    </span>
                  </button>
                </div>
              </td>
              <td class="profit-num-col" data-label="Omzet Bruto">
                <span style="font-weight: 600;">{{ formatRupiah(getFin(order).grossSales) }}</span>
              </td>
              <td class="profit-num-col" data-label="Potongan">
                <span style="color: var(--accent-danger); font-weight: 600;">
                  -{{ formatRupiah(getFin(order).totalShopeeDeductions) }}
                </span>
              </td>
              <td class="profit-num-col" data-label="Dana Cair">
                <span style="font-weight: 700;">{{ formatRupiah(getFin(order).escrowAmount) }}</span>
              </td>
              <td class="profit-num-col" data-label="HPP + Tamb.">
                <div>{{ formatRupiah(getTotalCost(order)) }}</div>
                <div v-if="getProfit(order).hasMissingHpp" style="color: var(--accent-warning); font-size: 11px; font-weight: 600;">
                  HPP belum diisi
                </div>
              </td>
              <td class="profit-num-col" data-label="Total Profit">
                <div
                  style="font-weight: 800; font-size: 13.5px;"
                  :style="{ color: getProfit(order).totalProfit >= 0 ? 'var(--accent-success)' : 'var(--accent-danger)' }"
                >
                  {{ formatRupiah(getProfit(order).totalProfit) }}
                </div>
                <div class="form-hint" style="margin-top: 1px;">
                  Margin {{ getProfit(order).marginPercent }}%
                </div>
              </td>
              <td class="col-actions" data-label="Aksi">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  @click="openDetailModal(order)"
                >
                  <span class="material-symbols-rounded" style="font-size: 16px;">receipt_long</span>
                  <span>Rincian</span>
                </button>
              </td>
            </tr>

            <!-- Data Pesanan di Bawah (Default Hide, Bisa Di-Show) -->
            <tr v-if="isOrderExpanded(order.id)" class="profit-detail-row">
              <td colspan="8" class="profit-detail-cell">
                <div class="profit-order-items-box">
                  <div class="profit-order-items-title">
                    <span class="material-symbols-rounded">shopping_bag</span>
                    <span>Data Pesanan ({{ getOrderProdukItems(order).length }} produk &bull; {{ getOrderTotalQty(order) }} pcs)</span>
                  </div>
                  <div class="profit-order-items-list">
                    <div
                      v-for="(it, idx) in getOrderProdukItems(order)"
                      :key="it.itemId || idx"
                      class="profit-order-item"
                    >
                      <div class="profit-item-thumb">
                        <img
                          v-if="resolveItemImage(it)"
                          :src="resolveItemImage(it)"
                          :alt="it.namaProduk || 'Produk'"
                          loading="lazy"
                          referrerpolicy="no-referrer"
                          @error="markImageBroken(resolveItemImage(it))"
                        />
                        <span v-else class="material-symbols-rounded">inventory_2</span>
                      </div>

                      <div class="profit-item-info">
                        <div class="profit-item-name">{{ it.namaProduk || 'Produk Tanpa Nama' }}</div>
                        <div v-if="it.namaTemplateSisi || it.shopeeModelName" class="profit-item-variant">
                          <span>Variasi:</span>
                          <strong>{{ it.namaTemplateSisi || it.shopeeModelName }}</strong>
                        </div>
                      </div>

                      <div class="profit-item-metrics">
                        <span class="profit-item-qty">{{ it.jumlahProduk }} pcs</span>
                        <span v-if="Number(it.hppPerPcs) > 0" class="profit-item-hpp">
                          @ {{ formatRupiah(it.hppPerPcs) }} &bull; Subtotal HPP:
                          <strong>{{ formatRupiah((Number(it.jumlahProduk) || 0) * (Number(it.hppPerPcs) || 0)) }}</strong>
                        </span>
                        <span v-else class="profit-item-hpp-warn">
                          HPP belum diisi
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <table-pagination
      v-if="!loading && filteredOrders.length"
      :total-items="filteredOrders.length"
      :current-page="currentPage"
      :page-size="localPageSize"
      @update:current-page="currentPage = $event"
      @update:page-size="localPageSize = $event"
    ></table-pagination>
  </div>

  <!-- Modal Rincian Potongan Shopee & Edit Biaya Tambahan -->
  <div
    v-if="detailOrder"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    @click.self="closeDetailModal"
  >
    <div class="modal-card modal-lg">
      <div class="modal-header">
        <div>
          <h3 class="modal-title">Rincian Potongan &amp; Profit — {{ detailOrder.shopeeOrderSn }}</h3>
          <p class="modal-subtitle">
            {{ detailOrder.namaPemesan }} &bull; {{ detailOrder.namaStatusShopee || detailOrder.shopeeOrderStatus }}
          </p>
        </div>
        <button
          type="button"
          class="btn btn-ghost btn-icon"
          :disabled="savingBiaya"
          aria-label="Tutup rincian"
          @click="closeDetailModal"
        >
          <span class="material-symbols-rounded">close</span>
        </button>
      </div>

      <div class="modal-body">
        <div class="fee-breakdown-list">
          <div class="fee-row">
            <span>Harga Asli Produk</span>
            <strong>{{ formatRupiah(getFin(detailOrder).originalPrice) }}</strong>
          </div>
          <div v-if="getFin(detailOrder).sellerDiscount > 0" class="fee-row is-deduction">
            <span>Diskon Penjual</span>
            <span>-{{ formatRupiah(getFin(detailOrder).sellerDiscount) }}</span>
          </div>
          <div class="fee-row is-subtotal">
            <span>Omzet Bruto Produk</span>
            <strong>{{ formatRupiah(getFin(detailOrder).grossSales) }}</strong>
          </div>

          <div class="fee-row is-deduction">
            <span>Biaya Komisi / Admin Shopee</span>
            <span>-{{ formatRupiah(getFin(detailOrder).commissionFee) }}</span>
          </div>
          <div class="fee-row is-deduction">
            <span>Biaya Layanan (Gratis Ongkir XTRA / Cashback)</span>
            <span>-{{ formatRupiah(getFin(detailOrder).serviceFee) }}</span>
          </div>
          <div class="fee-row is-deduction">
            <span>Biaya Transaksi</span>
            <span>-{{ formatRupiah(getFin(detailOrder).sellerTransactionFee) }}</span>
          </div>
          <div class="fee-row is-deduction">
            <span>Biaya Proses Pesanan</span>
            <span>-{{ formatRupiah(getFin(detailOrder).orderProcessingFee) }}</span>
          </div>
          <div v-if="getFin(detailOrder).voucherFromSeller > 0" class="fee-row is-deduction">
            <span>Voucher Ditanggung Penjual</span>
            <span>-{{ formatRupiah(getFin(detailOrder).voucherFromSeller) }}</span>
          </div>
          <div v-if="getFin(detailOrder).amsCommissionFee > 0" class="fee-row is-deduction">
            <span>Komisi Shopee Affiliate (AMS)</span>
            <span>-{{ formatRupiah(getFin(detailOrder).amsCommissionFee) }}</span>
          </div>
          <div v-if="getFin(detailOrder).shippingAdjustment > 0" class="fee-row is-deduction">
            <span>Selisih Ongkir / Pengembalian</span>
            <span>-{{ formatRupiah(getFin(detailOrder).shippingAdjustment) }}</span>
          </div>
          <div v-if="getFin(detailOrder).otherShopeeFees !== 0" class="fee-row is-deduction">
            <span>Penyesuaian / Potongan Lainnya</span>
            <span>
              {{ getFin(detailOrder).otherShopeeFees > 0 ? '-' : '+' }}{{ formatRupiah(Math.abs(getFin(detailOrder).otherShopeeFees)) }}
            </span>
          </div>

          <div class="fee-row is-subtotal">
            <span>Total Potongan Shopee</span>
            <strong style="color: var(--accent-danger);">-{{ formatRupiah(getFin(detailOrder).totalShopeeDeductions) }}</strong>
          </div>
          <div class="fee-row is-subtotal">
            <span>Dana Cair Bersih Shopee ({{ getEscrowStatusLabel(detailOrder) }})</span>
            <strong>{{ formatRupiah(getFin(detailOrder).escrowAmount) }}</strong>
          </div>
        </div>

        <div style="margin-top: 16px;">
          <div class="form-label" style="margin-bottom: 6px;">Rincian HPP Produk</div>
          <div class="fee-breakdown-list">
            <div
              v-for="(it, idx) in getOrderProdukItems(detailOrder)"
              :key="it.itemId || idx"
              class="fee-row"
            >
              <span>
                {{ it.namaProduk }}
                <template v-if="it.namaTemplateSisi">({{ it.namaTemplateSisi }})</template>
                &times; {{ it.jumlahProduk }} pcs
                (@ {{ formatRupiah(it.hppPerPcs || 0) }})
              </span>
              <strong>-{{ formatRupiah((Number(it.jumlahProduk) || 0) * (Number(it.hppPerPcs) || 0)) }}</strong>
            </div>
          </div>
        </div>

        <div class="form-group" style="margin-top: 16px; margin-bottom: 0;">
          <label class="form-label" for="profit-biaya-tambahan">
            Biaya Tambahan Opsional (Packing / Lakban / Lainnya)
          </label>
          <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
            <div class="input-prefix-wrap" style="flex: 1; min-width: 200px;">
              <span class="input-prefix-label">Rp</span>
              <input
                id="profit-biaya-tambahan"
                v-model.number="modalBiayaTambahan"
                type="number"
                min="0"
                step="100"
                class="form-control"
                :disabled="savingBiaya"
              />
            </div>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="savingBiaya"
              @click="saveBiayaTambahan"
            >
              <span v-if="savingBiaya" class="spinner spinner-sm"></span>
              <span>{{ savingBiaya ? 'Menyimpan...' : 'Simpan Biaya Tambahan' }}</span>
            </button>
          </div>
        </div>

        <div class="fee-breakdown-list" style="margin-top: 14px;">
          <div class="fee-row is-total">
            <span>Estimasi Total Profit Bersih</span>
            <strong
              :style="{ color: previewModalProfit >= 0 ? 'var(--accent-success)' : 'var(--accent-danger)' }"
            >
              {{ formatRupiah(previewModalProfit) }}
            </strong>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="savingBiaya"
          @click="$emit('go-master')"
        >
          Atur HPP di Master Produk
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="savingBiaya"
          @click="closeDetailModal"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
</div>
</template>

<script>
import TablePagination from './TablePagination.vue';
import { ZcpPesananService } from '../services/pesananService.js';
import { ZcpShopeeSyncService } from '../services/shopeeSyncService.js';
import { mapShopeeStatusLabel } from '../services/shopeeMatchingUtils.js';

var PROFIT_TAB_PRIORITY = {
  'pesanan belum diproses': 1,
  'belum diproses': 1,
  'telah diproses': 2,
  'perlu dikirim': 3,
  'perlu kirim ulang': 4,
  'diproses': 5,
  'dikirim': 6,
  'menunggu konfirmasi': 7,
  'selesai': 8,
  'belum bayar': 9,
  'pengembalian': 10
};

var EXCLUDED_PROFIT_STATUS_RE = /^(pengajuan\s*batal|dibatalkan|di\s*batalkan|batal|cancelled|in_cancel)$/i;

var DEFAULT_PROFIT_STATUS_KEY = 'pesanan belum diproses';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toLocalYmd(date) {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

function getCurrentIsoWeek() {
  var d = new Date();
  var target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  var dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  var yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  var weekNo = Math.ceil(((target - yearStart) / 86400000 + 1) / 7);
  return target.getUTCFullYear() + '-W' + pad2(weekNo);
}

function getIsoWeekBounds(weekStr) {
  var m = String(weekStr || '').match(/^(\d{4})-W(\d{2})$/);
  if (!m) return null;
  var year = parseInt(m[1], 10);
  var week = parseInt(m[2], 10);
  var jan4 = new Date(year, 0, 4);
  var day = jan4.getDay() || 7;
  var monday1 = new Date(year, 0, 4 - (day - 1));
  var start = new Date(monday1.getFullYear(), monday1.getMonth(), monday1.getDate() + (week - 1) * 7);
  var end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
  return { startMs: start.getTime(), endMs: end.getTime() };
}

export default {
  name: 'ProfitShopeeView',
  components: {
    TablePagination: TablePagination
  },
  props: {
    ordersList: {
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
    statusShopeeList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    loading: { type: Boolean, default: false },
    syncingShopee: { type: Boolean, default: false },
    shopeeSyncState: {
      type: Object,
      default: null
    },
    defaultPageSize: {
      type: [Number, String],
      default: 10
    }
  },
  emits: ['notify', 'sync-shopee', 'orders-updated', 'go-master', 'go-settings'],
  data: function () {
    var today = new Date();
    var todayYmd = toLocalYmd(today);
    return {
      timeFilterMode: 'month',
      filterDay: todayYmd,
      filterWeek: getCurrentIsoWeek(),
      filterMonth: today.getFullYear() + '-' + pad2(today.getMonth() + 1),
      filterRangeStart: todayYmd,
      filterRangeEnd: todayYmd,
      searchQuery: '',
      escrowFilter: '',
      statusTab: DEFAULT_PROFIT_STATUS_KEY,
      expandedOrderIds: {},
      brokenImages: {},
      currentPage: 1,
      localPageSize: this.defaultPageSize,
      recalculatingHpp: false,
      detailOrder: null,
      modalBiayaTambahan: 0,
      savingBiaya: false
    };
  },
  watch: {
    defaultPageSize: function (val) {
      this.localPageSize = val;
      this.currentPage = 1;
    },
    timeFilterMode: function () {
      this.currentPage = 1;
    },
    searchQuery: function () {
      this.currentPage = 1;
    },
    escrowFilter: function () {
      this.currentPage = 1;
    },
    statusTab: function () {
      this.currentPage = 1;
    }
  },
  computed: {
    activeTimeBounds: function () {
      if (this.timeFilterMode === 'all') return null;
      if (this.timeFilterMode === 'day' && this.filterDay) {
        var dp = this.filterDay.split('-');
        if (dp.length === 3) {
          var s = new Date(Number(dp[0]), Number(dp[1]) - 1, Number(dp[2]), 0, 0, 0, 0);
          var e = new Date(Number(dp[0]), Number(dp[1]) - 1, Number(dp[2]), 23, 59, 59, 999);
          return { startMs: s.getTime(), endMs: e.getTime() };
        }
      }
      if (this.timeFilterMode === 'week' && this.filterWeek) {
        return getIsoWeekBounds(this.filterWeek);
      }
      if (this.timeFilterMode === 'month' && this.filterMonth) {
        var mp = this.filterMonth.split('-');
        if (mp.length === 2) {
          var ms = new Date(Number(mp[0]), Number(mp[1]) - 1, 1, 0, 0, 0, 0);
          var me = new Date(Number(mp[0]), Number(mp[1]), 0, 23, 59, 59, 999);
          return { startMs: ms.getTime(), endMs: me.getTime() };
        }
      }
      if (this.timeFilterMode === 'range') {
        var startMs = null;
        var endMs = null;
        if (this.filterRangeStart) {
          var rs = this.filterRangeStart.split('-');
          startMs = new Date(Number(rs[0]), Number(rs[1]) - 1, Number(rs[2]), 0, 0, 0, 0).getTime();
        }
        if (this.filterRangeEnd) {
          var re = this.filterRangeEnd.split('-');
          endMs = new Date(Number(re[0]), Number(re[1]) - 1, Number(re[2]), 23, 59, 59, 999).getTime();
        }
        if (startMs !== null || endMs !== null) {
          return { startMs: startMs, endMs: endMs };
        }
      }
      return null;
    },
    activeTimeLabel: function () {
      if (this.timeFilterMode === 'all') return 'Semua Waktu';
      if (this.timeFilterMode === 'day') return 'Tanggal ' + (this.filterDay || '-');
      if (this.timeFilterMode === 'week') return 'Minggu ' + (this.filterWeek || '-');
      if (this.timeFilterMode === 'month') {
        var mp = String(this.filterMonth || '').split('-');
        if (mp.length === 2) {
          var monthDate = new Date(Number(mp[0]), Number(mp[1]) - 1, 1);
          if (!isNaN(monthDate.getTime())) {
            return monthDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
          }
        }
        return 'Bulan ' + (this.filterMonth || '-');
      }
      return (this.filterRangeStart || '...') + ' s/d ' + (this.filterRangeEnd || '...');
    },
    statusTabs: function () {
      var self = this;
      var seen = {};
      var items = [];

      function addStatus(rawName) {
        var nm = String(rawName || '').trim();
        if (!nm) return;
        var low = nm.toLowerCase();
        if (EXCLUDED_PROFIT_STATUS_RE.test(low) || seen[low]) return;
        seen[low] = true;
        items.push({ label: nm, value: low });
      }

      // Pastikan seluruh status dari Master Data selalu tersedia
      (this.statusShopeeList || []).forEach(function (st) {
        addStatus(st && st.namaStatus);
      });

      // Tambahkan juga seluruh status yang benar-benar ada pada data pesanan
      this.baseFilteredOrders.forEach(function (order) {
        addStatus(self.resolveOrderStatusLabel(order));
      });

      // Pastikan tab default tetap tampil meskipun belum ada datanya
      if (!seen[DEFAULT_PROFIT_STATUS_KEY] && !seen['belum diproses']) {
        addStatus('Pesanan Belum Diproses');
      }

      items.sort(function (a, b) {
        var pa = PROFIT_TAB_PRIORITY[a.value] || 50;
        var pb = PROFIT_TAB_PRIORITY[b.value] || 50;
        if (pa !== pb) return pa - pb;
        return a.label.localeCompare(b.label, 'id-ID');
      });

      var tabs = [{ label: 'Semua', value: 'all' }].concat(items);
      if (this.statusTabCounts.__empty__ > 0 || this.statusTab === '__empty__') {
        tabs.push({ label: 'Tanpa Status', value: '__empty__' });
      }
      return tabs;
    },
    activeStatusTabLabel: function () {
      var tabs = this.statusTabs;
      for (var i = 0; i < tabs.length; i++) {
        if (tabs[i].value === this.statusTab) return tabs[i].label;
      }
      return 'Semua';
    },
    baseFilteredOrders: function () {
      var self = this;
      var bounds = this.activeTimeBounds;
      var q = this.searchQuery.trim().toLowerCase();
      var ef = this.escrowFilter;

      return (this.ordersList || []).filter(function (order) {
        if (!order || !order.shopeeOrderSn) return false;
        if (self.isExcludedCancelledOrder(order)) return false;
        if (bounds) {
          var tsMs = self.getOrderTimestampMs(order);
          if (bounds.startMs !== null && tsMs < bounds.startMs) return false;
          if (bounds.endMs !== null && tsMs > bounds.endMs) return false;
        }
        var fin = self.getFin(order);
        var prof = self.getProfit(order);
        if (ef === 'final' && fin.escrowStatus !== 'final') return false;
        if (ef === 'estimated' && fin.escrowStatus !== 'estimated' && fin.escrowStatus !== 'unavailable') {
          return false;
        }
        if (ef === 'missing_hpp' && !prof.hasMissingHpp) return false;

        if (!q) return true;
        var matchSn = (order.shopeeOrderSn || '').toLowerCase().indexOf(q) !== -1;
        var matchBuyer = (order.namaPemesan || '').toLowerCase().indexOf(q) !== -1;
        var matchProd = (order.namaProduk || '').toLowerCase().indexOf(q) !== -1;
        var matchTpl = (order.namaTemplateSisi || '').toLowerCase().indexOf(q) !== -1;
        return matchSn || matchBuyer || matchProd || matchTpl;
      });
    },
    statusTabCounts: function () {
      var self = this;
      var counts = { all: 0, __empty__: 0 };
      this.baseFilteredOrders.forEach(function (order) {
        counts.all += 1;
        var key = self.getOrderStatusKey(order);
        counts[key] = (counts[key] || 0) + 1;
      });
      return counts;
    },
    filteredOrders: function () {
      var self = this;
      if (this.statusTab === 'all') return this.baseFilteredOrders;
      return this.baseFilteredOrders.filter(function (order) {
        return self.getOrderStatusKey(order) === self.statusTab;
      });
    },
    paginatedOrders: function () {
      if (this.localPageSize === 'all') return this.filteredOrders;
      var size = Number(this.localPageSize) || 10;
      var start = (this.currentPage - 1) * size;
      return this.filteredOrders.slice(start, start + size);
    },
    summaryMetrics: function () {
      var totalGrossSales = 0;
      var totalShopeeDeductions = 0;
      var totalEscrow = 0;
      var totalHppAndExtra = 0;
      var totalProfit = 0;
      var validOrderCount = 0;
      var totalPcs = 0;
      var missingHppCount = 0;
      var finalEscrowCount = 0;

      var self = this;
      this.filteredOrders.forEach(function (order) {
        var fin = self.getFin(order);
        var prof = self.getProfit(order);
        if (fin.escrowStatus === 'cancelled') return;

        validOrderCount += 1;
        totalPcs += ZcpPesananService.getOrderTotalQty(order);
        totalGrossSales += Number(fin.grossSales) || 0;
        totalShopeeDeductions += Number(fin.totalShopeeDeductions) || 0;
        totalEscrow += Number(fin.escrowAmount) || 0;
        totalHppAndExtra += (Number(prof.totalHpp) || 0) + (Number(prof.biayaTambahan) || 0);
        totalProfit += Number(prof.totalProfit) || 0;
        if (prof.hasMissingHpp) missingHppCount += 1;
        if (fin.escrowStatus === 'final') finalEscrowCount += 1;
      });

      var avgDeductionPercent =
        totalGrossSales > 0 ? Math.round((totalShopeeDeductions / totalGrossSales) * 1000) / 10 : 0;
      var avgMarginPercent =
        totalGrossSales > 0 ? Math.round((totalProfit / totalGrossSales) * 1000) / 10 : 0;
      var escrowPercent =
        totalGrossSales > 0 ? Math.round((totalEscrow / totalGrossSales) * 1000) / 10 : 0;

      return {
        totalGrossSales: Math.round(totalGrossSales),
        totalShopeeDeductions: Math.round(totalShopeeDeductions),
        totalEscrow: Math.round(totalEscrow),
        totalHppAndExtra: Math.round(totalHppAndExtra),
        totalProfit: Math.round(totalProfit),
        validOrderCount: validOrderCount,
        totalPcs: totalPcs,
        missingHppCount: missingHppCount,
        finalEscrowCount: finalEscrowCount,
        escrowPercent: escrowPercent,
        avgDeductionPercent: avgDeductionPercent,
        avgMarginPercent: avgMarginPercent
      };
    },
    previewModalProfit: function () {
      if (!this.detailOrder) return 0;
      var fin = this.getFin(this.detailOrder);
      var prof = this.getProfit(this.detailOrder);
      var extra = Math.max(0, Math.round(Number(this.modalBiayaTambahan) || 0));
      return Math.round((Number(fin.escrowAmount) || 0) - (Number(prof.totalHpp) || 0) - extra);
    }
  },
  methods: {
    isOrderExpanded: function (orderId) {
      return Boolean(orderId && this.expandedOrderIds[orderId]);
    },
    toggleOrderExpanded: function (orderId) {
      if (!orderId) return;
      this.expandedOrderIds = Object.assign({}, this.expandedOrderIds, {
        [orderId]: !this.expandedOrderIds[orderId]
      });
    },
    getOrderTotalQty: function (order) {
      return ZcpPesananService.getOrderTotalQty(order);
    },
    markImageBroken: function (url) {
      var clean = String(url || '').trim();
      if (!clean || this.brokenImages[clean]) return;
      this.brokenImages = Object.assign({}, this.brokenImages, {
        [clean]: true
      });
    },
    resolveItemImage: function (item) {
      if (!item) return '';
      var candidates = [];
      if (item.imageUrl && String(item.imageUrl).trim()) {
        candidates.push(String(item.imageUrl).trim());
      }
      var list = Array.isArray(this.produkList) ? this.produkList : [];
      var itemNameLow = String(item.namaProduk || '').trim().toLowerCase();
      var matchedProd = null;
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (!p) continue;
        if (
          (item.produkId && p.id === item.produkId) ||
          (itemNameLow && p.namaProduk && String(p.namaProduk).trim().toLowerCase() === itemNameLow)
        ) {
          matchedProd = p;
          break;
        }
      }
      if (matchedProd) {
        var tpls = Array.isArray(matchedProd.templateSisi) ? matchedProd.templateSisi : [];
        var tplNameLow = String(item.namaTemplateSisi || item.shopeeModelName || '').trim().toLowerCase();
        for (var t = 0; t < tpls.length; t++) {
          var tpl = tpls[t];
          if (!tpl || !tpl.imageUrl) continue;
          if (
            (item.templateSisiId && tpl.id === item.templateSisiId) ||
            (tplNameLow && tpl.namaTemplate && String(tpl.namaTemplate).trim().toLowerCase() === tplNameLow)
          ) {
            candidates.push(String(tpl.imageUrl).trim());
            break;
          }
        }
        if (matchedProd.imageUrl && String(matchedProd.imageUrl).trim()) {
          candidates.push(String(matchedProd.imageUrl).trim());
        }
        if (Array.isArray(matchedProd.images) && matchedProd.images.length) {
          for (var im = 0; im < matchedProd.images.length; im++) {
            if (matchedProd.images[im] && String(matchedProd.images[im]).trim()) {
              candidates.push(String(matchedProd.images[im]).trim());
              break;
            }
          }
        }
      }
      for (var c = 0; c < candidates.length; c++) {
        if (candidates[c] && !this.brokenImages[candidates[c]]) {
          return candidates[c];
        }
      }
      return '';
    },
    resolveOrderStatusLabel: function (order) {
      if (!order) return '';
      var direct = String(order.namaStatusShopee || '').trim();
      if (direct) return direct;
      var statusId = String(order.statusShopeeId || '').trim();
      if (statusId && Array.isArray(this.statusShopeeList)) {
        for (var i = 0; i < this.statusShopeeList.length; i++) {
          var st = this.statusShopeeList[i];
          if (st && String(st.id || '').trim() === statusId) {
            return String(st.namaStatus || '').trim();
          }
        }
      }
      var code = String(order.shopeeOrderStatus || '').trim();
      if (code) {
        return mapShopeeStatusLabel(code);
      }
      return '';
    },
    getOrderStatusKey: function (order) {
      var label = this.resolveOrderStatusLabel(order).trim();
      return label ? label.toLowerCase() : '__empty__';
    },
    isExcludedCancelledOrder: function (order) {
      if (!order) return false;
      var code = String(order.shopeeOrderStatus || '').toUpperCase().trim();
      if (code === 'CANCELLED' || code === 'IN_CANCEL') return true;
      var fin = this.getFin(order);
      if (fin && fin.escrowStatus === 'cancelled') return true;
      var labelLow = this.resolveOrderStatusLabel(order).toLowerCase().trim();
      return EXCLUDED_PROFIT_STATUS_RE.test(labelLow);
    },
    formatRupiah: function (val) {
      return 'Rp ' + Math.round(Number(val) || 0).toLocaleString('id-ID');
    },
    getOrderTimestampMs: function (order) {
      if (order && order.shopeeCreateTime) {
        return Number(order.shopeeCreateTime) * 1000;
      }
      return ZcpPesananService.getTimestampMs(order && order.createdAt);
    },
    formatOrderDateTime: function (order) {
      var ms = this.getOrderTimestampMs(order);
      if (!ms) return '-';
      return new Date(ms).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    },
    getOrderProdukItems: function (order) {
      return ZcpPesananService.getOrderProdukItems(order);
    },
    getFin: function (order) {
      return (
        (order && order.shopeeFinancial) || {
          escrowStatus: 'unavailable',
          grossSales: 0,
          originalPrice: 0,
          sellerDiscount: 0,
          voucherFromSeller: 0,
          commissionFee: 0,
          serviceFee: 0,
          sellerTransactionFee: 0,
          orderProcessingFee: 0,
          amsCommissionFee: 0,
          shippingAdjustment: 0,
          otherShopeeFees: 0,
          totalShopeeDeductions: 0,
          escrowAmount: 0
        }
      );
    },
    getProfit: function (order) {
      return (
        (order && order.profitSummary) || {
          pendapatanBersihShopee: 0,
          totalHpp: 0,
          biayaTambahan: 0,
          totalProfit: 0,
          marginPercent: 0,
          hasMissingHpp: true
        }
      );
    },
    getTotalCost: function (order) {
      var p = this.getProfit(order);
      return (Number(p.totalHpp) || 0) + (Number(p.biayaTambahan) || 0);
    },
    getEscrowStatusLabel: function (order) {
      var s = this.getFin(order).escrowStatus;
      if (s === 'final') return 'Escrow Final';
      if (s === 'estimated') return 'Estimasi Shopee';
      if (s === 'cancelled') return 'Dibatalkan';
      return 'Menunggu Escrow';
    },
    getEscrowBadgeClass: function (order) {
      var s = this.getFin(order).escrowStatus;
      if (s === 'final') return 'done';
      if (s === 'cancelled') return 'neutral';
      return 'active';
    },
    openDetailModal: function (order) {
      this.detailOrder = order;
      this.modalBiayaTambahan = Number(this.getProfit(order).biayaTambahan) || 0;
    },
    closeDetailModal: function () {
      if (this.savingBiaya) return;
      this.detailOrder = null;
    },
    saveBiayaTambahan: async function () {
      if (!this.detailOrder || this.savingBiaya) return;
      this.savingBiaya = true;
      try {
        var fin = this.getFin(this.detailOrder);
        var prof = this.getProfit(this.detailOrder);
        var extra = Math.max(0, Math.round(Number(this.modalBiayaTambahan) || 0));
        var totalProfit = Math.round((Number(fin.escrowAmount) || 0) - (Number(prof.totalHpp) || 0) - extra);
        var marginPercent =
          fin.grossSales > 0 ? Math.round((totalProfit / fin.grossSales) * 1000) / 10 : 0;

        var nextProfit = Object.assign({}, prof, {
          biayaTambahan: extra,
          totalProfit: totalProfit,
          marginPercent: marginPercent
        });

        await ZcpPesananService.updateOrderBiayaTambahanAndProfit(
          this.detailOrder.id,
          extra,
          nextProfit,
          this.detailOrder.shopeeOrderSn || this.detailOrder.namaPemesan
        );

        this.detailOrder.profitSummary = nextProfit;
        this.$emit('orders-updated');
        this.$emit('notify', {
          type: 'success',
          message: 'Biaya tambahan & Total Profit berhasil diperbarui.'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan biaya tambahan.'
        });
      } finally {
        this.savingBiaya = false;
      }
    },
    handleRecalculateHpp: async function () {
      if (this.recalculatingHpp) return;
      if (!this.filteredOrders.length) return;
      this.recalculatingHpp = true;
      try {
        var res = await ZcpShopeeSyncService.recalculateAllOrdersProfitFromMaster(
          this.filteredOrders,
          this.produkList
        );
        this.$emit('orders-updated');
        this.$emit('notify', {
          type: 'success',
          message: 'Total Profit berhasil dihitung ulang untuk ' + res.updatedCount + ' pesanan.'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menghitung ulang profit dari HPP Master.'
        });
      } finally {
        this.recalculatingHpp = false;
      }
    }
  }
};
</script>
