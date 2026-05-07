export type Product = {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  active: boolean;
  /**
   * Sugerencia de stock inicial provista por el catálogo. `null` si el
   * catálogo no tiene una recomendación; el inventario lo mostrará como
   * incompleto y emitirá una alerta sin bloquear el flujo.
   */
  suggestedInitialStock: number | null;
  defaultProviderId: string | null;
};

export type Store = {
  id: string;
  code: string;
  name: string;
  city: string;
  active: boolean;
};

export type Supplier = {
  id: string;
  name: string;
  leadTimeDays: number;
  active: boolean;
};

export type ReplenishmentRule = {
  id: string;
  productId: string;
  storeId: string;
  minStock: number;
  targetStock: number;
  supplierId: string;
};
