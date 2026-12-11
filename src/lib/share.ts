export type ShareResult = "shared" | "copied" | "opened" | "cancelled" | "failed";

export type ShareApi = {
  share?: (data: { title: string; text: string }) => Promise<void>;
  writeText?: (value: string) => Promise<void>;
  open?: (url: string) => void;
};

export function whatsappHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function shareChargeSummary(
  text: string,
  title: string,
  api: ShareApi,
): Promise<ShareResult> {
  const copy = api.writeText
    ? api.writeText(text).then(() => true).catch(() => false)
    : Promise.resolve(false);

  if (api.share) {
    try {
      await api.share({ title, text });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }

  if (await copy) return "copied";
  if (api.open) {
    api.open(whatsappHref(text));
    return "opened";
  }
  return "failed";
}
