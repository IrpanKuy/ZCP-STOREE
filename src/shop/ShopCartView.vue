<template>
  <div class="shop-container">
    <div class="shop-section" style="margin-top: 14px;">
      <div class="shop-section-head">
        <h2 class="shop-section-title">
          <span class="material-symbols-rounded" style="font-size: 20px;">shopping_cart</span>
          <span>Keranjang Belanja</span>
        </h2>
        <span style="font-size: 12px; color: var(--shop-muted); font-weight: 600;">
          {{ totalQty }} item
        </span>
      </div>

      <div v-if="items.length === 0" class="shop-empty">
        <div class="shop-empty-icon">
          <span class="material-symbols-rounded">shopping_bag</span>
        </div>
        <h3>Keranjang Masih Kosong</h3>
        <p>Yuk jelajahi katalog ZCP STORE dan tambahkan produk favoritmu ke keranjang.</p>
        <button type="button" class="shop-btn shop-btn-primary shop-btn-sm" @click="$emit('go-catalog')">
          Belanja Sekarang
        </button>
      </div>

      <template v-else>
        <div class="shop-notice is-warning" style="margin-top: 0;">
          <span class="material-symbols-rounded" style="font-size: 18px; flex-shrink: 0;">info</span>
          <div class="shop-notice-text">
            Keranjang tersimpan sementara di perangkat ini. Proses <strong>Checkout, ongkir ekspedisi, dan pembayaran</strong> akan diaktifkan pada tahap berikutnya.
          </div>
        </div>

        <div class="shop-cart-list">
          <div v-for="item in items" :key="item.key" class="shop-cart-item">
            <div class="shop-cart-thumb" style="cursor: pointer;" @click="$emit('open-product', item.productId)">
              <img
                v-if="item.imageUrl"
                :src="item.imageUrl"
                :alt="item.namaProduk"
                referrerpolicy="no-referrer"
              />
              <div v-else class="shop-card-placeholder">
                <span class="material-symbols-rounded" style="font-size: 26px;">checkroom</span>
              </div>
            </div>

            <div class="shop-cart-info">
              <h3 class="shop-cart-title" style="cursor: pointer;" @click="$emit('open-product', item.productId)">
                {{ item.namaProduk }}
              </h3>
              <span class="shop-cart-variant">{{ item.variantLabel }}</span>

              <div class="shop-cart-bottom">
                <div>
                  <div style="font-size: 14px; font-weight: 800;" :style="item.originalPrice > item.unitPrice ? 'color: var(--shop-accent-red);' : ''">
                    {{ item.unitPrice > 0 ? formatRupiah(item.unitPrice) : 'Tanya Harga' }}
                  </div>
                  <div v-if="item.originalPrice > item.unitPrice" class="shop-card-original-price">
                    {{ formatRupiah(item.originalPrice) }}
                  </div>
                </div>

                <div style="display: flex; align-items: center; gap: 6px;">
                  <div class="shop-qty-stepper">
                    <button type="button" @click="$emit('update-qty', { key: item.key, qty: item.qty - 1 })">−</button>
                    <span>{{ item.qty }}</span>
                    <button type="button" @click="$emit('update-qty', { key: item.key, qty: item.qty + 1 })">+</button>
                  </div>
                  <button
                    type="button"
                    class="shop-sheet-close"
                    style="width: 30px; height: 30px; color: var(--shop-accent-red);"
                    aria-label="Hapus item"
                    @click="$emit('remove-item', item.key)"
                  >
                    <span class="material-symbols-rounded" style="font-size: 17px;">delete</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="shop-cart-summary">
          <div>
            <div style="font-size: 11.5px; color: var(--shop-muted); font-weight: 600;">Estimasi Subtotal</div>
            <div style="font-size: 18px; font-weight: 800;">{{ formatRupiah(subtotal) }}</div>
          </div>
          <button type="button" class="shop-btn shop-btn-primary" @click="$emit('checkout-preview')">
            <span>Checkout</span>
            <span class="material-symbols-rounded" style="font-size: 18px;">arrow_forward</span>
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<script>
import { formatRupiah } from '../services/shopService.js';

export default {
  name: 'ShopCartView',
  props: {
    items: {
      type: Array,
      default: function () {
        return [];
      }
    }
  },
  emits: ['update-qty', 'remove-item', 'open-product', 'go-catalog', 'checkout-preview'],
  computed: {
    totalQty: function () {
      return this.items.reduce(function (sum, it) {
        return sum + (Number(it.qty) || 0);
      }, 0);
    },
    subtotal: function () {
      return this.items.reduce(function (sum, it) {
        return sum + (Number(it.unitPrice) || 0) * (Number(it.qty) || 0);
      }, 0);
    }
  },
  methods: {
    formatRupiah: formatRupiah
  }
};
</script>
