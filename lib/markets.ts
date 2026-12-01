import { isAppleDevice, isChinaDomestic } from "./category";
import { isVerifiedAppleProfile, normalizeBrandName } from "./entityGate";
import type { CategoryKey, DeviceProfile, MarketLink, RegionSku } from "./types";

type PlatformId =
  | "danawa" | "naver" | "coupang" | "kream" | "bunjang" | "daangn" | "joongna"
  | "mule" | "slrclub" | "quasarzone" | "coolenjoy" | "asamo" | "reverb" | "mercari_jp"
  | "ebay" | "aliexpress" | "taobao" | "jd" | "amazon" | "bh";

const enc = encodeURIComponent;

export const PLATFORMS: Record<PlatformId, { name: string; kind: MarketLink["kind"]; url: (q: string) => string }> = {
  danawa: { name: "다나와", kind: "new", url: (q) => `https://search.danawa.com/dsearch.php?query=${enc(q)}` },
  naver: { name: "네이버 쇼핑", kind: "new", url: (q) => `https://search.shopping.naver.com/search/all?query=${enc(q)}` },
  coupang: { name: "쿠팡", kind: "new", url: (q) => `https://www.coupang.com/np/search?q=${enc(q)}` },
  kream: { name: "KREAM", kind: "resale", url: (q) => `https://kream.co.kr/search?keyword=${enc(q)}` },
  bunjang: { name: "번개장터", kind: "used", url: (q) => `https://m.bunjang.co.kr/search/products?q=${enc(q)}` },
  daangn: { name: "당근", kind: "used", url: (q) => `https://www.daangn.com/kr/buy-sell/?search=${enc(q)}` },
  joongna: { name: "중고나라", kind: "used", url: (q) => `https://web.joongna.com/search/${enc(q)}` },
  mule: { name: "뮬 (악기 장터)", kind: "community", url: (q) => `https://www.mule.co.kr/bbs/market/sell?qf=title&qs=${enc(q)}` },
  slrclub: { name: "SLR클럽 장터", kind: "community", url: (q) => `https://www.slrclub.com/bbs/zboard.php?id=used_market&sn=off&ss=on&sc=on&keyword=${enc(q)}` },
  quasarzone: { name: "퀘이사존", kind: "community", url: (q) => `https://quasarzone.com/groupSearches?keyword=${enc(q)}` },
  coolenjoy: { name: "쿨엔조이 장터", kind: "community", url: (q) => `https://coolenjoy.net/bbs/mart2?sfl=wr_subject&stx=${enc(q)}` },
  asamo: { name: "아사모 (네이버 카페)", kind: "community", url: (q) => `https://cafe.naver.com/appleiphone?iframe_url=/ArticleSearchList.nhn%3Fsearch.query=${enc(q)}` },
  reverb: { name: "Reverb", kind: "global", url: (q) => `https://reverb.com/marketplace?query=${enc(q)}` },
  mercari_jp: { name: "Mercari JP", kind: "global", url: (q) => `https://jp.mercari.com/search?keyword=${enc(q)}` },
  ebay: { name: "eBay", kind: "global", url: (q) => `https://www.ebay.com/sch/i.html?_nkw=${enc(q)}` },
  aliexpress: { name: "AliExpress", kind: "global", url: (q) => `https://www.aliexpress.com/wholesale?SearchText=${enc(q)}` },
  taobao: { name: "타오바오", kind: "global", url: (q) => `https://s.taobao.com/search?q=${enc(q)}` },
  jd: { name: "징둥(JD)", kind: "global", url: (q) => `https://search.jd.com/Search?keyword=${enc(q)}` },
  amazon: { name: "Amazon", kind: "global", url: (q) => `https://www.amazon.com/s?k=${enc(q)}` },
  bh: { name: "B&H", kind: "global", url: (q) => `https://www.bhphotovideo.com/c/search?q=${enc(q)}` },
};

const BASE_KR: PlatformId[] = ["danawa", "naver", "bunjang", "daangn"];

const BY_CATEGORY: Record<CategoryKey, PlatformId[]> = {
  phone: ["danawa", "coupang", "bunjang", "daangn", "joongna", "ebay"],
  tablet: ["danawa", "coupang", "bunjang", "daangn", "joongna"],
  laptop: ["danawa", "coupang", "quasarzone", "bunjang", "daangn", "joongna"],
  desktop_pc: ["danawa", "quasarzone", "coolenjoy", "bunjang", "daangn", "joongna"],
  mini_pc: ["danawa", "quasarzone", "coolenjoy", "bunjang", "aliexpress", "amazon"],
  nas: ["danawa", "quasarzone", "coolenjoy", "bunjang", "amazon", "aliexpress"],
  headphone: ["danawa", "kream", "bunjang", "daangn", "joongna", "ebay"],
  earbuds: ["danawa", "kream", "bunjang", "daangn", "joongna"],
  audio_interface: ["danawa", "mule", "bunjang", "reverb", "bh"],
  music_instrument: ["danawa", "mule", "bunjang", "daangn", "reverb", "bh", "mercari_jp"],
  camera_digital: ["danawa", "slrclub", "kream", "bunjang", "daangn", "mercari_jp", "ebay"],
  camera_film: ["slrclub", "kream", "bunjang", "daangn", "mercari_jp", "ebay"],
  action_cam: ["danawa", "kream", "slrclub", "bunjang", "daangn"],
  lens: ["danawa", "slrclub", "bunjang", "mercari_jp", "ebay", "bh"],
  monitor: ["danawa", "quasarzone", "coolenjoy", "bunjang", "daangn"],
  keyboard: ["danawa", "quasarzone", "bunjang", "daangn", "aliexpress"],
  drone: ["danawa", "bunjang", "daangn", "joongna", "ebay"],
  umpc: ["danawa", "quasarzone", "bunjang", "aliexpress", "amazon"],
  wearable: ["danawa", "coupang", "bunjang", "daangn"],
  generic: [...BASE_KR, "ebay"],
};

export interface MarketLinkOptions {
  brand?: string | null;
  isApple?: boolean;
}

export function buildMarketLinks(
  name: string,
  category: CategoryKey,
  region: RegionSku = "kr_official",
  options?: MarketLinkOptions
): MarketLink[] {
  const ids = [...BY_CATEGORY[category]];
  const verifiedApple =
    options?.isApple !== undefined
      ? options.isApple
      : options?.brand !== undefined && options.brand !== null
      ? normalizeBrandName(options.brand) === "Apple"
      : isAppleDevice(name);

  if (verifiedApple && !ids.includes("asamo")) ids.splice(Math.min(2, ids.length), 0, "asamo");
  const china = isChinaDomestic(name);
  if (china || region === "cn_import") {
    for (const id of ["aliexpress", "taobao", "jd"] as PlatformId[]) if (!ids.includes(id)) ids.push(id);
  }
  if (region === "global") {
    for (const id of ["ebay", "amazon"] as PlatformId[]) if (!ids.includes(id)) ids.push(id);
  }
  return ids.map((id) => {
    const p = PLATFORMS[id];
    return { platform: p.name, kind: p.kind, url: p.url(name) };
  });
}

/**
 * Builds marketplace links strictly from a VERIFIED DeviceProfile's canonical brand & silicon architecture.
 * Never derives Apple/아사모 status from raw user search strings; returns [] for unresolved entities.
 */
export function buildMarketLinksForProfile(
  profile: DeviceProfile,
  searchQuery: string,
  region: RegionSku = "kr_official"
): MarketLink[] {
  if (profile.resolution && profile.resolution.status !== "verified_released") {
    return [];
  }
  const verifiedApple = isVerifiedAppleProfile(profile);
  return buildMarketLinks(searchQuery, profile.device.category, region, {
    brand: profile.device.brand,
    isApple: verifiedApple,
  });
}

/** 패션/잡화 전문몰 — 테크 기기 장터 목록에 절대 섞이면 안 되는 도메인 */
export const FASHION_DOMAINS = ["musinsa.com", "29cm.co.kr", "wconcept.co.kr", "zigzag.kr", "ably", "ssfshop.com", "hfashionmall.com", "lotteon.com/p/display/shop/seltDpShop/fashion"];
