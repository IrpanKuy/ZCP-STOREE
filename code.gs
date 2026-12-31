/**
 * =====================================================================
 * ZCP STORE — Google Apps Script Backend (Google Drive & Shopee API)
 * =====================================================================
 *
 * Cara Deploy di Google Apps Script:
 * 1. Buka https://script.google.com > New project (atau buka project existing).
 * 2. Hapus kode bawaan lalu tempel seluruh isi file code.gs ini.
 * 3. Klik Deploy > New deployment (atau Manage deployments > Edit) > Type: Web app.
 *    - Description : ZCP STORE Drive Uploader & Shopee Gateway
 *    - Execute as  : Me (akun Google pemilik Drive/Script)
 *    - Who has access: Anyone (wajib agar callback OAuth Shopee masuk ke doGet)
 * 4. Klik Deploy, izinkan akses saat diminta, lalu salin Web App URL (akhiran /exec).
 * 5. Tempel URL tersebut ke gasConfig.gasUrl di file js/firebase-config.js.
 *
 * Setup Shopee Open Platform (Live):
 * 1. Di Shopee Open Platform Console, isi Live Redirect URL Domain = https://script.google.com
 * 2. Di Apps Script Editor > Project Settings (ikon gerigi) > Script Properties, tambahkan:
 *    - SHOPEE_PARTNER_ID  : Live partner_id Anda
 *    - SHOPEE_PARTNER_KEY : Live API partner_key Anda
 *    - SHOPEE_WEBAPP_URL  : URL Web App /exec hasil Deploy
 * 3. Jalankan fungsi `generateShopeeAuthUrl` 1x, buka URL dari Execution Log,
 *    login toko zcp.store, lalu klik Confirm Authorization.
 * 4. Jalankan fungsi `pasangTriggerRefreshShopeeToken` 1x agar token auto-refresh tiap 2 jam.
 * 5. Jalankan fungsi `testFetchShopeeOrders` untuk melihat data pesanan di Execution Log.
 *
 * Setup Sync Otomatis 24/7 ke Firebase Firestore (Service Account):
 * 1. Buka Firebase Console > Project Settings > Service Accounts > Generate new private key (JSON).
 * 2. Di Apps Script Editor > Project Settings > Script Properties, tambahkan:
 *    - FIREBASE_PROJECT_ID   : zcp-test-88eac (atau projectId Firebase Anda)
 *    - FIREBASE_CLIENT_EMAIL : nilai `client_email` dari file JSON Service Account
 *    - FIREBASE_PRIVATE_KEY  : nilai `private_key` dari file JSON Service Account (termasuk -----BEGIN/END PRIVATE KEY-----)
 * 3. Jalankan fungsi `testFirebaseConnection` 1x untuk memastikan akses Firestore berhasil.
 * 4. Jalankan fungsi `testSyncShopeeOrders` 1x untuk uji sinkronisasi awal ke Firestore.
 * 5. Jalankan fungsi `pasangTriggerSyncShopeeOrders` 1x agar pesanan & profit otomatis tercatat tiap 15 menit (24/7).
 *
 * Cara Mengaktifkan Penghapusan Otomatis File > 1 Bulan (30 Hari):
 * 1. Di editor Apps Script, pilih fungsi `pasangTriggerHapusOtomatis` pada dropdown toolbar atas.
 * 2. Klik Run (jalankan 1 kali saja) dan berikan izin jika diminta.
 * 3. Script otomatis berjalan setiap hari pukul 02:00 untuk membuang file yang lebih dari 30 hari.
 */

// Opsional: Isi ID folder Google Drive tujuan. Kosongkan ('') agar otomatis membuat folder ZCP_STORE_FILES.
var ROOT_FOLDER_ID = "";
var ROOT_FOLDER_NAME = "ZCP_STORE_FILES";

// Batas usia file sebelum dihapus otomatis (1 bulan = 30 hari)
var RETENTION_DAYS = 30;

// Batas ukuran maksimal file (15 MB) dan tipe MIME yang diizinkan
var MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
var ALLOWED_MIME_TYPES = ["image/png", "image/jpeg", "application/pdf"];

// Opsional: Token rahasia tambahan. Jika diisi, samakan nilainya dengan gasConfig.apiSecret di js/firebase-config.js
var API_SECRET = "";

// Konfigurasi Host API Shopee ('https://partner.shopeemobile.com' untuk Live,
// atau 'https://partner.test-stable.shopeemobile.com' untuk Sandbox)
var SHOPEE_HOST = "https://partner.shopeemobile.com";
var SHOPEE_PERLU_DIKIRIM_STATUSES = ["READY_TO_SHIP", "PROCESSED"];
var SHOPEE_TRACKED_ACTIVE_STATUSES = [
  "READY_TO_SHIP",
  "PROCESSED",
  "RETRY_SHIP",
  "SHIPPED",
  "TO_CONFIRM_RECEIVE",
  "IN_CANCEL",
];
var MAX_SHOPEE_TEMPLATES = 500;
var SHOPEE_DEFAULT_OPTIONAL_FIELDS =
  "buyer_user_id,buyer_username,recipient_address,item_list,total_amount,shipping_carrier,pay_time,package_list,note,message_to_seller,ship_by_date,actual_shipping_fee,estimated_shipping_fee,payment_method,currency,cancel_reason,buyer_cancel_reason";
var DEFAULT_FIREBASE_PROJECT_ID = "zcp-test-88eac";

/**
 * Helper membuat response JSON.
 */
function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

/**
 * Mencari folder root jika sudah ada (tanpa membuat baru).
 */
function findRootFolderIfExists() {
  if (ROOT_FOLDER_ID) {
    return DriveApp.getFolderById(ROOT_FOLDER_ID);
  }
  var folders = DriveApp.getFoldersByName(ROOT_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return null;
}

/**
 * Mengambil atau membuat folder root ZCP_STORE_FILES di Google Drive.
 */
function getRootFolder() {
  var existing = findRootFolderIfExists();
  if (existing) {
    return existing;
  }
  return DriveApp.createFolder(ROOT_FOLDER_NAME);
}

/**
 * Mengambil atau membuat subfolder ('designs', 'sablon', atau 'lainnya') di dalam folder root.
 */
function getOrCreateSubfolder(parentFolder, folderKey) {
  var safeFolder =
    folderKey === "designs" || folderKey === "sablon" ? folderKey : "lainnya";
  var iter = parentFolder.getFoldersByName(safeFolder);
  if (iter.hasNext()) {
    return iter.next();
  }
  return parentFolder.createFolder(safeFolder);
}

/**
 * Membersihkan nama file dan menambahkan prefix timestamp agar tidak bentrok.
 */
function buildSafeFileName(originalName) {
  var clean = String(originalName || "file")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .trim();
  if (!clean) {
    clean = "file";
  }
  var tz = Session.getScriptTimeZone() || "Asia/Jakarta";
  var prefix = Utilities.formatDate(new Date(), tz, "yyyyMMdd_HHmmss");
  return prefix + "_" + clean;
}

/**
 * Endpoint GET untuk cek status layanan & menangkap callback OAuth Shopee (?code=...&shop_id=...).
 */
function doGet(e) {
  var params = (e && e.parameter) || {};
  if (params.code && params.shop_id) {
    return handleShopeeAuthCallback(params.code, params.shop_id);
  }

  var cfg = getShopeeConfig();
  return jsonResponse({
    success: true,
    service: "ZCP STORE Google Drive Uploader & Shopee Gateway",
    retentionDays: RETENTION_DAYS,
    shopeeAuthorized: Boolean(cfg.shopId && cfg.refreshToken),
    shopeeShopId: cfg.shopId || null,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Endpoint POST untuk handle upload dan delete file dari frontend.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ success: false, error: "Payload request kosong." });
    }

    var payload = JSON.parse(e.postData.contents);

    if (API_SECRET && payload.apiSecret !== API_SECRET) {
      return jsonResponse({
        success: false,
        error: "Akses ditolak: apiSecret tidak valid.",
      });
    }

    var action = payload.action || "";

    if (action === "upload") {
      return handleUpload(payload);
    }

    if (action === "delete") {
      return handleDelete(payload);
    }

    if (action === "getFilesBase64" || action === "getFileBase64") {
      return handleGetFilesBase64(payload);
    }

    if (action === "shopeeAuthUrl") {
      return jsonResponse({
        success: true,
        data: { authUrl: generateShopeeAuthUrl() },
      });
    }

    if (action === "shopeeStatus") {
      return handleShopeeStatus();
    }

    if (action === "shopeeRefreshToken") {
      return handleShopeeRefreshAction();
    }

    if (action === "shopeeFetchOrders") {
      return handleShopeeFetchOrdersAction(payload);
    }

    if (action === "shopeeFetchOrdersWithEscrow") {
      return handleShopeeFetchOrdersWithEscrowAction(payload);
    }

    if (action === "shopeeFetchTrackedOrderUpdates") {
      return handleShopeeFetchTrackedOrderUpdatesAction(payload);
    }

    if (action === "shopeeFetchEscrow") {
      return handleShopeeFetchEscrowAction(payload);
    }

    if (action === "shopeeSyncNow") {
      return handleShopeeSyncNowAction(payload);
    }

    if (action === "shopeeSetAutoSyncTrigger") {
      return handleShopeeSetAutoSyncTriggerAction(payload);
    }

    if (action === "shopeeFetchCatalog") {
      return handleShopeeFetchCatalogAction(payload);
    }

    if (action === "shopeeExportCatalogToFirestore") {
      return handleShopeeExportCatalogToFirestoreAction(payload);
    }

    if (action === "firebaseStatus") {
      return handleFirebaseStatusAction();
    }

    if (action === "shopeeRequest") {
      return handleShopeeGenericRequestAction(payload);
    }

    if (action === "shopeeGenerateResiBatch") {
      return handleShopeeGenerateResiBatchAction(payload);
    }

    if (action === "shopeeFetchBuyerChat") {
      return handleShopeeFetchBuyerChatAction(payload);
    }

    if (action === "shopeeSyncPricesToFirestore") {
      return handleShopeeSyncPricesToFirestoreAction(payload);
    }

    if (action === "shopeeGetLiveItemPrices") {
      return handleShopeeGetLiveItemPricesAction(payload);
    }

    if (action === "shopeeUpdatePrice") {
      return handleShopeeUpdatePriceAction(payload);
    }

    if (action === "shopeeFetchProductOrderHistory") {
      return handleShopeeFetchProductOrderHistoryAction(payload);
    }

    if (action === "shopeeRunAverageFeeSync") {
      return handleShopeeRunAverageFeeSyncAction(payload);
    }

    if (action === "shopeeSetAverageFeeTrigger") {
      return handleShopeeSetAverageFeeTriggerAction(payload);
    }

    if (action === "shopeeGetAverageFeeTriggerStatus") {
      return handleShopeeGetAverageFeeTriggerStatusAction();
    }

    return jsonResponse({
      success: false,
      error: 'Action "' + action + '" tidak dikenali.',
    });
  } catch (err) {
    return jsonResponse({
      success: false,
      error:
        err && err.message
          ? err.message
          : "Terjadi kesalahan pada Google Apps Script.",
    });
  }
}

/**
 * Memproses upload file base64 ke Google Drive.
 */
function handleUpload(payload) {
  var base64Data = payload.base64Data;
  var originalName = payload.fileName || "file";
  var mimeType = payload.mimeType || "";
  var folderKey =
    payload.folder === "designs" || payload.folder === "sablon"
      ? payload.folder
      : "lainnya";

  if (!base64Data) {
    return jsonResponse({
      success: false,
      error: "Data file (base64Data) wajib diisi.",
    });
  }

  if (ALLOWED_MIME_TYPES.indexOf(mimeType) === -1) {
    return jsonResponse({
      success: false,
      error:
        "Tipe file tidak didukung. Hanya PNG, JPG/JPEG, dan PDF yang diizinkan.",
    });
  }

  var bytes = Utilities.base64Decode(base64Data);
  if (bytes.length > MAX_FILE_SIZE_BYTES) {
    return jsonResponse({
      success: false,
      error: "Ukuran file melebihi batas maksimal 15 MB.",
    });
  }

  var safeFileName = buildSafeFileName(originalName);
  var blob = Utilities.newBlob(bytes, mimeType, safeFileName);

  var rootFolder = getRootFolder();
  var targetFolder = getOrCreateSubfolder(rootFolder, folderKey);
  var file = targetFolder.createFile(blob);

  // Berikan akses lihat lewat link agar admin dapat preview/download langsung dari webapp
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var id = file.getId();
  var viewUrl = "https://drive.google.com/file/d/" + id + "/view";
  var downloadUrl = "https://drive.google.com/uc?export=download&id=" + id;
  var previewUrl =
    mimeType === "application/pdf"
      ? "https://drive.google.com/file/d/" + id + "/preview"
      : "https://drive.google.com/thumbnail?id=" + id + "&sz=w1000";

  return jsonResponse({
    success: true,
    data: {
      fileId: id,
      fileName: safeFileName,
      originalName: originalName,
      mimeType: mimeType,
      size: bytes.length,
      folder: folderKey,
      viewUrl: viewUrl,
      downloadUrl: downloadUrl,
      previewUrl: previewUrl,
      uploadedAt: new Date().toISOString(),
    },
  });
}

/**
 * Memindahkan file ke Trash Google Drive berdasarkan fileId.
 */
function handleDelete(payload) {
  var fileId = payload.fileId;
  if (!fileId) {
    return jsonResponse({
      success: false,
      error: "fileId wajib diisi untuk menghapus file.",
    });
  }

  var file = DriveApp.getFileById(fileId);
  file.setTrashed(true);

  return jsonResponse({
    success: true,
    deletedFileId: fileId,
  });
}

/**
 * Mengambil isi file Google Drive dalam format base64 (untuk analisa gambar AI).
 * Secara default menggunakan UrlFetchApp.fetchAll() terhadap thumbnail sz=w400 agar paralel & cepat,
 * dengan fallback otomatis ke DriveApp.getFileById() jika gagal atau jika mode === 'original'.
 */
function handleGetFilesBase64(payload) {
  var rawIds = [];
  if (payload && Array.isArray(payload.fileIds)) {
    rawIds = payload.fileIds;
  } else if (payload && payload.fileId) {
    rawIds = [payload.fileId];
  }

  var seen = {};
  var fileIds = [];
  for (var i = 0; i < rawIds.length && fileIds.length < 40; i++) {
    var cleanId = String(rawIds[i] || "").trim();
    if (cleanId && !seen[cleanId]) {
      seen[cleanId] = true;
      fileIds.push(cleanId);
    }
  }

  if (!fileIds.length) {
    return jsonResponse({
      success: false,
      error: "fileIds wajib diisi untuk membaca file dari Google Drive.",
    });
  }

  var mode = payload && payload.mode === "original" ? "original" : "thumb";
  var rawThumb =
    payload && typeof payload.thumbSize === "string"
      ? payload.thumbSize.trim()
      : "";
  var thumbSize = /^w\d{2,4}$/.test(rawThumb) ? rawThumb : "w400";

  var MAX_AI_READ_BYTES = 8 * 1024 * 1024;
  var filesMap = {};
  var errorsMap = {};
  var handled = {};

  // Ambil thumbnail paralel lewat UrlFetchApp.fetchAll() agar tidak sequential ke DriveApp
  if (mode !== "original") {
    var requests = [];
    for (var r = 0; r < fileIds.length; r++) {
      requests.push({
        url:
          "https://drive.google.com/thumbnail?id=" +
          encodeURIComponent(fileIds[r]) +
          "&sz=" +
          thumbSize,
        method: "get",
        muteHttpExceptions: true,
        followRedirects: true,
      });
    }

    try {
      var responses = UrlFetchApp.fetchAll(requests);
      for (var k = 0; k < fileIds.length; k++) {
        var tfid = fileIds[k];
        var resp = responses && responses[k];
        if (!resp || resp.getResponseCode() !== 200) continue;

        var headers = resp.getHeaders() || {};
        var contentType = String(
          headers["Content-Type"] || headers["content-type"] || "",
        );
        if (contentType.toLowerCase().indexOf("image/") !== 0) continue;

        var thumbBytes = resp.getContent();
        if (
          thumbBytes &&
          thumbBytes.length > 0 &&
          thumbBytes.length <= MAX_AI_READ_BYTES
        ) {
          filesMap[tfid] = {
            fileId: tfid,
            fileName: "",
            mimeType: contentType.split(";")[0].trim(),
            size: thumbBytes.length,
            base64: Utilities.base64Encode(thumbBytes),
            mode: "thumb",
          };
          handled[tfid] = true;
        }
      }
    } catch (fetchAllErr) {
      // Abaikan error fetchAll massal; lanjutkan fallback DriveApp per file
    }
  }

  for (var j = 0; j < fileIds.length; j++) {
    var fid = fileIds[j];
    if (handled[fid]) continue;
    try {
      var file = DriveApp.getFileById(fid);
      if (file.isTrashed()) {
        errorsMap[fid] = "File sudah berada di Trash.";
        continue;
      }
      var size = file.getSize();
      if (size > MAX_AI_READ_BYTES) {
        errorsMap[fid] = "Ukuran file melebihi batas baca AI (8 MB).";
        continue;
      }
      var blob = file.getBlob();
      var bytes = blob.getBytes();
      var mimeType =
        blob.getContentType() || file.getMimeType() || "image/jpeg";
      filesMap[fid] = {
        fileId: fid,
        fileName: file.getName(),
        mimeType: mimeType,
        size: bytes.length,
        base64: Utilities.base64Encode(bytes),
        mode: "original",
      };
    } catch (err) {
      errorsMap[fid] =
        err && err.message ? err.message : "Gagal membaca file Drive.";
    }
  }

  return jsonResponse({
    success: true,
    files: filesMap,
    errors: errorsMap,
  });
}

/**
 * Menghapus (memindahkan ke Trash) semua file di folder ZCP_STORE_FILES
 * beserta seluruh subfoldernya yang dibuat lebih dari 1 bulan (RETENTION_DAYS = 30 hari) lalu.
 */
function hapusFileLebihDariSebulan() {
  var cutoffDate = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  var rootFolder = findRootFolderIfExists();

  if (!rootFolder) {
    Logger.log(
      'Folder root "' +
        ROOT_FOLDER_NAME +
        '" belum ada. Tidak ada file yang diperiksa.',
    );
    return {
      checkedCount: 0,
      deletedCount: 0,
      cutoffDate: cutoffDate.toISOString(),
      note: "Folder root belum ada.",
    };
  }

  var stats = {
    checkedCount: 0,
    deletedCount: 0,
  };

  scanAndTrashExpiredFiles(rootFolder, cutoffDate, stats);

  var summary = {
    checkedCount: stats.checkedCount,
    deletedCount: stats.deletedCount,
    cutoffDate: cutoffDate.toISOString(),
  };

  Logger.log(
    "Ringkasan Pembersihan File (> " +
      RETENTION_DAYS +
      " hari): " +
      "Diperiksa=" +
      summary.checkedCount +
      ", Dihapus=" +
      summary.deletedCount +
      ", Batas Tanggal=" +
      summary.cutoffDate,
  );

  return summary;
}

/**
 * Rekursif memeriksa file pada folder dan seluruh subfoldernya.
 */
function scanAndTrashExpiredFiles(folder, cutoffDate, stats) {
  var files = folder.getFiles();
  while (files.hasNext()) {
    var file = files.next();
    stats.checkedCount += 1;

    if (file.getDateCreated() < cutoffDate) {
      file.setTrashed(true);
      stats.deletedCount += 1;
      Logger.log(
        "Dihapus (Trash): " +
          file.getName() +
          " | ID: " +
          file.getId() +
          " | Dibuat: " +
          file.getDateCreated().toISOString(),
      );
    }
  }

  var subFolders = folder.getFolders();
  while (subFolders.hasNext()) {
    var sub = subFolders.next();
    scanAndTrashExpiredFiles(sub, cutoffDate, stats);
  }
}

/**
 * Jalankan fungsi ini 1x secara manual di Google Apps Script Editor
 * untuk menjadwalkan penghapusan file > 30 hari otomatis setiap hari pukul 02:00.
 */
function pasangTriggerHapusOtomatis() {
  hapusTriggerOtomatis();

  ScriptApp.newTrigger("hapusFileLebihDariSebulan")
    .timeBased()
    .everyDays(1)
    .atHour(2)
    .create();

  Logger.log(
    "Trigger harian hapusFileLebihDariSebulan berhasil dipasang (berjalan tiap hari pukul 02:00).",
  );
}

/**
 * Menghapus semua trigger otomatis untuk fungsi hapusFileLebihDariSebulan.
 */
function hapusTriggerOtomatis() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "hapusFileLebihDariSebulan") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}

/* =====================================================================
 * MODUL INTEGRASI SHOPEE OPEN PLATFORM API V2
 * ===================================================================== */

/**
 * Mengambil konfigurasi dan token Shopee dari Script Properties.
 */
function getShopeeConfig() {
  var props = PropertiesService.getScriptProperties();
  var serviceUrl = "";
  try {
    serviceUrl = ScriptApp.getService().getUrl() || "";
  } catch (err) {
    serviceUrl = "";
  }
  return {
    host: (props.getProperty("SHOPEE_HOST") || SHOPEE_HOST).replace(/\/+$/, ""),
    partnerId: Number(props.getProperty("SHOPEE_PARTNER_ID") || 0),
    partnerKey: props.getProperty("SHOPEE_PARTNER_KEY") || "",
    webappUrl: (
      props.getProperty("WEBAPP_URL") ||
      props.getProperty("SHOPEE_WEBAPP_URL") ||
      serviceUrl ||
      ""
    ).trim(),
    shopId: Number(props.getProperty("SHOPEE_SHOP_ID") || 0),
    accessToken: props.getProperty("SHOPEE_ACCESS_TOKEN") || "",
    refreshToken: props.getProperty("SHOPEE_REFRESH_TOKEN") || "",
    expiresAt: Number(props.getProperty("SHOPEE_TOKEN_EXPIRES_AT") || 0),
  };
}

/**
 * Menyimpan pasangan token Shopee terbaru ke Script Properties.
 */
function saveShopeeTokens(shopId, tokenData) {
  var expireInSec = Number(tokenData && tokenData.expire_in) || 14400;
  var expiresAt = Date.now() + expireInSec * 1000;
  var nextProps = {
    SHOPEE_ACCESS_TOKEN: String(tokenData.access_token || ""),
    SHOPEE_REFRESH_TOKEN: String(tokenData.refresh_token || ""),
    SHOPEE_TOKEN_EXPIRES_AT: String(expiresAt),
  };
  if (shopId) {
    nextProps.SHOPEE_SHOP_ID = String(shopId);
  }
  PropertiesService.getScriptProperties().setProperties(nextProps);
  return expiresAt;
}

/**
 * Menghitung signature HMAC-SHA256 hex lowercase sesuai standar Shopee OpenAPI v2.
 */
function shopeeHmacHex(baseString, partnerKey) {
  var rawSig = Utilities.computeHmacSha256Signature(baseString, partnerKey);
  var hex = "";
  for (var i = 0; i < rawSig.length; i++) {
    hex += ("0" + (rawSig[i] & 0xff).toString(16)).slice(-2);
  }
  return hex;
}

/**
 * Menyusun query string dari objek parameter.
 */
function buildQueryString(params) {
  var parts = [];
  var keys = Object.keys(params || {});
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var v = params[k];
    if (v === undefined || v === null || v === "") continue;
    parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(v)));
  }
  return parts.join("&");
}

/**
 * Helper terpusat untuk memanggil endpoint Shopee OpenAPI v2 (Auth maupun Shop API).
 */
function shopeeRequestRaw(path, options) {
  var opts = options || {};
  var cfg = getShopeeConfig();
  if (!cfg.partnerId || !cfg.partnerKey) {
    throw new Error(
      "SHOPEE_PARTNER_ID dan SHOPEE_PARTNER_KEY wajib diisi di Script Properties.",
    );
  }

  var cleanPath = String(path || "").trim();
  if (cleanPath.charAt(0) !== "/") {
    cleanPath = "/" + cleanPath;
  }

  var isAuthEndpoint = Boolean(opts.isAuthEndpoint);
  var resolvedAccessToken = "";
  if (!isAuthEndpoint) {
    resolvedAccessToken = opts.accessToken || getValidShopeeAccessToken();
    if (!cfg.shopId) {
      throw new Error(
        "SHOPEE_SHOP_ID belum tersedia. Lakukan otorisasi toko terlebih dahulu.",
      );
    }
  }

  var method = String(opts.method || "get").toLowerCase();
  var maxAttempts = 3;
  var lastNetworkErr = null;
  var response = null;
  var statusCode = 0;
  var rawText = "{}";

  for (var attempt = 1; attempt <= maxAttempts; attempt++) {
    var timestamp = Math.floor(Date.now() / 1000);
    var queryParams = {
      partner_id: cfg.partnerId,
      timestamp: timestamp,
    };

    var baseString = String(cfg.partnerId) + cleanPath + String(timestamp);
    if (!isAuthEndpoint) {
      baseString += String(resolvedAccessToken) + String(cfg.shopId);
      queryParams.access_token = resolvedAccessToken;
      queryParams.shop_id = cfg.shopId;
    }

    queryParams.sign = shopeeHmacHex(baseString, cfg.partnerKey);

    if (opts.query && typeof opts.query === "object") {
      var extraKeys = Object.keys(opts.query);
      for (var i = 0; i < extraKeys.length; i++) {
        var ek = extraKeys[i];
        queryParams[ek] = opts.query[ek];
      }
    }

    var url = cfg.host + cleanPath + "?" + buildQueryString(queryParams);
    var fetchOptions = {
      method: method,
      muteHttpExceptions: true,
    };
    if (method !== "get" && opts.body !== undefined) {
      fetchOptions.contentType = "application/json";
      fetchOptions.payload = JSON.stringify(opts.body);
    }

    try {
      response = UrlFetchApp.fetch(url, fetchOptions);
      statusCode = response.getResponseCode();
      rawText = response.getContentText() || "{}";
      if ((statusCode === 429 || statusCode >= 500) && attempt < maxAttempts) {
        Utilities.sleep(800 * attempt);
        continue;
      }
      lastNetworkErr = null;
      break;
    } catch (fetchErr) {
      lastNetworkErr = fetchErr;
      if (attempt < maxAttempts) {
        Utilities.sleep(800 * attempt);
        continue;
      }
    }
  }

  if (lastNetworkErr) {
    var errMsg =
      lastNetworkErr && lastNetworkErr.message
        ? lastNetworkErr.message
        : String(lastNetworkErr);
    throw new Error(
      "Gagal terhubung ke server Shopee (" +
        cfg.host +
        cleanPath +
        ") setelah " +
        maxAttempts +
        "x percobaan: " +
        errMsg,
    );
  }

  var parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (parseErr) {
    throw new Error(
      "Respons Shopee tidak valid (HTTP " + statusCode + "): " + rawText,
    );
  }

  if (parsed && parsed.error) {
    throw new Error(
      "Shopee API Error [" + parsed.error + "]: " + (parsed.message || rawText),
    );
  }

  return parsed;
}

/**
 * Helper memanggil endpoint Shopee OpenAPI v2 yang mengembalikan binary (PDF / ZIP),
 * misalnya /api/v2/logistics/download_shipping_document.
 * Jangan langsung mem-parse sebagai JSON; cek magic bytes %PDF atau PK terlebih dahulu.
 */
function shopeeRequestBinary(path, options) {
  var opts = options || {};
  var cfg = getShopeeConfig();
  if (!cfg.partnerId || !cfg.partnerKey) {
    throw new Error(
      "SHOPEE_PARTNER_ID dan SHOPEE_PARTNER_KEY wajib diisi di Script Properties.",
    );
  }

  var cleanPath = String(path || "").trim();
  if (cleanPath.charAt(0) !== "/") {
    cleanPath = "/" + cleanPath;
  }

  var resolvedAccessToken = opts.accessToken || getValidShopeeAccessToken();
  if (!cfg.shopId) {
    throw new Error(
      "SHOPEE_SHOP_ID belum tersedia. Lakukan otorisasi toko terlebih dahulu.",
    );
  }

  var method = String(opts.method || "post").toLowerCase();
  var maxAttempts = 3;
  var lastNetworkErr = null;
  var response = null;
  var statusCode = 0;

  for (var attempt = 1; attempt <= maxAttempts; attempt++) {
    var timestamp = Math.floor(Date.now() / 1000);
    var baseString =
      String(cfg.partnerId) +
      cleanPath +
      String(timestamp) +
      String(resolvedAccessToken) +
      String(cfg.shopId);
    var queryParams = {
      partner_id: cfg.partnerId,
      timestamp: timestamp,
      access_token: resolvedAccessToken,
      shop_id: cfg.shopId,
      sign: shopeeHmacHex(baseString, cfg.partnerKey),
    };

    if (opts.query && typeof opts.query === "object") {
      var extraKeys = Object.keys(opts.query);
      for (var i = 0; i < extraKeys.length; i++) {
        var ek = extraKeys[i];
        queryParams[ek] = opts.query[ek];
      }
    }

    var url = cfg.host + cleanPath + "?" + buildQueryString(queryParams);
    var fetchOptions = {
      method: method,
      muteHttpExceptions: true,
    };
    if (method !== "get" && opts.body !== undefined) {
      fetchOptions.contentType = "application/json";
      fetchOptions.payload = JSON.stringify(opts.body);
    }

    try {
      response = UrlFetchApp.fetch(url, fetchOptions);
      statusCode = response.getResponseCode();
      if ((statusCode === 429 || statusCode >= 500) && attempt < maxAttempts) {
        Utilities.sleep(800 * attempt);
        continue;
      }
      lastNetworkErr = null;
      break;
    } catch (fetchErr) {
      lastNetworkErr = fetchErr;
      if (attempt < maxAttempts) {
        Utilities.sleep(800 * attempt);
        continue;
      }
    }
  }

  if (lastNetworkErr || !response) {
    var errMsg =
      lastNetworkErr && lastNetworkErr.message
        ? lastNetworkErr.message
        : String(lastNetworkErr || "Tidak ada respons");
    throw new Error(
      "Gagal terhubung ke server Shopee (" +
        cfg.host +
        cleanPath +
        ") setelah " +
        maxAttempts +
        "x percobaan: " +
        errMsg,
    );
  }

  var bytes = response.getContent() || [];
  var isPdfBytes =
    bytes.length >= 4 &&
    (bytes[0] & 0xff) === 0x25 &&
    (bytes[1] & 0xff) === 0x50 &&
    (bytes[2] & 0xff) === 0x44 &&
    (bytes[3] & 0xff) === 0x46;
  if (isPdfBytes) {
    return {
      kind: "pdf",
      pdfBase64List: [Utilities.base64Encode(bytes)],
    };
  }

  var isZipBytes =
    bytes.length >= 2 &&
    (bytes[0] & 0xff) === 0x50 &&
    (bytes[1] & 0xff) === 0x4b;
  if (isZipBytes) {
    var zipBlob = Utilities.newBlob(bytes, "application/zip", "shopee_awb.zip");
    var unzipped = Utilities.unzip(zipBlob) || [];
    var pdfList = [];
    for (var u = 0; u < unzipped.length; u++) {
      var entryBlob = unzipped[u];
      if (!entryBlob) continue;
      var entryName = String(entryBlob.getName() || "").toLowerCase();
      var entryBytes = entryBlob.getBytes() || [];
      var entryIsPdf =
        entryName.slice(-4) === ".pdf" ||
        (entryBytes.length >= 4 &&
          (entryBytes[0] & 0xff) === 0x25 &&
          (entryBytes[1] & 0xff) === 0x50 &&
          (entryBytes[2] & 0xff) === 0x44 &&
          (entryBytes[3] & 0xff) === 0x46);
      if (entryIsPdf && entryBytes.length > 0) {
        pdfList.push(Utilities.base64Encode(entryBytes));
      }
    }
    if (pdfList.length > 0) {
      return {
        kind: "zip_pdf",
        pdfBase64List: pdfList,
      };
    }
    throw new Error("Arsip ZIP resi dari Shopee tidak berisi file PDF.");
  }

  var rawText = response.getContentText() || "";
  var parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch (parseErr) {
    parsed = null;
  }
  if (parsed && parsed.error) {
    var shopeeErr = new Error(
      "Shopee API Error [" + parsed.error + "]: " + (parsed.message || rawText),
    );
    shopeeErr.shopeeErrorCode = String(parsed.error);
    throw shopeeErr;
  }

  var headers = response.getHeaders() || {};
  var contentType = String(
    headers["Content-Type"] || headers["content-type"] || "",
  );
  throw new Error(
    "Respons download resi Shopee bukan PDF valid (HTTP " +
      statusCode +
      (contentType ? ", " + contentType : "") +
      "): " +
      rawText.slice(0, 260),
  );
}

/**
 * Menghasilkan URL otorisasi toko Shopee Live. Jalankan 1x lalu buka link dari Execution Log.
 */
function generateShopeeAuthUrl() {
  var cfg = getShopeeConfig();
  if (!cfg.partnerId || !cfg.partnerKey) {
    throw new Error(
      "Isi SHOPEE_PARTNER_ID dan SHOPEE_PARTNER_KEY di Script Properties terlebih dahulu.",
    );
  }
  if (!cfg.webappUrl) {
    throw new Error(
      "Isi SHOPEE_WEBAPP_URL (URL Web App /exec) di Script Properties terlebih dahulu.",
    );
  }

  var path = "/api/v2/shop/auth_partner";
  var timestamp = Math.floor(Date.now() / 1000);
  var sign = shopeeHmacHex(
    String(cfg.partnerId) + path + String(timestamp),
    cfg.partnerKey,
  );
  var authUrl =
    cfg.host +
    path +
    "?" +
    buildQueryString({
      partner_id: cfg.partnerId,
      timestamp: timestamp,
      sign: sign,
      redirect: cfg.webappUrl,
    });

  Logger.log(
    "Buka URL otorisasi ini di browser (login akun toko zcp.store):\n" +
      authUrl,
  );
  return authUrl;
}

/**
 * Menangani redirect OAuth dari Shopee (?code=...&shop_id=...) dan menukarnya dengan token pertama.
 */
function handleShopeeAuthCallback(code, rawShopId) {
  var shopId = Number(rawShopId || 0);
  var cfg = getShopeeConfig();
  try {
    if (!code || !shopId) {
      throw new Error("Parameter code atau shop_id tidak lengkap.");
    }
    var data = shopeeRequestRaw("/api/v2/auth/token/get", {
      isAuthEndpoint: true,
      method: "post",
      body: {
        code: String(code).trim(),
        shop_id: shopId,
        partner_id: cfg.partnerId,
      },
    });

    if (!data.access_token || !data.refresh_token) {
      throw new Error("Token Shopee tidak ditemukan pada respons.");
    }

    var expiresAt = saveShopeeTokens(shopId, data);
    return HtmlService.createHtmlOutput(
      "<h3>Otorisasi Shopee Berhasil</h3>" +
        "<p>Shop ID: <b>" +
        shopId +
        "</b></p>" +
        "<p>Token aktif hingga: <b>" +
        new Date(expiresAt).toLocaleString("id-ID") +
        "</b></p>" +
        "<p>Jangan lupa jalankan <code>pasangTriggerRefreshShopeeToken</code> agar token selalu diperpanjang otomatis.</p>",
    );
  } catch (err) {
    return HtmlService.createHtmlOutput(
      "<h3>Otorisasi Shopee Gagal</h3><pre>" +
        String((err && err.message) || err) +
        "</pre>",
    );
  }
}

/**
 * Memperbarui access_token & refresh_token Shopee menggunakan LockService agar bebas race condition.
 */
function refreshShopeeToken() {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var cfg = getShopeeConfig();
    if (!cfg.refreshToken || !cfg.shopId) {
      throw new Error(
        "Belum ada refresh_token atau SHOPEE_SHOP_ID. Jalankan otorisasi toko dulu.",
      );
    }

    var data = shopeeRequestRaw("/api/v2/auth/access_token/get", {
      isAuthEndpoint: true,
      method: "post",
      body: {
        refresh_token: cfg.refreshToken,
        partner_id: cfg.partnerId,
        shop_id: cfg.shopId,
      },
    });

    if (!data.access_token || !data.refresh_token) {
      throw new Error("Respons refresh token tidak lengkap.");
    }

    var expiresAt = saveShopeeTokens(cfg.shopId, data);
    Logger.log(
      "Refresh token Shopee sukses. Berlaku s/d: " +
        new Date(expiresAt).toISOString(),
    );
    return data.access_token;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Mengembalikan access_token yang masih valid; otomatis refresh jika sisa masa aktif < 5 menit.
 */
function getValidShopeeAccessToken() {
  var cfg = getShopeeConfig();
  if (!cfg.accessToken || Date.now() >= cfg.expiresAt - 5 * 60 * 1000) {
    return refreshShopeeToken();
  }
  return cfg.accessToken;
}

/**
 * Pasang trigger otomatis setiap 2 jam untuk memperpanjang token Shopee.
 */
function pasangTriggerRefreshShopeeToken() {
  hapusTriggerRefreshShopeeToken();

  ScriptApp.newTrigger("refreshShopeeToken").timeBased().everyHours(2).create();

  Logger.log(
    "Trigger refreshShopeeToken berhasil dipasang (berjalan tiap 2 jam).",
  );
}

/**
 * Menghapus trigger refreshShopeeToken.
 */
function hapusTriggerRefreshShopeeToken() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "refreshShopeeToken") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}

/**
 * Menentukan daftar status pesanan Shopee yang akan ditarik.
 * Default selalu hanya "Perlu Dikirim": ["READY_TO_SHIP", "PROCESSED"].
 */
function spResolveTargetOrderStatuses(options) {
  var opts = options || {};
  var list = [];
  if (Array.isArray(opts.orderStatuses) && opts.orderStatuses.length) {
    for (var i = 0; i < opts.orderStatuses.length; i++) {
      var st = String(opts.orderStatuses[i] || "").toUpperCase().trim();
      if (st && list.indexOf(st) === -1) {
        list.push(st);
      }
    }
  } else if (typeof opts.orderStatus === "string" && opts.orderStatus.trim()) {
    var single = opts.orderStatus.toUpperCase().trim();
    if (single) {
      list.push(single);
    }
  }
  if (!list.length) {
    return SHOPEE_PERLU_DIKIRIM_STATUSES.slice();
  }
  return list;
}

function spCollectShopeeOrderSnsForWindow(
  accessToken,
  statusCode,
  timeRangeField,
  timeFrom,
  timeTo,
  pageSize,
  maxPages,
  seenSn,
  orderSns,
) {
  var cursor = "";
  var statusMore = false;
  var statusNextCursor = "";
  var pagesFetched = 0;

  for (var page = 0; page < maxPages; page++) {
    var listRes = shopeeRequestRaw("/api/v2/order/get_order_list", {
      method: "get",
      accessToken: accessToken,
      query: {
        time_range_field: timeRangeField,
        time_from: timeFrom,
        time_to: timeTo,
        page_size: pageSize,
        cursor: cursor,
        order_status: statusCode,
      },
    });

    var respObj = (listRes && listRes.response) || {};
    var rawOrders = Array.isArray(respObj.order_list) ? respObj.order_list : [];
    for (var i = 0; i < rawOrders.length; i++) {
      var rSn =
        rawOrders[i] && rawOrders[i].order_sn
          ? String(rawOrders[i].order_sn).trim()
          : "";
      if (rSn && !seenSn[rSn]) {
        seenSn[rSn] = true;
        orderSns.push(rSn);
      }
    }
    pagesFetched += 1;
    statusMore = Boolean(respObj.more);
    statusNextCursor = respObj.next_cursor || "";
    if (!statusMore || !statusNextCursor) {
      break;
    }
    cursor = statusNextCursor;
  }

  return {
    pagesFetched: pagesFetched,
    more: statusMore,
    nextCursor: statusNextCursor,
  };
}

/**
 * Mengambil seluruh order_sn berstatus target (READY_TO_SHIP, PROCESSED) secara ALL TIME
 * dengan memecah rentang waktu menjadi blok < 15 hari (sesuai batas API Shopee OpenAPI v2)
 * dengan overlap 1 hari agar tidak ada pesanan yang terlewat di batas rentang.
 */
function spCollectShopeeOrderSnsAllTime(accessToken, targetStatuses, opts) {
  var options = opts || {};
  var nowSec = Number(options.timeTo) || Math.floor(Date.now() / 1000);
  var maxLookbackDays = Math.min(
    1825,
    Math.max(15, Number(options.maxLookbackDays) || 365),
  );
  var earliestSec = nowSec - maxLookbackDays * 24 * 60 * 60;
  var windowSpanSec = 15 * 24 * 60 * 60 - 60; // 14 hari 23 jam 59 menit (< batas 15 hari API Shopee)
  var windowStepSec = 14 * 24 * 60 * 60; // overlap 1 hari antar blok
  var pageSize = Math.min(100, Math.max(1, Number(options.pageSize) || 100));
  var maxPagesPerWindow = Math.min(
    50,
    Math.max(1, Number(options.maxPages) || 20),
  );
  var timeRangeField = options.timeRangeField || "create_time";
  var startedAtMs = Date.now();
  var maxRuntimeMs = Math.max(30000, Number(options.maxRuntimeMs) || 230000);

  var seenSn = {};
  var orderSns = [];
  var pagesFetched = 0;
  var windowsScanned = 0;
  var emptyStreak = 0;
  var minUnconditionalWindows = 12; // Minimal ~180 hari (6 bulan) selalu dipindai penuh
  var stopAfterEmptyStreak = 6; // Berhenti bila >= 90 hari berturut-turut di luar 6 bulan kosong
  var hasMoreDueToBudget = false;

  for (var wTo = nowSec; wTo > earliestSec; wTo -= windowStepSec) {
    if (windowsScanned > 0 && Date.now() - startedAtMs >= maxRuntimeMs) {
      hasMoreDueToBudget = true;
      break;
    }

    var wFrom = Math.max(earliestSec, wTo - windowSpanSec);
    if (wFrom >= wTo) break;

    var countBeforeWindow = orderSns.length;
    for (var stIdx = 0; stIdx < targetStatuses.length; stIdx++) {
      var winMeta = spCollectShopeeOrderSnsForWindow(
        accessToken,
        targetStatuses[stIdx],
        timeRangeField,
        wFrom,
        wTo,
        pageSize,
        maxPagesPerWindow,
        seenSn,
        orderSns,
      );
      pagesFetched += winMeta.pagesFetched;
      if (winMeta.more) {
        hasMoreDueToBudget = true;
      }
    }

    windowsScanned += 1;
    if (orderSns.length === countBeforeWindow) {
      emptyStreak += 1;
    } else {
      emptyStreak = 0;
    }

    if (
      windowsScanned >= minUnconditionalWindows &&
      emptyStreak >= stopAfterEmptyStreak
    ) {
      break;
    }
    if (wFrom <= earliestSec) {
      break;
    }
    Utilities.sleep(100);
  }

  return {
    orderSns: orderSns,
    pagesFetched: pagesFetched,
    windowsScanned: windowsScanned,
    more: hasMoreDueToBudget,
    nextCursor: "",
  };
}

/**
 * Mengambil daftar dan detail pesanan Shopee.
 * Bisa menerima orderSnList langsung, allTime (scan blok 15 hari), atau rentang waktu.
 * Default hanya menarik pesanan "Perlu Dikirim" (READY_TO_SHIP, PROCESSED).
 */
function fetchShopeeOrders(options) {
  var opts = options || {};
  var accessToken = getValidShopeeAccessToken();
  var optionalFields = opts.optionalFields || SHOPEE_DEFAULT_OPTIONAL_FIELDS;
  var targetStatuses = spResolveTargetOrderStatuses(opts);

  var orderSns = [];
  var seenSn = {};
  var listMeta = {
    more: false,
    nextCursor: "",
    windowsScanned: 0,
  };

  if (Array.isArray(opts.orderSnList) && opts.orderSnList.length) {
    for (var s = 0; s < opts.orderSnList.length; s++) {
      var cleanSn = String(opts.orderSnList[s] || "").trim();
      if (cleanSn && !seenSn[cleanSn]) {
        seenSn[cleanSn] = true;
        orderSns.push(cleanSn);
      }
    }
  } else if (opts.allTime === true) {
    var allTimeCollected = spCollectShopeeOrderSnsAllTime(
      accessToken,
      targetStatuses,
      opts,
    );
    orderSns = allTimeCollected.orderSns;
    listMeta.more = allTimeCollected.more;
    listMeta.nextCursor = allTimeCollected.nextCursor;
    listMeta.windowsScanned = allTimeCollected.windowsScanned;
  } else {
    var nowSec = Math.floor(Date.now() / 1000);
    var daysBack = Math.min(15, Math.max(1, Number(opts.daysBack) || 7));
    var timeTo = Number(opts.timeTo) || nowSec;
    var timeFrom = Number(opts.timeFrom) || timeTo - daysBack * 24 * 60 * 60;
    if (timeTo - timeFrom > 15 * 24 * 60 * 60) {
      timeFrom = timeTo - 15 * 24 * 60 * 60 + 60;
    }
    var pageSize = Math.min(100, Math.max(1, Number(opts.pageSize) || 50));
    var maxPages = Math.min(20, Math.max(1, Number(opts.maxPages) || 5));

    for (var stIdx = 0; stIdx < targetStatuses.length; stIdx++) {
      var statusCode = targetStatuses[stIdx];
      var winRes = spCollectShopeeOrderSnsForWindow(
        accessToken,
        statusCode,
        opts.timeRangeField || "create_time",
        timeFrom,
        timeTo,
        pageSize,
        maxPages,
        seenSn,
        orderSns,
      );
      if (winRes.more) {
        listMeta.more = true;
        listMeta.nextCursor = winRes.nextCursor;
      }
    }
  }

  var detailedOrders = [];
  // Batas maksimal Shopee get_order_detail adalah 50 order_sn per panggilan
  for (var start = 0; start < orderSns.length; start += 50) {
    var chunk = orderSns.slice(start, start + 50);
    var detailRes = shopeeRequestRaw("/api/v2/order/get_order_detail", {
      method: "get",
      accessToken: accessToken,
      query: {
        order_sn_list: chunk.join(","),
        response_optional_fields: optionalFields,
      },
    });
    var chunkOrders =
      (detailRes && detailRes.response && detailRes.response.order_list) || [];
    detailedOrders = detailedOrders.concat(chunkOrders);
  }

  var hasExplicitOrderSns =
    Array.isArray(opts.orderSnList) && opts.orderSnList.length > 0;
  var hasExplicitStatuses =
    (Array.isArray(opts.orderStatuses) && opts.orderStatuses.length > 0) ||
    (typeof opts.orderStatus === "string" && Boolean(opts.orderStatus.trim()));

  if (targetStatuses.length > 0 && (!hasExplicitOrderSns || hasExplicitStatuses)) {
    var allowedStatusMap = {};
    for (var ts = 0; ts < targetStatuses.length; ts++) {
      allowedStatusMap[targetStatuses[ts]] = true;
    }
    var filteredOrders = [];
    for (var fo = 0; fo < detailedOrders.length; fo++) {
      var ord = detailedOrders[fo];
      var ordStatus = String((ord && ord.order_status) || "")
        .toUpperCase()
        .trim();
      if (ord && allowedStatusMap[ordStatus]) {
        filteredOrders.push(ord);
      }
    }
    detailedOrders = filteredOrders;
  }

  return {
    totalFetched: detailedOrders.length,
    more: listMeta.more,
    nextCursor: listMeta.nextCursor,
    orderStatuses: targetStatuses,
    orders: detailedOrders,
  };
}

/**
 * Mengambil detail escrow/potongan Shopee secara batch (maks 50 order_sn per panggilan)
 * dengan fallback otomatis ke get_escrow_detail per order jika endpoint batch gagal.
 */
function fetchShopeeEscrowBatch(orderSnList, accessToken) {
  var list = Array.isArray(orderSnList)
    ? orderSnList
        .map(function (sn) {
          return String(sn || "").trim();
        })
        .filter(Boolean)
    : [];

  var escrowMap = {};
  var escrowErrors = {};
  if (!list.length) {
    return { escrowMap: escrowMap, escrowErrors: escrowErrors };
  }

  var token = accessToken || getValidShopeeAccessToken();

  for (var start = 0; start < list.length; start += 50) {
    var chunk = list.slice(start, start + 50);
    var batchSucceeded = false;
    try {
      var batchRes = shopeeRequestRaw("/api/v2/payment/get_escrow_detail_batch", {
        method: "post",
        accessToken: token,
        body: {
          order_sn_list: chunk,
        },
      });
      var items =
        (batchRes && Array.isArray(batchRes.response)
          ? batchRes.response
          : batchRes &&
              batchRes.response &&
              Array.isArray(batchRes.response.escrow_detail_list)
            ? batchRes.response.escrow_detail_list
            : []) || [];

      for (var i = 0; i < items.length; i++) {
        var entry = items[i] || {};
        var detail = entry.escrow_detail || entry;
        var sn = String(detail.order_sn || entry.order_sn || "").trim();
        if (sn) {
          escrowMap[sn] = detail;
        }
      }
      batchSucceeded = true;
    } catch (batchErr) {
      batchSucceeded = false;
    }

    if (!batchSucceeded) {
      for (var j = 0; j < chunk.length; j++) {
        var singleSn = chunk[j];
        try {
          var singleRes = shopeeRequestRaw("/api/v2/payment/get_escrow_detail", {
            method: "get",
            accessToken: token,
            query: {
              order_sn: singleSn,
            },
          });
          if (singleRes && singleRes.response) {
            escrowMap[singleSn] = singleRes.response;
          }
        } catch (singleErr) {
          escrowErrors[singleSn] =
            singleErr && singleErr.message
              ? singleErr.message
              : "Gagal mengambil detail escrow.";
        }
      }
    }
  }

  return {
    escrowMap: escrowMap,
    escrowErrors: escrowErrors,
  };
}

/**
 * Mengambil detail pesanan Shopee berdasarkan daftar order_sn (batch 50)
 * tanpa memfilter status (sehingga perubahan ke SHIPPED/COMPLETED/CANCELLED ikut terbaca).
 */
function fetchShopeeOrderDetailsBySns(orderSnList, options) {
  var opts = options || {};
  var accessToken = opts.accessToken || getValidShopeeAccessToken();
  var optionalFields = opts.optionalFields || SHOPEE_DEFAULT_OPTIONAL_FIELDS;
  var includeEscrow = Boolean(opts.includeEscrow);
  var escrowOnlyStatuses = Array.isArray(opts.escrowOnlyStatuses)
    ? opts.escrowOnlyStatuses
    : null;
  var serverTimeSec = Math.floor(Date.now() / 1000);

  var cleanSns = [];
  var seenSn = {};
  var rawList = Array.isArray(orderSnList) ? orderSnList : [];
  for (var i = 0; i < rawList.length; i++) {
    var sn = String(rawList[i] || "").trim();
    if (sn && !seenSn[sn]) {
      seenSn[sn] = true;
      cleanSns.push(sn);
    }
  }

  var detailedOrders = [];
  for (var start = 0; start < cleanSns.length; start += 50) {
    var chunk = cleanSns.slice(start, start + 50);
    var detailRes = shopeeRequestRaw("/api/v2/order/get_order_detail", {
      method: "get",
      accessToken: accessToken,
      query: {
        order_sn_list: chunk.join(","),
        response_optional_fields: optionalFields,
      },
    });
    var chunkOrders =
      (detailRes && detailRes.response && detailRes.response.order_list) || [];
    detailedOrders = detailedOrders.concat(chunkOrders);
  }

  var escrowResult = { escrowMap: {}, escrowErrors: {} };
  if (includeEscrow && detailedOrders.length) {
    var allowedEscrowMap = null;
    if (escrowOnlyStatuses && escrowOnlyStatuses.length) {
      allowedEscrowMap = {};
      for (var es = 0; es < escrowOnlyStatuses.length; es++) {
        allowedEscrowMap[String(escrowOnlyStatuses[es] || "").toUpperCase().trim()] =
          true;
      }
    }
    var escrowTargetSns = [];
    for (var k = 0; k < detailedOrders.length; k++) {
      var ord = detailedOrders[k];
      if (!ord || !ord.order_sn) continue;
      var st = String(ord.order_status || "").toUpperCase().trim();
      if (st === "CANCELLED") continue;
      if (allowedEscrowMap && !allowedEscrowMap[st]) continue;
      escrowTargetSns.push(String(ord.order_sn).trim());
    }
    if (escrowTargetSns.length) {
      escrowResult = fetchShopeeEscrowBatch(escrowTargetSns, accessToken);
    }
  }

  return {
    totalFetched: detailedOrders.length,
    serverTimeSec: serverTimeSec,
    orders: detailedOrders,
    escrowMap: escrowResult.escrowMap,
    escrowErrors: escrowResult.escrowErrors,
  };
}

/**
 * Mengambil daftar pesanan (mendukung pagination multi-halaman per status), detail pesanan,
 * dan rincian potongan escrow Shopee dalam satu panggilan terpadu.
 * Default hanya menarik pesanan "Perlu Dikirim" (READY_TO_SHIP, PROCESSED).
 * Jika `trackedOrderSns` diberikan tanpa rentang waktu/orderSnList, hanya menarik status terbaru
 * untuk order_sn terlacak tersebut (termasuk SHIPPED/COMPLETED/CANCELLED).
 */
function fetchShopeeOrdersWithEscrow(options) {
  var opts = options || {};
  var accessToken = getValidShopeeAccessToken();
  var optionalFields = opts.optionalFields || SHOPEE_DEFAULT_OPTIONAL_FIELDS;
  var includeEscrow = opts.includeEscrow !== false;
  var targetStatuses = spResolveTargetOrderStatuses(opts);
  var hasTrackedOrderSns =
    Array.isArray(opts.trackedOrderSns) && opts.trackedOrderSns.length > 0;
  var hasExplicitOrderSns =
    Array.isArray(opts.orderSnList) && opts.orderSnList.length > 0;
  var hasExplicitTimeRange =
    opts.daysBack !== undefined ||
    opts.timeFrom !== undefined ||
    opts.timeTo !== undefined;
  var hasExplicitStatuses =
    (Array.isArray(opts.orderStatuses) && opts.orderStatuses.length > 0) ||
    (typeof opts.orderStatus === "string" && Boolean(opts.orderStatus.trim()));

  // Mode khusus refresh status pesanan terlacak (dipakai client-fallback)
  if (hasTrackedOrderSns && !hasExplicitOrderSns && !hasExplicitTimeRange) {
    var trackedOnly = fetchShopeeOrderDetailsBySns(opts.trackedOrderSns, {
      accessToken: accessToken,
      optionalFields: optionalFields,
      includeEscrow: includeEscrow,
    });
    return {
      totalFetched: trackedOnly.totalFetched,
      more: false,
      nextCursor: "",
      pagesFetched: 0,
      orderStatuses: [],
      serverTimeSec: trackedOnly.serverTimeSec,
      orders: trackedOnly.orders,
      trackedOrders: trackedOnly.orders,
      escrowMap: trackedOnly.escrowMap,
      escrowErrors: trackedOnly.escrowErrors,
    };
  }

  var orderSns = [];
  var seenSn = {};
  var listMeta = {
    more: false,
    nextCursor: "",
    pagesFetched: 0,
    windowsScanned: 0,
  };
  var serverTimeSec = Math.floor(Date.now() / 1000);

  if (hasExplicitOrderSns) {
    for (var s = 0; s < opts.orderSnList.length; s++) {
      var cleanSn = String(opts.orderSnList[s] || "").trim();
      if (cleanSn && !seenSn[cleanSn]) {
        seenSn[cleanSn] = true;
        orderSns.push(cleanSn);
      }
    }
  } else if (opts.allTime === true) {
    var allCollected = spCollectShopeeOrderSnsAllTime(
      accessToken,
      targetStatuses,
      opts,
    );
    orderSns = allCollected.orderSns;
    listMeta.pagesFetched = allCollected.pagesFetched;
    listMeta.windowsScanned = allCollected.windowsScanned;
    listMeta.more = allCollected.more;
    listMeta.nextCursor = allCollected.nextCursor;
  } else {
    var daysBack = Math.min(15, Math.max(1, Number(opts.daysBack) || 7));
    var timeTo = Number(opts.timeTo) || serverTimeSec;
    var timeFrom = Number(opts.timeFrom) || timeTo - daysBack * 24 * 60 * 60;
    if (timeTo - timeFrom > 15 * 24 * 60 * 60) {
      timeFrom = timeTo - 15 * 24 * 60 * 60 + 60;
    }
    var pageSize = Math.min(100, Math.max(1, Number(opts.pageSize) || 50));
    var maxPages = Math.min(20, Math.max(1, Number(opts.maxPages) || 5));

    for (var stIdx = 0; stIdx < targetStatuses.length; stIdx++) {
      var statusCode = targetStatuses[stIdx];
      var winMeta = spCollectShopeeOrderSnsForWindow(
        accessToken,
        statusCode,
        opts.timeRangeField || "update_time",
        timeFrom,
        timeTo,
        pageSize,
        maxPages,
        seenSn,
        orderSns,
      );
      listMeta.pagesFetched += winMeta.pagesFetched;
      if (winMeta.more) {
        listMeta.more = true;
        listMeta.nextCursor = winMeta.nextCursor;
      }
    }
  }

  var detailedOrders = [];
  for (var start = 0; start < orderSns.length; start += 50) {
    var chunk = orderSns.slice(start, start + 50);
    var detailRes = shopeeRequestRaw("/api/v2/order/get_order_detail", {
      method: "get",
      accessToken: accessToken,
      query: {
        order_sn_list: chunk.join(","),
        response_optional_fields: optionalFields,
      },
    });
    var chunkOrders =
      (detailRes && detailRes.response && detailRes.response.order_list) || [];
    detailedOrders = detailedOrders.concat(chunkOrders);
  }

  if (targetStatuses.length > 0 && (!hasExplicitOrderSns || hasExplicitStatuses)) {
    var allowedStatusMap = {};
    for (var ts = 0; ts < targetStatuses.length; ts++) {
      allowedStatusMap[targetStatuses[ts]] = true;
    }
    var filteredOrders = [];
    for (var fo = 0; fo < detailedOrders.length; fo++) {
      var ord = detailedOrders[fo];
      var ordStatus = String((ord && ord.order_status) || "")
        .toUpperCase()
        .trim();
      if (ord && allowedStatusMap[ordStatus]) {
        filteredOrders.push(ord);
      }
    }
    detailedOrders = filteredOrders;
  }

  var escrowResult = { escrowMap: {}, escrowErrors: {} };
  if (includeEscrow && detailedOrders.length) {
    var escrowTargetSns = [];
    for (var k = 0; k < detailedOrders.length; k++) {
      var o = detailedOrders[k];
      if (o && o.order_sn && String(o.order_status || "").toUpperCase() !== "CANCELLED") {
        escrowTargetSns.push(String(o.order_sn));
      }
    }
    if (escrowTargetSns.length) {
      escrowResult = fetchShopeeEscrowBatch(escrowTargetSns, accessToken);
    }
  }

  var trackedOrdersOut = [];
  if (hasTrackedOrderSns) {
    var fetchedBySn = {};
    for (var f = 0; f < detailedOrders.length; f++) {
      if (detailedOrders[f] && detailedOrders[f].order_sn) {
        fetchedBySn[String(detailedOrders[f].order_sn).trim()] = detailedOrders[f];
      }
    }
    var missingTracked = [];
    var seenTracked = {};
    for (var t = 0; t < opts.trackedOrderSns.length; t++) {
      var tSn = String(opts.trackedOrderSns[t] || "").trim();
      if (!tSn || seenTracked[tSn]) continue;
      seenTracked[tSn] = true;
      if (fetchedBySn[tSn]) {
        trackedOrdersOut.push(fetchedBySn[tSn]);
      } else {
        missingTracked.push(tSn);
      }
    }
    if (missingTracked.length) {
      var includeEscrowForTracked =
        opts.includeEscrowForTracked !== undefined
          ? Boolean(opts.includeEscrowForTracked)
          : includeEscrow;
      var extraTracked = fetchShopeeOrderDetailsBySns(missingTracked, {
        accessToken: accessToken,
        optionalFields: optionalFields,
        includeEscrow: includeEscrowForTracked,
      });
      trackedOrdersOut = trackedOrdersOut.concat(extraTracked.orders || []);
      var extraEscrowKeys = Object.keys(extraTracked.escrowMap || {});
      for (var ek = 0; ek < extraEscrowKeys.length; ek++) {
        escrowResult.escrowMap[extraEscrowKeys[ek]] =
          extraTracked.escrowMap[extraEscrowKeys[ek]];
      }
      var extraErrKeys = Object.keys(extraTracked.escrowErrors || {});
      for (var er = 0; er < extraErrKeys.length; er++) {
        escrowResult.escrowErrors[extraErrKeys[er]] =
          extraTracked.escrowErrors[extraErrKeys[er]];
      }
    }
  }

  return {
    totalFetched: detailedOrders.length,
    more: listMeta.more,
    nextCursor: listMeta.nextCursor,
    pagesFetched: listMeta.pagesFetched,
    orderStatuses: targetStatuses,
    serverTimeSec: serverTimeSec,
    orders: detailedOrders,
    trackedOrders: trackedOrdersOut,
    escrowMap: escrowResult.escrowMap,
    escrowErrors: escrowResult.escrowErrors,
  };
}

/**
 * Fungsi uji coba langsung dari Apps Script Editor (tarik seluruh pesanan Perlu Diproses & Telah Diproses ALL TIME).
 */
function testFetchShopeeOrders() {
  var result = fetchShopeeOrders({
    allTime: true,
    pageSize: 100,
    orderStatuses: SHOPEE_PERLU_DIKIRIM_STATUSES,
  });
  Logger.log(
    "Total pesanan Perlu Diproses & Telah Diproses ditemukan (All Time): " +
      result.totalFetched,
  );
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

/**
 * Mengecek apakah trigger sync 24/7 Shopee ke Firestore sudah terpasang.
 */
function hasShopeeSyncTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "syncShopeeOrdersTrigger") {
      return true;
    }
  }
  return false;
}

/**
 * Handler action POST: cek status koneksi token Shopee + status Service Account Firebase.
 */
function handleShopeeStatus() {
  var cfg = getShopeeConfig();
  var fbCfg = getFirebaseServiceConfig();
  return jsonResponse({
    success: true,
    data: {
      configured: Boolean(cfg.partnerId && cfg.partnerKey),
      authorized: Boolean(cfg.shopId && cfg.refreshToken),
      shopId: cfg.shopId || null,
      expiresAt: cfg.expiresAt || null,
      isAccessTokenValid: Boolean(
        cfg.accessToken && cfg.expiresAt > Date.now() + 60000,
      ),
      firebaseConfigured: fbCfg.configured,
      firebaseProjectId: fbCfg.projectId || null,
      hasSyncTrigger: hasShopeeSyncTrigger(),
    },
  });
}

/**
 * Handler action POST: paksa refresh token Shopee.
 */
function handleShopeeRefreshAction() {
  refreshShopeeToken();
  return handleShopeeStatus();
}

/**
 * Handler action POST: aktifkan / nonaktifkan trigger ambil pesanan otomatis di code.gs.
 */
function handleShopeeSetAutoSyncTriggerAction(payload) {
  var enabled = Boolean(payload && payload.enabled);
  if (enabled) {
    pasangTriggerSyncShopeeOrders();
  } else {
    hapusTriggerSyncShopeeOrders();
  }
  var active = hasShopeeSyncTrigger();
  return jsonResponse({
    success: true,
    data: {
      enabled: active,
      hasSyncTrigger: active,
      message: active
        ? "Ambil pesanan otomatis (trigger 15 menit di code.gs) berhasil diaktifkan."
        : "Ambil pesanan otomatis di code.gs berhasil dinonaktifkan.",
    },
  });
}

/**
 * Handler action POST: tarik daftar + detail pesanan Shopee.
 */
function handleShopeeFetchOrdersAction(payload) {
  var result = fetchShopeeOrders({
    allTime: Boolean(payload && payload.allTime),
    maxLookbackDays: payload && payload.maxLookbackDays,
    daysBack: payload.daysBack,
    timeFrom: payload.timeFrom,
    timeTo: payload.timeTo,
    timeRangeField: payload.timeRangeField,
    orderStatuses: payload.orderStatuses,
    orderStatus: payload.orderStatus,
    pageSize: payload.pageSize,
    maxPages: payload.maxPages,
    cursor: payload.cursor,
    orderSnList: payload.orderSnList,
    optionalFields: payload.optionalFields,
  });
  return jsonResponse({
    success: true,
    data: result,
  });
}

/**
 * Handler action POST: tarik pesanan + detail + rincian potongan escrow Shopee.
 * Juga mendukung `trackedOrderSns` untuk memeriksa perubahan status pesanan terlacak.
 */
function handleShopeeFetchOrdersWithEscrowAction(payload) {
  var result = fetchShopeeOrdersWithEscrow({
    allTime: Boolean(payload && payload.allTime),
    maxLookbackDays: payload && payload.maxLookbackDays,
    daysBack: payload.daysBack,
    timeFrom: payload.timeFrom,
    timeTo: payload.timeTo,
    timeRangeField: payload.timeRangeField,
    orderStatuses: payload.orderStatuses,
    orderStatus: payload.orderStatus,
    pageSize: payload.pageSize,
    maxPages: payload.maxPages,
    cursor: payload.cursor,
    orderSnList: payload.orderSnList,
    trackedOrderSns: payload.trackedOrderSns,
    optionalFields: payload.optionalFields,
    includeEscrow: payload.includeEscrow !== false,
  });
  return jsonResponse({
    success: true,
    data: result,
  });
}

/**
 * Handler action POST: tarik pembaruan status terbaru untuk daftar pesanan Shopee terlacak.
 */
function handleShopeeFetchTrackedOrderUpdatesAction(payload) {
  var sns = Array.isArray(payload && payload.orderSnList)
    ? payload.orderSnList
    : Array.isArray(payload && payload.trackedOrderSns)
      ? payload.trackedOrderSns
      : [];
  if (!sns.length) {
    return jsonResponse({
      success: true,
      data: {
        totalFetched: 0,
        serverTimeSec: Math.floor(Date.now() / 1000),
        orders: [],
        escrowMap: {},
        escrowErrors: {},
      },
    });
  }
  var result = fetchShopeeOrderDetailsBySns(sns, {
    optionalFields: payload && payload.optionalFields,
    includeEscrow: payload && payload.includeEscrow !== false,
  });
  return jsonResponse({
    success: true,
    data: result,
  });
}

/**
 * Handler action POST: tarik rincian escrow Shopee batch.
 */
function handleShopeeFetchEscrowAction(payload) {
  var sns = Array.isArray(payload && payload.orderSnList)
    ? payload.orderSnList
    : [];
  if (!sns.length) {
    return jsonResponse({
      success: false,
      error: "orderSnList wajib diisi untuk mengambil rincian escrow Shopee.",
    });
  }
  var result = fetchShopeeEscrowBatch(sns);
  return jsonResponse({
    success: true,
    data: result,
  });
}

/**
 * Handler action POST: cek koneksi Firebase Service Account.
 */
function handleFirebaseStatusAction() {
  var fbCfg = getFirebaseServiceConfig();
  if (!fbCfg.configured) {
    return jsonResponse({
      success: true,
      data: {
        configured: false,
        connected: false,
        projectId: fbCfg.projectId || null,
        hasSyncTrigger: hasShopeeSyncTrigger(),
      },
    });
  }
  getFirebaseAccessToken();
  return jsonResponse({
    success: true,
    data: {
      configured: true,
      connected: true,
      projectId: fbCfg.projectId,
      hasSyncTrigger: hasShopeeSyncTrigger(),
    },
  });
}

/**
 * Handler action POST: jalankan sinkronisasi penuh Shopee -> Firestore dari server GAS.
 */
function handleShopeeSyncNowAction(payload) {
  var fbCfg = getFirebaseServiceConfig();
  if (!fbCfg.configured) {
    return jsonResponse({
      success: false,
      code: "FIREBASE_SERVICE_ACCOUNT_MISSING",
      error:
        "Service Account Firebase belum diisi di Script Properties code.gs (FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY).",
    });
  }
  var summary = syncShopeeOrdersToFirestore({
    source: (payload && payload.source) || "manual_web",
    allTime:
      payload && typeof payload.allTime === "boolean"
        ? payload.allTime
        : undefined,
    maxLookbackDays: payload && payload.maxLookbackDays,
    fullSync: Boolean(payload && payload.fullSync),
    daysBack: payload && payload.daysBack,
    orderStatuses: payload && payload.orderStatuses,
    orderStatus: payload && payload.orderStatus,
    includeUnpaid:
      payload && typeof payload.includeUnpaid === "boolean"
        ? payload.includeUnpaid
        : undefined,
    autoSetDeadlineFromShipByDate:
      payload && typeof payload.autoSetDeadlineFromShipByDate === "boolean"
        ? payload.autoSetDeadlineFromShipByDate
        : undefined,
  });
  return jsonResponse({
    success: true,
    data: summary,
  });
}

/**
 * Helper: normalisasi URL gambar Shopee ke HTTPS jika perlu.
 */
function spNormalizeImageUrl(rawUrl) {
  var s = String(rawUrl || "").trim();
  if (!s) return "";
  if (
    s.indexOf("http://") === 0 &&
    (s.indexOf("shopee") !== -1 || s.indexOf("susercontent") !== -1)
  ) {
    return "https://" + s.slice(7);
  }
  return s;
}

/**
 * Helper: normalisasi array URL gambar produk (unik, trim, maksimal 12 foto).
 */
function spNormalizeImagesArray(rawImages, fallbackImageUrl) {
  var list = Array.isArray(rawImages) ? rawImages.slice() : [];
  if (fallbackImageUrl && typeof fallbackImageUrl === "string") {
    list.push(fallbackImageUrl);
  }
  var out = [];
  var seen = {};
  for (var i = 0; i < list.length && out.length < 12; i++) {
    var entry = list[i];
    var raw =
      entry && typeof entry === "object"
        ? entry.imageUrl || entry.image_url || entry.url || ""
        : entry;
    var url = spNormalizeImageUrl(raw);
    if (url && !seen[url]) {
      seen[url] = true;
      out.push(url);
    }
  }
  return out;
}

/**
 * Helper: mengekstrak URL gambar produk dari get_item_base_info Shopee
 * (mendukung image_url_list, image_id_list, dan promotion_image).
 */
function spExtractShopeeBaseImages(info) {
  var urls = [];
  if (!info || typeof info !== "object") return urls;
  var imgObj = info.image && typeof info.image === "object" ? info.image : null;
  if (imgObj) {
    if (Array.isArray(imgObj.image_url_list)) {
      urls = urls.concat(imgObj.image_url_list);
    }
    if (!urls.length && Array.isArray(imgObj.image_id_list)) {
      for (var i = 0; i < imgObj.image_id_list.length; i++) {
        var imgId = String(imgObj.image_id_list[i] || "").trim();
        if (imgId) {
          urls.push(
            imgId.indexOf("http") === 0
              ? imgId
              : "https://cf.shopee.co.id/file/" + imgId,
          );
        }
      }
    }
  }
  var promoImg =
    info.promotion_image && typeof info.promotion_image === "object"
      ? info.promotion_image
      : null;
  if (!urls.length && promoImg) {
    if (Array.isArray(promoImg.image_url_list)) {
      urls = urls.concat(promoImg.image_url_list);
    } else if (Array.isArray(promoImg.image_id_list)) {
      for (var p = 0; p < promoImg.image_id_list.length; p++) {
        var pId = String(promoImg.image_id_list[p] || "").trim();
        if (pId) {
          urls.push(
            pId.indexOf("http") === 0
              ? pId
              : "https://cf.shopee.co.id/file/" + pId,
          );
        }
      }
    }
  }
  return spNormalizeImagesArray(urls, "");
}

/**
 * Helper: mengekstrak URL gambar Shopee dari objek opsi/model/tier
 * (mendukung image.image_url, image_url, imageUrl, image.image_id, dan image_id).
 */
function spResolveShopeeImageFromObj(rawObj) {
  if (!rawObj || typeof rawObj !== "object") return "";
  var rawUrl = "";
  if (rawObj.image && typeof rawObj.image === "object") {
    if (rawObj.image.image_url) {
      rawUrl = String(rawObj.image.image_url).trim();
    } else if (rawObj.image.image_id) {
      var nestedId = String(rawObj.image.image_id).trim();
      if (nestedId) {
        rawUrl =
          nestedId.indexOf("http") === 0
            ? nestedId
            : "https://cf.shopee.co.id/file/" + nestedId;
      }
    }
  }
  if (!rawUrl && rawObj.image_info && typeof rawObj.image_info === "object") {
    if (rawObj.image_info.image_url) {
      rawUrl = String(rawObj.image_info.image_url).trim();
    } else if (rawObj.image_info.image_id) {
      var infoId = String(rawObj.image_info.image_id).trim();
      if (infoId) {
        rawUrl =
          infoId.indexOf("http") === 0
            ? infoId
            : "https://cf.shopee.co.id/file/" + infoId;
      }
    }
  }
  if (!rawUrl && rawObj.image_url) {
    rawUrl = String(rawObj.image_url).trim();
  }
  if (!rawUrl && rawObj.imageUrl) {
    rawUrl = String(rawObj.imageUrl).trim();
  }
  if (!rawUrl && rawObj.image_id) {
    var directId = String(rawObj.image_id).trim();
    if (directId) {
      rawUrl =
        directId.indexOf("http") === 0
          ? directId
          : "https://cf.shopee.co.id/file/" + directId;
    }
  }
  return spNormalizeImageUrl(rawUrl);
}

/**
 * Helper: normalisasi variantGroups menjadi format kanonik:
 * [{ id, name, denganSisi, options: [{ label, imageUrl, sisiList }] }].
 * - Memaksa maksimal 1 group memiliki `denganSisi: true` (group pertama yang true dipertahankan).
 * - Opsi pada group dengan `denganSisi: false` selalu memiliki `sisiList: []`.
 * - Mendukung format lama (string[], tanpa id/denganSisi/sisiList) maupun format Shopee tier_variation / standardise_tier_variation.
 */
function spNormalizeVariantGroups(rawGroups) {
  if (!Array.isArray(rawGroups)) return [];
  var out = [];
  var activeSisiAssigned = false;
  var usedGroupIds = {};
  for (var g = 0; g < rawGroups.length; g++) {
    var grp = rawGroups[g];
    if (!grp || typeof grp !== "object") continue;
    var name = spCleanName(
      grp.name || grp.variation_name || "Varian " + (g + 1),
      80,
    );
    if (!name) continue;
    var groupDenganSisi = false;
    if (Boolean(grp.denganSisi) && !activeSisiAssigned) {
      groupDenganSisi = true;
      activeSisiAssigned = true;
    }
    var rawOpts = Array.isArray(grp.options)
      ? grp.options
      : Array.isArray(grp.option_list)
        ? grp.option_list
        : Array.isArray(grp.variation_option_list)
          ? grp.variation_option_list
          : [];
    var normOpts = [];
    var seenOpt = {};
    for (var o = 0; o < rawOpts.length; o++) {
      var opt = rawOpts[o];
      var label = "";
      var imgUrl = "";
      var rawSisiList = [];
      if (typeof opt === "string") {
        label = spCleanName(opt, 80);
      } else if (opt && typeof opt === "object") {
        label = spCleanName(
          opt.label ||
            opt.option ||
            opt.variation_option_name ||
            opt.name ||
            "",
          80,
        );
        imgUrl = spResolveShopeeImageFromObj(opt);
        if (groupDenganSisi && Array.isArray(opt.sisiList)) {
          rawSisiList = spUniqueStrings(opt.sisiList);
        }
      }
      if (!label) continue;
      var key = label.toLowerCase();
      if (seenOpt[key] !== undefined) {
        var existingOpt = normOpts[seenOpt[key]];
        if (imgUrl && !existingOpt.imageUrl) {
          existingOpt.imageUrl = imgUrl;
        }
        if (groupDenganSisi && rawSisiList.length) {
          existingOpt.sisiList = spUniqueStrings(
            (existingOpt.sisiList || []).concat(rawSisiList),
          );
        }
        continue;
      }
      seenOpt[key] = normOpts.length;
      normOpts.push({
        label: label,
        imageUrl: imgUrl,
        sisiList: groupDenganSisi ? rawSisiList : [],
      });
    }
    if (normOpts.length) {
      var rawId = String(grp.id || "").trim();
      var groupId = rawId && !usedGroupIds[rawId] ? rawId : "";
      if (!groupId) {
        var seq = out.length + 1;
        while (usedGroupIds["vg_" + seq]) {
          seq += 1;
        }
        groupId = "vg_" + seq;
      }
      usedGroupIds[groupId] = true;
      out.push({
        id: groupId,
        name: name,
        denganSisi: groupDenganSisi,
        options: normOpts,
      });
    }
  }
  return out;
}

/**
 * Helper: mencari group varian pertama yang mengaktifkan `denganSisi === true`.
 */
function spFindActiveSisiGroup(variantGroups) {
  var list = Array.isArray(variantGroups) ? variantGroups : [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].denganSisi === true) {
      return { group: list[i], index: i };
    }
  }
  return null;
}

/**
 * Helper: mencari opsi child variant di dalam sebuah group yang cocok dengan teks target.
 */
function spFindMatchingOptionInGroup(group, targetText) {
  if (!group || !Array.isArray(group.options)) return null;
  var cleanTarget = spCleanName(targetText, 120);
  if (!cleanTarget) return null;
  var lowerTarget = cleanTarget.toLowerCase();
  var normTarget = spNormalizeText(cleanTarget);

  for (var i = 0; i < group.options.length; i++) {
    var opt = group.options[i];
    if (!opt || !opt.label) continue;
    if (String(opt.label).trim().toLowerCase() === lowerTarget) {
      return opt;
    }
  }
  if (normTarget) {
    for (var j = 0; j < group.options.length; j++) {
      var opt2 = group.options[j];
      if (!opt2 || !opt2.label) continue;
      if (spNormalizeText(opt2.label) === normTarget) {
        return opt2;
      }
    }
  }
  return null;
}

/**
 * Helper: menentukan daftar sisi sablon dari group varian aktif (`denganSisi === true`)
 * berdasarkan variantAttributes, tierValues, atau segmen modelName/namaTemplate.
 */
function spResolveSidesFromVariantGroups(
  variantGroups,
  variantAttributes,
  tierValues,
  rawModelOrTplName,
) {
  var normGroups = spNormalizeVariantGroups(variantGroups);
  var active = spFindActiveSisiGroup(normGroups);
  if (!active) {
    return {
      hasGroups: normGroups.length > 0,
      hasActiveGroup: false,
      matched: false,
      sisiList: [],
      optionLabel: "",
    };
  }

  var grp = active.group;
  var gIdx = active.index;
  var matchedOpt = null;

  if (variantAttributes && typeof variantAttributes === "object") {
    var attrKeys = Object.keys(variantAttributes);
    var normGrpName = spNormalizeText(grp.name);
    for (var a = 0; a < attrKeys.length; a++) {
      var ak = attrKeys[a];
      if (
        ak === grp.name ||
        (normGrpName && spNormalizeText(ak) === normGrpName)
      ) {
        matchedOpt = spFindMatchingOptionInGroup(grp, variantAttributes[ak]);
        if (matchedOpt) break;
      }
    }
  }

  if (!matchedOpt && Array.isArray(tierValues) && gIdx < tierValues.length) {
    matchedOpt = spFindMatchingOptionInGroup(grp, tierValues[gIdx]);
  }

  if (!matchedOpt && rawModelOrTplName) {
    var rawSegs = spSplitRawTierValues(rawModelOrTplName);
    for (var s = 0; s < rawSegs.length && !matchedOpt; s++) {
      matchedOpt = spFindMatchingOptionInGroup(grp, rawSegs[s]);
    }
    if (!matchedOpt) {
      matchedOpt = spFindMatchingOptionInGroup(grp, rawModelOrTplName);
    }
    if (!matchedOpt) {
      var bestOpt = null;
      var bestLen = 0;
      var normCandidates = rawSegs
        .concat([rawModelOrTplName])
        .map(function (c) {
          return spNormalizeText(c);
        })
        .filter(Boolean);
      for (var o = 0; o < grp.options.length; o++) {
        var opt = grp.options[o];
        var normOpt = spNormalizeText(opt && opt.label);
        if (!normOpt || normOpt.length < 2) continue;
        for (var cIdx = 0; cIdx < normCandidates.length; cIdx++) {
          var nc = normCandidates[cIdx];
          if (nc.indexOf(normOpt) !== -1 || normOpt.indexOf(nc) !== -1) {
            var score = Math.min(nc.length, normOpt.length);
            if (score > bestLen) {
              bestLen = score;
              bestOpt = opt;
            }
          }
        }
      }
      matchedOpt = bestOpt;
    }
  }

  if (matchedOpt) {
    return {
      hasGroups: true,
      hasActiveGroup: true,
      matched: true,
      sisiList: spUniqueStrings(matchedOpt.sisiList || []),
      optionLabel: matchedOpt.label,
    };
  }

  return {
    hasGroups: true,
    hasActiveGroup: true,
    matched: false,
    sisiList: [],
    optionLabel: "",
  };
}

/**
 * Helper: menggabungkan variantGroups existing dengan variantGroups terbaru dari Shopee.
 * - Mempertahankan `denganSisi` per-group (maks 1 group true) & `sisiList` tiap child variant.
 * - Menambah child variant baru dan menyegarkan `imageUrl` dari Shopee tanpa menghapus konfigurasi user.
 */
function spMergeVariantGroups(existingGroups, shopeeGroups) {
  var existNorm = spNormalizeVariantGroups(existingGroups);
  var shopeeNorm = spNormalizeVariantGroups(shopeeGroups);
  if (!shopeeNorm.length) return existNorm;
  if (!existNorm.length) return shopeeNorm;

  var matchedExistIdx = {};
  var merged = [];

  for (var s = 0; s < shopeeNorm.length; s++) {
    var spGrp = shopeeNorm[s];
    var normSpName = spNormalizeText(spGrp.name);
    var exIdx = -1;
    for (var e = 0; e < existNorm.length; e++) {
      if (matchedExistIdx[e]) continue;
      if (
        existNorm[e].name.toLowerCase() === spGrp.name.toLowerCase() ||
        (normSpName && spNormalizeText(existNorm[e].name) === normSpName)
      ) {
        exIdx = e;
        break;
      }
    }

    if (exIdx === -1) {
      merged.push({
        id: spGrp.id,
        name: spGrp.name,
        denganSisi: false,
        options: spGrp.options.slice(),
      });
      continue;
    }

    matchedExistIdx[exIdx] = true;
    var exGrp = existNorm[exIdx];
    var grpDenganSisi = Boolean(exGrp.denganSisi);
    var exOpts = Array.isArray(exGrp.options) ? exGrp.options : [];
    var matchedExOpt = {};
    var mergedOpts = [];

    for (var so = 0; so < spGrp.options.length; so++) {
      var spOpt = spGrp.options[so];
      var spOptLow = spOpt.label.toLowerCase();
      var spOptNorm = spNormalizeText(spOpt.label);
      var foundExOptIdx = -1;

      for (var eo = 0; eo < exOpts.length; eo++) {
        if (matchedExOpt[eo]) continue;
        if (exOpts[eo].label.toLowerCase() === spOptLow) {
          foundExOptIdx = eo;
          break;
        }
      }
      if (foundExOptIdx === -1 && spOptNorm) {
        for (var eo2 = 0; eo2 < exOpts.length; eo2++) {
          if (matchedExOpt[eo2]) continue;
          if (spNormalizeText(exOpts[eo2].label) === spOptNorm) {
            foundExOptIdx = eo2;
            break;
          }
        }
      }

      if (foundExOptIdx !== -1) {
        matchedExOpt[foundExOptIdx] = true;
        var exOpt = exOpts[foundExOptIdx];
        mergedOpts.push({
          label: spOpt.label,
          imageUrl: spOpt.imageUrl || exOpt.imageUrl || "",
          sisiList: grpDenganSisi ? spUniqueStrings(exOpt.sisiList || []) : [],
        });
      } else {
        mergedOpts.push({
          label: spOpt.label,
          imageUrl: spOpt.imageUrl || "",
          sisiList: [],
        });
      }
    }

    // Pertahankan opsi custom existing yang belum ada di Shopee agar tidak menghapus konfigurasi user
    for (var rem = 0; rem < exOpts.length; rem++) {
      if (matchedExOpt[rem]) continue;
      mergedOpts.push({
        label: exOpts[rem].label,
        imageUrl: exOpts[rem].imageUrl || "",
        sisiList: grpDenganSisi
          ? spUniqueStrings(exOpts[rem].sisiList || [])
          : [],
      });
    }

    merged.push({
      id: exGrp.id || spGrp.id,
      name: spGrp.name,
      denganSisi: grpDenganSisi,
      options: mergedOpts,
    });
  }

  // Pertahankan group custom existing yang tidak ada di Shopee
  for (var k = 0; k < existNorm.length; k++) {
    if (matchedExistIdx[k]) continue;
    merged.push(existNorm[k]);
  }

  return spNormalizeVariantGroups(merged);
}

/**
 * Helper: menyelaraskan `templateSisi[].denganSisi` & `templateSisi[].sisiList`
 * dari group varian aktif (`denganSisi === true`) jika `variantGroups` tersedia.
 */
function spApplyVariantGroupSidesToTemplates(templates, variantGroups) {
  var list = Array.isArray(templates) ? templates : [];
  var normGroups = spNormalizeVariantGroups(variantGroups);
  if (!normGroups.length) return list;

  var active = spFindActiveSisiGroup(normGroups);
  for (var i = 0; i < list.length; i++) {
    var tpl = list[i];
    if (!tpl) continue;
    if (!active) {
      tpl.denganSisi = false;
      tpl.sisiList = [];
      continue;
    }
    var resolved = spResolveSidesFromVariantGroups(
      normGroups,
      tpl.variantAttributes,
      tpl.tierValues,
      tpl.namaTemplate,
    );
    if (resolved.matched && resolved.sisiList.length > 0) {
      tpl.sisiList = resolved.sisiList.slice();
      tpl.denganSisi = true;
    } else {
      tpl.sisiList = [];
      tpl.denganSisi = false;
    }
  }
  return list;
}

/**
 * Helper: meratakan seluruh daftar sisi unik dari active variantGroup dan templateSisi.
 */
function spFlattenVariantGroupAndTemplateSides(variantGroups, templates) {
  var all = [];
  var active = spFindActiveSisiGroup(variantGroups);
  if (active && active.group && Array.isArray(active.group.options)) {
    for (var o = 0; o < active.group.options.length; o++) {
      var opt = active.group.options[o];
      if (opt && Array.isArray(opt.sisiList)) {
        all = all.concat(opt.sisiList);
      }
    }
  }
  all = all.concat(spFlattenTemplateSides(templates));
  return spUniqueStrings(all).slice(0, MAX_SHOPEE_TEMPLATES);
}

/**
 * Helper: mengekstrak tier variation Shopee dari `tier_variation` (klasik)
 * maupun `standardise_tier_variation` (format standar baru Shopee OpenAPI v2).
 */
function spExtractShopeeTierVariations(mResp) {
  var resp = mResp && typeof mResp === "object" ? mResp : {};

  function parseTierArray(rawArr, isStandardised) {
    var arr = Array.isArray(rawArr) ? rawArr : [];
    var groups = [];
    var lookup = [];
    var optionIdMap = {};

    for (var t = 0; t < arr.length; t++) {
      var tv = arr[t] || {};
      var tierName = spCleanName(
        (isStandardised ? tv.variation_name : tv.name) ||
          tv.name ||
          tv.variation_name ||
          "Varian " + (t + 1),
        80,
      );
      var optList = isStandardised
        ? Array.isArray(tv.variation_option_list)
          ? tv.variation_option_list
          : Array.isArray(tv.option_list)
            ? tv.option_list
            : []
        : Array.isArray(tv.option_list)
          ? tv.option_list
          : Array.isArray(tv.variation_option_list)
            ? tv.variation_option_list
            : [];

      var optsArr = [];
      var indexedOpts = [];
      for (var o = 0; o < optList.length; o++) {
        var rawOpt = optList[o] || {};
        var optLabel = spCleanName(
          (isStandardised ? rawOpt.variation_option_name : rawOpt.option) ||
            rawOpt.option ||
            rawOpt.variation_option_name ||
            rawOpt.label ||
            "",
          80,
        );
        var optImg = spResolveShopeeImageFromObj(rawOpt);
        var optId =
          rawOpt.variation_option_id !== undefined &&
          rawOpt.variation_option_id !== null
            ? String(rawOpt.variation_option_id).trim()
            : "";

        var indexedEntry = {
          label: optLabel,
          imageUrl: optImg,
          optionId: optId,
        };
        indexedOpts.push(indexedEntry);
        if (optId && optLabel) {
          optionIdMap[optId] = {
            tierIndex: t,
            tierName: tierName,
            label: optLabel,
            imageUrl: optImg,
          };
        }
        if (optLabel) {
          optsArr.push({
            label: optLabel,
            imageUrl: optImg,
            sisiList: [],
          });
        }
      }

      lookup.push({
        name: tierName,
        indexedOpts: indexedOpts,
      });
      if (optsArr.length) {
        groups.push({
          id: "vg_" + (groups.length + 1),
          name: tierName,
          denganSisi: false,
          options: optsArr,
        });
      }
    }

    return {
      variantGroups: groups,
      tierLookup: lookup,
      optionIdMap: optionIdMap,
    };
  }

  var classicParsed = parseTierArray(resp.tier_variation, false);
  var stdParsed = parseTierArray(resp.standardise_tier_variation, true);

  if (classicParsed.variantGroups.length > 0) {
    // Jika standardise_tier_variation juga ada, lengkapi imageUrl yang kosong pada classic
    if (stdParsed.tierLookup.length > 0) {
      for (var tIdx = 0; tIdx < classicParsed.tierLookup.length; tIdx++) {
        var cTier = classicParsed.tierLookup[tIdx];
        var sTier = stdParsed.tierLookup[tIdx];
        if (!sTier) continue;
        for (var oIdx = 0; oIdx < cTier.indexedOpts.length; oIdx++) {
          var cOpt = cTier.indexedOpts[oIdx];
          if (cOpt && !cOpt.imageUrl) {
            var sOpt = sTier.indexedOpts[oIdx];
            if (sOpt && sOpt.imageUrl) {
              cOpt.imageUrl = sOpt.imageUrl;
            }
          }
        }
      }
      for (var gIdx = 0; gIdx < classicParsed.variantGroups.length; gIdx++) {
        var cGrp = classicParsed.variantGroups[gIdx];
        var sGrp = stdParsed.variantGroups[gIdx];
        if (!sGrp) continue;
        for (var go = 0; go < cGrp.options.length; go++) {
          if (!cGrp.options[go].imageUrl && sGrp.options[go] && sGrp.options[go].imageUrl) {
            cGrp.options[go].imageUrl = sGrp.options[go].imageUrl;
          }
        }
      }
    }
    return classicParsed;
  }

  if (stdParsed.variantGroups.length > 0) {
    return stdParsed;
  }

  return {
    variantGroups: [],
    tierLookup: [],
    optionIdMap: {},
  };
}

/**
 * Helper: mengekstrak harga normal (original_price) produk/model Shopee dari price_info.
 * Memprioritaskan original_price agar sesuai dengan kolom Harga di Seller Centre & update_price API.
 */
function spExtractShopeeOriginalPrice(priceInfoArr, fallbackPrice) {
  var arr = Array.isArray(priceInfoArr) ? priceInfoArr : [];
  if (arr.length && arr[0]) {
    var rawOrig = arr[0].original_price;
    var rawCurr = arr[0].current_price;
    var p = Number(
      rawOrig !== undefined && rawOrig !== null && Number(rawOrig) > 0
        ? rawOrig
        : rawCurr !== undefined && rawCurr !== null
          ? rawCurr
          : 0,
    );
    if (isFinite(p) && p >= 0) return Math.round(p);
  }
  var fb = Number(fallbackPrice || 0);
  return isFinite(fb) && fb >= 0 ? Math.round(fb) : 0;
}

/**
 * Helper: mengekstrak harga promo (current_price) jika lebih rendah dari harga normal.
 */
function spExtractShopeePromoPrice(priceInfoArr, originalPrice) {
  var arr = Array.isArray(priceInfoArr) ? priceInfoArr : [];
  var orig = Number(originalPrice || 0);
  if (arr.length && arr[0] && orig > 0) {
    var cp = Number(arr[0].current_price);
    if (isFinite(cp) && cp > 0 && cp < orig) {
      return Math.round(cp);
    }
  }
  return 0;
}

/**
 * Alias kompatibilitas: mengekstrak harga normal (original_price) produk/model Shopee.
 */
function spExtractShopeePrice(priceInfoArr, fallbackPrice) {
  return spExtractShopeeOriginalPrice(priceInfoArr, fallbackPrice);
}

/**
 * Helper: mengekstrak stok produk/model Shopee dari stock_info_v2 atau stock_info.
 */
function spExtractShopeeStock(obj) {
  if (!obj || typeof obj !== "object") return 0;
  var v2 = obj.stock_info_v2;
  if (v2 && typeof v2 === "object") {
    if (v2.summary_info && typeof v2.summary_info === "object") {
      var totalAvail = Number(v2.summary_info.total_available_stock);
      if (isFinite(totalAvail) && totalAvail >= 0) return totalAvail;
    }
    if (Array.isArray(v2.seller_stock) && v2.seller_stock.length) {
      var sumStock = 0;
      for (var s = 0; s < v2.seller_stock.length; s++) {
        var st = Number(v2.seller_stock[s] && v2.seller_stock[s].stock);
        if (isFinite(st) && st > 0) sumStock += st;
      }
      return sumStock;
    }
  }
  if (Array.isArray(obj.stock_info) && obj.stock_info.length && obj.stock_info[0]) {
    var si = obj.stock_info[0];
    var val = Number(
      si.total_available_stock !== undefined
        ? si.total_available_stock
        : si.current_stock !== undefined
          ? si.current_stock
          : si.normal_stock || 0,
    );
    if (isFinite(val) && val >= 0) return val;
  }
  return 0;
}

/**
 * Mengambil katalog produk toko Shopee beserta galeri foto, foto utama,
 * group varian (tier_variation beserta foto opsi), & semua model varian.
 * Mendukung pagination multi-halaman via maxItems / fetchAll.
 */
function fetchShopeeCatalog(options) {
  var opts = options || {};
  var accessToken = getValidShopeeAccessToken();
  var startOffset = Math.max(0, Number(opts.offset) || 0);
  var rawPageSize = Number(opts.pageSize);
  var hasMaxItems =
    opts.maxItems !== undefined && opts.maxItems !== null && opts.maxItems !== "";
  var fetchAll = Boolean(opts.fetchAll);
  var pageSize = Math.min(
    100,
    Math.max(1, rawPageSize || (hasMaxItems || fetchAll ? 50 : 20)),
  );
  var maxItems = fetchAll
    ? 10000
    : hasMaxItems
      ? Math.max(1, Number(opts.maxItems) || 200)
      : pageSize;
  var itemStatus = String(opts.itemStatus || "NORMAL").trim();

  var curOffset = startOffset;
  var itemIds = [];
  var seenItemIds = {};
  var totalCount = 0;
  var hasNextPage = false;
  var nextOffset = startOffset;
  var maxLoopPages = Math.min(200, Math.ceil(maxItems / pageSize) + 2);

  for (var p = 0; p < maxLoopPages; p++) {
    var remaining = maxItems - itemIds.length;
    if (remaining <= 0) break;
    var reqPageSize = Math.min(pageSize, remaining);

    var listRes = shopeeRequestRaw("/api/v2/product/get_item_list", {
      method: "get",
      accessToken: accessToken,
      query: {
        offset: curOffset,
        page_size: reqPageSize,
        item_status: itemStatus,
      },
    });

    var listResp = (listRes && listRes.response) || {};
    if (listResp.total_count !== undefined && listResp.total_count !== null) {
      totalCount = Number(listResp.total_count) || totalCount;
    }
    var rawItemList = Array.isArray(listResp.item) ? listResp.item : [];
    for (var i = 0; i < rawItemList.length; i++) {
      if (rawItemList[i] && rawItemList[i].item_id) {
        var nid = Number(rawItemList[i].item_id);
        var idKey = String(nid);
        if (!seenItemIds[idKey]) {
          seenItemIds[idKey] = true;
          itemIds.push(nid);
        }
      }
    }

    hasNextPage = Boolean(listResp.has_next_page);
    nextOffset =
      listResp.next_offset !== undefined && listResp.next_offset !== null
        ? Number(listResp.next_offset)
        : curOffset + rawItemList.length;

    if (!hasNextPage || !rawItemList.length || nextOffset <= curOffset) {
      break;
    }
    if (itemIds.length >= maxItems) {
      break;
    }
    curOffset = nextOffset;
  }

  var catalogItems = [];
  var itemErrors = [];

  // Batas maksimal Shopee get_item_base_info adalah 50 item_id per panggilan
  for (var start = 0; start < itemIds.length; start += 50) {
    var chunkIds = itemIds.slice(start, start + 50);
    var baseRes = shopeeRequestRaw("/api/v2/product/get_item_base_info", {
      method: "get",
      accessToken: accessToken,
      query: {
        item_id_list: chunkIds.join(","),
      },
    });
    var baseList =
      (baseRes && baseRes.response && baseRes.response.item_list) || [];

    for (var b = 0; b < baseList.length; b++) {
      var info = baseList[b] || {};
      var idStr = info.item_id ? String(info.item_id).trim() : "";
      var images = spExtractShopeeBaseImages(info);
      var imageUrl = images.length ? images[0] : "";
      var basePrice = spExtractShopeeOriginalPrice(info.price_info, 0);
      var basePromoPrice = spExtractShopeePromoPrice(info.price_info, basePrice);
      var baseStock = spExtractShopeeStock(info);

      var variantGroups = [];
      var models = [];
      var shouldFetchModels = Boolean(idStr) && info.has_model !== false;
      if (shouldFetchModels) {
        try {
          var modelRes = shopeeRequestRaw("/api/v2/product/get_model_list", {
            method: "get",
            accessToken: accessToken,
            query: {
              item_id: Number(idStr),
            },
          });
          var mResp = (modelRes && modelRes.response) || {};
          var extractedTiers = spExtractShopeeTierVariations(mResp);
          variantGroups = extractedTiers.variantGroups;
          var tierLookup = extractedTiers.tierLookup;

          var rawModels = Array.isArray(mResp.model) ? mResp.model : [];
          for (var m = 0; m < rawModels.length; m++) {
            var md = rawModels[m] || {};
            var tIdxArr = Array.isArray(md.tier_index)
              ? md.tier_index
              : Array.isArray(md.standardise_tier_index)
                ? md.standardise_tier_index
                : [];
            var tierValues = [];
            var variantAttributes = {};
            var variantImageUrl = "";
            for (var ti = 0; ti < tIdxArr.length; ti++) {
              var lk = tierLookup[ti];
              var optIdx = Number(tIdxArr[ti]);
              if (lk && lk.indexedOpts[optIdx]) {
                var optEntry = lk.indexedOpts[optIdx];
                if (optEntry.label) {
                  tierValues.push(optEntry.label);
                  variantAttributes[lk.name] = optEntry.label;
                }
                if (!variantImageUrl && optEntry.imageUrl) {
                  variantImageUrl = optEntry.imageUrl;
                }
              }
            }
            if (!tierValues.length && extractedTiers && extractedTiers.optionIdMap) {
              var optIdList = [];
              if (md.variation_option_id !== undefined && md.variation_option_id !== null) {
                optIdList.push(String(md.variation_option_id).trim());
              }
              if (Array.isArray(md.variation_option_id_list)) {
                for (var oi = 0; oi < md.variation_option_id_list.length; oi++) {
                  optIdList.push(String(md.variation_option_id_list[oi] || "").trim());
                }
              }
              for (var oj = 0; oj < optIdList.length; oj++) {
                var mappedOpt = extractedTiers.optionIdMap[optIdList[oj]];
                if (mappedOpt && mappedOpt.label) {
                  tierValues.push(mappedOpt.label);
                  variantAttributes[mappedOpt.tierName] = mappedOpt.label;
                  if (!variantImageUrl && mappedOpt.imageUrl) {
                    variantImageUrl = mappedOpt.imageUrl;
                  }
                }
              }
            }
            if (!variantImageUrl) {
              variantImageUrl = spResolveShopeeImageFromObj(md) || imageUrl;
            }
            var mdName = spCleanName(md.model_name || "", 120);
            if (!mdName && tierValues.length) {
              mdName = spCleanName(tierValues.join(", "), 120);
            }
            var mPrice = spExtractShopeeOriginalPrice(md.price_info, basePrice);
            var mPromoPrice = spExtractShopeePromoPrice(md.price_info, mPrice);
            var mStock = spExtractShopeeStock(md);

            models.push({
              modelId: md.model_id ? String(md.model_id).trim() : "",
              modelName: mdName || "Standar",
              modelSku: String(md.model_sku || "").trim(),
              imageUrl: variantImageUrl,
              tierIndex: tIdxArr,
              tierValues: tierValues,
              variantAttributes: variantAttributes,
              price: mPrice,
              promoPrice: mPromoPrice,
              stock: mStock,
            });
          }

          // Fallback jika tier_variation & standardise_tier_variation kosong namun mResp.model tersedia
          if (!variantGroups.length && models.length) {
            var fallbackOpts = [];
            var seenFbOpt = {};
            for (var fm = 0; fm < models.length; fm++) {
              var fmModel = models[fm];
              var fmLabel = spCleanName(fmModel.modelName || "", 80);
              if (!fmLabel) continue;
              var fmKey = fmLabel.toLowerCase();
              if (!seenFbOpt[fmKey]) {
                seenFbOpt[fmKey] = true;
                fallbackOpts.push({
                  label: fmLabel,
                  imageUrl: fmModel.imageUrl || "",
                  sisiList: [],
                });
              }
              if (!fmModel.tierValues || !fmModel.tierValues.length) {
                fmModel.tierValues = [fmLabel];
              }
              if (
                !fmModel.variantAttributes ||
                Object.keys(fmModel.variantAttributes).length === 0
              ) {
                fmModel.variantAttributes = { Varian: fmLabel };
              }
            }
            if (fallbackOpts.length) {
              variantGroups.push({
                id: "vg_1",
                name: "Varian",
                denganSisi: false,
                options: fallbackOpts,
              });
            }
          }

          variantGroups = spNormalizeVariantGroups(variantGroups);
        } catch (modelErr) {
          if (info.has_model === true) {
            itemErrors.push(
              "Gagal ambil model item " +
                idStr +
                ": " +
                ((modelErr && modelErr.message) || String(modelErr)),
            );
          }
        }
      }

      if (!images.length) {
        var variantFallbackUrls = [];
        for (var vgIdx = 0; vgIdx < variantGroups.length; vgIdx++) {
          var vgOpts = variantGroups[vgIdx].options || [];
          for (var voIdx = 0; voIdx < vgOpts.length; voIdx++) {
            if (vgOpts[voIdx] && vgOpts[voIdx].imageUrl) {
              variantFallbackUrls.push(vgOpts[voIdx].imageUrl);
            }
          }
        }
        for (var mdIdx = 0; mdIdx < models.length; mdIdx++) {
          if (models[mdIdx] && models[mdIdx].imageUrl) {
            variantFallbackUrls.push(models[mdIdx].imageUrl);
          }
        }
        images = spNormalizeImagesArray(variantFallbackUrls, "");
        imageUrl = images.length ? images[0] : "";
      }

      catalogItems.push({
        itemId: idStr,
        itemName: spCleanName(info.item_name || "", 200),
        itemSku: String(info.item_sku || "").trim(),
        hasModel: Boolean(info.has_model || models.length > 0),
        images: images,
        imageUrl: imageUrl,
        price: basePrice,
        promoPrice: basePromoPrice,
        stock: baseStock,
        variantGroups: variantGroups,
        models: models,
      });
    }
  }

  return {
    items: catalogItems,
    totalCount: totalCount || catalogItems.length,
    hasNextPage: hasNextPage,
    nextOffset: nextOffset,
    errors: itemErrors,
  };
}

function handleShopeeFetchCatalogAction(payload) {
  var result = fetchShopeeCatalog({
    offset: payload && payload.offset,
    pageSize: payload && payload.pageSize,
    maxItems: payload && payload.maxItems,
    fetchAll: Boolean(payload && payload.fetchAll),
    itemStatus: payload && payload.itemStatus,
  });
  return jsonResponse({
    success: true,
    data: result,
  });
}

/**
 * Handler action POST: export katalog produk Shopee langsung ke Firestore (master_produk).
 */
function handleShopeeExportCatalogToFirestoreAction(payload) {
  var fbCfg = getFirebaseServiceConfig();
  if (!fbCfg.configured) {
    return jsonResponse({
      success: false,
      code: "FIREBASE_SERVICE_ACCOUNT_MISSING",
      error:
        "Service Account Firebase belum diisi di Script Properties code.gs (FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY).",
    });
  }
  var result = exportShopeeCatalogToFirestore({
    offset: payload && payload.offset,
    pageSize: payload && payload.pageSize,
    maxItems: payload && payload.maxItems,
    fetchAll: Boolean(payload && payload.fetchAll),
    itemStatus: payload && payload.itemStatus,
    overwriteTitle: Boolean(payload && payload.overwriteTitle),
  });
  return jsonResponse({
    success: true,
    data: result,
  });
}

/**
 * Handler action POST: meneruskan request bertanda tangan HMAC-SHA256 ke endpoint Shopee v2 mana pun.
 */
function handleShopeeGenericRequestAction(payload) {
  if (!payload || !payload.path) {
    return jsonResponse({
      success: false,
      error: "Parameter path endpoint Shopee wajib diisi.",
    });
  }
  var res = shopeeRequestRaw(payload.path, {
    method: payload.method || "get",
    query: payload.query || null,
    body: payload.body,
    isAuthEndpoint: Boolean(payload.isAuthEndpoint),
  });
  return jsonResponse({
    success: true,
    data: res,
  });
}

/**
 * Membuat dan mengunduh resi resmi Shopee (Air Waybill PDF) secara batch untuk pesanan Telah Diproses.
 * Tidak memanggil ship_order; pesanan selain PROCESSED/siap cetak akan dilaporkan di failedOrders.
 */
function generateShopeeShippingDocumentBatch(payload) {
  var rawOrders = payload && Array.isArray(payload.orders) ? payload.orders : [];
  if (!rawOrders.length) {
    throw new Error("Daftar pesanan (orders) wajib diisi untuk membuat resi PDF.");
  }

  var requestedDocType =
    payload && payload.documentType === "NORMAL_AIR_WAYBILL"
      ? "NORMAL_AIR_WAYBILL"
      : "THERMAL_AIR_WAYBILL";

  var uniqueOrders = [];
  var seenSn = {};
  for (var i = 0; i < rawOrders.length && uniqueOrders.length < 50; i++) {
    var it = rawOrders[i] || {};
    var sn = String(it.orderSn || "").trim();
    if (!sn || seenSn[sn]) continue;
    seenSn[sn] = true;
    uniqueOrders.push({
      id: String(it.id || "").trim(),
      orderSn: sn,
      packageNumber: String(it.packageNumber || "").trim(),
      expedisi: String(it.expedisi || "").trim(),
      liveCarrier: String(it.expedisi || "").trim(),
      trackingNumber: "",
      resolvedDocType: requestedDocType,
    });
  }

  if (!uniqueOrders.length) {
    throw new Error("Tidak ada No. Pesanan Shopee (orderSn) yang valid.");
  }

  var accessToken = getValidShopeeAccessToken();
  var pdfParts = [];
  var succeededOrders = [];
  var failedOrders = [];

  function pushFailed(order, reason) {
    failedOrders.push({
      id: order.id || "",
      orderSn: order.orderSn,
      reason: String(reason || "Gagal membuat resi di Shopee."),
    });
  }

  // Tahap A: Ambil detail pesanan aktual dari Shopee (status, package_number, shipping_carrier)
  var snList = uniqueOrders.map(function (o) {
    return o.orderSn;
  });
  var detailMap = {};
  var detailRes = shopeeRequestRaw("/api/v2/order/get_order_detail", {
    method: "get",
    accessToken: accessToken,
    query: {
      order_sn_list: snList.join(","),
      response_optional_fields: "package_list,shipping_carrier",
    },
  });
  var detailOrders =
    (detailRes && detailRes.response && detailRes.response.order_list) || [];
  for (var d = 0; d < detailOrders.length; d++) {
    var dOrd = detailOrders[d];
    if (dOrd && dOrd.order_sn) {
      detailMap[String(dOrd.order_sn).trim()] = dOrd;
    }
  }

  var eligible = [];
  for (var e = 0; e < uniqueOrders.length; e++) {
    var ord = uniqueOrders[e];
    var detail = detailMap[ord.orderSn];
    if (!detail) {
      pushFailed(ord, "Pesanan tidak ditemukan di Shopee.");
      continue;
    }
    var liveStatus = String(detail.order_status || "").toUpperCase().trim();
    var livePkg = String(
      (Array.isArray(detail.package_list) &&
        detail.package_list[0] &&
        detail.package_list[0].package_number) ||
        ord.packageNumber ||
        "",
    ).trim();
    var liveCarrier = String(detail.shipping_carrier || ord.expedisi || "").trim();
    ord.packageNumber = livePkg;
    ord.liveCarrier = liveCarrier || ord.expedisi || "Lainnya";

    if (liveStatus === "CANCELLED") {
      pushFailed(ord, "Pesanan sudah dibatalkan di Shopee.");
      continue;
    }
    if (liveStatus === "IN_CANCEL") {
      pushFailed(ord, "Pesanan sedang dalam pengajuan pembatalan di Shopee.");
      continue;
    }
    if (liveStatus === "UNPAID") {
      pushFailed(ord, "Pesanan belum dibayar di Shopee.");
      continue;
    }
    if (liveStatus === "READY_TO_SHIP") {
      pushFailed(
        ord,
        "Pesanan belum diproses di Shopee (masih READY_TO_SHIP). Atur pengiriman di Shopee terlebih dahulu.",
      );
      continue;
    }
    eligible.push(ord);
  }

  if (!eligible.length) {
    return {
      pdfParts: pdfParts,
      succeededOrders: succeededOrders,
      failedOrders: failedOrders,
    };
  }

  // Tahap B: Ambil tracking_number untuk tiap pesanan eligible
  for (var t = 0; t < eligible.length; t++) {
    var tOrd = eligible[t];
    try {
      var trackQuery = { order_sn: tOrd.orderSn };
      if (tOrd.packageNumber) {
        trackQuery.package_number = tOrd.packageNumber;
      }
      var trackRes = shopeeRequestRaw("/api/v2/logistics/get_tracking_number", {
        method: "get",
        accessToken: accessToken,
        query: trackQuery,
      });
      var trNum = String(
        (trackRes && trackRes.response && trackRes.response.tracking_number) || "",
      ).trim();
      if (trNum) {
        tOrd.trackingNumber = trNum;
      }
    } catch (trackErr) {
      // Lanjutkan ke tahap parameter/create; Shopee akan mengembalikan error spesifik bila tracking wajib
    }
  }

  // Tahap C: Cek tipe dokumen yang didukung per order
  var paramEligible = eligible.slice();
  var paramMap = {};
  try {
    var paramOrderList = eligible.map(function (o) {
      var entry = { order_sn: o.orderSn };
      if (o.packageNumber) entry.package_number = o.packageNumber;
      return entry;
    });
    var paramRes = shopeeRequestRaw(
      "/api/v2/logistics/get_shipping_document_parameter",
      {
        method: "post",
        accessToken: accessToken,
        body: { order_list: paramOrderList },
      },
    );
    var paramResults =
      (paramRes && paramRes.response && paramRes.response.result_list) || [];
    for (var p = 0; p < paramResults.length; p++) {
      var pItem = paramResults[p];
      if (pItem && pItem.order_sn) {
        paramMap[String(pItem.order_sn).trim()] = pItem;
      }
    }
    paramEligible = [];
    for (var pe = 0; pe < eligible.length; pe++) {
      var pOrd = eligible[pe];
      var pInfo = paramMap[pOrd.orderSn];
      if (pInfo && pInfo.fail_error) {
        pushFailed(
          pOrd,
          pInfo.fail_message ||
            "Parameter resi tidak tersedia (" + pInfo.fail_error + ").",
        );
        continue;
      }
      if (pInfo) {
        var selectable = Array.isArray(pInfo.selectable_shipping_document_type)
          ? pInfo.selectable_shipping_document_type
          : [];
        var suggest = String(pInfo.suggest_shipping_document_type || "").trim();
        if (selectable.length > 0 && selectable.indexOf(requestedDocType) === -1) {
          pOrd.resolvedDocType = suggest || selectable[0] || requestedDocType;
        } else {
          pOrd.resolvedDocType = requestedDocType;
        }
      }
      paramEligible.push(pOrd);
    }
  } catch (paramErr) {
    // Jika get_shipping_document_parameter gagal massal, lanjutkan memakai requestedDocType
    paramEligible = eligible.slice();
  }

  if (!paramEligible.length) {
    return {
      pdfParts: pdfParts,
      succeededOrders: succeededOrders,
      failedOrders: failedOrders,
    };
  }

  // Tahap D: Buat dokumen pengiriman (create_shipping_document)
  var createList = paramEligible.map(function (o) {
    var entry = {
      order_sn: o.orderSn,
      shipping_document_type: o.resolvedDocType,
    };
    if (o.packageNumber) entry.package_number = o.packageNumber;
    if (o.trackingNumber) entry.tracking_number = o.trackingNumber;
    return entry;
  });

  var createResultMap = {};
  var createRes = shopeeRequestRaw("/api/v2/logistics/create_shipping_document", {
    method: "post",
    accessToken: accessToken,
    body: { order_list: createList },
  });
  var createResults =
    (createRes && createRes.response && createRes.response.result_list) || [];
  for (var cr = 0; cr < createResults.length; cr++) {
    var cItem = createResults[cr];
    if (cItem && cItem.order_sn) {
      createResultMap[String(cItem.order_sn).trim()] = cItem;
    }
  }

  var pollCandidates = [];
  for (var pc = 0; pc < paramEligible.length; pc++) {
    var cOrd = paramEligible[pc];
    var cRes = createResultMap[cOrd.orderSn];
    if (cRes && cRes.fail_error) {
      var ferr = String(cRes.fail_error || "").toLowerCase();
      var fmsg = String(cRes.fail_message || "").toLowerCase();
      var alreadyExists =
        ferr.indexOf("exist") !== -1 ||
        ferr.indexOf("already") !== -1 ||
        fmsg.indexOf("exist") !== -1 ||
        fmsg.indexOf("already") !== -1;
      if (!alreadyExists) {
        pushFailed(
          cOrd,
          cRes.fail_message ||
            "Gagal membuat dokumen resi (" + cRes.fail_error + ").",
        );
        continue;
      }
    }
    pollCandidates.push(cOrd);
  }

  if (!pollCandidates.length) {
    return {
      pdfParts: pdfParts,
      succeededOrders: succeededOrders,
      failedOrders: failedOrders,
    };
  }

  // Tahap E: Polling get_shipping_document_result sampai READY / FAILED (maks 8x, jeda 1.5s)
  var readyOrders = [];
  var pendingMap = {};
  for (var pm = 0; pm < pollCandidates.length; pm++) {
    pendingMap[pollCandidates[pm].orderSn] = pollCandidates[pm];
  }

  var maxPollAttempts = 8;
  for (var attempt = 0; attempt < maxPollAttempts; attempt++) {
    var pendingList = [];
    var pendingKeys = Object.keys(pendingMap);
    for (var pk = 0; pk < pendingKeys.length; pk++) {
      pendingList.push(pendingMap[pendingKeys[pk]]);
    }
    if (!pendingList.length) break;

    var pollByDocType = {};
    for (var pd = 0; pd < pendingList.length; pd++) {
      var pItemOrd = pendingList[pd];
      var dtKey = pItemOrd.resolvedDocType || requestedDocType;
      if (!pollByDocType[dtKey]) pollByDocType[dtKey] = [];
      pollByDocType[dtKey].push(pItemOrd);
    }

    var dtKeys = Object.keys(pollByDocType);
    for (var dk = 0; dk < dtKeys.length; dk++) {
      var dt = dtKeys[dk];
      var groupOrders = pollByDocType[dt];
      var resultListReq = groupOrders.map(function (o) {
        var entry = {
          order_sn: o.orderSn,
          shipping_document_type: dt,
        };
        if (o.packageNumber) entry.package_number = o.packageNumber;
        return entry;
      });
      var pollRes = shopeeRequestRaw(
        "/api/v2/logistics/get_shipping_document_result",
        {
          method: "post",
          accessToken: accessToken,
          body: { order_list: resultListReq },
        },
      );
      var resItems =
        (pollRes && pollRes.response && pollRes.response.result_list) || [];
      for (var ri = 0; ri < resItems.length; ri++) {
        var rItem = resItems[ri];
        var rSn = rItem && rItem.order_sn ? String(rItem.order_sn).trim() : "";
        var rOrd = pendingMap[rSn];
        if (!rOrd) continue;
        var st = String(rItem.status || "").toUpperCase().trim();
        if (st === "READY") {
          readyOrders.push(rOrd);
          delete pendingMap[rSn];
        } else if (st === "FAILED") {
          pushFailed(
            rOrd,
            rItem.fail_message ||
              "Shopee gagal memproses resi (" + (rItem.fail_error || "FAILED") + ").",
          );
          delete pendingMap[rSn];
        }
      }
    }

    if (Object.keys(pendingMap).length > 0 && attempt < maxPollAttempts - 1) {
      Utilities.sleep(1500);
    }
  }

  var remainingPendingKeys = Object.keys(pendingMap);
  for (var rk = 0; rk < remainingPendingKeys.length; rk++) {
    pushFailed(
      pendingMap[remainingPendingKeys[rk]],
      "Resi masih diproses oleh Shopee (timeout). Silakan coba cetak ulang beberapa saat lagi.",
    );
  }

  if (!readyOrders.length) {
    return {
      pdfParts: pdfParts,
      succeededOrders: succeededOrders,
      failedOrders: failedOrders,
    };
  }

  // Tahap F: Unduh binary PDF dikelompokkan per (resolvedDocType, liveCarrier)
  var downloadGroups = {};
  for (var rg = 0; rg < readyOrders.length; rg++) {
    var ro = readyOrders[rg];
    var grpKey =
      (ro.resolvedDocType || requestedDocType) +
      "||" +
      String(ro.liveCarrier || "lainnya").toLowerCase().trim();
    if (!downloadGroups[grpKey]) {
      downloadGroups[grpKey] = {
        docType: ro.resolvedDocType || requestedDocType,
        carrier: ro.liveCarrier || "Shopee",
        orders: [],
      };
    }
    downloadGroups[grpKey].orders.push(ro);
  }

  function downloadOrdersGroup(docType, carrier, groupOrders) {
    var dlOrderList = groupOrders.map(function (o) {
      var entry = { order_sn: o.orderSn };
      if (o.packageNumber) entry.package_number = o.packageNumber;
      return entry;
    });
    var binRes = shopeeRequestBinary(
      "/api/v2/logistics/download_shipping_document",
      {
        method: "post",
        accessToken: accessToken,
        body: {
          shipping_document_type: docType,
          order_list: dlOrderList,
        },
      },
    );
    var groupSns = groupOrders.map(function (o) {
      return o.orderSn;
    });
    for (var b = 0; b < binRes.pdfBase64List.length; b++) {
      pdfParts.push({
        base64: binRes.pdfBase64List[b],
        orderSns: groupSns,
        documentType: docType,
        carrier: carrier,
      });
    }
    for (var s = 0; s < groupOrders.length; s++) {
      var so = groupOrders[s];
      succeededOrders.push({
        id: so.id,
        orderSn: so.orderSn,
        packageNumber: so.packageNumber,
        trackingNumber: so.trackingNumber,
        documentType: docType,
        carrier: carrier,
      });
    }
  }

  var grpKeys = Object.keys(downloadGroups);
  for (var gk = 0; gk < grpKeys.length; gk++) {
    var grp = downloadGroups[grpKeys[gk]];
    try {
      downloadOrdersGroup(grp.docType, grp.carrier, grp.orders);
    } catch (grpErr) {
      if (grp.orders.length > 1) {
        // Fallback otomatis per-order bila terjadi beda sub-channel internal Shopee
        for (var soIdx = 0; soIdx < grp.orders.length; soIdx++) {
          var singleOrd = grp.orders[soIdx];
          try {
            downloadOrdersGroup(grp.docType, grp.carrier, [singleOrd]);
          } catch (singleErr) {
            pushFailed(
              singleOrd,
              (singleErr && singleErr.message) || "Gagal mengunduh file PDF resi.",
            );
          }
        }
      } else {
        pushFailed(
          grp.orders[0],
          (grpErr && grpErr.message) || "Gagal mengunduh file PDF resi.",
        );
      }
    }
  }

  return {
    pdfParts: pdfParts,
    succeededOrders: succeededOrders,
    failedOrders: failedOrders,
  };
}

/**
 * Handler action POST: buat & unduh batch resi PDF Shopee.
 */
function handleShopeeGenerateResiBatchAction(payload) {
  var result = generateShopeeShippingDocumentBatch(payload || {});
  return jsonResponse({
    success: true,
    data: result,
  });
}

function spExtractShopeeChatErrorText(err) {
  var msg = err && err.message ? String(err.message) : String(err || "");
  if (
    msg.indexOf("error_auth") !== -1 ||
    msg.indexOf("error_permission") !== -1 ||
    msg.indexOf("permission") !== -1 ||
    msg.indexOf("403") !== -1
  ) {
    return (
      "Izin Seller Chat API belum aktif di Shopee Open Platform App Anda (" +
      msg +
      "). Aktifkan scope Customer Service / Chat API di Shopee Console, atau baca Pesan/Catatan Pembeli di atas."
    );
  }
  return msg || "Gagal mengambil riwayat chat dari Shopee.";
}

function spParseChatContent(rawContent) {
  if (!rawContent) return {};
  if (typeof rawContent === "object") return rawContent;
  if (typeof rawContent === "string") {
    var trimmed = rawContent.trim();
    if (trimmed.charAt(0) === "{") {
      try {
        var parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object") return parsed;
      } catch (e) {}
    }
    return { text: trimmed };
  }
  return {};
}

function spExtractConversationArray(resp) {
  if (!resp || typeof resp !== "object") return [];
  if (Array.isArray(resp.conversations)) return resp.conversations;
  if (Array.isArray(resp.conversation_list)) return resp.conversation_list;
  if (Array.isArray(resp.list)) return resp.list;
  if (resp.data && Array.isArray(resp.data.conversations)) return resp.data.conversations;
  if (resp.data && Array.isArray(resp.data.conversation_list)) return resp.data.conversation_list;
  return [];
}

function spExtractMessageArray(resp) {
  if (!resp || typeof resp !== "object") return [];
  if (Array.isArray(resp.messages)) return resp.messages;
  if (Array.isArray(resp.message_list)) return resp.message_list;
  if (Array.isArray(resp.list)) return resp.list;
  if (resp.data && Array.isArray(resp.data.messages)) return resp.data.messages;
  if (resp.data && Array.isArray(resp.data.message_list)) return resp.data.message_list;
  return [];
}

function spNormalizeChatUsername(str) {
  return String(str || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
}

function spScanShopeeChatPages(opts) {
  var o = opts || {};
  var direction = o.direction === "latest" ? "latest" : "older";
  var convType = String(o.type || "all").trim() || "all";
  var maxPages = Math.max(1, Number(o.maxPages) || 10);
  var pageSize = Math.min(50, Math.max(1, Number(o.pageSize) || 25));
  var buyerUserId = Number(o.buyerUserId) || 0;
  var targetUserA = spNormalizeChatUsername(o.buyerUsername);
  var targetUserB = spNormalizeChatUsername(o.namaPemesan);
  var seenConvIds = o.seenConvIds || {};

  var nextNano = o.initialNano ? String(o.initialNano) : "";
  var nextToken = "";
  var prevCursorKey = "";
  var pagesScanned = 0;
  var newUniqueCount = 0;
  var firstPageKeys = [];
  var sampleToNames = [];
  var matchedConv = null;

  for (var page = 0; page < maxPages; page++) {
    var query = {
      direction: direction,
      type: convType,
      page_size: pageSize,
    };
    if (nextNano) {
      query.next_timestamp_nano = nextNano;
    } else if (nextToken) {
      query.page_token = nextToken;
    }

    var listRes = shopeeRequestRaw("/api/v2/sellerchat/get_conversation_list", {
      method: "get",
      query: query,
    });
    pagesScanned += 1;

    var respObj = listRes && listRes.response ? listRes.response : {};
    if (page === 0 && respObj && typeof respObj === "object") {
      firstPageKeys = Object.keys(respObj);
    }

    var convList = spExtractConversationArray(respObj);

    for (var cIdx = 0; cIdx < convList.length; cIdx++) {
      var conv = convList[cIdx];
      if (!conv || !conv.conversation_id) continue;
      var cid = String(conv.conversation_id).trim();
      if (!seenConvIds[cid]) {
        seenConvIds[cid] = true;
        newUniqueCount += 1;
      }

      var toId = Number(conv.to_id || conv.buyer_id || conv.user_id || 0);
      var rawToName = String(
        conv.to_name || conv.buyer_username || conv.user_name || ""
      ).trim();
      var toNameNorm = spNormalizeChatUsername(rawToName);
      if (sampleToNames.length < 5 && rawToName) {
        sampleToNames.push(rawToName);
      }

      var idMatch =
        buyerUserId > 0 && toId > 0 && String(toId) === String(buyerUserId);
      var nameMatch =
        Boolean(toNameNorm) &&
        ((targetUserA && toNameNorm === targetUserA) ||
          (targetUserB && toNameNorm === targetUserB));

      if (idMatch || nameMatch) {
        matchedConv = {
          conversationId: cid,
          buyerUserId: toId > 0 ? toId : buyerUserId,
          buyerUsername: rawToName,
        };
        break;
      }
    }

    if (matchedConv) break;
    if (!convList.length) break;

    var pageResult =
      respObj.page_result && typeof respObj.page_result === "object"
        ? respObj.page_result
        : {};
    var nextCursorObj =
      pageResult.next_cursor && typeof pageResult.next_cursor === "object"
        ? pageResult.next_cursor
        : {};
    var hasMore = Boolean(
      pageResult.more !== undefined
        ? pageResult.more
        : respObj.has_more !== undefined
          ? respObj.has_more
          : respObj.more
    );
    var candidateNano = String(
      nextCursorObj.next_message_time_nano ||
        nextCursorObj.next_timestamp_nano ||
        pageResult.next_message_time_nano ||
        pageResult.next_timestamp_nano ||
        respObj.next_timestamp_nano ||
        ""
    ).trim();
    var candidateToken = String(
      pageResult.next_page_token || respObj.next_page_token || ""
    ).trim();

    if (!candidateNano && !candidateToken && hasMore && convList.length > 0) {
      var lastConv = convList[convList.length - 1] || {};
      var lastTs = Number(lastConv.last_message_timestamp || 0);
      if (lastTs > 0) {
        candidateNano =
          lastTs > 999999999999999
            ? String(lastTs)
            : String(lastTs) + "000000000";
      }
    }

    var cursorKey = candidateNano || candidateToken;
    if (!hasMore || !cursorKey || cursorKey === prevCursorKey) {
      break;
    }
    prevCursorKey = cursorKey;
    nextNano = candidateNano;
    nextToken = candidateToken;
  }

  return {
    matched: matchedConv,
    pagesScanned: pagesScanned,
    newUniqueCount: newUniqueCount,
    firstPageKeys: firstPageKeys,
    sampleToNames: sampleToNames,
  };
}

function handleShopeeFetchBuyerChatAction(payload) {
  var p = payload || {};
  var orderId = String(p.orderId || "").trim();
  var orderSn = String(p.orderSn || "").trim();
  var buyerUserId = Number(p.buyerUserId) || 0;
  var buyerUsername = String(p.buyerUsername || "").trim();
  var namaPemesan = String(p.namaPemesan || "").trim();
  var cachedConversationId = String(p.conversationId || "").trim();
  var maxMessages = Math.min(100, Math.max(25, Number(p.pageSize) || 50));
  var cfg = getShopeeConfig();
  var myShopId = Number(cfg.shopId) || 0;
  var buyerNote = "";
  var detailError = "";

  if (orderSn && (!buyerUserId || !buyerUsername)) {
    try {
      var detailRes = shopeeRequestRaw("/api/v2/order/get_order_detail", {
        method: "get",
        query: {
          order_sn_list: orderSn,
          response_optional_fields:
            "buyer_user_id,buyer_username,note,message_to_seller",
        },
      });
      var list =
        detailRes &&
        detailRes.response &&
        Array.isArray(detailRes.response.order_list)
          ? detailRes.response.order_list
          : [];
      if (list.length > 0 && list[0]) {
        var ord = list[0];
        if (!buyerUserId && Number(ord.buyer_user_id) > 0) {
          buyerUserId = Number(ord.buyer_user_id);
        }
        if (!buyerUsername && ord.buyer_username) {
          buyerUsername = String(ord.buyer_username).trim();
        }
        buyerNote = String(ord.message_to_seller || ord.note || "").trim();
      }
    } catch (detailErr) {
      detailError = String((detailErr && detailErr.message) || detailErr || "");
    }
  } else if (orderSn) {
    try {
      var noteRes = shopeeRequestRaw("/api/v2/order/get_order_detail", {
        method: "get",
        query: {
          order_sn_list: orderSn,
          response_optional_fields:
            "note,message_to_seller,buyer_user_id,buyer_username",
        },
      });
      var nList =
        noteRes &&
        noteRes.response &&
        Array.isArray(noteRes.response.order_list)
          ? noteRes.response.order_list
          : [];
      if (nList.length > 0 && nList[0]) {
        buyerNote = String(
          nList[0].message_to_seller || nList[0].note || ""
        ).trim();
      }
    } catch (noteErr) {}
  }

  var conversationId = cachedConversationId;
  var pagesScanned = 0;
  var scannedConversations = 0;
  var firstPageKeys = [];
  var sampleToNames = [];

  try {
    if (!conversationId) {
      var seenConvIds = {};
      var scanPasses = [
        { direction: "older", type: "all", maxPages: 15, initialNano: "" },
        { direction: "latest", type: "all", maxPages: 10, initialNano: "" },
        { direction: "older", type: "pinned", maxPages: 2, initialNano: "" },
      ];

      for (var pIdx = 0; pIdx < scanPasses.length; pIdx++) {
        var passCfg = scanPasses[pIdx];
        var passRes = spScanShopeeChatPages({
          direction: passCfg.direction,
          type: passCfg.type,
          maxPages: passCfg.maxPages,
          pageSize: 25,
          initialNano: passCfg.initialNano,
          buyerUserId: buyerUserId,
          buyerUsername: buyerUsername,
          namaPemesan: namaPemesan,
          seenConvIds: seenConvIds,
        });

        pagesScanned += passRes.pagesScanned;
        scannedConversations += passRes.newUniqueCount;
        if (!firstPageKeys.length && passRes.firstPageKeys.length) {
          firstPageKeys = passRes.firstPageKeys;
        }
        if (passRes.sampleToNames.length && sampleToNames.length < 5) {
          for (var snIdx = 0; snIdx < passRes.sampleToNames.length; snIdx++) {
            if (
              sampleToNames.length < 5 &&
              sampleToNames.indexOf(passRes.sampleToNames[snIdx]) === -1
            ) {
              sampleToNames.push(passRes.sampleToNames[snIdx]);
            }
          }
        }

        if (passRes.matched) {
          conversationId = passRes.matched.conversationId;
          if (!buyerUserId && passRes.matched.buyerUserId > 0) {
            buyerUserId = passRes.matched.buyerUserId;
          }
          if (!buyerUsername && passRes.matched.buyerUsername) {
            buyerUsername = passRes.matched.buyerUsername;
          }
          break;
        }

        // Jika "older" tanpa cursor mengembalikan 0 percakapan di pass pertama, coba ulang dengan timestamp sekarang dalam nanodetik
        if (pIdx === 0 && passRes.newUniqueCount === 0) {
          var retryNowNano = String(Date.now()) + "000000";
          var retryRes = spScanShopeeChatPages({
            direction: "older",
            type: "all",
            maxPages: 15,
            pageSize: 25,
            initialNano: retryNowNano,
            buyerUserId: buyerUserId,
            buyerUsername: buyerUsername,
            namaPemesan: namaPemesan,
            seenConvIds: seenConvIds,
          });
          pagesScanned += retryRes.pagesScanned;
          scannedConversations += retryRes.newUniqueCount;
          if (retryRes.matched) {
            conversationId = retryRes.matched.conversationId;
            if (!buyerUserId && retryRes.matched.buyerUserId > 0) {
              buyerUserId = retryRes.matched.buyerUserId;
            }
            if (!buyerUsername && retryRes.matched.buyerUsername) {
              buyerUsername = retryRes.matched.buyerUsername;
            }
            break;
          }
        }
      }
    }

    if (!conversationId) {
      return jsonResponse({
        success: true,
        data: {
          supported: true,
          buyerUserId: buyerUserId,
          buyerUsername: buyerUsername,
          buyerNote: buyerNote,
          conversationId: "",
          messages: [],
          debugInfo: {
            pagesScanned: pagesScanned,
            scannedConversations: scannedConversations,
            buyerUserId: buyerUserId,
            buyerUsername: buyerUsername || namaPemesan,
            responseKeys: firstPageKeys,
            sampleToNames: sampleToNames,
            detailError: detailError,
          },
        },
      });
    }

    // Best-effort cache conversationId & buyerUserId ke Firestore agar buka ulang instan
    if (orderId && !cachedConversationId) {
      try {
        var fbCfg = getFirebaseServiceConfig();
        if (fbCfg && fbCfg.configured) {
          var cachePatch = { shopeeConversationId: conversationId };
          var cacheMask = ["shopeeConversationId"];
          if (buyerUserId > 0) {
            cachePatch.shopeeBuyerUserId = buyerUserId;
            cacheMask.push("shopeeBuyerUserId");
          }
          fsSetDoc("pesanan/" + orderId, cachePatch, cacheMask);
        }
      } catch (cacheErr) {}
    }

    var allRawMsgs = [];
    var seenMsgIds = {};
    var msgOffset = "";
    var msgPages = Math.min(4, Math.ceil(maxMessages / 25));

    for (var mp = 0; mp < msgPages; mp++) {
      var msgQuery = {
        conversation_id: conversationId,
        page_size: 25,
      };
      if (msgOffset) {
        msgQuery.offset = msgOffset;
      }
      var msgRes = shopeeRequestRaw("/api/v2/sellerchat/get_message", {
        method: "get",
        query: msgQuery,
      });
      var msgRespObj = msgRes && msgRes.response ? msgRes.response : {};
      var batchMsgs = spExtractMessageArray(msgRespObj);
      if (!batchMsgs.length) break;

      var addedInPage = 0;
      for (var bm = 0; bm < batchMsgs.length; bm++) {
        var rawM = batchMsgs[bm] || {};
        var mid = String(rawM.message_id || "m_" + mp + "_" + bm);
        if (!seenMsgIds[mid]) {
          seenMsgIds[mid] = true;
          allRawMsgs.push(rawM);
          addedInPage += 1;
        }
      }

      var msgPageRes =
        msgRespObj.page_result && typeof msgRespObj.page_result === "object"
          ? msgRespObj.page_result
          : {};
      var msgHasMore = Boolean(
        msgPageRes.more !== undefined
          ? msgPageRes.more
          : msgRespObj.has_more !== undefined
            ? msgRespObj.has_more
            : false
      );
      var nextOffset = String(
        msgPageRes.next_offset ||
          msgRespObj.next_offset ||
          (batchMsgs[batchMsgs.length - 1] &&
            batchMsgs[batchMsgs.length - 1].message_id) ||
          ""
      ).trim();

      if (!msgHasMore || !nextOffset || nextOffset === msgOffset || addedInPage === 0) {
        break;
      }
      msgOffset = nextOffset;
    }

    var mappedMsgs = [];
    for (var mIdx = 0; mIdx < allRawMsgs.length; mIdx++) {
      var m = allRawMsgs[mIdx] || {};
      var content = spParseChatContent(m.content);
      var fromShopId = Number(m.from_shop_id) || 0;
      var fromId = Number(m.from_id) || 0;
      var toIdMsg = Number(m.to_id) || 0;
      var srcStr = String(m.source || "").toLowerCase();
      var isSeller =
        (myShopId > 0 && fromShopId === myShopId) ||
        srcStr === "seller" ||
        srcStr === "shop" ||
        (buyerUserId > 0 && toIdMsg > 0 && String(toIdMsg) === String(buyerUserId)) ||
        (buyerUserId > 0 && fromId > 0 && String(fromId) !== String(buyerUserId));
      var text = String(content.text || content.translation_text || "").trim();
      if (!text && content.order_sn) {
        text = "Pesanan Shopee: " + content.order_sn;
      } else if (!text && content.item_id) {
        text = "Produk ID: " + content.item_id;
      } else if (!text && content.sticker_id) {
        text = "[Stiker]";
      }
      var imageUrl = String(
        content.url || content.image_url || content.thumb_url || ""
      ).trim();

      mappedMsgs.push({
        messageId: String(m.message_id || "msg_" + mIdx),
        messageType: String(m.message_type || "text"),
        text: text,
        imageUrl: imageUrl,
        timestamp: Number(m.created_timestamp || m.create_time || m.timestamp || 0),
        isSeller: isSeller,
        senderLabel: isSeller
          ? String(m.sub_account_name || "").trim() || "Toko"
          : buyerUsername || namaPemesan || "Pembeli",
      });
    }

    return jsonResponse({
      success: true,
      data: {
        supported: true,
        buyerUserId: buyerUserId,
        buyerUsername: buyerUsername,
        buyerNote: buyerNote,
        conversationId: conversationId,
        messages: mappedMsgs,
      },
    });
  } catch (chatErr) {
    return jsonResponse({
      success: true,
      data: {
        supported: false,
        permissionError: spExtractShopeeChatErrorText(chatErr),
        buyerUserId: buyerUserId,
        buyerUsername: buyerUsername,
        buyerNote: buyerNote,
        conversationId: conversationId,
        messages: [],
      },
    });
  }
}

function testFetchShopeeChatSample() {
  var res = shopeeRequestRaw("/api/v2/sellerchat/get_conversation_list", {
    method: "get",
    query: {
      direction: "older",
      type: "all",
      page_size: 5,
    },
  });
  Logger.log(JSON.stringify(res, null, 2));
}

/* =====================================================================
 * MODUL FIREBASE SERVICE ACCOUNT & FIRESTORE REST API V1
 * ===================================================================== */

function getFirebaseServiceConfig() {
  var props = PropertiesService.getScriptProperties();
  var projectId = String(
    props.getProperty("FIREBASE_PROJECT_ID") || DEFAULT_FIREBASE_PROJECT_ID,
  ).trim();
  var clientEmail = String(
    props.getProperty("FIREBASE_CLIENT_EMAIL") || "",
  ).trim();
  var rawKey = String(props.getProperty("FIREBASE_PRIVATE_KEY") || "").trim();
  var privateKey = rawKey.replace(/\\n/g, "\n");
  return {
    projectId: projectId,
    clientEmail: clientEmail,
    privateKey: privateKey,
    configured: Boolean(projectId && clientEmail && privateKey),
  };
}

function base64UrlEncodeBytes(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, "");
}

function base64UrlEncodeString(str) {
  return Utilities.base64EncodeWebSafe(str, Utilities.Charset.UTF_8).replace(
    /=+$/,
    "",
  );
}

function getFirebaseAccessToken(forceRefresh) {
  var cache = CacheService.getScriptCache();
  if (!forceRefresh) {
    var cached = cache.get("ZCP_FS_ACCESS_TOKEN");
    if (cached) return cached;
  }

  var cfg = getFirebaseServiceConfig();
  if (!cfg.configured) {
    throw new Error(
      "Script Properties FIREBASE_CLIENT_EMAIL dan FIREBASE_PRIVATE_KEY wajib diisi.",
    );
  }

  var nowSec = Math.floor(Date.now() / 1000);
  var headerB64 = base64UrlEncodeString(
    JSON.stringify({ alg: "RS256", typ: "JWT" }),
  );
  var claimB64 = base64UrlEncodeString(
    JSON.stringify({
      iss: cfg.clientEmail,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  var unsignedJwt = headerB64 + "." + claimB64;
  var sigBytes = Utilities.computeRsaSha256Signature(
    unsignedJwt,
    cfg.privateKey,
  );
  var jwt = unsignedJwt + "." + base64UrlEncodeBytes(sigBytes);

  var tokenRes = UrlFetchApp.fetch("https://oauth2.googleapis.com/token", {
    method: "post",
    payload: {
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    },
    muteHttpExceptions: true,
  });

  var status = tokenRes.getResponseCode();
  var text = tokenRes.getContentText() || "{}";
  var parsed = JSON.parse(text);
  if (status < 200 || status >= 300 || !parsed.access_token) {
    throw new Error(
      "Gagal mendapatkan token Firebase Service Account (HTTP " +
        status +
        "): " +
        (parsed.error_description || parsed.error || text),
    );
  }

  cache.put("ZCP_FS_ACCESS_TOKEN", parsed.access_token, 3000);
  return parsed.access_token;
}

function fsTimestamp(dateOrIso) {
  var iso = "";
  if (dateOrIso instanceof Date) {
    iso = dateOrIso.toISOString();
  } else if (typeof dateOrIso === "number" && isFinite(dateOrIso)) {
    iso = new Date(dateOrIso).toISOString();
  } else if (typeof dateOrIso === "string" && dateOrIso.trim()) {
    iso = dateOrIso.trim();
  } else {
    iso = new Date().toISOString();
  }
  return { __fsTimestamp: iso };
}

function fsToValue(val) {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === "object" && val.__fsTimestamp) {
    return { timestampValue: String(val.__fsTimestamp) };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (typeof val === "boolean") {
    return { booleanValue: val };
  }
  if (typeof val === "number") {
    if (!isFinite(val)) return { integerValue: "0" };
    if (Math.floor(val) === val) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === "string") {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    var arrValues = [];
    for (var i = 0; i < val.length; i++) {
      arrValues.push(fsToValue(val[i]));
    }
    return { arrayValue: { values: arrValues } };
  }
  if (typeof val === "object") {
    return { mapValue: { fields: fsToFields(val) } };
  }
  return { stringValue: String(val) };
}

function fsToFields(obj) {
  var fields = {};
  var keys = Object.keys(obj || {});
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (obj[k] === undefined) continue;
    fields[k] = fsToValue(obj[k]);
  }
  return fields;
}

function fsFromValue(v) {
  if (!v || typeof v !== "object") return null;
  if (v.nullValue !== undefined) return null;
  if (v.booleanValue !== undefined) return Boolean(v.booleanValue);
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return Number(v.doubleValue);
  if (v.stringValue !== undefined) return String(v.stringValue);
  if (v.timestampValue !== undefined) return String(v.timestampValue);
  if (v.arrayValue) {
    var rawArr = Array.isArray(v.arrayValue.values) ? v.arrayValue.values : [];
    var outArr = [];
    for (var i = 0; i < rawArr.length; i++) {
      outArr.push(fsFromValue(rawArr[i]));
    }
    return outArr;
  }
  if (v.mapValue) {
    var outMap = {};
    var mf = v.mapValue.fields || {};
    var mKeys = Object.keys(mf);
    for (var j = 0; j < mKeys.length; j++) {
      outMap[mKeys[j]] = fsFromValue(mf[mKeys[j]]);
    }
    return outMap;
  }
  return null;
}

function fsFromDoc(doc) {
  if (!doc || !doc.name) return null;
  var parts = String(doc.name).split("/");
  var out = { id: parts[parts.length - 1] };
  var fields = doc.fields || {};
  var keys = Object.keys(fields);
  for (var i = 0; i < keys.length; i++) {
    out[keys[i]] = fsFromValue(fields[keys[i]]);
  }
  return out;
}

function fsRequest(method, relPath, bodyObj, queryPairs) {
  var cfg = getFirebaseServiceConfig();
  var token = getFirebaseAccessToken(false);
  var cleanRel = String(relPath || "");
  if (cleanRel && cleanRel.charAt(0) !== "/" && cleanRel.charAt(0) !== ":") {
    cleanRel = "/" + cleanRel;
  }
  var baseUrl =
    "https://firestore.googleapis.com/v1/projects/" +
    encodeURIComponent(cfg.projectId) +
    "/databases/(default)/documents" +
    cleanRel;

  var qs = "";
  if (Array.isArray(queryPairs) && queryPairs.length) {
    var qParts = [];
    for (var i = 0; i < queryPairs.length; i++) {
      qParts.push(
        encodeURIComponent(queryPairs[i][0]) +
          "=" +
          encodeURIComponent(String(queryPairs[i][1])),
      );
    }
    qs = "?" + qParts.join("&");
  }

  var fetchOpts = {
    method: String(method || "get").toLowerCase(),
    headers: {
      Authorization: "Bearer " + token,
    },
    muteHttpExceptions: true,
  };
  if (bodyObj !== undefined && bodyObj !== null) {
    fetchOpts.contentType = "application/json";
    fetchOpts.payload = JSON.stringify(bodyObj);
  }

  var resp = UrlFetchApp.fetch(baseUrl + qs, fetchOpts);
  if (resp.getResponseCode() === 401) {
    token = getFirebaseAccessToken(true);
    fetchOpts.headers.Authorization = "Bearer " + token;
    resp = UrlFetchApp.fetch(baseUrl + qs, fetchOpts);
  }

  var code = resp.getResponseCode();
  var text = resp.getContentText() || "{}";
  var parsed = {};
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    parsed = { raw: text };
  }

  return {
    status: code,
    data: parsed,
    rawText: text,
  };
}

function fsGetDoc(docPath) {
  var res = fsRequest("get", "/" + String(docPath).replace(/^\/+/, ""));
  if (res.status === 404) return null;
  if (res.status < 200 || res.status >= 300) {
    throw new Error(
      "Firestore GET gagal (" + res.status + "): " + res.rawText,
    );
  }
  return fsFromDoc(res.data);
}

function fsSetDoc(docPath, dataObj, updateMaskFields) {
  var queryPairs = [];
  if (Array.isArray(updateMaskFields) && updateMaskFields.length) {
    for (var i = 0; i < updateMaskFields.length; i++) {
      queryPairs.push(["updateMask.fieldPaths", updateMaskFields[i]]);
    }
  }
  var res = fsRequest(
    "patch",
    "/" + String(docPath).replace(/^\/+/, ""),
    { fields: fsToFields(dataObj) },
    queryPairs,
  );
  if (res.status < 200 || res.status >= 300) {
    throw new Error(
      "Firestore PATCH gagal (" + res.status + "): " + res.rawText,
    );
  }
  return fsFromDoc(res.data);
}

function fsCreateDoc(collectionPath, dataObj) {
  var res = fsRequest(
    "post",
    "/" + String(collectionPath).replace(/^\/+/, ""),
    { fields: fsToFields(dataObj) },
  );
  if (res.status < 200 || res.status >= 300) {
    throw new Error(
      "Firestore CREATE gagal (" + res.status + "): " + res.rawText,
    );
  }
  return fsFromDoc(res.data);
}

function fsListCollection(collectionPath) {
  var out = [];
  var pageToken = "";
  var cleanCol = "/" + String(collectionPath).replace(/^\/+/, "");
  for (var page = 0; page < 20; page++) {
    var q = [["pageSize", "300"]];
    if (pageToken) {
      q.push(["pageToken", pageToken]);
    }
    var res = fsRequest("get", cleanCol, null, q);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(
        "Firestore LIST " + collectionPath + " gagal (" + res.status + "): " + res.rawText,
      );
    }
    var docs = Array.isArray(res.data.documents) ? res.data.documents : [];
    for (var i = 0; i < docs.length; i++) {
      var mapped = fsFromDoc(docs[i]);
      if (mapped) out.push(mapped);
    }
    pageToken = res.data.nextPageToken || "";
    if (!pageToken) break;
  }
  return out;
}

function fsFindPesananByShopeeSns(orderSns) {
  var map = {};
  var cleanSns = [];
  var seen = {};
  for (var i = 0; i < (orderSns || []).length; i++) {
    var sn = String(orderSns[i] || "").trim();
    if (sn && !seen[sn]) {
      seen[sn] = true;
      cleanSns.push(sn);
    }
  }
  if (!cleanSns.length) return map;

  for (var start = 0; start < cleanSns.length; start += 30) {
    var chunk = cleanSns.slice(start, start + 30);
    var values = [];
    for (var j = 0; j < chunk.length; j++) {
      values.push({ stringValue: chunk[j] });
    }
    var res = fsRequest("post", ":runQuery", {
      structuredQuery: {
        from: [{ collectionId: "pesanan" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "shopeeOrderSn" },
            op: "IN",
            value: { arrayValue: { values: values } },
          },
        },
        limit: 100,
      },
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(
        "Firestore query pesanan gagal (" + res.status + "): " + res.rawText,
      );
    }
    var rows = Array.isArray(res.data) ? res.data : [];
    for (var r = 0; r < rows.length; r++) {
      if (rows[r] && rows[r].document) {
        var docObj = fsFromDoc(rows[r].document);
        if (docObj && docObj.shopeeOrderSn) {
          map[String(docObj.shopeeOrderSn).trim()] = docObj;
        }
      }
    }
  }
  return map;
}

/**
 * Mencari pesanan Shopee di Firestore yang masih berstatus "Perlu Dikirim"
 * (`READY_TO_SHIP` atau `PROCESSED`) agar perubahan statusnya di Shopee dapat dilacak.
 */
function fsFindTrackedPendingShopeeOrders(limitCount) {
  var maxLimit = Math.min(500, Math.max(1, Number(limitCount) || 500));
  var res = fsRequest("post", ":runQuery", {
    structuredQuery: {
      from: [{ collectionId: "pesanan" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "shopeeOrderStatus" },
          op: "IN",
          value: {
            arrayValue: {
              values: SHOPEE_TRACKED_ACTIVE_STATUSES.map(function (st) {
                return { stringValue: st };
              }),
            },
          },
        },
      },
      limit: maxLimit,
    },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(
      "Firestore query tracked pesanan gagal (" + res.status + "): " + res.rawText,
    );
  }
  var out = [];
  var seenSn = {};
  var rows = Array.isArray(res.data) ? res.data : [];
  for (var r = 0; r < rows.length; r++) {
    if (rows[r] && rows[r].document) {
      var docObj = fsFromDoc(rows[r].document);
      var sn = docObj && docObj.shopeeOrderSn ? String(docObj.shopeeOrderSn).trim() : "";
      if (docObj && sn && !seenSn[sn]) {
        seenSn[sn] = true;
        out.push(docObj);
      }
    }
  }
  return out;
}

/**
 * Mencari pesanan aktif di Firestore (`statusSelesai == false`) untuk menyinkronkan `tanggalDeadline` per kategori.
 */
function fsFindActivePesananForDeadlineSync(limitCount) {
  var maxLimit = Math.min(300, Math.max(1, Number(limitCount) || 300));
  var res = fsRequest("post", ":runQuery", {
    structuredQuery: {
      from: [{ collectionId: "pesanan" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "statusSelesai" },
          op: "EQUAL",
          value: { booleanValue: false },
        },
      },
      limit: maxLimit,
    },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(
      "Firestore query pesanan aktif gagal (" + res.status + "): " + res.rawText,
    );
  }
  var out = [];
  var rows = Array.isArray(res.data) ? res.data : [];
  for (var r = 0; r < rows.length; r++) {
    if (rows[r] && rows[r].document) {
      var docObj = fsFromDoc(rows[r].document);
      if (docObj && docObj.id) {
        out.push(docObj);
      }
    }
  }
  return out;
}

/**
 * Mencari pesanan di Firestore yang belum memiliki `tanggalDeadline` ("Selesai Sebelum").
 */
function fsFindPesananMissingDeadline(limitCount) {
  var maxLimit = Math.min(300, Math.max(1, Number(limitCount) || 300));
  var res = fsRequest("post", ":runQuery", {
    structuredQuery: {
      from: [{ collectionId: "pesanan" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "tanggalDeadline" },
          op: "EQUAL",
          value: { stringValue: "" },
        },
      },
      limit: maxLimit,
    },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(
      "Firestore query pesanan tanpa deadline gagal (" +
        res.status +
        "): " +
        res.rawText,
    );
  }
  var out = [];
  var rows = Array.isArray(res.data) ? res.data : [];
  for (var r = 0; r < rows.length; r++) {
    if (rows[r] && rows[r].document) {
      var docObj = fsFromDoc(rows[r].document);
      if (docObj && docObj.id) {
        out.push(docObj);
      }
    }
  }
  return out;
}

/**
 * Memperbarui field `tanggalDeadline` (+9 hari) secara batch (Fallback ke fsSetDoc jika batch gagal).
 */
function fsPatchPesananDeadlinesBatch(entries) {
  var list = Array.isArray(entries) ? entries : [];
  if (!list.length) return 0;
  var cfg = getFirebaseServiceConfig();
  var updated = 0;
  var ts = fsTimestamp();

  for (var start = 0; start < list.length; start += 200) {
    var chunk = list.slice(start, start + 200);
    var writes = [];
    for (var i = 0; i < chunk.length; i++) {
      var entry = chunk[i];
      if (!entry || !entry.id || !entry.tanggalDeadline) continue;
      writes.push({
        update: {
          name:
            "projects/" +
            cfg.projectId +
            "/databases/(default)/documents/pesanan/" +
            entry.id,
          fields: fsToFields({
            tanggalDeadline: entry.tanggalDeadline,
            updatedAt: ts,
          }),
        },
        updateMask: {
          fieldPaths: ["tanggalDeadline", "updatedAt"],
        },
      });
    }
    if (!writes.length) continue;

    var res = fsRequest("post", ":commit", { writes: writes });
    if (res.status >= 200 && res.status < 300) {
      updated += writes.length;
    } else {
      for (var j = 0; j < chunk.length; j++) {
        var fb = chunk[j];
        if (!fb || !fb.id || !fb.tanggalDeadline) continue;
        fsSetDoc(
          "pesanan/" + fb.id,
          { tanggalDeadline: fb.tanggalDeadline, updatedAt: ts },
          ["tanggalDeadline", "updatedAt"],
        );
        updated += 1;
      }
    }
  }
  return updated;
}

/* =====================================================================
 * ENGINE SINKRONISASI SHOPEE -> FIRESTORE (4-TIER AUTO-MATCH & PROFIT)
 * ===================================================================== */

function spNormalizeText(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[/\-_|.,()+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function spCleanName(str, maxLen) {
  var limit = maxLen || 150;
  var clean = String(str || "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length > limit) {
    clean = clean.slice(0, limit).trim();
  }
  return clean;
}

function spSplitVariantSegments(modelName) {
  var raw = spCleanName(modelName, 150);
  if (!raw) return [];
  var parts = raw
    .split(/[,;|]/)
    .map(function (p) {
      return p.replace(/\s+/g, " ").trim();
    })
    .filter(Boolean);

  var priorityRegex =
    /\b(sisi|logo|depan|belakang|lengan|polos|a3|a4|a5|a6|dada|punggung|full|design|desain|cetak|sablon|custom|gambar)\b/i;
  var prioritySegs = [];
  var otherSegs = [];
  for (var i = 0; i < parts.length; i++) {
    if (priorityRegex.test(parts[i])) {
      prioritySegs.push(parts[i]);
    } else {
      otherSegs.push(parts[i]);
    }
  }

  var candidates = [];
  var seen = {};
  function pushCand(val) {
    var k = spNormalizeText(val);
    if (k && !seen[k]) {
      seen[k] = true;
      candidates.push(val);
    }
  }
  for (var a = 0; a < prioritySegs.length; a++) pushCand(prioritySegs[a]);
  pushCand(raw);
  for (var b = 0; b < otherSegs.length; b++) pushCand(otherSegs[b]);
  return candidates;
}

function spInferSidesFromVariant(variantName) {
  var clean = spCleanName(variantName, 150);
  if (!clean) return ["Sisi 1"];

  var sisiNumMatch = clean.match(/(\d+)\s*sisi/i);
  if (sisiNumMatch) {
    var count = parseInt(sisiNumMatch[1], 10);
    if (count >= 1 && count <= 20) {
      var numSides = [];
      for (var i = 1; i <= count; i++) {
        numSides.push("Sisi " + i);
      }
      return numSides;
    }
  }

  var lower = spNormalizeText(clean);
  var dirDefs = [
    ["depan kanan", "Depan Kanan"],
    ["depan kiri", "Depan Kiri"],
    ["depan", "Depan"],
    ["belakang", "Belakang"],
    ["lengan kanan", "Lengan Kanan"],
    ["lengan kiri", "Lengan Kiri"],
    ["dada kanan", "Dada Kanan"],
    ["dada kiri", "Dada Kiri"],
    ["dada", "Dada"],
    ["punggung", "Punggung"],
  ];
  var matchedDirs = [];
  var coveredWords = {};
  for (var d = 0; d < dirDefs.length; d++) {
    var kw = dirDefs[d][0];
    if (lower.indexOf(kw) !== -1) {
      if (kw === "depan" && (coveredWords["depan kanan"] || coveredWords["depan kiri"])) continue;
      if (kw === "dada" && (coveredWords["dada kanan"] || coveredWords["dada kiri"])) continue;
      coveredWords[kw] = true;
      matchedDirs.push(dirDefs[d][1]);
    }
  }
  if (matchedDirs.length > 0 && (matchedDirs.length > 1 || lower.indexOf("+") !== -1 || lower.indexOf("&") !== -1 || lower.indexOf("dan") !== -1)) {
    return matchedDirs;
  }

  if (clean.indexOf("+") !== -1) {
    var plusParts = clean.split("+");
    var expanded = [];
    var seenExp = {};
    for (var p = 0; p < plusParts.length; p++) {
      var part = plusParts[p].replace(/\s+/g, " ").trim();
      if (!part) continue;
      var cntMatch = part.match(/^(\d+)\s+(.+)$/);
      if (cntMatch) {
        var n = parseInt(cntMatch[1], 10);
        var label = spCleanName(cntMatch[2], 60);
        if (n >= 2 && n <= 10 && label) {
          for (var c = 1; c <= n; c++) {
            var itemLabel = label + " " + c;
            if (!seenExp[itemLabel.toLowerCase()]) {
              seenExp[itemLabel.toLowerCase()] = true;
              expanded.push(itemLabel);
            }
          }
          continue;
        }
      }
      if (!seenExp[part.toLowerCase()]) {
        seenExp[part.toLowerCase()] = true;
        expanded.push(spCleanName(part, 80));
      }
    }
    if (expanded.length) return expanded.slice(0, 20);
  }

  return [clean];
}

function spMapShopeeStatusLabel(code) {
  var c = String(code || "").toUpperCase().trim();
  var map = {
    UNPAID: "Belum Bayar",
    READY_TO_SHIP: "Pesanan Belum Diproses",
    PROCESSED: "Telah Diproses",
    RETRY_SHIP: "Perlu Kirim Ulang",
    SHIPPED: "Dikirim",
    TO_CONFIRM_RECEIVE: "Menunggu Konfirmasi",
    COMPLETED: "Selesai",
    IN_CANCEL: "Pengajuan Batal",
    CANCELLED: "Dibatalkan",
    TO_RETURN: "Pengembalian",
  };
  return map[c] || c || "Shopee";
}

function spNormalizeExpedisiAlias(carrier) {
  var raw = spCleanName(carrier, 120);
  if (!raw) return "Shopee Express";
  var low = spNormalizeText(raw);
  if (low.indexOf("spx") !== -1 || low.indexOf("shopee xpress") !== -1 || low.indexOf("shopee express") !== -1) {
    return "SPX Express";
  }
  if (low.indexOf("j t") !== -1 || low.indexOf("j&t") !== -1 || low.indexOf("jnt") !== -1) {
    return "J&T Express";
  }
  if (low.indexOf("jne") !== -1) return "JNE";
  if (low.indexOf("sicepat") !== -1) return "SiCepat";
  if (low.indexOf("anteraja") !== -1) return "AnterAja";
  if (low.indexOf("id express") !== -1 || low === "ide") return "ID Express";
  if (low.indexOf("ninja") !== -1) return "Ninja Xpress";
  if (low.indexOf("gosend") !== -1 || low.indexOf("go send") !== -1) return "GoSend";
  if (low.indexOf("grab") !== -1) return "GrabExpress";
  if (low.indexOf("pos ") !== -1 || low === "pos") return "Pos Indonesia";
  return raw;
}

function spUniqueStrings(arr) {
  var out = [];
  var seen = {};
  for (var i = 0; i < (arr || []).length; i++) {
    var v = String(arr[i] || "").trim();
    if (v && !seen[v.toLowerCase()]) {
      seen[v.toLowerCase()] = true;
      out.push(v);
    }
  }
  return out;
}

function spNormalizeProdukTemplates(produk) {
  var rawTpls = Array.isArray(produk && produk.templateSisi)
    ? produk.templateSisi
    : [];
  var normGroups = spNormalizeVariantGroups(produk && produk.variantGroups);
  var activeSisiGroup = spFindActiveSisiGroup(normGroups);
  var productDenganSisi =
    normGroups.length > 0
      ? Boolean(activeSisiGroup)
      : produk && typeof produk.denganSisi === "boolean"
        ? produk.denganSisi
        : true;
  var out = [];
  for (var i = 0; i < rawTpls.length; i++) {
    var t = rawTpls[i] || {};
    var name = spCleanName(t.namaTemplate, 120);
    if (!name) continue;
    var rawSides = spUniqueStrings(Array.isArray(t.sisiList) ? t.sisiList : []);
    var tplDenganSisi = !productDenganSisi
      ? false
      : typeof t.denganSisi === "boolean"
        ? t.denganSisi
        : rawSides.length > 0;
    var sides = tplDenganSisi ? rawSides : [];
    var attrObj = {};
    if (t.variantAttributes && typeof t.variantAttributes === "object") {
      var aKeys = Object.keys(t.variantAttributes);
      for (var ak = 0; ak < aKeys.length; ak++) {
        var kName = String(aKeys[ak] || "").trim();
        var vName = String(t.variantAttributes[aKeys[ak]] || "").trim();
        if (kName && vName) attrObj[kName] = vName;
      }
    }
    var tierVals = [];
    if (Array.isArray(t.tierValues)) {
      for (var tv = 0; tv < t.tierValues.length; tv++) {
        var tvStr = String(t.tierValues[tv] || "").trim();
        if (tvStr) tierVals.push(tvStr);
      }
    }
    out.push({
      id: String(t.id || "").trim() || "tpl_" + (i + 1),
      namaTemplate: name,
      denganSisi: tplDenganSisi,
      sisiList: sides,
      imageUrl: String(t.imageUrl || "").trim(),
      variantAttributes: attrObj,
      tierValues: tierVals,
      modelSku: String(t.modelSku || "").trim(),
      price:
        t.price !== undefined && t.price !== null && t.price !== ""
          ? Math.max(0, Math.round(Number(t.price) || 0))
          : 0,
      promoPrice:
        t.promoPrice !== undefined && t.promoPrice !== null && t.promoPrice !== ""
          ? Math.max(0, Math.round(Number(t.promoPrice) || 0))
          : 0,
      stock:
        t.stock !== undefined && t.stock !== null && t.stock !== ""
          ? Math.max(0, Number(t.stock) || 0)
          : 0,
      hppPerPcs:
        t.hppPerPcs !== undefined && t.hppPerPcs !== null && t.hppPerPcs !== ""
          ? Math.max(0, Number(t.hppPerPcs) || 0)
          : null,
      shopeeModelIds: spUniqueStrings(t.shopeeModelIds || []),
      shopeeKeywords: spUniqueStrings(t.shopeeKeywords || []),
      autoCreatedFromShopee: Boolean(t.autoCreatedFromShopee),
    });
  }
  if (!out.length && productDenganSisi) {
    var fallbackSides = spUniqueStrings(
      Array.isArray(produk && produk.namaSisi) ? produk.namaSisi : [],
    );
    if (fallbackSides.length) {
      out.push({
        id: "tpl_legacy",
        namaTemplate: "Default",
        denganSisi: true,
        sisiList: fallbackSides,
        imageUrl: String((produk && produk.imageUrl) || "").trim(),
        variantAttributes: {},
        tierValues: [],
        modelSku: "",
        price: 0,
        stock: 0,
        hppPerPcs: null,
        shopeeModelIds: [],
        shopeeKeywords: [],
        autoCreatedFromShopee: false,
      });
    }
  }
  return out;
}

function spFlattenTemplateSides(templates) {
  var all = [];
  for (var i = 0; i < (templates || []).length; i++) {
    if (!templates[i] || templates[i].denganSisi === false) continue;
    all = all.concat(templates[i].sisiList || []);
  }
  return spUniqueStrings(all);
}

function spMatchProdukFromList(item, produkList) {
  var itemId = item && item.item_id ? String(item.item_id).trim() : "";
  var normTitle = spNormalizeText(item && item.item_name);

  if (itemId) {
    for (var i = 0; i < produkList.length; i++) {
      var ids = Array.isArray(produkList[i].shopeeItemIds)
        ? produkList[i].shopeeItemIds
        : [];
      for (var k = 0; k < ids.length; k++) {
        if (String(ids[k]).trim() === itemId) return produkList[i];
      }
    }
  }

  if (normTitle) {
    for (var j = 0; j < produkList.length; j++) {
      if (spNormalizeText(produkList[j].namaProduk) === normTitle) {
        return produkList[j];
      }
    }

    var bestProd = null;
    var bestScore = 0;
    for (var m = 0; m < produkList.length; m++) {
      var p = produkList[m];
      var candidates = [p.namaProduk].concat(
        Array.isArray(p.shopeeKeywords) ? p.shopeeKeywords : [],
      );
      for (var c = 0; c < candidates.length; c++) {
        var normCand = spNormalizeText(candidates[c]);
        if (normCand.length < 3) continue;
        if (
          normTitle.indexOf(normCand) !== -1 ||
          normCand.indexOf(normTitle) !== -1
        ) {
          var score = normCand.length;
          if (score > bestScore) {
            bestScore = score;
            bestProd = p;
          }
        }
      }
    }
    if (bestProd) return bestProd;
  }

  return null;
}

function spMatchTemplateFromProduk(produk, item) {
  var templates = spNormalizeProdukTemplates(produk);
  var modelId =
    item && item.model_id && Number(item.model_id) > 0
      ? String(item.model_id).trim()
      : "";
  var rawModel = spCleanName(item && item.model_name, 150);
  var normFull = spNormalizeText(rawModel);
  var rawTierVals = spSplitRawTierValues(rawModel);
  var rawTierKey = rawTierVals
    .map(function (v) {
      return spNormalizeText(v);
    })
    .filter(Boolean)
    .join(" | ");
  var segments = spSplitVariantSegments(rawModel);
  if (!segments.length) segments = ["Standar"];

  // Tier 1: Cocokkan berdasarkan shopeeModelIds (paling presisi)
  if (modelId) {
    for (var i = 0; i < templates.length; i++) {
      var mIds = templates[i].shopeeModelIds || [];
      for (var k = 0; k < mIds.length; k++) {
        if (String(mIds[k]).trim() === modelId) return templates[i];
      }
    }
  }

  // Tier 2: Cocokkan exact kombinasi lengkap (contoh: "1 LOGO ATAS, XL") atau exact tierValues
  if (normFull) {
    for (var f = 0; f < templates.length; f++) {
      if (spNormalizeText(templates[f].namaTemplate) === normFull) {
        return templates[f];
      }
    }
  }
  if (rawTierKey) {
    for (var tvIdx = 0; tvIdx < templates.length; tvIdx++) {
      var tplTiers = Array.isArray(templates[tvIdx].tierValues)
        ? templates[tvIdx].tierValues
        : [];
      if (!tplTiers.length) continue;
      var tplTierKey = tplTiers
        .map(function (v) {
          return spNormalizeText(v);
        })
        .filter(Boolean)
        .join(" | ");
      if (tplTierKey && tplTierKey === rawTierKey) {
        return templates[tvIdx];
      }
    }
  }

  // Tier 3: Cocokkan exact segmen varian
  for (var s = 0; s < segments.length; s++) {
    var normSeg = spNormalizeText(segments[s]);
    if (!normSeg) continue;
    for (var j = 0; j < templates.length; j++) {
      if (spNormalizeText(templates[j].namaTemplate) === normSeg) {
        return templates[j];
      }
    }
  }

  // Tier 4: Fallback keyword / substring / jumlah sisi
  var bestTpl = null;
  var bestScore = 0;
  var sideNumMatch = normFull.match(/\b(\d+)\s*sisi\b/);
  var targetSideNum = sideNumMatch ? parseInt(sideNumMatch[1], 10) : 0;

  for (var t = 0; t < templates.length; t++) {
    var tpl = templates[t];
    var keys = [tpl.namaTemplate].concat(tpl.shopeeKeywords || []);
    for (var x = 0; x < keys.length; x++) {
      var nk = spNormalizeText(keys[x]);
      if (nk.length < 2) continue;
      for (var y = 0; y < segments.length; y++) {
        var ns = spNormalizeText(segments[y]);
        if (!ns) continue;
        if (ns.indexOf(nk) !== -1 || nk.indexOf(ns) !== -1) {
          var score = Math.min(ns.length, nk.length) + 10;
          if (score > bestScore) {
            bestScore = score;
            bestTpl = tpl;
          }
        }
      }
    }
    if (
      !bestTpl &&
      targetSideNum > 0 &&
      tpl.sisiList &&
      tpl.sisiList.length === targetSideNum
    ) {
      bestTpl = tpl;
      bestScore = 5;
    }
  }

  return bestTpl;
}

function spSplitRawTierValues(modelName) {
  var raw = spCleanName(modelName, 150);
  if (!raw) return [];
  var parts = raw.split(/[,;|]/);
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var seg = parts[i].replace(/\s+/g, " ").trim();
    if (seg) out.push(seg);
  }
  return out;
}

function spResolveVariantAttributes(tpl, prod, rawModelName, tierVals) {
  var attrs = {};
  if (tpl && tpl.variantAttributes && typeof tpl.variantAttributes === "object") {
    var keys = Object.keys(tpl.variantAttributes);
    for (var i = 0; i < keys.length; i++) {
      var k = String(keys[i] || "").trim();
      var v = String(tpl.variantAttributes[keys[i]] || "").trim();
      if (k && v) attrs[k] = v;
    }
  }
  if (Object.keys(attrs).length > 0) {
    return attrs;
  }

  var vals =
    Array.isArray(tierVals) && tierVals.length
      ? tierVals
      : spSplitRawTierValues(rawModelName);
  var groups =
    prod && Array.isArray(prod.variantGroups) ? prod.variantGroups : [];
  if (groups.length && vals.length) {
    var limit = Math.min(groups.length, vals.length);
    for (var g = 0; g < limit; g++) {
      var grp = groups[g] || {};
      var gName = spCleanName(grp.name || "", 80);
      var gVal = String(vals[g] || "").trim();
      if (gName && gVal) {
        attrs[gName] = gVal;
      }
    }
  }
  return attrs;
}

function spBuildOrderSearchIndexFields(orderData) {
  var data = orderData || {};
  var buyerName = String(data.namaPemesan || "").trim();
  var namaPemesanLower = buyerName.toLowerCase();

  var items = Array.isArray(data.produkItems) ? data.produkItems : [];
  var produkNames = [];
  var seenProd = {};
  var kategoriNames = [];
  var seenKat = {};

  var sourceTexts = [
    buyerName,
    data.shopeeOrderSn,
    data.shopeeBuyerUsername,
  ];

  for (var i = 0; i < items.length; i++) {
    var it = items[i] || {};
    var pName = String(it.namaProduk || "").trim();
    if (pName && !seenProd[pName]) {
      seenProd[pName] = true;
      produkNames.push(pName);
    }
    var kName = String(it.namaKategori || "").trim();
    if (kName && !seenKat[kName]) {
      seenKat[kName] = true;
      kategoriNames.push(kName);
    }
    sourceTexts.push(
      pName,
      it.modelSku,
      it.shopeeModelName,
      it.namaTemplateSisi,
      kName,
    );
    if (Array.isArray(it.namaSisi)) {
      for (var s = 0; s < it.namaSisi.length; s++) {
        sourceTexts.push(it.namaSisi[s]);
      }
    }
    if (it.variantAttributes && typeof it.variantAttributes === "object") {
      var attrKeys = Object.keys(it.variantAttributes);
      for (var ak = 0; ak < attrKeys.length; ak++) {
        sourceTexts.push(it.variantAttributes[attrKeys[ak]]);
      }
    }
  }

  sourceTexts.push(
    data.namaExpedisi,
    data.namaAsalPesanan,
    data.namaStatusShopee,
    data.catatan,
  );

  var words = [];
  var seenWords = {};
  for (var t = 0; t < sourceTexts.length; t++) {
    var rawStr = String(sourceTexts[t] || "").toLowerCase().trim();
    if (!rawStr) continue;
    var parts = rawStr.split(/[^a-z0-9]+/);
    for (var p = 0; p < parts.length; p++) {
      var w = parts[p];
      if (w.length >= 2 && !seenWords[w]) {
        seenWords[w] = true;
        words.push(w);
      }
    }
  }

  var searchTokens = [];
  var seenTokens = {};
  function addToken(tok) {
    if (!tok || tok.length < 2 || seenTokens[tok] || searchTokens.length >= 60) {
      return;
    }
    seenTokens[tok] = true;
    searchTokens.push(tok);
  }

  for (var wIdx = 0; wIdx < words.length && searchTokens.length < 60; wIdx++) {
    addToken(words[wIdx]);
  }
  for (var pIdx = 0; pIdx < words.length && searchTokens.length < 60; pIdx++) {
    var word = words[pIdx];
    var maxLen = Math.min(word.length, 12);
    for (var len = 2; len <= maxLen && searchTokens.length < 60; len++) {
      addToken(word.slice(0, len));
    }
  }

  return {
    namaPemesanLower: namaPemesanLower,
    produkNames: produkNames,
    kategoriNames: kategoriNames,
    searchTokens: searchTokens,
  };
}

function spResolveOrCreateMasterProdukAndTemplate(item, masterCache, stats) {
  var itemId = item && item.item_id ? String(item.item_id).trim() : "";
  var modelId =
    item && item.model_id && Number(item.model_id) > 0
      ? String(item.model_id).trim()
      : "";
  var rawModelName = String((item && item.model_name) || "").trim();
  var fullModelName = spCleanName(rawModelName, 120);
  var segs = spSplitVariantSegments(rawModelName);
  var preferredTplName =
    fullModelName || (segs.length ? spCleanName(segs[0], 120) : "Standar");
  if (!preferredTplName) preferredTplName = "Standar";
  var inferSeed = segs.length ? segs[0] : preferredTplName;

  var itemImgUrl = spNormalizeImageUrl(
    (item && item.image_info && item.image_info.image_url) || "",
  );
  var itemImages = spNormalizeImagesArray([], itemImgUrl);
  var itemModelSku = String(
    (item && (item.model_sku || item.item_sku)) || "",
  ).trim();
  var itemPrice = Math.max(
    0,
    Math.round(
      Number(
        (item && (item.model_discounted_price || item.model_original_price)) ||
          0,
      ),
    ),
  );
  var itemTierValues = spSplitRawTierValues(rawModelName);

  var produk = spMatchProdukFromList(item, masterCache.produkList);
  if (!produk) {
    var newProdName = spCleanName(
      (item && item.item_name) || "Produk Shopee " + (itemId || "Baru"),
      150,
    );
    var initSides = spInferSidesFromVariant(inferSeed);
    var initDenganSisi = initSides.length > 0;
    var initVariantGroups = [];
    var initVariantAttrs = {};
    if (itemTierValues.length > 1) {
      for (var tv = 0; tv < itemTierValues.length; tv++) {
        var gName = "Varian " + (tv + 1);
        var optVal = spCleanName(itemTierValues[tv], 80);
        if (!optVal) continue;
        var isFirstGrp = initVariantGroups.length === 0;
        initVariantGroups.push({
          id: "vg_" + (initVariantGroups.length + 1),
          name: gName,
          denganSisi: isFirstGrp ? initDenganSisi : false,
          options: [
            {
              label: optVal,
              imageUrl: isFirstGrp ? itemImgUrl : "",
              sisiList: isFirstGrp && initDenganSisi ? initSides.slice() : [],
            },
          ],
        });
        initVariantAttrs[gName] = optVal;
      }
    }
    if (!initVariantGroups.length) {
      initVariantGroups.push({
        id: "vg_1",
        name: "Varian",
        denganSisi: initDenganSisi,
        options: [
          {
            label: spCleanName(preferredTplName, 80),
            imageUrl: itemImgUrl,
            sisiList: initDenganSisi ? initSides.slice() : [],
          },
        ],
      });
      initVariantAttrs["Varian"] = spCleanName(preferredTplName, 80);
    }

    var initTpl = {
      id: "tpl_sp_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      namaTemplate: preferredTplName,
      denganSisi: initDenganSisi,
      sisiList: initSides,
      imageUrl: itemImgUrl,
      variantAttributes: initVariantAttrs,
      tierValues: itemTierValues.length ? itemTierValues : [preferredTplName],
      modelSku: itemModelSku,
      price: itemPrice,
      stock: 0,
      hppPerPcs: null,
      shopeeModelIds: modelId ? [modelId] : [],
      shopeeKeywords: [],
      autoCreatedFromShopee: true,
    };
    var createdProd = fsCreateDoc("master_produk", {
      namaProduk: newProdName,
      kategoriId: "",
      namaKategori: "",
      hppDefault: 0,
      denganSisi: initDenganSisi,
      imageUrl: itemImgUrl,
      images: itemImages,
      variantGroups: initVariantGroups,
      shopeeItemIds: itemId ? [itemId] : [],
      shopeeKeywords: [],
      autoCreatedFromShopee: true,
      templateSisi: [initTpl],
      namaSisi: initTpl.sisiList,
      createdAt: fsTimestamp(),
      updatedAt: fsTimestamp(),
    });
    masterCache.produkList.unshift(createdProd);
    stats.mastersCreated += 1;
    stats.templatesCreated += 1;
    return { produk: createdProd, template: initTpl };
  }

  var existingNormGroups = spNormalizeVariantGroups(produk.variantGroups);
  var activeSisiGrp = spFindActiveSisiGroup(existingNormGroups);
  var prodDenganSisi =
    existingNormGroups.length > 0
      ? Boolean(activeSisiGrp)
      : typeof produk.denganSisi === "boolean"
        ? produk.denganSisi
        : true;
  var templates = spNormalizeProdukTemplates(produk);
  var matchedTpl = spMatchTemplateFromProduk(produk, item);
  var prodDirty = false;
  var nextItemIds = spUniqueStrings(produk.shopeeItemIds || []);
  if (itemId && nextItemIds.indexOf(itemId) === -1) {
    nextItemIds.push(itemId);
    prodDirty = true;
  }

  var nextProdImageUrl = String(produk.imageUrl || "").trim();
  var nextProdImages = spNormalizeImagesArray(
    Array.isArray(produk.images) ? produk.images : [],
    nextProdImageUrl,
  );
  var prodImageDirty = false;
  if (!nextProdImageUrl && itemImgUrl) {
    nextProdImageUrl = itemImgUrl;
    nextProdImages = spNormalizeImagesArray(nextProdImages, itemImgUrl);
    prodImageDirty = true;
    prodDirty = true;
  }

  if (!matchedTpl) {
    var safeTplName = preferredTplName;
    var existingNames = {};
    for (var e = 0; e < templates.length; e++) {
      existingNames[templates[e].namaTemplate.toLowerCase()] = true;
    }
    if (existingNames[safeTplName.toLowerCase()]) {
      safeTplName = spCleanName(
        safeTplName + " (" + (modelId || "Shopee") + ")",
        120,
      );
    }
    var newTplAttrs = spResolveVariantAttributes(
      null,
      produk,
      rawModelName,
      itemTierValues,
    );
    var newSides = [];
    var newTplDenganSisi = false;
    if (existingNormGroups.length > 0) {
      var vgSideRes = spResolveSidesFromVariantGroups(
        existingNormGroups,
        newTplAttrs,
        itemTierValues,
        rawModelName || safeTplName,
      );
      if (vgSideRes.hasActiveGroup && vgSideRes.sisiList.length > 0) {
        newSides = vgSideRes.sisiList.slice();
        newTplDenganSisi = true;
      }
    } else if (prodDenganSisi) {
      newSides = spInferSidesFromVariant(inferSeed);
      newTplDenganSisi = newSides.length > 0;
    }
    var newTpl = {
      id: "tpl_sp_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      namaTemplate: safeTplName,
      denganSisi: newTplDenganSisi,
      sisiList: newSides,
      imageUrl: itemImgUrl || nextProdImageUrl,
      variantAttributes: newTplAttrs,
      tierValues: itemTierValues,
      modelSku: itemModelSku,
      price: itemPrice,
      stock: 0,
      hppPerPcs: null,
      shopeeModelIds: modelId ? [modelId] : [],
      shopeeKeywords: [],
      autoCreatedFromShopee: true,
    };
    var candidateTpls = templates.concat([newTpl]);
    var candidateSides =
      existingNormGroups.length > 0
        ? spFlattenVariantGroupAndTemplateSides(existingNormGroups, candidateTpls)
        : spFlattenTemplateSides(candidateTpls);

    if (
      candidateTpls.length <= MAX_SHOPEE_TEMPLATES &&
      candidateSides.length <= MAX_SHOPEE_TEMPLATES
    ) {
      var prodUpdatePayload = {
        shopeeItemIds: nextItemIds,
        templateSisi: candidateTpls,
        namaSisi: candidateSides,
        updatedAt: fsTimestamp(),
      };
      var prodUpdateMask = [
        "shopeeItemIds",
        "templateSisi",
        "namaSisi",
        "updatedAt",
      ];
      if (prodImageDirty) {
        prodUpdatePayload.imageUrl = nextProdImageUrl;
        prodUpdatePayload.images = nextProdImages;
        prodUpdateMask.push("imageUrl", "images");
      }
      fsSetDoc("master_produk/" + produk.id, prodUpdatePayload, prodUpdateMask);
      produk.shopeeItemIds = nextItemIds;
      produk.templateSisi = candidateTpls;
      produk.namaSisi = candidateSides;
      if (prodImageDirty) {
        produk.imageUrl = nextProdImageUrl;
        produk.images = nextProdImages;
      }
      stats.templatesCreated += 1;
      return { produk: produk, template: newTpl };
    }

    var overflowName = spCleanName(produk.namaProduk + " - " + safeTplName, 150);
    var overflowProd = fsCreateDoc("master_produk", {
      namaProduk: overflowName,
      kategoriId: produk.kategoriId || "",
      namaKategori: produk.namaKategori || "",
      hppDefault: Number(produk.hppDefault) || 0,
      denganSisi: prodDenganSisi,
      imageUrl: itemImgUrl || nextProdImageUrl,
      images: spNormalizeImagesArray(nextProdImages, itemImgUrl),
      variantGroups: existingNormGroups,
      shopeeItemIds: itemId ? [itemId] : [],
      shopeeKeywords: [],
      autoCreatedFromShopee: true,
      templateSisi: [newTpl],
      namaSisi: newTpl.sisiList,
      createdAt: fsTimestamp(),
      updatedAt: fsTimestamp(),
    });
    masterCache.produkList.unshift(overflowProd);
    stats.mastersCreated += 1;
    stats.templatesCreated += 1;
    return { produk: overflowProd, template: newTpl };
  }

  if (modelId && matchedTpl.shopeeModelIds.indexOf(modelId) === -1) {
    matchedTpl.shopeeModelIds.push(modelId);
    prodDirty = true;
  }
  if (!matchedTpl.imageUrl && itemImgUrl) {
    matchedTpl.imageUrl = itemImgUrl;
    prodDirty = true;
  }
  if (!matchedTpl.modelSku && itemModelSku) {
    matchedTpl.modelSku = itemModelSku;
    prodDirty = true;
  }
  if ((!matchedTpl.tierValues || !matchedTpl.tierValues.length) && itemTierValues.length) {
    matchedTpl.tierValues = itemTierValues;
    prodDirty = true;
  }
  if (
    !matchedTpl.variantAttributes ||
    Object.keys(matchedTpl.variantAttributes).length === 0
  ) {
    var filledAttrs = spResolveVariantAttributes(
      null,
      produk,
      rawModelName,
      matchedTpl.tierValues && matchedTpl.tierValues.length
        ? matchedTpl.tierValues
        : itemTierValues,
    );
    if (Object.keys(filledAttrs).length > 0) {
      matchedTpl.variantAttributes = filledAttrs;
      prodDirty = true;
    }
  }
  if (!matchedTpl.price && itemPrice > 0) {
    matchedTpl.price = itemPrice;
    prodDirty = true;
  }

  if (prodDirty) {
    var updatedTpls = templates.map(function (t) {
      return t.id === matchedTpl.id ? matchedTpl : t;
    });
    var patchProdPayload = {
      shopeeItemIds: nextItemIds,
      templateSisi: updatedTpls,
      updatedAt: fsTimestamp(),
    };
    var patchProdMask = ["shopeeItemIds", "templateSisi", "updatedAt"];
    if (prodImageDirty) {
      patchProdPayload.imageUrl = nextProdImageUrl;
      patchProdPayload.images = nextProdImages;
      patchProdMask.push("imageUrl", "images");
    }
    fsSetDoc("master_produk/" + produk.id, patchProdPayload, patchProdMask);
    produk.shopeeItemIds = nextItemIds;
    produk.templateSisi = updatedTpls;
    if (prodImageDirty) {
      produk.imageUrl = nextProdImageUrl;
      produk.images = nextProdImages;
    }
  }

  return { produk: produk, template: matchedTpl };
}

function spResolveOrCreateAsalShopee(masterCache, stats) {
  for (var i = 0; i < masterCache.asalList.length; i++) {
    if (spNormalizeText(masterCache.asalList[i].namaAsal) === "shopee") {
      return masterCache.asalList[i];
    }
  }
  var created = fsCreateDoc("master_asal_pesanan", {
    namaAsal: "Shopee",
    createdAt: fsTimestamp(),
    updatedAt: fsTimestamp(),
  });
  masterCache.asalList.unshift(created);
  stats.mastersCreated += 1;
  return created;
}

function spResolveOrCreateExpedisi(carrier, masterCache, stats) {
  var targetName = spNormalizeExpedisiAlias(carrier);
  var normTarget = spNormalizeText(targetName);
  for (var i = 0; i < masterCache.expedisiList.length; i++) {
    var exp = masterCache.expedisiList[i];
    var normExp = spNormalizeText(exp.namaExpedisi);
    if (normExp === normTarget || normExp.indexOf(normTarget) !== -1 || normTarget.indexOf(normExp) !== -1) {
      return exp;
    }
  }
  var created = fsCreateDoc("master_expedisi", {
    namaExpedisi: targetName,
    createdAt: fsTimestamp(),
    updatedAt: fsTimestamp(),
  });
  masterCache.expedisiList.unshift(created);
  stats.mastersCreated += 1;
  return created;
}

function spResolveOrCreateStatusShopee(shopeeStatusCode, masterCache, stats) {
  var label = spMapShopeeStatusLabel(shopeeStatusCode);
  var normLabel = spNormalizeText(label);
  for (var i = 0; i < masterCache.statusShopeeList.length; i++) {
    if (spNormalizeText(masterCache.statusShopeeList[i].namaStatus) === normLabel) {
      return masterCache.statusShopeeList[i];
    }
  }
  var created = fsCreateDoc("master_status_shopee", {
    namaStatus: label,
    createdAt: fsTimestamp(),
    updatedAt: fsTimestamp(),
  });
  masterCache.statusShopeeList.unshift(created);
  stats.mastersCreated += 1;
  return created;
}

function spCalculateFinancialAndProfit(order, escrowRaw, resolvedItems, existingBiayaTambahan) {
  var status = String((order && order.order_status) || "").toUpperCase();
  var biayaTambahan = Math.max(0, Number(existingBiayaTambahan) || 0);

  if (status === "CANCELLED") {
    return {
      shopeeFinancial: {
        currency: String((order && order.currency) || "IDR"),
        escrowStatus: "cancelled",
        grossSales: 0,
        originalPrice: 0,
        sellerDiscount: 0,
        voucherFromSeller: 0,
        commissionFee: 0,
        serviceFee: 0,
        sellerTransactionFee: 0,
        orderProcessingFee: 0,
        amsCommissionFee: 0,
        shippingAdjustment: 0,
        otherShopeeFees: 0,
        totalShopeeDeductions: 0,
        escrowAmount: 0,
      },
      profitSummary: {
        pendapatanBersihShopee: 0,
        totalHpp: 0,
        biayaTambahan: 0,
        totalProfit: 0,
        marginPercent: 0,
        hasMissingHpp: false,
      },
    };
  }

  var totalHpp = 0;
  var hasMissingHpp = false;
  for (var i = 0; i < resolvedItems.length; i++) {
    var it = resolvedItems[i];
    var qty = Math.max(0, Number(it.jumlahProduk) || 0);
    var hpp = Math.max(0, Number(it.hppPerPcs) || 0);
    if (hpp <= 0) hasMissingHpp = true;
    totalHpp += qty * hpp;
  }
  totalHpp = Math.round(totalHpp);

  var inc = escrowRaw && escrowRaw.order_income ? escrowRaw.order_income : null;
  var totalOrderAmount = Number((order && order.total_amount) || 0);

  var shopeeFinancial;
  if (!inc) {
    shopeeFinancial = {
      currency: String((order && order.currency) || "IDR"),
      escrowStatus: "unavailable",
      grossSales: Math.round(totalOrderAmount),
      originalPrice: Math.round(totalOrderAmount),
      sellerDiscount: 0,
      voucherFromSeller: 0,
      commissionFee: 0,
      serviceFee: 0,
      sellerTransactionFee: 0,
      orderProcessingFee: 0,
      amsCommissionFee: 0,
      shippingAdjustment: 0,
      otherShopeeFees: 0,
      totalShopeeDeductions: 0,
      escrowAmount: Math.round(totalOrderAmount),
    };
  } else {
    var originalPrice = Math.round(
      Number(inc.original_price || inc.cost_of_goods_sold || totalOrderAmount || 0),
    );
    var sellerDiscount = Math.round(Math.abs(Number(inc.seller_discount || 0)));
    var grossSales = Math.round(
      Number(
        inc.cost_of_goods_sold !== undefined && inc.cost_of_goods_sold !== null
          ? inc.cost_of_goods_sold
          : originalPrice - sellerDiscount || totalOrderAmount || 0,
      ),
    );
    var voucherFromSeller = Math.round(Math.abs(Number(inc.voucher_from_seller || 0)));
    var commissionFee = Math.round(Math.abs(Number(inc.commission_fee || 0)));
    var serviceFee = Math.round(Math.abs(Number(inc.service_fee || 0)));
    var sellerTransactionFee = Math.round(Math.abs(Number(inc.seller_transaction_fee || 0)));
    var orderProcessingFee = Math.round(
      Math.abs(Number(inc.seller_order_processing_fee || inc.order_processing_fee || 0)),
    );
    var amsCommissionFee = Math.round(
      Math.abs(Number(inc.order_ams_commission_fee || 0)),
    );

    var rawFinalShip = Number(inc.final_shipping_fee || 0);
    var reverseShip = Math.abs(Number(inc.reverse_shipping_fee || 0));
    var returnShip = Math.abs(Number(inc.final_return_to_seller_shipping_fee || 0));
    var shippingAdjustment = Math.round(
      (rawFinalShip < 0 ? Math.abs(rawFinalShip) : 0) + reverseShip + returnShip,
    );

    var rawEscrow =
      inc.escrow_amount_after_adjustment !== undefined &&
      inc.escrow_amount_after_adjustment !== null
        ? Number(inc.escrow_amount_after_adjustment)
        : Number(inc.escrow_amount || 0);
    var escrowAmount = Math.round(rawEscrow);
    var totalShopeeDeductions = Math.max(0, Math.round(grossSales - escrowAmount));
    var knownFees =
      voucherFromSeller +
      commissionFee +
      serviceFee +
      sellerTransactionFee +
      orderProcessingFee +
      amsCommissionFee +
      shippingAdjustment;
    var otherShopeeFees = Math.round(totalShopeeDeductions - knownFees);

    shopeeFinancial = {
      currency: String((order && order.currency) || "IDR"),
      escrowStatus: status === "COMPLETED" ? "final" : "estimated",
      grossSales: grossSales,
      originalPrice: originalPrice,
      sellerDiscount: sellerDiscount,
      voucherFromSeller: voucherFromSeller,
      commissionFee: commissionFee,
      serviceFee: serviceFee,
      sellerTransactionFee: sellerTransactionFee,
      orderProcessingFee: orderProcessingFee,
      amsCommissionFee: amsCommissionFee,
      shippingAdjustment: shippingAdjustment,
      otherShopeeFees: otherShopeeFees,
      totalShopeeDeductions: totalShopeeDeductions,
      escrowAmount: escrowAmount,
    };
  }

  var pendapatanBersih = shopeeFinancial.escrowAmount;
  var totalProfit = Math.round(pendapatanBersih - totalHpp - biayaTambahan);
  var marginPercent =
    shopeeFinancial.grossSales > 0
      ? Math.round((totalProfit / shopeeFinancial.grossSales) * 1000) / 10
      : 0;

  return {
    shopeeFinancial: shopeeFinancial,
    profitSummary: {
      pendapatanBersihShopee: pendapatanBersih,
      totalHpp: totalHpp,
      biayaTambahan: biayaTambahan,
      totalProfit: totalProfit,
      marginPercent: marginPercent,
      hasMissingHpp: hasMissingHpp,
    },
  };
}

function spFormatYmdJakarta(unixSec) {
  if (!unixSec) return "";
  return Utilities.formatDate(
    new Date(Number(unixSec) * 1000),
    "Asia/Jakarta",
    "yyyy-MM-dd",
  );
}

function spExtractFirstOrderSec(docOrOrder, fallbackSec) {
  var obj = docOrOrder && typeof docOrOrder === "object" ? docOrOrder : {};
  var cTime = Number(obj.create_time || obj.shopeeCreateTime || 0);
  if (isFinite(cTime) && cTime > 0) {
    return Math.floor(cTime);
  }
  if (obj.createdAt) {
    var ms = 0;
    if (typeof obj.createdAt === "string") {
      var parsedMs = Date.parse(obj.createdAt);
      if (!isNaN(parsedMs) && parsedMs > 0) ms = parsedMs;
    } else if (typeof obj.createdAt === "number" && obj.createdAt > 0) {
      ms = obj.createdAt;
    } else if (typeof obj.createdAt.toMillis === "function") {
      ms = obj.createdAt.toMillis();
    } else if (obj.createdAt instanceof Date) {
      ms = obj.createdAt.getTime();
    }
    if (ms > 0) {
      return Math.floor(ms / 1000);
    }
  }
  var tm = String(obj.tanggalMulai || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(tm)) {
    var tmMs = Date.parse(tm + "T00:00:00+07:00");
    if (!isNaN(tmMs) && tmMs > 0) {
      return Math.floor(tmMs / 1000);
    }
  }
  return Math.floor(Number(fallbackSec) || Date.now() / 1000);
}

function spNormalizeDeadlineHari(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  var n = parseInt(raw, 10);
  if (!isFinite(n) || n < 1) return null;
  return Math.min(365, n);
}

function spIsShopeeShippedOrClosed(doc) {
  if (!doc || typeof doc !== "object") return false;
  var code = String(doc.shopeeOrderStatus || "").toUpperCase().trim();
  if (
    code === "SHIPPED" ||
    code === "TO_CONFIRM_RECEIVE" ||
    code === "COMPLETED" ||
    code === "CANCELLED" ||
    code === "IN_CANCEL" ||
    code === "TO_RETURN"
  ) {
    return true;
  }
  var lbl = String(doc.namaStatusShopee || "").toLowerCase().trim();
  return (
    lbl === "dikirim" ||
    lbl === "menunggu konfirmasi" ||
    lbl === "selesai" ||
    lbl === "dibatalkan" ||
    lbl === "pengajuan batal" ||
    lbl === "pengembalian"
  );
}

function spResolveOrderDeadlineDays(orderOrItems, kategoriList, defaultDays) {
  var fallback = Number(defaultDays) > 0 ? Number(defaultDays) : 7;
  var kats = Array.isArray(kategoriList) ? kategoriList : [];
  if (!kats.length || !orderOrItems) return fallback;

  var byId = {};
  var byName = {};
  for (var i = 0; i < kats.length; i++) {
    var k = kats[i];
    if (!k) continue;
    var dh = spNormalizeDeadlineHari(k.deadlineHari);
    if (!dh) continue;
    if (k.id) byId[String(k.id).trim()] = dh;
    if (k.namaKategori) byName[String(k.namaKategori).trim().toLowerCase()] = dh;
  }

  var items = Array.isArray(orderOrItems)
    ? orderOrItems
    : Array.isArray(orderOrItems.produkItems)
      ? orderOrItems.produkItems
      : [];
  var matchedDays = [];

  for (var j = 0; j < items.length; j++) {
    var it = items[j];
    if (!it) continue;
    var kid = it.kategoriId ? String(it.kategoriId).trim() : "";
    var kname = it.namaKategori ? String(it.namaKategori).trim().toLowerCase() : "";
    if (kid && byId[kid]) {
      matchedDays.push(byId[kid]);
    } else if (kname && byName[kname]) {
      matchedDays.push(byName[kname]);
    }
  }

  if (
    !matchedDays.length &&
    !Array.isArray(orderOrItems) &&
    typeof orderOrItems === "object"
  ) {
    var topKid = orderOrItems.kategoriId
      ? String(orderOrItems.kategoriId).trim()
      : "";
    var topKat = orderOrItems.namaKategori
      ? String(orderOrItems.namaKategori).trim()
      : "";
    if (topKid && byId[topKid]) {
      matchedDays.push(byId[topKid]);
    } else if (topKat) {
      var parts = topKat.split(",");
      for (var p = 0; p < parts.length; p++) {
        var clean = String(parts[p] || "").trim().toLowerCase();
        if (clean && byName[clean]) matchedDays.push(byName[clean]);
      }
    }
  }

  if (!matchedDays.length) return fallback;
  return Math.min.apply(null, matchedDays);
}

function spComputeDeadlineAfterDaysYmd(docOrOrder, fallbackSec, days) {
  var addDays = Number(days) > 0 ? Number(days) : 7;
  var baseSec = spExtractFirstOrderSec(docOrOrder, fallbackSec);
  return spFormatYmdJakarta(baseSec + addDays * 86400);
}

function spBuildOrderSideProgress(namaSisi) {
  var map = {};
  for (var i = 0; i < (namaSisi || []).length; i++) {
    map[namaSisi[i]] = 0;
  }
  return map;
}

function spBuildFlattenedSides(cleanItems) {
  if (cleanItems.length <= 1) {
    return cleanItems.length === 1 ? cleanItems[0].namaSisi.slice() : [];
  }
  var counts = {};
  for (var i = 0; i < cleanItems.length; i++) {
    var k = String(cleanItems[i].namaProduk || "").trim().toLowerCase();
    if (k) counts[k] = (counts[k] || 0) + 1;
  }
  var out = [];
  for (var j = 0; j < cleanItems.length; j++) {
    var it = cleanItems[j];
    var baseName = String(it.namaProduk || "").trim() || "Produk #" + (j + 1);
    var prefix =
      (counts[baseName.toLowerCase()] || 0) > 1
        ? baseName + " #" + (j + 1)
        : baseName;
    for (var s = 0; s < (it.namaSisi || []).length; s++) {
      out.push(prefix + " — " + it.namaSisi[s]);
    }
  }
  return out;
}

/**
 * Sinkronisasi pesanan Shopee ke Firestore menggunakan Service Account (bisa dipanggil Trigger 24/7 maupun Web App).
 * - Pesanan baru: HANYA menarik status "Perlu Dikirim" (`READY_TO_SHIP`, `PROCESSED`).
 * - Pesanan terlacak di Firestore yang masih berstatus `READY_TO_SHIP`/`PROCESSED`:
 *   memantau perubahan status di Shopee (mis. `PROCESSED`/`SHIPPED`/`COMPLETED`/`CANCELLED`)
 *   dan HANYA memperbarui field status & finansial Shopee (TIDAK PERNAH menyentuh statusSelesai Operasional).
 */
function syncShopeeOrdersToFirestore(options) {
  var opts = options || {};
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return {
      skipped: true,
      reason: "sync_in_progress",
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      mastersCreated: 0,
      templatesCreated: 0,
      totalFetched: 0,
      trackedCheckedCount: 0,
    };
  }

  try {
    var shopeeCfgDoc = fsGetDoc("app_settings/shopee_config") || {};
    var syncStateDoc = fsGetDoc("app_settings/shopee_sync_state") || {};

    var autoSetDeadline =
      opts.autoSetDeadlineFromShipByDate !== undefined
        ? Boolean(opts.autoSetDeadlineFromShipByDate)
        : Boolean(shopeeCfgDoc.autoSetDeadlineFromShipByDate);
    var daysBack = Math.min(
      15,
      Math.max(1, Number(opts.daysBack || shopeeCfgDoc.syncDaysBack) || 7),
    );

    var nowSec = Math.floor(Date.now() / 1000);
    var lastSyncTimeSec = Number(syncStateDoc.lastSyncTimeSec) || 0;
    var sourceStr = String(opts.source || "manual");
    var isBackgroundPoll =
      sourceStr === "auto_poll" || sourceStr === "gas_trigger";
    var useAllTime =
      opts.allTime !== undefined
        ? Boolean(opts.allTime)
        : Boolean(opts.fullSync || !isBackgroundPoll || !lastSyncTimeSec);

    var timeFrom;
    if (useAllTime) {
      timeFrom = nowSec - daysBack * 24 * 60 * 60;
    } else if (!opts.fullSync && !opts.daysBack && lastSyncTimeSec > 0) {
      timeFrom = Math.max(nowSec - 15 * 24 * 60 * 60 + 60, lastSyncTimeSec - 300);
    } else {
      timeFrom = nowSec - daysBack * 24 * 60 * 60;
    }

    // Aturan Req #1: Pesanan baru HANYA ditarik dari status "Perlu Dikirim" (READY_TO_SHIP, PROCESSED).
    var targetStatuses = SHOPEE_PERLU_DIKIRIM_STATUSES.slice();

    var fetched = fetchShopeeOrdersWithEscrow({
      allTime: useAllTime,
      maxLookbackDays: opts.maxLookbackDays,
      timeRangeField: useAllTime ? "create_time" : "update_time",
      timeFrom: timeFrom,
      timeTo: nowSec,
      orderStatuses: targetStatuses,
      pageSize: useAllTime ? 100 : 50,
      maxPages: useAllTime ? 20 : 5,
      includeEscrow: true,
    });

    var orders = fetched.orders || [];
    var escrowMap = fetched.escrowMap || {};
    var stats = {
      createdCount: 0,
      updatedCount: 0,
      deadlineUpdatedCount: 0,
      skippedCount: 0,
      mastersCreated: 0,
      templatesCreated: 0,
      totalFetched: orders.length,
      trackedCheckedCount: 0,
      syncedAt: new Date().toISOString(),
    };

    var freshOrderBySn = {};
    var fetchedSns = [];
    for (var fi = 0; fi < orders.length; fi++) {
      var fOrd = orders[fi];
      var fSn = fOrd && fOrd.order_sn ? String(fOrd.order_sn).trim() : "";
      if (fSn && !freshOrderBySn[fSn]) {
        freshOrderBySn[fSn] = fOrd;
        fetchedSns.push(fSn);
      }
    }

    // 1. Cari seluruh pesanan Shopee non-terminal terlacak di Firestore
    // (READY_TO_SHIP, PROCESSED, RETRY_SHIP, SHIPPED, TO_CONFIRM_RECEIVE, IN_CANCEL)
    // agar pesanan Dikirim otomatis berpindah ke Selesai / Dibatalkan / Pengembalian.
    var trackedOrders = fsFindTrackedPendingShopeeOrders(500);
    var trackedBySn = {};
    for (var ti = 0; ti < trackedOrders.length; ti++) {
      var tDoc = trackedOrders[ti];
      var tSn = tDoc && tDoc.shopeeOrderSn ? String(tDoc.shopeeOrderSn).trim() : "";
      if (tSn) {
        trackedBySn[tSn] = tDoc;
      }
    }
    stats.trackedCheckedCount = trackedOrders.length;

    // 2. Cek eksistensi pesanan baru (lewati lookup ulang untuk SN yang sudah ada di trackedBySn)
    var lookupSns = [];
    for (var ls = 0; ls < fetchedSns.length; ls++) {
      if (!trackedBySn[fetchedSns[ls]]) {
        lookupSns.push(fetchedSns[ls]);
      }
    }
    var existingMap = lookupSns.length ? fsFindPesananByShopeeSns(lookupSns) : {};
    var trackedSnKeys = Object.keys(trackedBySn);
    for (var tk = 0; tk < trackedSnKeys.length; tk++) {
      existingMap[trackedSnKeys[tk]] = trackedBySn[trackedSnKeys[tk]];
    }

    // 3. Kumpulkan pesanan baru (HANYA READY_TO_SHIP / PROCESSED yang belum ada di Firestore)
    var newOrders = [];
    var seenNewSn = {};
    for (var nIdx = 0; nIdx < orders.length; nIdx++) {
      var candOrder = orders[nIdx];
      if (!candOrder || !candOrder.order_sn) continue;
      var candSn = String(candOrder.order_sn).trim();
      if (!candSn) continue;
      if (existingMap[candSn]) {
        // Jika bukan bagian dari trackedBySn, hitung sebagai dilewati sekarang
        if (!trackedBySn[candSn]) {
          stats.skippedCount += 1;
        }
        continue;
      }
      if (seenNewSn[candSn]) {
        stats.skippedCount += 1;
        continue;
      }
      var candStatus = String(candOrder.order_status || "")
        .toUpperCase()
        .trim();
      if (candStatus !== "READY_TO_SHIP" && candStatus !== "PROCESSED") {
        stats.skippedCount += 1;
        continue;
      }
      seenNewSn[candSn] = true;
      newOrders.push(candOrder);
    }

    // 4. Deteksi perubahan status pada pesanan terlacak (READY_TO_SHIP <-> PROCESSED maupun keluar ke SHIPPED/COMPLETED/CANCELLED)
    var trackedUpdatesToApply = [];
    var missingTrackedSns = [];

    for (var trIdx = 0; trIdx < trackedOrders.length; trIdx++) {
      var trackedDoc = trackedOrders[trIdx];
      var trSn = String(trackedDoc.shopeeOrderSn || "").trim();
      if (!trSn) continue;
      var prevStatus = String(trackedDoc.shopeeOrderStatus || "")
        .toUpperCase()
        .trim();
      var prevLabel = String(trackedDoc.namaStatusShopee || "").trim();

      if (freshOrderBySn[trSn]) {
        var freshOrd = freshOrderBySn[trSn];
        var nextFreshStatus = String(freshOrd.order_status || "")
          .toUpperCase()
          .trim();
        var nextFreshLabel = spMapShopeeStatusLabel(nextFreshStatus);
        if (
          nextFreshStatus &&
          (nextFreshStatus !== prevStatus || nextFreshLabel !== prevLabel)
        ) {
          trackedUpdatesToApply.push({
            existing: trackedDoc,
            latestOrder: freshOrd,
            latestEscrow: escrowMap[trSn] || null,
            newStatus: nextFreshStatus,
            newLabel: nextFreshLabel,
          });
        } else {
          stats.skippedCount += 1;
        }
      } else {
        missingTrackedSns.push(trSn);
      }
    }

    if (missingTrackedSns.length > 0) {
      var missingDetailRes = fetchShopeeOrderDetailsBySns(missingTrackedSns, {
        includeEscrow: false,
      });
      var missingDetailOrders = missingDetailRes.orders || [];
      var changedMissingItems = [];
      var escrowRefreshSns = [];
      var seenMissingSn = {};

      for (var mdIdx = 0; mdIdx < missingDetailOrders.length; mdIdx++) {
        var latestOrd = missingDetailOrders[mdIdx];
        var mSn =
          latestOrd && latestOrd.order_sn
            ? String(latestOrd.order_sn).trim()
            : "";
        if (!mSn || seenMissingSn[mSn] || !trackedBySn[mSn]) continue;
        seenMissingSn[mSn] = true;

        var exTracked = trackedBySn[mSn];
        var exStatus = String(exTracked.shopeeOrderStatus || "")
          .toUpperCase()
          .trim();
        var exLabel = String(exTracked.namaStatusShopee || "").trim();
        var newSt = String(latestOrd.order_status || "")
          .toUpperCase()
          .trim();
        var newLbl = spMapShopeeStatusLabel(newSt);

        if (newSt && (newSt !== exStatus || newLbl !== exLabel)) {
          changedMissingItems.push({
            existing: exTracked,
            latestOrder: latestOrd,
            newStatus: newSt,
            newLabel: newLbl,
          });
          if (
            newSt === "COMPLETED" ||
            newSt === "SHIPPED" ||
            newSt === "TO_CONFIRM_RECEIVE"
          ) {
            escrowRefreshSns.push(mSn);
          }
        } else {
          stats.skippedCount += 1;
        }
      }

      var refreshedEscrowMap = {};
      if (escrowRefreshSns.length > 0) {
        var refreshedEscrow = fetchShopeeEscrowBatch(escrowRefreshSns);
        refreshedEscrowMap = refreshedEscrow.escrowMap || {};
      }

      for (var cmIdx = 0; cmIdx < changedMissingItems.length; cmIdx++) {
        var cm = changedMissingItems[cmIdx];
        var cmSn = String(cm.latestOrder.order_sn || "").trim();
        trackedUpdatesToApply.push({
          existing: cm.existing,
          latestOrder: cm.latestOrder,
          latestEscrow: refreshedEscrowMap[cmSn] || null,
          newStatus: cm.newStatus,
          newLabel: cm.newLabel,
        });
      }
    }

    // 5. Proteksi Kuota: muat master_* secara lazy
    var kategoriList = fsListCollection("master_kategori_produk");
    var masterCache = null;

    if (newOrders.length > 0) {
      masterCache = {
        produkList: fsListCollection("master_produk"),
        kategoriList: kategoriList,
        expedisiList: fsListCollection("master_expedisi"),
        asalList: fsListCollection("master_asal_pesanan"),
        statusShopeeList: fsListCollection("master_status_shopee"),
      };

      var asalShopee = spResolveOrCreateAsalShopee(masterCache, stats);

      for (var j = 0; j < newOrders.length; j++) {
        var order = newOrders[j];
        var sn = String(order.order_sn).trim();
        if (existingMap[sn]) {
          stats.skippedCount += 1;
          continue;
        }
        var orderStatus = String(order.order_status || "")
          .toUpperCase()
          .trim();

        var rawItems = Array.isArray(order.item_list) ? order.item_list : [];
        var cleanItems = [];
        var sumOfTotalHargaItem = 0;

        for (var m = 0; m < rawItems.length; m++) {
          var rItem = rawItems[m] || {};
          var matched = spResolveOrCreateMasterProdukAndTemplate(
            rItem,
            masterCache,
            stats,
          );
          var prod = matched.produk;
          var tpl = matched.template;
          var qty = Math.max(
            1,
            parseInt(rItem.model_quantity_purchased || rItem.quantity || 1, 10) || 1,
          );
          var hppVal =
            tpl.hppPerPcs !== null && tpl.hppPerPcs !== undefined
              ? Number(tpl.hppPerPcs) || 0
              : Number(prod.hppDefault) || 0;
          var itemImgUrl = String(
            (rItem.image_info && rItem.image_info.image_url) ||
              tpl.imageUrl ||
              (Array.isArray(prod.images) && prod.images[0]) ||
              prod.imageUrl ||
              "",
          ).trim();
          var shopeeModelName = String(rItem.model_name || "").trim();
          var itemTierValues =
            Array.isArray(tpl.tierValues) && tpl.tierValues.length
              ? tpl.tierValues.slice()
              : spSplitRawTierValues(shopeeModelName);
          var itemVariantAttributes = spResolveVariantAttributes(
            tpl,
            prod,
            shopeeModelName,
            itemTierValues,
          );
          var itemModelSku = String(
            rItem.model_sku || rItem.item_sku || tpl.modelSku || "",
          ).trim();
          var hargaSatuan = Math.max(
            0,
            Math.round(
              Number(
                rItem.model_discounted_price ||
                  rItem.model_original_price ||
                  tpl.price ||
                  0,
              ),
            ),
          );
          var hargaAsli = Math.max(
            0,
            Math.round(
              Number(
                rItem.model_original_price ||
                  rItem.model_discounted_price ||
                  tpl.price ||
                  0,
              ),
            ),
          );
          var totalHargaItem = hargaSatuan * qty;
          sumOfTotalHargaItem += totalHargaItem;

          // Turunkan sisi sablon dari group varian aktif (`denganSisi === true`) bila produk memiliki variantGroups
          var tplSides = [];
          var itemDenganSisi = false;
          var vgResolution = spResolveSidesFromVariantGroups(
            prod.variantGroups,
            itemVariantAttributes,
            itemTierValues,
            shopeeModelName || tpl.namaTemplate,
          );
          if (vgResolution.hasGroups) {
            if (vgResolution.hasActiveGroup && vgResolution.sisiList.length > 0) {
              tplSides = vgResolution.sisiList.slice();
              itemDenganSisi = true;
            } else {
              tplSides = [];
              itemDenganSisi = false;
            }
          } else {
            tplSides =
              tpl.denganSisi !== false && Array.isArray(tpl.sisiList)
                ? tpl.sisiList.slice()
                : [];
            itemDenganSisi = tpl.denganSisi !== false && tplSides.length > 0;
          }

          cleanItems.push({
            itemId: "item_" + (m + 1),
            produkId: prod.id,
            namaProduk: prod.namaProduk,
            kategoriId: prod.kategoriId || "",
            namaKategori: prod.namaKategori || "",
            templateSisiId: tpl.id,
            namaTemplateSisi: tpl.namaTemplate,
            denganSisi: itemDenganSisi,
            namaSisi: itemDenganSisi ? tplSides : [],
            sisiGroupings: [],
            imageUrl: itemImgUrl,
            variantAttributes: itemVariantAttributes,
            tierValues: itemTierValues,
            modelSku: itemModelSku,
            hargaSatuan: hargaSatuan,
            hargaAsli: hargaAsli,
            totalHargaItem: totalHargaItem,
            jumlahProduk: qty,
            hppPerPcs: hppVal,
            shopeeItemId: rItem.item_id ? String(rItem.item_id) : "",
            shopeeModelId: rItem.model_id ? String(rItem.model_id) : "",
            shopeeModelName: shopeeModelName,
          });
        }

        if (!cleanItems.length) {
          stats.skippedCount += 1;
          continue;
        }

        var statusMaster = spResolveOrCreateStatusShopee(
          orderStatus,
          masterCache,
          stats,
        );
        var expedisiMaster = spResolveOrCreateExpedisi(
          order.shipping_carrier,
          masterCache,
          stats,
        );

        var calc = spCalculateFinancialAndProfit(
          order,
          escrowMap[sn] || null,
          cleanItems,
          0,
        );

        var firstItem = cleanItems[0];
        var totalQty = 0;
        var uniqueKat = [];
        var seenKat = {};
        var uniqueProdNames = [];
        var seenProdNames = {};
        var uniqueTplNames = [];
        var seenTpl = {};
        for (var q = 0; q < cleanItems.length; q++) {
          totalQty += cleanItems[q].jumlahProduk;
          var pKey = String(cleanItems[q].namaProduk || "").trim().toLowerCase();
          if (pKey && !seenProdNames[pKey]) {
            seenProdNames[pKey] = true;
            uniqueProdNames.push(cleanItems[q].namaProduk);
          }
          if (cleanItems[q].namaKategori && !seenKat[cleanItems[q].namaKategori]) {
            seenKat[cleanItems[q].namaKategori] = true;
            uniqueKat.push(cleanItems[q].namaKategori);
          }
          if (
            cleanItems[q].namaTemplateSisi &&
            !seenTpl[cleanItems[q].namaTemplateSisi]
          ) {
            seenTpl[cleanItems[q].namaTemplateSisi] = true;
            uniqueTplNames.push(cleanItems[q].namaTemplateSisi);
          }
        }
        var flattenedSisi = spBuildFlattenedSides(cleanItems);
        var buyerName = spCleanName(
          order.buyer_username ||
            (order.recipient_address && order.recipient_address.name) ||
            "Pembeli Shopee",
          150,
        );
        var orderDeadlineDays = spResolveOrderDeadlineDays(
          cleanItems,
          kategoriList,
          7,
        );
        var deadlineYmd = spComputeDeadlineAfterDaysYmd(
          order,
          nowSec,
          orderDeadlineDays,
        );
        var totalAmountVal = Math.max(
          0,
          Math.round(Number(order.total_amount) || sumOfTotalHargaItem),
        );
        var shopeePackageNumber = String(
          (Array.isArray(order.package_list) &&
            order.package_list[0] &&
            order.package_list[0].package_number) ||
            "",
        ).trim();
        var shopeePaymentMethod = String(order.payment_method || "").trim();

        var newOrderDoc = {
          namaPemesan: buyerName,
          asalPesananId: asalShopee.id,
          namaAsalPesanan: asalShopee.namaAsal,
          produkItems: cleanItems,
          produkId: firstItem.produkId,
          namaProduk:
            uniqueProdNames.length <= 1
              ? uniqueProdNames[0] || firstItem.namaProduk
              : uniqueProdNames.join(" + "),
          kategoriId: firstItem.kategoriId,
          namaKategori: uniqueKat.join(", "),
          templateSisiId: cleanItems.length === 1 ? firstItem.templateSisiId : "",
          namaTemplateSisi:
            cleanItems.length === 1
              ? firstItem.namaTemplateSisi
              : uniqueTplNames.join(", "),
          namaSisi: flattenedSisi,
          sisiGroupings: [],
          jumlahProduk: totalQty,
          totalAmount: totalAmountVal,
          sisiProgress: spBuildOrderSideProgress(flattenedSisi),
          fileDesigns: [],
          expedisiId: expedisiMaster.id,
          namaExpedisi: expedisiMaster.namaExpedisi,
          statusShopeeId: statusMaster.id,
          namaStatusShopee: statusMaster.namaStatus,
          catatan: spCleanName(order.note || order.message_to_seller || "", 500),
          anggapSablonSelesai: false,
          desainSelesai: false,
          tanggalMulai: "",
          tanggalDeadline: deadlineYmd,
          statusSelesai: false,
          completedAt: null,
          completedByUid: "",
          completedByName: "",
          kontribusi: [],
          kontribusiUids: [],
          kontribusiTotal: 0,
          sourceType: "shopee",
          shopeeOrderSn: sn,
          shopeeOrderStatus: orderStatus,
          shopeePackageNumber: shopeePackageNumber,
          shopeePaymentMethod: shopeePaymentMethod,
          shopeeCreateTime: Number(order.create_time) || nowSec,
          shopeePayTime: Number(order.pay_time) || 0,
          shopeeUpdateTime: Number(order.update_time) || nowSec,
          shopeeShipByDate: Number(order.ship_by_date) || 0,
          shopeeBuyerUsername: String(order.buyer_username || ""),
          shopeeBuyerUserId: Number(order.buyer_user_id) || 0,
          shopeeFinancial: calc.shopeeFinancial,
          profitSummary: calc.profitSummary,
          shopeeSyncedAt: fsTimestamp(),
          createdAt: fsTimestamp(
            new Date((Number(order.create_time) || nowSec) * 1000),
          ),
          updatedAt: fsTimestamp(),
        };

        var searchIdx = spBuildOrderSearchIndexFields(newOrderDoc);
        newOrderDoc.namaPemesanLower = searchIdx.namaPemesanLower;
        newOrderDoc.produkNames = searchIdx.produkNames;
        newOrderDoc.kategoriNames = searchIdx.kategoriNames;
        newOrderDoc.searchTokens = searchIdx.searchTokens;

        var createdDoc = fsCreateDoc("pesanan", newOrderDoc);
        existingMap[sn] = createdDoc || { id: sn, tanggalDeadline: deadlineYmd };
        stats.createdCount += 1;
      }
    }

    // 6. Perbarui HANYA field status & finansial Shopee untuk pesanan terlacak yang statusnya berubah
    // (dan sekalian isi `tanggalDeadline` 9 hari jika pesanan tersebut belum punya deadline).
    // KRITIS (Req #2): JANGAN PERNAH mengubah statusSelesai, completedAt, completedByUid, completedByName, atau kontribusi!
    var deadlinePatchedIds = {};
    if (trackedUpdatesToApply.length > 0) {
      if (!masterCache) {
        masterCache = {
          statusShopeeList: fsListCollection("master_status_shopee"),
        };
      }

      for (var u = 0; u < trackedUpdatesToApply.length; u++) {
        var upd = trackedUpdatesToApply[u];
        var existingOrderDoc = upd.existing;
        var updStatusMaster = spResolveOrCreateStatusShopee(
          upd.newStatus,
          masterCache,
          stats,
        );
        var existingItems = Array.isArray(existingOrderDoc.produkItems)
          ? existingOrderDoc.produkItems
          : [];
        var existingBiayaTambahan =
          (existingOrderDoc.profitSummary &&
            Number(existingOrderDoc.profitSummary.biayaTambahan)) ||
          0;
        var updCalc = spCalculateFinancialAndProfit(
          upd.latestOrder,
          upd.latestEscrow || null,
          existingItems,
          existingBiayaTambahan,
        );

        var nextFinancial = updCalc.shopeeFinancial;
        var nextProfit = updCalc.profitSummary;
        if (
          !upd.latestEscrow &&
          upd.newStatus !== "CANCELLED" &&
          existingOrderDoc.shopeeFinancial &&
          existingOrderDoc.shopeeFinancial.escrowStatus &&
          existingOrderDoc.shopeeFinancial.escrowStatus !== "unavailable"
        ) {
          nextFinancial = existingOrderDoc.shopeeFinancial;
          nextProfit = existingOrderDoc.profitSummary || updCalc.profitSummary;
        }

        var statusPatchPayload = {
          statusShopeeId: updStatusMaster.id,
          namaStatusShopee: updStatusMaster.namaStatus,
          shopeeOrderStatus: upd.newStatus,
          shopeeUpdateTime:
            Number(upd.latestOrder && upd.latestOrder.update_time) || nowSec,
          shopeeFinancial: nextFinancial,
          profitSummary: nextProfit,
          shopeeSyncedAt: fsTimestamp(),
          updatedAt: fsTimestamp(),
        };
        var statusPatchMask = [
          "statusShopeeId",
          "namaStatusShopee",
          "shopeeOrderStatus",
          "shopeeUpdateTime",
          "shopeeFinancial",
          "profitSummary",
          "shopeeSyncedAt",
          "updatedAt",
        ];

        if (
          upd.latestOrder &&
          Number(upd.latestOrder.buyer_user_id) > 0 &&
          !existingOrderDoc.shopeeBuyerUserId
        ) {
          statusPatchPayload.shopeeBuyerUserId = Number(
            upd.latestOrder.buyer_user_id,
          );
          statusPatchMask.push("shopeeBuyerUserId");
        }
        if (
          upd.latestOrder &&
          Number(upd.latestOrder.pay_time) > 0 &&
          !existingOrderDoc.shopeePayTime
        ) {
          statusPatchPayload.shopeePayTime = Number(upd.latestOrder.pay_time);
          statusPatchMask.push("shopeePayTime");
        }
        if (
          upd.latestOrder &&
          Number(upd.latestOrder.ship_by_date) > 0 &&
          Number(existingOrderDoc.shopeeShipByDate || 0) !==
            Number(upd.latestOrder.ship_by_date)
        ) {
          statusPatchPayload.shopeeShipByDate = Number(
            upd.latestOrder.ship_by_date,
          );
          statusPatchMask.push("shopeeShipByDate");
        }

        if (
          !existingOrderDoc.deadlineManualOverride &&
          !spIsShopeeShippedOrClosed(existingOrderDoc) &&
          !spIsShopeeShippedOrClosed({ shopeeOrderStatus: upd.newStatus })
        ) {
          var updDays = spResolveOrderDeadlineDays(
            existingOrderDoc,
            kategoriList,
            7,
          );
          var expectedUpdYmd = spComputeDeadlineAfterDaysYmd(
            upd.latestOrder || existingOrderDoc,
            nowSec,
            updDays,
          );
          if (
            expectedUpdYmd &&
            String(existingOrderDoc.tanggalDeadline || "").trim() !==
              expectedUpdYmd
          ) {
            statusPatchPayload.tanggalDeadline = expectedUpdYmd;
            statusPatchMask.push("tanggalDeadline");
            deadlinePatchedIds[existingOrderDoc.id] = true;
            stats.deadlineUpdatedCount += 1;
          }
        }

        fsSetDoc(
          "pesanan/" + existingOrderDoc.id,
          statusPatchPayload,
          statusPatchMask,
        );
        stats.updatedCount += 1;
      }
    }

    // 7. Pastikan pesanan aktif (yang belum selesai & belum diatur manual) otomatis menyesuaikan `tanggalDeadline` sesuai kategori (default 7 hari)
    var missingDeadlineEntries = [];
    var seenMissingDeadlineId = {};
    function queueDeadlineSyncDoc(docObj) {
      if (!docObj || !docObj.id) return;
      if (docObj.statusSelesai === true || docObj.deadlineManualOverride === true) return;
      if (spIsShopeeShippedOrClosed(docObj)) return;
      if (deadlinePatchedIds[docObj.id] || seenMissingDeadlineId[docObj.id]) return;
      seenMissingDeadlineId[docObj.id] = true;
      var snKey = docObj.shopeeOrderSn ? String(docObj.shopeeOrderSn).trim() : "";
      var freshSrc = snKey && freshOrderBySn[snKey] ? freshOrderBySn[snKey] : null;
      var days = spResolveOrderDeadlineDays(docObj, kategoriList, 7);
      var ymd = spComputeDeadlineAfterDaysYmd(freshSrc || docObj, nowSec, days);
      var curYmd = String(docObj.tanggalDeadline || "").trim();
      if (ymd && curYmd !== ymd) {
        missingDeadlineEntries.push({ id: docObj.id, tanggalDeadline: ymd });
      }
    }

    for (var tmIdx = 0; tmIdx < trackedOrders.length; tmIdx++) {
      queueDeadlineSyncDoc(trackedOrders[tmIdx]);
    }
    var exMapKeys = Object.keys(existingMap);
    for (var emIdx = 0; emIdx < exMapKeys.length; emIdx++) {
      var emDoc = existingMap[exMapKeys[emIdx]];
      if (emDoc && emDoc.namaPemesan !== undefined) {
        queueDeadlineSyncDoc(emDoc);
      }
    }
    try {
      var dbActiveDocs = fsFindActivePesananForDeadlineSync(300);
      for (var dmIdx = 0; dmIdx < dbActiveDocs.length; dmIdx++) {
        queueDeadlineSyncDoc(dbActiveDocs[dmIdx]);
      }
    } catch (missingErr) {
      Logger.log(
        "Lewati sinkronisasi tanggalDeadline tambahan: " +
          ((missingErr && missingErr.message) || missingErr),
      );
    }

    if (missingDeadlineEntries.length > 0) {
      stats.deadlineUpdatedCount += fsPatchPesananDeadlinesBatch(
        missingDeadlineEntries,
      );
    }

    var summaryText =
      "Selesai: " +
      stats.createdCount +
      " baru, " +
      stats.updatedCount +
      " status diperbarui" +
      (stats.deadlineUpdatedCount
        ? ", " + stats.deadlineUpdatedCount + " deadline disesuaikan"
        : "") +
      ", " +
      stats.skippedCount +
      " dilewati" +
      (stats.mastersCreated || stats.templatesCreated
        ? " (" +
          stats.mastersCreated +
          " produk baru, " +
          stats.templatesCreated +
          " template sisi baru)"
        : "");
    stats.summaryText = summaryText;

    var sourceStr = String(opts.source || "gas");
    var isManualSource = sourceStr.indexOf("manual") === 0;
    var hasChanges =
      stats.createdCount > 0 ||
      stats.updatedCount > 0 ||
      stats.deadlineUpdatedCount > 0 ||
      stats.mastersCreated > 0 ||
      stats.templatesCreated > 0;
    var shouldWriteSyncState =
      isManualSource ||
      hasChanges ||
      !lastSyncTimeSec ||
      nowSec - lastSyncTimeSec >= 600 ||
      Boolean(syncStateDoc.lastError);

    if (shouldWriteSyncState) {
      fsSetDoc(
        "app_settings/shopee_sync_state",
        {
          lastSyncTimeSec: fetched.serverTimeSec || nowSec,
          lastSyncAt: fsTimestamp(),
          lastSyncSummary: summaryText,
          lastError: "",
          lastSyncSource: sourceStr,
          updatedAt: fsTimestamp(),
        },
        [
          "lastSyncTimeSec",
          "lastSyncAt",
          "lastSyncSummary",
          "lastError",
          "lastSyncSource",
          "updatedAt",
        ],
      );
    }

    return stats;
  } catch (err) {
    try {
      fsSetDoc(
        "app_settings/shopee_sync_state",
        {
          lastError: (err && err.message) || String(err),
          updatedAt: fsTimestamp(),
        },
        ["lastError", "updatedAt"],
      );
    } catch (ignored) {}
    throw err;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Fungsi yang dipanggil oleh Trigger 15 menit sekali di Google Apps Script (24/7).
 */
function syncShopeeOrdersTrigger() {
  var fbCfg = getFirebaseServiceConfig();
  if (!fbCfg.configured) {
    Logger.log("Lewati trigger sync: Service Account Firebase belum diisi.");
    return;
  }
  var cfg = getShopeeConfig();
  if (!cfg.shopId || !cfg.refreshToken) {
    Logger.log("Lewati trigger sync: Toko Shopee belum diotorisasi.");
    return;
  }
  var summary = syncShopeeOrdersToFirestore({ source: "gas_trigger" });
  Logger.log("Sync Shopee Trigger selesai: " + JSON.stringify(summary));
  return summary;
}

/**
 * Uji coba koneksi Firebase Service Account dari Apps Script Editor.
 */
function testFirebaseConnection() {
  var fbCfg = getFirebaseServiceConfig();
  if (!fbCfg.configured) {
    throw new Error(
      "Isi FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, dan FIREBASE_PRIVATE_KEY di Script Properties.",
    );
  }
  getFirebaseAccessToken(true);
  var prods = fsListCollection("master_produk");
  Logger.log(
    "Koneksi Firebase Firestore berhasil! Project: " +
      fbCfg.projectId +
      " | Jumlah Master Produk: " +
      prods.length,
  );
  return { ok: true, projectId: fbCfg.projectId, produkCount: prods.length };
}

/**
 * Uji coba sinkronisasi penuh ALL TIME pesanan Perlu Diproses & Telah Diproses Shopee -> Firestore dari Apps Script Editor.
 */
function testSyncShopeeOrders() {
  var res = syncShopeeOrdersToFirestore({
    source: "manual_editor",
    allTime: true,
    fullSync: true,
  });
  Logger.log("Hasil Test Sync Shopee (All Time): " + JSON.stringify(res, null, 2));
  return res;
}

/**
 * Pasang trigger otomatis tiap 15 menit untuk sinkronisasi 24/7 Shopee -> Firestore.
 */
function pasangTriggerSyncShopeeOrders() {
  hapusTriggerSyncShopeeOrders();
  ScriptApp.newTrigger("syncShopeeOrdersTrigger")
    .timeBased()
    .everyMinutes(15)
    .create();
  Logger.log(
    "Trigger syncShopeeOrdersTrigger berhasil dipasang (berjalan tiap 15 menit, 24/7).",
  );
}

/**
 * Hapus trigger sinkronisasi otomatis Shopee.
 */
function hapusTriggerSyncShopeeOrders() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "syncShopeeOrdersTrigger") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}

/* =====================================================================
 * EXPORT KATALOG PRODUK SHOPEE LANGSUNG KE FIREBASE FIRESTORE
 * ===================================================================== */

/**
 * Membangun array templateSisi dari item katalog Shopee (model-model atau 1 varian "Standar").
 */
function spBuildShopeeCatalogTemplates(item) {
  var itemMainImage = String((item && item.imageUrl) || "").trim();
  var rawModels = Array.isArray(item && item.models) ? item.models : [];
  var templates = [];
  var usedNames = {};

  if (item && (item.hasModel || rawModels.length) && rawModels.length) {
    for (var i = 0; i < rawModels.length && templates.length < MAX_SHOPEE_TEMPLATES; i++) {
      var md = rawModels[i] || {};
      var modelId = md.modelId ? String(md.modelId).trim() : "";
      var tierValues = Array.isArray(md.tierValues) ? md.tierValues.slice() : [];
      var baseName = spCleanName(
        md.modelName || (tierValues.length ? tierValues.join(", ") : "Varian " + (i + 1)),
        120,
      );
      if (!baseName) baseName = "Varian " + (i + 1);

      var finalName = baseName;
      var lowerKey = finalName.toLowerCase();
      if (usedNames[lowerKey]) {
        finalName = spCleanName(
          baseName + " (" + (modelId || i + 1) + ")",
          120,
        );
        lowerKey = finalName.toLowerCase();
      }
      usedNames[lowerKey] = true;

      var variantAttrs = {};
      if (md.variantAttributes && typeof md.variantAttributes === "object") {
        var aKeys = Object.keys(md.variantAttributes);
        for (var ak = 0; ak < aKeys.length; ak++) {
          var kStr = String(aKeys[ak] || "").trim();
          var vStr = String(md.variantAttributes[aKeys[ak]] || "").trim();
          if (kStr && vStr) variantAttrs[kStr] = vStr;
        }
      }

      templates.push({
        id: "tpl_sp_" + (modelId || (item.itemId || "item") + "_" + (i + 1)),
        namaTemplate: finalName,
        denganSisi: false,
        sisiList: [],
        imageUrl: String(md.imageUrl || itemMainImage || "").trim(),
        variantAttributes: variantAttrs,
        tierValues: tierValues,
        modelSku: String(md.modelSku || "").trim(),
        price: Math.max(0, Math.round(Number(md.price) || 0)),
        promoPrice: Math.max(0, Math.round(Number(md.promoPrice) || 0)),
        stock: Math.max(0, Number(md.stock) || 0),
        hppPerPcs: null,
        shopeeModelIds: modelId ? [modelId] : [],
        shopeeKeywords: [],
        autoCreatedFromShopee: true,
      });
    }
    return templates;
  }

  templates.push({
    id: "tpl_sp_std_" + ((item && item.itemId) || Date.now()),
    namaTemplate: "Standar",
    denganSisi: false,
    sisiList: [],
    imageUrl: itemMainImage,
    variantAttributes: {},
    tierValues: [],
    modelSku: String((item && item.itemSku) || "").trim(),
    price: Math.max(0, Math.round(Number(item && item.price) || 0)),
    promoPrice: Math.max(0, Math.round(Number(item && item.promoPrice) || 0)),
    stock: Math.max(0, Number(item && item.stock) || 0),
    hppPerPcs: null,
    shopeeModelIds: [],
    shopeeKeywords: [],
    autoCreatedFromShopee: true,
  });
  return templates;
}

/**
 * Mencari dokumen master_produk yang cocok berdasarkan shopeeItemIds lalu exact normalized namaProduk.
 */
function spFindExistingCatalogProduk(item, produkList) {
  var itemId = item && item.itemId ? String(item.itemId).trim() : "";
  var normTitle = spNormalizeText(item && item.itemName);

  if (itemId) {
    for (var i = 0; i < produkList.length; i++) {
      var ids = Array.isArray(produkList[i].shopeeItemIds)
        ? produkList[i].shopeeItemIds
        : [];
      for (var k = 0; k < ids.length; k++) {
        if (String(ids[k]).trim() === itemId) {
          return produkList[i];
        }
      }
    }
  }

  if (normTitle) {
    for (var j = 0; j < produkList.length; j++) {
      if (spNormalizeText(produkList[j].namaProduk) === normTitle) {
        return produkList[j];
      }
    }
  }

  return null;
}

/**
 * Menggabungkan templateSisi existing dengan varian terbaru dari Shopee.
 * Mempertahankan denganSisi, sisiList, hppPerPcs, dan shopeeKeywords milik varian existing.
 */
function spMergeShopeeCatalogTemplates(existingTpls, shopeeTpls, overwriteTitle) {
  var merged = [];
  for (var i = 0; i < existingTpls.length; i++) {
    var et = existingTpls[i];
    merged.push({
      id: et.id,
      namaTemplate: et.namaTemplate,
      denganSisi: Boolean(et.denganSisi),
      sisiList: Array.isArray(et.sisiList) ? et.sisiList.slice() : [],
      imageUrl: String(et.imageUrl || "").trim(),
      variantAttributes: et.variantAttributes || {},
      tierValues: Array.isArray(et.tierValues) ? et.tierValues.slice() : [],
      modelSku: String(et.modelSku || "").trim(),
      price: Math.max(0, Math.round(Number(et.price) || 0)),
      promoPrice: Math.max(0, Math.round(Number(et.promoPrice) || 0)),
      stock: Math.max(0, Number(et.stock) || 0),
      hppPerPcs: et.hppPerPcs,
      shopeeModelIds: Array.isArray(et.shopeeModelIds)
        ? et.shopeeModelIds.slice()
        : [],
      shopeeKeywords: Array.isArray(et.shopeeKeywords)
        ? et.shopeeKeywords.slice()
        : [],
      autoCreatedFromShopee: Boolean(et.autoCreatedFromShopee),
    });
  }

  for (var s = 0; s < shopeeTpls.length; s++) {
    var spTpl = shopeeTpls[s];
    var spModelIds = Array.isArray(spTpl.shopeeModelIds)
      ? spTpl.shopeeModelIds
      : [];
    var normSpName = spNormalizeText(spTpl.namaTemplate);
    var matchIdx = -1;

    if (spModelIds.length) {
      for (var m = 0; m < merged.length && matchIdx === -1; m++) {
        var mIds = merged[m].shopeeModelIds || [];
        for (var a = 0; a < spModelIds.length; a++) {
          if (mIds.indexOf(spModelIds[a]) !== -1) {
            matchIdx = m;
            break;
          }
        }
      }
    }

    if (matchIdx === -1 && normSpName) {
      for (var n = 0; n < merged.length; n++) {
        if (spNormalizeText(merged[n].namaTemplate) === normSpName) {
          matchIdx = n;
          break;
        }
      }
    }

    if (matchIdx !== -1) {
      var target = merged[matchIdx];
      var hasSpAttrs =
        spTpl.variantAttributes &&
        typeof spTpl.variantAttributes === "object" &&
        Object.keys(spTpl.variantAttributes).length > 0;
      target.namaTemplate =
        overwriteTitle || !target.namaTemplate
          ? spTpl.namaTemplate
          : target.namaTemplate;
      target.imageUrl = spTpl.imageUrl || target.imageUrl || "";
      target.variantAttributes = hasSpAttrs
        ? spTpl.variantAttributes
        : target.variantAttributes;
      target.tierValues =
        spTpl.tierValues && spTpl.tierValues.length
          ? spTpl.tierValues.slice()
          : target.tierValues;
      target.modelSku = spTpl.modelSku || target.modelSku || "";
      target.price = Math.max(0, Math.round(Number(spTpl.price) || 0));
      target.promoPrice = Math.max(0, Math.round(Number(spTpl.promoPrice) || 0));
      target.stock = Math.max(0, Number(spTpl.stock) || 0);
      target.shopeeModelIds = spUniqueStrings(
        (target.shopeeModelIds || []).concat(spModelIds),
      );
    } else if (merged.length < MAX_SHOPEE_TEMPLATES) {
      merged.push(spTpl);
    }
  }

  return merged.slice(0, MAX_SHOPEE_TEMPLATES);
}

/**
 * Mengekspor produk & varian dari Shopee OpenAPI langsung ke koleksi Firestore `master_produk`.
 * Mendukung pagination via offset/pageSize/maxItems/fetchAll dan aman terhadap data existing.
 */
function exportShopeeCatalogToFirestore(options) {
  var opts = options || {};
  var fbCfg = getFirebaseServiceConfig();
  if (!fbCfg.configured) {
    throw new Error(
      "Service Account Firebase belum diisi di Script Properties (FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY).",
    );
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return {
      skipped: true,
      reason: "export_in_progress",
      totalFetched: 0,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      hasNextPage: false,
      nextOffset: Math.max(0, Number(opts.offset) || 0),
      errors: ["Proses export katalog Shopee sedang berjalan."],
    };
  }

  try {
    var pageSize = Math.min(100, Math.max(1, Number(opts.pageSize) || 50));
    var fetchAll = Boolean(opts.fetchAll);
    var maxItems = fetchAll
      ? 10000
      : Math.max(1, Number(opts.maxItems) || 200);

    var catalog = fetchShopeeCatalog({
      offset: Math.max(0, Number(opts.offset) || 0),
      pageSize: pageSize,
      maxItems: maxItems,
      fetchAll: fetchAll,
      itemStatus: String(opts.itemStatus || "NORMAL").trim(),
    });

    var catalogItems = Array.isArray(catalog.items) ? catalog.items : [];
    var errors = Array.isArray(catalog.errors) ? catalog.errors.slice() : [];
    var createdCount = 0;
    var updatedCount = 0;
    var skippedCount = 0;

    if (catalogItems.length > 0) {
      var existingProdukList = fsListCollection("master_produk");

      for (var i = 0; i < catalogItems.length; i++) {
        var item = catalogItems[i];
        if (!item || (!item.itemId && !item.itemName)) {
          skippedCount += 1;
          continue;
        }

        try {
          var prodTitle = spCleanName(
            item.itemName || "Produk Shopee " + (item.itemId || i + 1),
            200,
          );
          var normalizedGroups = spNormalizeVariantGroups(item.variantGroups);
          var shopeeTemplates = spBuildShopeeCatalogTemplates(item).slice(
            0,
            MAX_SHOPEE_TEMPLATES,
          );
          var rawCatalogImgs = Array.isArray(item.images) ? item.images.slice() : [];
          if (!rawCatalogImgs.length && !item.imageUrl) {
            for (var gg = 0; gg < normalizedGroups.length; gg++) {
              var gOpts = normalizedGroups[gg].options || [];
              for (var go = 0; go < gOpts.length; go++) {
                if (gOpts[go] && gOpts[go].imageUrl) {
                  rawCatalogImgs.push(gOpts[go].imageUrl);
                }
              }
            }
            for (var st = 0; st < shopeeTemplates.length; st++) {
              if (shopeeTemplates[st] && shopeeTemplates[st].imageUrl) {
                rawCatalogImgs.push(shopeeTemplates[st].imageUrl);
              }
            }
          }
          var itemImages = spNormalizeImagesArray(rawCatalogImgs, item.imageUrl);
          var itemMainImage = itemImages.length ? itemImages[0] : "";

          var existing = spFindExistingCatalogProduk(item, existingProdukList);

          if (!existing) {
            var createPayload = {
              namaProduk: prodTitle,
              kategoriId: "",
              namaKategori: "",
              denganSisi: false,
              namaSisi: [],
              images: itemImages,
              imageUrl: itemMainImage,
              variantGroups: normalizedGroups,
              hppDefault: 0,
              hargaDefault: !item.hasModel ? Math.max(0, Math.round(Number(item.price) || 0)) : 0,
              promoPrice: !item.hasModel ? Math.max(0, Math.round(Number(item.promoPrice) || 0)) : 0,
              shopeeItemIds: item.itemId ? [item.itemId] : [],
              shopeeKeywords: [],
              autoCreatedFromShopee: true,
              templateSisi: shopeeTemplates,
              createdAt: fsTimestamp(),
              updatedAt: fsTimestamp(),
            };
            var createdDoc = fsCreateDoc("master_produk", createPayload);
            if (createdDoc) {
              existingProdukList.unshift(createdDoc);
            }
            createdCount += 1;
          } else {
            var existingTpls = spNormalizeProdukTemplates(existing);
            var mergedTpls = spMergeShopeeCatalogTemplates(
              existingTpls,
              shopeeTemplates,
              Boolean(opts.overwriteTitle),
            );
            var nextGroups = spMergeVariantGroups(
              existing.variantGroups,
              normalizedGroups,
            );
            var activeSisiGroup = spFindActiveSisiGroup(nextGroups);
            var nextDenganSisi;
            var mergedNamaSisi;
            if (nextGroups.length > 0) {
              nextDenganSisi = Boolean(activeSisiGroup);
              mergedTpls = spApplyVariantGroupSidesToTemplates(
                mergedTpls,
                nextGroups,
              );
              mergedNamaSisi = nextDenganSisi
                ? spFlattenVariantGroupAndTemplateSides(
                    nextGroups,
                    mergedTpls,
                  ).slice(0, MAX_SHOPEE_TEMPLATES)
                : [];
            } else {
              nextDenganSisi =
                typeof existing.denganSisi === "boolean"
                  ? existing.denganSisi
                  : false;
              mergedNamaSisi = nextDenganSisi
                ? spFlattenTemplateSides(mergedTpls).slice(0, MAX_SHOPEE_TEMPLATES)
                : [];
            }

            var existingImages = spNormalizeImagesArray(
              existing.images,
              existing.imageUrl,
            );
            var nextImages = itemImages.length ? itemImages : existingImages;
            var nextMainImage = nextImages.length ? nextImages[0] : "";
            var nextItemIds = spUniqueStrings(
              (Array.isArray(existing.shopeeItemIds)
                ? existing.shopeeItemIds
                : []
              ).concat(item.itemId ? [item.itemId] : []),
            );

            var patchObj = {
              imageUrl: nextMainImage,
              images: nextImages,
              variantGroups: nextGroups,
              denganSisi: nextDenganSisi,
              shopeeItemIds: nextItemIds,
              templateSisi: mergedTpls,
              namaSisi: mergedNamaSisi,
              updatedAt: fsTimestamp(),
            };
            var patchMask = [
              "imageUrl",
              "images",
              "variantGroups",
              "denganSisi",
              "shopeeItemIds",
              "templateSisi",
              "namaSisi",
              "updatedAt",
            ];

            if (!item.hasModel) {
              var nextHargaDef = Math.max(0, Math.round(Number(item.price) || 0));
              var nextPromoDef = Math.max(0, Math.round(Number(item.promoPrice) || 0));
              patchObj.hargaDefault = nextHargaDef;
              patchObj.promoPrice = nextPromoDef;
              patchMask.push("hargaDefault", "promoPrice");
              existing.hargaDefault = nextHargaDef;
              existing.promoPrice = nextPromoDef;
            }

            if (
              !String(existing.namaProduk || "").trim() ||
              Boolean(opts.overwriteTitle)
            ) {
              patchObj.namaProduk = prodTitle;
              patchMask.push("namaProduk");
              existing.namaProduk = prodTitle;
            }

            fsSetDoc("master_produk/" + existing.id, patchObj, patchMask);
            existing.imageUrl = nextMainImage;
            existing.images = nextImages;
            existing.variantGroups = nextGroups;
            existing.denganSisi = nextDenganSisi;
            existing.shopeeItemIds = nextItemIds;
            existing.templateSisi = mergedTpls;
            existing.namaSisi = mergedNamaSisi;
            updatedCount += 1;
          }
        } catch (itemErr) {
          skippedCount += 1;
          errors.push(
            "Item " +
              (item.itemId || item.itemName || i + 1) +
              ": " +
              ((itemErr && itemErr.message) || String(itemErr)),
          );
        }
      }
    }

    return {
      totalFetched: catalogItems.length,
      totalCount: Number(catalog.totalCount) || catalogItems.length,
      createdCount: createdCount,
      updatedCount: updatedCount,
      skippedCount: skippedCount,
      hasNextPage: Boolean(catalog.hasNextPage),
      nextOffset: Number(catalog.nextOffset) || 0,
      errors: errors,
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Fungsi Apps Script Editor: ekspor seluruh produk & varian NORMAL Shopee ke Firestore `master_produk`.
 */
function exportShopeeProductsToFirestore() {
  var result = exportShopeeCatalogToFirestore({
    offset: 0,
    pageSize: 50,
    fetchAll: true,
    itemStatus: "NORMAL",
  });
  Logger.log(
    "Export Katalog Shopee ke Firestore selesai: " +
      JSON.stringify(result, null, 2),
  );
  return result;
}

/**
 * Fungsi Apps Script Editor: uji coba ekspor 10 produk Shopee pertama ke Firestore `master_produk`.
 */
function testExportShopeeProductsToFirestore() {
  var result = exportShopeeCatalogToFirestore({
    offset: 0,
    pageSize: 10,
    maxItems: 10,
    itemStatus: "NORMAL",
  });
  Logger.log(
    "Hasil Test Export Katalog Shopee ke Firestore: " +
      JSON.stringify(result, null, 2),
  );
  return result;
}

/* =====================================================================
 * SINKRONISASI & UBAH HARGA PRODUK SHOPEE
 * ===================================================================== */

function spCompactMatchKey(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * Mencocokkan model Shopee ke indeks baris templateSisi existing (5 lapis):
 * 1) shopeeModelIds
 * 2) exact normalized namaTemplate
 * 3) tierValues (urutan normal / terbalik)
 * 4) compact alfanumerik (abaikan spasi, '+', '-', '/', dll.)
 * 5) subset 1-tier (mis. model ["LOGO", "M"] cocok unik ke template 1-tier "LOGO")
 */
function spFindMatchingTemplateIndexForModel(templates, model) {
  var list = Array.isArray(templates) ? templates : [];
  if (!list.length || !model) return -1;

  var modelId = model.modelId ? String(model.modelId).trim() : "";
  if (modelId) {
    for (var i = 0; i < list.length; i++) {
      var mIds = Array.isArray(list[i].shopeeModelIds)
        ? list[i].shopeeModelIds
        : [];
      for (var j = 0; j < mIds.length; j++) {
        if (String(mIds[j] || "").trim() === modelId) {
          return i;
        }
      }
    }
  }

  var normModelName = spNormalizeText(model.modelName || "");
  if (normModelName) {
    for (var k = 0; k < list.length; k++) {
      if (spNormalizeText(list[k].namaTemplate || "") === normModelName) {
        return k;
      }
    }
  }

  var mTiers = Array.isArray(model.tierValues)
    ? model.tierValues.map(function (v) { return spNormalizeText(v); }).filter(Boolean)
    : [];
  if (mTiers.length) {
    var tierKey = mTiers.join("|");
    var revTierKey = mTiers.slice().reverse().join("|");
    for (var t = 0; t < list.length; t++) {
      var eTiers = Array.isArray(list[t].tierValues)
        ? list[t].tierValues.map(function (v) { return spNormalizeText(v); }).filter(Boolean)
        : [];
      if (!eTiers.length) continue;
      var eKey = eTiers.join("|");
      if (eKey === tierKey || eKey === revTierKey) {
        return t;
      }
    }
  }

  var compactName = spCompactMatchKey(
    model.modelName || (mTiers.length ? mTiers.join("") : ""),
  );
  if (compactName) {
    for (var c = 0; c < list.length; c++) {
      if (spCompactMatchKey(list[c].namaTemplate || "") === compactName) {
        return c;
      }
      var cTiers = Array.isArray(list[c].tierValues) ? list[c].tierValues : [];
      if (
        cTiers.length &&
        (spCompactMatchKey(cTiers.join("")) === compactName ||
          spCompactMatchKey(cTiers.slice().reverse().join("")) === compactName)
      ) {
        return c;
      }
    }
  }

  // Lapis 5: fallback subset 1-tier (tepat 1 template 1-tier yang cocok dengan salah satu tier model Shopee)
  if (mTiers.length >= 2) {
    var compactMTiers = mTiers.map(function (v) {
      return spCompactMatchKey(v);
    }).filter(Boolean);
    var subsetMatches = [];
    for (var s = 0; s < list.length; s++) {
      var sTpl = list[s] || {};
      var sName = String(sTpl.namaTemplate || "").trim();
      var sTiers = Array.isArray(sTpl.tierValues) ? sTpl.tierValues : [];
      if (!sName || sName.indexOf(",") !== -1 || sTiers.length > 1) {
        continue;
      }
      var sNorm = spNormalizeText(sName);
      var sComp = spCompactMatchKey(sName);
      var isSubsetHit = false;
      for (var mt = 0; mt < mTiers.length; mt++) {
        if (mTiers[mt] === sNorm) {
          isSubsetHit = true;
          break;
        }
      }
      if (!isSubsetHit && sComp) {
        for (var cmt = 0; cmt < compactMTiers.length; cmt++) {
          if (compactMTiers[cmt] === sComp) {
            isSubsetHit = true;
            break;
          }
        }
      }
      if (isSubsetHit) {
        subsetMatches.push(s);
        if (subsetMatches.length > 1) break;
      }
    }
    if (subsetMatches.length === 1) {
      return subsetMatches[0];
    }
  }

  return -1;
}

/**
 * Sinkronisasi harga normal (original_price) & promoPrice dari Shopee ke dokumen master_produk yang SUDAH ADA.
 * Tidak membuat produk baru dan tidak mengubah HPP, sisi sablon, kategori, gambar, atau variantGroups.
 */
function syncShopeePricesToFirestore(options) {
  var opts = options || {};
  var fbCfg = getFirebaseServiceConfig();
  if (!fbCfg.configured) {
    throw new Error(
      "Service Account Firebase belum diisi di Script Properties (FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY).",
    );
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return {
      skipped: true,
      reason: "price_sync_in_progress",
      totalFetched: 0,
      totalCount: 0,
      matchedProducts: 0,
      updatedProducts: 0,
      updatedVariants: 0,
      unchangedProducts: 0,
      unmatchedShopeeItems: 0,
      hasNextPage: false,
      nextOffset: Math.max(0, Number(opts.offset) || 0),
      errors: ["Proses sinkronisasi harga Shopee sedang berjalan."],
    };
  }

  try {
    var pageSize = Math.min(50, Math.max(1, Number(opts.pageSize) || 30));
    var maxItems = Math.min(100, Math.max(1, Number(opts.maxItems) || pageSize));
    var catalog = fetchShopeeCatalog({
      offset: Math.max(0, Number(opts.offset) || 0),
      pageSize: pageSize,
      maxItems: maxItems,
      fetchAll: false,
      itemStatus: String(opts.itemStatus || "NORMAL").trim(),
    });

    var catalogItems = Array.isArray(catalog.items) ? catalog.items : [];
    var errors = Array.isArray(catalog.errors) ? catalog.errors.slice() : [];
    var matchedProducts = 0;
    var updatedProducts = 0;
    var updatedVariants = 0;
    var unchangedProducts = 0;
    var unmatchedShopeeItems = 0;
    var unmatchedVariantsCount = 0;
    var matchedItemIds = [];
    var matchedItemIdSet = {};
    var issueProducts = [];

    if (catalogItems.length > 0) {
      var existingProdukList = fsListCollection("master_produk");

      for (var i = 0; i < catalogItems.length; i++) {
        var item = catalogItems[i];
        if (!item || (!item.itemId && !item.itemName)) continue;

        try {
          var existing = spFindExistingCatalogProduk(item, existingProdukList);
          if (!existing) {
            unmatchedShopeeItems += 1;
            continue;
          }
          matchedProducts += 1;
          var itemIdKey = item.itemId ? String(item.itemId).trim() : "";
          if (itemIdKey && !matchedItemIdSet[itemIdKey]) {
            matchedItemIdSet[itemIdKey] = true;
            matchedItemIds.push(itemIdKey);
          }

          var existingItemIds = Array.isArray(existing.shopeeItemIds)
            ? existing.shopeeItemIds
            : [];
          var nextItemIds = spUniqueStrings(
            existingItemIds.concat(item.itemId ? [String(item.itemId)] : []),
          );
          var itemIdAdded = nextItemIds.length !== existingItemIds.length;

          var existingTpls = spNormalizeProdukTemplates(existing);
          var models = Array.isArray(item.models) ? item.models : [];

          if (models.length > 0) {
            var docChanged = itemIdAdded;
            var unmatchedModelNames = [];

            for (var m = 0; m < models.length; m++) {
              var md = models[m];
              if (!md) continue;
              var tIdx = spFindMatchingTemplateIndexForModel(existingTpls, md);
              if (tIdx === -1) {
                unmatchedModelNames.push(
                  String(md.modelName || md.modelId || "Varian #" + (m + 1)),
                );
                continue;
              }

              var tpl = existingTpls[tIdx];
              var nextPrice = Math.max(0, Math.round(Number(md.price) || 0));
              var nextPromo = Math.max(0, Math.round(Number(md.promoPrice) || 0));
              var nextStock = Math.max(0, Math.round(Number(md.stock) || 0));
              var mdIdStr = md.modelId ? String(md.modelId).trim() : "";

              var priceChanged =
                Math.round(Number(tpl.price) || 0) !== nextPrice ||
                Math.round(Number(tpl.promoPrice) || 0) !== nextPromo;
              var stockChanged =
                Math.round(Number(tpl.stock) || 0) !== nextStock;
              var prevMIds = Array.isArray(tpl.shopeeModelIds)
                ? tpl.shopeeModelIds
                : [];
              var nextMIds = mdIdStr
                ? spUniqueStrings(prevMIds.concat([mdIdStr]))
                : prevMIds;
              var mIdAdded = nextMIds.length !== prevMIds.length;

              if (priceChanged || stockChanged || mIdAdded) {
                tpl.price = nextPrice;
                tpl.promoPrice = nextPromo;
                tpl.stock = nextStock;
                tpl.shopeeModelIds = nextMIds;
                docChanged = true;
                if (priceChanged) {
                  updatedVariants += 1;
                }
              }
            }

            if (docChanged) {
              fsSetDoc(
                "master_produk/" + existing.id,
                {
                  shopeeItemIds: nextItemIds,
                  templateSisi: existingTpls,
                  updatedAt: fsTimestamp(),
                },
                ["shopeeItemIds", "templateSisi", "updatedAt"],
              );
              existing.shopeeItemIds = nextItemIds;
              existing.templateSisi = existingTpls;
              updatedProducts += 1;
            } else {
              unchangedProducts += 1;
            }

            if (unmatchedModelNames.length > 0) {
              unmatchedVariantsCount += unmatchedModelNames.length;
              if (issueProducts.length < 30) {
                issueProducts.push({
                  produkId: existing.id,
                  namaProduk: existing.namaProduk || item.itemName || "",
                  itemId: itemIdKey,
                  reason:
                    unmatchedModelNames.length +
                    " varian Shopee tidak cocok dengan Master Produk (" +
                    unmatchedModelNames.slice(0, 3).join(", ") +
                    (unmatchedModelNames.length > 3 ? ", ..." : "") +
                    ")",
                });
              }
            }
          } else {
            var nextHargaDef = Math.max(0, Math.round(Number(item.price) || 0));
            var nextPromoDef = Math.max(0, Math.round(Number(item.promoPrice) || 0));
            var nextStockDef = Math.max(0, Math.round(Number(item.stock) || 0));
            var prevHargaDef = Math.round(Number(existing.hargaDefault) || 0);
            var prevPromoDef = Math.round(Number(existing.promoPrice) || 0);
            var singleChanged =
              itemIdAdded ||
              prevHargaDef !== nextHargaDef ||
              prevPromoDef !== nextPromoDef;

            if (
              existingTpls.length === 1 &&
              (spNormalizeText(existingTpls[0].namaTemplate || "") === "standar" ||
                !Array.isArray(existingTpls[0].shopeeModelIds) ||
                !existingTpls[0].shopeeModelIds.length)
            ) {
              if (
                Math.round(Number(existingTpls[0].price) || 0) !== nextHargaDef ||
                Math.round(Number(existingTpls[0].promoPrice) || 0) !== nextPromoDef ||
                Math.round(Number(existingTpls[0].stock) || 0) !== nextStockDef
              ) {
                existingTpls[0].price = nextHargaDef;
                existingTpls[0].promoPrice = nextPromoDef;
                existingTpls[0].stock = nextStockDef;
                singleChanged = true;
              }
            }

            if (singleChanged) {
              fsSetDoc(
                "master_produk/" + existing.id,
                {
                  shopeeItemIds: nextItemIds,
                  hargaDefault: nextHargaDef,
                  promoPrice: nextPromoDef,
                  templateSisi: existingTpls,
                  updatedAt: fsTimestamp(),
                },
                ["shopeeItemIds", "hargaDefault", "promoPrice", "templateSisi", "updatedAt"],
              );
              existing.shopeeItemIds = nextItemIds;
              existing.hargaDefault = nextHargaDef;
              existing.promoPrice = nextPromoDef;
              existing.templateSisi = existingTpls;
              updatedProducts += 1;
              if (prevHargaDef !== nextHargaDef || prevPromoDef !== nextPromoDef) {
                updatedVariants += 1;
              }
            } else {
              unchangedProducts += 1;
            }
          }
        } catch (itemErr) {
          errors.push(
            "Harga item " +
              (item.itemId || item.itemName || i + 1) +
              ": " +
              ((itemErr && itemErr.message) || String(itemErr)),
          );
        }
      }
    }

    return {
      totalFetched: catalogItems.length,
      totalCount: Number(catalog.totalCount) || catalogItems.length,
      matchedProducts: matchedProducts,
      matchedItemIds: matchedItemIds,
      updatedProducts: updatedProducts,
      updatedVariants: updatedVariants,
      unchangedProducts: unchangedProducts,
      unmatchedShopeeItems: unmatchedShopeeItems,
      unmatchedVariantsCount: unmatchedVariantsCount,
      issueProducts: issueProducts,
      hasNextPage: Boolean(catalog.hasNextPage),
      nextOffset: Number(catalog.nextOffset) || 0,
      errors: errors,
    };
  } finally {
    lock.releaseLock();
  }
}

function handleShopeeSyncPricesToFirestoreAction(payload) {
  var fbCfg = getFirebaseServiceConfig();
  if (!fbCfg.configured) {
    return jsonResponse({
      success: false,
      code: "FIREBASE_SERVICE_ACCOUNT_MISSING",
      error:
        "Service Account Firebase belum diisi di Script Properties code.gs (FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY).",
    });
  }
  var result = syncShopeePricesToFirestore({
    offset: payload && payload.offset,
    pageSize: payload && payload.pageSize,
    maxItems: payload && payload.maxItems,
    itemStatus: payload && payload.itemStatus,
  });
  return jsonResponse({
    success: true,
    data: result,
  });
}

/**
 * Mengambil harga normal (original_price), promoPrice, dan stok live dari Shopee untuk hingga 20 item_id.
 */
function getShopeeLiveItemPrices(itemIds) {
  var rawIds = Array.isArray(itemIds) ? itemIds : [];
  var cleanIds = [];
  var seen = {};
  for (var i = 0; i < rawIds.length; i++) {
    var s = String(rawIds[i] || "").replace(/[^\d]/g, "").trim();
    if (!s || seen[s]) continue;
    seen[s] = true;
    cleanIds.push(s);
    if (cleanIds.length >= 20) break;
  }
  if (!cleanIds.length) {
    throw new Error("Minimal 1 Shopee item_id valid wajib dikirim.");
  }

  var accessToken = getValidShopeeAccessToken();
  var baseRes = shopeeRequestRaw("/api/v2/product/get_item_base_info", {
    method: "get",
    accessToken: accessToken,
    query: {
      item_id_list: cleanIds.join(","),
    },
  });
  var baseList =
    (baseRes && baseRes.response && baseRes.response.item_list) || [];
  var items = [];
  var errors = [];
  var returnedIds = {};

  for (var b = 0; b < baseList.length; b++) {
    var info = baseList[b] || {};
    var idStr = info.item_id ? String(info.item_id).trim() : "";
    if (idStr) {
      returnedIds[idStr] = true;
    }
    var itemStatusStr = String(info.item_status || "").toUpperCase().trim();
    var basePrice = spExtractShopeeOriginalPrice(info.price_info, 0);
    var basePromoPrice = spExtractShopeePromoPrice(info.price_info, basePrice);
    var baseStock = spExtractShopeeStock(info);
    var models = [];
    var modelFetchFailed = false;

    if (idStr && info.has_model !== false) {
      try {
        var modelRes = shopeeRequestRaw("/api/v2/product/get_model_list", {
          method: "get",
          accessToken: accessToken,
          query: {
            item_id: Number(idStr),
          },
        });
        var mResp = (modelRes && modelRes.response) || {};
        var extractedTiers = spExtractShopeeTierVariations(mResp);
        var tierLookup = extractedTiers.tierLookup;
        var rawModels = Array.isArray(mResp.model) ? mResp.model : [];
        for (var m = 0; m < rawModels.length; m++) {
          var md = rawModels[m] || {};
          var tIdxArr = Array.isArray(md.tier_index)
            ? md.tier_index
            : Array.isArray(md.standardise_tier_index)
              ? md.standardise_tier_index
              : [];
          var tierValues = [];
          var variantAttributes = {};
          for (var ti = 0; ti < tIdxArr.length; ti++) {
            var lk = tierLookup[ti];
            var optIdx = Number(tIdxArr[ti]);
            if (lk && lk.indexedOpts[optIdx] && lk.indexedOpts[optIdx].label) {
              var lbl = lk.indexedOpts[optIdx].label;
              tierValues.push(lbl);
              variantAttributes[lk.name] = lbl;
            }
          }
          if (!tierValues.length && extractedTiers && extractedTiers.optionIdMap) {
            var optIdArr = [];
            if (md.variation_option_id !== undefined && md.variation_option_id !== null) {
              optIdArr.push(String(md.variation_option_id).trim());
            }
            if (Array.isArray(md.variation_option_id_list)) {
              for (var oi = 0; oi < md.variation_option_id_list.length; oi++) {
                optIdArr.push(String(md.variation_option_id_list[oi] || "").trim());
              }
            }
            for (var oj = 0; oj < optIdArr.length; oj++) {
              var mOpt = extractedTiers.optionIdMap[optIdArr[oj]];
              if (mOpt && mOpt.label) {
                tierValues.push(mOpt.label);
                variantAttributes[mOpt.tierName] = mOpt.label;
              }
            }
          }
          var mdName = spCleanName(md.model_name || "", 120);
          if (!mdName && tierValues.length) {
            mdName = spCleanName(tierValues.join(", "), 120);
          }
          var mPrice = spExtractShopeeOriginalPrice(md.price_info, basePrice);
          var mPromo = spExtractShopeePromoPrice(md.price_info, mPrice);
          models.push({
            modelId: md.model_id ? String(md.model_id).trim() : "",
            modelName: mdName || "Standar",
            modelSku: String(md.model_sku || "").trim(),
            tierValues: tierValues,
            variantAttributes: variantAttributes,
            price: mPrice,
            promoPrice: mPromo,
            stock: spExtractShopeeStock(md),
          });
        }
      } catch (mErr) {
        modelFetchFailed = true;
        if (info.has_model === true) {
          errors.push(
            "Gagal ambil model item " +
              idStr +
              ": " +
              ((mErr && mErr.message) || String(mErr)),
          );
        }
      }
    }

    if (info.has_model === true && models.length === 0 && !modelFetchFailed) {
      errors.push(
        "Item ID " +
          idStr +
          " (" +
          spCleanName(info.item_name || "", 80) +
          ") memiliki variasi di Shopee, tetapi daftar model kosong atau gagal diambil.",
      );
    }

    items.push({
      itemId: idStr,
      itemName: spCleanName(info.item_name || "", 200),
      itemStatus: itemStatusStr,
      hasModel: Boolean(info.has_model || models.length > 0),
      price: basePrice,
      promoPrice: basePromoPrice,
      stock: baseStock,
      models: models,
    });
  }

  for (var c = 0; c < cleanIds.length; c++) {
    if (!returnedIds[cleanIds[c]]) {
      errors.push(
        "Item ID " +
          cleanIds[c] +
          " tidak ditemukan di Shopee (mungkin dihapus, diblokir, atau milik toko lain).",
      );
    }
  }

  return {
    items: items,
    errors: errors,
  };
}

function handleShopeeGetLiveItemPricesAction(payload) {
  var itemIds = payload && Array.isArray(payload.itemIds) ? payload.itemIds : [];
  var result = getShopeeLiveItemPrices(itemIds);
  return jsonResponse({
    success: true,
    data: result,
  });
}

/**
 * Mengubah harga normal (original_price) produk / varian di Shopee Open API v2.
 * Mendukung produk tanpa varian (model_id: 0) dan batch hingga 50 varian per panggilan.
 */
function updateShopeeProductPrice(payload) {
  var input = payload || {};
  var itemIdRaw = String(input.itemId || input.item_id || "").replace(/[^\d]/g, "");
  var itemId = Number(itemIdRaw);
  if (!itemIdRaw || !isFinite(itemId) || itemId <= 0) {
    throw new Error("itemId Shopee wajib berupa angka positif.");
  }

  var rawList = Array.isArray(input.priceList)
    ? input.priceList
    : Array.isArray(input.price_list)
      ? input.price_list
      : [];
  if (!rawList.length) {
    throw new Error("Daftar harga (priceList) tidak boleh kosong.");
  }

  var normalizedList = [];
  for (var i = 0; i < rawList.length; i++) {
    var entry = rawList[i] || {};
    var rawModel =
      entry.modelId !== undefined
        ? entry.modelId
        : entry.model_id !== undefined
          ? entry.model_id
          : 0;
    var modelIdStr = String(rawModel || "0").replace(/[^\d]/g, "");
    var modelId = modelIdStr ? Number(modelIdStr) : 0;
    var rawPrice =
      entry.originalPrice !== undefined
        ? entry.originalPrice
        : entry.original_price !== undefined
          ? entry.original_price
          : entry.price;
    var origPrice = Math.round(Number(rawPrice) || 0);
    if (!isFinite(origPrice) || origPrice <= 0) {
      throw new Error(
        "Harga varian (model_id: " + modelId + ") harus berupa angka bulat lebih dari 0.",
      );
    }
    normalizedList.push({
      model_id: modelId,
      original_price: origPrice,
    });
  }

  var accessToken = getValidShopeeAccessToken();
  var successList = [];
  var failureList = [];
  var warnings = [];

  for (var start = 0; start < normalizedList.length; start += 50) {
    var chunk = normalizedList.slice(start, start + 50);
    try {
      var res = shopeeRequestRaw("/api/v2/product/update_price", {
        method: "post",
        accessToken: accessToken,
        body: {
          item_id: itemId,
          price_list: chunk,
        },
      });
      if (res && res.warning) {
        warnings.push(String(res.warning));
      }
      if (res && res.error) {
        var topMsg = String(res.message || res.error);
        for (var eIdx = 0; eIdx < chunk.length; eIdx++) {
          failureList.push({
            modelId: String(chunk[eIdx].model_id || 0),
            failedReason: topMsg,
          });
        }
        continue;
      }
      var resp = (res && res.response) || {};
      var sArr = Array.isArray(resp.success_list) ? resp.success_list : [];
      var fArr = Array.isArray(resp.failure_list) ? resp.failure_list : [];

      for (var si = 0; si < sArr.length; si++) {
        successList.push({
          modelId: String(
            sArr[si].model_id !== undefined ? sArr[si].model_id : 0,
          ),
          originalPrice: Math.round(Number(sArr[si].original_price) || 0),
        });
      }
      for (var fi = 0; fi < fArr.length; fi++) {
        failureList.push({
          modelId: String(
            fArr[fi].model_id !== undefined ? fArr[fi].model_id : 0,
          ),
          failedReason: String(
            fArr[fi].failed_reason ||
              fArr[fi].failed_reason_msg ||
              "Gagal memperbarui harga di Shopee",
          ),
        });
      }

      // Fallback bila Shopee tidak mengembalikan success_list maupun failure_list namun tanpa error
      if (!sArr.length && !fArr.length) {
        for (var ci = 0; ci < chunk.length; ci++) {
          successList.push({
            modelId: String(chunk[ci].model_id || 0),
            originalPrice: chunk[ci].original_price,
          });
        }
      }
    } catch (chunkErr) {
      var errMsg =
        (chunkErr && chunkErr.message) || "Gagal menghubungi endpoint update_price Shopee.";
      for (var ce = 0; ce < chunk.length; ce++) {
        failureList.push({
          modelId: String(chunk[ce].model_id || 0),
          failedReason: errMsg,
        });
      }
    }
  }

  return {
    itemId: itemIdRaw,
    successList: successList,
    failureList: failureList,
    totalRequested: normalizedList.length,
    totalSuccess: successList.length,
    totalFailed: failureList.length,
    warning: warnings.join(" | "),
  };
}

function handleShopeeUpdatePriceAction(payload) {
  var result = updateShopeeProductPrice(payload || {});
  return jsonResponse({
    success: true,
    data: result,
  });
}

/* =====================================================================
 * RIWAYAT PESANAN LANGSUNG DARI API SHOPEE &
 * RATA-RATA POTONGAN PER PRODUK (SCHEDULE 6 JAM)
 * ===================================================================== */

var SHOPEE_AVG_FEE_TRIGGER_FN = "syncShopeeAverageFeesTrigger";
var SHOPEE_HISTORY_LIMIT_CHOICES = [10, 30, 50, 70, 100];

function spNormalizeHistorySampleLimit(raw) {
  var n = Number(raw);
  for (var i = 0; i < SHOPEE_HISTORY_LIMIT_CHOICES.length; i++) {
    if (SHOPEE_HISTORY_LIMIT_CHOICES[i] === n) return n;
  }
  return 30;
}

function spNormalizeLookbackMonths(raw) {
  var n = Math.round(Number(raw));
  if (!isFinite(n) || n < 1) return 6;
  return Math.min(24, n);
}

function spIsExcludedHistoryStatus(statusCode) {
  var st = String(statusCode || "").toUpperCase().trim();
  return st === "UNPAID" || st === "CANCELLED" || st === "IN_CANCEL";
}

function spExtractOrderEscrowSummary(order, escrowRaw) {
  var status = String((order && order.order_status) || "").toUpperCase().trim();
  var inc = escrowRaw && escrowRaw.order_income ? escrowRaw.order_income : null;
  var totalOrderAmount = Number((order && order.total_amount) || 0);

  if (!inc) {
    var fallbackGross = Math.round(totalOrderAmount);
    return {
      escrowStatus: "unavailable",
      grossSales: fallbackGross,
      originalPrice: fallbackGross,
      sellerDiscount: 0,
      commissionFee: 0,
      serviceFee: 0,
      sellerTransactionFee: 0,
      orderProcessingFee: 0,
      voucherFromSeller: 0,
      amsCommissionFee: 0,
      totalShopeeDeductions: 0,
      escrowAmount: fallbackGross,
      feePercent: 0,
    };
  }

  var originalPrice = Math.round(
    Number(inc.original_price || inc.cost_of_goods_sold || totalOrderAmount || 0),
  );
  var sellerDiscount = Math.round(Math.abs(Number(inc.seller_discount || 0)));
  var grossSales = Math.round(
    Number(
      inc.cost_of_goods_sold !== undefined && inc.cost_of_goods_sold !== null
        ? inc.cost_of_goods_sold
        : originalPrice - sellerDiscount || totalOrderAmount || 0,
    ),
  );
  var commissionFee = Math.round(Math.abs(Number(inc.commission_fee || 0)));
  var serviceFee = Math.round(Math.abs(Number(inc.service_fee || 0)));
  var sellerTransactionFee = Math.round(
    Math.abs(Number(inc.seller_transaction_fee || 0)),
  );
  var orderProcessingFee = Math.round(
    Math.abs(Number(inc.seller_order_processing_fee || inc.order_processing_fee || 0)),
  );
  var voucherFromSeller = Math.round(Math.abs(Number(inc.voucher_from_seller || 0)));
  var amsCommissionFee = Math.round(
    Math.abs(Number(inc.order_ams_commission_fee || 0)),
  );

  var rawEscrow =
    inc.escrow_amount_after_adjustment !== undefined &&
    inc.escrow_amount_after_adjustment !== null
      ? Number(inc.escrow_amount_after_adjustment)
      : Number(inc.escrow_amount || 0);
  var escrowAmount = Math.round(rawEscrow);
  var totalShopeeDeductions = Math.max(0, Math.round(grossSales - escrowAmount));
  var feePercent =
    grossSales > 0
      ? Math.round((totalShopeeDeductions / grossSales) * 1000) / 10
      : 0;

  return {
    escrowStatus: status === "COMPLETED" ? "final" : "estimated",
    grossSales: grossSales,
    originalPrice: originalPrice,
    sellerDiscount: sellerDiscount,
    commissionFee: commissionFee,
    serviceFee: serviceFee,
    sellerTransactionFee: sellerTransactionFee,
    orderProcessingFee: orderProcessingFee,
    voucherFromSeller: voucherFromSeller,
    amsCommissionFee: amsCommissionFee,
    totalShopeeDeductions: totalShopeeDeductions,
    escrowAmount: escrowAmount,
    feePercent: feePercent,
  };
}

/**
 * Memindai detail pesanan non-batal terbaru dari API Shopee secara mundur per blok 14 hari
 * tanpa filter status (1 panggilan get_order_list per blok).
 * Menghentikan pemindaian segera jika onBatchCallback mengembalikan true.
 */
function spScanShopeeOrderDetailsBackwards(accessToken, opts, onBatchCallback) {
  var o = opts || {};
  var nowSec = Math.floor(Date.now() / 1000);
  var maxLookbackDays = Math.min(730, Math.max(15, Number(o.maxLookbackDays) || 180));
  var earliestSec = nowSec - maxLookbackDays * 24 * 60 * 60;
  var windowSpanSec = 15 * 24 * 60 * 60 - 60;
  var windowStepSec = 14 * 24 * 60 * 60;
  var maxRuntimeMs = Math.max(15000, Number(o.maxRuntimeMs) || 45000);
  var maxPagesPerWindow = Math.min(20, Math.max(1, Number(o.maxPagesPerWindow) || 8));
  var minUnconditionalWindows = 6; // ~84 hari
  var stopAfterEmptyStreak = 4; // berhenti bila ~56 hari kosong berturut-turut setelah 84 hari
  var startedAtMs = Date.now();

  var seenSn = {};
  var windowsScanned = 0;
  var totalDetailsFetched = 0;
  var emptyStreak = 0;
  var truncatedByBudget = false;
  var stopRequested = false;

  for (var winEnd = nowSec; winEnd > earliestSec; winEnd -= windowStepSec) {
    if (Date.now() - startedAtMs >= maxRuntimeMs) {
      truncatedByBudget = true;
      break;
    }

    var winStart = Math.max(earliestSec, winEnd - windowSpanSec);
    var windowSns = [];
    var cursor = "";

    for (var page = 0; page < maxPagesPerWindow; page++) {
      if (Date.now() - startedAtMs >= maxRuntimeMs) {
        truncatedByBudget = true;
        break;
      }

      var listRes = shopeeRequestRaw("/api/v2/order/get_order_list", {
        method: "get",
        accessToken: accessToken,
        query: {
          time_range_field: "create_time",
          time_from: winStart,
          time_to: winEnd,
          page_size: 100,
          cursor: cursor,
        },
      });
      var respObj = (listRes && listRes.response) || {};
      var rawList = Array.isArray(respObj.order_list) ? respObj.order_list : [];
      for (var i = 0; i < rawList.length; i++) {
        var rSn =
          rawList[i] && rawList[i].order_sn
            ? String(rawList[i].order_sn).trim()
            : "";
        if (rSn && !seenSn[rSn]) {
          seenSn[rSn] = true;
          windowSns.push(rSn);
        }
      }
      if (!respObj.more || !respObj.next_cursor) break;
      cursor = respObj.next_cursor;
    }

    windowsScanned += 1;
    if (!windowSns.length) {
      emptyStreak += 1;
      if (
        windowsScanned >= minUnconditionalWindows &&
        emptyStreak >= stopAfterEmptyStreak
      ) {
        break;
      }
      continue;
    }
    emptyStreak = 0;

    for (var start = 0; start < windowSns.length; start += 50) {
      if (Date.now() - startedAtMs >= maxRuntimeMs) {
        truncatedByBudget = true;
        break;
      }
      var snChunk = windowSns.slice(start, start + 50);
      var detailRes = shopeeRequestRaw("/api/v2/order/get_order_detail", {
        method: "get",
        accessToken: accessToken,
        query: {
          order_sn_list: snChunk.join(","),
          response_optional_fields: "buyer_username,item_list,total_amount,pay_time",
        },
      });
      var dList =
        (detailRes && detailRes.response && detailRes.response.order_list) || [];
      var validOrders = [];
      for (var d = 0; d < dList.length; d++) {
        var ord = dList[d];
        if (!ord || !ord.order_sn) continue;
        if (spIsExcludedHistoryStatus(ord.order_status)) continue;
        validOrders.push(ord);
      }
      totalDetailsFetched += validOrders.length;

      if (validOrders.length && typeof onBatchCallback === "function") {
        if (onBatchCallback(validOrders) === true) {
          stopRequested = true;
          break;
        }
      }
    }

    if (stopRequested || truncatedByBudget) break;
  }

  return {
    windowsScanned: windowsScanned,
    totalDetailsFetched: totalDetailsFetched,
    truncatedByBudget: truncatedByBudget,
  };
}

function spComputeAvgFeeStatsFromEntries(entries, escrowMap, sampleLimit) {
  var list = Array.isArray(entries) ? entries : [];
  var singleGross = 0;
  var singleDed = 0;
  var singlePctSum = 0;
  var singleCount = 0;

  var allGross = 0;
  var allDed = 0;
  var allPctSum = 0;
  var allCount = 0;

  for (var i = 0; i < list.length; i++) {
    var ent = list[i];
    if (!ent || !ent.order || !ent.order.order_sn) continue;
    var sn = String(ent.order.order_sn).trim();
    var esc = escrowMap[sn];
    if (!esc) continue;
    var fin = spExtractOrderEscrowSummary(ent.order, esc);
    if (fin.escrowStatus === "unavailable" || fin.grossSales <= 0) continue;

    allGross += fin.grossSales;
    allDed += fin.totalShopeeDeductions;
    allPctSum += fin.feePercent;
    allCount += 1;

    if (!ent.isMultiProductOrder) {
      singleGross += fin.grossSales;
      singleDed += fin.totalShopeeDeductions;
      singlePctSum += fin.feePercent;
      singleCount += 1;
    }
  }

  // Utamakan pesanan tunggal bila tersedia agar potongan produk tidak tercampur
  var useSingle = singleCount >= 3 || (singleCount > 0 && singleCount >= Math.ceil(allCount / 2));
  var finalGross = useSingle ? singleGross : allGross;
  var finalDed = useSingle ? singleDed : allDed;
  var finalPctSum = useSingle ? singlePctSum : allPctSum;
  var finalCount = useSingle ? singleCount : allCount;

  return {
    avgFeePercent:
      finalGross > 0 ? Math.round((finalDed / finalGross) * 1000) / 10 : 0,
    simpleAvgFeePercent:
      finalCount > 0 ? Math.round((finalPctSum / finalCount) * 10) / 10 : 0,
    sampleCount: finalCount,
    singleOrderCount: singleCount,
    sampleLimit: sampleLimit,
    totalGrossSales: Math.round(finalGross),
    totalDeductions: Math.round(finalDed),
    updatedAt: new Date().toISOString(),
  };
}

function spBuildHistoryOrdersOut(selected, escrowMap) {
  var list = Array.isArray(selected) ? selected : [];
  var out = [];
  for (var k = 0; k < list.length; k++) {
    var ent = list[k];
    if (!ent || !ent.order || !ent.order.order_sn) continue;
    var ord = ent.order;
    var sn = String(ord.order_sn).trim();
    var fin = spExtractOrderEscrowSummary(ord, escrowMap[sn]);
    var matchedItems = Array.isArray(ent.matchedItems) ? ent.matchedItems : [];
    var qty = 0;
    var varParts = [];
    var itemsSummary = [];

    for (var m = 0; m < matchedItems.length; m++) {
      var mi = matchedItems[m] || {};
      var mQty = Math.max(
        0,
        Number(mi.model_quantity_purchased || mi.quantity || 1) || 0,
      );
      qty += mQty;
      var mName = spCleanName(mi.model_name || "", 100);
      varParts.push(mName ? mQty + "x " + mName : mQty + " pcs");
      itemsSummary.push({
        itemId: mi.item_id ? String(mi.item_id).trim() : "",
        modelId: mi.model_id ? String(mi.model_id).trim() : "",
        modelName: mName,
        qty: mQty,
      });
    }

    var stCode = String(ord.order_status || "").toUpperCase().trim();
    out.push({
      orderSn: sn,
      buyerName: String(ord.buyer_username || "-"),
      statusCode: stCode,
      statusLabel: spMapShopeeStatusLabel(stCode),
      createTime: Number(ent.createTime || ord.create_time) || 0,
      qty: qty,
      items: itemsSummary,
      variantSummary: varParts.join(", "),
      isMultiProductOrder: Boolean(ent.isMultiProductOrder),
      grossSales: fin.grossSales,
      totalShopeeDeductions: fin.totalShopeeDeductions,
      escrowAmount: fin.escrowAmount,
      escrowStatus: fin.escrowStatus,
      feePercent: fin.feePercent,
      commissionFee: fin.commissionFee,
      serviceFee: fin.serviceFee,
      sellerTransactionFee: fin.sellerTransactionFee,
      orderProcessingFee: fin.orderProcessingFee,
    });
  }
  return out;
}

/**
 * Mengambil riwayat pesanan (10 / 30 / 50 / 70 / 100) untuk 1 produk langsung dari API Shopee.
 */
function fetchShopeeProductOrderHistory(payload) {
  var input = payload || {};
  var sampleLimit = spNormalizeHistorySampleLimit(input.limit);
  var produkId = String(input.produkId || "").trim();
  var rawItemIds = Array.isArray(input.itemIds) ? input.itemIds : [];
  var itemIdSet = {};
  var hasItemIds = false;
  for (var i = 0; i < rawItemIds.length; i++) {
    var cleanId = String(rawItemIds[i] || "").replace(/[^\d]/g, "").trim();
    if (cleanId) {
      itemIdSet[cleanId] = true;
      hasItemIds = true;
    }
  }
  var normProductName = spNormalizeText(input.productName || "");
  if (!hasItemIds && !normProductName) {
    throw new Error("itemIds atau productName wajib diisi.");
  }

  var accessToken = getValidShopeeAccessToken();
  var singleMatched = [];
  var multiMatched = [];
  var seenMatchedSn = {};

  var lookbackMonths = null;
  if (input.lookbackMonths !== undefined && input.lookbackMonths !== null && input.lookbackMonths !== "") {
    lookbackMonths = spNormalizeLookbackMonths(input.lookbackMonths);
  } else if (input.maxLookbackDays) {
    lookbackMonths = spNormalizeLookbackMonths(Math.round(Number(input.maxLookbackDays) / 30));
  } else {
    try {
      var fbFeeCfg = getFirebaseServiceConfig();
      if (fbFeeCfg.configured) {
        var feeSettingsDoc = fsGetDoc("app_settings/shopee_price_fees") || {};
        lookbackMonths = spNormalizeLookbackMonths(feeSettingsDoc.historyLookbackMonths);
      }
    } catch (cfgErr) {
      // gunakan default 6 bulan
    }
    if (!lookbackMonths) lookbackMonths = 6;
  }
  var maxLookbackDays = input.maxLookbackDays
    ? Math.min(730, Math.max(15, Number(input.maxLookbackDays)))
    : lookbackMonths * 30;

  var scanInfo = spScanShopeeOrderDetailsBackwards(
    accessToken,
    {
      maxLookbackDays: maxLookbackDays,
      maxRuntimeMs: 210000,
    },
    function (batch) {
      for (var b = 0; b < batch.length; b++) {
        var ord = batch[b];
        var sn = String(ord.order_sn || "").trim();
        if (!sn || seenMatchedSn[sn]) continue;

        var items = Array.isArray(ord.item_list) ? ord.item_list : [];
        var matchedItems = [];
        for (var j = 0; j < items.length; j++) {
          var it = items[j] || {};
          var itId = it.item_id ? String(it.item_id).trim() : "";
          var itName = spNormalizeText(it.item_name || "");
          var hit =
            (itId && itemIdSet[itId]) ||
            (!hasItemIds && normProductName && itName === normProductName);
          if (hit) {
            matchedItems.push(it);
          }
        }
        if (!matchedItems.length) continue;

        seenMatchedSn[sn] = true;
        var isMulti = matchedItems.length < items.length;
        var entry = {
          order: ord,
          matchedItems: matchedItems,
          isMultiProductOrder: isMulti,
          createTime: Number(ord.create_time) || 0,
        };
        if (isMulti) {
          multiMatched.push(entry);
        } else {
          singleMatched.push(entry);
        }

        if (singleMatched.length + multiMatched.length >= sampleLimit) {
          return true;
        }
      }
      return false;
    },
  );

  var combined = singleMatched.concat(multiMatched);
  combined.sort(function (a, b) {
    return b.createTime - a.createTime;
  });
  var selected = combined.slice(0, sampleLimit);

  var selectedSns = selected.map(function (e) {
    return String(e.order.order_sn).trim();
  });
  var escrowResult = fetchShopeeEscrowBatch(selectedSns, accessToken);
  var escrowMap = escrowResult.escrowMap || {};

  var ordersOut = spBuildHistoryOrdersOut(selected, escrowMap);

  var avgStats = spComputeAvgFeeStatsFromEntries(selected, escrowMap, sampleLimit);

  // Perbarui cache rata-rata potongan & riwayat pesanan (1 doc per produk) di Firestore
  // Jangan timpa data yang lebih lengkap bila pemindaian terpotong batas waktu API (truncatedByBudget).
  var cachePreserved = false;
  if (produkId) {
    try {
      var fbCfg = getFirebaseServiceConfig();
      if (fbCfg.configured) {
        if (avgStats.sampleCount > 0) {
          var existingDoc = fsGetDoc("app_settings/shopee_product_avg_fees") || {};
          var byProdukId =
            existingDoc.byProdukId && typeof existingDoc.byProdukId === "object"
              ? existingDoc.byProdukId
              : {};
          var existingAvg = byProdukId[produkId];
          var keepExistingAvg =
            Boolean(scanInfo.truncatedByBudget) &&
            existingAvg &&
            Number(existingAvg.sampleCount) > Number(avgStats.sampleCount);
          if (keepExistingAvg) {
            cachePreserved = true;
          } else {
            byProdukId[produkId] = avgStats;
            fsSetDoc(
              "app_settings/shopee_product_avg_fees",
              {
                byProdukId: byProdukId,
                updatedAt: fsTimestamp(),
              },
              ["byProdukId", "updatedAt"],
            );
          }
        }
        var existingHist = fsGetDoc("shopee_product_history/" + produkId);
        var keepExistingHist =
          Boolean(scanInfo.truncatedByBudget) &&
          existingHist &&
          Array.isArray(existingHist.orders) &&
          existingHist.orders.length > ordersOut.length;
        if (keepExistingHist) {
          cachePreserved = true;
        } else {
          fsSetDoc("shopee_product_history/" + produkId, {
            produkId: produkId,
            orders: ordersOut,
            avgStats: avgStats,
            sampleLimit: sampleLimit,
            lookbackMonths: lookbackMonths,
            truncatedByBudget: Boolean(scanInfo.truncatedByBudget),
            windowsScanned: Number(scanInfo.windowsScanned) || 0,
            savedAt: new Date().toISOString(),
            updatedAt: fsTimestamp(),
          });
        }
      }
    } catch (saveErr) {
      // Abaikan kegagalan cache agar riwayat API tetap kembali ke user
    }
  }

  return {
    orders: ordersOut,
    avgStats: avgStats,
    sampleLimit: sampleLimit,
    lookbackMonths: lookbackMonths,
    windowsScanned: Number(scanInfo.windowsScanned) || 0,
    truncatedByBudget: Boolean(scanInfo.truncatedByBudget),
    cachePreserved: cachePreserved,
  };
}

function handleShopeeFetchProductOrderHistoryAction(payload) {
  var result = fetchShopeeProductOrderHistory(payload || {});
  return jsonResponse({
    success: true,
    data: result,
  });
}

/**
 * Menghitung rata-rata potongan Shopee (%) per produk dalam 1 kali jalan (single-pass)
 * dan menyimpan hasilnya ke 1 dokumen Firestore: app_settings/shopee_product_avg_fees.
 */
function syncShopeeProductAverageFees(options) {
  var opts = options || {};
  var fbCfg = getFirebaseServiceConfig();
  if (!fbCfg.configured) {
    throw new Error(
      "Service Account Firebase belum diisi di Script Properties (FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY).",
    );
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return {
      skipped: true,
      reason: "avg_fee_sync_in_progress",
      sampleLimit: 30,
      totalProductsAnalyzed: 0,
      globalAvgFeePercent: 0,
      byProdukId: {},
      lastRunAt: new Date().toISOString(),
      lastRunSummary: "Pengecekan rata-rata potongan sedang berjalan.",
    };
  }

  try {
    var settingsDoc = fsGetDoc("app_settings/shopee_price_fees") || {};
    var sampleLimit = spNormalizeHistorySampleLimit(
      opts.sampleLimit !== undefined
        ? opts.sampleLimit
        : settingsDoc.historySampleLimit,
    );
    var lookbackMonths = spNormalizeLookbackMonths(
      opts.lookbackMonths !== undefined && opts.lookbackMonths !== null && opts.lookbackMonths !== ""
        ? opts.lookbackMonths
        : opts.maxLookbackDays
          ? Math.round(Number(opts.maxLookbackDays) / 30)
          : settingsDoc.historyLookbackMonths,
    );
    var maxLookbackDays = opts.maxLookbackDays
      ? Math.min(730, Math.max(15, Number(opts.maxLookbackDays)))
      : lookbackMonths * 30;

    var produkList = fsListCollection("master_produk");
    var byItemId = {};
    var byNormName = {};
    var linkedProductIds = [];
    var singleBuckets = {};
    var multiBuckets = {};

    for (var p = 0; p < produkList.length; p++) {
      var prod = produkList[p];
      if (!prod || !prod.id) continue;
      var pid = String(prod.id);
      var itemIds = Array.isArray(prod.shopeeItemIds) ? prod.shopeeItemIds : [];
      var hasLinked = false;
      for (var ii = 0; ii < itemIds.length; ii++) {
        var cleanId = String(itemIds[ii] || "").replace(/[^\d]/g, "").trim();
        if (!cleanId) continue;
        hasLinked = true;
        if (!byItemId[cleanId]) byItemId[cleanId] = [];
        if (byItemId[cleanId].indexOf(pid) === -1) {
          byItemId[cleanId].push(pid);
        }
      }
      var normName = spNormalizeText(prod.namaProduk || "");
      if (normName && !byNormName[normName]) {
        byNormName[normName] = pid;
      }
      if (hasLinked) {
        linkedProductIds.push(pid);
        singleBuckets[pid] = [];
        multiBuckets[pid] = [];
      }
    }

    if (!linkedProductIds.length) {
      var emptyMsg = "Belum ada Master Produk yang terhubung dengan Shopee Item ID.";
      var emptyPayload = {
        byProdukId: {},
        globalAvgFeePercent: 0,
        sampleLimit: sampleLimit,
        totalProductsAnalyzed: 0,
        totalLinkedProducts: 0,
        totalOrdersScanned: 0,
        lastRunAt: new Date().toISOString(),
        lastRunSummary: emptyMsg,
        lastSource: String(opts.source || "manual"),
        lastError: "",
        updatedAt: fsTimestamp(),
      };
      fsSetDoc("app_settings/shopee_product_avg_fees", emptyPayload);
      return emptyPayload;
    }

    var accessToken = getValidShopeeAccessToken();
    var seenByProd = {};
    for (var lp = 0; lp < linkedProductIds.length; lp++) {
      seenByProd[linkedProductIds[lp]] = {};
    }

    var scanInfo = spScanShopeeOrderDetailsBackwards(
      accessToken,
      {
        maxLookbackDays: maxLookbackDays,
        maxRuntimeMs: 210000,
      },
      function (batch) {
        for (var b = 0; b < batch.length; b++) {
          var ord = batch[b];
          var sn = String(ord.order_sn || "").trim();
          var items = Array.isArray(ord.item_list) ? ord.item_list : [];
          if (!items.length) continue;

          var matchedPidMap = {};
          var matchedItemsByPid = {};
          var unmatchedCount = 0;
          for (var j = 0; j < items.length; j++) {
            var it = items[j] || {};
            var itId = it.item_id ? String(it.item_id).trim() : "";
            var foundPids = itId && byItemId[itId] ? byItemId[itId] : null;
            if (!foundPids || !foundPids.length) {
              var itNorm = spNormalizeText(it.item_name || "");
              if (itNorm && byNormName[itNorm]) {
                foundPids = [byNormName[itNorm]];
              }
            }
            if (foundPids && foundPids.length) {
              for (var fp = 0; fp < foundPids.length; fp++) {
                var mPid = foundPids[fp];
                if (singleBuckets[mPid]) {
                  matchedPidMap[mPid] = true;
                  if (!matchedItemsByPid[mPid]) matchedItemsByPid[mPid] = [];
                  matchedItemsByPid[mPid].push(it);
                }
              }
            } else {
              unmatchedCount += 1;
            }
          }

          var matchedPids = Object.keys(matchedPidMap);
          if (!matchedPids.length) continue;
          var isMultiOrder = matchedPids.length > 1 || unmatchedCount > 0;

          for (var mp = 0; mp < matchedPids.length; mp++) {
            var targetPid = matchedPids[mp];
            if (seenByProd[targetPid][sn]) continue;
            var sLen = singleBuckets[targetPid].length;
            var mLen = multiBuckets[targetPid].length;
            if (!isMultiOrder) {
              if (sLen < sampleLimit) {
                seenByProd[targetPid][sn] = true;
                singleBuckets[targetPid].push({
                  order: ord,
                  matchedItems: matchedItemsByPid[targetPid] || [],
                  isMultiProductOrder: false,
                });
              }
            } else if (sLen + mLen < sampleLimit) {
              seenByProd[targetPid][sn] = true;
              multiBuckets[targetPid].push({
                order: ord,
                matchedItems: matchedItemsByPid[targetPid] || [],
                isMultiProductOrder: true,
              });
            }
          }
        }

        // Berhenti lebih cepat bila seluruh produk sudah mencapai sampleLimit
        var allFull = true;
        for (var chk = 0; chk < linkedProductIds.length; chk++) {
          var cPid = linkedProductIds[chk];
          if (singleBuckets[cPid].length + multiBuckets[cPid].length < sampleLimit) {
            allFull = false;
            break;
          }
        }
        return allFull;
      },
    );

    // Kumpulkan semua order_sn unik yang akan diambil escrow-nya
    var selectedByProd = {};
    var uniqueSnMap = {};
    var uniqueOrderBySn = {};
    for (var s = 0; s < linkedProductIds.length; s++) {
      var sPid = linkedProductIds[s];
      var merged = singleBuckets[sPid]
        .concat(multiBuckets[sPid])
        .sort(function (a, b) {
          return (Number(b.order.create_time) || 0) - (Number(a.order.create_time) || 0);
        })
        .slice(0, sampleLimit);
      selectedByProd[sPid] = merged;
      for (var ms = 0; ms < merged.length; ms++) {
        var mSn = String(merged[ms].order.order_sn || "").trim();
        if (mSn && !uniqueSnMap[mSn]) {
          uniqueSnMap[mSn] = true;
          uniqueOrderBySn[mSn] = merged[ms].order;
        }
      }
    }

    var allUniqueSns = Object.keys(uniqueSnMap);
    var escrowResult = fetchShopeeEscrowBatch(allUniqueSns, accessToken);
    var escrowMap = escrowResult.escrowMap || {};

    var byProdukId = {};
    var historyByProdukId = {};
    var totalPreloadedOrders = 0;
    var totalProductsAnalyzed = 0;
    var historySavedIso = new Date().toISOString();
    for (var r = 0; r < linkedProductIds.length; r++) {
      var rPid = linkedProductIds[r];
      var st = spComputeAvgFeeStatsFromEntries(
        selectedByProd[rPid],
        escrowMap,
        sampleLimit,
      );
      if (st.sampleCount > 0) {
        byProdukId[rPid] = st;
        totalProductsAnalyzed += 1;
      }
      // Simpan cache riwayat pesanan untuk SEMUA produk (termasuk 0 pesanan) agar buka modal instan tanpa loading API
      var histOrders = spBuildHistoryOrdersOut(selectedByProd[rPid], escrowMap);
      var histPayload = {
        produkId: rPid,
        orders: histOrders,
        avgStats: st,
        sampleLimit: sampleLimit,
        lookbackMonths: lookbackMonths,
        truncatedByBudget: Boolean(scanInfo.truncatedByBudget),
        windowsScanned: Number(scanInfo.windowsScanned) || 0,
        savedAt: historySavedIso,
      };
      if (totalPreloadedOrders + histOrders.length <= 2500) {
        historyByProdukId[rPid] = histPayload;
        totalPreloadedOrders += histOrders.length;
      }
      try {
        fsSetDoc("shopee_product_history/" + rPid, {
          produkId: rPid,
          orders: histOrders,
          avgStats: st,
          sampleLimit: sampleLimit,
          lookbackMonths: lookbackMonths,
          truncatedByBudget: Boolean(scanInfo.truncatedByBudget),
          windowsScanned: Number(scanInfo.windowsScanned) || 0,
          savedAt: historySavedIso,
          updatedAt: fsTimestamp(),
        });
      } catch (histSaveErr) {
        // Jangan hentikan sync rata-rata global bila 1 produk gagal simpan cache
      }
    }

    // Rata-rata global lintas semua pesanan unik dengan escrow valid
    var globalGross = 0;
    var globalDed = 0;
    for (var g = 0; g < allUniqueSns.length; g++) {
      var gSn = allUniqueSns[g];
      var gEsc = escrowMap[gSn];
      if (!gEsc) continue;
      var gFin = spExtractOrderEscrowSummary(uniqueOrderBySn[gSn], gEsc);
      if (gFin.escrowStatus === "unavailable" || gFin.grossSales <= 0) continue;
      globalGross += gFin.grossSales;
      globalDed += gFin.totalShopeeDeductions;
    }
    var globalAvgFeePercent =
      globalGross > 0 ? Math.round((globalDed / globalGross) * 1000) / 10 : 0;

    var lastRunAt = new Date().toISOString();
    var lastRunSummary =
      totalProductsAnalyzed +
      " dari " +
      linkedProductIds.length +
      " produk dianalisis (" +
      lookbackMonths +
      " bln terakhir, sampel maks. " +
      sampleLimit +
      " psn, rata-rata global " +
      globalAvgFeePercent +
      "%).";

    var savedObj = {
      byProdukId: byProdukId,
      globalAvgFeePercent: globalAvgFeePercent,
      sampleLimit: sampleLimit,
      lookbackMonths: lookbackMonths,
      totalProductsAnalyzed: totalProductsAnalyzed,
      totalLinkedProducts: linkedProductIds.length,
      totalOrdersScanned: scanInfo.totalDetailsFetched,
      lastRunAt: lastRunAt,
      lastRunSummary: lastRunSummary,
      lastSource: String(opts.source || "manual"),
      lastError: "",
      updatedAt: fsTimestamp(),
    };
    fsSetDoc("app_settings/shopee_product_avg_fees", savedObj);

    return {
      byProdukId: byProdukId,
      historyByProdukId: historyByProdukId,
      globalAvgFeePercent: globalAvgFeePercent,
      sampleLimit: sampleLimit,
      lookbackMonths: lookbackMonths,
      totalProductsAnalyzed: totalProductsAnalyzed,
      totalLinkedProducts: linkedProductIds.length,
      totalOrdersScanned: scanInfo.totalDetailsFetched,
      lastRunAt: lastRunAt,
      lastRunSummary: lastRunSummary,
      truncatedByBudget: scanInfo.truncatedByBudget,
    };
  } finally {
    lock.releaseLock();
  }
}

function syncShopeeAverageFeesTrigger() {
  return syncShopeeProductAverageFees({ source: "trigger_6h" });
}

function hasShopeeAvgFeesTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === SHOPEE_AVG_FEE_TRIGGER_FN) {
      return true;
    }
  }
  return false;
}

function hapusTriggerShopeeAvgFees() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === SHOPEE_AVG_FEE_TRIGGER_FN) {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}

function pasangTriggerShopeeAvgFees() {
  hapusTriggerShopeeAvgFees();
  ScriptApp.newTrigger(SHOPEE_AVG_FEE_TRIGGER_FN)
    .timeBased()
    .everyHours(6)
    .create();
  Logger.log(
    "Trigger syncShopeeAverageFeesTrigger berhasil dipasang (berjalan tiap 6 jam).",
  );
}

function handleShopeeRunAverageFeeSyncAction(payload) {
  var fbCfg = getFirebaseServiceConfig();
  if (!fbCfg.configured) {
    return jsonResponse({
      success: false,
      code: "FIREBASE_SERVICE_ACCOUNT_MISSING",
      error:
        "Service Account Firebase belum diisi di Script Properties code.gs (FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY).",
    });
  }
  var result = syncShopeeProductAverageFees({
    source: "manual_web",
    sampleLimit: payload && payload.sampleLimit,
    lookbackMonths: payload && payload.lookbackMonths,
    maxLookbackDays: payload && payload.maxLookbackDays,
  });
  return jsonResponse({
    success: true,
    data: result,
  });
}

function handleShopeeSetAverageFeeTriggerAction(payload) {
  var enabled = Boolean(payload && payload.enabled);
  if (enabled) {
    pasangTriggerShopeeAvgFees();
  } else {
    hapusTriggerShopeeAvgFees();
  }
  var active = hasShopeeAvgFeesTrigger();
  return jsonResponse({
    success: true,
    data: {
      enabled: active,
      hasAvgFeeTrigger: active,
      message: active
        ? "Schedule cek rata-rata potongan (tiap 6 jam di code.gs) berhasil diaktifkan."
        : "Schedule cek rata-rata potongan di code.gs berhasil dinonaktifkan.",
    },
  });
}

function handleShopeeGetAverageFeeTriggerStatusAction() {
  var active = hasShopeeAvgFeesTrigger();
  return jsonResponse({
    success: true,
    data: {
      enabled: active,
      hasAvgFeeTrigger: active,
    },
  });
}
