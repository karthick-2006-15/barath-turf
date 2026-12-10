import axios from 'axios';

const PRODUCTION_BACKEND_URL = 'https://api-barath-turf.flarelax.space';
const LOCAL_DEV_BACKEND_URL = 'http://localhost:8001';
const PLACEHOLDER_HOST_PATTERN = /your-backend-service\.flarelax\.app|example\.com/i;

/**
 * Normalize backend base URL from build-time environment variables:
 * - Reads REACT_APP_BACKEND_URL (primary) or REACT_APP_API_URL (fallback).
 * - Rejects unreplaced placeholder URLs (e.g. your-backend-service.flarelax.app).
 * - Strips trailing slashes and any accidental trailing `/api` to prevent `/api/api/...`.
 */
export function resolveBackendUrl() {
  const rawEnv = (
    process.env.REACT_APP_BACKEND_URL ||
    process.env.REACT_APP_API_URL ||
    ''
  ).trim();

  if (rawEnv && !PLACEHOLDER_HOST_PATTERN.test(rawEnv)) {
    return rawEnv.replace(/\/+$/, '').replace(/\/api$/i, '');
  }

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return LOCAL_DEV_BACKEND_URL;
    }
  }

  return PRODUCTION_BACKEND_URL;
}

export const BACKEND_URL = resolveBackendUrl();
export const API = `${BACKEND_URL}/api`;

/**
 * Shared credentialed Axios client anchored to the resolved `/api` base URL.
 */
export const apiClient = axios.create({
  baseURL: API,
  withCredentials: true,
  timeout: 20000,
});

export default apiClient;
