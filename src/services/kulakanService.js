/**
 * Service Kulakan / Restock Barang (Hanya Superadmin)
 * Mengagregasi kebutuhan restock dari pesanan "Pesanan Belum Diproses" & "Telah Diproses"
 * berdasarkan grup varian fisik (seluruh grup varian yang BUKAN Sisi ON / denganSisi !== true).
 * Menyimpan riwayat "Sudah Dikulak" ke Firestore (`kulakan_logs`) dengan fallback localStorage.
 */
import { ZcpFirebase } from '../firebase-config.js';
import { ZcpPesananService } from './pesananService.js';
import {
  normalizeText,
  findLinkedMasterProdukForOrderItem,
  normalizeVariantGroups,
  getActiveSisiVariantGroup,
  findMatchingTemplateOnProduk,
  isShopeeOrderShippedOrClosed
} from './shopeeMatchingUtils.js';

var KULAKAN_COLLECTION = 'kulakan_logs';
var LOCAL_STORAGE_KEY = 'zcp_kulakan_logs_v1';
var MAX_ITEMS_PER_LOG_DOC = 400;

function getCurrentActor() {
  try {
    var auth =
      ZcpFirebase && typeof ZcpFirebase.getAuth === 'function' ? ZcpFirebase.getAuth() : null;
    var u = auth && auth.currentUser ? auth.currentUser : null;
    return {
      uid: (u && u.uid) || '',
      name: (u && (u.displayName || u.email)) || 'Superadmin'
    };
  } catch (e) {
    return { uid: '', name: 'Superadmin' };
  }
}

function toMillis(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return isFinite(ts) ? ts : 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.toDate === 'function') return ts.toDate().getTime();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  var parsed = Date.parse(ts);
  return isNaN(parsed) ? 0 : parsed;
}

function isPermissionOrUnavailableError(err) {
  var code = String((err && err.code) || '').toLowerCase();
  var msg = String((err && err.message) || '').toLowerCase();
  return (
    code.indexOf('permission-denied') !== -1 ||
    code.indexOf('unavailable') !== -1 ||
    code.indexOf('failed-precondition') !== -1 ||
    msg.indexOf('permission') !== -1 ||
    msg.indexOf('missing or insufficient') !== -1
  );
}

function readLocalLogs() {
  try {
    var raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    var parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function writeLocalLogs(logs) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(Array.isArray(logs) ? logs : []));
  } catch (e) {
    // Abaikan jika localStorage penuh / diblokir
  }
}

function sortLogsNewestFirst(logs) {
  return (Array.isArray(logs) ? logs.slice() : []).sort(function (a, b) {
    return (Number(b && b.createdAtMs) || 0) - (Number(a && a.createdAtMs) || 0);
  });
}

function mapKulakanLogDoc(doc) {
  var d = doc && typeof doc.data === 'function' ? doc.data() : {};
  var items = Array.isArray(d.items) ? d.items : [];
  var totalQty =
    typeof d.totalQty === 'number'
      ? d.totalQty
      : items.reduce(function (sum, it) {
          return sum + (Number(it && it.qty) || 0);
        }, 0);
  var orderSet = {};
  items.forEach(function (it) {
    if (it && it.orderId) orderSet[it.orderId] = true;
  });
  return {
    id: (doc && doc.id) || '',
    type: String(d.type || 'variant'),
    label: String(d.label || 'Kulakan'),
    note: String(d.note || ''),
    items: items,
    totalQty: totalQty,
    totalItems: items.length,
    totalOrders: typeof d.totalOrders === 'number' ? d.totalOrders : Object.keys(orderSet).length,
    createdByUid: String(d.createdByUid || ''),
    createdByName: String(d.createdByName || 'Superadmin'),
    createdAtMs: toMillis(d.createdAt) || Number(d.createdAtMs) || 0,
    isLocal: false
  };
}

function resolveOrderStatusLabel(order, statusShopeeList) {
  if (!order) return '';
  var direct = String(order.namaStatusShopee || '').trim();
  if (direct) return direct;
  var statusId = String(order.statusShopeeId || '').trim();
  if (statusId && Array.isArray(statusShopeeList)) {
    for (var i = 0; i < statusShopeeList.length; i++) {
      var st = statusShopeeList[i];
      if (st && String(st.id || '').trim() === statusId) {
        return String(st.namaStatus || '').trim();
      }
    }
  }
  return '';
}

/**
 * Mengklasifikasikan pesanan yang boleh dihitung ke Kulakan:
 * HANYA "Pesanan Belum Diproses" ('belum_diproses') dan "Telah Diproses" ('telah_diproses')
 * yang belum selesai dan bukan dikirim/selesai/batal/pengembalian.
 */
export function classifyKulakanOrderStatus(order, statusShopeeList) {
  if (!order || order.statusSelesai === true) return null;

  var resolvedLabel = resolveOrderStatusLabel(order, statusShopeeList);
  var checkOrder =
    resolvedLabel && resolvedLabel !== order.namaStatusShopee
      ? Object.assign({}, order, { namaStatusShopee: resolvedLabel })
      : order;

  if (isShopeeOrderShippedOrClosed(checkOrder)) return null;

  var code = String(order.shopeeOrderStatus || '').toUpperCase().trim();
  var labelLow = String(resolvedLabel || '').toLowerCase().trim();

  if (
    /batal|cancel|dikirim|shipped|selesai|completed|kembali|return|menunggu\s*konfirmasi/i.test(
      labelLow
    )
  ) {
    return null;
  }

  if (
    code === 'READY_TO_SHIP' ||
    /belum\s*di\s*proses|perlu\s*di\s*proses|perlu\s*di\s*kirim/i.test(labelLow)
  ) {
    return 'belum_diproses';
  }

  if (code === 'PROCESSED' || /telah\s*di\s*proses|sudah\s*di\s*proses/i.test(labelLow)) {
    return 'telah_diproses';
  }

  return null;
}

function getStatusDisplayLabel(bucket) {
  if (bucket === 'belum_diproses') return 'Pesanan Belum Diproses';
  if (bucket === 'telah_diproses') return 'Telah Diproses';
  return 'Lainnya';
}

function splitRawVariantSegments(rawStr) {
  return String(rawStr || '')
    .split(',')
    .map(function (s) {
      return String(s || '').trim();
    })
    .filter(Boolean);
}

/**
 * Mengekstrak informasi varian FISIK dari item pesanan.
 * Seluruh grup varian dengan `denganSisi === true` (Sisi ON) diabaikan agar
 * item dengan barang fisik sama (mis. Rompi Hitam L) tergabung menjadi 1 baris.
 */
export function extractPhysicalVariantInfo(orderItem, produkList) {
  var item = orderItem && typeof orderItem === 'object' ? orderItem : {};
  var prod = findLinkedMasterProdukForOrderItem(item, produkList);
  var groups = prod ? normalizeVariantGroups(prod.variantGroups) : [];
  var activeSisiInfo = getActiveSisiVariantGroup(groups);
  var activeSisiGroupNameNorm = activeSisiInfo ? normalizeText(activeSisiInfo.group.name) : '';
  var activeSisiGroupIdx = activeSisiInfo ? activeSisiInfo.index : -1;
  var physicalGroups = groups.filter(function (_, idx) {
    return idx !== activeSisiGroupIdx;
  });

  var matchedTpl = null;
  function getMatchedTpl() {
    if (matchedTpl !== null) return matchedTpl;
    matchedTpl = prod ? findMatchingTemplateOnProduk(item, prod) : false;
    return matchedTpl || null;
  }

  var physicalMap = {};
  var physicalDisplayNames = {};
  var excludedSisiVariant = '';

  function addPhysicalEntry(name, value) {
    var cleanName = String(name || '').trim();
    var cleanVal = String(value || '').trim();
    if (!cleanName || !cleanVal) return;
    var normKey = normalizeText(cleanName);
    if (!normKey) return;
    if (activeSisiGroupNameNorm && normKey === activeSisiGroupNameNorm) {
      if (!excludedSisiVariant) excludedSisiVariant = cleanVal;
      return;
    }
    physicalMap[normKey] = cleanVal;
    if (!physicalDisplayNames[normKey]) {
      physicalDisplayNames[normKey] = cleanName;
    }
  }

  // 1) Utamakan variantAttributes pada orderItem (fallback ke matchedTpl.variantAttributes)
  var rawAttrs =
    item.variantAttributes &&
    typeof item.variantAttributes === 'object' &&
    !Array.isArray(item.variantAttributes) &&
    Object.keys(item.variantAttributes).length > 0
      ? item.variantAttributes
      : null;
  if (!rawAttrs) {
    var tplForAttrs = getMatchedTpl();
    if (
      tplForAttrs &&
      tplForAttrs.variantAttributes &&
      typeof tplForAttrs.variantAttributes === 'object' &&
      !Array.isArray(tplForAttrs.variantAttributes) &&
      Object.keys(tplForAttrs.variantAttributes).length > 0
    ) {
      rawAttrs = tplForAttrs.variantAttributes;
    }
  }

  if (rawAttrs) {
    Object.keys(rawAttrs).forEach(function (k) {
      addPhysicalEntry(k, rawAttrs[k]);
    });
  }

  // 2) Jika masih kosong dan ada variantGroups di master, gunakan tierValues
  if (Object.keys(physicalMap).length === 0 && groups.length > 0) {
    var tiers = Array.isArray(item.tierValues) && item.tierValues.length > 0 ? item.tierValues : null;
    if (!tiers) {
      var tplForTiers = getMatchedTpl();
      if (tplForTiers && Array.isArray(tplForTiers.tierValues) && tplForTiers.tierValues.length > 0) {
        tiers = tplForTiers.tierValues;
      }
    }
    if (tiers) {
      for (var gIdx = 0; gIdx < groups.length; gIdx++) {
        var tierVal = tiers[gIdx] !== undefined ? String(tiers[gIdx] || '').trim() : '';
        if (!tierVal) continue;
        if (gIdx === activeSisiGroupIdx) {
          if (!excludedSisiVariant) excludedSisiVariant = tierVal;
        } else {
          addPhysicalEntry(groups[gIdx].name, tierVal);
        }
      }
    }
  }

  // 3) Fallback dari shopeeModelName / namaTemplateSisi (buang segmen yang cocok ke opsi Sisi ON)
  if (Object.keys(physicalMap).length === 0) {
    var rawModel = String(item.shopeeModelName || item.namaTemplateSisi || '').trim();
    var segs = splitRawVariantSegments(rawModel);
    if (segs.length > 0) {
      var sisiOptSet = {};
      if (activeSisiInfo && Array.isArray(activeSisiInfo.group.options)) {
        activeSisiInfo.group.options.forEach(function (opt) {
          var normOpt = normalizeText(opt && opt.label);
          if (normOpt) sisiOptSet[normOpt] = true;
        });
      }

      var remaining = [];
      segs.forEach(function (seg) {
        var normSeg = normalizeText(seg);
        if (normSeg && sisiOptSet[normSeg]) {
          if (!excludedSisiVariant) excludedSisiVariant = seg;
          return;
        }
        remaining.push(seg);
      });

      if (remaining.length > 0) {
        if (physicalGroups.length > 0 && remaining.length === physicalGroups.length) {
          for (var rIdx = 0; rIdx < physicalGroups.length; rIdx++) {
            addPhysicalEntry(physicalGroups[rIdx].name, remaining[rIdx]);
          }
        } else if (remaining.length === 1 && normalizeText(remaining[0]) === 'default') {
          // Biarkan kosong -> Standar / Tanpa Varian
        } else {
          addPhysicalEntry('Varian', remaining.join(', '));
        }
      }
    }
  }

  // Urutkan atribut fisik: ikuti urutan physicalGroups terlebih dulu, lalu sisa secara alfabet
  var physicalAttributes = [];
  var usedKeys = {};

  physicalGroups.forEach(function (pg) {
    var normPg = normalizeText(pg.name);
    if (normPg && physicalMap[normPg] !== undefined && !usedKeys[normPg]) {
      usedKeys[normPg] = true;
      physicalAttributes.push({
        name: pg.name,
        value: physicalMap[normPg]
      });
    }
  });

  Object.keys(physicalMap)
    .sort()
    .forEach(function (k) {
      if (usedKeys[k]) return;
      usedKeys[k] = true;
      physicalAttributes.push({
        name: physicalDisplayNames[k] || k,
        value: physicalMap[k]
      });
    });

  var variantKey = physicalAttributes.length
    ? physicalAttributes
        .map(function (a) {
          return normalizeText(a.name) + '=' + normalizeText(a.value);
        })
        .join('|')
    : '__default__';
  var variantLabel = physicalAttributes.length
    ? physicalAttributes
        .map(function (a) {
          return a.name + ': ' + a.value;
        })
        .join(' • ')
    : 'Tanpa Varian / Standar';
  var variantShortLabel = physicalAttributes.length
    ? physicalAttributes
        .map(function (a) {
          return a.value;
        })
        .join(' • ')
    : 'Standar';

  var namaProduk = String(item.namaProduk || (prod && prod.namaProduk) || 'Produk Tanpa Nama').trim();
  var productKey = prod && prod.id ? 'prod:' + prod.id : 'name:' + normalizeText(namaProduk);
  var rowKey = productKey + '||' + variantKey;

  var tplForMeta = getMatchedTpl();
  var hppPerPcs = 0;
  if (item.hppPerPcs !== undefined && item.hppPerPcs !== null && Number(item.hppPerPcs) > 0) {
    hppPerPcs = Number(item.hppPerPcs);
  } else if (
    tplForMeta &&
    tplForMeta.hppPerPcs !== undefined &&
    tplForMeta.hppPerPcs !== null &&
    Number(tplForMeta.hppPerPcs) > 0
  ) {
    hppPerPcs = Number(tplForMeta.hppPerPcs);
  } else if (prod && Number(prod.hppDefault) > 0) {
    hppPerPcs = Number(prod.hppDefault);
  }

  // Prioritaskan foto opsi varian fisik (mis. foto warna Hitam/Army), lalu item, template, dan produk
  var matchedVariantOptionImg = '';
  for (var pgIdx = 0; pgIdx < physicalGroups.length; pgIdx++) {
    var physGrp = physicalGroups[pgIdx];
    var physNorm = normalizeText(physGrp.name);
    var selectedValNorm = normalizeText(physicalMap[physNorm]);
    if (!selectedValNorm || !Array.isArray(physGrp.options)) continue;
    for (var oIdx = 0; oIdx < physGrp.options.length; oIdx++) {
      var opt = physGrp.options[oIdx];
      if (opt && normalizeText(opt.label) === selectedValNorm && String(opt.imageUrl || '').trim()) {
        matchedVariantOptionImg = String(opt.imageUrl).trim();
        break;
      }
    }
    if (matchedVariantOptionImg) break;
  }

  var resolvedImageUrl =
    matchedVariantOptionImg ||
    String(item.imageUrl || '').trim() ||
    (tplForMeta && String(tplForMeta.imageUrl || '').trim()) ||
    (prod && String(prod.imageUrl || '').trim()) ||
    '';

  var productImages = [];
  var seenImg = {};
  function pushUniqueImage(url) {
    var u = String(url || '').trim();
    if (!u || seenImg[u]) return;
    seenImg[u] = true;
    productImages.push(u);
  }
  pushUniqueImage(resolvedImageUrl);
  pushUniqueImage(item.imageUrl);
  if (tplForMeta) pushUniqueImage(tplForMeta.imageUrl);
  if (prod) {
    pushUniqueImage(prod.imageUrl);
    if (Array.isArray(prod.images)) {
      prod.images.forEach(pushUniqueImage);
    }
  }

  var resolvedSku =
    String((item && item.modelSku) || '').trim() ||
    (tplForMeta && String(tplForMeta.modelSku || '').trim()) ||
    '';

  return {
    productKey: productKey,
    produkId: (prod && prod.id) || String(item.produkId || '').trim(),
    namaProduk: namaProduk,
    kategoriId: (prod && prod.kategoriId) || String(item.kategoriId || '').trim(),
    namaKategori: (prod && prod.namaKategori) || String(item.namaKategori || '').trim(),
    imageUrl: resolvedImageUrl,
    productImages: productImages,
    modelSku: resolvedSku,
    variantKey: variantKey,
    variantLabel: variantLabel,
    variantShortLabel: variantShortLabel,
    physicalAttributes: physicalAttributes,
    excludedSisiVariant: excludedSisiVariant,
    activeSisiGroupName: activeSisiInfo ? activeSisiInfo.group.name : '',
    rowKey: rowKey,
    hppPerPcs: Math.max(0, Math.round(hppPerPcs))
  };
}

/**
 * Menghitung rekap Kulakan berdasarkan pesanan aktif Belum Diproses & Telah Diproses
 * serta log item yang sudah ditandai dikulak.
 */
export function buildKulakanSummary(
  pesananList,
  produkList,
  statusShopeeList,
  kulakanLogs,
  options
) {
  var orders = Array.isArray(pesananList) ? pesananList : [];
  var products = Array.isArray(produkList) ? produkList : [];
  var statuses = Array.isArray(statusShopeeList) ? statusShopeeList : [];
  var logs = Array.isArray(kulakanLogs) ? kulakanLogs : [];
  var opts = options && typeof options === 'object' ? options : {};

  var statusTab = String(opts.statusTab || 'all').trim();
  var kategoriFilter = String(opts.kategori || '').trim();
  var produkFilter = String(opts.produk || '').trim();
  var searchQuery = String(opts.search || '').trim().toLowerCase();
  var sortBy = String(opts.sortBy || 'qty_desc').trim();

  var markedQtyByItemKey = {};
  logs.forEach(function (log) {
    var items = Array.isArray(log && log.items) ? log.items : [];
    items.forEach(function (it) {
      if (!it || !it.key) return;
      markedQtyByItemKey[it.key] = (markedQtyByItemKey[it.key] || 0) + (Number(it.qty) || 0);
    });
  });

  var statusCounts = {
    belumDiprosesOrders: 0,
    telahDiprosesOrders: 0,
    belumDiprosesPcs: 0,
    telahDiprosesPcs: 0
  };
  var allPendingOrderItems = [];
  var allPendingOrderIdSet = {};
  var allPendingPcs = 0;
  var totalSudahDikulakPcs = 0;

  var productGroupMap = {};
  var orderGroupMap = {};
  var flatRowMap = {};
  var filteredOrderIdSet = {};

  orders.forEach(function (order, orderIdx) {
    var bucket = classifyKulakanOrderStatus(order, statuses);
    if (!bucket) return;

    var orderStatusLabel = resolveOrderStatusLabel(order, statuses) || getStatusDisplayLabel(bucket);
    var orderItems = ZcpPesananService.getOrderProdukItems(order);
    var orderHasPendingItem = false;
    var deadlineDays =
      order && order.tanggalDeadline
        ? ZcpPesananService.getDaysUntilDeadline(order.tanggalDeadline)
        : null;

    orderItems.forEach(function (item, idx) {
      var qty = Math.max(0, Number(item && item.jumlahProduk) || 0);
      if (qty <= 0) return;

      var itemKey = String(order.id || '') + '::' + String((item && item.itemId) || 'idx_' + idx);
      var markedQty = Math.min(qty, Number(markedQtyByItemKey[itemKey]) || 0);
      var remainingQty = Math.max(0, qty - markedQty);
      totalSudahDikulakPcs += markedQty;

      if (remainingQty <= 0) return;

      var info = extractPhysicalVariantInfo(item, products);
      orderHasPendingItem = true;
      allPendingPcs += remainingQty;
      allPendingOrderIdSet[order.id] = true;

      if (bucket === 'belum_diproses') {
        statusCounts.belumDiprosesPcs += remainingQty;
      } else {
        statusCounts.telahDiprosesPcs += remainingQty;
      }

      allPendingOrderItems.push({
        key: itemKey,
        orderId: order.id || '',
        orderSn: String(order.shopeeOrderSn || '').trim(),
        namaPemesan: String(order.namaPemesan || '').trim(),
        statusBucket: bucket,
        namaStatusShopee: orderStatusLabel,
        produkId: info.produkId,
        namaProduk: info.namaProduk,
        variantKey: info.variantKey,
        variantLabel: info.variantLabel,
        qty: remainingQty,
        hppPerPcs: info.hppPerPcs
      });

      // Terapkan filter UI
      if (statusTab !== 'all' && bucket !== statusTab) return;
      if (kategoriFilter) {
        var matchKat =
          info.kategoriId === kategoriFilter ||
          normalizeText(info.namaKategori) === normalizeText(kategoriFilter);
        if (!matchKat) return;
      }
      if (produkFilter) {
        var matchProd =
          info.produkId === produkFilter ||
          info.productKey === produkFilter ||
          normalizeText(info.namaProduk) === normalizeText(produkFilter);
        if (!matchProd) return;
      }
      if (searchQuery) {
        var haystack = [
          info.namaProduk,
          info.namaKategori,
          info.variantLabel,
          info.excludedSisiVariant,
          order.namaPemesan,
          order.shopeeOrderSn,
          order.catatan,
          item && item.modelSku
        ]
          .join(' ')
          .toLowerCase();
        if (haystack.indexOf(searchQuery) === -1) return;
      }

      filteredOrderIdSet[order.id] = true;

      var orderEntry = {
        key: itemKey,
        orderId: order.id || '',
        orderSn: String(order.shopeeOrderSn || '').trim(),
        namaPemesan: String(order.namaPemesan || 'Tanpa Nama').trim(),
        shopeeBuyerUsername: String(order.shopeeBuyerUsername || '').trim(),
        asalPesanan: String(order.namaAsalPesanan || '').trim(),
        namaExpedisi: String(order.namaExpedisi || '').trim(),
        checkoutTimeText:
          ZcpPesananService && typeof ZcpPesananService.formatCheckoutDateTime === 'function'
            ? ZcpPesananService.formatCheckoutDateTime(order)
            : '',
        tanggalMulai: String(order.tanggalMulai || '').trim(),
        statusBucket: bucket,
        namaStatusShopee: orderStatusLabel,
        qty: remainingQty,
        totalOrderItemQty: qty,
        markedQty: markedQty,
        hargaSatuan: Number(item && item.hargaSatuan) || 0,
        totalHargaItem: Number(item && item.totalHargaItem) || 0,
        orderItemCount: orderItems.length,
        tanggalDeadline: String(order.tanggalDeadline || '').trim(),
        deadlineDays: typeof deadlineDays === 'number' && !isNaN(deadlineDays) ? deadlineDays : null,
        catatan: String(order.catatan || '').trim(),
        imageUrl: info.imageUrl,
        files: Array.isArray(order.files) ? order.files : [],
        desainSelesai: Boolean(order.desainSelesai),
        modelSku: info.modelSku || String((item && item.modelSku) || '').trim(),
        hppPerPcs: info.hppPerPcs
      };

      // Tambahkan ke flatRowMap
      if (!flatRowMap[info.rowKey]) {
        flatRowMap[info.rowKey] = {
          rowKey: info.rowKey,
          productKey: info.productKey,
          produkId: info.produkId,
          namaProduk: info.namaProduk,
          kategoriId: info.kategoriId,
          namaKategori: info.namaKategori,
          imageUrl: info.imageUrl,
          productImages: [],
          productImageSet: {},
          variantKey: info.variantKey,
          variantLabel: info.variantLabel,
          variantShortLabel: info.variantShortLabel,
          physicalAttributes: info.physicalAttributes,
          totalQty: 0,
          belumDiprosesQty: 0,
          telahDiprosesQty: 0,
          belumDiprosesOrderSet: {},
          telahDiprosesOrderSet: {},
          skuSet: {},
          notesCount: 0,
          filesCount: 0,
          hppPerPcs: info.hppPerPcs,
          estimasiModal: 0,
          earliestDeadline: '',
          earliestDeadlineDays: null,
          orderIdSet: {},
          orderEntries: []
        };
      }
      var row = flatRowMap[info.rowKey];
      row.totalQty += remainingQty;
      if (bucket === 'belum_diproses') {
        row.belumDiprosesQty += remainingQty;
        row.belumDiprosesOrderSet[order.id] = true;
      } else {
        row.telahDiprosesQty += remainingQty;
        row.telahDiprosesOrderSet[order.id] = true;
      }
      if (!row.imageUrl && info.imageUrl) row.imageUrl = info.imageUrl;
      if (Array.isArray(info.productImages)) {
        info.productImages.forEach(function (imgUrl) {
          if (imgUrl && !row.productImageSet[imgUrl]) {
            row.productImageSet[imgUrl] = true;
            row.productImages.push(imgUrl);
          }
        });
      }
      if (orderEntry.modelSku) row.skuSet[orderEntry.modelSku] = true;
      if (orderEntry.catatan) row.notesCount += 1;
      if (orderEntry.files.length) row.filesCount += orderEntry.files.length;
      if (!row.hppPerPcs && info.hppPerPcs) row.hppPerPcs = info.hppPerPcs;
      row.estimasiModal += remainingQty * (info.hppPerPcs || row.hppPerPcs || 0);
      row.orderIdSet[order.id] = true;
      row.orderEntries.push(orderEntry);
      if (orderEntry.tanggalDeadline) {
        if (!row.earliestDeadline || orderEntry.tanggalDeadline < row.earliestDeadline) {
          row.earliestDeadline = orderEntry.tanggalDeadline;
          row.earliestDeadlineDays = orderEntry.deadlineDays;
        }
      }

      // Tambahkan ke productGroupMap
      if (!productGroupMap[info.productKey]) {
        productGroupMap[info.productKey] = {
          productKey: info.productKey,
          produkId: info.produkId,
          namaProduk: info.namaProduk,
          kategoriId: info.kategoriId,
          namaKategori: info.namaKategori,
          imageUrl: info.imageUrl,
          activeSisiGroupName: info.activeSisiGroupName,
          totalQty: 0,
          estimasiModal: 0,
          earliestDeadline: '',
          earliestDeadlineDays: null,
          orderIdSet: {},
          variants: []
        };
      }
      var pg = productGroupMap[info.productKey];
      if (!pg.imageUrl && info.imageUrl) pg.imageUrl = info.imageUrl;
      if (!pg.activeSisiGroupName && info.activeSisiGroupName) {
        pg.activeSisiGroupName = info.activeSisiGroupName;
      }
      pg.totalQty += remainingQty;
      pg.estimasiModal += remainingQty * (info.hppPerPcs || 0);
      pg.orderIdSet[order.id] = true;
      if (orderEntry.tanggalDeadline) {
        if (!pg.earliestDeadline || orderEntry.tanggalDeadline < pg.earliestDeadline) {
          pg.earliestDeadline = orderEntry.tanggalDeadline;
          pg.earliestDeadlineDays = orderEntry.deadlineDays;
        }
      }

      // Tambahkan ke orderGroupMap (Per Pesanan)
      var orderKey = String(order.id || '') || 'order_' + orderIdx;
      if (!orderGroupMap[orderKey]) {
        orderGroupMap[orderKey] = {
          orderId: order.id || '',
          orderKey: orderKey,
          orderSn: String(order.shopeeOrderSn || '').trim(),
          namaPemesan: String(order.namaPemesan || 'Tanpa Nama').trim(),
          statusBucket: bucket,
          namaStatusShopee: orderStatusLabel,
          earliestDeadline: String(order.tanggalDeadline || '').trim(),
          totalQty: 0,
          rawItemCount: 0,
          itemMap: {},
          allRawEntries: []
        };
      }
      var og = orderGroupMap[orderKey];
      var logEntry = {
        key: itemKey,
        orderId: order.id || '',
        orderSn: String(order.shopeeOrderSn || '').trim(),
        namaPemesan: String(order.namaPemesan || 'Tanpa Nama').trim(),
        namaProduk: info.namaProduk,
        variantLabel: info.variantLabel,
        statusBucket: bucket,
        namaStatusShopee: orderStatusLabel,
        qty: remainingQty
      };
      if (!og.itemMap[info.rowKey]) {
        og.itemMap[info.rowKey] = {
          rowKey: info.rowKey,
          productKey: info.productKey,
          produkId: info.produkId,
          namaProduk: info.namaProduk,
          namaKategori: info.namaKategori,
          imageUrl: info.imageUrl,
          variantKey: info.variantKey,
          variantLabel: info.variantLabel,
          variantShortLabel: info.variantShortLabel,
          physicalAttributes: info.physicalAttributes,
          qty: 0,
          rawEntries: []
        };
      }
      var ogItem = og.itemMap[info.rowKey];
      if (!ogItem.imageUrl && info.imageUrl) ogItem.imageUrl = info.imageUrl;
      ogItem.qty += remainingQty;
      ogItem.rawEntries.push(logEntry);
      og.totalQty += remainingQty;
      og.rawItemCount += 1;
      og.allRawEntries.push(logEntry);
    });

    if (orderHasPendingItem) {
      if (bucket === 'belum_diproses') {
        statusCounts.belumDiprosesOrders += 1;
      } else {
        statusCounts.telahDiprosesOrders += 1;
      }
    }
  });

  // Finalisasi flatRows
  var flatRows = Object.keys(flatRowMap).map(function (k) {
    var r = flatRowMap[k];
    r.orderEntries.sort(function (a, b) {
      var da = a.tanggalDeadline || '9999-12-31';
      var db = b.tanggalDeadline || '9999-12-31';
      if (da !== db) return da < db ? -1 : 1;
      return b.qty - a.qty;
    });
    return {
      rowKey: r.rowKey,
      productKey: r.productKey,
      produkId: r.produkId,
      namaProduk: r.namaProduk,
      kategoriId: r.kategoriId,
      namaKategori: r.namaKategori,
      imageUrl: r.imageUrl,
      productImages: r.productImages,
      variantKey: r.variantKey,
      variantLabel: r.variantLabel,
      variantShortLabel: r.variantShortLabel,
      physicalAttributes: r.physicalAttributes,
      skus: Object.keys(r.skuSet),
      notesCount: r.notesCount,
      filesCount: r.filesCount,
      totalQty: r.totalQty,
      belumDiprosesQty: r.belumDiprosesQty,
      telahDiprosesQty: r.telahDiprosesQty,
      belumDiprosesOrders: Object.keys(r.belumDiprosesOrderSet).length,
      telahDiprosesOrders: Object.keys(r.telahDiprosesOrderSet).length,
      orderCount: Object.keys(r.orderIdSet).length,
      itemCount: r.orderEntries.length,
      hppPerPcs: r.hppPerPcs,
      estimasiModal: r.estimasiModal,
      earliestDeadline: r.earliestDeadline,
      earliestDeadlineDays: r.earliestDeadlineDays,
      orderEntries: r.orderEntries
    };
  });

  function compareDeadline(a, b) {
    var da = a.earliestDeadline || '9999-12-31';
    var db = b.earliestDeadline || '9999-12-31';
    if (da !== db) return da < db ? -1 : 1;
    return b.totalQty - a.totalQty;
  }

  flatRows.forEach(function (row) {
    var pg = productGroupMap[row.productKey];
    if (pg) {
      pg.variants.push(row);
    }
  });

  // Sort variants inside each productGroup & finalize productGroups
  var productGroups = Object.keys(productGroupMap).map(function (k) {
    var pg = productGroupMap[k];
    pg.variants.sort(function (a, b) {
      if (sortBy === 'name_asc') {
        return a.variantLabel.localeCompare(b.variantLabel, 'id');
      }
      if (sortBy === 'deadline_asc') {
        return compareDeadline(a, b);
      }
      if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
      return a.variantLabel.localeCompare(b.variantLabel, 'id');
    });
    return {
      productKey: pg.productKey,
      produkId: pg.produkId,
      namaProduk: pg.namaProduk,
      kategoriId: pg.kategoriId,
      namaKategori: pg.namaKategori,
      imageUrl: pg.imageUrl,
      activeSisiGroupName: pg.activeSisiGroupName,
      totalQty: pg.totalQty,
      variantCount: pg.variants.length,
      orderCount: Object.keys(pg.orderIdSet).length,
      estimasiModal: pg.estimasiModal,
      earliestDeadline: pg.earliestDeadline,
      earliestDeadlineDays: pg.earliestDeadlineDays,
      variants: pg.variants
    };
  });

  // Finalisasi orderGroups (Per Pesanan)
  var orderGroups = Object.keys(orderGroupMap).map(function (k) {
    var og = orderGroupMap[k];
    var items = Object.keys(og.itemMap).map(function (rk) {
      return og.itemMap[rk];
    });
    items.sort(function (a, b) {
      if (sortBy === 'name_asc') {
        var cmpP = a.namaProduk.localeCompare(b.namaProduk, 'id');
        return cmpP !== 0 ? cmpP : a.variantLabel.localeCompare(b.variantLabel, 'id');
      }
      if (b.qty !== a.qty) return b.qty - a.qty;
      return a.namaProduk.localeCompare(b.namaProduk, 'id');
    });
    return {
      orderId: og.orderId,
      orderKey: og.orderKey,
      orderSn: og.orderSn,
      namaPemesan: og.namaPemesan,
      statusBucket: og.statusBucket,
      namaStatusShopee: og.namaStatusShopee,
      earliestDeadline: og.earliestDeadline,
      totalQty: og.totalQty,
      itemCount: items.length,
      rawItemCount: og.rawItemCount,
      items: items,
      allRawEntries: og.allRawEntries
    };
  });

  if (sortBy === 'name_asc') {
    productGroups.sort(function (a, b) {
      return a.namaProduk.localeCompare(b.namaProduk, 'id');
    });
    flatRows.sort(function (a, b) {
      var cmp = a.namaProduk.localeCompare(b.namaProduk, 'id');
      return cmp !== 0 ? cmp : a.variantLabel.localeCompare(b.variantLabel, 'id');
    });
    orderGroups.sort(function (a, b) {
      var cmp = a.namaPemesan.localeCompare(b.namaPemesan, 'id');
      return cmp !== 0 ? cmp : a.orderSn.localeCompare(b.orderSn, 'id');
    });
  } else if (sortBy === 'deadline_asc') {
    productGroups.sort(compareDeadline);
    flatRows.sort(compareDeadline);
    orderGroups.sort(function (a, b) {
      var da = a.earliestDeadline || '9999-12-31';
      var db = b.earliestDeadline || '9999-12-31';
      if (da !== db) return da < db ? -1 : 1;
      return b.totalQty - a.totalQty;
    });
  } else {
    productGroups.sort(function (a, b) {
      if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
      return a.namaProduk.localeCompare(b.namaProduk, 'id');
    });
    flatRows.sort(function (a, b) {
      if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
      return a.namaProduk.localeCompare(b.namaProduk, 'id');
    });
    orderGroups.sort(function (a, b) {
      if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
      return a.namaPemesan.localeCompare(b.namaPemesan, 'id');
    });
  }

  var totalPerluKulakPcs = flatRows.reduce(function (sum, r) {
    return sum + r.totalQty;
  }, 0);
  var estimasiModal = flatRows.reduce(function (sum, r) {
    return sum + r.estimasiModal;
  }, 0);

  return {
    productGroups: productGroups,
    orderGroups: orderGroups,
    flatRows: flatRows,
    allPendingOrderItems: allPendingOrderItems,
    statusCounts: statusCounts,
    totals: {
      totalPerluKulakPcs: totalPerluKulakPcs,
      totalVarianPerluKulak: flatRows.length,
      totalProdukPerluKulak: productGroups.length,
      totalPesananTerkait: Object.keys(filteredOrderIdSet).length,
      totalSudahDikulakPcs: totalSudahDikulakPcs,
      estimasiModal: estimasiModal,
      allPendingPcs: allPendingPcs,
      allPendingOrders: Object.keys(allPendingOrderIdSet).length,
      allPendingItemsCount: allPendingOrderItems.length
    }
  };
}

function chunkArray(arr, size) {
  var out = [];
  var list = Array.isArray(arr) ? arr : [];
  var chunkSize = Math.max(1, size || MAX_ITEMS_PER_LOG_DOC);
  for (var i = 0; i < list.length; i += chunkSize) {
    out.push(list.slice(i, i + chunkSize));
  }
  return out;
}

function sanitizeLogItem(it) {
  return {
    key: String((it && it.key) || ''),
    orderId: String((it && it.orderId) || ''),
    orderSn: String((it && it.orderSn) || ''),
    namaPemesan: String((it && it.namaPemesan) || ''),
    namaProduk: String((it && it.namaProduk) || ''),
    variantLabel: String((it && it.variantLabel) || ''),
    statusBucket: String((it && it.statusBucket) || ''),
    namaStatusShopee: String((it && it.namaStatusShopee) || ''),
    qty: Math.max(0, Number(it && it.qty) || 0)
  };
}

export const ZcpKulakanService = {
  classifyKulakanOrderStatus: classifyKulakanOrderStatus,
  extractPhysicalVariantInfo: extractPhysicalVariantInfo,
  buildKulakanSummary: buildKulakanSummary,

  readLocalLogs: function () {
    return sortLogsNewestFirst(readLocalLogs());
  },

  subscribeKulakanLogs: function (onData, onError) {
    var db = ZcpFirebase && typeof ZcpFirebase.getDb === 'function' ? ZcpFirebase.getDb() : null;
    if (!db) {
      var localOnly = sortLogsNewestFirst(readLocalLogs());
      if (typeof onData === 'function') onData(localOnly, { storageMode: 'local' });
      return function () {};
    }

    var unsub = db
      .collection(KULAKAN_COLLECTION)
      .orderBy('createdAt', 'desc')
      .limit(300)
      .onSnapshot(
        function (snap) {
          var logs = [];
          snap.forEach(function (doc) {
            logs.push(mapKulakanLogDoc(doc));
          });
          if (typeof onData === 'function') onData(logs, { storageMode: 'cloud' });
        },
        function (err) {
          if (isPermissionOrUnavailableError(err)) {
            var fallbackLogs = sortLogsNewestFirst(readLocalLogs());
            if (typeof onData === 'function') onData(fallbackLogs, { storageMode: 'local' });
            return;
          }
          if (typeof onError === 'function') onError(err);
        }
      );

    return unsub;
  },

  markItemsAsKulaked: async function (payload) {
    var data = payload && typeof payload === 'object' ? payload : {};
    var cleanItems = (Array.isArray(data.items) ? data.items : [])
      .map(sanitizeLogItem)
      .filter(function (it) {
        return it.key && it.qty > 0;
      });

    if (!cleanItems.length) {
      throw new Error('Tidak ada item pesanan yang dapat ditandai sudah dikulak.');
    }

    var actor = getCurrentActor();
    var chunks = chunkArray(cleanItems, MAX_ITEMS_PER_LOG_DOC);
    var baseLabel = String(data.label || 'Kulakan').trim();
    var baseType = String(data.type || 'variant').trim();
    var baseNote = String(data.note || '').trim();
    var nowMs = Date.now();
    var db = ZcpFirebase && typeof ZcpFirebase.getDb === 'function' ? ZcpFirebase.getDb() : null;

    var createdIds = [];
    if (db) {
      try {
        for (var i = 0; i < chunks.length; i++) {
          var chunk = chunks[i];
          var totalQty = chunk.reduce(function (sum, it) {
            return sum + it.qty;
          }, 0);
          var orderSet = {};
          chunk.forEach(function (it) {
            if (it.orderId) orderSet[it.orderId] = true;
          });
          var partLabel =
            chunks.length > 1 ? baseLabel + ' (Bagian ' + (i + 1) + '/' + chunks.length + ')' : baseLabel;

          var ref = await db.collection(KULAKAN_COLLECTION).add({
            type: baseType,
            label: partLabel,
            note: baseNote,
            items: chunk,
            totalQty: totalQty,
            totalItems: chunk.length,
            totalOrders: Object.keys(orderSet).length,
            createdByUid: actor.uid,
            createdByName: actor.name,
            createdAtMs: nowMs + i,
            createdAt: ZcpFirebase.serverTimestamp()
          });
          createdIds.push(ref.id);
        }
        return { ids: createdIds, storageMode: 'cloud' };
      } catch (err) {
        if (!isPermissionOrUnavailableError(err)) {
          throw err;
        }
      }
    }

    // Fallback localStorage apabila firestore.rules belum dipublish / offline
    var existing = readLocalLogs();
    for (var j = 0; j < chunks.length; j++) {
      var lChunk = chunks[j];
      var lTotalQty = lChunk.reduce(function (sum, it) {
        return sum + it.qty;
      }, 0);
      var lOrderSet = {};
      lChunk.forEach(function (it) {
        if (it.orderId) lOrderSet[it.orderId] = true;
      });
      var lId = 'local_k_' + nowMs + '_' + j + '_' + Math.floor(Math.random() * 1000);
      var lLabel =
        chunks.length > 1 ? baseLabel + ' (Bagian ' + (j + 1) + '/' + chunks.length + ')' : baseLabel;
      existing.unshift({
        id: lId,
        type: baseType,
        label: lLabel,
        note: baseNote,
        items: lChunk,
        totalQty: lTotalQty,
        totalItems: lChunk.length,
        totalOrders: Object.keys(lOrderSet).length,
        createdByUid: actor.uid,
        createdByName: actor.name,
        createdAtMs: nowMs + j,
        isLocal: true
      });
      createdIds.push(lId);
    }
    writeLocalLogs(existing);
    return { ids: createdIds, storageMode: 'local', localLogs: sortLogsNewestFirst(existing) };
  },

  deleteKulakanLog: async function (logId, isLocalHint) {
    var id = String(logId || '').trim();
    if (!id) throw new Error('ID riwayat kulakan tidak valid.');

    var isLocal = Boolean(isLocalHint) || id.indexOf('local_k_') === 0;
    var db = ZcpFirebase && typeof ZcpFirebase.getDb === 'function' ? ZcpFirebase.getDb() : null;

    if (!isLocal && db) {
      try {
        await db.collection(KULAKAN_COLLECTION).doc(id).delete();
        return { storageMode: 'cloud' };
      } catch (err) {
        if (!isPermissionOrUnavailableError(err)) {
          throw err;
        }
      }
    }

    var next = readLocalLogs().filter(function (l) {
      return l && l.id !== id;
    });
    writeLocalLogs(next);
    return { storageMode: 'local', localLogs: sortLogsNewestFirst(next) };
  }
};

export default ZcpKulakanService;
