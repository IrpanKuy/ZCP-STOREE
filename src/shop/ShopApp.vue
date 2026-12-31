<template>
  <div class="shop-shell">
    <!-- Top Header (Mobile Search Header / Desktop Navbar) -->
    <header v-if="activeTab !== 'detail'" class="shop-header">
      <div class="shop-container">
        <div class="shop-header-inner">
          <button type="button" class="shop-brand-btn" @click="navigate('home')">
            <img src="../assets/zcpstore.jpg" alt="ZCP STORE" class="shop-brand-logo" />
            <span class="shop-brand-text">
              <span class="shop-brand-name">ZCP STORE</span>
              <span class="shop-brand-sub">Official Shop</span>
            </span>
          </button>

          <form class="shop-search-wrap" @submit.prevent="submitSearch">
            <span class="material-symbols-rounded shop-search-icon">search</span>
            <input
              v-model="searchQuery"
              type="search"
              class="shop-search-input"
              placeholder="Cari produk, kategori, varian..."
              aria-label="Cari produk di ZCP STORE"
              @input="onSearchInput"
            />
            <button
              v-if="searchQuery"
              type="button"
              class="shop-search-clear"
              aria-label="Hapus pencarian"
              @click="clearSearch"
            >
              <span class="material-symbols-rounded" style="font-size: 16px;">close</span>
            </button>
          </form>

          <!-- Desktop Nav Links -->
          <nav class="shop-desktop-nav" aria-label="Menu Desktop">
            <button
              type="button"
              class="shop-desktop-link"
              :class="{ active: activeTab === 'home' }"
              @click="navigate('home')"
            >
              Beranda
            </button>
            <button
              type="button"
              class="shop-desktop-link"
              :class="{ active: activeTab === 'catalog' }"
              @click="navigate('catalog')"
            >
              Katalog
            </button>
            <button
              type="button"
              class="shop-desktop-link"
              :class="{ active: activeTab === 'orders' }"
              @click="navigate('orders')"
            >
              Pesanan
            </button>
          </nav>

          <button
            type="button"
            class="shop-icon-btn"
            aria-label="Keranjang Belanja"
            @click="navigate('cart')"
          >
            <span class="material-symbols-rounded" style="font-size: 23px;">shopping_cart</span>
            <span v-if="cartTotalQty > 0" class="shop-cart-badge">
              {{ cartTotalQty > 99 ? '99+' : cartTotalQty }}
            </span>
          </button>
        </div>
      </div>
    </header>

    <!-- Main View -->
    <main class="shop-main" :class="{ 'is-no-bottomnav': activeTab === 'detail' }">
      <shop-home-view
        v-if="activeTab === 'home'"
        :products="products"
        :categories="categories"
        :loading="loading"
        :catalog-source="catalogSource"
        :catalog-error="catalogError"
        @select-product="openProduct"
        @go-catalog="goCatalogWithFilters"
        @refresh="fetchCatalog(true)"
      ></shop-home-view>

      <shop-catalog-view
        v-else-if="activeTab === 'catalog'"
        :products="products"
        :categories="categories"
        :loading="loading"
        :search-query="searchQuery"
        :filters="catalogFilters"
        :catalog-source="catalogSource"
        :catalog-error="catalogError"
        @select-product="openProduct"
        @update-filters="updateCatalogFilters"
        @clear-search="clearSearch"
        @reset-all="resetAllCatalog"
      ></shop-catalog-view>

      <shop-product-detail-view
        v-else-if="activeTab === 'detail'"
        :product="selectedProduct"
        :cart-count="cartTotalQty"
        @back="goBackFromDetail"
        @add-to-cart="handleAddToCart"
        @buy-now="handleBuyNow"
        @open-cart="navigate('cart')"
        @notify="showToast"
      ></shop-product-detail-view>

      <shop-cart-view
        v-else-if="activeTab === 'cart'"
        :items="cartItems"
        @update-qty="updateCartQty"
        @remove-item="removeCartItem"
        @open-product="openProductById"
        @go-catalog="navigate('catalog')"
        @checkout-preview="handleCheckoutPreview"
      ></shop-cart-view>

      <shop-orders-view
        v-else-if="activeTab === 'orders'"
        @go-catalog="navigate('catalog')"
      ></shop-orders-view>
    </main>

    <!-- Bottom Navigation Bar (Mobile — hanya tampil selain halaman Detail) -->
    <nav
      v-if="activeTab !== 'detail'"
      class="shop-bottomnav"
      aria-label="Navigasi Bawah Toko"
    >
      <button
        type="button"
        class="shop-bottomnav-btn"
        :class="{ active: activeTab === 'home' }"
        @click="navigate('home')"
      >
        <span class="material-symbols-rounded" :class="{ filled: activeTab === 'home' }">home</span>
        <span>Beranda</span>
      </button>

      <button
        type="button"
        class="shop-bottomnav-btn"
        :class="{ active: activeTab === 'catalog' }"
        @click="navigate('catalog')"
      >
        <span class="material-symbols-rounded" :class="{ filled: activeTab === 'catalog' }">grid_view</span>
        <span>Katalog</span>
      </button>

      <button
        type="button"
        class="shop-bottomnav-btn"
        :class="{ active: activeTab === 'cart' }"
        @click="navigate('cart')"
      >
        <span class="material-symbols-rounded" :class="{ filled: activeTab === 'cart' }">shopping_cart</span>
        <span v-if="cartTotalQty > 0" class="shop-bottomnav-badge">
          {{ cartTotalQty > 99 ? '99+' : cartTotalQty }}
        </span>
        <span>Keranjang</span>
      </button>

      <button
        type="button"
        class="shop-bottomnav-btn"
        :class="{ active: activeTab === 'orders' }"
        @click="navigate('orders')"
      >
        <span class="material-symbols-rounded" :class="{ filled: activeTab === 'orders' }">receipt_long</span>
        <span>Pesanan</span>
      </button>
    </nav>

    <!-- Toast Notification -->
    <div
      v-if="toast.visible"
      class="shop-toast"
      :class="toast.type ? 'is-' + toast.type : ''"
      role="status"
    >
      <span class="material-symbols-rounded" style="font-size: 18px;">
        {{ toast.type === 'success' ? 'check_circle' : toast.type === 'warning' ? 'info' : 'notifications' }}
      </span>
      <span>{{ toast.message }}</span>
    </div>
  </div>
</template>

<script>
import ShopHomeView from './ShopHomeView.vue';
import ShopCatalogView from './ShopCatalogView.vue';
import ShopProductDetailView from './ShopProductDetailView.vue';
import ShopCartView from './ShopCartView.vue';
import ShopOrdersView from './ShopOrdersView.vue';
import {
  loadStorefrontCatalog,
  loadCart,
  saveCart,
  addToCartList
} from '../services/shopService.js';

function createDefaultFilters() {
  return {
    category: '',
    minPrice: '',
    maxPrice: '',
    inStockOnly: false,
    promoOnly: false,
    sort: 'newest'
  };
}

export default {
  name: 'ShopApp',
  components: {
    ShopHomeView,
    ShopCatalogView,
    ShopProductDetailView,
    ShopCartView,
    ShopOrdersView
  },
  data: function () {
    return {
      products: [],
      categories: [],
      loading: true,
      catalogSource: '',
      catalogError: '',
      activeTab: 'home',
      lastBrowseTab: 'home',
      selectedProductId: '',
      searchQuery: '',
      catalogFilters: createDefaultFilters(),
      cartItems: loadCart(),
      toast: {
        visible: false,
        message: '',
        type: ''
      },
      toastTimer: null
    };
  },
  computed: {
    selectedProduct: function () {
      var id = this.selectedProductId;
      if (!id) return null;
      return (
        this.products.find(function (p) {
          return p.id === id;
        }) || null
      );
    },
    cartTotalQty: function () {
      return this.cartItems.reduce(function (sum, it) {
        return sum + (Number(it && it.qty) || 0);
      }, 0);
    }
  },
  mounted: function () {
    this.applyHashRoute();
    window.addEventListener('hashchange', this.applyHashRoute);
    this.fetchCatalog(false);
  },
  beforeUnmount: function () {
    window.removeEventListener('hashchange', this.applyHashRoute);
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  },
  methods: {
    fetchCatalog: async function (forceRefresh) {
      this.loading = true;
      try {
        var res = await loadStorefrontCatalog({ forceRefresh: Boolean(forceRefresh) });
        this.products = Array.isArray(res.products) ? res.products : [];
        this.categories = Array.isArray(res.categories) ? res.categories : [];
        this.catalogSource = res.source || '';
        this.catalogError = res.error || '';
      } catch (err) {
        this.products = [];
        this.categories = [];
        this.catalogSource = 'error';
        this.catalogError = (err && err.message) || 'Gagal memuat katalog produk.';
      } finally {
        this.loading = false;
      }
    },
    applyHashRoute: function () {
      var raw = String(window.location.hash || '').replace(/^#/, '');
      if (!raw || raw === 'home') {
        this.activeTab = 'home';
        this.lastBrowseTab = 'home';
        return;
      }
      if (raw === 'catalog') {
        this.activeTab = 'catalog';
        this.lastBrowseTab = 'catalog';
        return;
      }
      if (raw === 'cart') {
        this.activeTab = 'cart';
        return;
      }
      if (raw === 'orders') {
        this.activeTab = 'orders';
        return;
      }
      if (raw.indexOf('product/') === 0) {
        var prodId = decodeURIComponent(raw.slice('product/'.length));
        if (prodId) {
          this.selectedProductId = prodId;
          this.activeTab = 'detail';
          window.scrollTo({ top: 0, behavior: 'instant' });
          return;
        }
      }
      this.activeTab = 'home';
    },
    navigate: function (tab) {
      if (tab === 'home' || tab === 'catalog') {
        this.lastBrowseTab = tab;
      }
      this.activeTab = tab;
      if (window.location.hash !== '#' + tab) {
        window.location.hash = '#' + tab;
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    openProduct: function (product) {
      if (!product || !product.id) return;
      if (this.activeTab === 'home' || this.activeTab === 'catalog') {
        this.lastBrowseTab = this.activeTab;
      }
      this.selectedProductId = product.id;
      this.activeTab = 'detail';
      window.location.hash = '#product/' + encodeURIComponent(product.id);
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    openProductById: function (id) {
      var found = this.products.find(function (p) {
        return p.id === id;
      });
      if (found) this.openProduct(found);
    },
    goBackFromDetail: function () {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        this.navigate(this.lastBrowseTab || 'catalog');
      }
    },
    onSearchInput: function () {
      if (this.searchQuery.trim() && this.activeTab !== 'catalog') {
        this.navigate('catalog');
      }
    },
    submitSearch: function () {
      this.navigate('catalog');
    },
    clearSearch: function () {
      this.searchQuery = '';
    },
    goCatalogWithFilters: function (patch) {
      this.catalogFilters = Object.assign(createDefaultFilters(), patch || {});
      this.navigate('catalog');
    },
    updateCatalogFilters: function (nextFilters) {
      this.catalogFilters = Object.assign(createDefaultFilters(), nextFilters || {});
    },
    resetAllCatalog: function () {
      this.searchQuery = '';
      this.catalogFilters = createDefaultFilters();
    },
    handleAddToCart: function (payload) {
      if (!payload || !payload.product) return;
      this.cartItems = addToCartList(
        this.cartItems,
        payload.product,
        payload.variant,
        payload.qty
      );
      this.showToast({
        type: 'success',
        message: 'Ditambahkan ke keranjang (' + payload.qty + ' pcs).'
      });
    },
    handleBuyNow: function () {
      this.showToast({
        type: 'warning',
        message: 'Checkout & pembayaran akan hadir di tahap berikutnya.'
      });
    },
    handleCheckoutPreview: function () {
      this.showToast({
        type: 'warning',
        message: 'Proses Checkout dilewati dulu pada tahap preview tampilan.'
      });
    },
    updateCartQty: function (payload) {
      var key = payload.key;
      var nextQty = Math.round(Number(payload.qty) || 0);
      if (nextQty <= 0) {
        this.removeCartItem(key);
        return;
      }
      this.cartItems = this.cartItems.map(function (it) {
        if (it.key !== key) return it;
        return Object.assign({}, it, { qty: Math.min(it.maxStock || 999, nextQty) });
      });
      saveCart(this.cartItems);
    },
    removeCartItem: function (key) {
      this.cartItems = this.cartItems.filter(function (it) {
        return it.key !== key;
      });
      saveCart(this.cartItems);
      this.showToast({ type: 'default', message: 'Item dihapus dari keranjang.' });
    },
    showToast: function (payload) {
      var msg = typeof payload === 'string' ? payload : (payload && payload.message) || '';
      if (!msg) return;
      if (this.toastTimer) {
        clearTimeout(this.toastTimer);
      }
      this.toast = {
        visible: true,
        message: msg,
        type: (payload && payload.type) || ''
      };
      var self = this;
      this.toastTimer = setTimeout(function () {
        self.toast.visible = false;
      }, 2600);
    }
  }
};
</script>
