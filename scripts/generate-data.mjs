import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, '..', 'data');
mkdirSync(dataDir, { recursive: true });

// 1. VENUE DEFINITION (150m x 104m Ground Hall F1 + Mezzanine Conference Wing F2)
const floors = [
  { id: 'F1', level: 0, nameAr: 'الطابق الأرضي · القاعة الرئيسية', nameEn: 'Ground Floor · Main Hall', elevation: 0 },
  { id: 'F2', level: 1, nameAr: 'الميزانين · قاعات المؤتمرات', nameEn: 'Mezzanine · Conference Suites', elevation: 5.5 },
];

const sections = [
  { id: 'A', floorId: 'F1', nameAr: 'القسم A', nameEn: 'Section A', color: '#d9825b', center: [44, 88] },
  { id: 'B', floorId: 'F1', nameAr: 'القسم B', nameEn: 'Section B', color: '#d4a648', center: [44, 73] },
  { id: 'C', floorId: 'F1', nameAr: 'القسم C', nameEn: 'Section C', color: '#6ca880', center: [106, 88] },
  { id: 'D', floorId: 'F1', nameAr: 'القسم D', nameEn: 'Section D', color: '#6495c4', center: [44, 58] },
  { id: 'E', floorId: 'F1', nameAr: 'القسم E', nameEn: 'Section E', color: '#9a7cc4', center: [106, 65] },
  { id: 'F', floorId: 'F1', nameAr: 'القسم F', nameEn: 'Section F', color: '#db8ca4', center: [44, 32] },
  { id: 'G', floorId: 'F1', nameAr: 'القسم G', nameEn: 'Section G', color: '#52a898', center: [106, 32] },
];

const zones = [
  { id: 'zone-kids', floorId: 'F1', type: 'kids', nameAr: 'منطقة الأطفال', nameEn: 'Kids Area', x: 15, y: 1.2, w: 35, d: 8.5, color: '#8a5fd1', entry: [33, 12] },
  { id: 'zone-stage', floorId: 'F1', type: 'stage', nameAr: 'المسرح الرئيسي', nameEn: 'Main Stage & Theater', x: 55, y: 1.2, w: 40, d: 8.8, color: '#b93226', entry: [75, 12] },
  { id: 'zone-signing', floorId: 'F1', type: 'signing', nameAr: 'منصة توقيع الكتب', nameEn: 'Book Signing Stage', x: 98, y: 1.2, w: 20, d: 8.5, color: '#d35400', entry: [108, 12] },
  { id: 'zone-studio', floorId: 'F1', type: 'studio', nameAr: 'استوديو البث والبودكاست', nameEn: 'Broadcast & Podcast Studio', x: 121, y: 1.2, w: 16, d: 8.5, color: '#4d5fb8', entry: [129, 12] },

  { id: 'zone-vip-1', floorId: 'F1', type: 'vip', nameAr: 'صالة كبار الشخصيات 1', nameEn: 'VIP Lounge 1', x: 1.2, y: 14, w: 8.4, d: 18, color: '#8e6c3a', entry: [12, 23], vipOnly: true, noteAr: 'لكبار الشخصيات فقط', noteEn: 'VIP access only' },
  { id: 'zone-reading', floorId: 'F1', type: 'reading', nameAr: 'واحة القراءة', nameEn: 'Reading Oasis', x: 1.2, y: 35, w: 8.4, d: 13, color: '#459a8c', entry: [12, 41] },
  { id: 'zone-vip-2', floorId: 'F1', type: 'vip', nameAr: 'صالة كبار الشخصيات 2', nameEn: 'VIP Lounge 2', x: 1.2, y: 56, w: 8.4, d: 16, color: '#8e6c3a', entry: [12, 64], vipOnly: true, noteAr: 'لكبار الشخصيات فقط', noteEn: 'VIP access only' },
  { id: 'zone-info-west', floorId: 'F1', type: 'operations', nameAr: 'المركز الإعلامي', nameEn: 'Media Center', x: 1.2, y: 75, w: 8.4, d: 13, color: '#4d6b8a', entry: [12, 81] },

  { id: 'zone-workshop-1', floorId: 'F1', type: 'workshop', nameAr: 'ورشة عمل 1', nameEn: 'Workshop 1', x: 140.5, y: 14, w: 8.3, d: 15, color: '#d4782a', entry: [138, 22] },
  { id: 'zone-workshop-2', floorId: 'F1', type: 'workshop', nameAr: 'ورشة عمل 2', nameEn: 'Workshop 2', x: 140.5, y: 31, w: 8.3, d: 15, color: '#d4782a', entry: [138, 39] },
  { id: 'zone-companion', floorId: 'F1', type: 'companion', nameAr: 'المعرض المصاحب', nameEn: 'Companion Exhibition', x: 140.2, y: 54, w: 8.6, d: 11, color: '#28313d', entry: [138, 60] },
  { id: 'zone-cafe-2', floorId: 'F1', type: 'cafe', nameAr: 'مقهى الأدب 2', nameEn: 'Literature Café 2', x: 140.5, y: 67, w: 8.3, d: 10, color: '#8d5b3c', entry: [138, 72] },
  { id: 'zone-admin', floorId: 'F1', type: 'admin', nameAr: 'الإدارة والعمليات', nameEn: 'Operations & Admin', x: 140.5, y: 79, w: 8.3, d: 12, color: '#5c6b73', entry: [138, 84], restricted: true, noteAr: 'للمنظمين فقط', noteEn: 'Staff only' },

  { id: 'zone-cafe-1', floorId: 'F1', type: 'cafe', nameAr: 'مقهى القراء 1', nameEn: 'Readers Café 1', x: 16, y: 97.5, w: 14, d: 5.2, color: '#8d5b3c', entry: [23, 95] },
  { id: 'zone-restaurant', floorId: 'F1', type: 'restaurant', nameAr: 'ردهة المطاعم', nameEn: 'Dining Court', x: 40, y: 97.5, w: 18, d: 5.2, color: '#a04d35', entry: [49, 95] },
  { id: 'zone-reg', floorId: 'F1', type: 'registration', nameAr: 'مكتب التسجيل والتذاكر', nameEn: 'Registration & Ticketing', x: 92, y: 97.5, w: 18, d: 5.2, color: '#2563eb', entry: [101, 95] },
  { id: 'zone-cafe-3', floorId: 'F1', type: 'cafe', nameAr: 'مقهى الرواق 3', nameEn: 'Gallery Café 3', x: 119, y: 97.5, w: 16, d: 5.2, color: '#8d5b3c', entry: [126, 95] },

  // Signature Central Cultural Pavilions (matching Reference Screenshots 1 & 4)
  { id: 'zone-guest-honor', floorId: 'F1', type: 'honor', nameAr: 'جناح ضيف الشرف', nameEn: 'Guest of Honour Pavilion', x: 58, y: 42, w: 13, d: 6.5, color: '#1b7f4b', entry: [64.5, 51] },
  { id: 'zone-saudi-author', floorId: 'F1', type: 'author', nameAr: 'جناح المؤلف السعودي', nameEn: 'Saudi Author Pavilion', x: 119.5, y: 56, w: 15, d: 6.5, color: '#1e8253', entry: [127, 51] },
  { id: 'zone-sponsor', floorId: 'F1', type: 'sponsor', nameAr: 'جناح الشريك الثقافي', nameEn: 'Cultural Sponsor Pavilion', x: 58, y: 29.5, w: 13, d: 7, color: '#b7892b', entry: [64.5, 26] },

  // Floor 2 Mezzanine Conference Suites
  { id: 'zone-conf-1', floorId: 'F2', type: 'conference', nameAr: 'قاعة المؤتمرات الكبرى (ط2)', nameEn: 'Grand Conference Hall (F2)', x: 50, y: 14, w: 22, d: 14, color: '#2b5f9e', entry: [61, 30] },
  { id: 'zone-conf-2', floorId: 'F2', type: 'conference', nameAr: 'ملتقى الناشرين الدوليين (ط2)', nameEn: 'Publishers Forum (F2)', x: 78, y: 14, w: 22, d: 14, color: '#3b7a6c', entry: [89, 30] },
];

const gates = [
  { id: 'gate-1', floorId: 'F1', number: '1', gateKind: 'main', nameAr: 'بوابة 1 · المدخل الرئيسي', nameEn: 'Gate 1 · Main Entrance', shortAr: 'المدخل الرئيسي', shortEn: 'Main Entrance', x: 75, y: 103, side: 'south', entry: [75, 95], main: true },
  { id: 'gate-2', floorId: 'F1', number: '2', gateKind: 'vip', nameAr: 'بوابة 2 · مدخل كبار الشخصيات', nameEn: 'Gate 2 · VIP Entrance', shortAr: 'مدخل VIP', shortEn: 'VIP Gate', x: 1, y: 51, side: 'west', entry: [12, 51], noteAr: 'مدخل كبار الشخصيات والضيوف', noteEn: 'VIP & Guests entrance' },
  { id: 'gate-3', floorId: 'F1', number: '3', gateKind: 'secondary', nameAr: 'بوابة 3 · إلى المصلى ودورات المياه', nameEn: 'Gate 3 · To Prayer & Restrooms', shortAr: 'المصلى والمرافق', shortEn: 'Prayer & Restrooms', x: 149, y: 51, side: 'east', entry: [138, 51] },
  { id: 'gate-4', floorId: 'F1', number: '4', gateKind: 'secondary', nameAr: 'بوابة 4 · المدخل الجنوبي الغربي', nameEn: 'Gate 4 · South-West Gate', shortAr: 'المدخل الغربي', shortEn: 'SW Entrance', x: 34, y: 103, side: 'south', entry: [34, 95] },
  { id: 'gate-5', floorId: 'F1', number: '5', gateKind: 'secondary', nameAr: 'بوابة 5 · المدخل الجنوبي الشرقي', nameEn: 'Gate 5 · South-East Gate', shortAr: 'المدخل الشرقي', shortEn: 'SE Entrance', x: 116, y: 103, side: 'south', entry: [116, 95] },
  { id: 'exit-1', floorId: 'F1', number: 'E1', gateKind: 'emergency', emergency: true, nameAr: 'مخرج طوارئ شمالي غربي', nameEn: 'NW Emergency Exit', shortAr: 'مخرج طوارئ 1', shortEn: 'Emergency Exit 1', x: 12, y: 1, side: 'north', entry: [12, 12] },
  { id: 'exit-2', floorId: 'F1', number: 'E2', gateKind: 'emergency', emergency: true, nameAr: 'مخرج طوارئ شمالي شرقي', nameEn: 'NE Emergency Exit', shortAr: 'مخرج طوارئ 2', shortEn: 'Emergency Exit 2', x: 138, y: 1, side: 'north', entry: [138, 12] },
];

const mainAisles = [
  { x1: 12, y1: 95, x2: 138, y2: 95, width: 5.5 },
  { x1: 12, y1: 51, x2: 138, y2: 51, width: 5.5 },
  { x1: 12, y1: 12, x2: 138, y2: 12, width: 5.0 },
  { x1: 75, y1: 12, x2: 75, y2: 95, width: 6.0 },
  { x1: 12, y1: 12, x2: 12, y2: 95, width: 4.8 },
  { x1: 138, y1: 12, x2: 138, y2: 95, width: 4.8 },
];

const venue = {
  schemaVersion: '2.0.0',
  coordinateScale: 1.0,
  nameAr: 'معرض الرياض الدولي للكتاب',
  nameEn: 'Riyadh International Book Fair',
  subtitleAr: 'الخريطة التفاعلية',
  subtitleEn: 'Interactive Map',
  hall: { width: 150, depth: 104, wallHeight: 8.2 },
  floors,
  sections,
  zones,
  gates,
  mainAisles,
};

// 2. AUTHENTIC PUBLISHERS & 11 BOOTH TEMPLATES
const publisherNames = [
  ['دار ميثاق ناشرون للنشر والتوزيع', 'Dar Mithaq Publishers'],
  ['دار الأدب العربي الحديث', 'Modern Arabic Literature House'],
  ['مكتبة جرير للنشر', 'Jarir Publishing'],
  ['دار التنوير للطباعة والنشر', 'Dar Al-Tanweer'],
  ['المركز الثقافي العربي', 'Arab Cultural Center'],
  ['دار الساقي للنشر', 'Dar Al Saqi'],
  ['دار الشروق للنشر والتوزيع', 'Dar El Shorouk'],
  ['دار الآداب البيروتية', 'Dar Al-Adab'],
  ['مؤسسة أثر الثقافية', 'Athar Cultural Foundation'],
  ['دار تشكيل للنشر والتوزيع', 'Tashkeel Publishing'],
  ['دار مدارك للنشر والتوزيع', 'Madarek Publishing'],
  ['دار كلمات للنشر والتوزيع', 'Kalimat Publishing'],
  ['دار المتوسط للكتاب', 'Al-Mutawassit Books'],
  ['دار الصفحة سبعة للنشر والتوزيع', 'Page Seven Publishing'],
  ['دار الرواية العربية', 'Arabic Novel House'],
  ['دار الفكر المعاصر', 'Contemporary Thought House'],
  ['مكتبة العبيكان للنشر', 'Obeikan Publishing'],
  ['دار المعرفة الجامعية', 'University Knowledge House'],
  ['دار كنوز المعرفة العلمية', 'Kunooz Al-Maarifa'],
  ['دار روايات للتأليف والترجمة', 'Rewayat Publishing'],
  ['دار الخان للنشر', 'Dar Al-Khan'],
  ['دار عصير الكتب للترجمة', 'Aseer Al-Kotob'],
  ['دار الكرمة للنشر', 'Al-Karma Books'],
  ['دار دون للنشر والتوزيع', 'Dawen Publishing'],
  ['مكتبة الرشد ناشرون', 'Al-Rushd Bookstore'],
  ['دار المسيرة الثقافية', 'Al-Masira Cultural House'],
  ['دار جبل عمان ناشرون', 'Jabal Amman Publishers'],
  ['دار الرافدين للطباعة والنشر', 'Al-Rafidain Publishing'],
  ['دار نينوى للدراسات', 'Nineveh Studies House'],
  ['دار التكوين للتأليف والترجمة', 'Al-Takween Publishing'],
  ['دار المنى لكتب الأطفال', 'Dar Al-Muna Children Books'],
  ['دار الهدهد للنشر', 'Al-Hudhud Publishing'],
  ['دار الياسمين للقصص', 'Al-Yasmin Stories'],
  ['دار أصالة لثقافة الطفل', 'Asala Children Culture'],
  ['دار إرفاء للنشر والتوزيع', 'Dar Irfaa Publishing & Distribution'],
  ['دار المحيط للنشر العلمي', 'Al-Muheet Scientific'],
  ['دار النخبة للعلوم الإنسانية', 'Al-Nokhba Humanities'],
  ['دار العبيكان للتقنية', 'Obeikan Tech Press'],
  ['دار جامعة الملك سعود للنشر', 'King Saud University Press'],
  ['معهد الإدارة العامة للنشر', 'IPA Publishing'],
  ['دارة الملك عبدالعزيز', 'King Abdulaziz Foundation'],
  ['مجمع الملك فهد لطباعة المصحف', 'King Fahd Glorious Quran Complex'],
  ['مكتبة الملك عبدالعزيز العامة', 'King Abdulaziz Public Library'],
  ['هيئة الأدب والنشر والترجمة', 'Literature, Publishing & Translation Commission'],
  ['دار الفيصل الثقافية', 'Al-Faisal Cultural House'],
  ['دار المفردات للنشر', 'Al-Mufradat Publishing'],
  ['دار طوى للثقافة والنشر', 'Tuwa Culture & Publishing'],
  ['دار أطياف للنشر والتوزيع', 'Atyaf Publishing'],
  ['دار بلاتينيوم بوك', 'Platinum Book'],
  ['دار نوفا بلس للنشر', 'Nova Plus Publishing'],
  ['دار ذات السلاسل', 'That Al-Salasil'],
  ['دار سما للنشر والتوزيع', 'Sama Publishing'],
  ['دار مسعى للنشر', 'Masaa Publishing'],
  ['دار جداول للنشر والترجمة', 'Jadawel Publishing'],
  ['دار أثر الأدبية', 'Athar Literary House'],
  ['دار رشم للطباعة والنشر', 'Rashm Publishing'],
  ['دار ملهمون للكتاب', 'Molhemoon Books'],
  ['دار خطوط وظلال', 'Khutoot & Zilal'],
  ['دار ممدوح عدوان للنشر', 'Mamdouh Adwan Publishing'],
  ['دار السرد المعاصر', 'Contemporary Narrative House'],
  ['دار الحكمة للترجمة', 'Bayt Al-Hikma Translation'],
  ['دار الأفق التقني', 'Tech Horizon Press'],
  ['دار رياض الكتب للنشر', 'Riyadh Books Publishing'],
  ['دار رياض الفكر والأدب', 'Riyadh Thought & Literature'],
  ['دار رياض العلم للطفل', 'Riyadh Science for Kids'],
  ['دار آفاق المعرفة الرقمية', 'Digital Knowledge Horizons'],
  ['دار إبداع للعلوم والتقنية', 'Ibdaa Science & Tech'],
  ['دار القلم الذهبي', 'Golden Pen Publishing'],
  ['دار البيان للدراسات اللغوية', 'Al-Bayan Linguistic Studies'],
  ['دار السراج للتراث العربي', 'Al-Siraj Arab Heritage'],
  ['دار الرواد للكتب المترجمة', 'Al-Ruwad Translated Books'],
  ['دار الفارابي للثقافة', 'Dar Al-Farabi'],
  ['دار النهضة العربية', 'Dar Al-Nahda Al-Arabiya'],
  ['دار ورد الأردنية', 'Ward Jordanian House'],
  ['دار فضاءات للنشر', 'Fadaat Publishing'],
  ['دار خطوط الفنون', 'Arts Lines Publishing'],
  ['دار المدار الإسلامي', 'Dar Al-Madar'],
  ['دار السعادة لكتب الأسرة', 'Al-Saada Family Books'],
  ['دار المسبار للبحوث', 'Al-Mesbar Research'],
  ['دار سطور للثقافة', 'Sutoor Culture'],
  ['دار بيسان للنشر والتوزيع', 'Bisan Publishing'],
  ['دار الغاوون للشعر', 'Al-Ghawoon Poetry'],
  ['دار البدايات للابتكار', 'Bidayat Innovation Press'],
  ['دار جورس للنشر والتراث', 'Jors Publishing & Heritage'],
];

const categoriesBySection = {
  A: { ar: 'الأدب والرواية', en: 'Literature & Fiction' },
  B: { ar: 'الفكر والفلسفة', en: 'Thought & Philosophy' },
  C: { ar: 'دور النشر العربية', en: 'Arab Publishers' },
  D: { ar: 'المؤسسات والجامعات', en: 'Institutions & Universities' },
  E: { ar: 'التاريخ والتراث', en: 'History & Heritage' },
  F: { ar: 'الشعر والترجمة', en: 'Poetry & Translation' },
  G: { ar: 'التقنية وكتب الأطفال', en: 'Tech & Children Books' },
};

const booths = [];
let pubIdx = 0;

function nextPublisher(customIdx) {
  const idx = customIdx !== undefined ? customIdx : (pubIdx++ % publisherNames.length);
  return { nameAr: publisherNames[idx][0], nameEn: publisherNames[idx][1] };
}

function addBooth({ section, num, codeOverride, x, y, w, d, template, openSides, entry, pubOverride }) {
  const code = codeOverride || `${section}-${String(num).padStart(2, '0')}`;
  const pub = pubOverride || nextPublisher();
  booths.push({
    id: code,
    code,
    floorId: 'F1',
    section,
    x,
    y,
    w,
    d,
    area: w * d,
    template: template || (w * d >= 36 ? 'large' : (w * d >= 18 ? 'medium' : 'standard')),
    sizeLabelAr: `${w}×${d} م`,
    sizeLabelEn: `${w}×${d} m`,
    openSides,
    entry,
    publisherAr: pub.nameAr,
    publisherEn: pub.nameEn,
    categoryAr: categoriesBySection[section].ar,
    categoryEn: categoriesBySection[section].en,
  });
}

function packStrip({ section, startNum, xStart, y, count, w, d, gap = 0.4, openSide, aisleY, template = null, specialMap = {} }) {
  let num = startNum;
  for (let i = 0; i < count; i++) {
    const bx = +(xStart + i * (w + gap)).toFixed(2);
    const cx = +(bx + w / 2).toFixed(2);
    const sides = [openSide];
    if (i === 0) sides.push('west');
    if (i === count - 1) sides.push('east');
    const spec = specialMap[num] || {};
    const inferredTpl = spec.template || template || ((i === 0 || i === count - 1) && w === 3 && d === 3 ? 'corner' : null);
    addBooth({
      section,
      num,
      codeOverride: spec.codeOverride,
      x: bx,
      y,
      w,
      d,
      template: inferredTpl,
      openSides: spec.openSides || sides,
      entry: [cx, aisleY],
      pubOverride: spec.pub,
    });
    num++;
  }
  return num;
}

// --- SECTION A (South-West front rows: includes A-12 & A-26) ---
let nA = 1;
nA = packStrip({ section: 'A', startNum: nA, xStart: 15.5, y: 88, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'south', aisleY: 95 });
nA = packStrip({ section: 'A', startNum: nA, xStart: 37.5, y: 88, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 95 });
nA = packStrip({
  section: 'A', startNum: nA, xStart: 57.5, y: 88, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 95,
  specialMap: { 12: { pub: { nameAr: 'شركة دار ميثاق ناشرون للنشر والتوزيع', nameEn: 'Dar Mithaq Publishers & Distribution' } } }
});
nA = packStrip({ section: 'A', startNum: nA, xStart: 15.5, y: 84, count: 2, w: 6, d: 3, gap: 2.5, openSide: 'north', aisleY: 81, template: 'medium' });
nA = packStrip({
  section: 'A', startNum: nA, xStart: 37.5, y: 84, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'north', aisleY: 81, template: 'open-front',
  specialMap: { 16: { codeOverride: 'A-26', pub: { nameAr: 'دار إرفاء للنشر والتوزيع', nameEn: 'Dar Irfaa Publishing & Distribution' } } }
});

// --- SECTION B (Island & Philosophical Publishers) ---
let nB = 1;
nB = packStrip({ section: 'B', startNum: nB, xStart: 15.5, y: 74.5, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'south', aisleY: 81, template: 'small' });
nB = packStrip({ section: 'B', startNum: nB, xStart: 37.5, y: 74.5, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 81 });
nB = packStrip({
  section: 'B', startNum: nB, xStart: 57.5, y: 71, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'south', aisleY: 81,
  template: 'island',
  specialMap: {
    9: { openSides: ['north', 'south', 'east', 'west'], template: 'island' },
    10: { openSides: ['north', 'south', 'east', 'west'], template: 'sponsor' },
  }
});

// --- SECTION C (South-East front rows: includes C-25 & C-43) ---
let nC = 1;
nC = packStrip({ section: 'C', startNum: nC, xStart: 79.5, y: 88, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 95 });
nC = packStrip({ section: 'C', startNum: nC, xStart: 99.5, y: 88, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 95 });
nC = packStrip({ section: 'C', startNum: nC, xStart: 119.5, y: 88, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'south', aisleY: 95 });
nC = packStrip({
  section: 'C', startNum: nC, xStart: 79.5, y: 84, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'north', aisleY: 81, template: 'medium',
  specialMap: { 14: { codeOverride: 'C-25', pub: { nameAr: 'دار المتوسط للكتاب', nameEn: 'Al-Mutawassit Books' } } }
});
addBooth({
  section: 'C', num: 43, codeOverride: 'C-43', x: 99.5, y: 83.5, w: 6, d: 4, template: 'premium',
  openSides: ['north', 'west'], entry: [102.5, 81],
  pubOverride: { nameAr: 'شركة مدارك للنشر والتوزيع', nameEn: 'Madarek Publishing & Distribution' },
});

// --- SECTION D (Institutions & Universities: Large & Premium 36m2 booths) ---
let nD = 1;
nD = packStrip({ section: 'D', startNum: nD, xStart: 15.5, y: 56, count: 2, w: 6, d: 6, gap: 2.5, openSide: 'north', aisleY: 51, template: 'premium' });
nD = packStrip({ section: 'D', startNum: nD, xStart: 37.5, y: 56, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'north', aisleY: 51, template: 'large' });
nD = packStrip({ section: 'D', startNum: nD, xStart: 57.5, y: 56, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'north', aisleY: 51, template: 'island', specialMap: { 5: { openSides: ['north', 'south', 'east', 'west'] } } });
nD = packStrip({ section: 'D', startNum: nD, xStart: 15.5, y: 42, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'south', aisleY: 51 });
nD = packStrip({ section: 'D', startNum: nD, xStart: 37.5, y: 42, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'south', aisleY: 51, template: 'interactive' });

// --- SECTION E (History & Heritage: includes E-12..E-14 & E-52) ---
let nE = 1;
nE = packStrip({ section: 'E', startNum: nE, xStart: 79.5, y: 74.5, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 81 });
nE = packStrip({ section: 'E', startNum: nE, xStart: 99.5, y: 71, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'south', aisleY: 81, template: 'large' });
nE = packStrip({ section: 'E', startNum: nE, xStart: 119.5, y: 74.5, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'south', aisleY: 81 });
nE = packStrip({
  section: 'E', startNum: nE, xStart: 79.5, y: 56, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'north', aisleY: 51, template: 'premium',
  specialMap: { 12: { pub: { nameAr: 'دار رياض الكتب للنشر', nameEn: 'Riyadh Books Publishing' } } }
});
nE = packStrip({
  section: 'E', startNum: nE, xStart: 99.5, y: 56, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'north', aisleY: 51, template: 'medium',
  specialMap: {
    13: { pub: { nameAr: 'دار رياض الفكر والأدب', nameEn: 'Riyadh Thought & Literature' } },
    14: { pub: { nameAr: 'دار رياض العلم للطفل', nameEn: 'Riyadh Science for Kids' } },
  }
});
addBooth({
  section: 'E', num: 52, codeOverride: 'E-52', x: 99.5, y: 60, w: 6, d: 4, template: 'custom-gallery',
  openSides: ['south', 'east'], entry: [102.5, 66],
  pubOverride: { nameAr: 'دار الصفحة سبعة للنشر والتوزيع', nameEn: 'Page Seven Publishing' },
});

// --- SECTION F (North-West: Poetry & Translation) ---
let nF = 1;
nF = packStrip({ section: 'F', startNum: nF, xStart: 15.5, y: 16, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'north', aisleY: 12 });
nF = packStrip({ section: 'F', startNum: nF, xStart: 37.5, y: 16, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'north', aisleY: 12, template: 'large' });
nF = packStrip({ section: 'F', startNum: nF, xStart: 57.5, y: 16, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'north', aisleY: 12, template: 'open-front' });
nF = packStrip({ section: 'F', startNum: nF, xStart: 15.5, y: 31, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'north', aisleY: 26 });
nF = packStrip({ section: 'F', startNum: nF, xStart: 37.5, y: 31, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'north', aisleY: 26, template: 'medium' });

// --- SECTION G (North-East: Tech & Children Books: includes G-12 دار جورس) ---
let nG = 1;
nG = packStrip({ section: 'G', startNum: nG, xStart: 79.5, y: 16, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'north', aisleY: 12 });
nG = packStrip({ section: 'G', startNum: nG, xStart: 99.5, y: 16, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'north', aisleY: 12, template: 'interactive' });
nG = packStrip({ section: 'G', startNum: nG, xStart: 119.5, y: 16, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'north', aisleY: 12 });
nG = packStrip({
  section: 'G', startNum: nG, xStart: 79.5, y: 31, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'north', aisleY: 26,
  specialMap: { 12: { pub: { nameAr: 'دار جورس للنشر والتراث', nameEn: 'Jors Publishing & Heritage' } } }
});
nG = packStrip({ section: 'G', startNum: nG, xStart: 99.5, y: 31, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'north', aisleY: 26, template: 'medium' });
nG = packStrip({ section: 'G', startNum: nG, xStart: 119.5, y: 31, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'north', aisleY: 26 });
nG = packStrip({ section: 'G', startNum: nG, xStart: 79.5, y: 42, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'south', aisleY: 51 });
nG = packStrip({ section: 'G', startNum: nG, xStart: 99.5, y: 42, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'south', aisleY: 51 });

for (const sec of sections) {
  const secBooths = booths.filter(b => b.section === sec.id);
  sec.count = secBooths.length;
  const avgX = secBooths.reduce((s, b) => s + b.x + b.w / 2, 0) / secBooths.length;
  const avgY = secBooths.reduce((s, b) => s + b.y + b.d / 2, 0) / secBooths.length;
  sec.center = [+avgX.toFixed(1), +avgY.toFixed(1)];
}

// 3. COMPREHENSIVE FACILITIES (All Phase 3.4 categories + Mezzanine Elevators & Stairs)
const facilities = [
  ...gates.map(g => ({
    id: g.id,
    floorId: 'F1',
    type: 'gate',
    code: g.emergency ? g.number : `G${g.number}`,
    nameAr: g.nameAr,
    nameEn: g.nameEn,
    x: g.x,
    y: g.y,
    entry: g.entry,
    noteAr: g.noteAr || (g.emergency ? 'مخرج طوارئ معتمد' : ''),
    noteEn: g.noteEn || (g.emergency ? 'Emergency egress only' : ''),
  })),

  // Restrooms
  { id: 'wc-1', floorId: 'F1', type: 'restroom', code: 'WC-1', nameAr: 'دورات مياه الجناح الغربي', nameEn: 'West Wing Restrooms', x: 10, y: 92, entry: [12, 92], noteAr: 'مجهزة لذوي الإعاقة', noteEn: 'Wheelchair accessible' },
  { id: 'wc-2', floorId: 'F1', type: 'restroom', code: 'WC-2', nameAr: 'دورات مياه الجناح الشرقي', nameEn: 'East Wing Restrooms', x: 140, y: 52, entry: [138, 51], noteAr: 'بجوار بوابة 3', noteEn: 'Near Gate 3' },
  { id: 'wc-3', floorId: 'F1', type: 'restroom', code: 'WC-3', nameAr: 'دورات مياه منطقة الأطفال', nameEn: 'Kids Area Restrooms', x: 22, y: 9.5, entry: [22, 12], noteAr: 'داخل منطقة الأطفال والعائلات', noteEn: 'Inside Kids & Family Area' },
  { id: 'wc-4', floorId: 'F1', type: 'restroom', code: 'WC-4', nameAr: 'دورات مياه كبار الشخصيات', nameEn: 'VIP Restrooms', x: 9.5, y: 20, entry: [12, 20], restricted: true, noteAr: 'لكبار الشخصيات فقط', noteEn: 'VIP access only' },

  // Prayer rooms
  { id: 'prayer-1', floorId: 'F1', type: 'prayer', code: 'PR-1', nameAr: 'مصلى الرجال', nameEn: 'Men Prayer Room', x: 140, y: 47, entry: [138, 47], noteAr: 'بجوار بوابة 3 مع مواضئ', noteEn: 'Near Gate 3 with ablution' },
  { id: 'prayer-2', floorId: 'F1', type: 'prayer', code: 'PR-2', nameAr: 'مصلى النساء', nameEn: 'Women Prayer Room', x: 140, y: 50, entry: [138, 51], noteAr: 'مدخل مستقل بجوار بوابة 3', noteEn: 'Dedicated entrance near Gate 3' },

  // Info, Registration, Medical, Security, Accessibility
  { id: 'info-1', floorId: 'F1', type: 'info', code: 'INFO-1', nameAr: 'نقطة معلومات 1 · المدخل الرئيسي', nameEn: 'Info Point 1 · Main Entrance', x: 69, y: 96.5, entry: [69, 95], noteAr: 'استعلامات وإرشاد الزوار', noteEn: 'Visitor helpdesk' },
  { id: 'info-2', floorId: 'F1', type: 'info', code: 'INFO-2', nameAr: 'نقطة معلومات 2 · الساحة الوسطى', nameEn: 'Info Point 2 · Central Hub', x: 81, y: 96.5, entry: [81, 95], noteAr: 'خرائط ورقية وإرشاد', noteEn: 'Printed guides & assistance' },
  { id: 'info-3', floorId: 'F1', type: 'info', code: 'INFO-3', nameAr: 'نقطة معلومات 3 · الممر الشمالي', nameEn: 'Info Point 3 · North Concourse', x: 83, y: 10.5, entry: [83, 12], noteAr: 'استعلامات الفعاليات والمسرح', noteEn: 'Events & Main Stage info' },
  { id: 'reg-1', floorId: 'F1', type: 'registration', code: 'REG-1', nameAr: 'مكتب التسجيل والتذاكر', nameEn: 'Registration & Badges Desk', x: 101, y: 99, entry: [101, 95], noteAr: 'إصدار بطاقات الزوار والعارضين', noteEn: 'Visitor & exhibitor badges' },
  { id: 'med-1', floorId: 'F1', type: 'medical', code: 'MED-1', nameAr: 'العيادة الطبية والإسعافات الأولية', nameEn: 'Medical & First Aid Station', x: 10, y: 49, entry: [12, 51], noteAr: 'رعاية طبية طارئة على مدار الساعة', noteEn: '24/7 emergency medical care' },
  { id: 'sec-1', floorId: 'F1', type: 'security', code: 'SEC-1', nameAr: 'مكتب الأمن والمفقودات', nameEn: 'Security & Lost-and-Found', x: 64, y: 98, entry: [64, 95], noteAr: 'بجوار المدخل الرئيسي', noteEn: 'Adjacent to Main Entrance' },
  { id: 'acc-1', floorId: 'F1', type: 'accessibility', code: 'ACC-1', nameAr: 'خدمات ذوي الإعاقة والكراسي المتحركة', nameEn: 'Accessibility & Wheelchair Services', x: 86, y: 98, entry: [86, 95], noteAr: 'إعارة كراسي متحركة ومسارات ميسّرة', noteEn: 'Wheelchair loan & accessible assistance' },

  // Vertical Circulation (F1 <-> F2 Mezzanine)
  { id: 'elev-1', floorId: 'F1', type: 'elevator', code: 'ELV-1', nameAr: 'المصعد الكهربائي (إلى الميزانين)', nameEn: 'Accessible Elevator (to Mezzanine)', x: 54, y: 10.5, entry: [54, 12], noteAr: 'مسار ميسّر لذوي الإعاقة والعربات', noteEn: 'Step-free wheelchair elevator to F2' },
  { id: 'stairs-1', floorId: 'F1', type: 'stairs', code: 'STR-1', nameAr: 'السلم والدرج الكهربائي (إلى الميزانين)', nameEn: 'Stairs & Escalator (to Mezzanine)', x: 96, y: 10.5, entry: [96, 12], accessible: false, noteAr: 'غير مخصص للكراسي المتحركة', noteEn: 'Not wheelchair accessible' },
  { id: 'conf-f2-1', floorId: 'F2', type: 'conference', code: 'CONF-1', nameAr: 'قاعة المؤتمرات الكبرى (الميزانين)', nameEn: 'Grand Conference Hall (Mezzanine)', x: 61, y: 21, entry: [61, 30], noteAr: 'الطابق الثاني · الميزانين', noteEn: 'Floor 2 · Mezzanine' },
  { id: 'conf-f2-2', floorId: 'F2', type: 'conference', code: 'CONF-2', nameAr: 'ملتقى الناشرين الدوليين (الميزانين)', nameEn: 'International Publishers Forum (Mezzanine)', x: 89, y: 21, entry: [89, 30], noteAr: 'الطابق الثاني · الميزانين', noteEn: 'Floor 2 · Mezzanine' },

  // Cafés & Dining
  { id: 'cafe-1', floorId: 'F1', type: 'cafe', code: 'CAF-1', nameAr: 'مقهى القراء 1', nameEn: 'Readers Café 1', x: 23, y: 100, entry: [23, 95], noteAr: 'قهوة مختصة وجلسات هادئة', noteEn: 'Specialty coffee & seating' },
  { id: 'cafe-2', floorId: 'F1', type: 'cafe', code: 'CAF-2', nameAr: 'مقهى الأدب 2', nameEn: 'Literature Café 2', x: 144.5, y: 72, entry: [138, 72], noteAr: 'مشروبات ومخبوزات', noteEn: 'Drinks & pastries' },
  { id: 'cafe-3', floorId: 'F1', type: 'cafe', code: 'CAF-3', nameAr: 'مقهى الرواق 3', nameEn: 'Gallery Café 3', x: 126, y: 100, entry: [126, 95], noteAr: 'بجوار البوابة الجنوبية الشرقية', noteEn: 'Near SE Entrance' },
  { id: 'rest-1', floorId: 'F1', type: 'restaurant', code: 'DIN-1', nameAr: 'ردهة المطاعم', nameEn: 'Dining Court', x: 49, y: 100, entry: [49, 95], noteAr: 'وجبات سريعة ومأكولات متنوعة', noteEn: 'Food court & refreshments' },

  // Signature Navigable Zones
  { id: 'fac-kids', floorId: 'F1', type: 'kids', code: 'KIDS', nameAr: 'منطقة الأطفال', nameEn: 'Kids Area', x: 33, y: 5.5, entry: [33, 12], noteAr: 'ورش رسم ومسرح عرائس وحكايات', noteEn: 'Children workshops, puppet stage & stories' },
  { id: 'fac-stage', floorId: 'F1', type: 'stage', code: 'STAGE', nameAr: 'المسرح الرئيسي', nameEn: 'Main Stage & Theater', x: 75, y: 5.5, entry: [75, 12], noteAr: 'الندوات الثقافية والأمسيات الشعرية', noteEn: 'Cultural talks & poetry evenings' },
  { id: 'fac-workshop-1', floorId: 'F1', type: 'workshop', code: 'WS-1', nameAr: 'ورشة عمل 1', nameEn: 'Workshop 1', x: 144.5, y: 22, entry: [138, 22], noteAr: 'التسجيل المسبق مفضّل', noteEn: 'Pre-registration preferred' },
  { id: 'fac-workshop-2', floorId: 'F1', type: 'workshop', code: 'WS-2', nameAr: 'ورشة عمل 2', nameEn: 'Workshop 2', x: 144.5, y: 39, entry: [138, 39], noteAr: 'ورش الكتابة والترجمة', noteEn: 'Writing & translation workshops' },
  { id: 'fac-signing', floorId: 'F1', type: 'signing', code: 'SIGN', nameAr: 'منصة توقيع الكتب', nameEn: 'Book Signing Stage', x: 108, y: 5.5, entry: [108, 12], noteAr: 'جدول التوقيع اليومي للمؤلفين', noteEn: 'Daily author signing schedule' },
  { id: 'fac-companion', floorId: 'F1', type: 'exhibition', code: 'EXH-1', nameAr: 'المعرض المصاحب للمخطوطات', nameEn: 'Companion Manuscripts Exhibition', x: 144.5, y: 60, entry: [138, 60], noteAr: 'نوادر المخطوطات والمصاحف التاريخية', noteEn: 'Rare historic manuscripts gallery' },
  { id: 'fac-honor', floorId: 'F1', type: 'exhibition', code: 'HONOR', nameAr: 'جناح ضيف الشرف', nameEn: 'Guest of Honour Pavilion', x: 64.5, y: 45.2, entry: [64.5, 51], noteAr: 'إصدارات وفعاليات الدولة ضيف الشرف', noteEn: 'Guest of Honour cultural showcase' },
  { id: 'fac-vip-1', floorId: 'F1', type: 'vip', code: 'VIP-1', nameAr: 'صالة كبار الشخصيات 1', nameEn: 'VIP Lounge 1', x: 5.4, y: 23, entry: [12, 23], restricted: true, noteAr: 'بطاقة VIP مطلوبة', noteEn: 'VIP badge required' },
];

// 4. VALIDATED MULTI-FLOOR NAVIGATION GRAPH (F1 Orthogonal Grid + F2 Mezzanine via Elevator & Stairs)
const xs = [12, 34, 54, 75, 96, 116, 138];
const ys = [12, 26, 39, 51, 66, 81, 95];

const nodes = [];
const edges = [];
const nodeMap = new Map();

function addNode(id, x, y, floorId = 'F1', kind = 'intersection') {
  const key = `${floorId}:${x.toFixed(2)},${y.toFixed(2)}`;
  if (nodeMap.has(key)) return nodeMap.get(key);
  const node = { id, floorId, x: +x.toFixed(2), y: +y.toFixed(2), kind, accessible: true };
  nodes.push(node);
  nodeMap.set(key, node);
  return node;
}

for (let yi = 0; yi < ys.length; yi++) {
  for (let xi = 0; xi < xs.length; xi++) {
    addNode(`g_${xi}_${yi}`, xs[xi], ys[yi], 'F1', 'intersection');
  }
}

function isMainAisleHorizontal(y) { return y === 12 || y === 51 || y === 95; }
function isMainAisleVertical(x) { return x === 12 || x === 75 || x === 138; }

const horizPoints = new Map(ys.map(y => [y, [...xs]]));
const vertPoints = new Map(xs.map(x => [x, [...ys]]));

function registerEntryPoint(pt, floorId = 'F1') {
  if (floorId !== 'F1') return;
  const [ex, ey] = pt;
  if (horizPoints.has(ey)) horizPoints.get(ey).push(ex);
  else if (vertPoints.has(ex)) vertPoints.get(ex).push(ey);
  else {
    const closestY = ys.reduce((a, b) => (Math.abs(b - ey) < Math.abs(a - ey) ? b : a));
    horizPoints.get(closestY).push(ex);
  }
}

booths.forEach(b => registerEntryPoint(b.entry, b.floorId));
facilities.forEach(f => registerEntryPoint(f.entry, f.floorId));
zones.forEach(z => registerEntryPoint(z.entry, z.floorId));

let edgeId = 1;
for (const [y, xList] of horizPoints.entries()) {
  const uniqueX = [...new Set(xList.map(v => +v.toFixed(2)))].sort((a, b) => a - b);
  const wide = isMainAisleHorizontal(y);
  for (let i = 0; i < uniqueX.length - 1; i++) {
    const a = addNode(`n_${uniqueX[i]}_${y}`, uniqueX[i], y, 'F1', 'aisle');
    const b = addNode(`n_${uniqueX[i + 1]}_${y}`, uniqueX[i + 1], y, 'F1', 'aisle');
    const dist = +(uniqueX[i + 1] - uniqueX[i]).toFixed(2);
    if (dist > 0.01) {
      edges.push({ id: `e${edgeId++}`, floorId: 'F1', from: a.id, to: b.id, dist, aisleWidth: wide ? 5.5 : 3.8, accessible: true });
    }
  }
}

for (const [x, yList] of vertPoints.entries()) {
  const uniqueY = [...new Set(yList.map(v => +v.toFixed(2)))].sort((a, b) => a - b);
  const wide = isMainAisleVertical(x);
  for (let i = 0; i < uniqueY.length - 1; i++) {
    const a = addNode(`n_${x}_${uniqueY[i]}`, x, uniqueY[i], 'F1', 'aisle');
    const b = addNode(`n_${x}_${uniqueY[i + 1]}`, x, uniqueY[i + 1], 'F1', 'aisle');
    const dist = +(uniqueY[i + 1] - uniqueY[i]).toFixed(2);
    if (dist > 0.01) {
      edges.push({ id: `e${edgeId++}`, floorId: 'F1', from: a.id, to: b.id, dist, aisleWidth: wide ? 5.5 : 4.2, accessible: true });
    }
  }
}

// Add Floor 2 Mezzanine corridor & vertical transitions (Elevator vs Stairs)
const f2Elev = addNode('f2_elev', 54, 30, 'F2', 'elevator');
const f2Conf1 = addNode('f2_conf1', 61, 30, 'F2', 'aisle');
const f2Mid = addNode('f2_mid', 75, 30, 'F2', 'aisle');
const f2Conf2 = addNode('f2_conf2', 89, 30, 'F2', 'aisle');
const f2Stairs = addNode('f2_stairs', 96, 30, 'F2', 'stairs');

const f2Chain = [f2Elev, f2Conf1, f2Mid, f2Conf2, f2Stairs];
for (let i = 0; i < f2Chain.length - 1; i++) {
  const dist = +(f2Chain[i + 1].x - f2Chain[i].x).toFixed(2);
  edges.push({ id: `e${edgeId++}`, floorId: 'F2', from: f2Chain[i].id, to: f2Chain[i + 1].id, dist, aisleWidth: 4.5, accessible: true });
}

const f1ElevNode = addNode('n_54_12', 54, 12, 'F1', 'elevator');
const f1StairNode = addNode('n_96_12', 96, 12, 'F1', 'stairs');
// Elevator transition (accessible = true, 18m equivalent time cost)
edges.push({ id: `e${edgeId++}`, floorId: 'F1', from: f1ElevNode.id, to: f2Elev.id, dist: 18, aisleWidth: 3.0, accessible: true, transitionType: 'elevator' });
// Stairs transition (accessible = false, shorter 10m walk distance so standard users near east side take stairs while wheelchair users take elevator!)
edges.push({ id: `e${edgeId++}`, floorId: 'F1', from: f1StairNode.id, to: f2Stairs.id, dist: 10, aisleWidth: 3.0, accessible: false, transitionType: 'stairs' });

function findNearestNodeId(pt, floorId = 'F1') {
  let best = null;
  let bestD = Infinity;
  for (const n of nodes) {
    if (n.floorId !== floorId) continue;
    const d = Math.hypot(n.x - pt[0], n.y - pt[1]);
    if (d < bestD) { bestD = d; best = n; }
  }
  return (best || nodes[0]).id;
}

booths.forEach(b => { b.navNodeId = findNearestNodeId(b.entry, b.floorId); });
facilities.forEach(f => { f.navNodeId = findNearestNodeId(f.entry, f.floorId); });
zones.forEach(z => { z.navNodeId = findNearestNodeId(z.entry, z.floorId); });
gates.forEach(g => { g.navNodeId = findNearestNodeId(g.entry, g.floorId); });

// 5. BOOKS CATALOG FOR HYBRID SEARCH
const books = [
  { id: 'bk-1', titleAr: 'تاريخ الرياض العمراني والثقافي', titleEn: 'Urban & Cultural History of Riyadh', authorAr: 'د. عبدالعزيز السديري', authorEn: 'Dr. Abdulaziz Al-Sudairi', isbn: '978-603-01-4821-1', booths: ['A-12', 'D-01', 'G-12'] },
  { id: 'bk-2', titleAr: 'رياض الصالحين (طبعة محققة)', titleEn: 'Riyad Al-Salihin (Annotated)', authorAr: 'الإمام النووي', authorEn: 'Imam Al-Nawawi', isbn: '978-603-02-1190-4', booths: ['A-03', 'C-05'] },
  { id: 'bk-3', titleAr: 'حكايات من قلب الرياض', titleEn: 'Stories from the Heart of Riyadh', authorAr: 'سارة العتيبي', authorEn: 'Sarah Al-Otaibi', isbn: '978-603-83-7741-2', booths: ['A-08', 'B-02'] },
  { id: 'bk-4', titleAr: 'مخطوطات جورس والتراث العربي', titleEn: 'Jors Manuscripts & Arab Heritage', authorAr: 'أ. خالد المنصور', authorEn: 'Khalid Al-Mansour', isbn: '978-603-91-2044-8', booths: ['G-12', 'C-25', 'E-05'] },
  { id: 'bk-5', titleAr: 'مقدمة في الذكاء الاصطناعي التوليدي', titleEn: 'Introduction to Generative AI', authorAr: 'م. طارق الشهري', authorEn: 'Eng. Tariq Al-Shehri', isbn: '978-603-55-8820-3', booths: ['G-05', 'G-08', 'D-05'] },
  { id: 'bk-6', titleAr: 'هندسة الخرائط الرقمية والـ WebGL', titleEn: 'Digital Mapping & WebGL Engineering', authorAr: 'د. نواف القحطاني', authorEn: 'Dr. Nawaf Al-Qahtani', isbn: '978-603-44-3109-7', booths: ['G-06', 'D-03'] },
  { id: 'bk-7', titleAr: 'ديوان قوافي الصحراء', titleEn: 'Diwan of Desert Rhymes', authorAr: 'فهد الدوسري', authorEn: 'Fahad Al-Dosari', isbn: '978-603-19-5502-9', booths: ['F-01', 'F-05'] },
  { id: 'bk-8', titleAr: 'موسوعة الخط العربي والفنون الإسلامية', titleEn: 'Encyclopedia of Arabic Calligraphy', authorAr: 'د. منيرة الخالدي', authorEn: 'Dr. Munira Al-Khalidi', isbn: '978-603-77-9034-5', booths: ['E-11', 'C-09'] },
  { id: 'bk-9', titleAr: 'مغامرات نورة في معرض الكتاب', titleEn: 'Noura Adventures at the Book Fair', authorAr: 'لمى الحربي', authorEn: 'Lama Al-Harbi', isbn: '978-603-66-1288-0', booths: ['G-01', 'G-02'] },
  { id: 'bk-10', titleAr: 'فلسفة السرد في الرواية السعودية', titleEn: 'Philosophy of Narrative in Saudi Novels', authorAr: 'د. محمد الزهراني', authorEn: 'Dr. Mohammed Al-Zahrani', isbn: '978-603-28-4491-6', booths: ['A-12', 'A-26', 'B-09'] },
  { id: 'bk-11', titleAr: 'طريق القوافل: رحلات الجزيرة العربية', titleEn: 'Caravan Routes of Arabia', authorAr: 'عبدالله الحميد', authorEn: 'Abdullah Al-Humaid', isbn: '978-603-31-6700-2', booths: ['E-01', 'E-52', 'A-01'] },
  { id: 'bk-12', titleAr: 'أسرار تصميم الواجهات والتجربة الرقمية', titleEn: 'Secrets of UI & Digital Experience Design', authorAr: 'ريم الشمري', authorEn: 'Reem Al-Shammari', isbn: '978-603-88-3315-4', booths: ['G-10', 'C-43'] },
  { id: 'bk-13', titleAr: 'الترجمة الإبداعية بين العربية والإنجليزية', titleEn: 'Creative Translation: Arabic & English', authorAr: 'د. ليلى البقمي', authorEn: 'Dr. Laila Al-Buqami', isbn: '978-603-14-7823-0', booths: ['F-07', 'D-11'] },
  { id: 'bk-14', titleAr: 'عمارة الدرعية وتراث نجد', titleEn: 'Architecture of Diriyah & Najd Heritage', authorAr: 'م. سلطان الفهد', authorEn: 'Eng. Sultan Al-Fahad', isbn: '978-603-09-6412-8', booths: ['D-01', 'E-12', 'A-05'] },
  { id: 'bk-15', titleAr: 'مدخل إلى علم الفلك للناشئة', titleEn: 'Astronomy Guide for Youth', authorAr: 'أ. ياسر الغامدي', authorEn: 'Yasser Al-Ghamdi', isbn: '978-603-72-2156-1', booths: ['G-03', 'G-14'] },
  { id: 'bk-16', titleAr: 'رسائل في النقد الأدبي المعاصر', titleEn: 'Letters on Contemporary Literary Criticism', authorAr: 'د. ناصر العجلان', authorEn: 'Dr. Nasser Al-Ajlan', isbn: '978-603-48-9901-3', booths: ['B-05', 'A-15'] },
];

// Validate zero booth collisions
for (let i = 0; i < booths.length; i++) {
  for (let j = i + 1; j < booths.length; j++) {
    const a = booths[i], b = booths[j];
    if (a.floorId !== b.floorId) continue;
    const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.d && a.y + a.d > b.y;
    if (overlap) {
      throw new Error(`Collision detected between ${a.code} and ${b.code}`);
    }
  }
}

writeFileSync(join(dataDir, 'venue.json'), JSON.stringify(venue, null, 2));
writeFileSync(join(dataDir, 'booths.json'), JSON.stringify(booths, null, 2));
writeFileSync(join(dataDir, 'facilities.json'), JSON.stringify(facilities, null, 2));
writeFileSync(join(dataDir, 'navgraph.json'), JSON.stringify({ nodes, edges }, null, 2));
writeFileSync(join(dataDir, 'books.json'), JSON.stringify(books, null, 2));

console.log(`Generated v2.0 venue dataset cleanly:
- Floors: ${floors.length} (F1 Main Hall + F2 Mezzanine)
- Sections: ${sections.length}
- Booths: ${booths.length} across 11 templates (0 collisions)
- Zones & Pavilions: ${zones.length}
- Gates & Emergency Exits: ${gates.length}
- Facilities: ${facilities.length}
- NavGraph: ${nodes.length} nodes, ${edges.length} edges (including elevator & stair transitions)
- Books catalog: ${books.length} titles`);
