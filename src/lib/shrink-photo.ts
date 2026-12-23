const LONGEST_SIDE = 1600;

/** Phone photos are several MB. Members never see more than this, so send a smaller copy and save their data. */
export async function shrinkPhoto(file: File, longest = LONGEST_SIDE): Promise<File> {
  // GIFs would lose their animation, and PDFs are not pictures.
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || typeof createImageBitmap !== "function") return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, longest / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale); canvas.height = Math.round(picture.height * scale);
    const draw = canvas.getContext("2d");
    if (!draw) return file;
    draw.fillStyle = "#fff"; draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.drawImage(picture, 0, 0, canvas.width, canvas.height); picture.close();
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85));
    // Small pictures can come out bigger than they went in; keep the original then.
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch { return file; /* The browser can't open this format, so send it as it is. */ }
}
