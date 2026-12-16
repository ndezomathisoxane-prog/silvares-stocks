const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

const MAX_LOGO_FILE_BYTES = 3 * 1024 * 1024; // 3 Mo
const MAX_RASTER_WIDTH = 360;
const MAX_RASTER_HEIGHT = 180;

export function isSafeOrganizationLogoUrl(url?: string | null): boolean {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  return false;
}

export async function processOrganizationLogoFile(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    throw new Error('Format non supporté. Utilisez un fichier PNG, JPG, WebP ou SVG.');
  }
  if (file.size > MAX_LOGO_FILE_BYTES) {
    throw new Error('Le fichier logo dépasse 3 Mo. Veuillez choisir une image plus légère.');
  }

  if (file.type === 'image/svg+xml') {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Impossible de lire le fichier SVG.'));
      reader.readAsDataURL(file);
    });
    if (!isSafeOrganizationLogoUrl(dataUrl)) {
      throw new Error('Le fichier SVG sélectionné est invalide.');
    }
    return dataUrl;
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const naturalW = img.naturalWidth || img.width || 1;
      const naturalH = img.naturalHeight || img.height || 1;
      const ratio = Math.min(MAX_RASTER_WIDTH / naturalW, MAX_RASTER_HEIGHT / naturalH, 1);
      const targetW = Math.max(1, Math.round(naturalW * ratio));
      const targetH = Math.max(1, Math.round(naturalH * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Image corrompue ou illisible.'));
    img.src = rawDataUrl;
  });
}

export async function loadLogoForPdf(
  logoUrl?: string | null
): Promise<{ dataUrl: string; format: 'PNG'; width: number; height: number } | null> {
  const trimmed = (logoUrl ?? '').trim();
  if (!trimmed || !isSafeOrganizationLogoUrl(trimmed)) return null;

  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(trimmed)) {
      img.crossOrigin = 'anonymous';
    }

    const timeout = window.setTimeout(() => {
      resolve(null);
    }, 3500);

    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const w = img.naturalWidth || img.width || 120;
        const h = img.naturalHeight || img.height || 60;
        const scale = Math.min(360 / w, 180 / h, 1);
        const canvasW = Math.max(1, Math.round(w * scale));
        const canvasH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = canvasW;
        canvas.height = canvasH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, canvasW, canvasH);
        ctx.drawImage(img, 0, 0, canvasW, canvasH);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          format: 'PNG',
          width: canvasW,
          height: canvasH,
        });
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };

    img.src = trimmed;
  });
}
