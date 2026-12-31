<template>
  <div v-if="!product" class="shop-container">
    <div class="shop-empty">
      <div class="shop-empty-icon">
        <span class="material-symbols-rounded">inventory_2</span>
      </div>
      <h3>Produk Tidak Ditemukan</h3>
      <p>Produk yang kamu cari mungkin sudah dihapus atau belum tersedia.</p>
      <button type="button" class="shop-btn shop-btn-primary shop-btn-sm" @click="$emit('back')">
        Kembali ke Katalog
      </button>
    </div>
  </div>

  <div v-else>
    <!-- Header Sub-Halaman -->
    <div class="shop-detail-header">
      <button type="button" class="shop-detail-back" aria-label="Kembali" @click="$emit('back')">
        <span class="material-symbols-rounded" style="font-size: 20px;">arrow_back</span>
      </button>
      <div class="shop-detail-header-title">{{ product.namaProduk }}</div>
      <button type="button" class="shop-detail-action-icon" aria-label="Bagikan produk" @click="shareProduct">
        <span class="material-symbols-rounded" style="font-size: 19px;">share</span>
      </button>
      <button type="button" class="shop-detail-action-icon" aria-label="Keranjang" @click="$emit('open-cart')">
        <span class="material-symbols-rounded" style="font-size: 20px;">shopping_cart</span>
        <span v-if="cartCount > 0" class="shop-cart-badge">{{ cartCount > 99 ? '99+' : cartCount }}</span>
      </button>
    </div>

    <div class="shop-detail-layout">
      <!-- Kolom Kiri: Galeri Foto 1:1 -->
      <div class="shop-detail-gallery-card">
        <div
          class="shop-carousel"
          @touchstart="onTouchStart"
          @touchend="onTouchEnd"
        >
          <img
            v-if="activeImageUrl && !brokenMap[activeImageUrl]"
            :src="activeImageUrl"
            :alt="product.namaProduk"
            referrerpolicy="no-referrer"
            @error="markBroken(activeImageUrl)"
          />
          <div v-else class="shop-card-placeholder">
            <span class="material-symbols-rounded" style="font-size: 64px;">checkroom</span>
            <span style="font-size: 12px;">Belum ada foto produk</span>
          </div>

          <button
            v-if="galleryImages.length > 1"
            type="button"
            class="shop-carousel-nav prev"
            aria-label="Foto sebelumnya"
            @click="prevImage"
          >
            <span class="material-symbols-rounded">chevron_left</span>
          </button>
          <button
            v-if="galleryImages.length > 1"
            type="button"
            class="shop-carousel-nav next"
            aria-label="Foto berikutnya"
            @click="nextImage"
          >
            <span class="material-symbols-rounded">chevron_right</span>
          </button>

          <span v-if="galleryImages.length > 0" class="shop-carousel-counter">
            {{ activeImageIndex + 1 }}/{{ galleryImages.length }}
          </span>
        </div>

        <div v-if="galleryImages.length > 1" class="shop-thumb-strip">
          <button
            v-for="(url, idx) in galleryImages"
            :key="url + '_' + idx"
            type="button"
            class="shop-thumb"
            :class="{ active: idx === activeImageIndex }"
            @click="activeImageIndex = idx"
          >
            <img
              :src="url"
              :alt="'Thumbnail ' + (idx + 1)"
              referrerpolicy="no-referrer"
              @error="markBroken(url)"
            />
          </button>
        </div>
      </div>

      <!-- Kolom Kanan: Info Harga, Varian, Spesifikasi & Deskripsi -->
      <div class="shop-detail-right-col">
        <!-- Card Harga & Judul -->
        <section class="shop-detail-card">
          <div class="shop-detail-price-wrap">
            <span class="shop-detail-price" :class="{ 'is-promo': activeHasDiscount }">
              {{ activePriceText }}
            </span>
            <span v-if="activeHasDiscount && activeOriginalPrice > 0" class="shop-detail-orig-price">
              {{ formatRupiah(activeOriginalPrice) }}
            </span>
            <span v-if="activeDiscountPercent > 0" class="shop-detail-discount-pill">
              -{{ activeDiscountPercent }}%
            </span>
          </div>

          <h1 class="shop-detail-title">{{ product.namaProduk }}</h1>

          <div class="shop-detail-meta-row">
            <span v-if="product.namaKategori" class="shop-detail-meta-pill">
              <span class="material-symbols-rounded" style="font-size: 14px;">category</span>
              <span>{{ product.namaKategori }}</span>
            </span>

            <span v-if="isCurrentOutOfStock" class="shop-detail-meta-pill is-red">
              <span class="material-symbols-rounded" style="font-size: 14px;">block</span>
              <span>Stok Habis</span>
            </span>
            <span v-else-if="product.hasExplicitStock" class="shop-detail-meta-pill is-green">
              <span class="material-symbols-rounded" style="font-size: 14px;">check_circle</span>
              <span>Stok: {{ currentStockDisplay }}</span>
            </span>
            <span v-else class="shop-detail-meta-pill is-green">
              <span class="material-symbols-rounded" style="font-size: 14px;">palette</span>
              <span>Custom / Ready Order</span>
            </span>
          </div>

          <!-- Tombol Aksi Desktop -->
          <div class="shop-detail-desktop-actions">
            <button
              type="button"
              class="shop-btn shop-btn-outline"
              style="flex: 1;"
              @click="handleAddToCart"
            >
              <span class="material-symbols-rounded" style="font-size: 18px;">add_shopping_cart</span>
              <span>+ Keranjang</span>
            </button>
            <button
              type="button"
              class="shop-btn shop-btn-primary"
              style="flex: 1.2;"
              @click="handleBuyNow"
            >
              <span>Beli Sekarang</span>
            </button>
            <a
              :href="whatsappUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="shop-btn shop-btn-outline"
              style="color: var(--shop-accent-green); border-color: #bbf7d0;"
            >
              <span class="material-symbols-rounded" style="font-size: 18px;">chat</span>
              <span>WA</span>
            </a>
          </div>
        </section>

        <!-- Card Pemilih Varian ala Shopee -->
        <section v-if="hasVariantSelector" class="shop-detail-card">
          <div class="shop-detail-card-title">
            <span>Pilih Varian</span>
            <span v-if="selectedVariantLabel" style="font-size: 11.5px; color: var(--shop-muted); font-weight: 600;">
              {{ selectedVariantLabel }}
            </span>
          </div>

          <!-- Mode 1: Multi-tier Variant Groups (Shopee-style) -->
          <template v-if="product.variantGroups.length > 0">
            <div
              v-for="(group, gIdx) in product.variantGroups"
              :key="group.id || gIdx"
              class="shop-variant-group"
            >
              <div class="shop-variant-group-label">{{ group.name }}</div>
              <div class="shop-variant-options">
                <button
                  v-for="opt in group.options"
                  :key="opt.label"
                  type="button"
                  class="shop-variant-chip"
                  :class="{
                    'with-thumb': Boolean(opt.imageUrl),
                    active: selectedGroupOptions[gIdx] === opt.label,
                    disabled: isGroupOptionOutOfStock(gIdx, opt.label)
                  }"
                  @click="selectGroupOption(gIdx, opt)"
                >
                  <img
                    v-if="opt.imageUrl"
                    :src="opt.imageUrl"
                    :alt="opt.label"
                    referrerpolicy="no-referrer"
                  />
                  <span>{{ opt.label }}</span>
                </button>
              </div>
            </div>
          </template>

          <!-- Mode 2: Daftar Varian Flat (templateSisi) -->
          <template v-else>
            <div class="shop-variant-options">
              <button
                v-for="v in product.variants"
                :key="v.id"
                type="button"
                class="shop-variant-chip"
                :class="{
                  'with-thumb': Boolean(v.imageUrl),
                  active: selectedFlatVariantId === v.id,
                  disabled: product.hasExplicitStock && v.stock <= 0
                }"
                @click="selectFlatVariant(v)"
              >
                <img
                  v-if="v.imageUrl"
                  :src="v.imageUrl"
                  :alt="v.namaTemplate"
                  referrerpolicy="no-referrer"
                />
                <span>{{ v.namaTemplate }}</span>
              </button>
            </div>
          </template>

          <!-- Jumlah -->
          <div class="shop-qty-row">
            <span style="font-size: 13px; font-weight: 600; color: var(--shop-text-2);">Jumlah</span>
            <div class="shop-qty-stepper">
              <button type="button" :disabled="qty <= 1" @click="qty = Math.max(1, qty - 1)">−</button>
              <span>{{ qty }}</span>
              <button type="button" :disabled="qty >= maxQtyAllowed" @click="qty = Math.min(maxQtyAllowed, qty + 1)">+</button>
            </div>
          </div>
        </section>

        <!-- Jika tanpa varian, tetap tampilkan jumlah -->
        <section v-else class="shop-detail-card">
          <div class="shop-qty-row" style="margin-top: 0; padding-top: 0; border-top: none;">
            <span style="font-size: 13px; font-weight: 700;">Jumlah</span>
            <div class="shop-qty-stepper">
              <button type="button" :disabled="qty <= 1" @click="qty = Math.max(1, qty - 1)">−</button>
              <span>{{ qty }}</span>
              <button type="button" :disabled="qty >= maxQtyAllowed" @click="qty = Math.min(maxQtyAllowed, qty + 1)">+</button>
            </div>
          </div>
        </section>

        <!-- Spesifikasi Produk -->
        <section class="shop-detail-card">
          <div class="shop-detail-card-title">
            <span>Spesifikasi Produk</span>
          </div>
          <div class="shop-spec-table">
            <div class="shop-spec-row">
              <span class="shop-spec-key">Kategori</span>
              <span class="shop-spec-val">{{ product.namaKategori || 'Umum' }}</span>
            </div>
            <div class="shop-spec-row">
              <span class="shop-spec-key">Total Varian</span>
              <span class="shop-spec-val">{{ product.variantCount > 0 ? product.variantCount + ' pilihan' : 'Standar' }}</span>
            </div>
            <div v-if="resolvedVariant && resolvedVariant.modelSku" class="shop-spec-row">
              <span class="shop-spec-key">SKU Varian</span>
              <span class="shop-spec-val">{{ resolvedVariant.modelSku }}</span>
            </div>
            <div v-if="activePrintSides.length > 0" class="shop-spec-row">
              <span class="shop-spec-key">Area Sablon</span>
              <span class="shop-spec-val" style="display: flex; flex-wrap: wrap; gap: 5px;">
                <span
                  v-for="side in activePrintSides"
                  :key="side"
                  class="shop-mini-badge is-dark"
                  style="font-size: 11px; padding: 3px 7px;"
                >
                  {{ side }}
                </span>
              </span>
            </div>
          </div>
        </section>

        <!-- Deskripsi Produk (dummy sementara sesuai permintaan user) -->
        <section class="shop-detail-card">
          <div class="shop-detail-card-title">
            <span>Deskripsi Produk</span>
            <span class="shop-desc-dummy-tag">
              <span class="material-symbols-rounded" style="font-size: 12px;">edit_note</span>
              <span>Deskripsi sementara</span>
            </span>
          </div>

          <p class="shop-desc-text">{{ product.description.intro }}</p>
          <ul class="shop-desc-list">
            <li v-for="(line, i) in product.description.highlights" :key="i">{{ line }}</li>
          </ul>
          <p class="shop-desc-text" style="margin-bottom: 0; font-size: 12.5px; color: var(--shop-muted);">
            {{ product.description.note }}
          </p>
        </section>
      </div>
    </div>

    <!-- Sticky Bottom Action Bar (Mobile — menggantikan Bottom Menu) -->
    <div class="shop-detail-actionbar">
      <a
        :href="whatsappUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="shop-detail-wa-btn"
      >
        <span class="material-symbols-rounded" style="font-size: 21px;">chat</span>
        <span>Chat WA</span>
      </a>
      <button type="button" class="shop-detail-cart-btn" @click="handleAddToCart">
        <span class="material-symbols-rounded" style="font-size: 19px;">add_shopping_cart</span>
        <span>+ Keranjang</span>
      </button>
      <button type="button" class="shop-detail-buy-btn" @click="handleBuyNow">
        Beli Sekarang
      </button>
    </div>
  </div>
</template>

<script>
import { formatRupiah, buildWhatsappLink } from '../services/shopService.js';

export default {
  name: 'ShopProductDetailView',
  props: {
    product: {
      type: Object,
      default: null
    },
    cartCount: {
      type: Number,
      default: 0
    }
  },
  emits: ['back', 'add-to-cart', 'buy-now', 'open-cart', 'notify'],
  data: function () {
    return {
      activeImageIndex: 0,
      selectedGroupOptions: [],
      selectedFlatVariantId: '',
      qty: 1,
      brokenMap: {},
      touchStartX: 0
    };
  },
  watch: {
    product: {
      immediate: true,
      handler: function () {
        this.initSelections();
      }
    }
  },
  computed: {
    galleryImages: function () {
      if (!this.product || !Array.isArray(this.product.images)) return [];
      return this.product.images;
    },
    activeImageUrl: function () {
      return this.galleryImages[this.activeImageIndex] || '';
    },
    hasVariantSelector: function () {
      if (!this.product) return false;
      return (
        (this.product.variantGroups && this.product.variantGroups.length > 0) ||
        (this.product.variants && this.product.variants.length > 0)
      );
    },
    resolvedVariant: function () {
      if (!this.product || !Array.isArray(this.product.variants) || !this.product.variants.length) {
        return null;
      }
      if (this.product.variantGroups && this.product.variantGroups.length > 0) {
        var groups = this.product.variantGroups;
        var selected = this.selectedGroupOptions;
        var allSelected = groups.every(function (_, idx) {
          return Boolean(selected[idx]);
        });
        if (!allSelected) return null;

        for (var i = 0; i < this.product.variants.length; i++) {
          var v = this.product.variants[i];
          var matched = groups.every(function (g, idx) {
            var want = String(selected[idx] || '').trim().toLowerCase();
            if (!want) return false;
            if (Array.isArray(v.tierValues) && v.tierValues[idx]) {
              return String(v.tierValues[idx]).trim().toLowerCase() === want;
            }
            if (v.variantAttributes && v.variantAttributes[g.name]) {
              return String(v.variantAttributes[g.name]).trim().toLowerCase() === want;
            }
            return String(v.namaTemplate || '').toLowerCase().indexOf(want) !== -1;
          });
          if (matched) return v;
        }
        return null;
      }
      var targetId = this.selectedFlatVariantId;
      return (
        this.product.variants.find(function (v) {
          return v.id === targetId;
        }) || null
      );
    },
    selectedVariantLabel: function () {
      if (this.resolvedVariant) return this.resolvedVariant.namaTemplate;
      var chosen = (this.selectedGroupOptions || []).filter(Boolean);
      return chosen.join(' / ');
    },
    activePriceText: function () {
      if (this.resolvedVariant && this.resolvedVariant.effectivePrice > 0) {
        return formatRupiah(this.resolvedVariant.effectivePrice);
      }
      if (!this.product || !this.product.hasPrice) return 'Hubungi WA';
      if (this.product.minPrice === this.product.maxPrice) {
        return formatRupiah(this.product.minPrice);
      }
      return formatRupiah(this.product.minPrice) + ' – ' + formatRupiah(this.product.maxPrice);
    },
    activeOriginalPrice: function () {
      if (this.resolvedVariant) {
        return this.resolvedVariant.originalPrice || 0;
      }
      return this.product ? this.product.minOriginalPrice || 0 : 0;
    },
    activeDiscountPercent: function () {
      if (this.resolvedVariant) {
        return this.resolvedVariant.discountPercent || 0;
      }
      return this.product ? this.product.maxDiscountPercent || 0 : 0;
    },
    activeHasDiscount: function () {
      return this.activeDiscountPercent > 0;
    },
    currentStockDisplay: function () {
      if (this.resolvedVariant) return this.resolvedVariant.stock;
      return this.product ? this.product.totalStock : 0;
    },
    isCurrentOutOfStock: function () {
      if (!this.product || !this.product.hasExplicitStock) return false;
      if (this.resolvedVariant) return this.resolvedVariant.stock <= 0;
      return !this.product.inStock;
    },
    maxQtyAllowed: function () {
      if (this.resolvedVariant && this.product && this.product.hasExplicitStock && this.resolvedVariant.stock > 0) {
        return this.resolvedVariant.stock;
      }
      return 99;
    },
    activePrintSides: function () {
      if (this.resolvedVariant && Array.isArray(this.resolvedVariant.sisiList) && this.resolvedVariant.sisiList.length) {
        return this.resolvedVariant.sisiList;
      }
      return (this.product && this.product.namaSisi) || [];
    },
    whatsappUrl: function () {
      return buildWhatsappLink(this.product, this.selectedVariantLabel, this.qty);
    }
  },
  methods: {
    formatRupiah: formatRupiah,
    initSelections: function () {
      this.activeImageIndex = 0;
      this.qty = 1;
      this.brokenMap = {};
      if (!this.product) {
        this.selectedGroupOptions = [];
        this.selectedFlatVariantId = '';
        return;
      }
      if (Array.isArray(this.product.variantGroups) && this.product.variantGroups.length > 0) {
        this.selectedGroupOptions = this.product.variantGroups.map(function (g) {
          return g.options && g.options[0] ? g.options[0].label : '';
        });
        this.selectedFlatVariantId = '';
      } else if (Array.isArray(this.product.variants) && this.product.variants.length > 0) {
        this.selectedGroupOptions = [];
        this.selectedFlatVariantId = this.product.variants[0].id;
      } else {
        this.selectedGroupOptions = [];
        this.selectedFlatVariantId = '';
      }
    },
    markBroken: function (url) {
      this.brokenMap = Object.assign({}, this.brokenMap, { [url]: true });
    },
    prevImage: function () {
      if (this.galleryImages.length <= 1) return;
      this.activeImageIndex =
        (this.activeImageIndex - 1 + this.galleryImages.length) % this.galleryImages.length;
    },
    nextImage: function () {
      if (this.galleryImages.length <= 1) return;
      this.activeImageIndex = (this.activeImageIndex + 1) % this.galleryImages.length;
    },
    onTouchStart: function (e) {
      this.touchStartX = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : 0;
    },
    onTouchEnd: function (e) {
      var endX = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : 0;
      var delta = endX - this.touchStartX;
      if (Math.abs(delta) > 45) {
        if (delta < 0) this.nextImage();
        else this.prevImage();
      }
    },
    focusImageUrl: function (url) {
      if (!url) return;
      var idx = this.galleryImages.indexOf(url);
      if (idx !== -1) this.activeImageIndex = idx;
    },
    selectGroupOption: function (gIdx, opt) {
      var next = this.selectedGroupOptions.slice();
      next[gIdx] = opt.label;
      this.selectedGroupOptions = next;
      this.qty = 1;
      if (opt.imageUrl) {
        this.focusImageUrl(opt.imageUrl);
      } else {
        var self = this;
        this.$nextTick(function () {
          if (self.resolvedVariant && self.resolvedVariant.imageUrl) {
            self.focusImageUrl(self.resolvedVariant.imageUrl);
          }
        });
      }
    },
    selectFlatVariant: function (v) {
      this.selectedFlatVariantId = v.id;
      this.qty = 1;
      if (v.imageUrl) {
        this.focusImageUrl(v.imageUrl);
      }
    },
    isGroupOptionOutOfStock: function (gIdx, label) {
      if (!this.product || !this.product.hasExplicitStock || !this.product.variants.length) {
        return false;
      }
      var want = String(label || '').trim().toLowerCase();
      var gName = this.product.variantGroups[gIdx] ? this.product.variantGroups[gIdx].name : '';
      var matching = this.product.variants.filter(function (v) {
        if (Array.isArray(v.tierValues) && v.tierValues[gIdx]) {
          return String(v.tierValues[gIdx]).trim().toLowerCase() === want;
        }
        if (gName && v.variantAttributes && v.variantAttributes[gName]) {
          return String(v.variantAttributes[gName]).trim().toLowerCase() === want;
        }
        return String(v.namaTemplate || '').toLowerCase().indexOf(want) !== -1;
      });
      if (!matching.length) return false;
      return matching.every(function (v) { return (v.stock || 0) <= 0; });
    },
    handleAddToCart: function () {
      if (this.isCurrentOutOfStock) {
        this.$emit('notify', { type: 'warning', message: 'Stok varian ini sedang habis.' });
        return;
      }
      this.$emit('add-to-cart', {
        product: this.product,
        variant: this.resolvedVariant,
        qty: this.qty
      });
    },
    handleBuyNow: function () {
      this.$emit('buy-now', {
        product: this.product,
        variant: this.resolvedVariant,
        qty: this.qty
      });
    },
    shareProduct: function () {
      var url = window.location.href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(url)
          .then(
            function () {
              this.$emit('notify', { type: 'success', message: 'Link produk disalin!' });
            }.bind(this)
          )
          .catch(
            function () {
              this.$emit('notify', { type: 'default', message: 'Salin link dari address bar browser.' });
            }.bind(this)
          );
      } else {
        this.$emit('notify', { type: 'default', message: 'Salin link dari address bar browser.' });
      }
    }
  }
};
</script>
