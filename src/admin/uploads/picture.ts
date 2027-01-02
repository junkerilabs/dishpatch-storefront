import type { UploadTicket } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { problemText } from "../problems";

// One way to put a picture on something: a dish, a logo, a location, an
// announcement. The backend signs an upload for the file's type and exact
// size, the browser sends the file straight to the picture storage, and the
// backend then checks the file itself and shows it.

export const pictureTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const pictureAccept = pictureTypes.join(",");
export const maxPictureBytes = 10 * 1024 * 1024;
export const maxPictureSide = 10_000;

export type Size = { width: number; height: number };

/**
 * A picture's width and height, read in the browser. An image that is never
 * drawn gives them without being unpacked, which for one of 10,000 by 10,000
 * would take 400 MB.
 */
export async function measure(file: Blob): Promise<Size> {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<unknown>((done, failed) => {
      image.onload = done;
      image.onerror = failed;
      image.src = address;
    });
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    URL.revokeObjectURL(address);
  }
}

/**
 * Why a file cannot be a picture here, or nothing when it can. Checked
 * before anything is sent; the backend checks the same again.
 */
export async function pictureRefusal(
  file: File,
  read: (file: Blob) => Promise<Size> = measure,
): Promise<string | undefined> {
  if (!(pictureTypes as readonly string[]).includes(file.type))
    return "Use a JPG, PNG, or WebP image.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > maxPictureBytes) return "Use an image up to 10 MB.";
  let size: Size;
  try {
    size = await read(file);
  } catch {
    return "This file isn’t a valid image.";
  }
  if (size.width > maxPictureSide || size.height > maxPictureSide)
    return "Use an image up to 10,000 pixels on each side.";
  return undefined;
}

/** The picture storage did not take the file. */
export class StorageRefused extends Error {
  constructor(readonly status?: number) {
    super("The upload was refused.");
  }
}

/** This site was built without the picture storage's address. */
export class StorageNotSetUp extends Error {}

/** Sends a file to the storage's address and answers with the status. */
export type Put = (url: string, file: File, type: string) => Promise<number>;

/**
 * The file goes straight to the picture storage, which is not the backend:
 * no cookie and no token go with it, so the app's own client is not used.
 */
const putFile: Put = (url, file, type) =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.withCredentials = false;
    request.setRequestHeader("Content-Type", type);
    request.onload = () => resolve(request.status);
    request.onerror = () => reject(new StorageRefused());
    request.onabort = () => reject(new StorageRefused());
    request.send(file);
  });

/**
 * Sends a picture and has the backend show it. `sign` asks the backend for
 * an upload, `attach` asks it to show the uploaded file.
 */
export async function sendPicture<T>(
  file: File,
  {
    sign,
    attach,
    put = putFile,
    storage,
  }: {
    /**
     * The picture storage this site may send to (MEDIA_UPLOAD_ORIGIN). The
     * page's security rules stop any other address, so say so first.
     */
    storage?: string;
    sign: (request: {
      contentType: string;
      bytes: number;
    }) => Promise<{ data: UploadTicket }>;
    attach: (publicId: string) => Promise<T>;
    put?: Put;
  },
): Promise<T> {
  const ticket = (await sign({ contentType: file.type, bytes: file.size }))
    .data;
  if (!ticket.uploadUrl || !ticket.publicId) throw new StorageRefused();
  if (storage !== undefined && originOf(ticket.uploadUrl) !== storage)
    throw new StorageNotSetUp();
  let status: number;
  try {
    status = await put(ticket.uploadUrl, file, ticket.contentType ?? file.type);
  } catch {
    throw new StorageRefused();
  }
  if (status < 200 || status >= 300) throw new StorageRefused(status);
  return attach(ticket.publicId);
}

function originOf(url: string) {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

/** Whether the site has no picture storage at all. */
export const noPictureStorage = (error: unknown) =>
  error instanceof StorageNotSetUp ||
  (error instanceof ApiProblem &&
    (error.status === 503 || error.code === "MEDIA_NOT_CONFIGURED"));

/** What to tell the person when a picture was not taken. */
export function pictureProblem(error: unknown): string {
  if (error instanceof StorageRefused)
    return "Couldn’t upload the image. Check your connection and try again.";
  if (noPictureStorage(error))
    return "Image uploads aren’t set up on this site yet.";
  if (error instanceof ApiProblem) {
    if (error.code === "INVALID_IMAGE")
      return "Use a JPG, PNG, or WebP image up to 10 MB and 10,000 pixels on each side.";
    if (error.code === "IMAGE_NOT_FOUND")
      return "The upload didn’t finish. Try again.";
    if (error.status === 502)
      return "Couldn’t upload the image. Try again in a few minutes.";
    if (error.status === 412)
      return "Someone else changed this during the upload. Load the newer version and try again.";
    if (error.status === 422 || error.code === "VALIDATION_FAILED")
      return "Use a JPG, PNG, or WebP image up to 10 MB.";
  }
  return problemText(error);
}
