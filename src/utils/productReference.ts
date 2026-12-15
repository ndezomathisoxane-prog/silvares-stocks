import { Product } from '../types';

export function formatProductReference(seqNumber: number): string {
  const safeNum = Math.max(1, Math.floor(seqNumber));
  return `REF-${String(safeNum).padStart(4, '0')}`;
}

export function generateNextProductReference(products: Product[]): string {
  const usedRefs = new Set<string>();
  let maxNumeric = 0;

  products.forEach((p) => {
    const ref = (p.reference || '').trim().toUpperCase();
    if (ref) {
      usedRefs.add(ref);
      const match = /^REF-(\d+)$/.exec(ref);
      if (match) {
        const val = Number(match[1]);
        if (Number.isFinite(val) && val > maxNumeric) {
          maxNumeric = val;
        }
      }
    }
  });

  let candidateNum = Math.max(maxNumeric + 1, products.length + 1);
  let candidate = formatProductReference(candidateNum);
  while (usedRefs.has(candidate)) {
    candidateNum += 1;
    candidate = formatProductReference(candidateNum);
  }
  return candidate;
}

export function ensureProductsHaveReferences(products: Product[]): {
  products: Product[];
  changed: boolean;
} {
  const usedRefs = new Set<string>();
  let maxNumeric = 0;

  products.forEach((p) => {
    const ref = (p.reference || '').trim();
    if (ref) {
      usedRefs.add(ref.toUpperCase());
      const match = /^REF-(\d+)$/i.exec(ref);
      if (match) {
        const val = Number(match[1]);
        if (Number.isFinite(val) && val > maxNumeric) {
          maxNumeric = val;
        }
      }
    }
  });

  let nextNum = maxNumeric + 1;
  let changed = false;

  const normalized = products.map((p) => {
    const existingRef = (p.reference || '').trim();
    if (existingRef) {
      return p;
    }
    let candidate = formatProductReference(nextNum);
    while (usedRefs.has(candidate.toUpperCase())) {
      nextNum += 1;
      candidate = formatProductReference(nextNum);
    }
    usedRefs.add(candidate.toUpperCase());
    nextNum += 1;
    changed = true;
    return {
      ...p,
      reference: candidate,
    };
  });

  return { products: normalized, changed };
}

export function getProductDisplayRef(product: Pick<Product, 'reference' | 'sku'>): string {
  return (product.reference || '').trim() || product.sku || '—';
}

export function matchesProductSearch(product: Product, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  return (
    (product.reference || '').toLowerCase().includes(q) ||
    product.name.toLowerCase().includes(q) ||
    product.sku.toLowerCase().includes(q) ||
    product.barcode.toLowerCase().includes(q) ||
    product.supplier.toLowerCase().includes(q) ||
    product.category.toLowerCase().includes(q)
  );
}

export function findExactProductMatch(
  products: Product[],
  rawQuery: string
): Product | undefined {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return undefined;
  return products.find(
    (p) =>
      (p.reference || '').trim().toLowerCase() === q ||
      p.barcode.trim().toLowerCase() === q ||
      p.sku.trim().toLowerCase() === q
  );
}
