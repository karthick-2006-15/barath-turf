/**
 * Verified Apex Sports Arena venue location configuration.
 * Reuses the verified Google Maps pin configured across the application.
 * If exact coordinates (`REACT_APP_TURF_COORDINATES="lat,lng"`) or a full
 * destination query are provided via environment variables, opens Google Maps
 * Directions directly; otherwise opens the verified Maps pin (opens natively
 * in the Google Maps app on Android/iOS or a new tab on desktop).
 */
export const APEX_VERIFIED_MAPS_URL = 'https://maps.app.goo.gl/Pabn33HEnphjYc5U6';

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
