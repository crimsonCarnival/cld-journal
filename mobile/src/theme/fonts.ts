// Kirsty and Hapna are licensed, so they are loaded from the owner's CDN instead
// of being committed. Source Serif 4 (OFL) comes from Google Fonts. Offline
// without a cached copy, text falls back to system fonts.
const CDN = 'https://res.cloudinary.com/dzjid2tos/raw/upload';

export const FONT_URLS = {
  Kirsty: `${CDN}/v1764109057/Kirsty_Rg_oelmwv.otf`,
  Hapna: `${CDN}/v1764109056/Hapna_Slab_Serif_DemiBold_dwvx3i.ttf`,
  SourceSerif:
    'https://fonts.gstatic.com/s/sourceserif4/v15/vEFy2_tTDB4M7-auWDN0ahZJW3IX2ih5nk3AucvUHf6OAVIJmeUDygwjihdqrhw.ttf',
};

/** TenTap's WebView has its own font registry, so it needs its own rules. */
export const editorFontCss = Object.entries(FONT_URLS)
  .map(([family, url]) => `@font-face{font-family:${family};src:url(${url});font-display:swap}`)
  .join('\n');
