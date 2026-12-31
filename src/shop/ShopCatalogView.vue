<template>
  <div class="shop-container">
    <!-- Sticky Sort Bar ala Shopee -->
    <div class="shop-sort-bar">
      <div class="shop-sort-inner">
        <button
          v-for="tab in sortTabs"
          :key="tab.value"
          type="button"
          class="shop-sort-tab"
          :class="{ active: filters.sort === tab.value }"
          @click="setSort(tab.value)"
        >
          <span>{{ tab.label }}</span>
        </button>
      </div>

      <div class="shop-sort-divider"></div>

      <button
        type="button"
        class="shop-filter-btn"
        :class="{ 'has-active': activeFilterCount > 0 }"
        @click="openFilterSheet"
      >
        <span class="material-symbols-rounded" style="font-size: 16px;">tune</span>
        <span>Filter</span>
        <span v-if="activeFilterCount > 0" class="shop-filter-count">{{ activeFilterCount }}</span>
      </button>
    </div>

    <!-- Active Filter Chips -->
    <div v-if="hasAnyFilterOrSearch" class="shop-active-chips">
      <span v-if="searchQuery.trim()" class="shop-active-chip">
        <span>Cari: "{{ searchQuery.trim() }}"</span>
        <button type="button" aria-label="Hapus pencarian" @click="$emit('clear-search')">
          <span class="material-symbols-rounded" style="font-size: 15px;">close</span>
        </button>
      </span>

      <span v-if="filters.category" class="shop-active-chip">
        <span>{{ filters.category }}</span>
        <button type="button" aria-label="Hapus filter kategori" @click="updateFilter({ category: '' })">
          <span class="material-symbols-rounded" style="font-size: 15px;">close</span>
        </button>
      </span>

      <span v-if="filters.minPrice !== '' || filters.maxPrice !== ''" class="shop-active-chip">
        <span>{{ priceChipLabel }}</span>
        <button type="button" aria-label="Hapus filter harga" @click="updateFilter({ minPrice: '', maxPrice: '' })">
          <span class="material-symbols-rounded" style="font-size: 15px;">close</span>
        </button>
      </span>

      <span v-if="filters.inStockOnly" class="shop-active-chip">
        <span>Stok Tersedia</span>
        <button type="button" aria-label="Hapus filter stok" @click="updateFilter({ inStockOnly: false })">
          <span class="material-symbols-rounded" style="font-size: 15px;">close</span>
        </button>
      </span>

      <span v-if="filters.promoOnly" class="shop-active-chip">
        <span>Sedang Promo</span>
        <button type="button" aria-label="Hapus filter promo" @click="updateFilter({ promoOnly: false })">
          <span class="material-symbols-rounded" style="font-size: 15px;">close</span>
        </button>
      </span>

      <button
        type="button"
        class="shop-btn shop-btn-outline shop-btn-sm"
        @click="$emit('reset-all')"
      >
        Reset Semua
      </button>
    </div>

    <!-- Meta Count -->
    <div class="shop-catalog-meta">
      <span>
        Menampilkan <strong>{{ filteredProducts.length }}</strong> dari {{ products.length }} produk
      </span>
      <span v-if="catalogSource === 'admin_fallback'" style="color: #b45309; font-weight: 600;">
        Preview Admin
      </span>
    </div>

    <!-- Loading Skeleton -->
    <div v-if="loading" class="shop-product-grid">
      <div v-for="n in 8" :key="n" class="shop-skeleton-card">
        <div class="shop-skel shop-skel-img"></div>
        <div class="shop-skel shop-skel-line"></div>
        <div class="shop-skel shop-skel-line short"></div>
      </div>
    </div>

    <!-- Empty State -->
    <div v-else-if="filteredProducts.length === 0" class="shop-empty">
      <div class="shop-empty-icon">
        <span class="material-symbols-rounded">search_off</span>
      </div>
      <h3>{{ hasAnyFilterOrSearch ? 'Produk Tidak Ditemukan' : 'Katalog Masih Kosong' }}</h3>
      <p>
        {{
          hasAnyFilterOrSearch
            ? 'Coba ubah kata kunci pencarian, pilih kategori lain, atau reset filter harga.'
            : (catalogError || 'Belum ada produk yang disinkronkan ke katalog toko online.')
        }}
      </p>
      <button
        v-if="hasAnyFilterOrSearch"
        type="button"
        class="shop-btn shop-btn-primary shop-btn-sm"
        @click="$emit('reset-all')"
      >
        <span class="material-symbols-rounded" style="font-size: 17px;">filter_alt_off</span>
        <span>Reset Pencarian &amp; Filter</span>
      </button>
    </div>

    <!-- Product Grid -->
    <div v-else class="shop-product-grid">
      <shop-product-card
        v-for="item in filteredProducts"
        :key="item.id"
        :product="item"
        @select="$emit('select-product', $event)"
      ></shop-product-card>
    </div>

    <!-- Bottom Sheet Filter Drawer (Mobile) / Modal (Desktop) -->
    <div
      v-if="sheetOpen"
      class="shop-sheet-backdrop"
      @click.self="closeFilterSheet"
    >
      <div class="shop-sheet" role="dialog" aria-modal="true" aria-label="Filter Produk">
        <div class="shop-sheet-head">
          <h3>Filter Produk</h3>
          <button type="button" class="shop-sheet-close" aria-label="Tutup filter" @click="closeFilterSheet">
            <span class="material-symbols-rounded" style="font-size: 20px;">close</span>
          </button>
        </div>

        <div class="shop-sheet-body">
          <!-- Kategori -->
          <div v-if="categories.length > 0">
            <div class="shop-filter-group-label">Kategori</div>
            <div class="shop-chip-grid">
              <button
                type="button"
                class="shop-choice-chip"
                :class="{ active: draft.category === '' }"
                @click="draft.category = ''"
              >
                Semua
              </button>
              <button
                v-for="cat in categories"
                :key="cat.id"
                type="button"
                class="shop-choice-chip"
                :class="{ active: draft.category === cat.namaKategori }"
                @click="draft.category = cat.namaKategori"
              >
                {{ cat.namaKategori }}
              </button>
            </div>
          </div>

          <!-- Rentang Harga -->
          <div>
            <div class="shop-filter-group-label">Rentang Harga (Rp)</div>
            <div class="shop-price-inputs">
              <input
                v-model="draft.minPrice"
                type="number"
                inputmode="numeric"
                min="0"
                class="shop-input"
                placeholder="Min"
                aria-label="Harga minimum"
              />
              <span style="color: var(--shop-muted); font-weight: 700;">—</span>
              <input
                v-model="draft.maxPrice"
                type="number"
                inputmode="numeric"
                min="0"
                class="shop-input"
                placeholder="Maks"
                aria-label="Harga maksimum"
              />
            </div>

            <div class="shop-chip-grid" style="margin-top: 10px;">
              <button
                v-for="preset in pricePresets"
                :key="preset.label"
                type="button"
                class="shop-choice-chip"
                :class="{ active: isPresetActive(preset) }"
                @click="applyPreset(preset)"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>

          <!-- Toggle Stok & Promo -->
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div class="shop-toggle-row" role="switch" :aria-checked="draft.inStockOnly" @click="draft.inStockOnly = !draft.inStockOnly">
              <span>Hanya Stok Tersedia</span>
              <div class="shop-switch" :class="{ on: draft.inStockOnly }"></div>
            </div>

            <div class="shop-toggle-row" role="switch" :aria-checked="draft.promoOnly" @click="draft.promoOnly = !draft.promoOnly">
              <span>Hanya Sedang Promo</span>
              <div class="shop-switch" :class="{ on: draft.promoOnly }"></div>
            </div>
          </div>
        </div>

        <div class="shop-sheet-foot">
          <button type="button" class="shop-btn shop-btn-outline" @click="resetDraft">
            Reset
          </button>
          <button type="button" class="shop-btn shop-btn-primary" @click="applyDraft">
            Terapkan ({{ previewCount }} produk)
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import ShopProductCard from './ShopProductCard.vue';
import { formatRupiah } from '../services/shopService.js';

function matchesProduct(product, searchLower, f) {
  if (!product) return false;
  if (searchLower) {
    var parts = [
      product.namaProduk,
      product.namaKategori,
      (product.namaSisi || []).join(' ')
    ];
    (product.variants || []).forEach(function (v) {
      if (v) {
        parts.push(v.namaTemplate);
        parts.push(v.modelSku);
      }
    });
    var hay = parts.filter(Boolean).join(' ').toLowerCase();
    if (hay.indexOf(searchLower) === -1) return false;
  }

  if (f.category && String(product.namaKategori || '').toLowerCase() !== String(f.category).toLowerCase()) {
    return false;
  }

  var minP = f.minPrice !== '' && f.minPrice !== null && f.minPrice !== undefined ? Number(f.minPrice) : null;
  var maxP = f.maxPrice !== '' && f.maxPrice !== null && f.maxPrice !== undefined ? Number(f.maxPrice) : null;

  if (minP !== null && isFinite(minP) && minP > 0) {
    if (!product.hasPrice || product.maxPrice < minP) return false;
  }
  if (maxP !== null && isFinite(maxP) && maxP > 0) {
    if (!product.hasPrice || product.minPrice > maxP) return false;
  }

  if (f.inStockOnly && product.hasExplicitStock && !product.inStock) {
    return false;
  }

  if (f.promoOnly && !product.hasDiscount) {
    return false;
  }

  return true;
}

export default {
  name: 'ShopCatalogView',
  components: {
    ShopProductCard
  },
  props: {
    products: {
      type: Array,
      default: function () {
        return [];
      }
    },
    categories: {
      type: Array,
      default: function () {
        return [];
      }
    },
    loading: {
      type: Boolean,
      default: false
    },
    searchQuery: {
      type: String,
      default: ''
    },
    filters: {
      type: Object,
      required: true
    },
    catalogSource: {
      type: String,
      default: ''
    },
    catalogError: {
      type: String,
      default: ''
    }
  },
  emits: ['select-product', 'update-filters', 'clear-search', 'reset-all'],
  data: function () {
    return {
      sheetOpen: false,
      draft: {
        category: '',
        minPrice: '',
        maxPrice: '',
        inStockOnly: false,
        promoOnly: false
      },
      sortTabs: [
        { value: 'newest', label: 'Terbaru' },
        { value: 'price_asc', label: 'Termurah' },
        { value: 'price_desc', label: 'Termahal' },
        { value: 'discount', label: 'Diskon' }
      ],
      pricePresets: [
        { label: '< 50rb', min: '', max: 50000 },
        { label: '50rb – 100rb', min: 50000, max: 100000 },
        { label: '100rb – 200rb', min: 100000, max: 200000 },
        { label: '> 200rb', min: 200000, max: '' }
      ]
    };
  },
  computed: {
    searchLower: function () {
      return String(this.searchQuery || '').trim().toLowerCase();
    },
    activeFilterCount: function () {
      var count = 0;
      if (this.filters.category) count++;
      if (this.filters.minPrice !== '' || this.filters.maxPrice !== '') count++;
      if (this.filters.inStockOnly) count++;
      if (this.filters.promoOnly) count++;
      return count;
    },
    hasAnyFilterOrSearch: function () {
      return Boolean(this.searchLower) || this.activeFilterCount > 0;
    },
    priceChipLabel: function () {
      var min = this.filters.minPrice !== '' ? Number(this.filters.minPrice) : 0;
      var max = this.filters.maxPrice !== '' ? Number(this.filters.maxPrice) : 0;
      if (min > 0 && max > 0) return formatRupiah(min) + ' – ' + formatRupiah(max);
      if (min > 0) return '>= ' + formatRupiah(min);
      return '<= ' + formatRupiah(max);
    },
    filteredProducts: function () {
      var q = this.searchLower;
      var f = this.filters;
      var list = this.products.filter(function (p) {
        return matchesProduct(p, q, f);
      });

      list.sort(function (a, b) {
        if (f.sort === 'price_asc') {
          var pa = a.hasPrice ? a.minPrice : Number.MAX_SAFE_INTEGER;
          var pb = b.hasPrice ? b.minPrice : Number.MAX_SAFE_INTEGER;
          return pa - pb;
        }
        if (f.sort === 'price_desc') {
          return (b.maxPrice || 0) - (a.maxPrice || 0);
        }
        if (f.sort === 'discount') {
          if ((b.maxDiscountPercent || 0) !== (a.maxDiscountPercent || 0)) {
            return (b.maxDiscountPercent || 0) - (a.maxDiscountPercent || 0);
          }
          return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
        }
        return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
      });
      return list;
    },
    previewCount: function () {
      var q = this.searchLower;
      var d = this.draft;
      return this.products.filter(function (p) {
        return matchesProduct(p, q, d);
      }).length;
    }
  },
  methods: {
    setSort: function (val) {
      this.$emit('update-filters', Object.assign({}, this.filters, { sort: val }));
    },
    updateFilter: function (patch) {
      this.$emit('update-filters', Object.assign({}, this.filters, patch));
    },
    openFilterSheet: function () {
      this.draft = {
        category: this.filters.category || '',
        minPrice: this.filters.minPrice !== undefined ? this.filters.minPrice : '',
        maxPrice: this.filters.maxPrice !== undefined ? this.filters.maxPrice : '',
        inStockOnly: Boolean(this.filters.inStockOnly),
        promoOnly: Boolean(this.filters.promoOnly)
      };
      this.sheetOpen = true;
    },
    closeFilterSheet: function () {
      this.sheetOpen = false;
    },
    resetDraft: function () {
      this.draft = {
        category: '',
        minPrice: '',
        maxPrice: '',
        inStockOnly: false,
        promoOnly: false
      };
    },
    applyDraft: function () {
      this.$emit(
        'update-filters',
        Object.assign({}, this.filters, {
          category: this.draft.category,
          minPrice: this.draft.minPrice === null ? '' : String(this.draft.minPrice),
          maxPrice: this.draft.maxPrice === null ? '' : String(this.draft.maxPrice),
          inStockOnly: Boolean(this.draft.inStockOnly),
          promoOnly: Boolean(this.draft.promoOnly)
        })
      );
      this.sheetOpen = false;
    },
    isPresetActive: function (preset) {
      return (
        String(this.draft.minPrice || '') === String(preset.min || '') &&
        String(this.draft.maxPrice || '') === String(preset.max || '')
      );
    },
    applyPreset: function (preset) {
      if (this.isPresetActive(preset)) {
        this.draft.minPrice = '';
        this.draft.maxPrice = '';
      } else {
        this.draft.minPrice = preset.min === '' ? '' : String(preset.min);
        this.draft.maxPrice = preset.max === '' ? '' : String(preset.max);
      }
    }
  }
};
</script>
