/**
 * Official Apex Sports Arena venue location configuration.
 * Official Google Maps pin: https://maps.app.goo.gl/XNDL1EtN2WNawEwu5
 *
 * - Default directions URL opens the official Google Maps link directly
 *   (launching the Google Maps app on Android/iOS or browser tab on desktop).
 * - Optional `REACT_APP_TURF_COORDINATES="lat,lng"` or `REACT_APP_GOOGLE_MAPS_EMBED_URL`
 *   enables coordinate-pinned embed iframes and direct turn-by-turn URLs without
 *   guessing or hardcoding unverified coordinates.
 */
export const APEX_VERIFIED_MAPS_URL = 'https://maps.app.goo.gl/XNDL1EtN2WNawEwu5';

export const APEX_ADDRESS_FULL =
  'Maragatham Street, Guduvancheri, Maraimalai Nagar, Tamil Nadu 603202';

export const APEX_ADDRESS_SHORT =
  'Maragatham Street, Guduvancheri, Maraimalai Nagar, TN 603202';

export function getTurfDirectionsUrl() {
  const explicitUrl = (process.env.REACT_APP_TURF_MAPS_URL || '').trim();
  if (explicitUrl) {
    return explicitUrl;
  }

  const coords = (process.env.REACT_APP_TURF_COORDINATES || '').trim();
  if (/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(coords)) {
    const cleanCoords = coords.replace(/\s+/g, '');
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(cleanCoords)}&travelmode=driving`;
  }

  return APEX_VERIFIED_MAPS_URL;
}

export function getTurfMapEmbedUrl() {
  const explicitEmbed = (process.env.REACT_APP_GOOGLE_MAPS_EMBED_URL || '').trim();
  if (explicitEmbed) {
    return explicitEmbed;
  }

  const coords = (process.env.REACT_APP_TURF_COORDINATES || '').trim();
  if (/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(coords)) {
    const cleanCoords = coords.replace(/\s+/g, '');
    return `https://www.google.com/maps?q=${encodeURIComponent(cleanCoords)}&z=17&output=embed`;
  }

  return null;
}
