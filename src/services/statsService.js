/**
 * Service Agregasi Firestore (count & sum) via Firestore REST :runAggregationQuery
 * tanpa mengunduh seluruh dokumen. Kompatibel penuh dengan Firebase Compat SDK.
 */
import { ZcpFirebase } from '../firebase-config.js';
import { firebase } from '../firebase-config.js';

function getProjectId() {
  try {
    if (firebase && firebase.apps && firebase.apps.length) {
      return firebase.app().options.projectId || '';
    }
  } catch (e) {
    // Abaikan
  }
  return '';
}

async function getAuthToken() {
  var auth = ZcpFirebase && ZcpFirebase.getAuth();
  var current = auth && auth.currentUser;
  if (!current || typeof current.getIdToken !== 'function') {
    return '';
  }
  return await current.getIdToken();
}

function formatLocalYmd(date) {
  var y = date.getFullYear();
  var m = String(date.getMonth() + 1).padStart(2, '0');
  var d = String(date.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function toFirestoreValue(val) {
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  return { stringValue: String(val || '') };
}

function buildWhereClause(filters) {
  if (!Array.isArray(filters) || !filters.length) return undefined;
  var mapped = filters.map(function (f) {
    return {
      fieldFilter: {
        field: { fieldPath: f.field },
        op: f.op,
        value: toFirestoreValue(f.value)
      }
    };
  });
  if (mapped.length === 1) return mapped[0];
  return {
    compositeFilter: {
      op: 'AND',
      filters: mapped
    }
  };
}

function parseAggregateNumber(fieldObj) {
  if (!fieldObj || typeof fieldObj !== 'object') return null;
  if (fieldObj.integerValue !== undefined) {
    var n = Number(fieldObj.integerValue);
    return isFinite(n) ? n : 0;
  }
  if (fieldObj.doubleValue !== undefined) {
    var d = Number(fieldObj.doubleValue);
    return isFinite(d) ? d : 0;
  }
  return 0;
}

async function runAggregation(collectionId, filters, sumField) {
  try {
    var projectId = getProjectId();
    var token = await getAuthToken();
    if (!projectId || !token) return null;

    var structuredQuery = {
      from: [{ collectionId: collectionId }]
    };
    var whereClause = buildWhereClause(filters);
    if (whereClause) {
      structuredQuery.where = whereClause;
    }

    var aggregations = [{ alias: 'count', count: {} }];
    if (sumField) {
      aggregations.push({
        alias: 'sumVal',
        sum: { field: { fieldPath: sumField } }
      });
    }

    var url =
      'https://firestore.googleapis.com/v1/projects/' +
      encodeURIComponent(projectId) +
      '/databases/(default)/documents:runAggregationQuery';

    var resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token
      },
      body: JSON.stringify({
        structuredAggregationQuery: {
          structuredQuery: structuredQuery,
          aggregations: aggregations
        }
      })
    });

    if (!resp.ok) {
      return null;
    }

    var json = await resp.json();
    var first = Array.isArray(json) ? json[0] : json;
    var fields =
      first && first.result && first.result.aggregateFields
        ? first.result.aggregateFields
        : null;
    if (!fields) return null;

    return {
      count: parseAggregateNumber(fields.count),
      sum: sumField ? parseAggregateNumber(fields.sumVal) : null
    };
  } catch (e) {
    return null;
  }
}
export const ZcpStatsService = {
  fetchPesananStats: async function () {
    var now = new Date();
    var todayYmd = formatLocalYmd(now);
    var soonDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3);
    var plus3Ymd = formatLocalYmd(soonDate);

    var results = await Promise.all([
      runAggregation('pesanan', null, 'jumlahProduk'),
      runAggregation('pesanan', [{ field: 'statusSelesai', op: 'EQUAL', value: false }], 'jumlahProduk'),
      runAggregation('pesanan', [{ field: 'statusSelesai', op: 'EQUAL', value: true }], null),
      runAggregation(
        'pesanan',
        [
          { field: 'statusSelesai', op: 'EQUAL', value: false },
          { field: 'tanggalDeadline', op: 'GREATER_THAN', value: '' },
          { field: 'tanggalDeadline', op: 'LESS_THAN', value: todayYmd }
        ],
        null
      ),
      runAggregation(
        'pesanan',
        [
          { field: 'statusSelesai', op: 'EQUAL', value: false },
          { field: 'tanggalDeadline', op: 'GREATER_THAN', value: '' },
          { field: 'tanggalDeadline', op: 'LESS_THAN_OR_EQUAL', value: plus3Ymd }
        ],
        null
      ),
      runAggregation(
        'pesanan',
        [
          { field: 'statusSelesai', op: 'EQUAL', value: false },
          { field: 'tanggalDeadline', op: 'EQUAL', value: '' }
        ],
        null
      ),
      runAggregation('pesanan', [{ field: 'statusSelesai', op: 'EQUAL', value: false }], null)
    ]);

    var totalRes = results[0];
    var activeSumRes = results[1];
    var doneRes = results[2];
    var overdueRes = results[3];
    var urgentRes = results[4];
    var unscheduledRes = results[5];
    var activeCountOnlyRes = results[6];

    var totalPesanan = totalRes && typeof totalRes.count === 'number' ? totalRes.count : null;
    var totalPcs = totalRes && typeof totalRes.sum === 'number' ? totalRes.sum : null;
    var activePesanan =
      activeSumRes && typeof activeSumRes.count === 'number'
        ? activeSumRes.count
        : activeCountOnlyRes && typeof activeCountOnlyRes.count === 'number'
          ? activeCountOnlyRes.count
          : null;
    var activePcs =
      activeSumRes && typeof activeSumRes.sum === 'number' ? activeSumRes.sum : null;
    var donePesanan =
      doneRes && typeof doneRes.count === 'number'
        ? doneRes.count
        : totalPesanan !== null && activePesanan !== null
          ? Math.max(0, totalPesanan - activePesanan)
          : null;
    var overduePesanan =
      overdueRes && typeof overdueRes.count === 'number' ? overdueRes.count : null;
    var urgentPesanan =
      urgentRes && typeof urgentRes.count === 'number' ? urgentRes.count : null;
    var unscheduledPesanan =
      unscheduledRes && typeof unscheduledRes.count === 'number' ? unscheduledRes.count : null;

    // Fallback bila query gabungan statusSelesai == false + tanggalDeadline/jumlahProduk belum memiliki composite index
    if (
      activePesanan === null ||
      activePcs === null ||
      overduePesanan === null ||
      urgentPesanan === null ||
      unscheduledPesanan === null
    ) {
      try {
        var db = ZcpFirebase && ZcpFirebase.getDb();
        if (db) {
          var q = db.collection('pesanan').where('statusSelesai', '==', false);
          var snap;
          try {
            snap = await q.get({ source: 'server' });
          } catch (srcErr) {
            snap = await q.get();
          }
          var fbActiveCount = snap.docs.length;
          var fbActivePcs = 0;
          var fbOverdue = 0;
          var fbUrgent = 0;
          var fbUnscheduled = 0;

          snap.docs.forEach(function (doc) {
            var data = doc.data() || {};
            fbActivePcs += Number(data.jumlahProduk) || 0;
            var td = String(data.tanggalDeadline || '').trim();
            if (!td) {
              fbUnscheduled += 1;
            } else {
              if (td < todayYmd) {
                fbOverdue += 1;
              }
              if (td <= plus3Ymd) {
                fbUrgent += 1;
              }
            }
          });

          if (activePesanan === null) activePesanan = fbActiveCount;
          if (activePcs === null) activePcs = fbActivePcs;
          if (donePesanan === null && totalPesanan !== null) {
            donePesanan = Math.max(0, totalPesanan - activePesanan);
          }
          if (overduePesanan === null) overduePesanan = fbOverdue;
          if (urgentPesanan === null) urgentPesanan = fbUrgent;
          if (unscheduledPesanan === null) unscheduledPesanan = fbUnscheduled;
        }
      } catch (fbErr) {
        // Abaikan jika fallback gagal
      }
    }

    return {
      totalPesanan: totalPesanan,
      activePesanan: activePesanan,
      donePesanan: donePesanan,
      totalPcs: totalPcs,
      activePcs: activePcs,
      overduePesanan: overduePesanan,
      urgentPesanan: urgentPesanan,
      unscheduledPesanan: unscheduledPesanan
    };
  },

  fetchSablonStats: async function () {
    var results = await Promise.all([
      runAggregation('sablon', null, null),
      runAggregation('sablon', [{ field: 'statusSelesai', op: 'EQUAL', value: false }], null),
      runAggregation('sablon', [{ field: 'statusSelesai', op: 'EQUAL', value: true }], null)
    ]);
    var total = results[0] && typeof results[0].count === 'number' ? results[0].count : null;
    var active = results[1] && typeof results[1].count === 'number' ? results[1].count : null;
    var done =
      results[2] && typeof results[2].count === 'number'
        ? results[2].count
        : total !== null && active !== null
          ? Math.max(0, total - active)
          : null;
    return {
      totalSablon: total,
      activeSablon: active,
      doneSablon: done
    };
  },

  fetchMasterCounts: async function () {
    var results = await Promise.all([
      runAggregation('master_produk', null, null),
      runAggregation('master_kategori_produk', null, null),
      runAggregation('master_expedisi', null, null),
      runAggregation('master_asal_pesanan', null, null),
      runAggregation('master_status_shopee', null, null),
      runAggregation('master_group_sablon', null, null),
      runAggregation('master_helper', null, null),
      runAggregation('master_tugas_helper', null, null)
    ]);
    return {
      produkCount: results[0] && typeof results[0].count === 'number' ? results[0].count : null,
      kategoriCount: results[1] && typeof results[1].count === 'number' ? results[1].count : null,
      expedisiCount: results[2] && typeof results[2].count === 'number' ? results[2].count : null,
      asalPesananCount: results[3] && typeof results[3].count === 'number' ? results[3].count : null,
      statusShopeeCount: results[4] && typeof results[4].count === 'number' ? results[4].count : null,
      groupSablonCount: results[5] && typeof results[5].count === 'number' ? results[5].count : null,
      helperCount: results[6] && typeof results[6].count === 'number' ? results[6].count : null,
      tugasHelperCount: results[7] && typeof results[7].count === 'number' ? results[7].count : null
    };
  },

  fetchMasterOverviewStats: async function () {
    return await this.fetchMasterCounts();
  },

  fetchSidebarCounts: async function (user) {
    var isSuper = Boolean(user && user.role === 'superadmin');
    var uid = (user && user.uid) || '';

    var reqFilters = isSuper
      ? [{ field: 'status', op: 'EQUAL', value: 'pending' }]
      : uid
        ? [
            { field: 'involvedUids', op: 'ARRAY_CONTAINS', value: uid },
            { field: 'status', op: 'EQUAL', value: 'pending' }
          ]
        : null;

    var results = await Promise.all([
      runAggregation('pesanan', [{ field: 'namaStatusShopee', op: 'EQUAL', value: 'Telah Diproses' }], null),
      runAggregation(
        'pesanan',
        [
          { field: 'statusSelesai', op: 'EQUAL', value: false },
          { field: 'namaStatusShopee', op: 'EQUAL', value: 'Telah Diproses' }
        ],
        null
      ),
      runAggregation('sablon', [{ field: 'statusSelesai', op: 'EQUAL', value: false }], null),
      isSuper ? runAggregation('users', null, null) : Promise.resolve({ count: 0 }),
      reqFilters ? runAggregation('kontribusi_requests', reqFilters, null) : Promise.resolve({ count: 0 })
    ]);

    var pesananTelahDiprosesCount =
      results[0] && typeof results[0].count === 'number' ? results[0].count : null;
    var activeTelahDiprosesCount =
      results[1] && typeof results[1].count === 'number' ? results[1].count : null;

    if (pesananTelahDiprosesCount === null || activeTelahDiprosesCount === null) {
      try {
        var db = ZcpFirebase && ZcpFirebase.getDb();
        if (db) {
          var q = db.collection('pesanan').where('namaStatusShopee', '==', 'Telah Diproses');
          var snap;
          try {
            snap = await q.get({ source: 'server' });
          } catch (srcErr) {
            snap = await q.get();
          }
          var totalProcessed = snap.docs.length;
          var activeProcessed = 0;
          snap.docs.forEach(function (doc) {
            var data = doc.data() || {};
            if (data.statusSelesai !== true) {
              activeProcessed += 1;
            }
          });
          if (pesananTelahDiprosesCount === null) pesananTelahDiprosesCount = totalProcessed;
          if (activeTelahDiprosesCount === null) activeTelahDiprosesCount = activeProcessed;
        }
      } catch (fbErr) {
        // Abaikan jika fallback gagal
      }
    }

    return {
      pesananCount: typeof pesananTelahDiprosesCount === 'number' ? pesananTelahDiprosesCount : 0,
      activePesananCount: typeof activeTelahDiprosesCount === 'number' ? activeTelahDiprosesCount : 0,
      sablonCount: results[2] && typeof results[2].count === 'number' ? results[2].count : 0,
      produkCount: 0,
      kategoriCount: 0,
      expedisiCount: 0,
      asalPesananCount: 0,
      statusShopeeCount: 0,
      groupSablonCount: 0,
      helperCount: 0,
      tugasHelperCount: 0,
      usersCount: results[3] && typeof results[3].count === 'number' ? results[3].count : 0,
      boronganBadgeCount: results[4] && typeof results[4].count === 'number' ? results[4].count : 0
    };
  },

  fetchDashboardStats: async function () {
    var results = await Promise.all([
      this.fetchPesananStats(),
      this.fetchSablonStats(),
      this.fetchMasterCounts()
    ]);
    var p = results[0] || {};
    var s = results[1] || {};
    var m = results[2] || {};
    return {
      totalPesanan: p.totalPesanan,
      activePesanan: p.activePesanan,
      donePesanan: p.donePesanan,
      totalPcs: p.totalPcs,
      activePcs: p.activePcs,
      overduePesanan: p.overduePesanan,
      urgentPesanan: p.urgentPesanan,
      unscheduledPesanan: p.unscheduledPesanan,
      totalSablon: s.totalSablon,
      activeSablon: s.activeSablon,
      doneSablon: s.doneSablon,
      produkCount: m.produkCount,
      expedisiCount: m.expedisiCount
    };
  },

  fetchStatusShopeeCounts: async function (statusNames, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var onlyActive = Boolean(opts.onlyActive);
    var cleanNames = [];
    var seen = {};
    (Array.isArray(statusNames) ? statusNames : []).forEach(function (nm) {
      var clean = String(nm || '').trim();
      if (clean && !seen[clean]) {
        seen[clean] = true;
        cleanNames.push(clean);
      }
    });

    var activeFilter = onlyActive
      ? [{ field: 'statusSelesai', op: 'EQUAL', value: false }]
      : null;

    var tasks = [
      runAggregation('pesanan', activeFilter, null),
      runAggregation(
        'pesanan',
        (activeFilter || []).concat([
          { field: 'namaStatusShopee', op: 'EQUAL', value: '' }
        ]),
        null
      )
    ];

    cleanNames.forEach(function (nm) {
      tasks.push(
        runAggregation(
          'pesanan',
          (activeFilter || []).concat([
            { field: 'namaStatusShopee', op: 'EQUAL', value: nm }
          ]),
          null
        )
      );
    });

    var results = await Promise.all(tasks);
    var allRes = results[0];
    var emptyRes = results[1];
    var byStatus = {};
    var missingAnyComposite = emptyRes === null;

    cleanNames.forEach(function (nm, idx) {
      var res = results[2 + idx];
      if (res && typeof res.count === 'number') {
        byStatus[nm] = res.count;
      } else {
        byStatus[nm] = null;
        missingAnyComposite = true;
      }
    });

    // Fallback bila filter gabungan statusSelesai == false + namaStatusShopee belum punya composite index
    if (onlyActive && missingAnyComposite) {
      try {
        var db = ZcpFirebase && ZcpFirebase.getDb();
        if (db) {
          var q = db.collection('pesanan').where('statusSelesai', '==', false);
          var snap;
          try {
            snap = await q.get({ source: 'server' });
          } catch (srcErr) {
            snap = await q.get();
          }
          var tallyEmpty = 0;
          var tallyMap = {};
          cleanNames.forEach(function (nm) {
            tallyMap[nm] = 0;
          });
          snap.docs.forEach(function (doc) {
            var data = doc.data() || {};
            var stName = String(data.namaStatusShopee || '').trim();
            if (!stName) {
              tallyEmpty += 1;
            } else {
              tallyMap[stName] = (tallyMap[stName] || 0) + 1;
            }
          });
          return {
            all: snap.docs.length,
            empty: tallyEmpty,
            byStatus: tallyMap
          };
        }
      } catch (fallbackErr) {
        // Abaikan jika fallback gagal; kembalikan hasil agregasi parsial
      }
    }

    return {
      all: allRes && typeof allRes.count === 'number' ? allRes.count : null,
      empty: emptyRes && typeof emptyRes.count === 'number' ? emptyRes.count : null,
      byStatus: byStatus
    };
  }
};

export default ZcpStatsService;
