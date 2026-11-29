// Small client helpers for /api/after/* (JSON in, { ok, error? } out).

export type ApiResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export async function callApi<T = object>(url: string, method: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
    return (await res.json().catch(() => ({ ok: false, error: "generic" }))) as ApiResult<T>;
  } catch {
    return { ok: false, error: "generic" };
  }
}

/** Multipart upload with progress (fetch has no upload progress events). */
export function uploadWithProgress<T = object>(url: string, form: FormData, onProgress: (percent: number) => void) {
  return new Promise<ApiResult<T>>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch {
        resolve({ ok: false, error: "generic" });
      }
    };
    xhr.onerror = () => resolve({ ok: false, error: "generic" });
    xhr.send(form);
  });
}

const MAX_EDGE = 1600;

/** Decode → resize to 1600 px → WebP, before upload (saves bandwidth; canvas output has no EXIF/GPS). */
export async function shrinkPhoto(file: File): Promise<Blob> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // e.g. HEIC in a browser that cannot decode it: send the original, the server re-encodes or refuses it
    return file;
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.85));
  return blob ?? file;
}
