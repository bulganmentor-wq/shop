import { STORE_NAME, STORE_TAGLINE } from "@/lib/constants";
import { OG_SIZE, ogCard } from "@/lib/og";

export const alt = `${STORE_NAME} — ${STORE_TAGLINE}`;
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogCard({ title: "Гэрт зориулсан эд зүйлс", subtitle: "Тавилга, гэрэлтүүлэг, керамик, нэхмэл эдлэл, ноосон хувцас." });
}
