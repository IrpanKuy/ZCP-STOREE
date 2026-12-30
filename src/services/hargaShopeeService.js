/**
 * Helper murni (tanpa dependensi Firebase) untuk pengelolaan & ubah harga produk Shopee.
 * Mendukung 100% kompatibilitas mundur:
 * - Produk tanpa variasi (model_id: 0)
 * - Produk legacy templateSisi tanpa variantGroups
 * - Produk 1 variasi
 * - Produk 2 variasi (standar Shopee: Variasi 1 rowspan + Variasi 2)
 * - Produk legacy >2 variasi (semua baris tetap tampil utuh)
 */

var MIN_SHOPEE_PRICE = 100;

export function resolveEffectiveHpp(produk, row) {
  if (row && row.hppPerPcs !== null && row.hppPerPcs !== undefined && row.hppPerPcs !== '') {
    var vHpp = Number(row.hppPerPcs);
    if (isFinite(vHpp) && vHpp >= 0) return Math.round(vHpp);
  }
  var def = Number((produk && produk.hppDefault) || 0);
  return isFinite(def) && def >= 0 ? Math.round(def) : 0;
}

export function getProductPriceSummary(produk) {
  var p = produk && typeof produk === 'object' ? produk : {};
  var tpls = Array.isArray(p.templateSisi) ? p.templateSisi : [];
  var vGroups = Array.isArray(p.variantGroups) ? p.variantGroups : [];
  var itemIds = Array.isArray(p.shopeeItemIds)
    ? p.shopeeItemIds.filter(function (id) {
        return Boolean(String(id || '').trim());
      })
    : [];

  var isSingle =
    vGroups.length === 0 &&
    (tpls.length === 0 ||
      (tpls.length === 1 &&
        (!Array.isArray(tpls[0].shopeeModelIds) || !tpls[0].shopeeModelIds.length) &&
        String(tpls[0].namaTemplate || '').trim().toLowerCase() === 'standar'));

  if (isSingle) {
    var singleTpl = tpls[0] || null;
    var singlePrice = Math.round(
      Number(p.hargaDefault) > 0
        ? Number(p.hargaDefault)
        : singleTpl
          ? Number(singleTpl.price) || 0
          : 0
    );
    var singlePromo = Math.round(
      Number(p.promoPrice) > 0
        ? Number(p.promoPrice)
        : singleTpl
          ? Number(singleTpl.promoPrice) || 0
          : 0
    );
    return {
      minPrice: singlePrice,
      maxPrice: singlePrice,
      hasPrice: singlePrice > 0,
      variantCount: 1,
      linkedVariantCount: itemIds.length > 0 ? 1 : 0,
      hasPromo: singlePromo > 0 && singlePrice > 0 && singlePromo < singlePrice,
      isSingleProduct: true
    };
  }

  var prices = [];
  var linkedCount = 0;
  var hasPromo = false;
  for (var i = 0; i < tpls.length; i++) {
    var t = tpls[i] || {};
    var tp = Math.round(Number(t.price) || 0);
    var tpr = Math.round(Number(t.promoPrice) || 0);
    if (tp > 0) prices.push(tp);
    if (tpr > 0 && tp > 0 && tpr < tp) hasPromo = true;
    if (Array.isArray(t.shopeeModelIds) && t.shopeeModelIds.length > 0) {
      linkedCount += 1;
    }
  }

  if (!prices.length) {
    var defP = Math.round(Number(p.hargaDefault) || 0);
    return {
      minPrice: defP,
      maxPrice: defP,
      hasPrice: defP > 0,
      variantCount: tpls.length,
      linkedVariantCount: linkedCount,
      hasPromo: false,
      isSingleProduct: false
    };
  }

  var minP = prices[0];
  var maxP = prices[0];
  for (var j = 1; j < prices.length; j++) {
    if (prices[j] < minP) minP = prices[j];
    if (prices[j] > maxP) maxP = prices[j];
  }

  return {
    minPrice: minP,
    maxPrice: maxP,
    hasPrice: true,
    variantCount: tpls.length,
    linkedVariantCount: linkedCount,
    hasPromo: hasPromo,
    isSingleProduct: false
  };
}

function getNormalizedOptionImageMap(group) {
  var map = {};
  if (!group || !Array.isArray(group.options)) return map;
  group.options.forEach(function (opt) {
    if (!opt || typeof opt !== 'object') return;
    var lbl = String(opt.label || opt.name || opt.option || '').trim().toLowerCase();
    var img = String(opt.imageUrl || '').trim();
    if (lbl && img && !map[lbl]) {
      map[lbl] = img;
    }
  });
  return map;
}

function resolveTemplateVar1Label(tpl, g0) {
  if (!tpl) return 'Standar';
  var g0Name = g0 ? String(g0.name || g0.namaGroup || '').trim() : '';
  if (g0Name && tpl.variantAttributes && typeof tpl.variantAttributes === 'object') {
    var fromAttr = String(tpl.variantAttributes[g0Name] || '').trim();
    if (fromAttr) return fromAttr;
  }
  if (Array.isArray(tpl.tierValues) && tpl.tierValues.length > 0) {
    var fromTier = String(tpl.tierValues[0] || '').trim();
    if (fromTier) return fromTier;
  }
  var name = String(tpl.namaTemplate || '').trim();
  if (name.indexOf(',') !== -1) {
    return name.split(',')[0].trim() || name;
  }
  return name || 'Standar';
}

function resolveTemplateVar2Label(tpl, g1, vGroups) {
  if (!tpl) return '';
  if (vGroups && vGroups.length > 2) {
    var restParts = [];
    for (var gi = 1; gi < vGroups.length; gi++) {
      var gn = String((vGroups[gi] && (vGroups[gi].name || vGroups[gi].namaGroup)) || '').trim();
      var val = '';
      if (gn && tpl.variantAttributes && typeof tpl.variantAttributes === 'object') {
        val = String(tpl.variantAttributes[gn] || '').trim();
      }
      if (!val && Array.isArray(tpl.tierValues) && tpl.tierValues[gi]) {
        val = String(tpl.tierValues[gi]).trim();
      }
      if (val) restParts.push(val);
    }
    if (restParts.length) return restParts.join(' / ');
  }
  var g1Name = g1 ? String(g1.name || g1.namaGroup || '').trim() : '';
  if (g1Name && tpl.variantAttributes && typeof tpl.variantAttributes === 'object') {
    var fromAttr = String(tpl.variantAttributes[g1Name] || '').trim();
    if (fromAttr) return fromAttr;
  }
  if (Array.isArray(tpl.tierValues) && tpl.tierValues.length > 1) {
    return tpl.tierValues
      .slice(1)
      .map(function (v) {
        return String(v || '').trim();
      })
      .filter(Boolean)
      .join(' / ');
  }
  var name = String(tpl.namaTemplate || '').trim();
  if (name.indexOf(',') !== -1) {
    return name
      .split(',')
      .slice(1)
      .map(function (v) {
        return v.trim();
      })
      .filter(Boolean)
      .join(' / ');
  }
  return '';
}

function makeMatrixRowKey(tpl, idx) {
  var id = tpl && tpl.id ? String(tpl.id).trim() : '';
  if (id) return id;
  var name = tpl && tpl.namaTemplate ? String(tpl.namaTemplate).trim() : 'row_' + idx;
  return 'tpl_' + idx + '_' + name.toLowerCase().replace(/\s+/g, '_');
}

/**
 * Membangun struktur tabel matriks mirip Shopee Seller Centre:
 * Variasi 1 sebagai blok rowspan vertikal, dengan seluruh baris Variasi 2 di sampingnya.
 */
export function buildShopeeMatrixGroups(produk) {
  var p = produk && typeof produk === 'object' ? produk : {};
  var vGroups = (Array.isArray(p.variantGroups) ? p.variantGroups : []).filter(function (g) {
    return g && String(g.name || g.namaGroup || '').trim();
  });
  var tpls = Array.isArray(p.templateSisi) ? p.templateSisi : [];
  var mainImg = String(p.imageUrl || '').trim();

  var isSingle =
    vGroups.length === 0 &&
    (tpls.length === 0 ||
      (tpls.length === 1 &&
        (!Array.isArray(tpls[0].shopeeModelIds) || !tpls[0].shopeeModelIds.length) &&
        String(tpls[0].namaTemplate || '').trim().toLowerCase() === 'standar'));

  if (isSingle) {
    var singleTpl = tpls[0] || null;
    var singlePrice = Math.round(
      Number(p.hargaDefault) > 0
        ? Number(p.hargaDefault)
        : singleTpl
          ? Number(singleTpl.price) || 0
          : 0
    );
    var singlePromo = Math.round(
      Number(p.promoPrice) > 0
        ? Number(p.promoPrice)
        : singleTpl
          ? Number(singleTpl.promoPrice) || 0
          : 0
    );
    var singleRow = {
      rowKey: 'single::0',
      templateIndex: singleTpl ? 0 : -1,
      templateId: singleTpl ? String(singleTpl.id || '') : '',
      modelId: '0',
      shopeeModelIds: [],
      isSingleProduct: true,
      canSyncToShopee: true,
      var1Label: 'Standar',
      var2Label: '',
      namaTemplate: singleTpl ? String(singleTpl.namaTemplate || 'Standar') : 'Standar',
      imageUrl: (singleTpl && singleTpl.imageUrl) || mainImg,
      currentPrice: singlePrice,
      promoPrice: singlePromo > 0 && singlePrice > 0 && singlePromo < singlePrice ? singlePromo : 0,
      stock: Math.round(Number(singleTpl && singleTpl.stock) || 0),
      effectiveHpp: resolveEffectiveHpp(p, singleTpl),
      modelSku: String((singleTpl && singleTpl.modelSku) || '').trim(),
      rawTemplate: singleTpl
    };
    return {
      mode: 'single',
      var1Name: 'Varian',
      var2Name: '',
      groups: [
        {
          key: 'single',
          var1Label: 'Standar',
          var1ImageUrl: singleRow.imageUrl,
          rows: [singleRow]
        }
      ],
      allRows: [singleRow]
    };
  }

  var g0 = vGroups[0] || null;
  var g1 = vGroups[1] || null;
  var isTwoOrMore = vGroups.length >= 2;
  var var1Name = g0 ? String(g0.name || g0.namaGroup || 'Varian').trim() : 'Varian';
  var var2Name = isTwoOrMore
    ? vGroups.length === 2
      ? String(g1.name || g1.namaGroup || 'Variasi 2').trim()
      : vGroups
          .slice(1)
          .map(function (g) {
            return String(g.name || g.namaGroup || '').trim();
          })
          .filter(Boolean)
          .join(' / ')
    : '';

  if (!isTwoOrMore) {
    var g0ImgMap = getNormalizedOptionImageMap(g0);
    var oneGroups = [];
    var oneAllRows = [];
    for (var i = 0; i < tpls.length; i++) {
      var t = tpls[i] || {};
      var v1Lbl = resolveTemplateVar1Label(t, g0);
      var mIds = Array.isArray(t.shopeeModelIds)
        ? t.shopeeModelIds.map(function (m) { return String(m || '').trim(); }).filter(Boolean)
        : [];
      var curP = Math.round(Number(t.price) || 0);
      var curPromo = Math.round(Number(t.promoPrice) || 0);
      var img = String(t.imageUrl || '').trim() || g0ImgMap[v1Lbl.toLowerCase()] || mainImg;
      var row = {
        rowKey: makeMatrixRowKey(t, i),
        templateIndex: i,
        templateId: String(t.id || ''),
        modelId: mIds[0] || '',
        shopeeModelIds: mIds,
        isSingleProduct: false,
        canSyncToShopee: mIds.length > 0,
        var1Label: v1Lbl,
        var2Label: '',
        namaTemplate: String(t.namaTemplate || v1Lbl),
        imageUrl: img,
        currentPrice: curP,
        promoPrice: curPromo > 0 && curP > 0 && curPromo < curP ? curPromo : 0,
        stock: Math.round(Number(t.stock) || 0),
        effectiveHpp: resolveEffectiveHpp(p, t),
        modelSku: String(t.modelSku || '').trim(),
        rawTemplate: t
      };
      oneGroups.push({
        key: 'one_' + i + '_' + v1Lbl.toLowerCase(),
        var1Label: v1Lbl,
        var1ImageUrl: img,
        rows: [row]
      });
      oneAllRows.push(row);
    }
    return {
      mode: 'one_tier',
      var1Name: var1Name,
      var2Name: '',
      groups: oneGroups,
      allRows: oneAllRows
    };
  }

  // Case 2: 2 (or legacy >2) variant groups — group rows by Variasi 1
  var g0ImgLookup = getNormalizedOptionImageMap(g0);
  var groupMap = {};
  var groupOrder = [];
  var allRows = [];

  // Seed order from g0.options first so order matches Master Produk definition
  if (g0 && Array.isArray(g0.options)) {
    g0.options.forEach(function (opt) {
      var lbl = String((opt && (opt.label || opt.name || opt.option)) || '').trim();
      if (!lbl) return;
      var k = lbl.toLowerCase();
      if (!groupMap[k]) {
        groupMap[k] = {
          key: 'v1_' + k,
          var1Label: lbl,
          var1ImageUrl: String((opt && opt.imageUrl) || '').trim() || g0ImgLookup[k] || mainImg,
          rows: []
        };
        groupOrder.push(k);
      }
    });
  }

  for (var idx = 0; idx < tpls.length; idx++) {
    var tpl = tpls[idx] || {};
    var v1 = resolveTemplateVar1Label(tpl, g0);
    var v2 = resolveTemplateVar2Label(tpl, g1, vGroups);
    var gKey = v1.toLowerCase();
    if (!groupMap[gKey]) {
      groupMap[gKey] = {
        key: 'v1_' + gKey,
        var1Label: v1,
        var1ImageUrl: String(tpl.imageUrl || '').trim() || g0ImgLookup[gKey] || mainImg,
        rows: []
      };
      groupOrder.push(gKey);
    } else if (!groupMap[gKey].var1ImageUrl && tpl.imageUrl) {
      groupMap[gKey].var1ImageUrl = String(tpl.imageUrl).trim();
    }

    var modelIds = Array.isArray(tpl.shopeeModelIds)
      ? tpl.shopeeModelIds.map(function (m) { return String(m || '').trim(); }).filter(Boolean)
      : [];
    var priceVal = Math.round(Number(tpl.price) || 0);
    var promoVal = Math.round(Number(tpl.promoPrice) || 0);
    var rowObj = {
      rowKey: makeMatrixRowKey(tpl, idx),
      templateIndex: idx,
      templateId: String(tpl.id || ''),
      modelId: modelIds[0] || '',
      shopeeModelIds: modelIds,
      isSingleProduct: false,
      canSyncToShopee: modelIds.length > 0,
      var1Label: v1,
      var2Label: v2 || '-',
      namaTemplate: String(tpl.namaTemplate || (v1 + (v2 ? ', ' + v2 : ''))),
      imageUrl: String(tpl.imageUrl || '').trim() || groupMap[gKey].var1ImageUrl || mainImg,
      currentPrice: priceVal,
      promoPrice: promoVal > 0 && priceVal > 0 && promoVal < priceVal ? promoVal : 0,
      stock: Math.round(Number(tpl.stock) || 0),
      effectiveHpp: resolveEffectiveHpp(p, tpl),
      modelSku: String(tpl.modelSku || '').trim(),
      rawTemplate: tpl
    };
    groupMap[gKey].rows.push(rowObj);
    allRows.push(rowObj);
  }

  var finalGroups = [];
  for (var go = 0; go < groupOrder.length; go++) {
    var grp = groupMap[groupOrder[go]];
    if (grp && grp.rows.length > 0) {
      finalGroups.push(grp);
    }
  }

  return {
    mode: 'two_tier',
    var1Name: var1Name,
    var2Name: var2Name,
    groups: finalGroups,
    allRows: allRows
  };
}

/**
 * Menghitung harga baru dari mode ubah harga massal.
 * mode: 'set' | 'add_amount' | 'sub_amount' | 'add_percent' | 'sub_percent'
 * rounding: 0 | 100 | 500 | 1000
 */
export function computeBulkPrice(basePrice, opts) {
  var o = opts && typeof opts === 'object' ? opts : {};
  var mode = String(o.mode || 'set').trim();
  var val = Number(o.value);
  var rounding = Math.max(0, Math.round(Number(o.rounding) || 0));
  var base = Math.max(0, Number(basePrice) || 0);

  if (!isFinite(val)) return Math.round(base);

  var raw = base;
  if (mode === 'set') {
    raw = val;
  } else if (mode === 'add_amount') {
    raw = base + val;
  } else if (mode === 'sub_amount') {
    raw = base - val;
  } else if (mode === 'add_percent') {
    raw = base * (1 + val / 100);
  } else if (mode === 'sub_percent') {
    raw = base * (1 - val / 100);
  }

  if (!isFinite(raw)) raw = MIN_SHOPEE_PRICE;
  if (rounding > 0) {
    raw = Math.round(raw / rounding) * rounding;
  } else {
    raw = Math.round(raw);
  }

  if (raw < MIN_SHOPEE_PRICE) {
    raw = MIN_SHOPEE_PRICE;
  }
  return raw;
}

/**
 * Menyusun payload update_price Shopee untuk 1 produk berdasarkan map draft harga.
 */
export function buildShopeeUpdatePayload(produk, draftPriceMap, selectedItemId) {
  var p = produk && typeof produk === 'object' ? produk : {};
  var matrix = buildShopeeMatrixGroups(p);
  var drafts = draftPriceMap && typeof draftPriceMap === 'object' ? draftPriceMap : {};
  var itemIds = Array.isArray(p.shopeeItemIds)
    ? p.shopeeItemIds.map(function (id) { return String(id || '').trim(); }).filter(Boolean)
    : [];
  var targetItemId = String(selectedItemId || itemIds[0] || '').trim();

  var priceList = [];
  var changes = [];
  var skippedNoModelId = [];
  var belowHppCount = 0;

  for (var i = 0; i < matrix.allRows.length; i++) {
    var row = matrix.allRows[i];
    if (!Object.prototype.hasOwnProperty.call(drafts, row.rowKey)) continue;
    var rawDraft = drafts[row.rowKey];
    if (rawDraft === '' || rawDraft === null || rawDraft === undefined) continue;
    var newPrice = Math.round(Number(rawDraft));
    if (!isFinite(newPrice) || newPrice <= 0) continue;
    if (newPrice === row.currentPrice) continue;

    var belowHpp = row.effectiveHpp > 0 && newPrice < row.effectiveHpp;
    var label = row.isSingleProduct
      ? 'Standar'
      : row.var2Label
        ? row.var1Label + ' / ' + row.var2Label
        : row.var1Label;

    var rowModelIds = row.isSingleProduct
      ? ['0']
      : itemIds.length <= 1 && Array.isArray(row.shopeeModelIds) && row.shopeeModelIds.length > 1
        ? Array.from(
            new Set(
              row.shopeeModelIds
                .map(function (m) { return String(m || '').trim(); })
                .filter(Boolean)
            )
          )
        : row.modelId
          ? [String(row.modelId).trim()]
          : [];

    var changeEntry = {
      rowKey: row.rowKey,
      templateIndex: row.templateIndex,
      templateId: row.templateId,
      modelId: row.isSingleProduct ? '0' : rowModelIds[0] || row.modelId,
      modelIds: rowModelIds,
      label: label,
      oldPrice: row.currentPrice,
      newPrice: newPrice,
      effectiveHpp: row.effectiveHpp,
      belowHpp: belowHpp,
      isSingleProduct: row.isSingleProduct
    };

    if (!row.isSingleProduct && !rowModelIds.length) {
      skippedNoModelId.push(changeEntry);
      continue;
    }

    if (belowHpp) belowHppCount += 1;
    for (var mi = 0; mi < rowModelIds.length; mi++) {
      priceList.push({
        modelId: row.isSingleProduct ? 0 : Number(rowModelIds[mi]) || 0,
        originalPrice: newPrice
      });
    }
    changes.push(changeEntry);
  }

  return {
    itemId: targetItemId,
    produkId: String(p.id || ''),
    namaProduk: String(p.namaProduk || ''),
    priceList: priceList,
    changes: changes,
    skippedNoModelId: skippedNoModelId,
    belowHppCount: belowHppCount
  };
}

/**
 * Menggabungkan hasil parsial update_price dari Shopee ke data Firestore master_produk.
 * Hanya model di successList yang diubah; model gagal tetap pada harga lama.
 */
export function mergeShopeePriceUpdateResult(produk, updateResult, changes) {
  var p = produk && typeof produk === 'object' ? produk : {};
  var res = updateResult && typeof updateResult === 'object' ? updateResult : {};
  var successArr = Array.isArray(res.successList) ? res.successList : [];
  var changeArr = Array.isArray(changes) ? changes : [];

  var successByModelId = {};
  for (var s = 0; s < successArr.length; s++) {
    var entry = successArr[s] || {};
    var mKey = String(entry.modelId !== undefined ? entry.modelId : '0').trim();
    var pVal = Math.round(Number(entry.originalPrice) || 0);
    if (pVal > 0) {
      successByModelId[mKey] = pVal;
    }
  }

  var nextTpls = (Array.isArray(p.templateSisi) ? p.templateSisi : []).map(function (t) {
    return Object.assign({}, t);
  });
  var nextHargaDefault = Math.round(Number(p.hargaDefault) || 0);
  var nextPromoPrice = Math.round(Number(p.promoPrice) || 0);
  var updatedCount = 0;
  var succeededRowKeys = [];

  for (var i = 0; i < changeArr.length; i++) {
    var ch = changeArr[i];
    if (!ch) continue;
    var candidateKeys = ch.isSingleProduct
      ? ['0']
      : Array.isArray(ch.modelIds) && ch.modelIds.length
        ? ch.modelIds.map(function (m) { return String(m || '').trim(); }).filter(Boolean)
        : [String(ch.modelId || '').trim()].filter(Boolean);
    var matchedKey = '';
    for (var ck = 0; ck < candidateKeys.length; ck++) {
      if (Object.prototype.hasOwnProperty.call(successByModelId, candidateKeys[ck])) {
        matchedKey = candidateKeys[ck];
        break;
      }
    }
    if (!matchedKey) continue;

    var confirmedPrice = successByModelId[matchedKey] || ch.newPrice;
    if (ch.isSingleProduct) {
      nextHargaDefault = confirmedPrice;
      if (nextPromoPrice > 0 && confirmedPrice <= nextPromoPrice) {
        nextPromoPrice = 0;
      }
      if (nextTpls.length === 1 && String(nextTpls[0].namaTemplate || '').toLowerCase() === 'standar') {
        nextTpls[0].price = confirmedPrice;
        if (nextTpls[0].promoPrice > 0 && confirmedPrice <= nextTpls[0].promoPrice) {
          nextTpls[0].promoPrice = 0;
        }
      }
      updatedCount += 1;
      succeededRowKeys.push(ch.rowKey);
    } else if (ch.templateIndex >= 0 && nextTpls[ch.templateIndex]) {
      nextTpls[ch.templateIndex].price = confirmedPrice;
      if (
        nextTpls[ch.templateIndex].promoPrice > 0 &&
        confirmedPrice <= nextTpls[ch.templateIndex].promoPrice
      ) {
        nextTpls[ch.templateIndex].promoPrice = 0;
      }
      updatedCount += 1;
      succeededRowKeys.push(ch.rowKey);
    }
  }

  return {
    updatedCount: updatedCount,
    succeededRowKeys: succeededRowKeys,
    hargaDefault: nextHargaDefault,
    promoPrice: nextPromoPrice,
    templateSisi: nextTpls
  };
}

/* =====================================================================
 * PENGATURAN POTONGAN MANUAL, SIMULASI TARGET PROFIT (5%–20%),
 * & ANALISIS 30 PESANAN TERAKHIR PER PRODUK
 * ===================================================================== */

export function summarizeFeeConfig(feeConfig) {
  var cfg = feeConfig && typeof feeConfig === 'object' ? feeConfig : {};
  var items = Array.isArray(cfg.items) ? cfg.items : [];
  var totalPercent = 0;
  var totalFixedRp = 0;
  var activeCount = 0;

  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!it || it.active === false) continue;
    var val = Number(it.value);
    if (!isFinite(val) || val < 0) continue;
    activeCount += 1;
    if (it.type === 'fixed') {
      totalFixedRp += Math.round(val);
    } else {
      totalPercent += val;
    }
  }

  totalPercent = Math.min(99.9, Math.round(totalPercent * 100) / 100);
  totalFixedRp = Math.max(0, Math.round(totalFixedRp));
  var profitBasis = cfg.profitBasis === 'markup' ? 'markup' : 'margin';
  var rNum = Number(cfg.simRounding);
  var simRounding =
    rNum === 0 || rNum === 100 || rNum === 500 || rNum === 1000 ? rNum : 500;

  var parts = [];
  if (totalPercent > 0) parts.push(totalPercent + '%');
  if (totalFixedRp > 0) parts.push('Rp ' + totalFixedRp.toLocaleString('id-ID'));
  var labelText = parts.length ? parts.join(' + ') : '0% (Tanpa potongan)';

  return {
    totalPercent: totalPercent,
    totalFixedRp: totalFixedRp,
    activeCount: activeCount,
    profitBasis: profitBasis,
    simRounding: simRounding,
    labelText: labelText
  };
}

export function calculateNetProfitAfterFees(price, hpp, feeConfig) {
  var p = Math.max(0, Math.round(Number(price) || 0));
  var h = Math.max(0, Math.round(Number(hpp) || 0));
  var summary = summarizeFeeConfig(feeConfig);

  var feePercentRp = Math.round(p * (summary.totalPercent / 100));
  var feeFixedRp = p > 0 ? summary.totalFixedRp : 0;
  var totalFeeRp = feePercentRp + feeFixedRp;
  var netPayout = Math.round(p - totalFeeRp);
  var netProfit = Math.round(netPayout - h);
  var marginPercent = p > 0 ? Math.round((netProfit / p) * 1000) / 10 : 0;
  var roiPercent = h > 0 ? Math.round((netProfit / h) * 1000) / 10 : 0;
  var isLoss = p > 0 && netProfit < 0;

  return {
    grossPrice: p,
    hpp: h,
    feePercentRp: feePercentRp,
    feeFixedRp: feeFixedRp,
    totalFeeRp: totalFeeRp,
    netPayout: netPayout,
    netProfit: netProfit,
    marginPercent: marginPercent,
    roiPercent: roiPercent,
    isLoss: isLoss
  };
}

export function calculatePriceForTargetProfit(hpp, targetPercent, feeConfig) {
  var h = Math.max(0, Math.round(Number(hpp) || 0));
  var target = Number(targetPercent);
  if (!isFinite(target) || target < 0) target = 0;

  if (h <= 0) {
    return {
      valid: false,
      targetPercent: target,
      reason: 'hpp_empty',
      recommendedPrice: 0,
      totalFeeRp: 0,
      netPayout: 0,
      netProfit: 0,
      actualMarginPercent: 0,
      actualRoiPercent: 0
    };
  }

  var summary = summarizeFeeConfig(feeConfig);
  var r = summary.totalPercent / 100;
  var m = target / 100;
  var f = summary.totalFixedRp;
  var raw = 0;

  if (summary.profitBasis === 'markup') {
    if (r >= 0.995) {
      return {
        valid: false,
        targetPercent: target,
        reason: 'fee_too_high',
        recommendedPrice: 0,
        totalFeeRp: 0,
        netPayout: 0,
        netProfit: 0,
        actualMarginPercent: 0,
        actualRoiPercent: 0
      };
    }
    raw = (h * (1 + m) + f) / (1 - r);
  } else {
    if (r + m >= 0.995) {
      return {
        valid: false,
        targetPercent: target,
        reason: 'fee_plus_margin_too_high',
        recommendedPrice: 0,
        totalFeeRp: 0,
        netPayout: 0,
        netProfit: 0,
        actualMarginPercent: 0,
        actualRoiPercent: 0
      };
    }
    raw = (h + f) / (1 - r - m);
  }

  var recommendedPrice =
    summary.simRounding > 0
      ? Math.ceil(raw / summary.simRounding) * summary.simRounding
      : Math.ceil(raw);
  if (recommendedPrice < MIN_SHOPEE_PRICE) {
    recommendedPrice = MIN_SHOPEE_PRICE;
  }

  var check = calculateNetProfitAfterFees(recommendedPrice, h, feeConfig);
  return {
    valid: true,
    targetPercent: target,
    reason: '',
    recommendedPrice: recommendedPrice,
    totalFeeRp: check.totalFeeRp,
    netPayout: check.netPayout,
    netProfit: check.netProfit,
    actualMarginPercent: check.marginPercent,
    actualRoiPercent: check.roiPercent
  };
}

export function buildProfitSimulations(hpp, feeConfig, targets) {
  var list = Array.isArray(targets) && targets.length ? targets : [5, 10, 15, 20];
  return list.map(function (t) {
    return calculatePriceForTargetProfit(hpp, t, feeConfig);
  });
}

function getOrderTimeMs(order) {
  if (!order) return 0;
  if (order.shopeeCreateTime && Number(order.shopeeCreateTime) > 0) {
    return Number(order.shopeeCreateTime) * 1000;
  }
  var ts = order.createdAt;
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.toDate === 'function') return ts.toDate().getTime();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (ts instanceof Date) return ts.getTime();
  var n = Number(ts);
  return isFinite(n) ? n : 0;
}

function isCancelledShopeeOrder(order) {
  if (!order) return true;
  var st = String(order.shopeeOrderStatus || '').trim().toUpperCase();
  if (st === 'CANCELLED' || st === 'IN_CANCEL') return true;
  var label = String(order.namaStatusShopee || '').trim().toLowerCase();
  if (
    label === 'dibatalkan' ||
    label === 'pengajuan batal' ||
    label === 'batal' ||
    label === 'di batalkan'
  ) {
    return true;
  }
  var fin = order.shopeeFinancial || {};
  if (String(fin.escrowStatus || '').toLowerCase() === 'cancelled') return true;
  return false;
}

function itemMatchesProduk(item, produk, itemIdSet, prodNameLow) {
  if (!item) return false;
  var pId = String(item.produkId || '').trim();
  if (pId && produk.id && pId === produk.id) return true;

  var spItemId = String(item.shopeeItemId || '').trim();
  if (spItemId && itemIdSet[spItemId]) return true;

  var nm = String(item.namaProduk || '').trim().toLowerCase();
  if (nm && prodNameLow && nm === prodNameLow) return true;
  return false;
}

function resolveFallbackItemHpp(item, produk) {
  var tpls = Array.isArray(produk.templateSisi) ? produk.templateSisi : [];
  var modelId = String((item && item.shopeeModelId) || '').trim();
  var tplName = String((item && item.namaTemplateSisi) || '').trim().toLowerCase();

  var matchedTpl = null;
  if (modelId) {
    matchedTpl = tpls.find(function (t) {
      return (
        Array.isArray(t && t.shopeeModelIds) &&
        t.shopeeModelIds.indexOf(modelId) !== -1
      );
    }) || null;
  }
  if (!matchedTpl && tplName) {
    matchedTpl = tpls.find(function (t) {
      return String((t && t.namaTemplate) || '').trim().toLowerCase() === tplName;
    }) || null;
  }
  return resolveEffectiveHpp(produk, matchedTpl);
}

/**
 * Menganalisis maksimal 30 pesanan Shopee terakhir (non-batal) untuk 1 produk.
 * Menghitung untung flat (Rp), untung (%), rata-rata untung (%), & rata-rata potongan (%).
 */
export function buildProductRecentOrdersReport(produk, ordersList, limitCount) {
  var p = produk && typeof produk === 'object' ? produk : {};
  var limit = Math.max(1, Number(limitCount) || 30);
  var rawOrders = Array.isArray(ordersList) ? ordersList : [];

  var itemIdSet = {};
  (Array.isArray(p.shopeeItemIds) ? p.shopeeItemIds : []).forEach(function (id) {
    var s = String(id || '').trim();
    if (s) itemIdSet[s] = true;
  });
  var prodNameLow = String(p.namaProduk || '').trim().toLowerCase();

  var matched = [];
  for (var i = 0; i < rawOrders.length; i++) {
    var order = rawOrders[i];
    if (!order || isCancelledShopeeOrder(order)) continue;

    var items =
      Array.isArray(order.produkItems) && order.produkItems.length
        ? order.produkItems
        : [
            {
              produkId: order.produkId || '',
              namaProduk: order.namaProduk || '',
              shopeeItemId: '',
              shopeeModelId: '',
              namaTemplateSisi: order.namaTemplateSisi || '',
              jumlahProduk: order.jumlahProduk || 0
            }
          ];

    var matchedItems = [];
    for (var j = 0; j < items.length; j++) {
      if (itemMatchesProduk(items[j], p, itemIdSet, prodNameLow)) {
        matchedItems.push(items[j]);
      }
    }
    if (!matchedItems.length) continue;

    matched.push({
      order: order,
      matchedItems: matchedItems,
      isMultiProductOrder: matchedItems.length < items.length,
      timeMs: getOrderTimeMs(order)
    });
  }

  matched.sort(function (a, b) {
    return b.timeMs - a.timeMs;
  });

  var sliced = matched.slice(0, limit);
  var rows = [];

  var totalPcs = 0;
  var totalGrossSales = 0;
  var totalDeductions = 0;
  var totalEscrow = 0;
  var totalHpp = 0;
  var totalFlatProfit = 0;
  var sumOrderProfitPercent = 0;
  var countWithGross = 0;
  var missingHppCount = 0;
  var lossOrderCount = 0;

  for (var k = 0; k < sliced.length; k++) {
    var entry = sliced[k];
    var ord = entry.order;
    var fin = ord.shopeeFinancial || {};
    var prof = ord.profitSummary || {};

    var qty = 0;
    var varParts = [];
    var fallbackHppSum = 0;
    for (var m = 0; m < entry.matchedItems.length; m++) {
      var mi = entry.matchedItems[m];
      var mQty = Math.max(0, Number(mi.jumlahProduk) || 0);
      qty += mQty;
      var vLbl = String(mi.namaTemplateSisi || mi.varian || '').trim();
      varParts.push(vLbl ? mQty + 'x ' + vLbl : mQty + ' pcs');
      fallbackHppSum += mQty * resolveFallbackItemHpp(mi, p);
    }

    var grossSales = Math.round(
      Number(fin.grossSales !== undefined ? fin.grossSales : ord.totalHarga) || 0
    );
    var totalShopeeDeductions = Math.round(Number(fin.totalShopeeDeductions) || 0);
    var escrowAmount = Math.round(
      fin.escrowAmount !== undefined && fin.escrowAmount !== null
        ? Number(fin.escrowAmount) || 0
        : Math.max(0, grossSales - totalShopeeDeductions)
    );
    var biayaTambahan = Math.round(Number(prof.biayaTambahan) || 0);
    var hppOrder = Math.round(Number(prof.totalHpp) || 0);
    var usedMasterHppFallback = false;

    if (hppOrder <= 0 && !entry.isMultiProductOrder && fallbackHppSum > 0) {
      hppOrder = Math.round(fallbackHppSum);
      usedMasterHppFallback = true;
    }

    var hasMissingHpp = hppOrder <= 0;
    if (hasMissingHpp) missingHppCount += 1;

    var flatProfit = Math.round(escrowAmount - hppOrder - biayaTambahan);
    var profitPercent =
      grossSales > 0 ? Math.round((flatProfit / grossSales) * 1000) / 10 : 0;
    var feePercent =
      grossSales > 0 ? Math.round((totalShopeeDeductions / grossSales) * 1000) / 10 : 0;

    if (flatProfit < 0) lossOrderCount += 1;

    totalPcs += qty;
    totalGrossSales += grossSales;
    totalDeductions += totalShopeeDeductions;
    totalEscrow += escrowAmount;
    totalHpp += hppOrder + biayaTambahan;
    totalFlatProfit += flatProfit;
    if (grossSales > 0) {
      sumOrderProfitPercent += profitPercent;
      countWithGross += 1;
    }

    rows.push({
      id: ord.id || 'ord_' + k,
      orderSn: String(ord.shopeeOrderSn || ord.orderSn || '-'),
      buyerName: String(ord.namaPemesan || ord.shopeeBuyerUsername || '-'),
      statusLabel: String(ord.namaStatusShopee || ord.shopeeOrderStatus || '-'),
      escrowStatus: String(fin.escrowStatus || 'unavailable'),
      timeMs: entry.timeMs,
      qty: qty,
      variantSummary: varParts.join(', '),
      isMultiProductOrder: entry.isMultiProductOrder,
      grossSales: grossSales,
      totalShopeeDeductions: totalShopeeDeductions,
      escrowAmount: escrowAmount,
      hppOrder: hppOrder + biayaTambahan,
      usedMasterHppFallback: usedMasterHppFallback,
      hasMissingHpp: hasMissingHpp,
      flatProfit: flatProfit,
      profitPercent: profitPercent,
      feePercent: feePercent
    });
  }

  var orderCount = rows.length;
  return {
    orders: rows,
    summary: {
      totalMatchedAvailable: matched.length,
      orderCount: orderCount,
      totalPcs: totalPcs,
      totalGrossSales: totalGrossSales,
      totalDeductions: totalDeductions,
      totalEscrow: totalEscrow,
      totalHpp: totalHpp,
      totalFlatProfit: totalFlatProfit,
      avgFlatProfitPerOrder: orderCount > 0 ? Math.round(totalFlatProfit / orderCount) : 0,
      weightedAvgProfitPercent:
        totalGrossSales > 0
          ? Math.round((totalFlatProfit / totalGrossSales) * 1000) / 10
          : 0,
      simpleAvgProfitPercent:
        countWithGross > 0
          ? Math.round((sumOrderProfitPercent / countWithGross) * 10) / 10
          : 0,
      avgFeePercent:
        totalGrossSales > 0
          ? Math.round((totalDeductions / totalGrossSales) * 1000) / 10
          : 0,
      missingHppCount: missingHppCount,
      lossOrderCount: lossOrderCount
    }
  };
}

function normalizeVariantMatchKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[/\-_|.,()+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactVariantMatchKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Mencocokkan model live dari Shopee ke baris templateSisi Master Produk
 * menggunakan 5 lapis pencocokan:
 * 1) shopeeModelIds
 * 2) Normalized namaTemplate (abaikan spasi berlebih, '+', '-', ',', dll.)
 * 3) Normalized tierValues (urutan normal / terbalik)
 * 4) Compact alfanumerik (contoh: "2 LOGO +A5" == "2 LOGO + A5")
 * 5) Subset 1-tier (mis. model Shopee ["LOGO", "M"] cocok unik ke template 1-tier "LOGO",
 *    tanpa mengunci indeks sehingga seluruh ukuran/warna ikut terhubung ke shopeeModelIds)
 * Sekaligus mengisi otomatis shopeeModelIds bila sebelumnya kosong.
 */
export function applyLiveModelsToTemplates(templateSisi, liveModels) {
  var nextTpls = (Array.isArray(templateSisi) ? templateSisi : []).map(function (t) {
    return Object.assign({}, t, {
      shopeeModelIds: Array.isArray(t && t.shopeeModelIds)
        ? t.shopeeModelIds.map(function (m) { return String(m || '').trim(); }).filter(Boolean)
        : []
    });
  });
  var models = Array.isArray(liveModels) ? liveModels : [];
  var claimedIndices = {};
  var subsetUpdatedPriceIdx = {};
  var changedCount = 0;
  var linkedCount = 0;
  var matchedCount = 0;
  var unmatchedModels = [];

  function findMatchIdx(md) {
    var mdId = md && md.modelId ? String(md.modelId).trim() : '';
    if (mdId) {
      for (var i = 0; i < nextTpls.length; i++) {
        if (nextTpls[i].shopeeModelIds.indexOf(mdId) !== -1) {
          return { idx: i, isSubset: false };
        }
      }
    }

    var normName = normalizeVariantMatchKey(md && md.modelName);
    if (normName) {
      for (var j = 0; j < nextTpls.length; j++) {
        if (claimedIndices[j]) continue;
        if (normalizeVariantMatchKey(nextTpls[j].namaTemplate) === normName) {
          return { idx: j, isSubset: false };
        }
      }
    }

    var mdTiers = Array.isArray(md && md.tierValues)
      ? md.tierValues.map(normalizeVariantMatchKey).filter(Boolean)
      : [];
    if (mdTiers.length) {
      var tierKey = mdTiers.join('|');
      var revTierKey = mdTiers.slice().reverse().join('|');
      for (var k = 0; k < nextTpls.length; k++) {
        if (claimedIndices[k]) continue;
        var tplTiers = Array.isArray(nextTpls[k].tierValues)
          ? nextTpls[k].tierValues.map(normalizeVariantMatchKey).filter(Boolean)
          : [];
        if (!tplTiers.length) continue;
        var tKey = tplTiers.join('|');
        if (tKey === tierKey || tKey === revTierKey) {
          return { idx: k, isSubset: false };
        }
      }
    }

    var compactName = compactVariantMatchKey(
      (md && md.modelName) || (mdTiers.length ? mdTiers.join('') : '')
    );
    if (compactName) {
      for (var c = 0; c < nextTpls.length; c++) {
        if (claimedIndices[c]) continue;
        if (compactVariantMatchKey(nextTpls[c].namaTemplate) === compactName) {
          return { idx: c, isSubset: false };
        }
        var cTiers = Array.isArray(nextTpls[c].tierValues)
          ? nextTpls[c].tierValues
          : [];
        if (
          cTiers.length &&
          (compactVariantMatchKey(cTiers.join('')) === compactName ||
            compactVariantMatchKey(cTiers.slice().reverse().join('')) === compactName)
        ) {
          return { idx: c, isSubset: false };
        }
      }
    }

    // Lapis 5: subset 1-tier (tidak mengunci claimedIndices agar semua kombinasi ukuran/warna ikut terhubung)
    if (mdTiers.length >= 2) {
      var compactMdTiers = mdTiers.map(compactVariantMatchKey).filter(Boolean);
      var subsetMatches = [];
      for (var s = 0; s < nextTpls.length; s++) {
        var sTpl = nextTpls[s] || {};
        var sName = String(sTpl.namaTemplate || '').trim();
        var sTiers = Array.isArray(sTpl.tierValues) ? sTpl.tierValues : [];
        if (!sName || sName.indexOf(',') !== -1 || sTiers.length > 1) {
          continue;
        }
        var sNorm = normalizeVariantMatchKey(sName);
        var sComp = compactVariantMatchKey(sName);
        var isHit = false;
        for (var mt = 0; mt < mdTiers.length; mt++) {
          if (mdTiers[mt] === sNorm) {
            isHit = true;
            break;
          }
        }
        if (!isHit && sComp) {
          for (var cmt = 0; cmt < compactMdTiers.length; cmt++) {
            if (compactMdTiers[cmt] === sComp) {
              isHit = true;
              break;
            }
          }
        }
        if (isHit) {
          subsetMatches.push(s);
          if (subsetMatches.length > 1) break;
        }
      }
      if (subsetMatches.length === 1) {
        return { idx: subsetMatches[0], isSubset: true };
      }
    }

    return { idx: -1, isSubset: false };
  }

  for (var m = 0; m < models.length; m++) {
    var md = models[m];
    if (!md) continue;
    var match = findMatchIdx(md);
    if (match.idx === -1) {
      unmatchedModels.push(String(md.modelName || md.modelId || 'Varian #' + (m + 1)));
      continue;
    }

    var idx = match.idx;
    if (!match.isSubset) {
      claimedIndices[idx] = true;
    }
    matchedCount += 1;
    var tpl = nextTpls[idx];
    var mdId = md.modelId ? String(md.modelId).trim() : '';
    var mdPrice = Math.max(0, Math.round(Number(md.price) || 0));
    var mdPromo = Math.max(0, Math.round(Number(md.promoPrice) || 0));
    var mdStock = Math.max(0, Math.round(Number(md.stock) || 0));

    var shouldApplyPrice = !match.isSubset || !subsetUpdatedPriceIdx[idx] || Math.round(Number(tpl.price) || 0) <= 0;
    var priceChanged =
      shouldApplyPrice &&
      (Math.round(Number(tpl.price) || 0) !== mdPrice ||
        Math.round(Number(tpl.promoPrice) || 0) !== mdPromo);
    var stockChanged = shouldApplyPrice && Math.round(Number(tpl.stock) || 0) !== mdStock;
    var modelIdAdded = Boolean(mdId && tpl.shopeeModelIds.indexOf(mdId) === -1);

    if (modelIdAdded) {
      tpl.shopeeModelIds.push(mdId);
      linkedCount += 1;
    }
    if (priceChanged || stockChanged || modelIdAdded) {
      if (shouldApplyPrice) {
        tpl.price = mdPrice;
        tpl.promoPrice = mdPromo;
        tpl.stock = mdStock;
        if (match.isSubset) {
          subsetUpdatedPriceIdx[idx] = true;
        }
      }
      changedCount += 1;
    }
  }

  var missingTemplateNames = [];
  for (var mtIdx = 0; mtIdx < nextTpls.length; mtIdx++) {
    var checkTpl = nextTpls[mtIdx];
    if (checkTpl && (!Array.isArray(checkTpl.shopeeModelIds) || checkTpl.shopeeModelIds.length === 0)) {
      missingTemplateNames.push(String(checkTpl.namaTemplate || 'Varian #' + (mtIdx + 1)));
    }
  }

  return {
    templateSisi: nextTpls,
    matchedCount: matchedCount,
    changedCount: changedCount,
    linkedCount: linkedCount,
    unmatchedModels: unmatchedModels,
    missingTemplateNames: missingTemplateNames
  };
}

/**
 * Mengecek apakah produk sudah memiliki nilai HPP (default atau salah satu varian).
 */
export function hasProductHpp(produk) {
  var p = produk && typeof produk === 'object' ? produk : {};
  if (Number(p.hppDefault) > 0) return true;
  var tpls = Array.isArray(p.templateSisi) ? p.templateSisi : [];
  for (var i = 0; i < tpls.length; i++) {
    var raw = tpls[i] && tpls[i].hppPerPcs;
    if (raw !== null && raw !== undefined && raw !== '' && Number(raw) > 0) {
      return true;
    }
  }
  return false;
}

/**
 * Mengecek apakah produk pernah diubah harga barunya & dikirim ke Shopee.
 */
export function isProductPricePushed(produk) {
  var p = produk && typeof produk === 'object' ? produk : {};
  return Number(p.shopeePricePushCount) > 0 || Boolean(p.lastShopeePricePushAt);
}

/**
 * Menentukan konfigurasi potongan efektif untuk 1 produk:
 * - feeMode === 'manual'  -> potongan manual global
 * - feeMode === 'average' -> default: rata-rata bila sampleCount >= minAvgSampleCount (default 5),
 *                            selain itu otomatis Fallback; bisa di-override per produk ('fallback' | 'average').
 */
export function resolveEffectiveFeeConfigForProduct(
  produk,
  globalFeeConfig,
  productAvgFeesDoc,
  overrideMode,
  customManualPercent
) {
  var cfg = globalFeeConfig && typeof globalFeeConfig === 'object' ? globalFeeConfig : {};
  var simTargets = Array.isArray(cfg.simTargets) ? cfg.simTargets : [5, 10, 15, 20];
  var profitBasis = cfg.profitBasis === 'markup' ? 'markup' : 'margin';
  var rNum = Number(cfg.simRounding);
  var simRounding =
    rNum === 0 || rNum === 100 || rNum === 500 || rNum === 1000 ? rNum : 500;
  var minSamplesRaw = Math.round(Number(cfg.minAvgSampleCount));
  var minSamples = isFinite(minSamplesRaw) && minSamplesRaw >= 1 ? Math.min(50, minSamplesRaw) : 5;
  var manualSummary = summarizeFeeConfig(cfg);

  var pId = produk && produk.id ? String(produk.id) : '';
  var byProd =
    productAvgFeesDoc &&
    productAvgFeesDoc.byProdukId &&
    typeof productAvgFeesDoc.byProdukId === 'object'
      ? productAvgFeesDoc.byProdukId
      : {};
  var entry = pId ? byProd[pId] : null;

  var hasValidAvg = Boolean(
    entry &&
      Number(entry.sampleCount) > 0 &&
      isFinite(Number(entry.avgFeePercent))
  );
  var sampleCount = hasValidAvg ? Number(entry.sampleCount) || 0 : 0;
  var avgPct = hasValidAvg
    ? Math.min(99.9, Math.max(0, Math.round(Number(entry.avgFeePercent) * 10) / 10))
    : null;

  var fbRaw = Number(cfg.fallbackAvgFeePercent);
  var globalAvg = Number(productAvgFeesDoc && productAvgFeesDoc.globalAvgFeePercent) || 0;
  var fallbackPct =
    cfg.fallbackAvgFeePercent !== '' &&
    cfg.fallbackAvgFeePercent !== null &&
    cfg.fallbackAvgFeePercent !== undefined &&
    isFinite(fbRaw) &&
    fbRaw >= 0
      ? Math.min(95, Math.round(fbRaw * 10) / 10)
      : globalAvg > 0
        ? Math.min(95, Math.round(globalAvg * 10) / 10)
        : 12;

  var overrides =
    cfg.productFeeOverrides && typeof cfg.productFeeOverrides === 'object'
      ? cfg.productFeeOverrides
      : {};
  var rawOverride = overrideMode || (pId ? overrides[pId] : '');
  var cleanOverride =
    rawOverride === 'fallback' || rawOverride === 'average' || rawOverride === 'manual'
      ? rawOverride
      : '';

  var defaultChoice =
    cfg.feeMode === 'average'
      ? sampleCount >= minSamples && hasValidAvg
        ? 'average'
        : 'fallback'
      : 'manual';

  var activeChoice = defaultChoice;
  if (cleanOverride === 'manual') {
    activeChoice = 'manual';
  } else if (cleanOverride === 'fallback') {
    activeChoice = 'fallback';
  } else if (cleanOverride === 'average' && hasValidAvg) {
    activeChoice = 'average';
  } else if (cleanOverride === 'average' && !hasValidAvg) {
    activeChoice = 'fallback';
  }

  var manualPercents =
    cfg.productManualFeePercents && typeof cfg.productManualFeePercents === 'object'
      ? cfg.productManualFeePercents
      : {};
  var rawCustomManual =
    customManualPercent !== undefined
      ? customManualPercent
      : pId && Object.prototype.hasOwnProperty.call(manualPercents, pId)
        ? manualPercents[pId]
        : null;
  var parsedCustomManual = Number(rawCustomManual);
  var hasCustomManualPercent =
    rawCustomManual !== '' &&
    rawCustomManual !== null &&
    rawCustomManual !== undefined &&
    isFinite(parsedCustomManual) &&
    parsedCustomManual >= 0;
  var customManualPct = hasCustomManualPercent
    ? Math.min(95, Math.round(parsedCustomManual * 100) / 100)
    : null;
  var effectiveManualLabel = hasCustomManualPercent
    ? customManualPct + '%'
    : manualSummary.labelText;

  var isOverride = activeChoice !== defaultChoice;
  var baseMeta = {
    profitBasis: profitBasis,
    simRounding: simRounding,
    simTargets: simTargets,
    minAvgSampleCount: minSamples,
    _activeChoice: activeChoice,
    _defaultChoice: defaultChoice,
    _sampleCount: sampleCount,
    _minSampleCount: minSamples,
    _sampleLimit: Number((entry && entry.sampleLimit) || cfg.historySampleLimit) || 30,
    _hasAvgData: hasValidAvg,
    _avgPercent: avgPct,
    _fallbackPercent: fallbackPct,
    _hasCustomManualPercent: hasCustomManualPercent,
    _manualPercent: customManualPct,
    _manualLabel: effectiveManualLabel,
    _isOverride: isOverride,
    _isFallback: activeChoice === 'fallback',
    _updatedAt: String((entry && entry.updatedAt) || '')
  };

  if (activeChoice === 'manual') {
    if (hasCustomManualPercent) {
      return Object.assign({}, baseMeta, {
        feeMode: 'manual',
        items: [
          {
            id: 'manual_prod',
            name: 'Potongan Manual Produk',
            type: 'percent',
            value: customManualPct,
            active: true
          }
        ],
        _source: 'manual',
        _sourceLabel: customManualPct + '% (manual)'
      });
    }
    return Object.assign({}, cfg, baseMeta, {
      feeMode: 'manual',
      _source: 'manual',
      _sourceLabel: isOverride
        ? manualSummary.labelText + ' (manual)'
        : manualSummary.labelText
    });
  }

  if (activeChoice === 'average') {
    return Object.assign({}, baseMeta, {
      feeMode: 'average',
      items: [
        {
          id: 'avg_prod',
          name: 'Rata-rata Potongan Shopee',
          type: 'percent',
          value: avgPct,
          active: true
        }
      ],
      _source: 'product_average',
      _sourceLabel: avgPct + '% (rata-rata ' + sampleCount + ' psn)'
    });
  }

  var fbLabel =
    isOverride && sampleCount >= minSamples
      ? fallbackPct + '% (fallback manual)'
      : sampleCount > 0
        ? fallbackPct + '% (fallback, baru ' + sampleCount + '/' + minSamples + ' psn)'
        : fallbackPct + '% (fallback, 0 psn)';

  return Object.assign({}, baseMeta, {
    feeMode: 'average',
    items: [
      {
        id: 'avg_fb',
        name: 'Potongan Cadangan',
        type: 'percent',
        value: fallbackPct,
        active: true
      }
    ],
    _source: 'fallback',
    _sourceLabel: fbLabel
  });
}

/**
 * Menggabungkan riwayat pesanan mentah langsung dari API Shopee dengan HPP Master Produk
 * untuk menghitung Untung Flat (Rp), Untung (%), Rata-rata Untung (%), dan Rata-rata Potongan (%).
 */
export function buildLiveApiOrdersReport(produk, apiOrders) {
  var p = produk && typeof produk === 'object' ? produk : {};
  var rawOrders = Array.isArray(apiOrders) ? apiOrders : [];
  var rows = [];

  var totalPcs = 0;
  var totalGrossSales = 0;
  var totalDeductions = 0;
  var totalEscrow = 0;
  var totalHpp = 0;
  var totalFlatProfit = 0;
  var sumOrderProfitPercent = 0;
  var countWithGross = 0;
  var missingHppCount = 0;
  var lossOrderCount = 0;

  for (var i = 0; i < rawOrders.length; i++) {
    var ord = rawOrders[i];
    if (!ord) continue;

    var items = Array.isArray(ord.items) ? ord.items : [];
    var hppOrder = 0;
    var qty = Number(ord.qty) || 0;
    for (var j = 0; j < items.length; j++) {
      var it = items[j] || {};
      var iQty = Math.max(0, Number(it.qty) || 0);
      if (!Number(ord.qty)) qty += iQty;
      hppOrder +=
        iQty *
        resolveFallbackItemHpp(
          {
            shopeeModelId: it.modelId || '',
            namaTemplateSisi: it.modelName || ''
          },
          p
        );
    }
    if (!items.length && qty > 0) {
      hppOrder = qty * resolveEffectiveHpp(p, null);
    }
    hppOrder = Math.round(hppOrder);

    var grossSales = Math.round(Number(ord.grossSales) || 0);
    var totalShopeeDeductions = Math.round(Number(ord.totalShopeeDeductions) || 0);
    var escrowAmount = Math.round(
      ord.escrowAmount !== undefined && ord.escrowAmount !== null
        ? Number(ord.escrowAmount) || 0
        : Math.max(0, grossSales - totalShopeeDeductions)
    );
    var hasMissingHpp = hppOrder <= 0;
    if (hasMissingHpp) missingHppCount += 1;

    var flatProfit = Math.round(escrowAmount - hppOrder);
    var profitPercent =
      grossSales > 0 ? Math.round((flatProfit / grossSales) * 1000) / 10 : 0;
    var feePercent =
      grossSales > 0 ? Math.round((totalShopeeDeductions / grossSales) * 1000) / 10 : 0;
    if (flatProfit < 0) lossOrderCount += 1;

    totalPcs += qty;
    totalGrossSales += grossSales;
    totalDeductions += totalShopeeDeductions;
    totalEscrow += escrowAmount;
    totalHpp += hppOrder;
    totalFlatProfit += flatProfit;
    if (grossSales > 0) {
      sumOrderProfitPercent += profitPercent;
      countWithGross += 1;
    }

    rows.push({
      id: String(ord.orderSn || 'api_' + i),
      orderSn: String(ord.orderSn || '-'),
      buyerName: String(ord.buyerName || '-'),
      statusLabel: String(ord.statusLabel || ord.statusCode || '-'),
      escrowStatus: String(ord.escrowStatus || 'unavailable'),
      timeMs: Number(ord.createTime) > 0 ? Number(ord.createTime) * 1000 : 0,
      qty: qty,
      variantSummary: String(ord.variantSummary || qty + ' pcs'),
      isMultiProductOrder: Boolean(ord.isMultiProductOrder),
      grossSales: grossSales,
      totalShopeeDeductions: totalShopeeDeductions,
      escrowAmount: escrowAmount,
      hppOrder: hppOrder,
      usedMasterHppFallback: hppOrder > 0,
      hasMissingHpp: hasMissingHpp,
      flatProfit: flatProfit,
      profitPercent: profitPercent,
      feePercent: feePercent
    });
  }

  var orderCount = rows.length;
  return {
    orders: rows,
    summary: {
      totalMatchedAvailable: orderCount,
      orderCount: orderCount,
      totalPcs: totalPcs,
      totalGrossSales: totalGrossSales,
      totalDeductions: totalDeductions,
      totalEscrow: totalEscrow,
      totalHpp: totalHpp,
      totalFlatProfit: totalFlatProfit,
      avgFlatProfitPerOrder: orderCount > 0 ? Math.round(totalFlatProfit / orderCount) : 0,
      weightedAvgProfitPercent:
        totalGrossSales > 0
          ? Math.round((totalFlatProfit / totalGrossSales) * 1000) / 10
          : 0,
      simpleAvgProfitPercent:
        countWithGross > 0
          ? Math.round((sumOrderProfitPercent / countWithGross) * 10) / 10
          : 0,
      avgFeePercent:
        totalGrossSales > 0
          ? Math.round((totalDeductions / totalGrossSales) * 1000) / 10
          : 0,
      missingHppCount: missingHppCount,
      lossOrderCount: lossOrderCount
    }
  };
}
