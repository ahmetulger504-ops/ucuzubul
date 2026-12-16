export type ReportedAvailability = "available" | "sold" | "reserved" | "removed" | "unknown";
type InactiveAvailability = "sold" | "reserved" | "removed";

const explicitNotices: readonly [InactiveAvailability, RegExp][] = [
  [
    "sold",
    /^(?:(?:bu\s+)?(?:urun|cihaz|ilan)\s+satildi(?:ktir)?|satildi|(?:this (?:item|listing) (?:has been|is) )?sold(?: out)?|(?:artikel ist |bereits )?verkauft|vendu[e]?|vendido|vendida|sprzedan[aye]|vendut[oa])$/u,
  ],
  [
    "reserved",
    /^(?:(?:bu\s+)?(?:urun|cihaz|ilan)\s+rezerve(?: edildi)?|rezerve|(?:this (?:item|listing) (?:has been|is) )?reserved|(?:artikel ist )?reserviert|reserve[e]?|reservad[oa]|zarezerwowan[aye]|prenotat[oa])$/u,
  ],
  [
    "removed",
    /^(?:ilan (?:yayindan )?kaldirildi(?:ktir)?|(?:this )?listing (?:has been |is )?removed|anzeige (?:wurde )?entfernt|annonce supprimee|anuncio eliminado|ogloszenie usuniete|inserzione rimossa)$/u,
  ],
];

/** Source clues only; never verifies stock or interprets arbitrary seller prose as availability. */
export function detectAvailabilityEvidence(
  title: string,
  description: string,
  reported: ReportedAvailability,
) {
  const notices = new Set<InactiveAvailability>();
  for (const field of [title, description]) {
    const normalized = field
      .normalize("NFKD")
      .toLowerCase()
      .replace(/ı/g, "i")
      .replace(/ł/g, "l")
      .replace(/\p{M}/gu, "");
    for (const clause of normalized.split(/[.!?;\n()[\]]+/u)) {
      const phrase = clause
        .trim()
        .replace(/^(?:durum|status|zustand|etat|estado)\s*[:=-]\s*/u, "")
        .trim();
      for (const [status, notice] of explicitNotices) {
        if (notice.test(phrase)) notices.add(status);
      }
    }
  }
  if (reported === "sold" || reported === "reserved" || reported === "removed")
    notices.add(reported);
  return {
    reported,
    inactiveNotices: [...notices].sort(),
    conflict: notices.size > 1 || (reported === "available" && notices.size > 0),
    independentlyVerified: false,
  };
}
