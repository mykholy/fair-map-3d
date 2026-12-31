# Fair Map 3D v2.0 — Next-Generation Premium Indoor Mapping Engine

محرك خرائط داخلية وملاحة تفاعلية للمعارض والفعاليات (**2D Vector SVG + 3D Three.js r170**) مصمّم بأداء قياسي (`O(1)` draw calls حتى 2,000 جناح)، ودعم ثنائي اللغة (**العربية RTL / الإنجليزية LTR**)، ومعمارية قابلة لإعادة الاستخدام والتضمين داخل منصة **نظّم (Nazzem)** وتطبيقات **Laravel**.

---

## أبرز القدرات الهندسية في الإصدار `v2.0`

- **أداء WebGL فائق (`src/core/` + `src/engine3d/BoothFactory.js`)**:
  - تقليص استدعاءات الرسم (Draw Calls) في المشهد العام من `2,466` إلى **`156`** في القاعة الكاملة، وثباتها عند **`57` Draw Call فقط** من `100` جناح وحتى **`2,000` جناح** بفضل `THREE.InstancedMesh` وأطلس اللافتات الموحد (`Packed CanvasTexture Fascia Atlas` + `aAtlasUV` shader).
  - رسم عند الطلب فقط (**`0` RAF أثناء السكون**)، وتخزين خرائط الظلال الثابتة (`shadowMap.autoUpdate = false`)، ومدير جودة رسوميات متكيف (`Auto / Low / Medium / High / Ultra`)، وإدارة ذاكرة صارمة (**`0` تسريب ذاكرة GPU**) مع استعادة تلقائية لسياق WebGL.
- **نظام تفاصيل ديناميكي من 4 مستويات (`LOD 0` → `LOD 3`)**:
  - انتقال سلس حسب الحجم الفعلي على الشاشة (Screen-Space Hysteresis) من مكعبات الأقسام الملونة (`LOD 0`) إلى الجدران والمكعبات المعلقة (`LOD 1`)، ثم الأرفف والمكاتب واللافتات (`LOD 2`)، وصولًا إلى الكتب والكراسي والنباتات والإضاءة الموجهة (`LOD 3`).
- **بيئة معمارية ثلاثية الأبعاد غنية و 11 قالب أجنحة**:
  - واجهات زجاجية محيطية، أعمدة إنشائية، خريطة إضاءة أرضية مخبوزة (`Baked AO + Warm Spotlight Pools`)، طابق ميزانين ثانٍ (`F2`) متصل بمصعد زجاجي (`ELV-1`) ودرج (`STR-1`)، ونماذج ثلاثية الأبعاد مميزة للمسرح الرئيسي، صالات كبار الشخصيات (VIP)، المعرض المصاحب للمخطوطات، منطقة الأطفال، أجنحة ضيف الشرف والشريك الثقافي، المقاهي، ونقاط المعلومات والإسعافات.
- **ملاحة داخلية احترافية ومزامنة فورية بين `2D` و `3D`**:
  - خوارزمية **A\*** متعددة الطوابق مع خيار **المسار الميسّر لذوي الإعاقة (`accessibleOnly`)** عبر المصاعد، وتجنب المناطق المقيدة والممرات المغلقة، وشريط مسار أزرق مضيء بنقاط/شرطات بيضاء متحركة ودبوس وجهة ثلاثي الأبعاد، وجولة كاميرا موجهة (`Guided Tour`)، وتجول من منظور الشخص الأول مع حماية التصادم (`First-Person Walkthrough`).
- **بحث ذكي متسامح مع الأخطاء الإملائية (`Fuzzy Discovery`) + استوديو الخريطة (`Map Studio`)**:
  - تطبيع عربي/إنجليزي مع مطابقة تقريبية (`Levenshtein Fuzzy Matching`) وتظليل النتائج (`<mark>`) وتنقل بلوحة المفاتيح وبحث كتب غير متزامن مع وضع عدم الاتصال (`Service Worker` + `localStorage`).
  - **استوديو الخريطة (`?studio=1`)** لتحرير الأجنحة والمرافق، المحاذاة للشبكة، التراجع/الإعادة (`Undo/Redo`)، فحص التداخلات واتصال شبكة الملاحة (`BFS`)، وتصدير/استيراد ملفات `VenueSchema v2.0.0`.

---

## التشغيل السريع والاختبارات

```bash
# تثبيت أدوات الاختبار ومتصفح Playwright Chromium
npm install
npx playwright install chromium

# تشغيل الخادم المحلي (يدعم الملفات الثابتة + نقطة /api/books)
npm start
# افتح المتصفح على: http://localhost:4173

# إعادة توليد بيانات المعرض والتحقق من خلوها من التصادمات
npm run generate-data

# تشغيل اختبارات Playwright الشاملة (6 مسارات اختبار كاملة + 18 لقطة فحص بصري)
npm test

# تشغيل اختبارات الأداء وقابلية التوسع (106 و 100 و 500 و 1000 و 2000 جناح)
npm run benchmark
```

### النشر المباشر على Laravel Forge
التطبيق لا يحتاج إلى أي خطوة بناء (`Zero Build Step` — يعمل بـ ES Modules قياسية مع ملفات `vendor/` محلية)، ويدعم النشر على **Laravel Forge** بطريقتين:
1. **موقع ثابت عبر Nginx مباشرة (الأسرع والأخف)**:
   - أنشئ موقعًا من نوع **Static HTML** (أو PHP)، واضبط **Web Directory** على `/` بدلًا من `/public`.
   - يعمل البحث في الأجنحة والمرافق والكتب تلقائيًا من ملفات `data/*.json` دون الحاجة إلى تشغيل خادم Node.
2. **مع خادم Node للـ API الخلفي (`/api/books`) (اختياري)**:
   - شغّل `PORT=4173 node server.mjs` كـ **Daemon** في Forge ووجّه Nginx عبر `proxy_pass http://127.0.0.1:4173;`.

### معاملات الروابط السريعة (URL Query Parameters)
- `?q=A-26` أو `?q=جورس` — البحث المباشر أو تحديد جناح.
- `?from=gate-1&to=A-26&accessible=1` — فتح مسار ملاحة مباشر (مع دعم ذوي الإعاقة).
- `?view=2d|3d` · `?floor=F1|F2` · `?theme=light|dark|auto` · `?lang=ar|en`
- `?booths=500` (أو `1000` / `2000`) — اختبار قابلية التوسع الفورية.
- `?studio=1` — فتح استوديو تحرير الخريطة (`Map Studio`).
- `?kiosk=1` — تفعيل وضع شاشات الكشك التفاعلية.
- `?debug=1` — إظهار لوحة قياس أداء WebGL للمطورين.

---

## التوثيق الهندسي الكامل (`docs/`)

- [مصفوفة الفحص والمقارنة المرجعية (`REFERENCE_FEATURE_MATRIX.md`)](./docs/audit/REFERENCE_FEATURE_MATRIX.md)
- [معمارية المحرك (`ENGINE_ARCHITECTURE.md`)](./docs/architecture/ENGINE_ARCHITECTURE.md)
- [مخطط بيانات المعارض `v2.0.0` (`VENUE_DATA_SCHEMA.md`)](./docs/architecture/VENUE_DATA_SCHEMA.md)
- [قياسات الأداء الأساسية (`BASELINE.md`)](./docs/performance/BASELINE.md) و [القياسات النهائية حتى 2,000 جناح (`FINAL_BENCHMARKS.md`)](./docs/performance/FINAL_BENCHMARKS.md)
- [نظام التصميم (`DESIGN_SYSTEM.md`)](./docs/design/DESIGN_SYSTEM.md) و [مكتبة النماذج والأطالس (`ASSET_LIBRARY.md`)](./docs/design/ASSET_LIBRARY.md)
- [دليل التكامل مع منصة نظّم و Laravel (`NAZZEM_INTEGRATION.md`)](./docs/integration/NAZZEM_INTEGRATION.md)
- [تقرير الاختبارات الآلية (`E2E_REPORT.md`)](./docs/qa/E2E_REPORT.md) و [تقرير الفحص البصري (`VISUAL_QA_REPORT.md`)](./docs/qa/VISUAL_QA_REPORT.md)
- [تقرير التسليم النهائي الشامل (`DELIVERY_REPORT.md`)](./docs/DELIVERY_REPORT.md)
