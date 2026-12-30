/**
 * Service Firestore untuk Pengaturan Aplikasi (Default Pagination, dll.)
 */
import { ZcpFirebase } from '../firebase-config.js';
import { ZcpActivityLogService } from './activityLogService.js';

var SETTINGS_COLLECTION = 'app_settings';
var GENERAL_DOC_ID = 'general';
var AI_CONFIG_DOC_ID = 'ai_config';
var DRIVE_CONFIG_DOC_ID = 'drive_config';
var SHOPEE_CONFIG_DOC_ID = 'shopee_config';
var SHOPEE_SYNC_STATE_DOC_ID = 'shopee_sync_state';
var SHOPEE_PRICE_FEES_DOC_ID = 'shopee_price_fees';
var SHOPEE_PRICE_FEES_LS_KEY = 'zcp_shopee_price_fees';
var SHOPEE_PRODUCT_AVG_FEES_DOC_ID = 'shopee_product_avg_fees';
var SHOPEE_PRODUCT_AVG_FEES_LS_KEY = 'zcp_shopee_product_avg_fees';
var ALLOWED_HISTORY_SAMPLE_LIMITS = [10, 30, 50, 70, 100];
var DEFAULT_SHOPEE_PRICE_FEES = {
  feeMode: 'manual',
  historySampleLimit: 30,
  historyLookbackMonths: 6,
  minAvgSampleCount: 5,
  fallbackAvgFeePercent: 12,
  productFeeOverrides: {},
  productManualFeePercents: {},
  items: [
    { id: 'fee_admin', name: 'Biaya Admin / Komisi Shopee', type: 'percent', value: 8, active: true },
    { id: 'fee_xtra', name: 'Gratis Ongkir XTRA', type: 'percent', value: 4, active: true },
    { id: 'fee_process', name: 'Biaya Proses Pesanan', type: 'fixed', value: 1250, active: true }
  ],
  profitBasis: 'margin',
  simRounding: 500,
  simTargets: [5, 10, 15, 20]
};
var DEFAULT_GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
var DEFAULT_DRIVE_ROOT_FOLDER = 'ZCP_STORE_FILES';
var ALLOWED_PAGE_SIZES = [10, 20, 50, 'all'];
var DEFAULT_SHOPEE_CONFIG = {
  gasUrl: '',
  apiSecret: '',
  autoSyncEnabled: false,
  autoSyncIntervalSec: 120,
  syncDaysBack: 7,
  includeUnpaid: false,
  autoSetDeadlineFromShipByDate: false
};

function extractDriveFolderId(raw) {
  var val = typeof raw === 'string' ? raw.trim() : '';
  if (!val) return '';
  var folderMatch = val.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch && folderMatch[1]) {
    return folderMatch[1];
  }
  var idMatch = val.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch && idMatch[1]) {
    return idMatch[1];
  }
  return val.replace(/\/+$/, '');
}

function getDbOrThrow() {
  var db = ZcpFirebase && ZcpFirebase.getDb();
  if (!db) {
    throw new Error('Firebase belum dikonfigurasi.');
  }
  return db;
}

function normalizePageSize(val) {
  if (val === 'all') return 'all';
  var num = Number(val);
  if (num === 10 || num === 20 || num === 50) return num;
  return 10;
}

function normalizeShowCompletedInOperasional(val) {
  return val !== false;
}

function normalizeGasUrl(val) {
  return typeof val === 'string' ? val.trim() : '';
}

function normalizeSimTargets(raw) {
  if (!Array.isArray(raw)) {
    return DEFAULT_SHOPEE_PRICE_FEES.simTargets.slice();
  }
  var seen = {};
  var out = [];
  for (var i = 0; i < raw.length; i++) {
    var num = Number(raw[i]);
    if (!isFinite(num) || num <= 0 || num > 95) continue;
    var rounded = Math.round(num * 100) / 100;
    var key = String(rounded);
    if (!seen[key]) {
      seen[key] = true;
      out.push(rounded);
    }
  }
  out.sort(function (a, b) {
    return a - b;
  });
  return out.slice(0, 12);
}

function normalizeHistorySampleLimit(raw) {
  var num = Number(raw);
  for (var i = 0; i < ALLOWED_HISTORY_SAMPLE_LIMITS.length; i++) {
    if (ALLOWED_HISTORY_SAMPLE_LIMITS[i] === num) return num;
  }
  return 30;
}

function normalizeHistoryLookbackMonths(raw) {
  var num = Math.round(Number(raw));
  if (!isFinite(num) || num < 1) return DEFAULT_SHOPEE_PRICE_FEES.historyLookbackMonths;
  return Math.min(24, num);
}

function normalizeMinAvgSampleCount(raw) {
  var num = Math.round(Number(raw));
  if (!isFinite(num) || num < 1) return DEFAULT_SHOPEE_PRICE_FEES.minAvgSampleCount;
  return Math.min(50, num);
}

function normalizeProductFeeOverrides(raw) {
  var out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  Object.keys(raw).forEach(function (key) {
    var cleanKey = String(key || '').trim();
    var val = raw[key];
    if (cleanKey && (val === 'fallback' || val === 'average' || val === 'manual')) {
      out[cleanKey] = val;
    }
  });
  return out;
}

function normalizeProductManualFeePercents(raw) {
  var out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  Object.keys(raw).forEach(function (key) {
    var cleanKey = String(key || '').trim();
    if (!cleanKey) return;
    var val = raw[key];
    if (val === '' || val === null || val === undefined) return;
    var num = Number(val);
    if (!isFinite(num) || num < 0) return;
    out[cleanKey] = Math.min(95, Math.round(num * 100) / 100);
  });
  return out;
}

function cloneDefaultShopeePriceFees() {
  return {
    feeMode: DEFAULT_SHOPEE_PRICE_FEES.feeMode,
    historySampleLimit: DEFAULT_SHOPEE_PRICE_FEES.historySampleLimit,
    historyLookbackMonths: DEFAULT_SHOPEE_PRICE_FEES.historyLookbackMonths,
    minAvgSampleCount: DEFAULT_SHOPEE_PRICE_FEES.minAvgSampleCount,
    fallbackAvgFeePercent: DEFAULT_SHOPEE_PRICE_FEES.fallbackAvgFeePercent,
    productFeeOverrides: {},
    productManualFeePercents: {},
    items: DEFAULT_SHOPEE_PRICE_FEES.items.map(function (it) {
      return Object.assign({}, it);
    }),
    profitBasis: DEFAULT_SHOPEE_PRICE_FEES.profitBasis,
    simRounding: DEFAULT_SHOPEE_PRICE_FEES.simRounding,
    simTargets: DEFAULT_SHOPEE_PRICE_FEES.simTargets.slice()
  };
}

function normalizeShopeePriceFees(raw) {
  if (!raw || typeof raw !== 'object') {
    return cloneDefaultShopeePriceFees();
  }
  var cleanItems = Array.isArray(raw.items)
    ? []
    : DEFAULT_SHOPEE_PRICE_FEES.items.map(function (it) {
        return Object.assign({}, it);
      });
  if (Array.isArray(raw.items)) {
    for (var i = 0; i < raw.items.length; i++) {
      var it = raw.items[i] || {};
      var name = String(it.name || '').trim();
      if (!name) continue;
      var type = it.type === 'fixed' ? 'fixed' : 'percent';
      var num = Number(it.value);
      if (!isFinite(num) || num < 0) num = 0;
      var cleanVal =
        type === 'fixed'
          ? Math.round(num)
          : Math.min(99.9, Math.round(num * 100) / 100);
      cleanItems.push({
        id: String(it.id || '').trim() || 'fee_' + (i + 1) + '_' + Date.now(),
        name: name,
        type: type,
        value: cleanVal,
        active: it.active !== false
      });
    }
  }
  var feeMode = raw.feeMode === 'average' ? 'average' : 'manual';
  var historySampleLimit = normalizeHistorySampleLimit(raw.historySampleLimit);
  var historyLookbackMonths = normalizeHistoryLookbackMonths(raw.historyLookbackMonths);
  var minAvgSampleCount = normalizeMinAvgSampleCount(raw.minAvgSampleCount);
  var productFeeOverrides = normalizeProductFeeOverrides(raw.productFeeOverrides);
  var productManualFeePercents = normalizeProductManualFeePercents(raw.productManualFeePercents);
  var fbNum = Number(raw.fallbackAvgFeePercent);
  var fallbackAvgFeePercent =
    raw.fallbackAvgFeePercent === '' || raw.fallbackAvgFeePercent === null || raw.fallbackAvgFeePercent === undefined || !isFinite(fbNum)
      ? DEFAULT_SHOPEE_PRICE_FEES.fallbackAvgFeePercent
      : Math.min(95, Math.max(0, Math.round(fbNum * 100) / 100));
  var basis = raw.profitBasis === 'markup' ? 'markup' : 'margin';
  var rNum = Number(raw.simRounding);
  var simRounding =
    rNum === 0 || rNum === 100 || rNum === 500 || rNum === 1000 ? rNum : 500;
  var simTargets = normalizeSimTargets(raw.simTargets);
  return {
    feeMode: feeMode,
    historySampleLimit: historySampleLimit,
    historyLookbackMonths: historyLookbackMonths,
    minAvgSampleCount: minAvgSampleCount,
    fallbackAvgFeePercent: fallbackAvgFeePercent,
    productFeeOverrides: productFeeOverrides,
    productManualFeePercents: productManualFeePercents,
    items: cleanItems,
    profitBasis: basis,
    simRounding: simRounding,
    simTargets: simTargets
  };
}

export const ZcpSettingsService = {
  ALLOWED_PAGE_SIZES: ALLOWED_PAGE_SIZES,
  DEFAULT_GEMINI_URL: DEFAULT_GEMINI_URL,
  DEFAULT_DRIVE_ROOT_FOLDER: DEFAULT_DRIVE_ROOT_FOLDER,
  DEFAULT_SHOPEE_CONFIG: Object.assign({}, DEFAULT_SHOPEE_CONFIG),
  DEFAULT_SHOPEE_PRICE_FEES: cloneDefaultShopeePriceFees(),
  normalizePageSize: normalizePageSize,
  normalizeShowCompletedInOperasional: normalizeShowCompletedInOperasional,
  normalizeShopeePriceFees: normalizeShopeePriceFees,
  extractDriveFolderId: extractDriveFolderId,

  fetchSettings: async function () {
    var db = getDbOrThrow();
    var doc = await db.collection(SETTINGS_COLLECTION).doc(GENERAL_DOC_ID).get();
    var data = doc.exists ? doc.data() || {} : {};
    return {
      defaultPageSize: normalizePageSize(data.defaultPageSize),
      showCompletedInOperasional: normalizeShowCompletedInOperasional(
        data.showCompletedInOperasional
      ),
      gasUrl: normalizeGasUrl(data.gasUrl)
    };
  },

  subscribeSettings: function (onData, onError) {
    var db = getDbOrThrow();
    return db
      .collection(SETTINGS_COLLECTION)
      .doc(GENERAL_DOC_ID)
      .onSnapshot(
        function (doc) {
          var data = doc.exists ? doc.data() || {} : {};
          onData({
            defaultPageSize: normalizePageSize(data.defaultPageSize),
            showCompletedInOperasional: normalizeShowCompletedInOperasional(
              data.showCompletedInOperasional
            ),
            gasUrl: normalizeGasUrl(data.gasUrl)
          });
        },
        function (error) {
          if (typeof onError === 'function') {
            onError(error);
          }
        }
      );
  },

  updateSettings: async function (payload) {
    var db = getDbOrThrow();
    var p = payload && typeof payload === 'object' ? payload : {};
    var actor =
      (ZcpActivityLogService && ZcpActivityLogService.getCurrentActor()) || {};

    var updateData = {
      updatedByUid: actor.uid || '',
      updatedByName: actor.nama || actor.email || 'Superadmin',
      updatedAt: ZcpFirebase.serverTimestamp()
    };

    var logTargets = [];
    var logDetails = [];

    if (p.defaultPageSize !== undefined) {
      var defaultPageSize = normalizePageSize(p.defaultPageSize);
      updateData.defaultPageSize = defaultPageSize;
      logTargets.push('Default Pagination');
      logDetails.push(
        'Default pagination: ' + (defaultPageSize === 'all' ? 'Semua' : defaultPageSize + ' baris')
      );
    }

    if (p.showCompletedInOperasional !== undefined) {
      var showCompleted = normalizeShowCompletedInOperasional(p.showCompletedInOperasional);
      updateData.showCompletedInOperasional = showCompleted;
      logTargets.push('Tampilan Operasional');
      logDetails.push(
        'Tampilkan pesanan selesai di Operasional: ' + (showCompleted ? 'Aktif' : 'Nonaktif')
      );
    }

    if (p.gasUrl !== undefined) {
      var cleanGasUrl = normalizeGasUrl(p.gasUrl);
      updateData.gasUrl = cleanGasUrl;
      logTargets.push('URL Google Apps Script (GAS_URL)');
      logDetails.push(
        cleanGasUrl
          ? 'GAS_URL diperbarui (' + cleanGasUrl + ')'
          : 'GAS_URL dikosongkan'
      );
    }

    await db
      .collection(SETTINGS_COLLECTION)
      .doc(GENERAL_DOC_ID)
      .set(updateData, { merge: true });

    if (ZcpActivityLogService && logDetails.length) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Pengaturan',
        targetName: logTargets.join(' & '),
        details: logDetails.join('; ')
      });
    }
  },

  fetchAiConfig: async function () {
    var db = getDbOrThrow();
    var doc = await db.collection(SETTINGS_COLLECTION).doc(AI_CONFIG_DOC_ID).get();
    var data = doc.exists ? doc.data() || {} : {};
    var url = typeof data.geminiApiUrl === 'string' ? data.geminiApiUrl.trim() : '';
    var key = typeof data.geminiApiKey === 'string' ? data.geminiApiKey.trim() : '';
    return {
      geminiApiUrl: url || DEFAULT_GEMINI_URL,
      geminiApiKey: key
    };
  },

  updateAiConfig: async function (payload) {
    var db = getDbOrThrow();
    var url =
      payload && typeof payload.geminiApiUrl === 'string' ? payload.geminiApiUrl.trim() : '';
    var key =
      payload && typeof payload.geminiApiKey === 'string' ? payload.geminiApiKey.trim() : '';

    if (!url) {
      url = DEFAULT_GEMINI_URL;
    }

    var actor =
      (ZcpActivityLogService && ZcpActivityLogService.getCurrentActor()) || {};

    await db
      .collection(SETTINGS_COLLECTION)
      .doc(AI_CONFIG_DOC_ID)
      .set(
        {
          geminiApiUrl: url,
          geminiApiKey: key,
          updatedByUid: actor.uid || '',
          updatedByName: actor.nama || actor.email || 'Superadmin',
          updatedAt: ZcpFirebase.serverTimestamp()
        },
        { merge: true }
      );

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Pengaturan',
        targetName: 'Konfigurasi AI Gemini',
        details:
          'Memperbarui endpoint API Gemini (' +
          url +
          ') & API Key ' +
          (key ? 'terisi' : 'dikosongkan')
      });
    }

    return {
      geminiApiUrl: url,
      geminiApiKey: key
    };
  },

  fetchDriveConfig: async function () {
    var db = getDbOrThrow();
    var doc = await db.collection(SETTINGS_COLLECTION).doc(DRIVE_CONFIG_DOC_ID).get();
    var data = doc.exists ? doc.data() || {} : {};
    var rootFolderName =
      typeof data.rootFolderName === 'string' && data.rootFolderName.trim()
        ? data.rootFolderName.trim()
        : DEFAULT_DRIVE_ROOT_FOLDER;
    return {
      clientId: typeof data.clientId === 'string' ? data.clientId.trim() : '',
      clientSecret: typeof data.clientSecret === 'string' ? data.clientSecret.trim() : '',
      refreshToken: typeof data.refreshToken === 'string' ? data.refreshToken.trim() : '',
      accessToken: typeof data.accessToken === 'string' ? data.accessToken.trim() : '',
      rootFolderId: extractDriveFolderId(data.rootFolderId),
      rootFolderName: rootFolderName
    };
  },

  updateDriveConfig: async function (payload) {
    var db = getDbOrThrow();
    var p = payload && typeof payload === 'object' ? payload : {};
    var clientId = typeof p.clientId === 'string' ? p.clientId.trim() : '';
    var clientSecret = typeof p.clientSecret === 'string' ? p.clientSecret.trim() : '';
    var refreshToken = typeof p.refreshToken === 'string' ? p.refreshToken.trim() : '';
    var accessToken = typeof p.accessToken === 'string' ? p.accessToken.trim() : '';
    var rootFolderId = extractDriveFolderId(p.rootFolderId);
    var rootFolderName =
      typeof p.rootFolderName === 'string' && p.rootFolderName.trim()
        ? p.rootFolderName.trim()
        : DEFAULT_DRIVE_ROOT_FOLDER;

    var actor =
      (ZcpActivityLogService && ZcpActivityLogService.getCurrentActor()) || {};

    await db
      .collection(SETTINGS_COLLECTION)
      .doc(DRIVE_CONFIG_DOC_ID)
      .set(
        {
          clientId: clientId,
          clientSecret: clientSecret,
          refreshToken: refreshToken,
          accessToken: accessToken,
          rootFolderId: rootFolderId,
          rootFolderName: rootFolderName,
          updatedByUid: actor.uid || '',
          updatedByName: actor.nama || actor.email || 'Superadmin',
          updatedAt: ZcpFirebase.serverTimestamp()
        },
        { merge: true }
      );

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Pengaturan',
        targetName: 'Konfigurasi Google Drive API',
        details:
          'Memperbarui kredensial Google Drive API (OAuth Refresh: ' +
          (clientId && clientSecret && refreshToken ? 'terisi' : 'kosong') +
          ', Access Token manual: ' +
          (accessToken ? 'terisi' : 'kosong') +
          ', Folder Root ID: ' +
          (rootFolderId || 'otomatis (' + rootFolderName + ')') +
          ')'
      });
    }

    return {
      clientId: clientId,
      clientSecret: clientSecret,
      refreshToken: refreshToken,
      accessToken: accessToken,
      rootFolderId: rootFolderId,
      rootFolderName: rootFolderName
    };
  },

  fetchShopeeConfig: async function () {
    var db = getDbOrThrow();
    var doc = await db.collection(SETTINGS_COLLECTION).doc(SHOPEE_CONFIG_DOC_ID).get();
    var data = doc.exists ? doc.data() || {} : {};
    var intervalSec = Number(data.autoSyncIntervalSec);
    if ([60, 120, 300].indexOf(intervalSec) === -1) intervalSec = 120;
    var daysBack = Number(data.syncDaysBack);
    if (!isFinite(daysBack) || daysBack < 1 || daysBack > 15) daysBack = 7;

    return {
      gasUrl:
        typeof data.gasUrl === 'string' && data.gasUrl.trim()
          ? data.gasUrl.trim()
          : DEFAULT_SHOPEE_CONFIG.gasUrl,
      apiSecret: typeof data.apiSecret === 'string' ? data.apiSecret.trim() : '',
      autoSyncEnabled:
        typeof data.autoSyncEnabled === 'boolean'
          ? data.autoSyncEnabled
          : DEFAULT_SHOPEE_CONFIG.autoSyncEnabled,
      autoSyncIntervalSec: intervalSec,
      syncDaysBack: daysBack,
      includeUnpaid: Boolean(data.includeUnpaid),
      autoSetDeadlineFromShipByDate: Boolean(data.autoSetDeadlineFromShipByDate)
    };
  },

  updateShopeeConfig: async function (payload) {
    var db = getDbOrThrow();
    var p = payload && typeof payload === 'object' ? payload : {};
    var hasExplicitGasUrl = p.gasUrl !== undefined;
    var gasUrl = hasExplicitGasUrl ? normalizeGasUrl(p.gasUrl) : undefined;
    var apiSecret = typeof p.apiSecret === 'string' ? p.apiSecret.trim() : '';
    var autoSyncEnabled = Boolean(p.autoSyncEnabled);
    var intervalSec = Number(p.autoSyncIntervalSec);
    if ([60, 120, 300].indexOf(intervalSec) === -1) intervalSec = 120;
    var syncDaysBack = Math.min(15, Math.max(1, Number(p.syncDaysBack) || 7));
    var includeUnpaid = Boolean(p.includeUnpaid);
    var autoSetDeadlineFromShipByDate = Boolean(p.autoSetDeadlineFromShipByDate);

    var actor =
      (ZcpActivityLogService && ZcpActivityLogService.getCurrentActor()) || {};

    var shopeeDocUpdate = {
      apiSecret: apiSecret,
      autoSyncEnabled: autoSyncEnabled,
      autoSyncIntervalSec: intervalSec,
      syncDaysBack: syncDaysBack,
      includeUnpaid: includeUnpaid,
      autoSetDeadlineFromShipByDate: autoSetDeadlineFromShipByDate,
      updatedByUid: actor.uid || '',
      updatedByName: actor.nama || actor.email || 'Superadmin',
      updatedAt: ZcpFirebase.serverTimestamp()
    };
    if (hasExplicitGasUrl) {
      shopeeDocUpdate.gasUrl = gasUrl;
    }

    await db
      .collection(SETTINGS_COLLECTION)
      .doc(SHOPEE_CONFIG_DOC_ID)
      .set(shopeeDocUpdate, { merge: true });

    if (ZcpActivityLogService) {
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Pengaturan',
        targetName: 'Konfigurasi Shopee API',
        details:
          'Auto-Sync: ' +
          (autoSyncEnabled ? 'Aktif (' + intervalSec + 's)' : 'Nonaktif') +
          ' • Tarik ' +
          syncDaysBack +
          ' hari • UNPAID: ' +
          (includeUnpaid ? 'Ikut' : 'Abaikan')
      });
    }

    return {
      gasUrl: hasExplicitGasUrl ? gasUrl : '',
      apiSecret: apiSecret,
      autoSyncEnabled: autoSyncEnabled,
      autoSyncIntervalSec: intervalSec,
      syncDaysBack: syncDaysBack,
      includeUnpaid: includeUnpaid,
      autoSetDeadlineFromShipByDate: autoSetDeadlineFromShipByDate
    };
  },

  fetchShopeeSyncState: async function () {
    var db = getDbOrThrow();
    var doc = await db.collection(SETTINGS_COLLECTION).doc(SHOPEE_SYNC_STATE_DOC_ID).get();
    var data = doc.exists ? doc.data() || {} : {};
    return {
      lastSyncTimeSec: Number(data.lastSyncTimeSec) || 0,
      lastSyncAt: data.lastSyncAt || null,
      lastSyncSummary: data.lastSyncSummary || '',
      lastError: data.lastError || '',
      lastSyncSource: data.lastSyncSource || '',
      syncingLockUntil: Number(data.syncingLockUntil) || 0
    };
  },

  subscribeShopeeSyncState: function (onData, onError) {
    var db = getDbOrThrow();
    return db
      .collection(SETTINGS_COLLECTION)
      .doc(SHOPEE_SYNC_STATE_DOC_ID)
      .onSnapshot(
        function (doc) {
          var data = doc.exists ? doc.data() || {} : {};
          onData({
            lastSyncTimeSec: Number(data.lastSyncTimeSec) || 0,
            lastSyncAt: data.lastSyncAt || null,
            lastSyncSummary: data.lastSyncSummary || '',
            lastError: data.lastError || '',
            lastSyncSource: data.lastSyncSource || '',
            syncingLockUntil: Number(data.syncingLockUntil) || 0
          });
        },
        function (error) {
          if (typeof onError === 'function') {
            onError(error);
          }
        }
      );
  },

  updateShopeeSyncState: async function (patch) {
    var db = getDbOrThrow();
    var data = Object.assign({}, patch || {}, {
      updatedAt: ZcpFirebase.serverTimestamp()
    });
    await db
      .collection(SETTINGS_COLLECTION)
      .doc(SHOPEE_SYNC_STATE_DOC_ID)
      .set(data, { merge: true });
  },

  fetchShopeePriceFees: async function () {
    var db = getDbOrThrow();
    var doc = await db.collection(SETTINGS_COLLECTION).doc(SHOPEE_PRICE_FEES_DOC_ID).get();
    if (doc.exists) {
      var normalized = normalizeShopeePriceFees(doc.data());
      try {
        localStorage.setItem(SHOPEE_PRICE_FEES_LS_KEY, JSON.stringify(normalized));
      } catch (e) {
        // ignore storage error
      }
      return normalized;
    }
    try {
      var cached = localStorage.getItem(SHOPEE_PRICE_FEES_LS_KEY);
      if (cached) {
        return normalizeShopeePriceFees(JSON.parse(cached));
      }
    } catch (e) {
      // ignore storage error
    }
    return cloneDefaultShopeePriceFees();
  },

  updateShopeePriceFees: async function (payload) {
    var db = getDbOrThrow();
    var actor =
      (ZcpActivityLogService && ZcpActivityLogService.getCurrentActor()) || {};
    var clean = normalizeShopeePriceFees(payload);
    await db
      .collection(SETTINGS_COLLECTION)
      .doc(SHOPEE_PRICE_FEES_DOC_ID)
      .set(
        Object.assign({}, clean, {
          updatedByUid: actor.uid || '',
          updatedByName: actor.nama || actor.email || 'Superadmin',
          updatedAt: ZcpFirebase.serverTimestamp()
        }),
        { merge: true }
      );
    try {
      localStorage.setItem(SHOPEE_PRICE_FEES_LS_KEY, JSON.stringify(clean));
    } catch (e) {
      // ignore storage error
    }
    if (ZcpActivityLogService) {
      var pct = 0;
      var fix = 0;
      clean.items.forEach(function (it) {
        if (!it.active) return;
        if (it.type === 'fixed') fix += it.value;
        else pct += it.value;
      });
      await ZcpActivityLogService.logActivity({
        action: 'UPDATE',
        module: 'Harga Shopee',
        targetName: 'Pengaturan Harga',
        details:
          clean.feeMode === 'average'
            ? 'Mode: Rata-rata pesanan (' +
              clean.historyLookbackMonths +
              ' bln, sampel ' +
              clean.historySampleLimit +
              ' psn, min ' +
              clean.minAvgSampleCount +
              ' psn, fallback ' +
              clean.fallbackAvgFeePercent +
              '%, basis: ' +
              clean.profitBasis +
              ')'
            : 'Mode: Manual ' +
              clean.items.length +
              ' item potongan (' +
              clean.historyLookbackMonths +
              ' bln, aktif: ' +
              (Math.round(pct * 100) / 100) +
              '% + Rp ' +
              Math.round(fix).toLocaleString('id-ID') +
              ', basis: ' +
              clean.profitBasis +
              ')'
      });
    }
    return clean;
  },

  fetchShopeeProductAvgFees: async function () {
    var empty = {
      byProdukId: {},
      globalAvgFeePercent: 0,
      sampleLimit: 30,
      lookbackMonths: 6,
      totalProductsAnalyzed: 0,
      totalLinkedProducts: 0,
      lastRunAt: '',
      lastRunSummary: '',
      lastError: ''
    };
    try {
      var db = getDbOrThrow();
      var doc = await db
        .collection(SETTINGS_COLLECTION)
        .doc(SHOPEE_PRODUCT_AVG_FEES_DOC_ID)
        .get();
      if (doc.exists) {
        var data = doc.data() || {};
        var normalized = {
          byProdukId:
            data.byProdukId && typeof data.byProdukId === 'object'
              ? data.byProdukId
              : {},
          globalAvgFeePercent: Number(data.globalAvgFeePercent) || 0,
          sampleLimit: normalizeHistorySampleLimit(data.sampleLimit),
          lookbackMonths: normalizeHistoryLookbackMonths(data.lookbackMonths),
          totalProductsAnalyzed: Number(data.totalProductsAnalyzed) || 0,
          totalLinkedProducts: Number(data.totalLinkedProducts) || 0,
          lastRunAt: String(data.lastRunAt || ''),
          lastRunSummary: String(data.lastRunSummary || ''),
          lastError: String(data.lastError || '')
        };
        try {
          localStorage.setItem(
            SHOPEE_PRODUCT_AVG_FEES_LS_KEY,
            JSON.stringify(normalized)
          );
        } catch (e) {
          // ignore storage error
        }
        return normalized;
      }
    } catch (err) {
      // fallback to localStorage cache
    }
    try {
      var cached = localStorage.getItem(SHOPEE_PRODUCT_AVG_FEES_LS_KEY);
      if (cached) {
        var parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') {
          return Object.assign({}, empty, parsed);
        }
      }
    } catch (e) {
      // ignore storage error
    }
    return empty;
  },

  fetchShopeeProductHistory: async function (produkId) {
    var cleanId = String(produkId || '').trim();
    if (!cleanId) return null;
    try {
      var db = getDbOrThrow();
      var doc = await db.collection('shopee_product_history').doc(cleanId).get();
      if (!doc.exists) return null;
      var data = doc.data() || {};
      return {
        produkId: cleanId,
        orders: Array.isArray(data.orders) ? data.orders : [],
        avgStats: data.avgStats || null,
        sampleLimit: normalizeHistorySampleLimit(data.sampleLimit),
        lookbackMonths:
          data.lookbackMonths !== undefined && data.lookbackMonths !== null
            ? normalizeHistoryLookbackMonths(data.lookbackMonths)
            : null,
        truncatedByBudget: Boolean(data.truncatedByBudget),
        windowsScanned: Number(data.windowsScanned) || 0,
        savedAt: String(data.savedAt || '')
      };
    } catch (err) {
      if (err && err.code === 'permission-denied') {
        return {
          _permissionDenied: true,
          _error: err.message || 'Permission denied'
        };
      }
      return null;
    }
  }
};

export default ZcpSettingsService;
