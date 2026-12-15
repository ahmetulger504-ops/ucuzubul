export const MAX_RESULTS = 10;
const selected = (csv) => [
  ...new Set(
    (csv ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];
export function livePlan(sources, permissions, regions) {
  const approved = new Set(selected(permissions));
  const choices = selected(sources);
  if (choices.length < 1 || choices.length > 4)
    throw new Error("Select 1–4 sources under the 8-credit limit.");
  return choices.map((source) => {
    const entry = Object.entries(regions).find(([, r]) => r.sources.includes(source));
    if (!entry || !approved.has(source))
      throw new Error("Source missing verified automation permission.");
    return { source, country: entry[0], currency: entry[1].currency };
  });
}
export function boundedSearch(provider, plan) {
  const available = new Set(plan.map(({ source }) => source));
  return ({ source, country }, domain) => ({
    name: provider.name,
    async search(params) {
      if (
        !available.delete(source) ||
        params.country !== country ||
        !params.query.startsWith("site:" + domain + " ") ||
        params.limit > MAX_RESULTS ||
        params.limit < 1
      ) {
        throw new Error("Search outside the one-attempt approved scope.");
      }
      return provider.search(params);
    },
  });
}
