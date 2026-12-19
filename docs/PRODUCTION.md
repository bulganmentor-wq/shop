# Maison — Production-д гаргах заавар

Энэ баримт launch хийхээс өмнө хийх бүх алхмыг дарааллаар нь жагсаана. Автоматаар шалгаж болох зүйлсийг `npm run preflight` шалгана. Бусдыг ✅ тэмдэглэж явна уу.

> Нууц утгыг (API түлхүүр, нууц үг) код, git, чат руу хэзээ ч бүү хуулаарай. Зөвхөн Vercel → Settings → Environment Variables болон өөрийн `.env.local`-д хадгална.

---

## 1. Гадны үйлчилгээнүүд

### Verify.MN (QPay + eBarimt)
- [ ] Төсөл үүсгэж, брэндээ баталгаажуулсан
- [ ] QPay үйлчилгээг Console-оос асаасан, хүлээн авах банкны данс холбосон
- [ ] Төлөвлөгөө: **2%** (данс руу 98% орно)
- [ ] Үлдэгдэл цэнэглэсэн (eBarimt олгох, цуцлах бүрд 20₮)
- [ ] Callback нууц үүсгэсэн → `VERIFY_MN_CALLBACK_SECRET`
- [ ] API түлхүүр (`vrf_…`) → `VERIFY_MN_API_KEY`
- [ ] eBarimt борлуулагчийг **einvoice.ebarimt.mn** дээр баталгаажуулж, Verify.MN-д eBarimt асаасан
- [ ] IP allowlist **ашиглахгүй** (Vercel-ийн гарах IP солигддог). Хамгаалалтыг гарын үсэг хангана.

### Resend (имэйл)
- [ ] Domain нэмж, DNS бичлэгүүдийг (SPF, DKIM) тохируулаад **Verified** болсон
- [ ] `EMAIL_FROM` = `Maison <orders@таны-domain.mn>` (`onboarding@resend.dev` биш)
- [ ] `ADMIN_ALERT_EMAIL` = анхааруулга авах хаяг

### Neon (мэдээллийн сан ба нэвтрэлт)
- [ ] Production branch-ийн `DATABASE_URL` (pooled) болон `DATABASE_URL_UNPOOLED`
- [ ] Neon Auth → **Trusted domains**-д production domain-оо нэмсэн
- [ ] Google OAuth: Google Cloud Console дээр OAuth client үүсгэж, Neon Auth-д холбосон. Redirect URI-д production domain-оо нэмсэн.

### OpenAI
- [ ] Billing-д кредит нэмсэн
- [ ] **Usage limit** (сарын төсвийн дээд хязгаар) тавьсан
- [ ] `OPENAI_API_KEY`

### Fingerprint
- [ ] **Bot Detection**-ийг асаасан
- [ ] Ruleset үүсгэсэн бол → `FINGERPRINT_RULESET_ID`
- [ ] Production domain-оо allowed origins-д нэмсэн

### ImageKit
- [ ] `NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT`, `NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`

---

## 2. Vercel тохиргоо

1. Vercel → Project → Settings → **Environment Variables**-д доорх бүх хувьсагчийг **Production** орчинд оруулна.

   | Хувьсагч | Утга / тайлбар |
   |---|---|
   | `NEXT_PUBLIC_APP_URL` | `https://таны-domain.mn` |
   | `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Neon production branch |
   | `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` | Neon Auth (cookie secret ≥ 32 тэмдэгт) |
   | `VERIFY_MN_MODE` | **`live`** |
   | `VERIFY_MN_API_KEY`, `VERIFY_MN_CALLBACK_SECRET` | Verify.MN Console |
   | `CRON_SECRET` | 16+ тэмдэгттэй санамсаргүй мөр (`openssl rand -hex 24`) |
   | `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_ALERT_EMAIL` | Resend |
   | `OPENAI_API_KEY` | OpenAI |
   | `NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY`, `FINGERPRINT_SECRET_API_KEY`, `NEXT_PUBLIC_FINGERPRINT_REGION` (`ap`) | Fingerprint |
   | ImageKit-ийн гурван түлхүүр | ImageKit |

2. **Cron**: `vercel.json`-д `/api/cron/reconcile` 5 минут тутам ажиллахаар бүртгэлтэй. 5 минутын давтамжид **Vercel Pro** шаардлагатай. Vercel нь `CRON_SECRET`-ийг автоматаар `Authorization: Bearer …` header болгон илгээнэ.
3. Domain холбож, HTTPS идэвхтэй эсэхийг шалгана. Verify.MN callback зөвхөн https URL-д ирнэ.

---

## 3. Мэдээллийн сан

Production-ий хувьсагчдыг тухайн terminal-д ачаална. Shell-ийн хувьсагч `.env.local`-ийнхаас давуу эрхтэй тул командууд production DB рүү ажиллана:

```bash
vercel env pull .env.production.local --environment=production
set -a; source .env.production.local; set +a

npm run db:migrate

# Каталог оруулах. SEED_ENV=production үед туршилтын захиалга ОРОХГҮЙ.
SEED_ENV=production npm run db:seed

# Сайт дээр бүртгүүлсний дараа өөрийгөө админ болгох
npx tsx scripts/make-admin.ts таны@имэйл.mn
```

Дууссаны дараа terminal-аа хааж, `.env.production.local`-ийг устгана.

- Seed-ийн зураг, бичвэр placeholder тул launch-аас өмнө админ самбараас бодит бараа, зургаар солино.
- Seed-ийн нүүрийн сэтгэгдэл, "AI дүгнэлт" зэрэг «жишээ контент»-ийг бодит өгөгдлөөр солих эсвэл нууна.

---

## 4. Автомат шалгалт

```bash
vercel env pull .env.production.local --environment=production
npm run preflight -- .env.production.local
```

Бүх мөр ✓ болох ёстой (`!` бол анхааруулга). Скрипт утгыг хэвлэхгүй, зөвхөн нэр болон тэнцэл/тэнцээгүйг харуулна. Дууссаны дараа `.env.production.local` файлаа устгана уу.

---

## 5. Бодит 100₮-ийн туршилт (заавал)

Verify.MN-д sandbox байхгүй тул launch-аас өмнө бодит гүйлгээ хийнэ.

1. Production (эсвэл https preview) дээр 100₮-ийн туршилтын бараа үүсгэнэ: админ → Бараа → Шинэ, үнэ 100₮, хүргэлтийг тооцоолоход нийт дүн 100₮-өөс их байна.
2. Өөрийн бүртгэлээр захиалга хийж, банкны аппаар QR уншуулж төлнө. Хүлээн авагч **«БАТУ МАЙНД»** гэж харагдана.
3. Шалгах:
   - [ ] Төлбөрийн хуудас автоматаар "Амжилттай" руу шилжсэн (callback эсвэл polling)
   - [ ] Админ → Захиалга дээр төлөв **paid**, төлбөрийн бүртгэлд `callback` эх үүсвэр харагдсан
   - [ ] eBarimt баримт гарсан, ДДТД харагдсан
   - [ ] Баталгаажуулах имэйл ирсэн
   - [ ] Мөнгө таны данс руу орсон (98%)
4. Туршилтын захиалгыг буцааж бүртгэнэ: мөнгөө банкаар өөрөө шилжүүлсний дараа админ → Буцаалт. eBarimt цуцлагдсан эсэхийг шалгана.
5. Туршилтын барааг Archive хийнэ.

---

## 6. Хууль эрх зүй

- [ ] `/legal/terms`, `/legal/privacy`, `/legal/shipping-returns` дээрх `[хаалтанд]` байгаа хэсгийг (ХХК-ийн нэр, РД, хаяг, утас, хугацаанууд) бөглөсөн. Эх бичвэр: `src/lib/legal.ts`.
- [ ] Хуульчаар хянуулсан (Хэрэглэгчийн эрхийг хамгаалах тухай, Хүний хувийн мэдээлэл хамгаалах тухай хууль)
- [ ] Хуудасны дээд талын "Ноорог — хуульчаар хянуулах" тэмдэглэлийг авсан
- [ ] Placeholder зураг, видеог эрх нь баталгаажсан материалаар сольсон

---

## 7. Launch-ийн дараа

- Админ самбарын **төлбөрийн алдааны жагсаалт** болон `ADMIN_ALERT_EMAIL`-д ирэх анхааруулгыг өдөр бүр шалгана: `paid_needs_refund`, үлдэгдэл хүрэлцэхгүй, eBarimt алдаа.
- Verify.MN үлдэгдлийг Console-оос тогтмол шалгана.
- Санхүүгийн тулгалт: Админ → Захиалга → CSV export.

---

## 8. CI (GitHub Actions)

`.github/workflows/ci.yml` нь pull request бүрд дараах шалгалтуудыг ажиллуулна:

| Job | Юу шалгах | Нууц шаардлагатай эсэх |
|---|---|---|
| `checks` | lint, TypeScript, unit + integration тестүүд (in-memory Postgres) | Үгүй |
| `neon` | Бодит Postgres дээрх зэрэгцээ тестүүд: сүүлийн нэг ширхэг, давхар callback, AI эрх, буцаалт, имэйл | `TEST_DATABASE_URL` |
| `e2e` | Production build + Playwright: checkout урсгал, админ fulfillment, эрх, утас/desktop smoke | `TEST_DATABASE_URL`, `E2E_NEON_AUTH_BASE_URL`, `E2E_NEON_AUTH_COOKIE_SECRET` |

Neon тест branch тохируулах:
1. Neon Console → Branches → **Create branch** (`test`, main-аас). **Production branch-ийг хэзээ ч ашиглахгүй**: тестүүд бүх хүснэгтийг цэвэрлэдэг.
2. Тэр branch-ийн connection string → GitHub → Settings → Secrets and variables → Actions → **`TEST_DATABASE_URL`**.
3. E2E-д тэр branch дээр Neon Auth идэвхжүүлж, Auth URL-ийг **`E2E_NEON_AUTH_BASE_URL`**, 32+ тэмдэгттэй санамсаргүй мөрийг **`E2E_NEON_AUTH_COOKIE_SECRET`** болгоно.

Локал дээр:
```bash
npm test                                        # unit + integration
TEST_DATABASE_URL=<test branch url> npm run test:neon
npx playwright test                             # dev сервер (mock горим) дээр
```
