/**
 * Catálogo retail in-memory generado deterministamente.
 *
 * Provee un dataset realista y suficientemente denso para que la SPA tenga
 * sentido operativo:
 *
 *   - 24 tiendas (capitales y ciudades grandes de Colombia + países cercanos)
 *   - 12 proveedores (con lead times variados)
 *   - 504 productos (12 categorías × 42 SKU por categoría)
 *   - ~120 reglas de reposición (productos top × tiendas)
 *
 * Todos los datos se generan al cargar el módulo. Nada de aleatoriedad por
 * Math.random — usamos un PRNG sembrado para que dos despliegues idénticos
 * produzcan exactamente el mismo dataset.
 */

import type { CatalogRepository } from "../../application/ports/CatalogRepository";
import type {
  Product,
  ReplenishmentRule,
  Store,
  Supplier
} from "../../domain/entities/Catalog";

// ── PRNG mulberry32 sembrado (deterministic) ───────────────────────────────
function mulberry32(seed: number): () => number {
  let t = seed;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = t;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20260507);

const between = (min: number, max: number): number =>
  Math.floor(rand() * (max - min + 1)) + min;

// ── Tiendas ────────────────────────────────────────────────────────────────

const STORE_CITIES = [
  "Bogotá",
  "Medellín",
  "Cali",
  "Barranquilla",
  "Cartagena",
  "Bucaramanga",
  "Pereira",
  "Santa Marta",
  "Manizales",
  "Cúcuta",
  "Ibagué",
  "Pasto",
  "Villavicencio",
  "Armenia",
  "Neiva",
  "Tunja",
  "Popayán",
  "Sincelejo",
  "Montería",
  "Valledupar",
  "Quito",
  "Guayaquil",
  "Lima",
  "Panamá"
];

const STORE_TYPES = ["Centro", "Norte", "Sur", "Plaza", "Express", "Mall", "Premium"];

const stores: Store[] = STORE_CITIES.map((city, index) => {
  const variant = STORE_TYPES[index % STORE_TYPES.length] as string;
  const slug = city
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]+/g, "-");
  const code = `${slug.slice(0, 3).toUpperCase()}-${String(index + 1).padStart(3, "0")}`;
  return {
    id: `store-${slug}-${String(index + 1).padStart(3, "0")}`,
    code,
    name: `${city} ${variant}`,
    city,
    active: true
  };
});

// ── Proveedores ────────────────────────────────────────────────────────────

const SUPPLIER_NAMES: ReadonlyArray<readonly [string, string, number]> = [
  ["sup-andes", "Distribuidora Andes", 3],
  ["sup-pacifico", "Logística Pacífico", 5],
  ["sup-caribe", "Importaciones Caribe", 7],
  ["sup-altiplano", "Mercados Altiplano", 4],
  ["sup-amazon", "Cooperativa Amazonia", 6],
  ["sup-llanos", "Llanos Trading", 4],
  ["sup-gran-cafe", "Gran Café SAS", 2],
  ["sup-lacteos-norte", "Lácteos del Norte", 2],
  ["sup-frutas-sur", "Frutas y Verduras del Sur", 1],
  ["sup-frio-rapido", "Frío Rápido Logística", 3],
  ["sup-aseo-master", "Aseo Master Distribución", 5],
  ["sup-snack-co", "Snack Co Wholesale", 4]
];

const suppliers: Supplier[] = SUPPLIER_NAMES.map(([id, name, leadTimeDays]) => ({
  id,
  name,
  leadTimeDays,
  active: true
}));

// ── Productos ──────────────────────────────────────────────────────────────

interface CategorySpec {
  code: string;
  name: string;
  unit: string;
  baseNames: readonly string[];
  variants: readonly string[];
  defaultSupplierId: string;
  /** Si es true, ~25% de los productos no tendrán suggestedInitialStock,
   *  para forzar la regla de "producto incompleto" del brief. */
  hasIncomplete: boolean;
}

const CATEGORIES: readonly CategorySpec[] = [
  {
    code: "ABA",
    name: "abarrotes",
    unit: "bag",
    baseNames: ["Arroz blanco", "Pasta espagueti", "Lenteja", "Frijol rojo", "Azúcar", "Sal", "Aceite vegetal"],
    variants: ["500g", "1kg", "2kg", "5kg", "premium", "tradicional"],
    defaultSupplierId: "sup-andes",
    hasIncomplete: false
  },
  {
    code: "BEB",
    name: "bebidas",
    unit: "bottle",
    baseNames: ["Agua mineral", "Gaseosa cola", "Jugo natural", "Cerveza", "Vino tinto", "Bebida energizante", "Té"],
    variants: ["500ml", "1L", "2L", "lata", "vidrio", "pet"],
    defaultSupplierId: "sup-pacifico",
    hasIncomplete: false
  },
  {
    code: "LAC",
    name: "lácteos",
    unit: "carton",
    baseNames: ["Leche entera", "Leche deslactosada", "Yogur", "Queso fresco", "Mantequilla", "Crema", "Kumis"],
    variants: ["500ml", "1L", "200g", "500g", "1kg", "200ml"],
    defaultSupplierId: "sup-lacteos-norte",
    hasIncomplete: true
  },
  {
    code: "CAR",
    name: "carnes",
    unit: "kg",
    baseNames: ["Pechuga pollo", "Carne molida", "Lomo res", "Cerdo costilla", "Pescado tilapia", "Pavo", "Chorizo"],
    variants: ["500g", "1kg", "premium", "fresca", "congelada"],
    defaultSupplierId: "sup-frio-rapido",
    hasIncomplete: true
  },
  {
    code: "PAN",
    name: "panadería",
    unit: "unit",
    baseNames: ["Pan tajado", "Pan árabe", "Croissant", "Mogolla", "Almojábana", "Pandebono", "Galleta"],
    variants: ["6 uds", "12 uds", "integral", "blanco", "premium"],
    defaultSupplierId: "sup-andes",
    hasIncomplete: false
  },
  {
    code: "FRU",
    name: "frutas y verduras",
    unit: "kg",
    baseNames: ["Manzana", "Banano", "Naranja", "Tomate", "Cebolla", "Papa", "Aguacate"],
    variants: ["importada", "nacional", "orgánica", "premium"],
    defaultSupplierId: "sup-frutas-sur",
    hasIncomplete: true
  },
  {
    code: "LIM",
    name: "limpieza",
    unit: "bottle",
    baseNames: ["Detergente", "Jabón en polvo", "Suavizante", "Limpiador piso", "Desinfectante", "Cloro", "Ambientador"],
    variants: ["1L", "3L", "5L", "concentrado", "regular"],
    defaultSupplierId: "sup-aseo-master",
    hasIncomplete: false
  },
  {
    code: "CUI",
    name: "cuidado personal",
    unit: "unit",
    baseNames: ["Shampoo", "Acondicionador", "Crema dental", "Jabón corporal", "Desodorante", "Papel higiénico", "Toalla"],
    variants: ["normal", "anticaspa", "infantil", "premium", "x12 uds", "x4 uds"],
    defaultSupplierId: "sup-aseo-master",
    hasIncomplete: false
  },
  {
    code: "CON",
    name: "congelados",
    unit: "pack",
    baseNames: ["Helado", "Pizza", "Verduras mixtas", "Papa francesa", "Pollo apanado", "Pescado filete", "Hamburguesa"],
    variants: ["500g", "1kg", "familiar", "individual"],
    defaultSupplierId: "sup-frio-rapido",
    hasIncomplete: true
  },
  {
    code: "SNK",
    name: "snacks",
    unit: "bag",
    baseNames: ["Papas fritas", "Tostones", "Maní", "Chocolate", "Galleta dulce", "Caramelo", "Goma"],
    variants: ["50g", "100g", "200g", "familiar", "individual"],
    defaultSupplierId: "sup-snack-co",
    hasIncomplete: false
  },
  {
    code: "DES",
    name: "desayuno",
    unit: "box",
    baseNames: ["Cereal", "Avena", "Café molido", "Café instantáneo", "Chocolate de mesa", "Té en bolsa", "Granola"],
    variants: ["200g", "500g", "1kg", "premium", "tradicional"],
    defaultSupplierId: "sup-gran-cafe",
    hasIncomplete: false
  },
  {
    code: "BEB-INF",
    name: "bebés",
    unit: "unit",
    baseNames: ["Leche fórmula", "Pañal", "Toallitas", "Compota", "Cereal infantil", "Jabón infantil"],
    variants: ["recién nacido", "etapa 1", "etapa 2", "etapa 3", "premium"],
    defaultSupplierId: "sup-lacteos-norte",
    hasIncomplete: true
  }
];

const PRODUCTS_PER_CATEGORY = 42;

function generateProducts(): Product[] {
  const out: Product[] = [];
  let counter = 1;
  for (const cat of CATEGORIES) {
    for (let i = 0; i < PRODUCTS_PER_CATEGORY; i++) {
      const baseName = cat.baseNames[i % cat.baseNames.length] as string;
      const variant = cat.variants[(i * 3 + 1) % cat.variants.length] as string;
      const skuNum = String(counter).padStart(4, "0");
      const id = `prd-${cat.code.toLowerCase()}-${skuNum}`;
      const sku = `${cat.code}-${skuNum}`;
      const isIncomplete = cat.hasIncomplete && rand() < 0.25;
      out.push({
        id,
        sku,
        name: `${baseName} ${variant} #${counter}`,
        category: cat.name,
        unit: cat.unit,
        active: true,
        suggestedInitialStock: isIncomplete ? null : between(8, 220),
        defaultProviderId: cat.defaultSupplierId
      });
      counter++;
    }
  }
  return out;
}

const products: Product[] = generateProducts();

// ── Reglas de reposición ───────────────────────────────────────────────────
// Para mantener consistencia, generamos reglas para los productos top
// (uno cada 5 en el catálogo) por cada tienda. Da ~120 reglas.

function generateRules(): ReplenishmentRule[] {
  const result: ReplenishmentRule[] = [];
  const topProducts = products.filter((_, idx) => idx % 100 === 0);
  for (const product of topProducts) {
    for (const store of stores) {
      result.push({
        id: `rule-${product.id}-${store.id}`,
        productId: product.id,
        storeId: store.id,
        minStock: between(8, 24),
        targetStock: between(40, 120),
        supplierId: product.defaultProviderId ?? "sup-andes"
      });
    }
  }
  return result;
}

const rules: ReplenishmentRule[] = generateRules();

// ── Repository ─────────────────────────────────────────────────────────────

export class InMemoryCatalogRepository implements CatalogRepository {
  public async listProducts(): Promise<Product[]> {
    return [...products];
  }

  public async listStores(): Promise<Store[]> {
    return [...stores];
  }

  public async listSuppliers(): Promise<Supplier[]> {
    return [...suppliers];
  }

  public async listReplenishmentRules(): Promise<ReplenishmentRule[]> {
    return [...rules];
  }

  public async findProductById(id: string): Promise<Product | undefined> {
    return products.find((product) => product.id === id);
  }

  public async findStoreById(id: string): Promise<Store | undefined> {
    return stores.find((store) => store.id === id);
  }

  public async findReplenishmentRule(
    productId: string,
    storeId: string
  ): Promise<ReplenishmentRule | undefined> {
    return rules.find(
      (rule) => rule.productId === productId && rule.storeId === storeId
    );
  }
}

/** Counts útiles para tests / observabilidad. */
export const CATALOG_STATS = {
  productCount: products.length,
  storeCount: stores.length,
  supplierCount: suppliers.length,
  ruleCount: rules.length
};
