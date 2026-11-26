// "/" and any other path -> the Cerebro 10ampro download page (same as the old GoDaddy forward).
export const config = { runtime: "edge" };

export const HOME = "https://x.ai/bot/G5Ao4Qzd2AFKPmN1LNAD4";

export default function handler() {
  return new Response(null, { status: 302, headers: { Location: HOME, "Cache-Control": "no-store" } });
}
