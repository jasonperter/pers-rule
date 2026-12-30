(function () {
  var W = (typeof window !== "undefined" && window) ? window : null;
  var request = (W && W.$request) ? W.$request : (typeof $request === "object" ? $request : {});
  var response = (W && W.$response) ? W.$response : (typeof $response === "object" ? $response : undefined);
  var done = (W && W.$done) ? W.$done : (typeof $done === "function" ? $done : function () {});
  var ST = (typeof $persistentStore === "object" && $persistentStore && typeof $persistentStore.read === "function") ? $persistentStore : null;
  var KEY = "jd_start_post_pending";

  /* Shadowrocket: $done({}) 在响应阶段会吞掉原响应；绝不回传 headers */
  function pass() {
    if (response) {
      if (typeof response.body === "string") done({ body: response.body });
      else done(response);
    } else done({});
  }
  if (!/^https?:\/\/api\.m\.jd\.com(?::443)?\/client\.action(?:\?|$)/i.test(String(request.url || ""))) {
    pass(); return;
  }
  var status = response ? (response.statusCode !== undefined ? Number(response.statusCode) : Number(response.status || 0)) : 0;
  if (response && status && status !== 200) { pass(); return; }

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
  var urlMatch = /[?&]functionId=([^&#]*)/i.exec(String(request.url || ""));
  var functionId = "";
  try { functionId = urlMatch ? decodeURIComponent(urlMatch[1]) : ""; } catch (_) {}
  /* POST body 识别 functionId=start，兼容 form 与 JSON */
  var reqBody = typeof request.body === "string" ? request.body : "";
  if (!functionId && reqBody) {
    var m = /(?:^|&)functionId=([^&#]*)/i.exec(reqBody) || /"functionId"\s*:\s*"([^"]+)"/.exec(reqBody);
    if (m) try { functionId = decodeURIComponent(m[1]); } catch (_) {}
  }
  var isStart = ["start", "startup", "getSplash"].indexOf(functionId) !== -1;
  if (!response) {
    try { if (ST) ST.write(isStart ? "1" : null, KEY); } catch (_) {}
    done({}); return;
  }
  var pending = false;
  try { pending = !!(ST && ST.read(KEY) === "1"); if (ST) ST.write(null, KEY); } catch (_) {}
  if (typeof response.body !== "string" || !response.body) { pass(); return; }

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }
  function decodeBase64(text) {
    text = text.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 === 1) throw new Error("unsupported base64");
    var accumulator = 0, bits = 0, escaped = "";
    for (var i = 0; i < text.replace(/=+$/, "").length; i++) {
      var ch = text.replace(/=+$/, "").charAt(i);
      accumulator = (accumulator << 6) | base64.indexOf(ch);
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
  function cleanPayload(payload) {
    var changed = false;
    var splash = Array.isArray(payload.images) && (Object.prototype.hasOwnProperty.call(payload, "showTimesDaily") || isStart || pending);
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
      var keptFloors = payload.floors.filter(function (floor) { return !floorAds.has(floor && floor.mId); });
      if (keptFloors.length !== payload.floors.length) { payload.floors = keptFloors; changed = true; }
      changed = remove(payload, "bannerInfo") || changed;
      for (var i = 0; i < payload.floors.length; i++) {
        var floor = payload.floors[i], data = floor && floor.data;
        if (!isObject(data)) continue;
        if (floor.mId === "basefloorinfo") {
          var ks = ["commonPopup", "commonPopup_dynamic", "floatLayer"];
          for (var j = 0; j < ks.length; j++) changed = remove(data, ks[j]) || changed;
          var ls = ["commonTips", "commonWindows"];
          for (var k = 0; k < ls.length; k++) changed = clearList(data, ls[k]) || changed;
        } else if (floor.mId === "userinfo") {
          changed = remove(data, "newPlusBlackCard") || changed;
        }
      }
    }
    if (functionId === "getTabHomeInfo" && isObject(payload.result)) {
      changed = remove(payload.result, "iconInfo") || changed;
      changed = remove(payload.result, "roofTop") || changed;
    }
    /* 仅置 0 已存在键，绝不碰 encryptTransmission / JDCart.requestEncryption / JDCronet.enc_switch */
    var monitors = [
      [payload.JDMessage && payload.JDMessage.socketmonitor, "isSocketEstablishedAhead"],
      [payload.JDMessage && payload.JDMessage.socketmonitor, "isSocketReport"],
      [payload.JDHttpToolKit && payload.JDHttpToolKit.httpdns, "httpdns"]
    ];
    for (var q = 0; q < monitors.length; q++) {
      var obj = monitors[q][0], key = monitors[q][1];
      if (isObject(obj) && Object.prototype.hasOwnProperty.call(obj, key) && Number(obj[key]) !== 0) {
        obj[key] = 0; changed = true;
      }
    }
    return changed;
  }
  function cleanContainer(object, depth) {
    var changed = cleanPayload(object);
    if (depth >= 2) return changed;
    var keys = ["data", "result"];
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
