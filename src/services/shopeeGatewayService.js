/**
 * Gateway Tunggal Komunikasi Frontend -> code.gs (Google Apps Script)
 * Browser tidak pernah menghubungi domain Shopee secara langsung.
 */
var runtimeConfig = {
  gasUrl: '',
  apiSecret: ''
};

function normalizeConfig(cfg) {
  var src = cfg && typeof cfg === 'object' ? cfg : {};
  return {
    gasUrl: typeof src.gasUrl === 'string' ? src.gasUrl.trim() : '',
    apiSecret: typeof src.apiSecret === 'string' ? src.apiSecret.trim() : ''
  };
}

async function postToGas(action, payload, overrideConfig) {
  var cfg = overrideConfig ? normalizeConfig(overrideConfig) : runtimeConfig;
  var url = (cfg.gasUrl || runtimeConfig.gasUrl || '').trim();
  if (!url) {
    throw new Error(
      'URL Web App Google Apps Script (GAS_URL) belum diisi. Atur di Pengaturan > Umum & Tampilan.'
    );
  }

  var bodyObj = Object.assign({}, payload || {}, {
    action: action
  });
  if (cfg.apiSecret) {
    bodyObj.apiSecret = cfg.apiSecret;
  }

  var response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(bodyObj)
    });
  } catch (networkErr) {
    throw new Error(
      'Gagal menghubungi code.gs (Apps Script). Pastikan URL Web App benar dan sudah di-deploy dengan akses "Anyone".'
    );
  }

  var rawText = '';
  try {
    rawText = await response.text();
  } catch (e) {
    throw new Error('Gagal membaca respons dari code.gs.');
  }

  var parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (parseErr) {
    throw new Error(
      'Respons code.gs bukan JSON valid (HTTP ' +
        response.status +
        '). Pastikan URL Web App berakhiran /exec dan telah di-deploy ulang.'
    );
  }

  if (!parsed || parsed.success === false) {
    var err = new Error(
      (parsed && parsed.error) || 'Permintaan ke code.gs gagal diproses.'
    );
    if (parsed && parsed.code) {
      err.code = parsed.code;
    }
    throw err;
  }

  return parsed.data !== undefined ? parsed.data : parsed;
}

export const ZcpShopeeGatewayService = {
  setConfig: function (cfg) {
    runtimeConfig = normalizeConfig(cfg);
    return Object.assign({}, runtimeConfig);
  },
  getConfig: function () {
    return Object.assign({}, runtimeConfig);
  },
  checkStatus: function (overrideConfig) {
    return postToGas('shopeeStatus', {}, overrideConfig);
  },
  checkFirebaseStatus: function (overrideConfig) {
    return postToGas('firebaseStatus', {}, overrideConfig);
  },
  getAuthUrl: function (overrideConfig) {
    return postToGas('shopeeAuthUrl', {}, overrideConfig);
  },
  refreshToken: function (overrideConfig) {
    return postToGas('shopeeRefreshToken', {}, overrideConfig);
  },
  syncNowOnServer: function (options, overrideConfig) {
    return postToGas('shopeeSyncNow', options || {}, overrideConfig);
  },
  fetchOrdersWithEscrow: function (options, overrideConfig) {
    return postToGas('shopeeFetchOrdersWithEscrow', options || {}, overrideConfig);
  },
  fetchEscrowBatch: function (orderSnList, overrideConfig) {
    return postToGas(
      'shopeeFetchEscrow',
      { orderSnList: Array.isArray(orderSnList) ? orderSnList : [] },
      overrideConfig
    );
  },
  fetchCatalog: function (options, overrideConfig) {
    return postToGas('shopeeFetchCatalog', options || {}, overrideConfig);
  },
  exportCatalogToFirestore: function (options, overrideConfig) {
    return postToGas('shopeeExportCatalogToFirestore', options || {}, overrideConfig);
  },
  syncPricesToFirestore: function (options, overrideConfig) {
    return postToGas('shopeeSyncPricesToFirestore', options || {}, overrideConfig);
  },
  getLiveItemPrices: function (itemIds, overrideConfig) {
    return postToGas(
      'shopeeGetLiveItemPrices',
      { itemIds: Array.isArray(itemIds) ? itemIds : [] },
      overrideConfig
    );
  },
  updateProductPrice: function (payload, overrideConfig) {
    return postToGas('shopeeUpdatePrice', payload || {}, overrideConfig);
  },
  fetchProductOrderHistory: function (payload, overrideConfig) {
    return postToGas('shopeeFetchProductOrderHistory', payload || {}, overrideConfig);
  },
  runAverageFeeSync: function (options, overrideConfig) {
    return postToGas('shopeeRunAverageFeeSync', options || {}, overrideConfig);
  },
  setAverageFeeTrigger: function (enabled, overrideConfig) {
    return postToGas(
      'shopeeSetAverageFeeTrigger',
      { enabled: Boolean(enabled) },
      overrideConfig
    );
  },
  getAverageFeeTriggerStatus: function (overrideConfig) {
    return postToGas('shopeeGetAverageFeeTriggerStatus', {}, overrideConfig);
  },
  setAutoSyncTrigger: function (enabled, overrideConfig) {
    return postToGas(
      'shopeeSetAutoSyncTrigger',
      { enabled: Boolean(enabled) },
      overrideConfig
    );
  },
  fetchBuyerChat: function (payload, overrideConfig) {
    return postToGas('shopeeFetchBuyerChat', payload || {}, overrideConfig);
  },
  generateShippingDocumentsBatch: function (payload, overrideConfig) {
    return postToGas('shopeeGenerateResiBatch', payload || {}, overrideConfig);
  }
};

export default ZcpShopeeGatewayService;
