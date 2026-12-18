// What a note's file may be, for the two modules that ask: the + (pick-file.js,
// always loaded) and the one that makes a file ready (attach.js, loaded only
// when somebody adds one).
const ua = typeof navigator === 'undefined' ? '' : (navigator.userAgent || '');
// `image/heic` or `.heic` in this list makes an iPhone hand over the HEIC
// itself; without it Safari converts to JPEG on the way, which every step
// after this prefers. Windows and Linux are the other way round: their file
// windows grey out a HEIC or a MOV that isn't named.
export const ACCEPT = 'image/*,video/*,application/pdf,.pdf'
  + (/Windows|X11|CrOS/.test(ua) ? ',.heic,.heif,.mov,.m4v' : '');

export const MAX_BYTES = 50 * 1024 * 1024;  // api/_lib/files.mjs FILE_LIMITS.bytes
