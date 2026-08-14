import { useRecoilValue } from 'recoil';
import { accessTokenAtom } from '../state/atoms';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';


export const useApi = () => {
  const token = useRecoilValue(accessTokenAtom);
  const BASE_URL = 'http://localhost:8000';

  const getAuthHeaders = (extra = {}) => {
    const headers = {
      'Content-Type': 'application/json',
      ...extra,
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  };

  const callApi = async (endpoint, options = {}) => {
    const url = `${BASE_URL}${endpoint}`;
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    // Handle 401 Globally
    if (response.status === 401) {
      console.error("SESSION_EXPIRED: Redirecting to login...");
      throw new Error("Unauthorized");
    }

    const text = await response.text();
    let data = {};
    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        console.error("CORRUPTED_JSON_RECEIVED", text);
    }

    if (!response.ok) {
      const detail = data?.detail;
      const message = Array.isArray(detail)
        ? detail.map(d => d.msg).filter(Boolean).join('; ')
        : (detail || 'API_REQUEST_FAILED');
      throw new Error(`[${response.status}] ${message}`);
    }

    return data;
  };

  const downloadBlob = async (endpoint) => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', `${BASE_URL}${endpoint}`);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.responseType = 'blob';
      xhr.onload = async () => {
        if (xhr.status === 401) reject(new Error('Unauthorized'));
        else if (xhr.status >= 400) {
          let detail = `Download failed (${xhr.status})`;
          try {
            const text = await xhr.response?.text();
            if (text) {
              const parsed = JSON.parse(text);
              if (parsed.detail) detail = parsed.detail;
            }
          } catch {}
          reject(new Error(detail));
        } else resolve(xhr.response);
      };
      xhr.onerror = () => reject(new Error('Network error'));
      xhr.send();
    });
  };

  return { callApi, downloadBlob, getAuthHeaders };
};