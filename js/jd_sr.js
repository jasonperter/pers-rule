(function () {
  var W = (typeof window !== "undefined" && window) ? window : null;
  var request = (W && W.$request) ? W.$request : (typeof $request === "object" ? $request : {});
  var response = (W && W.$response) ? W.$response : (typeof $response === "object" ? $response : undefined);
  var done = (W && W.$done) ? W.$done : (typeof $done === "function" ? $done : function () {});

  /* 原样透传原响应，绝不回传 headers */
  function pass() {
    if (response) {
      if (typeof response.body === "string") done({ body: response.body });
      else done(response);
    } else done({});
  }
  if (!response || !/^https?:\/\/api\.m\.jd\.com(?::443)?\/client\.action(?:\?|$)/i.test(String(request.url || ""))) {
    pass(); return;
  }
  var status = response.statusCode !== undefined ? Number(response.statusCode) : Number(response.status || 0);
  if (status && status !== 200) { pass(); return; }
  if (typeof response.body !== "string" || !response.body) { pass(); return; }

  var base64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var floorAds = new Set([
    "banner", "jdDeliveryBanner", "bannerFloor", "bpDynamicFloor", "plusFloor",
    "bigSaleFloor", "buyOften", "newAttentionCard", "newBigSaleFloor",
    "newStyleAttentionCard", "newsFloor", "noticeFloor", "recommendfloor"
  ]);
  var homeAds = new Set([
    "bottomXview", "float", "photoCeiling", "ruleFloat", "searchIcon",
    "topRotate", "tabBarAtmosphere"
  ]);
  /* 我的页（personinfoBusiness）等个人页推广楼层：取自 JDPure v18 已验证黑名单，保留钱包 simpleCardFloorTN/walletList */
  var mineAds = new Set([
    "bigSaleFloor", "conciseBigSaleFloor", "conciseBigSaleTNFloor", "conciseBigSaleFloorTNLarge",
    "newBigSaleFloor", "newBigSaleFloorTN", "behaviorFloor", "behaviorFloor_v26", "jdmine_behavior_move",
    "buyOften", "newAttentionCard", "newStyleAttentionCard", "wmAttentionTN", "elder_attention",
    "newsFloor", "noticeFloor", "plusFloor", "recommendfloor", "recommendFloor", "recommendFloorTN",
    "iconToolFloor", "joyFloor", "gameFloor", "loanFloor", "financeFloor", "actionTNFloor"
  ]);
  /* 我的页楼层内弹窗/浮层/气泡键（JDPure v18 POP 列表） */
  var popupKeys = [
    "commonPopup", "commonPopup_dynamic", "floatLayer", "equityTips", "equityWindows", "equityFloatLayer",
    "page_tips", "page_windows", "vpage_windows", "freqCardInfoList", "lottieFatigue", "lottieFatigueInfo",
    "sidebarXview", "dialogXview", "tipsXview", "newPlusBlackCard", "plusBlackCard", "studentCard",
    "titleBarIconBubble", "titleBarIconBubbleHeadGp", "serviceStripInfo"
  ];
  /* 我的页楼层 tnData 里的推广卡片/气泡（不含 walletList，保留钱包） */
  var tnPromoKeys = [
    "cardList", "cardListStatic", "giftInfo", "lottieList", "lottieFatigue",
    "redDotList", "bannerList", "tipsInfo", "newsInfo", "concisePlusInfo"
  ];
  var rootPopupKeys = ["titleBarIconBubble", "titleBarIconBubbleHeadGp", "equityTips", "equityWindows", "equityFloatLayer"];
  var urlMatch = /[?&]functionId=([^&#]*)/i.exec(String(request.url || ""));
  var functionId = "";
  try { functionId = urlMatch ? decodeURIComponent(urlMatch[1]) : ""; } catch (_) {}

  /* 主链路硬跳过：只跳过登录/购物车/结算/支付/地址这些明确主链路，避免误伤我的页推荐等接口 */
  var mainChain = /^(?:(?:login|jdLogin|cart|settle|pay)(?:[A-Z].*)?|sendMobileCode|checkLogin|submitOrder|orderSubmit|addressList|addAddress|updateAddress|deleteAddress|getAddressInfo|getAddressList)$/;
  if (mainChain.test(functionId)) { pass(); return; }

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }
  function decodeBase64(text) {
    text = text.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 === 1) throw new Error("unsupported base64");
    var clean = text.replace(/=+$/, "");
    var accumulator = 0, bits = 0, escaped = "";
    for (var i = 0; i < clean.length; i++) {
      accumulator = (accumulator << 6) | base64.indexOf(clean.charAt(i));
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        escaped += "%" + ((accumulator >>> bits) & 255).toString(16).padStart(2, "0");
        accumulator &= (1 << bits) - 1;
      }
    }
    return decodeURIComponent(escaped);
  }
  function encodeBase64(text) {
    var bytes = encodeURIComponent(text).replace(/%([0-9A-F]{2})/g, function (_, hex) { return String.fromCharCode(parseInt(hex, 16)); });
    var result = "";
    for (var index = 0; index < bytes.length; index += 3) {
      var a = bytes.charCodeAt(index), b = bytes.charCodeAt(index + 1), c = bytes.charCodeAt(index + 2);
      result += base64[a >>> 2];
      result += base64[((a & 3) << 4) | (Number.isNaN(b) ? 0 : b >>> 4)];
      result += Number.isNaN(b) ? "=" : base64[((b & 15) << 2) | (Number.isNaN(c) ? 0 : c >>> 6)];
      result += Number.isNaN(c) ? "=" : base64[c & 63];
    }
    return result;
  }
  function unpack(text) {
    try {
      var value = JSON.parse(text);
      if (isObject(value)) return { value: value, pack: JSON.stringify };
      if (typeof value === "string") {
        var inner = JSON.parse(decodeBase64(value));
        if (isObject(inner)) return { value: inner, pack: function (o) { return JSON.stringify(encodeBase64(JSON.stringify(o))); } };
      }
    } catch (_) {
      var v = JSON.parse(decodeBase64(text));
      if (isObject(v)) return { value: v, pack: function (o) { return encodeBase64(JSON.stringify(o)); } };
    }
    return null;
  }
  function clearList(object, key) {
    if (!Array.isArray(object[key]) || !object[key].length) return false;
    object[key] = []; return true;
  }
  function remove(object, key) {
    if (!Object.prototype.hasOwnProperty.call(object, key)) return false;
    delete object[key]; return true;
  }
  /* 统一推荐位卡片判定（JDPure v31 isAd） */
  function isAdItem(it) {
    if (!it || typeof it !== "object") return false;
    if (it.isAd === 1 || it.isAd === true || it.isAd === "1" || it.adFlag === 1 || it.adFlag === true || it.adFlag === "1") return true;
    if (it.ad_info || it.advertInfo || it.adInfo || it.adSource) return true;
    if (typeof it.clickUrl === "string" && /(?:jzt|img-x|c-nfa|cm|bdsp(?:-x)?|dsp-x)\.jd\.com|ad\.3\.cn/i.test(it.clickUrl)) return true;
    return /^(?:recommend_surveyPositive|recommend_surveyProfile|recommend_JDUR_interactive|recommend_ad_\w+)$/i.test(String(it.templateId || it.mId || it.refId || it.floorType || it.moduleId || ""));
  }
  /* 统一推荐位 uniformRecommend*（京东各页「推荐卡片」都走这套）：按 JDPure v31 去广告卡/惊喜券，正常商品卡保留 */
  function cleanRecommend(payload) {
    var changed = false;
    var fid = functionId;
    if (fid === "uniformRecommend6" && Array.isArray(payload.wareInfoList)) {
      if (payload.wareInfoList.length) { payload.wareInfoList = []; changed = true; }
      if (payload.hasNext === true) { payload.hasNext = false; changed = true; }
      if (typeof payload.title === "string" && payload.title) { payload.title = ""; changed = true; }
      if (typeof payload.dmTitle === "string" && payload.dmTitle) { payload.dmTitle = ""; changed = true; }
      return changed;
    }
    if (fid === "uniformRecommend") {
      var msg = (payload.tabTnInfo && JSON.stringify(payload.tabTnInfo).indexOf("recommend_message_tab") !== -1)
        || ("userFlagInfo" in payload && "isRetry" in payload && "title" in payload);
      if (msg) {
        if (Array.isArray(payload.wareInfoList) && payload.wareInfoList.length) { payload.wareInfoList = []; changed = true; }
        if (Array.isArray(payload.tabs) && payload.tabs.length) { payload.tabs = []; changed = true; }
        if (payload.hasNext === true) { payload.hasNext = false; changed = true; }
        if (Object.prototype.hasOwnProperty.call(payload, "interactiveTab")) { delete payload.interactiveTab; changed = true; }
        return changed;
      }
    }
    if (!Array.isArray(payload.wareInfoList) || !payload.wareInfoList.length) return false;
    var home = /^uniformRecommend9[a-z]?$/.test(fid);
    var list = payload.wareInfoList;
    var kept = list.filter(function (it) {
      if (!it || isAdItem(it)) return false;
      if (it.isMonetized === true || it.isMonetized === "true" || it.isMonetized === "True") return false;
      if (String(it.itemType) === "66") return false;
      if (home && String(it.isStoreGoods) === "1") return false;
      return true;
    });
    if (kept.length !== list.length) { payload.wareInfoList = kept; changed = true; }
    if (home) {
      for (var i = 0; i < payload.wareInfoList.length; i++) {
        var item = payload.wareInfoList[i];
        if (item && typeof item === "object" && item.jumpUrlType === "rec_mini") {
          delete item.jumpUrlType; delete item.jumpDesUrl; delete item.isJumpApp; changed = true;
        }
      }
    }
    return changed;
  }
  /* 仅 basicConfig 全局配置载荷直接放行；其它响应即使带 JDMessage/JDCart 等字段也照常净化 */
  function isConfigPayload(payload) {
    return functionId === "basicConfig"
      || Object.prototype.hasOwnProperty.call(payload, "JDFoundationConfig");
  }
  function cleanPayload(payload) {
    if (isConfigPayload(payload)) return false;
    var changed = false;
    /* 开屏：images 数组 + showTimesDaily 键同时存在（或 functionId 明确为 start 系列） */
    var splash = Array.isArray(payload.images)
      && (Object.prototype.hasOwnProperty.call(payload, "showTimesDaily")
        || ["start", "startup", "getSplash"].indexOf(functionId) !== -1);
    if (splash) {
      changed = clearList(payload, "images") || changed;
      if (Object.prototype.hasOwnProperty.call(payload, "showTimesDaily") && Number(payload.showTimesDaily) !== 0) {
        payload.showTimesDaily = typeof payload.showTimesDaily === "string" ? "0" : 0;
        changed = true;
      }
    }
    if (Array.isArray(payload.floorList)) {
      var kept = payload.floorList.filter(function (floor) { return !homeAds.has(floor && floor.type); });
      if (kept.length !== payload.floorList.length) { payload.floorList = kept; changed = true; }
      changed = clearList(payload, "webViewFloorList") || changed;
    }
    if (Array.isArray(payload.floors)) {
      var keptFloors = payload.floors.filter(function (floor) {
        if (!floor || typeof floor !== "object") return false;
        var fid = String(floor.mId || floor.refId || "");
        return !floorAds.has(fid) && !mineAds.has(fid);
      });
      if (keptFloors.length !== payload.floors.length) { payload.floors = keptFloors; changed = true; }
      changed = remove(payload, "bannerInfo") || changed;
      for (var i = 0; i < payload.floors.length; i++) {
        var floor = payload.floors[i], data = floor && floor.data;
        if (!isObject(data)) continue;
        /* 弹窗/浮层/气泡键：我的页、订单页、支付页等楼层通用清理 */
        for (var p = 0; p < popupKeys.length; p++) changed = remove(data, popupKeys[p]) || changed;
        changed = clearList(data, "commonTips") || changed;
        changed = clearList(data, "commonWindows") || changed;
        if (isObject(data.commentRemindInfo)) changed = clearList(data.commentRemindInfo, "infos") || changed;
        if (isObject(data.tnData)) {
          for (var t = 0; t < tnPromoKeys.length; t++) changed = remove(data.tnData, tnPromoKeys[t]) || changed;
        }
      }
    }
    for (var rp = 0; rp < rootPopupKeys.length; rp++) changed = remove(payload, rootPopupKeys[rp]) || changed;
    if (/^uniformRecommend/.test(functionId)) changed = cleanRecommend(payload) || changed;
    if (functionId === "getTabHomeInfo" && isObject(payload.result)) {
      changed = remove(payload.result, "iconInfo") || changed;
      changed = remove(payload.result, "roofTop") || changed;
    }
    return changed;
  }
  function cleanContainer(object, depth) {
    var changed = cleanPayload(object);
    if (depth >= 2) return changed;
    var keys = ["data", "result", "others"];
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (isObject(object[key])) {
        changed = cleanContainer(object[key], depth + 1) || changed;
      } else if (typeof object[key] === "string" && object[key].length) {
        try {
          var nested = unpack(object[key]);
          if (nested && cleanContainer(nested.value, depth + 1)) {
            object[key] = nested.pack(nested.value); changed = true;
          }
        } catch (_) {}
      }
    }
    return changed;
  }
  try {
    var decoded = unpack(response.body);
    if (!decoded || !cleanContainer(decoded.value, 0)) { pass(); return; }
    done({ body: decoded.pack(decoded.value) });
  } catch (_) { pass(); }
}());
