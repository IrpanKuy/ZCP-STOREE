<template>
<div class="card">
  <div class="panel-toolbar">
    <div class="panel-heading">
      <h2>Master Data Produk</h2>
      <p>Atur daftar produk, foto galeri, Nama Variant &amp; Child Variants, HPP, dan sisi sablon per grup.</p>
    </div>

    <div class="panel-actions">
      <div class="search-box">
        <span class="material-symbols-rounded input-icon">search</span>
        <input
          v-model="searchQuery"
          type="text"
          class="form-control"
          placeholder="Cari produk, kategori, varian..."
          aria-label="Cari produk"
          @input="onSearchInput"
          @keydown.enter.prevent="emitServerQueryNow"
        />
        <button
          v-if="searchQuery"
          type="button"
          class="input-action-btn"
          aria-label="Hapus pencarian"
          @click="clearSearch"
        >
          <span class="material-symbols-rounded" style="font-size: 18px;">close</span>
        </button>
      </div>

      <select
        v-model="kategoriFilter"
        class="filter-select"
        aria-label="Filter kategori produk"
        @change="onKategoriChange"
      >
        <option value="">Semua Kategori</option>
        <option v-for="kName in kategoriFilterOptions" :key="kName" :value="kName">
          {{ kName }}
        </option>
      </select>

      <span v-if="searching" class="shopee-server-indicator" role="status">
        <span class="spinner spinner-sm"></span>
        <span>Memuat...</span>
      </span>

      <button
        type="button"
        class="btn btn-secondary"
        :disabled="syncingStorefront"
        title="Salin data produk publik (tanpa HPP) ke katalog toko online"
        @click="syncCatalogToStorefront"
      >
        <span v-if="syncingStorefront" class="spinner spinner-sm"></span>
        <span v-else class="material-symbols-rounded" style="font-size: 19px;">storefront</span>
        <span>{{ syncingStorefront ? 'Menyinkronkan...' : 'Sinkronkan Katalog Toko' }}</span>
      </button>

      <button
        type="button"
        class="btn btn-primary"
        @click="$emit('open-create-produk')"
      >
        <span class="material-symbols-rounded" style="font-size: 19px;">add</span>
        <span>Tambah Produk</span>
      </button>
    </div>
  </div>

  <div v-if="loading && !displayedList.length" class="empty-state">
    <div class="spinner spinner-lg" style="margin-bottom: 12px;"></div>
    <p>Memuat data produk...</p>
  </div>

  <div v-else-if="!displayedList.length" class="empty-state">
    <div class="empty-state-icon">
      <span class="material-symbols-rounded">checkroom</span>
    </div>
    <h3>{{ (searchQuery || kategoriFilter) ? 'Produk tidak ditemukan' : 'Belum ada Master Produk' }}</h3>
    <p>
      {{
        (searchQuery || kategoriFilter)
          ? 'Coba kata kunci pencarian lain atau bersihkan filter.'
          : 'Tambahkan produk pertama (misalnya Kaos, Payung, Hoodie) beserta Nama Variant, Child Variants, dan sisi sablonnya.'
      }}
    </p>
    <button
      v-if="!(searchQuery || kategoriFilter)"
      type="button"
      class="btn btn-primary"
      @click="$emit('open-create-produk')"
    >
      <span class="material-symbols-rounded" style="font-size: 19px;">add</span>
      <span>Tambah Produk Pertama</span>
    </button>
    <button
      v-else
      type="button"
      class="btn btn-secondary btn-sm"
      @click="resetFilters"
    >
      <span class="material-symbols-rounded" style="font-size: 17px;">filter_alt_off</span>
      <span>Reset Filter</span>
    </button>
  </div>

  <div v-else class="table-container" :style="searching ? 'opacity: 0.65; transition: opacity 0.15s;' : ''">
    <table class="data-table responsive-table">
      <thead>
        <tr>
          <th class="col-no">No</th>
          <th>Nama Produk &amp; Nama Variant</th>
          <th>Kategori</th>
          <th>HPP Default</th>
          <th>Detail Varian &amp; Sisi</th>
          <th>Kombinasi</th>
          <th>Dibuat</th>
          <th class="col-actions">Aksi</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(item, index) in displayedList" :key="item.id">
          <td class="col-no" data-label="No">
            {{ getRowNumber(index) }}
          </td>
          <td data-label="Nama Produk &amp; Nama Variant">
            <div class="item-title-cell">
              <div class="produk-thumb-wrap">
                <img
                  v-if="getProductMainImage(item)"
                  :src="getProductMainImage(item)"
                  :alt="item.namaProduk"
                  class="produk-thumb-sm"
                  referrerpolicy="no-referrer"
                  @error="markImageBroken(getProductMainImage(item))"
                />
                <span v-else class="item-mini-icon">
                  <span class="material-symbols-rounded" style="font-size: 18px;">checkroom</span>
                </span>
                <span
                  v-if="getProductGallery(item).length > 1"
                  class="produk-thumb-count"
                  :title="getProductGallery(item).length + ' foto produk'"
                >
                  {{ getProductGallery(item).length }}
                </span>
              </div>
              <div>
                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                  <span style="font-weight: 600;">{{ item.namaProduk }}</span>
                  <span
                    v-if="item.autoCreatedFromShopee"
                    class="auto-shopee-badge"
                    title="Dibuat otomatis dari sinkronisasi Shopee"
                  >
                    Auto Shopee
                  </span>
                  <span
                    class="status-badge"
                    :class="hasActiveSisi(item) ? 'done' : 'neutral'"
                    style="font-size: 10.5px; padding: 1px 7px;"
                  >
                    {{ getProductSisiStatusLabel(item) }}
                  </span>
                </div>
                <div
                  v-if="getNormalizedVariantGroups(item).length"
                  class="chips-wrap"
                  style="margin-top: 4px;"
                >
                  <span
                    v-for="vg in getNormalizedVariantGroups(item)"
                    :key="vg.id || vg.name"
                    class="variant-group-badge"
                    :style="vg.denganSisi ? 'border-color: var(--accent-success); background: var(--accent-success-soft); color: var(--accent-success);' : ''"
                  >
                    <span>{{ vg.name }} ({{ vg.options.length }})</span>
                    <span v-if="vg.denganSisi" style="font-weight: 700; margin-left: 3px;">&bull; Dengan Sisi</span>
                  </span>
                </div>
              </div>
            </div>
          </td>
          <td data-label="Kategori">
            <span v-if="resolveKategoriName(item)" class="kategori-badge">
              <span class="material-symbols-rounded" style="font-size: 13px;">category</span>
              <span>{{ resolveKategoriName(item) }}</span>
            </span>
            <span v-else style="color: var(--text-muted); font-size: 12.5px;">-</span>
          </td>
          <td data-label="HPP Default" style="white-space: nowrap;">
            <span v-if="item.hppDefault > 0" style="font-weight: 600;">
              {{ formatRupiah(item.hppDefault) }}
            </span>
            <span v-else style="color: var(--text-muted); font-size: 12.5px;">Belum diisi</span>
            <div v-if="getProductPriceRangeText(item)" class="form-hint" style="font-size: 11.5px; margin-top: 2px; color: var(--accent-success); font-weight: 600;">
              {{ getProductPriceRangeText(item) }}
            </div>
          </td>
          <td data-label="Detail Varian &amp; Sisi">
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              @click="openDetailModal(item)"
            >
              <span class="material-symbols-rounded" style="font-size: 16px;">layers</span>
              <span>Lihat Detail ({{ getNormalizedTemplates(item).length }})</span>
            </button>
          </td>
          <td data-label="Kombinasi">
            <span class="badge-count">{{ getNormalizedTemplates(item).length }} kombinasi</span>
          </td>
          <td data-label="Dibuat">{{ formatDate(item.createdAt) }}</td>
          <td class="col-actions" data-label="Aksi">
            <div class="action-group">
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                @click="$emit('open-edit-produk', item)"
              >
                <span class="material-symbols-rounded" style="font-size: 16px;">edit</span>
                <span>Edit</span>
              </button>
              <button
                type="button"
                class="btn btn-danger btn-sm"
                @click="confirmDelete(item)"
              >
                <span class="material-symbols-rounded" style="font-size: 16px;">delete</span>
                <span>Hapus</span>
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>

  <!-- Server-Side Cursor Pagination Bar (Req #6) -->
  <div
    v-if="isServerPaginated && !loading && (displayedList.length > 0 || serverPage > 1)"
    class="server-pagination-bar"
  >
    <div class="server-pagination-info">
      <template v-if="displayedList.length > 0">
        Menampilkan <strong>{{ serverRangeStart }}-{{ serverRangeEnd }}</strong>
        <template v-if="!searchQuery.trim() && !kategoriFilter && effectiveServerTotal !== null">
          dari <strong>{{ effectiveServerTotal }}</strong> produk
        </template>
        <template v-else>
          produk pada halaman ini
        </template>
      </template>
      <template v-else>
        Halaman {{ serverPage }} kosong
      </template>
    </div>

    <div class="server-pagination-controls">
      <label class="server-pagination-size">
        <span>Tampilkan:</span>
        <select
          class="filter-select pagination-select"
          :value="String(serverPageSize)"
          :disabled="loading || searching"
          aria-label="Jumlah produk per halaman"
          @change="onServerPageSizeChange"
        >
          <option value="10">10</option>
          <option value="25">25</option>
          <option value="50">50</option>
        </select>
      </label>

      <button
        type="button"
        class="btn btn-secondary btn-sm"
        :disabled="!canGoPrev || loading || searching"
        @click="$emit('prev-page')"
      >
        <span class="material-symbols-rounded" style="font-size: 17px;">chevron_left</span>
        <span>Sebelumnya</span>
      </button>

      <span class="server-pagination-page-pill">
        Halaman {{ serverPage }}
      </span>

      <button
        type="button"
        class="btn btn-secondary btn-sm"
        :disabled="!canGoNext || loading || searching"
        @click="$emit('next-page')"
      >
        <span>Berikutnya</span>
        <span class="material-symbols-rounded" style="font-size: 17px;">chevron_right</span>
      </button>
    </div>
  </div>

  <!-- Fallback Client Pagination (hanya jika pageInfo tidak dikirim) -->
  <table-pagination
    v-else-if="!isServerPaginated && !loading && filteredList.length"
    :total-items="filteredList.length"
    :current-page="currentPage"
    :page-size="localPageSize"
    @update:current-page="currentPage = $event"
    @update:page-size="localPageSize = $event"
  ></table-pagination>

  <!-- =====================================================
       MODAL DETAIL LENGKAP PRODUK, GALERI, NAMA VARIANT & KOMBINASI
       ===================================================== -->
  <div
    v-if="detailModalOpen && detailProduk"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    @click.self="closeDetailModal"
  >
    <div class="modal-card modal-lg">
      <div class="modal-header">
        <div style="display: flex; align-items: center; gap: 12px;">
          <img
            v-if="detailActiveImage"
            :src="detailActiveImage"
            :alt="detailProduk.namaProduk"
            class="produk-thumb-md"
            referrerpolicy="no-referrer"
            @error="markImageBroken(detailActiveImage)"
          />
          <div>
            <h3 class="modal-title">Detail Produk — {{ detailProduk.namaProduk }}</h3>
            <div class="form-hint">
              <span v-if="resolveKategoriName(detailProduk)">Kategori: {{ resolveKategoriName(detailProduk) }} &bull; </span>
              {{ getProductSisiStatusLabel(detailProduk) }} &bull;
              HPP Default: {{ detailProduk.hppDefault > 0 ? formatRupiah(detailProduk.hppDefault) : 'Belum diisi' }} &bull;
              <template v-if="getProductPriceRangeText(detailProduk)">
                Harga Shopee: {{ getProductPriceRangeText(detailProduk) }} &bull;
              </template>
              {{ getNormalizedTemplates(detailProduk).length }} kombinasi terdaftar
            </div>
          </div>
        </div>
        <button
          type="button"
          class="btn btn-ghost btn-icon"
          aria-label="Tutup detail produk"
          @click="closeDetailModal"
        >
          <span class="material-symbols-rounded">close</span>
        </button>
      </div>

      <div class="modal-body">
        <!-- Galeri Foto Produk -->
        <div v-if="detailGalleryImages.length" style="margin-bottom: 16px;">
          <div class="form-hint" style="margin-bottom: 6px; font-weight: 600;">
            Galeri Foto Produk ({{ detailGalleryImages.length }} foto):
          </div>
          <div class="detail-gallery-strip">
            <button
              v-for="(gUrl, gIdx) in detailGalleryImages"
              :key="gUrl + '_' + gIdx"
              type="button"
              class="detail-gallery-thumb-btn"
              :class="{ 'is-active': detailActiveImage === gUrl }"
              @click="detailActiveImage = gUrl"
            >
              <img
                :src="gUrl"
                :alt="'Foto ' + (gIdx + 1)"
                referrerpolicy="no-referrer"
                @error="markImageBroken(gUrl)"
              />
              <span v-if="gIdx === 0" class="detail-gallery-main-dot">Utama</span>
            </button>
          </div>
        </div>

        <!-- Struktur Nama Variant & Child Variants (beserta badge Dengan Sisi & child sisiList) -->
        <div
          v-if="getNormalizedVariantGroups(detailProduk).length"
          style="margin-bottom: 18px;"
        >
          <div class="form-hint" style="margin-bottom: 8px; font-weight: 600;">
            Struktur Nama Variant &amp; Child Variants ({{ getNormalizedVariantGroups(detailProduk).length }} grup):
          </div>
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div
              v-for="vg in getNormalizedVariantGroups(detailProduk)"
              :key="vg.id || vg.name"
              class="vg-card"
              :class="{ 'is-sisi-active': vg.denganSisi }"
              style="padding: 12px;"
            >
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px;">
                <div style="display: flex; align-items: center; gap: 7px; flex-wrap: wrap;">
                  <strong style="font-size: 13.5px;">{{ vg.name }}</strong>
                  <span class="badge-count" style="font-size: 11px;">{{ vg.options.length }} child</span>
                </div>
                <span v-if="vg.denganSisi" class="vg-sisi-badge">
                  <span class="material-symbols-rounded" style="font-size: 14px;">layers</span>
                  <span>Dengan Sisi</span>
                </span>
                <span v-else class="status-badge neutral" style="font-size: 10.5px; padding: 1px 7px;">
                  Default: Sisi 1
                </span>
              </div>

              <div class="chips-wrap" style="gap: 8px;">
                <div
                  v-for="(opt, oIdx) in vg.options"
                  :key="opt.label + '_' + oIdx"
                  class="detail-variant-option-chip"
                  style="flex-wrap: wrap; gap: 6px;"
                >
                  <img
                    v-if="opt.imageUrl"
                    :src="opt.imageUrl"
                    :alt="opt.label"
                    class="detail-variant-option-thumb"
                    referrerpolicy="no-referrer"
                  />
                  <span style="font-weight: 600;">{{ opt.label }}</span>
                  <template v-if="vg.denganSisi && opt.sisiList && opt.sisiList.length">
                    <span style="opacity: 0.45;">|</span>
                    <span
                      v-for="(sd, sIdx) in opt.sisiList"
                      :key="sd + '_' + sIdx"
                      class="vg-sisi-chip shopee-side-chip"
                      style="font-size: 11px; padding: 1px 7px;"
                    >
                      {{ sd }}
                    </span>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="form-hint" style="margin-bottom: 8px; font-weight: 600;">
          Daftar Kombinasi Varian ({{ getNormalizedTemplates(detailProduk).length }} kombinasi):
        </div>

        <div v-if="!getNormalizedTemplates(detailProduk).length" class="form-hint">
          Produk ini belum memiliki kombinasi varian terdaftar.
        </div>

        <div class="template-builder-list">
          <div
            v-for="(tpl, tIdx) in getNormalizedTemplates(detailProduk)"
            :key="tpl.id || tIdx"
            class="template-card"
          >
            <div class="template-card-head">
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <img
                  v-if="resolveTemplateImage(detailProduk, tpl)"
                  :src="resolveTemplateImage(detailProduk, tpl)"
                  :alt="tpl.namaTemplate"
                  class="produk-thumb-sm"
                  referrerpolicy="no-referrer"
                />
                <span class="badge-count">#{{ tIdx + 1 }}</span>
                <strong style="font-size: 14px;">{{ tpl.namaTemplate }}</strong>
                <span
                  v-for="(attrVal, attrKey) in (tpl.variantAttributes || {})"
                  :key="attrKey"
                  class="variant-group-badge"
                >
                  {{ attrKey }}: {{ attrVal }}
                </span>
              </div>
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span v-if="tpl.hppPerPcs !== null && tpl.hppPerPcs !== undefined" class="chip">
                  HPP: {{ formatRupiah(tpl.hppPerPcs) }}
                </span>
                <span v-if="tpl.price > 0" class="chip">
                  Shopee: {{ formatRupiah(tpl.price) }}
                </span>
                <span v-if="tpl.promoPrice > 0 && tpl.price > 0 && tpl.promoPrice < tpl.price" class="shopee-promo-chip">
                  Promo: {{ formatRupiah(tpl.promoPrice) }}
                </span>
                <span v-if="tpl.modelSku" class="chip">
                  SKU: {{ tpl.modelSku }}
                </span>
                <span class="chip">
                  {{ tpl.denganSisi === false || !tpl.sisiList.length ? 'Default: Sisi 1' : tpl.sisiList.length + ' sisi' }}
                </span>
              </div>
            </div>

            <div v-if="tpl.denganSisi !== false && tpl.sisiList.length" style="margin-bottom: 4px;">
              <div class="form-hint" style="margin-bottom: 5px; font-weight: 600;">Daftar Sisi:</div>
              <div class="chips-wrap">
                <span v-for="(sisi, sIdx) in tpl.sisiList" :key="sIdx" class="chip">
                  {{ sisi }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button
          type="button"
          class="btn btn-secondary"
          @click="editFromDetailModal"
        >
          <span class="material-symbols-rounded" style="font-size: 16px;">edit</span>
          <span>Edit Produk Ini</span>
        </button>
        <button type="button" class="btn btn-primary" @click="closeDetailModal">
          Tutup
        </button>
      </div>
    </div>
  </div>
</div>
</template>

<script>
import { ZcpMasterService } from '../services/masterService.js';
import { getProductPriceSummary } from '../services/hargaShopeeService.js';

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

function extractImagesList(item, pesananListFallback, brokenMap) {
  var out = [];
  var seen = {};
  var push = function (u) {
    var s = normalizeProductImgUrl(u);
    if (s && !(brokenMap && brokenMap[s]) && !seen[s]) {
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
  if (!out.length && item && Array.isArray(pesananListFallback) && pesananListFallback.length) {
    var prodId = String(item.id || '').trim();
    var prodName = String(item.namaProduk || '').trim().toLowerCase();
    var shopeeIds = Array.isArray(item.shopeeItemIds) ? item.shopeeItemIds : [];
    for (var i = 0; i < pesananListFallback.length; i++) {
      var ord = pesananListFallback[i];
      var ordItems = Array.isArray(ord && ord.produkItems) ? ord.produkItems : [];
      for (var k = 0; k < ordItems.length; k++) {
        var oIt = ordItems[k];
        if (!oIt || !oIt.imageUrl) continue;
        var matchId = prodId && oIt.produkId === prodId;
        var matchShopee =
          oIt.shopeeItemId && shopeeIds.indexOf(String(oIt.shopeeItemId)) !== -1;
        var matchName =
          prodName &&
          oIt.namaProduk &&
          String(oIt.namaProduk).trim().toLowerCase() === prodName;
        if (matchId || matchShopee || matchName) {
          push(oIt.imageUrl);
          if (out.length >= 6) break;
        }
      }
      if (out.length >= 6) break;
    }
  }
  return out;
}

export default {
  name: 'MasterProdukPanel',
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
    pesananList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    loading: { type: Boolean, default: false },
    searching: { type: Boolean, default: false },
    pageInfo: {
      type: Object,
      default: function () {
        return null;
      }
    },
    totalProdukCount: {
      type: Number,
      default: null
    },
    defaultPageSize: {
      type: [Number, String],
      default: 10
    },
    userRole: {
      type: String,
      default: 'superadmin'
    }
  },
  emits: [
    'notify',
    'request-confirm',
    'changed',
    'open-create-produk',
    'open-edit-produk',
    'query-produk',
    'next-page',
    'prev-page',
    'change-page-size'
  ],
  data: function () {
    return {
      searchQuery: '',
      kategoriFilter: '',
      searchDebounceTimer: null,
      currentPage: 1,
      localPageSize: this.defaultPageSize,
      detailModalOpen: false,
      detailProduk: null,
      detailActiveImage: '',
      brokenImageMap: {},
      syncingStorefront: false
    };
  },
  beforeUnmount: function () {
    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = null;
    }
  },
  watch: {
    defaultPageSize: function (val) {
      this.localPageSize = val;
      this.currentPage = 1;
    },
    searchQuery: function () {
      if (!this.isServerPaginated) {
        this.currentPage = 1;
      }
    },
    kategoriFilter: function () {
      if (!this.isServerPaginated) {
        this.currentPage = 1;
      }
    }
  },
  computed: {
    isServerPaginated: function () {
      return Boolean(this.pageInfo && typeof this.pageInfo === 'object');
    },
    serverPage: function () {
      return this.isServerPaginated && Number(this.pageInfo.page) > 0
        ? Number(this.pageInfo.page)
        : 1;
    },
    serverPageSize: function () {
      return this.isServerPaginated && Number(this.pageInfo.pageSize) > 0
        ? Number(this.pageInfo.pageSize)
        : 10;
    },
    canGoPrev: function () {
      if (!this.isServerPaginated) return false;
      if (typeof this.pageInfo.hasPrev === 'boolean') return this.pageInfo.hasPrev;
      return this.serverPage > 1;
    },
    canGoNext: function () {
      return Boolean(this.isServerPaginated && this.pageInfo.hasMore);
    },
    effectiveServerTotal: function () {
      if (typeof this.totalProdukCount === 'number') return this.totalProdukCount;
      if (this.isServerPaginated && typeof this.pageInfo.totalCount === 'number') {
        return this.pageInfo.totalCount;
      }
      return null;
    },
    serverRangeStart: function () {
      if (!this.displayedList.length) return 0;
      return (this.serverPage - 1) * this.serverPageSize + 1;
    },
    serverRangeEnd: function () {
      if (!this.displayedList.length) return 0;
      return (this.serverPage - 1) * this.serverPageSize + this.displayedList.length;
    },
    kategoriFilterOptions: function () {
      var map = {};
      var names = [];
      this.kategoriProdukList.forEach(function (k) {
        if (k && k.namaKategori && !map[k.namaKategori]) {
          map[k.namaKategori] = true;
          names.push(k.namaKategori);
        }
      });
      var self = this;
      this.produkList.forEach(function (p) {
        var name = self.resolveKategoriName(p);
        if (name && !map[name]) {
          map[name] = true;
          names.push(name);
        }
      });
      return names.sort();
    },
    filteredList: function () {
      var q = this.searchQuery.trim().toLowerCase();
      var katFilter = this.kategoriFilter;
      var self = this;
      return this.produkList.filter(function (item) {
        var katName = self.resolveKategoriName(item);
        if (katFilter && katName !== katFilter) return false;
        if (!q) return true;
        var matchNama = (item.namaProduk || '').toLowerCase().indexOf(q) !== -1;
        var matchKat = katName.toLowerCase().indexOf(q) !== -1;
        var matchSisi =
          Array.isArray(item.namaSisi) &&
          item.namaSisi.some(function (sisi) {
            return String(sisi).toLowerCase().indexOf(q) !== -1;
          });
        var matchTpl =
          Array.isArray(item.templateSisi) &&
          item.templateSisi.some(function (tpl) {
            return (tpl.namaTemplate || '').toLowerCase().indexOf(q) !== -1;
          });
        return matchNama || matchKat || matchSisi || matchTpl;
      });
    },
    paginatedList: function () {
      if (this.localPageSize === 'all') return this.filteredList;
      var size = Number(this.localPageSize) || 10;
      var start = (this.currentPage - 1) * size;
      return this.filteredList.slice(start, start + size);
    },
    displayedList: function () {
      return this.isServerPaginated ? this.produkList : this.paginatedList;
    },
    detailGalleryImages: function () {
      return extractImagesList(this.detailProduk, this.pesananList, this.brokenImageMap);
    }
  },
  methods: {
    formatDate: function (ts) {
      return ZcpMasterService.formatDate(ts);
    },
    formatRupiah: function (val) {
      return 'Rp ' + Math.round(Number(val) || 0).toLocaleString('id-ID');
    },
    getRowNumber: function (index) {
      if (this.isServerPaginated) {
        return (this.serverPage - 1) * this.serverPageSize + index + 1;
      }
      return (this.localPageSize === 'all' ? 0 : (this.currentPage - 1) * Number(this.localPageSize)) + index + 1;
    },

    /* ---------- Server-Side Search, Filter & Pagination ---------- */
    onSearchInput: function () {
      if (!this.isServerPaginated) return;
      if (this.searchDebounceTimer) {
        clearTimeout(this.searchDebounceTimer);
      }
      var self = this;
      this.searchDebounceTimer = setTimeout(function () {
        self.searchDebounceTimer = null;
        self.emitServerQueryNow();
      }, 350);
    },
    onKategoriChange: function () {
      if (!this.isServerPaginated) return;
      this.emitServerQueryNow();
    },
    clearSearch: function () {
      this.searchQuery = '';
      if (this.isServerPaginated) {
        this.emitServerQueryNow();
      }
    },
    resetFilters: function () {
      this.searchQuery = '';
      this.kategoriFilter = '';
      if (this.isServerPaginated) {
        this.emitServerQueryNow();
      }
    },
    emitServerQueryNow: function () {
      if (this.searchDebounceTimer) {
        clearTimeout(this.searchDebounceTimer);
        this.searchDebounceTimer = null;
      }
      if (!this.isServerPaginated) return;
      this.$emit('query-produk', {
        search: (this.searchQuery || '').trim(),
        kategori: this.kategoriFilter || ''
      });
    },
    onServerPageSizeChange: function (event) {
      var val = Number(event && event.target ? event.target.value : 10) || 10;
      this.$emit('change-page-size', val);
    },

    /* ---------- Variant Tree & Image Helpers ---------- */
    getNormalizedVariantGroups: function (item) {
      return normalizeVariantGroupsForDisplay(item && item.variantGroups);
    },
    getActiveSisiGroup: function (item) {
      var groups = this.getNormalizedVariantGroups(item);
      for (var i = 0; i < groups.length; i++) {
        if (groups[i].denganSisi) return groups[i];
      }
      return null;
    },
    hasActiveSisi: function (item) {
      var active = this.getActiveSisiGroup(item);
      if (active) return true;
      var groups = this.getNormalizedVariantGroups(item);
      if (groups.length > 0) return false;
      return Boolean(item && item.denganSisi !== false);
    },
    getProductSisiStatusLabel: function (item) {
      var active = this.getActiveSisiGroup(item);
      if (active) return 'Sisi Aktif: ' + active.name;
      var groups = this.getNormalizedVariantGroups(item);
      if (groups.length > 0) return 'Default: Sisi 1';
      return item && item.denganSisi !== false ? 'Dengan Sisi' : 'Default: Sisi 1';
    },
    normalizeGroupOptions: function (rawOptions) {
      if (!Array.isArray(rawOptions)) return [];
      return rawOptions.map(normalizeOptionItem).filter(function (o) {
        return Boolean(o.label);
      });
    },
    markImageBroken: function (url) {
      var clean = normalizeProductImgUrl(url);
      if (clean && !this.brokenImageMap[clean]) {
        this.brokenImageMap = Object.assign({}, this.brokenImageMap, (function (k) {
          var o = {};
          o[k] = true;
          return o;
        })(clean));
        if (this.detailActiveImage === clean && this.detailProduk) {
          var nextImgs = extractImagesList(this.detailProduk, this.pesananList, this.brokenImageMap);
          this.detailActiveImage = nextImgs[0] || '';
        }
      }
    },
    getProductGallery: function (item) {
      return extractImagesList(item, this.pesananList, this.brokenImageMap);
    },
    getProductMainImage: function (item) {
      var list = extractImagesList(item, this.pesananList, this.brokenImageMap);
      return list[0] || '';
    },
    resolveTemplateImage: function (produk, tpl) {
      if (tpl && tpl.imageUrl) return normalizeProductImgUrl(tpl.imageUrl);
      var groups = this.getNormalizedVariantGroups(produk);
      if (groups.length && tpl) {
        for (var gi = 0; gi < groups.length; gi++) {
          var grp = groups[gi];
          var val =
            (tpl.variantAttributes && tpl.variantAttributes[grp.name]) ||
            (Array.isArray(tpl.tierValues) && tpl.tierValues[gi]) ||
            '';
          if (!val) continue;
          var matched = grp.options.find(function (o) {
            return o.label.toLowerCase() === String(val).toLowerCase();
          });
          if (matched && matched.imageUrl) return normalizeProductImgUrl(matched.imageUrl);
        }
      }
      return '';
    },
    resolveKategoriName: function (item) {
      if (!item) return '';
      if (item.kategoriId) {
        for (var i = 0; i < this.kategoriProdukList.length; i++) {
          if (this.kategoriProdukList[i].id === item.kategoriId) {
            return this.kategoriProdukList[i].namaKategori || item.namaKategori || '';
          }
        }
      }
      return item.namaKategori || '';
    },
    getProductPriceRangeText: function (item) {
      if (!item) return '';
      var summary = getProductPriceSummary(item);
      if (!summary.hasPrice) return '';
      if (summary.minPrice === summary.maxPrice) {
        return this.formatRupiah(summary.minPrice);
      }
      return this.formatRupiah(summary.minPrice) + ' – ' + this.formatRupiah(summary.maxPrice);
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
    openDetailModal: function (item) {
      this.detailProduk = item;
      var imgs = extractImagesList(item, this.pesananList, this.brokenImageMap);
      this.detailActiveImage = imgs[0] || '';
      this.detailModalOpen = true;
    },
    closeDetailModal: function () {
      this.detailModalOpen = false;
      this.detailProduk = null;
      this.detailActiveImage = '';
    },
    editFromDetailModal: function () {
      var target = this.detailProduk;
      this.closeDetailModal();
      if (target) {
        this.$emit('open-edit-produk', target);
      }
    },
    syncCatalogToStorefront: async function () {
      if (this.syncingStorefront) return;
      this.syncingStorefront = true;
      try {
        var res = await ZcpMasterService.syncAllToStorefront();
        this.$emit('notify', {
          type: 'success',
          message:
            'Katalog toko online disinkronkan: ' +
            res.produkCount +
            ' produk & ' +
            res.kategoriCount +
            ' kategori (tanpa HPP).'
        });
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message:
            'Gagal sinkronisasi katalog toko: ' +
            ((err && err.message) || 'Periksa firestore.rules storefront_products.')
        });
      } finally {
        this.syncingStorefront = false;
      }
    },
    confirmDelete: function (item) {
      var self = this;
      this.$emit('request-confirm', {
        title: 'Hapus Produk',
        message:
          'Hapus produk "' +
          item.namaProduk +
          '" beserta seluruh Nama Variant, Child Variants, dan kombinasi sisinya? Data pesanan yang terhubung dengan produk ini tidak akan terhapus dan tetap aman.',
        confirmText: 'Hapus Produk',
        variant: 'danger',
        onConfirm: async function () {
          await ZcpMasterService.deleteProduk(item.id, item.namaProduk);
          self.$emit('changed');
          self.$emit('notify', {
            type: 'success',
            message: 'Produk "' + item.namaProduk + '" berhasil dihapus.'
          });
        }
      });
    }
  }
};
</script>
