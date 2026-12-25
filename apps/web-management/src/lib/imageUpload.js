import { managementApi } from './api.js';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_INPUT_BYTES = 5 * 1024 * 1024; // 5 MB before compression
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024; // 2 MB after compression

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to read image file. Please select a valid JPG, PNG, or WebP image.'));
    };

    img.src = objectUrl;
  });
}

/**
 * Browser-only Canvas image compression helper.
 * Validates MIME type & input size, resizes proportionally if wider than maxWidth,
 * exports as WebP (with JPEG fallback), and verifies resulting size <= 2 MB.
 *
 * @param {File} file
 * @param {{ maxWidth?: number, quality?: number }} options
 * @returns {Promise<Blob>}
 */
export async function compressImageFile(file, { maxWidth = 1200, quality = 0.82 } = {}) {
  if (!file) {
    throw new Error('No image file selected.');
  }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Unsupported file format. Please upload a JPG, PNG, or WebP image.');
  }

  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Image file exceeds the 5 MB limit. Please choose a smaller image.');
  }

  const img = await loadImageFromFile(file);

  const shouldResize = img.width > maxWidth;
  const targetWidth = shouldResize ? maxWidth : img.width;
  const targetHeight = shouldResize
    ? Math.max(1, Math.round((img.height * maxWidth) / img.width))
    : img.height;

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context is unavailable.');
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  // Prefer WebP; fall back to JPEG if browser cannot encode WebP
  let blob = await canvasToBlob(canvas, 'image/webp', quality);
  if (!blob || blob.type !== 'image/webp') {
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  }

  if (!blob) {
    throw new Error('Failed to process image. Please try another file.');
  }

  if (blob.size > MAX_OUTPUT_BYTES) {
    throw new Error(
      'Compressed image still exceeds 2 MB. Please choose a smaller or lower-resolution image.'
    );
  }

  return blob;
}

async function uploadBlobToSignedEndpoint(endpoint, blob) {
  const signed = await managementApi(endpoint, {
    method: 'POST',
    body: JSON.stringify({
      contentType: blob.type,
      fileSize: blob.size
    })
  });

  if (!signed?.signedUrl || !signed?.publicUrl) {
    throw new Error('Storage upload URL response was incomplete.');
  }

  const uploadRes = await fetch(signed.signedUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': blob.type
    },
    body: blob
  });

  if (!uploadRes.ok) {
    throw new Error('Failed to upload image to storage');
  }

  return signed.publicUrl;
}

/**
 * Compresses a product image and uploads directly to Supabase Storage.
 *
 * @param {string} tenantId
 * @param {File} file
 * @returns {Promise<string>} Permanent publicUrl
 */
export async function uploadProductImage(tenantId, file) {
  if (!tenantId) {
    throw new Error('Storefront context is missing. Please refresh and try again.');
  }

  const blob = await compressImageFile(file);
  return uploadBlobToSignedEndpoint(`/api/tenants/${tenantId}/products/upload-url`, blob);
}

/**
 * Compresses a store logo (maxWidth 512, quality 0.85) and uploads directly to Supabase Storage.
 *
 * @param {string} tenantId
 * @param {File} file
 * @returns {Promise<string>} Permanent publicUrl
 */
export async function uploadStoreLogo(tenantId, file) {
  if (!tenantId) {
    throw new Error('Storefront context is missing. Please refresh and try again.');
  }

  const blob = await compressImageFile(file, { maxWidth: 512, quality: 0.85 });
  return uploadBlobToSignedEndpoint(`/api/tenants/${tenantId}/settings/logo-upload-url`, blob);
}
