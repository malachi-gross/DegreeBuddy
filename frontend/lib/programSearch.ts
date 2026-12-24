/** What students call a subject, where it is not simply the start of its name ("psych", "econ" and "bio" already work as starts). */
const SAID_AS: Record<string, string> = { cs: "computer science", compsci: "computer science", stats: "statistics", stat: "statistics", polisci: "political science", poli: "political", premed: "biology", biz: "business", orgo: "chemistry", kines: "exercise", comms: "communication", gis: "geographic information" };
const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").split(" ").filter(Boolean);

/** Does a program's name match what was typed? Each typed word may be the start of any word in the name, in any order: "comp sci" finds Computer Science. */
export function matchesProgram(name: string, typed: string): boolean {
  const q = typed.trim().toLowerCase();
  if (!q || (q.length > 3 && name.toLowerCase().includes(q))) return true;      // "cs" must not find Classics
  const have = words(name);
  return words(typed).every((w) => have.some((h) => h.startsWith(w)) || (SAID_AS[w] ? words(SAID_AS[w]).every((x) => have.some((h) => h.startsWith(x))) : false));
}
