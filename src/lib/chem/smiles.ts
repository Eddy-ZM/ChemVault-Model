export function looksLikeSmiles(input: string): boolean {
  const value = input.trim();
  if (!value) return false;
  if (/[\s]/.test(value)) return false;
  return /^[B-IK-Za-ik-z0-9@+\-\[\]()=#$:%.\/\\]*$/.test(value);
}

export function normalizeSmiles(input: string): string {
  return input.replace(/\s+/g, '').trim();
}

// Decide where to send a search, without normalising case, bonds or charges.
// Validation belongs to the local worker. Even an empty/invalid explicit
// SMILES must stay local so a typo never triggers a public lookup.
export function searchSmiles(query: string): { value: string; automatic: boolean } | null {
  const value = query.trim();
  const explicit = /^smiles\s*[:：]\s*/i.exec(value);
  if (explicit) return { value: value.slice(explicit[0].length), automatic: true };

  const tokens = value.match(/Cl|Br|[BCNOPSFIbcnops]|\[[^\[\]\s]{1,16}\]|%\d\d|\d|[.()=#:\/\\-]/g);
  if (!tokens || tokens.join('') !== value || !/^[A-Za-z\[]/.test(value)) return null;
  if (value.includes('[') || /[=#/\\:.-](?=[A-Za-z])/.test(value)) return { value, automatic: true };
  if (value.endsWith('-') || /^[A-Za-z]+-\d+$/.test(value)) return null; // C-13, B-12, NO3-.

  // A ring number must recur with at least two intervening atoms. A
  // subscript alone (CO2), or repeated counts (N2O2), is not a ring.
  const rings = new Map<string, number>();
  let atoms = 0;
  for (const token of tokens) {
    if (/^[A-Za-z]/.test(token)) atoms++;
    else if (/^[%\d]/.test(token)) {
      const start = rings.get(token);
      if (start === undefined) rings.set(token, atoms);
      else if (atoms - start < 2) return null;
      else rings.delete(token);
    }
  }
  if (rings.size) return null;
  // Plain chains such as CCO, CO and NO require a deliberate choice.
  return { value, automatic: /[(\d]/.test(value) };
}
