/* 原型 · 界面风格主题引擎（由 app/shared/themes.js 同源转换，勿手工改逻辑） */
(function(){
/**
 * 共享主题引擎 · 界面整体风格（纯数据 + 纯函数，无 DOM / 无存储依赖）
 *
 * 每个预设只给 4 个核心色（主色 / 页面底色 / 卡片与表面色 / 正文色），
 * 其余语义变量由 cssVars() 用颜色混合派生，保证切到任一风格后整套界面协调。
 * 原型使用同源代码的浏览器版 prototype/js/themes.js（挂 window.Themes）。
 *
 * 注意：红球 / 蓝球 / 数字球的颜色属业务语义，任何主题下都不改变。
 */
const clamp = x => Math.max(0, Math.min(255, Math.round(x)));
function parse(hex) {
  let s = String(hex || '').trim().replace(/^#/, '');
  if (s.length === 3) s = s.split('').map(c => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return [0, 0, 0];
  return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16));
}
const hex = rgb => '#' + rgb.map(c => clamp(c).toString(16).padStart(2, '0')).join('');
/** 两个十六进制颜色按 t（0→a，1→b）线性混合 */
function mix(a, b, t) {
  const x = parse(a), y = parse(b), k = Math.max(0, Math.min(1, Number(t) || 0));
  return hex([0, 1, 2].map(i => x[i] + (y[i] - x[i]) * k));
}
/** 感知亮度 0（黑）–1（白），用于判断自定义配色是否属于深色风格 */
function luminance(c) {
  const [r, g, b] = parse(c).map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 当前主流设计风格备选（8 套） */
const THEME_PRESETS = [
  { id: 'festive', name: '喜庆浅粉', desc: '彩票中奖的喜庆氛围 · 默认', primary: '#D83B5B', bg: '#FFF6F8', card: '#FFFFFF', text: '#3A2230' },
  { id: 'chinese', name: '中式朱红', desc: '朱红 + 米白，传统东方配色', primary: '#C8102E', bg: '#FBF4EC', card: '#FFFDF9', text: '#3A2418' },
  { id: 'morandi', name: '莫兰迪灰粉', desc: '低饱和灰调，柔和高级感', primary: '#9A7C86', bg: '#F4F0EF', card: '#FBF9F8', text: '#4A3E42' },
  { id: 'klein', name: '克莱因蓝', desc: '高饱和蓝 + 冷白，现代科技感', primary: '#1D3FBF', bg: '#F2F6FD', card: '#FFFFFF', text: '#1E2942' },
  { id: 'mint', name: '薄荷青绿', desc: '清新通透，长时间看不累', primary: '#1E9E77', bg: '#F0FAF6', card: '#FFFFFF', text: '#1D3F37' },
  { id: 'cream', name: '奶油赤陶', desc: '暖橙 + 奶油白，温和治愈', primary: '#D2691E', bg: '#FFF8EE', card: '#FFFDF8', text: '#4A3020' },
  { id: 'slate', name: '极简石墨', desc: '中性石墨灰，克制专业', primary: '#465569', bg: '#F5F7F9', card: '#FFFFFF', text: '#26313D' },
  { id: 'dark', name: '暗夜深色', desc: '深底浅字，夜间使用', primary: '#F0788F', bg: '#161920', card: '#21252E', text: '#ECEFF6', dark: true }
];

const findPreset = id => THEME_PRESETS.find(t => t.id === id) || THEME_PRESETS[0];

/** 自定义色盘：主色 / 页面底色 / 卡片表面色 → 一套主题配置 */
function customTheme(colors) {
  const c = colors || {};
  const primary = /^#[0-9a-fA-F]{3,6}$/.test(c.primary || '') ? c.primary : '#D83B5B';
  const bg = /^#[0-9a-fA-F]{3,6}$/.test(c.bg || '') ? c.bg : '#FFF6F8';
  const card = /^#[0-9a-fA-F]{3,6}$/.test(c.card || '') ? c.card : '#FFFFFF';
  const dark = luminance(card) < 0.45;
  return {
    id: 'custom', name: '自定义配色', desc: '由色盘选色实时派生',
    primary, bg, card, text: dark ? '#EEF1F7' : '#2E2A32', dark
  };
}

/** 主体默认规则 → CSS 变量表（可直接写到 documentElement.style） */
function cssVars(t) {
  const dark = !!t.dark;
  const p = t.primary, bg = t.bg, card = t.card, text = t.text;
  const L = dark ? card : '#FFFFFF';        // 浅色方向基色
  const D = dark ? '#0A0C12' : text;        // 深色方向基色
  const surface = t.surface || (dark ? mix(card, '#FFFFFF', .05) : '#FFFFFF');
  const border = t.border || (dark ? mix(card, '#FFFFFF', .14) : mix(p, surface, .82));
  const line = mix(border, surface, .5);
  const text2 = dark ? mix(text, card, .28) : mix(text, surface, .32);
  const muted = mix(text2, surface, .45);
  const faint = mix(muted, surface, .32);
  const ok = '#2E9E6B', warn = '#D07A12', bad = '#D93026';
  const tone = (base, lightMix, darkMix) => dark ? mix(base, card, darkMix) : mix(base, '#FFFFFF', lightMix);
  return {
    '--primary': p,
    '--primary-d': mix(p, D, .22),
    '--primary-l': mix(p, L, dark ? .76 : .86),
    '--primary-ll': mix(p, L, dark ? .88 : .94),
    '--brand': mix(p, dark ? '#FFB36B' : '#C2410C', .35),
    '--brand-l': tone(mix(p, '#E8622A', .5), .88, .82),
    '--bg': bg,
    '--canvas': mix(bg, p, dark ? .06 : .05),
    '--card': card,
    '--surface': surface,
    '--surface-2': dark ? mix(card, '#FFFFFF', .035) : mix(surface, p, .025),
    '--surface-3': dark ? mix(card, '#FFFFFF', .075) : mix(surface, p, .065),
    '--surface-4': dark ? mix(card, '#FFFFFF', .02) : mix(surface, p, .035),
    '--border': border,
    '--line': line,
    '--chip': dark ? mix(card, '#FFFFFF', .075) : mix(surface, p, .06),
    '--text': text,
    '--text2': text2,
    '--muted': muted,
    '--faint': faint,
    '--ok': ok, '--ok-bg': tone(ok, .88, .80), '--ok-line': tone(ok, .72, .62), '--on-ok': dark ? mix(ok, text, .55) : '#177443',
    '--warn': warn, '--warn-bg': tone(warn, .88, .80), '--warn-line': tone(warn, .72, .62), '--on-warn': dark ? mix(warn, text, .55) : '#8A5A0B',
    '--bad': bad, '--bad-bg': tone(bad, .90, .82), '--bad-line': tone(bad, .76, .66), '--on-bad': dark ? mix(bad, text, .55) : '#B32A21',
    '--info': p, '--info-bg': tone(p, .92, .84), '--info-line': mix(p, L, .78), '--on-info': dark ? mix(p, text, .5) : '#8A2340',
    '--btn-bg': surface,
    '--btn-border': border,
    '--inp-bg': surface,
    '--inp-border': border,
    '--logo-2': mix(p, L, dark ? .45 : .55),
    '--on-primary': dark ? '#1A1D24' : '#FFFFFF',
    '--tb-line': dark ? mix(p, card, .35) : '#E58AA3',
    '--tb-omit': dark ? mix(text, card, .55) : '#C3A8B1',
    '--scroll-thumb': dark ? mix(card, '#FFFFFF', .2) : mix(p, surface, .55),
    '--shadow': dark ? '0 1px 2px rgba(0,0,0,.35)' : '0 1px 2px rgba(90,40,55,.05)'
    // 号码球固有色 --ball-red / --ball-blue / --ball-digit / --ball-hit 不覆盖
  };
}

window.Themes={THEME_PRESETS,findPreset,customTheme,cssVars,mix,luminance};
})();
