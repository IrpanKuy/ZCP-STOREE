<template>
  <div class="shop-container">
    <!-- Status Notice jika fallback / permission denied -->
    <div v-if="catalogSource === 'admin_fallback'" class="shop-notice is-warning">
      <span class="material-symbols-rounded" style="font-size: 20px; flex-shrink: 0;">info</span>
      <div class="shop-notice-text">
        <strong>Mode Preview Admin:</strong> Katalog saat ini diambil dari <code>master_produk</code> (HPP sudah disaring otomatis). Untuk akses pengunjung publik tanpa login, deploy <code>firestore.rules</code> lalu klik <strong>Sinkronkan Katalog Toko</strong> di menu Master Produk Admin.
      </div>
    </div>

    <div v-else-if="catalogSource === 'permission_denied'" class="shop-notice is-danger">
      <span class="material-symbols-rounded" style="font-size: 20px; flex-shrink: 0;">lock</span>
      <div class="shop-notice-text">
        {{ catalogError }}
      </div>
    </div>

    <!-- Hero Banner ZCP Store -->
    <section class="shop-hero">
      <div class="shop-hero-content">
        <div class="shop-hero-pill">
          <span class="material-symbols-rounded" style="font-size: 14px;">verified</span>
          <span>Official Store • ZCP STORE</span>
        </div>
        <h1>Belanja Produk &amp; Sablon Berkualitas</h1>
        <p>
          Temukan koleksi terbaik dengan pilihan varian lengkap, kualitas sablon rapi, dan proses cepat langsung dari workshop ZCP STORE.
        </p>
        <div class="shop-hero-actions">
          <button
            type="button"
            class="shop-btn shop-btn-white"
            @click="$emit('go-catalog', {})"
          >
            <span class="material-symbols-rounded" style="font-size: 18px;">grid_view</span>
            <span>Lihat Semua Katalog</span>
          </button>
          <button
            v-if="promoProducts.length > 0"
            type="button"
            class="shop-btn shop-btn-ghost-white"
            @click="$emit('go-catalog', { promoOnly: true })"
          >
            <span class="material-symbols-rounded" style="font-size: 18px;">local_offer</span>
            <span>Promo ({{ promoProducts.length }})</span>
          </button>
        </div>
      </div>

      <div class="shop-hero-media">
        <div class="shop-hero-logo-card">
          <img src="../assets/zcpstore.jpg" alt="ZCP STORE" />
        </div>
      </div>
    </section>

    <!-- Trust / Highlight Strip -->
    <section class="shop-trust-strip" aria-label="Keunggulan Toko">
      <div class="shop-trust-item">
        <span class="material-symbols-rounded">workspace_premium</span>
        <span class="shop-trust-label">Kualitas Sablon Rapi</span>
      </div>
      <div class="shop-trust-item">
        <span class="material-symbols-rounded">local_shipping</span>
        <span class="shop-trust-label">Kirim ke Seluruh ID</span>
      </div>
      <div class="shop-trust-item">
        <span class="material-symbols-rounded">support_agent</span>
        <span class="shop-trust-label">Respon Cepat WA</span>
      </div>
    </section>

    <!-- Strip Kategori Horizontal -->
    <section v-if="categories.length > 0" class="shop-section">
      <div class="shop-section-head">
        <h2 class="shop-section-title">Kategori Produk</h2>
        <button
          type="button"
          class="shop-section-link"
          @click="$emit('go-catalog', {})"
        >
          <span>Semua</span>
          <span class="material-symbols-rounded" style="font-size: 16px;">chevron_right</span>
        </button>
      </div>

      <div class="shop-cat-strip">
        <button
          type="button"
          class="shop-cat-pill active"
          @click="$emit('go-catalog', { category: '' })"
        >
          <span>Semua Produk</span>
          <span class="shop-cat-count">{{ products.length }}</span>
        </button>
        <button
          v-for="cat in categories"
          :key="cat.id"
          type="button"
          class="shop-cat-pill"
          @click="$emit('go-catalog', { category: cat.namaKategori })"
        >
          <span>{{ cat.namaKategori }}</span>
          <span v-if="cat.count" class="shop-cat-count">{{ cat.count }}</span>
        </button>
      </div>
    </section>

    <!-- Sedang Promo (hanya muncul bila ada produk diskon) -->
    <section v-if="!loading && promoProducts.length > 0" class="shop-section">
      <div class="shop-promo-box">
        <div class="shop-section-head" style="margin-bottom: 10px;">
          <h2 class="shop-section-title" style="color: var(--shop-accent-red);">
            <span class="material-symbols-rounded filled" style="font-size: 20px;">local_fire_department</span>
            <span>Sedang Promo</span>
          </h2>
          <button
            type="button"
            class="shop-section-link"
            @click="$emit('go-catalog', { promoOnly: true, sort: 'discount' })"
          >
            <span>Lihat Semua</span>
            <span class="material-symbols-rounded" style="font-size: 16px;">chevron_right</span>
          </button>
        </div>

        <div class="shop-promo-strip">
          <shop-product-card
            v-for="item in promoProducts.slice(0, 8)"
            :key="'promo_' + item.id"
            :product="item"
            @select="$emit('select-product', $event)"
          ></shop-product-card>
        </div>
      </div>
    </section>

    <!-- Grid Rekomendasi Produk -->
    <section class="shop-section">
      <div class="shop-section-head">
        <h2 class="shop-section-title">Rekomendasi Untukmu</h2>
        <button
          v-if="products.length > 0"
          type="button"
          class="shop-section-link"
          @click="$emit('go-catalog', {})"
        >
          <span>Lihat Katalog</span>
          <span class="material-symbols-rounded" style="font-size: 16px;">chevron_right</span>
        </button>
      </div>

      <!-- Loading Skeleton -->
      <div v-if="loading" class="shop-product-grid">
        <div v-for="n in 6" :key="n" class="shop-skeleton-card">
          <div class="shop-skel shop-skel-img"></div>
          <div class="shop-skel shop-skel-line"></div>
          <div class="shop-skel shop-skel-line short"></div>
        </div>
      </div>

      <!-- Empty State -->
      <div v-else-if="products.length === 0" class="shop-empty">
        <div class="shop-empty-icon">
          <span class="material-symbols-rounded">inventory_2</span>
        </div>
        <h3>Belum Ada Produk Ditampilkan</h3>
        <p>
          {{ catalogSource === 'permission_denied'
            ? 'Selesaikan deployment firestore.rules dan sinkronisasi katalog dari Dashboard Admin terlebih dahulu.'
            : 'Tambahkan produk di Master Produk Admin lalu klik Sinkronkan Katalog Toko untuk menampilkannya di sini.' }}
        </p>
        <button
          type="button"
          class="shop-btn shop-btn-primary shop-btn-sm"
          @click="$emit('refresh')"
        >
          <span class="material-symbols-rounded" style="font-size: 17px;">refresh</span>
          <span>Muat Ulang</span>
        </button>
      </div>

      <!-- Product Grid -->
      <template v-else>
        <div class="shop-product-grid">
          <shop-product-card
            v-for="item in featuredProducts"
            :key="item.id"
            :product="item"
            @select="$emit('select-product', $event)"
          ></shop-product-card>
        </div>

        <div v-if="products.length > featuredProducts.length" style="text-align: center; margin-top: 16px;">
          <button
            type="button"
            class="shop-btn shop-btn-outline"
            @click="$emit('go-catalog', {})"
          >
            <span>Lihat Semua {{ products.length }} Produk</span>
            <span class="material-symbols-rounded" style="font-size: 18px;">arrow_forward</span>
          </button>
        </div>
      </template>
    </section>
  </div>
</template>

<script>
import ShopProductCard from './ShopProductCard.vue';

export default {
  name: 'ShopHomeView',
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
    catalogSource: {
      type: String,
      default: ''
    },
    catalogError: {
      type: String,
      default: ''
    }
  },
  emits: ['select-product', 'go-catalog', 'refresh'],
  computed: {
    promoProducts: function () {
      return this.products
        .filter(function (p) {
          return Boolean(p && p.hasDiscount);
        })
        .sort(function (a, b) {
          return (b.maxDiscountPercent || 0) - (a.maxDiscountPercent || 0);
        });
    },
    featuredProducts: function () {
      return this.products.slice(0, 12);
    }
  }
};
</script>
