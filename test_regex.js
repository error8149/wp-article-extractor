
const prefixRegex = /^(([A-Z][a-z]+,\s*)?([A-Z\s\/,]{2,})?\s*([A-Z][a-z]+\s+\d{1,2}(,\s+\d{4})?)?\s*(\([^)]+\))?\s*[:\-\u2013\u2014]\s*)/i;

const testStrings = [
  "ISLAMABAD, Mar 29 (APP):",
  "KARACHI, Jan 5 -",
  "LONDON (Reuters) -",
  "BEIJING, Aug 12 (Xinhua):",
  "Monday, March 30, 2026 (APP) -",
  "HANOI/BANDAR LAMPUNG, (Indonesia):",
  "NEW YORK, April 5 (Business Recorder):",
  "HANOI/BANDAR LAMPUNG, (Indonesia): Trade was tepid...",
  "ISLAMABAD: "
];

testStrings.forEach(s => {
  const match = s.match(prefixRegex);
  console.log(`String: "${s}"`);
  console.log(`Match: ${match ? `"${match[0]}"` : "NONE"}`);
  console.log('---');
});
