# Nazzem Spatial Engine v3.0 (`fair-map-3d`)
### Premium AI-Powered Indoor Mapping, Wayfinding & Digital Twin Platform

**منصة نَظِّم المكانية (`Nazzem Spatial Engine v3.0`)** هي محرك خرائط داخلية وملاحة ذكية ثنائي وثلاثي الأبعاد (**2D Vector SVG + 3D Three.js r170**) مصمّم للإنتاج الفعلي بدون خطوة بناء معقدة (**Zero Build Step ES Modules**)، ويدعم **المعارض، المولات التجارية، المستشفيات، المطارات، الجامعات، المتاحف، الفنادق، ومقرات الشركات** بأداء قياسي ثابت (`O(1)` draw calls حتى **`5,000` وحدة**)، ودعم كامل للغتين (**العربية RTL / الإنجليزية LTR**)، ومساعد صوتي/ذكاء اصطناعي، واستوديو تحرير بصري مع استيراد المخططات الهندسية، وتكامل مباشر مع **Nazzem / Laravel**.

---

## أبرز القدرات الهندسية في الإصدار `v3.0`

- **تعدد القطاعات والمنشآت (`Multi-Industry Dynamic Venues`)**:
  - دعم فوري لمنشآت متعددة المباني والطوابق بدون افتراضات خاصة بمعارض الكتب، مع 4 منشآت نموذجية جاهزة: **معرض الرياض الدولي للكتاب (`riyadh`)**، **أفينيو مول التجاري (`mall`)**، **مدينة الشفاء الطبية (`hospital`)**، و**مجمع نظّم للابتكار والأعمال (`office`)**.
  - تخصيص تلقائي للديكورات الداخلية والأطالس ثلاثية الأبعاد (`bookshelf`, `retail`, `clinical-office`) والمصطلحات والألوان لكل قطاع.
- **تفاعل موحد وكاميرا احترافية (`Map-First Camera & 1-Click Auto-Routing`)**:
  - سحب بالزر الأيسر للتحريك (`Left Drag = Pan`)، سحب بالزر الأيمن للدوران المداري (`Right Drag = Orbit`)، `Shift + Drag` للإمالة، تقريب نحو المؤشر (`Cursor-Anchored Zoom`)، نقر مزدوج للتركيز، وإيماءات لمس كاملة على الجوال مع شريحة سفلية ثلاثية الحالات (`Bottom Sheet`) وأهداف لمس `>= 44×44px`.
  - اختيار أي جناح أو متجر أو عيادة أو مرفق في `2D` أو `3D` يبرز الموقع، يعرض بطاقة البيانات الغنية (18 حقلًا)، ويحسب المسار تلقائيًا من نقطة البداية النشطة.
- **محرك ملاحة داخلية هندسي موثق (`Obstacle-Verified Multi-Floor A*`)**:
  - رسم بياني موحد بين `2D` و`3D` مع مداخل متعددة لكل وجهة، وتوجيه متعدد الطوابق عبر **المصاعد والمنحدرات الميسّرة (`accessible=1`)** أو السلالم والسلالم المتحركة، ودعم الممرات أحادية الاتجاه والمغلقة والمناطق المقيدة، وفحص تقاطع هندسي صارم (`segmentIntersectsAABB` -> `geometryValid: true`) يمنع مرور أي مسار عبر الجدران أو الأجنحة.
- **روابط عميقة ورموز QR قياسية (`ISO/IEC 18004 Versions 1..20`)**:
  - عقد روابط موحد قابل للمشاركة والاستعادة في جلسات التصفح الخفي والأجهزة الأخرى دون الاعتماد على `localStorage`، مع توليد وفك تشفير رموز QR حتى **الإصدار 20 (`858` بايت UTF-8)**، وتصدير `PNG` و`SVG` وبطاقات طباعة ونقاط مرجعية (`?checkpoint=...` "أنت هنا") وتصدير جماعي للمنشأة كاملة.
- **مساعد مكاني ذكي وملاحة صوتية (`Voice Navigation & AI Spatial Guide`)**:
  - دعم الأوامر باللهجة المصرية والسعودية والعربية الفصحى والإنجليزية عبر محرك محلي حتمي سريع (`16` أداة خريطة موثقة ومحصورة للقراءة فقط ضد حقن الأوامر `Prompt Injection`) مع واجهة خلفية اختيارية لمزودات LLM وقراءة صوتية خطوة بخطوة (`Web Speech STT/TTS`).
- **استوديو الخرائط واستيراد المخططات بالذكاء الاصطناعي (`Map Studio v3 & Floor-Plan Importer`)**:
  - تحرير بصري متزامن في `2D/3D` (رسم الجدران، الغرف، المضلعات، الممرات، عقد وحواف الملاحة، السحب والإفلات، المحاذاة، التراجع/الإعادة، فحص الطوبولوجيا، وسير عمل `Draft → Validate → Publish → Rollback`).
  - خط استيراد معياري لمخططات الطوابق (`SVG`, `PDF`, `GeoJSON`, `Venue JSON`, `ASCII DXF`, وصور `PNG/JPEG`) مع درجات ثقة (`Confidence Scores`) ومراجعة بصرية قبل النشر، بالإضافة إلى فحص وتركيب مجسمات `GLB` ثلاثية الأبعاد (`Binary glTF 2.0 Validation & 3D Scene Attachment` — كأصول ثلاثية الأبعاد وليس كمحلل مساقط ثنائية الأبعاد).
- **أداء WebGL قياسي وأمان إنتاجي (`O(1)` at `5,000` Entities & Security Hardened)**:
  - **`59` Draw Call فقط** في المشهد العام من `100` وحتى **`5,000` وحدة**، و**`0` RAF أثناء السكون**، و**`0` تسريب ذاكرة GPU**.
  - خادم [`server.mjs`](./server.mjs) وإعدادات Nginx محصنة بقائمة ملفات ثابتة مسموحة فقط (حجب `/.git` و`/.env` و`/package.json` بـ `403`)، رؤوس `CSP`، وحدود حجم الطلبات (`413`)، ومصادقة Bearer زمنية ثابتة لنشر الاستوديو.

---

## التشغيل السريع والاختبارات

```bash
# 1. تثبيت الاعتماديات ومتصفح الاختبار
npm install
npx playwright install chromium

# 2. تشغيل الخادم المحلي المحصّن (Static Allowlist + /api/health + /api/venues + /api/books + /api/ai/guide)
npm start
# يعمل على المنفذ الافتراضي 4173 (PORT=4173)

# 3. تشغيل اختبارات الوحدات والخصائص الهندسية (6 حزم تشمل فحص 180+ مسار ورموز QR v1..20 وخط الاستيراد)
npm run test:unit

# 4. تشغيل اختبارات Playwright E2E الشاملة (11 مسار اختبار كامل لـ v2 + v3 + الأمان)
npm run test:e2e

# 5. تشغيل جميع الاختبارات (Unit + E2E)
npm test

# 6. تشغيل قياسات الأداء وقابلية التوسع (من 106 وحتى 5,000 وحدة)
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
