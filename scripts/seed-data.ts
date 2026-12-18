/**
 * Seed catalog for Maison. Prices in whole MNT (approved "minimal luxe" bands).
 * Images are PLACEHOLDERS (placehold.co) — replace with licensed photos before launch.
 */

export type SeedVariant = { color?: string; size?: string; priceMnt: number; compareAtMnt?: number; stock: number };
export type SeedProduct = {
  slug: string;
  name: string;
  category: string;
  description: string;
  highlights: string[];
  tags: string[];
  specs: [string, string][];
  colors: { name: string; hex: string }[];
  variants: SeedVariant[];
  featured?: boolean;
};

export const SEED_CATEGORIES = [
  { slug: "living", name: "Тавилга", description: "Удаан эдлэх, дулаахан материалтай тавилга." },
  { slug: "lighting", name: "Гэрэлтүүлэг", description: "Орчинд зөөлөн гэрэл нэмэх чийдэн." },
  { slug: "ceramics", name: "Керамик", description: "Гар аргаар хийсэн ваар, аяга." },
  { slug: "textiles", name: "Нэхмэл эдлэл", description: "Ноос, маалинган нөмрөг, бүтээлэг." },
  { slug: "knitwear", name: "Ноосон хувцас", description: "Мерино, ноолууран сүлжмэл хувцас." },
  { slug: "accessories", name: "Аксессуар", description: "Өдөр тутмын нарийн хийцтэй эд зүйлс." },
] as const;

const SIZES = ["XS", "S", "M", "L", "XL"];

export const SEED_PRODUCTS: SeedProduct[] = [
  {
    slug: "arc-walnut-side-table",
    name: "Arc хушган хажуугийн ширээ",
    category: "living",
    description: "Хатуу хушга модоор хийсэн, нуман хөлтэй жижиг ширээ. Буйдан, орны хажууд тохирно.",
    highlights: ["Хатуу хушга мод", "Байгалийн тосон өнгөлгөө", "Угсрах шаардлагагүй"],
    tags: ["mod", "walnut", "ширээ"],
    specs: [["Хэмжээ", "Ø45 × 55 см"], ["Материал", "Хушга мод"], ["Жин", "6 кг"]],
    colors: [{ name: "Хушга", hex: "#6b4a33" }],
    variants: [{ color: "Хушга", priceMnt: 690_000, stock: 8 }],
    featured: true,
  },
  {
    slug: "pleated-linen-table-lamp",
    name: "Нугалаастай маалинган ширээний чийдэн",
    category: "lighting",
    description: "Нугалаастай маалинган бүрхүүл, керамик суурьтай чийдэн. Дулаан, сарнисан гэрэл өгнө.",
    highlights: ["Маалинган бүрхүүл", "Керамик суурь", "E27 чийдэнтэй"],
    tags: ["чийдэн", "linen"],
    specs: [["Өндөр", "48 см"], ["Утас", "1.8 м"], ["Чийдэн", "E27, 40W хүртэл"]],
    colors: [
      { name: "Цөцгий", hex: "#efe6d8" },
      { name: "Шавар", hex: "#b9774f" },
    ],
    variants: [
      { color: "Цөцгий", priceMnt: 245_000, stock: 12 },
      { color: "Шавар", priceMnt: 245_000, stock: 4 },
    ],
    featured: true,
  },
  {
    slug: "dune-stoneware-vase",
    name: "Dune чулуун ваар",
    category: "ceramics",
    description: "Элсэн манхны хэлбэрээс санаа авсан, бүдүүн ширхэгтэй чулуун ваар.",
    highlights: ["Гар аргаар хийсэн", "Ус алдахгүй дотор паалан"],
    tags: ["ваар", "stoneware"],
    specs: [["Өндөр", "24 см"], ["Материал", "Чулуун шавар"]],
    colors: [{ name: "Элс", hex: "#d8c3a5" }],
    variants: [{ color: "Элс", priceMnt: 68_000, stock: 20 }],
  },
  {
    slug: "merino-crew-sweater",
    name: "Мерино ноосон дугуй захтай цамц",
    category: "knitwear",
    description: "Нарийн мерино ноосоор сүлжсэн, өдөр тутам өмсөхөд зөөлөн цамц.",
    highlights: ["100% мерино ноос", "Загатнахгүй", "Гараар угаана"],
    tags: ["ноос", "цамц", "merino"],
    specs: [["Материал", "100% мерино ноос"], ["Арчилгаа", "30°C гараар угаана"]],
    colors: [
      { name: "Oat", hex: "#d9cbb3" },
      { name: "Charcoal", hex: "#3b3b3d" },
    ],
    // XL sold out in both colours (PDF §12).
    variants: ["Oat", "Charcoal"].flatMap((color) =>
      SIZES.map((size) => ({ color, size, priceMnt: 229_000, stock: size === "XL" ? 0 : 6 })),
    ),
    featured: true,
  },
  {
    slug: "cove-boucle-lounge-chair",
    name: "Cove буклэ сандал",
    category: "living",
    description: "Буклэ даавуун бүрээстэй, бөөрөнхий хэлбэрийн амралтын сандал.",
    highlights: ["Буклэ бүрээс", "Царс мод хөл", "Өндөр нягттай хөөс"],
    tags: ["сандал", "boucle"],
    specs: [["Хэмжээ", "78 × 80 × 72 см"], ["Суудлын өндөр", "40 см"]],
    colors: [{ name: "Цөцгий", hex: "#ede4d3" }],
    variants: [{ color: "Цөцгий", priceMnt: 2_390_000, compareAtMnt: 2_650_000, stock: 3 }],
    featured: true,
  },
  {
    slug: "travertine-dome-lamp",
    name: "Травертин бөмбөгөр чийдэн",
    category: "lighting",
    description: "Байгалийн травертин чулуун суурь, бөмбөгөр бүрхүүлтэй ширээний чийдэн.",
    highlights: ["Байгалийн травертин", "Бүдэгрүүлэгчтэй"],
    tags: ["чийдэн", "travertine"],
    specs: [["Өндөр", "36 см"], ["Чийдэн", "LED, 2700K"]],
    colors: [{ name: "Травертин", hex: "#e3d5c0" }],
    variants: [{ color: "Травертин", priceMnt: 420_000, stock: 2 }],
  },
  {
    slug: "terra-vase-trio",
    name: "Terra ваарны гурвал",
    category: "ceramics",
    description: "Өөр өөр өндөртэй терракота ваарны багц.",
    highlights: ["3 ширхэгтэй багц", "Паалангүй терракота"],
    tags: ["ваар", "terracotta", "бэлэг"],
    specs: [["Өндөр", "12 / 16 / 20 см"]],
    colors: [{ name: "Терракота", hex: "#b5643c" }],
    variants: [{ color: "Терракота", priceMnt: 89_000, stock: 15 }],
  },
  {
    slug: "waffle-wool-throw",
    name: "Вафль ноосон нөмрөг",
    category: "textiles",
    description: "Вафль сүлжээтэй, хөнгөн боловч дулаан ноосон нөмрөг.",
    highlights: ["Монгол хонины ноос", "130 × 180 см"],
    tags: ["нөмрөг", "ноос", "бэлэг"],
    specs: [["Хэмжээ", "130 × 180 см"], ["Материал", "100% ноос"]],
    colors: [
      { name: "Oat", hex: "#d9cbb3" },
      { name: "Sage", hex: "#a3ad94" },
    ],
    variants: [
      { color: "Oat", priceMnt: 189_000, stock: 10 },
      { color: "Sage", priceMnt: 189_000, stock: 7 },
    ],
  },
  {
    slug: "cable-knit-cardigan",
    name: "Сүлжмэл хээтэй кардиган",
    category: "knitwear",
    description: "Сонгодог сүлжмэл хээтэй, товчтой зузаан кардиган.",
    highlights: ["Ноос, ноолуурын холимог", "Эвэр товч"],
    tags: ["ноос", "кардиган"],
    specs: [["Материал", "80% ноос, 20% ноолуур"]],
    colors: [{ name: "Camel", hex: "#b98b5e" }],
    variants: SIZES.map((size) => ({ color: "Camel", size, priceMnt: 329_000, stock: 5 })),
  },
  {
    slug: "everyday-leather-tote",
    name: "Өдөр тутмын арьсан цүнх",
    category: "accessories",
    description: "Ургамлын аргаар идээлсэн арьсан, том багтаамжтай цүнх.",
    highlights: ["Ургамлын идээлгээтэй арьс", "Дотор халаастай"],
    tags: ["цүнх", "арьс"],
    specs: [["Хэмжээ", "38 × 32 × 14 см"]],
    colors: [
      { name: "Cognac", hex: "#8a4f2a" },
      { name: "Black", hex: "#1f1d1b" },
    ],
    // Above the 35–90k accessories band: leather goods priced with textiles (120–350k).
    variants: [
      { color: "Cognac", priceMnt: 285_000, stock: 6 },
      { color: "Black", priceMnt: 285_000, stock: 6 },
    ],
    featured: true,
  },
  {
    slug: "speckled-mug-set",
    name: "Цэгэн хээтэй аяганы багц",
    category: "ceramics",
    description: "Цэгэн хээтэй паалантай, 2 ширхэг аяганы багц.",
    highlights: ["2 ширхэг", "Аяга угаагчид угааж болно"],
    tags: ["аяга", "бэлэг"],
    specs: [["Багтаамж", "350 мл"]],
    colors: [{ name: "Цөцгий", hex: "#efe8dc" }],
    variants: [{ color: "Цөцгий", priceMnt: 45_000, stock: 30 }],
  },
  {
    slug: "cashmere-rib-beanie",
    name: "Ноолууран малгай",
    category: "accessories",
    description: "Монгол ноолуураар сүлжсэн, зөөлөн малгай.",
    highlights: ["100% монгол ноолуур"],
    tags: ["ноолуур", "малгай", "бэлэг"],
    specs: [["Материал", "100% ноолуур"]],
    colors: [
      { name: "Oat", hex: "#d9cbb3" },
      { name: "Charcoal", hex: "#3b3b3d" },
    ],
    variants: [
      { color: "Oat", priceMnt: 85_000, stock: 14 },
      { color: "Charcoal", priceMnt: 85_000, stock: 9 },
    ],
  },
];

/** Sample reviewers, shown as "First L." (PDF §9). Sample content, not real customers. */
export const SEED_REVIEWERS = [
  "Сараа Д.",
  "Тэмүүлэн Б.",
  "Номин Г.",
  "Ану Ц.",
  "Билгүүн О.",
  "Марал Э.",
  "Хулан Ж.",
  "Энхжин С.",
  "Од Т.",
  "Мөнх-Эрдэнэ Л.",
];

export const SEED_REVIEW_TEXTS: { rating: number; title: string; body: string }[] = [
  { rating: 5, title: "Маш чанартай", body: "Зурагнаас ч илүү гоё харагдаж байна. Хүргэлт хурдан байсан." },
  { rating: 5, title: "Сэтгэл хангалуун", body: "Материал нь мэдрэгдэхүйц сайн. Дахин захиална." },
  { rating: 4, title: "Гоё, гэхдээ", body: "Өнгө нь бага зэрэг цайвар санагдсан ч ерөнхийдөө таалагдсан." },
  { rating: 5, title: "Бэлэгт тохиромжтой", body: "Ээждээ бэлэглэсэн, их баярласан." },
  { rating: 4, title: "Сайн", body: "Хэмжээ нь яг тохирсон. Савлагаа цэвэрхэн ирсэн." },
  { rating: 5, title: "Гэрийн өнгө аяс өөрчлөгдсөн", body: "Өрөөнд дулаахан мэдрэмж нэмсэн." },
  { rating: 3, title: "Дунд зэрэг", body: "Чанар нь зүгээр, үнэ нь арай өндөр санагдлаа." },
];
