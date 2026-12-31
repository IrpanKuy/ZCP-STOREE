<template>
  <div class="kulakan-page">
    <!-- Banner jika fallback localStorage aktif -->
    <div v-if="storageMode === 'local'" class="kulakan-local-banner">
      <span class="material-symbols-rounded">info</span>
      <div>
        <strong>Mode Penyimpanan Lokal Aktif:</strong> Riwayat "Sudah Dikulak" sementara tersimpan di browser ini. Publish <code>firestore.rules</code> di Firebase Console agar sinkron otomatis ke cloud.
      </div>
    </div>

    <!-- Hero Header & Aksi Utama -->
    <section class="card kulakan-hero">
      <div class="kulakan-hero-text">
        <div class="kulakan-hero-title-row">
          <span class="material-symbols-rounded kulakan-hero-icon">shopping_cart_checkout</span>
          <h2 class="kulakan-hero-title">Daftar Kulakan / Restock Barang</h2>
        </div>
        <p class="kulakan-hero-sub">
          Rekap kebutuhan belanja barang dari pesanan <strong>Belum Diproses</strong> &amp; <strong>Telah Diproses</strong>.
        </p>
      </div>
      <div class="kulakan-hero-actions">
        <button type="button" class="btn btn-secondary" @click="notepadOpen = true">
          <span class="material-symbols-rounded" style="font-size: 19px;">edit_note</span>
          <span>Buka Notepad</span>
        </button>

        <button
          type="button"
          class="btn btn-kulakan-all"
          :disabled="saving || summary.allPendingOrderItems.length === 0"
          @click="confirmMarkAll"
        >
          <span class="material-symbols-rounded">done_all</span>
          <span>Anggap Semua Pesanan Sudah Dikulak</span>
          <span v-if="summary.totals.allPendingPcs > 0" class="kulakan-btn-pill">
            {{ summary.totals.allPendingPcs }} pcs
          </span>
        </button>
      </div>
    </section>

    <!-- 3 KPI Cards (Fokus Kulakan) -->
    <section class="kulakan-kpi-grid">
      <div class="card kulakan-kpi-card is-blue">
        <div class="kulakan-kpi-body">
          <div class="kulakan-kpi-label">Total Perlu Kulak</div>
          <div class="kulakan-kpi-value">{{ formatNumber(summary.totals.totalPerluKulakPcs) }} <small>pcs</small></div>
          <div class="kulakan-kpi-hint">
            Belum: {{ formatNumber(summary.statusCounts.belumDiprosesPcs) }} pcs • Telah: {{ formatNumber(summary.statusCounts.telahDiprosesPcs) }} pcs
          </div>
        </div>
        <div class="kulakan-kpi-icon is-blue">
          <span class="material-symbols-rounded">inventory_2</span>
        </div>
      </div>

      <div class="card kulakan-kpi-card is-teal">
        <div class="kulakan-kpi-body">
          <div class="kulakan-kpi-label">Varian Perlu Kulak</div>
          <div class="kulakan-kpi-value">{{ formatNumber(summary.totals.totalVarianPerluKulak) }} <small>varian</small></div>
          <div class="kulakan-kpi-hint">
            Dari {{ formatNumber(summary.totals.totalProdukPerluKulak) }} produk
          </div>
        </div>
        <div class="kulakan-kpi-icon is-teal">
          <span class="material-symbols-rounded">category</span>
        </div>
      </div>

      <div class="card kulakan-kpi-card is-amber">
        <div class="kulakan-kpi-body">
          <div class="kulakan-kpi-label">Pesanan Terkait</div>
          <div class="kulakan-kpi-value">{{ formatNumber(summary.totals.totalPesananTerkait) }} <small>pesanan</small></div>
          <div class="kulakan-kpi-hint">
            Sudah dikulak: {{ formatNumber(summary.totals.totalSudahDikulakPcs) }} pcs
          </div>
        </div>
        <div class="kulakan-kpi-icon is-amber">
          <span class="material-symbols-rounded">receipt_long</span>
        </div>
      </div>
    </section>

    <!-- Main Panel dengan 2 Tab -->
    <section class="card kulakan-main-card">
      <div class="kulakan-main-tabs">
        <button
          type="button"
          class="kulakan-tab-btn"
          :class="{ active: activeTab === 'need' }"
          @click="activeTab = 'need'"
        >
          <span class="material-symbols-rounded">shopping_bag</span>
          <span>Perlu Kulak</span>
          <span class="kulakan-tab-badge is-blue">{{ summary.totals.totalVarianPerluKulak }}</span>
        </button>
        <button
          type="button"
          class="kulakan-tab-btn"
          :class="{ active: activeTab === 'history' }"
          @click="activeTab = 'history'"
        >
          <span class="material-symbols-rounded">history</span>
          <span>Riwayat Sudah Dikulak</span>
          <span class="kulakan-tab-badge is-slate">{{ kulakanLogsList.length }}</span>
        </button>
      </div>

      <!-- TAB 1: PERLU KULAK -->
      <div v-if="activeTab === 'need'" class="kulakan-tab-body">
        <!-- Filter Status Pills -->
        <div class="kulakan-status-pills">
          <button
            type="button"
            class="kulakan-status-pill"
            :class="{ active: statusTab === 'all' }"
            @click="statusTab = 'all'"
          >
            <span>Semua (Belum &amp; Telah Diproses)</span>
            <span class="kulakan-pill-count">{{ summary.totals.allPendingPcs }} pcs</span>
          </button>
          <button
            type="button"
            class="kulakan-status-pill is-orange"
            :class="{ active: statusTab === 'belum_diproses' }"
            @click="statusTab = 'belum_diproses'"
          >
            <span>Pesanan Belum Diproses</span>
            <span class="kulakan-pill-count">{{ summary.statusCounts.belumDiprosesPcs }} pcs</span>
          </button>
          <button
            type="button"
            class="kulakan-status-pill is-sky"
            :class="{ active: statusTab === 'telah_diproses' }"
            @click="statusTab = 'telah_diproses'"
          >
            <span>Telah Diproses</span>
            <span class="kulakan-pill-count">{{ summary.statusCounts.telahDiprosesPcs }} pcs</span>
          </button>
        </div>

        <!-- Toolbar Search / Filter / Sort / View Toggle -->
        <div class="kulakan-toolbar">
          <div class="search-box kulakan-search-wrap">
            <span class="material-symbols-rounded kulakan-search-icon">search</span>
            <input
              v-model="searchQuery"
              type="text"
              class="form-control kulakan-search-input"
              placeholder="Cari produk, warna, ukuran, pemesan, no. pesanan..."
            />
            <button
              v-if="searchQuery"
              type="button"
              class="kulakan-search-clear"
              aria-label="Hapus pencarian"
              @click="searchQuery = ''"
            >
              <span class="material-symbols-rounded">close</span>
            </button>
          </div>

          <select v-model="kategoriFilter" class="form-select kulakan-filter-select">
            <option value="">Semua Kategori</option>
            <option v-for="kat in kategoriProdukList" :key="kat.id" :value="kat.id">
              {{ kat.namaKategori }}
            </option>
          </select>

          <select v-model="produkFilter" class="form-select kulakan-filter-select kulakan-produk-select">
            <option value="">Semua Produk</option>
            <option v-for="p in filterProdukOptions" :key="p.value" :value="p.value">
              {{ p.label }}
            </option>
          </select>

          <select v-model="sortBy" class="form-select kulakan-sort-select">
            <option value="qty_desc">Urutkan: Terbanyak</option>
            <option value="name_asc">Urutkan: Nama A-Z</option>
          </select>

          <div class="kulakan-view-toggle" role="group" aria-label="Mode tampilan">
            <button
              type="button"
              class="kulakan-view-btn"
              :class="{ active: viewMode === 'orders' }"
              title="Tampilan per Pesanan"
              @click="viewMode = 'orders'"
            >
              <span class="material-symbols-rounded">receipt_long</span>
              <span>Per Pesanan</span>
            </button>
            <button
              type="button"
              class="kulakan-view-btn"
              :class="{ active: viewMode === 'grouped' }"
              title="Tampilan per Produk"
              @click="viewMode = 'grouped'"
            >
              <span class="material-symbols-rounded">view_agenda</span>
              <span>Per Produk</span>
            </button>
          </div>

          <button
            v-if="hasActiveFilter"
            type="button"
            class="btn btn-ghost btn-sm"
            @click="resetFilters"
          >
            <span class="material-symbols-rounded">restart_alt</span>
            <span>Reset</span>
          </button>
        </div>

        <!-- Loading -->
        <div v-if="loading" class="kulakan-loading">
          <span class="material-symbols-rounded kulakan-spin">progress_activity</span>
          <span>Menghitung kebutuhan kulakan dari pesanan aktif...</span>
        </div>

        <!-- Empty State -->
        <div v-else-if="summary.productGroups.length === 0" class="empty-state kulakan-empty">
          <div class="empty-icon">
            <span class="material-symbols-rounded">check_circle</span>
          </div>
          <h3>Semua Kebutuhan Kulakan Sudah Terpenuhi</h3>
          <p v-if="hasActiveFilter">
            Tidak ada data yang cocok dengan filter pencarian saat ini.
          </p>
          <p v-else>
            Tidak ada item pesanan <strong>Belum Diproses</strong> atau <strong>Telah Diproses</strong> yang belum dikulak.
          </p>
          <button
            v-if="hasActiveFilter"
            type="button"
            class="btn btn-secondary"
            style="margin-top: 12px;"
            @click="resetFilters"
          >
            Reset Filter
          </button>
        </div>

        <!-- MODE 1: PER PRODUK (ACCORDION) -->
        <div v-else-if="viewMode === 'grouped'" class="kulakan-product-list">
          <div
            v-for="pg in summary.productGroups"
            :key="pg.productKey"
            class="kulakan-product-card"
          >
            <div class="kulakan-product-header">
              <div class="kulakan-product-header-left">
                <button
                  type="button"
                  class="kulakan-product-thumb"
                  :class="{ 'is-clickable': Boolean(pg.imageUrl) }"
                  :title="pg.imageUrl ? 'Klik untuk memperbesar gambar' : 'Tidak ada gambar'"
                  @click.stop="pg.imageUrl && openLightbox(pg.imageUrl, pg.namaProduk, pg.namaKategori || '')"
                >
                  <img v-if="pg.imageUrl" :src="pg.imageUrl" :alt="pg.namaProduk" referrerpolicy="no-referrer" />
                  <span v-else class="material-symbols-rounded">inventory_2</span>
                  <span v-if="pg.imageUrl" class="kulakan-thumb-zoom">
                    <span class="material-symbols-rounded">zoom_in</span>
                  </span>
                </button>

                <button
                  type="button"
                  class="kulakan-product-toggle"
                  @click="toggleProductExpanded(pg.productKey)"
                >
                  <div class="kulakan-product-meta">
                    <div class="kulakan-product-title-line">
                      <span class="kulakan-product-name">{{ pg.namaProduk }}</span>
                      <span v-if="pg.namaKategori" class="kulakan-cat-pill">{{ pg.namaKategori }}</span>
                    </div>
                    <div class="kulakan-product-sub">
                      <span><strong>{{ pg.variantCount }}</strong> varian</span>
                      <span>•</span>
                      <span><strong>{{ pg.orderCount }}</strong> pesanan</span>
                    </div>
                  </div>
                </button>
              </div>

              <div class="kulakan-product-right">
                <span class="kulakan-total-badge">{{ pg.totalQty }} pcs</span>
                <button
                  v-if="pg.variantCount > 1"
                  type="button"
                  class="btn btn-kulakan-done btn-sm"
                  :disabled="saving"
                  @click="confirmMarkProduct(pg)"
                >
                  <span class="material-symbols-rounded">check</span>
                  <span>Kulak Produk Ini</span>
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-icon"
                  :title="isProductCollapsed(pg.productKey) ? 'Tampilkan varian' : 'Sembunyikan varian'"
                  @click="toggleProductExpanded(pg.productKey)"
                >
                  <span class="material-symbols-rounded">
                    {{ isProductCollapsed(pg.productKey) ? 'expand_more' : 'expand_less' }}
                  </span>
                </button>
              </div>
            </div>

            <div v-if="!isProductCollapsed(pg.productKey)" class="kulakan-variant-list">
              <div
                v-for="row in pg.variants"
                :key="row.rowKey"
                class="kulakan-variant-item"
              >
                <div class="kulakan-variant-main">
                  <div class="kulakan-variant-left">
                    <button
                      type="button"
                      class="kulakan-variant-thumb"
                      :class="{ 'is-clickable': Boolean(row.imageUrl) }"
                      :title="row.imageUrl ? 'Klik untuk memperbesar gambar varian' : 'Tidak ada gambar'"
                      @click.stop="row.imageUrl && openLightbox(row.imageUrl, row.namaProduk, row.variantLabel)"
                    >
                      <img v-if="row.imageUrl" :src="row.imageUrl" :alt="row.variantLabel" referrerpolicy="no-referrer" />
                      <span v-else class="material-symbols-rounded">image</span>
                      <span v-if="row.imageUrl" class="kulakan-thumb-zoom">
                        <span class="material-symbols-rounded">zoom_in</span>
                      </span>
                    </button>

                    <div
                      class="kulakan-variant-info is-clickable"
                      title="Klik untuk membuka detail"
                      @click="openDetailModal(row)"
                    >
                      <div class="kulakan-variant-pills">
                        <template v-if="row.physicalAttributes && row.physicalAttributes.length">
                          <span
                            v-for="attr in row.physicalAttributes"
                            :key="attr.name + '-' + attr.value"
                            class="kulakan-attr-pill"
                          >
                            <span class="kulakan-attr-name">{{ attr.name }}:</span>
                            <strong>{{ attr.value }}</strong>
                          </span>
                        </template>
                        <span v-else class="kulakan-attr-pill is-default">
                          <strong>Tanpa Varian / Standar</strong>
                        </span>
                      </div>

                      <div class="kulakan-variant-meta-line">
                        <span class="kulakan-meta-chip is-orders">
                          <span class="material-symbols-rounded">receipt_long</span>
                          {{ row.orderCount }} pesanan
                        </span>
                      </div>
                    </div>
                  </div>

                  <div class="kulakan-variant-actions">
                    <div class="kulakan-need-box">
                      <span class="kulakan-need-label">Perlu Kulak</span>
                      <span class="kulakan-need-qty">{{ row.totalQty }} pcs</span>
                    </div>

                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      @click="openDetailModal(row)"
                    >
                      <span class="material-symbols-rounded">open_in_new</span>
                      <span>Detail</span>
                    </button>

                    <button
                      type="button"
                      class="btn btn-kulakan-done btn-sm"
                      :disabled="saving"
                      @click="confirmMarkVariant(row)"
                    >
                      <span class="material-symbols-rounded">check_circle</span>
                      <span>Sudah Dikulak</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- MODE 2: PER PESANAN -->
        <div v-else class="kulakan-order-list">
          <div
            v-for="og in summary.orderGroups"
            :key="og.orderKey"
            class="kulakan-order-card"
          >
            <div class="kulakan-order-header">
              <div class="kulakan-order-header-left">
                <div class="kulakan-order-avatar" aria-hidden="true">
                  <span class="material-symbols-rounded">receipt_long</span>
                </div>

                <button
                  type="button"
                  class="kulakan-product-toggle"
                  @click="toggleOrderExpanded(og.orderKey)"
                >
                  <div class="kulakan-product-meta">
                    <div class="kulakan-product-title-line">
                      <span class="kulakan-order-buyer-name">{{ og.namaPemesan }}</span>
                      <span
                        class="kulakan-order-status-badge"
                        :class="og.statusBucket === 'belum_diproses' ? 'is-belum' : 'is-telah'"
                      >
                        {{ og.namaStatusShopee }}
                      </span>
                    </div>
                    <div class="kulakan-order-sub-line">
                      <template v-if="og.orderSn">
                        <code>{{ og.orderSn }}</code>
                        <button
                          type="button"
                          class="kulakan-copy-sn-btn"
                          title="Salin No. Pesanan"
                          @click.stop="copyOrderSn(og.orderSn)"
                        >
                          <span class="material-symbols-rounded">content_copy</span>
                        </button>
                        <span>•</span>
                      </template>
                      <span><strong>{{ og.itemCount }}</strong> item</span>
                    </div>
                  </div>
                </button>
              </div>

              <div class="kulakan-product-right">
                <span class="kulakan-total-badge">{{ og.totalQty }} pcs</span>
                <button
                  type="button"
                  class="btn btn-kulakan-done btn-sm"
                  :disabled="saving"
                  @click="confirmMarkOrder(og)"
                >
                  <span class="material-symbols-rounded">check_circle</span>
                  <span>{{ og.itemCount > 1 ? 'Kulak Pesanan Ini' : 'Sudah Dikulak' }}</span>
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-icon"
                  :title="isOrderCollapsed(og.orderKey) ? 'Tampilkan item pesanan' : 'Sembunyikan item pesanan'"
                  @click="toggleOrderExpanded(og.orderKey)"
                >
                  <span class="material-symbols-rounded">
                    {{ isOrderCollapsed(og.orderKey) ? 'expand_more' : 'expand_less' }}
                  </span>
                </button>
              </div>
            </div>

            <div v-if="!isOrderCollapsed(og.orderKey)" class="kulakan-variant-list">
              <div
                v-for="item in og.items"
                :key="og.orderKey + '::' + item.rowKey"
                class="kulakan-variant-item"
              >
                <div class="kulakan-variant-main">
                  <div class="kulakan-variant-left">
                    <button
                      type="button"
                      class="kulakan-variant-thumb"
                      :class="{ 'is-clickable': Boolean(item.imageUrl) }"
                      :title="item.imageUrl ? 'Klik untuk memperbesar gambar' : 'Tidak ada gambar'"
                      @click.stop="item.imageUrl && openLightbox(item.imageUrl, item.namaProduk, item.variantLabel)"
                    >
                      <img v-if="item.imageUrl" :src="item.imageUrl" :alt="item.namaProduk" referrerpolicy="no-referrer" />
                      <span v-else class="material-symbols-rounded">inventory_2</span>
                      <span v-if="item.imageUrl" class="kulakan-thumb-zoom">
                        <span class="material-symbols-rounded">zoom_in</span>
                      </span>
                    </button>

                    <div
                      class="kulakan-variant-info is-clickable"
                      title="Klik untuk lihat detail kebutuhan varian ini"
                      @click="openDetailModalByKey(item.rowKey)"
                    >
                      <div class="kulakan-order-item-prod-line">
                        <span>{{ item.namaProduk }}</span>
                        <span v-if="item.namaKategori" class="kulakan-cat-pill">{{ item.namaKategori }}</span>
                      </div>

                      <div class="kulakan-variant-pills">
                        <template v-if="item.physicalAttributes && item.physicalAttributes.length">
                          <span
                            v-for="attr in item.physicalAttributes"
                            :key="attr.name + '-' + attr.value"
                            class="kulakan-attr-pill"
                          >
                            <span class="kulakan-attr-name">{{ attr.name }}:</span>
                            <strong>{{ attr.value }}</strong>
                          </span>
                        </template>
                        <span v-else class="kulakan-attr-pill is-default">
                          <strong>Tanpa Varian / Standar</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div class="kulakan-variant-actions">
                    <div class="kulakan-need-box">
                      <span class="kulakan-need-label">Perlu Kulak</span>
                      <span class="kulakan-need-qty">{{ item.qty }} pcs</span>
                    </div>

                    <button
                      v-if="og.itemCount > 1"
                      type="button"
                      class="btn btn-kulakan-done btn-sm"
                      :disabled="saving"
                      @click="confirmMarkOrderLine(og, item)"
                    >
                      <span class="material-symbols-rounded">check_circle</span>
                      <span>Sudah Dikulak</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 2: RIWAYAT SUDAH DIKULAK -->
      <div v-else class="kulakan-tab-body">
        <!-- Filter Status Pills Riwayat -->
        <div v-if="kulakanLogsList.length" class="kulakan-status-pills">
          <button
            type="button"
            class="kulakan-status-pill"
            :class="{ active: historyStatusTab === 'all' }"
            @click="historyStatusTab = 'all'"
          >
            <span>Semua (Belum &amp; Telah Diproses)</span>
            <span class="kulakan-pill-count">{{ historyStatusCounts.allPcs }} pcs</span>
          </button>
          <button
            type="button"
            class="kulakan-status-pill is-orange"
            :class="{ active: historyStatusTab === 'belum_diproses' }"
            @click="historyStatusTab = 'belum_diproses'"
          >
            <span>Pesanan Belum Diproses</span>
            <span class="kulakan-pill-count">{{ historyStatusCounts.belumPcs }} pcs</span>
          </button>
          <button
            type="button"
            class="kulakan-status-pill is-sky"
            :class="{ active: historyStatusTab === 'telah_diproses' }"
            @click="historyStatusTab = 'telah_diproses'"
          >
            <span>Telah Diproses</span>
            <span class="kulakan-pill-count">{{ historyStatusCounts.telahPcs }} pcs</span>
          </button>
        </div>

        <!-- Toolbar Search / Filter / Sort Riwayat -->
        <div v-if="kulakanLogsList.length" class="kulakan-toolbar">
          <div class="search-box kulakan-search-wrap">
            <span class="material-symbols-rounded kulakan-search-icon">search</span>
            <input
              v-model="historySearchQuery"
              type="text"
              class="form-control kulakan-search-input"
              placeholder="Cari produk, varian, pemesan, no. pesanan, pencatat..."
            />
            <button
              v-if="historySearchQuery"
              type="button"
              class="kulakan-search-clear"
              aria-label="Hapus pencarian riwayat"
              @click="historySearchQuery = ''"
            >
              <span class="material-symbols-rounded">close</span>
            </button>
          </div>

          <select v-model="historyKategoriFilter" class="form-select kulakan-filter-select">
            <option value="">Semua Kategori</option>
            <option v-for="kat in kategoriProdukList" :key="kat.id" :value="kat.id">
              {{ kat.namaKategori }}
            </option>
          </select>

          <select v-model="historyProdukFilter" class="form-select kulakan-filter-select kulakan-produk-select">
            <option value="">Semua Produk</option>
            <option v-for="p in historyProdukOptions" :key="p.value" :value="p.value">
              {{ p.label }}
            </option>
          </select>

          <select v-model="historySortBy" class="form-select kulakan-sort-select">
            <option value="newest">Urutkan: Terbaru</option>
            <option value="oldest">Urutkan: Terlama</option>
            <option value="qty_desc">Urutkan: Qty Terbanyak</option>
            <option value="name_asc">Urutkan: Nama A-Z</option>
          </select>

          <button
            v-if="hasActiveHistoryFilter"
            type="button"
            class="btn btn-ghost btn-sm"
            @click="resetHistoryFilters"
          >
            <span class="material-symbols-rounded">restart_alt</span>
            <span>Reset</span>
          </button>
        </div>

        <div v-if="!kulakanLogsList.length" class="empty-state kulakan-empty">
          <div class="empty-icon">
            <span class="material-symbols-rounded">history</span>
          </div>
          <h3>Belum Ada Riwayat Kulakan</h3>
          <p>Klik tombol <strong>Sudah Dikulak</strong> pada varian atau produk untuk mulai mencatat riwayat restock.</p>
        </div>

        <div v-else-if="!filteredHistoryLogs.length" class="empty-state kulakan-empty">
          <div class="empty-icon">
            <span class="material-symbols-rounded">search_off</span>
          </div>
          <h3>Riwayat Tidak Ditemukan</h3>
          <p>Tidak ada riwayat kulakan yang cocok dengan filter pencarian saat ini.</p>
          <button
            type="button"
            class="btn btn-secondary"
            style="margin-top: 12px;"
            @click="resetHistoryFilters"
          >
            Reset Filter
          </button>
        </div>

        <div v-else class="kulakan-history-list">
          <div
            v-for="log in filteredHistoryLogs"
            :key="log.id"
            class="kulakan-history-card"
          >
            <div class="kulakan-history-header">
              <div class="kulakan-history-info">
                <div class="kulakan-history-title-row">
                  <span class="kulakan-history-type" :class="'is-' + (log.type || 'variant')">
                    {{ getHistoryTypeLabel(log.type) }}
                  </span>
                  <strong class="kulakan-history-label">{{ log.label }}</strong>
                  <span v-if="log.isLocal" class="kulakan-local-pill">Lokal</span>
                </div>
                <div class="kulakan-history-meta">
                  <span>{{ formatDateTime(log.createdAtMs) }}</span>
                  <span>•</span>
                  <span>Oleh: {{ log.createdByName || 'Superadmin' }}</span>
                  <span>•</span>
                  <span><strong>{{ log.totalQty }} pcs</strong> ({{ log.totalOrders }} pesanan / {{ log.totalItems }} item)</span>
                </div>
              </div>

              <div class="kulakan-history-actions">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  @click="toggleHistoryExpanded(log.id)"
                >
                  <span class="material-symbols-rounded">
                    {{ isHistoryExpanded(log.id) ? 'expand_less' : 'expand_more' }}
                  </span>
                  <span>{{ isHistoryExpanded(log.id) ? 'Tutup' : 'Rincian' }}</span>
                </button>
                <button
                  type="button"
                  class="btn btn-kulakan-undo btn-sm"
                  :disabled="saving"
                  @click="confirmUndoLog(log)"
                >
                  <span class="material-symbols-rounded">undo</span>
                  <span>Batalkan</span>
                </button>
              </div>
            </div>

            <div v-if="isHistoryExpanded(log.id)" class="kulakan-history-items">
              <div
                v-for="(it, idx) in (log.items || [])"
                :key="it.key + '_' + idx"
                class="kulakan-history-item-row"
              >
                <div class="kulakan-history-item-left">
                  <strong>{{ it.namaProduk }}</strong>
                  <span class="kulakan-history-item-var">{{ it.variantLabel }}</span>
                  <span class="kulakan-history-item-buyer">
                    — {{ it.namaPemesan }}
                    <template v-if="it.orderSn">({{ it.orderSn }})</template>
                  </span>
                </div>
                <span class="kulakan-order-qty">{{ it.qty }} pcs</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- MODAL DETAIL KULAKAN (RAMPING & FOKUS) -->
    <div
      v-if="activeDetailRow"
      class="modal-overlay kulakan-modal-overlay"
      role="dialog"
      aria-modal="true"
      @click.self="closeDetailModal"
    >
      <div class="modal-card kulakan-detail-modal">
        <div class="modal-header kulakan-detail-modal-header">
          <div style="min-width: 0;">
            <h3 class="modal-title">Detail Kebutuhan Kulakan</h3>
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-icon"
            aria-label="Tutup modal detail"
            @click="closeDetailModal"
          >
            <span class="material-symbols-rounded">close</span>
          </button>
        </div>

        <div class="modal-body kulakan-detail-body">
          <!-- Ringkasan Barang & Varian (Horizontal, Rapi, Tanpa Ruang Kosong) -->
          <div class="kulakan-detail-hero">
            <div class="kulakan-detail-media">
              <button
                type="button"
                class="kulakan-detail-main-img"
                :class="{ 'is-clickable': Boolean(activeDetailDisplayImage) }"
                :title="activeDetailDisplayImage ? 'Klik untuk memperbesar foto' : 'Tidak ada gambar'"
                @click="activeDetailDisplayImage && openLightbox(activeDetailDisplayImage, activeDetailRow.namaProduk, activeDetailRow.variantLabel)"
              >
                <img
                  v-if="activeDetailDisplayImage"
                  :src="activeDetailDisplayImage"
                  :alt="activeDetailRow.namaProduk"
                  referrerpolicy="no-referrer"
                />
                <span v-else class="material-symbols-rounded">inventory_2</span>
                <span v-if="activeDetailDisplayImage" class="kulakan-detail-img-badge">
                  <span class="material-symbols-rounded">zoom_in</span>
                  <span>Perbesar</span>
                </span>
              </button>

              <div
                v-if="detailGalleryImages.length > 1"
                class="kulakan-detail-thumb-strip"
              >
                <button
                  v-for="(imgUrl, iIdx) in detailGalleryImages"
                  :key="imgUrl + '_' + iIdx"
                  type="button"
                  class="kulakan-detail-mini-thumb"
                  :class="{ active: activeDetailDisplayImage === imgUrl }"
                  @click="detailSelectedImage = imgUrl"
                >
                  <img :src="imgUrl" :alt="'Foto ' + (iIdx + 1)" referrerpolicy="no-referrer" />
                </button>
              </div>
            </div>

            <div class="kulakan-detail-hero-info">
              <div v-if="activeDetailRow.namaKategori" class="kulakan-detail-badges">
                <span class="kulakan-cat-pill">{{ activeDetailRow.namaKategori }}</span>
              </div>
              <h4 class="kulakan-detail-product-name">{{ activeDetailRow.namaProduk }}</h4>

              <div class="kulakan-variant-pills" style="margin-top: 8px;">
                <template v-if="activeDetailRow.physicalAttributes && activeDetailRow.physicalAttributes.length">
                  <span
                    v-for="attr in activeDetailRow.physicalAttributes"
                    :key="attr.name + '-' + attr.value"
                    class="kulakan-attr-pill is-large"
                  >
                    <span class="kulakan-attr-name">{{ attr.name }}:</span>
                    <strong>{{ attr.value }}</strong>
                  </span>
                </template>
                <span v-else class="kulakan-attr-pill is-large is-default">
                  <strong>Tanpa Varian / Standar</strong>
                </span>
              </div>

              <div class="kulakan-detail-status-strip">
                <span class="kulakan-detail-status-chip is-belum">
                  Belum Diproses: <strong>{{ activeDetailRow.belumDiprosesQty }} pcs</strong>
                </span>
                <span class="kulakan-detail-status-chip is-telah">
                  Telah Diproses: <strong>{{ activeDetailRow.telahDiprosesQty }} pcs</strong>
                </span>
              </div>
            </div>

            <div class="kulakan-detail-total-box">
              <span class="kulakan-detail-total-label">Perlu Kulak</span>
              <span class="kulakan-detail-total-qty">{{ activeDetailRow.totalQty }} pcs</span>
              <span class="kulakan-detail-total-sub">{{ activeDetailRow.orderCount }} pesanan</span>
            </div>
          </div>

          <!-- Daftar Pesanan Terkait (Ringkas & Bersih) -->
          <div class="kulakan-detail-section">
            <div class="kulakan-detail-section-header">
              <h5>
                <span class="material-symbols-rounded">receipt_long</span>
                Daftar Pesanan Terkait ({{ activeDetailRow.orderEntries.length }})
              </h5>
            </div>

            <div class="kulakan-detail-order-list">
              <div
                v-for="entry in activeDetailRow.orderEntries"
                :key="entry.key"
                class="kulakan-detail-order-row"
              >
                <div class="kulakan-detail-order-left">
                  <div class="kulakan-detail-buyer-line">
                    <strong class="kulakan-detail-buyer-name">{{ entry.namaPemesan }}</strong>
                    <span
                      class="kulakan-order-status-badge"
                      :class="entry.statusBucket === 'belum_diproses' ? 'is-belum' : 'is-telah'"
                    >
                      {{ entry.namaStatusShopee }}
                    </span>
                  </div>

                  <div v-if="entry.orderSn" class="kulakan-detail-sn-line">
                    <code>{{ entry.orderSn }}</code>
                    <button
                      type="button"
                      class="kulakan-copy-sn-btn"
                      title="Salin No. Pesanan"
                      @click="copyOrderSn(entry.orderSn)"
                    >
                      <span class="material-symbols-rounded">content_copy</span>
                    </button>
                  </div>
                </div>

                <div class="kulakan-detail-order-right">
                  <span class="kulakan-detail-qty-pill">{{ entry.qty }} pcs</span>
                  <button
                    type="button"
                    class="btn btn-kulakan-done btn-sm"
                    :disabled="saving"
                    @click="confirmMarkSingleOrderItem(activeDetailRow, entry)"
                  >
                    <span class="material-symbols-rounded">check</span>
                    <span>Sudah Dikulak</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="modal-footer kulakan-detail-footer">
          <div class="kulakan-detail-footer-right">
            <button type="button" class="btn btn-ghost" @click="closeDetailModal">
              Tutup
            </button>
            <button
              type="button"
              class="btn btn-kulakan-done"
              :disabled="saving"
              @click="confirmMarkVariant(activeDetailRow)"
            >
              <span class="material-symbols-rounded">check_circle</span>
              <span>Sudah Dikulak Semua ({{ activeDetailRow.totalQty }} pcs)</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- LIGHTBOX PREVIEW GAMBAR BESAR -->
    <div
      v-if="lightboxImage.visible"
      class="kulakan-lightbox-overlay"
      role="dialog"
      aria-modal="true"
      @click.self="closeLightbox"
    >
      <div class="kulakan-lightbox-card">
        <div class="kulakan-lightbox-header">
          <div style="min-width: 0;">
            <div class="kulakan-lightbox-title">{{ lightboxImage.title }}</div>
            <div v-if="lightboxImage.subtitle" class="kulakan-lightbox-sub">{{ lightboxImage.subtitle }}</div>
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-icon"
            aria-label="Tutup gambar"
            @click="closeLightbox"
          >
            <span class="material-symbols-rounded">close</span>
          </button>
        </div>
        <div class="kulakan-lightbox-body">
          <img
            :src="lightboxImage.url"
            :alt="lightboxImage.title"
            referrerpolicy="no-referrer"
            class="kulakan-lightbox-img"
          />
        </div>
      </div>
    </div>
    <!-- Notepad Kulakan Modal (berbagi koleksi notepads dengan Pesanan) -->
    <pesanan-notepad-modal
      :visible="notepadOpen"
      @close="notepadOpen = false"
      @notify="$emit('toast', $event)"
    ></pesanan-notepad-modal>
  </div>
</template>

<script>
import { ZcpKulakanService } from '../services/kulakanService.js';
import PesananNotepadModal from './PesananNotepadModal.vue';

export default {
  name: 'KulakanView',
  components: {
    PesananNotepadModal
  },
  props: {
    pesananList: { type: Array, default: function () { return []; } },
    produkList: { type: Array, default: function () { return []; } },
    kategoriProdukList: { type: Array, default: function () { return []; } },
    statusShopeeList: { type: Array, default: function () { return []; } },
    kulakanLogsList: { type: Array, default: function () { return []; } },
    loading: { type: Boolean, default: false },
    saving: { type: Boolean, default: false },
    storageMode: { type: String, default: 'cloud' }
  },
  emits: ['mark-kulakan', 'delete-kulakan-log', 'toast', 'confirm'],
  data: function () {
    return {
      activeTab: 'need',
      statusTab: 'all',
      searchQuery: '',
      kategoriFilter: '',
      produkFilter: '',
      sortBy: 'qty_desc',
      viewMode: 'orders',
      historyStatusTab: 'all',
      historySearchQuery: '',
      historyKategoriFilter: '',
      historyProdukFilter: '',
      historySortBy: 'newest',
      collapsedProducts: {},
      collapsedOrders: {},
      expandedHistories: {},
      detailModalRowKey: '',
      detailSelectedImage: '',
      notepadOpen: false,
      lightboxImage: {
        visible: false,
        url: '',
        title: '',
        subtitle: ''
      }
    };
  },
  computed: {
    summary: function () {
      return ZcpKulakanService.buildKulakanSummary(
        this.pesananList,
        this.produkList,
        this.statusShopeeList,
        this.kulakanLogsList,
        {
          statusTab: this.statusTab,
          kategori: this.kategoriFilter,
          produk: this.produkFilter,
          search: this.searchQuery,
          sortBy: this.sortBy
        }
      );
    },
    activeDetailRow: function () {
      if (!this.detailModalRowKey) return null;
      var rows = this.summary.flatRows || [];
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].rowKey === this.detailModalRowKey) return rows[i];
      }
      return null;
    },
    activeDetailDisplayImage: function () {
      if (!this.activeDetailRow) return '';
      return this.detailSelectedImage || this.activeDetailRow.imageUrl || '';
    },
    detailGalleryImages: function () {
      if (!this.activeDetailRow || !Array.isArray(this.activeDetailRow.productImages)) {
        return [];
      }
      return this.activeDetailRow.productImages.slice(0, 4);
    },
    filterProdukOptions: function () {
      var seen = {};
      var opts = [];
      (this.produkList || []).forEach(function (p) {
        if (!p || !p.namaProduk) return;
        var val = p.id || p.namaProduk;
        if (seen[val]) return;
        seen[val] = true;
        opts.push({ value: val, label: p.namaProduk });
      });
      opts.sort(function (a, b) {
        return a.label.localeCompare(b.label, 'id');
      });
      return opts;
    },
    hasActiveFilter: function () {
      return Boolean(
        this.statusTab !== 'all' ||
          this.kategoriFilter ||
          this.produkFilter ||
          String(this.searchQuery || '').trim()
      );
    },
    historyProdukLookup: function () {
      var byId = {};
      var byName = {};
      (this.produkList || []).forEach(function (p) {
        if (!p) return;
        if (p.id) byId[String(p.id)] = p;
        var nm = String(p.namaProduk || '').trim().toLowerCase();
        if (nm && !byName[nm]) byName[nm] = p;
      });
      return { byId: byId, byName: byName };
    },
    historyProdukOptions: function () {
      var seen = {};
      var opts = [];
      (this.filterProdukOptions || []).forEach(function (o) {
        var key = String(o.label || '').trim().toLowerCase();
        if (!key || seen[key]) return;
        seen[key] = true;
        opts.push(o);
      });
      (this.kulakanLogsList || []).forEach(function (log) {
        ((log && log.items) || []).forEach(function (it) {
          var nm = String((it && it.namaProduk) || '').trim();
          var key = nm.toLowerCase();
          if (!nm || seen[key]) return;
          seen[key] = true;
          opts.push({ value: (it && it.produkId) || nm, label: nm });
        });
      });
      opts.sort(function (a, b) {
        return a.label.localeCompare(b.label, 'id');
      });
      return opts;
    },
    historyStatusCounts: function () {
      var allPcs = 0;
      var belumPcs = 0;
      var telahPcs = 0;
      (this.kulakanLogsList || []).forEach(function (log) {
        var items = (log && Array.isArray(log.items)) ? log.items : [];
        if (!items.length) {
          allPcs += Number((log && log.totalQty) || 0);
          return;
        }
        items.forEach(function (it) {
          var q = Number((it && it.qty) || 0);
          allPcs += q;
          if (it && it.statusBucket === 'belum_diproses') belumPcs += q;
          else if (it && it.statusBucket === 'telah_diproses') telahPcs += q;
        });
      });
      return { allPcs: allPcs, belumPcs: belumPcs, telahPcs: telahPcs };
    },
    hasActiveHistoryFilter: function () {
      return Boolean(
        this.historyStatusTab !== 'all' ||
          this.historyKategoriFilter ||
          this.historyProdukFilter ||
          String(this.historySearchQuery || '').trim()
      );
    },
    filteredHistoryLogs: function () {
      var logs = Array.isArray(this.kulakanLogsList) ? this.kulakanLogsList.slice() : [];
      var statusF = this.historyStatusTab;
      var katF = String(this.historyKategoriFilter || '').trim();
      var prodF = String(this.historyProdukFilter || '').trim();
      var q = String(this.historySearchQuery || '').trim().toLowerCase();
      var sortBy = this.historySortBy;
      var lookup = this.historyProdukLookup;
      var self = this;

      var selectedProdObj = prodF && lookup.byId[prodF] ? lookup.byId[prodF] : null;
      var selectedProdNameLow = selectedProdObj
        ? String(selectedProdObj.namaProduk || '').trim().toLowerCase()
        : prodF.toLowerCase();

      var filtered = logs.filter(function (log) {
        if (!log) return false;
        var items = Array.isArray(log.items) ? log.items : [];

        if (statusF !== 'all') {
          var hasStatus = items.some(function (it) {
            return it && it.statusBucket === statusF;
          });
          if (!hasStatus) return false;
        }

        if (katF) {
          var hasKat = items.some(function (it) {
            if (!it) return false;
            var nmLow = String(it.namaProduk || '').trim().toLowerCase();
            var prod =
              (it.produkId && lookup.byId[String(it.produkId)]) ||
              (nmLow && lookup.byName[nmLow]) ||
              null;
            var itemKatId = String(it.kategoriId || (prod && prod.kategoriId) || '').trim();
            var itemKatName = String(it.namaKategori || (prod && prod.namaKategori) || '').trim().toLowerCase();
            return itemKatId === katF || itemKatName === katF.toLowerCase();
          });
          if (!hasKat) return false;
        }

        if (prodF) {
          var hasProd = items.some(function (it) {
            if (!it) return false;
            var nmLow = String(it.namaProduk || '').trim().toLowerCase();
            return String(it.produkId || '').trim() === prodF || (selectedProdNameLow && nmLow === selectedProdNameLow);
          });
          if (!hasProd) return false;
        }

        if (q) {
          var hay = [
            log.label,
            log.createdByName,
            self.getHistoryTypeLabel(log.type)
          ];
          items.forEach(function (it) {
            if (!it) return;
            var nmLow = String(it.namaProduk || '').trim().toLowerCase();
            var prod =
              (it.produkId && lookup.byId[String(it.produkId)]) ||
              (nmLow && lookup.byName[nmLow]) ||
              null;
            hay.push(it.namaProduk);
            hay.push(it.variantLabel);
            hay.push(it.namaPemesan);
            hay.push(it.orderSn);
            hay.push(it.namaStatusShopee);
            hay.push(it.namaKategori || (prod && prod.namaKategori) || '');
          });
          if (hay.filter(Boolean).join(' ').toLowerCase().indexOf(q) === -1) {
            return false;
          }
        }

        return true;
      });

      filtered.sort(function (a, b) {
        if (sortBy === 'oldest') {
          return (Number(a.createdAtMs) || 0) - (Number(b.createdAtMs) || 0);
        }
        if (sortBy === 'qty_desc') {
          return (Number(b.totalQty) || 0) - (Number(a.totalQty) || 0);
        }
        if (sortBy === 'name_asc') {
          return String(a.label || '').localeCompare(String(b.label || ''), 'id');
        }
        return (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0);
      });

      return filtered;
    }
  },
  watch: {
    activeDetailRow: function (val) {
      if (this.detailModalRowKey && !val) {
        this.detailModalRowKey = '';
        this.detailSelectedImage = '';
      }
    }
  },
  mounted: function () {
    window.addEventListener('keydown', this.handleKeydown);
  },
  beforeUnmount: function () {
    window.removeEventListener('keydown', this.handleKeydown);
  },
  methods: {
    handleKeydown: function (e) {
      if (e.key !== 'Escape') return;
      if (this.lightboxImage.visible) {
        this.closeLightbox();
        return;
      }
      if (this.detailModalRowKey) {
        this.closeDetailModal();
      }
    },
    formatNumber: function (num) {
      return (Number(num) || 0).toLocaleString('id-ID');
    },
    formatDateTime: function (ms) {
      if (!ms) return '-';
      return new Date(ms).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    },
    getHistoryTypeLabel: function (type) {
      if (type === 'bulk_all') return 'Semua Pesanan';
      if (type === 'product') return 'Per Produk';
      if (type === 'order') return 'Per Pesanan';
      if (type === 'item') return 'Per Item';
      return 'Per Varian';
    },
    isProductCollapsed: function (productKey) {
      return Boolean(this.collapsedProducts[productKey]);
    },
    toggleProductExpanded: function (productKey) {
      this.collapsedProducts = Object.assign({}, this.collapsedProducts, {
        [productKey]: !this.collapsedProducts[productKey]
      });
    },
    isOrderCollapsed: function (orderKey) {
      return Boolean(this.collapsedOrders[orderKey]);
    },
    toggleOrderExpanded: function (orderKey) {
      this.collapsedOrders = Object.assign({}, this.collapsedOrders, {
        [orderKey]: !this.collapsedOrders[orderKey]
      });
    },
    isHistoryExpanded: function (logId) {
      return Boolean(this.expandedHistories[logId]);
    },
    toggleHistoryExpanded: function (logId) {
      this.expandedHistories = Object.assign({}, this.expandedHistories, {
        [logId]: !this.expandedHistories[logId]
      });
    },
    openDetailModal: function (row) {
      if (!row || !row.rowKey) return;
      this.detailModalRowKey = row.rowKey;
      this.detailSelectedImage = row.imageUrl || '';
    },
    openDetailModalByKey: function (rowKey) {
      if (!rowKey) return;
      var rows = this.summary.flatRows || [];
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].rowKey === rowKey) {
          this.openDetailModal(rows[i]);
          return;
        }
      }
    },
    closeDetailModal: function () {
      this.detailModalRowKey = '';
      this.detailSelectedImage = '';
    },
    openLightbox: function (url, title, subtitle) {
      if (!url) return;
      this.lightboxImage = {
        visible: true,
        url: url,
        title: title || 'Gambar Produk',
        subtitle: subtitle || ''
      };
    },
    closeLightbox: function () {
      this.lightboxImage = {
        visible: false,
        url: '',
        title: '',
        subtitle: ''
      };
    },
    resetFilters: function () {
      this.statusTab = 'all';
      this.kategoriFilter = '';
      this.produkFilter = '';
      this.searchQuery = '';
    },
    resetHistoryFilters: function () {
      this.historyStatusTab = 'all';
      this.historyKategoriFilter = '';
      this.historyProdukFilter = '';
      this.historySearchQuery = '';
    },
    confirmMarkVariant: function (row) {
      var self = this;
      var items = (row.orderEntries || []).map(function (e) {
        return {
          key: e.key,
          orderId: e.orderId,
          orderSn: e.orderSn,
          namaPemesan: e.namaPemesan,
          namaProduk: row.namaProduk,
          variantLabel: row.variantLabel,
          statusBucket: e.statusBucket,
          namaStatusShopee: e.namaStatusShopee,
          qty: e.qty
        };
      });
      this.$emit('confirm', {
        title: 'Tandai Sudah Dikulak?',
        message:
          'Tandai ' +
          row.namaProduk +
          ' (' +
          row.variantLabel +
          ') sebanyak ' +
          row.totalQty +
          ' pcs dari ' +
          row.orderCount +
          ' pesanan sebagai Sudah Dikulak?',
        variant: 'success',
        confirmText: 'Ya, Sudah Dikulak',
        cancelText: 'Batal',
        onConfirm: function () {
          self.$emit('mark-kulakan', {
            type: 'variant',
            label: row.namaProduk + ' — ' + row.variantLabel,
            items: items
          });
        }
      });
    },
    confirmMarkProduct: function (pg) {
      var self = this;
      var items = [];
      (pg.variants || []).forEach(function (row) {
        (row.orderEntries || []).forEach(function (e) {
          items.push({
            key: e.key,
            orderId: e.orderId,
            orderSn: e.orderSn,
            namaPemesan: e.namaPemesan,
            namaProduk: pg.namaProduk,
            variantLabel: row.variantLabel,
            statusBucket: e.statusBucket,
            namaStatusShopee: e.namaStatusShopee,
            qty: e.qty
          });
        });
      });
      this.$emit('confirm', {
        title: 'Tandai Semua Varian Produk Sudah Dikulak?',
        message:
          'Tandai seluruh ' +
          pg.variantCount +
          ' varian dari produk ' +
          pg.namaProduk +
          ' (total ' +
          pg.totalQty +
          ' pcs dari ' +
          pg.orderCount +
          ' pesanan) sebagai Sudah Dikulak?',
        variant: 'success',
        confirmText: 'Ya, Kulak Produk Ini',
        cancelText: 'Batal',
        onConfirm: function () {
          self.$emit('mark-kulakan', {
            type: 'product',
            label: 'Semua Varian — ' + pg.namaProduk,
            items: items
          });
        }
      });
    },
    confirmMarkOrder: function (og) {
      var self = this;
      var items = Array.isArray(og.allRawEntries) ? og.allRawEntries : [];
      if (!items.length) return;
      this.$emit('confirm', {
        title: 'Tandai Pesanan Sudah Dikulak?',
        message:
          'Tandai seluruh item pada pesanan ' +
          og.namaPemesan +
          (og.orderSn ? ' (' + og.orderSn + ')' : '') +
          ' sebanyak ' +
          og.totalQty +
          ' pcs (' +
          og.itemCount +
          ' item) sebagai Sudah Dikulak?',
        variant: 'success',
        confirmText: og.itemCount > 1 ? 'Ya, Kulak Pesanan Ini' : 'Ya, Sudah Dikulak',
        cancelText: 'Batal',
        onConfirm: function () {
          self.$emit('mark-kulakan', {
            type: 'order',
            label: 'Pesanan ' + og.namaPemesan + (og.orderSn ? ' (' + og.orderSn + ')' : ''),
            items: items
          });
        }
      });
    },
    confirmMarkOrderLine: function (og, item) {
      var self = this;
      var items = Array.isArray(item.rawEntries) ? item.rawEntries : [];
      if (!items.length) return;
      this.$emit('confirm', {
        title: 'Tandai Item Pesanan Sudah Dikulak?',
        message:
          'Tandai pesanan ' +
          og.namaPemesan +
          ' — ' +
          item.namaProduk +
          ' (' +
          item.variantLabel +
          ') sebanyak ' +
          item.qty +
          ' pcs sebagai Sudah Dikulak?',
        variant: 'success',
        confirmText: 'Ya, Sudah Dikulak',
        cancelText: 'Batal',
        onConfirm: function () {
          self.$emit('mark-kulakan', {
            type: 'item',
            label: og.namaPemesan + ' — ' + item.namaProduk + ' (' + item.variantShortLabel + ')',
            items: items
          });
        }
      });
    },
    confirmMarkSingleOrderItem: function (row, entry) {
      var self = this;
      this.$emit('confirm', {
        title: 'Tandai Item Pesanan Sudah Dikulak?',
        message:
          'Tandai pesanan ' +
          entry.namaPemesan +
          ' — ' +
          row.namaProduk +
          ' (' +
          row.variantLabel +
          ') sebanyak ' +
          entry.qty +
          ' pcs sebagai Sudah Dikulak?',
        variant: 'success',
        confirmText: 'Ya, Sudah Dikulak',
        cancelText: 'Batal',
        onConfirm: function () {
          self.$emit('mark-kulakan', {
            type: 'item',
            label: entry.namaPemesan + ' — ' + row.namaProduk + ' (' + row.variantShortLabel + ')',
            items: [
              {
                key: entry.key,
                orderId: entry.orderId,
                orderSn: entry.orderSn,
                namaPemesan: entry.namaPemesan,
                namaProduk: row.namaProduk,
                variantLabel: row.variantLabel,
                statusBucket: entry.statusBucket,
                namaStatusShopee: entry.namaStatusShopee,
                qty: entry.qty
              }
            ]
          });
        }
      });
    },
    confirmMarkAll: function () {
      var self = this;
      var items = this.summary.allPendingOrderItems || [];
      if (!items.length) return;
      var t = this.summary.totals;
      this.$emit('confirm', {
        title: 'Anggap Semua Pesanan Sudah Dikulak?',
        message:
          'Semua pesanan berstatus Pesanan Belum Diproses & Telah Diproses saat ini (' +
          t.allPendingOrders +
          ' pesanan • ' +
          t.allPendingPcs +
          ' pcs • ' +
          t.allPendingItemsCount +
          ' item) akan ditandai sebagai Sudah Dikulak. Anda tetap bisa membatalkannya kapan saja lewat tab Riwayat Sudah Dikulak.',
        variant: 'primary',
        confirmText: 'Ya, Tandai Semua',
        cancelText: 'Batal',
        onConfirm: function () {
          self.$emit('mark-kulakan', {
            type: 'bulk_all',
            label: 'Anggap Semua Pesanan Aktif Sudah Dikulak',
            items: items
          });
        }
      });
    },
    confirmUndoLog: function (log) {
      var self = this;
      this.$emit('confirm', {
        title: 'Batalkan Riwayat Kulakan?',
        message:
          'Riwayat ' +
          log.label +
          ' (' +
          log.totalQty +
          ' pcs) akan dibatalkan sehingga item pesanan terkait kembali muncul di daftar Perlu Kulak.',
        variant: 'danger',
        confirmText: 'Ya, Batalkan',
        cancelText: 'Tutup',
        onConfirm: function () {
          self.$emit('delete-kulakan-log', log);
        }
      });
    },
    copyTextToClipboard: async function (text, successMsg) {
      try {
        await navigator.clipboard.writeText(text);
        this.$emit('toast', { type: 'success', message: successMsg });
      } catch (e) {
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          this.$emit('toast', { type: 'success', message: successMsg });
        } catch (err2) {
          this.$emit('toast', { type: 'error', message: 'Gagal menyalin teks ke clipboard.' });
        }
      }
    },
    copyOrderSn: function (sn) {
      this.copyTextToClipboard(sn, 'No. Pesanan berhasil disalin: ' + sn);
    }
  }
};
</script>
