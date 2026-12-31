<template>
<div>
  <div class="tabs-bar" role="tablist" aria-label="Kategori Pengaturan">
    <button
      type="button"
      role="tab"
      :aria-selected="activeTab === 'umum'"
      class="tab-btn"
      :class="{ active: activeTab === 'umum' }"
      @click="activeTab = 'umum'"
    >
      <span class="material-symbols-rounded" style="font-size: 19px;">tune</span>
      <span>Umum &amp; Tampilan</span>
    </button>

    <button
      type="button"
      role="tab"
      :aria-selected="activeTab === 'shopee'"
      class="tab-btn"
      :class="{ active: activeTab === 'shopee' }"
      @click="activeTab = 'shopee'"
    >
      <span class="material-symbols-rounded" style="font-size: 19px;">local_mall</span>
      <span>Shopee API &amp; Sync</span>
    </button>

    <button
      type="button"
      role="tab"
      :aria-selected="activeTab === 'drive'"
      class="tab-btn"
      :class="{ active: activeTab === 'drive' }"
      @click="activeTab = 'drive'"
    >
      <span class="material-symbols-rounded" style="font-size: 19px;">cloud_upload</span>
      <span>Google Drive API</span>
    </button>

    <button
      type="button"
      role="tab"
      :aria-selected="activeTab === 'ai'"
      class="tab-btn"
      :class="{ active: activeTab === 'ai' }"
      @click="activeTab = 'ai'"
    >
      <span class="material-symbols-rounded" style="font-size: 19px;">smart_toy</span>
      <span>AI Gemini</span>
    </button>

    <button
      type="button"
      role="tab"
      :aria-selected="activeTab === 'data'"
      class="tab-btn"
      :class="{ active: activeTab === 'data' }"
      @click="activeTab = 'data'"
    >
      <span class="material-symbols-rounded" style="font-size: 19px;">delete_sweep</span>
      <span>Manajemen Data</span>
    </button>
  </div>

  <!-- TAB 1: Umum & Tampilan -->
  <div v-if="activeTab === 'umum'" class="settings-grid">
    <div style="display: flex; flex-direction: column; gap: 16px;">
      <!-- Kartu Tampilan Operasional -->
      <div class="card">
        <div class="card-header-simple">
          <div>
            <h2>Tampilan Menu Operasional</h2>
            <p>Atur apakah pesanan yang sudah selesai tetap ditampilkan di menu Operasional.</p>
          </div>
          <span class="material-symbols-rounded" style="color: var(--text-muted);">view_agenda</span>
        </div>
        <div class="card-body">
          <label
            for="setting-show-completed-operasional"
            class="setting-checklist-card"
            :class="{ checked: showCompletedOperasional }"
          >
            <input
              id="setting-show-completed-operasional"
              v-model="showCompletedOperasional"
              type="checkbox"
              class="setting-checklist-input"
              :disabled="savingOperasionalSetting || savingSettings"
              @change="saveOperasionalSetting"
            />
            <div class="setting-checklist-content">
              <div class="setting-checklist-title">
                <span>Tampilkan pesanan selesai di operasional</span>
                <span v-if="savingOperasionalSetting" class="spinner spinner-sm"></span>
                <span
                  v-else
                  class="status-badge"
                  :class="showCompletedOperasional ? 'done' : 'neutral'"
                >
                  {{ showCompletedOperasional ? 'Aktif' : 'Nonaktif' }}
                </span>
              </div>
              <div class="form-hint" style="margin-top: 4px;">
                Jika tidak dicentang, menu Operasional hanya menampilkan pesanan yang belum selesai dan menyembunyikan garis pemisah &ldquo;Pesanan Selesai&rdquo;.
              </div>
            </div>
          </label>
        </div>
      </div>

      <!-- Kartu Default Pagination -->
      <div class="card">
        <div class="card-header-simple">
          <div>
            <h2>Default Pagination Tabel</h2>
            <p>Atur jumlah baris bawaan di seluruh tabel (dapat diubah langsung per tabel).</p>
          </div>
          <span class="material-symbols-rounded" style="color: var(--text-muted);">table_rows</span>
        </div>
        <div class="card-body">
          <div class="setting-option-grid">
            <label
              v-for="opt in pageOptions"
              :key="String(opt.value)"
              class="setting-option-card"
              :class="{ selected: selectedPageSize === opt.value }"
            >
              <input
                type="radio"
                name="default-page-size"
                :value="opt.value"
                v-model="selectedPageSize"
              />
              <div>
                <div class="setting-option-title">{{ opt.label }}</div>
                <div class="form-hint">{{ opt.desc }}</div>
              </div>
            </label>
          </div>

          <div style="margin-top: 16px; display: flex; justify-content: flex-end;">
            <button
              type="button"
              class="btn btn-primary"
              :disabled="savingSettings"
              @click="saveSettings"
            >
              <span v-if="savingSettings" class="spinner spinner-sm"></span>
              <span>{{ savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <div style="display: flex; flex-direction: column; gap: 16px;">
      <div class="card">
        <div class="card-header-simple">
          <div>
            <h2>Profil Superadmin</h2>
            <p>Nama ini muncul pada label "Selesai oleh..." dan Log Aktivitas.</p>
          </div>
          <span class="role-badge superadmin">Superadmin</span>
        </div>
        <form class="card-body" @submit.prevent="saveProfileName">
          <div class="form-group">
            <label class="form-label" for="superadmin-email">Email Akun</label>
            <input
              id="superadmin-email"
              type="text"
              class="form-control"
              :value="userProfile.email"
              disabled
            />
          </div>
          <div class="form-group">
            <label class="form-label" for="superadmin-nama">Nama Tampilan</label>
            <input
              id="superadmin-nama"
              v-model="superadminName"
              type="text"
              class="form-control"
              placeholder="Contoh: Owner ZCP"
              :disabled="savingProfile"
              required
            />
          </div>
          <div style="display: flex; justify-content: flex-end;">
            <button type="submit" class="btn btn-primary" :disabled="savingProfile">
              <span v-if="savingProfile" class="spinner spinner-sm"></span>
              <span>{{ savingProfile ? 'Menyimpan...' : 'Simpan Nama' }}</span>
            </button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-header-simple">
          <div>
            <h2>Tampilan Aplikasi</h2>
            <p>Sesuaikan tema terang atau gelap pada perangkat ini.</p>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            @click="$emit('toggle-theme')"
          >
            <span class="material-symbols-rounded" style="font-size: 18px;">
              {{ theme === 'dark' ? 'light_mode' : 'dark_mode' }}
            </span>
            <span>{{ theme === 'dark' ? 'Light Mode' : 'Dark Mode' }}</span>
          </button>
        </div>
      </div>

      <!-- Kartu URL Google Apps Script (GAS_URL) -->
      <div class="card">
        <div class="card-header-simple">
          <div>
            <h2>URL Google Apps Script (GAS_URL)</h2>
            <p>Endpoint Web App <code>code.gs</code> untuk koneksi Shopee API &amp; sinkronisasi otomatis.</p>
          </div>
          <span class="material-symbols-rounded" style="color: var(--accent-info);">link</span>
        </div>
        <form class="card-body" @submit.prevent="saveGasUrl">
          <div class="form-group">
            <label class="form-label" for="general-gas-url">URL Web App Google Apps Script (/exec)</label>
            <input
              id="general-gas-url"
              v-model="generalGasUrl"
              type="url"
              class="form-control"
              placeholder="https://script.google.com/macros/s/.../exec"
              :disabled="savingGasUrl"
            />
            <div class="form-hint">
              Wajib berakhiran <code>/exec</code>. Disimpan di Firestore (tidak lagi di-hardcode di <code>firebase-config.js</code>).
            </div>
          </div>
          <div style="display: flex; justify-content: flex-end;">
            <button type="submit" class="btn btn-primary" :disabled="savingGasUrl">
              <span v-if="savingGasUrl" class="spinner spinner-sm"></span>
              <span>{{ savingGasUrl ? 'Menyimpan...' : 'Simpan GAS URL' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>

  <!-- TAB 2: Shopee API & Sync (Ringkas & Fungsional) -->
  <div v-else-if="activeTab === 'shopee'" style="max-width: 820px; display: flex; flex-direction: column; gap: 16px;">
    <div v-if="!effectiveGasUrl" class="alert alert-warning" role="alert" style="margin-bottom: 0;">
      <span class="material-symbols-rounded">warning</span>
      <div style="flex: 1;">
        <strong>URL Google Apps Script (GAS_URL) belum diisi.</strong>
        <div class="form-hint" style="margin-top: 2px;">
          Isi URL Web App <code>code.gs</code> terlebih dahulu pada tab <strong>Umum &amp; Tampilan</strong> agar fitur Shopee API &amp; Sync dapat berjalan.
        </div>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          style="margin-top: 8px;"
          @click="activeTab = 'umum'"
        >
          <span>Isi GAS_URL di Umum &amp; Tampilan</span>
        </button>
      </div>
    </div>

    <!-- 1. Ambil Semua Pesanan -->
    <div class="card">
      <div class="card-header-simple">
        <div>
          <h2>Ambil Semua Pesanan Shopee</h2>
          <p>Tarik seluruh pesanan dari Shopee (Pesanan Belum Diproses &amp; Telah Diproses) ke sistem via <code>code.gs</code>.</p>
        </div>
        <span class="material-symbols-rounded" style="color: #ea580c;">shopping_bag</span>
      </div>
      <div class="card-body">
        <div
          v-if="shopeeSyncState && (shopeeSyncState.lastSyncSummary || shopeeSyncState.lastError)"
          class="shopee-sync-summary-box"
          style="margin-bottom: 14px;"
        >
          <div v-if="shopeeSyncState.lastSyncSummary" class="form-hint" style="margin: 0;">
            <strong>Sync Terakhir:</strong> {{ shopeeSyncState.lastSyncSummary }}
          </div>
          <div v-if="shopeeSyncState.lastError" style="color: var(--accent-danger); font-size: 12px; margin-top: 4px;">
            <strong>Error:</strong> {{ shopeeSyncState.lastError }}
          </div>
        </div>

        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
          <span class="form-hint">
            Menarik pesanan baru, memperbarui status pengiriman, dan menghitung potongan/profit Shopee secara otomatis.
          </span>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="syncingShopee || exportingCatalog || catalogLoading || catalogImporting || !effectiveGasUrl"
            @click="$emit('sync-shopee')"
          >
            <span v-if="syncingShopee" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 18px;">sync</span>
            <span>{{ syncingShopee ? 'Mengambil Pesanan...' : 'Ambil Semua Pesanan' }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 2. Ambil Semua Produk -->
    <div class="card">
      <div class="card-header-simple">
        <div>
          <h2>Ambil Semua Produk (Katalog Shopee)</h2>
          <p>Ekspor seluruh produk, galeri foto, dan variasi dari toko Shopee ke Master Data Produk.</p>
        </div>
        <span class="material-symbols-rounded" style="color: var(--accent-info);">inventory_2</span>
      </div>
      <div class="card-body">
        <div v-if="exportingCatalog || exportProgressText" class="catalog-export-banner" role="status" style="margin: 0 0 14px 0; border-radius: var(--radius-sm);">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span v-if="exportingCatalog" class="spinner spinner-sm" style="border-color: var(--border-strong); border-top-color: var(--accent-info);"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 18px; color: var(--accent-success);">check_circle</span>
            <span style="font-size: 13px; font-weight: 600;">{{ exportProgressText }}</span>
          </div>
          <button
            v-if="!exportingCatalog"
            type="button"
            class="btn btn-ghost btn-icon"
            style="min-height: 28px; width: 28px;"
            aria-label="Tutup status export"
            @click="exportProgressText = ''"
          >
            <span class="material-symbols-rounded" style="font-size: 16px;">close</span>
          </button>
        </div>

        <div v-if="syncingStorefront || storefrontSyncText" class="catalog-export-banner" role="status" style="margin: 0 0 14px 0; border-radius: var(--radius-sm);">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span v-if="syncingStorefront" class="spinner spinner-sm" style="border-color: var(--border-strong); border-top-color: var(--accent-success);"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 18px; color: var(--accent-success);">storefront</span>
            <span style="font-size: 13px; font-weight: 600;">{{ storefrontSyncText }}</span>
          </div>
          <button
            v-if="!syncingStorefront"
            type="button"
            class="btn btn-ghost btn-icon"
            style="min-height: 28px; width: 28px;"
            aria-label="Tutup status sinkronisasi toko"
            @click="storefrontSyncText = ''"
          >
            <span class="material-symbols-rounded" style="font-size: 16px;">close</span>
          </button>
        </div>

        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
          <span class="form-hint">
            HPP &amp; sisi sablon di Master Data tetap dipertahankan. Klik <strong>Sinkronkan Toko Online</strong> agar produk tampil untuk pengunjung tanpa login (HPP otomatis disembunyikan).
          </span>
          <div class="action-group" style="flex-wrap: wrap;">
            <button
              type="button"
              class="btn btn-secondary"
              :disabled="syncingStorefront || exportingCatalog"
              @click="syncCatalogToStorefront"
            >
              <span v-if="syncingStorefront" class="spinner spinner-sm"></span>
              <span v-else class="material-symbols-rounded" style="font-size: 18px;">storefront</span>
              <span>{{ syncingStorefront ? 'Menyinkronkan...' : 'Sinkronkan Toko Online' }}</span>
            </button>
            <button
              type="button"
              class="btn btn-secondary"
              :disabled="exportingCatalog || syncingShopee || !effectiveGasUrl"
              @click="openCatalogModal"
            >
              <span class="material-symbols-rounded" style="font-size: 18px;">preview</span>
              <span>Preview &amp; Pilih Katalog</span>
            </button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="exportingCatalog || syncingShopee || syncingShopeePrices || !effectiveGasUrl"
              @click="exportCatalogToFirestore"
            >
              <span v-if="exportingCatalog" class="spinner spinner-sm"></span>
              <span v-else class="material-symbols-rounded" style="font-size: 18px;">cloud_sync</span>
              <span>{{ exportingCatalog ? 'Mengambil Produk...' : 'Ambil Semua Produk' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. Sinkronisasi Harga Produk dari Shopee -->
    <div class="card">
      <div class="card-header-simple">
        <div>
          <h2>Sinkronisasi Harga Produk dari Shopee</h2>
          <p>Tarik harga normal (<code>original_price</code>) &amp; promo terbaru dari Shopee ke Master Data Produk yang sudah ada tanpa mengubah HPP, sisi sablon, kategori, atau membuat produk baru.</p>
        </div>
        <span class="material-symbols-rounded" style="color: var(--accent-success);">price_change</span>
      </div>
      <div class="card-body">
        <div v-if="syncingShopeePrices || priceSyncProgressText" class="catalog-export-banner" role="status" style="margin: 0 0 14px 0; border-radius: var(--radius-sm);">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span v-if="syncingShopeePrices" class="spinner spinner-sm" style="border-color: var(--border-strong); border-top-color: var(--accent-success);"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 18px; color: var(--accent-success);">check_circle</span>
            <span style="font-size: 13px; font-weight: 600;">{{ priceSyncProgressText }}</span>
          </div>
          <button
            v-if="!syncingShopeePrices"
            type="button"
            class="btn btn-ghost btn-icon"
            style="min-height: 28px; width: 28px;"
            aria-label="Tutup status sinkronisasi harga"
            @click="priceSyncProgressText = ''"
          >
            <span class="material-symbols-rounded" style="font-size: 16px;">close</span>
          </button>
        </div>

        <div v-if="priceSyncError" class="ai-config-status error" style="margin-bottom: 12px;">
          <span class="material-symbols-rounded" style="font-size: 18px;">error</span>
          <span>{{ priceSyncError }}</span>
        </div>

        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
          <span class="form-hint">
            Hanya memperbarui dokumen yang harganya berubah (hemat kuota Firestore). Harga promo aktif disimpan terpisah sebagai info badge.
          </span>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="syncingShopeePrices || exportingCatalog || syncingShopee || !effectiveGasUrl"
            @click="syncShopeePricesToFirestore"
          >
            <span v-if="syncingShopeePrices" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 18px;">sync</span>
            <span>{{ syncingShopeePrices ? 'Menyinkronkan Harga...' : 'Sinkronkan Harga dari Shopee' }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 4. Ambil Pesanan Otomatis (Trigger code.gs) -->
    <div class="card">
      <div class="card-header-simple">
        <div>
          <h2>Ambil Pesanan Otomatis (<code>code.gs</code>)</h2>
          <p>Aktifkan atau nonaktifkan trigger otomatis di Google Apps Script agar pesanan ditarik tiap 15 menit (24/7).</p>
        </div>
        <span
          class="status-badge"
          :class="gasAutoTriggerActive === true ? 'done' : gasAutoTriggerActive === false ? 'neutral' : 'warn'"
        >
          <span class="material-symbols-rounded" style="font-size: 14px;">
            {{ gasAutoTriggerActive === true ? 'bolt' : gasAutoTriggerActive === false ? 'pause_circle' : 'help' }}
          </span>
          <span>
            {{
              checkingGasTrigger
                ? 'Memeriksa...'
                : gasAutoTriggerActive === true
                  ? 'Aktif (Tiap 15 Menit)'
                  : gasAutoTriggerActive === false
                    ? 'Nonaktif'
                    : 'Belum Dicek'
            }}
          </span>
        </span>
      </div>
      <div class="card-body">
        <div
          v-if="gasTriggerError"
          class="ai-config-status error"
          style="margin-bottom: 12px;"
        >
          <span class="material-symbols-rounded" style="font-size: 18px;">error</span>
          <span>{{ gasTriggerError }}</span>
        </div>

        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
          <span class="form-hint">
            Berjalan langsung di server <code>code.gs</code> walaupun web app sedang ditutup.
          </span>
          <div class="action-group" style="flex-wrap: wrap;">
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              :disabled="checkingGasTrigger || togglingGasTrigger || !effectiveGasUrl"
              @click="checkGasAutoTriggerStatus"
            >
              <span v-if="checkingGasTrigger" class="spinner spinner-sm"></span>
              <span v-else class="material-symbols-rounded" style="font-size: 16px;">refresh</span>
              <span>Cek Status</span>
            </button>

            <button
              type="button"
              class="btn btn-success"
              :disabled="togglingGasTrigger || checkingGasTrigger || !effectiveGasUrl || gasAutoTriggerActive === true"
              @click="setGasAutoTrigger(true)"
            >
              <span v-if="togglingGasTrigger && gasTriggerTarget === true" class="spinner spinner-sm"></span>
              <span v-else class="material-symbols-rounded" style="font-size: 18px;">play_circle</span>
              <span>Aktifkan Otomatis</span>
            </button>

            <button
              type="button"
              class="btn btn-danger"
              :disabled="togglingGasTrigger || checkingGasTrigger || !effectiveGasUrl || gasAutoTriggerActive === false"
              @click="setGasAutoTrigger(false)"
            >
              <span v-if="togglingGasTrigger && gasTriggerTarget === false" class="spinner spinner-sm"></span>
              <span v-else class="material-symbols-rounded" style="font-size: 18px;">stop_circle</span>
              <span>Nonaktifkan Otomatis</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 5. Schedule Cek Rata-rata Potongan Produk (Tiap 6 Jam) -->
    <div class="card">
      <div class="card-header-simple">
        <div>
          <h2>Schedule Cek Rata-rata Potongan Produk (<code>code.gs</code>)</h2>
          <p>Menghitung rata-rata potongan riil Shopee tiap produk otomatis setiap <strong>6 jam sekali</strong> sesuai jumlah sampel di <strong>Harga Shopee &rarr; Pengaturan Harga</strong>.</p>
        </div>
        <span
          class="status-badge"
          :class="avgFeeTriggerActive === true ? 'done' : avgFeeTriggerActive === false ? 'neutral' : 'warn'"
        >
          <span class="material-symbols-rounded" style="font-size: 14px;">
            {{ avgFeeTriggerActive === true ? 'schedule' : avgFeeTriggerActive === false ? 'pause_circle' : 'help' }}
          </span>
          <span>
            {{
              checkingAvgTrigger
                ? 'Memeriksa...'
                : avgFeeTriggerActive === true
                  ? 'Aktif (Tiap 6 Jam)'
                  : avgFeeTriggerActive === false
                    ? 'Nonaktif'
                    : 'Belum Dicek'
            }}
          </span>
        </span>
      </div>
      <div class="card-body">
        <div
          v-if="avgFeeLastSummary || avgFeeTriggerError"
          class="shopee-sync-summary-box"
          style="margin-bottom: 14px;"
        >
          <div v-if="avgFeeLastSummary" class="form-hint" style="margin: 0;">
            <strong>Terakhir Dicek:</strong> {{ avgFeeLastSummary }}
            <span v-if="avgFeeLastRunAt"> ({{ formatAvgFeeTime(avgFeeLastRunAt) }})</span>
          </div>
          <div v-if="avgFeeTriggerError" style="color: var(--accent-danger); font-size: 12px; margin-top: 4px;">
            <strong>Error:</strong> {{ avgFeeTriggerError }}
          </div>
        </div>

        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
          <span class="form-hint">
            Hasil disimpan ke 1 dokumen ringkasan Firestore untuk hemat kuota.
          </span>
          <div class="action-group" style="flex-wrap: wrap;">
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              :disabled="checkingAvgTrigger || togglingAvgTrigger || syncingAvgFees || !effectiveGasUrl"
              @click="checkAvgFeeTriggerStatus"
            >
              <span v-if="checkingAvgTrigger" class="spinner spinner-sm"></span>
              <span v-else class="material-symbols-rounded" style="font-size: 16px;">refresh</span>
              <span>Cek Status</span>
            </button>

            <button
              type="button"
              class="btn btn-success btn-sm"
              :disabled="togglingAvgTrigger || checkingAvgTrigger || !effectiveGasUrl || avgFeeTriggerActive === true"
              @click="setAvgFeeTrigger(true)"
            >
              <span v-if="togglingAvgTrigger && avgFeeTriggerTarget === true" class="spinner spinner-sm"></span>
              <span v-else class="material-symbols-rounded" style="font-size: 16px;">schedule</span>
              <span>Aktifkan 6 Jam</span>
            </button>

            <button
              type="button"
              class="btn btn-danger btn-sm"
              :disabled="togglingAvgTrigger || checkingAvgTrigger || !effectiveGasUrl || avgFeeTriggerActive === false"
              @click="setAvgFeeTrigger(false)"
            >
              <span v-if="togglingAvgTrigger && avgFeeTriggerTarget === false" class="spinner spinner-sm"></span>
              <span v-else class="material-symbols-rounded" style="font-size: 16px;">stop_circle</span>
              <span>Nonaktifkan</span>
            </button>

            <button
              type="button"
              class="btn btn-primary btn-sm"
              :disabled="syncingAvgFees || !effectiveGasUrl"
              @click="runAverageFeeSyncNow"
            >
              <span v-if="syncingAvgFees" class="spinner spinner-sm"></span>
              <span v-else class="material-symbols-rounded" style="font-size: 16px;">calculate</span>
              <span>{{ syncingAvgFees ? 'Menghitung...' : 'Hitung Rata-rata Sekarang' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- TAB 3: Google Drive API -->
  <div v-else-if="activeTab === 'drive'" style="max-width: 820px;">
    <div class="card">
      <div class="card-header-simple">
        <div>
          <h2>Konfigurasi Google Drive API (Maks. 100 MB)</h2>
          <p>Upload file desain &amp; sablon langsung ke Google Drive API v3 tanpa Apps Script dan tanpa login Google user.</p>
        </div>
        <span class="material-symbols-rounded" style="color: var(--accent-info);">cloud_upload</span>
      </div>
      <form class="card-body" @submit.prevent="saveDriveConfig">
        <div class="form-group">
          <label class="form-label" for="drive-client-id">OAuth Client ID</label>
          <input
            id="drive-client-id"
            v-model="driveClientId"
            type="text"
            class="form-control"
            placeholder="1234567890-xxxx.apps.googleusercontent.com"
            autocomplete="off"
            :disabled="savingDriveConfig || testingDrive"
          />
        </div>

        <div class="form-group">
          <label class="form-label" for="drive-client-secret">OAuth Client Secret</label>
          <div style="position: relative; display: flex; align-items: center;">
            <input
              id="drive-client-secret"
              v-model="driveClientSecret"
              :type="showDriveSecret ? 'text' : 'password'"
              class="form-control"
              style="padding-right: 44px;"
              placeholder="GOCSPX-..."
              autocomplete="off"
              :disabled="savingDriveConfig || testingDrive"
            />
            <button
              type="button"
              class="btn btn-ghost btn-icon-sm"
              style="position: absolute; right: 6px;"
              :title="showDriveSecret ? 'Sembunyikan Client Secret' : 'Lihat Client Secret'"
              @click="showDriveSecret = !showDriveSecret"
            >
              <span class="material-symbols-rounded" style="font-size: 18px;">
                {{ showDriveSecret ? 'visibility_off' : 'visibility' }}
              </span>
            </button>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="drive-refresh-token">OAuth Refresh Token (Permanen)</label>
          <div style="position: relative; display: flex; align-items: center;">
            <input
              id="drive-refresh-token"
              v-model="driveRefreshToken"
              :type="showDriveRefreshToken ? 'text' : 'password'"
              class="form-control"
              style="padding-right: 44px;"
              placeholder="1//04..."
              autocomplete="off"
              :disabled="savingDriveConfig || testingDrive"
            />
            <button
              type="button"
              class="btn btn-ghost btn-icon-sm"
              style="position: absolute; right: 6px;"
              :title="showDriveRefreshToken ? 'Sembunyikan Refresh Token' : 'Lihat Refresh Token'"
              @click="showDriveRefreshToken = !showDriveRefreshToken"
            >
              <span class="material-symbols-rounded" style="font-size: 18px;">
                {{ showDriveRefreshToken ? 'visibility_off' : 'visibility' }}
              </span>
            </button>
          </div>
          <div class="form-hint">
            Browser otomatis menukar Refresh Token menjadi Access Token saat upload/hapus file. Drive toko menjadi pemilik penuh (akses edit &amp; hapus).
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="drive-root-folder">URL / ID Folder Root Drive (Opsional)</label>
          <input
            id="drive-root-folder"
            v-model="driveRootFolderId"
            type="text"
            class="form-control"
            placeholder="Tempel URL folder Google Drive atau ID folder (kosongkan = otomatis buat ZCP_STORE_FILES)"
            :disabled="savingDriveConfig || testingDrive"
          />
          <div class="form-hint">
            Bisa menempel URL folder Drive langsung; sistem otomatis mengambil ID foldernya.
          </div>
        </div>

        <details style="margin-bottom: 12px;">
          <summary style="cursor: pointer; font-size: 12.5px; font-weight: 600; color: var(--text-secondary);">
            Opsi Lain: Access Token Manual (Tes Cepat / Berlaku ~1 Jam)
          </summary>
          <div class="form-group" style="margin-top: 10px; margin-bottom: 0;">
            <label class="form-label" for="drive-access-token">Access Token Manual (Opsional)</label>
            <div style="position: relative; display: flex; align-items: center;">
              <input
                id="drive-access-token"
                v-model="driveAccessToken"
                :type="showDriveAccessToken ? 'text' : 'password'"
                class="form-control"
                style="padding-right: 44px;"
                placeholder="ya29.a0..."
                autocomplete="off"
                :disabled="savingDriveConfig || testingDrive"
              />
              <button
                type="button"
                class="btn btn-ghost btn-icon-sm"
                style="position: absolute; right: 6px;"
                :title="showDriveAccessToken ? 'Sembunyikan Access Token' : 'Lihat Access Token'"
                @click="showDriveAccessToken = !showDriveAccessToken"
              >
                <span class="material-symbols-rounded" style="font-size: 18px;">
                  {{ showDriveAccessToken ? 'visibility_off' : 'visibility' }}
                </span>
              </button>
            </div>
            <div class="form-hint">
              Dipakai hanya jika Client ID / Client Secret / Refresh Token dikosongkan.
            </div>
          </div>
        </details>

        <details style="margin-bottom: 12px;">
          <summary style="cursor: pointer; font-size: 12.5px; font-weight: 600; color: var(--accent-info);">
            Panduan Setup 1x untuk Mendapatkan Client ID, Secret &amp; Refresh Token
          </summary>
          <ol style="margin: 8px 0 0; padding-left: 18px; font-size: 12px; color: var(--text-secondary); line-height: 1.55;">
            <li>Buka Google Cloud Console &rarr; aktifkan <strong>Google Drive API</strong>.</li>
            <li>Masuk ke <strong>OAuth consent screen</strong> (External) lalu klik <strong>Publish App</strong> agar Refresh Token tidak kadaluarsa tiap 7 hari.</li>
            <li>Buka <strong>Credentials &rarr; Create OAuth Client ID (Web application)</strong>, isi Authorized redirect URI: <code>https://developers.google.com/oauthplayground</code>, lalu salin <strong>Client ID</strong> &amp; <strong>Client Secret</strong>.</li>
            <li>Buka <code>https://developers.google.com/oauthplayground</code> &rarr; klik ikon gerigi &rarr; centang <strong>Use your own OAuth credentials</strong> &rarr; masukkan Client ID &amp; Client Secret.</li>
            <li>Pilih scope <code>https://www.googleapis.com/auth/drive</code> &rarr; klik <strong>Authorize APIs</strong> dan login pakai <strong>akun Google toko</strong> &rarr; klik <strong>Exchange authorization code for tokens</strong> &rarr; salin <strong>Refresh token</strong> ke form ini.</li>
          </ol>
        </details>

        <div
          v-if="driveTestStatus"
          class="ai-config-status"
          :class="driveTestStatus.type"
        >
          <span class="material-symbols-rounded" style="font-size: 18px;">
            {{ driveTestStatus.type === 'success' ? 'check_circle' : 'error' }}
          </span>
          <span>{{ driveTestStatus.text }}</span>
        </div>

        <div style="margin-top: 14px; display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap;">
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="savingDriveConfig || testingDrive"
            @click="testDriveConnection"
          >
            <span v-if="testingDrive" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 17px;">network_check</span>
            <span>{{ testingDrive ? 'Menguji...' : 'Tes Koneksi Drive' }}</span>
          </button>
          <button
            type="submit"
            class="btn btn-primary"
            :disabled="savingDriveConfig || testingDrive"
          >
            <span v-if="savingDriveConfig" class="spinner spinner-sm"></span>
            <span>{{ savingDriveConfig ? 'Menyimpan...' : 'Simpan Konfigurasi Drive' }}</span>
          </button>
        </div>
      </form>
    </div>
  </div>

  <!-- TAB 4: AI Gemini -->
  <div v-else-if="activeTab === 'ai'" style="max-width: 820px;">
    <div class="card">
      <div class="card-header-simple">
        <div>
          <h2>Konfigurasi AI Chatbot (Gemini)</h2>
          <p>Hubungkan asisten AI Chatbot dengan URL Endpoint &amp; API Key Gemini.</p>
        </div>
        <span class="material-symbols-rounded" style="color: var(--accent-info);">smart_toy</span>
      </div>
      <form class="card-body" @submit.prevent="saveAiConfig">
        <div class="form-group">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
            <label class="form-label" for="gemini-api-url" style="margin-bottom: 0;">
              URL API Gemini
            </label>
            <button
              type="button"
              class="link-btn"
              @click="resetDefaultGeminiUrl"
            >
              Pakai URL Default
            </button>
          </div>
          <input
            id="gemini-api-url"
            v-model="geminiApiUrl"
            type="url"
            class="form-control"
            style="margin-top: 6px;"
            placeholder="https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
            :disabled="savingAiConfig || testingGemini"
            required
          />
          <div class="form-hint">
            Mendukung endpoint resmi Google Gemini (:generateContent) atau URL proxy/gateway kompatibel.
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="gemini-api-key">API Key Gemini</label>
          <div style="position: relative; display: flex; align-items: center;">
            <input
              id="gemini-api-key"
              v-model="geminiApiKey"
              :type="showGeminiKey ? 'text' : 'password'"
              class="form-control"
              style="padding-right: 44px;"
              placeholder="AIza..."
              autocomplete="off"
              :disabled="savingAiConfig || testingGemini"
            />
            <button
              type="button"
              class="btn btn-ghost btn-icon-sm"
              style="position: absolute; right: 6px;"
              :title="showGeminiKey ? 'Sembunyikan API Key' : 'Lihat API Key'"
              @click="showGeminiKey = !showGeminiKey"
            >
              <span class="material-symbols-rounded" style="font-size: 18px;">
                {{ showGeminiKey ? 'visibility_off' : 'visibility' }}
              </span>
            </button>
          </div>
          <div class="form-hint">
            Disimpan aman di Firestore (hanya Superadmin &amp; Admin dapat mengakses AI Assistant).
          </div>
        </div>

        <div
          v-if="geminiTestStatus"
          class="ai-config-status"
          :class="geminiTestStatus.type"
        >
          <span class="material-symbols-rounded" style="font-size: 18px;">
            {{ geminiTestStatus.type === 'success' ? 'check_circle' : 'error' }}
          </span>
          <span>{{ geminiTestStatus.text }}</span>
        </div>

        <div style="margin-top: 14px; display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap;">
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="savingAiConfig || testingGemini"
            @click="testAiConnection"
          >
            <span v-if="testingGemini" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 17px;">network_check</span>
            <span>{{ testingGemini ? 'Menguji...' : 'Tes Koneksi' }}</span>
          </button>
          <button
            type="submit"
            class="btn btn-primary"
            :disabled="savingAiConfig || testingGemini"
          >
            <span v-if="savingAiConfig" class="spinner spinner-sm"></span>
            <span>{{ savingAiConfig ? 'Menyimpan...' : 'Simpan Konfigurasi AI' }}</span>
          </button>
        </div>
      </form>
    </div>
  </div>

  <!-- TAB 5: Manajemen Data (Hapus Semua Data Pesanan & Master Produk) -->
  <div v-else style="max-width: 820px;">
    <div class="card">
      <div class="card-header-simple">
        <div>
          <h2>Manajemen &amp; Reset Data</h2>
          <p>Hapus seluruh data pesanan atau master produk secara massal dari Firestore (khusus Superadmin).</p>
        </div>
        <span class="material-symbols-rounded" style="color: var(--accent-danger);">warning</span>
      </div>
      <div class="card-body" style="display: flex; flex-direction: column; gap: 14px;">
        <div class="alert alert-warning" role="alert" style="margin-bottom: 0;">
          <span class="material-symbols-rounded">warning</span>
          <div>
            <strong>Perhatian: Tindakan Permanen.</strong>
            Penghapusan massal akan langsung menghapus dokumen di database Firestore dan tidak dapat dibatalkan.
          </div>
        </div>

        <div class="setting-option-card" style="justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; cursor: default;">
          <div style="flex: 1; min-width: 220px;">
            <div class="setting-option-title" style="color: var(--accent-danger);">
              Hapus Semua Data Pesanan
            </div>
            <div class="form-hint" style="margin-top: 3px;">
              Menghapus seluruh dokumen di koleksi <code>pesanan</code> (termasuk pesanan manual, pesanan Shopee, dan data profitnya).
            </div>
          </div>
          <button
            type="button"
            class="btn btn-danger"
            :disabled="deletingAllPesanan || deletingAllProduk"
            @click="confirmDeleteAllPesanan"
          >
            <span v-if="deletingAllPesanan" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 18px;">delete_forever</span>
            <span>{{ deletingAllPesanan ? 'Menghapus...' : 'Hapus Semua Data Pesanan' }}</span>
          </button>
        </div>

        <div class="setting-option-card" style="justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; cursor: default;">
          <div style="flex: 1; min-width: 220px;">
            <div class="setting-option-title" style="color: var(--accent-danger);">
              Hapus Semua Data Master Produk
            </div>
            <div class="form-hint" style="margin-top: 3px;">
              Menghapus seluruh dokumen di koleksi <code>master_produk</code> beserta template sisi &amp; variannya (pesanan yang sudah tersimpan tetap aman).
            </div>
          </div>
          <button
            type="button"
            class="btn btn-danger"
            :disabled="deletingAllProduk || deletingAllPesanan"
            @click="confirmDeleteAllProduk"
          >
            <span v-if="deletingAllProduk" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 18px;">delete_forever</span>
            <span>{{ deletingAllProduk ? 'Menghapus...' : 'Hapus Semua Data Master Produk' }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>

  <!-- MODAL PREVIEW & PILIH KATALOG SHOPEE -->
  <div
    v-if="catalogModalOpen"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    @click.self="closeCatalogModal"
  >
    <div class="modal-card modal-lg">
      <div class="modal-header">
        <div>
          <h3 class="modal-title">Tarik &amp; Preview Katalog Produk Shopee</h3>
          <p class="modal-subtitle">
            Default semua Nama Variant <strong>Dengan Sisi = OFF</strong>. Aktifkan <strong>Dengan Sisi</strong> pada maksimal 1 Nama Variant per produk bila perlu.
          </p>
        </div>
        <button
          type="button"
          class="btn btn-ghost btn-icon"
          :disabled="catalogImporting"
          aria-label="Tutup modal katalog"
          @click="closeCatalogModal"
        >
          <span class="material-symbols-rounded">close</span>
        </button>
      </div>

      <div class="modal-body">
        <div v-if="catalogError" class="alert alert-danger" role="alert">
          <span class="material-symbols-rounded">error</span>
          <div>{{ catalogError }}</div>
        </div>

        <div v-if="catalogLoading && !catalogItems.length" class="empty-state" style="padding: 36px 16px;">
          <div class="spinner spinner-lg" style="margin-bottom: 10px;"></div>
          <p>Mengambil daftar produk, galeri foto, dan variasi dari Shopee via code.gs...</p>
        </div>

        <div v-else-if="!catalogItems.length" class="empty-state" style="padding: 32px 16px;">
          <p>Tidak ada produk ditemukan atau koneksi Shopee belum diotorisasi.</p>
          <button type="button" class="btn btn-secondary btn-sm" @click="fetchCatalogPage(0, false)">
            Muat Ulang
          </button>
        </div>

        <div v-else class="catalog-import-list">
          <div
            v-for="cItem in catalogItems"
            :key="cItem.itemId"
            class="catalog-import-card"
            :class="{ 'is-selected': cItem.selected }"
          >
            <div class="catalog-import-head">
              <label style="display: flex; align-items: flex-start; gap: 10px; cursor: pointer; flex: 1; min-width: 240px;">
                <input
                  v-model="cItem.selected"
                  type="checkbox"
                  style="margin-top: 4px;"
                  :disabled="catalogImporting"
                />
                <div class="produk-thumb-wrap">
                  <img
                    v-if="cItem.imageUrl"
                    :src="cItem.imageUrl"
                    :alt="cItem.itemName"
                    class="produk-thumb-md"
                    referrerpolicy="no-referrer"
                  />
                  <span
                    v-if="cItem.images.length > 1"
                    class="produk-thumb-count"
                    :title="cItem.images.length + ' foto galeri'"
                  >
                    {{ cItem.images.length }} foto
                  </span>
                </div>
                <div style="flex: 1;">
                  <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                    <strong>{{ cItem.itemName }}</strong>
                    <span
                      class="status-badge"
                      :class="cItem.alreadyInMaster ? 'done' : 'active'"
                      style="font-size: 10.5px;"
                    >
                      {{ cItem.alreadyInMaster ? 'Sudah di Master (akan di-merge)' : 'Baru' }}
                    </span>
                  </div>
                  <div class="form-hint" style="margin-top: 3px;">
                    Item ID: {{ cItem.itemId }}
                    <template v-if="cItem.itemSku"> &bull; SKU: {{ cItem.itemSku }}</template>
                    &bull; {{ cItem.images.length }} foto galeri
                    &bull; {{ cItem.variantGroups.length }} Nama Variant
                    &bull; {{ cItem.models.length }} kombinasi Shopee
                  </div>

                  <div v-if="cItem.images.length > 1" class="catalog-mini-gallery">
                    <img
                      v-for="(gImg, gIdx) in cItem.images.slice(0, 6)"
                      :key="gImg + '_' + gIdx"
                      :src="gImg"
                      :alt="'Galeri ' + (gIdx + 1)"
                      class="catalog-mini-gallery-img"
                      referrerpolicy="no-referrer"
                    />
                    <span v-if="cItem.images.length > 6" class="form-hint" style="font-size: 11px;">
                      +{{ cItem.images.length - 6 }}
                    </span>
                  </div>
                </div>
              </label>

              <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 6px;">
                <span
                  class="status-badge"
                  :class="getCatalogActiveSisiGroup(cItem) ? 'done' : 'neutral'"
                  style="font-size: 11px;"
                >
                  {{
                    getCatalogActiveSisiGroup(cItem)
                      ? 'Sisi Aktif: ' + getCatalogActiveSisiGroup(cItem).name
                      : 'Tanpa Sisi'
                  }}
                </span>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  style="font-size: 11.5px; min-height: 28px; padding: 0 8px;"
                  @click="cItem.showModels = !cItem.showModels"
                >
                  <span class="material-symbols-rounded" style="font-size: 16px;">
                    {{ cItem.showModels ? 'expand_less' : 'expand_more' }}
                  </span>
                  <span>
                    {{ cItem.showModels ? 'Sembunyikan Kombinasi' : 'Lihat ' + cItem.models.length + ' Kombinasi' }}
                  </span>
                </button>
              </div>
            </div>

            <div
              v-if="cItem.variantGroups.length"
              style="display: flex; flex-direction: column; gap: 8px; margin-top: 10px;"
            >
              <div
                v-for="(vg, vgIdx) in cItem.variantGroups"
                :key="vg.id || vg.name"
                class="vg-card"
                :class="{ 'is-sisi-active': vg.denganSisi }"
                style="padding: 10px 12px;"
              >
                <div class="vg-card-header" style="margin-bottom: 6px;">
                  <div style="display: flex; align-items: center; gap: 7px; flex-wrap: wrap;">
                    <strong style="font-size: 12.5px;">{{ vg.name }}</strong>
                    <span class="badge-count" style="font-size: 10.5px;">{{ vg.options.length }} child</span>
                    <span v-if="vg.denganSisi" class="vg-sisi-badge" style="font-size: 10.5px;">
                      Dengan Sisi
                    </span>
                  </div>

                  <label
                    class="vg-sisi-toggle toggle-switch-inline"
                    :class="{ 'is-on': vg.denganSisi }"
                    title="Maksimal 1 Nama Variant per produk yang dapat mengaktifkan Dengan Sisi"
                  >
                    <input
                      type="checkbox"
                      :checked="vg.denganSisi"
                      :disabled="catalogImporting"
                      style="display: none;"
                      @change="onCatalogGroupToggleSisi(cItem, vgIdx, $event.target.checked)"
                    />
                    <span class="toggle-switch-track">
                      <span class="toggle-switch-thumb"></span>
                    </span>
                    <span class="toggle-switch-label">
                      Dengan Sisi: {{ vg.denganSisi ? 'ON' : 'OFF' }}
                    </span>
                  </label>
                </div>

                <div v-if="!vg.denganSisi" class="chips-wrap">
                  <span
                    v-for="(opt, oIdx) in vg.options"
                    :key="opt.label + '_' + oIdx"
                    class="detail-variant-option-chip"
                  >
                    <img
                      v-if="opt.imageUrl"
                      :src="opt.imageUrl"
                      :alt="opt.label"
                      class="detail-variant-option-thumb"
                      referrerpolicy="no-referrer"
                    />
                    <span>{{ opt.label }}</span>
                  </span>
                </div>

                <div v-else style="display: flex; flex-direction: column; gap: 6px;">
                  <div class="vg-bulk-sisi-bar" style="padding: 6px 8px;">
                    <input
                      v-model="vg.bulkSisiText"
                      type="text"
                      class="form-control"
                      style="flex: 1; font-size: 12px; padding: 4px 8px; min-height: 30px;"
                      placeholder="Sisi massal (pisah koma), mis: Depan, Belakang"
                      :disabled="catalogImporting"
                    />
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      style="white-space: nowrap; font-size: 11px;"
                      :disabled="catalogImporting || !(vg.bulkSisiText || '').trim()"
                      @click="applyCatalogBulkSidesToGroup(vg)"
                    >
                      Terapkan ke Semua Child
                    </button>
                  </div>

                  <div
                    v-for="(opt, oIdx) in vg.options"
                    :key="opt.label + '_' + oIdx"
                    class="catalog-variant-mini-row"
                    style="grid-template-columns: minmax(140px, 1fr) minmax(200px, 1.6fr);"
                  >
                    <div style="display: flex; align-items: center; gap: 7px; min-width: 0;">
                      <img
                        v-if="opt.imageUrl"
                        :src="opt.imageUrl"
                        :alt="opt.label"
                        class="produk-thumb-sm"
                        style="width: 28px; height: 28px;"
                        referrerpolicy="no-referrer"
                      />
                      <span style="font-weight: 600; font-size: 12.5px; word-break: break-word;">
                        {{ opt.label }}
                      </span>
                    </div>

                    <input
                      v-model="opt.sisiInputText"
                      type="text"
                      class="form-control"
                      style="font-size: 12px; padding: 5px 8px;"
                      placeholder="Sisi sablon (pisah koma), mis: Logo Atas 1, A5"
                      :disabled="catalogImporting"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div v-if="cItem.showModels" class="catalog-variant-mini-list" style="margin-top: 8px;">
              <div
                v-for="md in cItem.models"
                :key="md.modelId || md.modelName"
                class="catalog-variant-mini-row"
                style="grid-template-columns: 1fr auto;"
              >
                <div style="display: flex; align-items: center; gap: 8px; min-width: 0;">
                  <img
                    v-if="md.imageUrl"
                    :src="md.imageUrl"
                    :alt="md.modelName"
                    class="produk-thumb-sm"
                    referrerpolicy="no-referrer"
                  />
                  <div style="min-width: 0;">
                    <div style="font-weight: 600; font-size: 12.5px; word-break: break-word;">
                      {{ md.modelName }}
                    </div>
                    <div class="form-hint" style="font-size: 11px;">
                      <span v-if="md.price > 0">{{ formatRupiah(md.price) }}</span>
                      <span v-if="md.modelSku"> &bull; SKU: {{ md.modelSku }}</span>
                    </div>
                    <div v-if="md.variantAttributes && Object.keys(md.variantAttributes).length" class="chips-wrap" style="margin-top: 3px;">
                      <span
                        v-for="(val, key) in md.variantAttributes"
                        :key="key"
                        class="variant-group-badge"
                      >
                        {{ key }}: {{ val }}
                      </span>
                    </div>
                  </div>
                </div>

                <div class="form-hint" style="font-size: 11.5px; white-space: nowrap;">
                  ID: {{ md.modelId || '-' }}
                </div>
              </div>
            </div>
          </div>

          <div v-if="catalogHasNext" style="text-align: center; padding-top: 4px;">
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              :disabled="catalogLoading || catalogImporting"
              @click="fetchCatalogPage(catalogNextOffset, true)"
            >
              <span v-if="catalogLoading" class="spinner spinner-sm"></span>
              <span>{{ catalogLoading ? 'Memuat...' : 'Muat Produk Berikutnya' }}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="modal-footer" style="justify-content: space-between; flex-wrap: wrap;">
        <span class="form-hint" style="margin-right: auto;">
          {{ selectedCatalogCount }} produk terpilih untuk disimpan ke Master Produk
        </span>
        <div class="action-group">
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="catalogImporting"
            @click="closeCatalogModal"
          >
            Batal
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="catalogImporting || selectedCatalogCount === 0"
            @click="importSelectedCatalog"
          >
            <span v-if="catalogImporting" class="spinner spinner-sm"></span>
            <span>{{ catalogImporting ? 'Mengimpor...' : 'Import ke Master Produk' }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</div>
</template>

<script>
import { ZcpUserService } from '../services/userService.js';
import { ZcpSettingsService } from '../services/settingsService.js';
import { ZcpDriveService } from '../services/driveService.js';
import { ZcpAiService } from '../services/aiService.js';
import { ZcpShopeeGatewayService } from '../services/shopeeGatewayService.js';
import { ZcpPesananService } from '../services/pesananService.js';
import { ZcpMasterService } from '../services/masterService.js';

function parseCommaList(text) {
  var parts = String(text || '').split(',');
  var seen = {};
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var val = parts[i].trim();
    if (!val) continue;
    var low = val.toLowerCase();
    if (!seen[low]) {
      seen[low] = true;
      out.push(val);
    }
  }
  return out;
}

function dedupeSides(rawList) {
  if (!Array.isArray(rawList)) return [];
  var seen = {};
  var out = [];
  for (var i = 0; i < rawList.length; i++) {
    var val = String(rawList[i] || '').trim();
    if (!val) continue;
    var low = val.toLowerCase();
    if (!seen[low]) {
      seen[low] = true;
      out.push(val);
    }
  }
  return out;
}

function normalizeProductImgUrl(u) {
  var s = String(u || '').trim();
  if (!s) return '';
  if (
    s.indexOf('http://') === 0 &&
    (s.indexOf('shopee') !== -1 || s.indexOf('susercontent') !== -1)
  ) {
    return 'https://' + s.slice(7);
  }
  return s;
}

function normalizeOptionItem(rawOpt) {
  if (rawOpt && typeof rawOpt === 'object') {
    var img = '';
    if (typeof rawOpt.imageUrl === 'string') {
      img = normalizeProductImgUrl(rawOpt.imageUrl);
    } else if (rawOpt.image && typeof rawOpt.image.image_url === 'string') {
      img = normalizeProductImgUrl(rawOpt.image.image_url);
    } else if (typeof rawOpt.image === 'string') {
      img = normalizeProductImgUrl(rawOpt.image);
    }
    return {
      label: String(rawOpt.label || rawOpt.option || rawOpt.name || rawOpt.value || '').trim(),
      imageUrl: img,
      sisiList: dedupeSides(rawOpt.sisiList)
    };
  }
  return {
    label: String(rawOpt || '').trim(),
    imageUrl: '',
    sisiList: []
  };
}

function normalizeVariantGroupsForDisplay(rawGroups) {
  if (ZcpMasterService && typeof ZcpMasterService.normalizeVariantGroups === 'function') {
    var normalized = ZcpMasterService.normalizeVariantGroups(rawGroups);
    if (Array.isArray(normalized)) {
      return normalized.map(function (g, idx) {
        return {
          id: g.id || 'vg_' + (idx + 1),
          name: g.name,
          denganSisi: Boolean(g.denganSisi),
          options: (g.options || []).map(function (o) {
            return {
              label: o.label,
              imageUrl: normalizeProductImgUrl(o.imageUrl),
              sisiList: g.denganSisi ? dedupeSides(o.sisiList) : []
            };
          })
        };
      });
    }
  }
  if (!Array.isArray(rawGroups)) return [];
  var foundActive = false;
  return rawGroups
    .map(function (vg, idx) {
      var activeFlag = Boolean(vg && vg.denganSisi) && !foundActive;
      var opts = Array.isArray(vg && vg.options)
        ? vg.options.map(normalizeOptionItem).filter(function (o) {
            return Boolean(o.label);
          })
        : [];
      var name = String((vg && (vg.name || vg.namaGroup)) || '').trim();
      if (name && opts.length && activeFlag) {
        foundActive = true;
      }
      return {
        id: String((vg && vg.id) || '').trim() || 'vg_' + (idx + 1),
        name: name,
        denganSisi: activeFlag,
        options: opts.map(function (o) {
          return {
            label: o.label,
            imageUrl: o.imageUrl,
            sisiList: activeFlag ? o.sisiList : []
          };
        })
      };
    })
    .filter(function (g) {
      return Boolean(g.name && g.options.length);
    });
}

function extractImagesList(item) {
  var out = [];
  var seen = {};
  var push = function (u) {
    var s = normalizeProductImgUrl(u);
    if (s && !seen[s]) {
      seen[s] = true;
      out.push(s);
    }
  };
  if (item && item.imageUrl) push(item.imageUrl);
  if (item && Array.isArray(item.images)) {
    item.images.forEach(push);
  }
  if (item && Array.isArray(item.variantGroups)) {
    item.variantGroups.forEach(function (vg) {
      var opts = Array.isArray(vg && vg.options) ? vg.options : [];
      opts.forEach(function (opt) {
        if (opt && typeof opt === 'object') {
          push(opt.imageUrl || (opt.image && opt.image.image_url) || '');
        }
      });
    });
  }
  if (item && Array.isArray(item.templateSisi)) {
    item.templateSisi.forEach(function (tpl) {
      if (tpl && tpl.imageUrl) {
        push(tpl.imageUrl);
      }
    });
  }
  return out;
}

export default {
  name: 'PengaturanView',
  props: {
    defaultPageSize: {
      type: [Number, String],
      default: 10
    },
    showCompletedInOperasional: {
      type: Boolean,
      default: true
    },
    gasUrl: {
      type: String,
      default: ''
    },
    produkList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    userProfile: {
      type: Object,
      default: function () {
        return { uid: '', email: '', nama: '', role: 'superadmin' };
      }
    },
    aiConfig: {
      type: Object,
      default: function () {
        return {
          geminiApiUrl:
            (ZcpSettingsService && ZcpSettingsService.DEFAULT_GEMINI_URL) ||
            'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
          geminiApiKey: ''
        };
      }
    },
    driveConfig: {
      type: Object,
      default: function () {
        return {
          clientId: '',
          clientSecret: '',
          refreshToken: '',
          accessToken: '',
          rootFolderId: '',
          rootFolderName:
            (ZcpSettingsService && ZcpSettingsService.DEFAULT_DRIVE_ROOT_FOLDER) ||
            'ZCP_STORE_FILES'
        };
      }
    },
    shopeeConfig: {
      type: Object,
      default: function () {
        return Object.assign(
          {},
          (ZcpSettingsService && ZcpSettingsService.DEFAULT_SHOPEE_CONFIG) || {
            gasUrl: '',
            apiSecret: '',
            autoSyncEnabled: true,
            autoSyncIntervalSec: 120,
            syncDaysBack: 7,
            includeUnpaid: false,
            autoSetDeadlineFromShipByDate: false
          }
        );
      }
    },
    shopeeSyncState: {
      type: Object,
      default: null
    },
    syncingShopee: { type: Boolean, default: false },
    theme: { type: String, default: 'light' }
  },
  emits: [
    'notify',
    'request-confirm',
    'toggle-theme',
    'profile-updated',
    'settings-updated',
    'ai-config-updated',
    'drive-config-updated',
    'shopee-config-updated',
    'sync-shopee',
    'produk-imported',
    'avg-fees-updated',
    'pesanan-cleared',
    'produk-cleared'
  ],
  data: function () {
    var defaultGeminiUrl =
      (ZcpSettingsService && ZcpSettingsService.DEFAULT_GEMINI_URL) ||
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
    var defaultDriveRoot =
      (ZcpSettingsService && ZcpSettingsService.DEFAULT_DRIVE_ROOT_FOLDER) ||
      'ZCP_STORE_FILES';
    return {
      activeTab: 'umum',
      deletingAllPesanan: false,
      deletingAllProduk: false,
      selectedPageSize: this.defaultPageSize,
      showCompletedOperasional: this.showCompletedInOperasional !== false,
      generalGasUrl: this.gasUrl || (this.shopeeConfig && this.shopeeConfig.gasUrl) || '',
      savingGasUrl: false,
      savingSettings: false,
      savingOperasionalSetting: false,
      superadminName: (this.userProfile && this.userProfile.nama) || '',
      savingProfile: false,
      geminiApiUrl: (this.aiConfig && this.aiConfig.geminiApiUrl) || defaultGeminiUrl,
      geminiApiKey: (this.aiConfig && this.aiConfig.geminiApiKey) || '',
      showGeminiKey: false,
      savingAiConfig: false,
      testingGemini: false,
      geminiTestStatus: null,
      driveClientId: (this.driveConfig && this.driveConfig.clientId) || '',
      driveClientSecret: (this.driveConfig && this.driveConfig.clientSecret) || '',
      driveRefreshToken: (this.driveConfig && this.driveConfig.refreshToken) || '',
      driveAccessToken: (this.driveConfig && this.driveConfig.accessToken) || '',
      driveRootFolderId: (this.driveConfig && this.driveConfig.rootFolderId) || '',
      driveRootFolderName: (this.driveConfig && this.driveConfig.rootFolderName) || defaultDriveRoot,
      showDriveSecret: false,
      showDriveRefreshToken: false,
      showDriveAccessToken: false,
      savingDriveConfig: false,
      testingDrive: false,
      driveTestStatus: null,
      shopeeGasUrl: (this.shopeeConfig && this.shopeeConfig.gasUrl) || '',
      shopeeApiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || '',
      shopeeAutoSyncEnabled:
        this.shopeeConfig && typeof this.shopeeConfig.autoSyncEnabled === 'boolean'
          ? this.shopeeConfig.autoSyncEnabled
          : true,
      shopeeAutoSyncIntervalSec: (this.shopeeConfig && this.shopeeConfig.autoSyncIntervalSec) || 120,
      shopeeSyncDaysBack: (this.shopeeConfig && this.shopeeConfig.syncDaysBack) || 7,
      shopeeIncludeUnpaid: Boolean(this.shopeeConfig && this.shopeeConfig.includeUnpaid),
      shopeeAutoDeadline: Boolean(
        this.shopeeConfig && this.shopeeConfig.autoSetDeadlineFromShipByDate
      ),
      showShopeeSecret: false,
      savingShopeeConfig: false,
      checkingShopeeStatus: false,
      shopeeStatusBox: null,
      exportingCatalog: false,
      exportProgressText: '',
      syncingStorefront: false,
      storefrontSyncText: '',
      syncingShopeePrices: false,
      priceSyncProgressText: '',
      priceSyncError: '',
      catalogModalOpen: false,
      catalogLoading: false,
      catalogImporting: false,
      catalogError: '',
      catalogItems: [],
      catalogHasNext: false,
      catalogNextOffset: 0,
      gasAutoTriggerActive: null,
      checkingGasTrigger: false,
      togglingGasTrigger: false,
      gasTriggerTarget: null,
      gasTriggerError: '',
      avgFeeTriggerActive: null,
      checkingAvgTrigger: false,
      togglingAvgTrigger: false,
      avgFeeTriggerTarget: null,
      avgFeeTriggerError: '',
      syncingAvgFees: false,
      avgFeeLastSummary: '',
      avgFeeLastRunAt: ''
    };
  },
  watch: {
    defaultPageSize: function (val) {
      this.selectedPageSize = val;
    },
    showCompletedInOperasional: function (val) {
      this.showCompletedOperasional = val !== false;
    },
    gasUrl: function (val) {
      this.generalGasUrl = val || '';
    },
    activeTab: function (val) {
      if (val === 'shopee' && this.effectiveGasUrl) {
        this.checkGasAutoTriggerStatus();
        this.checkAvgFeeTriggerStatus();
        this.loadAvgFeeLastRun();
      }
    },
    aiConfig: {
      deep: true,
      handler: function (val) {
        var defaultGeminiUrl =
          (ZcpSettingsService && ZcpSettingsService.DEFAULT_GEMINI_URL) ||
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
        if (val) {
          this.geminiApiUrl = val.geminiApiUrl || defaultGeminiUrl;
          this.geminiApiKey = val.geminiApiKey || '';
        }
      }
    },
    driveConfig: {
      deep: true,
      handler: function (val) {
        var defaultDriveRoot =
          (ZcpSettingsService && ZcpSettingsService.DEFAULT_DRIVE_ROOT_FOLDER) ||
          'ZCP_STORE_FILES';
        if (val) {
          this.driveClientId = val.clientId || '';
          this.driveClientSecret = val.clientSecret || '';
          this.driveRefreshToken = val.refreshToken || '';
          this.driveAccessToken = val.accessToken || '';
          this.driveRootFolderId = val.rootFolderId || '';
          this.driveRootFolderName = val.rootFolderName || defaultDriveRoot;
        }
      }
    },
    shopeeConfig: {
      deep: true,
      handler: function (val) {
        if (val) {
          this.shopeeGasUrl = val.gasUrl || '';
          if (!this.generalGasUrl && val.gasUrl) {
            this.generalGasUrl = val.gasUrl;
          }
          this.shopeeApiSecret = val.apiSecret || '';
          this.shopeeAutoSyncEnabled =
            typeof val.autoSyncEnabled === 'boolean' ? val.autoSyncEnabled : true;
          this.shopeeAutoSyncIntervalSec = val.autoSyncIntervalSec || 120;
          this.shopeeSyncDaysBack = val.syncDaysBack || 7;
          this.shopeeIncludeUnpaid = Boolean(val.includeUnpaid);
          this.shopeeAutoDeadline = Boolean(val.autoSetDeadlineFromShipByDate);
        }
      }
    },
    userProfile: {
      deep: true,
      handler: function (val) {
        if (val && val.nama) {
          this.superadminName = val.nama;
        }
      }
    }
  },
  computed: {
    effectiveGasUrl: function () {
      return (
        (this.gasUrl || '').trim() ||
        (this.generalGasUrl || '').trim() ||
        (this.shopeeConfig && this.shopeeConfig.gasUrl ? String(this.shopeeConfig.gasUrl).trim() : '')
      );
    },
    selectedCatalogCount: function () {
      return this.catalogItems.filter(function (it) {
        return it.selected;
      }).length;
    },
    pageOptions: function () {
      return [
        { value: 10, label: '10 baris', desc: 'Tampilan ringkas standar' },
        { value: 20, label: '20 baris', desc: 'Seimbang untuk layar desktop' },
        { value: 50, label: '50 baris', desc: 'Cocok untuk daftar panjang' },
        { value: 'all', label: 'Semua', desc: 'Tampilkan seluruh data sekaligus' }
      ];
    }
  },
  methods: {
    saveGasUrl: async function () {
      var cleanUrl = (this.generalGasUrl || '').trim();
      if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
        this.$emit('notify', {
          type: 'error',
          message: 'URL Google Apps Script (GAS_URL) harus diawali http:// atau https://.'
        });
        return;
      }
      this.savingGasUrl = true;
      try {
        await ZcpSettingsService.updateSettings({ gasUrl: cleanUrl });
        this.generalGasUrl = cleanUrl;
        this.$emit('settings-updated', { gasUrl: cleanUrl });
        this.$emit('notify', {
          type: 'success',
          message: cleanUrl
            ? 'URL Google Apps Script (GAS_URL) berhasil disimpan.'
            : 'URL Google Apps Script (GAS_URL) berhasil dikosongkan.'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan GAS_URL.'
        });
      } finally {
        this.savingGasUrl = false;
      }
    },
    checkGasAutoTriggerStatus: async function () {
      if (!this.effectiveGasUrl) return;
      this.checkingGasTrigger = true;
      this.gasTriggerError = '';
      try {
        var st = await ZcpShopeeGatewayService.checkStatus({
          gasUrl: this.effectiveGasUrl,
          apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
        });
        this.gasAutoTriggerActive = Boolean(st && st.hasSyncTrigger);
      } catch (err) {
        this.gasTriggerError = (err && err.message) || 'Gagal memeriksa status trigger code.gs.';
      } finally {
        this.checkingGasTrigger = false;
      }
    },
    setGasAutoTrigger: async function (enabled) {
      if (!this.effectiveGasUrl || this.togglingGasTrigger) return;
      this.togglingGasTrigger = true;
      this.gasTriggerTarget = Boolean(enabled);
      this.gasTriggerError = '';
      try {
        var res = await ZcpShopeeGatewayService.setAutoSyncTrigger(Boolean(enabled), {
          gasUrl: this.effectiveGasUrl,
          apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
        });
        this.gasAutoTriggerActive = Boolean(res && res.hasSyncTrigger);
        this.$emit('notify', {
          type: 'success',
          message:
            (res && res.message) ||
            (this.gasAutoTriggerActive
              ? 'Ambil pesanan otomatis di code.gs berhasil diaktifkan.'
              : 'Ambil pesanan otomatis di code.gs berhasil dinonaktifkan.')
        });
      } catch (err) {
        var msg = (err && err.message) || 'Gagal mengatur ambil pesanan otomatis di code.gs.';
        if (msg.indexOf('tidak dikenali') !== -1) {
          msg =
            'Fungsi shopeeSetAutoSyncTrigger belum aktif di Web App code.gs. Deploy versi terbaru code.gs di Apps Script terlebih dahulu.';
        }
        this.gasTriggerError = msg;
        this.$emit('notify', {
          type: 'error',
          message: msg
        });
      } finally {
        this.togglingGasTrigger = false;
        this.gasTriggerTarget = null;
      }
    },
    formatAvgFeeTime: function (isoStr) {
      if (!isoStr) return '';
      var d = new Date(isoStr);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    },
    loadAvgFeeLastRun: async function () {
      try {
        var doc = await ZcpSettingsService.fetchShopeeProductAvgFees();
        if (doc) {
          this.avgFeeLastSummary = doc.lastRunSummary || '';
          this.avgFeeLastRunAt = doc.lastRunAt || '';
        }
      } catch (e) {
        // abaikan
      }
    },
    checkAvgFeeTriggerStatus: async function () {
      if (!this.effectiveGasUrl || this.checkingAvgTrigger) return;
      this.checkingAvgTrigger = true;
      this.avgFeeTriggerError = '';
      try {
        var res = await ZcpShopeeGatewayService.getAverageFeeTriggerStatus({
          gasUrl: this.effectiveGasUrl,
          apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
        });
        this.avgFeeTriggerActive = Boolean(res && (res.enabled || res.hasAvgFeeTrigger));
      } catch (err) {
        var msg = (err && err.message) || 'Gagal memeriksa status schedule 6 jam.';
        if (msg.indexOf('tidak dikenali') !== -1) {
          msg = 'Fungsi schedule 6 jam belum aktif di code.gs. Deploy versi terbaru code.gs di Apps Script terlebih dahulu.';
        }
        this.avgFeeTriggerError = msg;
      } finally {
        this.checkingAvgTrigger = false;
      }
    },
    setAvgFeeTrigger: async function (enabled) {
      if (!this.effectiveGasUrl || this.togglingAvgTrigger) return;
      this.togglingAvgTrigger = true;
      this.avgFeeTriggerTarget = Boolean(enabled);
      this.avgFeeTriggerError = '';
      try {
        var res = await ZcpShopeeGatewayService.setAverageFeeTrigger(Boolean(enabled), {
          gasUrl: this.effectiveGasUrl,
          apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
        });
        this.avgFeeTriggerActive = Boolean(res && res.enabled);
        this.$emit('notify', {
          type: 'success',
          message: (res && res.message) || 'Status schedule 6 jam diperbarui.'
        });
      } catch (err) {
        var msg = (err && err.message) || 'Gagal mengatur schedule 6 jam di code.gs.';
        if (msg.indexOf('tidak dikenali') !== -1) {
          msg = 'Fungsi shopeeSetAverageFeeTrigger belum aktif di code.gs. Deploy versi terbaru code.gs di Apps Script terlebih dahulu.';
        }
        this.avgFeeTriggerError = msg;
        this.$emit('notify', { type: 'error', message: msg });
      } finally {
        this.togglingAvgTrigger = false;
        this.avgFeeTriggerTarget = null;
      }
    },
    runAverageFeeSyncNow: async function () {
      if (!this.effectiveGasUrl || this.syncingAvgFees) return;
      this.syncingAvgFees = true;
      this.avgFeeTriggerError = '';
      try {
        var feesCfg = await ZcpSettingsService.fetchShopeePriceFees();
        var sampleLimit = (feesCfg && Number(feesCfg.historySampleLimit)) || 30;
        var lookbackMonths = (feesCfg && Number(feesCfg.historyLookbackMonths)) || 6;
        var res = await ZcpShopeeGatewayService.runAverageFeeSync(
          {
            sampleLimit: sampleLimit,
            lookbackMonths: lookbackMonths,
            maxLookbackDays: lookbackMonths * 30
          },
          {
            gasUrl: this.effectiveGasUrl,
            apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
          }
        );
        if (res && !res.skipped) {
          this.avgFeeLastSummary = res.lastRunSummary || '';
          this.avgFeeLastRunAt = res.lastRunAt || '';
          this.$emit('avg-fees-updated', res);
          this.$emit('notify', {
            type: 'success',
            message: res.lastRunSummary || 'Rata-rata potongan per produk berhasil diperbarui.'
          });
        } else {
          this.$emit('notify', {
            type: 'info',
            message: (res && res.lastRunSummary) || 'Proses perhitungan sedang berjalan.'
          });
        }
      } catch (err) {
        var msg = (err && err.message) || 'Gagal menghitung rata-rata potongan dari API Shopee.';
        this.avgFeeTriggerError = msg;
        this.$emit('notify', { type: 'error', message: msg });
      } finally {
        this.syncingAvgFees = false;
      }
    },
    formatRupiah: function (val) {
      return 'Rp ' + Math.round(Number(val) || 0).toLocaleString('id-ID');
    },
    getNormalizedVariantGroups: function (item) {
      return normalizeVariantGroupsForDisplay(item && item.variantGroups);
    },
    getNormalizedTemplates: function (item) {
      if (ZcpMasterService && ZcpMasterService.normalizeTemplateSisiList) {
        return ZcpMasterService.normalizeTemplateSisiList(
          item && item.templateSisi,
          item && item.namaSisi,
          item && item.denganSisi
        );
      }
      return Array.isArray(item && item.templateSisi) ? item.templateSisi : [];
    },
    exportCatalogToFirestore: async function () {
      if (this.exportingCatalog) return;
      if (
        !ZcpShopeeGatewayService ||
        typeof ZcpShopeeGatewayService.exportCatalogToFirestore !== 'function'
      ) {
        this.$emit('notify', {
          type: 'error',
          message: 'Fungsi export katalog Shopee belum tersedia pada gateway service.'
        });
        return;
      }

      this.exportingCatalog = true;
      this.exportProgressText = 'Memulai pengambilan katalog produk Shopee (halaman 1)...';

      var offset = 0;
      var pageNum = 0;
      var maxPages = 30;
      var totalCreated = 0;
      var totalUpdated = 0;
      var totalSkipped = 0;
      var totalProcessed = 0;
      var totalErrors = 0;

      try {
        while (pageNum < maxPages) {
          pageNum += 1;
          this.exportProgressText =
            'Mengambil katalog produk Shopee halaman ' +
            pageNum +
            (totalProcessed > 0 ? ' (' + totalProcessed + ' produk sudah diproses)...' : '...');

          var res = await ZcpShopeeGatewayService.exportCatalogToFirestore(
            {
              offset: offset,
              pageSize: 30,
              maxItems: 30,
              itemStatus: 'NORMAL'
            },
            {
              gasUrl: this.effectiveGasUrl,
              apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
            }
          );

          var created = Number(res && (res.createdCount !== undefined ? res.createdCount : res.created)) || 0;
          var updated = Number(res && (res.updatedCount !== undefined ? res.updatedCount : res.updated)) || 0;
          var skipped = Number(res && res.skippedCount) || 0;
          var errs = Array.isArray(res && res.errors) ? res.errors.length : 0;
          var processed =
            Number(
              res &&
                (res.totalFetched !== undefined
                  ? res.totalFetched
                  : res.processedCount !== undefined
                    ? res.processedCount
                    : res.exportedCount !== undefined
                      ? res.exportedCount
                      : created + updated + skipped)
            ) || 0;

          totalCreated += created;
          totalUpdated += updated;
          totalSkipped += skipped;
          totalProcessed += processed;
          totalErrors += errs;

          var hasNext = Boolean(res && res.hasNextPage);
          var nextOffset = Number(res && res.nextOffset) || 0;
          if (!hasNext || nextOffset <= offset) {
            break;
          }
          offset = nextOffset;
        }

        var summary =
          'Ambil semua produk Shopee selesai: ' +
          totalCreated +
          ' produk baru, ' +
          totalUpdated +
          ' diperbarui' +
          (totalSkipped > 0 ? ', ' + totalSkipped + ' dilewati' : '') +
          ' (' +
          totalProcessed +
          ' diproses' +
          (totalErrors > 0 ? ', ' + totalErrors + ' error' : '') +
          ').';

        this.exportProgressText = summary;
        this.$emit('produk-imported');
        this.$emit('notify', {
          type: 'success',
          message: summary
        });
        await this.syncCatalogToStorefront({ silentStart: true });
      } catch (err) {
        this.exportProgressText = '';
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal mengambil katalog produk Shopee.'
        });
      } finally {
        this.exportingCatalog = false;
      }
    },
    syncCatalogToStorefront: async function (opts) {
      if (this.syncingStorefront) return;
      var silentStart = Boolean(opts && opts.silentStart);
      this.syncingStorefront = true;
      this.storefrontSyncText = 'Menyinkronkan katalog publik toko online (tanpa HPP)...';
      try {
        var res = await ZcpMasterService.syncAllToStorefront();
        var msg =
          'Katalog toko online disinkronkan: ' +
          res.produkCount +
          ' produk & ' +
          res.kategoriCount +
          ' kategori (tanpa HPP).';
        this.storefrontSyncText = msg;
        this.$emit('notify', {
          type: 'success',
          message: msg
        });
      } catch (err) {
        this.storefrontSyncText = '';
        if (!silentStart) {
          this.$emit('notify', {
            type: 'error',
            message:
              'Gagal sinkronisasi katalog toko online: ' +
              ((err && err.message) || 'Periksa firestore.rules storefront_products.')
          });
        }
      } finally {
        this.syncingStorefront = false;
      }
    },
    syncShopeePricesToFirestore: async function () {
      if (this.syncingShopeePrices) return;
      if (
        !ZcpShopeeGatewayService ||
        typeof ZcpShopeeGatewayService.syncPricesToFirestore !== 'function'
      ) {
        this.$emit('notify', {
          type: 'error',
          message: 'Fungsi sinkronisasi harga Shopee belum tersedia pada gateway service.'
        });
        return;
      }

      this.syncingShopeePrices = true;
      this.priceSyncError = '';
      this.priceSyncProgressText = 'Memulai sinkronisasi harga produk dari Shopee (halaman 1)...';

      var offset = 0;
      var pageNum = 0;
      var maxPages = 30;
      var totalMatched = 0;
      var totalUpdatedProducts = 0;
      var totalUpdatedVariants = 0;
      var totalUnchanged = 0;
      var totalUnmatched = 0;
      var totalUnmatchedVariants = 0;
      var totalErrors = 0;
      var issueSnippets = [];

      try {
        while (pageNum < maxPages) {
          pageNum += 1;
          this.priceSyncProgressText =
            'Menyinkronkan harga Shopee halaman ' +
            pageNum +
            (totalMatched > 0 ? ' (' + totalMatched + ' produk cocok)...' : '...');

          var res = await ZcpShopeeGatewayService.syncPricesToFirestore(
            {
              offset: offset,
              pageSize: 30,
              maxItems: 30,
              itemStatus: 'NORMAL'
            },
            {
              gasUrl: this.effectiveGasUrl,
              apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
            }
          );

          totalMatched += Number(res && res.matchedProducts) || 0;
          totalUpdatedProducts += Number(res && res.updatedProducts) || 0;
          totalUpdatedVariants += Number(res && res.updatedVariants) || 0;
          totalUnchanged += Number(res && res.unchangedProducts) || 0;
          totalUnmatched += Number(res && res.unmatchedShopeeItems) || 0;
          totalUnmatchedVariants += Number(res && res.unmatchedVariantsCount) || 0;
          if (Array.isArray(res && res.errors) && res.errors.length) {
            totalErrors += res.errors.length;
            res.errors.forEach(function (e) {
              if (e && issueSnippets.length < 5) {
                issueSnippets.push(String(e));
              }
            });
          }
          if (Array.isArray(res && res.issueProducts)) {
            res.issueProducts.forEach(function (ip) {
              if (ip && ip.reason && issueSnippets.length < 5) {
                issueSnippets.push((ip.namaProduk ? ip.namaProduk + ': ' : '') + ip.reason);
              }
            });
          }

          var hasNext = Boolean(res && res.hasNextPage);
          var nextOffset = Number(res && res.nextOffset) || 0;
          if (!hasNext || nextOffset <= offset) {
            break;
          }
          offset = nextOffset;
        }

        var summary =
          'Sinkron harga selesai: ' +
          totalUpdatedProducts +
          ' produk diperbarui (' +
          totalUpdatedVariants +
          ' varian berubah harga), ' +
          totalUnchanged +
          ' tidak berubah' +
          (totalUnmatched > 0 ? ', ' + totalUnmatched + ' item Shopee belum ada di Master Produk' : '') +
          (totalUnmatchedVariants > 0 ? ', ' + totalUnmatchedVariants + ' varian belum cocok' : '') +
          (totalErrors > 0 ? ', ' + totalErrors + ' error' : '') +
          '.';

        this.priceSyncProgressText = summary;
        this.priceSyncError = issueSnippets.length ? issueSnippets.join(' | ') : '';
        this.$emit('produk-imported');
        this.$emit('notify', {
          type: totalErrors > 0 || totalUnmatchedVariants > 0 ? 'warning' : 'success',
          message: summary
        });
      } catch (err) {
        this.priceSyncProgressText = '';
        this.priceSyncError =
          (err && err.message) || 'Gagal menyinkronkan harga produk dari Shopee.';
        this.$emit('notify', {
          type: 'error',
          message: this.priceSyncError
        });
      } finally {
        this.syncingShopeePrices = false;
      }
    },
    getCatalogActiveSisiGroup: function (cItem) {
      if (!cItem || !Array.isArray(cItem.variantGroups)) return null;
      for (var i = 0; i < cItem.variantGroups.length; i++) {
        if (cItem.variantGroups[i].denganSisi) return cItem.variantGroups[i];
      }
      return null;
    },
    onCatalogGroupToggleSisi: function (cItem, vgIdx, isChecked) {
      if (!cItem || !Array.isArray(cItem.variantGroups)) return;
      var target = cItem.variantGroups[vgIdx];
      if (!target) return;
      if (isChecked) {
        var prevActive = null;
        cItem.variantGroups.forEach(function (g, idx) {
          if (idx !== vgIdx && g.denganSisi) {
            prevActive = g;
            g.denganSisi = false;
          }
        });
        target.denganSisi = true;
        if (prevActive) {
          this.$emit('notify', {
            type: 'info',
            message:
              'Hanya 1 Nama Variant yang boleh mengaktifkan Dengan Sisi — dipindahkan ke ' +
              target.name +
              '.'
          });
        }
      } else {
        target.denganSisi = false;
      }
    },
    applyCatalogBulkSidesToGroup: function (vg) {
      if (!vg || !vg.denganSisi) return;
      var raw = (vg.bulkSisiText || '').trim();
      if (!raw) return;
      (vg.options || []).forEach(function (opt) {
        opt.sisiInputText = raw;
      });
      vg.bulkSisiText = '';
    },
    openCatalogModal: function () {
      this.catalogModalOpen = true;
      this.catalogError = '';
      if (!this.catalogItems.length) {
        this.fetchCatalogPage(0, false);
      }
    },
    closeCatalogModal: function () {
      if (this.catalogImporting) return;
      this.catalogModalOpen = false;
    },
    fetchCatalogPage: async function (offset, append) {
      this.catalogLoading = true;
      this.catalogError = '';
      try {
        var res = await ZcpShopeeGatewayService.fetchCatalog(
          {
            offset: offset || 0,
            pageSize: 20,
            itemStatus: 'NORMAL'
          },
          {
            gasUrl: this.effectiveGasUrl,
            apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
          }
        );
        var self = this;
        var mapped = (Array.isArray(res && res.items) ? res.items : []).map(function (it) {
          var existingProd = self.produkList.find(function (p) {
            return (
              (Array.isArray(p.shopeeItemIds) && p.shopeeItemIds.indexOf(String(it.itemId)) !== -1) ||
              (p.namaProduk || '').trim().toLowerCase() === (it.itemName || '').trim().toLowerCase()
            );
          });
          var existingGroups = existingProd ? self.getNormalizedVariantGroups(existingProd) : [];

          var rawNormGroups = normalizeVariantGroupsForDisplay(it.variantGroups);
          var gallery = extractImagesList(it);
          var models = Array.isArray(it.models) && it.models.length
            ? it.models.map(function (md) {
                var tv = Array.isArray(md.tierValues) ? md.tierValues : [];
                var mdImg = String(md.imageUrl || '').trim();
                if (!mdImg && rawNormGroups.length) {
                  for (var gi = 0; gi < rawNormGroups.length; gi++) {
                    var val =
                      (md.variantAttributes && md.variantAttributes[rawNormGroups[gi].name]) ||
                      tv[gi] ||
                      '';
                    if (!val) continue;
                    var mo = rawNormGroups[gi].options.find(function (o) {
                      return o.label.toLowerCase() === String(val).toLowerCase();
                    });
                    if (mo && mo.imageUrl) {
                      mdImg = mo.imageUrl;
                      break;
                    }
                  }
                }
                return {
                  modelId: String(md.modelId || ''),
                  modelName: String(md.modelName || 'Standar'),
                  modelSku: String(md.modelSku || ''),
                  imageUrl: normalizeProductImgUrl(mdImg),
                  price: Number(md.price) > 0 ? Math.round(Number(md.price)) : 0,
                  stock: Number(md.stock) > 0 ? Math.round(Number(md.stock)) : 0,
                  tierValues: tv,
                  variantAttributes:
                    md.variantAttributes && typeof md.variantAttributes === 'object'
                      ? md.variantAttributes
                      : {}
                };
              })
            : [
                {
                  modelId: '',
                  modelName: 'Standar',
                  modelSku: it.itemSku || '',
                  imageUrl: gallery[0] || '',
                  price: Number(it.price) > 0 ? Math.round(Number(it.price)) : 0,
                  stock: Number(it.stock) > 0 ? Math.round(Number(it.stock)) : 0,
                  tierValues: ['Standar'],
                  variantAttributes: { Varian: 'Standar' }
                }
              ];

          if (!rawNormGroups.length) {
            rawNormGroups = [
              {
                id: 'vg_1',
                name: 'Varian',
                denganSisi: false,
                options: models.map(function (md) {
                  return {
                    label: md.modelName,
                    imageUrl: md.imageUrl || '',
                    sisiList: []
                  };
                })
              }
            ];
            models.forEach(function (md) {
              if (!md.tierValues.length) md.tierValues = [md.modelName];
              if (!Object.keys(md.variantAttributes).length) {
                md.variantAttributes = { Varian: md.modelName };
              }
            });
          }

          var foundExistingSisi = false;
          var previewGroups = rawNormGroups.map(function (vg, gIdx) {
            var matchedExistingGrp = existingGroups.find(function (eg) {
              return eg.name.toLowerCase() === vg.name.toLowerCase();
            });
            var groupDenganSisi = Boolean(matchedExistingGrp && matchedExistingGrp.denganSisi) && !foundExistingSisi;
            if (groupDenganSisi) foundExistingSisi = true;

            return {
              id: vg.id || 'vg_' + (gIdx + 1),
              name: vg.name,
              denganSisi: groupDenganSisi,
              bulkSisiText: '',
              options: vg.options.map(function (o) {
                var matchedExistingOpt = matchedExistingGrp
                  ? matchedExistingGrp.options.find(function (eo) {
                      return eo.label.toLowerCase() === o.label.toLowerCase();
                    })
                  : null;
                var existingSides =
                  groupDenganSisi && matchedExistingOpt && Array.isArray(matchedExistingOpt.sisiList)
                    ? matchedExistingOpt.sisiList
                    : [];
                return {
                  label: o.label,
                  imageUrl: o.imageUrl || (matchedExistingOpt && matchedExistingOpt.imageUrl) || '',
                  sisiInputText: existingSides.join(', ')
                };
              })
            };
          });

          return {
            itemId: String(it.itemId || ''),
            itemName: String(it.itemName || ''),
            itemSku: String(it.itemSku || ''),
            imageUrl: gallery[0] || normalizeProductImgUrl(it.imageUrl || ''),
            images: gallery,
            variantGroups: previewGroups,
            models: models,
            alreadyInMaster: Boolean(existingProd),
            existingProdId: existingProd ? existingProd.id : '',
            selected: !existingProd,
            showModels: false
          };
        });

        this.catalogItems = append ? this.catalogItems.concat(mapped) : mapped;
        this.catalogHasNext = Boolean(res && res.hasNextPage);
        this.catalogNextOffset = Number(res && res.nextOffset) || 0;
      } catch (err) {
        this.catalogError =
          (err && err.message) || 'Gagal mengambil katalog produk dari Shopee.';
      } finally {
        this.catalogLoading = false;
      }
    },
    importSelectedCatalog: async function () {
      if (this.catalogImporting) return;
      var targets = this.catalogItems.filter(function (c) {
        return c.selected;
      });
      if (!targets.length) return;

      this.catalogError = '';
      for (var i = 0; i < targets.length; i++) {
        var tItem = targets[i];
        var activeGrp = this.getCatalogActiveSisiGroup(tItem);
        if (activeGrp) {
          for (var oi = 0; oi < activeGrp.options.length; oi++) {
            var opt = activeGrp.options[oi];
            var sides = parseCommaList(opt.sisiInputText);
            if (!sides.length) {
              this.catalogError =
                'Produk "' +
                tItem.itemName +
                '" (' +
                activeGrp.name +
                ' → ' +
                opt.label +
                ') wajib memiliki minimal 1 sisi sablon (atau matikan toggle Dengan Sisi grup tersebut).';
              return;
            }
          }
        }
      }

      this.catalogImporting = true;
      var createdCount = 0;
      var updatedCount = 0;
      try {
        for (var j = 0; j < targets.length; j++) {
          var item = targets[j];
          var foundSisi = false;
          var cleanGroups = (item.variantGroups || []).map(function (vg, gIdx) {
            var isSisi = Boolean(vg.denganSisi) && !foundSisi;
            if (isSisi) foundSisi = true;
            return {
              id: vg.id || 'vg_' + (gIdx + 1),
              name: vg.name,
              denganSisi: isSisi,
              options: (vg.options || []).map(function (opt) {
                return {
                  label: opt.label,
                  imageUrl: opt.imageUrl || '',
                  sisiList: isSisi ? parseCommaList(opt.sisiInputText) : []
                };
              })
            };
          });

          var activeGroupIdx = cleanGroups.findIndex(function (g) {
            return g.denganSisi;
          });
          var activeGroup = activeGroupIdx !== -1 ? cleanGroups[activeGroupIdx] : null;
          var prodDenganSisi = Boolean(activeGroup);

          var builtTpls = item.models.map(function (md, idx) {
            var inheritedSides = [];
            if (activeGroup) {
              var val =
                (md.variantAttributes && md.variantAttributes[activeGroup.name]) ||
                (Array.isArray(md.tierValues) && md.tierValues[activeGroupIdx]) ||
                md.modelName ||
                '';
              var matchedOpt = activeGroup.options.find(function (o) {
                return o.label.toLowerCase() === String(val || '').trim().toLowerCase();
              });
              if (matchedOpt) {
                inheritedSides = matchedOpt.sisiList.slice();
              }
            }
            return {
              id: 'tpl_sp_' + Date.now() + '_' + j + '_' + idx,
              namaTemplate: md.modelName || 'Standar',
              denganSisi: Boolean(prodDenganSisi && inheritedSides.length > 0),
              sisiList: inheritedSides,
              imageUrl: md.imageUrl || '',
              variantAttributes: md.variantAttributes || {},
              tierValues: Array.isArray(md.tierValues) ? md.tierValues : [],
              modelSku: md.modelSku || '',
              price: Number(md.price) || 0,
              stock: Number(md.stock) || 0,
              hppPerPcs: null,
              shopeeModelIds: md.modelId ? [md.modelId] : [],
              shopeeKeywords: [],
              autoCreatedFromShopee: false
            };
          });

          var existingProd = this.produkList.find(function (p) {
            return (
              (item.existingProdId && p.id === item.existingProdId) ||
              (Array.isArray(p.shopeeItemIds) && p.shopeeItemIds.indexOf(item.itemId) !== -1)
            );
          });

          if (existingProd) {
            var mergedIds = Array.isArray(existingProd.shopeeItemIds)
              ? existingProd.shopeeItemIds.slice()
              : [];
            if (item.itemId && mergedIds.indexOf(item.itemId) === -1) {
              mergedIds.push(item.itemId);
            }

            var existingGallery = extractImagesList(existingProd);
            var mergedImages = existingGallery.length ? existingGallery.slice() : [];
            (item.images || []).forEach(function (img) {
              if (img && mergedImages.indexOf(img) === -1) {
                mergedImages.push(img);
              }
            });

            var existingTpls = this.getNormalizedTemplates(existingProd);
            var mergedTpls = existingTpls.slice();
            builtTpls.forEach(function (bt) {
              var foundIdx = mergedTpls.findIndex(function (et) {
                var sameId =
                  bt.shopeeModelIds.length &&
                  Array.isArray(et.shopeeModelIds) &&
                  et.shopeeModelIds.indexOf(bt.shopeeModelIds[0]) !== -1;
                var sameName =
                  (et.namaTemplate || '').trim().toLowerCase() ===
                  (bt.namaTemplate || '').trim().toLowerCase();
                return sameId || sameName;
              });
              if (foundIdx === -1) {
                mergedTpls.push(bt);
              } else {
                var cur = mergedTpls[foundIdx];
                var nextModelIds = Array.isArray(cur.shopeeModelIds)
                  ? cur.shopeeModelIds.slice()
                  : [];
                if (bt.shopeeModelIds.length && nextModelIds.indexOf(bt.shopeeModelIds[0]) === -1) {
                  nextModelIds.push(bt.shopeeModelIds[0]);
                }
                mergedTpls[foundIdx] = Object.assign({}, cur, {
                  shopeeModelIds: nextModelIds,
                  imageUrl: cur.imageUrl || bt.imageUrl || '',
                  price: bt.price || cur.price || 0,
                  stock: bt.stock || cur.stock || 0,
                  denganSisi: prodDenganSisi ? bt.denganSisi : cur.denganSisi,
                  sisiList: prodDenganSisi ? bt.sisiList : cur.sisiList,
                  variantAttributes:
                    Object.keys(cur.variantAttributes || {}).length > 0
                      ? cur.variantAttributes
                      : bt.variantAttributes,
                  tierValues:
                    Array.isArray(cur.tierValues) && cur.tierValues.length
                      ? cur.tierValues
                      : bt.tierValues,
                  modelSku: cur.modelSku || bt.modelSku
                });
              }
            });

            var finalVariantGroups = cleanGroups.length
              ? cleanGroups
              : this.getNormalizedVariantGroups(existingProd);
            var finalDenganSisi = finalVariantGroups.some(function (g) {
              return g.denganSisi;
            });

            await ZcpMasterService.updateProduk(existingProd.id, {
              namaProduk: existingProd.namaProduk,
              kategoriId: existingProd.kategoriId || '',
              namaKategori: existingProd.namaKategori || '',
              imageUrl: existingProd.imageUrl || item.imageUrl || mergedImages[0] || '',
              images: mergedImages,
              denganSisi: finalDenganSisi,
              variantGroups: finalVariantGroups,
              hppDefault: Number(existingProd.hppDefault) || 0,
              shopeeItemIds: mergedIds,
              shopeeKeywords: existingProd.shopeeKeywords || [],
              autoCreatedFromShopee: Boolean(existingProd.autoCreatedFromShopee),
              templateSisi: mergedTpls
            });
            updatedCount += 1;
          } else {
            await ZcpMasterService.addProduk({
              namaProduk: item.itemName,
              kategoriId: '',
              namaKategori: '',
              imageUrl: item.imageUrl || '',
              images: item.images || [],
              denganSisi: prodDenganSisi,
              variantGroups: cleanGroups,
              hppDefault: 0,
              shopeeItemIds: item.itemId ? [item.itemId] : [],
              shopeeKeywords: [],
              autoCreatedFromShopee: false,
              templateSisi: builtTpls
            });
            createdCount += 1;
          }
        }

        this.catalogModalOpen = false;
        this.$emit('produk-imported');
        this.$emit('notify', {
          type: 'success',
          message:
            'Katalog Shopee diimpor: ' +
            createdCount +
            ' produk baru, ' +
            updatedCount +
            ' produk diperbarui.'
        });
      } catch (err) {
        this.catalogError =
          (err && err.message) || 'Gagal mengimpor katalog Shopee ke Master Produk.';
      } finally {
        this.catalogImporting = false;
      }
    },
    saveSettings: async function () {
      this.savingSettings = true;
      try {
        await ZcpSettingsService.updateSettings({
          defaultPageSize: this.selectedPageSize,
          showCompletedInOperasional: Boolean(this.showCompletedOperasional)
        });
        this.$emit('settings-updated', {
          defaultPageSize: this.selectedPageSize,
          showCompletedInOperasional: Boolean(this.showCompletedOperasional)
        });
        this.$emit('notify', {
          type: 'success',
          message:
            'Default pagination tabel berhasil disimpan (' +
            (this.selectedPageSize === 'all' ? 'Semua data' : this.selectedPageSize + ' baris') +
            ').'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan pengaturan.'
        });
      } finally {
        this.savingSettings = false;
      }
    },
    saveOperasionalSetting: async function () {
      var nextVal = Boolean(this.showCompletedOperasional);
      this.savingOperasionalSetting = true;
      try {
        await ZcpSettingsService.updateSettings({
          showCompletedInOperasional: nextVal
        });
        this.$emit('settings-updated', { showCompletedInOperasional: nextVal });
        this.$emit('notify', {
          type: 'success',
          message: nextVal
            ? 'Pesanan selesai sekarang ditampilkan di menu Operasional.'
            : 'Pesanan selesai sekarang disembunyikan di menu Operasional.'
        });
      } catch (err) {
        this.showCompletedOperasional = !nextVal;
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan pengaturan tampilan Operasional.'
        });
      } finally {
        this.savingOperasionalSetting = false;
      }
    },
    saveProfileName: async function () {
      var clean = (this.superadminName || '').trim();
      if (!clean) {
        this.$emit('notify', {
          type: 'error',
          message: 'Nama tampilan Superadmin wajib diisi.'
        });
        return;
      }

      this.savingProfile = true;
      try {
        await ZcpUserService.saveOwnSuperadminProfile(this.userProfile.uid, {
          nama: clean,
          email: this.userProfile.email
        });
        this.$emit('profile-updated', clean);
        this.$emit('notify', {
          type: 'success',
          message: 'Nama tampilan Superadmin berhasil disimpan.'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan profil.'
        });
      } finally {
        this.savingProfile = false;
      }
    },
    resetDefaultGeminiUrl: function () {
      this.geminiApiUrl =
        (ZcpSettingsService && ZcpSettingsService.DEFAULT_GEMINI_URL) ||
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
    },
    saveAiConfig: async function () {
      var url = (this.geminiApiUrl || '').trim();
      var key = (this.geminiApiKey || '').trim();
      if (url && !/^https?:\/\//i.test(url)) {
        this.$emit('notify', {
          type: 'error',
          message: 'URL API Gemini harus diawali http:// atau https://.'
        });
        return;
      }
      this.savingAiConfig = true;
      try {
        var saved = await ZcpSettingsService.updateAiConfig({
          geminiApiUrl: url,
          geminiApiKey: key
        });
        this.geminiApiUrl = saved.geminiApiUrl;
        this.geminiApiKey = saved.geminiApiKey;
        this.$emit('ai-config-updated', saved);
        this.$emit('notify', {
          type: 'success',
          message: 'Konfigurasi API Gemini berhasil disimpan.'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan konfigurasi API Gemini.'
        });
      } finally {
        this.savingAiConfig = false;
      }
    },
    testAiConnection: async function () {
      this.testingGemini = true;
      this.geminiTestStatus = null;
      try {
        var reply = await ZcpAiService.testGeminiConnection({
          geminiApiUrl: (this.geminiApiUrl || '').trim(),
          geminiApiKey: (this.geminiApiKey || '').trim()
        });
        this.geminiTestStatus = {
          type: 'success',
          text: 'Koneksi berhasil! Respons Gemini: ' + reply
        };
        this.$emit('notify', {
          type: 'success',
          message: 'Koneksi ke API Gemini berhasil.'
        });
      } catch (err) {
        var msg = (err && err.message) || 'Koneksi ke API Gemini gagal.';
        this.geminiTestStatus = {
          type: 'error',
          text: msg
        };
        this.$emit('notify', {
          type: 'error',
          message: msg
        });
      } finally {
        this.testingGemini = false;
      }
    },
    formatDriveBytes: function (bytes) {
      var n = Number(bytes) || 0;
      if (n >= 1024 * 1024 * 1024) {
        return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
      }
      if (n >= 1024 * 1024) {
        return (n / (1024 * 1024)).toFixed(1) + ' MB';
      }
      if (n >= 1024) {
        return (n / 1024).toFixed(0) + ' KB';
      }
      return n + ' B';
    },
    buildDrivePayloadFromForm: function () {
      var extractFn =
        ZcpSettingsService && ZcpSettingsService.extractDriveFolderId;
      var rawFolder = (this.driveRootFolderId || '').trim();
      var defaultRoot =
        (ZcpSettingsService && ZcpSettingsService.DEFAULT_DRIVE_ROOT_FOLDER) ||
        'ZCP_STORE_FILES';
      return {
        clientId: (this.driveClientId || '').trim(),
        clientSecret: (this.driveClientSecret || '').trim(),
        refreshToken: (this.driveRefreshToken || '').trim(),
        accessToken: (this.driveAccessToken || '').trim(),
        rootFolderId: extractFn ? extractFn(rawFolder) : rawFolder,
        rootFolderName: (this.driveRootFolderName || '').trim() || defaultRoot
      };
    },
    saveDriveConfig: async function () {
      var payload = this.buildDrivePayloadFromForm();
      var hasAnyOAuth = Boolean(payload.clientId || payload.clientSecret || payload.refreshToken);
      var hasAllOAuth = Boolean(payload.clientId && payload.clientSecret && payload.refreshToken);

      if (hasAnyOAuth && !hasAllOAuth) {
        this.$emit('notify', {
          type: 'error',
          message:
            'Untuk mode otomatis permanen, lengkapi Client ID, Client Secret, dan Refresh Token sekaligus.'
        });
        return;
      }

      this.savingDriveConfig = true;
      try {
        var saved = await ZcpSettingsService.updateDriveConfig(payload);
        this.driveClientId = saved.clientId;
        this.driveClientSecret = saved.clientSecret;
        this.driveRefreshToken = saved.refreshToken;
        this.driveAccessToken = saved.accessToken;
        this.driveRootFolderId = saved.rootFolderId;
        this.driveRootFolderName = saved.rootFolderName;
        this.$emit('drive-config-updated', saved);
        this.$emit('notify', {
          type: 'success',
          message: 'Konfigurasi Google Drive API berhasil disimpan.'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan konfigurasi Google Drive API.'
        });
      } finally {
        this.savingDriveConfig = false;
      }
    },
    testDriveConnection: async function () {
      this.testingDrive = true;
      this.driveTestStatus = null;
      try {
        var payload = this.buildDrivePayloadFromForm();
        var res = await ZcpDriveService.testConnection(payload);
        var msg =
          'Terhubung ke ' +
          (res.email || res.displayName || 'Google Drive') +
          ' • Folder: ' +
          res.folderName +
          (res.limitBytes
            ? ' • Terpakai: ' +
              this.formatDriveBytes(res.usageBytes) +
              ' / ' +
              this.formatDriveBytes(res.limitBytes)
            : '') +
          (res.authMode === 'manual_token'
            ? ' (Access Token Manual)'
            : ' (Auto-Refresh OAuth)');
        this.driveTestStatus = {
          type: 'success',
          text: msg
        };
        this.$emit('notify', {
          type: 'success',
          message: 'Koneksi ke Google Drive API berhasil.'
        });
      } catch (err) {
        var errMsg = (err && err.message) || 'Koneksi ke Google Drive API gagal.';
        this.driveTestStatus = {
          type: 'error',
          text: errMsg
        };
        this.$emit('notify', {
          type: 'error',
          message: errMsg
        });
      } finally {
        this.testingDrive = false;
      }
    },
    buildShopeePayloadFromForm: function () {
      return {
        gasUrl: (this.shopeeGasUrl || '').trim(),
        apiSecret: (this.shopeeApiSecret || '').trim(),
        autoSyncEnabled: Boolean(this.shopeeAutoSyncEnabled),
        autoSyncIntervalSec: Number(this.shopeeAutoSyncIntervalSec) || 120,
        syncDaysBack: Number(this.shopeeSyncDaysBack) || 7,
        includeUnpaid: Boolean(this.shopeeIncludeUnpaid),
        autoSetDeadlineFromShipByDate: Boolean(this.shopeeAutoDeadline)
      };
    },
    saveShopeeConfig: async function () {
      var payload = this.buildShopeePayloadFromForm();
      if (payload.gasUrl && !/^https?:\/\//i.test(payload.gasUrl)) {
        this.$emit('notify', {
          type: 'error',
          message: 'URL Web App code.gs harus diawali http:// atau https://.'
        });
        return;
      }
      this.savingShopeeConfig = true;
      try {
        var saved = await ZcpSettingsService.updateShopeeConfig(payload);
        this.shopeeGasUrl = saved.gasUrl;
        this.shopeeApiSecret = saved.apiSecret;
        this.shopeeAutoSyncEnabled = saved.autoSyncEnabled;
        this.shopeeAutoSyncIntervalSec = saved.autoSyncIntervalSec;
        this.shopeeSyncDaysBack = saved.syncDaysBack;
        this.shopeeIncludeUnpaid = saved.includeUnpaid;
        this.shopeeAutoDeadline = saved.autoSetDeadlineFromShipByDate;
        this.$emit('shopee-config-updated', saved);
        this.$emit('notify', {
          type: 'success',
          message: 'Konfigurasi integrasi Shopee API berhasil disimpan.'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan konfigurasi Shopee API.'
        });
      } finally {
        this.savingShopeeConfig = false;
      }
    },
    checkShopeeConnection: async function () {
      this.checkingShopeeStatus = true;
      this.shopeeStatusBox = null;
      try {
        var cfg = this.buildShopeePayloadFromForm();
        var st = await ZcpShopeeGatewayService.checkStatus(cfg);
        var expLabel = st.expiresAt
          ? new Date(st.expiresAt).toLocaleString('id-ID')
          : '-';
        this.shopeeStatusBox = {
          type: st.authorized ? 'success' : 'error',
          title: st.authorized
            ? 'Shopee Terhubung (Shop ID: ' + st.shopId + ')'
            : 'Shopee Belum Diotorisasi',
          detail:
            'Partner API: ' +
            (st.configured ? 'Terisi' : 'Belum diisi di code.gs') +
            ' • Token Valid: ' +
            (st.isAccessTokenValid ? 'Ya (s/d ' + expLabel + ')' : 'Perlu Refresh') +
            ' • Service Account Firebase: ' +
            (st.firebaseConfigured ? 'Aktif (' + st.firebaseProjectId + ')' : 'Belum diisi di code.gs') +
            ' • Trigger 24/7: ' +
            (st.hasSyncTrigger ? 'Aktif (15 menit)' : 'Belum dipasang')
        };
      } catch (err) {
        this.shopeeStatusBox = {
          type: 'error',
          title: 'Gagal Menghubungi code.gs',
          detail: (err && err.message) || 'Periksa URL Web App code.gs.'
        };
      } finally {
        this.checkingShopeeStatus = false;
      }
    },
    refreshShopeeToken: async function () {
      this.checkingShopeeStatus = true;
      try {
        var cfg = this.buildShopeePayloadFromForm();
        await ZcpShopeeGatewayService.refreshToken(cfg);
        await this.checkShopeeConnection();
        this.$emit('notify', {
          type: 'success',
          message: 'Access Token Shopee berhasil diperbarui via code.gs.'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal refresh token Shopee.'
        });
      } finally {
        this.checkingShopeeStatus = false;
      }
    },
    openShopeeAuthUrl: async function () {
      this.checkingShopeeStatus = true;
      try {
        var cfg = this.buildShopeePayloadFromForm();
        var res = await ZcpShopeeGatewayService.getAuthUrl(cfg);
        if (res && res.authUrl) {
          window.open(res.authUrl, '_blank', 'noopener,noreferrer');
          this.$emit('notify', {
            type: 'info',
            message: 'Halaman otorisasi Shopee dibuka di tab baru.'
          });
        }
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal membuat URL otorisasi Shopee.'
        });
      } finally {
        this.checkingShopeeStatus = false;
      }
    },
    confirmDeleteAllPesanan: function () {
      if (this.deletingAllPesanan || this.deletingAllProduk) return;
      var self = this;
      this.$emit('request-confirm', {
        title: 'Hapus Semua Data Pesanan',
        message:
          'PERINGATAN: Seluruh data di koleksi Pesanan (manual & Shopee) akan dihapus permanen dari Firestore. Lanjutkan?',
        confirmText: 'Ya, Hapus Semua Pesanan',
        variant: 'danger',
        onConfirm: async function () {
          self.deletingAllPesanan = true;
          try {
            var res = await ZcpPesananService.deleteAllPesanan();
            self.$emit('pesanan-cleared');
            self.$emit('notify', {
              type: 'success',
              message:
                res.deletedCount > 0
                  ? 'Berhasil menghapus seluruh ' + res.deletedCount + ' data pesanan.'
                  : 'Data pesanan memang sudah kosong.'
            });
          } finally {
            self.deletingAllPesanan = false;
          }
        }
      });
    },
    confirmDeleteAllProduk: function () {
      if (this.deletingAllProduk || this.deletingAllPesanan) return;
      var self = this;
      this.$emit('request-confirm', {
        title: 'Hapus Semua Data Master Produk',
        message:
          'PERINGATAN: Seluruh data Master Produk beserta template sisi & variannya akan dihapus permanen dari Firestore. Pesanan lama tetap aman. Lanjutkan?',
        confirmText: 'Ya, Hapus Semua Produk',
        variant: 'danger',
        onConfirm: async function () {
          self.deletingAllProduk = true;
          try {
            var res = await ZcpMasterService.deleteAllProduk();
            self.$emit('produk-cleared');
            self.$emit('notify', {
              type: 'success',
              message:
                res.deletedCount > 0
                  ? 'Berhasil menghapus seluruh ' + res.deletedCount + ' data master produk.'
                  : 'Data master produk memang sudah kosong.'
            });
          } finally {
            self.deletingAllProduk = false;
          }
        }
      });
    }
  }
};
</script>
