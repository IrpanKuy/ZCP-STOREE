<template>
  <div class="shop-container">
    <!-- Tab Status Pesanan ala Shopee -->
    <div class="shop-order-tabs">
      <button
        v-for="tab in statusTabs"
        :key="tab.value"
        type="button"
        class="shop-sort-tab"
        :class="{ active: activeStatus === tab.value }"
        @click="activeStatus = tab.value"
      >
        {{ tab.label }}
      </button>
    </div>

    <div class="shop-empty" style="margin-top: 14px;">
      <div class="shop-empty-icon">
        <span class="material-symbols-rounded">receipt_long</span>
      </div>
      <h3>Belum Ada Pesanan</h3>
      <p>
        Fitur <strong>Checkout, pembayaran otomatis, dan pelacakan pesanan</strong> (termasuk resi ekspedisi &amp; COD) akan diaktifkan pada tahap berikutnya.
      </p>
      <button type="button" class="shop-btn shop-btn-primary shop-btn-sm" @click="$emit('go-catalog')">
        <span class="material-symbols-rounded" style="font-size: 17px;">grid_view</span>
        <span>Jelajahi Katalog</span>
      </button>
    </div>
  </div>
</template>

<script>
export default {
  name: 'ShopOrdersView',
  emits: ['go-catalog'],
  data: function () {
    return {
      activeStatus: 'all',
      statusTabs: [
        { value: 'all', label: 'Semua' },
        { value: 'unpaid', label: 'Belum Bayar' },
        { value: 'processing', label: 'Diproses' },
        { value: 'shipped', label: 'Dikirim' },
        { value: 'done', label: 'Selesai' }
      ]
    };
  }
};
</script>
