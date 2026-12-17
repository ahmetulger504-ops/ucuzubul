export const UCUZUBUL_CHATGPT_WIDGET_URI = "ui://ucuzubul/listings-v1.html";
export const UCUZUBUL_CHATGPT_WIDGET_META = {
  ui: { resourceUri: UCUZUBUL_CHATGPT_WIDGET_URI },
} as const;

const mimeType = "text/html;profile=mcp-app";
const html = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>UcuzuBul · Listing results</title>
<style>
:root{color-scheme:light dark;font:14px/1.45 system-ui,sans-serif}
body{margin:0;padding:14px;color:CanvasText;background:Canvas}
main{max-inline-size:720px;margin:auto;overflow-wrap:anywhere}
h1,h2,h3,p{margin:0}h1{font-size:18px}h2{font-size:14px;margin-top:12px}h3{font-size:15px}
#status{margin:7px 0}.muted{color:GrayText;font-size:12px}
ul{padding:0;margin:7px 0;list-style:none}.card{border:1px solid GrayText;border-radius:11px;padding:10px;margin-bottom:8px}
.card p{margin-top:3px}.price{font-weight:650}.source{font-size:12px}
.card button{margin-top:6px;padding:4px 8px;font:inherit;cursor:pointer}.card button:disabled{cursor:default}
</style>
</head>
<body>
<main aria-labelledby="heading">
<h1 id="heading">UcuzuBul · Listing results</h1>
<p id="status" role="status">Waiting for the search result…</p>
<p id="notice" class="muted">Prices are observations, not verified checkout quotes. Stock and seller identity are not verified.</p>
<details id="exclusions" class="muted" hidden>
<summary id="exclusions-label"></summary><ul id="exclusion-reasons"></ul>
</details>
<ul id="list" aria-label="Listings"></ul>
<p id="link-status" class="muted" role="status" hidden></p>
<section id="coverage" hidden><h2 id="coverage-label">Source coverage</h2><ul id="sources"></ul></section>
</main>
<script>
(function () {
  "use strict";
  const host = window.parent;
  const get = (id) => document.getElementById(id);
  const status = get("status"), list = get("list"), sources = get("sources");
  const coverage = get("coverage"), exclusions = get("exclusions");
  const exclusionLabel = get("exclusions-label"), exclusionReasons = get("exclusion-reasons");
  const text = (value, size) => typeof value === "string" ? value.slice(0, size) : "";
  let ready = false, target = "*", origin = null, translated = false;
  let failed = false, openLinks = false, nextLinkId = 2, opening = null;
  const linkStatus = get("link-status");
  const ebayItem = /^\/itm\/(?:[^/]+\/)?\d{8,16}\/?$/i;
  const marketPaths = {
    "sahibinden.com": /^\/ilan\/[^/]+-\d{8,16}\/detay\/?$/i,
    "letgo.com": /^\/(?:[a-z]{2}\/)?item\/[^/]+-iid-\d{8,16}\/?$/i,
    "kleinanzeigen.de": /^\/s-anzeige\/[^/]+\/\d{8,16}-\d+-\d+\/?$/i,
    "ebay.com": ebayItem, "ebay.de": ebayItem, "ebay.co.uk": ebayItem,
    "ebay.fr": ebayItem, "ebay.es": ebayItem, "ebay.it": ebayItem,
  };
  const pick = (tr, en) => translated ? tr : en;
  const send = (message) => host.postMessage(Object.assign({jsonrpc:"2.0"},message),target);
  const notify = (method, params) => send({method,params});
  const node = (tag, value, css) => {
    const result = document.createElement(tag);
    result.textContent = value;
    if (css) result.className = css;
    return result;
  };
  const layout = () => {
    if (ready) notify("ui/notifications/size-changed", {height:Math.ceil(document.documentElement.scrollHeight)});
  };
  const unavailable = () => {
    list.replaceChildren(); sources.replaceChildren(); coverage.hidden = true; exclusions.hidden = true;
    status.textContent = pick("Sonuç kartı açılmadı. Sohbetteki metin sonucunu kullan.", "The result card is unavailable. Use the text result in the conversation.");
    layout();
  };
  const condition = (value) => ({
    new:pick("Sıfır","New"), used:pick("İkinci el","Used"),
    refurbished:pick("Yenilenmiş","Refurbished")
  })[value] || pick("Belirtilmedi","Not reported");
  const cosmeticGrade = value => ({
    like_new:pick("Sıfır gibi","Like new"), good:pick("İyi","Good"),
    fair:pick("Orta","Fair"), damaged:pick("Hasarlı","Damaged"),
  })[value] || "";
  const fulfillmentLabel = value => ({
    available:pick("Var","Available"),
    unavailable:pick("Yok","Unavailable"),
    conflicting:pick("Çelişkili","Conflicting"),
  })[value] || "";
  const consoleLabel = value => ({
    original_disc:pick("İlk kasa, diskli","Original, disc"),
    original_digital:pick("İlk kasa, dijital","Original, digital"),
    slim_disc:pick("Slim, diskli","Slim, disc"),
    slim_digital:pick("Slim, dijital","Slim, digital"),
    pro_disc:pick("Pro, disk sürücülü","Pro, with disc drive"),
    pro_digital:pick("Pro, dijital","Pro, digital"),
    global:pick("Global sürüm","Global hardware"),
    china:pick("Çin sürümü","China hardware"),
  })[value] || "";
  const provider = (value) => ({
    index_lead:pick("Arama dizini bağlantısı","Search-index lead"),
    official_api:pick("Resmi API","Official API"),
    local_catalog:pick("Yerel katalog","Local catalog"),
    authorized_local_catalog:pick("Yetkili yerel katalog","Authorized local catalog"),
    operator_supplied_local_catalog:pick("Yerel katalog","Local catalog"),
    approved_recorded_observations:pick("Kayıtlı gözlem","Saved observation"),
    recorded_archive:pick("Tarihî kayıt · Canlı değil","Historical observation · Not live"),
    fixture:pick("Test verisi","Test fixture")
  })[value] || text(value, 45) || pick("Belirtilmedi","Not reported");
  function approvedLink(row) {
    if (!openLinks || row.evidence !== "opened_listing_page") return null;
    const raw = text(row.url, 512);
    if (!raw || raw !== row.url) return null;
    try {
      const url = new URL(raw);
      const hostname = url.hostname.replace(/^www\./, "");
      if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash ||
          !Object.hasOwn(marketPaths,hostname) || row.host !== hostname || !marketPaths[hostname].test(url.pathname)) return null;
      if ([...url.searchParams.keys()].some(key =>
        /^(?:auth|session|signature|sig|key|password|secret|jwt)$/i.test(key) ||
        /token|x-amz-|x-goog-/i.test(key))) return null;
      return url.href;
    } catch { return null; }
  }
  function finishLink(unavailable) {
    if (!opening) return;
    clearTimeout(opening.timer);
    opening.button.disabled = false;
    opening = null;
    linkStatus.hidden = !unavailable;
    if (unavailable) linkStatus.textContent = pick(
      "Bağlantı açılamadı. İlan adresini metin sonucundan kullanabilirsin.",
      "Could not open the link. You can use the address in the text result."
    );
    layout();
  }
  function openListing(event, button, url) {
    if (!event.isTrusted || !ready || !openLinks || opening) return;
    button.disabled = true;
    linkStatus.hidden = true;
    const id = nextLinkId++;
    opening = {id, button, timer: setTimeout(() => finishLink(true), 5000)};
    send({id,method:"ui/open-link",params:{url}});
  }
  function money(value) {
    if (!value || !/^[A-Z]{3}$/.test(text(value.currency,4))) return "";
    const amount = value.amount;
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount >= 1e12) return "";
    try { return new Intl.NumberFormat(document.documentElement.lang,{style:"currency",currency:value.currency}).format(amount); }
    catch { return ""; }
  }
  function isExternal(origin) {
    return origin === "client_observations" || origin === "chatgpt_web_research";
  }
  function render(call) {
    const data = call && call.structuredContent;
    if (!data || !Array.isArray(data.listings) || call.isError === true) { unavailable(); return; }
    list.replaceChildren(); sources.replaceChildren();
    linkStatus.hidden = true;
    const query = text(data.query,120);
    get("heading").textContent = isExternal(data.origin)
      ? pick("UcuzuBul · İlan karşılaştırması","UcuzuBul · Listing comparison")
      : pick("UcuzuBul · İlan sonuçları","UcuzuBul · Listing results");
    const validRows = data.listings.slice(0,10).filter(row => row && !!text(row.title,200));
    const prefix = query ? query + " · " : "";
    const count = v => Number.isSafeInteger(v) && v >= 0 && v <= 12 ? v : 0;
    const excluded = count(data.excluded) + count(data.rejected) + count(data.conflictingDuplicates);
    exclusions.hidden = excluded === 0;
    exclusions.open = false;
    exclusionReasons.replaceChildren();
    if (excluded > 0) {
      exclusionLabel.textContent = excluded + pick(
        " ilan karşılaştırma dışında kaldı", " listings were left out"
      );
      const reasons = {
        product_match_not_confirmed: pick("Model veya varyant doğrulanamadı","Product or variant not confirmed"),
        conflicting_condition: pick("Çelişen kondisyon beyanı","Conflicting condition claim"),
        inactive_listing_notice: pick("Satılmış, ayrılmış veya kaldırılmış ilan","Sold, reserved or removed listing"),
        condition_not_reported: pick("Kondisyon belirtilmedi","Condition not reported"),
        different_condition: pick("Farklı kondisyon","Different condition"),
        price_not_reported: pick("Fiyat belirtilmedi","Price not reported"),
        different_currency: pick("Farklı para birimi","Different currency"),
        country_not_reported: pick("Ülke belirtilmedi","Country not reported"),
        different_country: pick("Farklı ülke","Different country"),
        different_or_missing_grade: pick("Kozmetik durum farklı veya eksik","Different or missing cosmetic grade"),
      };
      for (const [key,label] of Object.entries(reasons)) {
        const n = count(data.excludedByReason && data.excludedByReason[key]);
        if (n) exclusionReasons.append(node("li",label + ": " + n));
      }
      if (count(data.rejected)) exclusionReasons.append(node("li",pick("Geçersiz veri: ","Rejected input: ") + data.rejected));
      if (count(data.conflictingDuplicates)) exclusionReasons.append(node("li",pick("Çelişen tekrar: ","Conflicting repeat: ") + data.conflictingDuplicates));
    }
    status.textContent = prefix + (data.status === "unavailable"
      ? pick("Kaynaklara ulaşılamadı.","Sources unavailable.")
      : validRows.length === 0
        ? pick("Gösterilecek ilan bulunamadı.","No listings returned.")
        : validRows.length + pick(" ilan gösteriliyor."," listings shown.")
        + (data.status === "partial" ? pick(" Bazı kaynaklara ulaşılamadı."," Some sources were unavailable.") : ""));
    for (const row of validRows) {
      const item = node("li","","card"), price = money(row.price);
      item.append(node("h3",text(row.title,200)));
      item.append(node("p",price || pick("Gözlenen fiyat yok","No observed price"),"price"));
      const grade = cosmeticGrade(text(row.grade,20));
      item.append(node("p",pick("Durum: ","Condition: ") + condition(text(row.condition,20)) + (grade ? " · " + grade : ""),"source"));
      const match = row.match;
      const capacity = match && Array.isArray(match.capacitySignals) && match.capacitySignals.length === 1
        ? match.capacitySignals[0] : null;
      const capacityLabel = Number.isSafeInteger(capacity) && capacity > 0 && capacity <= 16384
        ? (match.capacityKind === "graphics_memory" ? "VRAM: " : pick("Depolama: ","Storage: ")) + capacity + " GB"
        : "";
      const edition = match && consoleLabel(text(match.observedVariant,40));
      const specs = [capacityLabel,edition].filter(Boolean).join(" · ");
      if (specs) item.append(node("p",specs,"source"));
      const external = isExternal(row.origin);
      const source = text(external ? row.host : row.source, 70) || pick("Belirtilmedi","Not reported");
      const evidence = external ? (row.evidence === "opened_listing_page" ? pick("İlan sayfası gözlemi","Listing page observation") : pick("Arama özeti","Search snippet")) : provider(text(row.provenance,45));
      item.append(node("p",pick("Kaynak: ","Source: ") + source + " · " + evidence,"source"));
      const date = text(row.observedOn || row.observedAt,35);
      if (date && Number.isFinite(Date.parse(date))) item.append(node("p",pick("Gözlem: ","Observed: ")+date,"muted"));
      const published = text(row.listedOn,10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(published)) item.append(node("p",pick("İlan tarihi: ","Listed: ")+published,"muted"));
      const battery = row.defects && row.defects.reportedBatteryHealth;
      if (Number.isInteger(battery) && battery >= 0 && battery <= 100) item.append(node("p",pick("Satıcı beyanı, pil sağlığı: ","Seller-reported battery health: ") + battery + "%","muted"));
      const signal = row.fulfillment;
      if (signal) {
        const shipping = fulfillmentLabel(text(signal.shipping,20));
        const pickup = fulfillmentLabel(text(signal.pickup,20));
        const options = [shipping && pick("Kargo: ","Shipping: ") + shipping, pickup && pick("Elden teslim: ","Pickup: ") + pickup].filter(Boolean).join(" · ");
        if (options) item.append(node("p",options,"source"));
      }
      if (signal && Array.isArray(signal.paymentRisks) && signal.paymentRisks.length) item.append(node("p",pick("Ödeme riski işareti var. Metin sonucundaki ayrıntılara bak.","Payment risk signal. See the text result for details."),"source"));
      const href = external ? approvedLink(row) : null;
      if (href) {
        const button = node("button",pick("İlanı aç","Open listing"));
        button.type = "button";
        button.setAttribute("aria-label",button.textContent + ": " + text(row.title,100));
        button.addEventListener("click", event => openListing(event,button,href));
        item.append(button);
      }
      list.append(item);
    }
    if (Array.isArray(data.sources)) for (const item of data.sources.slice(0,12)) {
      if (!item || !text(item.source,50)) continue;
      const badge = ({
        found:pick("Kayıt var","Found"), empty:pick("Kayıt yok","Empty"),
        unconfigured:pick("Yapılandırılmamış","Not configured"), not_checked:pick("Kontrol edilmedi","Not checked"),
        ok:pick("Yanıt geldi","Responded"), partial:pick("Kısmi","Partial"),
        unavailable:pick("Ulaşılamadı","Unavailable"), unsupported:pick("Desteklenmiyor","Unsupported"),
        skipped:pick("Atlandı","Skipped"), error:pick("Hata","Error")
      })[text(item.status,30)] || pick("Durum belirtilmedi","Status not reported");
      const count = Number.isSafeInteger(item.count) && item.count >= 0 ? " · "+item.count : "";
      sources.append(node("li",text(item.source,50)+" · "+badge+count,"source"));
    }
    coverage.hidden = sources.childElementCount === 0;
    layout();
  }
  window.addEventListener("message",function (event) {
    if (host === window || event.source !== host || (origin !== null && event.origin !== origin)) return;
    const rpc = event.data;
    if (!rpc || typeof rpc !== "object" || rpc.jsonrpc !== "2.0") return;
    if (!ready && !failed && rpc.id === 1 && !rpc.method) {
      if (rpc.error || !rpc.result || typeof rpc.result !== "object") { failed = true; unavailable(); return; }
      origin = event.origin;
      target = origin && origin !== "null" ? origin : "*";
      const locale = text(rpc.result.hostContext && rpc.result.hostContext.locale,20);
      translated = /^tr(?:-|$)/i.test(locale);
      openLinks = !!(rpc.result.hostCapabilities && rpc.result.hostCapabilities.openLinks &&
        typeof rpc.result.hostCapabilities.openLinks === "object");
      document.documentElement.lang = translated ? "tr" : "en";
      get("heading").textContent = pick("UcuzuBul · İlan sonuçları","UcuzuBul · Listing results");
      get("notice").textContent = pick("Fiyatlar gözlemdir, ödeme fiyatı değildir. Stok ve satıcı kimliği doğrulanmadı.","Prices are observations, not verified checkout quotes. Stock and seller identity are not verified.");
      get("coverage-label").textContent = pick("Kaynak kapsamı","Source coverage");
      list.setAttribute("aria-label",pick("İlanlar","Listings"));
      status.textContent = pick("Arama sonucu bekleniyor…","Waiting for the search result…");
      ready = true;
      notify("ui/notifications/initialized",{});
      layout();
    } else if (ready && opening && !rpc.method && rpc.id === opening.id) {
      finishLink(Boolean(rpc.error || !rpc.result || rpc.result.isError === true));
    } else if (ready && rpc.method === "ui/notifications/tool-result" && rpc.id === undefined) {
      render(rpc.params);
    } else if (ready && rpc.method === "ui/resource-teardown" && (typeof rpc.id === "number" || typeof rpc.id === "string")) {
      send({id:rpc.id,result:{}});
      finishLink(false);
      ready = false;
      failed = true;
    }
  });
  if (host !== window) {
    send({id:1,method:"ui/initialize",params:{appInfo:{name:"ucuzubul-listings",version:"1.0.0"},appCapabilities:{availableDisplayModes:["inline"]},protocolVersion:"2026-01-26"}});
    setTimeout(function () { if (!ready && !failed) { failed = true; unavailable(); } },6000);
  } else unavailable();
}());
</script>
</body>
</html>`;

export function widgetResource() {
  return {
    uri: UCUZUBUL_CHATGPT_WIDGET_URI,
    mimeType,
    text: html,
    _meta: { ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } } },
  };
}
