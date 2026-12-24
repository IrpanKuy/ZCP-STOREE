/**
 * Service AI Chatbot Assistant (Gemini API) + Eksekusi CRUD / Bulk CRUD + Log Perubahan 20 Terakhir & Rollback
 */
import { ZcpFirebase } from '../firebase-config.js';
import { ZcpDriveConfig } from '../firebase-config.js';
import { firebase } from '../firebase-config.js';
import { ZcpActivityLogService } from './activityLogService.js';
import { ZcpSettingsService } from './settingsService.js';
import { ZcpMasterService } from './masterService.js';
import { ZcpDriveService } from './driveService.js';
import { ZcpPesananService } from './pesananService.js';
import { ZcpSablonService } from './sablonService.js';

var AI_LOGS_COLLECTION = 'ai_change_logs';
var MAX_AI_LOGS = 20;
var MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
var ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'application/pdf'];
var ALLOWED_COLLECTIONS = [
  'pesanan',
  'sablon',
  'master_produk',
  'master_kategori_produk',
  'master_status_shopee',
  'master_expedisi',
  'master_asal_pesanan',
  'master_group_sablon',
  'master_tugas_helper'
];
var MASTER_COLLECTIONS = [
  'master_produk',
  'master_kategori_produk',
  'master_status_shopee',
  'master_expedisi',
  'master_asal_pesanan',
  'master_group_sablon',
  'master_tugas_helper'
];

function getDbOrThrow() {
  var db = ZcpFirebase && ZcpFirebase.getDb();
  if (!db) {
    throw new Error('Firebase belum dikonfigurasi.');
  }
  return db;
}

function getActor() {
  return (ZcpActivityLogService && ZcpActivityLogService.getCurrentActor()) || {};
}

function getTodayIso() {
  var d = new Date();
  var yyyy = d.getFullYear();
  var mm = String(d.getMonth() + 1).padStart(2, '0');
  var dd = String(d.getDate()).padStart(2, '0');
  return yyyy + '-' + mm + '-' + dd;
}

function inferMimeType(file) {
  if (!file) return '';
  var type = String(file.type || '').toLowerCase();
  if (ALLOWED_MIME_TYPES.indexOf(type) !== -1) {
    return type;
  }
  var name = String(file.name || '').toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.pdf')) return 'application/pdf';
  return type;
}

function validateChatFile(file) {
  if (!file) {
    throw new Error('File tidak valid.');
  }
  var mimeType = inferMimeType(file);
  if (ALLOWED_MIME_TYPES.indexOf(mimeType) === -1) {
    throw new Error(
      'Format "' + file.name + '" tidak didukung. Gunakan PNG, JPG/JPEG, atau PDF.'
    );
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('Ukuran "' + file.name + '" melebihi batas maksimal 15 MB.');
  }
  return mimeType;
}

function readChatFile(file) {
  return new Promise(function (resolve, reject) {
    var mimeType;
    try {
      mimeType = validateChatFile(file);
    } catch (err) {
      reject(err);
      return;
    }

    var reader = new FileReader();
    reader.onload = function () {
      var result = String(reader.result || '');
      var commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Gagal membaca file "' + file.name + '".'));
        return;
      }
      resolve({
        id: 'att_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        file: file,
        name: file.name || 'lampiran',
        mimeType: mimeType,
        size: Number(file.size) || 0,
        isImage: mimeType.indexOf('image/') === 0,
        previewDataUrl: mimeType.indexOf('image/') === 0 ? result : '',
        base64: result.slice(commaIdx + 1)
      });
    };
    reader.onerror = function () {
      reject(new Error('Gagal membaca file "' + file.name + '".'));
    };
    reader.readAsDataURL(file);
  });
}

function buildGeminiEndpoint(apiUrl, apiKey) {
  var defaultUrl =
    (ZcpSettingsService && ZcpSettingsService.DEFAULT_GEMINI_URL) ||
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
  var url = String(apiUrl || '').trim() || defaultUrl;
  var key = String(apiKey || '').trim();

  if (!key) {
    throw new Error(
      'API Key Gemini belum diisi. Minta Superadmin mengaturnya di menu Pengaturan.'
    );
  }
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('URL API Gemini harus diawali http:// atau https://.');
  }

  var parsed;
  try {
    parsed = new URL(url);
  } catch (e) {
    throw new Error('Format URL API Gemini tidak valid.');
  }

  // Normalisasi endpoint resmi Google Gemini agar selalu memakai :generateContent (non-SSE JSON)
  if (parsed.hostname.indexOf('generativelanguage.googleapis.com') !== -1) {
    if (parsed.pathname.indexOf(':streamGenerateContent') !== -1) {
      parsed.pathname = parsed.pathname.replace(':streamGenerateContent', ':generateContent');
    } else if (
      parsed.pathname.indexOf('/models/') !== -1 &&
      parsed.pathname.indexOf(':generateContent') === -1
    ) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, '') + ':generateContent';
    }
    if (parsed.searchParams.get('alt') === 'sse') {
      parsed.searchParams.delete('alt');
    }
  }

  // Sambungkan API Key dari Pengaturan secara langsung ke parameter ?key= / &key=
  // (mengganti key= kosong atau placeholder seperti YOUR_API_KEY)
  var existingKey = (parsed.searchParams.get('key') || '').trim();
  if (!existingKey || /^(YOUR_API_KEY|API_KEY|<API_KEY>)$/i.test(existingKey)) {
    parsed.searchParams.set('key', key);
  }

  return parsed.toString();
}

function sanitizeForLog(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value.toDate === 'function') {
    return { __zcpTsMs: value.toDate().getTime() };
  }
  if (value instanceof Date) {
    return { __zcpTsMs: value.getTime() };
  }
  if (Array.isArray(value)) {
    return value.map(function (item) {
      return item === undefined ? null : sanitizeForLog(item);
    });
  }
  if (typeof value === 'object') {
    // Abaikan FieldValue (mis. serverTimestamp) karena Firestore melarang FieldValue di dalam array
    if (typeof value.isEqual === 'function' && !value.toDate) {
      return null;
    }
    var out = {};
    Object.keys(value).forEach(function (k) {
      if (value[k] !== undefined) {
        var v = sanitizeForLog(value[k]);
        if (v !== undefined) {
          out[k] = v;
        }
      }
    });
    return out;
  }
  return null;
}

function reviveFromLog(value) {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return value.map(reviveFromLog);
  }
  if (typeof value === 'object') {
    if (
      Object.keys(value).length === 1 &&
      typeof value.__zcpTsMs === 'number' &&
      isFinite(value.__zcpTsMs)
    ) {
      if (
        firebase &&
        firebase.firestore &&
        firebase.firestore.Timestamp &&
        typeof firebase.firestore.Timestamp.fromMillis === 'function'
      ) {
        return firebase.firestore.Timestamp.fromMillis(value.__zcpTsMs);
      }
      return new Date(value.__zcpTsMs);
    }
    var out = {};
    Object.keys(value).forEach(function (k) {
      out[k] = reviveFromLog(value[k]);
    });
    return out;
  }
  return value;
}

function compactStoreSnapshot(storeContext) {
  var ctx = storeContext || {};
  var produk = (ctx.produkList || []).map(function (p) {
    return {
      id: p.id,
      namaProduk: p.namaProduk,
      kategoriId: p.kategoriId || '',
      namaKategori: p.namaKategori || '',
      denganSisi: typeof p.denganSisi === 'boolean' ? p.denganSisi : true,
      hppDefault: Number(p.hppDefault) || 0,
      variantGroups: Array.isArray(p.variantGroups)
        ? p.variantGroups.map(function (g) {
            return {
              id: g.id || '',
              name: g.name || '',
              denganSisi: Boolean(g.denganSisi),
              options: Array.isArray(g.options)
                ? g.options.map(function (o) {
                    return {
                      label: o.label || '',
                      sisiList: Array.isArray(o.sisiList) ? o.sisiList : []
                    };
                  })
                : []
            };
          })
        : [],
      templateSisi: Array.isArray(p.templateSisi)
        ? p.templateSisi.map(function (t) {
            return {
              id: t.id || '',
              namaTemplate: t.namaTemplate || '',
              denganSisi: typeof t.denganSisi === 'boolean' ? t.denganSisi : true,
              sisiList: Array.isArray(t.sisiList) ? t.sisiList : [],
              hppPerPcs:
                t.hppPerPcs !== undefined && t.hppPerPcs !== null ? Number(t.hppPerPcs) : null,
              price: Number(t.price) || 0,
              modelSku: t.modelSku || '',
              variantAttributes: t.variantAttributes || {},
              tierValues: Array.isArray(t.tierValues) ? t.tierValues : []
            };
          })
        : [],
      namaSisi: Array.isArray(p.namaSisi) ? p.namaSisi : []
    };
  });
  var kategoriProduk = (ctx.kategoriProdukList || []).map(function (k) {
    return {
      id: k.id,
      namaKategori: k.namaKategori
    };
  });
  var expedisi = (ctx.expedisiList || []).map(function (e) {
    return {
      id: e.id,
      namaExpedisi: e.namaExpedisi
    };
  });
  var asalPesanan = (ctx.asalPesananList || []).map(function (a) {
    return {
      id: a.id,
      namaAsal: a.namaAsal
    };
  });
  var statusShopee = (ctx.statusShopeeList || []).map(function (st) {
    return {
      id: st.id,
      namaStatus: st.namaStatus
    };
  });
  var groupSablon = (ctx.groupSablonList || []).map(function (g) {
    return {
      id: g.id,
      namaGroup: g.namaGroup || '',
      pesananIds: Array.isArray(g.pesananIds) ? g.pesananIds : [],
      catatan: g.catatan || ''
    };
  });
  var tugasHelper = (ctx.tugasHelperList || []).map(function (t) {
    return {
      id: t.id,
      namaTugas: t.namaTugas || '',
      bayaran: Number(t.bayaran) || 0,
      catatan: t.catatan || ''
    };
  });
  var pesanan = (ctx.pesananList || []).slice(0, 80).map(function (o) {
    return {
      id: o.id,
      namaPemesan: o.namaPemesan,
      shopeeOrderSn: o.shopeeOrderSn || '',
      namaAsalPesanan: o.namaAsalPesanan || '',
      asalPesananId: o.asalPesananId || '',
      produkItems: Array.isArray(o.produkItems)
        ? o.produkItems.map(function (it) {
            return {
              itemId: it.itemId || '',
              produkId: it.produkId || '',
              namaProduk: it.namaProduk || '',
              kategoriId: it.kategoriId || '',
              namaKategori: it.namaKategori || '',
              templateSisiId: it.templateSisiId || '',
              namaTemplateSisi: it.namaTemplateSisi || '',
              denganSisi: typeof it.denganSisi === 'boolean' ? it.denganSisi : true,
              namaSisi: Array.isArray(it.namaSisi) ? it.namaSisi : [],
              jumlahProduk: Number(it.jumlahProduk) || 0,
              hppPerPcs: Number(it.hppPerPcs) || 0,
              hargaSatuan: Number(it.hargaSatuan) || 0,
              hargaAsli: Number(it.hargaAsli) || 0,
              totalHargaItem: Number(it.totalHargaItem) || 0,
              variantAttributes: it.variantAttributes || {},
              tierValues: Array.isArray(it.tierValues) ? it.tierValues : [],
              modelSku: it.modelSku || '',
              shopeeItemId: it.shopeeItemId || '',
              shopeeModelId: it.shopeeModelId || '',
              shopeeModelName: it.shopeeModelName || '',
              imageUrl: it.imageUrl || ''
            };
          })
        : [],
      produkId: o.produkId,
      namaProduk: o.namaProduk,
      kategoriId: o.kategoriId || '',
      namaKategori: o.namaKategori || '',
      templateSisiId: o.templateSisiId || '',
      namaTemplateSisi: o.namaTemplateSisi || '',
      namaSisi: Array.isArray(o.namaSisi) ? o.namaSisi : [],
      jumlahProduk: Number(o.jumlahProduk) || 0,
      totalAmount: Number(o.totalAmount) || 0,
      sisiProgress: o.sisiProgress || {},
      namaExpedisi: o.namaExpedisi || '',
      expedisiId: o.expedisiId || '',
      statusShopeeId: o.statusShopeeId || '',
      namaStatusShopee: o.namaStatusShopee || '',
      tanggalMulai: o.tanggalMulai || '',
      tanggalDeadline: o.tanggalDeadline || '',
      catatan: o.catatan || '',
      anggapSablonSelesai: Boolean(o.anggapSablonSelesai),
      statusSelesai: Boolean(o.statusSelesai)
    };
  });
  var sablon = (ctx.sablonList || []).slice(0, 60).map(function (s) {
    return {
      id: s.id,
      namaSablon: s.namaSablon,
      hanyaCatatSablon: Boolean(s.hanyaCatatSablon),
      jumlahPerulangan: Number(s.jumlahPerulangan) || 1,
      perulanganChecks: Array.isArray(s.perulanganChecks) ? s.perulanganChecks : [],
      pesananItems: (s.pesananItems || []).map(function (it) {
        return {
          pesananId: it.pesananId,
          namaPemesan: it.namaPemesan,
          namaProduk: it.namaProduk,
          jumlahProduk: Number(it.jumlahProduk) || 0,
          sisiQuantities: it.sisiQuantities || {}
        };
      }),
      catatan: s.catatan || '',
      statusSelesai: Boolean(s.statusSelesai)
    };
  });

  return {
    tanggalHariIni: getTodayIso(),
    master_produk: produk,
    master_kategori_produk: kategoriProduk,
    master_status_shopee: statusShopee,
    master_expedisi: expedisi,
    master_asal_pesanan: asalPesanan,
    master_group_sablon: groupSablon,
    master_tugas_helper: tugasHelper,
    pesanan: pesanan,
    sablon: sablon
  };
}

function buildSystemInstruction(storeContext) {
  var snapshot = compactStoreSnapshot(storeContext);
  return (
    'Kamu adalah ZCP AI Assistant, asisten operasional cerdas untuk aplikasi konveksi & sablon ZCP STORE.\n' +
    'Tugasmu membantu admin melakukan tanya-jawab data, pembacaan dokumen/gambar (PNG, JPG, PDF seperti nota/PO/spreadsheet/desain), serta CRUD dan BULK CRUD ke koleksi Firestore.\n\n' +
    'WAJIB balas HANYA dalam format JSON valid (tanpa teks tambahan di luar JSON) dengan struktur persis:\n' +
    '{\n' +
    '  "reply": "Penjelasan singkat, jelas, ramah dalam Bahasa Indonesia tentang hasil analisis atau rencana aksi yang disiapkan untuk dikonfirmasi (JANGAN menyatakan data sudah tersimpan sebelum user menyetujui konfirmasi).",\n' +
    '  "operations": [\n' +
    '    {\n' +
    '      "type": "CREATE" | "UPDATE" | "DELETE",\n' +
    '      "collection": "pesanan" | "sablon" | "master_produk" | "master_kategori_produk" | "master_status_shopee" | "master_expedisi" | "master_asal_pesanan" | "master_group_sablon" | "master_tugas_helper",\n' +
    '      "docId": "wajib diisi persis id dari konteks saat UPDATE atau DELETE; kosongkan saat CREATE",\n' +
    '      "label": "Label ringkas item (misal: Pesanan Rompi - Pelanggan Umum 13 pcs)",\n' +
    '      "reason": "Alasan singkat perubahan",\n' +
    '      "data": { ...field yang dibuat atau diubah... }\n' +
    '    }\n' +
    '  ]\n' +
    '}\n\n' +
    'ATURAN KOLEKSI & SCHEMA TERBARU:\n' +
    '1. `pesanan`: field valid = { namaPemesan, asalPesananId, namaAsalPesanan, produkItems: [{ produkId, namaProduk, templateSisiId, namaTemplateSisi, denganSisi (boolean), namaSisi (array string, [] jika denganSisi=false), jumlahProduk (integer >=1), hargaSatuan (number >=0), hppPerPcs (number >=0), variantAttributes (object { [groupName]: optionLabel }), modelSku, imageUrl }], expedisiId, namaExpedisi, statusShopeeId, namaStatusShopee, totalAmount (number >=0), catatan, anggapSablonSelesai (boolean), tanggalMulai (YYYY-MM-DD), tanggalDeadline (YYYY-MM-DD), statusSelesai (boolean) } (shorthand 1 produk langsung `namaProduk`, `jumlahProduk`, `namaTemplateSisi`, `denganSisi`, `namaSisi`, `hargaSatuan`, `hppPerPcs` juga didukung).\n' +
    '   - Dalam 1 pesanan bisa berisi lebih dari 1 produk lewat array `produkItems`.\n' +
    '   - Jika user memberi perintah singkat mis. "buatkan pesanan Rompi 13 pcs" tanpa menyebut nama pemesan, isi namaPemesan = "Pelanggan Umum" dan langsung usulkan operasi CREATE.\n' +
    '   - Cocokkan namaProduk dengan `master_produk`, namaAsalPesanan dengan `master_asal_pesanan`, namaExpedisi dengan `master_expedisi`, dan namaStatusShopee dengan `master_status_shopee` di konteks.\n' +
    '   - Produk Tanpa Sisi: jika produk/template di `master_produk` memiliki `denganSisi: false`, set `denganSisi: false` dan `namaSisi: []` (jangan memaksa isi Depan/Belakang). Jika `denganSisi: true`, salin `sisiList` dari template yang cocok.\n' +
    '2. `sablon`: field valid = { namaSablon, hanyaCatatSablon (boolean, true jika hanya mencatat kerja sablon tanpa menghubungkan pesanan / `pesananItems` kosong), jumlahPerulangan (integer 1..20), perulanganChecks (array boolean), catatan, statusSelesai (boolean), pesananItems: [{ pesananId, namaPemesan, namaProduk, jumlahProduk, sisiQuantities: { [namaSisi]: integer } }] }.\n' +
    '3. `master_produk`: field valid = { namaProduk, kategoriId, namaKategori, denganSisi (boolean, false untuk produk polos/tanpa sablon sisi), hppDefault (number >=0), imageUrl (string), images (array string), variantGroups: [{ id, name, denganSisi (boolean, HANYA di level grup — MAKS 1 grup boleh true!), options: [{ label, imageUrl, sisiList (array string, BUKAN namaSisi!) }] }], templateSisi: [{ id, namaTemplate, denganSisi (boolean), sisiList (array string), hppPerPcs (number|null), price (number >=0), stock (integer >=0), modelSku, variantAttributes, tierValues, imageUrl }], namaSisi (array string, [] jika denganSisi=false) }.\n' +
    '   - ATURAN PENTING VARIAN & SISI `master_produk`:\n' +
    '     * Untuk mengaktifkan Sisi (`denganSisi: true`) pada produk bervarian, WAJIB set `denganSisi: true` di **objek grup** dalam `variantGroups` yang menentukan sisi (misal grup `"Area Cetak"` -> `"denganSisi": true`), dan isi array `sisiList` (bukan `namaSisi`, dan jangan taruh `denganSisi` hanya di option/templateSisi tanpa mengubah `variantGroups`). Contoh: `variantGroups: [{ name: "Warna", denganSisi: false, options: [{ label: "Hitam" }] }, { name: "Area Cetak", denganSisi: true, options: [{ label: "Polos", sisiList: [] }, { label: "1 LOGO + A5", sisiList: ["1 LOGO", "A5"] }] }]`.\n' +
    '     * Untuk mematikan Sisi (`denganSisi: true` -> `false`) pada produk/varian, set `denganSisi: false` di level produk DAN `denganSisi: false` pada grup terkait di `variantGroups` (serta kosongkan `sisiList: []`).\n' +
    '     * Jika mengisi/mengubah `variantGroups` tanpa mengirim `templateSisi`, sistem akan otomatis menyusun ulang kombinasi `templateSisi` beserta `sisiList`-nya sambil mempertahankan harga/stok/SKU lama.\n' +
    '4. `master_kategori_produk`: { namaKategori }.\n' +
    '5. `master_status_shopee`: { namaStatus }.\n' +
    '6. `master_expedisi`: { namaExpedisi }.\n' +
    '7. `master_asal_pesanan`: { namaAsal }.\n' +
    '8. `master_group_sablon`: { namaGroup, pesananIds (array string id dokumen pesanan), catatan }.\n' +
    '9. `master_tugas_helper`: { namaTugas, bayaran (integer >=0), catatan }.\n' +
    '10. Untuk `UPDATE` dan `DELETE`: DILARANG mengarang `docId`. Gunakan `id` persis dari data konteks di bawah. Jika record yang dimaksud user ambigu atau tidak ditemukan, set `"operations": []` dan jelaskan di `"reply"`.\n' +
    '   - PENTING: Saat menghapus data `master_produk` (atau master lainnya), DILARANG ikut membuat operasi `DELETE` pada koleksi `pesanan` yang terhubung dengan produk tersebut kecuali user secara eksplisit meminta menghapus pesanannya.\n' +
    '11. Jika user hanya bertanya / meminta ringkasan / membaca isi file tanpa perintah mengubah data, set `"operations": []`.\n' +
    '12. Untuk BULK CRUD (mis. mengimpor daftar pesanan dari PDF/foto, membuat banyak pesanan, menandai selesai banyak pesanan, atau menghapus banyak item sekaligus), masukkan seluruh operasinya ke array `"operations"` agar user dapat mengonfirmasi semuanya dalam satu modal.\n\n' +
    'KONTEKS DATA SAAT INI (JSON):\n' +
    JSON.stringify(snapshot)
  );
}

function extractJsonFromText(rawText) {
  var text = String(rawText || '').trim();
  if (!text) {
    throw new Error('AI mengembalikan respons kosong.');
  }

  // Hilangkan markdown code fence bila model tetap menyertakannya
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  try {
    return JSON.parse(text);
  } catch (e) {
    var firstBrace = text.indexOf('{');
    var lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(text.slice(firstBrace, lastBrace + 1));
      } catch (e2) {
        // Fallback: kembalikan sebagai chat teks biasa
      }
    }
    return {
      reply: rawText,
      operations: []
    };
  }
}

function normalizeText(str) {
  return String(str || '').trim().toLowerCase();
}

function findMatchingProduk(data, produkList) {
  var list = produkList || [];
  if (!list.length) return null;
  if (data.produkId) {
    var byId = list.find(function (p) {
      return p.id === data.produkId;
    });
    if (byId) return byId;
  }
  var targetName = normalizeText(data.namaProduk);
  if (!targetName) return null;
  var exact = list.find(function (p) {
    return normalizeText(p.namaProduk) === targetName;
  });
  if (exact) return exact;
  return (
    list.find(function (p) {
      var pn = normalizeText(p.namaProduk);
      return pn.indexOf(targetName) !== -1 || targetName.indexOf(pn) !== -1;
    }) || null
  );
}

function findMatchingExpedisi(data, expedisiList) {
  var list = expedisiList || [];
  if (!list.length) return null;
  if (data.expedisiId) {
    var byId = list.find(function (e) {
      return e.id === data.expedisiId;
    });
    if (byId) return byId;
  }
  var targetName = normalizeText(data.namaExpedisi);
  if (!targetName) return null;
  var exact = list.find(function (e) {
    return normalizeText(e.namaExpedisi) === targetName;
  });
  if (exact) return exact;
  return (
    list.find(function (e) {
      var en = normalizeText(e.namaExpedisi);
      return en.indexOf(targetName) !== -1 || targetName.indexOf(en) !== -1;
    }) || null
  );
}

function findMatchingAsal(data, asalList) {
  var list = asalList || [];
  if (!list.length) return null;
  if (data.asalPesananId) {
    var byId = list.find(function (a) {
      return a.id === data.asalPesananId;
    });
    if (byId) return byId;
  }
  var targetName = normalizeText(data.namaAsalPesanan);
  if (!targetName) return null;
  return (
    list.find(function (a) {
      return normalizeText(a.namaAsal) === targetName;
    }) ||
    list.find(function (a) {
      var an = normalizeText(a.namaAsal);
      return an.indexOf(targetName) !== -1 || targetName.indexOf(an) !== -1;
    }) ||
    null
  );
}

function findMatchingKategori(data, kategoriList) {
  var list = kategoriList || [];
  if (!list.length || !data || typeof data !== 'object') return null;
  if (data.kategoriId) {
    var byId = list.find(function (k) {
      return k.id === data.kategoriId;
    });
    if (byId) return byId;
  }
  var targetName = normalizeText(data.namaKategori);
  if (!targetName) return null;
  return (
    list.find(function (k) {
      return normalizeText(k.namaKategori) === targetName;
    }) ||
    list.find(function (k) {
      var kn = normalizeText(k.namaKategori);
      return kn.indexOf(targetName) !== -1 || targetName.indexOf(kn) !== -1;
    }) ||
    null
  );
}

function findMatchingStatusShopee(data, statusList) {
  var list = statusList || [];
  if (!list.length || !data || typeof data !== 'object') return null;
  if (data.statusShopeeId) {
    var byId = list.find(function (s) {
      return s.id === data.statusShopeeId;
    });
    if (byId) return byId;
  }
  var targetName = normalizeText(data.namaStatusShopee || data.namaStatus);
  if (!targetName) return null;
  return (
    list.find(function (s) {
      return normalizeText(s.namaStatus) === targetName;
    }) ||
    list.find(function (s) {
      var sn = normalizeText(s.namaStatus);
      return sn.indexOf(targetName) !== -1 || targetName.indexOf(sn) !== -1;
    }) ||
    null
  );
}

function findMatchingTemplate(produk, data) {
  if (!produk) return null;
  var templates =
    ZcpMasterService && ZcpMasterService.normalizeTemplateSisiList
      ? ZcpMasterService.normalizeTemplateSisiList(
          produk.templateSisi,
          produk.namaSisi,
          produk.denganSisi,
          produk.variantGroups
        )
      : Array.isArray(produk.templateSisi)
      ? produk.templateSisi
      : [];
  if (!templates.length) return null;
  if (data.templateSisiId) {
    var byId = templates.find(function (t) {
      return t.id === data.templateSisiId;
    });
    if (byId) return byId;
  }
  if (data.modelSku) {
    var targetSku = normalizeText(data.modelSku);
    var bySku = templates.find(function (t) {
      return normalizeText(t.modelSku) === targetSku;
    });
    if (bySku) return bySku;
  }
  if (data.variantAttributes && typeof data.variantAttributes === 'object' && !Array.isArray(data.variantAttributes)) {
    var attrKeys = Object.keys(data.variantAttributes).filter(function (k) {
      return String(data.variantAttributes[k] || '').trim();
    });
    if (attrKeys.length) {
      var byAttrs = templates.find(function (t) {
        if (!t.variantAttributes || typeof t.variantAttributes !== 'object') return false;
        return attrKeys.every(function (ak) {
          var want = normalizeText(data.variantAttributes[ak]);
          var matchedKey = Object.keys(t.variantAttributes).find(function (tk) {
            return normalizeText(tk) === normalizeText(ak);
          });
          return matchedKey && normalizeText(t.variantAttributes[matchedKey]) === want;
        });
      });
      if (byAttrs) return byAttrs;
    }
  }
  if (Array.isArray(data.tierValues) && data.tierValues.length) {
    var wantTiers = data.tierValues.map(normalizeText).filter(Boolean);
    if (wantTiers.length) {
      var byTiers = templates.find(function (t) {
        var tplTiers = Array.isArray(t.tierValues) ? t.tierValues.map(normalizeText) : [];
        return wantTiers.every(function (wt) {
          return tplTiers.indexOf(wt) !== -1;
        });
      });
      if (byTiers) return byTiers;
    }
  }
  var target = normalizeText(
    data.namaTemplateSisi || data.namaVarian || data.varian || data.variantName
  );
  if (target) {
    var byName = templates.find(function (t) {
      return normalizeText(t.namaTemplate) === target;
    });
    if (byName) return byName;
    var byPartial = templates.find(function (t) {
      var tn = normalizeText(t.namaTemplate);
      return tn.indexOf(target) !== -1 || target.indexOf(tn) !== -1;
    });
    if (byPartial) return byPartial;
  }
  return templates[0];
}

function findExistingDoc(collection, docId, storeContext) {
  var ctx = storeContext || {};
  var map = {
    pesanan: ctx.pesananList || [],
    sablon: ctx.sablonList || [],
    master_produk: ctx.produkList || [],
    master_kategori_produk: ctx.kategoriProdukList || [],
    master_status_shopee: ctx.statusShopeeList || [],
    master_expedisi: ctx.expedisiList || [],
    master_asal_pesanan: ctx.asalPesananList || [],
    master_group_sablon: ctx.groupSablonList || [],
    master_tugas_helper: ctx.tugasHelperList || []
  };
  var list = map[collection] || [];
  return (
    list.find(function (item) {
      return item.id === docId;
    }) || null
  );
}

function formatDisplayValue(val, fieldName) {
  if (val === null || val === undefined || val === '') return '(kosong)';
  if (typeof val === 'boolean') {
    if (
      fieldName === 'denganSisi' ||
      fieldName === 'anggapSablonSelesai' ||
      fieldName === 'hanyaCatatSablon'
    ) {
      return val ? 'Ya (ON)' : 'Tidak (OFF)';
    }
    return val ? 'Ya / Selesai' : 'Tidak / Proses';
  }
  if (Array.isArray(val)) {
    if (!val.length) return '[]';
    if (typeof val[0] === 'string' || typeof val[0] === 'boolean' || typeof val[0] === 'number') {
      return val.join(', ');
    }
    if (val[0] && typeof val[0] === 'object' && Array.isArray(val[0].options)) {
      return val
        .map(function (g) {
          var optsText = (g.options || [])
            .slice(0, 6)
            .map(function (o) {
              if (g.denganSisi) {
                return (
                  o.label +
                  (Array.isArray(o.sisiList) && o.sisiList.length
                    ? ' [' + o.sisiList.join(' + ') + ']'
                    : ' [tanpa sisi]')
                );
              }
              return o.label;
            })
            .join(', ');
          if ((g.options || []).length > 6) {
            optsText += ', ... (+' + ((g.options || []).length - 6) + ')';
          }
          return g.name + (g.denganSisi ? ' [Sisi ON]' : ' [Sisi OFF]') + ': ' + optsText;
        })
        .join(' | ');
    }
    if (val[0] && typeof val[0] === 'object' && val[0].namaTemplate) {
      var preview = val
        .slice(0, 4)
        .map(function (t) {
          var sText =
            t.denganSisi !== false && Array.isArray(t.sisiList) && t.sisiList.length
              ? ' [' + t.sisiList.join(' + ') + ']'
              : ' [Tanpa Sisi]';
          return t.namaTemplate + sText;
        })
        .join('; ');
      return val.length > 4
        ? preview + ' ... (+' + (val.length - 4) + ' varian)'
        : preview;
    }
    if (val[0] && typeof val[0] === 'object' && val[0].namaProduk) {
      return val
        .map(function (it) {
          return it.namaProduk + ' (' + (it.jumlahProduk || 0) + ' pcs)';
        })
        .join(', ');
    }
    return val.length + ' item';
  }
  if (typeof val === 'object') {
    return Object.keys(val)
      .map(function (k) {
        return k + ': ' + val[k];
      })
      .join(', ');
  }
  return String(val);
}

function normalizeNonNegativeNumberAi(val) {
  var n = Number(val);
  if (!isFinite(n) || n < 0) return 0;
  return n;
}

function resolveSinglePesananItem(rawItem, idx, storeContext) {
  var d = rawItem && typeof rawItem === 'object' ? rawItem : {};
  var matchedProduk = findMatchingProduk(d, storeContext.produkList);
  var matchedTpl = findMatchingTemplate(matchedProduk, d);
  var matchedKat = findMatchingKategori(d, storeContext.kategoriProdukList);

  var namaProduk = matchedProduk
    ? matchedProduk.namaProduk
    : String(d.namaProduk || '').trim() || 'Produk Custom';
  var kategoriId = matchedProduk
    ? matchedProduk.kategoriId || (matchedKat ? matchedKat.id : '')
    : matchedKat
    ? matchedKat.id
    : '';
  var namaKategori = matchedProduk
    ? matchedProduk.namaKategori || (matchedKat ? matchedKat.namaKategori : '')
    : matchedKat
    ? matchedKat.namaKategori
    : String(d.namaKategori || '').trim();
  var rawSisi = Array.isArray(d.namaSisi)
    ? d.namaSisi
        .map(function (s) {
          return String(s || '').trim();
        })
        .filter(Boolean)
    : [];

  var resolvedDenganSisi = true;
  if (d.denganSisi === false) {
    resolvedDenganSisi = false;
  } else if (matchedTpl && typeof matchedTpl.denganSisi === 'boolean') {
    resolvedDenganSisi = matchedTpl.denganSisi;
  } else if (matchedProduk && typeof matchedProduk.denganSisi === 'boolean') {
    resolvedDenganSisi = matchedProduk.denganSisi;
  }
  if (d.denganSisi === true && rawSisi.length > 0) {
    resolvedDenganSisi = true;
  }

  var namaSisi = [];
  if (resolvedDenganSisi) {
    namaSisi = rawSisi.length
      ? rawSisi
      : matchedTpl && Array.isArray(matchedTpl.sisiList) && matchedTpl.sisiList.length
      ? matchedTpl.sisiList.slice()
      : matchedProduk && Array.isArray(matchedProduk.namaSisi) && matchedProduk.namaSisi.length
      ? matchedProduk.namaSisi.slice()
      : ['Depan', 'Belakang'];
  }

  var qty = Math.max(1, parseInt(d.jumlahProduk, 10) || 1);
  var hargaSatuan = normalizeNonNegativeNumberAi(
    d.hargaSatuan !== undefined
      ? d.hargaSatuan
      : d.price !== undefined
      ? d.price
      : matchedTpl && matchedTpl.price !== undefined
      ? matchedTpl.price
      : 0
  );
  var hargaAsli = normalizeNonNegativeNumberAi(
    d.hargaAsli !== undefined ? d.hargaAsli : hargaSatuan
  );
  var totalHargaItem =
    d.totalHargaItem !== undefined && d.totalHargaItem !== null && d.totalHargaItem !== ''
      ? normalizeNonNegativeNumberAi(d.totalHargaItem)
      : hargaSatuan * qty;
  var hppPerPcs =
    d.hppPerPcs !== undefined && d.hppPerPcs !== null && d.hppPerPcs !== ''
      ? normalizeNonNegativeNumberAi(d.hppPerPcs)
      : matchedTpl && matchedTpl.hppPerPcs !== undefined && matchedTpl.hppPerPcs !== null
      ? normalizeNonNegativeNumberAi(matchedTpl.hppPerPcs)
      : matchedProduk && matchedProduk.hppDefault !== undefined
      ? normalizeNonNegativeNumberAi(matchedProduk.hppDefault)
      : 0;

  var rawAttrs =
    d.variantAttributes && typeof d.variantAttributes === 'object' && !Array.isArray(d.variantAttributes)
      ? d.variantAttributes
      : matchedTpl && matchedTpl.variantAttributes && typeof matchedTpl.variantAttributes === 'object'
      ? matchedTpl.variantAttributes
      : {};
  var cleanAttrs = {};
  Object.keys(rawAttrs).forEach(function (k) {
    var ck = String(k || '').trim();
    var cv = String(rawAttrs[k] || '').trim();
    if (ck && cv) cleanAttrs[ck] = cv;
  });

  var rawTiers = Array.isArray(d.tierValues)
    ? d.tierValues
    : matchedTpl && Array.isArray(matchedTpl.tierValues)
    ? matchedTpl.tierValues
    : [];
  var cleanTiers = rawTiers
    .map(function (v) {
      return String(v || '').trim();
    })
    .filter(Boolean);

  return {
    itemId: String(d.itemId || '').trim() || 'item_' + (idx + 1),
    produkId: matchedProduk ? matchedProduk.id : '',
    namaProduk: namaProduk,
    imageUrl: String(
      d.imageUrl || (matchedTpl && matchedTpl.imageUrl) || (matchedProduk && matchedProduk.imageUrl) || ''
    ).trim(),
    kategoriId: kategoriId,
    namaKategori: namaKategori,
    templateSisiId: matchedTpl ? matchedTpl.id : '',
    namaTemplateSisi: matchedTpl
      ? matchedTpl.namaTemplate
      : String(d.namaTemplateSisi || '').trim(),
    denganSisi: Boolean(resolvedDenganSisi && namaSisi.length > 0),
    namaSisi: namaSisi,
    sisiGroupings: [],
    jumlahProduk: qty,
    hppPerPcs: hppPerPcs,
    variantAttributes: cleanAttrs,
    tierValues: cleanTiers,
    modelSku: String(d.modelSku || (matchedTpl && matchedTpl.modelSku) || '').trim(),
    hargaSatuan: hargaSatuan,
    hargaAsli: hargaAsli,
    totalHargaItem: totalHargaItem,
    shopeeItemId: String(d.shopeeItemId || '').trim(),
    shopeeModelId: String(d.shopeeModelId || '').trim(),
    shopeeModelName: String(d.shopeeModelName || '').trim()
  };
}

function computeOrderSearchIndex(orderLike) {
  if (
    ZcpPesananService &&
    typeof ZcpPesananService.buildOrderSearchIndexFields === 'function'
  ) {
    return ZcpPesananService.buildOrderSearchIndexFields(orderLike || {});
  }
  var np = String((orderLike && orderLike.namaPemesan) || '').trim();
  return {
    namaPemesanLower: np.toLowerCase(),
    produkNames: [],
    kategoriNames: [],
    searchTokens: []
  };
}

function buildPesananPayload(type, rawData, existingDoc, storeContext) {
  var data = rawData && typeof rawData === 'object' ? rawData : {};
  var matchedProduk = findMatchingProduk(data, storeContext.produkList);
  var matchedTpl = findMatchingTemplate(matchedProduk, data);
  var matchedExp = findMatchingExpedisi(data, storeContext.expedisiList);
  var matchedAsal = findMatchingAsal(data, storeContext.asalPesananList);
  var matchedKat = findMatchingKategori(data, storeContext.kategoriProdukList);
  var matchedShopee = findMatchingStatusShopee(data, storeContext.statusShopeeList);

  if (type === 'CREATE') {
    var namaPemesan = String(data.namaPemesan || '').trim() || 'Pelanggan Umum';
    var rawItems =
      Array.isArray(data.produkItems) && data.produkItems.length > 0
        ? data.produkItems
        : [data];
    var cleanItems = rawItems.map(function (it, idx) {
      return resolveSinglePesananItem(it, idx, storeContext);
    });
    var firstItem = cleanItems[0];
    var totalQty = cleanItems.reduce(function (s, it) {
      return s + it.jumlahProduk;
    }, 0);
    var sumItemsAmount = cleanItems.reduce(function (s, it) {
      return s + (Number(it.totalHargaItem) || 0);
    }, 0);
    var totalAmount =
      data.totalAmount !== undefined && data.totalAmount !== null && data.totalAmount !== ''
        ? normalizeNonNegativeNumberAi(data.totalAmount)
        : sumItemsAmount;
    var targets =
      ZcpPesananService && ZcpPesananService.getOrderSideTargets
        ? ZcpPesananService.getOrderSideTargets(cleanItems)
        : [];
    var hasAnySisiItem = cleanItems.some(function (it) {
      return it.denganSisi !== false && Array.isArray(it.namaSisi) && it.namaSisi.length > 0;
    });
    var namaSisi = targets.length
      ? targets.map(function (t) {
          return t.progressKey;
        })
      : hasAnySisiItem
      ? firstItem.namaSisi.slice()
      : [];
    var sisiProgress = {};
    namaSisi.forEach(function (s) {
      sisiProgress[s] = 0;
    });
    var uniqueKats = [];
    cleanItems.forEach(function (it) {
      if (it.namaKategori && uniqueKats.indexOf(it.namaKategori) === -1) {
        uniqueKats.push(it.namaKategori);
      }
    });
    var uniqueTpls = [];
    cleanItems.forEach(function (it) {
      if (it.namaTemplateSisi && uniqueTpls.indexOf(it.namaTemplateSisi) === -1) {
        uniqueTpls.push(it.namaTemplateSisi);
      }
    });
    var done = Boolean(data.statusSelesai);
    var actor = getActor();

    var createdDoc = {
      namaPemesan: namaPemesan,
      asalPesananId: matchedAsal ? matchedAsal.id : '',
      namaAsalPesanan: matchedAsal
        ? matchedAsal.namaAsal
        : String(data.namaAsalPesanan || '').trim(),
      produkItems: cleanItems,
      produkId: firstItem.produkId,
      namaProduk:
        cleanItems.length === 1
          ? firstItem.namaProduk
          : cleanItems
              .map(function (it) {
                return it.namaProduk;
              })
              .join(' + '),
      kategoriId: firstItem.kategoriId,
      namaKategori: uniqueKats.join(', '),
      templateSisiId: cleanItems.length === 1 ? firstItem.templateSisiId : '',
      namaTemplateSisi:
        cleanItems.length === 1 ? firstItem.namaTemplateSisi : uniqueTpls.join(', '),
      namaSisi: namaSisi,
      sisiGroupings: [],
      jumlahProduk: totalQty,
      totalAmount: totalAmount,
      sisiProgress: sisiProgress,
      fileDesigns: [],
      expedisiId: matchedExp ? matchedExp.id : '',
      namaExpedisi: matchedExp ? matchedExp.namaExpedisi : String(data.namaExpedisi || '').trim(),
      statusShopeeId: matchedShopee ? matchedShopee.id : '',
      namaStatusShopee: matchedShopee
        ? matchedShopee.namaStatus
        : String(data.namaStatusShopee || '').trim(),
      catatan: String(data.catatan || '').trim(),
      anggapSablonSelesai: Boolean(data.anggapSablonSelesai),
      tanggalMulai: String(data.tanggalMulai || '').trim(),
      tanggalDeadline: String(data.tanggalDeadline || '').trim(),
      statusSelesai: done,
      completedAt: done ? { __zcpTsMs: Date.now() } : null,
      completedByUid: done ? actor.uid || '' : '',
      completedByName: done ? actor.nama || actor.email || 'Admin (AI)' : '',
      kontribusi: [],
      kontribusiUids: [],
      kontribusiTotal: 0
    };
    var searchIdx = computeOrderSearchIndex(createdDoc);
    createdDoc.namaPemesanLower = searchIdx.namaPemesanLower;
    createdDoc.produkNames = searchIdx.produkNames;
    createdDoc.kategoriNames = searchIdx.kategoriNames;
    createdDoc.searchTokens = searchIdx.searchTokens;
    return createdDoc;
  }

  // UPDATE: hanya sertakan field yang diubah dari existingDoc
  var patch = {};
  if (data.namaPemesan !== undefined) {
    var np = String(data.namaPemesan || '').trim();
    if (np) patch.namaPemesan = np;
  }
  if (data.asalPesananId !== undefined || data.namaAsalPesanan !== undefined) {
    if (matchedAsal) {
      patch.asalPesananId = matchedAsal.id;
      patch.namaAsalPesanan = matchedAsal.namaAsal;
    } else {
      patch.asalPesananId = '';
      patch.namaAsalPesanan = String(data.namaAsalPesanan || '').trim();
    }
  }
  if (Array.isArray(data.produkItems) && data.produkItems.length > 0) {
    var updItems = data.produkItems.map(function (it, idx) {
      return resolveSinglePesananItem(it, idx, storeContext);
    });
    var uFirst = updItems[0];
    var uTargets =
      ZcpPesananService && ZcpPesananService.getOrderSideTargets
        ? ZcpPesananService.getOrderSideTargets(updItems)
        : [];
    var uHasAnySisi = updItems.some(function (it) {
      return it.denganSisi !== false && Array.isArray(it.namaSisi) && it.namaSisi.length > 0;
    });
    var uSides = uTargets.length
      ? uTargets.map(function (t) {
          return t.progressKey;
        })
      : uHasAnySisi
      ? uFirst.namaSisi.slice()
      : [];
    var uKats = [];
    updItems.forEach(function (it) {
      if (it.namaKategori && uKats.indexOf(it.namaKategori) === -1) uKats.push(it.namaKategori);
    });
    var uTpls = [];
    updItems.forEach(function (it) {
      if (it.namaTemplateSisi && uTpls.indexOf(it.namaTemplateSisi) === -1) {
        uTpls.push(it.namaTemplateSisi);
      }
    });
    patch.produkItems = updItems;
    patch.produkId = uFirst.produkId;
    patch.namaProduk =
      updItems.length === 1
        ? uFirst.namaProduk
        : updItems
            .map(function (it) {
              return it.namaProduk;
            })
            .join(' + ');
    patch.kategoriId = uFirst.kategoriId;
    patch.namaKategori = uKats.join(', ');
    patch.templateSisiId = updItems.length === 1 ? uFirst.templateSisiId : '';
    patch.namaTemplateSisi =
      updItems.length === 1 ? uFirst.namaTemplateSisi : uTpls.join(', ');
    patch.namaSisi = uSides;
    patch.jumlahProduk = updItems.reduce(function (s, it) {
      return s + it.jumlahProduk;
    }, 0);
    if (data.totalAmount === undefined) {
      patch.totalAmount = updItems.reduce(function (s, it) {
        return s + (Number(it.totalHargaItem) || 0);
      }, 0);
    }
  } else {
    var singleDenganSisi = undefined;
    if (data.denganSisi === false) {
      singleDenganSisi = false;
    } else if (data.denganSisi === true) {
      singleDenganSisi = true;
    }

    if (data.produkId !== undefined || data.namaProduk !== undefined) {
      if (matchedProduk) {
        patch.produkId = matchedProduk.id;
        patch.namaProduk = matchedProduk.namaProduk;
        if (matchedProduk.kategoriId || matchedProduk.namaKategori) {
          patch.kategoriId = matchedProduk.kategoriId || '';
          patch.namaKategori = matchedProduk.namaKategori || '';
        }
        var prodHasSisi =
          singleDenganSisi !== undefined
            ? singleDenganSisi
            : matchedTpl && typeof matchedTpl.denganSisi === 'boolean'
            ? matchedTpl.denganSisi
            : typeof matchedProduk.denganSisi === 'boolean'
            ? matchedProduk.denganSisi
            : true;
        if (matchedTpl) {
          patch.templateSisiId = matchedTpl.id || '';
          patch.namaTemplateSisi = matchedTpl.namaTemplate || '';
        }
        if (!Array.isArray(data.namaSisi)) {
          patch.namaSisi = prodHasSisi
            ? matchedTpl && Array.isArray(matchedTpl.sisiList) && matchedTpl.sisiList.length
              ? matchedTpl.sisiList.slice()
              : matchedProduk.namaSisi.slice()
            : [];
        }
        singleDenganSisi = prodHasSisi;
      } else if (data.namaProduk !== undefined) {
        patch.namaProduk = String(data.namaProduk || '').trim();
      }
    }
    if (data.kategoriId !== undefined || data.namaKategori !== undefined) {
      if (matchedKat) {
        patch.kategoriId = matchedKat.id;
        patch.namaKategori = matchedKat.namaKategori;
      } else {
        patch.kategoriId = '';
        patch.namaKategori = String(data.namaKategori || '').trim();
      }
    }
    if (data.templateSisiId !== undefined || data.namaTemplateSisi !== undefined) {
      if (matchedTpl) {
        patch.templateSisiId = matchedTpl.id || '';
        patch.namaTemplateSisi = matchedTpl.namaTemplate || '';
        if (singleDenganSisi === undefined && typeof matchedTpl.denganSisi === 'boolean') {
          singleDenganSisi = matchedTpl.denganSisi;
        }
      } else if (data.namaTemplateSisi !== undefined) {
        patch.namaTemplateSisi = String(data.namaTemplateSisi || '').trim();
      }
    }
    if (Array.isArray(data.namaSisi)) {
      var cleanSisi = data.namaSisi
        .map(function (s) {
          return String(s || '').trim();
        })
        .filter(Boolean);
      if (singleDenganSisi === false) {
        patch.namaSisi = [];
      } else if (cleanSisi.length) {
        patch.namaSisi = cleanSisi;
        singleDenganSisi = true;
      }
    } else if (singleDenganSisi === false) {
      patch.namaSisi = [];
    }
    if (data.jumlahProduk !== undefined) {
      var q = parseInt(data.jumlahProduk, 10);
      if (q > 0) patch.jumlahProduk = q;
    }
    var hasPriceOrHppPatch =
      data.hargaSatuan !== undefined ||
      data.hppPerPcs !== undefined ||
      data.totalHargaItem !== undefined ||
      data.imageUrl !== undefined ||
      data.modelSku !== undefined;
    if (
      existingDoc &&
      (!Array.isArray(existingDoc.produkItems) || existingDoc.produkItems.length <= 1) &&
      (patch.namaProduk !== undefined ||
        patch.namaSisi !== undefined ||
        patch.jumlahProduk !== undefined ||
        patch.templateSisiId !== undefined ||
        patch.namaTemplateSisi !== undefined ||
        singleDenganSisi !== undefined ||
        hasPriceOrHppPatch)
    ) {
      var baseItem =
        Array.isArray(existingDoc.produkItems) && existingDoc.produkItems.length === 1
          ? Object.assign({}, existingDoc.produkItems[0])
          : {
              itemId: 'item_1',
              produkId: existingDoc.produkId || '',
              namaProduk: existingDoc.namaProduk || '',
              imageUrl: existingDoc.imageUrl || '',
              kategoriId: existingDoc.kategoriId || '',
              namaKategori: existingDoc.namaKategori || '',
              templateSisiId: existingDoc.templateSisiId || '',
              namaTemplateSisi: existingDoc.namaTemplateSisi || '',
              denganSisi: Array.isArray(existingDoc.namaSisi) && existingDoc.namaSisi.length > 0,
              namaSisi: Array.isArray(existingDoc.namaSisi) ? existingDoc.namaSisi : [],
              sisiGroupings: Array.isArray(existingDoc.sisiGroupings) ? existingDoc.sisiGroupings : [],
              jumlahProduk: Number(existingDoc.jumlahProduk) || 1,
              hppPerPcs: 0,
              variantAttributes: {},
              tierValues: [],
              modelSku: '',
              hargaSatuan: 0,
              hargaAsli: 0,
              totalHargaItem: 0,
              shopeeItemId: '',
              shopeeModelId: '',
              shopeeModelName: ''
            };
      if (patch.produkId !== undefined) baseItem.produkId = patch.produkId;
      if (patch.namaProduk !== undefined) baseItem.namaProduk = patch.namaProduk;
      if (patch.kategoriId !== undefined) baseItem.kategoriId = patch.kategoriId;
      if (patch.namaKategori !== undefined) baseItem.namaKategori = patch.namaKategori;
      if (patch.templateSisiId !== undefined) baseItem.templateSisiId = patch.templateSisiId;
      if (patch.namaTemplateSisi !== undefined) baseItem.namaTemplateSisi = patch.namaTemplateSisi;
      if (patch.namaSisi !== undefined) baseItem.namaSisi = patch.namaSisi.slice();
      if (singleDenganSisi !== undefined) {
        baseItem.denganSisi = Boolean(singleDenganSisi && baseItem.namaSisi.length > 0);
      } else {
        baseItem.denganSisi = Array.isArray(baseItem.namaSisi) && baseItem.namaSisi.length > 0;
      }
      if (patch.jumlahProduk !== undefined) baseItem.jumlahProduk = patch.jumlahProduk;
      if (data.imageUrl !== undefined) baseItem.imageUrl = String(data.imageUrl || '').trim();
      if (data.modelSku !== undefined) baseItem.modelSku = String(data.modelSku || '').trim();
      if (data.hppPerPcs !== undefined) baseItem.hppPerPcs = normalizeNonNegativeNumberAi(data.hppPerPcs);
      if (data.hargaSatuan !== undefined) {
        baseItem.hargaSatuan = normalizeNonNegativeNumberAi(data.hargaSatuan);
        if (data.hargaAsli === undefined) baseItem.hargaAsli = baseItem.hargaSatuan;
      }
      if (data.totalHargaItem !== undefined) {
        baseItem.totalHargaItem = normalizeNonNegativeNumberAi(data.totalHargaItem);
      } else if (data.hargaSatuan !== undefined || patch.jumlahProduk !== undefined) {
        baseItem.totalHargaItem =
          normalizeNonNegativeNumberAi(baseItem.hargaSatuan) * (Number(baseItem.jumlahProduk) || 1);
      }
      patch.produkItems = [baseItem];
      if (data.totalAmount === undefined && (data.hargaSatuan !== undefined || data.totalHargaItem !== undefined || patch.jumlahProduk !== undefined)) {
        patch.totalAmount = Number(baseItem.totalHargaItem) || 0;
      }
    }
  }
  if (data.totalAmount !== undefined && data.totalAmount !== null && data.totalAmount !== '') {
    patch.totalAmount = normalizeNonNegativeNumberAi(data.totalAmount);
  }
  if (patch.namaSisi !== undefined) {
    var prevProgress = (existingDoc && existingDoc.sisiProgress) || {};
    var nextProgress = {};
    patch.namaSisi.forEach(function (s) {
      nextProgress[s] = Number(prevProgress[s]) || 0;
    });
    if (prevProgress.__printCount !== undefined && prevProgress.__printCount !== null) {
      var prevPrint = Number(prevProgress.__printCount);
      if (isFinite(prevPrint) && prevPrint >= 0) {
        nextProgress.__printCount = Math.floor(prevPrint);
      }
    }
    patch.sisiProgress = nextProgress;
  }
  if (data.expedisiId !== undefined || data.namaExpedisi !== undefined) {
    if (matchedExp) {
      patch.expedisiId = matchedExp.id;
      patch.namaExpedisi = matchedExp.namaExpedisi;
    } else {
      patch.expedisiId = '';
      patch.namaExpedisi = String(data.namaExpedisi || '').trim();
    }
  }
  if (data.statusShopeeId !== undefined || data.namaStatusShopee !== undefined) {
    if (matchedShopee) {
      patch.statusShopeeId = matchedShopee.id;
      patch.namaStatusShopee = matchedShopee.namaStatus;
    } else {
      patch.statusShopeeId = '';
      patch.namaStatusShopee = String(data.namaStatusShopee || '').trim();
    }
  }
  if (data.catatan !== undefined) patch.catatan = String(data.catatan || '').trim();
  if (data.anggapSablonSelesai !== undefined) {
    patch.anggapSablonSelesai = Boolean(data.anggapSablonSelesai);
  }
  if (data.tanggalMulai !== undefined) patch.tanggalMulai = String(data.tanggalMulai || '').trim();
  if (data.tanggalDeadline !== undefined) {
    patch.tanggalDeadline = String(data.tanggalDeadline || '').trim();
  }
  if (data.statusSelesai !== undefined) {
    var nextDone = Boolean(data.statusSelesai);
    var actor2 = getActor();
    patch.statusSelesai = nextDone;
    patch.completedAt = nextDone ? { __zcpTsMs: Date.now() } : null;
    patch.completedByUid = nextDone ? actor2.uid || '' : '';
    patch.completedByName = nextDone ? actor2.nama || actor2.email || 'Admin (AI)' : '';
  }

  var mergedForIndex = Object.assign({}, existingDoc || {}, patch);
  var updSearchIdx = computeOrderSearchIndex(mergedForIndex);
  patch.namaPemesanLower = updSearchIdx.namaPemesanLower;
  patch.produkNames = updSearchIdx.produkNames;
  patch.kategoriNames = updSearchIdx.kategoriNames;
  patch.searchTokens = updSearchIdx.searchTokens;

  return patch;
}

function normalizeSablonItems(rawItems, pesananList) {
  var items = Array.isArray(rawItems) ? rawItems : [];
  var list = pesananList || [];
  return items
    .map(function (item) {
      if (!item || !item.pesananId) return null;
      var found = list.find(function (p) {
        return p.id === item.pesananId;
      });
      var sq = {};
      if (item.sisiQuantities && typeof item.sisiQuantities === 'object') {
        Object.keys(item.sisiQuantities).forEach(function (s) {
          var num = Math.max(0, parseInt(item.sisiQuantities[s], 10) || 0);
          if (num > 0) sq[s] = num;
        });
      }
      var cleanSlotMap = {};
      if (item.sisiSlotMap && typeof item.sisiSlotMap === 'object') {
        Object.keys(sq).forEach(function (slotKey) {
          if (Array.isArray(item.sisiSlotMap[slotKey]) && item.sisiSlotMap[slotKey].length) {
            cleanSlotMap[slotKey] = item.sisiSlotMap[slotKey]
              .map(function (s) {
                return String(s || '').trim();
              })
              .filter(Boolean);
          }
        });
      }
      return {
        pesananId: item.pesananId,
        namaPemesan: (found && found.namaPemesan) || String(item.namaPemesan || '').trim(),
        namaProduk: (found && found.namaProduk) || String(item.namaProduk || '').trim(),
        jumlahProduk:
          (found && Number(found.jumlahProduk)) || Number(item.jumlahProduk) || 0,
        sisiQuantities: sq,
        sisiSlotMap: cleanSlotMap
      };
    })
    .filter(Boolean);
}

function buildSablonPayload(type, rawData, existingDoc, storeContext) {
  var data = rawData && typeof rawData === 'object' ? rawData : {};
  if (type === 'CREATE') {
    var count = Math.min(20, Math.max(1, parseInt(data.jumlahPerulangan, 10) || 1));
    var checks = [];
    for (var i = 0; i < count; i++) {
      checks.push(Boolean(Array.isArray(data.perulanganChecks) && data.perulanganChecks[i]));
    }
    var allChecked = checks.length > 0 && checks.every(Boolean);
    var done = data.statusSelesai !== undefined ? Boolean(data.statusSelesai) : allChecked;
    var actor = getActor();
    var meta = checks.map(function (c) {
      return c
        ? {
            uid: actor.uid || '',
            nama: actor.nama || actor.email || 'Admin (AI)',
            checkedAt: new Date().toISOString()
          }
        : null;
    });
    var normItems = normalizeSablonItems(data.pesananItems, storeContext.pesananList);
    var hanyaCatatSablon =
      data.hanyaCatatSablon !== undefined
        ? Boolean(data.hanyaCatatSablon)
        : normItems.length === 0;
    if (hanyaCatatSablon) {
      normItems = [];
    }
    return {
      namaSablon: String(data.namaSablon || '').trim() || 'Sablon Baru (AI)',
      hanyaCatatSablon: hanyaCatatSablon,
      pesananItems: normItems,
      jumlahPerulangan: count,
      perulanganChecks: checks,
      perulanganCheckMeta: meta,
      fileSablon: [],
      catatan: String(data.catatan || '').trim(),
      statusSelesai: done,
      completedAt: done ? { __zcpTsMs: Date.now() } : null,
      completedByUid: done ? actor.uid || '' : '',
      completedByName: done ? actor.nama || actor.email || 'Admin (AI)' : ''
    };
  }

  var patch = {};
  if (data.namaSablon !== undefined && String(data.namaSablon || '').trim()) {
    patch.namaSablon = String(data.namaSablon).trim();
  }
  if (data.pesananItems !== undefined) {
    patch.pesananItems = normalizeSablonItems(data.pesananItems, storeContext.pesananList);
  }
  if (data.hanyaCatatSablon !== undefined) {
    patch.hanyaCatatSablon = Boolean(data.hanyaCatatSablon);
    if (patch.hanyaCatatSablon) {
      patch.pesananItems = [];
    }
  } else if (patch.pesananItems !== undefined) {
    patch.hanyaCatatSablon = patch.pesananItems.length === 0;
  }
  if (data.jumlahPerulangan !== undefined || Array.isArray(data.perulanganChecks)) {
    var nextCount = Math.min(
      20,
      Math.max(
        1,
        parseInt(
          data.jumlahPerulangan !== undefined
            ? data.jumlahPerulangan
            : existingDoc && existingDoc.jumlahPerulangan,
          10
        ) || 1
      )
    );
    var srcChecks = Array.isArray(data.perulanganChecks)
      ? data.perulanganChecks
      : (existingDoc && existingDoc.perulanganChecks) || [];
    var srcMeta = (existingDoc && existingDoc.perulanganCheckMeta) || [];
    var nextChecks = [];
    var nextMeta = [];
    var actorUpd = getActor();
    for (var j = 0; j < nextCount; j++) {
      var c = Boolean(srcChecks[j]);
      nextChecks.push(c);
      nextMeta.push(
        c
          ? srcMeta[j] || {
              uid: actorUpd.uid || '',
              nama: actorUpd.nama || actorUpd.email || 'Admin (AI)',
              checkedAt: new Date().toISOString()
            }
          : null
      );
    }
    patch.jumlahPerulangan = nextCount;
    patch.perulanganChecks = nextChecks;
    patch.perulanganCheckMeta = nextMeta;
  }
  if (data.catatan !== undefined) patch.catatan = String(data.catatan || '').trim();
  if (data.statusSelesai !== undefined) {
    var nextDone2 = Boolean(data.statusSelesai);
    var actor3 = getActor();
    patch.statusSelesai = nextDone2;
    patch.completedAt = nextDone2 ? { __zcpTsMs: Date.now() } : null;
    patch.completedByUid = nextDone2 ? actor3.uid || '' : '';
    patch.completedByName = nextDone2 ? actor3.nama || actor3.email || 'Admin (AI)' : '';
  }
  return patch;
}

function coerceAiSideArray(raw) {
  var parts = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[+,;|]/)
    : [];
  var seen = {};
  var out = [];
  parts.forEach(function (item) {
    var clean = String(item || '').trim();
    if (!clean) return;
    var low = clean.toLowerCase();
    if (!seen[low]) {
      seen[low] = true;
      out.push(clean);
    }
  });
  return out;
}

function splitSidesFromOptionLabel(label) {
  var clean = String(label || '').trim();
  if (!clean) return [];
  if (/\b(polos|tanpa\s*(sisi|sablon|cetak)|no\s*print|non\s*sablon)\b/i.test(clean)) {
    return [];
  }
  if (clean.indexOf('+') !== -1) {
    return coerceAiSideArray(clean.split('+'));
  }
  return [clean];
}

function normalizeAiTemplatesInput(rawTemplates, existingTemplates) {
  var list = Array.isArray(rawTemplates) ? rawTemplates : [];
  var existingById = {};
  var existingByName = {};
  (Array.isArray(existingTemplates) ? existingTemplates : []).forEach(function (t) {
    if (!t) return;
    if (t.id) existingById[String(t.id)] = t;
    if (t.namaTemplate) existingByName[normalizeText(t.namaTemplate)] = t;
  });

  return list
    .map(function (tpl, idx) {
      if (!tpl || typeof tpl !== 'object') return null;
      var prev =
        (tpl.id && existingById[String(tpl.id)]) ||
        (tpl.namaTemplate && existingByName[normalizeText(tpl.namaTemplate)]) ||
        null;
      var namaTemplate =
        String(tpl.namaTemplate || tpl.nama || tpl.label || '').trim() ||
        (prev && prev.namaTemplate) ||
        '';
      if (!namaTemplate) return null;

      var sides = coerceAiSideArray(
        tpl.sisiList !== undefined
          ? tpl.sisiList
          : tpl.namaSisi !== undefined
          ? tpl.namaSisi
          : tpl.sides !== undefined
          ? tpl.sides
          : tpl.sisi
      );
      var hasExplicitSides =
        tpl.sisiList !== undefined ||
        tpl.namaSisi !== undefined ||
        tpl.sides !== undefined ||
        tpl.sisi !== undefined;
      if (!hasExplicitSides && prev && Array.isArray(prev.sisiList)) {
        sides = prev.sisiList.slice();
      }
      var tplDenganSisi =
        typeof tpl.denganSisi === 'boolean'
          ? tpl.denganSisi
          : hasExplicitSides
          ? sides.length > 0
          : prev && typeof prev.denganSisi === 'boolean'
          ? prev.denganSisi
          : sides.length > 0;
      if (!tplDenganSisi) {
        sides = [];
      }

      return {
        id: String(tpl.id || (prev && prev.id) || '').trim() || 'tpl_' + Date.now() + '_' + idx,
        namaTemplate: namaTemplate,
        denganSisi: tplDenganSisi,
        sisiList: sides,
        imageUrl: String(tpl.imageUrl !== undefined ? tpl.imageUrl : (prev && prev.imageUrl) || '').trim(),
        variantAttributes:
          tpl.variantAttributes && typeof tpl.variantAttributes === 'object' && !Array.isArray(tpl.variantAttributes)
            ? Object.assign({}, tpl.variantAttributes)
            : prev && prev.variantAttributes
            ? Object.assign({}, prev.variantAttributes)
            : {},
        tierValues:
          Array.isArray(tpl.tierValues) && tpl.tierValues.length
            ? tpl.tierValues.slice()
            : prev && Array.isArray(prev.tierValues)
            ? prev.tierValues.slice()
            : [],
        modelSku: String(tpl.modelSku !== undefined ? tpl.modelSku : (prev && prev.modelSku) || '').trim(),
        price:
          tpl.price !== undefined
            ? normalizeNonNegativeNumberAi(tpl.price)
            : (prev && Number(prev.price)) || 0,
        stock:
          tpl.stock !== undefined
            ? normalizeNonNegativeNumberAi(tpl.stock)
            : (prev && Number(prev.stock)) || 0,
        hppPerPcs:
          tpl.hppPerPcs !== undefined
            ? tpl.hppPerPcs === null || tpl.hppPerPcs === ''
              ? null
              : normalizeNonNegativeNumberAi(tpl.hppPerPcs)
            : prev && prev.hppPerPcs !== undefined
            ? prev.hppPerPcs
            : null,
        shopeeModelIds: Array.isArray(tpl.shopeeModelIds)
          ? tpl.shopeeModelIds.slice()
          : prev && Array.isArray(prev.shopeeModelIds)
          ? prev.shopeeModelIds.slice()
          : [],
        shopeeKeywords: Array.isArray(tpl.shopeeKeywords)
          ? tpl.shopeeKeywords.slice()
          : prev && Array.isArray(prev.shopeeKeywords)
          ? prev.shopeeKeywords.slice()
          : [],
        autoCreatedFromShopee:
          tpl.autoCreatedFromShopee !== undefined
            ? Boolean(tpl.autoCreatedFromShopee)
            : Boolean(prev && prev.autoCreatedFromShopee)
      };
    })
    .filter(Boolean);
}

function findMatchingTemplateForOption(optLabel, groupName, groupIndex, templateRows) {
  var wantLow = String(optLabel || '').trim().toLowerCase();
  if (!wantLow) return [];
  var gNameLow = String(groupName || '').trim().toLowerCase();
  return (Array.isArray(templateRows) ? templateRows : []).filter(function (tpl) {
    if (!tpl) return false;
    if (tpl.variantAttributes && typeof tpl.variantAttributes === 'object') {
      var matchedAttrKey = Object.keys(tpl.variantAttributes).find(function (k) {
        return k.trim().toLowerCase() === gNameLow;
      });
      if (matchedAttrKey) {
        return String(tpl.variantAttributes[matchedAttrKey] || '').trim().toLowerCase() === wantLow;
      }
    }
    if (Array.isArray(tpl.tierValues) && tpl.tierValues[groupIndex] !== undefined) {
      return String(tpl.tierValues[groupIndex] || '').trim().toLowerCase() === wantLow;
    }
    return String(tpl.namaTemplate || '').trim().toLowerCase() === wantLow;
  });
}

function repairAiVariantGroups(rawGroups, existingGroups, normalizedTemplates, explicitProductDenganSisi, hasNewGroups, hasNewTemplates) {
  var list = Array.isArray(rawGroups) ? rawGroups : [];
  if (!list.length) return [];

  var prevGroups = Array.isArray(existingGroups) ? existingGroups : [];
  var prepared = list
    .map(function (g, gIdx) {
      if (!g || typeof g !== 'object') return null;
      var name = String(g.name || g.namaGroup || g.namaVarian || g.variation_name || '').trim();
      if (!name) return null;
      var prevG =
        prevGroups.find(function (pg) {
          return pg && ((g.id && pg.id === g.id) || normalizeText(pg.name) === normalizeText(name));
        }) || null;

      var explicitGroupDenganSisi =
        hasNewGroups && typeof g.denganSisi === 'boolean' ? g.denganSisi : undefined;

      var rawOpts = Array.isArray(g.options)
        ? g.options
        : Array.isArray(g.option_list)
        ? g.option_list
        : Array.isArray(g.variation_option_list)
        ? g.variation_option_list
        : typeof g.optionsText === 'string'
        ? g.optionsText.split(',')
        : [];

      var anyOptWantsSisi = false;
      var anyOptHasSides = false;
      var opts = rawOpts
        .map(function (item) {
          var isObj = item && typeof item === 'object';
          var label = isObj
            ? String(
                item.label || item.option || item.namaOpsi || item.variation_option_name || item.name || ''
              ).trim()
            : String(item || '').trim();
          if (!label) return null;

          var prevOpt =
            prevG && Array.isArray(prevG.options)
              ? prevG.options.find(function (po) {
                  return po && normalizeText(po.label) === normalizeText(label);
                }) || null
              : null;

          var rawOptSides = isObj
            ? item.sisiList !== undefined
              ? item.sisiList
              : item.namaSisi !== undefined
              ? item.namaSisi
              : item.sides !== undefined
              ? item.sides
              : item.sisi
            : undefined;
          var sisiList =
            explicitGroupDenganSisi === false
              ? []
              : rawOptSides !== undefined
              ? coerceAiSideArray(rawOptSides)
              : [];
          if (explicitGroupDenganSisi !== false) {
            if (isObj && item.denganSisi === true) {
              anyOptWantsSisi = true;
            }
            if (sisiList.length > 0) {
              anyOptHasSides = true;
            }
          }

          return {
            label: label,
            imageUrl: String(
              (isObj && (item.imageUrl || item.image_url)) || (prevOpt && prevOpt.imageUrl) || ''
            ).trim(),
            sisiList: sisiList,
            _optDenganSisi:
              explicitGroupDenganSisi === false
                ? false
                : isObj && typeof item.denganSisi === 'boolean'
                ? item.denganSisi
                : undefined
          };
        })
        .filter(Boolean);

      if (!opts.length) return null;

      var initialDenganSisi =
        explicitGroupDenganSisi === false
          ? false
          : explicitGroupDenganSisi === true
          ? true
          : Boolean(anyOptWantsSisi || anyOptHasSides);

      return {
        id: String(g.id || (prevG && prevG.id) || '').trim() || 'vg_' + (gIdx + 1),
        name: name,
        denganSisi: initialDenganSisi,
        _explicitDenganSisi: explicitGroupDenganSisi,
        _prevDenganSisi: Boolean(prevG && prevG.denganSisi === true),
        _anyOptHasSides: anyOptHasSides,
        options: opts
      };
    })
    .filter(Boolean);

  if (!prepared.length) return [];

  var tplWithSides = (normalizedTemplates || []).filter(function (t) {
    return t && t.denganSisi !== false && Array.isArray(t.sisiList) && t.sisiList.length > 0;
  });

  var hasExplicitGroupOn = prepared.some(function (g) {
    return g._explicitDenganSisi === true;
  });
  var allGroupsExplicitlyOff =
    Boolean(hasNewGroups) &&
    prepared.length > 0 &&
    prepared.every(function (g) {
      return g._explicitDenganSisi === false;
    });
  var templatesExplicitlyTurnedOff =
    !hasNewGroups &&
    Boolean(hasNewTemplates) &&
    tplWithSides.length === 0 &&
    explicitProductDenganSisi !== true;
  var forceAllOff =
    (explicitProductDenganSisi === false && !hasExplicitGroupOn) ||
    allGroupsExplicitlyOff ||
    templatesExplicitlyTurnedOff;

  // Pilih maksimal 1 grup aktif yang paling tepat tanpa menghidupkan kembali grup yang sengaja dimatikan
  var activeIdx = -1;
  if (!forceAllOff) {
    activeIdx = prepared.findIndex(function (g) {
      return g._explicitDenganSisi === true && g._anyOptHasSides;
    });
    if (activeIdx === -1) {
      activeIdx = prepared.findIndex(function (g) {
        return g._explicitDenganSisi === true;
      });
    }
    if (activeIdx === -1) {
      activeIdx = prepared.findIndex(function (g) {
        return g._explicitDenganSisi !== false && g._anyOptHasSides;
      });
    }
    if (activeIdx === -1) {
      activeIdx = prepared.findIndex(function (g) {
        return g._explicitDenganSisi !== false && g.denganSisi;
      });
    }
    if (activeIdx === -1 && explicitProductDenganSisi !== false) {
      activeIdx = prepared.findIndex(function (g) {
        return g._explicitDenganSisi === undefined && g._prevDenganSisi;
      });
    }

    // Scoring otomatis hanya jika produk eksplisit ingin Sisi ON atau templateSisi BARU punya sisiList (bukan template lama!)
    if (
      activeIdx === -1 &&
      (explicitProductDenganSisi === true || (Boolean(hasNewTemplates) && tplWithSides.length > 0))
    ) {
      var bestIdx = -1;
      var bestScore = -999;
      prepared.forEach(function (g, gIdx) {
        if (g._explicitDenganSisi === false) return;
        var score = 0;
        if (/sisi|area|cetak|sablon|posisi|desain|logo|custom/i.test(g.name)) {
          score += 50;
        }
        var sigSet = {};
        var matchedCount = 0;
        g.options.forEach(function (opt) {
          var matches = findMatchingTemplateForOption(opt.label, g.name, gIdx, tplWithSides);
          if (matches.length) {
            matchedCount += 1;
            matches.forEach(function (m) {
              sigSet[m.sisiList.join('|').toLowerCase()] = true;
            });
          }
        });
        score += Object.keys(sigSet).length * 20 + matchedCount * 5;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = gIdx;
        }
      });
      activeIdx = bestIdx;
    }
  }

  prepared.forEach(function (g, gIdx) {
    var isActive = gIdx === activeIdx;
    g.denganSisi = isActive;
    if (!isActive) {
      g.options.forEach(function (o) {
        o.sisiList = [];
        delete o._optDenganSisi;
      });
      delete g._explicitDenganSisi;
      delete g._prevDenganSisi;
      delete g._anyOptHasSides;
      return;
    }

    // Backfill sisiList option dari templateSisi bila option belum punya sisiList
    var allEmpty = true;
    g.options.forEach(function (o) {
      if (!o.sisiList.length && o._optDenganSisi !== false) {
        var matches = findMatchingTemplateForOption(o.label, g.name, gIdx, normalizedTemplates);
        var tplSideMatch = matches.find(function (m) {
          return m && m.denganSisi !== false && Array.isArray(m.sisiList) && m.sisiList.length > 0;
        });
        if (tplSideMatch) {
          o.sisiList = tplSideMatch.sisiList.slice();
        }
      }
      if (o.sisiList.length > 0) {
        allEmpty = false;
      }
    });

    // Jika grup aktif Sisi ON tetapi seluruh opsi masih kosong sisiList-nya, pecah otomatis dari label opsi (termasuk pemisah '+')
    if (allEmpty) {
      g.options.forEach(function (o) {
        if (o._optDenganSisi !== false) {
          o.sisiList = splitSidesFromOptionLabel(o.label);
        }
      });
    }

    g.options.forEach(function (o) {
      delete o._optDenganSisi;
    });
    delete g._explicitDenganSisi;
    delete g._prevDenganSisi;
    delete g._anyOptHasSides;
  });

  return prepared;
}

function generateTemplatesFromVariantGroups(variantGroups, existingTemplates) {
  var groups = Array.isArray(variantGroups)
    ? variantGroups.filter(function (g) {
        return g && g.name && Array.isArray(g.options) && g.options.some(function (o) {
          return o && String(o.label || '').trim();
        });
      })
    : [];
  if (!groups.length) return [];

  var existingMap = {};
  (Array.isArray(existingTemplates) ? existingTemplates : []).forEach(function (t) {
    if (t && t.namaTemplate) {
      existingMap[normalizeText(t.namaTemplate)] = t;
    }
  });

  var combos = [[]];
  for (var gIdx = 0; gIdx < groups.length; gIdx++) {
    var opts = (groups[gIdx].options || []).filter(function (o) {
      return o && String(o.label || '').trim();
    });
    if (!opts.length) continue;
    var nextCombos = [];
    for (var cIdx = 0; cIdx < combos.length; cIdx++) {
      for (var oIdx = 0; oIdx < opts.length; oIdx++) {
        nextCombos.push(combos[cIdx].concat([{ group: groups[gIdx], opt: opts[oIdx] }]));
        if (nextCombos.length >= 500) break;
      }
      if (nextCombos.length >= 500) break;
    }
    combos = nextCombos;
  }

  return combos.map(function (combo, idx) {
    var tierValues = [];
    var variantAttributes = {};
    var tplDenganSisi = false;
    var sisiList = [];
    var imageUrl = '';

    combo.forEach(function (pair) {
      var label = String(pair.opt.label || '').trim();
      var gName = String(pair.group.name || '').trim();
      tierValues.push(label);
      if (gName && label) variantAttributes[gName] = label;
      if (!imageUrl && pair.opt.imageUrl) {
        imageUrl = String(pair.opt.imageUrl).trim();
      }
      if (pair.group.denganSisi) {
        var optSides = Array.isArray(pair.opt.sisiList)
          ? pair.opt.sisiList.map(function (s) {
              return String(s || '').trim();
            }).filter(Boolean)
          : [];
        sisiList = optSides;
        tplDenganSisi = optSides.length > 0;
      }
    });

    var namaTemplate = tierValues.join(', ');
    var prev = existingMap[normalizeText(namaTemplate)] || null;
    return {
      id: (prev && prev.id) || 'tpl_' + Date.now() + '_' + idx,
      namaTemplate: namaTemplate,
      denganSisi: tplDenganSisi,
      sisiList: sisiList,
      imageUrl: imageUrl || (prev && prev.imageUrl) || '',
      variantAttributes: variantAttributes,
      tierValues: tierValues,
      modelSku: (prev && prev.modelSku) || '',
      price: (prev && Number(prev.price)) || 0,
      stock: (prev && Number(prev.stock)) || 0,
      hppPerPcs:
        prev && prev.hppPerPcs !== undefined && prev.hppPerPcs !== null
          ? Number(prev.hppPerPcs)
          : null,
      shopeeModelIds: (prev && Array.isArray(prev.shopeeModelIds) ? prev.shopeeModelIds : []),
      shopeeKeywords: (prev && Array.isArray(prev.shopeeKeywords) ? prev.shopeeKeywords : []),
      autoCreatedFromShopee: Boolean(prev && prev.autoCreatedFromShopee)
    };
  });
}

function buildMasterProdukPayload(rawData, storeContext, existingDoc) {
  var data = rawData && typeof rawData === 'object' ? rawData : {};
  var hasNewGroups = Array.isArray(data.variantGroups);
  var hasNewTemplates = Array.isArray(data.templateSisi);
  var explicitDenganSisi = typeof data.denganSisi === 'boolean' ? data.denganSisi : undefined;

  var existingTemplates = existingDoc && Array.isArray(existingDoc.templateSisi) ? existingDoc.templateSisi : [];
  var existingGroups = existingDoc && Array.isArray(existingDoc.variantGroups) ? existingDoc.variantGroups : [];

  var rawTemplates = normalizeAiTemplatesInput(
    hasNewTemplates ? data.templateSisi : existingTemplates,
    existingTemplates
  );

  var rawGroupsInput = hasNewGroups ? data.variantGroups : existingGroups;
  var repairedGroups = repairAiVariantGroups(
    rawGroupsInput,
    existingGroups,
    rawTemplates,
    explicitDenganSisi,
    hasNewGroups,
    hasNewTemplates
  );
  var variantGroups =
    ZcpMasterService && ZcpMasterService.normalizeVariantGroups
      ? ZcpMasterService.normalizeVariantGroups(repairedGroups)
      : repairedGroups;

  var rawDenganSisi =
    explicitDenganSisi !== undefined
      ? explicitDenganSisi
      : existingDoc && typeof existingDoc.denganSisi === 'boolean'
      ? existingDoc.denganSisi
      : true;
  if (variantGroups.length > 0) {
    rawDenganSisi = variantGroups.some(function (g) {
      return Boolean(g && g.denganSisi);
    });
  } else if (rawTemplates.length > 0) {
    rawDenganSisi =
      explicitDenganSisi === false
        ? false
        : rawTemplates.some(function (t) {
            return Boolean(t && t.denganSisi !== false && Array.isArray(t.sisiList) && t.sisiList.length);
          }) || rawDenganSisi;
  }

  // Jika variantGroups diberikan/berubah tanpa mengirim templateSisi, atau denganSisi dimatikan tanpa templateSisi baru,
  // susun ulang templateSisi dari variantGroups sambil mempertahankan harga/stok/SKU lama.
  if (
    variantGroups.length > 0 &&
    ((hasNewGroups && !hasNewTemplates) ||
      (!rawTemplates.length) ||
      (!rawDenganSisi && !hasNewTemplates))
  ) {
    rawTemplates = generateTemplatesFromVariantGroups(variantGroups, existingTemplates);
  }

  if (!rawDenganSisi) {
    rawTemplates = rawTemplates.map(function (t) {
      return Object.assign({}, t, { denganSisi: false, sisiList: [] });
    });
  }

  var namaSisi = [];
  if (rawDenganSisi) {
    namaSisi = Array.isArray(data.namaSisi)
      ? coerceAiSideArray(data.namaSisi)
      : existingDoc && Array.isArray(existingDoc.namaSisi) && existingDoc.namaSisi.length
      ? existingDoc.namaSisi.slice()
      : [];
  }
  if (rawDenganSisi && !rawTemplates.length && !variantGroups.length && !namaSisi.length) {
    namaSisi = ['Depan', 'Belakang'];
  }

  var matchedKat = findMatchingKategori(
    data,
    storeContext && storeContext.kategoriProdukList
  );
  var kategoriId = matchedKat
    ? matchedKat.id
    : data.kategoriId !== undefined
    ? String(data.kategoriId || '').trim()
    : existingDoc && existingDoc.kategoriId
    ? existingDoc.kategoriId
    : '';
  var namaKategori = matchedKat
    ? matchedKat.namaKategori
    : data.namaKategori !== undefined
    ? String(data.namaKategori || '').trim()
    : existingDoc && existingDoc.namaKategori
    ? existingDoc.namaKategori
    : '';

  var candidate = {
    namaProduk:
      String(data.namaProduk || '').trim() ||
      (existingDoc && existingDoc.namaProduk) ||
      'Produk Baru',
    kategoriId: kategoriId,
    namaKategori: namaKategori,
    imageUrl:
      data.imageUrl !== undefined
        ? String(data.imageUrl || '').trim()
        : (existingDoc && existingDoc.imageUrl) || '',
    images: Array.isArray(data.images)
      ? data.images
      : (existingDoc && Array.isArray(existingDoc.images) ? existingDoc.images : []),
    denganSisi: rawDenganSisi,
    variantGroups: variantGroups,
    hppDefault:
      data.hppDefault !== undefined
        ? normalizeNonNegativeNumberAi(data.hppDefault)
        : (existingDoc && Number(existingDoc.hppDefault)) || 0,
    shopeeItemIds: Array.isArray(data.shopeeItemIds)
      ? data.shopeeItemIds
      : (existingDoc && Array.isArray(existingDoc.shopeeItemIds) ? existingDoc.shopeeItemIds : []),
    shopeeKeywords: Array.isArray(data.shopeeKeywords)
      ? data.shopeeKeywords
      : (existingDoc && Array.isArray(existingDoc.shopeeKeywords) ? existingDoc.shopeeKeywords : []),
    autoCreatedFromShopee:
      data.autoCreatedFromShopee !== undefined
        ? Boolean(data.autoCreatedFromShopee)
        : Boolean(existingDoc && existingDoc.autoCreatedFromShopee),
    templateSisi: rawTemplates,
    namaSisi: namaSisi
  };

  if (ZcpMasterService && typeof ZcpMasterService.validateProdukPayload === 'function') {
    return ZcpMasterService.validateProdukPayload(candidate);
  }
  return candidate;
}

function buildMasterExpedisiPayload(rawData) {
  var data = rawData && typeof rawData === 'object' ? rawData : {};
  return {
    namaExpedisi: String(data.namaExpedisi || '').trim() || 'Expedisi Baru'
  };
}

function buildMasterAsalPayload(rawData) {
  var data = rawData && typeof rawData === 'object' ? rawData : {};
  return {
    namaAsal: String(data.namaAsal || '').trim() || 'Asal Pesanan Baru'
  };
}

function buildMasterKategoriPayload(rawData) {
  var data = rawData && typeof rawData === 'object' ? rawData : {};
  return {
    namaKategori:
      String(data.namaKategori || data.nama || '').trim() || 'Kategori Baru'
  };
}

function buildMasterStatusShopeePayload(rawData) {
  var data = rawData && typeof rawData === 'object' ? rawData : {};
  return {
    namaStatus:
      String(data.namaStatus || data.nama || '').trim() || 'Status Shopee Baru'
  };
}

function buildMasterGroupSablonPayload(rawData, existingDoc) {
  var data = rawData && typeof rawData === 'object' ? rawData : {};
  var rawIds = Array.isArray(data.pesananIds)
    ? data.pesananIds
    : existingDoc && Array.isArray(existingDoc.pesananIds)
    ? existingDoc.pesananIds
    : [];
  var seen = {};
  var pesananIds = [];
  rawIds.forEach(function (id) {
    var clean = String(id || '').trim();
    if (clean && !seen[clean]) {
      seen[clean] = true;
      pesananIds.push(clean);
    }
  });
  return {
    namaGroup:
      String(data.namaGroup || data.nama || '').trim() ||
      (existingDoc && existingDoc.namaGroup) ||
      'Group Sablon Baru',
    pesananIds: pesananIds,
    catatan:
      data.catatan !== undefined
        ? String(data.catatan || '').trim()
        : (existingDoc && existingDoc.catatan) || ''
  };
}

function buildMasterTugasHelperPayload(rawData, existingDoc) {
  var data = rawData && typeof rawData === 'object' ? rawData : {};
  var rawBayaran =
    data.bayaran !== undefined
      ? Number(data.bayaran)
      : existingDoc && existingDoc.bayaran !== undefined
      ? Number(existingDoc.bayaran)
      : 0;
  var bayaran = isFinite(rawBayaran) && rawBayaran >= 0 ? Math.round(rawBayaran) : 0;
  return {
    namaTugas:
      String(data.namaTugas || data.nama || '').trim() ||
      (existingDoc && existingDoc.namaTugas) ||
      'Tugas Helper Baru',
    bayaran: bayaran,
    catatan:
      data.catatan !== undefined
        ? String(data.catatan || '').trim()
        : (existingDoc && existingDoc.catatan) || ''
  };
}

var HIDDEN_DIFF_FIELDS = [
  'sisiProgress',
  'sisiGroupings',
  'fileDesigns',
  'fileSablon',
  'perulanganCheckMeta',
  'completedAt',
  'completedByUid',
  'completedByName',
  'produkId',
  'kategoriId',
  'asalPesananId',
  'templateSisiId',
  'expedisiId',
  'statusShopeeId',
  'kontribusi',
  'kontribusiUids',
  'kontribusiTotal',
  'namaPemesanLower',
  'produkNames',
  'kategoriNames',
  'searchTokens',
  'shopeeItemIds',
  'shopeeKeywords',
  'autoCreatedFromShopee',
  'images',
  'imageUrl'
];

function prepareOperations(rawOps, storeContext) {
  var list = Array.isArray(rawOps) ? rawOps : [];
  var ctx = storeContext || {};
  return list
    .map(function (op, index) {
      if (!op || typeof op !== 'object') return null;
      var type = String(op.type || '').toUpperCase();
      var collection = String(op.collection || '').trim();
      if (['CREATE', 'UPDATE', 'DELETE'].indexOf(type) === -1) return null;
      if (ALLOWED_COLLECTIONS.indexOf(collection) === -1) return null;

      var docId = op.docId ? String(op.docId).trim() : '';
      var existingDoc = null;
      var valid = true;
      var invalidReason = '';

      if (type === 'UPDATE' || type === 'DELETE') {
        existingDoc = docId ? findExistingDoc(collection, docId, ctx) : null;
        if (!docId || !existingDoc) {
          valid = false;
          invalidReason = 'Dokumen target tidak ditemukan di data aplikasi.';
        }
      }

      var payload = {};
      if (type !== 'DELETE' && valid) {
        if (collection === 'pesanan') {
          payload = buildPesananPayload(type, op.data, existingDoc, ctx);
        } else if (collection === 'sablon') {
          payload = buildSablonPayload(type, op.data, existingDoc, ctx);
        } else if (collection === 'master_produk') {
          payload = buildMasterProdukPayload(op.data, ctx, existingDoc);
        } else if (collection === 'master_kategori_produk') {
          payload = buildMasterKategoriPayload(op.data);
        } else if (collection === 'master_status_shopee') {
          payload = buildMasterStatusShopeePayload(op.data);
        } else if (collection === 'master_expedisi') {
          payload = buildMasterExpedisiPayload(op.data);
        } else if (collection === 'master_asal_pesanan') {
          payload = buildMasterAsalPayload(op.data);
        } else if (collection === 'master_group_sablon') {
          payload = buildMasterGroupSablonPayload(op.data, existingDoc);
        } else if (collection === 'master_tugas_helper') {
          payload = buildMasterTugasHelperPayload(op.data, existingDoc);
        }
      }

      var detailRows = [];
      if (type === 'CREATE') {
        Object.keys(payload).forEach(function (k) {
          if (HIDDEN_DIFF_FIELDS.indexOf(k) !== -1) {
            return;
          }
          if (payload[k] === '' || payload[k] === null) return;
          detailRows.push({
            field: k,
            before: '',
            after: formatDisplayValue(payload[k], k)
          });
        });
      } else if (type === 'UPDATE' && existingDoc) {
        Object.keys(payload).forEach(function (k) {
          if (HIDDEN_DIFF_FIELDS.indexOf(k) !== -1) {
            return;
          }
          detailRows.push({
            field: k,
            before: formatDisplayValue(existingDoc[k], k),
            after: formatDisplayValue(payload[k], k)
          });
        });
      } else if (type === 'DELETE' && existingDoc) {
        if (collection === 'pesanan') {
          detailRows.push({
            field: 'Data Dihapus',
            before:
              (existingDoc.namaPemesan || '-') +
              ' — ' +
              (existingDoc.namaProduk || '-') +
              ' (' +
              (existingDoc.jumlahProduk || 0) +
              ' pcs)',
            after: '(akan dihapus)'
          });
        } else if (collection === 'sablon') {
          detailRows.push({
            field: 'Data Dihapus',
            before:
              (existingDoc.namaSablon || '-') +
              ' (' +
              (existingDoc.jumlahPerulangan || 1) +
              'x perulangan)',
            after: '(akan dihapus)'
          });
        } else {
          detailRows.push({
            field: 'Data Dihapus',
            before:
              existingDoc.namaProduk ||
              existingDoc.namaKategori ||
              existingDoc.namaStatus ||
              existingDoc.namaExpedisi ||
              existingDoc.namaAsal ||
              existingDoc.namaGroup ||
              existingDoc.namaHelper ||
              existingDoc.namaTugas ||
              existingDoc.id,
            after: '(akan dihapus)'
          });
        }
      }

      var fallbackLabel =
        (payload && (payload.namaPemesan || payload.namaSablon || payload.namaProduk || payload.namaKategori || payload.namaStatus || payload.namaExpedisi || payload.namaAsal || payload.namaGroup || payload.namaHelper || payload.namaTugas)) ||
        (existingDoc && (existingDoc.namaPemesan || existingDoc.namaSablon || existingDoc.namaProduk || existingDoc.namaKategori || existingDoc.namaStatus || existingDoc.namaExpedisi || existingDoc.namaAsal || existingDoc.namaGroup || existingDoc.namaHelper || existingDoc.namaTugas)) ||
        collection;

      return {
        opKey: 'op_' + index + '_' + Date.now(),
        selected: valid,
        valid: valid,
        invalidReason: invalidReason,
        type: type,
        collection: collection,
        docId: docId,
        label: String(op.label || '').trim() || fallbackLabel,
        reason: String(op.reason || '').trim(),
        payload: payload,
        existingDoc: existingDoc,
        detailRows: detailRows
      };
    })
    .filter(Boolean);
}

async function callGeminiRaw(endpoint, requestBody, signal) {
  var fetchOpts = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody)
  };
  if (signal) {
    fetchOpts.signal = signal;
  }
  var response = await fetch(endpoint, fetchOpts);

  var json = null;
  try {
    json = await response.json();
  } catch (e) {
    json = null;
  }

  if (!response.ok) {
    var errMsg =
      (json && json.error && json.error.message) ||
      'Permintaan ke Gemini API gagal (HTTP ' + response.status + ').';
    var err = new Error(errMsg);
    err.status = response.status;
    throw err;
  }

  return json;
}

function extractCandidateText(geminiJson) {
  var candidates = geminiJson && Array.isArray(geminiJson.candidates) ? geminiJson.candidates : [];
  if (!candidates.length) {
    var blockReason =
      geminiJson && geminiJson.promptFeedback && geminiJson.promptFeedback.blockReason;
    if (blockReason) {
      throw new Error('Permintaan diblokir oleh filter Gemini: ' + blockReason);
    }
    throw new Error('Gemini tidak mengembalikan respons teks.');
  }
  var parts =
    candidates[0] && candidates[0].content && Array.isArray(candidates[0].content.parts)
      ? candidates[0].content.parts
      : [];
  return parts
    .map(function (p) {
      return p && typeof p.text === 'string' ? p.text : '';
    })
    .join('\n')
    .trim();
}

async function trimAiChangeLogsTo20() {
  var db = getDbOrThrow();
  var snap = await db
    .collection(AI_LOGS_COLLECTION)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();
  if (snap.docs.length <= MAX_AI_LOGS) return;

  var batch = db.batch();
  for (var i = MAX_AI_LOGS; i < snap.docs.length; i++) {
    batch.delete(snap.docs[i].ref);
  }
  await batch.commit();
}

function resizeImageForAi(file, maxDim, quality) {
  var limitDim = Number(maxDim) || 1500;
  var jpegQuality = Number(quality) || 0.85;
  var mimeType;
  try {
    mimeType = validateChatFile(file);
  } catch (err) {
    return Promise.reject(err);
  }

  if (mimeType === 'application/pdf') {
    return readChatFile(file);
  }

  return new Promise(function (resolve) {
    var objectUrl = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      try {
        var w = img.naturalWidth || img.width || 1;
        var h = img.naturalHeight || img.height || 1;
        var maxSide = Math.max(w, h);
        var scale = maxSide > limitDim ? limitDim / maxSide : 1;
        var targetW = Math.max(1, Math.round(w * scale));
        var targetH = Math.max(1, Math.round(h * scale));

        var canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        var ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas 2D tidak tersedia.');
        }
        // Beri latar putih agar film sablon PNG transparan tetap terbaca jelas setelah kompresi JPEG
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        var dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
        var commaIdx = dataUrl.indexOf(',');
        if (commaIdx === -1) {
          throw new Error('Gagal mengonversi gambar ke JPEG.');
        }
        var base64 = dataUrl.slice(commaIdx + 1);
        resolve({
          name: file.name || 'sablon.jpg',
          mimeType: 'image/jpeg',
          size: Math.round((base64.length * 3) / 4),
          originalSize: Number(file.size) || 0,
          width: targetW,
          height: targetH,
          base64: base64
        });
      } catch (convErr) {
        readChatFile(file).then(resolve, function () {
          resolve(null);
        });
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = function () {
      URL.revokeObjectURL(objectUrl);
      readChatFile(file).then(resolve, function () {
        resolve(null);
      });
    };
    img.src = objectUrl;
  }).then(function (res) {
    if (!res) {
      return readChatFile(file);
    }
    return res;
  });
}
export const ZcpAiService = {
  MAX_AI_LOGS: MAX_AI_LOGS,
  MAX_FILE_SIZE_BYTES: MAX_FILE_SIZE_BYTES,
  ALLOWED_MIME_TYPES: ALLOWED_MIME_TYPES,
  readChatFile: readChatFile,
  resizeImageForAi: resizeImageForAi,

  testGeminiConnection: async function (aiConfig) {
    var endpoint = buildGeminiEndpoint(
      aiConfig && aiConfig.geminiApiUrl,
      aiConfig && aiConfig.geminiApiKey
    );
    var json = await callGeminiRaw(endpoint, {
      contents: [
        {
          role: 'user',
          parts: [{ text: 'Balas singkat dengan kata: OK' }]
        }
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 16
      }
    });
    var replyText = extractCandidateText(json);
    return replyText || 'OK';
  },

  sendToGemini: async function (params) {
    var aiConfig = params && params.aiConfig;
    var endpoint = buildGeminiEndpoint(
      aiConfig && aiConfig.geminiApiUrl,
      aiConfig && aiConfig.geminiApiKey
    );
    var userText = String((params && params.userText) || '').trim();
    var attachments = Array.isArray(params && params.attachments) ? params.attachments : [];
    var history = Array.isArray(params && params.history) ? params.history : [];
    var storeContext = (params && params.storeContext) || {};

    var contents = [];
    // Sertakan maks 6 pesan riwayat terakhir agar hemat token namun konteks percakapan terjaga
    history.slice(-6).forEach(function (msg) {
      if (!msg || !msg.text) return;
      contents.push({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: String(msg.text) }]
      });
    });

    var userParts = [];
    attachments.forEach(function (att) {
      if (att && att.base64 && att.mimeType) {
        userParts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.base64
          }
        });
      }
    });
    userParts.push({
      text:
        userText ||
        'Analisis file terlampir dan siapkan perubahan data ZCP STORE jika diperlukan.'
    });
    contents.push({ role: 'user', parts: userParts });

    var systemText = buildSystemInstruction(storeContext);
    var body = {
      systemInstruction: {
        parts: [{ text: systemText }]
      },
      contents: contents,
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json'
      }
    };

    var json;
    var reqSignal = (params && params.signal) || undefined;
    try {
      json = await callGeminiRaw(endpoint, body, reqSignal);
    } catch (err) {
      // Fallback jika custom proxy/endpoint lama menolak responseMimeType
      if (
        err &&
        err.status === 400 &&
        String(err.message || '').toLowerCase().indexOf('responsemimetype') !== -1
      ) {
        delete body.generationConfig.responseMimeType;
        json = await callGeminiRaw(endpoint, body, reqSignal);
      } else {
        throw err;
      }
    }

    var rawText = extractCandidateText(json);
    var parsed = extractJsonFromText(rawText);
    var preparedOps = prepareOperations(parsed.operations, storeContext);

    return {
      reply: String(parsed.reply || '').trim() || 'Berikut rencana perubahan yang disiapkan AI:',
      operations: preparedOps
    };
  },

  executeOperations: async function (params) {
    var db = getDbOrThrow();
    var approvedOps = (Array.isArray(params && params.approvedOps) ? params.approvedOps : []).filter(
      function (op) {
        return op && op.valid !== false;
      }
    );
    if (!approvedOps.length) {
      throw new Error('Tidak ada operasi valid yang dipilih.');
    }

    var rawAttachments = Array.isArray(params && params.attachFiles) ? params.attachFiles : [];
    var shouldAttachFiles = Boolean(params && params.uploadAttachmentsToDrive) && rawAttachments.length > 0;
    var uploadedByFolder = {};

    if (shouldAttachFiles && ZcpDriveService && ZcpDriveConfig && ZcpDriveConfig.isConfigured()) {
      var needsPesananUpload = approvedOps.some(function (op) {
        return op.collection === 'pesanan' && op.type !== 'DELETE';
      });
      var needsSablonUpload = approvedOps.some(function (op) {
        return op.collection === 'sablon' && op.type !== 'DELETE';
      });
      var rawFileObjs = rawAttachments
        .map(function (a) {
          return a && a.file ? a.file : null;
        })
        .filter(Boolean);

      if (rawFileObjs.length) {
        if (needsPesananUpload) {
          uploadedByFolder.pesanan = await ZcpDriveService.uploadMultipleFiles(
            rawFileObjs,
            'pesanan'
          );
        }
        if (needsSablonUpload) {
          uploadedByFolder.sablon = await ZcpDriveService.uploadMultipleFiles(
            rawFileObjs,
            'sablon'
          );
        }
      }
    }

    var ts = ZcpFirebase.serverTimestamp();
    var recordedChanges = [];
    var affectedSablonPesananIds = [];
    var sablonChangesForSync = [];

    for (var i = 0; i < approvedOps.length; i++) {
      var op = approvedOps[i];
      var colRef = db.collection(op.collection);

      if (op.type === 'CREATE') {
        var newRef = colRef.doc();
        var writeDoc = reviveFromLog(op.payload) || {};

        if (op.collection === 'pesanan' && uploadedByFolder.pesanan) {
          writeDoc.fileDesigns = uploadedByFolder.pesanan.slice();
        } else if (op.collection === 'sablon' && uploadedByFolder.sablon) {
          writeDoc.fileSablon = uploadedByFolder.sablon.slice();
        }

        var logAfterCreate = sanitizeForLog(
          Object.assign({}, writeDoc, {
            createdAt: { __zcpTsMs: Date.now() },
            updatedAt: { __zcpTsMs: Date.now() }
          })
        );

        await newRef.set(
          Object.assign({}, writeDoc, {
            createdAt: ts,
            updatedAt: ts
          })
        );

        if (op.collection === 'sablon' && ZcpSablonService) {
          var pIdsC = ZcpSablonService.extractPesananIds(writeDoc.pesananItems);
          affectedSablonPesananIds = affectedSablonPesananIds.concat(pIdsC);
          sablonChangesForSync.push({
            mode: 'upsert',
            doc: Object.assign({ id: newRef.id }, writeDoc)
          });
        }

        recordedChanges.push({
          type: 'CREATE',
          collection: op.collection,
          docId: newRef.id,
          label: op.label,
          beforeData: null,
          afterData: logAfterCreate
        });
      } else if (op.type === 'UPDATE') {
        var updRef = colRef.doc(op.docId);
        var snapU = await updRef.get();
        if (!snapU.exists) {
          throw new Error('Dokumen "' + op.label + '" tidak ditemukan saat akan diperbarui.');
        }
        var beforeRaw = snapU.data() || {};
        var beforeLog = sanitizeForLog(beforeRaw);
        var patchDoc = reviveFromLog(op.payload) || {};

        if (op.collection === 'pesanan' && uploadedByFolder.pesanan) {
          var prevDesigns = Array.isArray(beforeRaw.fileDesigns) ? beforeRaw.fileDesigns : [];
          patchDoc.fileDesigns = prevDesigns.concat(uploadedByFolder.pesanan);
        } else if (op.collection === 'sablon' && uploadedByFolder.sablon) {
          var prevSablonFiles = Array.isArray(beforeRaw.fileSablon) ? beforeRaw.fileSablon : [];
          patchDoc.fileSablon = prevSablonFiles.concat(uploadedByFolder.sablon);
        }

        await updRef.update(Object.assign({}, patchDoc, { updatedAt: ts }));

        var mergedAfter = Object.assign({}, beforeRaw, patchDoc);
        var afterLog = sanitizeForLog(
          Object.assign({}, mergedAfter, {
            updatedAt: { __zcpTsMs: Date.now() }
          })
        );

        if (op.collection === 'sablon' && ZcpSablonService) {
          var oldIds = ZcpSablonService.extractPesananIds(beforeRaw.pesananItems);
          var newIds = ZcpSablonService.extractPesananIds(mergedAfter.pesananItems);
          affectedSablonPesananIds = affectedSablonPesananIds.concat(oldIds, newIds);
          sablonChangesForSync.push({
            mode: 'upsert',
            doc: Object.assign({ id: op.docId }, mergedAfter)
          });
        }

        recordedChanges.push({
          type: 'UPDATE',
          collection: op.collection,
          docId: op.docId,
          label: op.label,
          beforeData: beforeLog,
          afterData: afterLog
        });
      } else if (op.type === 'DELETE') {
        var delRef = colRef.doc(op.docId);
        var snapD = await delRef.get();
        if (!snapD.exists) {
          continue;
        }
        var delRaw = snapD.data() || {};
        var delBeforeLog = sanitizeForLog(delRaw);
        await delRef.delete();

        if (op.collection === 'sablon' && ZcpSablonService) {
          var pIdsD = ZcpSablonService.extractPesananIds(delRaw.pesananItems);
          affectedSablonPesananIds = affectedSablonPesananIds.concat(pIdsD);
          sablonChangesForSync.push({
            mode: 'delete',
            id: op.docId
          });
        }

        recordedChanges.push({
          type: 'DELETE',
          collection: op.collection,
          docId: op.docId,
          label: op.label,
          beforeData: delBeforeLog,
          afterData: null
        });
      }
    }

    if (affectedSablonPesananIds.length && ZcpSablonService) {
      var uniqueIds = Array.from(new Set(affectedSablonPesananIds));
      await ZcpSablonService.syncPesananProgress(
        uniqueIds,
        sablonChangesForSync.length === 1 ? sablonChangesForSync[0] : null
      );
    }

    var actor = getActor();
    var summaryText =
      String((params && params.summary) || '').trim() ||
      recordedChanges
        .map(function (c) {
          return c.type + ' ' + c.collection + ': ' + c.label;
        })
        .join('; ');

    var aiLogRef = await db.collection(AI_LOGS_COLLECTION).add({
      prompt: String((params && params.promptText) || '').slice(0, 600),
      summary: summaryText.slice(0, 500),
      actorUid: actor.uid || '',
      actorName: actor.nama || actor.email || 'Admin',
      actorEmail: actor.email || '',
      actorRole: actor.role || 'admin',
      rolledBack: false,
      rolledBackAt: null,
      rolledBackByName: '',
      changes: recordedChanges,
      createdAt: ts
    });

    await trimAiChangeLogsTo20();

    if (ZcpActivityLogService && recordedChanges.length) {
      await ZcpActivityLogService.logActivity({
        action: recordedChanges.length > 1 ? 'BULK_UPDATE' : recordedChanges[0].type,
        module: 'AI Assistant',
        targetName:
          recordedChanges.length === 1
            ? recordedChanges[0].label
            : recordedChanges.length + ' operasi AI',
        details: summaryText.slice(0, 300)
      });
    }

    return {
      logId: aiLogRef.id,
      count: recordedChanges.length,
      changes: recordedChanges,
      touchedMaster: recordedChanges.some(function (c) {
        return MASTER_COLLECTIONS.indexOf(c.collection) !== -1;
      })
    };
  },

  fetchAiLogs: async function () {
    var db = getDbOrThrow();
    var snap = await db
      .collection(AI_LOGS_COLLECTION)
      .orderBy('createdAt', 'desc')
      .limit(MAX_AI_LOGS)
      .get();

    return snap.docs.map(function (doc) {
      var data = doc.data() || {};
      return {
        id: doc.id,
        prompt: data.prompt || '',
        summary: data.summary || '',
        actorUid: data.actorUid || '',
        actorName: data.actorName || data.actorEmail || 'Admin',
        actorEmail: data.actorEmail || '',
        actorRole: data.actorRole || 'admin',
        rolledBack: Boolean(data.rolledBack),
        rolledBackAt: data.rolledBackAt || null,
        rolledBackByName: data.rolledBackByName || '',
        changes: Array.isArray(data.changes) ? data.changes : [],
        createdAt: data.createdAt || null
      };
    });
  },

  rollbackAiLog: async function (logEntry) {
    var db = getDbOrThrow();
    if (!logEntry || !logEntry.id) {
      throw new Error('Data log AI tidak valid.');
    }

    var logRef = db.collection(AI_LOGS_COLLECTION).doc(logEntry.id);
    var logSnap = await logRef.get();
    if (!logSnap.exists) {
      throw new Error('Log perubahan AI ini sudah tidak tersedia atau terhapus oleh batas 20 log.');
    }
    var freshLog = logSnap.data() || {};
    if (freshLog.rolledBack) {
      throw new Error('Perubahan pada log ini sudah pernah di-rollback.');
    }

    var changes = Array.isArray(freshLog.changes) ? freshLog.changes : [];
    var ts = ZcpFirebase.serverTimestamp();
    var affectedSablonPesananIds = [];
    var sablonChangesForSync = [];

    // Kembalikan perubahan dari urutan paling belakang ke awal
    for (var i = changes.length - 1; i >= 0; i--) {
      var ch = changes[i];
      if (!ch || !ch.collection || !ch.docId) continue;
      if (ALLOWED_COLLECTIONS.indexOf(ch.collection) === -1) continue;

      var targetRef = db.collection(ch.collection).doc(ch.docId);

      if (ch.type === 'CREATE') {
        await targetRef.delete();
        if (ch.collection === 'sablon' && ZcpSablonService) {
          var pIdsDel = ZcpSablonService.extractPesananIds(
            ch.afterData && ch.afterData.pesananItems
          );
          affectedSablonPesananIds = affectedSablonPesananIds.concat(pIdsDel);
          sablonChangesForSync.push({ mode: 'delete', id: ch.docId });
        }
      } else if ((ch.type === 'UPDATE' || ch.type === 'DELETE') && ch.beforeData) {
        var restored = reviveFromLog(ch.beforeData) || {};
        if (!restored.updatedAt) {
          restored.updatedAt = ts;
        }
        if (!restored.createdAt) {
          restored.createdAt = ts;
        }
        await targetRef.set(restored);

        if (ch.collection === 'sablon' && ZcpSablonService) {
          var pIdsBefore = ZcpSablonService.extractPesananIds(restored.pesananItems);
          var pIdsAfter = ZcpSablonService.extractPesananIds(
            ch.afterData && ch.afterData.pesananItems
          );
          affectedSablonPesananIds = affectedSablonPesananIds.concat(pIdsBefore, pIdsAfter);
          sablonChangesForSync.push({
            mode: 'upsert',
            doc: Object.assign({ id: ch.docId }, restored)
          });
        }
      }
    }

    if (affectedSablonPesananIds.length && ZcpSablonService) {
      var uniqueIds = Array.from(new Set(affectedSablonPesananIds));
      await ZcpSablonService.syncPesananProgress(
        uniqueIds,
        sablonChangesForSync.length === 1 ? sablonChangesForSync[0] : null
      );
    }

    var actor = getActor();
    await logRef.update({
      rolledBack: true,
      rolledBackAt: ts,
      rolledBackByUid: actor.uid || '',
      rolledBackByName: actor.nama || actor.email || 'Admin'
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'ROLLBACK',
        module: 'AI Assistant',
        targetName: freshLog.summary || freshLog.prompt || 'Perubahan AI',
        details: 'Rollback ' + changes.length + ' perubahan AI ke kondisi sebelumnya'
      });
    }

    return {
      count: changes.length,
      touchedMaster: changes.some(function (c) {
        return MASTER_COLLECTIONS.indexOf(c.collection) !== -1;
      })
    };
  },

  analyzeSablonAutoFill: async function (params) {
    var aiConfig = params && params.aiConfig;
    var endpoint = buildGeminiEndpoint(
      aiConfig && aiConfig.geminiApiUrl,
      aiConfig && aiConfig.geminiApiKey
    );
    var sablonFiles = Array.isArray(params && params.sablonFiles) ? params.sablonFiles : [];
    var activeOrders = Array.isArray(params && params.activeOrders) ? params.activeOrders : [];
    var designFilesMap = (params && params.designFilesMap) || {};

    if (!sablonFiles.length) {
      throw new Error('Upload minimal 1 file sablon terlebih dahulu.');
    }

    var ordersWithDesignData = [];
    activeOrders.forEach(function (order) {
      if (!order || order.statusSelesai) return;
      var loadedFiles = [];
      (Array.isArray(order.fileDesigns) ? order.fileDesigns : []).forEach(function (fd) {
        var entry = fd && fd.fileId ? designFilesMap[fd.fileId] : null;
        if (entry && entry.base64) {
          loadedFiles.push({
            name: fd.originalName || fd.fileName || entry.fileName || 'design',
            mimeType: entry.mimeType || fd.mimeType || 'image/jpeg',
            base64: entry.base64
          });
        }
      });
      if (loadedFiles.length) {
        ordersWithDesignData.push({
          order: order,
          files: loadedFiles
        });
      }
    });

    if (!ordersWithDesignData.length) {
      throw new Error(
        'Tidak ada pesanan belum selesai yang memiliki file desain terbaca untuk dicocokkan.'
      );
    }

    var parts = [
      {
        text:
          'Berikut adalah FILE SABLON yang diupload oleh user (' +
          sablonFiles.length +
          ' file). Hitung jumlah kemunculan setiap desain/logo pada file sablon ini, lalu cocokkan ke gambar desain pesanan yang belum selesai di bagian berikutnya.'
      }
    ];

    sablonFiles.forEach(function (sf, idx) {
      parts.push({
        text: '[FILE SABLON #' + (idx + 1) + ': ' + (sf.name || 'sablon') + ']'
      });
      parts.push({
        inlineData: {
          mimeType: sf.mimeType || 'image/png',
          data: sf.base64
        }
      });
    });

    parts.push({
      text:
        '=== DAFTAR PESANAN BELUM SELESAI BESERTA FILE DESAINNYA (' +
        ordersWithDesignData.length +
        ' pesanan) ==='
    });

    var orderById = {};
    ordersWithDesignData.forEach(function (entry, idx) {
      var o = entry.order;
      orderById[o.id] = o;
      var itemSummary =
        ZcpPesananService && ZcpPesananService.getOrderProductsSummary
          ? ZcpPesananService.getOrderProductsSummary(o, true)
          : (o.namaProduk || '') + ' (' + (Number(o.jumlahProduk) || 0) + ' pcs)';
      parts.push({
        text:
          'PESANAN #' +
          (idx + 1) +
          ' | pesananId: "' +
          o.id +
          '" | pemesan: "' +
          (o.namaPemesan || '') +
          '" | rincianProduk: "' +
          itemSummary +
          '" | template: "' +
          (o.namaTemplateSisi || '-') +
          '" | targetTotalQty: ' +
          (Number(o.jumlahProduk) || 0) +
          ' pcs | namaSisi wajib: ' +
          JSON.stringify(Array.isArray(o.namaSisi) ? o.namaSisi : []) +
          (o.catatan ? ' | catatan: "' + o.catatan + '"' : '')
      });
      entry.files.forEach(function (df, fIdx) {
        parts.push({
          text:
            '  -> Gambar desain ke-' +
            (fIdx + 1) +
            ' milik pesananId "' +
            o.id +
            '" (' +
            df.name +
            '):'
        });
        parts.push({
          inlineData: {
            mimeType: df.mimeType,
            data: df.base64
          }
        });
      });
    });

    var systemPrompt =
      'Kamu adalah asisten AI vision spesialis produksi konveksi & sablon ZCP STORE.\n' +
      'Tugasmu:\n' +
      '1. Analisa FILE SABLON yang diupload: identifikasi setiap desain/logo yang ada di dalam file sablon dan hitung berapa kali masing-masing desain muncul.\n' +
      '2. Bandingkan secara visual dengan gambar desain milik seluruh pesanan belum selesai yang diberikan.\n' +
      '3. Tentukan desain di file sablon cocok dengan pesananId mana dan sisi (`namaSisi`) mana.\n' +
      '4. Jika satu desain yang sama dipakai untuk beberapa sisi pada 1 pesanan (misalnya Payung 4 sisi desain sama dengan total 20 gambar di file sablon), bagilah total kemunculan desain tersebut ke sisi-sisi terkait pada `sisiQuantities` (misal masing-masing 5), dan jelaskan di `reason`.\n' +
      '5. DILARANG mengarang `pesananId` maupun nama sisi di luar daftar `namaSisi` milik pesanan tersebut. Jika sebuah pesanan tidak cocok dengan gambar sablon, jangan sertakan di `matches`.\n' +
      '6. Jika ada desain pada file sablon yang tidak cocok dengan pesanan manapun, atau mirip dengan lebih dari 1 pesanan sehingga berpotensi ambigu, tulis penjelasannya di `warnings`.\n\n' +
      'WAJIB balas HANYA JSON valid dengan struktur persis:\n' +
      '{\n' +
      '  "summary": "Ringkasan hasil analisa dalam Bahasa Indonesia",\n' +
      '  "warnings": ["Peringatan jika ada desain ambigu/tidak cocok (kosongkan [] jika semua jelas)"],\n' +
      '  "matches": [\n' +
      '    {\n' +
      '      "pesananId": "id_pesanan_persis",\n' +
      '      "sisiQuantities": { "Nama Sisi Persis": 10 },\n' +
      '      "reason": "Alasan singkat pencocokan & hitungan"\n' +
      '    }\n' +
      '  ]\n' +
      '}';

    var body = {
      systemInstruction: {
        parts: [{ text: systemPrompt }]
      },
      contents: [
        {
          role: 'user',
          parts: parts
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        thinkingConfig: {
          thinkingBudget: 0
        }
      }
    };

    var json;
    for (var fbAttempt = 0; fbAttempt < 3; fbAttempt++) {
      try {
        json = await callGeminiRaw(endpoint, body);
        break;
      } catch (err) {
        var lowMsg = String((err && err.message) || '').toLowerCase();
        if (
          err &&
          err.status === 400 &&
          body.generationConfig.thinkingConfig &&
          (lowMsg.indexOf('thinking') !== -1 ||
            lowMsg.indexOf('thinkingbudget') !== -1 ||
            lowMsg.indexOf('thinkingconfig') !== -1)
        ) {
          delete body.generationConfig.thinkingConfig;
          continue;
        }
        if (
          err &&
          err.status === 400 &&
          body.generationConfig.responseMimeType &&
          lowMsg.indexOf('responsemimetype') !== -1
        ) {
          delete body.generationConfig.responseMimeType;
          continue;
        }
        throw err;
      }
    }

    var rawText = extractCandidateText(json);
    var parsed = extractJsonFromText(rawText);

    // Normalisasi hasil agar sisiQuantities selalu persis sesuai namaSisi tiap pesanan
    var mergedByOrder = {};
    var orderedIds = [];
    var rawMatches = Array.isArray(parsed && parsed.matches) ? parsed.matches : [];

    rawMatches.forEach(function (m) {
      if (!m || !m.pesananId) return;
      var pid = String(m.pesananId).trim();
      var order = orderById[pid];
      if (!order) return;

      var validSides = Array.isArray(order.namaSisi) ? order.namaSisi : [];
      var canonMap = {};
      validSides.forEach(function (s) {
        canonMap[String(s).trim().toLowerCase()] = String(s).trim();
      });

      if (!mergedByOrder[pid]) {
        var initQty = {};
        validSides.forEach(function (s) {
          initQty[s] = 0;
        });
        mergedByOrder[pid] = {
          pesananId: pid,
          namaPemesan: order.namaPemesan,
          namaProduk: order.namaProduk,
          sisiQuantities: initQty,
          reasonParts: []
        };
        orderedIds.push(pid);
      }

      var sq = m.sisiQuantities && typeof m.sisiQuantities === 'object' ? m.sisiQuantities : {};
      Object.keys(sq).forEach(function (rawSide) {
        var canon = canonMap[String(rawSide || '').trim().toLowerCase()];
        if (!canon) return;
        var qty = Math.max(0, Math.round(Number(sq[rawSide]) || 0));
        if (qty > 0) {
          mergedByOrder[pid].sisiQuantities[canon] += qty;
        }
      });

      if (m.reason) {
        mergedByOrder[pid].reasonParts.push(String(m.reason).trim());
      }
    });

    var normalizedMatches = orderedIds
      .map(function (pid) {
        var item = mergedByOrder[pid];
        var total = Object.keys(item.sisiQuantities).reduce(function (sum, k) {
          return sum + (Number(item.sisiQuantities[k]) || 0);
        }, 0);
        if (total <= 0) return null;
        return {
          pesananId: item.pesananId,
          namaPemesan: item.namaPemesan,
          namaProduk: item.namaProduk,
          sisiQuantities: item.sisiQuantities,
          totalQty: total,
          reason: item.reasonParts.join('; ')
        };
      })
      .filter(Boolean);

    var warnings = Array.isArray(parsed && parsed.warnings)
      ? parsed.warnings
          .map(function (w) {
            return String(w || '').trim();
          })
          .filter(Boolean)
      : [];

    return {
      summary:
        String((parsed && parsed.summary) || '').trim() ||
        (normalizedMatches.length
          ? 'Berhasil mencocokkan ' + normalizedMatches.length + ' pesanan dari file sablon.'
          : 'Tidak ditemukan desain pesanan yang cocok pada file sablon.'),
      warnings: warnings,
      matches: normalizedMatches
    };
  }
};

export default ZcpAiService;
