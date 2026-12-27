# صفحة الغريا | Alegria

صفحة جاهزة بملفات ثابتة: HTML وCSS وJavaScript. لا تحتاج تثبيت حزم ولا خطوة بناء.

## الإضافة إلى الموقع
1. انسخ مجلد `alegria` كاملًا كما هو إلى مستودع الموقع:
   - موقع HTML عادي: بجانب `index.html` الرئيسي.
   - موقع React أو Vite أو Next أو Astro: داخل `public/`.
2. أضف رابطًا للصفحة من الموقع: `<a href="alegria/">الغريا</a>`.
   في Next وVite استخدم `/alegria/index.html` مع اسم المستودع قبله إذا كان الموقع على `username.github.io/repo/`.
3. ارفع الملفات عبر git. الرفع من صفحة GitHub يقبل 100 ملف في المرة، والمجلد فيه أكثر من ذلك.

## مهم
- لا تغيّر أسماء الملفات أو أماكنها، ولا تدمج CSS أو JS مع ملفات الموقع. كل المسارات نسبية وتعمل من أي مجلد.
- الصفحة تأخذ الشاشة كاملة، فاجعلها صفحة مستقلة وليس جزءًا داخل صفحة أخرى.
- لا تُفتح بالضغط على `index.html` من الجهاز. للتجربة محليًا: `python3 -m http.server` ثم افتح `http://localhost:8000/alegria/`.

## الإعدادات
السطر `CONFIG` في أول `js/ui.js`:
- `phone`: رقم المبيعات.
- `whatsapp`: رقم واتساب بصيغة `9665XXXXXXXX`. إذا أُضيف يظهر زر يرسل تفاصيل الطلب جاهزة.
- `endpoint`: رابط يستقبل طلبات الحجز (`POST` بصيغة JSON)، مثل Formspree أو نظام المبيعات. إذا بقي فارغًا لا يُحفظ الطلب، ويظهر للزائر ملخص ينسخه وزر اتصال.

الوحدات المتاحة في `js/status.js`، وما لا يُذكر فيه يظهر "غير متاحة".

## روابط مباشرة
`alegria/#villas`، `alegria/#apartments`، `alegria/#duplex`، `alegria/#location`، `alegria/#villa-97`، `alegria/#unit-10`

## التراخيص
three.js برخصة MIT. الخطوط IBM Plex Sans Arabic وMarkazi Text وGilda Display برخصة SIL Open Font License.
