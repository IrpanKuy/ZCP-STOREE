<template>
<div
  v-if="visible"
  class="modal-overlay"
  role="dialog"
  aria-modal="true"
  aria-label="Cetak Resi Shopee PDF"
  @click.self="handleClose"
>
  <div class="modal-card modal-lg shopee-resi-modal">
    <div class="modal-header">
      <div style="min-width: 0;">
        <h3 class="modal-title" style="display: flex; align-items: center; gap: 8px; margin: 0;">
          <span class="material-symbols-rounded" style="color: var(--shopee-accent);">local_printshop</span>
          <span>Resi Shopee PDF</span>
        </h3>
        <p class="modal-subtitle" style="margin-top: 2px;">
          <template v-if="loading">Memproses resi resmi dari Shopee API...</template>
          <template v-else-if="errorMessage">Proses cetak resi gagal.</template>
          <template v-else-if="result && result.pdfBlob">
            {{ result.fileName }} &bull; {{ result.pageCount }} halaman
          </template>
          <template v-else>Ringkasan hasil cetak resi</template>
        </p>
      </div>
      <button
        type="button"
        class="btn btn-ghost btn-icon"
        :disabled="loading"
        aria-label="Tutup modal resi"
        @click="handleClose"
      >
        <span class="material-symbols-rounded">close</span>
      </button>
    </div>

    <div class="modal-body shopee-resi-modal-body">
      <!-- State Loading / Progress -->
      <div v-if="loading" class="shopee-resi-progress-wrap">
        <div class="spinner spinner-lg" style="margin: 0 auto 14px;"></div>
        <div class="shopee-resi-progress-label">
          {{ (progress && progress.label) || 'Menyiapkan permintaan resi...' }}
        </div>
        <div v-if="progress && progress.detail" class="form-hint" style="margin-top: 4px;">
          {{ progress.detail }}
        </div>
        <div class="shopee-resi-progress-track">
          <div
            class="shopee-resi-progress-fill"
            :style="{ width: Math.min(100, Math.max(4, (progress && progress.percent) || 5)) + '%' }"
          ></div>
        </div>
        <div class="form-hint" style="margin-top: 8px; font-size: 12px;">
          Jangan tutup halaman ini sampai semua resi selesai digabungkan menjadi 1 file PDF.
        </div>
      </div>

      <!-- State Error Total -->
      <div v-else-if="errorMessage" class="alert alert-danger" role="alert" style="margin-bottom: 0;">
        <span class="material-symbols-rounded">error</span>
        <div>
          <div style="font-weight: 700; margin-bottom: 2px;">Gagal Membuat Resi PDF</div>
          <div>{{ errorMessage }}</div>
        </div>
      </div>

      <!-- State Hasil -->
      <template v-else-if="result">
        <!-- Summary Banner -->
        <div
          v-if="result.succeededOrders && result.succeededOrders.length > 0"
          class="shopee-resi-summary-banner is-success"
        >
          <span class="material-symbols-rounded" style="font-size: 22px;">check_circle</span>
          <div style="flex: 1; min-width: 0;">
            <div style="font-weight: 700; font-size: 14px;">
              Berhasil menggabungkan {{ result.succeededOrders.length }} resi ke dalam 1 file PDF
              ({{ result.pageCount }} halaman)
            </div>
            <div class="form-hint" style="margin-top: 2px;">
              Periksa preview di bawah, lalu klik Print PDF atau Unduh 1 File PDF untuk menyimpan file.
            </div>
          </div>
        </div>

        <div
          v-else
          class="shopee-resi-summary-banner is-error"
        >
          <span class="material-symbols-rounded" style="font-size: 22px;">warning</span>
          <div style="flex: 1; min-width: 0;">
            <div style="font-weight: 700; font-size: 14px;">
              Tidak ada resi yang berhasil dibuat
            </div>
            <div class="form-hint" style="margin-top: 2px;">
              Periksa alasan kegagalan pada daftar pesanan di bawah ini.
            </div>
          </div>
        </div>

        <!-- Daftar Pesanan Gagal (Partial / Full Failure) -->
        <div
          v-if="result.failedOrders && result.failedOrders.length > 0"
          class="shopee-resi-failed-box"
        >
          <div class="shopee-resi-failed-head">
            <div style="display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13px;">
              <span class="material-symbols-rounded" style="font-size: 18px; color: var(--accent-warning);">warning</span>
              <span>{{ result.failedOrders.length }} pesanan gagal dibuat resinya</span>
            </div>
            <button
              v-if="hasRetryableFailures"
              type="button"
              class="btn btn-secondary btn-sm"
              @click="$emit('retry-failed')"
            >
              <span class="material-symbols-rounded" style="font-size: 15px;">refresh</span>
              <span>Coba Lagi yang Gagal</span>
            </button>
          </div>
          <div class="shopee-resi-failed-list">
            <div
              v-for="(fail, fIdx) in result.failedOrders"
              :key="fail.orderSn + '_' + fIdx"
              class="shopee-resi-failed-item"
            >
              <div class="shopee-resi-failed-meta">
                <strong>{{ fail.orderSn }}</strong>
                <span v-if="fail.namaPemesan" class="form-hint"> &bull; {{ fail.namaPemesan }}</span>
                <span v-if="fail.expedisi" class="form-hint"> ({{ fail.expedisi }})</span>
              </div>
              <div class="shopee-resi-failed-reason">{{ fail.reason }}</div>
            </div>
          </div>
        </div>

        <!-- Inline Preview PDF -->
        <div v-if="result.pdfUrl" class="shopee-resi-preview-wrap">
          <iframe
            ref="pdfFrame"
            :src="result.pdfUrl"
            class="shopee-resi-iframe"
            title="Preview Resi Shopee PDF"
          ></iframe>
        </div>
      </template>
    </div>

    <div class="modal-footer" style="justify-content: space-between; flex-wrap: wrap; gap: 8px;">
      <div class="form-hint">
        <template v-if="!loading && result && result.pdfBlob">
          Format: {{ result.documentType === 'NORMAL_AIR_WAYBILL' ? 'Normal (A4)' : 'Thermal (100×150 mm)' }}
        </template>
      </div>
      <div class="action-group">
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="loading"
          @click="handleClose"
        >
          Tutup
        </button>
        <button
          v-if="!loading && result && result.pdfUrl"
          type="button"
          class="btn btn-secondary"
          @click="printPdf"
        >
          <span class="material-symbols-rounded" style="font-size: 17px;">print</span>
          <span>Print PDF</span>
        </button>
        <button
          v-if="!loading && result && result.pdfBlob"
          type="button"
          class="btn btn-shopee-resi"
          @click="$emit('download')"
        >
          <span class="material-symbols-rounded" style="font-size: 17px;">download</span>
          <span>Unduh 1 File PDF</span>
        </button>
      </div>
    </div>
  </div>
</div>
</template>

<script>
export default {
  name: 'ShopeeResiModal',
  props: {
    visible: { type: Boolean, default: false },
    loading: { type: Boolean, default: false },
    progress: {
      type: Object,
      default: function () {
        return { percent: 0, label: '', detail: '' };
      }
    },
    result: {
      type: Object,
      default: null
    },
    errorMessage: { type: String, default: '' }
  },
  emits: ['close', 'download', 'retry-failed'],
  computed: {
    hasRetryableFailures: function () {
      if (!this.result || !Array.isArray(this.result.failedOrders)) return false;
      return this.result.failedOrders.some(function (f) {
        return Boolean(f && f.orderRef);
      });
    }
  },
  mounted: function () {
    window.addEventListener('keydown', this.handleKeydown);
  },
  beforeUnmount: function () {
    window.removeEventListener('keydown', this.handleKeydown);
  },
  methods: {
    handleClose: function () {
      if (this.loading) return;
      this.$emit('close');
    },
    handleKeydown: function (event) {
      if (event && event.key === 'Escape' && this.visible && !this.loading) {
        this.handleClose();
      }
    },
    printPdf: function () {
      if (!this.result || !this.result.pdfUrl) return;
      var frame = this.$refs.pdfFrame;
      try {
        if (frame && frame.contentWindow && typeof frame.contentWindow.print === 'function') {
          frame.contentWindow.focus();
          frame.contentWindow.print();
          return;
        }
      } catch (e) {}
      window.open(this.result.pdfUrl, '_blank', 'noopener');
    }
  }
};
</script>
