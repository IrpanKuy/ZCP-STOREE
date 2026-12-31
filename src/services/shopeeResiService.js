/**
 * Service Orkestrasi Cetak Resi Shopee Massal (1 File PDF Tunggal)
 * Mengambil resi resmi Shopee per batch melalui code.gs (Shopee OpenAPI v2),
 * lalu menggabungkan seluruh PDF di browser memakai pdf-lib.
 */
import { PDFDocument } from 'pdf-lib';
import { ZcpShopeeGatewayService } from './shopeeGatewayService.js';
import { ZcpPesananService } from './pesananService.js';
import { ZcpActivityLogService } from './activityLogService.js';

var DOC_TYPES = [
  {
    value: 'THERMAL_AIR_WAYBILL',
    label: 'Thermal (100×150 mm / A6)'
  },
  {
    value: 'NORMAL_AIR_WAYBILL',
    label: 'Normal (A4)'
  }
];

function isOrderEligibleForShopeeResi(order) {
  if (!order || typeof order !== 'object') return false;
  var sn = String(order.shopeeOrderSn || '').trim();
  if (!sn) return false;
  var status = String(order.shopeeOrderStatus || '').toUpperCase().trim();
  if (status === 'CANCELLED') return false;
  return true;
}

function buildOrderBatches(orders, maxPerBatch) {
  var limit = Math.max(1, Number(maxPerBatch) || 20);
  var list = Array.isArray(orders) ? orders : [];
  var grouped = {};
  var orderOfKeys = [];

  for (var i = 0; i < list.length; i++) {
    var ord = list[i];
    if (!isOrderEligibleForShopeeResi(ord)) continue;
    var carrier = String(ord.namaExpedisi || 'Lainnya').trim().toLowerCase() || 'lainnya';
    if (!grouped[carrier]) {
      grouped[carrier] = {
        carrierLabel: String(ord.namaExpedisi || 'Shopee').trim() || 'Shopee',
        orders: []
      };
      orderOfKeys.push(carrier);
    }
    grouped[carrier].orders.push(ord);
  }

  var batches = [];
  for (var k = 0; k < orderOfKeys.length; k++) {
    var grp = grouped[orderOfKeys[k]];
    for (var start = 0; start < grp.orders.length; start += limit) {
      batches.push({
        carrierLabel: grp.carrierLabel,
        orders: grp.orders.slice(start, start + limit)
      });
    }
  }
  return batches;
}

function base64ToUint8Array(base64) {
  var clean = String(base64 || '').replace(/^data:application\/pdf;base64,/i, '').replace(/\s+/g, '');
  if (typeof atob === 'function') {
    var binary = atob(clean);
    var len = binary.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  // Fallback Node.js environment (mis. untuk unit test)
  return new Uint8Array(Buffer.from(clean, 'base64'));
}

async function mergePdfBase64Parts(pdfParts) {
  var parts = Array.isArray(pdfParts) ? pdfParts : [];
  if (!parts.length) {
    throw new Error('Tidak ada file PDF resi yang dapat digabungkan.');
  }

  var mergedPdf = await PDFDocument.create();
  var totalPages = 0;

  for (var i = 0; i < parts.length; i++) {
    var part = parts[i];
    var b64 = typeof part === 'string' ? part : part && part.base64 ? part.base64 : '';
    if (!b64) continue;
    var partBytes = base64ToUint8Array(b64);
    var srcDoc = await PDFDocument.load(partBytes, { ignoreEncryption: true });
    var indices = srcDoc.getPageIndices();
    if (!indices.length) continue;
    var copiedPages = await mergedPdf.copyPages(srcDoc, indices);
    for (var p = 0; p < copiedPages.length; p++) {
      mergedPdf.addPage(copiedPages[p]);
      totalPages += 1;
    }
  }

  if (totalPages === 0) {
    throw new Error('PDF hasil dari Shopee tidak memiliki halaman yang valid.');
  }

  var mergedBytes = await mergedPdf.save();
  var pdfBlob =
    typeof Blob !== 'undefined'
      ? new Blob([mergedBytes], { type: 'application/pdf' })
      : null;

  return {
    bytes: mergedBytes,
    blob: pdfBlob,
    pageCount: totalPages
  };
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function buildResiFileName(orderCount) {
  var now = new Date();
  var stamp =
    now.getFullYear() +
    pad2(now.getMonth() + 1) +
    pad2(now.getDate()) +
    '_' +
    pad2(now.getHours()) +
    pad2(now.getMinutes()) +
    pad2(now.getSeconds());
  return 'Resi_Shopee_' + stamp + '_' + Math.max(0, Number(orderCount) || 0) + '_pesanan.pdf';
}

function triggerPdfDownload(blob, fileName) {
  if (!blob || typeof document === 'undefined' || typeof URL === 'undefined') return false;
  var url = URL.createObjectURL(blob);
  var link = document.createElement('a');
  link.href = url;
  link.download = fileName || buildResiFileName(0);
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 1500);
  return true;
}

function buildFailedEntry(order, reason) {
  return {
    id: (order && order.id) || '',
    orderSn: (order && (order.shopeeOrderSn || order.orderSn)) || '-',
    namaPemesan: (order && order.namaPemesan) || '',
    expedisi: (order && order.namaExpedisi) || '',
    reason: String(reason || 'Gagal membuat resi.'),
    orderRef: order || null
  };
}

async function generateBulkResiPdf(selectedOrders, options, onProgress) {
  var opts = options && typeof options === 'object' ? options : {};
  var notify = typeof onProgress === 'function' ? onProgress : function () {};
  var docType =
    opts.documentType === 'NORMAL_AIR_WAYBILL'
      ? 'NORMAL_AIR_WAYBILL'
      : 'THERMAL_AIR_WAYBILL';

  var eligibleOrders = (Array.isArray(selectedOrders) ? selectedOrders : []).filter(
    isOrderEligibleForShopeeResi
  );
  if (!eligibleOrders.length) {
    throw new Error('Tidak ada pesanan Shopee yang valid untuk dicetak resinya.');
  }

  var orderBySn = {};
  for (var idx = 0; idx < eligibleOrders.length; idx++) {
    var eOrd = eligibleOrders[idx];
    orderBySn[String(eOrd.shopeeOrderSn).trim()] = eOrd;
  }

  var batches = buildOrderBatches(eligibleOrders, opts.maxPerBatch || 20);
  var totalBatches = batches.length;
  var allPdfParts = [];
  var allSucceeded = [];
  var allFailed = [];

  for (var bIdx = 0; bIdx < totalBatches; bIdx++) {
    var batch = batches[bIdx];
    var pctStart = Math.round((bIdx / totalBatches) * 80);
    notify({
      stage: 'fetching',
      currentBatch: bIdx + 1,
      totalBatches: totalBatches,
      label: 'Memproses resi di Shopee (Batch ' + (bIdx + 1) + '/' + totalBatches + ')',
      detail: batch.carrierLabel + ' • ' + batch.orders.length + ' pesanan',
      percent: Math.max(5, pctStart)
    });

    try {
      var batchPayload = {
        documentType: docType,
        orders: batch.orders.map(function (o) {
          return {
            id: o.id || '',
            orderSn: String(o.shopeeOrderSn || '').trim(),
            packageNumber: String(o.shopeePackageNumber || '').trim(),
            expedisi: String(o.namaExpedisi || '').trim()
          };
        })
      };
      var res = await ZcpShopeeGatewayService.generateShippingDocumentsBatch(batchPayload);
      var parts = Array.isArray(res && res.pdfParts) ? res.pdfParts : [];
      var okOrders = Array.isArray(res && res.succeededOrders) ? res.succeededOrders : [];
      var errOrders = Array.isArray(res && res.failedOrders) ? res.failedOrders : [];

      for (var p = 0; p < parts.length; p++) {
        allPdfParts.push(parts[p]);
      }
      for (var s = 0; s < okOrders.length; s++) {
        var okItem = okOrders[s];
        var origOk = orderBySn[String(okItem.orderSn || '').trim()];
        allSucceeded.push({
          id: okItem.id || (origOk && origOk.id) || '',
          orderSn: okItem.orderSn || '',
          namaPemesan: (origOk && origOk.namaPemesan) || '',
          packageNumber: okItem.packageNumber || (origOk && origOk.shopeePackageNumber) || '',
          trackingNumber: okItem.trackingNumber || '',
          documentType: okItem.documentType || docType,
          carrier: okItem.carrier || batch.carrierLabel
        });
      }
      for (var f = 0; f < errOrders.length; f++) {
        var fItem = errOrders[f];
        var origFail = orderBySn[String(fItem.orderSn || '').trim()];
        allFailed.push(
          buildFailedEntry(
            origFail || { id: fItem.id, shopeeOrderSn: fItem.orderSn, namaExpedisi: batch.carrierLabel },
            fItem.reason
          )
        );
      }
    } catch (batchErr) {
      var errMsg = (batchErr && batchErr.message) || 'Gagal memproses batch resi di Shopee.';
      if (errMsg.indexOf('shopeeGenerateResiBatch') !== -1 && errMsg.indexOf('tidak dikenali') !== -1) {
        throw new Error(
          'Endpoint "shopeeGenerateResiBatch" belum aktif di Google Apps Script. Salin pembaruan code.gs lalu lakukan Deploy > Manage deployments > Edit > New version.'
        );
      }
      for (var bf = 0; bf < batch.orders.length; bf++) {
        allFailed.push(buildFailedEntry(batch.orders[bf], errMsg));
      }
    }

    notify({
      stage: 'fetching',
      currentBatch: bIdx + 1,
      totalBatches: totalBatches,
      label: 'Batch ' + (bIdx + 1) + '/' + totalBatches + ' selesai',
      detail: allSucceeded.length + ' berhasil • ' + allFailed.length + ' gagal',
      percent: Math.round(((bIdx + 1) / totalBatches) * 80)
    });
  }

  var merged = null;
  var pdfUrl = '';
  var fileName = buildResiFileName(allSucceeded.length);

  if (allPdfParts.length > 0) {
    notify({
      stage: 'merging',
      currentBatch: totalBatches,
      totalBatches: totalBatches,
      label: 'Menggabungkan resi menjadi 1 file PDF...',
      detail: allPdfParts.length + ' potongan PDF dari ' + allSucceeded.length + ' pesanan',
      percent: 88
    });
    merged = await mergePdfBase64Parts(allPdfParts);
    if (merged && merged.blob && typeof URL !== 'undefined') {
      pdfUrl = URL.createObjectURL(merged.blob);
    }
  }

  if (allSucceeded.length > 0) {
    notify({
      stage: 'saving',
      currentBatch: totalBatches,
      totalBatches: totalBatches,
      label: 'Menyimpan nomor resi & riwayat cetak...',
      detail: allSucceeded.length + ' pesanan diperbarui',
      percent: 96
    });
    try {
      await ZcpPesananService.markOrdersResiPrinted(allSucceeded);
    } catch (saveErr) {
      // Best-effort agar unduhan PDF tidak pernah terblokir jika Firestore rules belum di-deploy
    }
    try {
      if (ZcpActivityLogService && typeof ZcpActivityLogService.logActivity === 'function') {
        await ZcpActivityLogService.logActivity({
          action: 'EXPORT',
          module: 'Resi Shopee',
          targetName: allSucceeded.length + ' resi PDF',
          details:
            'Membuat 1 file PDF resi (' +
            (merged ? merged.pageCount : 0) +
            ' halaman, format ' +
            docType +
            ')' +
            (allFailed.length ? ', ' + allFailed.length + ' gagal' : '')
        });
      }
    } catch (logErr) {}
  }

  notify({
    stage: 'done',
    currentBatch: totalBatches,
    totalBatches: totalBatches,
    label: 'Selesai',
    detail: allSucceeded.length + ' berhasil • ' + allFailed.length + ' gagal',
    percent: 100
  });

  return {
    pdfBlob: merged ? merged.blob : null,
    pdfUrl: pdfUrl,
    fileName: fileName,
    pageCount: merged ? merged.pageCount : 0,
    documentType: docType,
    succeededOrders: allSucceeded,
    failedOrders: allFailed
  };
}

export const ZcpShopeeResiService = {
  DOC_TYPES: DOC_TYPES,
  isOrderEligibleForShopeeResi: isOrderEligibleForShopeeResi,
  buildOrderBatches: buildOrderBatches,
  base64ToUint8Array: base64ToUint8Array,
  mergePdfBase64Parts: mergePdfBase64Parts,
  buildResiFileName: buildResiFileName,
  triggerPdfDownload: triggerPdfDownload,
  generateBulkResiPdf: generateBulkResiPdf
};

export default ZcpShopeeResiService;
