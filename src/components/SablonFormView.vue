<template>
<div class="sablon-form-page">
  <!-- Top Action Bar -->
  <div class="card sablon-form-topbar">
    <div class="sablon-form-topbar-left">
      <button
        type="button"
        class="btn btn-secondary btn-sm"
        :disabled="formState.savingAll"
        @click="$emit('back')"
      >
        <span class="material-symbols-rounded" style="font-size: 18px;">arrow_back</span>
        <span>Kembali</span>
      </button>

      <div>
        <h2 style="margin: 0; font-size: 17px; font-weight: 700;">
          {{ formState.mode === 'edit' ? 'Edit Data Sablon' : 'Buat Data Sablon' }}
        </h2>
        <div class="form-hint">
          {{
            formState.mode === 'edit'
              ? 'Perbarui detail batch sablon, file cetak, dan pesanan terhubung.'
              : 'Isi detail batch sablon, upload file cetak, dan pilih pesanan atau group sablon.'
          }}
        </div>
      </div>
    </div>

    <div class="sablon-form-topbar-actions">
      <button
        v-if="formState.mode === 'create'"
        type="button"
        class="btn btn-secondary btn-sm"
        :disabled="isLocked"
        @click="addSablonDraft"
      >
        <span class="material-symbols-rounded" style="font-size: 17px;">add</span>
        <span>Tambah Draft</span>
      </button>
      <button
        v-if="formState.mode === 'create'"
        type="button"
        class="btn btn-ghost btn-sm"
        :disabled="isLocked"
        title="Kosongkan seluruh form"
        @click="resetDraftFormIfEmpty"
      >
        Reset
      </button>
    </div>
  </div>

  <!-- Peringatan belum ada pesanan -->
  <div
    v-if="!pesananList.length && formState.mode === 'create'"
    class="alert alert-warning"
    style="margin-bottom: 16px;"
  >
    <span class="material-symbols-rounded">warning</span>
    <div style="flex: 1;">
      <strong>Belum ada data pesanan.</strong>
      <div>Buat pesanan terlebih dahulu di menu Pesanan agar bisa dihubungkan ke sablon.</div>
      <button
        type="button"
        class="btn btn-secondary btn-sm"
        style="margin-top: 8px;"
        @click="$emit('go-pesanan')"
      >
        Buka Menu Pesanan
      </button>
    </div>
  </div>

  <!-- Global Error -->
  <div v-if="formState.globalError" class="alert alert-danger" role="alert" style="margin-bottom: 16px;">
    <span class="material-symbols-rounded">error</span>
    <div>{{ formState.globalError }}</div>
  </div>

  <!-- Daftar Form Sablon (Multi-Sablon) -->
  <div class="sablon-drafts-stack">
    <section
      v-for="(draft, dIdx) in formState.drafts"
      :key="draft.localId"
      class="card sablon-draft-card"
    >
      <div class="sablon-draft-header">
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <span v-if="formState.mode === 'create'" class="badge-count">
            Draft #{{ dIdx + 1 }}
          </span>
          <strong style="font-size: 15px;">
            {{ (draft.namaSablon || '').trim() || 'Draft Sablon #' + (dIdx + 1) }}
          </strong>
          <span v-if="draft.stagedFiles.length || draft.existingFiles.length" class="chip" style="font-size: 11.5px;">
            {{ draft.stagedFiles.length + draft.existingFiles.filter(function (f) { return !isMarkedForRemoval(draft, f.fileId); }).length }} file
          </span>
        </div>

        <button
          v-if="formState.mode === 'create' && formState.drafts.length > 1"
          type="button"
          class="btn btn-ghost btn-sm"
          style="color: var(--accent-danger);"
          :disabled="isLocked"
          @click="removeSablonDraft(dIdx)"
        >
          <span class="material-symbols-rounded" style="font-size: 16px;">delete</span>
          <span>Hapus Draft</span>
        </button>
      </div>

      <div class="sablon-draft-body">
        <div v-if="draft.formError" class="alert alert-danger" role="alert" style="margin-bottom: 14px;">
          <span class="material-symbols-rounded">error</span>
          <div>{{ draft.formError }}</div>
        </div>

        <!-- 1. Upload File Sablon di Paling Atas (Auto-Name & Auto Multi-Draft) -->
        <div class="form-group">
          <label class="form-label">Upload File Sablon (PNG, JPG, PDF)</label>

          <div v-if="!driveReady" class="alert alert-warning" style="margin-bottom: 10px;">
            <span class="material-symbols-rounded">cloud_off</span>
            <div>
              Konfigurasi Google Drive API belum diisi di menu <strong>Pengaturan</strong>.
              Data sablon tetap bisa disimpan tanpa file.
            </div>
          </div>

          <input
            :id="'sablon-file-input-' + draft.localId"
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.pdf"
            style="display: none;"
            @change="onFileInputChange(draft, $event)"
          />

          <div
            class="upload-dropzone"
            :class="{ dragging: draft.isDragging }"
            @click="triggerFilePicker(draft)"
            @dragover.prevent="draft.isDragging = true"
            @dragleave.prevent="draft.isDragging = false"
            @drop.prevent="onFileDrop(draft, $event)"
          >
            <span class="material-symbols-rounded">cloud_upload</span>
            <div class="upload-dropzone-title">Klik atau seret file sablon ke sini</div>
            <div class="upload-dropzone-sub">
              Nama sablon otomatis mengikuti nama file. Upload beberapa file sekaligus akan membuat Draft terpisah otomatis.
            </div>
          </div>

          <!-- File Tersimpan (Edit mode) -->
          <div v-if="draft.existingFiles.length" class="file-preview-list">
            <div
              v-for="ef in draft.existingFiles"
              :key="ef.fileId"
              class="file-preview-item"
              :class="{ 'marked-remove': isMarkedForRemoval(draft, ef.fileId) }"
            >
              <div class="file-preview-left">
                <img
                  v-if="ef.mimeType !== 'application/pdf' && ef.previewUrl"
                  :src="ef.previewUrl"
                  :alt="ef.originalName"
                  class="file-thumb"
                />
                <div v-else class="file-thumb">
                  <span class="material-symbols-rounded">picture_as_pdf</span>
                </div>
                <div class="file-meta">
                  <div class="file-name">{{ ef.originalName || ef.fileName }}</div>
                  <div class="file-size">Tersimpan di Drive • {{ formatFileSize(ef.size) }}</div>
                </div>
              </div>
              <div class="action-group">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  @click="openSablonFilePreview(ef, draft.namaSablon)"
                >
                  Lihat
                </button>
                <button
                  type="button"
                  class="btn btn-sm"
                  :class="isMarkedForRemoval(draft, ef.fileId) ? 'btn-secondary' : 'btn-danger'"
                  :disabled="isLocked"
                  @click="toggleExistingFileRemoval(draft, ef.fileId)"
                >
                  {{ isMarkedForRemoval(draft, ef.fileId) ? 'Batal Hapus' : 'Hapus' }}
                </button>
              </div>
            </div>
          </div>

          <!-- File Baru Siap Upload -->
          <div v-if="draft.stagedFiles.length" class="file-preview-list">
            <div
              v-for="(sf, sfIdx) in draft.stagedFiles"
              :key="sf.localId"
              class="file-preview-item"
            >
              <div class="file-preview-left">
                <img
                  v-if="sf.previewUrl"
                  :src="sf.previewUrl"
                  :alt="sf.name"
                  class="file-thumb"
                  style="cursor: pointer;"
                  title="Klik untuk preview"
                  @click="openSablonFilePreview(sf, draft.namaSablon)"
                />
                <div v-else class="file-thumb">
                  <span class="material-symbols-rounded">picture_as_pdf</span>
                </div>
                <div class="file-meta">
                  <div class="file-name">{{ sf.name }}</div>
                  <div class="file-size">Siap diupload • {{ formatFileSize(sf.size) }}</div>
                </div>
              </div>
              <div class="action-group">
                <button
                  v-if="sf.previewUrl"
                  type="button"
                  class="btn btn-secondary btn-sm"
                  @click="openSablonFilePreview(sf, draft.namaSablon)"
                >
                  Lihat
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-icon"
                  :disabled="isLocked"
                  aria-label="Hapus file"
                  @click="removeStagedFile(draft, sfIdx)"
                >
                  <span class="material-symbols-rounded" style="font-size: 19px;">delete</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 2. Nama Sablon & Jumlah Perulangan Print -->
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label" :for="'sablon-nama-' + draft.localId">
              Nama Sablon <span class="required">*</span>
            </label>
            <input
              :id="'sablon-nama-' + draft.localId"
              v-model="draft.namaSablon"
              type="text"
              class="form-control"
              placeholder="Otomatis terisi dari nama file, atau ketik manual"
              :disabled="isLocked"
              @input="draft.autoNamed = false"
            />
          </div>

          <div class="form-group">
            <label class="form-label" :for="'sablon-perulangan-' + draft.localId">
              Jumlah Perulangan Print <span class="required">*</span>
            </label>
            <input
              :id="'sablon-perulangan-' + draft.localId"
              v-model.number="draft.jumlahPerulangan"
              type="number"
              min="1"
              max="20"
              step="1"
              class="form-control"
              :disabled="isLocked"
            />
            <span class="form-hint">
              Setiap checklist print yang dicentang menambah +1 jumlah print pada pesanan terhubung (total {{ getDraftMultiplier(draft) }}x print).
            </span>
          </div>
        </div>

        <!-- 3. Dynamic Multi-Order Selector (Tanpa Input Sisi) -->
        <div class="form-group">
          <div class="sisi-header-row" style="margin-bottom: 8px; gap: 8px; flex-wrap: wrap;">
            <label class="form-label" style="margin: 0;">
              Pesanan Terhubung <span class="form-hint" style="font-weight: 400;">(Opsional)</span>
            </label>
            <div class="action-group" style="flex-wrap: wrap;">
              <select
                v-if="groupSablonList.length"
                :value="selectedGroupByDraft[draft.localId] || ''"
                class="form-select"
                style="min-width: 220px; height: 34px; font-size: 13px; padding: 4px 10px;"
                :disabled="isLocked"
                @change="selectedGroupByDraft[draft.localId] = $event.target.value; applyGroupToDraft(draft, $event.target.value)"
              >
                <option value="">-- Pilih Group Sablon --</option>
                <option
                  v-for="grp in groupSablonList"
                  :key="grp.id"
                  :value="grp.id"
                >
                  {{ grp.namaGroup }} ({{ (grp.pesananIds || []).length }} pesanan)
                </option>
              </select>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                :disabled="isLocked"
                @click="addOrderBlock(draft)"
              >
                <span class="material-symbols-rounded" style="font-size: 17px;">add</span>
                <span>Tambah Pesanan</span>
              </button>
            </div>
          </div>

          <div class="sablon-blocks-wrap">
            <div
              v-for="(block, bIdx) in draft.orderBlocks"
              :key="block.localId"
              class="sablon-order-block"
            >
              <div class="sablon-block-head">
                <span class="badge-count">Pesanan #{{ bIdx + 1 }}</span>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  style="color: var(--accent-danger);"
                  :disabled="isLocked || (draft.orderBlocks.length <= 1 && !block.selectedPesananId)"
                  @click="removeOrderBlock(draft, bIdx)"
                >
                  <span class="material-symbols-rounded" style="font-size: 16px;">delete</span>
                  <span>{{ draft.orderBlocks.length <= 1 ? 'Kosongkan' : 'Hapus' }}</span>
                </button>
              </div>

              <!-- Searchable Dropdown -->
              <div v-if="!block.selectedPesananId" class="searchable-select">
                <div class="search-box" style="width: 100%; min-width: 0;">
                  <span class="material-symbols-rounded input-icon">search</span>
                  <input
                    v-model="block.searchText"
                    type="text"
                    class="form-control"
                    placeholder="Cari nama pemesan atau produk..."
                    :disabled="isLocked"
                    @focus="openBlockDropdown(draft, block)"
                  />
                </div>

                <div v-if="block.dropdownOpen" class="searchable-menu">
                  <div v-if="!filteredOrderOptions(block).length" class="searchable-empty">
                    Pesanan tidak ditemukan.
                  </div>
                  <button
                    v-for="order in filteredOrderOptions(block)"
                    :key="order.id"
                    type="button"
                    class="searchable-option"
                    :disabled="isOrderUsedInOtherBlock(draft, order.id, bIdx)"
                    @click="selectOrderForBlock(draft, block, bIdx, order)"
                  >
                    <div>
                      <strong>{{ order.namaPemesan }}</strong> — {{ getCompactOrderSummary(order) }}
                      <span class="form-hint">({{ getOrderTotalQty(order) }} pcs)</span>
                    </div>
                    <span
                      v-if="isOrderUsedInOtherBlock(draft, order.id, bIdx)"
                      class="form-hint"
                    >
                      Sudah dipilih
                    </span>
                    <span
                      v-else
                      class="status-badge"
                      :class="order.statusSelesai ? 'done' : 'active'"
                    >
                      {{ order.statusSelesai ? 'Selesai' : 'Aktif' }}
                    </span>
                  </button>
                </div>
              </div>

              <!-- Ringkasan Pesanan Terpilih (Tanpa Input Sisi) -->
              <div v-else class="selected-order-banner" style="margin-bottom: 0;">
                <div>
                  <strong>{{ getOrderForBlock(block).namaPemesan }}</strong>
                  <span> — {{ getCompactOrderSummary(getOrderForBlock(block)) }}</span>
                  <span class="badge-count" style="margin-left: 6px;">
                    {{ getOrderTotalQty(getOrderForBlock(block)) }} pcs
                  </span>
                </div>

                <div class="action-group">
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    :disabled="!hasOrderDesignFiles(getOrderForBlock(block))"
                    :title="hasOrderDesignFiles(getOrderForBlock(block)) ? 'Lihat file desain pesanan' : 'Tidak ada file desain'"
                    @click="openOrderDesignPreview(getOrderForBlock(block))"
                  >
                    <span class="material-symbols-rounded" style="font-size: 16px;">image</span>
                    <span>
                      Desain
                      <template v-if="hasOrderDesignFiles(getOrderForBlock(block))">
                        ({{ getOrderForBlock(block).fileDesigns.length }})
                      </template>
                    </span>
                  </button>

                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    :disabled="isLocked"
                    @click="clearOrderBlockSelection(block)"
                  >
                    Ganti
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="form-group" style="margin-bottom: 0;">
          <label class="form-label" :for="'sablon-catatan-' + draft.localId">Catatan (Opsional)</label>
          <textarea
            :id="'sablon-catatan-' + draft.localId"
            v-model="draft.catatan"
            class="form-textarea"
            placeholder="Contoh: Screen T61, tinta rubber putih 2x naik..."
            :disabled="isLocked"
          ></textarea>
        </div>
      </div>
    </section>
  </div>

  <!-- Bottom Action Bar -->
  <div class="card sablon-form-footer-bar">
    <div>
      <button
        v-if="formState.mode === 'create'"
        type="button"
        class="btn btn-secondary btn-sm"
        :disabled="isLocked"
        @click="addSablonDraft"
      >
        <span class="material-symbols-rounded" style="font-size: 17px;">add</span>
        <span>Tambah Draft Sablon</span>
      </button>
    </div>

    <div class="action-group" style="flex-wrap: wrap;">
      <span v-if="formState.saveProgressText" class="form-hint" style="margin-right: 8px;">
        {{ formState.saveProgressText }}
      </span>
      <button
        type="button"
        class="btn btn-secondary"
        :disabled="formState.savingAll"
        @click="$emit('back')"
      >
        Batal
      </button>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="isLocked"
        @click="saveAllDrafts"
      >
        <span v-if="formState.savingAll" class="spinner spinner-sm"></span>
        <span>
          {{
            formState.savingAll
              ? 'Menyimpan...'
              : formState.mode === 'edit'
              ? 'Simpan Perubahan'
              : formState.drafts.length > 1
              ? 'Simpan ' + formState.drafts.length + ' Sablon'
              : 'Simpan Sablon'
          }}
        </span>
      </button>
    </div>
  </div>

  <file-preview-modal
    :visible="Boolean(previewModalData)"
    :title="previewModalData ? previewModalData.title : 'File Design'"
    :subtitle="previewModalData ? previewModalData.subtitle : ''"
    :files="previewModalData ? previewModalData.files : []"
    @close="closePreviewModal"
  ></file-preview-modal>
</div>
</template>

<script>
import { ZcpAlert } from '../services/alertService.js';
import { ZcpDriveService } from '../services/driveService.js';
import { ZcpPesananService } from '../services/pesananService.js';
import { ZcpSablonService } from '../services/sablonService.js';
import { ZcpSablonQueueService } from '../services/sablonQueueService.js';

export default {
  name: 'SablonFormView',
  props: {
    formState: { type: Object, required: true },
    aiQueue: { type: Object, required: true },
    pesananList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    sablonList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    groupSablonList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    aiConfig: {
      type: Object,
      default: function () {
        return { geminiApiUrl: '', geminiApiKey: '' };
      }
    },
    driveReady: { type: Boolean, default: false },
    userRole: { type: String, default: 'superadmin' }
  },
  emits: [
    'back',
    'go-pesanan',
    'notify',
    'run-ai-single',
    'run-ai-all',
    'stop-ai-queue',
    'saved'
  ],
  data: function () {
    return {
      previewModalData: null,
      selectedGroupByDraft: {}
    };
  },
  computed: {
    isLocked: function () {
      return Boolean(this.formState.savingAll || this.aiQueue.running);
    },
    draftsWithFilesCount: function () {
      var svc = ZcpSablonQueueService;
      if (!svc) return 0;
      return this.formState.drafts.filter(function (d) {
        return svc.draftHasSablonFiles(d);
      }).length;
    },
    pesananMap: function () {
      var map = {};
      for (var i = 0; i < this.pesananList.length; i++) {
        map[this.pesananList[i].id] = this.pesananList[i];
      }
      return map;
    },
    sortedPesananOptions: function () {
      return this.pesananList.slice().sort(function (a, b) {
        if (a.statusSelesai !== b.statusSelesai) {
          return a.statusSelesai ? 1 : -1;
        }
        return (a.namaPemesan || '').localeCompare(b.namaPemesan || '');
      });
    }
  },
  methods: {
    getOrderTotalQty: function (order) {
      if (ZcpPesananService && ZcpPesananService.getOrderTotalQty) {
        return ZcpPesananService.getOrderTotalQty(order);
      }
      return Number(order && order.jumlahProduk) || 0;
    },
    getCompactOrderSummary: function (order) {
      if (ZcpPesananService && ZcpPesananService.getOrderCompactProductSummary) {
        return ZcpPesananService.getOrderCompactProductSummary(order);
      }
      return (order && order.namaProduk) || '-';
    },
    formatFileSize: function (bytes) {
      return ZcpPesananService
        ? ZcpPesananService.formatFileSize(bytes)
        : String(bytes || 0) + ' B';
    },
    draftHasFiles: function (draft) {
      return ZcpSablonQueueService
        ? ZcpSablonQueueService.draftHasSablonFiles(draft)
        : false;
    },
    addSablonDraft: function () {
      if (this.formState.mode === 'edit' || this.isLocked) return;
      ZcpSablonQueueService.addDraft();
    },
    removeSablonDraft: function (idx) {
      if (this.formState.mode === 'edit' || this.isLocked) return;
      ZcpSablonQueueService.removeDraft(idx);
    },
    resetDraftFormIfEmpty: function () {
      if (this.isLocked || this.formState.mode === 'edit') return;
      var self = this;
      if (ZcpAlert && ZcpAlert.confirm) {
        ZcpAlert.confirm({
          title: 'Reset Form Buat Sablon',
          message: 'Kosongkan semua input sablon pada halaman ini?',
          confirmText: 'Reset Form',
          variant: 'danger',
          onConfirm: function () {
            ZcpSablonQueueService.resetToCreate();
            self.$emit('notify', {
              type: 'info',
              message: 'Form Buat Sablon telah direset.'
            });
          }
        });
      }
    },
    getDraftMultiplier: function (draft) {
      return Math.max(1, parseInt(draft && draft.jumlahPerulangan, 10) || 1);
    },
    addOrderBlock: function (draft) {
      if (this.isLocked) return;
      draft.orderBlocks.push(ZcpSablonQueueService.makeOrderBlock());
    },
    removeOrderBlock: function (draft, idx) {
      if (this.isLocked) return;
      if (draft.orderBlocks.length <= 1) {
        this.clearOrderBlockSelection(draft.orderBlocks[0]);
        return;
      }
      draft.orderBlocks.splice(idx, 1);
    },
    isOrderUsedInOtherBlock: function (draft, orderId, currentBlockIdx) {
      for (var i = 0; i < draft.orderBlocks.length; i++) {
        if (i !== currentBlockIdx && draft.orderBlocks[i].selectedPesananId === orderId) {
          return true;
        }
      }
      return false;
    },
    filteredOrderOptions: function (block) {
      var q = (block.searchText || '').trim().toLowerCase();
      if (!q) return this.sortedPesananOptions;
      return this.sortedPesananOptions.filter(function (order) {
        var items =
          ZcpPesananService && ZcpPesananService.getOrderProdukItems
            ? ZcpPesananService.getOrderProdukItems(order)
            : [];
        var matchItem = items.some(function (it) {
          return (
            (it.namaProduk || '').toLowerCase().indexOf(q) !== -1 ||
            (it.namaTemplateSisi || '').toLowerCase().indexOf(q) !== -1
          );
        });
        return (
          (order.namaPemesan || '').toLowerCase().indexOf(q) !== -1 ||
          (order.namaProduk || '').toLowerCase().indexOf(q) !== -1 ||
          (order.namaTemplateSisi || '').toLowerCase().indexOf(q) !== -1 ||
          (order.namaExpedisi || '').toLowerCase().indexOf(q) !== -1 ||
          matchItem
        );
      });
    },
    openBlockDropdown: function (draft, block) {
      draft.orderBlocks.forEach(function (b) {
        if (b.localId !== block.localId) b.dropdownOpen = false;
      });
      block.dropdownOpen = true;
    },
    selectOrderForBlock: function (draft, block, blockIdx, order) {
      if (this.isOrderUsedInOtherBlock(draft, order.id, blockIdx)) return;
      block.selectedPesananId = order.id;
      block.searchText = '';
      block.dropdownOpen = false;
    },
    applyGroupToDraft: function (draft, groupId) {
      if (this.isLocked || !draft || !groupId) return;
      var group = (this.groupSablonList || []).find(function (g) {
        return g.id === groupId;
      });
      if (!group) return;

      var ids = Array.isArray(group.pesananIds) ? group.pesananIds : [];
      var resolvedOrders = [];
      for (var i = 0; i < ids.length; i++) {
        var ord = this.pesananMap[ids[i]];
        if (ord) {
          resolvedOrders.push(ord);
        }
      }

      if (!resolvedOrders.length) {
        this.$emit('notify', {
          type: 'warning',
          message:
            'Pesanan di group "' +
            group.namaGroup +
            '" belum ditemukan atau belum termuat.'
        });
        return;
      }

      var nextBlocks = resolvedOrders.map(function (order) {
        var block = ZcpSablonQueueService.makeOrderBlock();
        block.selectedPesananId = order.id;
        block.searchText = '';
        block.dropdownOpen = false;
        return block;
      });

      draft.orderBlocks = nextBlocks;
      if (!(draft.namaSablon || '').trim()) {
        draft.namaSablon = group.namaGroup;
        draft.autoNamed = true;
      }
      this.$emit('notify', {
        type: 'success',
        message:
          nextBlocks.length +
          ' pesanan dari group "' +
          group.namaGroup +
          '" otomatis dimuat.'
      });
    },
    clearOrderBlockSelection: function (block) {
      if (this.isLocked || !block) return;
      block.selectedPesananId = '';
      block.searchText = '';
      block.dropdownOpen = false;
    },
    getOrderForBlock: function (block) {
      if (!block.selectedPesananId) return null;
      if (this.pesananMap[block.selectedPesananId]) {
        return this.pesananMap[block.selectedPesananId];
      }
      var editing = this.formState.editingSablon;
      if (editing && Array.isArray(editing.pesananItems)) {
        var found = editing.pesananItems.find(function (p) {
          return p.pesananId === block.selectedPesananId;
        });
        if (found) {
          return {
            id: found.pesananId,
            namaPemesan: found.namaPemesan,
            namaProduk: found.namaProduk,
            jumlahProduk: found.jumlahProduk || 0,
            fileDesigns: [],
            deletedFromMaster: true
          };
        }
      }
      return null;
    },
    hasOrderDesignFiles: function (order) {
      return Boolean(order && Array.isArray(order.fileDesigns) && order.fileDesigns.length > 0);
    },
    openOrderDesignPreview: function (order) {
      if (!order || !this.hasOrderDesignFiles(order)) {
        this.$emit('notify', {
          type: 'info',
          message: 'Pesanan "' + ((order && order.namaPemesan) || 'terpilih') + '" belum memiliki file desain.'
        });
        return;
      }
      this.previewModalData = {
        title: 'File Design — ' + (order.namaPemesan || 'Pesanan'),
        subtitle:
          this.getCompactOrderSummary(order) +
          ' • Target ' +
          this.getOrderTotalQty(order) +
          ' pcs • ' +
          order.fileDesigns.length +
          ' file',
        files: order.fileDesigns
      };
    },
    openSablonFilePreview: function (file, label) {
      if (!file) return;
      this.previewModalData = {
        title: 'Preview File Sablon — ' + (label || 'Sablon'),
        subtitle: file.originalName || file.fileName || file.name || '',
        files: [file]
      };
    },
    closePreviewModal: function () {
      this.previewModalData = null;
    },
    triggerFilePicker: function (draft) {
      if (this.isLocked) return;
      var el = document.getElementById('sablon-file-input-' + draft.localId);
      if (el) el.click();
    },
    onFileInputChange: function (draft, event) {
      var files = event && event.target && event.target.files ? event.target.files : [];
      this.stageFiles(draft, files);
      if (event && event.target) {
        event.target.value = '';
      }
    },
    onFileDrop: function (draft, event) {
      draft.isDragging = false;
      if (this.isLocked) return;
      var files =
        event && event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files : [];
      this.stageFiles(draft, files);
    },
    applyAutoNameFromFile: function (targetDraft, fileName) {
      if (!targetDraft || !fileName) return;
      var baseName = ZcpSablonQueueService.extractNameFromFileName(fileName);
      if (!baseName) return;
      if (!(targetDraft.namaSablon || '').trim() || targetDraft.autoNamed) {
        targetDraft.namaSablon = baseName;
        targetDraft.autoNamed = true;
      }
    },
    stageFiles: function (draft, fileList) {
      var files = Array.prototype.slice.call(fileList || []);
      if (!files.length) return;
      var createdDraftsCount = 0;

      for (var i = 0; i < files.length; i++) {
        var file = files[i];
        try {
          ZcpDriveService.validateFile(file);
          var isImage = file.type === 'image/png' || file.type === 'image/jpeg';
          var targetDraft = draft;

          if (this.formState.mode === 'create' && targetDraft.stagedFiles.length > 0) {
            var nextDraft = ZcpSablonQueueService.addDraft();
            if (nextDraft) {
              targetDraft = nextDraft;
              createdDraftsCount += 1;
            }
          }

          targetDraft.stagedFiles.push({
            localId: ZcpSablonQueueService.nextStagedLocalId(),
            file: file,
            name: file.name,
            size: file.size,
            mimeType: file.type,
            previewUrl: isImage ? URL.createObjectURL(file) : ''
          });
          this.applyAutoNameFromFile(targetDraft, file.name);
        } catch (err) {
          this.$emit('notify', {
            type: 'error',
            message: err && err.message ? err.message : 'File tidak valid.'
          });
        }
      }

      if (createdDraftsCount > 0) {
        this.$emit('notify', {
          type: 'success',
          message:
            createdDraftsCount +
            ' draft sablon baru otomatis dibuat sesuai file yang diupload. Silakan isi pesanan tiap draft.'
        });
      }
    },
    removeStagedFile: function (draft, idx) {
      if (this.isLocked) return;
      var item = draft.stagedFiles[idx];
      if (item && item.previewUrl) {
        try {
          URL.revokeObjectURL(item.previewUrl);
        } catch (e) {
          // Abaikan
        }
      }
      draft.stagedFiles.splice(idx, 1);
    },
    isMarkedForRemoval: function (draft, fileId) {
      return (draft.removedFileIds || []).indexOf(fileId) !== -1;
    },
    toggleExistingFileRemoval: function (draft, fileId) {
      if (this.isLocked) return;
      var idx = draft.removedFileIds.indexOf(fileId);
      if (idx === -1) {
        draft.removedFileIds.push(fileId);
      } else {
        draft.removedFileIds.splice(idx, 1);
      }
    },
    validateDraft: function (draft, idx) {
      draft.formError = '';
      var label = 'Sablon #' + (idx + 1);
      var namaSablon = (draft.namaSablon || '').trim();
      if (!namaSablon) {
        draft.formError = 'Nama sablon wajib diisi.';
        return label + ': Nama sablon wajib diisi.';
      }

      var perulangan = parseInt(draft.jumlahPerulangan, 10);
      if (!perulangan || perulangan < 1 || perulangan > 20) {
        draft.formError = 'Jumlah perulangan harus antara 1 sampai 20.';
        return label + ': Jumlah perulangan harus antara 1 sampai 20.';
      }

      var seenPesanan = {};
      var pesananItems = [];
      for (var i = 0; i < draft.orderBlocks.length; i++) {
        var block = draft.orderBlocks[i];
        if (!block || !block.selectedPesananId) continue;
        var order = this.getOrderForBlock(block);
        if (!order) continue;
        if (seenPesanan[order.id]) {
          draft.formError = 'Pesanan "' + order.namaPemesan + '" dipilih lebih dari sekali.';
          return label + ': ' + draft.formError;
        }
        seenPesanan[order.id] = true;
        pesananItems.push({
          pesananId: order.id,
          namaPemesan: order.namaPemesan,
          namaProduk: this.getCompactOrderSummary(order),
          jumlahProduk: this.getOrderTotalQty(order)
        });
      }

      if (draft.stagedFiles.length > 0 && !this.driveReady) {
        draft.formError =
          'Konfigurasi Google Drive API belum diisi di menu Pengaturan, sehingga file sablon tidak dapat diupload.';
        return label + ': ' + draft.formError;
      }

      return {
        namaSablon: namaSablon,
        jumlahPerulangan: perulangan,
        hanyaCatatSablon: pesananItems.length === 0,
        pesananItems: pesananItems
      };
    },
    saveAllDrafts: function () {
      if (this.isLocked) return;
      this.formState.globalError = '';
      this.formState.saveProgressText = '';

      var prepared = [];
      for (var i = 0; i < this.formState.drafts.length; i++) {
        var res = this.validateDraft(this.formState.drafts[i], i);
        if (typeof res === 'string') {
          this.formState.globalError = res;
          return;
        }
        prepared.push({
          draft: this.formState.drafts[i],
          data: res
        });
      }

      var jobItems = prepared.map(function (entry) {
        var d = entry.draft;
        var rawFiles = (d.stagedFiles || [])
          .map(function (f) {
            return f && f.file ? f.file : null;
          })
          .filter(Boolean);
        var removedIds = Array.isArray(d.removedFileIds) ? d.removedFileIds.slice() : [];
        var keptExistingFiles = (d.existingFiles || [])
          .filter(function (f) {
            return f && removedIds.indexOf(f.fileId) === -1;
          })
          .map(function (f) {
            return Object.assign({}, f);
          });

        return {
          namaSablon: entry.data.namaSablon,
          jumlahPerulangan: entry.data.jumlahPerulangan,
          hanyaCatatSablon: Boolean(entry.data.hanyaCatatSablon),
          pesananItems: entry.data.pesananItems,
          catatan: (d.catatan || '').trim(),
          rawFiles: rawFiles,
          keptExistingFiles: keptExistingFiles,
          removedFileIds: removedIds
        };
      });

      ZcpSablonQueueService.enqueueSaveJob({
        mode: this.formState.mode,
        editingSablon: this.formState.editingSablon,
        driveReady: this.driveReady,
        items: jobItems
      });

      ZcpSablonQueueService.resetToCreate();
      this.$emit('saved');
    }
  }
};
</script>
