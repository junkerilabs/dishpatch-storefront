import { describe, expect, it, vi } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  noPictureStorage,
  pictureProblem,
  pictureRefusal,
  StorageRefused,
  sendPicture,
} from "./picture";

const file = (type: string, bytes = 100) =>
  new File([new Uint8Array(bytes)], "dish", { type });
const small = async () => ({ width: 800, height: 600 });
const problem = (status: number, code: string) =>
  new ApiProblem({ code, title: code }, new Response(null, { status }));

describe("a file is checked before it is sent", () => {
  it("takes JPG, PNG and WebP", async () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"])
      expect(await pictureRefusal(file(type), small)).toBeUndefined();
  });
  it("refuses another kind of file and says which kinds work", async () => {
    expect(await pictureRefusal(file("image/gif"), small)).toBe(
      "Use a JPG, PNG or WebP picture.",
    );
    expect(await pictureRefusal(file("application/pdf"), small)).toContain(
      "JPG, PNG or WebP",
    );
  });
  it("refuses an empty file", async () => {
    expect(await pictureRefusal(file("image/png", 0), small)).toBe(
      "This file is empty.",
    );
  });
  it("refuses more than 10 MB", async () => {
    const big = file("image/jpeg");
    Object.defineProperty(big, "size", { value: 10 * 1024 * 1024 + 1 });
    expect(await pictureRefusal(big, small)).toContain("over 10 MB");
  });
  it("refuses more than 10,000 pixels on a side", async () => {
    expect(
      await pictureRefusal(file("image/png"), async () => ({
        width: 10_001,
        height: 10,
      })),
    ).toContain("10,000 pixels");
    expect(
      await pictureRefusal(file("image/png"), async () => ({
        width: 10_000,
        height: 10_000,
      })),
    ).toBeUndefined();
  });
  it("refuses a file that is not really a picture", async () => {
    expect(
      await pictureRefusal(file("image/png"), async () => {
        throw new Error("not a picture");
      }),
    ).toBe("This file could not be read as a picture.");
  });
});

describe("sending a picture", () => {
  const ticket = {
    data: {
      uploadUrl: "https://storage.example/one",
      publicId: "tenant/one",
      contentType: "image/png",
    },
  };
  it("signs for the type and exact size, sends the file, then attaches it", async () => {
    const sign = vi.fn(async () => ticket);
    const put = vi.fn(async () => 200);
    const attach = vi.fn(async (id: string) => `shown ${id}`);
    const picture = file("image/png", 321);
    expect(await sendPicture(picture, { sign, attach, put })).toBe(
      "shown tenant/one",
    );
    expect(sign).toHaveBeenCalledWith({ contentType: "image/png", bytes: 321 });
    expect(put).toHaveBeenCalledWith(
      "https://storage.example/one",
      picture,
      "image/png",
    );
  });
  it("does not attach a file the storage refused", async () => {
    const attach = vi.fn();
    await expect(
      sendPicture(file("image/png"), {
        sign: async () => ticket,
        put: async () => 403,
        attach,
      }),
    ).rejects.toBeInstanceOf(StorageRefused);
    await expect(
      sendPicture(file("image/png"), {
        sign: async () => ticket,
        put: async () => {
          throw new TypeError("blocked");
        },
        attach,
      }),
    ).rejects.toBeInstanceOf(StorageRefused);
    expect(attach).not.toHaveBeenCalled();
  });
  it("sends nothing to an address this site was not built to send to", async () => {
    const put = vi.fn(async () => 200);
    const attach = vi.fn();
    const sign = async () => ticket;
    await expect(
      sendPicture(file("image/png"), { sign, put, attach, storage: "" }),
    ).rejects.toSatisfy(noPictureStorage);
    await expect(
      sendPicture(file("image/png"), {
        sign,
        put,
        attach,
        storage: "https://other.example",
      }),
    ).rejects.toSatisfy(noPictureStorage);
    expect(put).not.toHaveBeenCalled();
    await sendPicture(file("image/png"), {
      sign,
      put,
      attach,
      storage: "https://storage.example",
    });
    expect(put).toHaveBeenCalledTimes(1);
  });
  it("sends nothing when the backend does not sign", async () => {
    const put = vi.fn();
    await expect(
      sendPicture(file("image/png"), {
        sign: async () => {
          throw problem(503, "MEDIA_NOT_CONFIGURED");
        },
        put,
        attach: vi.fn(),
      }),
    ).rejects.toSatisfy(noPictureStorage);
    expect(put).not.toHaveBeenCalled();
  });
});

describe("each refusal has its own words", () => {
  it.each([
    [problem(503, "MEDIA_NOT_CONFIGURED"), "Photos are not available"],
    [problem(422, "INVALID_IMAGE"), "was not accepted"],
    [problem(422, "IMAGE_NOT_FOUND"), "did not arrive"],
    [problem(502, "MEDIA_UNAVAILABLE"), "could not be reached"],
    [problem(412, "PRECONDITION_FAILED"), "Someone else changed this"],
    [problem(429, "RATE_LIMITED"), "Too many attempts"],
    [new StorageRefused(403), "could not be sent"],
  ])("%s", (error, words) => {
    expect(pictureProblem(error)).toContain(words);
  });
});
