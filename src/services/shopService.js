/**
 * Service Katalog Publik Toko Online ZCP STORE
 *
 * Prioritas sumber data:
 * 1. Koleksi publik `storefront_products` & `storefront_categories` (tanpa HPP/metadata internal)
 * 2. Fallback preview admin (`master_produk` & `master_kategori_produk`, di-strip HPP di memori)
 *    hanya jika browser memiliki sesi login admin aktif dan koleksi storefront belum diisi / rules belum di-deploy.
 */
import { ZcpFirebase } from '../firebase-config.js';

var STOREFRONT_PRODUCTS = 'storefront_products';
var STOREFRONT_CATEGORIES = 'storefront_categories';
var MASTER_PRODUCTS = 'master_produk';
var MASTER_CATEGORIES = 'master_kategori_produk';
var CART_STORAGE_KEY = 'zcp_shop_cart_v1';
var CACHE_TTL_MS = 2 * 60 * 1000;

var DEFAULT_WA_NUMBER = '6281234567890'; // Placeholder — ganti dengan nomor WA resmi toko

var memoryCache = {
  data: null,
  loadedAt: 0
};

export function formatRupiah(value) {
  var n = Math.round(Number(value) || 0);
  return 'Rp' + n.toLocaleString('id-ID');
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

function normalizeNum(raw) {
  var n = Number(raw);
  return isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function getTimestampMs(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.toDate === 'function') return ts.toDate().getTime();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (ts instanceof Date) return ts.getTime();
  var n = Number(ts);
  return isFinite(n) ? n : 0;
}

function uniqueStrings(list) {
  var out = [];
  var seen = {};
  (Array.isArray(list) ? list : []).forEach(function (v) {
    var s = String(v || '').trim();
    if (!s) return;
    var key = s.toLowerCase();
    if (!seen[key]) {
      seen[key] = true;
      out.push(s);
    }
  });
  return out;
}

function uniqueUrls(list) {
  var out = [];
  var seen = {};
  (Array.isArray(list) ? list : []).forEach(function (v) {
    var url = normalizeImageUrl(v);
    if (!url || seen[url]) return;
    seen[url] = true;
    out.push(url);
  });
  return out;
}

function hashString(str) {
  var h = 0;
  var s = String(str || '');
  for (var i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

function generateProductDescription(prod) {
  var seed = hashString(prod.id || prod.namaProduk);
  var name = prod.namaProduk || 'Produk ZCP STORE';
  var kategori = prod.namaKategori || 'Apparel & Merchandise';
  var sides = Array.isArray(prod.namaSisi) ? prod.namaSisi : [];
  var variantCount = Array.isArray(prod.variants) ? prod.variants.length : 0;

  var intros = [
    name + ' dari ZCP STORE hadir dengan kualitas produksi rapi dan bahan pilihan yang nyaman dipakai harian maupun untuk kebutuhan komunitas, event, dan merchandise.',
    'Tampil beda dengan ' + name + ' koleksi ' + kategori + ' dari ZCP STORE. Diproduksi dengan standar kontrol kualitas ketat sehingga warna sablon tajam, awet, dan nyaman digunakan sepanjang hari.',
    name + ' dirancang khusus untuk kamu yang mengutamakan kenyamanan, ketahanan bahan, dan hasil finishing yang bersih. Cocok untuk pemakaian pribadi, hadiah, ataupun order jumlah banyak.'
  ];

  var highlights = [
    '• Kualitas sablon presisi, tidak mudah retak dan tahan dicuci berulang kali.',
    '• Material adem, ringan, serta nyaman dipakai untuk aktivitas indoor maupun outdoor.',
    '• Jahitan dan finishing rapi langsung dicek sebelum pengemasan.',
    '• Packing aman sehingga produk tiba dalam kondisi terbaik di alamatmu.'
  ];

  if (sides.length > 0) {
    highlights.unshift('• Mendukung area sablon: ' + sides.join(', ') + '.');
  }
  if (variantCount > 1) {
    highlights.push('• Tersedia ' + variantCount + ' pilihan varian yang bisa dipilih sesuai selera.');
  }

  var catatan = [
    'Catatan: Warna produk di layar dapat sedikit berbeda tergantung pencahayaan dan pengaturan perangkat. Jika stok varian yang kamu cari habis atau ingin pesan custom dalam jumlah banyak, silakan klik tombol Chat WA untuk konsultasi langsung dengan tim ZCP STORE.',
    'Tips Perawatan: Balik produk saat mencuci & menyetrika bagian sablon agar warna tetap awet lebih lama. Hubungi admin lewat Chat WA jika ada pertanyaan seputar ukuran maupun ketersediaan stok.'
  ];

  return {
    intro: intros[seed % intros.length],
    highlights: highlights,
    note: catatan[seed % catatan.length],
    isDummy: true
  };
}

function normalizeVariantGroups(rawGroups) {
  if (!Array.isArray(rawGroups)) return [];
  return rawGroups
    .map(function (g, idx) {
      if (!g || typeof g !== 'object') return null;
      var name = String(g.name || g.namaGroup || '').trim();
      var options = Array.isArray(g.options)
        ? g.options
            .map(function (o) {
              if (!o || typeof o !== 'object') return null;
              var label = String(o.label || o.name || '').trim();
              if (!label) return null;
              return {
                label: label,
                imageUrl: normalizeImageUrl(o.imageUrl || (o.image && o.image.image_url) || ''),
                sisiList: Boolean(g.denganSisi) ? uniqueStrings(o.sisiList) : []
              };
            })
            .filter(Boolean)
        : [];
      if (!name || !options.length) return null;
      return {
        id: String(g.id || '').trim() || 'vg_' + (idx + 1),
        name: name,
        denganSisi: Boolean(g.denganSisi),
        options: options
      };
    })
    .filter(Boolean);
}

function normalizeVariantPricing(priceRaw, promoRaw) {
  var price = normalizeNum(priceRaw);
  var promo = normalizeNum(promoRaw);
  var hasPromo = promo > 0 && (price === 0 || promo < price);
  var effectivePrice = hasPromo ? promo : price;
  var originalPrice = hasPromo && price > promo ? price : 0;
  var discountPercent =
    hasPromo && price > promo ? Math.round(((price - promo) / price) * 100) : 0;
  return {
    price: price,
    promoPrice: promo,
    effectivePrice: effectivePrice,
    originalPrice: originalPrice,
    discountPercent: discountPercent
  };
}

/**
 * Mengubah dokumen Firestore (storefront_products maupun fallback master_produk)
 * menjadi model produk publik yang bersih — tanpa HPP / metadata Shopee internal.
 */
function sanitizeStorefrontProduct(id, raw) {
  var data = raw && typeof raw === 'object' ? raw : {};
  var variantGroups = normalizeVariantGroups(data.variantGroups);
  var rawTemplates = Array.isArray(data.templateSisi) ? data.templateSisi : [];

  var variants = rawTemplates
    .map(function (t, idx) {
      if (!t || typeof t !== 'object') return null;
      var namaTemplate = String(t.namaTemplate || '').trim();
      if (!namaTemplate) return null;
      var pricing = normalizeVariantPricing(
        t.price || data.hargaDefault,
        t.promoPrice || 0
      );
      var attrs = {};
      if (t.variantAttributes && typeof t.variantAttributes === 'object' && !Array.isArray(t.variantAttributes)) {
        Object.keys(t.variantAttributes).forEach(function (k) {
          var ck = String(k || '').trim();
          var cv = String(t.variantAttributes[k] || '').trim();
          if (ck && cv) attrs[ck] = cv;
        });
      }
      var tierValues = Array.isArray(t.tierValues)
        ? t.tierValues.map(function (v) { return String(v || '').trim(); }).filter(Boolean)
        : [];
      return {
        id: String(t.id || '').trim() || 'tpl_' + (idx + 1),
        namaTemplate: namaTemplate,
        denganSisi: Boolean(t.denganSisi),
        sisiList: Boolean(t.denganSisi) ? uniqueStrings(t.sisiList) : [],
        imageUrl: normalizeImageUrl(t.imageUrl),
        variantAttributes: attrs,
        tierValues: tierValues,
        modelSku: String(t.modelSku || '').trim(),
        stock: Math.max(0, Math.round(Number(t.stock) || 0)),
        price: pricing.price,
        promoPrice: pricing.promoPrice,
        effectivePrice: pricing.effectivePrice,
        originalPrice: pricing.originalPrice,
        discountPercent: pricing.discountPercent
      };
    })
    .filter(Boolean);

  var basePricing = normalizeVariantPricing(data.hargaDefault, data.promoPrice);
  var minPrice = 0;
  var maxPrice = 0;
  var minOriginalPrice = 0;
  var maxDiscountPercent = 0;
  var totalStock = 0;

  if (variants.length > 0) {
    var priced = variants.filter(function (v) { return v.effectivePrice > 0; });
    if (priced.length > 0) {
      minPrice = Math.min.apply(null, priced.map(function (v) { return v.effectivePrice; }));
      maxPrice = Math.max.apply(null, priced.map(function (v) { return v.effectivePrice; }));
      var origList = priced
        .filter(function (v) { return v.originalPrice > v.effectivePrice; })
        .map(function (v) { return v.originalPrice; });
      if (origList.length > 0) {
        minOriginalPrice = Math.min.apply(null, origList);
      }
      maxDiscountPercent = Math.max.apply(
        null,
        priced.map(function (v) { return v.discountPercent || 0; })
      );
    } else if (basePricing.effectivePrice > 0) {
      minPrice = basePricing.effectivePrice;
      maxPrice = basePricing.effectivePrice;
      minOriginalPrice = basePricing.originalPrice;
      maxDiscountPercent = basePricing.discountPercent;
    }
    totalStock = variants.reduce(function (sum, v) { return sum + (v.stock || 0); }, 0);
  } else {
    minPrice = basePricing.effectivePrice;
    maxPrice = basePricing.effectivePrice;
    minOriginalPrice = basePricing.originalPrice;
    maxDiscountPercent = basePricing.discountPercent;
    totalStock = 0;
  }

  // Cek apakah semua varian tanpa angka stok (mis. produk custom/made-to-order lama)
  var hasAnyStockValue = variants.some(function (v) { return v.stock > 0; });
  var isMadeToOrder = variants.length === 0 || !hasAnyStockValue;

  var galleryCandidates = [];
  if (data.imageUrl) galleryCandidates.push(data.imageUrl);
  if (Array.isArray(data.images)) {
    data.images.forEach(function (u) { galleryCandidates.push(u); });
  }
  variantGroups.forEach(function (g) {
    (g.options || []).forEach(function (o) {
      if (o.imageUrl) galleryCandidates.push(o.imageUrl);
    });
  });
  variants.forEach(function (v) {
    if (v.imageUrl) galleryCandidates.push(v.imageUrl);
  });
  var images = uniqueUrls(galleryCandidates);

  var namaSisi = Boolean(data.denganSisi) ? uniqueStrings(data.namaSisi) : [];
  if (Boolean(data.denganSisi) && !namaSisi.length) {
    var sideCollect = [];
    variants.forEach(function (v) { sideCollect = sideCollect.concat(v.sisiList || []); });
    namaSisi = uniqueStrings(sideCollect);
  }

  var normalized = {
    id: String(id || '').trim(),
    namaProduk: String(data.namaProduk || 'Produk Tanpa Nama').trim(),
    kategoriId: String(data.kategoriId || '').trim(),
    namaKategori: String(data.namaKategori || '').trim(),
    imageUrl: images[0] || '',
    images: images,
    denganSisi: Boolean(data.denganSisi),
    namaSisi: namaSisi,
    variantGroups: variantGroups,
    variants: variants,
    variantCount: variants.length,
    minPrice: minPrice,
    maxPrice: maxPrice,
    hasPrice: minPrice > 0,
    minOriginalPrice: minOriginalPrice,
    maxDiscountPercent: maxDiscountPercent,
    hasDiscount: maxDiscountPercent > 0,
    totalStock: totalStock,
    inStock: isMadeToOrder ? true : totalStock > 0,
    hasExplicitStock: hasAnyStockValue,
    updatedAtMs: getTimestampMs(data.updatedAt) || getTimestampMs(data.createdAt)
  };

  normalized.description = generateProductDescription(normalized);
  return normalized;
}

function waitForAuthUser(timeoutMs) {
  return new Promise(function (resolve) {
    var auth = ZcpFirebase && ZcpFirebase.getAuth();
    if (!auth) {
      resolve(null);
      return;
    }
    if (auth.currentUser) {
      resolve(auth.currentUser);
      return;
    }
    var settled = false;
    var timer = setTimeout(function () {
      if (!settled) {
        settled = true;
        if (typeof unsub === 'function') unsub();
        resolve(auth.currentUser || null);
      }
    }, timeoutMs || 1500);
    var unsub = auth.onAuthStateChanged(function (user) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        if (typeof unsub === 'function') unsub();
        resolve(user || null);
      }
    });
  });
}

function extractCategories(catSnap, products) {
  var map = {};
  var out = [];

  function pushCat(name, id) {
    var cleanName = String(name || '').trim();
    if (!cleanName) return;
    var key = cleanName.toLowerCase();
    if (map[key]) {
      map[key].count = (map[key].count || 0) + (id === '__from_product__' ? 1 : 0);
      return;
    }
    var entry = {
      id: id && id !== '__from_product__' ? String(id) : key,
      namaKategori: cleanName,
      count: id === '__from_product__' ? 1 : 0
    };
    map[key] = entry;
    out.push(entry);
  }

  if (catSnap && Array.isArray(catSnap.docs)) {
    catSnap.docs.forEach(function (doc) {
      var d = doc.data() || {};
      pushCat(d.namaKategori, doc.id);
    });
  }

  (products || []).forEach(function (p) {
    if (p && p.namaKategori) {
      pushCat(p.namaKategori, '__from_product__');
    }
  });

  // Sort kategori yang punya produk di depan, lalu alfabetis
  out.sort(function (a, b) {
    if (b.count !== a.count) return b.count - a.count;
    return a.namaKategori.localeCompare(b.namaKategori, 'id');
  });

  return out;
}

export async function loadStorefrontCatalog(options) {
  var opts = options && typeof options === 'object' ? options : {};
  var forceRefresh = Boolean(opts.forceRefresh);
  var now = Date.now();

  if (!forceRefresh && memoryCache.data && now - memoryCache.loadedAt < CACHE_TTL_MS) {
    return memoryCache.data;
  }

  var db = ZcpFirebase && ZcpFirebase.getDb();
  if (!db) {
    return {
      products: [],
      categories: [],
      source: 'unconfigured',
      error: 'Konfigurasi Firebase belum ditemukan.'
    };
  }

  var publicPermissionDenied = false;

  // 1. Coba baca koleksi publik storefront_products
  try {
    var pubProdSnap = await db.collection(STOREFRONT_PRODUCTS).get();
    var pubCatSnap = null;
    try {
      pubCatSnap = await db.collection(STOREFRONT_CATEGORIES).get();
    } catch (e) {
      pubCatSnap = null;
    }

    if (pubProdSnap && pubProdSnap.docs && pubProdSnap.docs.length > 0) {
      var products = pubProdSnap.docs.map(function (doc) {
        return sanitizeStorefrontProduct(doc.id, doc.data());
      });
      products.sort(function (a, b) {
        return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
      });
      var result = {
        products: products,
        categories: extractCategories(pubCatSnap, products),
        source: 'storefront',
        error: ''
      };
      memoryCache = { data: result, loadedAt: now };
      return result;
    }
  } catch (err) {
    var code = err && err.code ? String(err.code) : '';
    if (code === 'permission-denied' || code === 'unauthenticated') {
      publicPermissionDenied = true;
    } else {
      console.warn('[Storefront] Gagal baca storefront_products:', err);
    }
  }

  // 2. Fallback preview bila browser sedang login sebagai admin/karyawan aktif
  var authUser = await waitForAuthUser(3500);
  if (authUser) {
    try {
      var masterProdSnap = await db.collection(MASTER_PRODUCTS).get();
      var masterCatSnap = null;
      try {
        masterCatSnap = await db.collection(MASTER_CATEGORIES).get();
      } catch (e) {
        masterCatSnap = null;
      }
      var fallbackProducts = (masterProdSnap.docs || []).map(function (doc) {
        return sanitizeStorefrontProduct(doc.id, doc.data());
      });
      fallbackProducts.sort(function (a, b) {
        return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
      });
      var fallbackResult = {
        products: fallbackProducts,
        categories: extractCategories(masterCatSnap, fallbackProducts),
        source: 'admin_fallback',
        error: ''
      };
      memoryCache = { data: fallbackResult, loadedAt: now };
      return fallbackResult;
    } catch (fbErr) {
      console.warn('[Storefront] Fallback master_produk gagal:', fbErr);
    }
  }

  // 3. Jika belum login & storefront belum di-deploy/disinkronkan
  if (publicPermissionDenied) {
    return {
      products: [],
      categories: [],
      source: 'permission_denied',
      error:
        'Akses publik katalog belum aktif. Deploy firestore.rules terbaru lalu klik "Sinkronkan Katalog Toko" di menu Master Produk Admin (atau login di Admin dulu pada browser ini untuk preview).'
    };
  }

  return {
    products: [],
    categories: [],
    source: 'empty',
    error: ''
  };
}

export function buildVariantKey(productId, variantId) {
  return String(productId || '') + '__' + String(variantId || 'default');
}

export function loadCart() {
  try {
    var raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    var parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

export function saveCart(items) {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(Array.isArray(items) ? items : []));
  } catch (e) {
    // Abaikan jika storage penuh
  }
}

export function addToCartList(currentItems, product, variant, qty) {
  var list = Array.isArray(currentItems) ? currentItems.slice() : [];
  var quantity = Math.max(1, Math.round(Number(qty) || 1));
  var varId = variant && variant.id ? variant.id : 'default';
  var key = buildVariantKey(product.id, varId);
  var unitPrice = variant && variant.effectivePrice > 0
    ? variant.effectivePrice
    : product.minPrice || 0;
  var originalPrice = variant && variant.originalPrice > unitPrice
    ? variant.originalPrice
    : product.minOriginalPrice > unitPrice
      ? product.minOriginalPrice
      : 0;
  var imageUrl = (variant && variant.imageUrl) || product.imageUrl || '';
  var variantLabel = variant && variant.namaTemplate ? variant.namaTemplate : 'Standar';
  var maxStock = variant && variant.stock > 0 ? variant.stock : 999;

  var existingIdx = -1;
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].key === key) {
      existingIdx = i;
      break;
    }
  }

  if (existingIdx !== -1) {
    var updated = Object.assign({}, list[existingIdx]);
    updated.qty = Math.min(maxStock, (Number(updated.qty) || 1) + quantity);
    updated.unitPrice = unitPrice;
    updated.originalPrice = originalPrice;
    list[existingIdx] = updated;
  } else {
    list.unshift({
      key: key,
      productId: product.id,
      namaProduk: product.namaProduk,
      variantId: varId,
      variantLabel: variantLabel,
      imageUrl: imageUrl,
      unitPrice: unitPrice,
      originalPrice: originalPrice,
      qty: Math.min(maxStock, quantity),
      maxStock: maxStock,
      checked: true
    });
  }

  saveCart(list);
  return list;
}

export function buildWhatsappLink(product, variantLabel, qty) {
  var text = 'Halo ZCP STORE, saya tertarik dengan produk: ' + (product ? product.namaProduk : '');
  if (variantLabel) {
    text += '\nVarian: ' + variantLabel;
  }
  if (qty && qty > 1) {
    text += '\nJumlah: ' + qty + ' pcs';
  }
  text += '\nApakah masih tersedia?';
  return 'https://wa.me/' + DEFAULT_WA_NUMBER + '?text=' + encodeURIComponent(text);
}

export const ZcpShopService = {
  formatRupiah: formatRupiah,
  loadStorefrontCatalog: loadStorefrontCatalog,
  loadCart: loadCart,
  saveCart: saveCart,
  addToCartList: addToCartList,
  buildWhatsappLink: buildWhatsappLink
};

export default ZcpShopService;
