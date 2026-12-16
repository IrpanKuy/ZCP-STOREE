/**
 * Service Firestore untuk Manajemen Sablon & Sinkronisasi Progres Operasional
 */
import { ZcpFirebase } from '../firebase-config.js';
import { ZcpActivityLogService } from './activityLogService.js';
import { ZcpPesananService } from './pesananService.js';

var SABLON_COLLECTION = 'sablon';
var PESANAN_COLLECTION = 'pesanan';
var latestSablonList = [];
var sablonListHydrated = false;
var sablonListHasMore = false;

function getDbOrThrow() {
  var db = ZcpFirebase && ZcpFirebase.getDb();
  if (!db) {
    throw new Error('Firebase belum dikonfigurasi. Lengkapi src/firebase-config.js terlebih dahulu.');
  }
  return db;
}

function extractPesananIds(pesananItems) {
  var seen = {};
  var ids = [];
  if (!Array.isArray(pesananItems)) return ids;
  for (var i = 0; i < pesananItems.length; i++) {
    var pid = pesananItems[i] && pesananItems[i].pesananId ? String(pesananItems[i].pesananId).trim() : '';
    if (pid && !seen[pid]) {
      seen[pid] = true;
      ids.push(pid);
    }
  }
  return ids;
}

function unionIds(listA, listB) {
  var seen = {};
  var result = [];
  [listA || [], listB || []].forEach(function (arr) {
    for (var i = 0; i < arr.length; i++) {
      var id = arr[i];
      if (id && !seen[id]) {
        seen[id] = true;
        result.push(id);
      }
    }
  });
  return result;
}

function normalizeChecks(rawChecks, count) {
  var arr = [];
  for (var i = 0; i < count; i++) {
    arr.push(Boolean(Array.isArray(rawChecks) && rawChecks[i]));
  }
  return arr;
}

function normalizeCheckMeta(rawMeta, checks) {
  var arr = [];
  for (var i = 0; i < checks.length; i++) {
    var item = Array.isArray(rawMeta) ? rawMeta[i] : null;
    if (checks[i] && item && typeof item === 'object') {
      arr.push({
        uid: String(item.uid || ''),
        nama: String(item.nama || ''),
        checkedAt: String(item.checkedAt || '')
      });
    } else {
      arr.push(null);
    }
  }
  return arr;
}

function countChecked(data) {
  if (!data) return 0;
  var count = Math.max(1, parseInt(data.jumlahPerulangan, 10) || 1);
  if (Array.isArray(data.perulanganChecks) && data.perulanganChecks.length > 0) {
    var checks = normalizeChecks(data.perulanganChecks, count);
    var checked = checks.filter(Boolean).length;
    if (checked > 0) return checked;
  }
  return data.statusSelesai ? count : 0;
}

function computePrintCountsFromSablonList(list) {
  var printCountsByOrder = {};
  (Array.isArray(list) ? list : []).forEach(function (data) {
    var checkedMult = countChecked(data);
    if (checkedMult <= 0) return;
    var items = Array.isArray(data.pesananItems) ? data.pesananItems : [];
    var seenInSablon = {};
    items.forEach(function (item) {
      var pid = item && item.pesananId ? String(item.pesananId).trim() : '';
      if (!pid || seenInSablon[pid]) return;
      seenInSablon[pid] = true;
      printCountsByOrder[pid] = (printCountsByOrder[pid] || 0) + checkedMult;
    });
  });
  return printCountsByOrder;
}

function roundQty(num) {
  var n = Number(num) || 0;
  return Math.round(n * 100) / 100;
}

function buildOrderSablonSlots(order) {
  if (
    ZcpPesananService &&
    typeof ZcpPesananService.getOrderSideTargets === 'function'
  ) {
    var targets = ZcpPesananService.getOrderSideTargets(order);
    if (targets.length) {
      return targets.map(function (t) {
        return {
          key: t.progressKey,
          label: t.progressKey,
          targetQty: t.targetQty,
          isGroup: false,
          namaGrouping: '',
          sides: [t.progressKey]
        };
      });
    }
  }

  var orderSides = Array.isArray(order && order.namaSisi) ? order.namaSisi : [];
  var seen = {};
  var slots = [];

  orderSides.forEach(function (side) {
    var clean = String(side || '').trim();
    var lower = clean.toLowerCase();
    if (!clean || seen[lower]) return;
    seen[lower] = true;
    slots.push({
      key: clean,
      label: clean,
      targetQty: Number(order && order.jumlahProduk) || 0,
      isGroup: false,
      namaGrouping: '',
      sides: [clean]
    });
  });

  return slots;
}

function expandItemToSideTotals(item, multiplier) {
  var result = {};
  if (!item || typeof item !== 'object') return result;
  var mult = Number(multiplier);
  if (!isFinite(mult) || mult <= 0) return result;

  var sq =
    item.sisiQuantities && typeof item.sisiQuantities === 'object' ? item.sisiQuantities : {};
  var slotMap = item.sisiSlotMap && typeof item.sisiSlotMap === 'object' ? item.sisiSlotMap : {};

  Object.keys(sq).forEach(function (slotKey) {
    var rawQty = Number(sq[slotKey]) || 0;
    if (rawQty <= 0) return;

    var memberSides =
      Array.isArray(slotMap[slotKey]) && slotMap[slotKey].length ? slotMap[slotKey] : [slotKey];
    var totalForSlot = rawQty * mult;
    var perSide = totalForSlot / memberSides.length;

    memberSides.forEach(function (sideName) {
      var cleanSide = String(sideName || '').trim();
      if (!cleanSide) return;
      result[cleanSide] = roundQty((result[cleanSide] || 0) + perSide);
    });
  });

  return result;
}

function validateAndNormalizePayload(payload) {
  var namaSablon = (payload.namaSablon || '').trim();
  if (!namaSablon) {
    throw new Error('Nama sablon wajib diisi.');
  }

  var jumlahPerulangan = parseInt(payload.jumlahPerulangan, 10);
  if (!jumlahPerulangan || jumlahPerulangan < 1 || jumlahPerulangan > 20) {
    throw new Error('Jumlah perulangan harus antara 1 sampai 20.');
  }

  var rawItems = Array.isArray(payload.pesananItems) ? payload.pesananItems : [];
  var seenPesanan = {};
  var cleanItems = [];

  for (var i = 0; i < rawItems.length; i++) {
    var item = rawItems[i] || {};
    var pid = String(item.pesananId || '').trim();
    if (!pid) continue;
    if (seenPesanan[pid]) {
      throw new Error('Pesanan "' + (item.namaPemesan || pid) + '" dipilih lebih dari sekali.');
    }
    seenPesanan[pid] = true;

    cleanItems.push({
      pesananId: pid,
      namaPemesan: String(item.namaPemesan || '').trim(),
      namaProduk: String(item.namaProduk || '').trim(),
      jumlahProduk: Number(item.jumlahProduk) || 0,
      sisiQuantities: {},
      sisiSlotMap: {}
    });
  }

  return {
    namaSablon: namaSablon,
    hanyaCatatSablon: cleanItems.length === 0,
    pesananItems: cleanItems,
    jumlahPerulangan: jumlahPerulangan,
    fileSablon: Array.isArray(payload.fileSablon) ? payload.fileSablon : [],
    catatan: (payload.catatan || '').trim()
  };
}

/**
 * Menghitung ulang total jumlah print per pesanan dari data sablon yang tercentang
 * dan menyinkronkannya ke field `sisiProgress.__printCount` dokumen pesanan terkait
 * agar kompatibel dengan firestore.rules yang sudah terpasang untuk semua role.
 */
async function syncPesananProgress(affectedPesananIds, sablonOverride) {
  var db = getDbOrThrow();
  var ids = unionIds(affectedPesananIds, []);
  if (!ids.length) return {};

  var allSablonSnap;
  try {
    allSablonSnap = await db.collection(SABLON_COLLECTION).get({ source: 'server' });
  } catch (srvErr) {
    allSablonSnap = await db.collection(SABLON_COLLECTION).get();
  }
  var workingList = (allSablonSnap && allSablonSnap.docs ? allSablonSnap.docs : []).map(function (doc) {
    return Object.assign({ id: doc.id }, doc.data() || {});
  });

  if (sablonOverride && sablonOverride.mode === 'delete' && sablonOverride.id) {
    workingList = workingList.filter(function (s) {
      return s.id !== sablonOverride.id;
    });
  } else if (sablonOverride && sablonOverride.mode === 'upsert' && sablonOverride.doc) {
    var foundIdx = -1;
    for (var w = 0; w < workingList.length; w++) {
      if (workingList[w].id === sablonOverride.doc.id) {
        foundIdx = w;
        break;
      }
    }
    if (foundIdx !== -1) {
      workingList[foundIdx] = Object.assign({}, workingList[foundIdx], sablonOverride.doc);
    } else {
      workingList.push(sablonOverride.doc);
    }
  }

  var printCountsByOrder = computePrintCountsFromSablonList(workingList);

  var CHUNK_SIZE = 400;
  var ts = ZcpFirebase.serverTimestamp();
  var existingCheckDocs = await Promise.all(
    ids.map(function (pid) {
      return db
        .collection(PESANAN_COLLECTION)
        .doc(pid)
        .get()
        .catch(function () {
          return null;
        });
    })
  );

  var validDocs = existingCheckDocs.filter(function (doc) {
    return doc && doc.exists;
  });

  for (var start = 0; start < validDocs.length; start += CHUNK_SIZE) {
    var chunk = validDocs.slice(start, start + CHUNK_SIZE);
    var batch = db.batch();
    var pendingCachePatches = [];
    chunk.forEach(function (doc) {
      var d = typeof doc.data === 'function' ? doc.data() || {} : {};
      var totalPrints = Math.max(0, Number(printCountsByOrder[doc.id]) || 0);
      var nextProgress = Object.assign(
        {},
        d.sisiProgress && typeof d.sisiProgress === 'object' ? d.sisiProgress : {},
        { __printCount: totalPrints }
      );
      batch.update(doc.ref, {
        sisiProgress: nextProgress,
        updatedAt: ts
      });
      pendingCachePatches.push({
        id: doc.id,
        patch: { sisiProgress: nextProgress, sablonPrintCount: totalPrints }
      });
    });
    try {
      await batch.commit();
      if (ZcpPesananService && typeof ZcpPesananService.updateCachedPesananFields === 'function') {
        pendingCachePatches.forEach(function (item) {
          ZcpPesananService.updateCachedPesananFields(item.id, item.patch);
        });
      }
    } catch (batchErr) {
      for (var j = 0; j < pendingCachePatches.length; j++) {
        var entry = pendingCachePatches[j];
        try {
          await db.collection(PESANAN_COLLECTION).doc(entry.id).update({
            sisiProgress: entry.patch.sisiProgress,
            updatedAt: ts
          });
          if (ZcpPesananService && typeof ZcpPesananService.updateCachedPesananFields === 'function') {
            ZcpPesananService.updateCachedPesananFields(entry.id, entry.patch);
          }
        } catch (singleErr) {
          // Abaikan dokumen yang gagal diupdate agar dokumen lain tetap tersinkron
        }
      }
    }
  }

  return printCountsByOrder;
}
export const ZcpSablonService = {
  roundQty: roundQty,
  buildOrderSablonSlots: buildOrderSablonSlots,
  expandItemToSideTotals: expandItemToSideTotals,
  extractPesananIds: extractPesananIds,
  computePrintCountsFromSablonList: computePrintCountsFromSablonList,
  syncPesananProgress: syncPesananProgress,

  fetchOrderPrintCountMap: async function () {
    var db = getDbOrThrow();
    var snap;
    try {
      snap = await db.collection(SABLON_COLLECTION).get({ source: 'server' });
    } catch (srvErr) {
      snap = await db.collection(SABLON_COLLECTION).get();
    }
    var list = (snap && snap.docs ? snap.docs : []).map(function (doc) {
      return Object.assign({ id: doc.id }, doc.data() || {});
    });
    var map = computePrintCountsFromSablonList(list);
    map.__loaded = true;
    return map;
  },

  subscribeSablon: function (onData, onError, limitCount) {
    var db = getDbOrThrow();
    var limit = Number(limitCount) > 0 ? Number(limitCount) : 150;
    return db
      .collection(SABLON_COLLECTION)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .onSnapshot(
        function (snapshot) {
          var list = snapshot.docs.map(function (doc) {
            var data = doc.data() || {};
            var count = Math.max(1, parseInt(data.jumlahPerulangan, 10) || 1);
            var checks = normalizeChecks(data.perulanganChecks, count);
            var items = Array.isArray(data.pesananItems) ? data.pesananItems : [];
            return {
              id: doc.id,
              namaSablon: data.namaSablon || '',
              hanyaCatatSablon: Boolean(data.hanyaCatatSablon) || items.length === 0,
              pesananItems: items,
              jumlahPerulangan: count,
              perulanganChecks: checks,
              perulanganCheckMeta: normalizeCheckMeta(data.perulanganCheckMeta, checks),
              fileSablon: Array.isArray(data.fileSablon) ? data.fileSablon : [],
              catatan: data.catatan || '',
              statusSelesai: Boolean(data.statusSelesai),
              completedAt: data.completedAt || null,
              completedByUid: data.completedByUid || '',
              completedByName: data.completedByName || '',
              createdAt: data.createdAt || null,
              updatedAt: data.updatedAt || null
            };
          });
          latestSablonList = list;
          sablonListHydrated = true;
          sablonListHasMore = snapshot.docs.length >= limit;
          onData(list, snapshot.docs.length >= limit);
        },
        function (error) {
          if (typeof onError === 'function') {
            onError(error);
          }
        }
      );
  },

  fetchRecentSablon: async function (limitCount) {
    var db = getDbOrThrow();
    var limit = Number(limitCount) > 0 ? Number(limitCount) : 8;
    var snapshot = await db
      .collection(SABLON_COLLECTION)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snapshot.docs.map(function (doc) {
      var data = doc.data() || {};
      var count = Math.max(1, parseInt(data.jumlahPerulangan, 10) || 1);
      var checks = normalizeChecks(data.perulanganChecks, count);
      var items = Array.isArray(data.pesananItems) ? data.pesananItems : [];
      return {
        id: doc.id,
        namaSablon: data.namaSablon || '',
        hanyaCatatSablon: Boolean(data.hanyaCatatSablon) || items.length === 0,
        pesananItems: items,
        jumlahPerulangan: count,
        perulanganChecks: checks,
        perulanganCheckMeta: normalizeCheckMeta(data.perulanganCheckMeta, checks),
        fileSablon: Array.isArray(data.fileSablon) ? data.fileSablon : [],
        catatan: data.catatan || '',
        statusSelesai: Boolean(data.statusSelesai),
        completedAt: data.completedAt || null,
        completedByUid: data.completedByUid || '',
        completedByName: data.completedByName || '',
        createdAt: data.createdAt || null,
        updatedAt: data.updatedAt || null
      };
    });
  },

  addSablon: async function (payload) {
    var db = getDbOrThrow();
    var clean = validateAndNormalizePayload(payload);
    var checks = normalizeChecks([], clean.jumlahPerulangan);
    var meta = normalizeCheckMeta([], checks);

    var res = await db.collection(SABLON_COLLECTION).add({
      namaSablon: clean.namaSablon,
      hanyaCatatSablon: clean.hanyaCatatSablon,
      pesananItems: clean.pesananItems,
      jumlahPerulangan: clean.jumlahPerulangan,
      perulanganChecks: checks,
      perulanganCheckMeta: meta,
      fileSablon: clean.fileSablon,
      catatan: clean.catatan,
      statusSelesai: false,
      completedAt: null,
      completedByUid: '',
      completedByName: '',
      createdAt: ZcpFirebase.serverTimestamp(),
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'CREATE',
        module: 'Manajemen Sablon',
        targetName: clean.namaSablon,
        details:
          (clean.hanyaCatatSablon && !clean.pesananItems.length
            ? 'Hanya catat sablon'
            : clean.pesananItems.length + ' pesanan') +
          ' • ' +
          clean.jumlahPerulangan +
          'x perulangan'
      });
    }
    return res;
  },

  updateSablon: async function (id, payload, existingSablon) {
    var db = getDbOrThrow();
    if (!id) {
      throw new Error('ID sablon tidak valid.');
    }

    var clean = validateAndNormalizePayload(payload);
    var prevChecks = existingSablon && Array.isArray(existingSablon.perulanganChecks)
      ? existingSablon.perulanganChecks
      : [];
    var newChecks = normalizeChecks(prevChecks, clean.jumlahPerulangan);
    var newMeta = normalizeCheckMeta(
      existingSablon ? existingSablon.perulanganCheckMeta : [],
      newChecks
    );
    var newStatusSelesai = newChecks.every(Boolean);
    var wasSelesai = Boolean(existingSablon && existingSablon.statusSelesai);
    var actor =
      (ZcpActivityLogService && ZcpActivityLogService.getCurrentActor()) || {};

    var completedAtValue = null;
    var completedByUid = '';
    var completedByName = '';
    if (newStatusSelesai) {
      if (wasSelesai && existingSablon) {
        completedAtValue = existingSablon.completedAt || ZcpFirebase.serverTimestamp();
        completedByUid = existingSablon.completedByUid || actor.uid || '';
        completedByName = existingSablon.completedByName || actor.nama || actor.email || 'Admin';
      } else {
        completedAtValue = ZcpFirebase.serverTimestamp();
        completedByUid = actor.uid || '';
        completedByName = actor.nama || actor.email || 'Admin';
      }
    }

    await db.collection(SABLON_COLLECTION).doc(id).update({
      namaSablon: clean.namaSablon,
      hanyaCatatSablon: clean.hanyaCatatSablon,
      pesananItems: clean.pesananItems,
      jumlahPerulangan: clean.jumlahPerulangan,
      perulanganChecks: newChecks,
      perulanganCheckMeta: newMeta,
      fileSablon: clean.fileSablon,
      catatan: clean.catatan,
      statusSelesai: newStatusSelesai,
      completedAt: completedAtValue,
      completedByUid: completedByUid,
      completedByName: completedByName,
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    var prevCheckedCount = countChecked(existingSablon);
    var newCheckedCount = countChecked({
      jumlahPerulangan: clean.jumlahPerulangan,
      perulanganChecks: newChecks
    });

    if (prevCheckedCount > 0 || newCheckedCount > 0) {
      var oldIds = extractPesananIds(existingSablon ? existingSablon.pesananItems : []);
      var newIds = extractPesananIds(clean.pesananItems);
      await syncPesananProgress(unionIds(oldIds, newIds), {
        mode: 'upsert',
        doc: {
          id: id,
          jumlahPerulangan: clean.jumlahPerulangan,
          perulanganChecks: newChecks,
          pesananItems: clean.pesananItems
        }
      });
    }

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Manajemen Sablon',
        targetName: clean.namaSablon,
        details:
          (clean.hanyaCatatSablon && !clean.pesananItems.length
            ? 'Hanya catat sablon'
            : clean.pesananItems.length + ' pesanan') +
          ' • ' +
          clean.jumlahPerulangan +
          'x perulangan'
      });
    }
  },

  toggleChildCheck: async function (sablon, checkIndex) {
    var db = getDbOrThrow();
    if (!sablon || !sablon.id) {
      throw new Error('Data sablon tidak valid.');
    }

    var count = Math.max(1, parseInt(sablon.jumlahPerulangan, 10) || 1);
    var checks = normalizeChecks(sablon.perulanganChecks, count);
    var meta = normalizeCheckMeta(sablon.perulanganCheckMeta, checks);
    if (checkIndex < 0 || checkIndex >= checks.length) {
      throw new Error('Indeks checklist tidak valid.');
    }

    var actor =
      (ZcpActivityLogService && ZcpActivityLogService.getCurrentActor()) || {};
    var nextVal = !checks[checkIndex];
    checks[checkIndex] = nextVal;
    meta[checkIndex] = nextVal
      ? {
          uid: actor.uid || '',
          nama: actor.nama || actor.email || 'Admin',
          checkedAt: new Date().toISOString()
        }
      : null;

    var allChecked = checks.every(Boolean);

    await db.collection(SABLON_COLLECTION).doc(sablon.id).update({
      perulanganChecks: checks,
      perulanganCheckMeta: meta,
      statusSelesai: allChecked,
      completedAt: allChecked ? ZcpFirebase.serverTimestamp() : null,
      completedByUid: allChecked ? actor.uid || '' : '',
      completedByName: allChecked ? actor.nama || actor.email || 'Admin' : '',
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    await syncPesananProgress(extractPesananIds(sablon.pesananItems), {
      mode: 'upsert',
      doc: {
        id: sablon.id,
        jumlahPerulangan: count,
        perulanganChecks: checks,
        pesananItems: sablon.pesananItems
      }
    });

    if (ZcpActivityLogService && allChecked !== Boolean(sablon.statusSelesai)) {
      await ZcpActivityLogService.logActivity({
        action: allChecked ? 'COMPLETE' : 'UNDO_COMPLETE',
        module: 'Manajemen Sablon',
        targetName: sablon.namaSablon || sablon.id,
        details: allChecked
          ? 'Semua print (' + count + '/' + count + ') selesai dicetak'
          : 'Membatalkan status selesai sablon (print ke-' + (checkIndex + 1) + ')'
      });
    }

    return { statusSelesai: allChecked, checked: nextVal };
  },

  setSablonSelesai: async function (sablon, isDone) {
    var db = getDbOrThrow();
    if (!sablon || !sablon.id) {
      throw new Error('Data sablon tidak valid.');
    }

    var done = Boolean(isDone);
    var count = Math.max(1, parseInt(sablon.jumlahPerulangan, 10) || 1);
    var actor =
      (ZcpActivityLogService && ZcpActivityLogService.getCurrentActor()) || {};
    var checks = normalizeChecks(sablon.perulanganChecks, count);
    var meta = normalizeCheckMeta(sablon.perulanganCheckMeta, checks);

    if (done) {
      var nowIso = new Date().toISOString();
      for (var i = 0; i < count; i++) {
        checks[i] = true;
        if (!meta[i]) {
          meta[i] = {
            uid: actor.uid || '',
            nama: actor.nama || actor.email || 'Admin',
            checkedAt: nowIso
          };
        }
      }
    } else {
      if (actor.role === 'karyawan') {
        if (sablon.completedByUid && sablon.completedByUid !== actor.uid) {
          throw new Error(
            'Hanya ' +
              (sablon.completedByName || 'akun yang menyelesaikan') +
              ' atau Admin yang dapat membatalkan selesai.'
          );
        }
        var ownedCount = 0;
        for (var k = 0; k < count; k++) {
          if (meta[k] && meta[k].uid === actor.uid) {
            checks[k] = false;
            meta[k] = null;
            ownedCount += 1;
          }
        }
        if (ownedCount === 0) {
          for (var m = 0; m < count; m++) {
            checks[m] = false;
            meta[m] = null;
          }
        }
      } else {
        for (var j = 0; j < count; j++) {
          checks[j] = false;
          meta[j] = null;
        }
      }
    }

    var allChecked = checks.every(Boolean);

    await db.collection(SABLON_COLLECTION).doc(sablon.id).update({
      perulanganChecks: checks,
      perulanganCheckMeta: meta,
      statusSelesai: allChecked,
      completedAt: allChecked ? ZcpFirebase.serverTimestamp() : null,
      completedByUid: allChecked ? actor.uid || '' : '',
      completedByName: allChecked ? actor.nama || actor.email || 'Admin' : '',
      updatedAt: ZcpFirebase.serverTimestamp()
    });

    await syncPesananProgress(extractPesananIds(sablon.pesananItems), {
      mode: 'upsert',
      doc: {
        id: sablon.id,
        jumlahPerulangan: count,
        perulanganChecks: checks,
        pesananItems: sablon.pesananItems
      }
    });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: done ? 'COMPLETE' : 'UNDO_COMPLETE',
        module: 'Manajemen Sablon',
        targetName: sablon.namaSablon || sablon.id,
        details: done ? 'Menandai sablon selesai di-print' : 'Membatalkan status selesai sablon'
      });
    }
  },

  deleteSablon: async function (sablon) {
    var db = getDbOrThrow();
    if (!sablon || !sablon.id) {
      throw new Error('ID sablon tidak valid.');
    }

    var hasChecked = countChecked(sablon) > 0;
    var affectedIds = extractPesananIds(sablon.pesananItems);

    await db.collection(SABLON_COLLECTION).doc(sablon.id).delete();

    if (hasChecked && affectedIds.length) {
      await syncPesananProgress(affectedIds, { mode: 'delete', id: sablon.id });
    }

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'DELETE',
        module: 'Manajemen Sablon',
        targetName: sablon.namaSablon || sablon.id,
        details: 'Menghapus data sablon'
      });
    }
  }
};

export default ZcpSablonService;
