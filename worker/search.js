// Keyword search over llms.txt, which holds everything this one-page site says.
// ponytail: matches the start of words, fine for a few dozen lines. Use a real index if the site grows.
// Includes the site owner's name: it's on every topic, so it can't rank anything.
const STOP = new Set(
  'a about an and are at by can do does for from has have he her his how i in is it me my of on or she that the their they this to was what when where which who with you tanvir ibn mizan'.split(' '),
);
const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

export function search(markdown, query) {
  const all = [...new Set(words(query))];
  const useful = all.filter((word) => !STOP.has(word));
  const terms = (useful.length ? useful : all).map((word) => (word.length > 4 ? word.replace(/(ed|ing|s)$/, '') : word));

  const hits = [];
  let section = 'About';
  for (const line of markdown.split('\n')) {
    if (line.startsWith('#')) {
      if (line.startsWith('## ')) section = line.slice(3).trim();
      continue;
    }
    const text = line.replace(/^[->]\s*/, '').trim();
    if (!text) continue;
    const found = words(`${section} ${text}`);
    const score = terms.filter((term) => found.some((word) => word.startsWith(term))).length;
    if (score) hits.push({ section, text, score });
  }
  hits.sort((a, b) => b.score - a.score);

  // The query is never echoed back, so a crafted link can't put words in the results.
  const list = hits.slice(0, 10).map((hit) => `- **${hit.section}:** ${hit.text}`).join('\n');
  return `# Search results\n\n${list || 'No matches. The full profile is at https://tanvir.wiki/llms.txt'}\n\nSource: https://tanvir.wiki/\n`;
}
