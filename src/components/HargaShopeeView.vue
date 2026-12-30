<template>
<div class="harga-shopee-page">
  <!-- Peringatan GAS_URL belum diatur -->
  <div v-if="!effectiveGasUrl" class="alert alert-warning" role="alert">
    <span class="material-symbols-rounded">warning</span>
    <div style="flex: 1;">
      <strong>URL Google Apps Script (GAS_URL) belum diisi.</strong>
      <div class="form-hint" style="margin-top: 2px;">
        Atur URL Web App <code>code.gs</code> di <strong>Pengaturan &rarr; Umum &amp; Tampilan</strong> agar fitur sinkron &amp; ubah harga Shopee dapat digunakan.
      </div>
    </div>
    <button type="button" class="btn btn-secondary btn-sm" @click="$emit('go-settings')">
      Buka Pengaturan
    </button>
  </div>

  <!-- Ringkasan KPI (4 Kartu - standar desain aplikasi) -->
  <div class="kpi-grid kpi-grid-4 harga-shopee-kpi-grid">
    <div class="kpi-card kpi-blue">
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Produk Terhubung Shopee</div>
          <div class="kpi-value">{{ linkedProductsCount }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">storefront</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        dari {{ produkList.length }} total master produk
      </div>
    </div>

    <div class="kpi-card kpi-orange">
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Draft Perubahan</div>
          <div class="kpi-value">{{ dirtySummary.variantCount }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">edit_note</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        {{ dirtySummary.productCount }} produk siap dikirim
      </div>
    </div>

    <div class="kpi-card" :class="dirtySummary.lossCount > 0 ? 'kpi-rose' : 'kpi-teal'">
      <div class="kpi-top">
        <div>
          <div class="kpi-label">Peringatan Margin</div>
          <div class="kpi-value">{{ dirtySummary.lossCount }}</div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">
            {{ dirtySummary.lossCount > 0 ? 'warning' : 'verified' }}
          </span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        {{ dirtySummary.lossCount > 0 ? 'varian rugi setelah potongan' : 'Draft aman setelah potongan' }}
      </div>
    </div>

    <div class="kpi-card kpi-green">
      <div class="kpi-top">
        <div style="min-width: 0;">
          <div class="kpi-label">Sinkronisasi Cepat</div>
          <div class="harga-shopee-sync-sub">
            Tarik harga normal terbaru dari Shopee ke Master Produk.
          </div>
        </div>
        <div class="kpi-icon-box">
          <span class="material-symbols-rounded">price_change</span>
        </div>
      </div>
      <div class="kpi-divider"></div>
      <div class="kpi-footer">
        <button
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="syncingPrices || !effectiveGasUrl"
          @click="syncAllPricesFromShopee"
        >
          <span v-if="syncingPrices" class="spinner spinner-sm"></span>
          <span v-else class="material-symbols-rounded" style="font-size: 16px;">sync</span>
          <span>{{ syncingPrices ? 'Menyinkronkan...' : 'Sinkron Harga Shopee' }}</span>
        </button>
      </div>
    </div>
  </div>

  <!-- Progress banner sinkronisasi -->
  <div
    v-if="syncingPrices || syncStatusText"
    class="catalog-export-banner"
    :class="{ 'is-warning': !syncingPrices && syncIssueList.length > 0 }"
    role="status"
  >
    <div style="display: flex; align-items: center; gap: 10px;">
      <span v-if="syncingPrices" class="spinner spinner-sm" style="border-color: var(--border-strong); border-top-color: var(--accent-success);"></span>
      <span
        v-else
        class="material-symbols-rounded"
        style="font-size: 18px;"
        :style="syncIssueList.length > 0 ? 'color: var(--accent-warning);' : 'color: var(--accent-success);'"
      >
        {{ syncIssueList.length > 0 ? 'warning' : 'check_circle' }}
      </span>
      <span style="font-size: 13px; font-weight: 600;">{{ syncStatusText }}</span>
    </div>
    <button
      v-if="!syncingPrices"
      type="button"
      class="btn btn-ghost btn-icon"
      style="min-height: 28px; width: 28px;"
      aria-label="Tutup status sinkronisasi"
      @click="syncStatusText = ''; syncIssueList = []"
    >
      <span class="material-symbols-rounded" style="font-size: 16px;">close</span>
    </button>
  </div>

  <!-- Daftar detail kendala sinkronisasi harga Shopee -->
  <div v-if="!syncingPrices && syncIssueList.length > 0" class="harga-shopee-sync-issues" role="alert">
    <div class="harga-shopee-sync-issues-head">
      <div style="display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 12.5px;">
        <span class="material-symbols-rounded" style="font-size: 16px; color: var(--accent-warning);">report_problem</span>
        <span>Detail kendala ambil harga ({{ syncIssueList.length }} item)</span>
      </div>
      <button
        type="button"
        class="btn btn-ghost btn-icon"
        style="min-height: 24px; width: 24px;"
        aria-label="Tutup detail kendala"
        @click="syncIssueList = []"
      >
        <span class="material-symbols-rounded" style="font-size: 15px;">close</span>
      </button>
    </div>
    <ul class="harga-shopee-sync-issues-list">
      <li v-for="(iss, iIdx) in syncIssueList" :key="iIdx">
        <strong v-if="iss.namaProduk">{{ iss.namaProduk }}</strong>
        <span v-if="iss.itemId" class="harga-shopee-issue-id">ID: {{ iss.itemId }}</span>
        <span v-if="iss.namaProduk || iss.itemId">&mdash; </span>
        <span>{{ iss.reason }}</span>
      </li>
    </ul>
  </div>

  <!-- Toolbar Pencarian, Filter & Pengaturan Potongan (Tanpa bulk lintas produk) -->
  <div class="card harga-shopee-toolbar-card">
    <div class="panel-toolbar harga-shopee-toolbar">
      <div class="panel-heading">
        <h2>Ubah Harga Produk Shopee</h2>
        <p>Atur harga normal (<code>original_price</code>) &amp; simulasi profit bersih per varian setelah potongan Shopee.</p>
      </div>

      <div class="panel-actions harga-shopee-filters">
        <div class="search-box harga-shopee-search">
          <span class="material-symbols-rounded input-icon">search</span>
          <input
            v-model="searchQuery"
            type="text"
            class="form-control"
            placeholder="Cari produk, varian, SKU, Item ID..."
            aria-label="Cari produk Shopee"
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

        <select v-model="kategoriFilter" class="filter-select" aria-label="Filter kategori produk">
          <option value="">Semua Kategori</option>
          <option v-for="kName in kategoriOptions" :key="kName" :value="kName">
            {{ kName }}
          </option>
        </select>

        <select v-model="statusFilter" class="filter-select" aria-label="Filter status produk">
          <option value="linked">Terhubung Shopee</option>
          <option value="dirty">Ada Perubahan Draft</option>
          <option value="loss">Rugi Setelah Potongan</option>
          <option value="unlinked">Belum Terhubung</option>
          <option value="all">Semua Produk</option>
        </select>

        <select v-model="hppFilter" class="filter-select" aria-label="Filter status HPP produk">
          <option value="">Semua HPP</option>
          <option value="filled">Sudah Diisi HPP</option>
          <option value="empty">Belum Diisi HPP</option>
        </select>

        <select v-model="pushedFilter" class="filter-select" aria-label="Filter riwayat ubah harga Shopee">
          <option value="">Semua Ubah Harga</option>
          <option value="pushed">Pernah Diubah Harga</option>
          <option value="not_pushed">Belum Pernah Diubah</option>
        </select>

        <button
          type="button"
          class="btn btn-secondary harga-shopee-avg-btn"
          :disabled="avgFeeSyncRunning || !effectiveGasUrl"
          :title="'Ambil pesanan ' + (activeFeeConfig.historyLookbackMonths || 6) + ' bulan terakhir untuk semua produk dan hitung rata-rata potongan di latar belakang'"
          @click="triggerBackgroundAvgFeeSync"
        >
          <span v-if="avgFeeSyncRunning" class="spinner spinner-sm"></span>
          <span v-else class="material-symbols-rounded" style="font-size: 18px;">calculate</span>
          <span>{{ avgFeeSyncRunning ? 'Menghitung Average...' : 'Hitung Average Potongan' }}</span>
        </button>

        <button
          type="button"
          class="btn btn-secondary harga-shopee-fee-btn"
          title="Atur mode potongan, batas bulan pengambilan pesanan, dan simulasi"
          @click="openFeeModal"
        >
          <span class="material-symbols-rounded" style="font-size: 18px;">tune</span>
          <span>Pengaturan Harga</span>
          <span class="harga-shopee-fee-pill">
            {{
              activeFeeConfig.feeMode === 'average'
                ? 'Rata-rata (' + (activeFeeConfig.historyLookbackMonths || 6) + ' bln • ' + activeFeeConfig.historySampleLimit + ' psn)'
                : feeSummary.labelText
            }}
          </span>
        </button>
      </div>
    </div>

    <!-- Bar Kirim Perubahan (muncul hanya bila ada draft) -->
    <div v-if="dirtySummary.variantCount > 0" class="harga-shopee-commit-bar">
      <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
        <span class="status-badge warn">
          {{ dirtySummary.productCount }} produk &bull; {{ dirtySummary.variantCount }} varian berubah
        </span>
        <span v-if="dirtySummary.lossCount > 0" class="status-badge danger">
          {{ dirtySummary.lossCount }} varian rugi setelah potongan!
        </span>
        <span v-if="dirtySummary.skippedCount > 0" class="form-hint" style="margin: 0;">
          ({{ dirtySummary.skippedCount }} varian tanpa Model ID Shopee akan dilewati)
        </span>
      </div>

      <div class="action-group" style="flex-wrap: wrap;">
        <button type="button" class="btn btn-secondary btn-sm" @click="resetAllDrafts">
          <span class="material-symbols-rounded" style="font-size: 16px;">restart_alt</span>
          <span>Reset Semua Draft</span>
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="!effectiveGasUrl || !dirtySummary.sendableCount"
          @click="openConfirmModal(null)"
        >
          <span class="material-symbols-rounded" style="font-size: 18px;">cloud_upload</span>
          <span>Kirim ke Shopee ({{ dirtySummary.productCount }} produk / {{ dirtySummary.sendableCount }} varian)</span>
        </button>
      </div>
    </div>
  </div>

  <!-- Daftar Kartu Produk -->
  <div v-if="loading && !produkList.length" class="card empty-state">
    <div class="spinner spinner-lg" style="margin-bottom: 12px;"></div>
    <p>Memuat daftar Master Produk...</p>
  </div>

  <div v-else-if="!filteredProducts.length" class="card empty-state">
    <div class="empty-state-icon">
      <span class="material-symbols-rounded">sell</span>
    </div>
    <h3>Tidak ada produk yang cocok</h3>
    <p>
      {{
        statusFilter === 'linked' && linkedProductsCount === 0
          ? 'Belum ada Master Produk yang terhubung ke Shopee. Ambil katalog produk atau sinkronkan dari menu Pengaturan.'
          : 'Ubah filter status atau kata kunci pencarian untuk melihat produk lain.'
      }}
    </p>
    <button
      v-if="statusFilter !== 'all' || hppFilter || pushedFilter || searchQuery || kategoriFilter"
      type="button"
      class="btn btn-secondary btn-sm"
      @click="statusFilter = 'all'; searchQuery = ''; kategoriFilter = ''; hppFilter = ''; pushedFilter = ''"
    >
      Tampilkan Semua Produk
    </button>
  </div>

  <div v-else class="harga-shopee-product-list">
    <div
      v-for="prod in filteredProducts"
      :key="prod.id"
      class="card harga-shopee-product-card"
      :class="{ 'is-dirty': getProductDirtyStats(prod).variantCount > 0 }"
    >
      <!-- Header Kartu Produk (Tanpa checkbox lintas produk) -->
      <div class="harga-shopee-product-head" @click="toggleExpand(prod.id)">
        <div class="harga-shopee-product-left">
          <img
            v-if="prod.imageUrl"
            :src="prod.imageUrl"
            :alt="prod.namaProduk"
            class="produk-thumb-sm"
            referrerpolicy="no-referrer"
          />
          <span v-else class="item-mini-icon">
            <span class="material-symbols-rounded" style="font-size: 18px;">inventory_2</span>
          </span>

          <div class="harga-shopee-product-meta">
            <div class="harga-shopee-product-title-row">
              <strong>{{ prod.namaProduk }}</strong>
              <span v-if="prod.namaKategori" class="kategori-badge">
                {{ prod.namaKategori }}
              </span>
              <span
                v-if="getProductDirtyStats(prod).variantCount > 0"
                class="status-badge warn"
              >
                {{ getProductDirtyStats(prod).variantCount }} diubah
              </span>
              <span
                v-if="getProductDirtyStats(prod).lossCount > 0"
                class="status-badge danger"
              >
                Rugi
              </span>
              <span v-if="!isLinkedProduct(prod)" class="status-badge neutral">
                Belum Terhubung
              </span>
              <span
                v-if="isPricePushed(prod)"
                class="harga-shopee-pushed-badge"
                :title="getPricePushedTooltip(prod)"
              >
                <span class="material-symbols-rounded" style="font-size: 13px;">check_circle</span>
                <span>Pernah Diubah</span>
              </span>
            </div>

            <div class="harga-shopee-product-sub" @click.stop>
              <template v-if="getShopeeItemIds(prod).length === 1">
                <span class="shopee-meta-chip is-model">Item ID: {{ getShopeeItemIds(prod)[0] }}</span>
              </template>
              <template v-else-if="getShopeeItemIds(prod).length > 1">
                <label class="form-hint" style="margin: 0;">Target Listing:</label>
                <select
                  :value="getSelectedItemId(prod)"
                  class="form-select"
                  style="min-height: 26px; padding: 2px 8px; font-size: 12px;"
                  @change="setSelectedItemId(prod.id, $event.target.value)"
                >
                  <option v-for="sid in getShopeeItemIds(prod)" :key="sid" :value="sid">
                    Item ID: {{ sid }}
                  </option>
                </select>
              </template>

              <span class="form-hint" style="margin: 0;">
                Harga: <strong>{{ getPriceRangeText(prod) }}</strong>
              </span>
              <span class="form-hint" style="margin: 0;">
                &bull; {{ getProductSummary(prod).variantCount }} {{ getProductSummary(prod).isSingleProduct ? 'produk standar' : 'varian' }}
              </span>
              <span v-if="prod.hppDefault > 0" class="form-hint" style="margin: 0;">
                &bull; HPP Def: {{ formatRupiah(prod.hppDefault) }}
              </span>
              <span
                class="harga-shopee-prod-fee-chip"
                :class="{
                  'is-fallback': getProductFeeConfig(prod)._activeChoice === 'fallback',
                  'is-manual': getProductFeeConfig(prod)._activeChoice === 'manual'
                }"
              >
                Potongan: {{ getProductFeeConfig(prod)._sourceLabel }}
              </span>
            </div>
          </div>
        </div>

        <div class="harga-shopee-product-actions" @click.stop>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            title="Lihat ringkasan untung flat & persen dari riwayat pesanan Shopee produk ini"
            @click="openRecentOrdersModal(prod)"
          >
            <span class="material-symbols-rounded" style="font-size: 16px;">receipt_long</span>
            <span>Riwayat Pesanan</span>
          </button>

          <button
            v-if="isLinkedProduct(prod)"
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="Boolean(liveFetchingMap[prod.id]) || !effectiveGasUrl"
            title="Ambil harga normal & promo terbaru langsung dari Shopee API"
            @click="fetchLivePriceForProduct(prod)"
          >
            <span v-if="liveFetchingMap[prod.id]" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 16px;">refresh</span>
            <span>Cek Harga Live</span>
          </button>

          <button
            v-if="isLinkedProduct(prod) && getProductDirtyStats(prod).sendableCount > 0"
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="!effectiveGasUrl"
            @click="openConfirmModal(prod.id)"
          >
            <span class="material-symbols-rounded" style="font-size: 16px;">cloud_upload</span>
            <span>Kirim ({{ getProductDirtyStats(prod).sendableCount }})</span>
          </button>

          <button
            type="button"
            class="btn btn-ghost btn-sm"
            title="Buka di Master Produk"
            @click="$emit('edit-produk', prod)"
          >
            <span class="material-symbols-rounded" style="font-size: 17px;">edit</span>
          </button>

          <button
            type="button"
            class="btn btn-ghost btn-icon"
            :aria-label="isExpanded(prod.id) ? 'Tutup tabel varian' : 'Buka tabel varian'"
            @click="toggleExpand(prod.id)"
          >
            <span class="material-symbols-rounded">
              {{ isExpanded(prod.id) ? 'expand_less' : 'expand_more' }}
            </span>
          </button>
        </div>
      </div>

      <!-- Body Kartu Produk (Ubah Varian Sekaligus + Tabel Variasi + Simulasi 5%–20%) -->
      <div v-if="isExpanded(prod.id)" class="harga-shopee-product-body">
        <!-- Banner diagnostik kendala ambil harga live -->
        <div
          v-if="liveIssueMap[prod.id]"
          class="harga-shopee-live-issue"
          :class="'is-' + liveIssueMap[prod.id].type"
          role="alert"
        >
          <span class="material-symbols-rounded" style="font-size: 18px; flex-shrink: 0;">
            {{ liveIssueMap[prod.id].type === 'error' ? 'error' : 'warning' }}
          </span>
          <div style="flex: 1; min-width: 0;">
            <strong>{{ liveIssueMap[prod.id].title }}</strong>
            <div v-if="liveIssueMap[prod.id].detail" class="harga-shopee-live-issue-detail">
              {{ liveIssueMap[prod.id].detail }}
            </div>
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-icon"
            style="min-height: 24px; width: 24px;"
            aria-label="Tutup keterangan kendala"
            @click="clearLiveIssue(prod.id)"
          >
            <span class="material-symbols-rounded" style="font-size: 15px;">close</span>
          </button>
        </div>

        <!-- Tab Pilihan Sumber Potongan (Tersedia untuk SEMUA produk: Fallback / Average / Manual) -->
        <div class="harga-shopee-fee-selector-bar">
          <div class="harga-shopee-fee-selector-label">
            <span class="material-symbols-rounded" style="font-size: 16px;">percent</span>
            <span>Sumber Potongan:</span>
          </div>
          <div class="harga-shopee-fee-tabs-wrap">
            <div class="harga-shopee-fee-tabs" role="tablist" aria-label="Pilih sumber potongan produk">
              <button
                type="button"
                role="tab"
                class="harga-shopee-fee-tab is-fallback"
                :class="{ 'is-active': getProductFeeConfig(prod)._activeChoice === 'fallback' }"
                :aria-selected="getProductFeeConfig(prod)._activeChoice === 'fallback'"
                title="Gunakan potongan cadangan (Fallback)"
                @click="setProductFeeChoice(prod, 'fallback')"
              >
                Fallback ({{ getProductFeeConfig(prod)._fallbackPercent }}%)
              </button>
              <button
                type="button"
                role="tab"
                class="harga-shopee-fee-tab is-average"
                :class="{ 'is-active': getProductFeeConfig(prod)._activeChoice === 'average' }"
                :aria-selected="getProductFeeConfig(prod)._activeChoice === 'average'"
                :disabled="!getProductFeeConfig(prod)._hasAvgData"
                :title="
                  getProductFeeConfig(prod)._hasAvgData
                    ? 'Gunakan rata-rata riil dari ' + getProductFeeConfig(prod)._sampleCount + ' pesanan Shopee'
                    : 'Belum ada data pesanan Shopee — klik Hitung Average Potongan terlebih dahulu'
                "
                @click="setProductFeeChoice(prod, 'average')"
              >
                Average ({{
                  getProductFeeConfig(prod)._hasAvgData
                    ? getProductFeeConfig(prod)._avgPercent + '% • ' + getProductFeeConfig(prod)._sampleCount + ' psn'
                    : '0 psn'
                }})
              </button>
              <button
                type="button"
                role="tab"
                class="harga-shopee-fee-tab is-manual"
                :class="{ 'is-active': getProductFeeConfig(prod)._activeChoice === 'manual' }"
                :aria-selected="getProductFeeConfig(prod)._activeChoice === 'manual'"
                title="Input persen (%) potongan manual khusus produk ini"
                @click="setProductFeeChoice(prod, 'manual')"
              >
                Manual ({{ getProductFeeConfig(prod)._manualLabel }})
              </button>
            </div>

            <!-- Input % Manual per produk (muncul saat tab Manual aktif) -->
            <div
              v-if="getProductFeeConfig(prod)._activeChoice === 'manual'"
              class="harga-shopee-manual-pct-wrap"
            >
              <div class="input-prefix-wrap harga-shopee-manual-pct-input">
                <input
                  :value="getManualPctDraft(prod)"
                  type="number"
                  min="0"
                  max="95"
                  step="0.1"
                  class="form-control"
                  placeholder="Mis: 15"
                  aria-label="Persen potongan manual produk"
                  @input="setManualPctDraft(prod.id, $event.target.value)"
                  @keydown.enter.prevent="saveProductManualPercent(prod)"
                />
                <span class="input-prefix-label">%</span>
              </div>
              <button
                type="button"
                class="btn btn-primary btn-sm harga-shopee-manual-pct-btn"
                @click="saveProductManualPercent(prod)"
              >
                Simpan
              </button>
              <button
                v-if="getProductFeeConfig(prod)._hasCustomManualPercent"
                type="button"
                class="btn btn-ghost btn-icon"
                style="min-height: 28px; width: 28px;"
                title="Reset ke potongan manual default dari Pengaturan Harga"
                @click="clearProductManualPercent(prod)"
              >
                <span class="material-symbols-rounded" style="font-size: 15px;">close</span>
              </button>
            </div>

            <span
              v-if="
                getProductFeeConfig(prod)._activeChoice === 'fallback' &&
                !getProductFeeConfig(prod)._isOverride &&
                getProductFeeConfig(prod)._sampleCount > 0 &&
                getProductFeeConfig(prod)._sampleCount < getProductFeeConfig(prod)._minSampleCount
              "
              class="harga-shopee-fee-tab-note"
            >
              default fallback (&lt;{{ getProductFeeConfig(prod)._minSampleCount }} psn)
            </span>
            <span
              v-else-if="getProductFeeConfig(prod)._isOverride"
              class="form-hint"
              style="margin: 0; font-size: 11px;"
            >
              pilihan manual produk
            </span>
          </div>
        </div>

        <!-- Bar Ubah Varian Sekaligus (dipindahkan ke dalam kartu produk) -->
        <div class="harga-shopee-quickbar">
          <div class="harga-shopee-quickbar-label">
            <span class="material-symbols-rounded" style="font-size: 16px; color: var(--accent-info);">bolt</span>
            <span>Ubah Varian:</span>
          </div>

          <select
            v-if="getMatrix(prod).allRows.length > 1"
            :value="getQuickTarget(prod.id)"
            class="form-select harga-shopee-quick-select"
            aria-label="Pilih target varian"
            @change="setQuickTarget(prod.id, $event.target.value)"
          >
            <option value="__all__">Semua Varian ({{ getMatrix(prod).allRows.length }})</option>
            <option
              v-for="opt in getQuickFilterOptions(prod)"
              :key="opt.key"
              :value="opt.key"
            >
              {{ opt.label }} ({{ opt.count }})
            </option>
          </select>

          <select
            :value="getQuickMode(prod.id)"
            class="form-select harga-shopee-quick-mode"
            aria-label="Mode ubah harga varian"
            @change="setQuickMode(prod.id, $event.target.value)"
          >
            <option value="set">Harga Tetap (Rp)</option>
            <option value="add_percent">Naikkan Persen (+%)</option>
            <option value="sub_percent">Turunkan Persen (-%)</option>
            <option value="add_amount">Naikkan Nominal (+Rp)</option>
            <option value="sub_amount">Turunkan Nominal (-Rp)</option>
            <option value="target_profit">Target Profit Bersih (%)</option>
          </select>

          <div class="input-prefix-wrap harga-shopee-quick-input-wrap">
            <span class="input-prefix-label">
              {{ isPercentMode(getQuickMode(prod.id)) ? '%' : 'Rp' }}
            </span>
            <input
              :value="getQuickValue(prod.id)"
              type="number"
              min="0"
              :step="isPercentMode(getQuickMode(prod.id)) ? '0.5' : '100'"
              class="form-control"
              :placeholder="isPercentMode(getQuickMode(prod.id)) ? 'Mis: 10' : 'Mis: 5000'"
              @input="setQuickValue(prod.id, $event.target.value)"
              @keydown.enter.prevent="applyQuickToVariants(prod)"
            />
          </div>

          <select
            :value="getQuickRounding(prod.id)"
            class="form-select harga-shopee-quick-round"
            aria-label="Pembulatan harga varian"
            @change="setQuickRounding(prod.id, Number($event.target.value))"
          >
            <option :value="0">Tanpa Bulat</option>
            <option :value="100">Bulat Rp 100</option>
            <option :value="500">Bulat Rp 500</option>
            <option :value="1000">Bulat Rp 1.000</option>
          </select>

          <button
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="!isLinkedProduct(prod) || !hasQuickValue(prod.id)"
            @click="applyQuickToVariants(prod)"
          >
            <span class="material-symbols-rounded" style="font-size: 16px;">done_all</span>
            <span>Terapkan ke Varian</span>
          </button>

          <button
            v-if="getProductDirtyStats(prod).variantCount > 0"
            type="button"
            class="btn btn-ghost btn-sm"
            style="margin-left: auto;"
            @click="resetProductDraft(prod.id)"
          >
            Reset Draft
          </button>
        </div>

        <!-- Tabel Variasi Mirip Shopee Seller Centre + Simulasi Harga & Margin -->
        <div class="shopee-matrix-wrap">
          <table class="shopee-matrix-table is-shopee-grid">
            <thead>
              <tr>
                <th style="min-width: 130px; text-align: center;">{{ getMatrix(prod).var1Name }}</th>
                <th v-if="getMatrix(prod).mode === 'two_tier'" style="min-width: 95px; text-align: center;">
                  {{ getMatrix(prod).var2Name }}
                </th>
                <th style="min-width: 105px;">HPP</th>
                <th style="min-width: 125px;">Harga Shopee</th>
                <th style="min-width: 155px;">Harga Baru (Rp)</th>
                <th style="min-width: 265px;">
                  Simulasi Harga &amp; Margin
                  <div style="font-size: 10px; font-weight: 500; opacity: 0.78;">
                    Potongan aktif: {{ getProductFeeSummary(prod).labelText }}
                    <template v-if="activeFeeConfig.feeMode === 'average'">
                      &bull; {{ getProductFeeConfig(prod)._isFallback ? 'Fallback 0 psn' : getProductFeeConfig(prod)._sampleCount + ' psn' }}
                    </template>
                    ({{ feeSummary.profitBasis === 'markup' ? 'Basis HPP' : 'Margin Jual' }})
                  </div>
                </th>
                <th style="min-width: 135px;">Status</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="grp in getMatrix(prod).groups" :key="grp.key">
                <tr
                  v-for="(row, rIdx) in grp.rows"
                  :key="row.rowKey"
                  :class="getRowClasses(prod.id, row)"
                >
                  <!-- Variasi 1 (Rowspan Vertikal ala Shopee) -->
                  <td
                    v-if="rIdx === 0"
                    :rowspan="grp.rows.length"
                    class="shopee-matrix-var1-span"
                  >
                    <div class="shopee-matrix-var1-stack">
                      <div class="shopee-matrix-var-name">{{ grp.var1Label }}</div>
                      <img
                        v-if="grp.var1ImageUrl"
                        :src="grp.var1ImageUrl"
                        :alt="grp.var1Label"
                        class="shopee-matrix-var1-thumb"
                        referrerpolicy="no-referrer"
                      />
                      <span v-else class="shopee-matrix-var1-thumb-placeholder">
                        <span class="material-symbols-rounded" style="font-size: 20px;">image</span>
                      </span>
                    </div>
                  </td>

                  <!-- Variasi 2 -->
                  <td v-if="getMatrix(prod).mode === 'two_tier'" class="shopee-matrix-var2-cell">
                    <span>{{ row.var2Label }}</span>
                  </td>

                  <!-- HPP -->
                  <td style="white-space: nowrap;">
                    <span v-if="row.effectiveHpp > 0" style="font-weight: 600;">
                      {{ formatRupiah(row.effectiveHpp) }}
                    </span>
                    <span v-else class="form-hint" style="margin: 0;">Belum diisi</span>
                  </td>

                  <!-- Harga Saat Ini -->
                  <td style="white-space: nowrap;">
                    <div style="font-weight: 600;">
                      {{ row.currentPrice > 0 ? formatRupiah(row.currentPrice) : 'Belum ada' }}
                    </div>
                    <div
                      v-if="row.promoPrice > 0 && row.currentPrice > 0 && row.promoPrice < row.currentPrice"
                      class="shopee-promo-chip"
                    >
                      Promo: {{ formatRupiah(row.promoPrice) }}
                    </div>
                  </td>

                  <!-- Input Harga Baru + Selisih -->
                  <td>
                    <div class="input-prefix-wrap shopee-matrix-price-wrap">
                      <span class="input-prefix-label">Rp</span>
                      <input
                        type="number"
                        min="100"
                        step="100"
                        class="form-control shopee-matrix-input"
                        :value="getDraftDisplayValue(prod.id, row)"
                        :placeholder="row.currentPrice > 0 ? String(row.currentPrice) : 'Harga baru'"
                        :disabled="!isLinkedProduct(prod) || (!row.isSingleProduct && !row.modelId)"
                        @input="onDraftInput(prod.id, row, $event.target.value)"
                      />
                    </div>
                    <div v-if="isRowDirty(prod.id, row)" style="margin-top: 5px;">
                      <span
                        class="harga-shopee-diff-badge"
                        :class="getRowDiff(prod.id, row) >= 0 ? 'is-up' : 'is-down'"
                      >
                        {{ getRowDiff(prod.id, row) >= 0 ? '+' : '' }}{{ formatRupiah(getRowDiff(prod.id, row)) }}
                      </span>
                    </div>
                  </td>

                  <!-- Kolom Simulasi Harga & Margin (5% - 20% klik untuk isi) -->
                  <td class="harga-shopee-sim-cell">
                    <!-- Estimasi profit bersih dari harga aktif (draft bila diubah, else harga Shopee) -->
                    <div v-if="getRowActivePrice(prod.id, row) > 0" class="harga-shopee-net-line">
                      <span
                        class="harga-shopee-net-badge"
                        :class="getNetClass(getRowProfitInfo(prod, row))"
                      >
                        <template v-if="row.effectiveHpp > 0">
                          {{ getRowProfitInfo(prod, row).netProfit >= 0 ? 'Untung' : 'Rugi' }}:
                          {{ getRowProfitInfo(prod, row).netProfit >= 0 ? '+' : '' }}{{ formatRupiah(getRowProfitInfo(prod, row).netProfit) }}
                          ({{ feeSummary.profitBasis === 'markup' ? getRowProfitInfo(prod, row).roiPercent : getRowProfitInfo(prod, row).marginPercent }}%)
                        </template>
                        <template v-else>
                          Cair: {{ formatRupiah(getRowProfitInfo(prod, row).netPayout) }}
                        </template>
                      </span>
                      <span class="harga-shopee-net-meta">
                        Potongan: -{{ formatRupiah(getRowProfitInfo(prod, row).totalFeeRp) }}
                        <template v-if="row.effectiveHpp > 0">
                          &bull; Cair: {{ formatRupiah(getRowProfitInfo(prod, row).netPayout) }}
                        </template>
                      </span>
                    </div>

                    <!-- Chip Template Persen Fleksibel (klik lagi saat aktif untuk batalkan) + Input Custom % -->
                    <template v-if="row.effectiveHpp > 0">
                      <div v-if="activeSimTargets.length" class="harga-shopee-sim-chips">
                        <button
                          v-for="sim in getRowSimulations(prod, row)"
                          :key="sim.targetPercent"
                          type="button"
                          class="harga-shopee-sim-chip"
                          :class="{
                            'is-selected': isSimChipActive(prod.id, row, sim),
                            'is-invalid': !sim.valid
                          }"
                          :disabled="!sim.valid || !isLinkedProduct(prod) || (!row.isSingleProduct && !row.modelId)"
                          :title="isSimChipActive(prod.id, row, sim) ? 'Aktif — klik lagi untuk batalkan simulasi' : (sim.valid ? 'Klik untuk pakai harga ' + formatRupiah(sim.recommendedPrice) + ' (Potongan -' + formatRupiah(sim.totalFeeRp) + ', Cair ' + formatRupiah(sim.netPayout) + ', Untung +' + formatRupiah(sim.netProfit) + ' / ' + (feeSummary.profitBasis === 'markup' ? sim.actualRoiPercent : sim.actualMarginPercent) + '%)' : 'Total potongan + target >= 100%')"
                          @click="toggleSimulatedPreset(prod.id, row, sim)"
                        >
                          <span class="sim-pct">{{ sim.targetPercent }}%</span>
                          <span class="sim-price">{{ sim.valid ? formatRupiah(sim.recommendedPrice) : '-' }}</span>
                        </button>
                      </div>

                      <!-- Input Custom % -->
                      <div class="harga-shopee-custom-sim-row">
                        <div class="input-prefix-wrap harga-shopee-custom-sim-input">
                          <span class="input-prefix-label">%</span>
                          <input
                            type="number"
                            min="0.1"
                            max="95"
                            step="0.5"
                            class="form-control"
                            :value="getCustomSimPct(prod.id, row.rowKey)"
                            placeholder="Custom %"
                            :disabled="!isLinkedProduct(prod) || (!row.isSingleProduct && !row.modelId)"
                            @input="setCustomSimPct(prod.id, row.rowKey, $event.target.value)"
                            @keydown.enter.prevent="toggleCustomSim(prod, row)"
                          />
                        </div>
                        <button
                          type="button"
                          class="btn btn-sm harga-shopee-custom-sim-btn"
                          :class="isCustomSimActive(prod, row) ? 'btn-danger' : 'btn-secondary'"
                          :disabled="!isCustomSimActive(prod, row) && (!getCustomSimPreview(prod, row) || !getCustomSimPreview(prod, row).valid || !isLinkedProduct(prod) || (!row.isSingleProduct && !row.modelId))"
                          :title="isCustomSimActive(prod, row) ? 'Klik untuk batalkan simulasi custom' : 'Terapkan persentase custom'"
                          @click="toggleCustomSim(prod, row)"
                        >
                          {{ isCustomSimActive(prod, row) ? 'Batal' : 'Pakai' }}
                        </button>
                        <span
                          v-if="getCustomSimPreview(prod, row) && getCustomSimPreview(prod, row).valid"
                          class="harga-shopee-custom-preview"
                        >
                          {{ formatRupiah(getCustomSimPreview(prod, row).recommendedPrice) }}
                        </span>
                        <span
                          v-else-if="getCustomSimPreview(prod, row) && !getCustomSimPreview(prod, row).valid"
                          class="harga-shopee-custom-preview is-err"
                        >
                          &ge;100%
                        </span>
                      </div>
                    </template>
                    <div v-else class="form-hint" style="margin: 4px 0 0; font-size: 11px;">
                      Isi HPP di Master Produk untuk simulasi profit %.
                    </div>
                  </td>

                  <!-- Status -->
                  <td>
                    <template v-if="getRowPushStatus(prod.id, row.rowKey)">
                      <span
                        class="status-badge"
                        :class="getRowPushStatus(prod.id, row.rowKey).ok ? 'done' : 'danger'"
                      >
                        {{ getRowPushStatus(prod.id, row.rowKey).ok ? 'Terkirim' : 'Gagal' }}
                      </span>
                      <div
                        v-if="!getRowPushStatus(prod.id, row.rowKey).ok && getRowPushStatus(prod.id, row.rowKey).reason"
                        class="form-hint"
                        style="color: var(--accent-danger); font-size: 11px; margin-top: 3px;"
                      >
                        {{ getRowPushStatus(prod.id, row.rowKey).reason }}
                      </div>
                    </template>
                    <span v-else-if="!isLinkedProduct(prod)" class="status-badge neutral">
                      Item ID kosong
                    </span>
                    <span v-else-if="!row.isSingleProduct && !row.modelId" class="status-badge neutral">
                      Model ID kosong
                    </span>
                    <span
                      v-else-if="isRowDirty(prod.id, row) && row.effectiveHpp > 0 && getRowProfitInfo(prod, row).isLoss"
                      class="status-badge danger"
                    >
                      Rugi setelah potongan!
                    </span>
                    <span v-else-if="isRowDirty(prod.id, row)" class="status-badge warn">
                      Draft diubah
                    </span>
                    <span
                      v-else-if="row.effectiveHpp > 0 && row.currentPrice > 0 && getRowProfitInfo(prod, row).isLoss"
                      class="status-badge danger"
                    >
                      Harga sekarang rugi
                    </span>
                    <span v-else class="form-hint" style="font-size: 12px; margin: 0;">
                      Belum berubah
                    </span>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>

  <!-- =====================================================
       MODAL 1: PENGATURAN HARGA (MANUAL / RATA-RATA & SCHEDULE 6 JAM)
       ===================================================== -->
  <div v-if="feeModalOpen" class="modal-overlay" @click.self="closeFeeModal">
    <div class="modal-card is-fee-modal">
      <div class="modal-header">
        <div>
          <h3 class="modal-title">Pengaturan Harga</h3>
          <div class="form-hint">
            Pilih sumber potongan Shopee (Manual atau Rata-rata riil per produk), schedule 6 jam, dan template simulasi persen (%).
          </div>
        </div>
        <button type="button" class="btn btn-ghost btn-icon" aria-label="Tutup pengaturan harga" @click="closeFeeModal">
          <span class="material-symbols-rounded">close</span>
        </button>
      </div>

      <div class="modal-body" style="max-height: 70vh; overflow-y: auto;">
        <!-- Pilihan Mode Potongan -->
        <div class="fee-mode-grid">
          <label
            class="fee-mode-card"
            :class="{ 'is-active': feeDraft.feeMode === 'manual' }"
          >
            <input v-model="feeDraft.feeMode" type="radio" value="manual" />
            <div>
              <div class="fee-mode-title">Potongan Manual</div>
              <div class="form-hint" style="margin: 2px 0 0;">Atur sendiri daftar potongan (% atau Rp) untuk semua produk.</div>
            </div>
          </label>

          <label
            class="fee-mode-card"
            :class="{ 'is-active': feeDraft.feeMode === 'average' }"
          >
            <input v-model="feeDraft.feeMode" type="radio" value="average" />
            <div>
              <div class="fee-mode-title">Potongan Berdasarkan Rata-rata</div>
              <div class="form-hint" style="margin: 2px 0 0;">Tiap produk otomatis memakai rata-rata potongan riil pesanan Shopee.</div>
            </div>
          </label>
        </div>

        <!-- Mode A: Potongan Manual (disembunyikan penuh saat mode Rata-rata aktif!) -->
        <template v-if="feeDraft.feeMode === 'manual'">
          <div class="fee-modal-list">
            <div
              v-for="(item, idx) in feeDraft.items"
              :key="item.id || idx"
              class="fee-modal-row"
              :class="{ 'is-disabled': !item.active }"
            >
              <input
                v-model="item.active"
                type="checkbox"
                class="fee-modal-check"
                :title="item.active ? 'Aktif — klik untuk nonaktifkan' : 'Nonaktif — klik untuk aktifkan'"
              />

              <input
                v-model="item.name"
                type="text"
                class="form-control fee-modal-name"
                placeholder="Nama potongan (mis. Gratis Ongkir XTRA)"
              />

              <select v-model="item.type" class="form-select fee-modal-type" aria-label="Tipe potongan">
                <option value="percent">Persen (%)</option>
                <option value="fixed">Nominal (Rp)</option>
              </select>

              <div class="input-prefix-wrap fee-modal-value">
                <span class="input-prefix-label">{{ item.type === 'fixed' ? 'Rp' : '%' }}</span>
                <input
                  v-model.number="item.value"
                  type="number"
                  min="0"
                  :max="item.type === 'fixed' ? undefined : 99"
                  :step="item.type === 'fixed' ? '50' : '0.1'"
                  class="form-control"
                  placeholder="0"
                />
              </div>

              <button
                type="button"
                class="btn btn-ghost btn-icon"
                style="color: var(--accent-danger);"
                title="Hapus potongan ini"
                @click="removeFeeItem(idx)"
              >
                <span class="material-symbols-rounded" style="font-size: 18px;">delete</span>
              </button>
            </div>

            <div v-if="!feeDraft.items.length" class="form-hint" style="text-align: center; padding: 14px;">
              Belum ada potongan. Klik <strong>Tambah Potongan</strong> di bawah bila diperlukan.
            </div>
          </div>

          <button
            type="button"
            class="btn btn-secondary btn-sm"
            style="margin-top: 10px;"
            @click="addFeeItem"
          >
            <span class="material-symbols-rounded" style="font-size: 17px;">add</span>
            <span>Tambah Potongan</span>
          </button>
        </template>

        <!-- Mode B: Potongan Berdasarkan Rata-rata Pesanan + Schedule 6 Jam -->
        <div v-else class="fee-avg-panel">
          <div class="fee-modal-options" style="margin-top: 0; padding-top: 0; border-top: none;">
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label" for="fee-history-limit">Filter Ambil Data Pesanan (Sampel)</label>
              <select
                id="fee-history-limit"
                v-model.number="feeDraft.historySampleLimit"
                class="form-select"
              >
                <option :value="10">10 pesanan terakhir per produk</option>
                <option :value="30">30 pesanan terakhir per produk</option>
                <option :value="50">50 pesanan terakhir per produk</option>
                <option :value="70">70 pesanan terakhir per produk</option>
                <option :value="100">100 pesanan terakhir per produk</option>
              </select>
              <div class="form-hint">Dipakai untuk perhitungan rata-rata schedule 6 jam &amp; default Riwayat Pesanan.</div>
            </div>

            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label" for="fee-fallback-pct">Potongan Cadangan / Fallback (%)</label>
              <div class="input-prefix-wrap">
                <span class="input-prefix-label">%</span>
                <input
                  id="fee-fallback-pct"
                  v-model.number="feeDraft.fallbackAvgFeePercent"
                  type="number"
                  min="0"
                  max="95"
                  step="0.5"
                  class="form-control"
                  placeholder="12"
                />
              </div>
              <div class="form-hint">
                Dipakai untuk produk yang belum cukup pesanan Shopee.
                <button
                  v-if="effectiveProductAvgFees.globalAvgFeePercent > 0"
                  type="button"
                  class="harga-shopee-link-btn"
                  @click="feeDraft.fallbackAvgFeePercent = effectiveProductAvgFees.globalAvgFeePercent"
                >
                  Pakai rata-rata global toko ({{ effectiveProductAvgFees.globalAvgFeePercent }}%)
                </button>
              </div>
            </div>

            <div class="form-group" style="margin-bottom: 0; grid-column: 1 / -1;">
              <label class="form-label" for="fee-min-sample">Minimal Pesanan untuk Rata-rata</label>
              <div class="input-prefix-wrap" style="max-width: 220px;">
                <span class="input-prefix-label">Min</span>
                <input
                  id="fee-min-sample"
                  v-model.number="feeDraft.minAvgSampleCount"
                  type="number"
                  min="1"
                  max="50"
                  step="1"
                  class="form-control"
                  placeholder="5"
                />
              </div>
              <div class="form-hint">Produk dengan pesanan di bawah angka ini otomatis memakai Potongan Fallback (bisa diubah manual per produk lewat tab Fallback / Rata-rata).</div>
            </div>
          </div>

          <div class="form-hint" style="margin-top: 10px;">
            Schedule pengecekan otomatis tiap 6 jam &amp; tombol <strong>Hitung Rata-rata Sekarang</strong> tersedia di <strong>Pengaturan &rarr; Shopee API &amp; Sync</strong>.
          </div>
        </div>

        <div class="fee-modal-options">
          <div class="form-group" style="margin-bottom: 0; grid-column: 1 / -1;">
            <label class="form-label" for="fee-lookback-months">Batas Waktu Pengambilan Pesanan (Bulan)</label>
            <div class="input-prefix-wrap" style="max-width: 240px;">
              <input
                id="fee-lookback-months"
                v-model.number="feeDraft.historyLookbackMonths"
                type="number"
                min="1"
                max="24"
                step="1"
                class="form-control"
                placeholder="6"
              />
              <span class="input-prefix-label">Bulan</span>
            </div>
            <div class="form-hint">Contoh: isi <strong>2</strong> untuk hanya mengambil pesanan <strong>2 bulan terakhir</strong> saat Hitung Average Potongan, schedule 6 jam, dan Riwayat Pesanan (maks. 24 bulan).</div>
          </div>

          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label" for="fee-profit-basis">Basis Perhitungan Target Profit</label>
            <select id="fee-profit-basis" v-model="feeDraft.profitBasis" class="form-select">
              <option value="margin">Margin Bersih dari Harga Jual (Rekomendasi)</option>
              <option value="markup">Profit dari Modal / HPP (Markup)</option>
            </select>
          </div>

          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label" for="fee-sim-rounding">Pembulatan Harga Simulasi (Ke Atas)</label>
            <select id="fee-sim-rounding" v-model.number="feeDraft.simRounding" class="form-select">
              <option :value="0">Tanpa Pembulatan</option>
              <option :value="100">Kelipatan Rp 100</option>
              <option :value="500">Kelipatan Rp 500</option>
              <option :value="1000">Kelipatan Rp 1.000</option>
            </select>
          </div>
        </div>

        <!-- Template Default Persen Simulasi (Fleksibel) -->
        <div class="fee-sim-presets-box">
          <div class="fee-sim-presets-head">
            <div>
              <label class="form-label" style="margin: 0;">Template Persen Simulasi Default ({{ feeDraft.simTargets.length }}/12)</label>
              <div class="form-hint" style="margin: 2px 0 0;">
                Atur tombol persen (%) yang otomatis muncul pada setiap varian di tabel (bisa tambah/hapus bebas).
              </div>
            </div>
            <div class="fee-sim-preset-add">
              <div class="input-prefix-wrap" style="width: 118px; height: 34px;">
                <span class="input-prefix-label" style="padding: 0 8px; font-size: 12px;">%</span>
                <input
                  v-model="newSimPresetInput"
                  type="number"
                  min="0.1"
                  max="95"
                  step="0.5"
                  class="form-control"
                  style="min-height: 34px; height: 34px; padding: 4px 8px; font-size: 12.5px;"
                  placeholder="Mis: 25"
                  @keydown.enter.prevent="addSimPresetToDraft"
                />
              </div>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                :disabled="!canAddSimPreset"
                @click="addSimPresetToDraft"
              >
                <span class="material-symbols-rounded" style="font-size: 16px;">add</span>
                <span>Tambah %</span>
              </button>
            </div>
          </div>

          <div class="fee-sim-presets-list">
            <span
              v-for="(pct, pIdx) in feeDraft.simTargets"
              :key="pct + '_' + pIdx"
              class="fee-sim-preset-chip"
            >
              <span>{{ pct }}%</span>
              <button
                type="button"
                class="fee-sim-preset-del"
                :title="'Hapus template ' + pct + '%'"
                @click="removeSimPresetFromDraft(pIdx)"
              >
                &times;
              </button>
            </span>
            <span v-if="!feeDraft.simTargets.length" class="form-hint" style="margin: 0; font-size: 12px;">
              Belum ada template default aktif — hanya input Custom % yang akan tampil di tabel.
            </span>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" style="margin-right: auto;" :disabled="savingFeeConfig" @click="resetFeeDraftToDefault">
          Reset Default
        </button>
        <button type="button" class="btn btn-secondary" :disabled="savingFeeConfig" @click="closeFeeModal">
          Batal
        </button>
        <button type="button" class="btn btn-primary" :disabled="savingFeeConfig" @click="saveFeeConfig">
          <span v-if="savingFeeConfig" class="spinner spinner-sm"></span>
          <span v-else class="material-symbols-rounded" style="font-size: 17px;">save</span>
          <span>{{ savingFeeConfig ? 'Menyimpan...' : 'Simpan Pengaturan' }}</span>
        </button>
      </div>
    </div>
  </div>

  <!-- =====================================================
       MODAL 2: RIWAYAT PESANAN PRODUK (UNTUNG FLAT & %)
       ===================================================== -->
  <div v-if="recentModalOpen" class="modal-overlay" @click.self="closeRecentOrdersModal">
    <div class="modal-card is-recent-orders-modal">
      <div class="modal-header">
        <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
          <img
            v-if="recentModalProduk && recentModalProduk.imageUrl"
            :src="recentModalProduk.imageUrl"
            :alt="recentModalProduk.namaProduk"
            class="produk-thumb-sm"
            referrerpolicy="no-referrer"
          />
          <div style="min-width: 0;">
            <h3 class="modal-title" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              Riwayat Pesanan &mdash; {{ recentModalProduk ? recentModalProduk.namaProduk : '' }}
            </h3>
            <div class="form-hint">
              Rentang aktif: <strong>{{ activeFeeConfig.historyLookbackMonths || 6 }} bulan terakhir</strong> &bull; Disimpan di cache Firestore per produk agar langsung tampil instan. Klik <strong>Muat Ulang</strong> untuk tarik ulang dari API Shopee.
              <template v-if="recentHistorySourceLabel">
                &bull; <strong>{{ recentHistorySourceLabel }}</strong>
              </template>
            </div>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <label class="form-hint" style="margin: 0; white-space: nowrap;">Ambil Data:</label>
          <select
            v-model.number="recentHistoryLimit"
            class="form-select recent-limit-select"
            :disabled="isLoadingRecentOrders"
            aria-label="Jumlah riwayat pesanan"
            @change="onRecentLimitChange"
          >
            <option :value="10">10 pesanan</option>
            <option :value="30">30 pesanan</option>
            <option :value="50">50 pesanan</option>
            <option :value="70">70 pesanan</option>
            <option :value="100">100 pesanan</option>
          </select>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="isLoadingRecentOrders || !effectiveGasUrl"
            @click="loadRecentHistoryFromApi(recentModalProduk, recentHistoryLimit, true)"
          >
            <span v-if="isLoadingRecentOrders" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 16px;">refresh</span>
            <span>Muat Ulang</span>
          </button>
          <button type="button" class="btn btn-ghost btn-icon" aria-label="Tutup modal pesanan" @click="closeRecentOrdersModal">
            <span class="material-symbols-rounded">close</span>
          </button>
        </div>
      </div>

      <div class="modal-body" style="max-height: 70vh; overflow-y: auto;">
        <div v-if="recentHistoryError" class="alert alert-danger" style="margin-bottom: 12px;">
          <span class="material-symbols-rounded">error</span>
          <div>{{ recentHistoryError }}</div>
        </div>

        <div
          v-if="!isLoadingRecentOrders && currentRecentHistoryMeta && currentRecentHistoryMeta.truncatedByBudget"
          class="alert alert-warning"
          style="margin-bottom: 12px;"
        >
          <span class="material-symbols-rounded">warning</span>
          <div>
            Pemindaian mencapai batas waktu Shopee API ({{ currentRecentHistoryMeta.windowsScanned || '?' }} blok dipindai) sehingga sebagian pesanan yang lebih lama mungkin belum ikut tampil.
          </div>
        </div>

        <div v-if="isLoadingRecentOrders" class="empty-state" style="padding: 36px 16px;">
          <div class="spinner spinner-lg" style="margin-bottom: 10px;"></div>
          <p v-if="loadingHistoryStage === 'firebase'">
            Memuat cache riwayat pesanan dari Firebase...
          </p>
          <p v-else>
            Mengambil hingga {{ recentHistoryLimit }} pesanan ({{ activeFeeConfig.historyLookbackMonths || 6 }} bulan terakhir) langsung dari API Shopee...
          </p>
        </div>

        <template v-else-if="recentOrdersReport && recentOrdersReport.summary.orderCount > 0">
          <!-- 4 Kartu Ringkasan -->
          <div class="recent-orders-kpi-grid">
            <div class="recent-orders-kpi-card">
              <div class="kpi-label">Pesanan Dianalisis</div>
              <div class="recent-orders-kpi-val">{{ recentOrdersReport.summary.orderCount }}</div>
              <div class="form-hint" style="margin: 2px 0 0;">
                {{ recentOrdersReport.summary.totalPcs }} pcs terjual
                <template v-if="recentOrdersReport.summary.totalMatchedAvailable > 30">
                  (dari {{ recentOrdersReport.summary.totalMatchedAvailable }})
                </template>
              </div>
            </div>

            <div class="recent-orders-kpi-card">
              <div class="kpi-label">Total Untung Flat</div>
              <div
                class="recent-orders-kpi-val"
                :style="recentOrdersReport.summary.totalFlatProfit >= 0 ? 'color: var(--accent-success);' : 'color: var(--accent-danger);'"
              >
                {{ recentOrdersReport.summary.totalFlatProfit >= 0 ? '+' : '' }}{{ formatRupiah(recentOrdersReport.summary.totalFlatProfit) }}
              </div>
              <div class="form-hint" style="margin: 2px 0 0;">
                Rata-rata {{ formatRupiah(recentOrdersReport.summary.avgFlatProfitPerOrder) }}/pesanan
              </div>
            </div>

            <div class="recent-orders-kpi-card">
              <div class="kpi-label">Rata-rata Untung (%)</div>
              <div
                class="recent-orders-kpi-val"
                :style="recentOrdersReport.summary.weightedAvgProfitPercent >= 0 ? 'color: var(--accent-success);' : 'color: var(--accent-danger);'"
              >
                {{ recentOrdersReport.summary.weightedAvgProfitPercent }}%
              </div>
              <div class="form-hint" style="margin: 2px 0 0;">
                Rata-rata per pesanan: {{ recentOrdersReport.summary.simpleAvgProfitPercent }}%
              </div>
            </div>

            <div class="recent-orders-kpi-card">
              <div class="kpi-label">Rata-rata Potongan Shopee</div>
              <div class="recent-orders-kpi-val" style="color: var(--accent-danger);">
                {{ recentOrdersReport.summary.avgFeePercent }}%
              </div>
              <div class="form-hint" style="margin: 2px 0 0;">
                Total potongan {{ formatRupiah(recentOrdersReport.summary.totalDeductions) }}
              </div>
            </div>
          </div>

          <div v-if="recentOrdersReport.summary.missingHppCount > 0" class="alert alert-warning" style="margin-bottom: 12px;">
            <span class="material-symbols-rounded">info</span>
            <div>
              <strong>{{ recentOrdersReport.summary.missingHppCount }} pesanan</strong> belum memiliki data HPP (untung dihitung sementara dengan HPP Rp 0). Lengkapi HPP di Master Produk agar perhitungan akurat.
            </div>
          </div>

          <!-- Tabel Riwayat Pesanan -->
          <div class="table-container recent-orders-table-wrap">
            <table class="data-table recent-orders-table">
              <thead>
                <tr>
                  <th class="col-no">No</th>
                  <th>Tanggal &amp; No. Pesanan</th>
                  <th>Pembeli &amp; Varian</th>
                  <th style="text-align: right;">Omzet</th>
                  <th style="text-align: right;">Potongan</th>
                  <th style="text-align: right;">HPP</th>
                  <th style="text-align: right;">Untung Flat &amp; %</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(ord, idx) in recentOrdersReport.orders" :key="ord.id">
                  <td class="col-no">{{ idx + 1 }}</td>
                  <td>
                    <div style="font-weight: 600; font-size: 12.5px;">{{ ord.orderSn }}</div>
                    <div class="form-hint" style="margin: 1px 0 0; font-size: 11px;">
                      {{ formatOrderDate(ord.timeMs) }} &bull; {{ ord.statusLabel }}
                    </div>
                  </td>
                  <td>
                    <div style="font-weight: 600; font-size: 12.5px;">{{ ord.buyerName }}</div>
                    <div class="form-hint" style="margin: 1px 0 0; font-size: 11px;">
                      {{ ord.variantSummary }}
                      <span v-if="ord.isMultiProductOrder" class="shopee-meta-chip" style="margin-left: 4px; font-size: 10px;">
                        Pesanan gabungan
                      </span>
                    </div>
                  </td>
                  <td style="text-align: right; white-space: nowrap;">
                    {{ formatRupiah(ord.grossSales) }}
                  </td>
                  <td style="text-align: right; white-space: nowrap; color: var(--accent-danger);">
                    -{{ formatRupiah(ord.totalShopeeDeductions) }}
                    <div class="form-hint" style="margin: 0; font-size: 10.5px;">{{ ord.feePercent }}%</div>
                  </td>
                  <td style="text-align: right; white-space: nowrap;">
                    <span v-if="ord.hppOrder > 0">
                      {{ formatRupiah(ord.hppOrder) }}
                      <span v-if="ord.usedMasterHppFallback" title="Menggunakan HPP Master Produk saat ini">*</span>
                    </span>
                    <span v-else style="color: var(--accent-warning); font-size: 11.5px;">Rp 0</span>
                  </td>
                  <td style="text-align: right; white-space: nowrap;">
                    <div
                      style="font-weight: 700;"
                      :style="ord.flatProfit >= 0 ? 'color: var(--accent-success);' : 'color: var(--accent-danger);'"
                    >
                      {{ ord.flatProfit >= 0 ? '+' : '' }}{{ formatRupiah(ord.flatProfit) }}
                    </div>
                    <div style="margin-top: 2px;">
                      <span
                        class="status-badge"
                        style="font-size: 10.5px; padding: 1px 7px;"
                        :class="ord.profitPercent >= 10 ? 'done' : ord.profitPercent >= 0 ? 'warn' : 'danger'"
                      >
                        {{ ord.profitPercent }}%
                      </span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <div v-else class="empty-state" style="padding: 36px 16px;">
          <div class="empty-state-icon">
            <span class="material-symbols-rounded">receipt_long</span>
          </div>
          <h3>Tidak ada pesanan dalam {{ activeFeeConfig.historyLookbackMonths || 6 }} bulan terakhir</h3>
          <p>
            Produk ini tidak memiliki pesanan non-batal pada rentang {{ activeFeeConfig.historyLookbackMonths || 6 }} bulan terakhir
            <template v-if="recentHistorySourceLabel"> ({{ recentHistorySourceLabel }})</template>.
            Naikkan batas bulan di <strong>Pengaturan Harga</strong> atau klik <strong>Muat Ulang</strong> bila ingin mengecek ulang ke Shopee.
          </p>
        </div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-primary" @click="closeRecentOrdersModal">
          Tutup
        </button>
      </div>
    </div>
  </div>

  <!-- =====================================================
       MODAL 3: KONFIRMASI & PROGRES KIRIM HARGA KE SHOPEE
       ===================================================== -->
  <div v-if="confirmModalOpen" class="modal-overlay" @click.self="closeConfirmModal">
    <div class="modal-card is-confirm-price-modal">
      <div class="modal-header">
        <div>
          <h3 class="modal-title">
            {{
              pushState === 'executing'
                ? 'Mengirim Perubahan Harga ke Shopee...'
                : pushState === 'done'
                  ? 'Hasil Pengiriman Harga ke Shopee'
                  : 'Konfirmasi Perubahan Harga Shopee'
            }}
          </h3>
          <div class="form-hint">
            {{ confirmTargets.length }} produk &bull; {{ confirmTotalSendable }} varian akan diperbarui di Shopee (<code>original_price</code>).
          </div>
        </div>
        <button
          v-if="pushState !== 'executing'"
          type="button"
          class="btn btn-ghost btn-icon"
          aria-label="Tutup modal konfirmasi"
          @click="closeConfirmModal"
        >
          <span class="material-symbols-rounded">close</span>
        </button>
      </div>

      <div class="modal-body" style="max-height: 62vh; overflow-y: auto;">
        <!-- Step A: Preview Konfirmasi -->
        <template v-if="pushState === 'confirm'">
            <div v-if="confirmLossCount > 0" class="alert alert-danger" style="margin-bottom: 12px;">
            <span class="material-symbols-rounded">warning</span>
            <div>
              <strong>Perhatian: {{ confirmLossCount }} varian diperkirakan rugi setelah potongan Shopee!</strong>
              <div class="form-hint" style="margin-top: 2px;">Pastikan harga tersebut memang disengaja sebelum menekan tombol kirim.</div>
            </div>
          </div>

          <div
            v-for="target in confirmTargets"
            :key="target.produkId"
            class="harga-shopee-confirm-group"
          >
            <div class="harga-shopee-confirm-head">
              <strong>{{ target.namaProduk }}</strong>
              <span class="shopee-meta-chip is-model">Item ID: {{ target.itemId }}</span>
            </div>
            <div class="harga-shopee-confirm-list">
              <div
                v-for="ch in target.changes"
                :key="ch.rowKey"
                class="harga-shopee-confirm-item"
                :class="{ 'is-below-hpp': isChangeLossAfterFees(ch) }"
              >
                <span>{{ ch.label }}</span>
                <span style="display: inline-flex; align-items: center; gap: 6px; font-weight: 600;">
                  <span style="color: var(--text-muted); text-decoration: line-through;">
                    {{ formatRupiah(ch.oldPrice) }}
                  </span>
                  <span>&rarr;</span>
                  <span :style="isChangeLossAfterFees(ch) ? 'color: var(--accent-danger);' : 'color: var(--accent-success);'">
                    {{ formatRupiah(ch.newPrice) }}
                  </span>
                  <span v-if="isChangeLossAfterFees(ch)" class="status-badge danger" style="font-size: 10px; padding: 1px 6px;">
                    Rugi
                  </span>
                </span>
              </div>
            </div>
          </div>
        </template>

        <!-- Step B & C: Progress & Hasil -->
        <template v-else>
          <div class="harga-shopee-progress-box">
            <div style="display: flex; justify-content: space-between; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              <span>{{ pushProgressLabel }}</span>
              <span>{{ pushProgressDone }} / {{ confirmTargets.length }} produk</span>
            </div>
            <div class="harga-shopee-progress-track">
              <div
                class="harga-shopee-progress-fill"
                :style="{ width: (confirmTargets.length ? Math.round((pushProgressDone / confirmTargets.length) * 100) : 0) + '%' }"
              ></div>
            </div>
          </div>

          <div
            v-for="res in pushResults"
            :key="res.produkId"
            class="harga-shopee-confirm-group"
          >
            <div class="harga-shopee-confirm-head">
              <strong>{{ res.namaProduk }}</strong>
              <div style="display: flex; gap: 6px; align-items: center;">
                <span v-if="res.successCount > 0" class="status-badge done">
                  {{ res.successCount }} sukses
                </span>
                <span v-if="res.failCount > 0" class="status-badge danger">
                  {{ res.failCount }} gagal
                </span>
              </div>
            </div>
            <div v-if="res.errors && res.errors.length" class="harga-shopee-confirm-list">
              <div
                v-for="(er, ei) in res.errors"
                :key="ei"
                class="harga-shopee-confirm-item is-below-hpp"
              >
                <span>{{ er.label }}</span>
                <span style="color: var(--accent-danger); font-size: 12px;">{{ er.reason }}</span>
              </div>
            </div>
            <div v-if="res.warning" class="form-hint" style="margin-top: 4px; color: var(--accent-warning);">
              Catatan Shopee: {{ res.warning }}
            </div>
          </div>
        </template>
      </div>

      <div class="modal-footer">
        <template v-if="pushState === 'confirm'">
          <button type="button" class="btn btn-secondary" @click="closeConfirmModal">
            Batal
          </button>
          <button type="button" class="btn btn-primary" @click="executePricePush">
            <span class="material-symbols-rounded" style="font-size: 18px;">cloud_upload</span>
            <span>Ya, Kirim ke Shopee Sekarang</span>
          </button>
        </template>
        <template v-else-if="pushState === 'executing'">
          <button type="button" class="btn btn-secondary" disabled>
            <span class="spinner spinner-sm"></span>
            <span>Memproses... Jangan tutup halaman ini</span>
          </button>
        </template>
        <template v-else>
          <button type="button" class="btn btn-primary" @click="closeConfirmModal">
            Selesai &amp; Tutup
          </button>
        </template>
      </div>
    </div>
  </div>
</div>
</template>

<script>
import { ZcpShopeeGatewayService } from '../services/shopeeGatewayService.js';
import { ZcpMasterService } from '../services/masterService.js';
import { ZcpSettingsService } from '../services/settingsService.js';
import {
  buildShopeeMatrixGroups,
  getProductPriceSummary,
  computeBulkPrice,
  buildShopeeUpdatePayload,
  mergeShopeePriceUpdateResult,
  summarizeFeeConfig,
  calculateNetProfitAfterFees,
  calculatePriceForTargetProfit,
  buildProfitSimulations,
  applyLiveModelsToTemplates,
  resolveEffectiveFeeConfigForProduct,
  buildLiveApiOrdersReport,
  hasProductHpp,
  isProductPricePushed
} from '../services/hargaShopeeService.js';

export default {
  name: 'HargaShopeeView',
  props: {
    produkList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    kategoriProdukList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    gasUrl: {
      type: String,
      default: ''
    },
    shopeeConfig: {
      type: Object,
      default: function () {
        return {};
      }
    },
    priceFeesConfig: {
      type: Object,
      default: null
    },
    productAvgFees: {
      type: Object,
      default: function () {
        return null;
      }
    },
    preloadedProductHistory: {
      type: Object,
      default: function () {
        return {};
      }
    },
    ordersList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    loadingOrders: {
      type: Boolean,
      default: false
    },
    avgFeeSyncRunning: {
      type: Boolean,
      default: false
    },
    avgFeesSyncVersion: {
      type: Number,
      default: 0
    },
    loading: {
      type: Boolean,
      default: false
    }
  },
  emits: [
    'notify',
    'prices-updated',
    'produk-synced',
    'go-settings',
    'edit-produk',
    'save-price-fees',
    'avg-fees-updated',
    'run-avg-fee-sync',
    'request-orders'
  ],
  watch: {
    preloadedProductHistory: {
      immediate: true,
      handler: function (nextMap) {
        if (!nextMap || typeof nextMap !== 'object' || !Object.keys(nextMap).length) return;
        this.firestoreHistoryCache = Object.assign({}, this.firestoreHistoryCache, nextMap);
        this.apiHistoryCache = {};
        this.recentHistoryMetaMap = {};
      }
    },
    avgFeesSyncVersion: function () {
      this.apiHistoryCache = {};
      this.recentHistoryMetaMap = {};
      this.localProductAvgFees = null;
      if (this.preloadedProductHistory && Object.keys(this.preloadedProductHistory).length) {
        this.firestoreHistoryCache = Object.assign(
          {},
          this.firestoreHistoryCache,
          this.preloadedProductHistory
        );
      } else {
        this.firestoreHistoryCache = {};
      }
    }
  },
  data: function () {
    return {
      searchQuery: '',
      kategoriFilter: '',
      statusFilter: 'linked',
      hppFilter: '',
      pushedFilter: '',
      sessionPushedMap: {},
      localProductFeeOverrides: {},
      localProductManualPercents: {},
      manualPctDraftMap: {},
      expandedIds: {},
      selectedItemIdMap: {},
      draftPrices: {},
      quickTargetMap: {},
      quickModeMap: {},
      quickValueMap: {},
      quickRoundingMap: {},
      pushStatusMap: {},
      liveFetchingMap: {},
      liveIssueMap: {},
      syncingPrices: false,
      syncStatusText: '',
      syncIssueList: [],
      feeModalOpen: false,
      savingFeeConfig: false,
      feeDraft: ZcpSettingsService.normalizeShopeePriceFees(this.priceFeesConfig),
      newSimPresetInput: '',
      customSimPctMap: {},
      localProductAvgFees: null,
      recentModalOpen: false,
      recentModalProduk: null,
      recentHistoryLimit: 30,
      recentHistoryError: '',
      recentHistorySourceLabel: '',
      apiHistoryCache: {},
      recentHistoryMetaMap: {},
      firestoreHistoryCache: {},
      fetchingLocalOrders: false,
      loadingHistoryStage: '',
      confirmModalOpen: false,
      confirmTargets: [],
      pushState: 'confirm',
      pushProgressDone: 0,
      pushProgressLabel: '',
      pushResults: []
    };
  },
  computed: {
    effectiveGasUrl: function () {
      return String(this.gasUrl || (this.shopeeConfig && this.shopeeConfig.gasUrl) || '').trim();
    },
    activeFeeConfig: function () {
      return ZcpSettingsService.normalizeShopeePriceFees(this.priceFeesConfig);
    },
    effectiveProductAvgFees: function () {
      return this.localProductAvgFees || this.productAvgFees || {
        byProdukId: {},
        globalAvgFeePercent: 0,
        sampleLimit: 30,
        totalProductsAnalyzed: 0,
        totalLinkedProducts: 0,
        lastRunAt: '',
        lastRunSummary: ''
      };
    },
    activeSimTargets: function () {
      return Array.isArray(this.activeFeeConfig.simTargets)
        ? this.activeFeeConfig.simTargets
        : [5, 10, 15, 20];
    },
    canAddSimPreset: function () {
      if (!this.feeDraft || !Array.isArray(this.feeDraft.simTargets)) return false;
      if (this.feeDraft.simTargets.length >= 12) return false;
      var n = Number(this.newSimPresetInput);
      return this.newSimPresetInput !== '' && isFinite(n) && n > 0 && n <= 95;
    },
    feeSummary: function () {
      return summarizeFeeConfig(this.activeFeeConfig);
    },
    kategoriOptions: function () {
      var seen = {};
      var out = [];
      (this.produkList || []).forEach(function (p) {
        var name = String((p && p.namaKategori) || '').trim();
        if (name && !seen[name]) {
          seen[name] = true;
          out.push(name);
        }
      });
      return out.sort();
    },
    linkedProductsCount: function () {
      var self = this;
      return (this.produkList || []).filter(function (p) {
        return self.isLinkedProduct(p);
      }).length;
    },
    filteredProducts: function () {
      var q = String(this.searchQuery || '').trim().toLowerCase();
      var kat = String(this.kategoriFilter || '').trim();
      var st = this.statusFilter;
      var hppF = this.hppFilter;
      var pushF = this.pushedFilter;
      var self = this;

      return (this.produkList || []).filter(function (p) {
        if (!p) return false;
        if (kat && String(p.namaKategori || '').trim() !== kat) return false;

        var linked = self.isLinkedProduct(p);
        var stats = self.getProductDirtyStats(p);
        if (st === 'linked' && !linked) return false;
        if (st === 'unlinked' && linked) return false;
        if (st === 'dirty' && stats.variantCount === 0) return false;
        if (st === 'loss' && stats.totalLossCount === 0) return false;

        if (hppF === 'filled' && !hasProductHpp(p)) return false;
        if (hppF === 'empty' && hasProductHpp(p)) return false;

        var pushed = self.isPricePushed(p);
        if (pushF === 'pushed' && !pushed) return false;
        if (pushF === 'not_pushed' && pushed) return false;

        if (!q) return true;
        var hay = [
          p.namaProduk,
          p.namaKategori,
          (p.shopeeItemIds || []).join(' ')
        ];
        (p.templateSisi || []).forEach(function (t) {
          if (!t) return;
          hay.push(t.namaTemplate);
          hay.push(t.modelSku);
        });
        return hay.filter(Boolean).join(' ').toLowerCase().indexOf(q) !== -1;
      });
    },
    dirtySummary: function () {
      var productCount = 0;
      var variantCount = 0;
      var sendableCount = 0;
      var skippedCount = 0;
      var lossCount = 0;
      var self = this;

      (this.produkList || []).forEach(function (p) {
        var st = self.getProductDirtyStats(p);
        if (st.variantCount > 0) {
          productCount += 1;
          variantCount += st.variantCount;
          sendableCount += st.sendableCount;
          skippedCount += st.skippedCount;
          lossCount += st.lossCount;
        }
      });

      return {
        productCount: productCount,
        variantCount: variantCount,
        sendableCount: sendableCount,
        skippedCount: skippedCount,
        lossCount: lossCount
      };
    },
    confirmTotalSendable: function () {
      return this.confirmTargets.reduce(function (sum, t) {
        return sum + (t.changes ? t.changes.length : 0);
      }, 0);
    },
    confirmLossCount: function () {
      var count = 0;
      var self = this;
      this.confirmTargets.forEach(function (t) {
        var prod = self.produkList.find(function (p) {
          return p.id === t.produkId;
        });
        (t.changes || []).forEach(function (ch) {
          if (self.isChangeLossAfterFees(prod, ch)) count += 1;
        });
      });
      return count;
    },
    isLoadingRecentOrders: function () {
      return this.fetchingLocalOrders;
    },
    recentOrdersReport: function () {
      if (!this.recentModalProduk) return null;
      var cacheKey = this.getHistoryCacheKey(this.recentModalProduk.id, this.recentHistoryLimit);
      var rawOrders = this.apiHistoryCache[cacheKey];
      if (!Array.isArray(rawOrders)) return null;
      return buildLiveApiOrdersReport(this.recentModalProduk, rawOrders);
    },
    currentRecentHistoryMeta: function () {
      if (!this.recentModalProduk) return null;
      var cacheKey = this.getHistoryCacheKey(this.recentModalProduk.id, this.recentHistoryLimit);
      return this.recentHistoryMetaMap[cacheKey] || null;
    }
  },
  methods: {
    formatRupiah: function (val) {
      return 'Rp ' + Math.round(Number(val) || 0).toLocaleString('id-ID');
    },
    formatIsoShort: function (isoStr) {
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
    isPricePushed: function (prod) {
      if (!prod) return false;
      return isProductPricePushed(prod) || Boolean(this.sessionPushedMap[prod.id]);
    },
    getPricePushedTooltip: function (prod) {
      if (!prod) return '';
      var count = Number(prod.shopeePricePushCount) || 0;
      var ts = prod.lastShopeePricePushAt;
      var dateText = '';
      if (ts) {
        var ms =
          typeof ts.toMillis === 'function'
            ? ts.toMillis()
            : typeof ts.seconds === 'number'
              ? ts.seconds * 1000
              : new Date(ts).getTime();
        if (isFinite(ms) && ms > 0) {
          dateText = new Date(ms).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          });
        }
      }
      if (count > 0 && dateText) {
        return 'Pernah diubah ' + count + 'x (terakhir: ' + dateText + ')';
      }
      if (dateText) return 'Terakhir diubah: ' + dateText;
      if (count > 0) return 'Pernah diubah ' + count + 'x ke Shopee';
      return 'Pernah diubah harga baru ke Shopee';
    },
    getEffectiveProductFeeOverrides: function () {
      return Object.assign(
        {},
        (this.activeFeeConfig && this.activeFeeConfig.productFeeOverrides) || {},
        this.localProductFeeOverrides || {}
      );
    },
    getEffectiveProductManualPercents: function () {
      var merged = Object.assign(
        {},
        (this.activeFeeConfig && this.activeFeeConfig.productManualFeePercents) || {}
      );
      var local = this.localProductManualPercents || {};
      Object.keys(local).forEach(function (k) {
        if (local[k] === null) {
          delete merged[k];
        } else {
          merged[k] = local[k];
        }
      });
      return merged;
    },
    getManualPctDraft: function (prod) {
      if (!prod || !prod.id) return '';
      var pId = String(prod.id);
      if (Object.prototype.hasOwnProperty.call(this.manualPctDraftMap, pId)) {
        return this.manualPctDraftMap[pId];
      }
      var savedMap = this.getEffectiveProductManualPercents();
      if (Object.prototype.hasOwnProperty.call(savedMap, pId)) {
        return String(savedMap[pId]);
      }
      return '';
    },
    setManualPctDraft: function (produkId, val) {
      this.manualPctDraftMap = Object.assign({}, this.manualPctDraftMap, {
        [String(produkId)]: val
      });
    },
    saveProductManualPercent: async function (prod) {
      if (!prod || !prod.id) return;
      var pId = String(prod.id);
      var raw = this.getManualPctDraft(prod);
      if (raw === '' || raw === null || raw === undefined) {
        await this.clearProductManualPercent(prod);
        return;
      }
      var num = Number(raw);
      if (!isFinite(num) || num < 0 || num > 95) {
        this.$emit('notify', {
          type: 'warning',
          message: 'Persen potongan manual harus antara 0 sampai 95%.'
        });
        return;
      }
      var cleanPct = Math.round(num * 100) / 100;
      var nextManualMap = this.getEffectiveProductManualPercents();
      nextManualMap[pId] = cleanPct;

      this.localProductManualPercents = Object.assign({}, this.localProductManualPercents, {
        [pId]: cleanPct
      });
      this.manualPctDraftMap = Object.assign({}, this.manualPctDraftMap, {
        [pId]: String(cleanPct)
      });

      var updatedConfig = ZcpSettingsService.normalizeShopeePriceFees(
        Object.assign({}, this.activeFeeConfig, {
          productFeeOverrides: this.getEffectiveProductFeeOverrides(),
          productManualFeePercents: nextManualMap
        })
      );
      this.$emit('save-price-fees', updatedConfig);
      try {
        await ZcpSettingsService.updateShopeePriceFees(updatedConfig);
        this.$emit('notify', {
          type: 'success',
          message: 'Potongan manual "' + prod.namaProduk + '" disimpan: ' + cleanPct + '%.'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan potongan manual produk.'
        });
      }
    },
    clearProductManualPercent: async function (prod) {
      if (!prod || !prod.id) return;
      var pId = String(prod.id);
      var nextManualMap = this.getEffectiveProductManualPercents();
      delete nextManualMap[pId];

      this.localProductManualPercents = Object.assign({}, this.localProductManualPercents, {
        [pId]: null
      });
      var nextDraft = Object.assign({}, this.manualPctDraftMap);
      delete nextDraft[pId];
      this.manualPctDraftMap = nextDraft;

      var updatedConfig = ZcpSettingsService.normalizeShopeePriceFees(
        Object.assign({}, this.activeFeeConfig, {
          productFeeOverrides: this.getEffectiveProductFeeOverrides(),
          productManualFeePercents: nextManualMap
        })
      );
      this.$emit('save-price-fees', updatedConfig);
      try {
        await ZcpSettingsService.updateShopeePriceFees(updatedConfig);
        this.$emit('notify', {
          type: 'info',
          message: 'Potongan manual "' + prod.namaProduk + '" dikembalikan ke default Pengaturan Harga.'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal mereset potongan manual produk.'
        });
      }
    },
    getProductFeeConfig: function (prod) {
      var pId = prod && prod.id ? String(prod.id) : '';
      var mergedOverrides = this.getEffectiveProductFeeOverrides();
      var mergedManual = this.getEffectiveProductManualPercents();
      var overrideMode = pId ? mergedOverrides[pId] : '';
      var customManualPct =
        pId && Object.prototype.hasOwnProperty.call(mergedManual, pId)
          ? mergedManual[pId]
          : null;
      return resolveEffectiveFeeConfigForProduct(
        prod,
        this.activeFeeConfig,
        this.effectiveProductAvgFees,
        overrideMode,
        customManualPct
      );
    },
    getHistoryCacheKey: function (prodId, limit) {
      var months = Math.min(24, Math.max(1, Math.round(Number(this.activeFeeConfig.historyLookbackMonths) || 6)));
      return String(prodId || '') + '::' + (Number(limit) || 30) + '::' + months + 'm';
    },
    triggerBackgroundAvgFeeSync: function () {
      if (this.avgFeeSyncRunning || !this.effectiveGasUrl) return;
      var months = Math.min(24, Math.max(1, Math.round(Number(this.activeFeeConfig.historyLookbackMonths) || 6)));
      this.$emit('run-avg-fee-sync', {
        sampleLimit: Number(this.activeFeeConfig.historySampleLimit) || 30,
        lookbackMonths: months
      });
    },
    setProductFeeChoice: async function (prod, choice) {
      if (!prod || !prod.id) return;
      var pId = String(prod.id);
      var currentCfg = this.getProductFeeConfig(prod);
      if (choice === 'average' && !currentCfg._hasAvgData) {
        return;
      }
      if (choice !== 'fallback' && choice !== 'average' && choice !== 'manual') {
        return;
      }
      var defaultChoice = currentCfg._defaultChoice || (
        this.activeFeeConfig.feeMode === 'average'
          ? currentCfg._sampleCount >= currentCfg._minSampleCount && currentCfg._hasAvgData
            ? 'average'
            : 'fallback'
          : 'manual'
      );
      var nextOverrides = this.getEffectiveProductFeeOverrides();
      if (choice === defaultChoice) {
        delete nextOverrides[pId];
      } else {
        nextOverrides[pId] = choice;
      }

      if (choice === defaultChoice) {
        var cleanedLocal = Object.assign({}, this.localProductFeeOverrides);
        delete cleanedLocal[pId];
        this.localProductFeeOverrides = cleanedLocal;
      } else {
        this.localProductFeeOverrides = Object.assign({}, this.localProductFeeOverrides, {
          [pId]: choice
        });
      }

      var updatedConfig = ZcpSettingsService.normalizeShopeePriceFees(
        Object.assign({}, this.activeFeeConfig, {
          productFeeOverrides: nextOverrides,
          productManualFeePercents: this.getEffectiveProductManualPercents()
        })
      );
      this.$emit('save-price-fees', updatedConfig);
      try {
        await ZcpSettingsService.updateShopeePriceFees(updatedConfig);
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan pilihan potongan produk.'
        });
      }
    },
    clearLiveIssue: function (produkId) {
      var next = Object.assign({}, this.liveIssueMap);
      delete next[produkId];
      this.liveIssueMap = next;
    },
    getProductFeeSummary: function (prod) {
      return summarizeFeeConfig(this.getProductFeeConfig(prod));
    },
    formatOrderDate: function (timeMs) {
      if (!timeMs) return '-';
      var d = new Date(timeMs);
      if (isNaN(d.getTime())) return '-';
      return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    },
    getShopeeItemIds: function (prod) {
      if (!prod || !Array.isArray(prod.shopeeItemIds)) return [];
      return prod.shopeeItemIds
        .map(function (id) {
          return String(id || '').trim();
        })
        .filter(Boolean);
    },
    isLinkedProduct: function (prod) {
      return this.getShopeeItemIds(prod).length > 0;
    },
    getSelectedItemId: function (prod) {
      var ids = this.getShopeeItemIds(prod);
      if (!ids.length) return '';
      var chosen = this.selectedItemIdMap[prod.id];
      if (chosen && ids.indexOf(chosen) !== -1) return chosen;
      return ids[0];
    },
    setSelectedItemId: function (produkId, itemId) {
      this.selectedItemIdMap = Object.assign({}, this.selectedItemIdMap, {
        [produkId]: String(itemId || '').trim()
      });
    },
    getMatrix: function (prod) {
      return buildShopeeMatrixGroups(prod);
    },
    getProductSummary: function (prod) {
      return getProductPriceSummary(prod);
    },
    getPriceRangeText: function (prod) {
      var s = getProductPriceSummary(prod);
      if (!s.hasPrice) return 'Belum diatur';
      if (s.minPrice === s.maxPrice) return this.formatRupiah(s.minPrice);
      return this.formatRupiah(s.minPrice) + ' – ' + this.formatRupiah(s.maxPrice);
    },
    isExpanded: function (produkId) {
      return Boolean(this.expandedIds[produkId]);
    },
    toggleExpand: function (produkId) {
      this.expandedIds = Object.assign({}, this.expandedIds, {
        [produkId]: !this.expandedIds[produkId]
      });
    },
    getDraftMap: function (produkId) {
      return this.draftPrices[produkId] || {};
    },
    setDraftValue: function (produkId, rowKey, value) {
      var nextProdMap = Object.assign({}, this.draftPrices[produkId] || {});
      if (value === '' || value === null || value === undefined) {
        delete nextProdMap[rowKey];
      } else {
        nextProdMap[rowKey] = value;
      }
      this.draftPrices = Object.assign({}, this.draftPrices, {
        [produkId]: nextProdMap
      });
    },
    onDraftInput: function (produkId, row, rawValue) {
      if (rawValue === '' || rawValue === null || rawValue === undefined) {
        this.setDraftValue(produkId, row.rowKey, '');
        return;
      }
      var n = Math.round(Number(rawValue));
      if (!isFinite(n) || n < 0) return;
      if (n === row.currentPrice) {
        this.setDraftValue(produkId, row.rowKey, '');
      } else {
        this.setDraftValue(produkId, row.rowKey, n);
      }
      if (this.pushStatusMap[produkId] && this.pushStatusMap[produkId][row.rowKey]) {
        var nextStatus = Object.assign({}, this.pushStatusMap[produkId]);
        delete nextStatus[row.rowKey];
        this.pushStatusMap = Object.assign({}, this.pushStatusMap, {
          [produkId]: nextStatus
        });
      }
    },
    applySimulatedPrice: function (produkId, row, recommendedPrice) {
      var p = Math.round(Number(recommendedPrice) || 0);
      if (p < 100) return;
      if (p === row.currentPrice) {
        this.setDraftValue(produkId, row.rowKey, '');
      } else {
        this.setDraftValue(produkId, row.rowKey, p);
      }
      if (this.pushStatusMap[produkId] && this.pushStatusMap[produkId][row.rowKey]) {
        var nextStatus = Object.assign({}, this.pushStatusMap[produkId]);
        delete nextStatus[row.rowKey];
        this.pushStatusMap = Object.assign({}, this.pushStatusMap, {
          [produkId]: nextStatus
        });
      }
    },
    isSimChipActive: function (produkId, row, sim) {
      return Boolean(
        sim &&
          sim.valid &&
          this.isRowDirty(produkId, row) &&
          this.getRowNewPrice(produkId, row) === sim.recommendedPrice
      );
    },
    toggleSimulatedPreset: function (produkId, row, sim) {
      if (!sim || !sim.valid) return;
      // Jika simulasi yang sama sudah aktif, klik lagi untuk membatalkan (kembalikan ke harga semula)
      if (this.isSimChipActive(produkId, row, sim)) {
        this.setDraftValue(produkId, row.rowKey, '');
        return;
      }
      this.applySimulatedPrice(produkId, row, sim.recommendedPrice);
    },
    getCustomSimKey: function (produkId, rowKey) {
      return String(produkId || '') + '::' + String(rowKey || '');
    },
    getCustomSimPct: function (produkId, rowKey) {
      var key = this.getCustomSimKey(produkId, rowKey);
      return this.customSimPctMap[key] !== undefined ? this.customSimPctMap[key] : '';
    },
    setCustomSimPct: function (produkId, rowKey, val) {
      var key = this.getCustomSimKey(produkId, rowKey);
      this.customSimPctMap = Object.assign({}, this.customSimPctMap, { [key]: val });
    },
    getCustomSimPreview: function (prod, row) {
      if (!row || !(row.effectiveHpp > 0)) return null;
      var prodId = prod && typeof prod === 'object' ? prod.id : prod;
      var raw = this.getCustomSimPct(prodId, row.rowKey);
      if (raw === '' || raw === null || raw === undefined) return null;
      var n = Number(raw);
      if (!isFinite(n) || n <= 0 || n > 95) return null;
      var feeCfg = prod && typeof prod === 'object' ? this.getProductFeeConfig(prod) : this.activeFeeConfig;
      return calculatePriceForTargetProfit(row.effectiveHpp, n, feeCfg);
    },
    isCustomSimActive: function (prod, row) {
      var prodId = prod && typeof prod === 'object' ? prod.id : prod;
      var preview = this.getCustomSimPreview(prod, row);
      if (!preview || !preview.valid) return false;
      return this.isRowDirty(prodId, row) && this.getRowNewPrice(prodId, row) === preview.recommendedPrice;
    },
    toggleCustomSim: function (prod, row) {
      var prodId = prod && typeof prod === 'object' ? prod.id : prod;
      var preview = this.getCustomSimPreview(prod, row);
      if (!preview || !preview.valid) return;
      if (this.isCustomSimActive(prod, row)) {
        this.setDraftValue(prodId, row.rowKey, '');
        return;
      }
      this.applySimulatedPrice(prodId, row, preview.recommendedPrice);
    },
    getDraftDisplayValue: function (produkId, row) {
      var dMap = this.getDraftMap(produkId);
      if (Object.prototype.hasOwnProperty.call(dMap, row.rowKey)) {
        return dMap[row.rowKey];
      }
      return '';
    },
    getRowNewPrice: function (produkId, row) {
      var dMap = this.getDraftMap(produkId);
      if (Object.prototype.hasOwnProperty.call(dMap, row.rowKey)) {
        var n = Math.round(Number(dMap[row.rowKey]));
        if (isFinite(n) && n > 0) return n;
      }
      return row.currentPrice;
    },
    getRowActivePrice: function (produkId, row) {
      return this.isRowDirty(produkId, row)
        ? this.getRowNewPrice(produkId, row)
        : row.currentPrice;
    },
    isRowDirty: function (produkId, row) {
      var dMap = this.getDraftMap(produkId);
      if (!Object.prototype.hasOwnProperty.call(dMap, row.rowKey)) return false;
      var n = Math.round(Number(dMap[row.rowKey]));
      return isFinite(n) && n > 0 && n !== row.currentPrice;
    },
    getRowDiff: function (produkId, row) {
      return this.getRowNewPrice(produkId, row) - row.currentPrice;
    },
    getRowProfitInfo: function (prod, row) {
      var prodId = prod && typeof prod === 'object' ? prod.id : prod;
      var activePrice = this.getRowActivePrice(prodId, row);
      var feeCfg = prod && typeof prod === 'object' ? this.getProductFeeConfig(prod) : this.activeFeeConfig;
      return calculateNetProfitAfterFees(activePrice, row.effectiveHpp, feeCfg);
    },
    getRowSimulations: function (prod, row) {
      if (!this.activeSimTargets.length) return [];
      var feeCfg = prod && typeof prod === 'object' ? this.getProductFeeConfig(prod) : this.activeFeeConfig;
      return buildProfitSimulations(row.effectiveHpp, feeCfg, this.activeSimTargets);
    },
    isChangeLossAfterFees: function (prod, ch) {
      if (!ch || !(ch.effectiveHpp > 0)) return false;
      var feeCfg = prod && typeof prod === 'object' ? this.getProductFeeConfig(prod) : this.activeFeeConfig;
      return calculateNetProfitAfterFees(ch.newPrice, ch.effectiveHpp, feeCfg).isLoss;
    },
    getNetClass: function (info) {
      if (!info) return 'is-neutral';
      if (info.hpp <= 0) return 'is-neutral';
      if (info.netProfit < 0) return 'is-loss';
      var pct = this.feeSummary.profitBasis === 'markup' ? info.roiPercent : info.marginPercent;
      if (pct < 5) return 'is-thin';
      return 'is-ok';
    },
    getRowPushStatus: function (produkId, rowKey) {
      return (this.pushStatusMap[produkId] && this.pushStatusMap[produkId][rowKey]) || null;
    },
    getRowClasses: function (produkId, row) {
      var dirty = this.isRowDirty(produkId, row);
      var prod = this.produkList.find(function (p) { return p.id === produkId; }) || { id: produkId };
      var isLoss = dirty && row.effectiveHpp > 0 && this.getRowProfitInfo(prod, row).isLoss;
      return {
        'is-dirty-row': dirty && !isLoss,
        'is-below-hpp-row': isLoss
      };
    },
    getProductDirtyStats: function (prod) {
      if (!prod) {
        return { variantCount: 0, sendableCount: 0, skippedCount: 0, lossCount: 0, totalLossCount: 0 };
      }
      var payload = buildShopeeUpdatePayload(
        prod,
        this.getDraftMap(prod.id),
        this.getSelectedItemId(prod)
      );
      var lossCount = 0;
      var self = this;
      payload.changes.forEach(function (ch) {
        if (self.isChangeLossAfterFees(prod, ch)) lossCount += 1;
      });
      var matrix = buildShopeeMatrixGroups(prod);
      var totalLossCount = 0;
      matrix.allRows.forEach(function (r) {
        if (r.effectiveHpp > 0 && self.getRowActivePrice(prod.id, r) > 0) {
          if (self.getRowProfitInfo(prod, r).isLoss) totalLossCount += 1;
        }
      });
      return {
        variantCount: payload.changes.length + payload.skippedNoModelId.length,
        sendableCount: payload.changes.length,
        skippedCount: payload.skippedNoModelId.length,
        lossCount: lossCount,
        totalLossCount: totalLossCount
      };
    },

    /* ---------- Per-Product Bulk Variant Controls ---------- */
    isPercentMode: function (mode) {
      return mode === 'add_percent' || mode === 'sub_percent' || mode === 'target_profit';
    },
    getQuickFilterOptions: function (prod) {
      var matrix = this.getMatrix(prod);
      var opts = [];
      if (!matrix || !matrix.allRows.length) return opts;

      var v1Counts = {};
      var v2Counts = {};
      matrix.allRows.forEach(function (r) {
        v1Counts[r.var1Label] = (v1Counts[r.var1Label] || 0) + 1;
        if (matrix.mode === 'two_tier' && r.var2Label) {
          v2Counts[r.var2Label] = (v2Counts[r.var2Label] || 0) + 1;
        }
      });

      Object.keys(v1Counts).forEach(function (lbl) {
        opts.push({
          key: 'v1::' + lbl,
          label: matrix.var1Name + ': ' + lbl,
          count: v1Counts[lbl]
        });
      });
      Object.keys(v2Counts).forEach(function (lbl) {
        opts.push({
          key: 'v2::' + lbl,
          label: matrix.var2Name + ': ' + lbl,
          count: v2Counts[lbl]
        });
      });
      return opts;
    },
    getQuickTarget: function (produkId) {
      return this.quickTargetMap[produkId] || '__all__';
    },
    setQuickTarget: function (produkId, val) {
      this.quickTargetMap = Object.assign({}, this.quickTargetMap, { [produkId]: val });
    },
    getQuickMode: function (produkId) {
      return this.quickModeMap[produkId] || 'add_percent';
    },
    setQuickMode: function (produkId, val) {
      this.quickModeMap = Object.assign({}, this.quickModeMap, { [produkId]: val });
    },
    getQuickValue: function (produkId) {
      return this.quickValueMap[produkId] !== undefined ? this.quickValueMap[produkId] : '';
    },
    setQuickValue: function (produkId, val) {
      this.quickValueMap = Object.assign({}, this.quickValueMap, { [produkId]: val });
    },
    getQuickRounding: function (produkId) {
      return this.quickRoundingMap[produkId] !== undefined ? this.quickRoundingMap[produkId] : 500;
    },
    setQuickRounding: function (produkId, val) {
      this.quickRoundingMap = Object.assign({}, this.quickRoundingMap, { [produkId]: val });
    },
    hasQuickValue: function (produkId) {
      var raw = this.getQuickValue(produkId);
      if (raw === '' || raw === null || raw === undefined) return false;
      var n = Number(raw);
      return isFinite(n) && n >= 0;
    },
    applyQuickToVariants: function (prod) {
      if (!this.hasQuickValue(prod.id)) return;
      var mode = this.getQuickMode(prod.id);
      var val = Number(this.getQuickValue(prod.id));
      var rounding = Number(this.getQuickRounding(prod.id)) || 0;
      var target = this.getQuickTarget(prod.id);
      var matrix = this.getMatrix(prod);
      var nextProdMap = Object.assign({}, this.draftPrices[prod.id] || {});
      var applied = 0;
      var skippedNoHpp = 0;
      var skippedNoPrice = 0;
      var self = this;

      matrix.allRows.forEach(function (r) {
        if (!r.isSingleProduct && !r.modelId) return;
        if (target.indexOf('v1::') === 0 && r.var1Label !== target.slice(4)) return;
        if (target.indexOf('v2::') === 0 && r.var2Label !== target.slice(4)) return;

        var nextPrice = 0;
        if (mode === 'target_profit') {
          if (!(r.effectiveHpp > 0)) {
            skippedNoHpp += 1;
            return;
          }
          var customFeeCfg = Object.assign({}, self.getProductFeeConfig(prod), { simRounding: rounding });
          var sim = calculatePriceForTargetProfit(r.effectiveHpp, val, customFeeCfg);
          if (!sim.valid) return;
          nextPrice = sim.recommendedPrice;
        } else {
          if (mode !== 'set' && !(r.currentPrice > 0)) {
            skippedNoPrice += 1;
            return;
          }
          nextPrice = computeBulkPrice(r.currentPrice, {
            mode: mode,
            value: val,
            rounding: rounding
          });
        }

        if (nextPrice === r.currentPrice) {
          delete nextProdMap[r.rowKey];
        } else {
          nextProdMap[r.rowKey] = nextPrice;
          applied += 1;
        }
      });

      this.draftPrices = Object.assign({}, this.draftPrices, {
        [prod.id]: nextProdMap
      });

      var notes = [];
      if (skippedNoHpp > 0) notes.push(skippedNoHpp + ' dilewati (HPP kosong)');
      if (skippedNoPrice > 0) notes.push(skippedNoPrice + ' dilewati (harga awal 0)');
      this.$emit('notify', {
        type: applied > 0 ? 'success' : 'warning',
        message:
          'Draft diterapkan ke ' +
          applied +
          ' varian pada "' +
          prod.namaProduk +
          '"' +
          (notes.length ? ' — ' + notes.join(', ') : '.')
      });
    },
    resetProductDraft: function (produkId) {
      var next = Object.assign({}, this.draftPrices);
      delete next[produkId];
      this.draftPrices = next;
    },
    resetAllDrafts: function () {
      this.draftPrices = {};
      this.$emit('notify', {
        type: 'info',
        message: 'Seluruh draft perubahan harga telah direset.'
      });
    },

    /* ---------- Modal Pengaturan Harga ---------- */
    openFeeModal: function () {
      var current = this.activeFeeConfig;
      this.feeDraft = {
        feeMode: current.feeMode === 'average' ? 'average' : 'manual',
        historySampleLimit: Number(current.historySampleLimit) || 30,
        historyLookbackMonths: Number(current.historyLookbackMonths) || 6,
        minAvgSampleCount: Number(current.minAvgSampleCount) || 5,
        fallbackAvgFeePercent:
          current.fallbackAvgFeePercent !== undefined ? current.fallbackAvgFeePercent : 12,
        productFeeOverrides: this.getEffectiveProductFeeOverrides(),
        productManualFeePercents: this.getEffectiveProductManualPercents(),
        items: (current.items || []).map(function (it) {
          return Object.assign({}, it);
        }),
        profitBasis: current.profitBasis,
        simRounding: current.simRounding,
        simTargets: Array.isArray(current.simTargets)
          ? current.simTargets.slice()
          : [5, 10, 15, 20]
      };
      this.newSimPresetInput = '';
      this.feeModalOpen = true;
    },
    addSimPresetToDraft: function () {
      if (!this.canAddSimPreset) return;
      var num = Math.round(Number(this.newSimPresetInput) * 100) / 100;
      if (!isFinite(num) || num <= 0 || num > 95) return;
      if (this.feeDraft.simTargets.indexOf(num) !== -1) {
        this.newSimPresetInput = '';
        return;
      }
      var next = this.feeDraft.simTargets.concat([num]).sort(function (a, b) {
        return a - b;
      });
      this.feeDraft.simTargets = next.slice(0, 12);
      this.newSimPresetInput = '';
    },
    removeSimPresetFromDraft: function (idx) {
      this.feeDraft.simTargets.splice(idx, 1);
    },
    closeFeeModal: function () {
      if (this.savingFeeConfig) return;
      this.feeModalOpen = false;
    },
    addFeeItem: function () {
      this.feeDraft.items.push({
        id: 'fee_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        name: '',
        type: 'percent',
        value: 0,
        active: true
      });
    },
    removeFeeItem: function (idx) {
      this.feeDraft.items.splice(idx, 1);
    },
    resetFeeDraftToDefault: function () {
      var def = ZcpSettingsService.DEFAULT_SHOPEE_PRICE_FEES;
      this.feeDraft = {
        feeMode: def.feeMode || 'manual',
        historySampleLimit: def.historySampleLimit || 30,
        historyLookbackMonths: def.historyLookbackMonths || 6,
        minAvgSampleCount: def.minAvgSampleCount || 5,
        fallbackAvgFeePercent: def.fallbackAvgFeePercent !== undefined ? def.fallbackAvgFeePercent : 12,
        productFeeOverrides: {},
        productManualFeePercents: {},
        items: def.items.map(function (it) {
          return Object.assign({}, it);
        }),
        profitBasis: def.profitBasis,
        simRounding: def.simRounding,
        simTargets: Array.isArray(def.simTargets) ? def.simTargets.slice() : [5, 10, 15, 20]
      };
      this.newSimPresetInput = '';
    },
    saveFeeConfig: async function () {
      this.savingFeeConfig = true;
      try {
        var saved = await ZcpSettingsService.updateShopeePriceFees(this.feeDraft);
        this.localProductFeeOverrides = {};
        this.localProductManualPercents = {};
        this.manualPctDraftMap = {};
        this.$emit('save-price-fees', saved);
        this.feeModalOpen = false;
        this.$emit('notify', {
          type: 'success',
          message:
            saved.feeMode === 'average'
              ? 'Pengaturan Harga disimpan (Mode Rata-rata, ' + saved.historyLookbackMonths + ' bln, min ' + saved.minAvgSampleCount + ' psn, sampel ' + saved.historySampleLimit + ' psn).'
              : 'Pengaturan Harga disimpan (' + summarizeFeeConfig(saved).labelText + ', ' + saved.historyLookbackMonths + ' bln).'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyimpan Pengaturan Harga.'
        });
      } finally {
        this.savingFeeConfig = false;
      }
    },

    /* ---------- Modal Riwayat Pesanan (Cache Firestore -> Fallback API Shopee) ---------- */
    openRecentOrdersModal: async function (prod) {
      this.recentModalProduk = prod;
      this.recentHistoryLimit = Number(this.activeFeeConfig.historySampleLimit) || 30;
      this.recentHistoryError = '';
      this.recentHistorySourceLabel = '';
      this.recentModalOpen = true;
      await this.loadRecentHistoryFromApi(prod, this.recentHistoryLimit, false);
    },
    onRecentLimitChange: async function () {
      if (!this.recentModalProduk) return;
      await this.loadRecentHistoryFromApi(
        this.recentModalProduk,
        this.recentHistoryLimit,
        false
      );
    },
    closeRecentOrdersModal: function () {
      this.recentModalOpen = false;
    },
    loadRecentHistoryFromApi: async function (prod, limit, forceRefresh) {
      if (!prod) return;
      var cleanLimit = Number(limit) || 30;
      var lookbackMonths = Math.min(24, Math.max(1, Math.round(Number(this.activeFeeConfig.historyLookbackMonths) || 6)));
      var cacheKey = this.getHistoryCacheKey(prod.id, cleanLimit);
      this.recentHistoryError = '';

      // 1. Cek cache memori (instan, 0 read)
      if (!forceRefresh && Array.isArray(this.apiHistoryCache[cacheKey])) {
        var memDoc = this.firestoreHistoryCache[prod.id];
        this.recentHistorySourceLabel =
          memDoc && memDoc.savedAt
            ? 'Cache: ' + this.formatIsoShort(memDoc.savedAt)
            : 'Cache sesi ini';
        return;
      }

      // 2. Cek cache preload memori (hasil Hitung Average) & cache Firestore 1 dokumen per produk
      if (!forceRefresh) {
        var cachedDoc =
          this.firestoreHistoryCache[prod.id] ||
          (this.preloadedProductHistory && this.preloadedProductHistory[prod.id]) ||
          null;
        if (cachedDoc) {
          this.firestoreHistoryCache = Object.assign({}, this.firestoreHistoryCache, {
            [prod.id]: cachedDoc
          });
        } else {
          this.loadingHistoryStage = 'firebase';
          this.fetchingLocalOrders = true;
          try {
            cachedDoc = await ZcpSettingsService.fetchShopeeProductHistory(prod.id);
            if (cachedDoc && cachedDoc._permissionDenied) {
              this.recentHistorySourceLabel =
                'Cache Firebase ditolak — publish firestore.rules';
              cachedDoc = null;
            } else if (cachedDoc) {
              this.firestoreHistoryCache = Object.assign({}, this.firestoreHistoryCache, {
                [prod.id]: cachedDoc
              });
            }
          } finally {
            this.fetchingLocalOrders = false;
            this.loadingHistoryStage = '';
          }
        }

        if (cachedDoc && Array.isArray(cachedDoc.orders)) {
          var isTruncatedCache = Boolean(cachedDoc.truncatedByBudget);
          var hasEnoughSample =
            cachedDoc.sampleLimit >= cleanLimit || cachedDoc.orders.length >= cleanLimit;
          var hasUsableEmpty = cachedDoc.orders.length > 0 || !isTruncatedCache;
          var rawCachedMonths = cachedDoc.lookbackMonths;
          var exactMonthsMatch = rawCachedMonths === lookbackMonths;
          var canSliceOlderCache =
            (rawCachedMonths === null ||
              rawCachedMonths === undefined ||
              Number(rawCachedMonths) > lookbackMonths) &&
            !isTruncatedCache;

          if (hasEnoughSample && hasUsableEmpty && (exactMonthsMatch || canSliceOlderCache)) {
            var matchedOrders = cachedDoc.orders;
            var filteredLocally = false;
            if (!exactMonthsMatch && canSliceOlderCache) {
              var cutoffSec = Math.floor(Date.now() / 1000) - lookbackMonths * 30 * 86400;
              matchedOrders = cachedDoc.orders.filter(function (o) {
                var ct = Number((o && o.createTime) || 0);
                return ct <= 0 || ct >= cutoffSec;
              });
              filteredLocally = true;
            }
            var sliced = matchedOrders.slice(0, cleanLimit);
            this.apiHistoryCache = Object.assign({}, this.apiHistoryCache, {
              [cacheKey]: sliced
            });
            this.recentHistoryMetaMap = Object.assign({}, this.recentHistoryMetaMap, {
              [cacheKey]: {
                truncatedByBudget: isTruncatedCache,
                windowsScanned: Number(cachedDoc.windowsScanned) || 0
              }
            });
            var tsLabel = cachedDoc.savedAt ? ' (' + this.formatIsoShort(cachedDoc.savedAt) + ')' : '';
            this.recentHistorySourceLabel = filteredLocally
              ? 'Dari Firebase' + tsLabel + ', difilter ' + lookbackMonths + ' bln'
              : 'Dari Firebase' + tsLabel;
            return;
          }
        }
      }

      // 3. Jika belum ada cache / minta lebih banyak / ubah bulan lebih lebar / klik Muat Ulang -> ambil dari API Shopee
      if (!this.effectiveGasUrl) {
        this.recentHistoryError =
          'URL Google Apps Script (GAS_URL) belum diisi di Pengaturan > Umum & Tampilan.';
        return;
      }

      this.loadingHistoryStage = 'api';
      this.fetchingLocalOrders = true;
      try {
        var res = await ZcpShopeeGatewayService.fetchProductOrderHistory(
          {
            produkId: prod.id,
            itemIds: this.getShopeeItemIds(prod),
            productName: prod.namaProduk,
            limit: cleanLimit,
            lookbackMonths: lookbackMonths,
            maxLookbackDays: lookbackMonths * 30
          },
          {
            gasUrl: this.effectiveGasUrl,
            apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
          }
        );
        var fetchedOrders = Array.isArray(res && res.orders) ? res.orders : [];
        var isTruncated = Boolean(res && res.truncatedByBudget);
        var windowsScanned = Number(res && res.windowsScanned) || 0;
        var nowIso = new Date().toISOString();

        // Jangan cache hasil kosong [] bila scan terpotong batas waktu agar percobaan ulang tetap bisa jalan
        if (!(isTruncated && fetchedOrders.length === 0)) {
          this.apiHistoryCache = Object.assign({}, this.apiHistoryCache, {
            [cacheKey]: fetchedOrders
          });
          this.firestoreHistoryCache = Object.assign({}, this.firestoreHistoryCache, {
            [prod.id]: {
              produkId: prod.id,
              orders: fetchedOrders,
              avgStats: (res && res.avgStats) || null,
              sampleLimit: cleanLimit,
              lookbackMonths: lookbackMonths,
              truncatedByBudget: isTruncated,
              windowsScanned: windowsScanned,
              savedAt: nowIso
            }
          });
        }
        this.recentHistoryMetaMap = Object.assign({}, this.recentHistoryMetaMap, {
          [cacheKey]: {
            truncatedByBudget: isTruncated,
            windowsScanned: windowsScanned
          }
        });
        this.recentHistorySourceLabel = 'Baru dari API Shopee (' + this.formatIsoShort(nowIso) + ')';

        // Segarkan angka rata-rata potongan produk ini langsung di UI,
        // kecuali bila scan terpotong dan sampel baru lebih sedikit dari data yang sudah ada.
        if (res && res.avgStats && Number(res.avgStats.sampleCount) > 0) {
          var prevAvg = this.effectiveProductAvgFees;
          var prevEntry = prevAvg && prevAvg.byProdukId ? prevAvg.byProdukId[prod.id] : null;
          var keepPrev =
            isTruncated &&
            prevEntry &&
            Number(prevEntry.sampleCount) > Number(res.avgStats.sampleCount);
          if (!keepPrev) {
            var nextByProd = Object.assign({}, prevAvg.byProdukId || {});
            nextByProd[prod.id] = res.avgStats;
            var updatedAvg = Object.assign({}, prevAvg, { byProdukId: nextByProd });
            this.localProductAvgFees = updatedAvg;
            this.$emit('avg-fees-updated', updatedAvg);
          }
        }
      } catch (err) {
        this.recentHistoryError =
          (err && err.message) || 'Gagal mengambil riwayat pesanan dari API Shopee.';
      } finally {
        this.fetchingLocalOrders = false;
        this.loadingHistoryStage = '';
      }
    },

    /* ---------- Live Price & Sync ---------- */
    fetchLivePriceForProduct: async function (prod) {
      var itemId = this.getSelectedItemId(prod);
      if (!itemId) return;
      this.clearLiveIssue(prod.id);
      this.liveFetchingMap = Object.assign({}, this.liveFetchingMap, { [prod.id]: true });
      try {
        var res = await ZcpShopeeGatewayService.getLiveItemPrices(
          [itemId],
          {
            gasUrl: this.effectiveGasUrl,
            apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
          }
        );
        var items = Array.isArray(res && res.items) ? res.items : [];
        var resErrors = Array.isArray(res && res.errors) ? res.errors.filter(Boolean) : [];
        if (!items.length) {
          var notFoundMsg =
            resErrors.length > 0
              ? resErrors.join(' | ')
              : 'Item Shopee ' + itemId + ' tidak ditemukan (mungkin dihapus, diblokir, atau milik toko lain).';
          this.expandedIds = Object.assign({}, this.expandedIds, { [prod.id]: true });
          this.liveIssueMap = Object.assign({}, this.liveIssueMap, {
            [prod.id]: {
              type: 'error',
              title: 'Gagal mengambil harga live dari Shopee',
              detail: notFoundMsg
            }
          });
          this.$emit('notify', {
            type: 'error',
            message: notFoundMsg
          });
          return;
        }
        var live = items[0];
        var itemStatus = String(live.itemStatus || '').toUpperCase().trim();
        var statusNote =
          itemStatus && itemStatus !== 'NORMAL'
            ? 'Status Shopee saat ini: ' + itemStatus + ' (bukan produk aktif NORMAL). '
            : '';
        var changedCount = 0;
        var linkedCount = 0;
        var unmatchedModels = [];
        var missingTemplateNames = [];

        if (live.hasModel && (!Array.isArray(live.models) || live.models.length === 0)) {
          var emptyModelMsg =
            statusNote +
            (resErrors.length > 0
              ? resErrors.join(' | ')
              : 'Produk memiliki variasi di Shopee, tetapi daftar model kosong atau gagal diambil dari API Shopee.');
          this.expandedIds = Object.assign({}, this.expandedIds, { [prod.id]: true });
          this.liveIssueMap = Object.assign({}, this.liveIssueMap, {
            [prod.id]: {
              type: 'error',
              title: 'Daftar variasi gagal diambil dari Shopee',
              detail: emptyModelMsg
            }
          });
          this.$emit('notify', {
            type: 'error',
            message: '"' + prod.namaProduk + '": ' + emptyModelMsg
          });
          return;
        }

        if (Array.isArray(live.models) && live.models.length > 0) {
          var liveMerge = applyLiveModelsToTemplates(prod.templateSisi, live.models);
          changedCount = liveMerge.changedCount;
          linkedCount = liveMerge.linkedCount;
          unmatchedModels = liveMerge.unmatchedModels;
          missingTemplateNames = Array.isArray(liveMerge.missingTemplateNames)
            ? liveMerge.missingTemplateNames
            : [];

          if (changedCount > 0) {
            await ZcpMasterService.updateProdukPrices(prod.id, {
              templateSisi: liveMerge.templateSisi,
              namaProduk: prod.namaProduk,
              logDetails:
                'Sinkron harga live Shopee (' +
                liveMerge.matchedCount +
                ' cocok, ' +
                changedCount +
                ' diperbarui' +
                (linkedCount > 0 ? ', ' + linkedCount + ' Model ID terhubung' : '') +
                ')'
            });
            this.$emit('prices-updated');
          }
        } else {
          var nextTpls = (Array.isArray(prod.templateSisi) ? prod.templateSisi : []).map(function (t) {
            return Object.assign({}, t);
          });
          var nextHargaDef = Math.round(Number(live.price) || 0);
          var nextPromoDef = Math.round(Number(live.promoPrice) || 0);
          if (
            Math.round(Number(prod.hargaDefault) || 0) !== nextHargaDef ||
            Math.round(Number(prod.promoPrice) || 0) !== nextPromoDef
          ) {
            if (nextTpls.length === 1 && String(nextTpls[0].namaTemplate || '').toLowerCase() === 'standar') {
              nextTpls[0].price = nextHargaDef;
              nextTpls[0].promoPrice = nextPromoDef;
            }
            await ZcpMasterService.updateProdukPrices(prod.id, {
              hargaDefault: nextHargaDef,
              promoPrice: nextPromoDef,
              templateSisi: nextTpls,
              namaProduk: prod.namaProduk,
              logDetails: 'Sinkron harga live Shopee: ' + this.formatRupiah(nextHargaDef)
            });
            changedCount = 1;
            this.$emit('prices-updated');
          }
        }

        this.expandedIds = Object.assign({}, this.expandedIds, { [prod.id]: true });

        var detailParts = [];
        if (statusNote) detailParts.push(statusNote.trim());
        if (resErrors.length > 0) detailParts.push('API: ' + resErrors.join(' | '));
        if (unmatchedModels.length > 0) {
          var previewUnmatched = unmatchedModels.slice(0, 4).join(', ');
          var moreSuffix = unmatchedModels.length > 4 ? ' (+' + (unmatchedModels.length - 4) + ' lainnya)' : '';
          detailParts.push(
            unmatchedModels.length + ' varian Shopee belum cocok: ' + previewUnmatched + moreSuffix
          );
        }
        if (missingTemplateNames.length > 0) {
          var previewMissing = missingTemplateNames.slice(0, 4).join(', ');
          var moreMiss = missingTemplateNames.length > 4 ? ' (+' + (missingTemplateNames.length - 4) + ' lainnya)' : '';
          detailParts.push(
            missingTemplateNames.length + ' varian Master Produk masih tanpa Model ID: ' + previewMissing + moreMiss
          );
        }

        if (detailParts.length > 0) {
          var issueSummary = detailParts.join(' • ');
          this.liveIssueMap = Object.assign({}, this.liveIssueMap, {
            [prod.id]: {
              type: 'warning',
              title: 'Sebagian data harga/varian perlu dicek',
              detail: issueSummary
            }
          });
          this.$emit('notify', {
            type: 'warning',
            message:
              'Harga live "' +
              prod.namaProduk +
              '": ' +
              changedCount +
              ' diperbarui' +
              (linkedCount > 0 ? ' (' + linkedCount + ' Model ID baru terhubung)' : '') +
              '. ' +
              issueSummary
          });
        } else {
          this.$emit('notify', {
            type: 'success',
            message:
              changedCount > 0
                ? 'Harga live "' +
                  prod.namaProduk +
                  '" diperbarui (' +
                  changedCount +
                  ' perubahan' +
                  (linkedCount > 0 ? ', ' + linkedCount + ' Model ID terhubung' : '') +
                  ').'
                : 'Harga "' + prod.namaProduk + '" sudah sama dengan harga live Shopee.'
          });
        }
      } catch (err) {
        var errText = (err && err.message) || 'Gagal mengambil harga live Shopee.';
        this.expandedIds = Object.assign({}, this.expandedIds, { [prod.id]: true });
        this.liveIssueMap = Object.assign({}, this.liveIssueMap, {
          [prod.id]: {
            type: 'error',
            title: 'Gagal mengambil harga live Shopee',
            detail: errText
          }
        });
        this.$emit('notify', {
          type: 'error',
          message: errText
        });
      } finally {
        this.liveFetchingMap = Object.assign({}, this.liveFetchingMap, { [prod.id]: false });
      }
    },
    syncAllPricesFromShopee: async function () {
      if (this.syncingPrices) return;
      this.syncingPrices = true;
      this.syncIssueList = [];
      this.syncStatusText = 'Memulai sinkronisasi harga produk dari Shopee...';
      var offset = 0;
      var pageNum = 0;
      var totalUpdatedProducts = 0;
      var totalUpdatedVariants = 0;
      var totalUnchanged = 0;
      var totalUnmatchedVariants = 0;
      var allMatchedItemIds = {};
      var collectedIssues = [];
      try {
        while (pageNum < 30) {
          pageNum += 1;
          this.syncStatusText = 'Menyinkronkan harga Shopee halaman ' + pageNum + '...';
          var res = await ZcpShopeeGatewayService.syncPricesToFirestore(
            { offset: offset, pageSize: 30, maxItems: 30, itemStatus: 'NORMAL' },
            {
              gasUrl: this.effectiveGasUrl,
              apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
            }
          );
          totalUpdatedProducts += Number(res && res.updatedProducts) || 0;
          totalUpdatedVariants += Number(res && res.updatedVariants) || 0;
          totalUnchanged += Number(res && res.unchangedProducts) || 0;
          totalUnmatchedVariants += Number(res && res.unmatchedVariantsCount) || 0;

          if (Array.isArray(res && res.matchedItemIds)) {
            res.matchedItemIds.forEach(function (id) {
              var k = String(id || '').trim();
              if (k) allMatchedItemIds[k] = true;
            });
          }
          if (Array.isArray(res && res.issueProducts)) {
            res.issueProducts.forEach(function (ip) {
              if (ip && ip.reason) {
                collectedIssues.push({
                  namaProduk: String(ip.namaProduk || ''),
                  itemId: String(ip.itemId || ''),
                  reason: String(ip.reason)
                });
              }
            });
          }
          if (Array.isArray(res && res.errors)) {
            res.errors.forEach(function (e) {
              if (e) {
                collectedIssues.push({
                  namaProduk: '',
                  itemId: '',
                  reason: String(e)
                });
              }
            });
          }

          if (!res || !res.hasNextPage || Number(res.nextOffset) <= offset) break;
          offset = Number(res.nextOffset);
        }

        // Cek produk terhubung di Master Produk yang tidak muncul di katalog aktif (NORMAL) Shopee
        var self = this;
        var hasMatchedTracking = Object.keys(allMatchedItemIds).length > 0;
        if (hasMatchedTracking) {
          (this.produkList || []).forEach(function (p) {
            if (!self.isLinkedProduct(p)) return;
            var ids = self.getShopeeItemIds(p);
            var foundAny = ids.some(function (id) {
              return Boolean(allMatchedItemIds[id]);
            });
            if (!foundAny) {
              collectedIssues.push({
                namaProduk: String(p.namaProduk || ''),
                itemId: ids.join(', '),
                reason:
                  'Tidak ditemukan di katalog aktif (NORMAL) Shopee — kemungkinan diarsipkan/UNLIST atau sudah dihapus. Klik "Cek Harga Live" untuk detail.'
              });
            }
          });
        }

        this.syncIssueList = collectedIssues;
        var msg =
          'Sinkron harga selesai: ' +
          totalUpdatedProducts +
          ' produk diperbarui (' +
          totalUpdatedVariants +
          ' varian berubah), ' +
          totalUnchanged +
          ' tidak berubah' +
          (totalUnmatchedVariants > 0 ? ', ' + totalUnmatchedVariants + ' varian belum cocok' : '') +
          (collectedIssues.length > 0 ? ' — ' + collectedIssues.length + ' kendala terdeteksi.' : '.');
        this.syncStatusText = msg;
        this.$emit('produk-synced');
        this.$emit('notify', {
          type: collectedIssues.length > 0 ? 'warning' : 'success',
          message: msg
        });
      } catch (err) {
        this.syncStatusText = '';
        this.$emit('notify', {
          type: 'error',
          message: (err && err.message) || 'Gagal menyinkronkan harga produk dari Shopee.'
        });
      } finally {
        this.syncingPrices = false;
      }
    },

    /* ---------- Push Ke Shopee ---------- */
    openConfirmModal: function (onlyProdukId) {
      var self = this;
      var targets = [];
      (this.produkList || []).forEach(function (prod) {
        if (onlyProdukId && prod.id !== onlyProdukId) return;
        if (!self.isLinkedProduct(prod)) return;
        var built = buildShopeeUpdatePayload(
          prod,
          self.getDraftMap(prod.id),
          self.getSelectedItemId(prod)
        );
        if (built.itemId && built.priceList.length > 0) {
          targets.push(built);
        }
      });

      if (!targets.length) {
        this.$emit('notify', {
          type: 'warning',
          message: 'Tidak ada perubahan harga valid yang siap dikirim ke Shopee.'
        });
        return;
      }

      this.confirmTargets = targets;
      this.pushState = 'confirm';
      this.pushProgressDone = 0;
      this.pushProgressLabel = '';
      this.pushResults = [];
      this.confirmModalOpen = true;
    },
    closeConfirmModal: function () {
      if (this.pushState === 'executing') return;
      this.confirmModalOpen = false;
    },
    executePricePush: async function () {
      this.pushState = 'executing';
      this.pushProgressDone = 0;
      this.pushResults = [];
      var anyFirestoreUpdated = false;
      var totalSuccessAll = 0;
      var totalFailAll = 0;

      for (var i = 0; i < this.confirmTargets.length; i++) {
        var target = this.confirmTargets[i];
        this.pushProgressLabel = 'Mengirim: ' + target.namaProduk;
        var prod = this.produkList.find(function (p) {
          return p.id === target.produkId;
        });

        try {
          var apiRes = await ZcpShopeeGatewayService.updateProductPrice(
            {
              itemId: target.itemId,
              priceList: target.priceList
            },
            {
              gasUrl: this.effectiveGasUrl,
              apiSecret: (this.shopeeConfig && this.shopeeConfig.apiSecret) || ''
            }
          );

          var merged = mergeShopeePriceUpdateResult(
            prod || { templateSisi: [] },
            apiRes,
            target.changes
          );

          if (merged.updatedCount > 0 && prod) {
            var details =
              'Ubah harga Shopee (' +
              merged.updatedCount +
              ' varian berhasil, Item ID ' +
              target.itemId +
              ')';
            await ZcpMasterService.updateProdukPrices(prod.id, {
              hargaDefault: merged.hargaDefault,
              promoPrice: merged.promoPrice,
              templateSisi: merged.templateSisi,
              namaProduk: prod.namaProduk,
              logDetails: details,
              markShopeePricePushed: true,
              prevPushCount: Number(prod.shopeePricePushCount) || 0
            });
            this.sessionPushedMap = Object.assign({}, this.sessionPushedMap, {
              [prod.id]: true
            });
            anyFirestoreUpdated = true;
          }

          var nextDraft = Object.assign({}, this.draftPrices[target.produkId] || {});
          var nextStatus = Object.assign({}, this.pushStatusMap[target.produkId] || {});
          var failByModel = {};
          var failList = Array.isArray(apiRes && apiRes.failureList) ? apiRes.failureList : [];
          failList.forEach(function (f) {
            failByModel[String(f.modelId !== undefined ? f.modelId : '0')] =
              f.failedReason || 'Gagal diperbarui';
          });

          var rowErrors = [];
          target.changes.forEach(function (ch) {
            var mKey = ch.isSingleProduct ? '0' : String(ch.modelId || '');
            if (merged.succeededRowKeys.indexOf(ch.rowKey) !== -1) {
              delete nextDraft[ch.rowKey];
              nextStatus[ch.rowKey] = { ok: true, reason: '' };
            } else {
              var reason = failByModel[mKey] || 'Gagal diperbarui di Shopee';
              nextStatus[ch.rowKey] = { ok: false, reason: reason };
              rowErrors.push({ label: ch.label, reason: reason });
            }
          });

          this.draftPrices = Object.assign({}, this.draftPrices, {
            [target.produkId]: nextDraft
          });
          this.pushStatusMap = Object.assign({}, this.pushStatusMap, {
            [target.produkId]: nextStatus
          });

          totalSuccessAll += merged.updatedCount;
          totalFailAll += rowErrors.length;
          this.pushResults.push({
            produkId: target.produkId,
            namaProduk: target.namaProduk,
            successCount: merged.updatedCount,
            failCount: rowErrors.length,
            errors: rowErrors,
            warning: String((apiRes && apiRes.warning) || '')
          });
        } catch (err) {
          var errMsg = (err && err.message) || 'Gagal menghubungi Shopee API.';
          var nextErrStatus = Object.assign({}, this.pushStatusMap[target.produkId] || {});
          var errs = [];
          target.changes.forEach(function (ch) {
            nextErrStatus[ch.rowKey] = { ok: false, reason: errMsg };
            errs.push({ label: ch.label, reason: errMsg });
          });
          this.pushStatusMap = Object.assign({}, this.pushStatusMap, {
            [target.produkId]: nextErrStatus
          });
          totalFailAll += target.changes.length;
          this.pushResults.push({
            produkId: target.produkId,
            namaProduk: target.namaProduk,
            successCount: 0,
            failCount: target.changes.length,
            errors: errs,
            warning: ''
          });
        }

        this.pushProgressDone = i + 1;
      }

      this.pushProgressLabel =
        'Selesai: ' +
        totalSuccessAll +
        ' varian sukses' +
        (totalFailAll > 0 ? ', ' + totalFailAll + ' gagal' : '');
      this.pushState = 'done';

      if (anyFirestoreUpdated) {
        this.$emit('prices-updated');
      }
      this.$emit('notify', {
        type: totalFailAll === 0 ? 'success' : totalSuccessAll > 0 ? 'warning' : 'error',
        message: this.pushProgressLabel
      });
    }
  }
};
</script>
