/**
 * Service Firestore untuk Master Data Produk (Template Sisi & Grouping), Expedisi, dan Asal Pesanan
 */
import { ZcpFirebase } from '../firebase-config.js';
import { ZcpActivityLogService } from './activityLogService.js';
import {
  normalizeVariantGroups as normalizeVariantGroupsCore,
  getActiveSisiVariantGroup,
  resolveOptionFromVariantGroup
} from './shopeeMatchingUtils.js';

var PRODUK_COLLECTION = 'master_produk';
var STOREFRONT_PRODUK_COLLECTION = 'storefront_products';
var STOREFRONT_KATEGORI_COLLECTION = 'storefront_categories';
var EXPEDISI_COLLECTION = 'master_expedisi';
var ASAL_PESANAN_COLLECTION = 'master_asal_pesanan';
var KATEGORI_PRODUK_COLLECTION = 'master_kategori_produk';
var STATUS_SHOPEE_COLLECTION = 'master_status_shopee';
var GROUP_SABLON_COLLECTION = 'master_group_sablon';
var TUGAS_HELPER_COLLECTION = 'master_tugas_helper';

function getDbOrThrow() {
  var db = ZcpFirebase && ZcpFirebase.getDb();
  if (!db) {
    throw new Error('Firebase belum dikonfigurasi. Lengkapi src/firebase-config.js terlebih dahulu.');
  }
  return db;
}

function normalizeSisiList(rawList) {
  if (!Array.isArray(rawList)) return [];
  var seen = {};
  var cleaned = [];
  for (var i = 0; i < rawList.length; i++) {
    var item = typeof rawList[i] === 'string' ? rawList[i].trim() : '';
    if (!item) continue;
    var lower = item.toLowerCase();
    if (!seen[lower]) {
      seen[lower] = true;
      cleaned.push(item);
    }
  }
  return cleaned;
}

function normalizeStringIdArray(raw) {
  var list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  var seen = {};
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var v = String(list[i] || '').trim();
    if (!v) continue;
    var key = v.toLowerCase();
    if (!seen[key]) {
      seen[key] = true;
      out.push(v);
    }
  }
  return out;
}

function normalizeDeadlineHari(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  var n = parseInt(raw, 10);
  if (!isFinite(n) || n < 1) return null;
  return Math.min(365, n);
}

function normalizeNonNegativeNumber(raw, allowNull) {
  if (allowNull && (raw === null || raw === undefined || raw === '')) {
    return null;
  }
  var n = Number(raw);
  if (!isFinite(n) || n < 0) return allowNull ? null : 0;
  return Math.round(n);
}

function normalizeImageUrl(rawUrl) {
  var s = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!s) return '';
  if (
    s.indexOf('http://') === 0 &&
    (s.indexOf('shopee') !== -1 || s.indexOf('susercontent') !== -1)
  ) {
    return 'https://' + s.slice(7);
  }
  return s;
}

function normalizeImagesArray(rawImages, fallbackImageUrl) {
  var list = Array.isArray(rawImages)
    ? rawImages
    : typeof rawImages === 'string' && rawImages.trim()
      ? [rawImages]
      : [];
  var seen = {};
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var entry = list[i];
    var raw =
      entry && typeof entry === 'object'
        ? entry.imageUrl || entry.image_url || entry.url || ''
        : entry;
    var url = normalizeImageUrl(raw);
    if (!url) continue;
    if (!seen[url]) {
      seen[url] = true;
      out.push(url);
      if (out.length >= 12) break;
    }
  }
  if (!out.length) {
    var fallback = normalizeImageUrl(fallbackImageUrl);
    if (fallback) {
      out.push(fallback);
    }
  }
  return out;
}

function normalizeTierValues(raw) {
  var list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var v = String(list[i] || '').trim();
    if (v) out.push(v);
  }
  return out;
}

function normalizeVariantGroups(rawGroups) {
  return normalizeVariantGroupsCore(rawGroups);
}

function normalizeVariantAttributes(rawAttrs) {
  if (!rawAttrs || typeof rawAttrs !== 'object' || Array.isArray(rawAttrs)) return {};
  var out = {};
  Object.keys(rawAttrs).forEach(function (k) {
    var cleanKey = String(k || '').trim();
    var cleanVal = String(rawAttrs[k] || '').trim();
    if (cleanKey && cleanVal) {
      out[cleanKey] = cleanVal;
    }
  });
  return out;
}

function normalizeTemplateSisiList(rawTemplates, legacyNamaSisi, productDenganSisi, rawVariantGroups) {
  var list = Array.isArray(rawTemplates) ? rawTemplates : [];
  var variantGroups = normalizeVariantGroups(rawVariantGroups);
  var activeSisiInfo = getActiveSisiVariantGroup(variantGroups);
  var prodSisiFlag =
    variantGroups.length > 0
      ? Boolean(activeSisiInfo)
      : typeof productDenganSisi === 'boolean'
        ? productDenganSisi
        : true;
  var result = [];
  for (var i = 0; i < list.length; i++) {
    var tpl = list[i] || {};
    var namaTemplate = String(tpl.namaTemplate || '').trim();
    if (!namaTemplate) continue;

    var cleanAttrs = normalizeVariantAttributes(tpl.variantAttributes);
    var cleanTiers = normalizeTierValues(tpl.tierValues);
    var tplDenganSisi = false;
    var sisiList = [];

    if (variantGroups.length > 0) {
      if (activeSisiInfo) {
        var matchedOpt = resolveOptionFromVariantGroup(
          {
            variantAttributes: cleanAttrs,
            tierValues: cleanTiers,
            namaTemplate: namaTemplate
          },
          activeSisiInfo.group,
          activeSisiInfo.index
        );
        if (matchedOpt) {
          sisiList = normalizeSisiList(matchedOpt.sisiList);
          tplDenganSisi = sisiList.length > 0;
        } else {
          tplDenganSisi = typeof tpl.denganSisi === 'boolean' ? tpl.denganSisi : true;
          sisiList = tplDenganSisi ? normalizeSisiList(tpl.sisiList) : [];
          tplDenganSisi = sisiList.length > 0;
        }
      } else {
        tplDenganSisi = false;
        sisiList = [];
      }
    } else {
      tplDenganSisi = !prodSisiFlag
        ? false
        : typeof tpl.denganSisi === 'boolean'
          ? tpl.denganSisi
          : true;
      sisiList = tplDenganSisi ? normalizeSisiList(tpl.sisiList) : [];
      if (tplDenganSisi && !sisiList.length) continue;
    }

    result.push({
      id: String(tpl.id || '').trim() || 'tpl_' + (i + 1),
      namaTemplate: namaTemplate,
      denganSisi: tplDenganSisi,
      sisiList: sisiList,
      imageUrl: typeof tpl.imageUrl === 'string' ? tpl.imageUrl.trim() : '',
      variantAttributes: cleanAttrs,
      tierValues: cleanTiers,
      modelSku: String(tpl.modelSku || '').trim(),
      price: normalizeNonNegativeNumber(tpl.price, false),
      promoPrice: normalizeNonNegativeNumber(tpl.promoPrice, false),
      stock: normalizeNonNegativeNumber(tpl.stock, false),
      hppPerPcs: normalizeNonNegativeNumber(tpl.hppPerPcs, true),
      shopeeModelIds: normalizeStringIdArray(tpl.shopeeModelIds),
      shopeeKeywords: normalizeStringIdArray(tpl.shopeeKeywords),
      autoCreatedFromShopee: Boolean(tpl.autoCreatedFromShopee)
    });
  }

  if (!result.length && prodSisiFlag && !variantGroups.length) {
    var fallbackSides = normalizeSisiList(legacyNamaSisi);
    if (fallbackSides.length) {
      result.push({
        id: 'tpl_legacy',
        namaTemplate: 'Default',
        denganSisi: true,
        sisiList: fallbackSides,
        imageUrl: '',
        variantAttributes: {},
        tierValues: [],
        modelSku: '',
        price: 0,
        promoPrice: 0,
        stock: 0,
        hppPerPcs: null,
        shopeeModelIds: [],
        shopeeKeywords: [],
        autoCreatedFromShopee: false
      });
    }
  }
  return result;
}

function flattenTemplateSides(templateSisi, rawVariantGroups) {
  var combined = [];
  var variantGroups = normalizeVariantGroups(rawVariantGroups);
  var activeInfo = getActiveSisiVariantGroup(variantGroups);
  if (activeInfo && activeInfo.group && Array.isArray(activeInfo.group.options)) {
    activeInfo.group.options.forEach(function (opt) {
      if (opt && Array.isArray(opt.sisiList)) {
        combined = combined.concat(opt.sisiList);
      }
    });
  }
  (templateSisi || []).forEach(function (tpl) {
    if (tpl && tpl.denganSisi !== false && Array.isArray(tpl.sisiList)) {
      combined = combined.concat(tpl.sisiList);
    }
  });
  return normalizeSisiList(combined);
}

function mapProdukDoc(doc) {
  var data = doc.data() || {};
  var legacySides = Array.isArray(data.namaSisi) ? data.namaSisi : [];
  var variantGroups = normalizeVariantGroups(data.variantGroups);
  var denganSisi =
    variantGroups.length > 0
      ? variantGroups.some(function (g) {
          return Boolean(g && g.denganSisi);
        })
      : typeof data.denganSisi === 'boolean'
        ? data.denganSisi
        : true;
  var images = normalizeImagesArray(data.images, data.imageUrl);
  var imageUrl = images[0] || '';
  var templateSisi = normalizeTemplateSisiList(
    data.templateSisi,
    legacySides,
    denganSisi,
    variantGroups
  );
  var namaSisi = denganSisi ? flattenTemplateSides(templateSisi, variantGroups) : [];
  return {
    id: doc.id,
    namaProduk: data.namaProduk || '',
    kategoriId: data.kategoriId || '',
    namaKategori: data.namaKategori || '',
    imageUrl: imageUrl,
    images: images,
    denganSisi: denganSisi,
    variantGroups: variantGroups,
    hppDefault: normalizeNonNegativeNumber(data.hppDefault, false),
    hargaDefault: normalizeNonNegativeNumber(data.hargaDefault, false),
    promoPrice: normalizeNonNegativeNumber(data.promoPrice, false),
    shopeeItemIds: normalizeStringIdArray(data.shopeeItemIds),
    shopeeKeywords: normalizeStringIdArray(data.shopeeKeywords),
    autoCreatedFromShopee: Boolean(data.autoCreatedFromShopee),
    lastShopeePricePushAt: data.lastShopeePricePushAt || null,
    shopeePricePushCount: normalizeNonNegativeNumber(data.shopeePricePushCount, false),
    templateSisi: templateSisi,
    namaSisi:
      !denganSisi
        ? []
        : namaSisi.length
          ? namaSisi
          : variantGroups.length
            ? []
            : normalizeSisiList(legacySides),
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null
  };
}

function validateProdukPayload(payload) {
  var namaProduk = (payload.namaProduk || '').trim();
  if (!namaProduk) {
    throw new Error('Nama produk wajib diisi.');
  }

  var variantGroups = normalizeVariantGroups(payload.variantGroups);
  if (variantGroups.length > 2) {
    throw new Error('Maksimal 2 grup variasi per produk sesuai format Shopee (Variasi 1 & Variasi 2).');
  }
  var activeSisiInfo = getActiveSisiVariantGroup(variantGroups);
  var denganSisi =
    variantGroups.length > 0
      ? Boolean(activeSisiInfo)
      : typeof payload.denganSisi === 'boolean'
        ? payload.denganSisi
        : true;

  var rawTemplates = Array.isArray(payload.templateSisi) ? payload.templateSisi : [];
  var seenTemplates = {};
  var cleanTemplates = [];

  for (var i = 0; i < rawTemplates.length; i++) {
    var tpl = rawTemplates[i] || {};
    var namaTemplate = String(tpl.namaTemplate || '').trim();
    if (!namaTemplate) {
      throw new Error('Nama varian / template ke-' + (i + 1) + ' wajib diisi.');
    }
    var tplLower = namaTemplate.toLowerCase();
    if (seenTemplates[tplLower]) {
      throw new Error('Nama varian / template "' + namaTemplate + '" tidak boleh duplikat.');
    }
    seenTemplates[tplLower] = true;

    var cleanAttrs = normalizeVariantAttributes(tpl.variantAttributes);
    var cleanTiers = normalizeTierValues(tpl.tierValues);
    var tplDenganSisi = false;
    var sisiList = [];

    if (variantGroups.length > 0) {
      if (activeSisiInfo) {
        var matchedOpt = resolveOptionFromVariantGroup(
          {
            variantAttributes: cleanAttrs,
            tierValues: cleanTiers,
            namaTemplate: namaTemplate
          },
          activeSisiInfo.group,
          activeSisiInfo.index
        );
        if (matchedOpt) {
          sisiList = normalizeSisiList(matchedOpt.sisiList);
          tplDenganSisi = sisiList.length > 0;
        } else {
          tplDenganSisi = typeof tpl.denganSisi === 'boolean' ? tpl.denganSisi : true;
          sisiList = tplDenganSisi ? normalizeSisiList(tpl.sisiList) : [];
          tplDenganSisi = sisiList.length > 0;
        }
      } else {
        tplDenganSisi = false;
        sisiList = [];
      }
    } else {
      tplDenganSisi = !denganSisi
        ? false
        : typeof tpl.denganSisi === 'boolean'
          ? tpl.denganSisi
          : true;
      sisiList = tplDenganSisi ? normalizeSisiList(tpl.sisiList) : [];
      if (tplDenganSisi && !sisiList.length) {
        throw new Error('Template sisi "' + namaTemplate + '" wajib memiliki minimal 1 sisi.');
      }
    }

    cleanTemplates.push({
      id: String(tpl.id || '').trim() || 'tpl_' + Date.now() + '_' + i,
      namaTemplate: namaTemplate,
      denganSisi: tplDenganSisi,
      sisiList: sisiList,
      imageUrl: typeof tpl.imageUrl === 'string' ? tpl.imageUrl.trim() : '',
      variantAttributes: cleanAttrs,
      tierValues: cleanTiers,
      modelSku: String(tpl.modelSku || '').trim(),
      price: normalizeNonNegativeNumber(tpl.price, false),
      promoPrice: normalizeNonNegativeNumber(tpl.promoPrice, false),
      stock: normalizeNonNegativeNumber(tpl.stock, false),
      hppPerPcs: normalizeNonNegativeNumber(tpl.hppPerPcs, true),
      shopeeModelIds: normalizeStringIdArray(tpl.shopeeModelIds),
      shopeeKeywords: normalizeStringIdArray(tpl.shopeeKeywords),
      autoCreatedFromShopee: Boolean(tpl.autoCreatedFromShopee)
    });
  }

  if (cleanTemplates.length > 500) {
    throw new Error('Maksimal 500 varian/template per produk.');
  }

  // Fallback bila pemanggil lama (mis. AI) hanya mengirim namaSisi saat denganSisi === true tanpa variantGroups
  if (denganSisi && !cleanTemplates.length && !variantGroups.length) {
    var legacySides = normalizeSisiList(payload.namaSisi);
    if (!legacySides.length) {
      throw new Error('Minimal harus ada 1 template sisi beserta sisinya.');
    }
    cleanTemplates.push({
      id: 'tpl_' + Date.now(),
      namaTemplate: 'Default',
      denganSisi: true,
      sisiList: legacySides,
      imageUrl: '',
      variantAttributes: {},
      tierValues: [],
      modelSku: '',
      price: 0,
      stock: 0,
      hppPerPcs: null,
      shopeeModelIds: [],
      shopeeKeywords: [],
      autoCreatedFromShopee: false
    });
  }

  var namaSisi = denganSisi ? flattenTemplateSides(cleanTemplates, variantGroups) : [];
  if (namaSisi.length > 500) {
    throw new Error('Total sisi unik maksimal 500 per produk.');
  }

  var images = normalizeImagesArray(payload.images, payload.imageUrl);
  var imageUrl = images[0] || '';

  return {
    namaProduk: namaProduk,
    kategoriId: String(payload.kategoriId || '').trim(),
    namaKategori: String(payload.namaKategori || '').trim(),
    imageUrl: imageUrl,
    images: images,
    denganSisi: denganSisi,
    variantGroups: variantGroups,
    hppDefault: normalizeNonNegativeNumber(payload.hppDefault, false),
    hargaDefault: normalizeNonNegativeNumber(payload.hargaDefault, false),
    promoPrice: normalizeNonNegativeNumber(payload.promoPrice, false),
    shopeeItemIds: normalizeStringIdArray(payload.shopeeItemIds),
    shopeeKeywords: normalizeStringIdArray(payload.shopeeKeywords),
    autoCreatedFromShopee: Boolean(payload.autoCreatedFromShopee),
    templateSisi: cleanTemplates,
    namaSisi: namaSisi
  };
}

function getMasterTimestampMs(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.toDate === 'function') return ts.toDate().getTime();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (ts instanceof Date) return ts.getTime();
  var n = Number(ts);
  return isNaN(n) ? 0 : n;
}

async function execMasterServerQuery(q) {
  try {
    return await q.get({ source: 'server' });
  } catch (err) {
    var code = err && err.code ? String(err.code) : '';
    if (
      code === 'failed-precondition' ||
      code === 'permission-denied' ||
      code === 'unauthenticated'
    ) {
      throw err;
    }
    return await q.get();
  }
}

function matchesProdukSearch(prod, searchLower) {
  if (!searchLower) return true;
  if (!prod) return false;
  var parts = [
    prod.namaProduk,
    prod.namaKategori,
    (prod.shopeeItemIds || []).join(' '),
    (prod.shopeeKeywords || []).join(' '),
    (prod.namaSisi || []).join(' ')
  ];
  (prod.variantGroups || []).forEach(function (g) {
    if (!g) return;
    parts.push(g.name);
    (g.options || []).forEach(function (o) {
      if (!o) return;
      parts.push(o.label);
      if (Array.isArray(o.sisiList)) parts.push(o.sisiList.join(' '));
    });
  });
  (prod.templateSisi || []).forEach(function (t) {
    if (!t) return;
    parts.push(t.namaTemplate);
    parts.push(t.modelSku);
    if (Array.isArray(t.sisiList)) parts.push(t.sisiList.join(' '));
  });
  var hay = parts.filter(Boolean).join(' ').toLowerCase();
  return hay.indexOf(searchLower) !== -1;
}

function sliceEntriesAfterCursor(entries, startAfterDoc) {
  if (!startAfterDoc || !Array.isArray(entries)) return entries || [];
  var cursorId = String(startAfterDoc.id || '').trim();
  if (!cursorId) return entries;
  for (var i = 0; i < entries.length; i++) {
    if (entries[i] && entries[i].doc && String(entries[i].doc.id || '') === cursorId) {
      return entries.slice(i + 1);
    }
  }
  return entries;
}

function formatDate(timestamp) {
  if (!timestamp) return 'Baru saja';
  var date = null;
  if (typeof timestamp.toDate === 'function') {
    date = timestamp.toDate();
  } else if (timestamp instanceof Date) {
    date = timestamp;
  } else {
    return '-';
  }
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}
function buildStorefrontProductPayload(prod) {
  var src = prod && typeof prod === 'object' ? prod : {};
  var rawVariantGroups = Array.isArray(src.variantGroups) ? src.variantGroups : [];
  var variantGroups = rawVariantGroups
    .map(function (g, idx) {
      if (!g || typeof g !== 'object') return null;
      var opts = Array.isArray(g.options)
        ? g.options
            .map(function (o) {
              if (!o || typeof o !== 'object') return null;
              var label = String(o.label || '').trim();
              if (!label) return null;
              return {
                label: label,
                imageUrl: normalizeImageUrl(o.imageUrl),
                sisiList: Boolean(g.denganSisi) ? normalizeSisiList(o.sisiList) : []
              };
            })
            .filter(Boolean)
        : [];
      var name = String(g.name || '').trim();
      if (!name || !opts.length) return null;
      return {
        id: String(g.id || '').trim() || 'vg_' + (idx + 1),
        name: name,
        denganSisi: Boolean(g.denganSisi),
        options: opts
      };
    })
    .filter(Boolean);

  var rawTemplates = Array.isArray(src.templateSisi) ? src.templateSisi : [];
  var templateSisi = rawTemplates
    .map(function (t, idx) {
      if (!t || typeof t !== 'object') return null;
      var namaTemplate = String(t.namaTemplate || '').trim();
      if (!namaTemplate) return null;
      return {
        id: String(t.id || '').trim() || 'tpl_' + (idx + 1),
        namaTemplate: namaTemplate,
        denganSisi: Boolean(t.denganSisi),
        sisiList: Boolean(t.denganSisi) ? normalizeSisiList(t.sisiList) : [],
        imageUrl: normalizeImageUrl(t.imageUrl),
        variantAttributes: normalizeVariantAttributes(t.variantAttributes),
        tierValues: normalizeTierValues(t.tierValues),
        modelSku: String(t.modelSku || '').trim(),
        price: normalizeNonNegativeNumber(t.price, false),
        promoPrice: normalizeNonNegativeNumber(t.promoPrice, false),
        stock: normalizeNonNegativeNumber(t.stock, false)
      };
    })
    .filter(Boolean);

  var images = normalizeImagesArray(src.images, src.imageUrl);
  var imageUrl = images[0] || '';

  return {
    namaProduk: String(src.namaProduk || '').trim(),
    kategoriId: String(src.kategoriId || '').trim(),
    namaKategori: String(src.namaKategori || '').trim(),
    imageUrl: imageUrl,
    images: images,
    denganSisi: Boolean(src.denganSisi),
    variantGroups: variantGroups,
    hargaDefault: normalizeNonNegativeNumber(src.hargaDefault, false),
    promoPrice: normalizeNonNegativeNumber(src.promoPrice, false),
    templateSisi: templateSisi,
    namaSisi: Boolean(src.denganSisi) ? normalizeSisiList(src.namaSisi) : [],
    updatedAt: ZcpFirebase.serverTimestamp()
  };
}

async function safeSyncProductToStorefront(id, rawData) {
  try {
    if (!id) return;
    var db = ZcpFirebase && ZcpFirebase.getDb();
    if (!db) return;
    var pubPayload = buildStorefrontProductPayload(rawData);
    await db.collection(STOREFRONT_PRODUK_COLLECTION).doc(String(id)).set(pubPayload, { merge: true });
  } catch (err) {
    // Best-effort agar CRUD admin tidak gagal bila rules storefront belum di-deploy
    console.warn('[Storefront] Gagal auto-sync produk ke storefront_products:', err && err.message ? err.message : err);
  }
}

async function safeDeleteStorefrontProduct(id) {
  try {
    if (!id) return;
    var db = ZcpFirebase && ZcpFirebase.getDb();
    if (!db) return;
    await db.collection(STOREFRONT_PRODUK_COLLECTION).doc(String(id)).delete();
  } catch (err) {
    console.warn('[Storefront] Gagal hapus produk dari storefront_products:', err && err.message ? err.message : err);
  }
}

export const ZcpMasterService = {
  formatDate: formatDate,
  buildStorefrontProductPayload: buildStorefrontProductPayload,
  syncProductToStorefront: safeSyncProductToStorefront,
  deleteStorefrontProduct: safeDeleteStorefrontProduct,
  syncAllToStorefront: async function () {
    var db = getDbOrThrow();
    var prodSnap = await db.collection(PRODUK_COLLECTION).get();
    var katSnap = await db.collection(KATEGORI_PRODUK_COLLECTION).get();

    var ops = [];
    prodSnap.docs.forEach(function (doc) {
      var mapped = mapProdukDoc(doc);
      ops.push({
        ref: db.collection(STOREFRONT_PRODUK_COLLECTION).doc(doc.id),
        data: buildStorefrontProductPayload(mapped)
      });
    });

    var katCount = 0;
    katSnap.docs.forEach(function (doc) {
      var data = doc.data() || {};
      var namaKategori = String(data.namaKategori || '').trim();
      if (!namaKategori) return;
      katCount++;
      ops.push({
        ref: db.collection(STOREFRONT_KATEGORI_COLLECTION).doc(doc.id),
        data: {
          namaKategori: namaKategori,
          updatedAt: ZcpFirebase.serverTimestamp()
        }
      });
    });

    var BATCH_LIMIT = 400;
    for (var i = 0; i < ops.length; i += BATCH_LIMIT) {
      var batch = db.batch();
      var chunk = ops.slice(i, i + BATCH_LIMIT);
      for (var j = 0; j < chunk.length; j++) {
        batch.set(chunk[j].ref, chunk[j].data);
      }
      await batch.commit();
    }

    return {
      produkCount: prodSnap.docs.length,
      kategoriCount: katCount
    };
  },
  normalizeSisiList: normalizeSisiList,
  normalizeImagesArray: normalizeImagesArray,
  normalizeTemplateSisiList: normalizeTemplateSisiList,
  normalizeVariantGroups: normalizeVariantGroups,
  getActiveSisiVariantGroup: getActiveSisiVariantGroup,
  flattenTemplateSides: flattenTemplateSides,
  validateProdukPayload: validateProdukPayload,

  queryProdukPageServer: async function (filters, options) {
    var db = getDbOrThrow();
    var fIn = filters && typeof filters === 'object' ? filters : {};
    var opts = options && typeof options === 'object' ? options : {};
    var pageSize = Math.max(1, parseInt(opts.pageSize || opts.limitCount, 10) || 10);
    var startAfterDoc = opts.startAfterDoc || null;
    var search = String(fIn.search || '').trim();
    var searchLower = search.toLowerCase();
    var kategori = String(fIn.kategori || '').trim();

    var isSearch = Boolean(searchLower);
    var fetchLimit = isSearch
      ? Math.min(Math.max(pageSize * 8, 80), 150)
      : pageSize + 1;
    var fallbackCap = Math.min(Math.max(pageSize * 5, 50), 100);

    var rawEntries = [];
    var usedFallback = false;

    try {
      var q = db.collection(PRODUK_COLLECTION);
      if (kategori) {
        q = q.where('namaKategori', '==', kategori);
      }
      q = q.orderBy('createdAt', 'desc');
      if (startAfterDoc) {
        q = q.startAfter(startAfterDoc);
      }
      q = q.limit(fetchLimit);
      var snap = await execMasterServerQuery(q);
      rawEntries = (snap && snap.docs ? snap.docs : []).map(function (doc) {
        return { doc: doc, data: mapProdukDoc(doc) };
      });
    } catch (err) {
      var code = err && err.code ? String(err.code) : '';
      if (code !== 'failed-precondition') {
        throw err;
      }
      usedFallback = true;
      var fbQ = db.collection(PRODUK_COLLECTION);
      if (kategori) {
        fbQ = fbQ.where('namaKategori', '==', kategori);
      }
      fbQ = fbQ.limit(isSearch ? Math.max(fallbackCap, 120) : fallbackCap);
      var fbSnap = await execMasterServerQuery(fbQ);
      var fbEntries = (fbSnap && fbSnap.docs ? fbSnap.docs : []).map(function (doc) {
        return { doc: doc, data: mapProdukDoc(doc) };
      });
      fbEntries.sort(function (a, b) {
        var diff =
          getMasterTimestampMs(b.data && b.data.createdAt) -
          getMasterTimestampMs(a.data && a.data.createdAt);
        if (diff !== 0) return diff;
        var idA = String((a.data && a.data.id) || '');
        var idB = String((b.data && b.data.id) || '');
        return idA < idB ? -1 : idA > idB ? 1 : 0;
      });
      rawEntries = sliceEntriesAfterCursor(fbEntries, startAfterDoc);
    }

    var totalFetched = rawEntries.length;
    var matchedEntries = isSearch
      ? rawEntries.filter(function (entry) {
          return matchesProdukSearch(entry.data, searchLower);
        })
      : rawEntries;

    var hasMore =
      matchedEntries.length > pageSize ||
      (isSearch && !usedFallback && totalFetched >= fetchLimit && matchedEntries.length >= pageSize);
    var pageEntries = matchedEntries.slice(0, pageSize);
    var items = pageEntries.map(function (e) {
      return e.data;
    });
    var firstDoc = pageEntries.length ? pageEntries[0].doc : null;
    var lastDoc = pageEntries.length ? pageEntries[pageEntries.length - 1].doc : null;

    var queryMode = usedFallback
      ? 'server_fallback_no_orderby'
      : isSearch
        ? 'server_bounded_search'
        : kategori
          ? 'server_kategori_cursor'
          : 'server_cursor';

    return {
      items: items,
      hasMore: hasMore,
      lastDoc: lastDoc,
      firstDoc: firstDoc,
      totalFetched: totalFetched,
      serverQueried: true,
      queryMode: queryMode
    };
  },

  fetchProduk: async function () {
    var db = getDbOrThrow();
    var snapshot = await db.collection(PRODUK_COLLECTION).orderBy('createdAt', 'desc').get();
    return snapshot.docs.map(mapProdukDoc);
  },

  fetchExpedisi: async function () {
    var db = getDbOrThrow();
    var snapshot = await db.collection(EXPEDISI_COLLECTION).orderBy('createdAt', 'desc').get();
    return snapshot.docs.map(function (doc) {
      var data = doc.data() || {};
      return {
        id: doc.id,
        namaExpedisi: data.namaExpedisi || '',
        createdAt: data.createdAt || null,
        updatedAt: data.updatedAt || null
      };
    });
  },

  fetchAsalPesanan: async function () {
    var db = getDbOrThrow();
    var snapshot = await db.collection(ASAL_PESANAN_COLLECTION).orderBy('createdAt', 'desc').get();
    return snapshot.docs.map(function (doc) {
      var data = doc.data() || {};
      return {
        id: doc.id,
        namaAsal: data.namaAsal || '',
        createdAt: data.createdAt || null,
        updatedAt: data.updatedAt || null
      };
    });
  },

  fetchKategoriProduk: async function () {
    var db = getDbOrThrow();
    var snapshot = await db.collection(KATEGORI_PRODUK_COLLECTION).orderBy('createdAt', 'desc').get();
    return snapshot.docs.map(function (doc) {
      var data = doc.data() || {};
      return {
        id: doc.id,
        namaKategori: data.namaKategori || '',
        deadlineHari: normalizeDeadlineHari(data.deadlineHari),
        createdAt: data.createdAt || null,
        updatedAt: data.updatedAt || null
      };
    });
  },

  fetchStatusShopee: async function () {
    var db = getDbOrThrow();
    var snapshot = await db.collection(STATUS_SHOPEE_COLLECTION).orderBy('createdAt', 'desc').get();
    return snapshot.docs.map(function (doc) {
      var data = doc.data() || {};
      return {
        id: doc.id,
        namaStatus: data.namaStatus || '',
        createdAt: data.createdAt || null,
        updatedAt: data.updatedAt || null
      };
    });
  },

  subscribeProduk: function (onData, onError) {
    var db = getDbOrThrow();
    return db
      .collection(PRODUK_COLLECTION)
      .orderBy('createdAt', 'desc')
      .onSnapshot(
        function (snapshot) {
          onData(snapshot.docs.map(mapProdukDoc));
        },
        function (error) {
          if (typeof onError === 'function') {
            onError(error);
          }
        }
      );
  },

  addProduk: async function (payload) {
    var db = getDbOrThrow();
    var clean = validateProdukPayload(payload);

    var res = await db.collection(PRODUK_COLLECTION).add({
      namaProduk: clean.namaProduk,
      kategoriId: clean.kategoriId,
      namaKategori: clean.namaKategori,
      imageUrl: clean.imageUrl,
      images: clean.images,
      denganSisi: clean.denganSisi,
      variantGroups: clean.variantGroups,
      hppDefault: clean.hppDefault,
      hargaDefault: clean.hargaDefault,
      promoPrice: clean.promoPrice,
      shopeeItemIds: clean.shopeeItemIds,
      shopeeKeywords: clean.shopeeKeywords,
      autoCreatedFromShopee: clean.autoCreatedFromShopee,
      templateSisi: clean.templateSisi,
      namaSisi: clean.namaSisi,
      createdAt: ZcpFirebase.serverTimestamp(),
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (res && res.id) {
      await safeSyncProductToStorefront(res.id, clean);
    }

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'CREATE',
        module: 'Master Produk',
        targetName: clean.namaProduk,
        details:
          (clean.namaKategori ? 'Kategori: ' + clean.namaKategori + ' • ' : '') +
          clean.templateSisi.length +
          ' template sisi (' +
          clean.templateSisi
            .map(function (t) {
              return t.namaTemplate;
            })
            .join(', ') +
          ')'
      });
    }
    return res;
  },

  updateProduk: async function (id, payload) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID produk tidak valid.');
    }
    var clean = validateProdukPayload(payload);

    await db.collection(PRODUK_COLLECTION).doc(id).update({
      namaProduk: clean.namaProduk,
      kategoriId: clean.kategoriId,
      namaKategori: clean.namaKategori,
      imageUrl: clean.imageUrl,
      images: clean.images,
      denganSisi: clean.denganSisi,
      variantGroups: clean.variantGroups,
      hppDefault: clean.hppDefault,
      hargaDefault: clean.hargaDefault,
      promoPrice: clean.promoPrice,
      shopeeItemIds: clean.shopeeItemIds,
      shopeeKeywords: clean.shopeeKeywords,
      autoCreatedFromShopee: clean.autoCreatedFromShopee,
      templateSisi: clean.templateSisi,
      namaSisi: clean.namaSisi,
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    await safeSyncProductToStorefront(id, clean);

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Master Produk',
        targetName: clean.namaProduk,
        details:
          (clean.namaKategori ? 'Kategori: ' + clean.namaKategori + ' • ' : '') +
          clean.templateSisi.length +
          ' template sisi (' +
          clean.templateSisi
            .map(function (t) {
              return t.namaTemplate;
            })
            .join(', ') +
          ')'
      });
    }
  },

  updateProdukPrices: async function (id, patch) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID produk tidak valid.');
    }
    var src = patch && typeof patch === 'object' ? patch : {};
    var updateFields = {
      updatedAt: ZcpFirebase.serverTimestamp()
    };

    if (Array.isArray(src.templateSisi)) {
      updateFields.templateSisi = src.templateSisi.map(function (tpl, idx) {
        var t = tpl || {};
        return Object.assign({}, t, {
          id: String(t.id || '').trim() || 'tpl_' + (idx + 1),
          price: normalizeNonNegativeNumber(t.price, false),
          promoPrice: normalizeNonNegativeNumber(t.promoPrice, false),
          stock: normalizeNonNegativeNumber(t.stock, false)
        });
      });
    }
    if (src.hargaDefault !== undefined && isFinite(Number(src.hargaDefault))) {
      updateFields.hargaDefault = normalizeNonNegativeNumber(src.hargaDefault, false);
    }
    if (src.promoPrice !== undefined && isFinite(Number(src.promoPrice))) {
      updateFields.promoPrice = normalizeNonNegativeNumber(src.promoPrice, false);
    }
    if (src.markShopeePricePushed === true) {
      updateFields.lastShopeePricePushAt = ZcpFirebase.serverTimestamp();
      updateFields.shopeePricePushCount = Math.max(
        1,
        normalizeNonNegativeNumber(src.prevPushCount, false) + 1
      );
    }

    await db.collection(PRODUK_COLLECTION).doc(id).update(updateFields);

    try {
      var updatedDoc = await db.collection(PRODUK_COLLECTION).doc(id).get();
      if (updatedDoc && updatedDoc.exists) {
        await safeSyncProductToStorefront(id, mapProdukDoc(updatedDoc));
      }
    } catch (syncErr) {
      console.warn('[Storefront] Gagal sync harga produk:', syncErr && syncErr.message ? syncErr.message : syncErr);
    }

    if (ZcpActivityLogService && !src.skipLog) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Harga Shopee',
        targetName: String(src.namaProduk || id),
        details: String(src.logDetails || 'Memperbarui harga produk Shopee')
      });
    }
  },

  deleteProduk: async function (id, targetName) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID produk tidak valid.');
    }
    await db.collection(PRODUK_COLLECTION).doc(id).delete();
    await safeDeleteStorefrontProduct(id);

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'DELETE',
        module: 'Master Produk',
        targetName: targetName || id,
        details: 'Menghapus master produk'
      });
    }
  },

  deleteAllProduk: async function () {
    var db = getDbOrThrow();
    var actor =
      (ZcpActivityLogService && ZcpActivityLogService.getCurrentActor()) || {};
    if (actor.role !== 'superadmin') {
      throw new Error('Hanya Superadmin yang dapat menghapus seluruh data Master Produk.');
    }

    var snap = await db.collection(PRODUK_COLLECTION).get();
    var docs = snap.docs || [];
    var total = docs.length;
    var CHUNK_SIZE = 400;

    for (var i = 0; i < total; i += CHUNK_SIZE) {
      var chunk = docs.slice(i, i + CHUNK_SIZE);
      var batch = db.batch();
      for (var j = 0; j < chunk.length; j++) {
        batch.delete(chunk[j].ref);
      }
      await batch.commit();
    }

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'DELETE',
        module: 'Master Produk',
        targetName: 'Semua Master Produk',
        details: 'Menghapus seluruh ' + total + ' data master produk dari database'
      });
    }

    return { deletedCount: total };
  },

  subscribeExpedisi: function (onData, onError) {
    var db = getDbOrThrow();
    return db
      .collection(EXPEDISI_COLLECTION)
      .orderBy('createdAt', 'desc')
      .onSnapshot(
        function (snapshot) {
          var list = snapshot.docs.map(function (doc) {
            var data = doc.data() || {};
            return {
              id: doc.id,
              namaExpedisi: data.namaExpedisi || '',
              createdAt: data.createdAt || null,
              updatedAt: data.updatedAt || null
            };
          });
          onData(list);
        },
        function (error) {
          if (typeof onError === 'function') {
            onError(error);
          }
        }
      );
  },

  addExpedisi: async function (payload) {
    var db = getDbOrThrow();
    var namaExpedisi = (payload.namaExpedisi || '').trim();
    if (!namaExpedisi) {
      throw new Error('Nama expedisi wajib diisi.');
    }

    var res = await db.collection(EXPEDISI_COLLECTION).add({
      namaExpedisi: namaExpedisi,
      createdAt: ZcpFirebase.serverTimestamp(),
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'CREATE',
        module: 'Master Expedisi',
        targetName: namaExpedisi,
        details: 'Menambahkan expedisi baru'
      });
    }
    return res;
  },

  updateExpedisi: async function (id, payload) {
    var db = getDbOrThrow();
    var namaExpedisi = (payload.namaExpedisi || '').trim();
    if (!id) {
      throw new Error('ID expedisi tidak valid.');
    }
    if (!namaExpedisi) {
      throw new Error('Nama expedisi wajib diisi.');
    }

    await db.collection(EXPEDISI_COLLECTION).doc(id).update({
      namaExpedisi: namaExpedisi,
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Master Expedisi',
        targetName: namaExpedisi,
        details: 'Memperbarui nama expedisi'
      });
    }
  },

  deleteExpedisi: async function (id, targetName) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID expedisi tidak valid.');
    }
    await db.collection(EXPEDISI_COLLECTION).doc(id).delete();

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'DELETE',
        module: 'Master Expedisi',
        targetName: targetName || id,
        details: 'Menghapus master expedisi'
      });
    }
  },

  addAsalPesanan: async function (payload) {
    var db = getDbOrThrow();
    var namaAsal = (payload.namaAsal || '').trim();
    if (!namaAsal) {
      throw new Error('Nama asal pesanan wajib diisi.');
    }

    var res = await db.collection(ASAL_PESANAN_COLLECTION).add({
      namaAsal: namaAsal,
      createdAt: ZcpFirebase.serverTimestamp(),
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'CREATE',
        module: 'Master Asal Pesanan',
        targetName: namaAsal,
        details: 'Menambahkan asal pesanan baru'
      });
    }
    return res;
  },

  updateAsalPesanan: async function (id, payload) {
    var db = getDbOrThrow();
    var namaAsal = (payload.namaAsal || '').trim();
    if (!id) {
      throw new Error('ID asal pesanan tidak valid.');
    }
    if (!namaAsal) {
      throw new Error('Nama asal pesanan wajib diisi.');
    }

    await db.collection(ASAL_PESANAN_COLLECTION).doc(id).update({
      namaAsal: namaAsal,
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Master Asal Pesanan',
        targetName: namaAsal,
        details: 'Memperbarui nama asal pesanan'
      });
    }
  },

  deleteAsalPesanan: async function (id, targetName) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID asal pesanan tidak valid.');
    }
    await db.collection(ASAL_PESANAN_COLLECTION).doc(id).delete();

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'DELETE',
        module: 'Master Asal Pesanan',
        targetName: targetName || id,
        details: 'Menghapus master asal pesanan'
      });
    }
  },

  addKategoriProduk: async function (payload) {
    var db = getDbOrThrow();
    var namaKategori = (payload.namaKategori || '').trim();
    if (!namaKategori) {
      throw new Error('Nama kategori produk wajib diisi.');
    }
    var deadlineHari = normalizeDeadlineHari(payload.deadlineHari);

    var res = await db.collection(KATEGORI_PRODUK_COLLECTION).add({
      namaKategori: namaKategori,
      deadlineHari: deadlineHari,
      createdAt: ZcpFirebase.serverTimestamp(),
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'CREATE',
        module: 'Master Kategori Produk',
        targetName: namaKategori,
        details:
          'Menambahkan kategori produk baru (Deadline: ' +
          (deadlineHari ? deadlineHari + ' hari' : '7 hari default') +
          ')'
      });
    }
    return res;
  },

  updateKategoriProduk: async function (id, payload) {
    var db = getDbOrThrow();
    var namaKategori = (payload.namaKategori || '').trim();
    if (!id) {
      throw new Error('ID kategori produk tidak valid.');
    }
    if (!namaKategori) {
      throw new Error('Nama kategori produk wajib diisi.');
    }
    var deadlineHari = normalizeDeadlineHari(payload.deadlineHari);

    await db.collection(KATEGORI_PRODUK_COLLECTION).doc(id).update({
      namaKategori: namaKategori,
      deadlineHari: deadlineHari,
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Master Kategori Produk',
        targetName: namaKategori,
        details:
          'Memperbarui kategori produk (Deadline: ' +
          (deadlineHari ? deadlineHari + ' hari' : '7 hari default') +
          ')'
      });
    }
  },

  deleteKategoriProduk: async function (id, targetName) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID kategori produk tidak valid.');
    }
    await db.collection(KATEGORI_PRODUK_COLLECTION).doc(id).delete();

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'DELETE',
        module: 'Master Kategori Produk',
        targetName: targetName || id,
        details: 'Menghapus master kategori produk'
      });
    }
  },

  addStatusShopee: async function (payload) {
    var db = getDbOrThrow();
    var namaStatus = (payload.namaStatus || '').trim();
    if (!namaStatus) {
      throw new Error('Nama status pesanan Shopee wajib diisi.');
    }

    var res = await db.collection(STATUS_SHOPEE_COLLECTION).add({
      namaStatus: namaStatus,
      createdAt: ZcpFirebase.serverTimestamp(),
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'CREATE',
        module: 'Master Status Pesanan Shopee',
        targetName: namaStatus,
        details: 'Menambahkan status pesanan Shopee baru'
      });
    }
    return res;
  },

  updateStatusShopee: async function (id, payload) {
    var db = getDbOrThrow();
    var namaStatus = (payload.namaStatus || '').trim();
    if (!id) {
      throw new Error('ID status pesanan Shopee tidak valid.');
    }
    if (!namaStatus) {
      throw new Error('Nama status pesanan Shopee wajib diisi.');
    }

    await db.collection(STATUS_SHOPEE_COLLECTION).doc(id).update({
      namaStatus: namaStatus,
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Master Status Pesanan Shopee',
        targetName: namaStatus,
        details: 'Memperbarui nama status pesanan Shopee'
      });
    }
  },

  deleteStatusShopee: async function (id, targetName) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID status pesanan Shopee tidak valid.');
    }
    await db.collection(STATUS_SHOPEE_COLLECTION).doc(id).delete();

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'DELETE',
        module: 'Master Status Pesanan Shopee',
        targetName: targetName || id,
        details: 'Menghapus master status pesanan Shopee'
      });
    }
  },

  fetchGroupSablon: async function () {
    var db = getDbOrThrow();
    var snap = await db.collection(GROUP_SABLON_COLLECTION).orderBy('createdAt', 'desc').get();
    return snap.docs.map(function (doc) {
      var data = doc.data() || {};
      var rawIds = Array.isArray(data.pesananIds) ? data.pesananIds : [];
      var seen = {};
      var pesananIds = [];
      for (var i = 0; i < rawIds.length; i++) {
        var pid = String(rawIds[i] || '').trim();
        if (pid && !seen[pid]) {
          seen[pid] = true;
          pesananIds.push(pid);
        }
      }
      return {
        id: doc.id,
        namaGroup: data.namaGroup || '',
        pesananIds: pesananIds,
        catatan: data.catatan || '',
        createdAt: data.createdAt || null,
        updatedAt: data.updatedAt || null
      };
    });
  },

  addGroupSablon: async function (payload) {
    var db = getDbOrThrow();
    var namaGroup = (payload && payload.namaGroup ? String(payload.namaGroup) : '').trim();
    if (!namaGroup) {
      throw new Error('Nama group sablon wajib diisi.');
    }
    var rawIds = payload && Array.isArray(payload.pesananIds) ? payload.pesananIds : [];
    var seen = {};
    var pesananIds = [];
    for (var i = 0; i < rawIds.length; i++) {
      var pid = String(rawIds[i] || '').trim();
      if (pid && !seen[pid]) {
        seen[pid] = true;
        pesananIds.push(pid);
      }
    }
    var catatan = (payload && payload.catatan ? String(payload.catatan) : '').trim();

    var res = await db.collection(GROUP_SABLON_COLLECTION).add({
      namaGroup: namaGroup,
      pesananIds: pesananIds,
      catatan: catatan,
      createdAt: ZcpFirebase.serverTimestamp(),
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'CREATE',
        module: 'Master Group Sablon',
        targetName: namaGroup,
        details: 'Membuat group sablon baru (' + pesananIds.length + ' pesanan)'
      });
    }
    return res;
  },

  updateGroupSablon: async function (id, payload) {
    var db = getDbOrThrow();
    var namaGroup = (payload && payload.namaGroup ? String(payload.namaGroup) : '').trim();
    if (!id) {
      throw new Error('ID group sablon tidak valid.');
    }
    if (!namaGroup) {
      throw new Error('Nama group sablon wajib diisi.');
    }
    var rawIds = payload && Array.isArray(payload.pesananIds) ? payload.pesananIds : [];
    var seen = {};
    var pesananIds = [];
    for (var i = 0; i < rawIds.length; i++) {
      var pid = String(rawIds[i] || '').trim();
      if (pid && !seen[pid]) {
        seen[pid] = true;
        pesananIds.push(pid);
      }
    }
    var catatan = (payload && payload.catatan ? String(payload.catatan) : '').trim();

    await db.collection(GROUP_SABLON_COLLECTION).doc(id).update({
      namaGroup: namaGroup,
      pesananIds: pesananIds,
      catatan: catatan,
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Master Group Sablon',
        targetName: namaGroup,
        details: 'Memperbarui group sablon (' + pesananIds.length + ' pesanan)'
      });
    }
  },

  setPesananMembershipInGroups: async function (pesananId, targetGroupIds, allGroups) {
    var db = getDbOrThrow();
    var cleanPid = String(pesananId || '').trim();
    if (!cleanPid) {
      throw new Error('ID pesanan tidak valid.');
    }
    var targetMap = {};
    (Array.isArray(targetGroupIds) ? targetGroupIds : []).forEach(function (gid) {
      var cleanGid = String(gid || '').trim();
      if (cleanGid) targetMap[cleanGid] = true;
    });

    var groups = Array.isArray(allGroups) ? allGroups : [];
    var batch = db.batch();
    var changedCount = 0;

    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      if (!g || !g.id) continue;
      var currentIds = Array.isArray(g.pesananIds) ? g.pesananIds : [];
      var currentlyIn = currentIds.indexOf(cleanPid) !== -1;
      var shouldBeIn = Boolean(targetMap[g.id]);
      if (currentlyIn === shouldBeIn) continue;

      var nextIds = shouldBeIn
        ? currentIds.concat([cleanPid])
        : currentIds.filter(function (id) {
            return id !== cleanPid;
          });
      batch.update(db.collection(GROUP_SABLON_COLLECTION).doc(g.id), {
        pesananIds: nextIds,
        updatedAt: ZcpFirebase.serverTimestamp()
      });
      changedCount++;
    }

    if (changedCount > 0) {
      await batch.commit();
    }
    return changedCount;
  },

  deleteGroupSablon: async function (id, targetName) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID group sablon tidak valid.');
    }
    await db.collection(GROUP_SABLON_COLLECTION).doc(id).delete();

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'DELETE',
        module: 'Master Group Sablon',
        targetName: targetName || id,
        details: 'Menghapus master group sablon'
      });
    }
  },

  fetchTugasHelper: async function () {
    var db = getDbOrThrow();
    var snap = await db.collection(TUGAS_HELPER_COLLECTION).orderBy('createdAt', 'desc').get();
    return snap.docs.map(function (doc) {
      var data = doc.data() || {};
      var bayaran = Math.max(0, Math.round(Number(data.bayaran) || 0));
      return {
        id: doc.id,
        namaTugas: data.namaTugas || '',
        bayaran: bayaran,
        catatan: data.catatan || '',
        createdAt: data.createdAt || null,
        updatedAt: data.updatedAt || null
      };
    });
  },

  addTugasHelper: async function (payload) {
    var db = getDbOrThrow();
    var namaTugas = (payload && payload.namaTugas ? String(payload.namaTugas) : '').trim();
    if (!namaTugas) {
      throw new Error('Nama tugas helper wajib diisi.');
    }
    var rawBayaran = Number(payload && payload.bayaran);
    if (!isFinite(rawBayaran) || rawBayaran < 0) {
      throw new Error('Nominal bayaran tugas helper harus angka >= 0.');
    }
    var bayaran = Math.round(rawBayaran);
    var catatan = (payload && payload.catatan ? String(payload.catatan) : '').trim();

    var res = await db.collection(TUGAS_HELPER_COLLECTION).add({
      namaTugas: namaTugas,
      bayaran: bayaran,
      catatan: catatan,
      createdAt: ZcpFirebase.serverTimestamp(),
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'CREATE',
        module: 'Master Tugas Helper',
        targetName: namaTugas,
        details: 'Bayaran: Rp ' + bayaran.toLocaleString('id-ID')
      });
    }
    return res;
  },

  updateTugasHelper: async function (id, payload) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID tugas helper tidak valid.');
    }
    var namaTugas = (payload && payload.namaTugas ? String(payload.namaTugas) : '').trim();
    if (!namaTugas) {
      throw new Error('Nama tugas helper wajib diisi.');
    }
    var rawBayaran = Number(payload && payload.bayaran);
    if (!isFinite(rawBayaran) || rawBayaran < 0) {
      throw new Error('Nominal bayaran tugas helper harus angka >= 0.');
    }
    var bayaran = Math.round(rawBayaran);
    var catatan = (payload && payload.catatan ? String(payload.catatan) : '').trim();

    await db.collection(TUGAS_HELPER_COLLECTION).doc(id).update({
      namaTugas: namaTugas,
      bayaran: bayaran,
      catatan: catatan,
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Master Tugas Helper',
        targetName: namaTugas,
        details: 'Bayaran: Rp ' + bayaran.toLocaleString('id-ID')
      });
    }
  },

  deleteTugasHelper: async function (id, targetName) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID tugas helper tidak valid.');
    }
    await db.collection(TUGAS_HELPER_COLLECTION).doc(id).delete();

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'DELETE',
        module: 'Master Tugas Helper',
        targetName: targetName || id,
        details: 'Menghapus master tugas helper'
      });
    }
  }
};

export default ZcpMasterService;
