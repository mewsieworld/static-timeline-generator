const moment = require('moment');

const sentenceCase = function (str) {
  if (typeof str !== 'string' || !str.length) {
    return str;
  }
  str = str.replace(/-/g, ' ');
  return str[0].toUpperCase() + str.slice(1).toLowerCase();
};

const humanizeDate = function (datetime, date) {
  const m = moment(datetime || date);
  if (datetime) {
    return m.format('LLL');
  }
  return m.format('LL');
};

const isWrappedInParagraphTags = function (html) {
  if (typeof html !== 'string') {
    return false;
  }
  return html.substring(0, 3) === '<p>';
};

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|svg)(\?.*)?$/i;
const PDF_EXT = /\.pdf(\?.*)?$/i;
const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)(\?.*)?$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/i;
const EMBED_URL = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com)\//i;

// Source documents: { src, title, caption, type } where type is
// 'image', 'pdf', 'audio', 'video', 'embed' (YouTube/Vimeo), 'link' (web page, new tab),
// 'entry' (another entry of this timeline; src is its id) or 'other'.
// If type is missing (or "auto") it is guessed from the file extension / URL.
const sourceType = function (source) {
  if (source.type && source.type !== 'auto') return source.type;
  const src = source.src || '';
  if (IMAGE_EXT.test(src)) return 'image';
  if (PDF_EXT.test(src)) return 'pdf';
  if (AUDIO_EXT.test(src)) return 'audio';
  if (VIDEO_EXT.test(src)) return 'video';
  if (EMBED_URL.test(src)) return 'embed';
  // Any other web address (a lecture page, article, archive…) opens in a new tab: most sites
  // refuse to be shown inside another page's popup.
  if (/^(https?:)?\/\//i.test(src)) return 'link';
  return 'other';
};

const SOURCE_ICONS = {
  image: 'fa-file-image',
  pdf: 'fa-file-pdf',
  audio: 'fa-file-audio',
  video: 'fa-file-video',
  embed: 'fa-circle-play',
  link: 'fa-globe',
  entry: 'fa-timeline',
  other: 'fa-file-lines',
};

const sourceIcon = function (source) {
  return SOURCE_ICONS[sourceType(source)] || SOURCE_ICONS.other;
};

const fileName = function (src) {
  if (!src) return 'Document';
  const clean = String(src).split(/[?#]/)[0];
  let name = clean.substring(clean.lastIndexOf('/') + 1);
  try {
    name = decodeURIComponent(name);
  } catch {
    // keep the raw name
  }
  return name || 'Document';
};

module.exports = {
  sourceType,
  sourceIcon,
  fileName,
  sentenceCase,
  humanizeDate,
  isWrappedInParagraphTags,
};
