import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, '..', 'data');
mkdirSync(dataDir, { recursive: true });

// 1. VENUE DEFINITION (150m x 104m Hall)
const sections = [
  { id: 'A', nameAr: 'القسم A', nameEn: 'Section A', color: '#d9825b', center: [44, 88] },
  { id: 'B', nameAr: 'القسم B', nameEn: 'Section B', color: '#d4a648', center: [44, 73] },
  { id: 'C', nameAr: 'القسم C', nameEn: 'Section C', color: '#6ca880', center: [106, 88] },
  { id: 'D', nameAr: 'القسم D', nameEn: 'Section D', color: '#6495c4', center: [44, 58] },
  { id: 'E', nameAr: 'القسم E', nameEn: 'Section E', color: '#9a7cc4', center: [106, 65] },
  { id: 'F', nameAr: 'القسم F', nameEn: 'Section F', color: '#db8ca4', center: [44, 32] },
  { id: 'G', nameAr: 'القسم G', nameEn: 'Section G', color: '#52a898', center: [106, 32] },
];

const zones = [
  { id: 'zone-kids', type: 'kids', nameAr: 'منطقة الأطفال', nameEn: 'Kids Area', x: 16, y: 1, w: 34, d: 8, color: '#f5b041', entry: [33, 12] },
  { id: 'zone-stage', type: 'stage', nameAr: 'المسرح الرئيسي', nameEn: 'Main Stage', x: 56, y: 1, w: 38, d: 8, color: '#c0392b', entry: [75, 12] },
  { id: 'zone-signing', type: 'signing', nameAr: 'منصة توقيع الكتب', nameEn: 'Book Signing', x: 98, y: 1, w: 20, d: 8, color: '#d35400', entry: [108, 12] },
  { id: 'zone-studio', type: 'studio', nameAr: 'استوديو البودكاست', nameEn: 'Podcast Studio', x: 121, y: 1, w: 16, d: 8, color: '#5b6abf', entry: [129, 12] },

  { id: 'zone-vip-1', type: 'vip', nameAr: 'صالة كبار الشخصيات 1', nameEn: 'VIP Lounge 1', x: 1, y: 14, w: 8, d: 18, color: '#8e6c3a', entry: [12, 23], noteAr: 'لكبار الشخصيات فقط', noteEn: 'VIP access only' },
  { id: 'zone-reading', type: 'reading', nameAr: 'واحة القراءة', nameEn: 'Reading Oasis', x: 1, y: 35, w: 8, d: 13, color: '#459a8c', entry: [12, 41] },
  { id: 'zone-vip-2', type: 'vip', nameAr: 'صالة كبار الشخصيات 2', nameEn: 'VIP Lounge 2', x: 1, y: 56, w: 8, d: 16, color: '#8e6c3a', entry: [12, 64], noteAr: 'لكبار الشخصيات فقط', noteEn: 'VIP access only' },
  { id: 'zone-info-west', type: 'operations', nameAr: 'مركز الإعلام', nameEn: 'Media Center', x: 1, y: 76, w: 8, d: 14, color: '#4d6b8a', entry: [12, 83] },

  { id: 'zone-workshop-1', type: 'workshop', nameAr: 'ورشة العمل 1', nameEn: 'Workshop 1', x: 141, y: 14, w: 8, d: 16, color: '#2e86ab', entry: [138, 22] },
  { id: 'zone-workshop-2', type: 'workshop', nameAr: 'ورشة العمل 2', nameEn: 'Workshop 2', x: 141, y: 33, w: 8, d: 14, color: '#2e86ab', entry: [138, 40] },
  { id: 'zone-cafe-2', type: 'cafe', nameAr: 'مقهى الأدب 2', nameEn: 'Literature Café 2', x: 141, y: 60, w: 8, d: 14, color: '#8d5b3c', entry: [138, 67] },
  { id: 'zone-admin', type: 'admin', nameAr: 'الإدارة والعمليات', nameEn: 'Operations & Admin', x: 141, y: 78, w: 8, d: 13, color: '#5c6b73', entry: [138, 84], noteAr: 'للمنظمين فقط', noteEn: 'Staff only' },

  { id: 'zone-cafe-1', type: 'cafe', nameAr: 'مقهى القراء 1', nameEn: 'Readers Café 1', x: 16, y: 98, w: 14, d: 5, color: '#8d5b3c', entry: [23, 95] },
  { id: 'zone-cafe-3', type: 'cafe', nameAr: 'مقهى الرواق 3', nameEn: 'Gallery Café 3', x: 118, y: 98, w: 16, d: 5, color: '#8d5b3c', entry: [126, 95] },
];

const gates = [
  { id: 'gate-1', number: '1', nameAr: 'بوابة 1 · المدخل الرئيسي', nameEn: 'Gate 1 · Main Entrance', shortAr: 'المدخل الرئيسي', shortEn: 'Main Entrance', x: 75, y: 103, side: 'south', entry: [75, 95], main: true },
  { id: 'gate-2', number: '2', nameAr: 'بوابة 2 · مدخل كبار الشخصيات', nameEn: 'Gate 2 · VIP Entrance', shortAr: 'مدخل VIP', shortEn: 'VIP Gate', x: 1, y: 51, side: 'west', entry: [12, 51], noteAr: 'مدخل كبار الشخصيات والضيوف', noteEn: 'VIP & Guests entrance' },
  { id: 'gate-3', number: '3', nameAr: 'بوابة 3 · إلى المصلى ودورات المياه', nameEn: 'Gate 3 · To Prayer & Restrooms', shortAr: 'المصلى والمرافق', shortEn: 'Prayer & Restrooms', x: 149, y: 51, side: 'east', entry: [138, 51] },
  { id: 'gate-4', number: '4', nameAr: 'بوابة 4 · المدخل الجنوبي الغربي', nameEn: 'Gate 4 · South-West Gate', shortAr: 'المدخل الغربي', shortEn: 'SW Entrance', x: 34, y: 103, side: 'south', entry: [34, 95] },
  { id: 'gate-5', number: '5', nameAr: 'بوابة 5 · المدخل الجنوبي الشرقي', nameEn: 'Gate 5 · South-East Gate', shortAr: 'المدخل الشرقي', shortEn: 'SE Entrance', x: 116, y: 103, side: 'south', entry: [116, 95] },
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
  nameAr: 'معرض الرياض الدولي للكتاب',
  nameEn: 'Riyadh International Book Fair',
  subtitleAr: 'الخريطة التفاعلية',
  subtitleEn: 'Interactive Map',
  hall: { width: 150, depth: 104, wallHeight: 7.5 },
  sections,
  zones,
  gates,
  mainAisles,
};

// 2. AUTHENTIC ARABIC & INTERNATIONAL PUBLISHERS (84 Booths across Sections A-G)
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
  ['دار مدارك للنشر', 'Madarek Publishing'],
  ['دار كلمات للنشر والتوزيع', 'Kalimat Publishing'],
  ['دار المتوسط للكتاب', 'Al-Mutawassit Books'],
  ['دار صفحة سبعة للنشر', 'Page Seven Publishing'],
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
  ['دار سلوى للدراسات', 'Salwa Publishing'],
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

// Orthogonal Aisle Grid Coordinates (strictly guaranteed walkable corridors!)
// Horizontal aisles: y = 12, 26, 39, 51, 66, 81, 95
// Vertical aisles:   x = 12, 34, 54, 75, 96, 116, 138
// Notice the safe interior blocks between aisles (leaving >= 2.2m half-aisle margin):
// X spans (each 16m wide):
//   Col 1: x = 15..31 (width 16)
//   Col 2: x = 37..51 (width 14)
//   Col 3: x = 57..71 (width 14)
//   Col 4: x = 79..93 (width 14)
//   Col 5: x = 99..113 (width 14)
//   Col 6: x = 119..135 (width 16)
// Y bands (between horizontal aisles):
//   Row 1 (North): y = 15..23 (depth 8 -> two 3m rows or one 6m row)
//   Row 2 (N-Mid): y = 29..36 (depth 7 -> two 3m rows)
//   Row 3 (Mid-N): y = 42..48 (depth 6 -> 6m or 3m row)
//   Row 4 (Mid-S): y = 55..63 (depth 8 -> two 3m rows or 6m row)
//   Row 5 (S-Mid): y = 69..78 (depth 9 -> two 3m rows)
//   Row 6 (South): y = 84..91 (depth 7 -> two 3m rows)

const booths = [];
let pubIdx = 0;

function nextPublisher(customIdx) {
  const idx = customIdx !== undefined ? customIdx : (pubIdx++ % publisherNames.length);
  return { nameAr: publisherNames[idx][0], nameEn: publisherNames[idx][1] };
}

function addBooth({ section, num, x, y, w, d, openSides, entry, pubOverride }) {
  const code = `${section}-${String(num).padStart(2, '0')}`;
  const pub = pubOverride || nextPublisher();
  booths.push({
    id: code,
    code,
    section,
    x,
    y,
    w,
    d,
    area: w * d,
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

// Helper to pack a horizontal strip of booths inside a block facing an aisle
function packStrip({ section, startNum, xStart, y, count, w, d, gap = 0.4, openSide, aisleY, specialMap = {} }) {
  let num = startNum;
  for (let i = 0; i < count; i++) {
    const bx = +(xStart + i * (w + gap)).toFixed(2);
    const cx = +(bx + w / 2).toFixed(2);
    const sides = [openSide];
    if (i === 0) sides.push('west');
    if (i === count - 1) sides.push('east');
    addBooth({
      section,
      num,
      x: bx,
      y,
      w,
      d,
      openSides: sides,
      entry: [cx, aisleY],
      pubOverride: specialMap[num],
    });
    num++;
  }
  return num;
}

// --- SECTION A (South-West front row: Row 6, Cols 1-3, y=84..91) ---
// Put A-12 specifically right near Gate 1 / Spine for authentic route testing!
let nA = 1;
nA = packStrip({ section: 'A', startNum: nA, xStart: 15.5, y: 88, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'south', aisleY: 95 }); // A-01..A-04
nA = packStrip({ section: 'A', startNum: nA, xStart: 37.5, y: 88, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 95 }); // A-05..A-08
nA = packStrip({
  section: 'A', startNum: nA, xStart: 57.5, y: 88, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 95,
  specialMap: { 12: { nameAr: 'شركة دار ميثاق ناشرون للنشر والتوزيع', nameEn: 'Dar Mithaq Publishers & Distribution' } }
}); // A-09..A-12
nA = packStrip({ section: 'A', startNum: nA, xStart: 15.5, y: 84, count: 2, w: 6, d: 3, gap: 2.5, openSide: 'north', aisleY: 81 }); // A-13..A-14 (18m2)
nA = packStrip({ section: 'A', startNum: nA, xStart: 37.5, y: 84, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'north', aisleY: 81 }); // A-15..A-16

// --- SECTION B (South-West middle: Row 5, Cols 1-3, y=69..78) ---
let nB = 1;
nB = packStrip({ section: 'B', startNum: nB, xStart: 15.5, y: 74.5, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'south', aisleY: 81 }); // B-01..B-04
nB = packStrip({ section: 'B', startNum: nB, xStart: 37.5, y: 74.5, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 81 }); // B-05..B-08
nB = packStrip({ section: 'B', startNum: nB, xStart: 57.5, y: 71, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'south', aisleY: 81 }); // B-09..B-10 (36m2!)

// --- SECTION C (South-East front row: Row 6, Cols 4-6, y=84..91) ---
let nC = 1;
nC = packStrip({ section: 'C', startNum: nC, xStart: 79.5, y: 88, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 95 }); // C-01..C-04
nC = packStrip({ section: 'C', startNum: nC, xStart: 99.5, y: 88, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 95 }); // C-05..C-08
nC = packStrip({ section: 'C', startNum: nC, xStart: 119.5, y: 88, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'south', aisleY: 95 }); // C-09..C-12
nC = packStrip({ section: 'C', startNum: nC, xStart: 79.5, y: 84, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'north', aisleY: 81 }); // C-13..C-14

// --- SECTION D (Center-West: Row 4 & Row 3, Cols 1-3) ---
let nD = 1;
nD = packStrip({ section: 'D', startNum: nD, xStart: 15.5, y: 56, count: 2, w: 6, d: 6, gap: 2.5, openSide: 'north', aisleY: 51 }); // D-01..D-02 (36m2)
nD = packStrip({ section: 'D', startNum: nD, xStart: 37.5, y: 56, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'north', aisleY: 51 }); // D-03..D-04 (36m2)
nD = packStrip({ section: 'D', startNum: nD, xStart: 57.5, y: 56, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'north', aisleY: 51 }); // D-05..D-06 (36m2)
nD = packStrip({ section: 'D', startNum: nD, xStart: 15.5, y: 42, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'south', aisleY: 51 }); // D-07..D-10
nD = packStrip({ section: 'D', startNum: nD, xStart: 37.5, y: 42, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'south', aisleY: 51 }); // D-11..D-12

// --- SECTION E (Center-East: Row 5 & Row 4, Cols 4-6) ---
let nE = 1;
nE = packStrip({ section: 'E', startNum: nE, xStart: 79.5, y: 74.5, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'south', aisleY: 81 }); // E-01..E-04
nE = packStrip({ section: 'E', startNum: nE, xStart: 99.5, y: 71, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'south', aisleY: 81 }); // E-05..E-06 (36m2)
nE = packStrip({ section: 'E', startNum: nE, xStart: 119.5, y: 74.5, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'south', aisleY: 81 }); // E-07..E-10
nE = packStrip({ section: 'E', startNum: nE, xStart: 79.5, y: 56, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'north', aisleY: 51 }); // E-11..E-12 (36m2)
nE = packStrip({ section: 'E', startNum: nE, xStart: 99.5, y: 56, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'north', aisleY: 51 }); // E-13..E-14

// --- SECTION F (North-West: Row 1 & Row 2, Cols 1-3) ---
let nF = 1;
nF = packStrip({ section: 'F', startNum: nF, xStart: 15.5, y: 16, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'north', aisleY: 12 }); // F-01..F-04
nF = packStrip({ section: 'F', startNum: nF, xStart: 37.5, y: 16, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'north', aisleY: 12 }); // F-05..F-06 (36m2)
nF = packStrip({ section: 'F', startNum: nF, xStart: 57.5, y: 16, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'north', aisleY: 12 }); // F-07..F-08
nF = packStrip({ section: 'F', startNum: nF, xStart: 15.5, y: 31, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'north', aisleY: 26 }); // F-09..F-12

// --- SECTION G (North-East: Row 1, Row 2 & Row 3, Cols 4-6) ---
let nG = 1;
nG = packStrip({ section: 'G', startNum: nG, xStart: 79.5, y: 16, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'north', aisleY: 12 }); // G-01..G-04
nG = packStrip({ section: 'G', startNum: nG, xStart: 99.5, y: 16, count: 2, w: 6, d: 6, gap: 1.5, openSide: 'north', aisleY: 12 }); // G-05..G-06 (36m2)
nG = packStrip({ section: 'G', startNum: nG, xStart: 119.5, y: 16, count: 4, w: 3, d: 3, gap: 1.0, openSide: 'north', aisleY: 12 }); // G-07..G-10
nG = packStrip({
  section: 'G', startNum: nG, xStart: 79.5, y: 31, count: 4, w: 3, d: 3, gap: 0.5, openSide: 'north', aisleY: 26,
  specialMap: { 12: { nameAr: 'دار جورس للنشر والتراث', nameEn: 'Jors Publishing & Heritage' } }
}); // G-11..G-14
nG = packStrip({ section: 'G', startNum: nG, xStart: 99.5, y: 42, count: 2, w: 6, d: 3, gap: 1.5, openSide: 'south', aisleY: 51 }); // G-15..G-16

// Update section booth counts & actual centroids
for (const sec of sections) {
  const secBooths = booths.filter(b => b.section === sec.id);
  sec.count = secBooths.length;
  const avgX = secBooths.reduce((s, b) => s + b.x + b.w / 2, 0) / secBooths.length;
  const avgY = secBooths.reduce((s, b) => s + b.y + b.d / 2, 0) / secBooths.length;
  sec.center = [+avgX.toFixed(1), +avgY.toFixed(1)];
}

// 3. FACILITIES (Covering all 9 quick filter categories!)
const facilities = [
  // Gates
  ...gates.map(g => ({
    id: g.id,
    type: 'gate',
    code: `G${g.number}`,
    nameAr: g.nameAr,
    nameEn: g.nameEn,
    x: g.x,
    y: g.y,
    entry: g.entry,
    noteAr: g.noteAr || '',
    noteEn: g.noteEn || '',
  })),
  // Restrooms (with access restriction notes just like original!)
  { id: 'wc-1', type: 'restroom', code: 'WC-1', nameAr: 'دورات مياه الجناح الغربي', nameEn: 'West Wing Restrooms', x: 10, y: 92, entry: [12, 92], noteAr: 'مجهزة لذوي الإعاقة', noteEn: 'Accessible facility' },
  { id: 'wc-2', type: 'restroom', code: 'WC-2', nameAr: 'دورات مياه الجناح الشرقي', nameEn: 'East Wing Restrooms', x: 140, y: 54, entry: [138, 54], noteAr: 'بجوار بوابة 3', noteEn: 'Near Gate 3' },
  { id: 'wc-3', type: 'restroom', code: 'WC-3', nameAr: 'دورات مياه منطقة الأطفال', nameEn: 'Kids Area Restrooms', x: 22, y: 9, entry: [22, 12], noteAr: 'داخل منطقة الأطفال والعائلات', noteEn: 'Inside Kids & Family Area' },
  { id: 'wc-4', type: 'restroom', code: 'WC-4', nameAr: 'دورات مياه كبار الشخصيات', nameEn: 'VIP Restrooms', x: 9, y: 20, entry: [12, 20], noteAr: 'لكبار الشخصيات فقط', noteEn: 'VIP access only' },

  // Prayer rooms
  { id: 'prayer-1', type: 'prayer', code: 'PR-1', nameAr: 'مصلى الرجال', nameEn: 'Men Prayer Room', x: 140, y: 47, entry: [138, 47], noteAr: 'بجوار بوابة 3 مع مواضئ', noteEn: 'Near Gate 3 with ablution' },
  { id: 'prayer-2', type: 'prayer', code: 'PR-2', nameAr: 'مصلى النساء', nameEn: 'Women Prayer Room', x: 140, y: 57, entry: [138, 57], noteAr: 'مدخل مستقل بجوار بوابة 3', noteEn: 'Dedicated entrance near Gate 3' },

  // Info points
  { id: 'info-1', type: 'info', code: 'INFO-1', nameAr: 'نقطة معلومات 1 · المدخل الرئيسي', nameEn: 'Info Point 1 · Main Entrance', x: 69, y: 96, entry: [69, 95], noteAr: 'استعلامات وكراسي متحركة', noteEn: 'Helpdesk & wheelchairs' },
  { id: 'info-2', type: 'info', code: 'INFO-2', nameAr: 'نقطة معلومات 2 · الساحة الوسطى', nameEn: 'Info Point 2 · Central Hub', x: 75, y: 47, entry: [75, 51], noteAr: 'خرائط ورقية وإرشاد', noteEn: 'Printed guides & assistance' },
  { id: 'info-3', type: 'info', code: 'INFO-3', nameAr: 'نقطة معلومات 3 · الممر الشمالي', nameEn: 'Info Point 3 · North Concourse', x: 83, y: 10, entry: [83, 12], noteAr: 'استعلامات الفعاليات والمسرح', noteEn: 'Events & Main Stage info' },

  // Cafes
  { id: 'cafe-1', type: 'cafe', code: 'CAF-1', nameAr: 'مقهى القراء 1', nameEn: 'Readers Café 1', x: 23, y: 100, entry: [23, 95], noteAr: 'قهوة مختصة وجلسات هادئة', noteEn: 'Specialty coffee & seating' },
  { id: 'cafe-2', type: 'cafe', code: 'CAF-2', nameAr: 'مقهى الأدب 2', nameEn: 'Literature Café 2', x: 145, y: 67, entry: [138, 67], noteAr: 'مشروبات ومخبوزات', noteEn: 'Drinks & pastries' },
  { id: 'cafe-3', type: 'cafe', code: 'CAF-3', nameAr: 'مقهى الرواق 3', nameEn: 'Gallery Café 3', x: 126, y: 100, entry: [126, 95], noteAr: 'بجوار البوابة الجنوبية الشرقية', noteEn: 'Near SE Entrance' },

  // Key Venue Zones exposed as navigable facilities
  { id: 'fac-kids', type: 'kids', code: 'KIDS', nameAr: 'منطقة الأطفال', nameEn: 'Kids Area', x: 33, y: 5, entry: [33, 12], noteAr: 'ورش رسم وحكايات للأطفال', noteEn: 'Children workshops & stories' },
  { id: 'fac-stage', type: 'stage', code: 'STAGE', nameAr: 'المسرح الرئيسي', nameEn: 'Main Stage', x: 75, y: 5, entry: [75, 12], noteAr: 'الندوات الثقافية والأمسيات', noteEn: 'Cultural talks & panels' },
  { id: 'fac-workshop-1', type: 'workshop', code: 'WS-1', nameAr: 'ورشة العمل 1', nameEn: 'Workshop 1', x: 145, y: 22, entry: [138, 22], noteAr: 'التسجيل المسبق مفضّل', noteEn: 'Pre-registration preferred' },
  { id: 'fac-workshop-2', type: 'workshop', code: 'WS-2', nameAr: 'ورشة العمل 2', nameEn: 'Workshop 2', x: 145, y: 40, entry: [138, 40], noteAr: 'ورش الكتابة والترجمة', noteEn: 'Writing & translation workshops' },
  { id: 'fac-signing', type: 'signing', code: 'SIGN', nameAr: 'منصة توقيع الكتب', nameEn: 'Book Signing Stage', x: 108, y: 5, entry: [108, 12], noteAr: 'جدول التوقيع اليومي', noteEn: 'Daily author signing schedule' },
];

// 4. ORTHOGONAL NAVIGATION GRAPH (Guaranteed connected grid + snapped entries)
const xs = [12, 34, 54, 75, 96, 116, 138];
const ys = [12, 26, 39, 51, 66, 81, 95];

const nodes = [];
const edges = [];
const nodeMap = new Map();

function addNode(id, x, y, kind = 'intersection') {
  const key = `${x.toFixed(2)},${y.toFixed(2)}`;
  if (nodeMap.has(key)) return nodeMap.get(key);
  const node = { id, x: +x.toFixed(2), y: +y.toFixed(2), kind };
  nodes.push(node);
  nodeMap.set(key, node);
  return node;
}

// Create main intersection grid
for (let yi = 0; yi < ys.length; yi++) {
  for (let xi = 0; xi < xs.length; xi++) {
    addNode(`g_${xi}_${yi}`, xs[xi], ys[yi], 'intersection');
  }
}

// Helper to know if a segment lies on a wide main aisle (>= 4.4m)
function isMainAisleHorizontal(y) { return y === 12 || y === 51 || y === 95; }
function isMainAisleVertical(x) { return x === 12 || x === 75 || x === 138; }

// Collect all intermediate entry points on each horizontal & vertical aisle line
const horizPoints = new Map(ys.map(y => [y, [...xs]]));
const vertPoints = new Map(xs.map(x => [x, [...ys]]));

function registerEntryPoint(pt) {
  const [ex, ey] = pt;
  if (horizPoints.has(ey)) {
    horizPoints.get(ey).push(ex);
  } else if (vertPoints.has(ex)) {
    vertPoints.get(ex).push(ey);
  } else {
    // Snap to closest grid aisle
    const closestY = ys.reduce((a, b) => Math.abs(b - ey) < Math.abs(a - ey) ? b : a);
    horizPoints.get(closestY).push(ex);
  }
}

booths.forEach(b => registerEntryPoint(b.entry));
facilities.forEach(f => registerEntryPoint(f.entry));
zones.forEach(z => registerEntryPoint(z.entry));

// Build horizontal edges along every horizontal aisle
let edgeId = 1;
for (const [y, xList] of horizPoints.entries()) {
  const uniqueX = [...new Set(xList.map(v => +v.toFixed(2)))].sort((a, b) => a - b);
  const wide = isMainAisleHorizontal(y);
  for (let i = 0; i < uniqueX.length - 1; i++) {
    const a = addNode(`n_${uniqueX[i]}_${y}`, uniqueX[i], y, 'aisle');
    const b = addNode(`n_${uniqueX[i + 1]}_${y}`, uniqueX[i + 1], y, 'aisle');
    const dist = +(uniqueX[i + 1] - uniqueX[i]).toFixed(2);
    if (dist > 0.01) {
      edges.push({ id: `e${edgeId++}`, from: a.id, to: b.id, dist, aisleWidth: wide ? 5.5 : 3.6 });
    }
  }
}

// Build vertical edges along every vertical aisle
for (const [x, yList] of vertPoints.entries()) {
  const uniqueY = [...new Set(yList.map(v => +v.toFixed(2)))].sort((a, b) => a - b);
  const wide = isMainAisleVertical(x);
  for (let i = 0; i < uniqueY.length - 1; i++) {
    const a = addNode(`n_${x}_${uniqueY[i]}`, x, uniqueY[i], 'aisle');
    const b = addNode(`n_${x}_${uniqueY[i + 1]}`, x, uniqueY[i + 1], 'aisle');
    const dist = +(uniqueY[i + 1] - uniqueY[i]).toFixed(2);
    if (dist > 0.01) {
      edges.push({ id: `e${edgeId++}`, from: a.id, to: b.id, dist, aisleWidth: wide ? 5.5 : 4.2 });
    }
  }
}

// Attach exact navNodeId to every booth, facility, gate, and zone
function findNearestNodeId(pt) {
  let best = nodes[0];
  let bestD = Infinity;
  for (const n of nodes) {
    const d = Math.hypot(n.x - pt[0], n.y - pt[1]);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best.id;
}

booths.forEach(b => { b.navNodeId = findNearestNodeId(b.entry); });
facilities.forEach(f => { f.navNodeId = findNearestNodeId(f.entry); });
zones.forEach(z => { z.navNodeId = findNearestNodeId(z.entry); });
gates.forEach(g => { g.navNodeId = findNearestNodeId(g.entry); });

// 5. BOOKS CATALOG FOR ASYNC HYBRID SEARCH API (/api/books?q=...)
const books = [
  { id: 'bk-1', titleAr: 'تاريخ الرياض العمراني والثقافي', titleEn: 'Urban & Cultural History of Riyadh', authorAr: 'د. عبدالعزيز السديري', authorEn: 'Dr. Abdulaziz Al-Sudairi', isbn: '978-603-01-4821-1', booths: ['A-12', 'D-01', 'G-12'] },
  { id: 'bk-2', titleAr: 'رياض الصالحين (طبعة محققة)', titleEn: 'Riyad Al-Salihin (Annotated)', authorAr: 'الإمام النووي', authorEn: 'Imam Al-Nawawi', isbn: '978-603-02-1190-4', booths: ['A-03', 'C-05'] },
  { id: 'bk-3', titleAr: 'حكايات من قلب الرياض', titleEn: 'Stories from the Heart of Riyadh', authorAr: 'سارة العتيبي', authorEn: 'Sarah Al-Otaibi', isbn: '978-603-83-7741-2', booths: ['A-08', 'B-02'] },
  { id: 'bk-4', titleAr: 'مخطوطات جورس والتراث العربي', titleEn: 'Jors Manuscripts & Arab Heritage', authorAr: 'أ. خالد المنصور', authorEn: 'Khalid Al-Mansour', isbn: '978-603-91-2044-8', booths: ['G-12', 'E-05'] },
  { id: 'bk-5', titleAr: 'مقدمة في الذكاء الاصطناعي التوليدي', titleEn: 'Introduction to Generative AI', authorAr: 'م. طارق الشهري', authorEn: 'Eng. Tariq Al-Shehri', isbn: '978-603-55-8820-3', booths: ['G-05', 'G-08', 'D-05'] },
  { id: 'bk-6', titleAr: 'هندسة الخرائط الرقمية والـ WebGL', titleEn: 'Digital Mapping & WebGL Engineering', authorAr: 'د. نواف القحطاني', authorEn: 'Dr. Nawaf Al-Qahtani', isbn: '978-603-44-3109-7', booths: ['G-06', 'D-03'] },
  { id: 'bk-7', titleAr: 'ديوان قوافي الصحراء', titleEn: 'Diwan of Desert Rhymes', authorAr: 'فهد الدوسري', authorEn: 'Fahad Al-Dosari', isbn: '978-603-19-5502-9', booths: ['F-01', 'F-05'] },
  { id: 'bk-8', titleAr: 'موسوعة الخط العربي والفنون الإسلامية', titleEn: 'Encyclopedia of Arabic Calligraphy', authorAr: 'د. منيرة الخالدي', authorEn: 'Dr. Munira Al-Khalidi', isbn: '978-603-77-9034-5', booths: ['E-11', 'C-09'] },
  { id: 'bk-9', titleAr: 'مغامرات نورة في معرض الكتاب', titleEn: 'Noura Adventures at the Book Fair', authorAr: 'لمى الحربي', authorEn: 'Lama Al-Harbi', isbn: '978-603-66-1288-0', booths: ['G-01', 'G-02'] },
  { id: 'bk-10', titleAr: 'فلسفة السرد في الرواية السعودية', titleEn: 'Philosophy of Narrative in Saudi Novels', authorAr: 'د. محمد الزهراني', authorEn: 'Dr. Mohammed Al-Zahrani', isbn: '978-603-28-4491-6', booths: ['A-12', 'B-09'] },
  { id: 'bk-11', titleAr: 'طريق القوافل: رحلات الجزيرة العربية', titleEn: 'Caravan Routes of Arabia', authorAr: 'عبدالله الحميد', authorEn: 'Abdullah Al-Humaid', isbn: '978-603-31-6700-2', booths: ['E-01', 'E-06', 'A-01'] },
  { id: 'bk-12', titleAr: 'أسرار تصميم الواجهات والتجربة الرقمية', titleEn: 'Secrets of UI & Digital Experience Design', authorAr: 'ريم الشمري', authorEn: 'Reem Al-Shammari', isbn: '978-603-88-3315-4', booths: ['G-10', 'C-13'] },
  { id: 'bk-13', titleAr: 'الترجمة الإبداعية بين العربية والإنجليزية', titleEn: 'Creative Translation: Arabic & English', authorAr: 'د. ليلى البقمي', authorEn: 'Dr. Laila Al-Buqami', isbn: '978-603-14-7823-0', booths: ['F-07', 'D-11'] },
  { id: 'bk-14', titleAr: 'عمارة الدرعية وتراث نجد', titleEn: 'Architecture of Diriyah & Najd Heritage', authorAr: 'م. سلطان الفهد', authorEn: 'Eng. Sultan Al-Fahad', isbn: '978-603-09-6412-8', booths: ['D-01', 'E-12', 'A-05'] },
  { id: 'bk-15', titleAr: 'مدخل إلى علم الفلك للناشئة', titleEn: 'Astronomy Guide for Youth', authorAr: 'أ. ياسر الغامدي', authorEn: 'Yasser Al-Ghamdi', isbn: '978-603-72-2156-1', booths: ['G-03', 'G-14'] },
  { id: 'bk-16', titleAr: 'رسائل في النقد الأدبي المعاصر', titleEn: 'Letters on Contemporary Literary Criticism', authorAr: 'د. ناصر العجلان', authorEn: 'Dr. Nasser Al-Ajlan', isbn: '978-603-48-9901-3', booths: ['B-05', 'A-15'] },
];

// Validate zero booth collisions
for (let i = 0; i < booths.length; i++) {
  for (let j = i + 1; j < booths.length; j++) {
    const a = booths[i], b = booths[j];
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

console.log(`Generated data cleanly:
- Sections: ${sections.length}
- Booths: ${booths.length} (0 collisions)
- Zones: ${zones.length}
- Gates: ${gates.length}
- Facilities: ${facilities.length}
- NavGraph: ${nodes.length} nodes, ${edges.length} edges
- Books catalog: ${books.length} titles`);
