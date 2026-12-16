<template>
  <div
    v-if="visible && order"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    aria-label="Chat Pembeli (Read Only)"
    @click.self="$emit('close')"
  >
    <div class="modal-card modal-lg buyer-chat-modal-card">
      <div class="modal-header">
        <div>
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <h3 class="modal-title" style="margin: 0;">Chat Pembeli</h3>
            <span class="status-badge neutral" style="font-size: 11px;">Read Only</span>
          </div>
          <p class="modal-subtitle">
            <strong>{{ order.namaPemesan || 'Pembeli' }}</strong>
            <template v-if="order.shopeeBuyerUsername">
              (@{{ order.shopeeBuyerUsername }})
            </template>
            <template v-if="order.shopeeOrderSn">
              &bull; {{ order.shopeeOrderSn }}
            </template>
          </p>
        </div>

        <div class="action-group">
          <button
            v-if="isShopeeOrder"
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="loading"
            title="Muat ulang percakapan dari Shopee"
            @click="loadChat"
          >
            <span v-if="loading" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 16px;">refresh</span>
            <span>Refresh</span>
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-icon"
            aria-label="Tutup chat"
            @click="$emit('close')"
          >
            <span class="material-symbols-rounded">close</span>
          </button>
        </div>
      </div>

      <div class="modal-body buyer-chat-modal-body">
        <!-- Catatan / Pesan saat Checkout -->
        <div v-if="effectiveBuyerNote" class="buyer-chat-note-banner">
          <span class="material-symbols-rounded" style="font-size: 18px; flex-shrink: 0;">sticky_note_2</span>
          <div>
            <div style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em;">
              Pesan / Catatan Pembeli
            </div>
            <div style="font-size: 13px; margin-top: 2px; white-space: pre-wrap;">{{ effectiveBuyerNote }}</div>
          </div>
        </div>

        <!-- Status Loading -->
        <div v-if="loading" class="empty-state" style="padding: 36px 16px;">
          <div class="spinner spinner-lg" style="margin: 0 auto 12px;"></div>
          <p style="margin: 0 auto;">Mengambil riwayat chat pembeli dari Shopee...</p>
        </div>

        <!-- Peringatan Error / Belum Ada Akses Chat API -->
        <div v-else-if="errorMsg" class="alert alert-warning" style="margin-bottom: 0;">
          <span class="material-symbols-rounded">info</span>
          <div>
            <div style="font-weight: 700; margin-bottom: 2px;">Riwayat chat Shopee belum dapat dimuat</div>
            <div style="font-size: 13px;">{{ errorMsg }}</div>
          </div>
        </div>

        <!-- Pesanan Non-Shopee -->
        <div v-else-if="!isShopeeOrder" class="empty-state" style="padding: 28px 16px;">
          <div class="empty-state-icon">
            <span class="material-symbols-rounded">forum</span>
          </div>
          <h3 style="margin: 0 0 6px;">Pesanan Non-Shopee</h3>
          <p style="margin: 0 auto;">
            Riwayat chat otomatis hanya tersedia untuk pesanan Shopee yang terhubung dengan Shopee API.
          </p>
        </div>

        <!-- Kosong -->
        <div v-else-if="!messages.length" class="empty-state" style="padding: 32px 16px;">
          <div class="empty-state-icon">
            <span class="material-symbols-rounded">chat_bubble_outline</span>
          </div>
          <h3 style="margin: 0 0 6px;">Belum ada percakapan chat</h3>
          <p style="margin: 0 auto;">
            Pembeli ini belum memiliki riwayat chat dengan toko atau percakapan tidak ditemukan di Shopee.
          </p>
          <p v-if="debugSummaryText" class="form-hint" style="margin: 8px auto 0; max-width: 420px; font-size: 11.5px;">
            {{ debugSummaryText }}
          </p>
        </div>

        <!-- Daftar Pesan Read-Only -->
        <div v-else class="buyer-chat-thread">
          <div
            v-for="msg in messages"
            :key="msg.messageId || msg.timestamp + '_' + msg.text"
            class="buyer-chat-row"
            :class="msg.isSeller ? 'is-seller' : 'is-buyer'"
          >
            <div class="buyer-chat-bubble" :class="msg.isSeller ? 'is-seller' : 'is-buyer'">
              <div class="buyer-chat-sender">
                <span>{{ msg.senderLabel }}</span>
                <span class="buyer-chat-time">{{ formatMsgTime(msg.timestamp) }}</span>
              </div>
              <div v-if="msg.imageUrl" class="buyer-chat-media">
                <a :href="msg.imageUrl" target="_blank" rel="noopener noreferrer">
                  <img :src="msg.imageUrl" alt="Lampiran chat" referrerpolicy="no-referrer" />
                </a>
              </div>
              <div v-if="msg.text" class="buyer-chat-text">{{ msg.text }}</div>
              <div v-else-if="!msg.imageUrl" class="buyer-chat-text" style="font-style: italic; opacity: 0.75;">
                [{{ msg.messageType || 'pesan' }}]
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-footer" style="justify-content: space-between;">
        <span class="form-hint" style="font-size: 12px;">
          Mode baca saja — balas chat dilakukan langsung melalui Shopee Seller Centre.
        </span>
        <button type="button" class="btn btn-secondary" @click="$emit('close')">
          Tutup
        </button>
      </div>
    </div>
  </div>
</template>

<script>
import { ZcpShopeeGatewayService } from '../services/shopeeGatewayService.js';

export default {
  name: 'BuyerChatModal',
  props: {
    visible: { type: Boolean, default: false },
    order: { type: Object, default: null }
  },
  emits: ['close'],
  data: function () {
    return {
      loading: false,
      errorMsg: '',
      messages: [],
      remoteBuyerNote: '',
      debugInfo: null,
      reqSeq: 0
    };
  },
  computed: {
    isShopeeOrder: function () {
      var o = this.order;
      if (!o) return false;
      return Boolean(
        o.shopeeOrderSn ||
          o.shopeeBuyerUsername ||
          o.shopeeBuyerUserId ||
          String(o.sourceType || '').toLowerCase() === 'shopee' ||
          String(o.namaAsalPesanan || '').toLowerCase().indexOf('shopee') !== -1
      );
    },
    effectiveBuyerNote: function () {
      var fromRemote = String(this.remoteBuyerNote || '').trim();
      var fromOrder = String((this.order && this.order.catatan) || '').trim();
      return fromRemote || fromOrder;
    },
    debugSummaryText: function () {
      var info = this.debugInfo;
      if (!info || typeof info !== 'object') return '';
      var parts = [];
      if (typeof info.scannedConversations === 'number') {
        parts.push(
          'Diperiksa ' +
            info.scannedConversations +
            ' percakapan (' +
            (info.pagesScanned || 0) +
            ' halaman)'
        );
      }
      if (info.buyerUserId) {
        parts.push('Buyer ID: ' + info.buyerUserId);
      }
      if (info.buyerUsername) {
        parts.push('Username: ' + info.buyerUsername);
      }
      if (info.detailError) {
        parts.push('Info detail: ' + info.detailError);
      }
      return parts.join(' • ');
    }
  },
  watch: {
    visible: function (val) {
      if (val && this.order) {
        this.loadChat();
      } else {
        this.resetState();
      }
    },
    order: function (val) {
      if (this.visible && val) {
        this.loadChat();
      }
    }
  },
  methods: {
    resetState: function () {
      this.loading = false;
      this.errorMsg = '';
      this.messages = [];
      this.remoteBuyerNote = '';
      this.debugInfo = null;
    },
    formatMsgTime: function (secOrMs) {
      var num = Number(secOrMs) || 0;
      if (!num) return '';
      var ms = num > 9999999999 ? num : num * 1000;
      var d = new Date(ms);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
    },
    loadChat: async function () {
      var o = this.order;
      this.resetState();
      if (!o || !this.isShopeeOrder) return;

      var cfg = ZcpShopeeGatewayService ? ZcpShopeeGatewayService.getConfig() : {};
      if (!cfg || !cfg.gasUrl) {
        this.errorMsg =
          'URL Google Apps Script (GAS_URL) belum diisi di menu Pengaturan > Umum & Tampilan.';
        return;
      }

      var mySeq = ++this.reqSeq;
      this.loading = true;
      try {
        var res = await ZcpShopeeGatewayService.fetchBuyerChat({
          orderId: o.id || '',
          orderSn: o.shopeeOrderSn || '',
          buyerUserId: Number(o.shopeeBuyerUserId) || 0,
          buyerUsername: o.shopeeBuyerUsername || o.namaPemesan || '',
          namaPemesan: o.namaPemesan || '',
          conversationId: o.shopeeConversationId || '',
          pageSize: 50
        });
        if (mySeq !== this.reqSeq) return;
        this.debugInfo = res && res.debugInfo ? res.debugInfo : null;
        if (res && res.buyerNote) {
          this.remoteBuyerNote = String(res.buyerNote || '').trim();
        }
        if (res && res.supported === false) {
          this.errorMsg =
            res.permissionError ||
            'Endpoint Chat Pembeli Shopee tidak tersedia atau izin Chat API belum diaktifkan di Shopee Open Platform Console.';
          this.messages = [];
          return;
        }
        var rawMsgs = Array.isArray(res && res.messages) ? res.messages : [];
        rawMsgs.sort(function (a, b) {
          return (Number(a && a.timestamp) || 0) - (Number(b && b.timestamp) || 0);
        });
        this.messages = rawMsgs;
      } catch (err) {
        if (mySeq !== this.reqSeq) return;
        this.errorMsg = (err && err.message) || 'Gagal mengambil data chat pembeli dari code.gs.';
      } finally {
        if (mySeq === this.reqSeq) {
          this.loading = false;
        }
      }
    }
  }
};
</script>
