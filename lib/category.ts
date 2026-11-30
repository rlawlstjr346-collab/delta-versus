import type { CategoryKey } from "./types";

export const CATEGORY_LABEL: Record<CategoryKey, string> = {
  phone: "스마트폰",
  tablet: "태블릿",
  laptop: "노트북",
  desktop_pc: "데스크톱 PC",
  mini_pc: "미니 PC",
  nas: "NAS / 홈서버",
  headphone: "헤드폰",
  earbuds: "이어폰",
  audio_interface: "오디오 인터페이스",
  music_instrument: "샘플러 / 신디사이저 / 악기",
  camera_digital: "디지털 카메라",
  camera_film: "필름 카메라",
  action_cam: "액션캠 / 짐벌캠",
  lens: "카메라 렌즈",
  monitor: "모니터",
  keyboard: "키보드",
  drone: "드론",
  umpc: "UMPC / 휴대용 게이밍 PC",
  wearable: "웨어러블",
  generic: "기타 하드웨어",
};

// 순서가 곧 우선순위 (구체적 → 일반적)
const RULES: [CategoryKey, RegExp][] = [
  ["music_instrument", /\b(mpc|sp-?404|op-?(1|xy|z)|teenage\s*engineering|elektron|digitakt|digitone|octatrack|maschine|tr-?\d{1,4}|tb-?303|korg|minilogue|volca|moog|novation\s*circuit|polyend|synth|roland\s*(sp|tr|tb|mc|juno|fantom|jupiter)|arturia\s*(minifreak|microfreak|keystep))\b|신디사이저|신스|샘플러|드럼머신|그루브박스|키보드\s*신디/i],
  ["audio_interface", /\b(scarlett|focusrite|apollo|universal\s*audio|uad|rme|babyface|fireface|motu|audient|ssl\s*2|steinberg\s*ur|volt\s*\d)\b|오디오\s*인터페이스|audio\s*interface/i],
  ["umpc", /\b(umpc|gpd\s*(win|pocket|duo)|rog\s*ally|steam\s*deck|legion\s*go|ayaneo|onexplayer|msi\s*claw|nintendo\s*switch\s*2|switch\s*2)\b|스팀덱|로그\s*앨라이|닌텐도\s*스위치\s*2|스위치\s*2/i],
  ["action_cam", /\b(osmo\s*(pocket|action|360)|gopro|hero\s*\d+|insta360)\b|오스모|오즈모|액션캠|고프로/i],
  ["drone", /\b(dji\s*(mini|mavic|air\s*\d|avata|neo|flip|inspire)|mavic|avata|drone)\b|드론|매빅/i],
  ["lens", /\b\d{1,3}(-\d{1,3})?\s*mm\s*f\/?\s*\d|렌즈|\blens\b|\bsigma\s*\d|\bgm\s*ii\b/i],
  ["camera_film", /\b(contax\s*t\d|contax|yashica|olympus\s*(mju|μ|xa|om-?\d)|nikon\s*(fm2?|fe2?|f\d|28ti|35ti)|leica\s*m[1-7]\b|canon\s*(ae-1|af35|autoboy)|pentax\s*(17|mx|k1000)|konica|minolta|rollei|hasselblad\s*500|mamiya)|필름\s*카메라|필카|콘탁스/i],
  ["camera_digital", /\b(ricoh\s*gr|gr\s*i{1,3}x?|x100[a-z]*|fujifilm\s*x|fuji\s*x|x-?t\d|x-?s\d{1,2}|a7\s*[a-z0-9]*|α7|zv-?e?\d|eos\s*r\d*|lumix|nikon\s*z\s*\d|zf\b|leica\s*q\d?|sony\s*a\d{4}|om-?\d\b|g9\s*ii)\b|리코|후지필름|미러리스|카메라|디카/i],
  ["monitor", /\b(monitor|ultragear|odyssey|pg\d{2}|\d{2}gs\d{2}|studio\s*display|pro\s*display|oled\s*monitor)\b|모니터/i],
  ["keyboard", /\b(keyboard|hhkb|keychron|realforce|wooting|leopold|nuphy)\b|키보드|리얼포스|레오폴드/i],
  ["nas", /\b(nas|synology|ds\d{3,4}\+?|qnap|ts-\d{3,4}|ugreen\s*(nasync|dxp)|dxp\d{4}|minisforum\s*n5|n5\s*pro|truenas|unraid)\b|나스|홈서버/i],
  ["headphone", /\b(wh-?1000\s*xm\d|wh-?[a-z]*\d+[a-z0-9]*|xm\d\b|qc\s*ultra\s*headphones|quietcomfort\s*(45|ultra\s*headphones|headphones)|airpods\s*max|bose\s*700|momentum\s*\d|px\d|headphones?|hd\s*\d{3}|dt\s*\d{3}|ath-?m\d+x?)\b|헤드폰|헤드셋/i],
  ["earbuds", /\b(wf-?1000\s*xm\d|wf-?[a-z]*\d+[a-z0-9]*|airpods(\s*pro)?|galaxy\s*buds|buds\s*\d|earbuds|qc\s*ultra\s*earbuds|pixel\s*buds)\b|이어폰|버즈|에어팟/i],
  ["wearable", /\b(apple\s*watch|galaxy\s*watch|watch\s*\d|galaxy\s*ring|oura|garmin|fenix|forerunner)\b|워치|스마트링/i],
  ["tablet", /\b(ipad|galaxy\s*tab|tab\s*s\d+|xiaoxin\s*pad|xiaomi\s*pad|redmi\s*pad|matepad|pad\s*pro|oneplus\s*pad|tablet|y700|legion\s*tab)\b|아이패드|패드|태블릿|갤럭시\s*탭|탭\s*s\d/i],
  ["laptop", /\b(macbook|thinkpad|galaxy\s*book\d*|zenbook|vivobook|gram|xps|spectre|zephyrus|legion\s*(pro\s*)?\d|yoga\s*(slim|pro)|surface\s*laptop|laptop|notebook)\b|맥북|노트북|그램|갤럭시\s*북/i],
  ["mini_pc", /\b(mac\s*mini|minisforum|beelink|nuc|mini\s*pc|gmktec|asus\s*nuc)\b|맥\s*미니|미니\s*pc/i],
  ["desktop_pc", /\b(mac\s*studio|mac\s*pro|imac|ryzen|core\s*i\d|core\s*ultra|rtx\s*\d{4}|rx\s*\d{4}|arc\s*b\d{3}|\d{4}x3d|7500f|9600x|9700x|9950x|13600k|14600k|14700k|14900k|285k|265k|desktop)\b|맥\s*스튜디오|조립\s*pc|조립컴|본체|데스크톱|라이젠|그래픽카드/i],
  ["phone", /\b(iphone|galaxy\s*(s|z|a|note)\s*\d*|pixel\s*\d|xiaomi\s*\d+|redmi\s*note|nothing\s*phone|oneplus\s*\d+|xperia|smartphone|fold\s*\d|flip\s*\d)\b|아이폰|갤럭시\s*(s|z|a|폴드|플립)|폴드\d?|플립\d?|픽셀\s*\d|스마트폰/i],
];

export function detectCategory(name: string): CategoryKey {
  for (const [cat, re] of RULES) if (re.test(name)) return cat;
  return "generic";
}

export function isAppleDevice(name: string): boolean {
  return /\b(apple|iphone|ipad|macbook|mac\s*(studio|mini|pro)|imac|airpods|apple\s*watch)\b|아이폰|아이패드|맥북|맥\s*(스튜디오|미니)|에어팟/i.test(name);
}

export function isChinaDomestic(name: string): boolean {
  return /\b(xiaoxin|legion\s*y\d+|y700|redmi\s*k\d+|honor|vivo\s*(pad|x)|oppo\s*pad|iqoo|matepad|huawei)\b|샤오신|레노버\s*y700|내수/i.test(name);
}
