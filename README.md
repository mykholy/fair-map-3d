# Nazzem Spatial Engine v3.2 (`fair-map-3d`)
### Premium AI-Powered Indoor Mapping, Wayfinding & Digital Twin Platform

**منصة نَظِّم المكانية (`Nazzem Spatial Engine v3.2`)** هي محرك خرائط داخلية وملاحة ذكية ثنائي وثلاثي الأبعاد (**2D Vector SVG + 3D Three.js r170**) مصمّم للإنتاج الفعلي بدون خطوة بناء معقدة (**Zero Build Step ES Modules**)، ويدعم **المعارض، المولات التجارية، المستشفيات، المطارات، الجامعات، المتاحف، الفنادق، ومقرات الشركات** بأداء قياسي مستقر (`59` Draw Call في المشهد العام حتى **`5,000` وحدة**)، ودعم كامل للغتين (**العربية RTL / الإنجليزية LTR**)، ومساعد صوتي/ذكاء اصطناعي، واستوديو تحرير بصري مع حفظ ذري متزامن (`Atomic OCC`) واستيراد المخططات الهندسية، وتكامل مباشر مع **Nazzem / Laravel**.

---

## أبرز القدرات الهندسية في الإصدار `v3.2`

- **تعدد القطاعات والمنشآت (`Multi-Industry Dynamic Venues`)**:
  - دعم فوري لمنشآت متعددة المباني والطوابق بدون افتراضات خاصة بمعارض الكتب، مع 4 منشآت نموذجية جاهزة: **معرض الرياض الدولي للكتاب (`riyadh`)**، **أفينيو مول التجاري (`mall`)**، **مدينة الشفاء الطبية (`hospital`)**، و**مجمع نظّم للابتكار والأعمال (`office`)**.
  - تخصيص تلقائي للديكورات الداخلية والأطالس ثلاثية الأبعاد (`bookshelf`, `retail`, `clinical-office`) والمصطلحات والألوان (`primaryColor`, `destinationColor`, `entranceColor`) لكل قطاع.
- **تفاعل موحد وكاميرا احترافية (`Map-First Camera & Off-Thread Auto-Routing`)**:
  - سحب بالزر الأيسر للتحريك (`Left Drag = Pan`)، سحب بالزر الأيمن للدوران المداري (`Right Drag = Orbit`)، `Shift + Drag` للإمالة، تقريب نحو المؤشر (`Cursor-Anchored Zoom`)، خريطة مصغرة تفاعلية (`Mini-Map Radar`)، وعرض مقطعي متعدد الطوابق (`3D Exploded Multi-Floor Cutaway`).
  - اختيار أي جناح أو متجر أو عيادة أو مرفق في `2D` أو `3D` يبرز الموقع، يعرض بطاقة البيانات الغنية، ويحسب المسار الأساسي والبديل في الخلفية عبر **`RouteWorker` (`Web Worker`)** دون تجميد واجهة المستخدم.
- **محرك ملاحة داخلية هندسي موثق (`Restriction-Safe Multi-Floor A*`)**:
  - رسم بياني موحد بين `2D` و`3D` مع مداخل متعددة لكل وجهة، وتوجيه متعدد الطوابق عبر **المصاعد والمنحدرات الميسّرة (`accessible=1`)** أو السلالم والسلالم المتحركة، وفحص صارم يمنع وصلات المداخل (`Endpoint Connectors`) من تجاوز الممرات المغلقة أو أحادية الاتجاه أو المقيدة أو غير الميسّرة، مع شبكة فهرسة مكانية مقيدة الحجم حتى لمخططات المليمتر (`coordinateScale: 0.001`).
- **روابط عميقة ورموز QR ديناميكية دائمة (`Bounded <=64-char Permanent QR IDs`)**:
  - معرفات `qrId` دائمة محدودة الطول وخالية من التصادم تبقى صالحة عبر تحديثات الخريطة وفي وضع عدم الاتصال (`Offline Published Snapshot`)، مع تصدير جماعي كامل للمنشأة (`Paginated Print Sheets + PKZIP SVG Archive`) والتحقق المزدوج عبر مفكك مستقل وماسح **`ZBar` (`zbarimg`)** البصري حتى `858` بايت (`QR Version 20-L`).
- **مساعد مكاني ذكي وملاحة صوتية (`Voice Navigation & AI Spatial Guide`)**:
  - دعم الأوامر باللهجة المصرية والسعودية والعربية الفصحى والإنجليزية عبر محرك محلي حتمي (`17` أداة خريطة للقراءة فقط) مع وكيل خادم اختياري لمزودات LLM (`POST /api/ai/guide` بمفاتيح سرية على الخادم فقط) وقراءة صوتية خطوة بخطوة (`Web Speech STT/TTS`).
- **استوديو الخرائط والحفظ الذري واستيراد المخططات (`Map Studio v3.2 & Floor-Plan Importer`)**:
  - تحرير بصري متزامن في `2D/3D` مع حفظ خادمي ذري محمي بقفل تزامن متفائل حقيقي (**Multi-Process Atomic OCC `If-Match` -> `409 REVISION_CONFLICT`**)، وسجل مراجعات واسترجاع فوري (`Rollback`)، وواجهة حل التعارضات (`#studioConflictBanner`).
  - خط استيراد معياري لمخططات الطوابق (`SVG`, `PDF`, `GeoJSON`, `Venue JSON`, `ASCII DXF`, وصور `PNG/JPEG`) مع درجات ثقة ومراجعة بصرية قبل النشر، بالإضافة إلى تركيب مجسمات `GLB` ثلاثية الأبعاد (`AssetRegistry.parseGLTFBuffer` -> `Map3DEngine.attachImportedGLB`).
  - **متطلبات استيراد ملفات PDF المضغوطة (`PDF Rasterizer Prerequisite`)**: يعتمد تحويل ملفات `PDF` المضغوطة على الخادم (`POST /api/ingest/pdf`) على حزمة **`poppler-utils`** (`pdftoppm` و`pdftotext`). في حال عدم تثبيت `poppler-utils` على الخادم (أو في الاستضافة الثابتة بدون خادم Node)، يدعم المحرك تسجيل محول عرض مخصص على المتصفح عبر `FloorPlanIngestionPipeline.registerPDFPageRenderer(fn)` أو التحليل المتجهي المباشر لصفحات PDF غير المضغوطة.
- **نشر ذري محصّن على Laravel Forge مع تراجع تلقائي (`Atomic Deploy & Auto-Rollback`)**:
  - يدعم [`deploy/nginx-forge.conf`](./deploy/nginx-forge.conf) المسارين `/` و`/map/` ورؤوس الحماية الموحدة وحماية حدود الطلبات ضد تزوير `X-Forwarded-For`، بينما يتحقق [`deploy/forge-deploy.sh`](./deploy/forge-deploy.sh) من الحزمة وصحة الخدمة ويعيد الإصدار السابق تلقائيًا عند فشل الفحص الصحي.

---

## التشغيل السريع والاختبارات

```bash
# 1. تثبيت الاعتماديات ومتصفحات الاختبار
npm install
npx playwright install chromium firefox webkit

# تثبيت الحزم المطلوبة لتشغيل حزمة الاختبارات الكاملة (npm run test:unit — تشمل فحص Nginx الحي و ZBar و PyYAML و PDF):
# (ملاحظة: لتشغيل التطبيق نفسه في الإنتاج لا يلزم سوى Node 22، وتبقى poppler-utils اختيارية لتحويل ملفات PDF على الخادم فقط)
sudo apt-get update && sudo apt-get install -y poppler-utils zbar-tools nginx python3-yaml

# 2. تشغيل الخادم المحلي المحصّن
# (Static Allowlist + /api/health + /api/venues/:id/published + /api/venues/:id/revisions
#  + /api/studio/publish + /api/venues/:id/rollback + /api/books + /api/ai/guide + /api/ingest/pdf)
npm start
# يعمل على المنفذ الافتراضي 4173 (PORT=4173)

# 3. تشغيل جميع اختبارات الوحدات والانحدار السلبي و OCC و ZBar و Nginx/Forge (18 حزمة)
npm run test:unit

# 4. تشغيل مصفوفة Playwright عبر المتصفحات الثلاثة (Chromium + Firefox + WebKit)
npm run test:e2e:cross

# 5. تشغيل جميع اختبارات الوحدات و Playwright E2E الشاملة
npm test

# 6. تشغيل قياسات الأداء وتواتر إطارات requestAnimationFrame وقابلية التوسع (100..5,000 وحدة)
npm run benchmark
```

---

## أمثلة الروابط العميقة (`Deep-Link URL Contract v3`)

- `/?venue=riyadh&booth=A-26` — فتح جناح محدد وحساب المسار تلقائيًا من المدخل الافتراضي.
- `/?venue=mall&from=gate-1&to=D-201&accessible=1&view=3d` — مسار متعدد الطوابق ميسّر للكرسي المتحرك في أفينيو مول عبر المصعد.
- `/?venue=hospital&room=CL-201&accessible=1` — توجيه المرضى لعيادة القلب في الطابق الثاني.
- `/?venue=riyadh&checkpoint=cafe-1&to=C-43` — تحديد نقطة البداية عبر مسح رمز QR مرجعي ("أنت هنا").
- `/?venue=riyadh&stops=A-26,C-43,B-10` — رحلة زيارة متعددة المحطات قابلة للتحسين والمشاركة.
- `/?entities=5000` — اختبار قابلية التوسع الفورية لـ `5,000` وحدة.
- `/?studio=1` — فتح استوديو تحرير الخرائط (`Map Studio v3`).
- `/?kiosk=1` — وضع شاشات الكشك التفاعلية مع إعادة الضبط التلقائي عند الخمول.

---

## التوثيق الهندسي الكامل للإصدار الثالث (`docs/v3/`)

1. [فحص خط الأساس ومقارنة Staging (`BASELINE_AUDIT.md`)](./docs/v3/BASELINE_AUDIT.md)
2. [مصفوفة الفجوات المرجعية بالأدلة (`REFERENCE_GAP_MATRIX.md`)](./docs/v3/REFERENCE_GAP_MATRIX.md)
3. [معمارية المحرك وفصل المسؤوليات (`ENGINE_ARCHITECTURE.md`)](./docs/v3/ENGINE_ARCHITECTURE.md)
4. [مواصفات الكاميرا والتفاعل متعدد الأجهزة (`CAMERA_INTERACTION_SPEC.md`)](./docs/v3/CAMERA_INTERACTION_SPEC.md)
5. [مواصفات الملاحة الداخلية وفحص التصادمات (`WAYFINDING_SPEC.md`)](./docs/v3/WAYFINDING_SPEC.md)
6. [عقد الروابط العميقة والمشاركة (`DEEP_LINK_CONTRACT.md`)](./docs/v3/DEEP_LINK_CONTRACT.md)
7. [نظام رموز QR القياسي ونقاط التمركز (`QR_SYSTEM.md`)](./docs/v3/QR_SYSTEM.md)
8. [المساعد الذكي والملاحة الصوتية (`AI_GUIDE.md`)](./docs/v3/AI_GUIDE.md)
9. [خط استيراد المخططات بالذكاء الاصطناعي (`AI_MAP_INGESTION.md`)](./docs/v3/AI_MAP_INGESTION.md)
10. [دليل استوديو الخرائط الاحترافي (`MAP_STUDIO_GUIDE.md`)](./docs/v3/MAP_STUDIO_GUIDE.md)
11. [مخطط البيانات متعدد القطاعات `v3.0.0` (`VENUE_SCHEMA.md`)](./docs/v3/VENUE_SCHEMA.md)
12. [دليل تكامل SDK و Laravel (`SDK_INTEGRATION.md`)](./docs/v3/SDK_INTEGRATION.md) + [عقد OpenAPI 3.1 (`openapi.yaml`)](./docs/v3/openapi.yaml) + [تعريفات TypeScript (`types/nazzem-spatial-engine.d.ts`)](./types/nazzem-spatial-engine.d.ts)
13. [تقرير الفحص الأمني والتحصين (`SECURITY_AUDIT.md`)](./docs/v3/SECURITY_AUDIT.md)
14. [تقرير الأداء وقابلية التوسع حتى `5,000` وحدة (`PERFORMANCE_REPORT.md`)](./docs/v3/PERFORMANCE_REPORT.md)
15. [تقرير الاختبارات الآلية الشاملة (`E2E_REPORT.md`)](./docs/v3/E2E_REPORT.md)
16. [تقرير الفحص البصري المستقل (`VISUAL_QA_REPORT.md`)](./docs/v3/VISUAL_QA_REPORT.md)
17. [دليل النشر الآمن على Laravel Forge (`FORGE_DEPLOYMENT.md`)](./docs/v3/FORGE_DEPLOYMENT.md)
18. [تقرير التسليم النهائي المصنّف (`FINAL_DELIVERY_REPORT.md`)](./docs/v3/FINAL_DELIVERY_REPORT.md)
