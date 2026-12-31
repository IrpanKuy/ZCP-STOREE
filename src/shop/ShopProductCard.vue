<template>
  <button
    type="button"
    class="shop-card"
    :aria-label="'Lihat detail ' + product.namaProduk"
    @click="$emit('select', product)"
  >
    <div class="shop-card-media">
      <img
        v-if="product.imageUrl && !imgBroken"
        :src="product.imageUrl"
        :alt="product.namaProduk"
        class="shop-card-img"
        loading="lazy"
        referrerpolicy="no-referrer"
        @error="imgBroken = true"
      />
      <div v-else class="shop-card-placeholder">
        <span class="material-symbols-rounded">checkroom</span>
      </div>

      <span v-if="product.hasDiscount" class="shop-card-discount">
        -{{ product.maxDiscountPercent }}%
      </span>

      <span v-if="product.hasExplicitStock && !product.inStock" class="shop-card-tag is-soldout">
        Habis
      </span>
      <span v-else-if="product.namaKategori" class="shop-card-tag">
        {{ product.namaKategori }}
      </span>
    </div>

    <div class="shop-card-body">
      <h3 class="shop-card-title">{{ product.namaProduk }}</h3>

      <div class="shop-card-badges">
        <span v-if="product.hasExplicitStock && product.inStock" class="shop-mini-badge is-green">
          Ready Stock
        </span>
        <span v-if="product.denganSisi && product.namaSisi.length" class="shop-mini-badge is-dark">
          {{ product.namaSisi.length }} Sisi
        </span>
        <span v-else-if="product.variantCount > 1" class="shop-mini-badge is-dark">
          {{ product.variantCount }} Varian
        </span>
      </div>

      <div class="shop-card-price-row">
        <div class="shop-card-price" :class="{ 'is-promo': product.hasDiscount }">
          {{ priceDisplay }}
        </div>
        <div v-if="product.hasDiscount && product.minOriginalPrice > product.minPrice" class="shop-card-original-price">
          {{ formatRupiah(product.minOriginalPrice) }}
        </div>
      </div>

      <div class="shop-card-meta">
        <span>
          <template v-if="product.hasExplicitStock">
            Stok {{ product.totalStock }}
          </template>
          <template v-else>
            Custom / Order
          </template>
        </span>
        <span v-if="product.variantCount > 0">
          {{ product.variantCount }} pilihan
        </span>
      </div>
    </div>
  </button>
</template>

<script>
import { formatRupiah } from '../services/shopService.js';

export default {
  name: 'ShopProductCard',
  props: {
    product: {
      type: Object,
      required: true
    }
  },
  emits: ['select'],
  data: function () {
    return {
      imgBroken: false
    };
  },
  watch: {
    'product.imageUrl': function () {
      this.imgBroken = false;
    }
  },
  computed: {
    priceDisplay: function () {
      if (!this.product || !this.product.hasPrice) {
        return 'Tanya Harga';
      }
      if (this.product.minPrice === this.product.maxPrice) {
        return formatRupiah(this.product.minPrice);
      }
      return formatRupiah(this.product.minPrice) + ' – ' + formatRupiah(this.product.maxPrice);
    }
  },
  methods: {
    formatRupiah: formatRupiah
  }
};
</script>
