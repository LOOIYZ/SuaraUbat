const maxWidth = 1200;
const maxHeight = 2400;
const maxJpegBytes = 650_000;
const jpegMimeType = "image/jpeg";

const refMaxDimension = 360;
const refMaxBytes = 85_000;

async function compressImageFile(
  file: File,
  limits: { maxWidth: number; maxHeight: number; maxBytes: number; quality: number },
): Promise<string> {
  const source = URL.createObjectURL(file);
  const image = new Image();

  try {
    image.src = source;
    await image.decode();

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context || !image.naturalWidth || !image.naturalHeight) {
      throw new Error("Image decoding failed");
    }

    let scale = Math.min(1, limits.maxWidth / image.naturalWidth, limits.maxHeight / image.naturalHeight);
    while (true) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      const jpeg = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob?.type === jpegMimeType) resolve(blob);
          else reject(new Error("JPEG encoding failed"));
        }, jpegMimeType, limits.quality);
      });

      if (jpeg.size <= limits.maxBytes) {
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(jpeg);
        });
      }

      if (canvas.width === 1 && canvas.height === 1) {
        throw new Error("JPEG size limit exceeded");
      }
      scale *= 0.8;
    }
  } finally {
    URL.revokeObjectURL(source);
  }
}

export async function prepareScanImage(file: File) {
  const dataUrl = await compressImageFile(file, {
    maxWidth,
    maxHeight,
    maxBytes: maxJpegBytes,
    quality: 0.8,
  });
  return { imageBase64: dataUrl.slice(dataUrl.indexOf(",") + 1), mimeType: jpegMimeType };
}

/** Compresses a pill or foil-packaging photo into a compact JPEG data URL for localStorage. */
export async function prepareReferencePhoto(file: File): Promise<string> {
  return compressImageFile(file, {
    maxWidth: refMaxDimension,
    maxHeight: refMaxDimension,
    maxBytes: refMaxBytes,
    quality: 0.78,
  });
}
