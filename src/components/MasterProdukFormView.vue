<template>
<div class="produk-form-page">
  <!-- Top Action Bar -->
  <div class="card sablon-form-topbar">
    <div class="sablon-form-topbar-left">
      <button
        type="button"
        class="btn btn-secondary btn-sm"
        :disabled="saving"
        @click="$emit('back')"
      >
        <span class="material-symbols-rounded" style="font-size: 18px;">arrow_back</span>
        <span>Kembali</span>
      </button>

      <div>
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <h2 style="margin: 0; font-size: 17px; font-weight: 700;">
            {{ isEditMode ? 'Edit Master Produk' : 'Tambah Master Produk' }}
          </h2>
          <span
            v-if="autoCreatedFromShopee"
            class="auto-shopee-badge"
            title="Produk ini terhubung otomatis dari Shopee"
          >
            Auto Shopee
          </span>
        </div>
        <div class="form-hint">
          {{
            isEditMode
              ? 'Kelola informasi produk, galeri foto, struktur Nama Variant & Child Variant, HPP, dan sisi sablon.'
              : 'Lengkapi informasi produk, foto galeri, Nama Variant & Child Variant, serta sisi sablon per grup.'
          }}
        </div>
      </div>
    </div>

    <div class="sablon-form-topbar-actions">
      <span
        class="status-badge"
        :class="activeSisiGroup ? 'done' : 'neutral'"
      >
        {{
          activeSisiGroup
            ? 'Sisi Aktif: ' + ((activeSisiGroup.name || '').trim() || 'Varian')
            : 'Default: Sisi 1 (1 sisi/pcs)'
        }}
      </span>
      <span class="badge-count">
        {{ templateRows.length }} kombinasi
      </span>
    </div>
  </div>

  <!-- Global Error Alert -->
  <div
    v-if="formError"
    ref="errorBanner"
    class="alert alert-danger"
    role="alert"
  >
    <span class="material-symbols-rounded">error</span>
    <div style="flex: 1;">{{ formError }}</div>
    <button
      type="button"
      class="btn btn-ghost btn-icon"
      style="min-height: 28px; width: 28px;"
      aria-label="Tutup pesan error"
      @click="formError = ''"
    >
      <span class="material-symbols-rounded" style="font-size: 17px;">close</span>
    </button>
  </div>

  <form @submit.prevent="saveProduk" class="produk-form-stack">
    <!-- =====================================================
         CARD 1: INFORMASI PRODUK (TANPA TOGGLE SISI PRODUK)
         ===================================================== -->
    <section class="card produk-form-card">
      <div class="produk-form-card-head">
        <div class="produk-form-card-title">
          <span class="produk-form-step-icon">
            <span class="material-symbols-rounded" style="font-size: 19px;">inventory_2</span>
          </span>
          <div>
            <h3>Informasi Produk</h3>
            <p>Foto galeri produk, nama produk, kategori, dan HPP default per pcs.</p>
          </div>
        </div>
      </div>

      <div class="produk-form-card-body">
        <!-- Foto Produk (URL Galeri ala Shopee) -->
        <div class="form-group">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 6px;">
            <label class="form-label" style="margin-bottom: 0;">
              Foto Produk ({{ galleryImages.length }}/12 foto)
            </label>
            <span class="form-hint">
              Foto pertama menjadi <strong>Foto Utama</strong>. Klik foto lain untuk menjadikannya Foto Utama.
            </span>
          </div>

          <div class="shopee-gallery-grid">
            <div
              v-for="(imgUrl, imgIdx) in galleryImages"
              :key="imgUrl + '_' + imgIdx"
              class="shopee-gallery-tile"
              :class="{ 'is-main': imgIdx === 0 }"
              :title="imgIdx === 0 ? 'Foto Utama Produk' : 'Klik untuk jadikan Foto Utama'"
              @click="setMainImage(imgIdx)"
            >
              <img :src="imgUrl" :alt="'Foto produk ' + (imgIdx + 1)" referrerpolicy="no-referrer" />
              <span v-if="imgIdx === 0" class="shopee-gallery-main-badge">
                Foto Utama
              </span>
              <div class="shopee-gallery-actions" @click.stop>
                <button
                  v-if="imgIdx > 0"
                  type="button"
                  class="shopee-gallery-action-btn"
                  title="Jadikan Foto Utama"
                  :disabled="saving"
                  @click="setMainImage(imgIdx)"
                >
                  <span class="material-symbols-rounded" style="font-size: 15px;">star</span>
                </button>
                <button
                  type="button"
                  class="shopee-gallery-action-btn is-danger"
                  title="Hapus foto ini"
                  :disabled="saving"
                  @click="removeGalleryImage(imgIdx)"
                >
                  <span class="material-symbols-rounded" style="font-size: 15px;">delete</span>
                </button>
              </div>
            </div>

            <div v-if="!galleryImages.length" class="shopee-gallery-empty-slot">
              <span class="material-symbols-rounded" style="font-size: 26px; opacity: 0.55;">add_photo_alternate</span>
              <span>Belum ada foto</span>
            </div>
          </div>

          <div class="shopee-gallery-add-row">
            <input
              v-model="newImageUrl"
              type="url"
              class="form-control"
              placeholder="Tempel URL foto produk (https://...) lalu klik Tambah Foto"
              :disabled="saving"
              @keydown.enter.prevent="addGalleryImage"
            />
            <button
              type="button"
              class="btn btn-secondary"
              :disabled="saving || !newImageUrl.trim()"
              @click="addGalleryImage"
            >
              <span class="material-symbols-rounded" style="font-size: 18px;">add_photo_alternate</span>
              <span>Tambah Foto</span>
            </button>
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label" for="mpf-nama-produk">
              Nama Produk <span class="required">*</span>
            </label>
            <input
              id="mpf-nama-produk"
              ref="produkNameInput"
              v-model="namaProduk"
              type="text"
              class="form-control"
              placeholder="Contoh: Kaos Combed 30s Custom, Payung Lipat, Rompi"
              :disabled="saving"
              required
            />
          </div>

          <div class="form-group">
            <label class="form-label" for="mpf-kategori">
              Kategori Produk
            </label>
            <select
              id="mpf-kategori"
              v-model="selectedKategoriKey"
              class="form-select"
              :disabled="saving"
            >
              <option value="">-- Pilih Kategori Produk (Opsional) --</option>
              <option
                v-if="selectedKategoriKey === '__snapshot__'"
                value="__snapshot__"
              >
                {{ snapshotKategoriName }} (Master dihapus)
              </option>
              <option
                v-for="kat in kategoriProdukList"
                :key="kat.id"
                :value="kat.id"
              >
                {{ kat.namaKategori }}
              </option>
            </select>
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label" for="mpf-hpp-default">
              HPP / Modal Default per pcs (Rp)
            </label>
            <div class="input-prefix-wrap">
              <span class="input-prefix-label">Rp</span>
              <input
                id="mpf-hpp-default"
                v-model.number="hppDefault"
                type="number"
                min="0"
                step="100"
                class="form-control"
                placeholder="Contoh: 25000 (opsional)"
                :disabled="saving"
              />
            </div>
            <div class="form-hint">
              Modal dasar per pcs (mis. <strong>55000</strong>). Otomatis dipakai jika HPP varian dikosongkan.
            </div>
          </div>

          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label" for="mpf-harga-default">
              Harga Jual Shopee Default (Rp)
            </label>
            <div class="input-prefix-wrap">
              <span class="input-prefix-label">Rp</span>
              <input
                id="mpf-harga-default"
                v-model.number="hargaDefault"
                type="number"
                min="0"
                step="100"
                class="form-control"
                :placeholder="activeGroups.length > 0 ? 'Diatur di tabel variasi' : 'Contoh: 88000'"
                :disabled="saving"
              />
            </div>
            <div class="form-hint">
              <template v-if="activeGroups.length > 0">
                Untuk produk bervariasi, harga jual Shopee diatur langsung pada tabel variasi di bawah.
                <span v-if="matrixPriceRangeText"> ({{ matrixPriceRangeText }})</span>
              </template>
              <template v-else>
                Harga normal (<code>original_price</code>) di Shopee untuk produk tanpa variasi.
                <span v-if="promoPrice > 0 && hargaDefault > 0 && promoPrice < hargaDefault" class="shopee-promo-chip" style="margin-left: 6px;">
                  Promo: {{ formatRupiah(promoPrice) }}
                </span>
              </template>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- =====================================================
         CARD 2: INFORMASI VARIASI (NAMA VARIANT + CHILD VARIANTS + PER-GROUP DENGAN SISI)
         ===================================================== -->
    <section class="card produk-form-card">
      <div class="produk-form-card-head">
        <div class="produk-form-card-title">
          <span class="produk-form-step-icon">
            <span class="material-symbols-rounded" style="font-size: 19px;">tune</span>
          </span>
          <div>
            <h3>Variasi Produk, Harga &amp; Pengaturan Sisi Sablon</h3>
            <p>
              Format Shopee: maksimal <strong>2 grup variasi</strong> (<strong>Variasi 1</strong> utama + foto &amp; <strong>Variasi 2</strong> sub-variasi). Aktifkan <strong>Dengan Sisi</strong> pada <strong>maksimal 1 grup variasi</strong>.
            </p>
          </div>
        </div>

        <div class="action-group" style="flex-wrap: wrap;">
          <span class="badge-count">
            {{ variantGroups.length }}/2 Variasi
          </span>
          <button
            v-if="canAddVariantGroup"
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="saving"
            @click="addVariantGroup"
          >
            <span class="material-symbols-rounded" style="font-size: 17px;">add</span>
            <span>{{ variantGroups.length === 0 ? 'Tambah Variasi 1' : 'Tambah Variasi 2' }}</span>
          </button>
        </div>
      </div>

      <div class="produk-form-card-body">
        <!-- Peringatan produk lama yang memiliki >2 grup variasi -->
        <div
          v-if="hasLegacyExcessGroups"
          class="alert alert-warning"
          role="alert"
          style="margin-bottom: 14px;"
        >
          <span class="material-symbols-rounded">warning</span>
          <div style="flex: 1;">
            <strong>Produk ini memiliki {{ variantGroups.length }} grup variasi (data lama).</strong>
            <div class="form-hint" style="margin-top: 2px;">
              Sesuai format Shopee, batas maksimal adalah <strong>2 grup variasi</strong> (Variasi 1 &amp; Variasi 2). Semua data lama tetap tampil di bawah — rapikan atau hapus grup berlebih sebelum menyimpan perubahan.
            </div>
          </div>
        </div>

        <!-- Daftar Variasi (Maks 2 Grup ala Shopee) -->
        <div v-if="variantGroups.length > 0" class="shopee-var-builder">
          <div
            v-for="(group, gIdx) in variantGroups"
            :key="group.localId"
            class="vg-card shopee-var-group-card"
            :class="{ 'is-sisi-active': group.denganSisi }"
          >
            <div class="vg-card-header shopee-var-group-head">
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span class="shopee-var-tier-pill">Variasi {{ gIdx + 1 }}</span>
                <span class="form-hint" style="font-size: 11.5px;">
                  {{ gIdx === 0 ? 'Utama (dengan foto)' : gIdx === 1 ? 'Sub-variasi (mis. Ukuran)' : 'Grup lama (hapus/gabung)' }}
                </span>
                <span v-if="group.denganSisi" class="vg-sisi-badge">
                  <span class="material-symbols-rounded" style="font-size: 14px;">layers</span>
                  <span>Sisi Sablon Aktif</span>
                </span>
                <span v-else class="form-hint" style="font-size: 12px;">
                  Default: Sisi 1 (1 sisi/pcs)
                </span>
              </div>

              <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                <!-- Per-Group Dengan Sisi ON/OFF Toggle (Exclusive Max 1 Group ON) -->
                <label
                  class="vg-sisi-toggle toggle-switch-inline"
                  :class="{ 'is-on': group.denganSisi }"
                  title="Hanya 1 Nama Variant yang boleh mengaktifkan Dengan Sisi"
                >
                  <input
                    type="checkbox"
                    :checked="group.denganSisi"
                    :disabled="saving"
                    style="display: none;"
                    @change="onToggleGroupDenganSisi(gIdx, $event.target.checked)"
                  />
                  <span class="toggle-switch-track" aria-hidden="true">
                    <span class="toggle-switch-thumb"></span>
                  </span>
                  <span class="toggle-switch-label">
                    Dengan Sisi: {{ group.denganSisi ? 'ON' : 'OFF' }}
                  </span>
                </label>

                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  style="color: var(--accent-danger);"
                  :disabled="saving"
                  title="Hapus Nama Variant ini"
                  @click="removeVariantGroup(gIdx)"
                >
                  <span class="material-symbols-rounded" style="font-size: 17px;">delete</span>
                  <span>Hapus Grup</span>
                </button>
              </div>
            </div>

            <!-- Input Nama Variant -->
            <div class="shopee-var-row">
              <label class="shopee-var-label">
                Nama Variant <span class="required">*</span>
              </label>
              <div class="shopee-var-field">
                <input
                  v-model="group.name"
                  type="text"
                  class="form-control"
                  style="max-width: 360px;"
                  :placeholder="gIdx === 0 ? 'Contoh: AREA CETAK, Warna, Tipe' : 'Contoh: Ukuran, Size, Bahan'"
                  :disabled="saving"
                  @input="syncMatrixFromGroups"
                />
                <div class="form-hint" style="margin-top: 4px;">
                  {{
                    group.denganSisi
                      ? 'Daftar sisi sablon diatur langsung pada setiap Child Variant di bawah dan otomatis diwariskan ke semua kombinasi.'
                      : 'Aktifkan toggle "Dengan Sisi" di kanan atas jika pilihan pada grup ini menentukan sisi sablon.'
                  }}
                </div>
              </div>
            </div>

            <!-- Bulk Helper Sisi Sablon (khusus grup yang Dengan Sisi = ON) -->
            <div
              v-if="group.denganSisi && group.options.length > 0"
              class="vg-bulk-sisi-bar"
            >
              <div style="display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; white-space: nowrap;">
                <span class="material-symbols-rounded" style="font-size: 16px; color: var(--accent-info);">auto_awesome</span>
                <span>Isi Sisi Massal:</span>
              </div>
              <input
                v-model="group.bulkSisiText"
                type="text"
                class="form-control"
                style="flex: 1; min-width: 200px; font-size: 12.5px; min-height: 34px; padding: 5px 10px;"
                placeholder="Pisahkan koma, mis: Logo Atas 1, Logo Atas 2, A5"
                :disabled="saving"
                @keydown.enter.prevent="applyBulkSidesToGroup(group)"
              />
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                style="white-space: nowrap;"
                :disabled="saving || !(group.bulkSisiText || '').trim()"
                @click="applyBulkSidesToGroup(group)"
              >
                <span class="material-symbols-rounded" style="font-size: 16px;">done_all</span>
                <span>Terapkan ke Semua Child</span>
              </button>
            </div>

            <!-- Daftar Child Variants -->
            <div class="shopee-var-row">
              <label class="shopee-var-label">
                Child Variants <span class="required">*</span>
                <span class="form-hint" style="display: block; font-weight: 400; font-size: 11px; margin-top: 2px;">
                  {{ group.options.length }} pilihan
                </span>
              </label>

              <div class="shopee-var-field">
                <div class="vg-children-list">
                  <div
                    v-for="(opt, oIdx) in group.options"
                    :key="opt.localId"
                    class="vg-child-row"
                  >
                    <div class="shopee-var-option-item" style="width: 100%;">
                      <!-- Optional Photo Thumbnail Box (tersedia pada setiap grup!) -->
                      <button
                        type="button"
                        class="shopee-var-photo-btn vg-child-thumb"
                        :class="{ 'has-photo': Boolean(opt.imageUrl && opt.imageUrl.trim()), 'is-open': opt.editingPhoto }"
                        :title="opt.imageUrl ? 'Ubah URL foto child ' + (opt.label || '#' + (oIdx + 1)) : 'Tambah URL foto child variant ini (opsional)'"
                        :disabled="saving"
                        @click="toggleOptionPhotoEditor(opt)"
                      >
                        <img
                          v-if="opt.imageUrl && opt.imageUrl.trim()"
                          :src="opt.imageUrl.trim()"
                          :alt="opt.label || 'Foto child variant'"
                          referrerpolicy="no-referrer"
                        />
                        <span v-else class="material-symbols-rounded" style="font-size: 18px;">add_photo_alternate</span>
                      </button>

                      <input
                        v-model="opt.label"
                        type="text"
                        class="form-control shopee-var-option-input"
                        :placeholder="
                          group.denganSisi
                            ? 'Contoh: 1 LOGO ATAS, 2 LOGO ATAS, 1 LOGO + A5'
                            : gIdx === 0
                              ? 'Contoh: Hitam, Putih, 1 LOGO ATAS'
                              : 'Contoh: S, M, L, XL, XXL'
                        "
                        :disabled="saving"
                        @input="syncMatrixFromGroups"
                        @keydown.enter.prevent="addOption(gIdx)"
                      />

                      <button
                        type="button"
                        class="btn btn-ghost btn-icon shopee-var-option-del"
                        :disabled="saving || group.options.length <= 1"
                        title="Hapus child variant"
                        aria-label="Hapus child variant"
                        @click="removeOption(gIdx, oIdx)"
                      >
                        <span class="material-symbols-rounded" style="font-size: 17px;">delete</span>
                      </button>
                    </div>

                    <!-- Inline Photo URL Popover -->
                    <div v-if="opt.editingPhoto" class="shopee-var-photo-popover" style="margin-top: 6px;">
                      <input
                        v-model="opt.imageUrl"
                        type="url"
                        class="form-control"
                        style="font-size: 12px; padding: 6px 8px; min-height: 32px;"
                        placeholder="Tempel URL foto varian (https://...)"
                        :disabled="saving"
                        @input="syncMatrixFromGroups"
                        @keydown.enter.prevent="opt.editingPhoto = false"
                      />
                      <button
                        v-if="opt.imageUrl"
                        type="button"
                        class="btn btn-ghost btn-sm"
                        style="color: var(--accent-danger); padding: 0 6px; min-height: 30px;"
                        title="Hapus foto pilihan"
                        @click="clearOptionPhoto(opt)"
                      >
                        <span class="material-symbols-rounded" style="font-size: 16px;">close</span>
                      </button>
                      <button
                        type="button"
                        class="btn btn-secondary btn-sm"
                        style="padding: 0 8px; min-height: 30px;"
                        @click="opt.editingPhoto = false"
                      >
                        OK
                      </button>
                    </div>

                    <!-- Inline Daftar Sisi Sablon Chip Builder (ONLY when group.denganSisi === true) -->
                    <div v-if="group.denganSisi" class="vg-child-sisi-box">
                      <div class="vg-sisi-chips shopee-side-chips-wrap">
                        <span
                          v-for="(side, sIdx) in opt.sisiList"
                          :key="side + '_' + sIdx"
                          class="vg-sisi-chip shopee-side-chip"
                        >
                          <span>{{ side }}</span>
                          <button
                            type="button"
                            class="shopee-side-chip-del"
                            title="Hapus sisi"
                            :disabled="saving"
                            @click="removeOptionSideChip(opt, sIdx)"
                          >
                            &times;
                          </button>
                        </span>
                        <span
                          v-if="!opt.sisiList.length"
                          class="form-hint"
                          style="color: var(--accent-danger); font-size: 11.5px;"
                        >
                          Minimal 1 sisi sablon wajib diisi untuk child ini
                        </span>
                      </div>

                      <div class="vg-sisi-add-row shopee-side-add-row">
                        <input
                          v-model="opt.newSideInput"
                          type="text"
                          class="form-control shopee-side-input"
                          placeholder="Tambah sisi (pisah koma / Enter), mis: Logo Atas 1, A5"
                          :disabled="saving"
                          @keydown.enter.prevent="addOptionSideChip(opt)"
                        />
                        <button
                          type="button"
                          class="btn btn-secondary btn-sm shopee-side-add-btn"
                          :disabled="saving || !(opt.newSideInput || '').trim()"
                          title="Tambah sisi ke child variant ini"
                          @click="addOptionSideChip(opt)"
                        >
                          <span class="material-symbols-rounded" style="font-size: 16px;">add</span>
                          <span>Sisi</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div style="margin-top: 8px;">
                  <button
                    type="button"
                    class="shopee-var-add-opt-btn"
                    :disabled="saving"
                    @click="addOption(gIdx)"
                  >
                    <span class="material-symbols-rounded" style="font-size: 17px;">add</span>
                    <span>Tambah Child Variant</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Tombol Tambah Variasi 2 (Maks 2 Variasi sesuai Shopee) -->
          <div class="shopee-var-add-second-wrap">
            <button
              v-if="canAddVariantGroup"
              type="button"
              class="shopee-var-add-second-btn"
              :disabled="saving"
              @click="addVariantGroup"
            >
              <span class="material-symbols-rounded" style="font-size: 18px;">add</span>
              <span>Tambah Variasi 2 (mis. Ukuran)</span>
            </button>
            <div v-else class="form-hint" style="display: flex; align-items: center; gap: 6px; padding: 6px 2px;">
              <span class="material-symbols-rounded" style="font-size: 16px;">info</span>
              <span>Maksimal 2 variasi (Variasi 1 &amp; Variasi 2, sesuai format Shopee Seller Centre).</span>
            </div>
          </div>
        </div>

        <div v-else class="shopee-matrix-empty" style="margin-bottom: 14px;">
          <span class="material-symbols-rounded" style="font-size: 26px; opacity: 0.6;">account_tree</span>
          <div>
            Belum ada Nama Variant. Klik <strong>+ Tambah Nama Variant</strong> untuk menambahkan grup variasi (mis. <em>AREA CETAK</em>, <em>Ukuran</em>, <em>Warna</em>).
          </div>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            style="margin-top: 8px;"
            :disabled="saving"
            @click="addVariantGroup"
          >
            <span class="material-symbols-rounded" style="font-size: 17px;">add</span>
            <span>Tambah Nama Variant</span>
          </button>
        </div>

        <!-- =====================================================
             MATRIKS DAFTAR VARIASI & HARGA (SHOPEE SELLER CENTRE STYLE)
             ===================================================== -->
        <div class="shopee-matrix-header">
          <div>
            <h4 style="margin: 0; font-size: 14.5px; font-weight: 700;">
              Daftar Variasi &amp; Harga ({{ templateRows.length }} kombinasi)
            </h4>
            <div class="form-hint" style="margin-top: 2px;">
              <template v-if="activeGroups.length > 0 && activeSisiGroup">
                <strong>Variasi 1</strong> otomatis menggabungkan seluruh baris <strong>Variasi 2</strong> (mirip Shopee). Sisi sablon diwariskan otomatis dari <strong>{{ activeSisiGroup.name }}</strong>.
              </template>
              <template v-else-if="activeGroups.length > 0">
                <strong>Variasi 1</strong> otomatis menggabungkan seluruh baris <strong>Variasi 2</strong> (mirip Shopee). Atur Harga Shopee, HPP, dan SKU per kombinasi di bawah.
              </template>
              <template v-else>
                Isi Variasi 1 dan minimal 1 Child Variant di atas untuk menampilkan tabel daftar variasi &amp; harga.
              </template>
            </div>
          </div>
        </div>

        <!-- Bar Bulk Harga & HPP ("Terapkan ke Semua / Per Variasi") -->
        <div v-if="templateRows.length > 0" class="shopee-bulk-bar">
          <div class="shopee-bulk-bar-label">
            <span class="material-symbols-rounded" style="font-size: 17px; color: var(--accent-info);">auto_awesome</span>
            <span>Terapkan Harga &amp; HPP Massal</span>
          </div>

          <div class="shopee-bulk-controls">
            <select
              v-if="bulkFilterOptions.length > 0"
              v-model="bulkFilterKey"
              class="form-select shopee-bulk-select"
              :disabled="saving"
              aria-label="Filter target kombinasi untuk terapkan harga atau HPP massal"
            >
              <option value="__all__">Semua Kombinasi ({{ templateRows.length }})</option>
              <option
                v-for="fOpt in bulkFilterOptions"
                :key="fOpt.key"
                :value="fOpt.key"
              >
                {{ fOpt.label }} ({{ fOpt.count }})
              </option>
            </select>

            <div class="input-prefix-wrap shopee-bulk-hpp">
              <span class="input-prefix-label">Rp</span>
              <input
                v-model="bulkPrice"
                type="number"
                min="0"
                step="100"
                class="form-control"
                placeholder="Harga jual"
                :disabled="saving"
              />
            </div>

            <div class="input-prefix-wrap shopee-bulk-hpp">
              <span class="input-prefix-label">Rp</span>
              <input
                v-model="bulkHpp"
                type="number"
                min="0"
                step="100"
                class="form-control"
                placeholder="HPP per pcs"
                :disabled="saving"
              />
            </div>

            <button
              type="button"
              class="btn btn-primary btn-sm"
              :disabled="saving || !canApplyBulk"
              @click="applyBulkValuesToMatrix"
            >
              <span class="material-symbols-rounded" style="font-size: 16px;">done_all</span>
              <span>{{ bulkFilterKey === '__all__' ? 'Terapkan ke Semua' : 'Terapkan ke Terpilih' }}</span>
            </button>
          </div>
        </div>

        <!-- Petunjuk singkat isi HPP varian -->
        <div v-if="templateRows.length > 0 && activeGroups.length > 0" class="form-hint" style="margin-bottom: 8px;">
          Isi <strong>Harga</strong> dengan harga normal Shopee (<code>original_price</code>). Isi <strong>HPP varian</strong> dengan total modal per pcs (bukan selisih; biarkan kosong untuk pakai Default).
        </div>

        <!-- Tabel Matrix Daftar Variasi & Harga (Rowspan ala Shopee Seller Centre) -->
        <div v-if="templateRows.length > 0 && activeGroups.length > 0" class="shopee-matrix-wrap">
          <table class="shopee-matrix-table is-shopee-grid">
            <thead>
              <tr>
                <th style="min-width: 140px; text-align: center;">
                  <div style="display: inline-flex; align-items: center; gap: 5px; justify-content: center; flex-wrap: wrap;">
                    <span>{{ activeGroups[0].name }}</span>
                    <span v-if="activeGroups[0].denganSisi" class="vg-sisi-badge" style="font-size: 10px; padding: 1px 6px;">
                      Sisi
                    </span>
                  </div>
                </th>
                <th v-if="activeGroups.length >= 2" style="min-width: 110px; text-align: center;">
                  <div style="display: inline-flex; align-items: center; gap: 5px; justify-content: center; flex-wrap: wrap;">
                    <span>{{ activeGroups.length === 2 ? activeGroups[1].name : activeGroups.slice(1).map(function (g) { return g.name; }).join(' / ') }}</span>
                    <span v-if="activeGroups.length === 2 && activeGroups[1].denganSisi" class="vg-sisi-badge" style="font-size: 10px; padding: 1px 6px;">
                      Sisi
                    </span>
                  </div>
                </th>
                <th style="min-width: 155px;">
                  <span style="color: var(--accent-danger);">*</span> Harga
                  <div style="font-size: 10px; font-weight: 500; opacity: 0.72;">Harga normal Shopee</div>
                </th>
                <th style="min-width: 145px;">
                  HPP Total (Rp)
                  <div style="font-size: 10px; font-weight: 500; opacity: 0.72;">Kosong = Default</div>
                </th>
                <th style="min-width: 185px;">SKU / Info Shopee</th>
                <th v-if="activeSisiGroup" style="min-width: 200px;">
                  Sisi Sablon (Otomatis)
                </th>
              </tr>
            </thead>
            <tbody>
              <template v-for="grp in matrixRowGroups" :key="grp.key">
                <tr
                  v-for="(row, rIdx) in grp.rows"
                  :key="row.localId"
                  :class="{ 'is-bulk-highlight': bulkFilterKey !== '__all__' && matchesBulkFilter(row) }"
                >
                  <!-- Kolom Variasi 1 (Merged Vertikal / Rowspan ala Shopee) -->
                  <td
                    v-if="rIdx === 0"
                    :rowspan="grp.rows.length"
                    class="shopee-matrix-var1-span"
                  >
                    <div class="shopee-matrix-var1-stack">
                      <div class="shopee-matrix-var-name">{{ grp.var1Label }}</div>
                      <img
                        v-if="grp.var1ImageUrl"
                        :src="grp.var1ImageUrl"
                        :alt="grp.var1Label"
                        class="shopee-matrix-var1-thumb"
                        referrerpolicy="no-referrer"
                      />
                      <span v-else class="shopee-matrix-var1-thumb-placeholder">
                        <span class="material-symbols-rounded" style="font-size: 20px;">image</span>
                      </span>
                    </div>
                  </td>

                  <!-- Kolom Variasi 2 -->
                  <td v-if="activeGroups.length >= 2" class="shopee-matrix-var2-cell">
                    <span>{{ row.var2Display }}</span>
                  </td>

                  <!-- Kolom * Harga Shopee (Editable) -->
                  <td>
                    <div class="input-prefix-wrap shopee-matrix-price-wrap">
                      <span class="input-prefix-label">Rp</span>
                      <input
                        v-model.number="row.price"
                        type="number"
                        min="0"
                        step="100"
                        class="form-control shopee-matrix-input"
                        placeholder="0"
                        :disabled="saving"
                      />
                    </div>
                    <div
                      v-if="row.promoPrice > 0 && row.price > 0 && row.promoPrice < row.price"
                      class="shopee-promo-chip"
                      title="Harga promo aktif di Shopee saat ini"
                    >
                      Promo: {{ formatRupiah(row.promoPrice) }}
                    </div>
                  </td>

                  <!-- Kolom HPP (Rp) -->
                  <td>
                    <div class="input-prefix-wrap shopee-matrix-hpp-wrap">
                      <span class="input-prefix-label">Rp</span>
                      <input
                        v-model="row.hppPerPcs"
                        type="number"
                        min="0"
                        step="100"
                        class="form-control shopee-matrix-input"
                        placeholder="Default"
                        :disabled="saving"
                      />
                    </div>
                  </td>

                  <!-- Kolom SKU / Stok / Model ID -->
                  <td>
                    <input
                      v-model="row.modelSku"
                      type="text"
                      class="form-control shopee-matrix-input"
                      placeholder="Kode variasi / SKU"
                      :disabled="saving"
                    />
                    <div class="shopee-matrix-meta-row">
                      <span v-if="row.stock > 0" class="shopee-meta-chip" title="Stok Shopee">
                        Stok: {{ row.stock }}
                      </span>
                      <span
                        v-for="(mId, mIdx) in (row.shopeeModelIds || [])"
                        :key="mId"
                        class="shopee-meta-chip is-model"
                      >
                        <span>ID: {{ mId }}</span>
                        <button
                          type="button"
                          class="shopee-meta-chip-x"
                          title="Lepas ikatan Model ID ini"
                          :disabled="saving"
                          @click="row.shopeeModelIds.splice(mIdx, 1)"
                        >
                          &times;
                        </button>
                      </span>
                    </div>
                    <input
                      v-model="row.shopeeKeywordsText"
                      type="text"
                      class="form-control shopee-matrix-kw-input"
                      placeholder="Alias Shopee (pisah koma)"
                      :disabled="saving"
                    />
                  </td>

                  <!-- Kolom Inherited Sisi Sablon (Read-only Preview dari Active Group) -->
                  <td v-if="activeSisiGroup">
                    <div v-if="row.sisiList && row.sisiList.length" class="shopee-side-chips-wrap">
                      <span
                        v-for="(side, sIdx) in row.sisiList"
                        :key="side + '_' + sIdx"
                        class="shopee-side-chip"
                      >
                        <span>{{ side }}</span>
                      </span>
                    </div>
                    <span v-else class="form-hint" style="color: var(--accent-danger); font-size: 11.5px;">
                      Isi sisi pada child "{{ getRowActiveSisiChildLabel(row) }}" di atas
                    </span>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <div v-else class="shopee-matrix-empty">
          <span class="material-symbols-rounded" style="font-size: 24px; opacity: 0.6;">layers</span>
          <div>
            {{
              variantGroups.length > 0
                ? 'Isi Nama Variant dan minimal 1 Child Variant di atas untuk menampilkan Ringkasan Kombinasi Varian.'
                : 'Belum ada kombinasi varian. Produk dapat disimpan tanpa varian atau tambahkan Nama Variant di atas.'
            }}
          </div>
        </div>
      </div>
    </section>

    <!-- =====================================================
         CARD 3: INTEGRASI & MAPPING SHOPEE (COLLAPSIBLE)
         ===================================================== -->
    <section class="card produk-form-card">
      <button
        type="button"
        class="produk-form-collapsible-head"
        :aria-expanded="shopeeSectionOpen"
        @click="shopeeSectionOpen = !shopeeSectionOpen"
      >
        <div class="produk-form-card-title">
          <span class="produk-form-step-icon is-shopee">
            <span class="material-symbols-rounded" style="font-size: 19px;">storefront</span>
          </span>
          <div style="text-align: left;">
            <h3>Integrasi &amp; Mapping Shopee (Opsional)</h3>
            <p>
              Hubungkan produk ini dengan Shopee Item ID atau kata kunci judul agar sinkronisasi pesanan &amp; profit otomatis cocok.
            </p>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 8px;">
          <span v-if="parsedShopeeItemIds.length" class="shopee-sn-badge" style="cursor: default;">
            {{ parsedShopeeItemIds.length }} Item ID
          </span>
          <span class="material-symbols-rounded" style="font-size: 22px; color: var(--text-muted);">
            {{ shopeeSectionOpen ? 'expand_less' : 'expand_more' }}
          </span>
        </div>
      </button>

      <div v-if="shopeeSectionOpen" class="produk-form-card-body" style="border-top: 1px solid var(--border-color);">
        <div class="form-row-2">
          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label" for="mpf-shopee-ids">Shopee Item ID Terhubung</label>
            <input
              id="mpf-shopee-ids"
              v-model="shopeeItemIdsText"
              type="text"
              class="form-control"
              placeholder="Pisahkan koma, mis: 2345678901, 2345678902"
              :disabled="saving"
            />
            <div class="form-hint">Otomatis terisi saat export/import katalog atau sync Shopee.</div>
          </div>

          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label" for="mpf-shopee-keywords">Kata Kunci Judul Shopee</label>
            <input
              id="mpf-shopee-keywords"
              v-model="shopeeKeywordsText"
              type="text"
              class="form-control"
              placeholder="Pisahkan koma, mis: kaos combed 30s, kaos custom"
              :disabled="saving"
            />
            <div class="form-hint">Jika judul produk di Shopee mengandung kata ini, otomatis terhubung.</div>
          </div>
        </div>
      </div>
    </section>

    <!-- =====================================================
         STICKY BOTTOM ACTION BAR (SHOPEE SELLER CENTRE STYLE)
         ===================================================== -->
    <div class="card produk-form-sticky-footer">
      <div class="produk-form-sticky-summary">
        <strong>{{ namaProduk.trim() || 'Produk Baru' }}</strong>
        <span class="form-hint">
          {{ galleryImages.length }} foto &bull;
          {{ activeGroups.length }} Nama Variant &bull;
          {{ templateRows.length }} kombinasi &bull;
          {{
            activeSisiGroup
              ? 'Sisi Aktif: ' + ((activeSisiGroup.name || '').trim() || 'Varian')
              : 'Default: Sisi 1 (1 sisi/pcs)'
          }}
        </span>
      </div>

      <div class="action-group" style="flex-wrap: wrap;">
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="saving"
          @click="$emit('back')"
        >
          Batal
        </button>
        <button type="submit" class="btn btn-primary" :disabled="saving">
          <span v-if="saving" class="spinner spinner-sm"></span>
          <span v-else class="material-symbols-rounded" style="font-size: 18px;">save</span>
          <span>
            {{
              saving
                ? 'Menyimpan...'
                : isEditMode
                  ? 'Simpan Perubahan'
                  : 'Simpan Produk'
            }}
          </span>
        </button>
      </div>
    </div>
  </form>
</div>
</template>

<script>
import { ZcpMasterService } from '../services/masterService.js';

var MAX_COMBINATIONS = 500;
var MAX_VARIANT_GROUPS = 2;
var uidSeq = 1;
function nextUid(prefix) {
  uidSeq += 1;
  return (prefix || 'id') + '_' + uidSeq;
}

function parseCommaList(text) {
  var parts = String(text || '').split(',');
  var seen = {};
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var val = parts[i].trim();
    if (!val) continue;
    var low = val.toLowerCase();
    if (!seen[low]) {
      seen[low] = true;
      out.push(val);
    }
  }
  return out;
}

function dedupeSides(rawList) {
  if (!Array.isArray(rawList)) return [];
  var seen = {};
  var out = [];
  for (var i = 0; i < rawList.length; i++) {
    var val = String(rawList[i] || '').trim();
    if (!val) continue;
    var low = val.toLowerCase();
    if (!seen[low]) {
      seen[low] = true;
      out.push(val);
    }
  }
  return out;
}

function makeChildOption(rawOpt) {
  if (rawOpt && typeof rawOpt === 'object') {
    var img = '';
    if (typeof rawOpt.imageUrl === 'string') {
      img = rawOpt.imageUrl.trim();
    } else if (rawOpt.image && typeof rawOpt.image.image_url === 'string') {
      img = rawOpt.image.image_url.trim();
    } else if (typeof rawOpt.image === 'string') {
      img = rawOpt.image.trim();
    }
    return {
      localId: nextUid('opt'),
      label: String(rawOpt.label || rawOpt.option || rawOpt.name || rawOpt.value || '').trim(),
      imageUrl: img,
      sisiList: dedupeSides(rawOpt.sisiList),
      newSideInput: '',
      editingPhoto: false
    };
  }
  return {
    localId: nextUid('opt'),
    label: String(rawOpt || '').trim(),
    imageUrl: '',
    sisiList: [],
    newSideInput: '',
    editingPhoto: false
  };
}

function makeVariantGroup(name, rawOptions, denganSisi, persistentId) {
  var opts = Array.isArray(rawOptions) && rawOptions.length
    ? rawOptions.map(makeChildOption).filter(function (o) {
        return Boolean(o.label);
      })
    : [];
  if (!opts.length) {
    opts = [
      {
        localId: nextUid('opt'),
        label: '',
        imageUrl: '',
        sisiList: [],
        newSideInput: '',
        editingPhoto: false
      }
    ];
  }
  return {
    localId: nextUid('vg'),
    id: String(persistentId || '').trim() || nextUid('vg'),
    name: String(name || ''),
    denganSisi: Boolean(denganSisi),
    bulkSisiText: '',
    options: opts
  };
}

function makeMatrixRow(namaTemplate, sideValues, persistentId, extra) {
  var ex = extra && typeof extra === 'object' ? extra : {};
  var sides = dedupeSides(sideValues);
  return {
    localId: nextUid('row'),
    id: persistentId || 'tpl_' + Date.now() + '_' + uidSeq,
    comboKey: ex.comboKey || '',
    namaTemplate: String(namaTemplate || ''),
    denganSisi: typeof ex.denganSisi === 'boolean' ? ex.denganSisi : sides.length > 0,
    sisiList: sides,
    imageUrl: String(ex.imageUrl || '').trim(),
    variantAttributes:
      ex.variantAttributes && typeof ex.variantAttributes === 'object'
        ? Object.assign({}, ex.variantAttributes)
        : {},
    tierValues: Array.isArray(ex.tierValues) ? ex.tierValues.slice() : [],
    modelSku: String(ex.modelSku || ''),
    price: Number(ex.price) > 0 ? Math.round(Number(ex.price)) : 0,
    promoPrice: Number(ex.promoPrice) > 0 ? Math.round(Number(ex.promoPrice)) : 0,
    stock: Number(ex.stock) > 0 ? Math.round(Number(ex.stock)) : 0,
    hppPerPcs:
      ex.hppPerPcs !== undefined && ex.hppPerPcs !== null && ex.hppPerPcs !== ''
        ? Number(ex.hppPerPcs)
        : '',
    shopeeModelIds: Array.isArray(ex.shopeeModelIds) ? ex.shopeeModelIds.slice() : [],
    shopeeKeywordsText: Array.isArray(ex.shopeeKeywords) ? ex.shopeeKeywords.join(', ') : '',
    autoCreatedFromShopee: Boolean(ex.autoCreatedFromShopee)
  };
}

export default {
  name: 'MasterProdukFormView',
  props: {
    mode: {
      type: String,
      default: 'create'
    },
    produk: {
      type: Object,
      default: null
    },
    produkList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    kategoriProdukList: {
      type: Array,
      default: function () {
        return [];
      }
    },
    userRole: {
      type: String,
      default: 'superadmin'
    }
  },
  emits: ['back', 'saved', 'notify'],
  data: function () {
    return {
      editingId: null,
      namaProduk: '',
      selectedKategoriKey: '',
      snapshotKategoriId: '',
      snapshotKategoriName: '',
      hppDefault: 0,
      hargaDefault: 0,
      promoPrice: 0,
      galleryImages: [],
      newImageUrl: '',
      variantGroups: [],
      templateRows: [],
      shopeeItemIdsText: '',
      shopeeKeywordsText: '',
      autoCreatedFromShopee: false,
      shopeeSectionOpen: false,
      bulkFilterKey: '__all__',
      bulkPrice: '',
      bulkHpp: '',
      formError: '',
      saving: false
    };
  },
  computed: {
    isEditMode: function () {
      return this.mode === 'edit' && Boolean(this.editingId);
    },
    selectedKategoriObj: function () {
      var key = this.selectedKategoriKey;
      if (!key || key === '__snapshot__') return null;
      for (var i = 0; i < this.kategoriProdukList.length; i++) {
        if (this.kategoriProdukList[i].id === key) {
          return this.kategoriProdukList[i];
        }
      }
      return null;
    },
    activeSisiGroup: function () {
      for (var i = 0; i < this.variantGroups.length; i++) {
        if (this.variantGroups[i] && this.variantGroups[i].denganSisi) {
          return this.variantGroups[i];
        }
      }
      return null;
    },
    activeGroups: function () {
      var out = [];
      for (var i = 0; i < this.variantGroups.length; i++) {
        var g = this.variantGroups[i];
        var gName = (g.name || '').trim();
        var cleanOpts = (g.options || []).filter(function (o) {
          return Boolean((o.label || '').trim());
        });
        if (gName && cleanOpts.length) {
          out.push({
            localId: g.localId,
            id: g.id,
            name: gName,
            denganSisi: Boolean(g.denganSisi),
            options: cleanOpts
          });
        }
      }
      return out;
    },
    parsedShopeeItemIds: function () {
      return parseCommaList(this.shopeeItemIdsText);
    },
    bulkFilterOptions: function () {
      var opts = [];
      var rows = this.templateRows || [];
      this.activeGroups.forEach(function (g) {
        g.options.forEach(function (o) {
          var labelText = (o.label || '').trim();
          if (!labelText) return;
          var key = g.name + '::' + labelText;
          var count = rows.filter(function (r) {
            return r.variantAttributes && r.variantAttributes[g.name] === labelText;
          }).length;
          if (count > 0) {
            opts.push({
              key: key,
              label: g.name + ': ' + labelText,
              count: count
            });
          }
        });
      });
      return opts;
    },
    canApplyBulk: function () {
      var hasHpp = this.bulkHpp !== '' && this.bulkHpp !== null && this.bulkHpp !== undefined;
      var hasPrice = this.bulkPrice !== '' && this.bulkPrice !== null && this.bulkPrice !== undefined;
      return hasHpp || hasPrice;
    },
    canAddVariantGroup: function () {
      return this.variantGroups.length < MAX_VARIANT_GROUPS;
    },
    hasLegacyExcessGroups: function () {
      return this.variantGroups.length > MAX_VARIANT_GROUPS;
    },
    matrixPriceRangeText: function () {
      var prices = [];
      (this.templateRows || []).forEach(function (r) {
        var pv = Math.round(Number(r && r.price) || 0);
        if (pv > 0) prices.push(pv);
      });
      if (!prices.length) return '';
      var minP = Math.min.apply(null, prices);
      var maxP = Math.max.apply(null, prices);
      if (minP === maxP) return this.formatRupiah(minP);
      return this.formatRupiah(minP) + ' – ' + this.formatRupiah(maxP);
    },
    matrixRowGroups: function () {
      var groups = this.activeGroups;
      var rows = this.templateRows || [];
      if (!groups.length || !rows.length) return [];

      var g0 = groups[0];
      var g0ImgMap = {};
      (g0.options || []).forEach(function (o) {
        var k = String(o.label || '').trim().toLowerCase();
        var img = String(o.imageUrl || '').trim();
        if (k && img && !g0ImgMap[k]) {
          g0ImgMap[k] = img;
        }
      });

      if (groups.length === 1) {
        return rows.map(function (row) {
          var lbl = String((row.tierValues && row.tierValues[0]) || row.namaTemplate || '-').trim();
          var img = g0ImgMap[lbl.toLowerCase()] || String(row.imageUrl || '').trim();
          return {
            key: 'single_' + row.localId,
            var1Label: lbl,
            var1ImageUrl: img,
            rows: [Object.assign(row, { var2Display: '' })]
          };
        });
      }

      var map = {};
      var order = [];
      rows.forEach(function (row) {
        var v1 = String(
          (row.variantAttributes && row.variantAttributes[g0.name]) ||
            (row.tierValues && row.tierValues[0]) ||
            row.namaTemplate ||
            '-'
        ).trim();
        var k = v1.toLowerCase();
        if (!map[k]) {
          map[k] = {
            key: 'grp_' + k,
            var1Label: v1,
            var1ImageUrl: g0ImgMap[k] || String(row.imageUrl || '').trim(),
            rows: []
          };
          order.push(k);
        } else if (!map[k].var1ImageUrl && row.imageUrl) {
          map[k].var1ImageUrl = String(row.imageUrl).trim();
        }
        var v2 = Array.isArray(row.tierValues) && row.tierValues.length > 1
          ? row.tierValues.slice(1).join(' / ')
          : '-';
        row.var2Display = v2;
        map[k].rows.push(row);
      });

      return order.map(function (k) {
        return map[k];
      });
    }
  },
  watch: {
    mode: {
      immediate: false,
      handler: function () {
        this.hydrateForm();
      }
    },
    produk: {
      immediate: true,
      handler: function () {
        this.hydrateForm();
      }
    }
  },
  methods: {
    formatRupiah: function (val) {
      return 'Rp ' + Math.round(Number(val) || 0).toLocaleString('id-ID');
    },
    getRowActiveSisiChildLabel: function (row) {
      if (!this.activeSisiGroup || !row) return '';
      var gName = (this.activeSisiGroup.name || '').trim();
      if (gName && row.variantAttributes && row.variantAttributes[gName]) {
        return row.variantAttributes[gName];
      }
      var idx = this.activeGroups.findIndex(function (g) {
        return g.denganSisi;
      });
      if (idx !== -1 && Array.isArray(row.tierValues) && row.tierValues[idx]) {
        return row.tierValues[idx];
      }
      return row.namaTemplate || '';
    },
    hydrateForm: function () {
      this.formError = '';
      this.newImageUrl = '';
      this.bulkFilterKey = '__all__';
      this.bulkPrice = '';
      this.bulkHpp = '';

      if (this.mode === 'edit' && this.produk && this.produk.id) {
        var item = this.produk;
        this.editingId = item.id;
        this.namaProduk = item.namaProduk || '';

        var matchedKat = this.kategoriProdukList.find(function (k) {
          return (
            (item.kategoriId && k.id === item.kategoriId) ||
            (item.namaKategori && k.namaKategori === item.namaKategori)
          );
        });
        this.selectedKategoriKey = matchedKat
          ? matchedKat.id
          : item.namaKategori
            ? '__snapshot__'
            : '';
        this.snapshotKategoriId = item.kategoriId || '';
        this.snapshotKategoriName = item.namaKategori || '';
        this.hppDefault = Number(item.hppDefault) || 0;
        this.hargaDefault = Number(item.hargaDefault) || 0;
        this.promoPrice = Number(item.promoPrice) || 0;

        // Build deduplicated gallery images, keeping imageUrl first
        var imgs = [];
        var seenImg = {};
        var pushImg = function (u) {
          var clean = String(u || '').trim();
          if (clean && !seenImg[clean]) {
            seenImg[clean] = true;
            imgs.push(clean);
          }
        };
        if (item.imageUrl) pushImg(item.imageUrl);
        if (Array.isArray(item.images)) {
          item.images.forEach(pushImg);
        }
        this.galleryImages = imgs;

        this.shopeeItemIdsText = Array.isArray(item.shopeeItemIds)
          ? item.shopeeItemIds.join(', ')
          : '';
        this.shopeeKeywordsText = Array.isArray(item.shopeeKeywords)
          ? item.shopeeKeywords.join(', ')
          : '';
        this.autoCreatedFromShopee = Boolean(item.autoCreatedFromShopee);
        this.shopeeSectionOpen = Boolean(
          this.shopeeItemIdsText || this.shopeeKeywordsText
        );

        var normalizedTpls =
          ZcpMasterService && ZcpMasterService.normalizeTemplateSisiList
            ? ZcpMasterService.normalizeTemplateSisiList(
                item.templateSisi,
                item.namaSisi,
                item.denganSisi
              )
            : Array.isArray(item.templateSisi)
              ? item.templateSisi
              : [];

        // Hydrate variantGroups preserving id, name, denganSisi (max 1 true), and child sisiList
        var rawGroups = Array.isArray(item.variantGroups) ? item.variantGroups : [];
        var hasFoundSisiGroup = false;
        var hydratedGroups = [];

        for (var gi = 0; gi < rawGroups.length; gi++) {
          var vg = rawGroups[gi] || {};
          var gName = String(vg.name || vg.namaGroup || '').trim();
          var gDenganSisi = Boolean(vg.denganSisi) && !hasFoundSisiGroup;
          if (gDenganSisi) {
            hasFoundSisiGroup = true;
          }
          var builtGroup = makeVariantGroup(
            gName,
            vg.options,
            gDenganSisi,
            vg.id || 'vg_' + (gi + 1)
          );
          if (gName && builtGroup.options.some(function (o) { return Boolean(o.label); })) {
            hydratedGroups.push(builtGroup);
          }
        }

        // BACKWARD COMPATIBILITY CASE A:
        // Legacy product with templateSisi rows (e.g. "1 LOGO ATAS", "2 LOGO + A5") but empty variantGroups
        var legacySynthesized = false;
        if (!hydratedGroups.length && normalizedTpls.length) {
          legacySynthesized = true;
          var anyLegacySides = normalizedTpls.some(function (t) {
            return t && t.denganSisi !== false && Array.isArray(t.sisiList) && t.sisiList.length > 0;
          });
          var legacyOptions = normalizedTpls.map(function (t) {
            return {
              label: t.namaTemplate,
              imageUrl: t.imageUrl || '',
              sisiList: t.denganSisi !== false ? dedupeSides(t.sisiList) : []
            };
          });
          hydratedGroups = [
            makeVariantGroup('Varian', legacyOptions, anyLegacySides, 'vg_1')
          ];
          hasFoundSisiGroup = anyLegacySides;
        }

        // BACKWARD COMPATIBILITY CASE B:
        // Existing product has variantGroups (from older version without group.denganSisi)
        // AND templateSisi rows contain sisiList -> auto-migrate to best matching group
        if (
          !legacySynthesized &&
          hydratedGroups.length > 0 &&
          !hasFoundSisiGroup &&
          item.denganSisi !== false
        ) {
          var rowsWithSides = normalizedTpls.filter(function (t) {
            return t && t.denganSisi !== false && Array.isArray(t.sisiList) && t.sisiList.length > 0;
          });
          if (rowsWithSides.length > 0) {
            // Pick the group whose options consistently determine sisiList (highest distinct side signatures)
            var bestIdx = 0;
            var bestScore = -1;
            hydratedGroups.forEach(function (grp, gIdx) {
              var mapByOpt = {};
              var conflicts = 0;
              rowsWithSides.forEach(function (tpl) {
                var val =
                  (tpl.variantAttributes && tpl.variantAttributes[grp.name]) ||
                  (Array.isArray(tpl.tierValues) && tpl.tierValues[gIdx]) ||
                  '';
                var key = String(val || '').trim().toLowerCase();
                if (!key) return;
                var sig = dedupeSides(tpl.sisiList).join('|').toLowerCase();
                if (mapByOpt[key] && mapByOpt[key] !== sig) {
                  conflicts += 1;
                } else {
                  mapByOpt[key] = sig;
                }
              });
              var distinctSigs = {};
              Object.keys(mapByOpt).forEach(function (k) {
                distinctSigs[mapByOpt[k]] = true;
              });
              var score = Object.keys(distinctSigs).length * 10 - conflicts * 5;
              if (score > bestScore) {
                bestScore = score;
                bestIdx = gIdx;
              }
            });

            var chosenGroup = hydratedGroups[bestIdx];
            chosenGroup.denganSisi = true;
            hasFoundSisiGroup = true;
            chosenGroup.options.forEach(function (opt) {
              if (opt.sisiList.length) return;
              var optLow = (opt.label || '').trim().toLowerCase();
              if (!optLow) return;
              var matchTpl = rowsWithSides.find(function (tpl) {
                var val =
                  (tpl.variantAttributes && tpl.variantAttributes[chosenGroup.name]) ||
                  (Array.isArray(tpl.tierValues) && tpl.tierValues[bestIdx]) ||
                  '';
                return String(val || '').trim().toLowerCase() === optLow;
              });
              if (matchTpl && Array.isArray(matchTpl.sisiList)) {
                opt.sisiList = dedupeSides(matchTpl.sisiList);
              }
            });
          }
        }

        // Backfill missing child option photos & active-group child sides from templateSisi if needed
        hydratedGroups.forEach(function (grp, gIdx) {
          grp.options.forEach(function (opt) {
            var optLow = (opt.label || '').trim().toLowerCase();
            if (!optLow) return;
            for (var t = 0; t < normalizedTpls.length; t++) {
              var tpl = normalizedTpls[t];
              var val =
                (tpl.variantAttributes && tpl.variantAttributes[grp.name]) ||
                (Array.isArray(tpl.tierValues) && tpl.tierValues[gIdx]) ||
                (legacySynthesized ? tpl.namaTemplate : '');
              if (String(val || '').trim().toLowerCase() !== optLow) continue;
              if (gIdx === 0 && !opt.imageUrl && tpl.imageUrl) {
                opt.imageUrl = String(tpl.imageUrl).trim();
              }
              if (grp.denganSisi && !opt.sisiList.length && tpl.denganSisi !== false && Array.isArray(tpl.sisiList) && tpl.sisiList.length) {
                opt.sisiList = dedupeSides(tpl.sisiList);
              }
            }
          });
        });

        this.variantGroups = hydratedGroups;

        this.templateRows = normalizedTpls.map(function (tpl) {
          var tv = Array.isArray(tpl.tierValues) && tpl.tierValues.length
            ? tpl.tierValues.slice()
            : legacySynthesized
              ? [tpl.namaTemplate]
              : [];
          var attrs =
            tpl.variantAttributes && Object.keys(tpl.variantAttributes).length > 0
              ? Object.assign({}, tpl.variantAttributes)
              : legacySynthesized
                ? { Varian: tpl.namaTemplate }
                : {};
          return makeMatrixRow(tpl.namaTemplate, tpl.sisiList, tpl.id, {
            denganSisi: tpl.denganSisi,
            imageUrl: tpl.imageUrl || '',
            variantAttributes: attrs,
            tierValues: tv,
            modelSku: tpl.modelSku,
            price: tpl.price,
            promoPrice: tpl.promoPrice || 0,
            stock: tpl.stock,
            hppPerPcs: tpl.hppPerPcs,
            shopeeModelIds: tpl.shopeeModelIds,
            shopeeKeywords: tpl.shopeeKeywords,
            autoCreatedFromShopee: tpl.autoCreatedFromShopee
          });
        });

        if (this.variantGroups.length > 0) {
          this.bindComboKeysToExistingRows();
          this.syncMatrixFromGroups();
        }
      } else {
        this.editingId = null;
        this.namaProduk = '';
        this.selectedKategoriKey = '';
        this.snapshotKategoriId = '';
        this.snapshotKategoriName = '';
        this.hppDefault = 0;
        this.hargaDefault = 0;
        this.promoPrice = 0;
        this.galleryImages = [];
        // Start with 1 ready Nama Variant group so user immediately sees the Shopee-style Variant Tree
        this.variantGroups = [makeVariantGroup('', [], false, 'vg_1')];
        this.templateRows = [];
        this.shopeeItemIdsText = '';
        this.shopeeKeywordsText = '';
        this.autoCreatedFromShopee = false;
        this.shopeeSectionOpen = false;
      }

      this.$nextTick(function () {
        if (this.$refs.produkNameInput) {
          this.$refs.produkNameInput.focus();
        }
      });
    },
    bindComboKeysToExistingRows: function () {
      var groups = this.activeGroups;
      if (!groups.length) return;
      this.templateRows.forEach(function (row) {
        var ids = [];
        for (var i = 0; i < groups.length; i++) {
          var g = groups[i];
          var val =
            (row.variantAttributes && row.variantAttributes[g.name]) ||
            (Array.isArray(row.tierValues) && row.tierValues[i]) ||
            '';
          var matchedOpt = g.options.find(function (o) {
            return (o.label || '').trim().toLowerCase() === String(val || '').trim().toLowerCase();
          });
          if (matchedOpt) {
            ids.push(matchedOpt.localId);
          }
        }
        if (ids.length === groups.length) {
          row.comboKey = ids.join('::');
        }
      });
    },

    /* ---------- Gallery Photo Handlers ---------- */
    addGalleryImage: function () {
      var url = (this.newImageUrl || '').trim();
      if (!url) return;
      if (this.galleryImages.length >= 12) {
        this.$emit('notify', {
          type: 'warning',
          message: 'Maksimal 12 foto produk per galeri.'
        });
        return;
      }
      if (this.galleryImages.indexOf(url) !== -1) {
        this.$emit('notify', {
          type: 'info',
          message: 'URL foto tersebut sudah ada di galeri produk.'
        });
        this.newImageUrl = '';
        return;
      }
      this.galleryImages.push(url);
      this.newImageUrl = '';
    },
    setMainImage: function (idx) {
      if (idx <= 0 || idx >= this.galleryImages.length || this.saving) return;
      var chosen = this.galleryImages.splice(idx, 1)[0];
      this.galleryImages.unshift(chosen);
    },
    removeGalleryImage: function (idx) {
      if (this.saving) return;
      this.galleryImages.splice(idx, 1);
    },

    /* ---------- Variant Tree & Exclusive Per-Group Dengan Sisi Handlers ---------- */
    addVariantGroup: function () {
      if (this.variantGroups.length >= MAX_VARIANT_GROUPS) {
        this.$emit('notify', {
          type: 'warning',
          message: 'Maksimal 2 grup variasi per produk sesuai format Shopee.'
        });
        return;
      }
      var nextNum = this.variantGroups.length + 1;
      var defaultName =
        this.variantGroups.length === 0
          ? ''
          : this.variantGroups.length === 1
            ? 'Ukuran'
            : '';
      this.variantGroups.push(makeVariantGroup(defaultName, [], false, 'vg_' + nextNum));
    },
    removeVariantGroup: function (gIdx) {
      this.variantGroups.splice(gIdx, 1);
      if (this.activeGroups.length > 0) {
        this.syncMatrixFromGroups();
      } else {
        this.templateRows = [];
      }
      this.bulkFilterKey = '__all__';
    },
    onToggleGroupDenganSisi: function (gIdx, isChecked) {
      var target = this.variantGroups[gIdx];
      if (!target) return;

      if (isChecked) {
        var prevActive = null;
        for (var i = 0; i < this.variantGroups.length; i++) {
          if (i !== gIdx && this.variantGroups[i].denganSisi) {
            prevActive = this.variantGroups[i];
            this.variantGroups[i].denganSisi = false;
          }
        }
        target.denganSisi = true;

        if (prevActive) {
          var targetLabel = (target.name || '').trim() || 'Nama Variant #' + (gIdx + 1);
          this.$emit('notify', {
            type: 'info',
            message:
              'Hanya 1 Nama Variant yang boleh mengaktifkan Dengan Sisi — dipindahkan ke ' +
              targetLabel +
              '.'
          });
        }
      } else {
        target.denganSisi = false;
      }

      this.syncMatrixFromGroups();
    },
    addOption: function (gIdx) {
      var group = this.variantGroups[gIdx];
      if (!group) return;
      group.options.push({
        localId: nextUid('opt'),
        label: '',
        imageUrl: '',
        sisiList: [],
        newSideInput: '',
        editingPhoto: false
      });
    },
    removeOption: function (gIdx, oIdx) {
      var group = this.variantGroups[gIdx];
      if (!group || group.options.length <= 1) return;
      group.options.splice(oIdx, 1);
      this.syncMatrixFromGroups();
    },
    toggleOptionPhotoEditor: function (opt) {
      if (!opt) return;
      var nextState = !opt.editingPhoto;
      this.variantGroups.forEach(function (g) {
        (g.options || []).forEach(function (o) {
          o.editingPhoto = false;
        });
      });
      opt.editingPhoto = nextState;
    },
    clearOptionPhoto: function (opt) {
      if (!opt) return;
      opt.imageUrl = '';
      this.syncMatrixFromGroups();
    },
    addOptionSideChip: function (opt) {
      if (!opt) return;
      var additions = parseCommaList(opt.newSideInput);
      if (!additions.length) return;
      var existingLower = {};
      (opt.sisiList || []).forEach(function (s) {
        existingLower[s.toLowerCase()] = true;
      });
      additions.forEach(function (s) {
        if (!existingLower[s.toLowerCase()]) {
          existingLower[s.toLowerCase()] = true;
          opt.sisiList.push(s);
        }
      });
      opt.newSideInput = '';
      this.syncMatrixFromGroups();
    },
    removeOptionSideChip: function (opt, sIdx) {
      if (!opt || !Array.isArray(opt.sisiList)) return;
      opt.sisiList.splice(sIdx, 1);
      this.syncMatrixFromGroups();
    },
    applyBulkSidesToGroup: function (group) {
      if (!group || !group.denganSisi) return;
      var sides = parseCommaList(group.bulkSisiText);
      if (!sides.length) return;
      var count = 0;
      (group.options || []).forEach(function (opt) {
        opt.sisiList = sides.slice();
        opt.newSideInput = '';
        count += 1;
      });
      group.bulkSisiText = '';
      this.syncMatrixFromGroups();
      this.$emit('notify', {
        type: 'success',
        message: 'Daftar sisi sablon diterapkan ke ' + count + ' child variant.'
      });
    },

    /* ---------- Cartesian Combination Matrix Sync ---------- */
    syncMatrixFromGroups: function () {
      var groups = this.activeGroups;
      if (!groups.length) {
        this.templateRows = [];
        return;
      }

      var combos = [{ optIds: [], values: [], attrs: {}, imageUrl: '', inheritedSides: [] }];
      var activeSisiGrp = groups.find(function (g) {
        return g.denganSisi;
      }) || null;

      for (var gi = 0; gi < groups.length; gi++) {
        var grp = groups[gi];
        var next = [];
        for (var ci = 0; ci < combos.length; ci++) {
          var c = combos[ci];
          for (var oi = 0; oi < grp.options.length; oi++) {
            var opt = grp.options[oi];
            var labelText = (opt.label || '').trim();
            if (!labelText) continue;
            var nextAttrs = Object.assign({}, c.attrs);
            nextAttrs[grp.name] = labelText;
            var optImg = (opt.imageUrl || '').trim();
            next.push({
              optIds: c.optIds.concat([opt.localId]),
              values: c.values.concat([labelText]),
              attrs: nextAttrs,
              imageUrl: c.imageUrl || optImg,
              inheritedSides: grp.denganSisi ? dedupeSides(opt.sisiList) : c.inheritedSides
            });
            if (next.length > MAX_COMBINATIONS) {
              this.formError =
                'Kombinasi variasi melebihi batas maksimal ' + MAX_COMBINATIONS + ' kombinasi.';
              return;
            }
          }
        }
        combos = next;
      }

      // Index existing rows by comboKey, canonical variantAttributes, tierValues (normal & reversed), and namaTemplate
      var makeAttrSig = function (attrs) {
        if (!attrs || typeof attrs !== 'object') return '';
        var keys = Object.keys(attrs).sort(function (a, b) {
          return a.toLowerCase().localeCompare(b.toLowerCase());
        });
        if (!keys.length) return '';
        return keys
          .map(function (k) {
            return k.trim().toLowerCase() + '=' + String(attrs[k] || '').trim().toLowerCase();
          })
          .join('&');
      };
      var byComboKey = {};
      var byAttrSig = {};
      var byTierKey = {};
      var byNameKey = {};
      this.templateRows.forEach(function (row) {
        if (row.comboKey) byComboKey[row.comboKey] = row;
        var aSig = makeAttrSig(row.variantAttributes);
        if (aSig) byAttrSig[aSig] = row;
        if (Array.isArray(row.tierValues) && row.tierValues.length) {
          byTierKey[row.tierValues.join('|').toLowerCase()] = row;
          if (row.tierValues.length > 1) {
            byTierKey[row.tierValues.slice().reverse().join('|').toLowerCase()] = row;
          }
        }
        var nKey = (row.namaTemplate || '').trim().toLowerCase();
        if (nKey) byNameKey[nKey] = row;
      });

      var usedRows = {};
      var self = this;
      this.templateRows = combos.map(function (c) {
        var comboKey = c.optIds.join('::');
        var attrSig = makeAttrSig(c.attrs);
        var tierKey = c.values.join('|').toLowerCase();
        var revTierKey = c.values.length > 1 ? c.values.slice().reverse().join('|').toLowerCase() : '';
        var comboName = c.values.join(', ');
        var nameKey = comboName.toLowerCase();

        var existing =
          (byComboKey[comboKey] && !usedRows[byComboKey[comboKey].localId] ? byComboKey[comboKey] : null) ||
          (attrSig && byAttrSig[attrSig] && !usedRows[byAttrSig[attrSig].localId] ? byAttrSig[attrSig] : null) ||
          (byTierKey[tierKey] && !usedRows[byTierKey[tierKey].localId] ? byTierKey[tierKey] : null) ||
          (revTierKey && byTierKey[revTierKey] && !usedRows[byTierKey[revTierKey].localId] ? byTierKey[revTierKey] : null) ||
          (byNameKey[nameKey] && !usedRows[byNameKey[nameKey].localId] ? byNameKey[nameKey] : null);

        var rowDenganSisi = Boolean(activeSisiGrp && c.inheritedSides.length > 0);
        var rowSides = activeSisiGrp ? c.inheritedSides.slice() : [];

        if (existing) {
          usedRows[existing.localId] = true;
          existing.comboKey = comboKey;
          existing.namaTemplate = comboName;
          existing.variantAttributes = c.attrs;
          existing.tierValues = c.values;
          existing.imageUrl = c.imageUrl || '';
          existing.denganSisi = rowDenganSisi;
          existing.sisiList = rowSides;
          return existing;
        }

        return makeMatrixRow(comboName, rowSides, '', {
          comboKey: comboKey,
          denganSisi: rowDenganSisi,
          imageUrl: c.imageUrl || '',
          variantAttributes: c.attrs,
          tierValues: c.values
        });
      });

      if (this.bulkFilterKey !== '__all__') {
        var stillExists = this.bulkFilterOptions.some(function (f) {
          return f.key === self.bulkFilterKey;
        });
        if (!stillExists) {
          this.bulkFilterKey = '__all__';
        }
      }
    },

    /* ---------- Bulk HPP Apply ---------- */
    matchesBulkFilter: function (row) {
      if (this.bulkFilterKey === '__all__') return true;
      var parts = this.bulkFilterKey.split('::');
      if (parts.length < 2) return true;
      var gName = parts[0];
      var optLabel = parts.slice(1).join('::');
      return Boolean(row.variantAttributes && row.variantAttributes[gName] === optLabel);
    },
    applyBulkValuesToMatrix: function () {
      if (!this.canApplyBulk) return;
      var applyHpp = this.bulkHpp !== '' && this.bulkHpp !== null && this.bulkHpp !== undefined;
      var applyPrice = this.bulkPrice !== '' && this.bulkPrice !== null && this.bulkPrice !== undefined;
      var cleanHpp = applyHpp ? Math.max(0, Math.round(Number(this.bulkHpp) || 0)) : 0;
      var cleanPrice = applyPrice ? Math.max(0, Math.round(Number(this.bulkPrice) || 0)) : 0;
      var affected = 0;
      var self = this;
      this.templateRows.forEach(function (row) {
        if (!self.matchesBulkFilter(row)) return;
        if (applyHpp) row.hppPerPcs = cleanHpp;
        if (applyPrice) row.price = cleanPrice;
        affected += 1;
      });
      var parts = [];
      if (applyPrice) parts.push('Harga ' + this.formatRupiah(cleanPrice));
      if (applyHpp) parts.push('HPP ' + this.formatRupiah(cleanHpp));
      this.$emit('notify', {
        type: 'success',
        message: parts.join(' & ') + ' diterapkan ke ' + affected + ' kombinasi.'
      });
    },
    applyBulkHppToMatrix: function () {
      this.applyBulkValuesToMatrix();
    },

    /* ---------- Validation & Save ---------- */
    scrollToError: function () {
      this.$nextTick(function () {
        if (this.$refs.errorBanner && typeof this.$refs.errorBanner.scrollIntoView === 'function') {
          this.$refs.errorBanner.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    },
    saveProduk: async function () {
      this.formError = '';

      // Flush pending side input typed on any child variant without pressing Enter
      var self = this;
      this.variantGroups.forEach(function (grp) {
        if (!grp || !grp.denganSisi) return;
        (grp.options || []).forEach(function (opt) {
          if ((opt.newSideInput || '').trim()) {
            self.addOptionSideChip(opt);
          }
        });
      });

      // Flush pending gallery image URL if user pasted without clicking button
      if ((this.newImageUrl || '').trim()) {
        this.addGalleryImage();
      }

      var cleanProduk = (this.namaProduk || '').trim();
      if (!cleanProduk) {
        this.formError = 'Nama produk wajib diisi.';
        this.scrollToError();
        return;
      }

      var duplicateProduk = this.produkList.some(function (item) {
        return (
          item.id !== self.editingId &&
          (item.namaProduk || '').trim().toLowerCase() === cleanProduk.toLowerCase()
        );
      });
      if (duplicateProduk) {
        this.formError = 'Nama produk "' + cleanProduk + '" sudah terdaftar.';
        this.scrollToError();
        return;
      }

      // Validate & build canonical variantGroups:
      // [{ id, name, denganSisi (max 1 true), options: [{ label, imageUrl, sisiList }] }]
      var cleanVariantGroups = [];
      var seenGroupNames = {};
      var foundActiveSisi = false;

      for (var g = 0; g < this.variantGroups.length; g++) {
        var grp = this.variantGroups[g];
        var gName = (grp.name || '').trim();
        var gDenganSisi = Boolean(grp.denganSisi) && !foundActiveSisi;
        var seenOpt = {};
        var cleanOpts = [];

        for (var o = 0; o < (grp.options || []).length; o++) {
          var opt = grp.options[o];
          var oLabel = (opt.label || '').trim();
          if (!oLabel) continue;
          var oLow = oLabel.toLowerCase();
          if (seenOpt[oLow]) {
            this.formError =
              'Child variant "' + oLabel + '" duplikat pada Nama Variant "' + (gName || '#' + (g + 1)) + '".';
            this.scrollToError();
            return;
          }
          seenOpt[oLow] = true;

          var optSides = gDenganSisi ? dedupeSides(opt.sisiList) : [];
          if (gDenganSisi && !optSides.length) {
            this.formError =
              'Child variant "' +
              oLabel +
              '" pada Nama Variant "' +
              (gName || '#' + (g + 1)) +
              '" wajib memiliki minimal 1 sisi sablon (atau matikan toggle Dengan Sisi).';
            this.scrollToError();
            return;
          }

          cleanOpts.push({
            label: oLabel,
            imageUrl: (opt.imageUrl || '').trim(),
            sisiList: optSides
          });
        }

        if (gName && !cleanOpts.length) {
          this.formError = 'Nama Variant "' + gName + '" wajib memiliki minimal 1 Child Variant.';
          this.scrollToError();
          return;
        }
        if (!gName && cleanOpts.length) {
          this.formError = 'Nama Variant #' + (g + 1) + ' wajib diisi.';
          this.scrollToError();
          return;
        }
        if (gName && cleanOpts.length) {
          var gLow = gName.toLowerCase();
          if (seenGroupNames[gLow]) {
            this.formError = 'Nama Variant "' + gName + '" tidak boleh duplikat.';
            this.scrollToError();
            return;
          }
          seenGroupNames[gLow] = true;
          if (gDenganSisi) {
            foundActiveSisi = true;
          }
          cleanVariantGroups.push({
            id: String(grp.id || '').trim() || 'vg_' + (cleanVariantGroups.length + 1),
            name: gName,
            denganSisi: gDenganSisi,
            options: cleanOpts
          });
        }
      }

      if (cleanVariantGroups.length > MAX_VARIANT_GROUPS) {
        this.formError =
          'Maksimal ' + MAX_VARIANT_GROUPS + ' grup variasi per produk sesuai format Shopee (Variasi 1 & Variasi 2). Hapus atau rapikan grup berlebih sebelum menyimpan.';
        this.scrollToError();
        return;
      }

      // Sync matrix one final time so templateRows strictly match cleanVariantGroups
      if (cleanVariantGroups.length > 0) {
        this.syncMatrixFromGroups();
      } else {
        this.templateRows = [];
      }

      var derivedDenganSisi = cleanVariantGroups.some(function (vg) {
        return vg.denganSisi;
      });
      var activeGrp = cleanVariantGroups.find(function (vg) {
        return vg.denganSisi;
      }) || null;

      var seenTemplates = {};
      var cleanTemplates = [];
      for (var t = 0; t < this.templateRows.length; t++) {
        var tpl = this.templateRows[t];
        var tplName = (tpl.namaTemplate || '').trim();
        if (!tplName) continue;
        var tplLower = tplName.toLowerCase();
        if (seenTemplates[tplLower]) {
          this.formError = 'Kombinasi varian "' + tplName + '" tidak boleh duplikat.';
          this.scrollToError();
          return;
        }
        seenTemplates[tplLower] = true;

        var inheritedSides = [];
        if (activeGrp) {
          var chosenLabel =
            (tpl.variantAttributes && tpl.variantAttributes[activeGrp.name]) || '';
          var chosenOpt = activeGrp.options.find(function (o) {
            return o.label.toLowerCase() === String(chosenLabel || '').trim().toLowerCase();
          });
          inheritedSides = chosenOpt ? dedupeSides(chosenOpt.sisiList) : dedupeSides(tpl.sisiList);
        }

        cleanTemplates.push({
          id: tpl.id,
          namaTemplate: tplName,
          denganSisi: Boolean(derivedDenganSisi && inheritedSides.length > 0),
          sisiList: derivedDenganSisi ? inheritedSides : [],
          imageUrl: (tpl.imageUrl || '').trim(),
          variantAttributes: tpl.variantAttributes || {},
          tierValues: Array.isArray(tpl.tierValues) ? tpl.tierValues : [],
          modelSku: (tpl.modelSku || '').trim(),
          price: Number(tpl.price) > 0 ? Math.round(Number(tpl.price)) : 0,
          promoPrice: Number(tpl.promoPrice) > 0 ? Math.round(Number(tpl.promoPrice)) : 0,
          stock: Number(tpl.stock) > 0 ? Math.round(Number(tpl.stock)) : 0,
          hppPerPcs:
            tpl.hppPerPcs !== '' && tpl.hppPerPcs !== null && tpl.hppPerPcs !== undefined
              ? Math.max(0, Math.round(Number(tpl.hppPerPcs) || 0))
              : null,
          shopeeModelIds: Array.isArray(tpl.shopeeModelIds) ? tpl.shopeeModelIds : [],
          shopeeKeywords: parseCommaList(tpl.shopeeKeywordsText),
          autoCreatedFromShopee: Boolean(tpl.autoCreatedFromShopee)
        });
      }

      if (cleanTemplates.length > MAX_COMBINATIONS) {
        this.formError = 'Maksimal ' + MAX_COMBINATIONS + ' kombinasi varian per produk.';
        this.scrollToError();
        return;
      }

      var kategoriId = '';
      var namaKategori = '';
      if (this.selectedKategoriObj) {
        kategoriId = this.selectedKategoriObj.id;
        namaKategori = this.selectedKategoriObj.namaKategori;
      } else if (this.selectedKategoriKey === '__snapshot__') {
        kategoriId = this.snapshotKategoriId;
        namaKategori = this.snapshotKategoriName;
      }

      var cleanPayload = {
        namaProduk: cleanProduk,
        kategoriId: kategoriId,
        namaKategori: namaKategori,
        imageUrl: this.galleryImages[0] || '',
        images: this.galleryImages.slice(),
        denganSisi: derivedDenganSisi,
        variantGroups: cleanVariantGroups,
        hppDefault: Math.max(0, Math.round(Number(this.hppDefault) || 0)),
        hargaDefault: Math.max(0, Math.round(Number(this.hargaDefault) || 0)),
        promoPrice: Math.max(0, Math.round(Number(this.promoPrice) || 0)),
        shopeeItemIds: parseCommaList(this.shopeeItemIdsText),
        shopeeKeywords: parseCommaList(this.shopeeKeywordsText),
        autoCreatedFromShopee: Boolean(this.isEditMode && this.autoCreatedFromShopee),
        templateSisi: cleanTemplates
      };

      this.saving = true;
      try {
        if (this.isEditMode) {
          await ZcpMasterService.updateProduk(this.editingId, cleanPayload);
          this.$emit('notify', {
            type: 'success',
            message: 'Produk "' + cleanProduk + '" berhasil diperbarui.'
          });
        } else {
          await ZcpMasterService.addProduk(cleanPayload);
          this.$emit('notify', {
            type: 'success',
            message: 'Produk "' + cleanProduk + '" berhasil ditambahkan.'
          });
        }
        this.$emit('saved');
      } catch (err) {
        this.formError = (err && err.message) || 'Gagal menyimpan data produk.';
        this.scrollToError();
      } finally {
        this.saving = false;
      }
    }
  }
};
</script>
