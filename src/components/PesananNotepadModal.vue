<template>
  <div
    v-if="visible"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    aria-label="Notepad Pesanan"
    @click.self="handleClose"
  >
    <div class="modal-card modal-lg notepad-modal-card">
      <!-- Top Bar -->
      <div class="modal-header notepad-header">
        <div class="notepad-header-left">
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :title="sidebarOpen ? 'Sembunyikan daftar notepad' : 'Tampilkan daftar notepad'"
            @click="sidebarOpen = !sidebarOpen"
          >
            <span class="material-symbols-rounded" style="font-size: 18px;">
              {{ sidebarOpen ? 'left_panel_close' : 'left_panel_open' }}
            </span>
            <span>{{ sidebarOpen ? 'Sembunyikan Sidebar' : 'Tampilkan Sidebar' }}</span>
          </button>

          <div class="notepad-title-wrap">
            <h3 class="modal-title" style="margin: 0;">Notepad</h3>
            <span
              class="notepad-save-pill"
              :class="'is-' + saveState"
            >
              <span v-if="saveState === 'saving'" class="spinner spinner-sm"></span>
              <span v-else class="material-symbols-rounded" style="font-size: 14px;">
                {{ saveState === 'error' ? 'error' : saveState === 'dirty' ? 'edit' : 'cloud_done' }}
              </span>
              <span>{{ saveStatusLabel }}</span>
            </span>
          </div>
        </div>

        <div class="action-group">
          <button
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="creating"
            @click="createNewNotepad"
          >
            <span v-if="creating" class="spinner spinner-sm"></span>
            <span v-else class="material-symbols-rounded" style="font-size: 17px;">note_add</span>
            <span>Notepad Baru</span>
          </button>

          <button
            type="button"
            class="btn btn-ghost btn-icon"
            aria-label="Tutup notepad"
            @click="handleClose"
          >
            <span class="material-symbols-rounded">close</span>
          </button>
        </div>
      </div>

      <!-- Workspace Body -->
      <div class="notepad-workspace" :class="{ 'sidebar-collapsed': !sidebarOpen }">
        <!-- Left Sidebar: Daftar Notepad -->
        <aside v-if="sidebarOpen" class="notepad-sidebar" aria-label="Daftar Notepad">
          <div class="notepad-sidebar-top">
            <button
              type="button"
              class="btn btn-primary btn-sm"
              style="width: 100%; justify-content: center;"
              :disabled="creating"
              @click="createNewNotepad"
            >
              <span class="material-symbols-rounded" style="font-size: 17px;">add</span>
              <span>Buat Notepad Baru</span>
            </button>

            <div v-if="notepads.length > 0" class="notepad-sidebar-search">
              <span class="material-symbols-rounded input-icon" style="font-size: 16px;">search</span>
              <input
                v-model="searchNote"
                type="text"
                class="form-control"
                placeholder="Cari notepad..."
                aria-label="Cari notepad"
              />
            </div>
          </div>

          <div v-if="loading" class="notepad-sidebar-empty">
            <div class="spinner spinner-sm" style="margin: 0 auto 8px;"></div>
            <span>Memuat notepad...</span>
          </div>

          <div v-else-if="!filteredNotepads.length" class="notepad-sidebar-empty">
            <span class="material-symbols-rounded" style="font-size: 26px; opacity: 0.55;">sticky_note_2</span>
            <span>
              {{ notepads.length ? 'Tidak ada notepad yang cocok.' : 'Belum ada notepad tersimpan.' }}
            </span>
          </div>

          <div v-else class="notepad-sidebar-list">
            <div
              v-for="note in filteredNotepads"
              :key="note.id"
              class="notepad-item"
              :class="{ active: note.id === activeId }"
              role="button"
              tabindex="0"
              @click="selectNotepad(note.id)"
              @keydown.enter.prevent="selectNotepad(note.id)"
            >
              <div class="notepad-item-main">
                <div class="notepad-item-title">{{ (note.title || '').trim() || 'Tanpa Judul' }}</div>
                <div class="notepad-item-preview">{{ getNotePreview(note) }}</div>
                <div class="notepad-item-meta">{{ formatNoteTime(note.updatedAtMs || note.createdAtMs) }}</div>
              </div>
              <button
                type="button"
                class="btn btn-ghost btn-icon btn-sm notepad-item-del"
                :disabled="deletingId === note.id"
                title="Hapus notepad"
                aria-label="Hapus notepad"
                @click.stop="removeNotepad(note)"
              >
                <span class="material-symbols-rounded" style="font-size: 16px;">delete</span>
              </button>
            </div>
          </div>
        </aside>

        <!-- Right Editor Area -->
        <section class="notepad-editor-pane">
          <div v-if="loading" class="empty-state" style="margin: auto;">
            <div class="spinner spinner-lg" style="margin-bottom: 10px;"></div>
            <p>Memuat daftar notepad...</p>
          </div>

          <div v-else-if="!activeNote" class="empty-state" style="margin: auto;">
            <div class="empty-state-icon">
              <span class="material-symbols-rounded">edit_note</span>
            </div>
            <h3>Mulai Menulis di Notepad</h3>
            <p>Simpan catatan cepat pesanan, revisi desain, pengingat produksi, atau apa pun secara bebas.</p>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="creating"
              @click="createNewNotepad"
            >
              <span class="material-symbols-rounded" style="font-size: 19px;">note_add</span>
              <span>Buat Notepad Pertama</span>
            </button>
          </div>

          <template v-else>
            <div class="notepad-editor-topbar">
              <input
                v-model="draftTitle"
                type="text"
                class="notepad-title-input"
                placeholder="Judul notepad (opsional)..."
                aria-label="Judul notepad"
                maxlength="160"
                @input="onDraftInput"
              />
              <div class="notepad-editor-actions">
                <span class="notepad-char-count">{{ draftContent.length }} karakter</span>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  :disabled="saveState === 'saving'"
                  @click="flushSave"
                >
                  <span class="material-symbols-rounded" style="font-size: 16px;">save</span>
                  <span>Simpan</span>
                </button>
                <button
                  type="button"
                  class="btn btn-danger btn-sm"
                  :disabled="deletingId === activeNote.id"
                  @click="removeNotepad(activeNote)"
                >
                  <span class="material-symbols-rounded" style="font-size: 16px;">delete</span>
                  <span>Hapus</span>
                </button>
              </div>
            </div>

            <textarea
              v-model="draftContent"
              class="notepad-textarea"
              placeholder="Tulis catatan Anda di sini dengan bebas..."
              aria-label="Isi notepad"
              @input="onDraftInput"
            ></textarea>
          </template>
        </section>
      </div>
    </div>
  </div>
</template>

<script>
import { ZcpNotepadService } from '../services/notepadService.js';

export default {
  name: 'PesananNotepadModal',
  props: {
    visible: {
      type: Boolean,
      default: false
    }
  },
  emits: ['close', 'notify'],
  data: function () {
    return {
      loading: false,
      notepads: [],
      activeId: '',
      sidebarOpen: true,
      storageMode: 'firestore',
      searchNote: '',
      draftTitle: '',
      draftContent: '',
      saveState: 'saved',
      autoSaveTimer: null,
      creating: false,
      deletingId: ''
    };
  },
  computed: {
    activeNote: function () {
      var id = this.activeId;
      for (var i = 0; i < this.notepads.length; i++) {
        if (this.notepads[i].id === id) return this.notepads[i];
      }
      return null;
    },
    filteredNotepads: function () {
      var q = String(this.searchNote || '').trim().toLowerCase();
      if (!q) return this.notepads;
      return this.notepads.filter(function (n) {
        return (
          String(n.title || '').toLowerCase().indexOf(q) !== -1 ||
          String(n.content || '').toLowerCase().indexOf(q) !== -1
        );
      });
    },
    saveStatusLabel: function () {
      if (this.saveState === 'saving') return 'Menyimpan...';
      if (this.saveState === 'dirty') return 'Belum disimpan';
      if (this.saveState === 'error') return 'Gagal simpan';
      return this.storageMode === 'local' ? 'Tersimpan Lokal' : 'Tersimpan';
    }
  },
  watch: {
    visible: {
      immediate: true,
      handler: function (val) {
        if (val) {
          this.loadNotepads();
          window.addEventListener('keydown', this.onKeydown);
        } else {
          window.removeEventListener('keydown', this.onKeydown);
        }
      }
    }
  },
  beforeUnmount: function () {
    window.removeEventListener('keydown', this.onKeydown);
    if (this.autoSaveTimer) {
      clearTimeout(this.autoSaveTimer);
      this.autoSaveTimer = null;
    }
  },
  methods: {
    onKeydown: function (e) {
      if (e && e.key === 'Escape' && this.visible) {
        this.handleClose();
      }
    },
    loadNotepads: async function () {
      this.loading = true;
      try {
        var res = await ZcpNotepadService.listNotepads();
        this.notepads = Array.isArray(res && res.items) ? res.items : [];
        this.storageMode = (res && res.storageMode) || 'firestore';
        if (this.notepads.length > 0) {
          var stillExists = this.notepads.some(function (n) {
            return n.id === this.activeId;
          }, this);
          var target = stillExists ? this.activeNote : this.notepads[0];
          this.activeId = target.id;
          this.draftTitle = target.title || '';
          this.draftContent = target.content || '';
        } else {
          this.activeId = '';
          this.draftTitle = '';
          this.draftContent = '';
        }
        this.saveState = 'saved';
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: 'Gagal memuat notepad: ' + ((err && err.message) || 'Terjadi kesalahan')
        });
      } finally {
        this.loading = false;
      }
    },
    selectNotepad: async function (noteId) {
      if (!noteId || noteId === this.activeId) return;
      await this.flushSave();
      this.activeId = noteId;
      var note = this.activeNote;
      this.draftTitle = note ? note.title || '' : '';
      this.draftContent = note ? note.content || '' : '';
      this.saveState = 'saved';
    },
    createNewNotepad: async function () {
      if (this.creating) return;
      await this.flushSave();
      this.creating = true;
      try {
        var num = this.notepads.length + 1;
        var res = await ZcpNotepadService.createNotepad(
          { title: 'Catatan ' + num, content: '' },
          this.storageMode === 'local'
        );
        if (res && res.storageMode) {
          this.storageMode = res.storageMode;
        }
        var created = res && res.item ? res.item : null;
        if (created) {
          this.notepads = [created].concat(this.notepads);
          this.activeId = created.id;
          this.draftTitle = created.title || '';
          this.draftContent = created.content || '';
          this.saveState = 'saved';
        }
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: 'Gagal membuat notepad baru: ' + ((err && err.message) || 'Terjadi kesalahan')
        });
      } finally {
        this.creating = false;
      }
    },
    onDraftInput: function () {
      if (!this.activeId) return;
      this.saveState = 'dirty';
      var self = this;
      if (this.autoSaveTimer) {
        clearTimeout(this.autoSaveTimer);
      }
      this.autoSaveTimer = setTimeout(function () {
        self.autoSaveTimer = null;
        self.flushSave();
      }, 600);
    },
    flushSave: async function () {
      if (this.autoSaveTimer) {
        clearTimeout(this.autoSaveTimer);
        this.autoSaveTimer = null;
      }
      if (!this.activeId || this.saveState !== 'dirty') return;
      var targetId = this.activeId;
      var payload = {
        title: this.draftTitle,
        content: this.draftContent
      };
      this.saveState = 'saving';
      try {
        var res = await ZcpNotepadService.updateNotepad(
          targetId,
          payload,
          this.storageMode === 'local'
        );
        if (res && res.storageMode) {
          this.storageMode = res.storageMode;
        }
        var updatedAtMs = (res && res.item && res.item.updatedAtMs) || Date.now();
        var nextList = this.notepads.map(function (it) {
          if (it.id === targetId) {
            return Object.assign({}, it, {
              title: payload.title,
              content: payload.content,
              updatedAtMs: updatedAtMs
            });
          }
          return it;
        });
        nextList.sort(function (a, b) {
          return (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0);
        });
        this.notepads = nextList;
        this.saveState = 'saved';
      } catch (err) {
        this.saveState = 'error';
        this.$emit('notify', {
          type: 'error',
          message: 'Gagal menyimpan notepad: ' + ((err && err.message) || 'Terjadi kesalahan')
        });
      }
    },
    removeNotepad: async function (note) {
      if (!note || !note.id || this.deletingId) return;
      var label = (note.title || '').trim() || 'Tanpa Judul';
      if (!window.confirm('Hapus notepad "' + label + '"?')) return;
      if (this.autoSaveTimer && note.id === this.activeId) {
        clearTimeout(this.autoSaveTimer);
        this.autoSaveTimer = null;
      }
      this.deletingId = note.id;
      try {
        var res = await ZcpNotepadService.deleteNotepad(note.id, this.storageMode === 'local');
        if (res && res.storageMode) {
          this.storageMode = res.storageMode;
        }
        this.notepads = this.notepads.filter(function (it) {
          return it.id !== note.id;
        });
        if (this.activeId === note.id) {
          if (this.notepads.length > 0) {
            var next = this.notepads[0];
            this.activeId = next.id;
            this.draftTitle = next.title || '';
            this.draftContent = next.content || '';
          } else {
            this.activeId = '';
            this.draftTitle = '';
            this.draftContent = '';
          }
          this.saveState = 'saved';
        }
      } catch (err) {
        this.$emit('notify', {
          type: 'error',
          message: 'Gagal menghapus notepad: ' + ((err && err.message) || 'Terjadi kesalahan')
        });
      } finally {
        this.deletingId = '';
      }
    },
    handleClose: async function () {
      await this.flushSave();
      this.$emit('close');
    },
    getNotePreview: function (note) {
      var text = String((note && note.content) || '').replace(/\s+/g, ' ').trim();
      if (!text) return 'Catatan kosong...';
      return text.length > 60 ? text.slice(0, 60) + '…' : text;
    },
    formatNoteTime: function (ms) {
      var num = Number(ms) || 0;
      if (!num) return 'Baru saja';
      try {
        return new Date(num).toLocaleString('id-ID', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit'
        });
      } catch (e) {
        return '-';
      }
    }
  }
};
</script>
